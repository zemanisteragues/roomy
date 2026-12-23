// Run from room-explorer with node scripts/v008_terrain.mjs.
// Isolate the height reconstruction, excluding I/O, setup, compilation,
// gunzip and input resets. This benchmark does not measure frame rate.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

const {
  module: {
    decodeRows,
    terrainSize: { width, height },
  },
} = await runnerImport('./lib/v008/terrain.ts');
const {
  module: { elevation },
} = await runnerImport('./lib/v006/terrain.ts');
const { bounds } = JSON.parse(gunzipSync(readFileSync('public/v007/city.gz')));
const raw = gunzipSync(readFileSync('public/v007/terrain.gz'));
assert.equal(raw.byteLength, width * height * 2);
const expected = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
const memory = new WebAssembly.Memory({ initial: Math.ceil(raw.byteLength / 65536) });
const { instance } = await WebAssembly.instantiate(readFileSync('public/v008/terrain.wasm'), {
  env: { memory },
});
const grid = new Int16Array(memory.buffer, 0, width * height);
const bytes = Buffer.from(memory.buffer, 0, raw.byteLength);
const result = [];
for (const [name, target, decode] of [
  ['v007', Buffer.from(expected), () => elevation(bounds, expected)],
  ['v008 JS fallback', bytes, () => decodeRows(grid, width)],
  ['v008 WebAssembly SIMD', bytes, () => instance.exports.decode(width, height)],
]) {
  const times = [];
  for (let n = 0; n < 16; n++) {
    target.set(raw);
    const start = performance.now();
    decode();
    times.push(performance.now() - start);
  }
  assert.equal(Buffer.compare(target, Buffer.from(expected)), 0, name + ' disagrees with v007');
  const first = times.shift();
  times.sort((a, b) => a - b);
  result.push({
    name,
    firstMs: +first.toFixed(2),
    medianMs: +times[Math.floor(times.length / 2)].toFixed(2),
  });
}
console.log(process.version, process.platform, process.arch, width * height, 'height samples, 15 warm runs');
console.table(result);
