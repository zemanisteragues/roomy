import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Object3D, Vector3 } from 'three';
import { runnerImport } from 'vite';

const {
  module: { grandTourer, alloy },
} = await runnerImport('./components/v006/vehicle/body.ts');
const {
  module: { updateFinish },
} = await runnerImport('./components/v006/vehicle/finish.ts');
const {
  module: { halfLength, halfWidth },
} = await runnerImport('./lib/v005/traffic.ts');

test('Boston GT and wheel contacts fit the driving collision envelope', () => {
  const { shell, track, axle, radius } = grandTourer();
  const wheel = alloy();
  shell.computeBoundingBox();
  wheel.computeBoundingBox();
  const { min, max } = shell.boundingBox;
  assert.ok(min.x >= -halfWidth && max.x <= halfWidth);
  assert.ok(min.z >= -halfLength && max.z <= halfLength);
  assert.ok(min.y > 0);
  assert.equal(radius + radius * wheel.boundingBox.min.y, 0);
  assert.ok(track + radius * wheel.boundingBox.max.x < halfWidth);
  assert.ok(axle + radius < halfLength);
  for (const geo of [shell, wheel]) {
    for (const attr of Object.values(geo.attributes)) assert.ok(attr.array.every(Number.isFinite));
    geo.dispose();
  }
});

test('the rear window receives exterior light and brake circuits are separate', () => {
  const { shell } = grandTourer();
  const { finish, position, normal } = shell.attributes;
  const lamps = new Set();
  let glass = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const channel = finish.getZ(i);
    if (channel === -2 && Math.abs(x) < 0.56 && z > 0.7) {
      assert.ok(normal.getY(i) > 0 && normal.getZ(i) > 0, 'Rear glass shadow bias points into the car');
      glass++;
    }
    if (channel >= 2) {
      assert.ok(z > 0);
      lamps.add(y > 1 ? 'high stop' : (x < 0 ? 'left ' : 'right ') + channel);
    }
  }
  assert.ok(glass > 0);
  assert.deepEqual(
    lamps,
    new Set(['left 2', 'right 2', 'left 3', 'right 3', 'left 4', 'right 4', 'high stop']),
  );
  shell.dispose();
});

test('cruising cannot flash the brake lamps, and reflections follow signed travel', () => {
  const state = new Vector3();
  for (let i = 0; i < 150; i++) {
    updateFinish(state, false, i % 2 ? 15 : 14.94, 0.22, 1 / 60);
    assert.equal(state.x, 0);
    assert.equal(state.y, 0);
  }
  const phase = state.z;
  updateFinish(state, true, 0, 0, 0.12);
  assert.ok(state.x > 0.9 && state.z === phase);
  updateFinish(state, false, -1, -0.2, 0.2);
  assert.ok(state.x < 0.01 && state.y > 0.9 && state.z < phase);
});

const {
  module: { suspension, wheelTravel, wheelAngle },
} = await runnerImport('./components/v006/vehicle/ride.ts');
const {
  module: { headlights, lampStrength, lowBeam, projectLights, trafficLenses },
} = await runnerImport('./components/v006/vehicle/lights.ts');

test('the shell settles under brakes, rolls away from a turn and levels after a stop', () => {
  const body = new Object3D();
  const ride = suspension(1.38, 0.81);
  ride.update(body, 15, 0, 1 / 60);
  for (let i = 1; i <= 60; i++) {
    ride.update(body, 15 - i / 6, 0.48, 1 / 60);
    const { x, z } = body.rotation;
    assert.ok(x < 0 && z < 0);
    assert.ok(Math.abs(x) * 1.38 + Math.abs(z) * 0.81 < 0.024);
  }
  for (let i = 0; i < 120; i++) ride.update(body, 0, 0, 1 / 60);
  assert.ok(Math.abs(body.rotation.x) + Math.abs(body.rotation.z) < 1e-6);
  ride.update(body, 14, 0.5, 1 / 60, true);
  assert.equal(body.rotation.x, 0);
});

test('the inside wheel turns more sharply, and wheel travel follows individual bumps', () => {
  const a = wheelAngle(0.4, -0.81, 2.76),
    b = wheelAngle(0.4, 0.81, 2.76);
  assert.ok(a > 0.4 && b < 0.4);
  assert.equal(a, -wheelAngle(-0.4, 0.81, 2.76));
  const pose = new Matrix4().makeRotationY(Math.PI / 2).setPosition(33, 7.004, 54);
  const crown = (x, z) => 7 + (x - 33) * (z - 54) * 0.012;
  assert.ok(wheelTravel(pose, 0.81, -1.38, crown) > 0);
  assert.ok(wheelTravel(pose, 0.81, 1.38, crown) < 0);
  assert.ok(wheelTravel(pose, 0.81, 1.38, () => 6) > -0.07);
});

test('dipped beams follow the car and turn off when parked without changing the light count', () => {
  const driving = {
    night: { value: 0 },
    dusk: { value: 0 },
    fog: { value: 0 },
    rain: { value: 0 },
    snow: { value: 0 },
  };
  assert.equal(lampStrength(driving), 0);
  driving.fog.value = 1;
  assert.ok(lampStrength(driving) > 0);
  driving.night.value = 1;
  assert.equal(lampStrength(driving), 1);
  const shader = { fragmentShader: '#include <opaque_fragment>', uniforms: {} };
  headlights(shader);
  const projection = lowBeam();
  const pose = new Matrix4().makeRotationY(1.5).setPosition(-152, 8, 34);
  const effects = new Vector3(0.7, 0.1, 0);
  projectLights(pose, effects);
  projection.update();
  projection.root.updateMatrixWorld();
  const [spot] = projection.root.children;
  assert.ok(spot.isSpotLight && !spot.castShadow);
  const target = spot.target.getWorldPosition(new Vector3()).applyMatrix4(shader.uniforms.roadToCar.value);
  assert.ok(target.z < -10 && target.y < spot.position.y);
  assert.equal(shader.uniforms.lamps.value.y, effects.x);
  projectLights(null, effects);
  projection.update();
  assert.equal(shader.uniforms.lamps.value.length(), 0);
  assert.equal(spot.intensity, 0);
  assert.ok(spot.visible);
  projection.dispose();
});

test('all NPC head and tail lamps are batched, including brake states', () => {
  const group = trafficLenses(8);
  const size = { w: 0.95, l: 2.2, headY: 0.65, tailY: 0.83 };
  for (let i = 0; i < 3; i++) group.draw(new Matrix4().makeTranslation(i * 6, 0, 0), size, i === 1);
  group.upload();
  const { mesh } = group;
  const dims = mesh.geometry.attributes.vehicleSize;
  assert.equal(mesh.count, 3);
  assert.ok(dims.getX(0) > 0 && dims.getX(1) < 0);
  assert.equal(mesh.geometry.index.count, 4 * 6);
  assert.deepEqual(dims.updateRanges, [{ start: 0, count: 12 }]);
  mesh.geometry.dispose();
  mesh.material.dispose();
  mesh.dispose();
});
