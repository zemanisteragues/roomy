import * as T from 'three';
import type { Opening, Plan } from '../../lib/v001/types';
import { gardenLight, settleWeather } from '../v006/ground/foliage';
import type { Journey } from '../../lib/v005/journey';
import type { City } from '../../lib/v006/city';
import { atmosphere, skySettings } from '../../lib/v006/atmosphere';
import { afternoon } from '../../lib/v006/sun';
import { preferences } from '../../lib/v007/preferences';
import { windowSite, windowPose } from '../../lib/v007/windowPose';
import { vault } from '../v006/sky';
import { windowGround } from './windowGround';
import { windowBuildings } from './windowBuildings';
import { windowTrees } from './windowTrees';
import type { WindowResources } from './windowResources';
import type { windowActivity } from './windowActivity';

// One neighbourhood, including a static sunlight shadow map, serves all
// openings and both sides of an open interior door.
export function windowBlock(
  j: Journey,
  city: City,
  hdr: T.Texture,
  assets?: {
    images: T.Texture[];
    resources: WindowResources;
    activity: typeof windowActivity;
  },
) {
  const quality = preferences.quality;
  const scene = new T.Scene();
  const site = windowSite(j, city);
  const first = j.home.layout?.rooms.findIndex((r) => r.plan?.windows.length) ?? 0;
  const { x, z } = windowPose(j, city, Math.max(0, first), site);
  const paint = assets?.resources.paint;
  const buildings = windowBuildings(city, site.hosts, x, z, quality, paint, assets?.images[0]);
  const ground = windowGround(city, x, z, quality, assets && { images: assets.images, sky: hdr });
  const trees = windowTrees(city, x, z, quality, assets?.images);
  const activity = assets?.activity(j, city, x, z, quality);
  const sky = vault(hdr);
  sky.mesh.material.uniforms.fineSky.value = quality === 'High';
  const fog = new T.Fog(0xb3c8d5, 65, 455);
  scene.fog = fog;
  scene.environment = assets?.resources.reflections ?? null;
  const fill = new T.HemisphereLight(0xd6e6ff, 0xd6bca0, 1.55);
  const sun = new T.DirectionalLight(0xffedcf, 5.25);
  sun.target.position.set(x, city.ground(x, z) + 7, z);
  sun.castShadow = !!assets && quality !== 'Low';
  const span = quality === 'High' ? 64 : 45;
  const resolution = quality === 'High' ? 2048 : 1024;
  sun.shadow.mapSize.set(resolution, resolution);
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 295 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00015;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 1.6;
  scene.add(buildings.group, ground.group, trees.group, sky.mesh, fill, sun, sun.target);
  if (activity) scene.add(activity.group);
  let lastHour = -1,
    lastTime = -1;
  function draw(gl: T.WebGLRenderer, room: T.Scene, camera: T.PerspectiveCamera) {
    const { night, dusk, cloud, fog: mist } = atmosphere;
    if (room.fog) fog.color.copy(room.fog.color);
    sky.haze.copy(fog.color);
    fog.far = 455 / (1 + 6 * mist.value);
    fog.near = 65 - 62 * Math.sqrt(mist.value);
    const source = room.getObjectByName('Boston afternoon') as T.Light | undefined;
    if (source) {
      sky.direction.copy(source.position).normalize();
      sun.color.copy(source.color);
      sun.intensity = source.intensity;
    } else sky.direction.set(...afternoon).normalize();
    sun.position.copy(sun.target.position).addScaledVector(sky.direction, 145);
    fill.intensity = (1.6 + 0.66 * cloud.value - 0.37 * dusk.value) * (1 - night.value) + 0.51 * night.value;
    scene.environmentIntensity = 0.46 - 0.42 * night.value;
    const time = j.traffic?.time ?? 0;
    gardenLight.sunlight.value.copy(sky.direction);
    if (time !== lastTime && assets) {
      settleWeather(performance.now() * 0.001);
      ground.update?.(time);
      lastTime = time;
    }
    activity?.update(camera);
    gl.shadowMap.needsUpdate = sun.castShadow && (lastHour !== skySettings.hour || !sun.shadow.map);
    gl.render(scene, camera);
    lastHour = skySettings.hour;
  }
  return {
    site,
    quality,
    paint,
    draw,
    dispose() {
      buildings.dispose();
      ground.dispose();
      trees.dispose();
      activity?.dispose();
      sky.mesh.geometry.dispose();
      sky.mesh.material.dispose();
      sun.dispose();
      scene.clear();
    },
  };
}

// Bound the visible glass in bottom-left texture coordinates. When a pane
// straddles the near plane use the full viewport to avoid clipping its edges.
export function windowCrop(windows: Opening[]) {
  const panes = windows.map((o) => {
    const edge = o.width * 0.5;
    const corners = [];
    for (const u of [-edge, edge])
      for (const v of [o.bottom, o.bottom + o.height])
        corners.push(
          new T.Vector3(
            o.x + u * Math.cos(o.yaw) + 0.008 * Math.sin(o.yaw),
            v,
            o.z - u * Math.sin(o.yaw) + 0.008 * Math.cos(o.yaw),
          ),
        );
    return { corners, bounds: new T.Box3().setFromPoints(corners) };
  });
  const frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    point = new T.Vector4(),
    uv = new T.Vector2();
  const rect = new T.Box2(),
    viewport = new T.Box2(new T.Vector2(), new T.Vector2(1, 1));
  return (eye: T.PerspectiveCamera) => {
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
    rect.makeEmpty();
    for (const pane of panes) {
      if (!frustum.intersectsBox(pane.bounds)) continue;
      for (const p of pane.corners) {
        point.set(p.x, p.y, p.z, 1).applyMatrix4(vp);
        if (point.w <= eye.near) return viewport;
        rect.expandByPoint(uv.set(0.5 + (0.5 * point.x) / point.w, 0.5 + (0.5 * point.y) / point.w));
      }
    }
    rect.intersect(viewport);
    return rect.isEmpty() ? null : rect;
  };
}

// Each room needs its own projection, even though the exterior meshes are shared.
export function windowScene(
  j: Journey,
  city: City,
  hdr: T.Texture,
  index = j.roomIndex,
  shared?: ReturnType<typeof windowBlock>,
) {
  const block = shared ?? windowBlock(j, city, hdr);
  const { x, y, z, yaw } = windowPose(j, city, index, block.site);
  const rotation = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw);
  const origin = new T.Vector3(x, y, z);
  const camera = new T.PerspectiveCamera();
  const target = new T.WebGLRenderTarget(1, 1);
  target.texture.name = 'Apartment outlook';
  const lastView = new T.Matrix4(),
    lastLens = new T.Matrix4(),
    size = new T.Vector2();
  const lighting = Object.values(atmosphere);
  const lastLight = lighting.map(() => -1);
  const limit = { Low: 840, Medium: 1360, High: 2304 }[block.quality];
  const frequency = { Low: 7.5, Medium: 15, High: 30 }[block.quality];
  let previousHour = -1,
    frame = -1;
  function render(gl: T.WebGLRenderer, room: T.Scene, eye: T.PerspectiveCamera, region?: T.Box2) {
    gl.getDrawingBufferSize(size);
    const scale = Math.min(block.quality === 'High' ? 1.25 : 1, limit / Math.max(size.x, size.y));
    const w = Math.max(1, Math.round(size.x * scale)),
      h = Math.max(1, Math.round(size.y * scale));
    const tick = Math.floor((j.traffic?.time ?? 0) * frequency + 1e-6);
    if (
      w === target.width &&
      h === target.height &&
      lastView.equals(eye.matrixWorld) &&
      lastLens.equals(eye.projectionMatrix) &&
      previousHour === skySettings.hour &&
      tick === frame &&
      lighting.every((light, i) => light.value === lastLight[i])
    )
      return;
    if (frame === -1 && block.quality === 'High' && gl.extensions?.has('EXT_color_buffer_float'))
      target.texture.type = T.HalfFloatType;
    target.setSize(w, h);
    // Keep the full perspective but shade only the pixels behind the panes.
    // Allow a small border for bilinear filtering in the glass shader.
    target.scissorTest = !!region;
    if (region) {
      const x0 = Math.max(0, Math.floor(region.min.x * w) - 2);
      const y0 = Math.max(0, Math.floor(region.min.y * h) - 2);
      const x1 = Math.min(w, Math.ceil(region.max.x * w) + 2);
      const y1 = Math.min(h, Math.ceil(region.max.y * h) + 2);
      target.scissor.set(x0, y0, x1 - x0, y1 - y0);
    }
    camera.position.copy(eye.position).applyQuaternion(rotation).add(origin);
    camera.quaternion.copy(eye.quaternion).premultiply(rotation);
    camera.projectionMatrix.copy(eye.projectionMatrix);
    camera.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
    camera.near = eye.near;
    camera.far = eye.far;
    const old = gl.getRenderTarget(),
      shadows = gl.shadowMap.needsUpdate;
    try {
      gl.setRenderTarget(target);
      block.draw(gl, room, camera);
      lastView.copy(eye.matrixWorld);
      lastLens.copy(eye.projectionMatrix);
      lighting.forEach((light, i) => (lastLight[i] = light.value));
      previousHour = skySettings.hour;
      frame = tick;
    } finally {
      gl.setRenderTarget(old);
      gl.shadowMap.needsUpdate = shadows;
    }
  }
  function dispose() {
    target.dispose();
    if (!shared) block.dispose();
  }
  return { texture: target.texture, render, dispose, block };
}

// Reflect the room at the wall hit by the reflected ray. Sampling only its
// direction gives the impression that objects float at infinity in the glass.
export function windowGlass(
  photo: T.Texture,
  plan: Plan,
  o: Opening,
  outlook: { view: T.IUniform<T.Texture | null>; live: T.IUniform<boolean>; eye: T.Vector3 },
) {
  const room = new T.Box3();
  for (const [x, z] of plan.boundary) {
    room.expandByPoint(new T.Vector3(x, 0, z));
    room.expandByPoint(new T.Vector3(x, plan.height, z));
  }
  return new T.ShaderMaterial({
    uniforms: {
      photo: { value: photo },
      view: outlook.view,
      live: outlook.live,
      night: atmosphere.night,
      panorama: { value: plan.panorama },
      eye: { value: outlook.eye },
      lo: { value: room.min },
      hi: { value: room.max },
      pane: { value: new T.Vector3(o.x, o.bottom + o.height / 2, o.z) },
      axis: { value: new T.Vector3(Math.sin(o.yaw), 0, Math.cos(o.yaw)) },
    },
    vertexShader: `
      varying vec4 screen;
      varying vec3 surface;
      uniform vec3 pane,axis;
      void main(){
        surface=pane+vec3(position.x*axis.z,position.y,-position.x*axis.x);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        screen=gl_Position;
      }`,
    fragmentShader: `
      #include <common>
      varying vec4 screen;
      varying vec3 surface;
      uniform sampler2D view,photo;
      uniform vec3 eye,lo,hi,axis;
      uniform bool live,panorama;
      uniform float night;
      void main(){
        if(!live)discard;
        vec2 p=.5+.5*screen.xy/screen.w;
        vec3 outside=texture2D(view,p).rgb;
        vec3 ray=normalize(surface-eye);
        float rim=pow(1.-min(1.,abs(dot(ray,axis))),5.);
        vec3 inside=vec3(.14,.12,.10);
        if(panorama){
          vec3 bounced=reflect(ray,axis);
          vec3 wall=mix(lo,hi,step(vec3(0.),bounced));
          vec3 t=abs(wall-surface)/max(abs(bounced),vec3(.00001));
          vec3 hit=surface+bounced*min(t.x,min(t.y,t.z));
          vec3 dir=normalize(hit-vec3(0.,1.5,0.));
          // The panorama centre faces room -Z. Soften fine detail from
          // the capture to keep distant lights visible after dark.
          vec2 uv=equirectUv(vec3(-dir.z,dir.y,dir.x));
          inside=pow(texture2D(photo,uv,2.8).rgb,vec3(2.2));
        }
        float reflection=.012+.10*rim+.016*night;
        gl_FragColor=vec4(mix(outside,inside,reflection),1.);
      }`,
  });
}
