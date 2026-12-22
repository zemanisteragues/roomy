import * as T from 'three';
import type { Point } from '../../../lib/navigation';
import type { City } from '../../../lib/v006/city';
import { canvas } from '../../v003/streets/geometry';
import { atmosphere } from '../../../lib/v006/atmosphere';
import { headlights } from '../vehicle/lights';
import { common, hasCrossing, type Fixture } from './fixtures';

// Red encodes asphalt, green encodes paving and blue marks traffic paint
// on the road or brick on the sidewalk. Unmarked terrain is grass. Alpha
// stores occlusion. One surface keeps the detail flush on steep grades.
const pavement = '#00c900',
  asphalt = '#ff0000',
  ivory = '#ff00ff',
  gold = '#0000ff',
  brick = '#00d7ff';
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

function accessCover(c: CanvasRenderingContext2D) {
  // Cast-iron cover with a set-in rim and raised checkerboard centre.
  for (const [r, color] of [
    [0.42, '#6b0000'],
    [0.38, '#b20000'],
    [0.35, '#4d0000'],
    [0.32, '#8c0000'],
  ] as const) {
    c.beginPath();
    c.fillStyle = color;
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
  }
  c.rotate(0.67);
  c.fillStyle = '#bf0000';
  for (let i = -3; i <= 3; i++)
    for (let k = -3; k <= 3; k++) {
      if (i * i + k * k < 14) c.fillRect(i * 0.074 - 0.024, k * 0.074 - 0.024, 0.048, 0.048);
    }
}

// Each bit indicates a clear left shoulder, centreline or right shoulder.
// Share the visibility samples between tiles and texture resolutions.
const clearance = new WeakMap<Point[], Uint8Array>();
const left = 1,
  middle = 2,
  right = 4;
function markers(
  city: City,
  path: Point[],
  half: number,
  direction: string,
  name: string,
  c: CanvasRenderingContext2D,
  bridge: boolean,
) {
  const meter = [0];
  for (let i = 1; i < path.length; i++)
    meter.push(meter[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const length = meter.at(-1)!;
  if ((!bridge && length < 17) || /alley|ramp|private/i.test(name)) return;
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
  function allowed({ x, z, nx, nz }: ReturnType<typeof at>, offset: number, margin = 0.45) {
    return city.clearOfRoad(x + nx * offset, z + nz * offset, margin, name);
  }
  const stripe = (d: number) => {
    const p = at(d);
    if (![-half, 0, half].every((offset) => allowed(p, offset, 1.55))) return;
    const { x, z, nx, nz } = p;
    c.save();
    c.translate(x, z);
    c.rotate(Math.atan2(nz, nx));
    c.fillStyle = ivory;
    const count = Math.round((half * 2) / 0.82);
    for (let i = 0; i < count; i++) c.fillRect(((i + 0.25) * half * 2) / count - half, -1.52, 0.44, 3.04);
    c.restore();
  };
  // A survey seam in the middle of a bridge is not a junction. Carry both
  // lane borders and the centreline through it without a crosswalk or gap.
  const zebra = !bridge && hasCrossing(name, length);
  if (zebra) {
    stripe(9.1);
    if (length > 80) stripe(length - 9.1);
  }
  const start = bridge ? 0 : zebra ? 11.75 : 6.5,
    end = bridge ? length : length - (zebra && length > 80 ? 11.75 : 6.5);
  const sections: ReturnType<typeof at>[] = [];
  for (let u = start; u < end; u += 1.5) sections.push(at(u));
  sections.push(at(end));
  // Survey lines can also cross midway along a street. Stop the markings
  // where another road begins, even on a continuous bridge record.
  let visible = clearance.get(path);
  if (!visible) {
    visible = Uint8Array.from(
      sections,
      (p) =>
        (allowed(p, 0.63 - half) ? left : 0) |
        (allowed(p, 0) ? middle : 0) |
        (allowed(p, half - 0.63) ? right : 0),
    );
    clearance.set(path, visible);
  }
  function stroke(offset: number, width: number, color: string) {
    c.beginPath();
    const track = Math.abs(offset) < 1 ? middle : offset < 0 ? left : right;
    let drawing = false;
    for (let i = 0; i < sections.length; i++) {
      if (!(visible![i] & track)) {
        drawing = false;
        continue;
      }
      const p = sections[i],
        x = p.x + p.nx * offset,
        z = p.z + p.nz * offset;
      if (drawing) c.lineTo(x, z);
      else c.moveTo(x, z);
      drawing = true;
    }
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  c.lineCap = 'butt';
  for (const side of [-1, 1]) {
    if (!bridge) {
      // Granite curb joints and occasional storm drains, aligned to the
      // original street so a tile boundary never restarts the pattern.
      c.setLineDash([0.037, 1.64]);
      stroke(side * (half + 0.21), 0.23, '#007800');
      c.setLineDash([]);
      for (let d = start + (side > 0 ? 4.5 : 13.8); d < end; d += 32.5) {
        const p = at(d);
        if (!allowed(p, side * (half - 0.3))) continue;
        const { x, z, nx, nz } = p;
        c.save();
        c.translate(x + nx * side * (half - 0.3), z + nz * side * (half - 0.3));
        c.rotate(Math.atan2(nz, nx));
        c.fillStyle = '#620000';
        c.fillRect(-0.205, -0.46, 0.41, 0.92);
        c.fillStyle = '#b90000';
        for (let i = 0; i < 10; i++) c.fillRect(-0.17, -0.42 + i * 0.09, 0.34, 0.036);
        c.restore();
      }
    }
    const center = direction && half < 4 ? 0 : half * 0.5;
    if (center || side > 0)
      for (const tire of [-0.75, 0.75]) {
        stroke(side * (center + tire), 0.67, '#f40000');
        stroke(side * (center + tire), 0.34, '#e60000');
      }
    const median = /interstate|expressway/i.test(name) && side === (direction === 'TF' ? 1 : -1);
    stroke(side * (half - 0.63), 0.124, median ? gold : ivory);
    if (!direction) stroke(side * 0.132, 0.128, gold);
  }
  if (direction && half >= 4) {
    c.setLineDash([3.2, 5.8]);
    stroke(0, 0.145, ivory);
    c.setLineDash([]);
  }
  if (!bridge)
    for (let d = start + 10; d < end - 3; d += 57) {
      const { x, z, nx, nz } = at(d);
      c.save();
      c.translate(x + nx * 0.28 * half, z + nz * 0.28 * half);
      accessCover(c);
      c.restore();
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
  // The city's spatial index returns whole 128 m cells. Reject geometry
  // outside the paint gutter before tracing paths on each resolution change.
  // Test the bounding box so long roads that cross both edges still appear.
  function touches(path: Point[], margin: number) {
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const [u, v] of path) {
      left = Math.min(left, u);
      top = Math.min(top, v);
      right = Math.max(right, u);
      bottom = Math.max(bottom, v);
    }
    return (
      right >= x - margin &&
      left <= x + tileSize + margin &&
      bottom >= z - margin &&
      top <= z + tileSize + margin
    );
  }
  const streets = city
    .nearStreets(x + half, z + half, radius)
    .filter((s) => s.path.length > 1 && touches(s.path, pad + 16))
    .map((s) => ({
      ...s,
      width: city.roadWidth(s.name),
      line: trace(s.path),
    }));
  const buildings = city
    .nearBuildings(x + half, z + half, radius)
    .filter((b) => touches(b.path, pad + 3))
    .map((b) => trace(b.path, true));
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
  if (x > -2400 && x < -1870 && z > -4920 && z < -4510) {
    const paths = common.map((w) => ({ path: trace(w.path), width: w.width }));
    for (const p of paths) stroke(p.path, p.width + 0.23, '#006600');
    for (const p of paths) stroke(p.path, p.width + 0.12, '#00ed00');
    for (const p of paths) stroke(p.path, p.width - 0.16, brick);
  }
  for (const b of buildings) stroke(b, 4.6, '#00b500');
  // The short embankment outside a bridge parapet is faced with stone
  // down to the waterline. Lay it under the regular lanes and sidewalks.
  for (const s of streets) {
    if (city.bridges.includes(s.id)) stroke(s.line, s.width + 15, '#007200');
  }
  for (const s of streets) {
    // In the historic blocks the shopping frontages continue all the way
    // to the sidewalk. Derive the finish from the street, never the tile.
    const [sx, sz] = s.path[0];
    const historic = sx < -1800 && sz < -3700;
    const shops = historic && /^(Newbury|Boylston|Charles) St$/.test(s.name);
    const pavers =
      historic && /^(Newbury|Charles|Beacon|Marlborough|Mount Vernon|Joy|Acorn|Brimmer) St$/.test(s.name);
    const apron = s.width < 4 ? 0 : shops ? 12 : 5.2;
    stroke(s.line, s.width + apron, pavers ? brick : pavement);
  }
  const lanes = streets.filter((s) => s.width >= 4);
  for (const s of lanes) stroke(s.line, s.width + 0.78, '#007900');
  for (const s of lanes) stroke(s.line, s.width + 0.68, '#00ff00');
  for (const s of lanes) stroke(s.line, s.width + 0.2, '#007700');
  for (const s of lanes) stroke(s.line, s.width, '#730000');
  for (const s of lanes) stroke(s.line, s.width - 0.26, '#cf0000');
  for (const s of lanes) stroke(s.line, s.width - 0.91, asphalt);
  if (ppm >= 4) {
    for (const s of lanes)
      markers(city, s.path, s.width * 0.5, s.direction, s.name, c, city.bridges.includes(s.id));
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
      if (ppm <= 8) {
        c.restore();
        continue;
      }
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
      wetness: atmosphere.wet,
      snowCover: atmosphere.snow,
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
      uniform float wetness, snowCover;
      uniform sampler2D asphalt, ridges, tar, stone, grain, slab, turf;
    ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      vec4 mask = texture2D(map, vMapUv);
      float dist=length(cameraPosition.xz-land.xz);
      // Both yellow stripes and clay paving use blue. Only the latter
      // is mixed with green, and no painted roads use the green channel.
      float clay=smoothstep(.06,.46,mask.g);
      float paint=mask.b*(1.-clay);
      float tarWeight=min(1.,mask.r+paint);
      float road=smoothstep(.025,.39,tarWeight);
      float walk=smoothstep(.0,.58,mask.g);
      float yellow=smoothstep(.24,.76,(1.-mask.r)/max(.001,mask.b));
      vec2 pos=land.xz*vec2(1.,-1.);
      vec2 aUv=pos*.31, sUv=pos*.265;
      mat2 turn=mat2(.8,.6,-.6,.8);
      vec2 q=turn*pos;
      vec3 base=texture2D(asphalt,aUv).rgb;
      float grit=texture2D(asphalt,q*.49).g;
      float blades=texture2D(turf,pos*vec2(.33,.17)).r;
      float broad=texture2D(turf,q*.00068).r;
      float patches=texture2D(turf,pos*.0068).r;
      float dry=clamp(broad*.56+patches*.44,0.,1.);
      float tufts=texture2D(turf,q*.04).r;
      vec3 meadow=mix(vec3(.033,.079,.019),vec3(.147,.157,.046),dry);
      // Different frequencies for tufts, parched soil and mower tracks.
      float cut=sin(1.95*q.y+.26*broad);
      meadow*=(.55+.38*blades+.52*tufts)*(1.+.052*cut);
      float edge=1.-smoothstep(.29,.72,land.y);
      meadow=mix(meadow,vec3(.29,.25,.17)*(.75+blades*.5),edge);

      vec3 paving=texture2D(stone,sUv).rgb;
      vec3 sidewalk=paving*vec3(.84,.84,.84)*(.18+mask.g);
      sidewalk*=.78+.29*broad+.15*patches;
      // Staggered courses along historic sidewalks. Filter narrow mortar
      // joints across a whole pixel before the bricks get subpixel thin.
      vec2 brick=pos/vec2(.23,.115);
      vec2 fw=max(fwidth(brick),vec2(.001));
      if(clay*mask.b > .001) {
        brick.x+=mod(floor(brick.y),2.)*.5;
        vec2 seam=abs(fract(brick)-.5);
        vec2 joint=smoothstep(vec2(.48,.46)-fw*.45,vec2(.48,.46)+fw*.45,seam);
        float bond=(1.-smoothstep(.3,1.3,fw.y));
        float patina=textureLod(turf,(floor(brick)+.5)/256.,0.).r;
        vec3 fired=mix(vec3(.49,.223,.121),vec3(.88,.448,.27),mix(.5,patina,bond));
        vec3 pavers=mix(fired,vec3(.38,.28,.22),max(joint.x,joint.y)*bond);
        sidewalk=mix(sidewalk,paving*pavers*(.78+.42*patches),clay*mask.b);
      }

      vec3 aggregate=mix(base,vec3(grit),.21+.37*patches);
      vec3 street=aggregate*vec3(.475,.511,.576)*(.16+tarWeight*.84)*(.76+.48*broad);
      // Aggregate shows through worn striping. Fade lane paint before
      // switching to the coarsest map which has no painted line detail.
      vec3 lines=mix(vec3(.61,.587,.541),vec3(.85,.476,.046),yellow);
      float wear=clamp(.21+base.g*5.1+.31*tufts,.32,1.17);
      vec3 lawn=mix(meadow,sidewalk,walk);
      float stripe=paint*(1.-smoothstep(43.,79.,dist));
      vec3 albedo=mix(mix(lawn,street,road),lines, stripe*min(1.,wear));
      // Uneven wet patches collect in the asphalt. Plowed lanes hold less
      // snow than verges, unmown lawns and sheltered strips by the curb.
      float standing=wetness*smoothstep(.22,.67,patches*.65+tufts*.35)*road;
      albedo*=1.-wetness*(.15+.27*road)*(1.-stripe);
      float bank=1.-smoothstep(.55,.96,tarWeight);
      float drift=mix(.78+.19*patches,.48+.35*tufts,walk);
      drift=mix(drift,.11*tufts+.63*bank,road);
      vec3 ice=vec3(.72,.79,.87)*(.78+blades*.25+patches*.12);
      albedo=mix(albedo,ice,snowCover*drift*(1.-.82*stripe));
      diffuseColor.rgb=albedo*mask.a;
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      float roughnessFactor=mix(.955,texture2D(slab,sUv).g*.89,walk);
      roughnessFactor=mix(roughnessFactor,texture2D(tar,aUv).g*.76+.08*patches,road);
      roughnessFactor=mix(clamp(roughnessFactor,.58,.99),.21,wetness*(.31+.33*road)+.36*standing);
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      vec2 grooves=mix(vec2(blades-.5,tufts-.5)*.28,texture2D(grain,sUv).rg-.5,walk);
      grooves=mix(grooves,texture2D(ridges,aUv).rg-.5,road);
      normal=normalize(normal+mat3(viewMatrix)*vec3(grooves.x,0.,-grooves.y)*1.48*(1.-.86*standing));
    `,
        );
    headlights(shader);
  };
  return m;
}
