'use client';
import { memo, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { type Parked } from '../../lib/v003/district';
import { type TrafficSimulation } from '../../lib/v003/traffic';
import { type TrafficCar, vehicle } from '../../lib/v002/traffic';
import { build, wheelGeometry, type Style } from './vehicles/model';
import { serviceVehicle } from './vehicles/service';
import { paintMaterial, pi, sides } from './vehicles/panels';
import Signals from './vehicles/Signals';
import { trafficLenses } from '../v006/vehicle/lights';

const palette = [
  0x363c46, 0xd9d7cc, 0xebad33, 0x32485d, 0xe2dfd1, 0x753134, 0x21252b, 0xa7a7a4, 0x435555, 0xedece6,
].map((c) => new T.Color(c));
type Body = Style | 'bus' | 'truck';
const styles: Body[] = ['sedan', 'estate', 'taxi', 'van', 'sport', 'bus', 'truck'];
const brake = new T.MeshBasicMaterial({ color: new T.Color(2.49, 0.045, 0.008), side: T.DoubleSide });
function contactShadow() {
  const g = new T.PlaneGeometry(2, 2, 12, 16).rotateX(-pi / 2);
  const pos = g.attributes.position,
    rgba = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i)),
      z = Math.abs(pos.getZ(i));
    const d = (x ** 4 + z ** 4) ** 0.25;
    const base = 0.77 * (1 - T.MathUtils.smoothstep(d, 0.46, 1));
    const tire = Math.exp(-((x - 0.57) ** 2 * 80 + (z - 0.484) ** 2 * 113));
    rgba[i * 4 + 3] = Math.min(0.94, base + tire * 0.58);
  }
  g.setAttribute('color', new T.BufferAttribute(rgba, 4));
  return g;
}
function plate() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#efeeda';
  ctx.fillRect(0, 0, 384, 192);
  ctx.strokeStyle = '#6c798d';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 372, 180);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#27395e';
  ctx.font = 'bold italic 29px Georgia';
  ctx.fillText('Massachusetts', 192, 41);
  ctx.font = 'bold 15px Arial';
  ctx.fillText('The Spirit of America', 192, 173);
  ctx.fillStyle = '#9e2625';
  ctx.font = 'bold 94px monospace';
  ctx.fillText('3RM 03', 192, 134);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new T.Mesh(
    new T.PlaneGeometry(0.32, 0.155),
    new T.MeshStandardMaterial({ map: tex, roughness: 0.42 }),
  );
  return mesh;
}
export function makeFleet(player = false, boston = false, living = false) {
  const root = new T.Group();
  const paint = paintMaterial();
  const capacity = player ? 1 : 224;
  const lenses = boston ? trafficLenses(capacity) : null;
  if (lenses) root.add(lenses.mesh);
  function batch(shape: T.BufferGeometry, mat: T.Material, count = capacity) {
    const mesh = new T.InstancedMesh(shape, mat, count);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  }
  const batches = new Map<string, ReturnType<typeof garage>>();
  const indicators = living
    ? batch(
        new T.BoxGeometry(0.192, 0.073, 0.084),
        new T.MeshBasicMaterial({ color: new T.Color(4.3, 0.84, 0.045), toneMapped: false }),
        capacity * 2,
      )
    : null;
  function garage(style: Body, far: boolean) {
    const model =
      style === 'bus' || style === 'truck' ? serviceVehicle(style === 'bus', far) : build(style, far);
    const shell = batch(model.shell, paint);
    shell.castShadow = !far;
    shell.receiveShadow = true;
    const lamps = batch(model.brake, brake);
    shell.setColorAt(0, palette[0]);
    return { shell, lamps, model };
  }
  for (const style of styles) {
    if ((style === 'sport') !== player) continue;
    if ((style === 'bus' || style === 'truck') && !living) continue;
    batches.set(style, garage(style, false));
    if (!player) batches.set(style + '-far', garage(style, true));
  }
  const contact = batch(
    contactShadow(),
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
  );
  const wheels = batch(wheelGeometry(), paint, capacity * 4);
  wheels.receiveShadow = true;
  const simple = batch(
    new T.CylinderGeometry(1, 1, 0.68, 10).rotateZ(pi / 2),
    new T.MeshStandardMaterial({ color: 0x1a1d22 }),
    capacity * 4,
  );
  simple.receiveShadow = true;
  const mx = new T.Matrix4(),
    local = new T.Matrix4(),
    q = new T.Quaternion(),
    point = new T.Vector3(),
    euler = new T.Euler(),
    scale = new T.Vector3();
  const tag = player ? plate() : null;
  if (tag) {
    tag.position.set(0, 0.442, batches.get('sport')!.model.l + 0.102);
    root.add(tag);
  }
  const playerColour = new T.Color(0x96382d);
  let travelled = 0,
    steer = 0,
    speed = 0;
  function draw(
    style: Body,
    far: boolean,
    colour: T.Color,
    progress: number,
    stopping: boolean,
    signal = 0,
    parked = false,
  ) {
    const { shell, lamps, model } = batches.get(far ? style + '-far' : style)!;
    if (!parked) lenses?.draw(mx, model, stopping);
    if (indicators && signal) {
      for (const end of sides) {
        local.makeTranslation(
          model.w * 0.826 * signal,
          (end > 0 ? model.tailY : model.headY) + 0.035,
          end * (model.l + 0.092),
        );
        indicators.setMatrixAt(indicators.count++, local.premultiply(mx));
      }
    }
    shell.setColorAt(shell.count, colour);
    shell.setMatrixAt(shell.count++, mx);
    if (stopping) lamps.setMatrixAt(lamps.count++, mx);
    const { w, l, radius, track, axle } = model;
    local.makeScale(w * 1.51, 1, l * 1.21).setPosition(0, 0.02, 0);
    contact.setMatrixAt(contact.count++, local.premultiply(mx));
    const roll = -progress / radius;
    const wheel = far ? simple : wheels;
    for (const side of sides)
      for (const end of sides) {
        point.set(side * track, radius, end * axle);
        q.setFromEuler(euler.set(roll * side, (side < 0 ? pi : 0) + (end < 0 ? steer : 0), 0, 'YXZ'));
        local.compose(point, q, scale.setScalar(radius));
        wheel.setMatrixAt(wheel.count++, local.premultiply(mx));
      }
  }
  const meshes = root.children.filter((m) => m instanceof T.InstancedMesh) as T.InstancedMesh<
    T.BufferGeometry,
    T.Material
  >[];
  function start() {
    for (const m of meshes) m.count = 0;
  }
  function finish() {
    lenses?.upload();
    for (const m of meshes) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      // The largest pool has room for 896 wheels. Only upload the occupied
      // prefix of each batch, even if a camera turn changed which cars appear.
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      if (m.instanceColor) {
        m.instanceColor.clearUpdateRanges();
        m.instanceColor.addUpdateRange(0, m.count * 3);
      }
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  const sphere = new T.Sphere(new T.Vector3(), 3);
  const frustum = new T.Frustum();
  function city(
    camera: T.Camera,
    parking: Parked[],
    moving: TrafficCar[],
    ground?: (x: number, z: number) => number,
    deck?: (x: number, z: number) => number,
    seconds = 0,
  ) {
    start();
    frustum.setFromProjectionMatrix(
      local.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    function show(c: Parked, drive?: TrafficCar) {
      const d2 = (c.x - camera.position.x) ** 2 + (c.z - camera.position.z) ** 2;
      if (d2 > 152 * 152 || contact.count >= capacity) return;
      const surface = drive?.elevated && deck ? deck : ground;
      const y = surface?.(c.x, c.z) ?? 0;
      sphere.center.set(c.x, y + 0.9, c.z);
      if (d2 > 36 * 36 && !frustum.intersectsSphere(sphere)) return;
      const v = vehicle(c.variant);
      const style = drive?.service ?? (v.body === 'suv' ? 'estate' : v.body);
      if (surface) {
        const a = Math.sin(c.yaw),
          b = Math.cos(c.yaw);
        const pitch = Math.atan((surface(c.x - a, c.z - b) - surface(c.x + a, c.z + b)) / 2);
        const roll = Math.atan((surface(c.x + b, c.z - a) - surface(c.x - b, c.z + a)) / 2);
        mx.makeRotationFromEuler(euler.set(pitch, c.yaw, roll, 'YXZ')).setPosition(c.x, y + 0.012, c.z);
      } else mx.makeRotationY(c.yaw).setPosition(c.x, 0.004, c.z);
      const blink = (seconds + c.variant * 0.13) % 0.8 < 0.4;
      const parked = drive !== undefined && 'parkedUntil' in drive && drive.parkedUntil !== undefined;
      draw(
        style,
        d2 > 32 * 32,
        palette[c.variant],
        drive?.progress ?? 0,
        drive?.braking ?? false,
        blink ? drive?.indicator : 0,
        parked,
      );
    }
    for (const c of moving) show(c, c);
    for (const c of parking) show(c);
    finish();
  }
  function drive(motion: { speed: number; steering: number }, dt: number) {
    start();
    travelled += motion.speed * dt;
    steer = motion.steering;
    mx.identity();
    draw(
      'sport',
      false,
      playerColour,
      travelled,
      Math.abs(speed) > Math.abs(motion.speed) + 0.003 || Math.abs(speed) < 0.02,
    );
    speed = motion.speed;
    finish();
  }
  function dispose() {
    for (const m of meshes) {
      m.geometry.dispose();
      m.dispose();
    }
    lenses?.mesh.material.dispose();
    indicators?.material.dispose();
    paint.dispose();
    contact.material.dispose();
    simple.material.dispose();
    if (tag) {
      tag.geometry.dispose();
      tag.material.map?.dispose();
      tag.material.dispose();
    }
  }
  return { root, drive, city, dispose };
}

export function PlayerCar({ motion }: { motion: { speed: number; steering: number } }) {
  const fleet = useMemo(() => makeFleet(true), []);
  useEffect(() => fleet.dispose, [fleet]);
  useFrame((_, dt) => fleet.drive(motion, dt));
  return <primitive object={fleet.root} />;
}
type Props = { simulation: TrafficSimulation; ix: number; iz: number };
function Traffic({ simulation, ix, iz }: Props) {
  const fleet = useMemo(() => makeFleet(), []);
  useEffect(() => fleet.dispose, [fleet]);
  const cars = useMemo(() => simulation.grid.parkingNear(ix, iz), [ix, iz, simulation]);
  useFrame(({ camera }) => fleet.city(camera, cars, simulation.allCars));
  return (
    <group name="Street traffic">
      <primitive object={fleet.root} />
      <Signals simulation={simulation} ix={ix} iz={iz} />
    </group>
  );
}
export default memo(Traffic);
