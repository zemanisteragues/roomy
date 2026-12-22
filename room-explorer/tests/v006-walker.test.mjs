import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { runnerImport } from 'vite';

const {
  module: { makeWalker },
} = await runnerImport('./components/v005/Walker.tsx', {
  // Load Fiber's ES module so the rig and the test use the same Three.js instance.
  environments: { inline: { resolve: { noExternal: ['@react-three/fiber'], mainFields: ['module'] } } },
  oxc: { jsx: { runtime: 'automatic' } },
});

// Use the shipped skin, bones and clips. Omit just the embedded texture
// references in memory so the loader doesn't need a browser image decoder.
const file = readFileSync('public/v005/walker/explorer.glb');
const size = file.readUInt32LE(12);
const document = JSON.parse(file.subarray(20, 20 + size).toString());
document.materials = [{}];
delete document.textures;
delete document.images;
file.write(JSON.stringify(document).padEnd(size), 20, size, 'utf8');
const source = await new GLTFLoader().parseAsync(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.length),
  '',
);

test('v006 feet make contact across slopes and lift off during a sprint', () => {
  const walker = makeWalker(source, true);
  new Group().add(walker.root);
  const mesh = walker.root.getObjectByName('char1');
  const p = mesh.geometry.attributes.position;
  const soles = [];
  // Measure all vertices in the bottom 35 mm, independent of the contact sampler.
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.035) soles.push(i);
  assert.ok(soles.length > 0);
  const v = new Vector3();
  for (const slope of [-0.09, 0, 0.09]) {
    const j = {
      yaw: -1.874,
      pitch: 0,
      pos: [-2258, -4777.45],
      mode: 'walk',
      traffic: { time: 10 },
      ground: (x, z) => 17.3 + (x + 2258) * slope - (z + 4777.45) * slope * 0.85,
    };
    for (const speed of [0, 2.55, 6.5, 0, -2.55]) {
      let planted = 0,
        flight = 0;
      j.speed = Math.abs(speed);
      j.walkingFast = speed > 5;
      for (let frame = 0; frame < 60; frame++) {
        j.pos[0] += (speed * Math.sin(j.yaw)) / 60;
        j.pos[1] -= (speed * Math.cos(j.yaw)) / 60;
        j.traffic.time += 1 / 60;
        walker.update(j);
        walker.root.updateMatrixWorld(true);
        let gap = Infinity;
        for (const i of soles) {
          mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
          gap = Math.min(gap, v.y - j.ground(v.x, v.z));
        }
        assert.ok(gap > -0.012 && gap < 0.16, 'Boot clearance out of range: ' + gap);
        if (gap < 0.01) planted++;
        if (gap > 0.045) flight++;
      }
      if (j.walkingFast) assert.ok(planted > 10 && flight > 5);
      else assert.equal(planted, 60);
    }
  }
  walker.dispose();
});

test('the standing explorer stays balanced with both boots planted on a steep cross slope', () => {
  const walker = makeWalker(source, true);
  new Group().add(walker.root);
  const mesh = walker.root.getObjectByName('char1');
  const p = mesh.geometry.attributes.position;
  const position = (name) => walker.root.getObjectByName(name).getWorldPosition(new Vector3());
  for (const slope of [-0.3, 0.3]) {
    const j = {
      yaw: Math.PI,
      pitch: 0,
      pos: [0, 0],
      mode: 'walk',
      speed: 0,
      traffic: { time: 10 + slope },
      ground: (x) => x * slope,
    };
    walker.update(j);
    walker.root.updateMatrixWorld(true);
    const centre = (position('LeftFoot').x + position('RightFoot').x) / 2;
    assert.ok(Math.abs(position('Head').x - centre) < 0.06);
    const gaps = [Infinity, Infinity],
      v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) >= 0.035) continue;
      const side = p.getX(i) > 0 ? 0 : 1;
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      gaps[side] = Math.min(gaps[side], v.y - j.ground(v.x));
    }
    assert.ok(gaps.every((gap) => Math.abs(gap) < 0.015));
  }
  walker.dispose();
});

test('the new clothing does not mutate the shared v005 mesh', () => {
  const base = source.scene.getObjectByName('char1');
  const walker = makeWalker(source, true);
  const urban = walker.root.getObjectByName('char1');
  const older = makeWalker(source, false);
  assert.notEqual(urban.geometry, base.geometry);
  assert.notEqual(urban.material, base.material);
  assert.equal(older.root.getObjectByName('char1').geometry, base.geometry);
  assert.equal(base.geometry.attributes.pattern, undefined);
  walker.dispose();
  older.dispose();
});
