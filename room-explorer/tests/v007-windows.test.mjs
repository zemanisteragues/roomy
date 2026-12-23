import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { runnerImport } from 'vite';

const {
  module: { windowScene, windowCrop },
} = await runnerImport('./components/v007/windowScene.ts');

test('apartment glass shares a floor-relative perspective and redraws only when the view changes', (t) => {
  const j = {
    home: { floor: 4, layout: { width: 10, rooms: [{ x: 0.5, y: 0.5, north: 90 }] } },
    roomIndex: 0,
    front: { door: [30, 20], yaw: 0, building: { id: 'home' } },
  };
  const city = {
    ground: () => 4,
    nearBuildings: () => [],
    land: [],
    nearStreets: () => [],
  };
  const hdr = new T.Texture();
  const view = windowScene(j, city, hdr);
  const eye = new T.PerspectiveCamera(67, 1.5, 0.05, 2000);
  eye.position.set(0, 1.5, 0);
  eye.updateMatrixWorld();
  const room = new T.Scene();
  const captured = [];
  const parent = new T.WebGLRenderTarget(100, 100);
  const gl = {
    target: parent,
    getDrawingBufferSize: (size) => size.set(2400, 1600),
    getRenderTarget() {
      return this.target;
    },
    setRenderTarget(target) {
      this.target = target;
    },
    shadowMap: { needsUpdate: true },
    render(scene, camera) {
      assert.notEqual(scene, room);
      assert.equal(this.target.texture, view.texture);
      assert.equal(this.target.width, 1360);
      assert.ok(!this.shadowMap.needsUpdate);
      assert.ok(camera.projectionMatrix.equals(eye.projectionMatrix));
      captured.push(camera.position.clone());
    },
  };
  t.after(() => {
    view.dispose();
    parent.dispose();
    hdr.dispose();
  });
  const render = () => view.render(gl, room, eye);
  render();
  render();
  assert.equal(captured.length, 1);
  assert.ok(captured[0].distanceTo(new T.Vector3(30, 4 + 3 * 3.3 + 1.5, 17)) < 1e-6);
  eye.position.x += 1.6;
  eye.updateMatrixWorld();
  render();
  assert.ok(captured[1].distanceTo(captured[0].clone().add(new T.Vector3(0, 0, 1.6))) < 1e-6);
  eye.fov = 80;
  eye.updateProjectionMatrix();
  render();
  assert.equal(captured.length, 3);
  j.traffic = { time: 0 };
  render();
  assert.equal(captured.length, 3);
  j.traffic.time = 0.12;
  render();
  assert.equal(captured.length, 4, 'A moving street must update even when the observer stands still');
  assert.equal(gl.getRenderTarget(), parent);
  assert.equal(gl.shadowMap.needsUpdate, true);
});

const {
  module: { windowPose, windowSite },
} = await runnerImport('./lib/v007/windowPose.ts');

test('a connected wing and a windowless first room still give the unit a street-facing outlook', () => {
  const wing = (id, x) => ({
    id,
    address: '28 Exeter St',
    height: 29,
    path: [
      [x, 0],
      [x + 8, 0],
      [x + 8, 20],
      [x, 20],
    ],
  });
  const host = wing('inside', 0);
  const city = {
    ground: () => 2.5,
    nearBuildings: () => [host, wing('outer', -8), wing('separate', 50)],
    roadWidth: () => 8.8,
    nearestStreet: ([x, z]) => {
      if (x + 17 < z + 9) return { road: { name: 'Exeter St' }, point: [-17, z], distance: x + 17 };
      return { road: { name: 'Newbury St' }, point: [x, -9], distance: z + 9 };
    },
  };
  const plan = { windows: [{ side: 1, x: 2, z: 0 }] };
  const rooms = [
    { plan: { windows: [] }, x: 0.5, y: 0.5 },
    { plan, x: 0.5, y: 0.4, north: 0 },
  ];
  const j = {
    front: { door: [4, 20], yaw: 0, building: host },
    home: { floor: 2, plan, layout: { width: 10, rooms } },
  };
  const site = windowSite(j, city);
  assert.deepEqual([...site.hosts], ['inside', 'outer']);
  const pose = windowPose(j, city, 1, site);
  assert.ok(Math.abs(pose.x + 2 * Math.cos(pose.yaw) + 8) < 1e-5, 'side pane should be on the west wall');
  assert.ok(Math.abs(pose.z - 11) < 1e-5, 'retain the offset along the facade');
  assert.equal(pose.y, 5.8);
  plan.windows.push({ side: 0, x: 0, z: -3 });
  const corner = windowPose(j, city, 1);
  assert.ok(Math.abs(corner.x - 3 * Math.sin(corner.yaw) + 8) < 1e-5);
  assert.ok(Math.abs(corner.z - 2 * Math.sin(corner.yaw)) < 1e-5);
});

test('the window pass only shades visible glass and safely clips panes crossing the eye plane', () => {
  const eye = new T.PerspectiveCamera(90, 1, 0.05, 2000);
  const front = { x: 0, z: -2, yaw: 0, bottom: -0.5, width: 1, height: 1 };
  const crop = windowCrop([front]);
  eye.updateMatrixWorld();
  const rect = crop(eye);
  assert.ok(rect.min.x > 0.36 && rect.max.x < 0.64);
  eye.rotation.y = Math.PI;
  eye.updateMatrixWorld();
  assert.equal(crop(eye), null);
  eye.rotation.y = 0;
  eye.updateMatrixWorld();
  const side = windowCrop([{ ...front, x: 0.12, z: 0, yaw: -Math.PI / 2 }]);
  assert.deepEqual(side(eye).getSize(new T.Vector2()).toArray(), [1, 1]);
});
