import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { runnerImport } from 'vite';

const {
  module: { surface },
} = await runnerImport('./components/v006/ground/paint.ts');

function assemble(t, living, next) {
  const textures = Array.from({ length: 8 }, () => new T.Texture());
  const m = surface(textures, textures[6], textures[7], living, next);
  t.after(() => {
    m.dispose();
    for (const texture of textures) texture.dispose();
  });
  const { vertexShader, fragmentShader } = T.ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  m.onBeforeCompile(shader);
  return { ...shader, key: m.customProgramCacheKey() };
}

test('v008 pavement uses a separate program while reusing street masks, textures and weather', (t) => {
  const old = assemble(t, false, false),
    wet = assemble(t, true, false),
    road = assemble(t, true, true);
  assert.equal(new Set([old.key, wet.key, road.key]).size, 3);
  assert.equal(assemble(t, false, true).fragmentShader, old.fragmentShader);
  assert.deepEqual(Object.keys(road.uniforms), Object.keys(wet.uniforms));
  for (const name of ['finePavement', 'standingRain', 'snowPack', 'weatherDusk', 'weatherNight', 'lamps']) {
    assert.equal(road.uniforms[name], wet.uniforms[name]);
  }
  const samples = (s) => s.match(/\btexture(?:2D|Grad|Lod)\(/g).length;
  assert.equal(samples(road.fragmentShader), samples(wet.fragmentShader));
  for (const text of [old.fragmentShader, wet.fragmentShader]) assert.doesNotMatch(text, /float sheet =/);
});

test('v008 uses the terrain normal before physical lighting, retaining headlamps and the High reflection mask', (t) => {
  const { fragmentShader: shader } = assemble(t, true, true);
  const chunks = [
    'float tunnelShade(vec2',
    'float sheet =',
    'float roughnessFactor=',
    'vec2 gx = dFdx(grooves)',
    '#include <lights_physical_fragment>',
    'material.specularColor =',
    '#include <lights_fragment_begin>',
    'vec3 ray = reflect(',
    'roadToCar * vec4(land',
    '#include <opaque_fragment>',
    'if (finePavement && sheet',
  ];
  let i = -1;
  for (const chunk of chunks) {
    assert.ok(shader.indexOf(chunk) > i, chunk + ' missing or out of order');
    i = shader.indexOf(chunk);
  }
  assert.equal(shader.match(/#include <opaque_fragment>/g).length, 1);
  assert.match(shader, /sheet \*= 1\.-snowDepth/);
  // Rain must stay outside the reserved .48 +/- .002 open water range.
  const match = shader.match(/gl_FragColor\.a = 1\.-film-(\.[0-9]+)\*step\((\.[0-9]+),film\)/);
  assert.ok(match);
  const [, skip, threshold] = match.map(Number);
  assert.ok(1 - threshold > 0.482 && 1 - threshold - skip < 0.478);
});
