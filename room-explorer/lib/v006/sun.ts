import { SunLight } from 'three/addons/lights/SunLight.js';

export const afternoon = [-50, 42, 31] as const;

// Both depth ranges share one atlas. SunLight fits them to the view, snaps
// both projections to whole shadow texels and fades between the ranges.
export function bostonSun(coarse: boolean, maxTextureSize: number) {
  const sun = new SunLight(0xffdfba, 5.25);
  sun.name = 'Boston afternoon';
  sun.position.set(...afternoon);
  sun.castShadow = true;
  const shadow = sun.shadow;
  const size = Math.min(coarse ? 1280 : 2048, Math.floor(maxTextureSize / 2));
  shadow.mapSize.set(size, size);
  shadow.camera.far = coarse ? 68 : 82;
  shadow.normalBias = 0.026;
  shadow.bias = -0.000085;
  shadow.radius = 1.65;
  shadow.intensity = 0.96;
  return sun;
}
