'use client';

import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { memo, Suspense, useEffect, useRef, useState } from 'react';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three';
import Car from './Car';
import {
  Navigation,
  walkFov,
  clamp,
  clearance,
  deg,
  physicsReady,
  step,
  type Input,
  type Mode,
  type Model,
  type Pose,
} from '../lib/navigation';

export type WorldProps = {
  url: string;
  model: Model;
  start: number;
  mode: Mode;
  input: Input;
  wire: boolean;
  paused: boolean;
  onPose: (pose: Pose) => void;
  onError: (error: Error) => void;
};

// The 640px captures are usually magnified. Apply a limited four-neighbour
// reconstruction filter to magnified texels only, leaving GLB data untouched.
function filterPhoto(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <map_fragment>',
    `
    vec2 texel = 1. / vec2(textureSize(map, 0));
    vec3 c = texture2D(map, vMapUv).rgb;
    vec3 neighbours = texture2D(map,vMapUv+vec2(texel.x,0.)).rgb +
      texture2D(map,vMapUv-vec2(texel.x,0.)).rgb +
      texture2D(map,vMapUv+vec2(0.,texel.y)).rgb +
      texture2D(map,vMapUv-vec2(0.,texel.y)).rgb;
    float sharpen = 1.-smoothstep(0.5,1.3,length(fwidth(vMapUv)/texel));
    vec3 high = clamp(c-.25*neighbours, -c*.32, vec3(.12));
    diffuseColor.rgb *= c + .72*sharpen*high;
  `,
  );
}

function Room({ url, wire, model }: Pick<WorldProps, 'url' | 'wire' | 'model'>) {
  const { scene } = useLoader(GLTFLoader, url);
  const surface = scene.children[0] as THREE.Mesh;
  return (
    <>
      <mesh geometry={surface.geometry}>
        <meshBasicMaterial
          map={(surface.material as THREE.MeshBasicMaterial).map}
          side={THREE.DoubleSide}
          onBeforeCompile={filterPhoto}
        />
      </mesh>
      {wire && (
        <mesh geometry={surface.geometry} renderOrder={3}>
          <meshBasicMaterial
            wireframe
            transparent
            opacity={0.56}
            color="#afffc4"
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}
      {!model.panorama && (
        <>
          <gridHelper args={[14, 70, '#5c6964', '#49504d']} position-y={-0.012} />
          <mesh rotation-x={-Math.PI / 2} position-y={-0.015}>
            <planeGeometry args={[14, 14]} />
            <meshBasicMaterial color="#242824" />
          </mesh>
        </>
      )}
    </>
  );
}

function Rig({ nav, input, mode, paused, onPose }: WorldProps & { nav: Navigation }) {
  const car = useRef<THREE.Group>(null);
  const cam = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const size = useThree((state) => state.size);
  const timing = useRef({ remaining: 0, report: -1, stride: 0, bob: 0 });
  const drive = mode === 'drive';
  useFrame((state, dt) => {
    const clock = timing.current;
    if (paused) return;
    clock.remaining += Math.min(dt, 4 * step);
    while (clock.remaining >= step) {
      nav.advance(input, mode);
      clock.remaining -= step;
    }
    const { x, z, yaw, pitch, speed } = nav.pose;
    const heading = nav.heading;
    const aspect = size.width / size.height;
    cam.fov =
      (drive ? 63 : walkFov(nav.model, aspect)) / (drive ? clamp(input.zoom, 0.92, 1.22) : input.zoom);
    cam.updateProjectionMatrix();
    if (drive && car.current) {
      car.current.position.set(x, 0.008, z);
      car.current.rotation.y = -yaw;
      const room = clearance(nav.model.boundary, x, z, heading + Math.PI);
      const back = clamp(room + 0.2, 0.48, aspect < 1 ? 1.24 : 1.08);
      const height = 0.83 + 0.08 * back;
      cam.position.set(x - Math.sin(heading) * back, height, z + Math.cos(heading) * back);
      cam.rotation.set(
        pitch - Math.atan2(height - 0.105, back) + cam.fov * deg * (aspect < 1 ? 0.035 : 0.08),
        -heading,
        0,
        'YXZ',
      );
    } else {
      clock.stride += Math.min(dt, 0.05) * speed * 8;
      clock.bob = THREE.MathUtils.damp(clock.bob, Math.min(1, speed), 10, dt);
      cam.position.set(x, 1.5 + 0.013 * Math.sin(clock.stride) * clock.bob, z);
      cam.rotation.set(pitch, -heading, 0, 'YXZ');
    }
    if (state.clock.elapsedTime - clock.report > 1 / 30) {
      onPose({ ...nav.pose, yaw: heading });
      clock.report = state.clock.elapsedTime;
    }
  });
  return drive ? (
    <group ref={car}>
      <Car motion={nav.motion} />
    </group>
  ) : null;
}

function Scene(props: WorldProps) {
  const [nav, setNav] = useState<Navigation>();
  const { model, start, onError } = props;
  useEffect(() => {
    let active = true,
      live: Navigation | undefined;
    physicsReady()
      .then(() => {
        if (!active) return;
        live = new Navigation(model, start * deg);
        setNav(live);
      })
      .catch(onError);
    return () => {
      active = false;
      live?.dispose();
    };
  }, [model, start, onError]);
  return (
    <>
      <Room {...props} />
      {nav && <Rig nav={nav} {...props} />}
    </>
  );
}

function World(props: WorldProps) {
  return (
    <Canvas
      flat
      dpr={[1, 2]}
      camera={{ near: 0.018, far: 50, position: [0, 1.5, 0] }}
      gl={{ antialias: true, preserveDrawingBuffer: true, alpha: false }}
      fallback={<span>WebGL 2 is required to explore a room.</span>}
    >
      <color attach="background" args={['#171b19']} />
      <hemisphereLight intensity={2.1} color="#fff9ec" groundColor="#c3ae9a" />
      <directionalLight position={[-2.5, 6, 2]} intensity={2.35} color="#fff1d5" />
      <directionalLight position={[1, 2, -4]} intensity={1.1} color="#deefff" />
      <Suspense key={props.url} fallback={null}>
        <Scene {...props} />
      </Suspense>
    </Canvas>
  );
}

export default memo(World);
