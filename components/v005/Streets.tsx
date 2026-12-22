'use client';

import { memo, useMemo, useEffect } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as T from 'three';
import { district, type District } from '../../lib/v003/district';
import { furniture, furnishings } from '../v003/streets/furniture';
import { visibleStreets } from '../v003/streets/geometry';
import { streetscape } from '../v003/streets/ground';
import { leaves, growTrees, plant } from '../v003/streets/trees';

const set = (id: string, channels: string[]) =>
  channels.map((key) => '/v003/streets/' + id + '_' + key + '_1k.jpg');
const scans = [
  ...set('asphalt_02', ['diff', 'nor_gl', 'arm']),
  ...set('concrete_pavement', ['diff', 'nor_gl', 'arm']),
  ...set('trident_maple_bark', ['diff', 'nor_gl']),
  ...set('island_tree_01_leaves', ['diff', 'alpha']),
];

function library(images: T.Texture[]) {
  const [tar, tarNormal, tarARM, slab, slabNormal, slabARM, bark, barkNormal, leavesColor, leavesMask] =
    images;
  for (const map of [tar, slab, bark]) map.colorSpace = T.SRGBColorSpace;
  for (const map of images.slice(0, 8)) {
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = map.colorSpace === T.SRGBColorSpace ? 8 : 4;
    map.needsUpdate = true;
  }
  const { canopy, sheet } = leaves(leavesColor, leavesMask);
  const asphalt = new T.MeshStandardMaterial({
    map: tar,
    normalMap: tarNormal,
    normalScale: new T.Vector2(0.71, 0.71),
    roughnessMap: tarARM,
    roughness: 0.72,
    color: 0xb8c0c4,
    aoMap: tarARM,
    vertexColors: true,
  });
  const stone = new T.MeshStandardMaterial({
    map: slab,
    color: 0xe4dcd0,
    normalMap: slabNormal,
    normalScale: new T.Vector2(0.77, 0.77),
    roughnessMap: slabARM,
    aoMap: slabARM,
    vertexColors: true,
  });
  const lawn = new T.MeshStandardMaterial({
    map: tar,
    normalMap: tarNormal,
    normalScale: new T.Vector2(0.32, 0.32),
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  lawn.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec2 uv = vMapUv;
      float blade = texture2D(map,uv*1.65).g;
      vec2 tilted = mat2(.8,.6,-.6,.8)*uv;
      blade=mix(blade,texture2D(map,tilted*2.6).g,.5);
      float patchiness = .5*(texture2D(map,tilted*.14).g+texture2D(map,uv*.21).g);
      float dry = smoothstep(.038,.12,patchiness+.02*sin(uv.x*.67+uv.y));
      vec3 grass = mix(vec3(.043,.078,.022),vec3(.129,.143,.042),dry);
      diffuseColor.rgb *= grass*clamp(.45+blade*7.,.45,1.65);
    `,
    );
  };
  const wood = new T.MeshStandardMaterial({ map: bark, normalMap: barkNormal, vertexColors: true });
  const paint = new T.MeshStandardMaterial({
    map: tar,
    vertexColors: true,
    color: new T.Color().setRGB(4.65, 4.55, 4.2),
    roughness: 0.75,
    normalMap: tarNormal,
    normalScale: new T.Vector2(0.48, 0.48),
    alphaMap: tar,
    alphaTest: 0.046,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const fallen = new T.MeshLambertMaterial({ map: sheet, alphaTest: 0.42, vertexColors: true });
  const foliage = new T.MeshLambertMaterial({
    map: canopy,
    vertexColors: true,
    alphaTest: 0.36,
    side: T.DoubleSide,
    emissive: 0x171102,
  });
  // Each maple changes colour at its own pace. Sun-facing tips turn
  // first while the denser, shaded leaves stay olive.
  foliage.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      `
      #include <color_vertex>
      vec3 trunk = instanceMatrix[3].xyz;
      float season=fract(sin(dot(trunk.xz,vec2(1.7,68.3)))*437.143);
      float gold=smoothstep(.16,.73,season+position.y*.045-.19);
      vec3 tint=mix(vec3(.84,.93,.92),vec3(2.88,.95,.43),gold);
      tint=mix(tint,vec3(3.6,.53,.24),smoothstep(.72,1.,season));
      vColor.rgb *= tint;
    `,
    );
  };
  asphalt.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      vec2 road=vMapUv;
      float wear=texture2D(map,road*.22).g;
      float damp=smoothstep(.045,.14,wear);
      roughnessFactor=clamp(roughnessFactor*(.92+.38*damp),.33,.86);
      diffuseColor.rgb*=.8+.25*damp;
    `,
    );
  };
  const models = growTrees();
  const objects = furnishings();
  return {
    wood,
    paint,
    asphalt,
    lawn,
    stone,
    foliage,
    models,
    fallen,
    objects,
    dispose() {
      canopy.dispose();
      sheet.dispose();
      fallen.dispose();
      for (const m of [asphalt, stone, lawn, paint, wood, foliage, ...Object.values(objects.materials)])
        m.dispose();
      for (const g of Object.values(objects.geometry)) g.dispose();
      for (const m of objects.maps) m.dispose();
      for (const { bark, crown, litter } of models) {
        bark.dispose();
        crown.dispose();
        litter.dispose();
      }
      // useLoader owns the shared source textures across remounts.
    },
  };
}

function populate(ix: number, iz: number, lib: ReturnType<typeof library>, grid: District) {
  const group = new T.Group();
  group.name = 'Street surfaces and planting';
  const { wood, paint, asphalt, stone, foliage, models, objects } = lib;
  const ground = streetscape(ix, iz, asphalt, stone, paint, grid);
  // Commonwealth Avenue Mall. Both lawns, the central path and cuts
  // across the median share the underlying walkable pavement height.
  if (iz >= -4 && iz <= 1) {
    const center = (grid.crossZ(-2) + grid.crossZ(-1)) * 0.5;
    const lawn: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    for (let i = ix - 2; i <= ix + 1; i++) {
      const a = grid.crossX(i) + 10.8,
        b = grid.crossX(i + 1) - 10.8,
        m = (a + b) * 0.5;
      for (const [x0, x1] of [
        [a, m - 1.65],
        [m + 1.65, b],
      ])
        for (const side of [-1, 1]) {
          const start = lawn.length / 3;
          for (const z of [center + side * 6.5 - 4.45, center + side * 6.5 + 4.45])
            for (const x of [x0, x1]) {
              lawn.push(x, 0.142, z);
              uv.push(x / 2.1, -z / 2.1);
            }
          indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
        }
    }
    const area = new T.BufferGeometry();
    area.setAttribute('position', new T.Float32BufferAttribute(lawn, 3));
    area.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    area.setIndex(indices);
    area.computeVertexNormals();
    const median = new T.Mesh(area, lib.lawn);
    median.receiveShadow = true;
    ground.push(median);
  }
  const { meshes, faces } = furniture(ix, iz, objects, grid);
  const { trees } = grid.fixturesNear(ix, iz);
  const forest = plant(trees, models, wood, foliage, lib.fallen);
  group.add(...ground, ...meshes, faces, ...forest);
  return {
    group,
    update: visibleStreets([...forest, ...meshes]),
    dispose() {
      for (const o of [...forest, ...meshes]) o.dispose();
      for (const m of ground) m.geometry.dispose();
      faces.geometry.dispose();
      faces.material.map?.dispose();
      faces.material.dispose();
    },
  };
}

function Streets({ ix, iz, grid = district }: { ix: number; iz: number; grid?: District }) {
  const images = useLoader(T.TextureLoader, scans);
  const shared = useMemo(() => library(images), [images]);
  const tile = useMemo(() => populate(ix, iz, shared, grid), [ix, iz, shared, grid]);
  useFrame(({ camera }) => tile.update(camera.position));
  useEffect(() => shared.dispose, [shared]);
  useEffect(() => tile.dispose, [tile]);
  return <primitive object={tile.group} dispose={null} />;
}
export default memo(Streets);
