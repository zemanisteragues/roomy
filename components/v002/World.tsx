'use client';
import { memo, useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import { step } from '../../lib/navigation';
import type { Plan } from '../../lib/v001/types';
import type { Journey } from '../../lib/v002/journey';
import { entry, highFloor, start } from '../../lib/v002/site';
import Car from '../Car';
import BuildingInterior from './BuildingInterior';
import Buildings from './Buildings';
import Traffic from './Traffic';
import Streets from './Streets';
import Residence from './Residence';
import Pedestrians from './Pedestrians';

export type Controls = { pick: (u: number, v: number) => void };
type Props = {
  journey: Journey;
  room: Plan;
  controller: RefObject<Controls | null>;
  pin: RefObject<HTMLButtonElement | null>;
  onFrame: () => void;
  paused: RefObject<boolean>;
};
function Sky() {
  return (
    <mesh>
      <sphereGeometry args={[230, 40, 24]} />
      <shaderMaterial
        side={T.BackSide}
        depthWrite={false}
        vertexShader={`
    varying vec3 ray;
    void main(){ray=position-cameraPosition;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `}
        fragmentShader={`
    varying vec3 ray;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*46218.2143);}
    float noise(vec2 p){
      vec2 i=floor(p);vec2 u=fract(p);u=u*u*(3.-2.*u);
      return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);
    }
    void main(){
      vec3 n=normalize(ray);
      float rise=max(n.y,0.);
      vec3 color=mix(vec3(.91,.93,.93),vec3(.105,.395,.73),smoothstep(.0,.72,rise));
      vec2 p=n.xz/(.16+rise)*2.1;
      float cloud=noise(p)*.55+noise(p*2.6)*.24+noise(p*5.3)*.14+noise(p*12.)*.07;
      color=mix(color,vec3(1.),.82*smoothstep(.50,.78,cloud));
      color+=.21*pow(max(0.,dot(n,normalize(vec3(-32,44,-16)))),7.)*vec3(1.,.88,.62);
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }`}
      />
    </mesh>
  );
}
const visual = new T.Vector3();
function Rig({ journey: j, room, onFrame, paused, pin, controller }: Props) {
  const camera = useThree((s) => s.camera) as T.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const clock = useRef({ acc: 0, report: -1, stride: 0, lastUpdate: -1 });
  const car = useRef<T.Group>(null),
    floor = useRef<T.Group>(null),
    marker = useRef<T.Group>(null),
    light = useRef<T.DirectionalLight>(null);
  const controls = useMemo(() => ({ speed: 0, steering: 0 }), []);
  useEffect(() => {
    controller.current = {
      pick: (u, v) => {
        if (j.driving || j.trip !== 'idle') return;
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2(u, v), camera);
        if (j.place === 'lift') {
          j.next();
          return;
        }
        // A tap on the glass entrance should aim through the doors, even if
        // the ray would hit the ground far behind the lobby.
        if (j.place === 'street' && camera.position.x < entry[0]) {
          const door = ray.ray.intersectPlane(
            new T.Plane(new T.Vector3(1, 0, 0), -entry[0]),
            new T.Vector3(),
          );
          if (door && Math.abs(door.z - entry[1]) < 1.4 && door.y >= 0.14 && door.y < 3.1) {
            j.cancel();
            j.next();
            return;
          }
        }
        const hit = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -j.level), new T.Vector3());
        if (!hit || hit.distanceTo(camera.position) > 105) return;
        j.go(hit.x, hit.z);
      },
    };
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      controller.current = null;
      gl.shadowMap.autoUpdate = true;
    };
  }, [j, camera, gl, controller]);
  useFrame(({ clock: t, size }, dt) => {
    const k = clock.current;
    if (!paused.current) {
      k.acc += Math.min(dt, 0.133);
      while (k.acc >= step) {
        j.advance();
        k.acc -= step;
      }
    }
    const { pose: p, ride, driving } = j;
    if (floor.current) floor.current.visible = ride.height === highFloor;
    if (light.current && t.elapsedTime - k.lastUpdate > 0.115) {
      // Only refresh the expensive outdoor shadow atlas at a lower rate.
      gl.shadowMap.needsUpdate = true;
      k.lastUpdate = t.elapsedTime;
    }
    const aspect = size.width / size.height,
      inside = j.place !== 'street';
    camera.fov = (driving ? 61 : aspect < 1 ? 85 : inside ? 69 : 67) / j.input.zoom;
    camera.updateProjectionMatrix();
    if (car.current) {
      car.current.visible = driving;
      if (driving) {
        car.current.position.set(p.x, 0.008, p.z);
        car.current.rotation.y = -j.heading;
        Object.assign(controls, j.car);
      }
    }
    if (driving) {
      let back = aspect < 1 ? 6.7 : 5.9;
      const sx = Math.sin(p.yaw),
        sz = -Math.cos(p.yaw);
      while (back > 1.7 && Math.min(Math.abs(p.x - sx * back), Math.abs(p.z - sz * back)) > 10.46)
        back -= 0.12;
      camera.position.set(p.x - sx * back, 2.68, p.z - sz * back);
      camera.rotation.set(p.pitch - Math.atan2(2.06, back) + 0.139, -p.yaw, 0, 'YXZ');
    } else {
      if (!paused.current) k.stride += dt * p.speed * 7.2;
      const bob = Math.sin(k.stride) * 0.016 * Math.min(1, p.speed);
      camera.position.set(p.x, j.level + 1.575 + bob, p.z);
      camera.rotation.set(p.pitch, -p.yaw, 0, 'YXZ');
    }
    camera.updateMatrixWorld();
    if (pin.current) {
      visual.set(entry[0] - 0.65, 4.15, entry[1]).project(camera);
      const x = ((visual.x + 1) * size.width) / 2,
        y = ((1 - visual.y) * size.height) / 2;
      const outside = j.place === 'street' && p.x < 10.5 && Math.hypot(p.x - 11, p.z - 24) > 12;
      pin.current.style.visibility =
        outside && visual.z < 1 && x > 100 && x < size.width - 100 && y > 134 && y < size.height - 168
          ? 'visible'
          : 'hidden';
      pin.current.style.transform =
        'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0) translate(-50%,-100%)';
    }
    if (marker.current) {
      const point = j.route[0];
      marker.current.visible = !!point;
      if (point) marker.current.position.set(point[0], 0.166 + ride.height, point[1]);
    }
    if (t.elapsedTime - k.report > 1 / 13) {
      k.report = t.elapsedTime;
      onFrame();
    }
  }, -1);
  return (
    <>
      <Sky />
      <fog attach="fog" args={['#deebf0', 44, 158]} />
      <hemisphereLight intensity={2.04} color="#f4f8ff" groundColor="#cec0ab" />
      <directionalLight
        ref={light}
        position={[-42, 55, -19]}
        intensity={2.75}
        color="#ffe6bc"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-53}
        shadow-camera-right={53}
        shadow-camera-top={55}
        shadow-camera-bottom={-49}
        shadow-camera-near={1}
        shadow-camera-far={154}
        shadow-normalBias={0.037}
        shadow-bias={-0.00014}
        shadow-radius={2.5}
      />
      <directionalLight position={[5, 6, 8]} color="#e0edff" intensity={0.59} />
      <pointLight position={[14, 22.58, 24]} color="#fff1da" intensity={6} />
      <pointLight position={[16.8, 3.19, 24]} color="#ffe4b8" intensity={7} />
      <Buildings ride={j.ride} />
      <Streets />
      <Traffic simulation={j.traffic} />
      <Pedestrians simulation={j.traffic} />
      <group position={[11, 0.14, 24]} rotation-y={-Math.PI / 2}>
        <BuildingInterior ride={j.ride} />
      </group>
      <group ref={floor}>
        <Residence room={room} />
      </group>
      <group ref={car} scale={6.4}>
        <Car motion={controls} />
      </group>
      <group ref={marker} rotation-x={-Math.PI / 2}>
        <mesh>
          <ringGeometry args={[0.145, 0.18, 32]} />
          <meshBasicMaterial color="#cdff5a" transparent opacity={0.89} />
        </mesh>
      </group>
    </>
  );
}
function World(props: Props) {
  return (
    <Canvas
      flat
      shadows={{ type: T.PCFShadowMap }}
      camera={{ near: 0.022, far: 360, position: [start[0], 1.7, start[1]] }}
      dpr={[1, 1.48]}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      fallback={<p>Enable WebGL 2 to explore Boston.</p>}
    >
      <Rig {...props} />
    </Canvas>
  );
}
export default memo(World);
