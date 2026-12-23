// Dimensions of the shipped two-metre Boston survey. The map loader can
// decompress the two assets concurrently, then check against the city bounds.
export const terrainSize = { width: 4401, height: 4501 } as const;

export type DecodedTerrain = {
  grid: Int16Array<ArrayBuffer>;
  backend: 'wasm-simd' | 'js';
};

// Keep the running sum in a register. Int16 assignment preserves the same
// wraparound as adding each delta to the preceding decoded sample.
export function decodeRows(grid: Int16Array, width: number) {
  if (!Number.isInteger(width) || width < 1 || grid.length % width)
    throw new RangeError('Invalid terrain width');
  for (let row = 0; row < grid.length; row += width) {
    let sum = 0;
    for (let i = row; i < row + width; i++) grid[i] = sum += grid[i];
  }
}

async function loadKernel(memory: WebAssembly.Memory, fetchWasm: typeof fetch) {
  try {
    // An optional accelerator must not keep the entire map waiting on a
    // stalled asset request. Its download overlaps the terrain stream.
    const response = await fetchWasm('/v008/terrain.wasm', { signal: AbortSignal.timeout?.(1500) });
    if (!response.ok) return;
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), { env: { memory } });
    const decode = instance.exports.decode;
    if (typeof decode === 'function') return decode;
  } catch {
    // A blocked WebAssembly policy, missing SIMD, or a network failure is
    // recoverable because the terrain bytes have not been modified yet.
  }
}

// Write decompressor output straight into the destination, with no second
// full-grid copy. WASM memory is page-aligned. Keep padding out of the view.
export async function decodeTerrain(
  stream: ReadableStream<Uint8Array>,
  width: number = terrainSize.width,
  height: number = terrainSize.height,
  fetchWasm: typeof fetch = fetch,
): Promise<DecodedTerrain> {
  const size = width * height * 2;
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1 || size > 0x7fffffff)
    throw new RangeError('Invalid terrain dimensions');
  const pages = Math.ceil(size / 65536);
  let memory: WebAssembly.Memory | undefined;
  try {
    memory = new WebAssembly.Memory({ initial: pages, maximum: pages });
  } catch {
    // WebAssembly can be unavailable even when the browser has typed arrays.
  }
  const kernel = memory && loadKernel(memory, fetchWasm);
  const buffer = memory?.buffer ?? new ArrayBuffer(size);
  const bytes = new Uint8Array(buffer, 0, size);
  const reader = stream.getReader();
  let offset = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (chunk.value.byteLength > size - offset) {
        void reader.cancel().catch(() => {});
        throw new Error('Oversized terrain grid');
      }
      bytes.set(chunk.value, offset);
      offset += chunk.value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (offset !== size) throw new Error('Incomplete terrain grid');
  const grid = new Int16Array(buffer, 0, width * height);
  const decode = await kernel;
  if (decode) decode(width, height);
  else decodeRows(grid, width);
  return { grid, backend: decode ? 'wasm-simd' : 'js' };
}
