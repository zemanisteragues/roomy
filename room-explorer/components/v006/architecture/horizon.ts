import * as T from 'three';
import { Earcut } from 'three/src/extras/Earcut.js';
import type { Tile } from '../../v005/buildings/footprints';
import { atmosphere } from '../../../lib/v006/atmosphere';
import { interiorLight } from './windows';
import { rooftops } from './rooftops';

// Haze in clear weather leaves contrast on tall buildings above the
// street. Return to the exact sky tint before the streaming boundary.
function skylineHaze(shader: { vertexShader: string; fragmentShader: string }, instanced: boolean) {
  const at = instanced ? '(instanceMatrix*vec4(position,1.)).xyz' : 'position';
  const varying = 'varying vec2 vSkylineDistance;\n';
  shader.vertexShader =
    varying +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vec3 roofPosition=${at};
    vSkylineDistance=vec2(length(roofPosition.xz-cameraPosition.xz),roofPosition.y-cameraPosition.y);
  `,
    );
  shader.fragmentShader =
    varying +
    shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `
    vec3 beforeHaze=gl_FragColor.rgb;
    #include <fog_fragment>
    #if defined(USE_FOG) && !defined(FOG_EXP2)
      if(${instanced ? 'true' : 'closeDetail > .5'}){
        float highAir=smoothstep(4.,68.,vSkylineDistance.y);
        float clearAir=smoothstep(700.,1100.,fogFar);
        float beyond=smoothstep(250.,760.,vSkylineDistance.x);
        float fade=1.-smoothstep(1060.,1160.,vSkylineDistance.x);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,beforeHaze,(.10+.28*highAir)*clearAir*beyond*fade);
      }
    #endif
  `,
    );
}

// Give a curtain wall one coherent tint per face and reflect a broad sky
// gradient. Wider structural columns and mechanical bands remain legible
// long after individual panes fall below a pixel.
const farGlazing = /* glsl */ `
  if(closeDetail > .5){
    float style=fract(dot(floor(vOrigin.xz*.5+.5),vec2(.637,.421)));
    vec2 across=normalize(vPitch.xz);
    vec2 unitNormal=vec2(-across.y,across.x);
    vec2 toEye=cameraPosition.xz-vOrigin.xz-vPitch.xz*vBay.x;
    float aspect=abs(dot(normalize(toEye),unitNormal));
    float exposure=.45+.55*max(0.,dot(unitNormal,vec2(-.75,.66)));
    float heightMix=smoothstep(2.,58.,vBay.y*vPitch.y);
    float shine=mix(.36,1.,heightMix)*(.55+.45*exposure);
    vec3 sky=mix(vec3(.131,.248,.356),vec3(.38,.405,.39),style);
    sky=mix(sky,vec3(.37,.235,.146),dusk*.77);
    float louver=1.-smoothstep(.019-aa.y*.2,.062+aa.y*.2,abs(fract(vBay.y/5.+.57)-.5));
    float pier=1.-smoothstep(.012-aa.x*.23,.038+aa.x*.23,abs(fract(vBay.x/4.+.5)-.5));
    vec3 glazing=mix(vec3(.019,.046,.064),sky,shine*(.58+.35*(1.-aspect)));
    glazing*=.87+.27*seed;
    glass=mix(glass,glazing,tower*.89);
    glass*=1.-tower*(.28*louver+.22*pier);
    diffuseColor.rgb*=mix(.80,1.10,exposure)*(.66+.34*heightMix);
    diffuseColor.rgb*=1.-.27*tower*louver;

    // Across a courtyard the same proxy can be only a few metres away.
    // Filter each frame and sill by its projected width.
    float closeBay=1.-smoothstep(.012,.055,max(aa.x,aa.y));
    if(closeBay>.0){
      vec2 borders=edge-inset;
      float frame=min(borders.x,borders.y);
      float px=max(aa.x,aa.y);
      vec3 trim=mix(vec3(.29,.26,.218),vec3(.093,.112,.12),style);
      float sill=(1.-smoothstep(.014,.018+aa.y,abs(p.y-inset.y+.028)))
                *smoothstep(-.052-aa.x,-.052+aa.x,borders.x);
      float reveal=smoothstep(-.031-px,-.031+px,frame);
      diffuseColor.rgb*=1.-closeBay*reveal*.65;
      diffuseColor.rgb=mix(diffuseColor.rgb,trim*1.47,sill*closeBay);
      float shade=1.-smoothstep(.0,.18,1.-inset.y-p.y);
      float blind=step(.64,seed)*smoothstep(.53+.24*style-aa.y,.53+.24*style+aa.y,p.y);
      vec3 paneColor=glass*(.69+.46*smoothstep(.28,.77,p.y));
      paneColor=mix(paneColor,vec3(.26,.237,.212),blind*.7);
      paneColor*=1.-.5*shade;
      float bars=1.-smoothstep(.006,.012+px,min(abs(p.x-.5),abs(p.y-.534)));
      float jamb=1.-smoothstep(.012-px,.029+px,frame);
      glass=mix(glass,mix(paneColor,trim,.83*max(jamb,bars)),closeBay);
      pane.x*=1.-closeBay*.49*max(jamb,bars);
    }
  }
`;

// At a distance, shade whole walls in one pass. The local bay spacing
// matches the near façades. Filter sub-pixel mullions before they shimmer.
export function horizonMaterial(high?: T.IUniform<number>) {
  const material = new T.MeshBasicMaterial({ vertexColors: true });
  material.customProgramCacheKey = () => (high ? 'boston-horizon-7' : 'boston-horizon');
  material.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 vBay; flat varying vec3 vOrigin, vPitch;\n';
    shader.uniforms.night = atmosphere.night;
    shader.uniforms.dusk = atmosphere.dusk;
    if (high) shader.uniforms.closeDetail = high;
    shader.vertexShader =
      varying +
      'attribute vec3 bay; attribute vec2 pitch;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vBay=vec3(bay.xy,bay.z<0. ? 2. : step(.01,bay.z));
        vPitch=vec3(pitch.x,abs(bay.z),pitch.y);
        vOrigin=position-vPitch*bay.xyx;
      `,
      );
    shader.fragmentShader =
      varying +
      (high ? 'uniform float closeDetail;\n' : '') +
      interiorLight +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
      #include <color_fragment>
      vec3 lamps=vec3(0.);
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
        ${high ? farGlazing : ''}
        diffuseColor.rgb=mix(diffuseColor.rgb,glass,pane.x*pane.y);
        diffuseColor.rgb*=.73+.27*smoothstep(-.2,2.4,vBay.y);
        // As the panes approach a pixel, integrate their mean radiance
        // so that tiny windows in the skyline never flash while driving.
        if(night + dusk > .001){
          vec3 centre=vOrigin+vPitch*(cell.xyx+.5);
          float blur=smoothstep(.16,.59,max(aa.x,aa.y));
          lamps=mix(roomLight(centre,tower),vec3(.21,.105,.052)*max(night,.6*dusk),blur);
          lamps*=pane.x*pane.y*.59;
        }
      }
      diffuseColor.rgb*=mix(vec3(1.),vec3(.088,.127,.194),night);
      diffuseColor.rgb+=lamps;
      `,
      );
    if (high) skylineHaze(shader, false);
  };
  return material;
}

// Reserve one draw per neighbourhood. When a parcel switches between
// skyline and close detail, change its indices only. Two coincident
// surfaces would cause depth fighting, especially at longer sightlines.
function build(tiles: Tile[], material: T.Material) {
  // Allocate the final typed buffers directly. A survey point contributes
  // at most four wall vertices and one roof vertex. Signed bay height
  // distinguishes office glazing from masonry without a separate field.
  let points = 0;
  for (const tile of tiles) for (const lot of tile.lots) points += lot.path.length;
  const positions = new Float32Array(points * 15);
  const colors = new Uint8Array(points * 15);
  const bays = new Float32Array(points * 15);
  const pitch = new Float32Array(points * 10);
  const indices = points * 5 < 65535 ? new Uint16Array(points * 9) : new Uint32Array(points * 9);
  const tint = new T.Color();
  let vertices = 0,
    count = 0;
  const ring: number[] = [];
  function vertex(
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    rise: number,
    dx: number,
    dz: number,
  ) {
    const p = vertices * 3;
    positions[p] = x;
    positions[p + 1] = y;
    positions[p + 2] = z;
    colors[p] = Math.round(tint.r * 255);
    colors[p + 1] = Math.round(tint.g * 255);
    colors[p + 2] = Math.round(tint.b * 255);
    bays[p] = u;
    bays[p + 1] = v;
    bays[p + 2] = rise;
    pitch[vertices * 2] = dx;
    pitch[vertices * 2 + 1] = dz;
    vertices++;
  }
  const ranges = tiles.map((tile) => {
    const start = count;
    for (const { path, top, tower, clay, grade } of tile.lots) {
      const { floor, bottom } = grade!;
      const height = top + floor;
      const levels = Math.max(1, Math.round((top - 4.42) / 3.32));
      const rise = tower ? 3.3 : Math.max(2.8, (top - 4.42) / levels);
      const origin = tower ? 0.5 : 4.18 - rise;
      const courses = (top - origin) / rise;
      const base = (bottom - floor - origin) / rise;
      const style = tower ? -rise : rise;
      for (let i = 0; i < path.length; i++) {
        const a = path[i],
          b = path[(i + 1) % path.length];
        const dx = b[0] - a[0],
          dz = b[1] - a[1];
        const span = Math.hypot(dx, dz);
        if (span < 0.001) continue;
        const n = vertices;
        const columns = Math.max(1, Math.round(span / (tower ? 1.73 : 2.87)));
        const sx = dx / columns,
          sz = dz / columns;
        const exposure = Math.max(0, (-0.3 * dz - 0.95 * dx) / span);
        tint.setHex(clay).multiplyScalar((0.62 + exposure * 0.68) * (tower ? 0.66 : 0.91));
        vertex(a[0], bottom, a[1], 0, base, style, sx, sz);
        vertex(b[0], bottom, b[1], columns, base, style, sx, sz);
        vertex(b[0], height, b[1], columns, courses, style, sx, sz);
        vertex(a[0], height, a[1], 0, courses, style, sx, sz);
        indices[count++] = n;
        indices[count++] = n + 1;
        indices[count++] = n + 2;
        indices[count++] = n;
        indices[count++] = n + 2;
        indices[count++] = n + 3;
      }
      // Keep the irregular roof outline. Reuse a flat coordinate buffer
      // rather than allocating vectors and separate arrays for every triangle.
      const n = vertices;
      ring.length = 0;
      tint.setRGB(0.19, 0.176, 0.157);
      for (const [x, z] of path) {
        ring.push(x, z);
        vertex(x, height, z, 0, 0, 0, 0, 0);
      }
      const roof = Earcut.triangulate(ring, []);
      for (let i = roof.length - 1; i >= 0; i--) indices[count++] = n + roof[i];
    }
    return { tile, start, end: count, hidden: false };
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions.subarray(0, vertices * 3), 3));
  geo.setAttribute('color', new T.BufferAttribute(colors.subarray(0, vertices * 3), 3, true));
  geo.setAttribute('bay', new T.BufferAttribute(bays.subarray(0, vertices * 3), 3));
  geo.setAttribute('pitch', new T.BufferAttribute(pitch.subarray(0, vertices * 2), 2));
  const source = indices.subarray(0, count);
  const index = new T.BufferAttribute(source.slice(), 1).setUsage(T.DynamicDrawUsage);
  geo.setIndex(index);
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

export function horizon(tiles: Tile[], group: T.Group, high?: T.IUniform<number>) {
  const material = horizonMaterial(high);
  let equipment: ReturnType<typeof rooftops> | undefined;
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
    dispose() {
      material.dispose();
      equipment?.mesh.material.dispose();
    },
    update(p: T.Vector2, near: Set<Tile>) {
      if (high?.value) {
        if (!equipment) {
          equipment = rooftops(tiles);
          equipment.mesh.material.onBeforeCompile = (shader) => skylineHaze(shader, true);
          group.add(equipment.mesh);
        }
        equipment.update(p);
      }
      if (equipment) equipment.mesh.visible = !!high?.value;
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
