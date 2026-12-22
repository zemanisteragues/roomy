import * as T from 'three';
import type { Point } from '../../../lib/navigation';
import type { City } from '../../../lib/v006/city';
import { canvas } from '../../v003/streets/geometry';
import { common, type Fixture } from './fixtures';

// RGB encodes asphalt, paving and traffic paint. The remaining unpainted
// surface is grass. Alpha stores soft contact shadows. A single mask on
// the relief mesh avoids depth fights on long grades and at intersections.
const pavement = '#00da00',
  asphalt = '#ff0000',
  ivory = '#ff00ff',
  gold = '#0000ff';
export const tileSize = 64;
const pad = 2;
const plazas: Point[][] = [
  [
    [150, 121],
    [202, 99],
    [227, 123],
    [197, 153],
    [179, 191],
    [145, 185],
    [142, 136],
  ],
  [
    [161, 170],
    [194, 138],
    [222, 149],
    [220, 159],
    [201, 181],
    [181, 188],
  ],
  [
    [77, 130],
    [206, 80],
    [218, 126],
    [180, 138],
    [152, 180],
    [85, 179],
  ],
  [
    [284, -238],
    [322, -283],
    [398, -283],
    [435, -243],
    [418, -189],
    [369, -168],
    [327, -184],
  ],
];
function trace(points: Point[], closed = false) {
  const path = new Path2D();
  path.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) path.lineTo(...points[i]);
  if (closed) path.closePath();
  return path;
}

function markers(path: Point[], half: number, direction: string, name: string, c: CanvasRenderingContext2D) {
  const meter = [0];
  for (let i = 1; i < path.length; i++)
    meter.push(meter[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const length = meter.at(-1)!;
  if (length < 17 || /alley|ramp|private/i.test(name)) return;
  // Keep the lane offsets even through winding streets.
  function at(d: number) {
    let i = 1;
    while (i < meter.length - 1 && meter[i] < d) i++;
    const span = meter[i] - meter[i - 1] || 1;
    const a = path[i - 1],
      b = path[i],
      t = (d - meter[i - 1]) / span;
    return {
      x: a[0] + t * (b[0] - a[0]),
      z: a[1] + t * (b[1] - a[1]),
      nx: (a[1] - b[1]) / span,
      nz: (b[0] - a[0]) / span,
    };
  }
  const stripe = (d: number) => {
    const { x, z, nx, nz } = at(d);
    c.save();
    c.translate(x, z);
    c.rotate(Math.atan2(nz, nx));
    c.fillStyle = ivory;
    const count = Math.round((half * 2) / 0.82);
    for (let i = 0; i < count; i++) c.fillRect(((i + 0.25) * half * 2) / count - half, -1.52, 0.44, 3.04);
    c.restore();
  };
  const zebra = length > 48 && !/interstate|expressway|tunnel|morrissey|highway/i.test(name);
  if (zebra) {
    stripe(9.1);
    if (length > 80) stripe(length - 9.1);
  }
  const start = zebra ? 11.75 : 6.5,
    end = length - (zebra && length > 80 ? 11.75 : 6.5);
  const sections: ReturnType<typeof at>[] = [];
  for (let u = start; u < end; u += 1.5) sections.push(at(u));
  sections.push(at(end));
  function stroke(offset: number, width: number, color: string) {
    c.beginPath();
    for (const p of sections) c.lineTo(p.x + p.nx * offset, p.z + p.nz * offset);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  c.lineCap = 'butt';
  for (const side of [-1, 1]) {
    const center = direction ? 0 : half * 0.5;
    for (const tire of [-0.75, 0.75]) stroke(side * (center + tire), 0.31, '#eb0000');
    stroke(side * (half - 0.63), 0.124, ivory);
    if (!direction) stroke(side * 0.132, 0.128, gold);
  }
  if (direction && half >= 4) {
    c.setLineDash([3.2, 5.8]);
    stroke(0, 0.145, ivory);
    c.setLineDash([]);
  }
}

export function paint(city: City, fixtures: Fixture[], x: number, z: number, ppm: number) {
  const w = (tileSize + 2 * pad) * ppm;
  const c = canvas(w);
  c.fillStyle = '#000000';
  c.fillRect(0, 0, w, w);
  c.setTransform(ppm, 0, 0, ppm, ppm * (pad - x), ppm * (pad - z));
  const half = tileSize * 0.5;
  const radius = half * Math.SQRT2 + 18;
  const streets = city
    .nearStreets(x + half, z + half, radius)
    .filter((s) => s.path.length > 1)
    .map((s) => ({
      ...s,
      width: city.roadWidth(s.name),
      line: trace(s.path),
    }));
  const buildings = city.nearBuildings(x + half, z + half, radius).map((b) => trace(b.path, true));
  c.lineJoin = 'round';
  c.lineCap = 'round';
  function stroke(path: Path2D, width: number, color: string) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke(path);
  }
  if (x > -520 && z > -530 && z < 550) {
    c.fillStyle = pavement;
    for (const poly of plazas) c.fill(trace(poly, true));
    for (const w of city.walks) if (w.path.length > 1) stroke(trace(w.path), w.width, '#00bd00');
  }
  if (x > -2400 && x < -1870 && z > -4920 && z < -4510)
    for (const w of common) stroke(trace(w.path), w.width, '#00b500');
  for (const b of buildings) stroke(b, 4.6, '#00b500');
  for (const s of streets) stroke(s.line, s.width + (s.width < 4 ? 0 : 5.2), pavement);
  const lanes = streets.filter((s) => s.width >= 4);
  for (const s of lanes) stroke(s.line, s.width + 0.72, '#008500');
  for (const s of lanes) stroke(s.line, s.width + 0.58, '#00f500');
  for (const s of lanes) stroke(s.line, s.width, '#9c0000');
  for (const s of lanes) stroke(s.line, s.width - 0.51, asphalt);
  if (ppm >= 4) {
    for (const s of lanes) markers(s.path, s.width * 0.5, s.direction, s.name, c);
  }
  if (ppm > 8) {
    // Cast-iron radial tree grates cut into pavement. Painting them into
    // the same material keeps the rings flush on a sloping sidewalk.
    for (const f of fixtures) {
      if (f.kind !== 'tree' || !f.street) continue;
      c.save();
      c.translate(f.x, f.z);
      c.rotate(-f.yaw);
      c.fillStyle = '#006c00';
      c.fillRect(-0.66, -0.66, 1.32, 1.32);
      c.fillStyle = '#950000';
      c.fillRect(-0.61, -0.61, 1.22, 1.22);
      c.strokeStyle = '#004d00';
      for (const r of [0.29, 0.56]) {
        c.beginPath();
        c.arc(0, 0, r, 0, Math.PI * 2);
        c.lineWidth = 0.044;
        c.stroke();
      }
      for (let i = 0; i < 24; i++) {
        c.rotate(Math.PI / 12);
        c.fillStyle = '#00a500';
        c.fillRect(-0.021, 0.3, 0.042, 0.25);
      }
      c.restore();
    }
  }
  // Diffuse occlusion around the feet of structures and trees. Subsequent
  // sunlight/shadowing still reacts to the actual geometry above these marks.
  c.globalCompositeOperation = 'destination-out';
  for (const b of buildings) {
    stroke(b, 4.1, '#00000015');
    stroke(b, 1.65, '#00000033');
    stroke(b, 0.5, '#00000052');
  }
  for (const f of fixtures) {
    if (f.kind === 'rail') continue;
    const r = f.kind === 'tree' ? 2.1 : f.kind === 'bench' ? 1.25 : 0.64;
    if (
      f.x < x - pad - r ||
      f.x > x + tileSize + pad + r ||
      f.z < z - pad - r ||
      f.z > z + tileSize + pad + r
    )
      continue;
    const shade = c.createRadialGradient(f.x, f.z, 0.1, f.x, f.z, r);
    shade.addColorStop(0, '#000000bf');
    shade.addColorStop(0.35, '#00000048');
    shade.addColorStop(1, '#00000000');
    c.fillStyle = shade;
    c.fillRect(f.x - r, f.z - r, 2 * r, 2 * r);
  }
  const mask = new T.CanvasTexture(c.canvas);
  mask.flipY = false;
  mask.repeat.setScalar(tileSize / (tileSize + 2 * pad));
  mask.offset.setScalar(pad / (tileSize + 2 * pad));
  mask.anisotropy = 8;
  return mask;
}

// Separate noise for the turf, avoiding road cracks in the lawn. The
// material samples this at three scales, from tufts to damp patches.
export function meadowNoise() {
  const bytes = new Uint8Array(256 * 256);
  let seed = 9721;
  for (let i = 0; i < bytes.length; i++) bytes[i] = ((seed = (seed * 16807) % 2147483647) >>> 14) & 255;
  const texture = new T.DataTexture(bytes, 256, 256, T.RedFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// The terrain mask has local UVs with a two-metre gutter for mip filtering.
// All scanned material layers use world coordinates, including across tiles.
export function surface(images: T.Texture[], mask: T.Texture, turf: T.Texture) {
  const m = new T.MeshStandardMaterial({ map: mask, roughness: 1 });
  m.onBeforeCompile = (shader) => {
    const [asphalt, ridges, tar, stone, grain, slab] = images;
    Object.assign(shader.uniforms, {
      asphalt: { value: asphalt },
      ridges: { value: ridges },
      tar: { value: tar },
      stone: { value: stone },
      grain: { value: grain },
      slab: { value: slab },
      turf: { value: turf },
    });
    shader.vertexShader =
      'varying vec3 land;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n land=position;');
    shader.fragmentShader =
      `
      varying vec3 land;
      uniform sampler2D asphalt, ridges, tar, stone, grain, slab, turf;
    ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      vec4 mask = texture2D(map, vMapUv);
      float road=smoothstep(.0,.65,mask.r), walk=smoothstep(.0,.72,mask.g);
      float yellow=smoothstep(.2,.7,(1.-mask.r)/max(.001,mask.b));
      vec2 pos=land.xz*vec2(1.,-1.);
      vec2 aUv=pos*.31, sUv=pos*.33;
      mat2 turn=mat2(.8,.6,-.6,.8);
      vec2 q=turn*pos;
      vec3 base=texture2D(asphalt,aUv).rgb;
      float grit=texture2D(asphalt,q*.55).g;
      float blades=texture2D(turf,pos*vec2(.33,.17)).r;
      float broad=texture2D(turf,q*.00068).r;
      float dry=clamp(broad*.78+.22*texture2D(turf,pos*.0068).r,0.,1.);
      float tufts=texture2D(turf,q*.04).r;
      vec3 meadow=mix(vec3(.042,.087,.027),vec3(.129,.149,.045),dry);
      meadow*=(.6+.5*blades+.3*tufts)*(.99+.032*sin(.67*q.y));
      float edge=1.-smoothstep(.29,.72,land.y);
      meadow=mix(meadow,vec3(.29,.25,.17)*(.75+blades*.5),edge);
      vec3 sidewalk=texture2D(stone,sUv).rgb*vec3(.85,.81,.76)*(.33+.65*mask.g);
      vec3 street=(base*.69+.31*grit)*vec3(.54,.572,.63)*(.42+mask.r*.59)*(.84+.32*broad);
      vec3 lines=mix(vec3(.66,.644,.604),vec3(.87,.48,.045),yellow);
      lines*=clamp(.46+base.g*5.,.57,1.22);
      vec3 lawn=mix(meadow,sidewalk,walk);
      float crisp=1.-smoothstep(7.,19.,length(cameraPosition.xz-land.xz));
      float stripe=mix(mask.b,smoothstep(.22,.78,mask.b),crisp);
      vec3 albedo=mix(mix(lawn,street,road),lines,stripe);
      diffuseColor.rgb=albedo*mask.a;
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      float roughnessFactor=mix(.955,texture2D(slab,sUv).g*.89,walk);
      roughnessFactor=mix(roughnessFactor,texture2D(tar,aUv).g*.8,road);
      roughnessFactor=clamp(roughnessFactor,.58,.99);
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      vec2 grooves=mix(vec2(blades-.5,tufts-.5)*.28,texture2D(grain,sUv).rg-.5,walk);
      grooves=mix(grooves,texture2D(ridges,aUv).rg-.5,road);
      normal=normalize(normal+mat3(viewMatrix)*vec3(grooves.x,0.,-grooves.y)*1.13);
    `,
        );
  };
  return m;
}
