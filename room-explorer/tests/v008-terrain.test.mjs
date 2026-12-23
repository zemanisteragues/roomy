import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const {
  module: { decodeTerrain, terrainSize },
} = await runnerImport('./lib/v008/terrain.ts');
const {
  module: { elevation },
} = await runnerImport('./lib/v006/terrain.ts');
const {
  module: { cutAndCover },
} = await runnerImport('./lib/v007/roads.ts');
const kernel = readFileSync('public/v008/terrain.wasm');
const served = async () => new Response(kernel);
const unavailable = async () => new Response(null, { status: 404 });

function stream(input) {
  const bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  // Decompression chunks may split both samples and SIMD blocks.
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 13) controller.enqueue(bytes.subarray(i, i + 13));
      controller.close();
    },
  });
}

test('SIMD and JS restart every row and preserve signed wraparound at each possible tail length', async () => {
  for (const width of [1, 7, 8, 9, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 257]) {
    const input = Int16Array.from({ length: width * 5 }, (_, i) => i * 7907 + 32767);
    const expected = input.slice();
    for (let i = 0; i < expected.length; i++) if (i % width) expected[i] += expected[i - 1];
    for (const [backend, respond] of [
      ['wasm-simd', served],
      ['js', unavailable],
    ]) {
      const result = await decodeTerrain(stream(input), width, 5, respond);
      assert.equal(result.backend, backend);
      assert.deepEqual(result.grid, expected);
    }
  }
});

test('a blocked or invalid module uses the same terrain bytes without another request', async () => {
  const input = Int16Array.of(2, -3, 11, -1);
  for (const respond of [
    async () => {
      throw new Error('offline');
    },
    async () => new Response('wrong asset'),
  ]) {
    const result = await decodeTerrain(stream(input), 2, 2, respond);
    assert.equal(result.backend, 'js');
    assert.deepEqual(result.grid, Int16Array.of(2, -1, 11, 10));
  }
});

test('bad dimensions, missing bytes and excess data fail before starting the kernel', async () => {
  await assert.rejects(decodeTerrain(stream(new Uint8Array(3)), 2, 1, served), /Incomplete/);
  await assert.rejects(decodeTerrain(stream(new Uint8Array(5)), 2, 1, served), /Oversized/);
  for (const width of [-1, 0, 0.5, Infinity, 2 ** 32]) {
    await assert.rejects(decodeTerrain(stream(new Uint8Array()), width, 1, served), /dimensions/);
  }
});

test('all shipped Boston heights agree with v007 after streaming gunzip straight into WASM', async () => {
  const source = readFileSync('public/v007/terrain.gz');
  const { width, height } = terrainSize;
  const result = await decodeTerrain(
    new Response(source).body.pipeThrough(new DecompressionStream('gzip')),
    width,
    height,
    served,
  );
  assert.equal(result.backend, 'wasm-simd');
  assert.equal(result.grid.length, width * height);
  const expected = gunzipSync(source);
  const { bounds, streets } = JSON.parse(gunzipSync(readFileSync('public/v007/city.gz')));
  const original = elevation(bounds, expected.buffer);
  const ground = elevation(bounds, result.grid);
  const actual = Buffer.from(result.grid.buffer, 0, result.grid.byteLength);
  assert.equal(Buffer.compare(expected, actual), 0);
  // Probe the same callable before and after excavation. An extra copy or
  // second decode would put vehicles on a different surface than the tunnel.
  const tunnel = cutAndCover(streets, bounds, expected.buffer);
  const point = tunnel.at((tunnel.portal + tunnel.exit) / 2);
  assert.notEqual(ground(...point), original(...point));
  cutAndCover(streets, bounds, result.grid);
  assert.equal(ground(...point), original(...point));
  assert.equal(Buffer.compare(expected, actual), 0);
});
