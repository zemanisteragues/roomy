import * as T from 'three';
import type { Point } from '../../../../lib/navigation';
import { land, buildings, streets, roadWidth } from '../../../../lib/v005/campus';
import { walks, sample } from './layout';

// Every map layer uses the same world-space scan coordinates. Overlapping
// ribbons then have identical lighting, even at complex multi-road junctions.
class Surface {
  pos: number[] = [];
  uv: number[] = [];
  indices: number[] = [];
  constructor(readonly scale: number) {}
  vertex([x, z]: Point) {
    this.uv.push(x / this.scale, -z / this.scale);
    this.pos.push(x, 0, z);
  }
  polygon(points: Point[]) {
    const start = this.pos.length / 3;
    for (const p of points) this.vertex(p);
    for (const [i, j, k] of T.ShapeUtils.triangulateShape(
      points.map(([x, z]) => new T.Vector2(x, z)),
      [],
    ))
      this.indices.push(start + i, start + k, start + j);
  }
  quad(a: Point, b: Point, c: Point, d: Point) {
    const n = this.pos.length / 3;
    this.vertex(a);
    this.vertex(b);
    this.vertex(c);
    this.vertex(d);
    this.indices.push(n, n + 2, n + 1, n + 2, n, n + 3);
  }
  circle([x, z]: Point, r: number) {
    const n = this.pos.length / 3;
    this.vertex([x, z]);
    for (let i = 0; i <= 18; i++) {
      const t = (i * Math.PI) / 9;
      this.vertex([x + Math.cos(t) * r, z + Math.sin(t) * r]);
      if (i) this.indices.push(n, n + i + 1, n + i);
    }
  }
  ribbon(path: Point[], width: number, offset = 0, caps = false) {
    // Share both edge vertices at each miter, preserving the actual radius
    // of the bends on University Drive rather than joining road boxes.
    if (path.length < 2) return;
    const normal = (i: number) => {
      const [x, z] = path[i],
        [u, v] = path[i + 1];
      const span = Math.hypot(u - x, v - z) || 1;
      return [(z - v) / span, (u - x) / span];
    };
    let before = normal(0);
    let a: Point | undefined, b: Point | undefined;
    for (let i = 0; i < path.length; i++) {
      const after = i < path.length - 1 ? normal(i) : before;
      const q = 1 / Math.max(0.34, 1 + before[0] * after[0] + before[1] * after[1]);
      const dx = (before[0] + after[0]) * q,
        dz = (before[1] + after[1]) * q;
      const [x, z] = path[i];
      const left: Point = [x + dx * (offset - width * 0.5), z + dz * (offset - width * 0.5)];
      const right: Point = [x + dx * (offset + width * 0.5), z + dz * (offset + width * 0.5)];
      if (a && b) this.quad(a, left, right, b);
      a = left;
      b = right;
      before = after;
    }
    if (caps) {
      this.circle(path[0], width * 0.5);
      this.circle(path.at(-1)!, width * 0.5);
    }
  }
  mesh(material: T.MeshStandardMaterial, layer: number) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    // Horizontal normals avoid derivative discontinuities where ribbons meet.
    const normals = new Float32Array(this.pos.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    g.setAttribute('normal', new T.BufferAttribute(normals, 3));
    g.setIndex(this.indices);
    const m = new T.Mesh(g, material);
    m.receiveShadow = true;
    // Use draw order for coplanar patches. A large polygon offset on a
    // nearly horizontal surface can wrongly cover the wheels far away.
    m.renderOrder = layer - 12;
    m.position.y = -0.009 + layer * 0.0015;
    return m;
  }
}

function zebra(surface: Surface, x: number, z: number, nx: number, nz: number, span: number) {
  const point = (u: number, v: number): Point => [x + nx * u + nz * v, z + nz * u - nx * v];
  const count = Math.round(span / 0.8);
  for (let i = 0; i < count; i++) {
    const a = span * ((i + 0.2) / count - 0.5);
    surface.quad(point(a, -1.7), point(a, 1.7), point(a + 0.44, 1.7), point(a + 0.44, -1.7));
  }
}

function pave() {
  const lawn = new Surface(1.75),
    walk = new Surface(3.1),
    curbs = new Surface(3.12);
  const tar = new Surface(3.35),
    white = new Surface(2.6),
    gold = new Surface(2.6);
  for (const ring of land) lawn.polygon(ring);
  for (const { path, width } of walks) walk.ribbon(path, width, 0, true);
  // Paved aprons at public entrances. These surfaces are flush so people
  // and wheels can cross in any direction over the whole plaza.
  walk.polygon([
    [150, 121],
    [202, 99],
    [227, 123],
    [197, 153],
    [179, 191],
    [145, 185],
    [142, 136],
  ]);
  walk.polygon([
    [161, 170],
    [194, 138],
    [222, 149],
    [220, 159],
    [201, 181],
    [181, 188],
  ]);
  walk.polygon([
    [77, 130],
    [206, 80],
    [218, 126],
    [180, 138],
    [152, 180],
    [85, 179],
  ]);
  walk.polygon([
    [284, -238],
    [322, -283],
    [398, -283],
    [435, -243],
    [418, -189],
    [369, -168],
    [327, -184],
  ]);
  walk.polygon([
    [-42, -23],
    [-13, -39],
    [9, -12],
    [-10, 5],
  ]);
  for (const { path } of buildings) {
    if (path.some(([x, z]) => x > -440 && z < 400 && z > -365)) walk.ribbon([...path, path[0]], 6.5);
  }
  for (const { name, path, direction } of streets) {
    const width = roadWidth(name),
      half = width * 0.5;
    if (width <= 4) {
      walk.ribbon(path, width, 0, true);
      continue;
    }
    walk.ribbon(path, width + 4.5, 0, true);
    curbs.ribbon(path, width + 0.46, 0, true);
    tar.ribbon(path, width, 0, true);
    // End lane lines short of stop bars, crossings and junctions.
    const lane = sample(path, 1.2, 6.2)
      .map(({ x, z }): Point => [x, z])
      .slice(0, -5);
    if (lane.length < 2) continue;
    for (const side of [-1, 1]) {
      white.ribbon(lane, 0.125, side * (half - 0.58));
      if (!direction && name !== 'Campus Center Drive' && name !== 'Columbia Point')
        gold.ribbon(lane, 0.123, side * 0.135);
    }
    const length = lane.length * 1.2;
    if (length < 30 || name.startsWith('University') || /interstate|morrissey|columbia point/i.test(name))
      continue;
    const first = sample(path, length + 20, 9.4)[0];
    if (first) zebra(white, first.x, first.z, first.nx, first.nz, width - 0.28);
  }
  zebra(white, 185.54, 148.64, 0.735, 0.678, 8.63);
  zebra(white, 169.97, 205.26, 0.972, -0.235, 8.63);
  zebra(white, 264, 123.56, -0.094, 0.996, 8.63);
  zebra(white, -220, -132, 0.75, 0.666, 8.63);
  return { lawn, walk, curbs, tar, white, gold };
}

export function surfaces(images: T.Texture[]) {
  const [asphalt, normal, arm, stone, stoneNormal, stoneARM] = images;
  const paths = pave();
  const road = new T.MeshStandardMaterial({
    map: asphalt,
    normalMap: normal,
    normalScale: new T.Vector2(0.68, 0.68),
    roughnessMap: arm,
    aoMap: arm,
    roughness: 0.84,
    color: 0xb7bdc0,
  });
  const paving = new T.MeshStandardMaterial({
    map: stone,
    normalMap: stoneNormal,
    normalScale: new T.Vector2(0.82, 0.82),
    roughnessMap: stoneARM,
    aoMap: stoneARM,
    color: 0xe5e0d9,
    roughness: 0.9,
  });
  const curb = paving.clone();
  curb.color.set(0xb8b3ab);
  const paint = new T.MeshStandardMaterial({
    map: asphalt,
    normalMap: normal,
    normalScale: new T.Vector2(0.48, 0.48),
    roughness: 0.83,
    color: new T.Color(5.4, 5.2, 4.76),
  });
  const yellow = paint.clone();
  yellow.color.setRGB(7.4, 3.81, 0.48);
  const lawn = new T.MeshStandardMaterial({
    map: asphalt,
    normalMap: normal,
    normalScale: new T.Vector2(0.19, 0.19),
    roughness: 0.97,
  });
  lawn.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec2 uv = vMapUv;
      vec2 turned = mat2(.75,-.662,.662,.75)*uv;
      float blades=(texture2D(map,uv*vec2(1.65,3.0)).g+texture2D(map,turned*2.2).g)*.5;
      float damp = clamp(texture2D(map,turned*.151).g,.04,.11) + clamp(texture2D(map,uv*.077).g,.04,.11);
      float dry = smoothstep(.086,.23,damp+.024*sin(uv.x*.56+uv.y*.38));
      vec3 grass = mix(vec3(.038,.079,.02),vec3(.115,.136,.036),dry);
      diffuseColor.rgb = grass*clamp(.42+blades*7.2,.45,1.65)*(.94+.069*sin(.86*turned.x));
    `,
    );
  };
  return [
    paths.lawn.mesh(lawn, 0),
    paths.walk.mesh(paving, 1),
    paths.curbs.mesh(curb, 2),
    paths.tar.mesh(road, 3),
    paths.white.mesh(paint, 4),
    paths.gold.mesh(yellow, 5),
  ];
}
