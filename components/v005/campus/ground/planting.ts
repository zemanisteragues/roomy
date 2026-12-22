import * as T from 'three';
import { instances, Model, canvas, colorMap } from '../../../v003/streets/geometry';
import { growTrees, leaves, plant } from '../../../v003/streets/trees';
import { fixtures } from './fixtures';
import type { Point } from '../../../../lib/navigation';

const steel = 0x253234;
function bollard() {
  const m = new Model();
  m.tube(steel, [0, 0, 0], [0, 0.44, 0], 0.145, 0.096, 12);
  m.tube(steel, [0, 0.44, 0], [0, 4.85, 0], 0.096, 0.053, 10);
  m.tube(steel, [0, 4.65, 0], [0, 5.06, 0.57], 0.042);
  m.tube(steel, [0, 4.77, 0], [0, 4.77, 0.58], 0.042);
  m.box(steel, [0, 4.77, 0.62], [0.4, 0.084, 0.46]);
  m.box(0xffedce, [0, 4.71, 0.62], [0.37, 0.06, 0.43]);
  m.box(steel, [0, 5.1, 0.59], [0.46, 0.082, 0.52]);
  m.box(0xf0dfbb, [0, 4.932, 0.62], [0.258, 0.271, 0.302]);
  for (const side of [-1, 1])
    m.tube(steel, [side * 0.158, 4.76, 0.72], [side * 0.158, 5.11, 0.72], 0.014, 0.014, 5);
  return m.finish();
}
export function bench() {
  const m = new Model();
  for (let i = 0; i < 6; i++) {
    const cedar = [0x855331, 0x9b6137, 0x945f39][i % 3];
    m.box(cedar, [0, 0.448, 0.219 - 0.089 * i], [1.89, 0.043, 0.076]);
    m.box(cedar, [0, 0.515 + 0.078 * i, -0.251 - 0.012 * i], [1.89, 0.064, 0.04]);
  }
  for (const x of [-0.72, 0.72]) {
    m.box(steel, [x, 0.056, 0], [0.09, 0.114, 0.48]);
    m.box(steel, [x, 0.207, 0], [0.083, 0.41, 0.1]);
    m.box(steel, [x, 0.384, 0], [0.074, 0.067, 0.548]);
    m.tube(steel, [x, 0.355, -0.226], [x, 0.928, -0.348], 0.039);
    m.tube(steel, [x, 0.41, 0.196], [x, 0.66, 0.196], 0.031);
    m.tube(steel, [x, 0.66, 0.196], [x, 0.66, -0.26], 0.031);
  }
  return m.finish();
}
function planter() {
  const m = new Model();
  const disc = (r: number, y: number, h: number, color: number) =>
    m.add(new T.CylinderGeometry(r, r, h, 28).translate(0, y, 0), color);
  disc(0.86, 0.081, 0.162, 0x616262);
  disc(0.95, 0.28, 0.39, 0xaaa69b);
  disc(0.99, 0.477, 0.078, 0xc3bbaa);
  disc(0.915, 0.515, 0.012, 0x392d25);
  // Small low shrubs around the trunk.
  for (let i = 0; i < 28; i++) {
    const a = (i * Math.PI) / 14;
    const r = 0.18 + 0.026 * Math.sin(i * 29);
    const body = new T.IcosahedronGeometry(r, 1);
    body.setIndex(Array.from({ length: body.attributes.position.count }, (_, k) => k));
    m.add(
      body.scale(1, 1.3, 1).translate(Math.sin(a) * 0.713, 0.53, Math.cos(a) * 0.713),
      new T.Color(0x6c7533).multiplyScalar(0.75 + 0.24 * Math.sin(i * 8.4)),
    );
  }
  return m.finish();
}
function shade() {
  const c = canvas(128);
  const gradient = c.createRadialGradient(64, 64, 4, 64, 64, 63);
  gradient.addColorStop(0, '#181614e1');
  gradient.addColorStop(0.38, '#17161048');
  gradient.addColorStop(1, '#16140f00');
  c.fillStyle = gradient;
  c.fillRect(0, 0, 128, 128);
  return colorMap(c);
}

// Upload only nearby instances when the camera crosses a 7 m threshold.
// A radial test keeps trees on diagonal paths and winding streets visible.
function visible(objects: T.InstancedMesh[]) {
  const batches = objects.map((mesh) => {
    mesh.computeBoundingSphere();
    const matrices = mesh.instanceMatrix.array.slice(0, 16 * mesh.count);
    const colors = mesh.instanceColor?.array.slice(0, 3 * mesh.count);
    return { mesh, matrices, colors };
  });
  let lastX = Infinity,
    lastZ = Infinity;
  return ({ x, z }: T.Vector3) => {
    if (Math.hypot(x - lastX, z - lastZ) < 7) return;
    lastX = x;
    lastZ = z;
    for (const { mesh, matrices, colors } of batches) {
      const limit = mesh.name === 'near' ? 86 : mesh.name === 'lamp' ? 240 : 315;
      let j = 0;
      for (let i = 0; i < matrices.length; i += 16) {
        const d2 = (matrices[i + 12] - x) ** 2 + (matrices[i + 14] - z) ** 2;
        if (d2 > limit * limit) continue;
        for (let k = 0; k < 16; k++) mesh.instanceMatrix.array[16 * j + k] = matrices[i + k];
        if (colors && mesh.instanceColor) {
          for (let k = 0; k < 3; k++) mesh.instanceColor.array[j * 3 + k] = colors[(i / 16) * 3 + k];
        }
        j++;
      }
      mesh.count = j;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}

export function planting(images: T.Texture[]) {
  const [, , , , , , bark, normal, leaf, mask] = images;
  const { canopy, sheet } = leaves(leaf, mask);
  const treeBase = shade();
  const wood = new T.MeshStandardMaterial({ map: bark, normalMap: normal, vertexColors: true, roughness: 1 });
  const foliage = new T.MeshLambertMaterial({
    map: canopy,
    vertexColors: true,
    alphaTest: 0.39,
    side: T.DoubleSide,
    emissive: 0x100b04,
  });
  foliage.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      `
      #include <color_vertex>
      vec3 trunk = instanceMatrix[3].xyz;
      float season=fract(sin(dot(trunk.xz,vec2(3.8,35.32)))*237.143);
      float gold=smoothstep(.4,.87,season+position.y*.052-.22);
      vec3 tint=mix(vec3(.89,1.03,.94),vec3(2.72,1.14,.46),gold);
      vColor.rgb*=mix(tint,vec3(3.3,.59,.21),smoothstep(.8,1.,season));
    `,
    );
  };
  const fallen = new T.MeshLambertMaterial({ map: sheet, alphaTest: 0.4, vertexColors: true });
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.69, metalness: 0.11 });
  const base = new T.MeshBasicMaterial({
    map: treeBase,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
  });
  const urn = instances(planter(), paint, fixtures.filter((f) => f.kind === 'planter').length);
  urn.mesh.name = 'near';
  const lamp = instances(bollard(), paint, fixtures.length);
  const seat = instances(bench(), paint, fixtures.length);
  const shadow = instances(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), base, fixtures.length, false);
  lamp.mesh.name = 'lamp';
  shadow.mesh.name = seat.mesh.name = 'near';
  const positions: Point[] = [];
  for (const { kind, x, z, yaw } of fixtures) {
    if (kind === 'planter') {
      urn.at(x, 0, z, yaw);
      positions.push([x, z]);
    } else if (kind === 'tree') positions.push([x, z]);
    else (kind === 'lamp' ? lamp : seat).at(x, 0, z, yaw);
    const w = kind === 'lamp' ? 0.97 : 3.36;
    shadow.at(x, 0.003, z, yaw, w, 1, kind === 'bench' ? 1.7 : w);
  }
  const forest = plant(positions, growTrees(), wood, foliage, fallen);
  forest.forEach((mesh, i) => {
    mesh.position.y = -0.14;
    if (i % 3 === 2) mesh.name = 'near';
  });
  const meshes = [...forest, urn.mesh, lamp.mesh, seat.mesh, shadow.mesh];
  return { meshes, update: visible(meshes), textures: [canopy, sheet, treeBase] };
}
