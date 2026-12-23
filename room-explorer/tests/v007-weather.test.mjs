import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { runnerImport } from 'vite';

const {
  module: { weathering, settleWeather, groundCover },
} = await runnerImport('./components/v006/ground/foliage.ts');
const {
  module: { surface },
} = await runnerImport('./components/v006/ground/paint.ts');

test('puddles and snow persist after precipitation stops, then recede on a frame-rate independent clock', () => {
  const { standingRain, snowPack, breezeTime } = weathering;
  const storm = { rain: { value: 1 }, snow: { value: 0 } };
  const dry = { rain: { value: 0 }, snow: { value: 0 } };
  const snow = { rain: { value: 0 }, snow: { value: 1 } };
  function timeline(rate) {
    standingRain.value = snowPack.value = breezeTime.value = 0;
    let s = 0;
    function play(seconds, conditions) {
      for (let i = 0; i < rate * seconds; i++) settleWeather(++s / rate, conditions);
    }
    play(2, storm);
    const rain = standingRain.value;
    play(1, dry);
    const drying = standingRain.value;
    play(2, snow);
    const dusting = snowPack.value;
    play(4, snow);
    const accumulation = snowPack.value;
    play(18, dry);
    return [rain, drying, dusting, accumulation, standingRain.value, snowPack.value];
  }
  const slow = timeline(20),
    fast = timeline(120);
  for (let i = 0; i < slow.length; i++) assert.ok(Math.abs(slow[i] - fast[i]) < 1e-6);
  const [rain, drying, dusting, accumulation, melted, dried] = slow;
  assert.ok(rain > 0.9 && drying > 0 && drying < rain);
  assert.ok(dusting >= 0.5 && accumulation > dusting);
  assert.ok(melted === 0 && dried === 0);
});

test('living streets use one weather program on pavement and decks, while v006 keeps its original inputs', () => {
  const images = Array.from({ length: 6 }, () => new T.Texture());
  const original = surface(images, images[0], images[1]);
  const outside = surface(images, images[0], images[1], true);
  assert.notEqual(original.customProgramCacheKey(), outside.customProgramCacheKey());
  const shader = () => ({
    uniforms: {},
    vertexShader: T.ShaderLib.standard.vertexShader,
    fragmentShader: T.ShaderLib.standard.fragmentShader,
  });
  const plain = shader(),
    wet = shader(),
    bridge = shader();
  original.onBeforeCompile(plain);
  outside.onBeforeCompile(wet);
  outside.onBeforeCompile(bridge);
  assert.ok(!plain.uniforms.standingRain);
  assert.equal(plain.uniforms.finePavement, undefined);
  assert.equal(wet.uniforms.finePavement, bridge.uniforms.finePavement);
  assert.equal(wet.uniforms.finePavement.value, false);
  assert.match(wet.fragmentShader, /finePavement \? 1\.-smoothstep\(10\.,32\.,dist\)/);
  assert.match(wet.fragmentShader, /textureGrad\(ridges,course,du,dv\)/);
  assert.ok(wet.uniforms.standingRain && wet.uniforms.breezeTime && wet.uniforms.weatherNight);
  assert.ok(wet.fragmentShader.includes('float tunnelShade(vec2'));
  assert.ok(wet.fragmentShader.includes('roadToCar'));
  original.dispose();
  outside.dispose();
  for (const map of images) map.dispose();
});

test('new grass and foliage patches share a batch and stay above raised sidewalks', () => {
  const sheet = new T.Texture();
  const city = {
    v007: true,
    ground: () => 9,
    pavement: () => 9.13,
    clearOfRoad: () => true,
    walkable: () => true,
  };
  const plants = groundCover(city, sheet);
  const [grass, litter, shrubs] = plants.meshes;
  assert.equal(grass.material, shrubs.material);
  plants.plant({ x: 2, z: 2, street: 'Newbury St', yaw: 0.2 }, () => 0.4, 10);
  const m = new T.Matrix4();
  grass.getMatrixAt(0, m);
  assert.ok(Math.abs(m.elements[13] - 9.13) < 0.0001);
  litter.getMatrixAt(0, m);
  assert.ok(m.elements[13] > 9.13);
  for (let i = 0; i < 20; i++) plants.plant({ x: i * 2, z: 3, yaw: 0.3 }, () => 0.42, 100);
  assert.ok(shrubs.count > 0);
  for (const mesh of plants.meshes) {
    assert.ok(mesh.count <= mesh.instanceMatrix.count);
    mesh.dispose();
    mesh.geometry.dispose();
  }
  for (const material of new Set(plants.meshes.map((m) => m.material))) material.dispose();
  sheet.dispose();
});

test('High grass follows sloped ground, leaves the sidewalk clear and stays anchored after travel', async () => {
  const {
    module: { lawn },
  } = await runnerImport('./components/v006/ground/lawn.ts');
  const field = new Uint8Array(128 * 128).fill(255);
  // This tile has a 2 m path along its west edge.
  for (let j = 0; j < 128; j++) field.fill(0, j * 128, j * 128 + 4);
  const grade = (x, z) => 4 + x * 0.06 - z * 0.03;
  const { mesh, update, dispose } = lawn(grade, (u, v) => (u === 0 && v === 0 ? field : undefined));
  update(new T.Vector3(16, 7, 16));
  assert.ok(mesh.count > 3000 && mesh.count <= 4096);
  const m = new T.Matrix4(),
    corner = new T.Vector3();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    assert.ok(m.elements[12] >= 2);
    corner.set(0.2, 0, -0.2).applyMatrix4(m);
    assert.ok(Math.abs(corner.y - grade(corner.x, corner.z)) < 1e-5);
  }
  const first = mesh.instanceMatrix.array.slice(0, 16);
  const version = mesh.instanceMatrix.version;
  update(new T.Vector3(17, 8, 16));
  assert.equal(mesh.instanceMatrix.version, version);
  update(new T.Vector3(-500, 8, 80));
  assert.equal(mesh.count, 0);
  update(new T.Vector3(16, 7, 16));
  assert.deepEqual(mesh.instanceMatrix.array.slice(0, 16), first);
  dispose();
});

test('only v007 foliage and harbor respond to the High setting and moving sun', async () => {
  const {
    module: { ocean },
  } = await runnerImport('./components/v006/ground/garden.ts');
  const {
    module: { leavesMaterial },
  } = await runnerImport('./components/v006/ground/foliage.ts');
  const sky = new T.Texture();
  for (const v007 of [false, true]) {
    const water = ocean(
      {
        v007,
        land: Array(32).fill([
          [0, 0],
          [1, 0],
          [0, 1],
        ]),
        onLand: () => true,
      },
      sky,
    );
    const [sea, pond] = water.meshes;
    assert.equal(sea.material, pond.material);
    water.update(11);
    assert.equal(sea.material.uniforms.time.value, 11);
    assert.equal(sea.material.fragmentShader.includes('vec3 halfRay=normalize(v+sunlight)'), v007);
    assert.equal(sea.material.fragmentShader.includes('detailed ? .48'), v007);
    const leaves = leavesMaterial(sky, false, v007);
    const shader = {
      uniforms: {},
      vertexShader: T.ShaderLib.lambert.vertexShader,
      fragmentShader: T.ShaderLib.lambert.fragmentShader,
    };
    leaves.onBeforeCompile(shader);
    assert.equal(shader.fragmentShader.includes('canopyDepth'), v007);
    assert.equal(!!shader.uniforms.sunlight, v007);
    if (v007) {
      assert.equal(shader.uniforms.detailed.value, false);
      assert.ok(Math.abs(sea.material.uniforms.sunlight.value.length() - 1) < 1e-6);
    }
    leaves.dispose();
    for (const mesh of water.meshes) {
      mesh.geometry.dispose();
      if (mesh.isInstancedMesh) mesh.dispose();
    }
    for (const material of new Set(water.meshes.map((m) => m.material))) material.dispose();
  }
  sky.dispose();
});
