'use client';

import { useEffect, useMemo } from 'react';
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

type Motion = { speed: number; steering: number };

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

function plate() {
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
  c.fillText('RM · 005', 256, 176, 468);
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

function contactShadow(w: number, l: number) {
  const g = new T.PlaneGeometry(w * 2.84, l * 2.32, 20, 28).rotateX(-pi / 2);
  const p = g.attributes.position,
    rgba = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)),
      z = Math.abs(p.getZ(i));
    const edge = ((x / w) ** 6 + (z / l) ** 6) ** (1 / 6);
    const tire = Math.exp(-((x - 0.81) ** 2 * 32 + (z - 1.28) ** 2 * 12));
    rgba[4 * i + 3] = Math.min(0.95, 0.81 * (1 - T.MathUtils.smoothstep(edge, 0.54, 1.22)) + 0.48 * tire);
  }
  g.setAttribute('color', new T.BufferAttribute(rgba, 4));
  return new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
}

function coupe(probe: T.Texture) {
  const root = new T.Group();
  const model = build('sport');
  const { radius, axle, track, l, w } = model;
  const trimParts = coachwork(l);
  const body = new T.Mesh(mergeGeometries([model.shell, trimParts]), enamel(probe));
  model.shell.dispose();
  trimParts.dispose();
  body.castShadow = body.receiveShadow = true;
  const brake = new T.Mesh(
    model.brake,
    new T.MeshBasicMaterial({ color: new T.Color(2.12, 0.016, 0.004), side: T.DoubleSide }),
  );
  const tag = new T.Mesh(
    new T.PlaneGeometry(0.37, 0.184),
    new T.MeshStandardMaterial({ map: plate(), roughness: 0.39 }),
  );
  tag.position.set(0, 0.444, l + 0.103);
  const contact = contactShadow(w, l);
  contact.position.y = 0.018;
  const wheels = new T.InstancedMesh(wheelGeometry(), paintMaterial(), 4);
  wheels.instanceMatrix.setUsage(T.DynamicDrawUsage);
  wheels.receiveShadow = true;
  root.add(contact, body, brake, tag, wheels);

  const matrix = new T.Matrix4(),
    rot = new T.Euler(0, 0, 0, 'YXZ');
  const q = new T.Quaternion(),
    pos = new T.Vector3(),
    scale = new T.Vector3().setScalar(radius);
  let roll = 0,
    lastSpeed = 0;
  function update({ speed, steering }: Motion, dt: number) {
    brake.visible = Math.abs(speed) < 0.03 || Math.abs(speed) < Math.abs(lastSpeed) - 0.003;
    lastSpeed = speed;
    roll = (roll - (speed * dt) / radius) % (2 * pi);
    let i = 0;
    for (const s of sides)
      for (const axis of sides) {
        pos.set(s * track, radius, axis * axle);
        q.setFromEuler(rot.set(roll * s, (s < 0 ? pi : 0) + (axis < 0 ? steering : 0), 0));
        wheels.setMatrixAt(i++, matrix.compose(pos, q, scale));
      }
    wheels.instanceMatrix.needsUpdate = true;
  }
  function dispose() {
    wheels.dispose();
    tag.material.map?.dispose();
    for (const m of [wheels, body, contact, brake, tag]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
  return { root, update, dispose };
}

export function PlayerCar({ motion }: { motion: Motion }) {
  const probe = useLoader(HDRLoader, '/v003/reflections.hdr');
  const car = useMemo(() => coupe(probe), [probe]);
  useEffect(() => car.dispose, [car]);
  useFrame((_, dt) => car.update(motion, dt));
  return <primitive object={car.root} dispose={null} />;
}
