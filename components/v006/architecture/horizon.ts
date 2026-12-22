import * as T from 'three';
import type { Tile } from '../../v005/buildings/footprints';

// At a distance, shade whole walls in one pass. The local bay spacing
// matches the near façades. Filter sub-pixel mullions before they shimmer.
export function horizonMaterial() {
  const material = new T.MeshBasicMaterial({ vertexColors: true });
  material.customProgramCacheKey = () => 'boston-horizon';
  material.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 vBay;\n';
    shader.vertexShader =
      varying +
      'attribute vec3 bay;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBay=bay;');
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
      #include <color_fragment>
      if (vBay.z > .5) {
        float tower=step(1.5,vBay.z);
        vec2 p=fract(vBay.xy);
        vec2 cell=floor(vBay.xy);
        vec2 edge=min(p,1.-p);
        vec2 aa=max(fwidth(vBay.xy)*.48,vec2(.009));
        vec2 inset=mix(vec2(.19,.18),vec2(.042,.11),tower);
        vec2 mask=smoothstep(inset-aa,inset+aa,edge);
        vec2 pane=mix(mask,1.-2.*inset,smoothstep(vec2(.17),vec2(.55),aa));
        float seed=fract(sin(dot(cell,vec2(15.741,87.143)))*371.31);
        float rise=smoothstep(1.,30.,vBay.y);
        vec3 glass=mix(vec3(.034,.055,.078),vec3(.093,.178,.248),rise);
        glass*=.82+.38*seed;
        glass=mix(glass,vec3(.39,.26,.15),smoothstep(.96,1.,seed)*.58);
        diffuseColor.rgb=mix(diffuseColor.rgb,glass,pane.x*pane.y);
        diffuseColor.rgb*=.73+.27*smoothstep(-.2,2.4,vBay.y);
      }
      `,
      );
  };
  return material;
}

// Reserve one draw per neighbourhood. When a parcel switches between
// skyline and close detail, change its indices only. Two coincident
// surfaces would cause depth fighting, especially at longer sightlines.
function build(tiles: Tile[], material: T.Material) {
  const positions: number[] = [],
    colors: number[] = [],
    bays: number[] = [],
    indices: number[] = [];
  const tint = new T.Color();
  const ranges = tiles.map((tile) => {
    const start = indices.length;
    for (const { path, top, tower, clay, grade } of tile.lots) {
      const { floor, bottom } = grade!;
      const height = top + floor;
      for (let i = 0; i < path.length; i++) {
        const a = path[i],
          b = path[(i + 1) % path.length];
        const dx = b[0] - a[0],
          dz = b[1] - a[1];
        const span = Math.hypot(dx, dz);
        if (span < 0.001) continue;
        const n = positions.length / 3;
        const columns = Math.max(1, Math.round(span / (tower ? 1.73 : 2.87)));
        const courses = Math.max(1, Math.round(top / 3.32));
        const base = ((bottom - floor) * courses) / top;
        const style = tower ? 2 : 1;
        const exposure = Math.max(0, (-0.3 * dz - 0.95 * dx) / span);
        tint.setHex(clay).multiplyScalar((0.62 + exposure * 0.68) * (tower ? 0.66 : 0.91));
        positions.push(a[0], bottom, a[1], b[0], bottom, b[1], b[0], height, b[1], a[0], height, a[1]);
        bays.push(0, base, style, columns, base, style, columns, courses, style, 0, courses, style);
        for (let k = 0; k < 4; k++) colors.push(tint.r, tint.g, tint.b);
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      // Low roofs are visible when looking down a hill. Always close the
      // polygon, including the notches in the survey's irregular outlines.
      const n = positions.length / 3;
      const ring = path.map(([x, z]) => new T.Vector2(x, z));
      for (const [x, z] of path) {
        positions.push(x, height, z);
        colors.push(0.19, 0.176, 0.157);
        bays.push(0, 0, 0);
      }
      for (const [a, b, c] of T.ShapeUtils.triangulateShape(ring, [])) indices.push(n + c, n + b, n + a);
    }
    return { tile, start, end: indices.length, hidden: false };
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute('bay', new T.Float32BufferAttribute(bays, 3));
  geo.setIndex(indices);
  const index = geo.getIndex()!;
  const source = index.array.slice();
  const mesh = new T.Mesh(geo, material);
  mesh.name = 'Distant façades and rooftops';
  const update = (near: Set<Tile>) => {
    if (!ranges.some((r) => r.hidden !== near.has(r.tile))) return;
    let count = 0;
    for (const r of ranges) {
      r.hidden = near.has(r.tile);
      if (r.hidden) continue;
      index.array.set(source.subarray(r.start, r.end), count);
      count += r.end - r.start;
    }
    geo.setDrawRange(0, count);
    index.needsUpdate = true;
  };
  return { mesh, update };
}

export function horizon(tiles: Tile[], group: T.Group) {
  const material = horizonMaterial();
  const buckets = new Map<string, { bounds: T.Box2; tiles: Tile[]; patch?: ReturnType<typeof build> }>();
  const center = new T.Vector2();
  for (const tile of tiles) {
    tile.bounds.getCenter(center);
    const key = Math.floor(center.x / 232) + ',' + Math.floor(center.y / 232);
    const bucket = buckets.get(key) ?? { bounds: new T.Box2(), tiles: [] as Tile[] };
    bucket.tiles.push(tile);
    bucket.bounds.union(tile.bounds);
    buckets.set(key, bucket);
  }
  return {
    material,
    update(p: T.Vector2, near: Set<Tile>) {
      for (const b of buckets.values()) {
        const d = b.bounds.distanceToPoint(p);
        if (d > 1170) {
          if (b.patch) {
            b.patch.mesh.visible = false;
            if (d > 1350) {
              group.remove(b.patch.mesh);
              b.patch.mesh.geometry.dispose();
              b.patch = undefined;
            }
          }
          continue;
        }
        if (!b.patch) {
          b.patch = build(b.tiles, material);
          group.add(b.patch.mesh);
        }
        b.patch.mesh.visible = true;
        b.patch.update(near);
      }
    },
  };
}
