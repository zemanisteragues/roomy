import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { runnerImport } from 'vite';

const {
  module: { buildCrowd, animateCrowd },
} = await runnerImport('./components/v003/Pedestrians.tsx', {
  environments: { inline: { resolve: { noExternal: ['@react-three/fiber'], mainFields: ['module'] } } },
  oxc: { jsx: { runtime: 'automatic' } },
});
const camera = new T.Vector3(0, 1.6, -1);
const paths = Array.from({ length: 26 }, (_, i) => ({
  id: 'walker' + i,
  speed: 1.3,
  at: (time) => ({ x: i, z: 1.3 * time, yaw: 0, moving: i > 1, seated: i === 0 }),
}));
const pavement = (x, z) => x * 0.02 - z * 0.04;

test('High switches a single skinned crowd live and keeps all assigned people, phones and shoe contacts', () => {
  const options = { quality: 'Medium' };
  const c = buildCrowd(true, options);
  const run = (t) => animateCrowd(c, t, paths, camera, pavement);
  run(2);
  const original = c.mesh.geometry,
    skeleton = c.mesh.skeleton;
  const shoes = () => c.actors.flatMap(({ limbs }) => limbs.map((l) => l.foot.position.toArray()));
  const where = shoes(),
    routes = c.actors.map((a) => a.path);
  options.quality = 'High';
  run(2);
  const detailed = c.mesh.geometry;
  assert.notEqual(detailed, original);
  assert.equal(c.mesh.skeleton, skeleton);
  assert.equal(skeleton.bones.length, 26 * 14);
  assert.deepEqual(where, shoes());
  assert.deepEqual(
    routes,
    c.actors.map((a) => a.path),
  );
  assert.equal(detailed.drawRange.count, detailed.index.count);
  assert.ok(detailed.index.count < original.index.count * 1.75);
  const originalIndices = detailed.index.array.slice();
  animateCrowd(c, 2, paths, camera, pavement, new T.Vector3(-1, 0, 0));
  assert.ok(detailed.drawRange.count < detailed.index.count / 2);
  run(2);
  assert.deepEqual(detailed.index.array, originalIndices);
  assert.ok(detailed.attributes.position.array.every(Number.isFinite));
  assert.ok(detailed.attributes.normal.array.every(Number.isFinite));
  const joints = new Set(detailed.attributes.skinIndex.array);
  assert.equal(joints.size, skeleton.bones.length);
  assert.ok(c.actors[0].phone.position.y > 0);
  assert.ok(c.actors[1].phone.position.y < 0);
  const idle = c.actors[1].body.quaternion.clone();
  run(2.5);
  assert.ok(idle.angleTo(c.actors[1].body.quaternion) > 0.001);
  options.quality = 'Low';
  run(2);
  assert.equal(c.mesh.geometry, original);
  options.quality = 'High';
  run(2);
  assert.equal(c.mesh.geometry, detailed);
  c.dispose();
});

test('earlier routes ignore v007 graphics preferences', () => {
  const options = { quality: 'High' };
  const c = buildCrowd(false, options);
  const original = c.mesh.geometry;
  animateCrowd(c, 1, paths, camera, pavement);
  assert.equal(c.mesh.geometry, original);
  assert.equal(c.mesh.skeleton.bones.length, 26 * 12);
  c.dispose();
});

test('all presets use the same grounded fall, tucked legs and rise without extra draws or floating props', (t) => {
  const options = { quality: 'Low' };
  const crowd = buildCrowd(true, options);
  t.after(() => crowd.dispose());
  const skeleton = crowd.mesh.skeleton;
  const fall = { strength: 0.9, duration: 2.93, dx: 0.6, dz: 0.8 };
  const path = {
    id: 'hit',
    speed: 1.3,
    at: (age) => ({
      x: 2,
      z: 1,
      yaw: 0.52,
      moving: false,
      fall: age < fall.duration ? { ...fall, age } : undefined,
    }),
  };
  const actor = crowd.actors[0];
  const height = ({ x, y, z }) => (y - 0.14 - pavement(x, z)) / actor.scale;
  const positions = [];
  for (const quality of ['Low', 'Medium', 'High']) {
    options.quality = quality;
    const sample = (age) => animateCrowd(crowd, age, [path], camera, pavement);
    let previous;
    for (let frame = 0; frame < fall.duration * 60; frame++) {
      const age = frame / 60;
      sample(age);
      assert.equal(actor.path, path);
      assert.equal(crowd.mesh.skeleton, skeleton);
      assert.equal(crowd.shade.count, 3);
      assert.ok(actor.phone.position.y < 0 && actor.canopy.position.y < 0);
      assert.ok(height(actor.body.position) > 0.14);
      assert.ok(height(actor.head.position) > 0.14);
      if (previous) assert.ok(previous.distanceTo(actor.head.position) < 0.15);
      previous = actor.head.position.clone();
      for (const limb of actor.limbs) {
        for (const [a, b, length] of [
          [limb.thigh, limb.shin, 0.426],
          [limb.shin, limb.foot, 0.426],
          [limb.arm, limb.wrist, 0.309],
        ]) {
          assert.ok(Math.abs(a.position.distanceTo(b.position) / actor.scale - length) < 1e-5);
        }
        assert.ok(height(limb.foot.position) > 0.08);
        const hand = new T.Vector3(0, -0.35, 0)
          .multiplyScalar(actor.scale)
          .applyQuaternion(limb.wrist.quaternion)
          .add(limb.wrist.position);
        assert.ok(height(hand) > 0);
      }
      if (frame === 54) {
        assert.ok(height(actor.body.position) < 0.19);
        assert.ok(height(actor.head.position) < 0.31);
        const axis = actor.head.position.clone().sub(actor.body.position);
        assert.ok(axis.x * fall.dx + axis.z * fall.dz > 0.56 * actor.scale);
        positions.push(actor.head.position.toArray());
      }
    }
    assert.ok(height(actor.head.position) > 1.44);
    sample(fall.duration);
    assert.ok(actor.phone.position.y > 0);
  }
  assert.deepEqual(positions[0], positions[1]);
  assert.deepEqual(positions[0], positions[2]);
});

test('light contact gives a balancing step and keeps the reacting actor in a crowded view', (t) => {
  const c = buildCrowd(true, { quality: 'High' });
  t.after(() => c.dispose());
  const hit = {
    id: 'stumble',
    speed: 1.3,
    at: (age) => ({ x: 45, z: 1, yaw: 0, fall: { age, duration: 0.85, strength: 0.14, dx: 1, dz: 0 } }),
  };
  const forward = new T.Vector3(-1, 0, 0);
  animateCrowd(c, 0, [hit], camera, pavement, forward);
  const body = c.actors[0].body;
  const start = body.position.y;
  const drawn = c.mesh.geometry.drawRange.count;
  assert.ok(drawn > 0);
  animateCrowd(c, 0.21, [...paths, hit], camera, pavement, forward);
  assert.equal(c.actors[0].path, hit);
  assert.ok(body.position.y < start - 0.06 && body.position.y > start - 0.16);
  assert.ok(c.mesh.geometry.drawRange.count > drawn);
  const [left, right] = c.actors[0].limbs;
  assert.ok(Math.abs(left.foot.position.y - right.foot.position.y) > 0.06);
  animateCrowd(c, 0.85, [hit], camera, pavement, forward);
  assert.equal(c.mesh.geometry.drawRange.count, drawn);
  assert.ok(Math.abs(body.position.y - start) < 1e-5);
});

test('a corner strike rolls the shoulders in the direction of torque and keeps the limbs grounded on a curb', (t) => {
  const c = buildCrowd(true, { quality: 'High' });
  t.after(() => c.dispose());
  const curb = (x, z) => (x + z > 0.11 ? 0.112 : 0);
  const actor = c.actors[0];
  let spin = 1;
  const path = {
    id: 'side',
    speed: 1.2,
    at: (age) => ({ x: 0, z: 0, yaw: 0, fall: { age, duration: 3, strength: 1, spin, dx: 0, dz: -1 } }),
  };
  function shoulderAxis() {
    animateCrowd(c, 0.27, [path], camera, curb);
    const [left, right] = actor.limbs;
    return right.arm.position.y - left.arm.position.y;
  }
  const turn = shoulderAxis();
  spin = -1;
  assert.ok(Math.abs(turn) > 0.1);
  assert.ok(Math.abs(shoulderAxis() + turn) < 1e-6);
  const above = ({ x, y, z }) => (y - 0.14 - curb(x, z)) / actor.scale;
  for (let frame = 0; frame < 180; frame++) {
    animateCrowd(c, frame / 60, [path], camera, curb);
    assert.ok(above(actor.head.position) > 0.13);
    for (const limb of actor.limbs) {
      const hand = new T.Vector3(0, -0.37, 0)
        .multiplyScalar(actor.scale)
        .applyQuaternion(limb.wrist.quaternion)
        .add(limb.wrist.position);
      assert.ok(above(hand) > 0);
      assert.ok(above(limb.foot.position) > 0.08);
      const length = limb.shin.position.distanceTo(limb.foot.position) / actor.scale;
      assert.ok(Math.abs(length - 0.426) < 1e-5);
    }
  }
});
