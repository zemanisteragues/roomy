import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { advanceSky, atmosphere, defaults, parseSky, skySettings },
} = await runnerImport('./lib/v006/atmosphere.ts');
const {
  module: { frameBudget },
} = await runnerImport('./lib/v006/quality.ts');

test('Boston resumes saved conditions safely and pauses the clock in menus', () => {
  assert.deepEqual(parseSky('bad JSON'), defaults);
  assert.deepEqual(parseSky('{"hour":24,"weather":"other","cycle":1}'), defaults);
  const night = { hour: 23.99, weather: 'snow', cycle: true };
  assert.deepEqual(parseSky(JSON.stringify(night)), night);
  Object.assign(skySettings, night);
  advanceSky(2, true, true);
  assert.equal(skySettings.hour, 23.99);
  assert.equal(atmosphere.night.value, 1);
  assert.equal(atmosphere.snow.value, 1);
  advanceSky(0.6);
  assert.ok(Math.abs(skySettings.hour - 0.01) < 1e-6);
  advanceSky(720);
  assert.ok(Math.abs(skySettings.hour - 0.01) < 1e-6);
});

test('material and lighting changes interpolate coherently even with a paused simulation', () => {
  Object.assign(skySettings, defaults);
  advanceSky(0, true);
  assert.equal(atmosphere.night.value, 0);
  Object.assign(skySettings, { hour: 22, weather: 'rain' });
  advanceSky(1 / 60, false, true);
  assert.ok(atmosphere.night.value > 0 && atmosphere.night.value < 1);
  assert.equal(atmosphere.night.value, atmosphere.rain.value);
  advanceSky(3, false, true);
  assert.equal(atmosphere.wet.value, 1);
  assert.equal(atmosphere.snow.value, 0);
  skySettings.weather = 'fog';
  advanceSky(3);
  assert.equal(atmosphere.fog.value, 1);
  assert.equal(atmosphere.rain.value, 0);
  Object.assign(skySettings, defaults);
  advanceSky(3);
  for (const v of Object.values(atmosphere)) assert.equal(v.value, 0);
});

test('adaptive resolution resists single spikes, responds to sustained load and recovers slowly', () => {
  const budget = frameBudget(false);
  const dt = (s, playing = true) => budget(s, 1440 * 900, playing);
  assert.equal(dt(0.095), 1);
  assert.equal(dt(2), 1);
  for (let i = 0; i < 200; i++) assert.equal(dt(0.031, false), 1);
  for (let i = 0; i < 65; i++) dt(0.033);
  const reduced = dt(0.016);
  assert.ok(reduced < 1);
  for (let i = 0; i < 170; i++) assert.equal(dt(0.016), reduced);
  for (let i = 0; i < 510; i++) dt(0.016);
  assert.equal(dt(0.016), 1);
  assert.ok(frameBudget(true)(0.016, 2000000, true) < 1);
});
