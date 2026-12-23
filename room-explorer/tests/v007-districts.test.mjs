import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { runnerImport } from 'vite';

const {
  module: { district, glazingFor },
} = await runnerImport('./components/v005/buildings/footprints.ts');
const options = {
  environments: { inline: { resolve: { noExternal: ['@react-three/fiber'], mainFields: ['module'] } } },
  oxc: { jsx: { runtime: 'automatic' } },
};
const {
  module: { architecture },
} = await runnerImport('./components/v006/Architecture.tsx', options);
const {
  module: { streetscape },
} = await runnerImport('./components/v007/Streetscape.tsx', options);
const {
  module: { district: neighborhood },
} = await runnerImport('./lib/v007/extent.ts');

const terminal = 'Logan Airport';
test('Terminal Road uses glazed commercial walls at both heights with preserved survey geometry', () => {
  const { buildings } = JSON.parse(gunzipSync(readFileSync('public/v007/city.gz')));
  const sites = buildings.filter((b) => b.path.some(([x, z]) => Math.hypot(x - 1648.77, z + 5694.99) < 190));
  assert.ok(sites.some((b) => b.height > 34) && sites.some((b) => b.height < 12));
  const old = district(sites, [], {});
  const next = district(sites, [], {}, undefined, neighborhood);
  const lots = (model) => model.tiles.flatMap((t) => t.lots);
  const outline = ({ top, path }) => [top, path];
  assert.deepEqual(lots(next).map(outline), lots(old).map(outline));
  assert.ok(lots(old).some((b) => !b.tower));
  assert.ok(lots(next).every((b) => b.tower && b.glazing === 'terminal'));
  old.roofMat.dispose();
  next.roofMat.dispose();
});

const site = {
  id: 'sample',
  height: 19,
  path: [
    [0, 0],
    [25, 0],
    [25, 26],
    [0, 26],
  ],
};
test('district, footprint and use select finishes without replacing listed houses', () => {
  assert.equal(glazingFor(site, 'Seaport'), 'harbor');
  assert.equal(glazingFor(site, 'Downtown'), 'offices');
  assert.equal(glazingFor({ ...site, height: 8 }, 'Seaport'), undefined);
  const lot = (region, entries = []) => {
    const d = district([site], entries, {}, undefined, () => region);
    d.roofMat.dispose();
    return d.tiles[0].lots[0];
  };
  assert.notEqual(lot('Back Bay').clay, lot('Beacon Hill').clay);
  assert.equal(lot(terminal, [{ buildingId: site.id, kind: 'house' }]).tower, false);
});

function blocks(positions, v007 = true) {
  const buildings = positions.map((x, i) => ({
    ...site,
    id: 'site' + i,
    path: site.path.map(([u, z]) => [u + x, z]),
  }));
  const paint = Object.fromEntries(
    ['brick', 'trim', 'skyline', 'window', 'store', 'text', 'light', 'brass'].map((k) => [
      k,
      new T.MeshBasicMaterial(),
    ]),
  );
  const view = architecture({ buildings, ground: () => 5, v007, region: () => terminal }, [], paint);
  return { view, paint };
}

test('fast travel streams outer blocks first as skyline then as glazed walls with stable door positions', () => {
  const { view, paint } = blocks([0, 85, 139]);
  const count = () => {
    let shells = 0,
      far = 0;
    view.group.traverseVisible((o) => {
      if (o.material === paint.skyline) shells++;
      if (o.name === 'Distant façades and rooftops') far += o.geometry.drawRange.count / 30;
    });
    return [shells, far];
  };
  const lobby = () => {
    let matrices;
    view.group.traverseVisible((o) => {
      if (o.material === paint.window && o.instanceMatrix.array[12] < 50) matrices = o.instanceMatrix.array;
    });
    assert.ok(matrices?.length);
    return matrices.slice();
  };
  view.update(0, 0);
  assert.deepEqual(count(), [1, 2]);
  const doors = lobby();
  view.update(0, 0);
  assert.deepEqual(count(), [2, 1]);
  view.update(0, 0);
  assert.deepEqual(count(), [3, 0]);
  view.update(-22, 0);
  assert.deepEqual(count(), [3, 0]);
  view.update(-45, 0);
  assert.deepEqual(count(), [2, 1]);
  view.update(-63, 0);
  assert.deepEqual(lobby(), doors);
  view.dispose();
  Object.values(paint).forEach((m) => m.dispose());
});

test('stationary quality changes stream solid trim and walls without holes or duplicate skyline', () => {
  for (const v007 of [true, false]) {
    const { view, paint } = blocks([37, 64, 130, 186], v007);
    const settle = (quality) => {
      let walls, trim;
      for (let frame = 0; frame < 6; frame++) {
        view.update(0, 0, quality);
        let far = 0;
        walls = trim = 0;
        view.group.traverseVisible((o) => {
          if (o.material === paint.skyline || o.material === paint.brick) walls++;
          if (o.material === paint.trim && o.geometry.index.count === 36) trim++;
          if (o.name === 'Distant façades and rooftops') far += o.geometry.drawRange.count / 30;
        });
        assert.equal(walls + far, 4);
      }
      return [walls, trim];
    };
    const baseline = settle('Medium');
    if (v007) assert.deepEqual(baseline, [3, 1]);
    assert.deepEqual(settle('High'), v007 ? [4, 2] : baseline);
    assert.deepEqual(settle('Low'), v007 ? [2, 0] : baseline);
    assert.deepEqual(settle('Medium'), baseline);
    view.dispose();
    Object.values(paint).forEach((m) => m.dispose());
  }
});

test('street fixtures extend their range and cast shadows on High, Low unloads the tile layer', () => {
  let scans = 0,
    disposals = 0;
  const layer = {
    cells: new Map(),
    scan() {
      scans++;
      this.cells.set('0/0', [
        ['canopy', 'sample', 0],
        ['cover', 147, 1, 0],
      ]);
    },
    changed: () => false,
    dispose() {
      disposals++;
      this.cells.clear();
    },
  };
  const fronts = new Map([['sample', { building: site, door: [12, 0], yaw: 0 }]]);
  const view = streetscape({ ground: () => 1, region: () => 'Beacon Hill', fronts }, layer);
  const draw = (quality) => {
    view.refresh({ pos: [0, 0], homes: [] }, quality);
    let total = 0,
      shadows = 0;
    view.group.traverseVisible((o) => {
      if (!o.isInstancedMesh) return;
      total += o.count;
      if (o.castShadow) shadows += o.count;
    });
    return [total, shadows];
  };
  assert.deepEqual(draw('Medium'), [1, 0]);
  assert.deepEqual(draw('High'), [3, 2]);
  assert.deepEqual(draw('Low'), [0, 0]);
  assert.deepEqual(draw('Low'), [0, 0]);
  assert.equal(disposals, 1);
  assert.equal(scans, 2);
  assert.deepEqual(draw('Medium'), [1, 0]);
  view.dispose();
});

test('High uses one live switch for deep window reveals, stone trim, masonry and distant glass', async () => {
  const {
    module: { makePaint },
  } = await runnerImport('./components/v005/buildings/materials.ts');
  const {
    module: { lightWindows },
  } = await runnerImport('./components/v006/architecture/windows.ts');
  const {
    module: { detailedFacades },
  } = await runnerImport('./components/v006/architecture/facades.ts');
  const {
    module: { horizonMaterial },
  } = await runnerImport('./components/v006/architecture/horizon.ts');
  const textures = Array.from({ length: 6 }, () => new T.Texture());
  const old = globalThis.document;
  // The sign atlas only needs text metrics in this shader assembly check.
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ canvas: {}, measureText: () => ({ width: 7 }), fillText() {} }),
    }),
  };
  let paint;
  try {
    paint = lightWindows(makePaint(textures.slice(0, 3), textures[3], textures.slice(4), true));
  } finally {
    if (old) globalThis.document = old;
    else delete globalThis.document;
  }
  const assemble = (mat) => {
    const { vertexShader, fragmentShader } = mat.isMeshBasicMaterial
      ? T.ShaderLib.basic
      : T.ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    mat.onBeforeCompile(shader);
    return shader;
  };
  const high = { value: 0 };
  const horizon = horizonMaterial(high);
  for (const mat of Object.values(paint)) assert.equal(assemble(mat).uniforms.closeDetail, undefined);
  detailedFacades(paint, high);
  const shaders = [paint.brick, paint.trim, paint.skyline, paint.window, horizon].map(assemble);
  for (const shader of shaders) {
    assert.equal(shader.uniforms.closeDetail, high);
    assert.match(shader.fragmentShader, /if\(closeDetail/);
    assert.equal(shader.fragmentShader.match(/#include <opaque_fragment>/g).length, 1);
  }
  assert.match(shaders[1].vertexShader, /vCourse=/);
  assert.match(shaders[3].fragmentShader, /roomLight\(address/);
  assert.match(shaders[4].fragmentShader, /clearAir/);
  const classic = horizonMaterial();
  assert.doesNotMatch(assemble(classic).fragmentShader, /closeDetail|clearAir/);
  classic.dispose();
  const view = architecture({ buildings: [], ground: () => 0, v007: true }, [], paint, high);
  view.update(0, 0, 'High');
  for (const shader of shaders) assert.equal(shader.uniforms.closeDetail.value, 1);
  const crown = view.group.getObjectByName('Rooftop equipment');
  assert.ok(crown.visible);
  assert.match(assemble(crown.material).vertexShader, /roofPosition=\(instanceMatrix/);
  view.update(0, 0, 'Low');
  for (const shader of shaders) assert.equal(shader.uniforms.closeDetail.value, 0);
  assert.equal(crown.visible, false);
  view.dispose();
  horizon.dispose();
  paint.text.map.dispose();
  Object.values(paint).forEach((m) => m.dispose());
  textures.forEach((t) => t.dispose());
});

test('High skyline equipment sits on solid roofs and follows the visible survey after travel', async () => {
  const {
    module: { rooftops },
  } = await runnerImport('./components/v006/architecture/rooftops.ts');
  const tower = { ...site, top: 72, seed: 1, tower: true, grade: { floor: 8 } };
  const court = {
    ...tower,
    path: [
      [50, 10],
      [50, 40],
      [55, 40],
      [55, 15],
      [75, 15],
      [75, 40],
      [80, 40],
      [80, 10],
    ],
  };
  const plants = rooftops([{ lots: [tower, court] }]);
  plants.update(new T.Vector2(0, 0));
  assert.equal(plants.mesh.count, 5);
  const m = new T.Matrix4();
  for (let i = 0; i < plants.mesh.count; i++) {
    plants.mesh.getMatrixAt(i, m);
    const bounds = new T.Box3()
      .setFromBufferAttribute(plants.mesh.geometry.attributes.position)
      .applyMatrix4(m);
    assert.ok(
      bounds.min.y >= 79.91 && bounds.min.x > 0 && bounds.max.x < 25 && bounds.min.z > 0 && bounds.max.z < 26,
    );
  }
  plants.update(new T.Vector2(1800, 1800));
  assert.equal(plants.mesh.count, 0);
  plants.mesh.geometry.dispose();
  plants.mesh.material.dispose();
  plants.mesh.dispose();
});
