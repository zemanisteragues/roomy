import * as T from 'three';

export type Finish =
  | 'linen'
  | 'pinstripe'
  | 'timber'
  | 'stone'
  | 'paint'
  | 'brass'
  | 'leaf'
  | 'glass'
  | 'screen'
  | 'bulb'
  | 'shade';

export function seeded(id: string) {
  let seed = 17;
  for (const c of id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Grayscale tile shared by all instances of the same finish. Values are in
// sRGB space. A vertex colour supplies the albedo recovered from the photograph.
function pattern(kind: 'linen' | 'pinstripe' | 'timber' | 'stone') {
  const random = seeded(kind);
  const side = 256,
    tau = Math.PI * 2;
  const pixels = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const u = (x / side) * tau,
        v = (y / side) * tau;
      let value: number;
      if (kind === 'timber') {
        const vein = v * 17 + 1.8 * Math.sin(u + Math.cos(v * 4)) + 0.75 * Math.sin(v * 6 + Math.cos(u * 3));
        value =
          231 +
          Math.sin(vein) * 6 +
          Math.sin(vein * 5) * 5 +
          Math.sin(vein * 2 + Math.cos(vein)) * 8 +
          random() * 8;
      } else if (kind === 'stone') {
        const vein =
          v * 3 +
          u +
          0.5 * Math.sin(u * 4 + v * 3) +
          0.3 * Math.sin(v * 9 - u * 4) +
          0.13 * Math.cos(21 * v + u * 14) +
          0.033 * Math.sin(41 * u - v * 27);
        value =
          238 +
          8 * Math.cos(vein) -
          53 * Math.pow(Math.abs(Math.cos(vein)), 74) * random() +
          random() * 9 -
          (random() > 0.975 ? random() * 45 : 0);
      } else {
        const warp = ((x >> 1) + (y >> 1)) % 2;
        value = 226 + ((warp ? x : y) % 2) * 19 + random() * 19 - (random() > 0.94 ? 28 : 0);
        if (kind === 'pinstripe') value *= x % 32 < 7 ? 0.54 : x % 32 < 9 ? 0.82 : 1;
      }
      pixels[i] = pixels[i + 1] = pixels[i + 2] = T.MathUtils.clamp(value, 0, 255);
      pixels[i + 3] = 255;
    }
  }
  const map = new T.DataTexture(pixels, side, side);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

const finishes = new Map<Finish, T.Material>();
export function material(kind: Finish) {
  const cached = finishes.get(kind);
  if (cached) return cached;
  let result: T.Material;
  if (kind === 'shade') {
    result = new T.MeshBasicMaterial({
      depthWrite: false,
      transparent: true,
      vertexColors: true,
      side: T.DoubleSide,
    });
  } else {
    const p: T.MeshStandardMaterialParameters = { vertexColors: true, roughness: 0.61 };
    if (kind === 'linen' || kind === 'pinstripe' || kind === 'timber' || kind === 'stone') {
      const cloth = kind === 'linen' || kind === 'pinstripe';
      p.map = pattern(kind);
      p.bumpMap = p.map;
      p.bumpScale = cloth ? 0.0017 : 0.0007;
      p.roughness = cloth ? 0.94 : kind === 'timber' ? 0.48 : 0.34;
    }
    if (kind === 'leaf') Object.assign(p, { side: T.DoubleSide, roughness: 0.44 });
    if (kind === 'brass') Object.assign(p, { metalness: 0.6, roughness: 0.32 });
    if (kind === 'glass')
      Object.assign(p, {
        side: T.DoubleSide,
        opacity: 0.38,
        transparent: true,
        depthWrite: false,
        roughness: 0.13,
        metalness: 0.25,
      });
    if (kind === 'screen') Object.assign(p, { metalness: 0.21, roughness: 0.24 });
    if (kind === 'bulb')
      Object.assign(p, { emissive: 0xffd298, emissiveIntensity: 0.73, side: T.DoubleSide });
    result = new T.MeshStandardMaterial(p);
  }
  result.name = 'Furniture · ' + kind;
  finishes.set(kind, result);
  return result;
}
