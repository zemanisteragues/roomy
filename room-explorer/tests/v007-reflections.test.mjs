import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { runnerImport } from 'vite';

// One module graph lets the tests change the same live settings the probe reads.
const entry = 'virtual:reflection-test';
const {
  module: { streetReflection, preferences, changeGarage },
} = await runnerImport(entry, {
  plugins: [
    {
      name: 'reflection-test',
      resolveId: (id) => (id === entry ? entry : null),
      load(id) {
        if (id === entry)
          return `
            export { streetReflection } from '/components/v007/reflections.ts';
            export { preferences } from '/lib/v007/preferences.ts';
            export { changeGarage } from '/lib/v007/vehicle.ts';
          `;
      },
    },
  ],
});

function fixture(t, touch = false) {
  preferences.quality = 'High';
  changeGarage({ view: 'Chase' });
  const probe = streetReflection(touch);
  const scene = new T.Scene();
  const car = new T.Group();
  scene.add(car);
  const background = new T.Color(0xabcdee);
  scene.background = background;
  const previous = new T.WebGLRenderTarget(32, 32);
  t.after(() => {
    probe.dispose();
    previous.dispose();
  });
  const captures = [];
  const gl = {
    target: previous,
    shadowMap: { needsUpdate: true },
    getRenderTarget() {
      return this.target;
    },
    setRenderTarget(target) {
      this.target = target;
    },
    render(world, camera) {
      assert.equal(world, scene);
      assert.ok(camera instanceof T.PerspectiveCamera);
      assert.equal(this.target.texture, probe.uniforms.blockMap.value);
      assert.equal(car.visible, false);
      assert.equal(scene.background, null);
      assert.equal(this.shadowMap.needsUpdate, false);
      captures.push([this.target.width, this.target.height]);
      if (this.error) throw this.error;
    },
  };
  const update = (dt = 0, paused = false, active = true) => probe.update(gl, scene, car, active, paused, dt);
  return { update, captures, gl, car, scene, background, previous, enabled: probe.uniforms.useProbe };
}

test('only an active, visible car outside the cockpit uses High reflections', (t) => {
  const { update, captures, enabled, car, scene } = fixture(t);
  for (const quality of ['Low', 'Medium']) {
    preferences.quality = quality;
    update(1);
  }
  preferences.quality = 'High';
  update(1, false, false);
  car.visible = false;
  update(1);
  car.visible = true;
  scene.visible = false;
  update(1);
  scene.visible = true;
  assert.equal(captures.length, 0);
  update();
  assert.equal(enabled.value, true);
  changeGarage({ view: 'Cockpit' });
  update(1);
  assert.equal(enabled.value, false);
  assert.equal(captures.length, 1);
  changeGarage({ view: 'Hood' });
  update();
  assert.equal(captures.length, 2);
  preferences.quality = 'Medium';
  update(1);
  assert.equal(enabled.value, false);
});

for (const [touch, hz, size] of [
  [false, 15, [384, 216]],
  [true, 9, [256, 144]],
]) {
  test(`${touch ? 'touch' : 'desktop'} probe refreshes at ${hz} Hz and freezes on pause`, (t) => {
    const { update, captures } = fixture(t, touch);
    update();
    update(1 / hz - 0.001);
    assert.deepEqual(captures, [size]);
    update(0.002);
    update(2, true);
    assert.equal(captures.length, 2);
    update(1 / hz);
    assert.equal(captures.length, 3);
    changeGarage({ view: 'Hood' });
    update();
    assert.equal(captures.length, 4, 'switching to the hood immediately captures the forward view');
  });
}

test('a failed probe restores the scene and renderer before propagating the error', (t) => {
  const { update, gl, car, scene, background, previous, enabled } = fixture(t);
  gl.error = new Error('probe failure');
  assert.throws(() => update(), gl.error);
  assert.equal(enabled.value, false);
  assert.equal(gl.getRenderTarget(), previous);
  assert.equal(gl.shadowMap.needsUpdate, true);
  assert.equal(scene.background, background);
  assert.equal(car.visible, true);
});
