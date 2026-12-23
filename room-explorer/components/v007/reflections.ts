import * as T from 'three';
import { preferences } from '../../lib/v007/preferences';
import { garage } from '../../lib/v007/vehicle';

// A single wide view covers the back glass and upper coat. Reproject the
// reflection vector every frame so turns stay smooth between probe updates.
// Surfaces beyond the frustum use the existing HDR panorama.
export const reflectionGLSL = /* glsl */ `
  if(useProbe){
    vec4 proj=probeMatrix*vec4(ray,0.);
    vec2 uv=.5+.5*proj.xy/max(proj.w,.0001);
    vec2 edge=min(uv,1.-uv);
    float visible=smoothstep(.01,.15,min(edge.x,edge.y));
    if(proj.w>.0 && visible>.0){
      vec3 local=textureLod(blockMap,uv,glazing?.7:1.7).rgb;
      local=local/(1.+.55*local);
      panorama=mix(panorama,local*1.4,visible*.91);
    }
  }
`;

export function streetReflection(coarse: boolean) {
  const w = coarse ? 256 : 384;
  const target = new T.WebGLRenderTarget(w, (w * 9) / 16, {
    minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true,
  });
  target.texture.name = 'Reflected block';
  const uniforms = {
    blockMap: { value: target.texture },
    probeMatrix: { value: new T.Matrix4() },
    useProbe: { value: false },
  };
  const camera = new T.PerspectiveCamera(97, 16 / 9, 0.35, 96);
  const toRear = new T.Quaternion().setFromEuler(new T.Euler(0.47, Math.PI, 0, 'YXZ'));
  const toFront = new T.Quaternion().setFromEuler(new T.Euler(0.39, 0, 0));
  let timer = 0,
    hood = false;
  function update(
    gl: T.WebGLRenderer,
    scene: T.Scene,
    car: T.Group,
    active: boolean,
    paused: boolean,
    dt: number,
  ) {
    const { view } = garage();
    if (
      !active ||
      preferences.quality !== 'High' ||
      view === 'Cockpit' ||
      !car.visible ||
      !car.parent?.visible
    ) {
      uniforms.useProbe.value = false;
      return;
    }
    timer += dt;
    const forward = view === 'Hood';
    if (uniforms.useProbe.value && hood === forward && (paused || timer < (coarse ? 1 / 9 : 1 / 15))) return;
    hood = forward;
    timer = 0;
    car.updateWorldMatrix(true, false);
    camera.position.set(0, 1.32, forward ? -1.35 : 0.88).applyMatrix4(car.matrixWorld);
    camera.quaternion.setFromRotationMatrix(car.matrixWorld).multiply(forward ? toFront : toRear);
    camera.updateMatrixWorld();
    uniforms.probeMatrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    const previous = gl.getRenderTarget(),
      shadows = gl.shadowMap.needsUpdate;
    const bg = scene.background;
    try {
      car.visible = false;
      gl.shadowMap.needsUpdate = false;
      scene.background = null;
      gl.setRenderTarget(target);
      gl.render(scene, camera);
      uniforms.useProbe.value = true;
    } finally {
      gl.setRenderTarget(previous);
      scene.background = bg;
      gl.shadowMap.needsUpdate = shadows;
      car.visible = true;
    }
  }
  return { uniforms, update, dispose: () => target.dispose() };
}
