'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { build, wheelGeometry } from '../v003/vehicles/model';
import {
  Parts,
  paint,
  paintMaterial,
  pi,
  sides,
  steel,
  dark,
  red,
  steps,
  type V,
} from '../v003/vehicles/panels';
import { projectLights } from '../v006/vehicle/lights';
import { suspension, wheelAngle, wheelTravel } from '../v006/vehicle/ride';
import { atmosphere } from '../../lib/v006/atmosphere';
import { grandTourer, alloy } from '../v006/vehicle/body';
import { lacquer, updateFinish } from '../v006/vehicle/finish';
import {
  garage,
  defaultGarage,
  subscribeGarage,
  paints,
  type Vehicle,
  type Paint,
} from '../../lib/v007/vehicle';
import type { Suspension } from '../../lib/v007/suspension';
import type { Impact } from '../../lib/v005/handling';
import { streetReflection } from '../v007/reflections';
import { damage, hinge } from '../v007/coachwork';
import type { Height } from '../../lib/v006/terrain';

type Motion = {
  speed: number;
  steering: number;
  braking?: boolean;
  active?: boolean;
  immersed?: boolean;
  impact?: Impact | null;
  paused?: boolean;
  handbrake?: boolean;
  suspension?: Suspension;
};

// The shared shell marks paint, glass and accessories in its finish
// attribute. A separate clear coat lets the ruby base keep its colour
// while the street moves across the lacquer and rear glass.
function enamel(probe: T.Texture) {
  const mat = new T.MeshPhysicalMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    clearcoat: 0.88,
    clearcoatRoughness: 0.125,
  });
  mat.onBeforeCompile = (s) => {
    s.uniforms.street = { value: probe };
    s.uniforms.ruby = { value: new T.Color(0xa02a31) };
    const varyings = 'varying vec3 surface, localPoint;\n';
    s.vertexShader =
      varyings +
      'attribute vec3 finish;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n surface=finish; localPoint=position;',
      );
    s.fragmentShader =
      varyings +
      'uniform sampler2D street; uniform vec3 ruby;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        #include <color_fragment>
        bool bodywork=surface.z<-.5 && surface.z>-1.5;
        bool glazing=surface.z< -1.5;
        if(bodywork){
          float waist=smoothstep(.62,.92,localPoint.y);
          diffuseColor.rgb=ruby*mix(.73,1.23,waist);
        }
      `,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=bodywork ? .26 : surface.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=bodywork ? .43 : surface.y;')
        .replace(
          '#include <lights_physical_fragment>',
          `
        #include <lights_physical_fragment>
        material.clearcoat=bodywork ? .87 : (glazing ? .31 : .0);
      `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance=diffuseColor.rgb*max(0.,surface.z);',
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
        if(bodywork || glazing){
          vec3 look=normalize(vViewPosition);
          vec3 ray=inverseTransformDirection(reflect(-look,normal),viewMatrix);
          vec3 panorama=texture2D(street,equirectUv(ray)).rgb;
          panorama=panorama/(1.+.66*panorama);
          float rim=pow(1.-clamp(dot(look,normal),0.,1.),3.);
          if(glazing){
            outgoingLight=outgoingLight*.36+panorama*vec3(.76,.88,.98)*(.115+.35*rim);
            // Fine heating filaments track the slope of the rear screen.
            if(localPoint.z>.86 && abs(localPoint.x)<.865){
              float row=localPoint.z*13.+1.1*localPoint.x*localPoint.x;
              float lines=1.-smoothstep(.0,max(.032,fwidth(row)),abs(fract(row)-.5));
              outgoingLight=mix(outgoingLight,vec3(.18,.115,.061),lines*.22);
            }
          }else{
            outgoingLight+=panorama*(.042+.19*rim);
          }
        }
        #include <opaque_fragment>
      `,
        );
  };
  return mat;
}

function plate(boston = false, modern = false, v008 = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 254;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#f8f5e7';
  c.fillRect(0, 0, 512, 254);
  c.strokeStyle = '#626768';
  c.lineWidth = 5;
  c.strokeRect(6, 6, 500, 242);
  c.textAlign = 'center';
  c.fillStyle = '#283c68';
  c.font = 'italic bold 38px Georgia';
  c.fillText('Massachusetts', 256, 52);
  c.font = 'bold 21px Arial';
  c.fillText('The Spirit of America', 256, 228);
  c.fillStyle = '#922021';
  c.font = 'bold 112px monospace';
  if (boston) {
    c.font = '900 134px Arial';
    c.fillText(v008 ? 'RM 008' : modern ? 'RM 007' : 'RM 006', 256, 184, 460);
    for (const x of [47, 465]) {
      c.fillStyle = '#677480';
      c.beginPath();
      c.arc(x, 37, 8, 0, 2 * pi);
      c.fill();
    }
  } else c.fillText('RM · 005', 256, 176, 468);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Sculpt the lower fascia inside the existing sport collision box. All
// brightwork, lamp lenses, trim and vents share one draw with the shell.
function coachwork(l: number) {
  const p = new Parts();
  const smoked = 0x271923,
    graphite = 0x12151a;
  const band = (colour: number, y: number, h: number, depth: number, w: number, curve: number) =>
    p.strip(
      colour,
      steps(24).map((t) => {
        const u = t * 2 - 1,
          x = u * w,
          z = l + depth - curve * u * u;
        return [
          [x, y + 0.023 * u * u, z],
          [x, y + h + 0.019 * u * u, z],
        ];
      }),
    );
  band(smoked, 0.673, 0.136, 0.051, 0.716, 0.018);
  band(red, 0.728, 0.019, 0.06, 0.332, 0.004);
  band(steel, 0.802, 0.007, 0.056, 0.71, 0.018);
  // Satin chrome emblem and a recessed number plate surround.
  p.rod(steel, [0, 0.753, l + 0.064], [0, 0.753, l + 0.078], 0.052, 0.047, 28);
  p.rod(graphite, [0, 0.753, l + 0.078], [0, 0.753, l + 0.081], 0.039, 0.039, 28);
  p.box(graphite, [0, 0.444, l + 0.057], [0.443, 0.231, 0.069], [0, 0, 0], 0.027);
  p.box(steel, [0, 0.444, l + 0.092], [0.39, 0.199, 0.012], [0, 0, 0], 0.005);
  p.box(dark, [0, 0.577, l + 0.065], [0.462, 0.048, 0.074], [0, 0, 0], 0.017);
  // Body-coloured haunches sweep in toward the black diffuser.
  for (const side of sides) {
    const rows: V[][] = steps(18).map((t) => {
      const x = side * (0.215 + t * 0.552);
      const z = l + 0.063 - 0.076 * t ** 4;
      return [
        [x, 0.318 + 0.025 * t, z - 0.045],
        [x, 0.323 + 0.015 * t, z + 0.016],
        [x, 0.367 + 0.03 * t, z + 0.029],
        [x, 0.422 + 0.035 * t, z + 0.028],
        [x, 0.522 + 0.039 * t, z + 0.007],
        [x, 0.604 + 0.029 * t, z - 0.045],
      ];
    });
    p.strip(paint, rows);
    p.rod(steel, [0, 0.736, l + 0.083], [side * 0.027, 0.771, l + 0.083], 0.006, 0.006, 8);
    p.box(graphite, [side * 0.587, 0.382, l + 0.082], [0.25, 0.051, 0.023], [0, side * 0.11, 0], 0.011);
    p.box(0xdf1729, [side * 0.588, 0.386, l + 0.096], [0.213, 0.018, 0.008], [0, side * 0.11, 0]);
    p.box(graphite, [side * 0.581, 0.244, l + 0.044], [0.347, 0.179, 0.127], [0, side * 0.071, 0], 0.058);
    // Recessed, polished exhaust outlets on either side.
    for (const offset of [-0.073, 0.073]) {
      const x = side * (0.581 + offset);
      p.rod(steel, [x, 0.235, l + 0.092], [x, 0.235, l + 0.129], 0.062, 0.06, 24);
      p.rod(0x090a0b, [x, 0.235, l + 0.129], [x, 0.235, l + 0.132], 0.051, 0.051, 24);
    }
    for (const x of [0.114, 0.251, 0.368]) {
      p.box(graphite, [side * x, 0.206, l + 0.061], [0.019, 0.093, 0.146], [0.24, 0, 0], 0.006);
    }
  }
  p.box(dark, [0, 0.238, l + 0.047], [0.891, 0.139, 0.079], [0, 0, 0], 0.027);
  p.box(steel, [0, 0.299, l + 0.089], [0.874, 0.012, 0.018]);

  return p.merge();
}

function contactShadow(w: number, l: number, track: number, axle: number) {
  const g = new T.PlaneGeometry(w * 2.84, l * 2.32, 20, 28).rotateX(-pi / 2);
  const p = g.attributes.position,
    rgba = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)),
      z = Math.abs(p.getZ(i));
    const edge = ((x / w) ** 6 + (z / l) ** 6) ** (1 / 6);
    const tire = Math.exp(-((x - track) ** 2 * 32 + (z - axle) ** 2 * 12));
    rgba[4 * i + 3] = Math.min(0.95, 0.81 * (1 - T.MathUtils.smoothstep(edge, 0.54, 1.22)) + 0.48 * tire);
  }
  g.setAttribute('color', new T.BufferAttribute(rgba, 4));
  return new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
}

function coupe(
  probe: T.Texture,
  boston: boolean,
  ground?: Height,
  vehicle?: Vehicle,
  finish?: Paint,
  v008 = false,
) {
  const root = new T.Group();
  const model = boston ? grandTourer(vehicle) : build('sport');
  const { radius, axle, track, l, w } = model;
  const effects = new T.Vector3();
  let shell = model.shell;
  if (!boston) {
    const trimParts = coachwork(l);
    shell = mergeGeometries([model.shell, trimParts]);
    model.shell.dispose();
    trimParts.dispose();
  }
  const probeView = vehicle ? streetReflection(window.matchMedia('(pointer: coarse)').matches) : null;
  const body = new T.Mesh(
    shell,
    boston
      ? lacquer(probe, effects, finish ? new T.Color(paints[finish]) : undefined, probeView?.uniforms)
      : enamel(probe),
  );
  body.castShadow = body.receiveShadow = true;
  const door = vehicle ? hinge(shell, body.material) : undefined;
  if (door) body.add(door.pin);
  const dent = vehicle ? damage(shell) : undefined;
  const brake =
    model.brake &&
    new T.Mesh(
      model.brake,
      new T.MeshBasicMaterial({ color: new T.Color(2.12, 0.016, 0.004), side: T.DoubleSide }),
    );
  const tag = new T.Mesh(
    new T.PlaneGeometry(boston ? 0.39 : 0.37, boston ? 0.199 : 0.184),
    new T.MeshStandardMaterial({
      map: plate(boston, !!vehicle, v008),
      roughness: 0.39,
      emissive: boston ? 0x121418 : 0,
    }),
  );
  if (boston) {
    tag.position.set(0, 0.489, 2.214);
    // Backlight the printed plate while preserving the lettering.
    tag.material.emissiveMap = tag.material.map;
    tag.material.emissive.set(0xffefe0);
    tag.material.emissiveIntensity = 0;
  } else tag.position.set(0, 0.444, l + 0.103);
  const contact = contactShadow(w, l * (boston ? 1.19 : 1), boston ? track : 0.81, boston ? axle : 1.28);
  contact.position.y = 0.018;
  const wheels = new T.InstancedMesh(boston ? alloy() : wheelGeometry(), paintMaterial(), 4);
  wheels.instanceMatrix.setUsage(T.DynamicDrawUsage);
  wheels.receiveShadow = true;
  wheels.castShadow = boston;
  root.name = vehicle ? 'Roam ' + vehicle : boston ? 'Boston GT' : 'Coupe';
  root.add(contact, body, wheels);
  (boston ? body : root).add(tag);
  if (brake) root.add(brake);
  const shadow = contact.geometry.attributes.position as T.BufferAttribute;
  const world = new T.Vector3();
  const previous = new T.Matrix4();
  const up = new T.Vector3();
  if (ground) {
    shadow.setUsage(T.DynamicDrawUsage);
    contact.position.y = 0;
    contact.material.polygonOffset = true;
    contact.material.polygonOffsetFactor = -1;
    contact.material.polygonOffsetUnits = -1;
  }

  const matrix = new T.Matrix4(),
    rot = new T.Euler(0, 0, 0, 'YXZ');
  const q = new T.Quaternion(),
    pos = new T.Vector3(),
    scale = new T.Vector3().setScalar(radius);
  const springs = boston && !vehicle ? suspension(axle, track) : null;
  let roll = 0,
    differential = 0,
    rearRoll = 0,
    rearDifferential = 0,
    lastSteer = NaN,
    lastSpeed = 0;
  function update(
    { speed, steering, braking, active, immersed, impact, paused, handbrake, suspension: ride }: Motion,
    dt: number,
  ) {
    if (brake) brake.visible = Math.abs(speed) < 0.03 || Math.abs(speed) < Math.abs(lastSpeed) - 0.003;
    let metres = speed * dt;
    if (boston && !root.parent?.visible) {
      projectLights(null, effects);
      lastSteer = NaN;
      return;
    }
    if (boston || ground) root.updateWorldMatrix(true, false);
    if (vehicle) {
      body.visible = !active || !!immersed || garage().view !== 'Cockpit';
      wheels.visible = body.visible;
      door!.update(!!active, paused ? 0 : dt, speed);
      dent!(impact, root.matrixWorld);
    }
    const changed = !previous.equals(root.matrixWorld);
    if (boston) {
      // Use signed travel for wheel rotation and parallax, so both stop
      // when the map pauses the simulation. Exclude fast travel.
      const p = root.matrixWorld.elements,
        q = previous.elements;
      const travel = (q[12] - p[12]) * p[8] + (q[13] - p[13]) * p[9] + (q[14] - p[14]) * p[10];
      const reset =
        !Number.isFinite(lastSteer) || Math.hypot(q[12] - p[12], q[13] - p[13], q[14] - p[14]) > 3;
      metres = speed && !reset ? travel : 0;
      if (metres) {
        const turn = Math.atan2(p[8] * q[10] - p[10] * q[8], p[10] * q[10] + p[8] * q[8]);
        const spin = (turn * track) / radius;
        differential = (differential - spin) % (2 * pi);
        if (vehicle && !handbrake) {
          // The parking brake locks the rear wheels only. Keep their
          // accumulated angles so the spokes do not snap on release.
          rearRoll = (rearRoll - metres / radius) % (2 * pi);
          rearDifferential = (rearDifferential - spin) % (2 * pi);
        }
      }
      tag.material.emissiveIntensity = 0.008 + 0.265 * atmosphere.night.value;
      if (ride) {
        body.rotation.set(ride.pitch, 0, ride.roll);
        body.position.set(ride.pivot * ride.roll, ride.height, -ride.pivot * ride.pitch);
      } else if (reset || changed || speed === 0) springs?.update(body, speed, steering, dt, reset);
      updateFinish(effects, !!braking, speed, metres, dt);
      projectLights(active && !immersed ? root.matrixWorld : null, effects);
    }
    if (ground && root.parent?.visible && changed) {
      up.set(0, 1, 0).transformDirection(root.matrixWorld);
      for (let i = 0; i < shadow.count; i++) {
        world.set(shadow.getX(i), 0, shadow.getZ(i)).applyMatrix4(root.matrixWorld);
        shadow.setY(i, (ground(world.x, world.z) - world.y + 0.009) / Math.max(0.2, up.y));
      }
      shadow.needsUpdate = true;
    }
    if (boston && !changed && lastSteer === steering) return;
    if (changed) previous.copy(root.matrixWorld);
    lastSteer = steering;
    lastSpeed = speed;
    roll = (roll - metres / radius) % (2 * pi);
    let i = 0;
    for (const s of sides)
      for (const axis of sides) {
        const x = s * track,
          z = axis * axle;
        const travel = ground ? wheelTravel(root.matrixWorld, x, z, ground) : 0;
        pos.set(x, radius + travel, z);
        const turn = boston ? wheelAngle(steering, x, 2 * axle) : steering;
        const spin = vehicle && axis > 0 ? rearRoll * s + rearDifferential : roll * s + differential;
        q.setFromEuler(rot.set(spin, (s < 0 ? pi : 0) + (axis < 0 ? turn : 0), 0));
        wheels.setMatrixAt(i++, matrix.compose(pos, q, scale));
      }
    wheels.instanceMatrix.needsUpdate = true;
  }
  function dispose() {
    if (boston) projectLights(null, effects);
    probeView?.dispose();
    door?.dispose();
    wheels.dispose();
    tag.material.map?.dispose();
    for (const m of [wheels, body, contact, brake, tag]) {
      if (!m) continue;
      m.geometry.dispose();
      m.material.dispose();
    }
  }
  return { root, update, dispose, probeView };
}

export function PlayerCar({
  motion,
  boston = false,
  modern = false,
  v008 = false,
  ground,
}: {
  motion: Motion;
  boston?: boolean;
  modern?: boolean;
  v008?: boolean;
  ground?: Height;
}) {
  const probe = useLoader(HDRLoader, '/v003/reflections.hdr');
  const preference = useSyncExternalStore(subscribeGarage, garage, defaultGarage);
  const vehicle = modern ? preference.vehicle : undefined;
  const finish = modern ? preference.paint : undefined;
  const car = useMemo(
    () => coupe(probe, boston, ground, vehicle, finish, v008),
    [probe, boston, ground, vehicle, finish, v008],
  );
  useEffect(() => car.dispose, [car]);
  useFrame((_, dt) => car.update(motion, dt));
  useFrame(
    ({ gl, scene }, dt) => car.probeView?.update(gl, scene, car.root, !!motion.active, !!motion.paused, dt),
    0.6,
  );
  return <primitive object={car.root} dispose={null} />;
}
