import * as T from 'three';
import { signs, type materials } from '../../v002/buildings/materials';

export type Paint = ReturnType<typeof materials>;

// A row of panes shares the same virtual shop, including its inset door.
// The center and the half-width determine the bounds used for parallax.
export function setShopBounds(mesh: T.InstancedMesh) {
  const data = new Float32Array(mesh.count * 3);
  const matrices = mesh.instanceMatrix.array;
  const distance = (i: number, j: number) =>
    Math.hypot(matrices[i * 16 + 12] - matrices[j * 16 + 12], matrices[i * 16 + 14] - matrices[j * 16 + 14]);
  let i = 0;
  while (i < mesh.count) {
    const y = matrices[i * 16 + 13];
    let end = i;
    while (end + 1 < mesh.count && matrices[(end + 1) * 16 + 13] === y && distance(end + 1, end) < 2.7) end++;
    // Shop doors are shorter than the display windows. Their world-space
    // centres can be at any height when shops are built on a hillside.
    const withDoor = end + 1 < mesh.count && matrices[(end + 1) * 16 + 5] < 2.5;
    const cx = (matrices[i * 16 + 12] + matrices[end * 16 + 12]) * 0.5;
    const cz = (matrices[i * 16 + 14] + matrices[end * 16 + 14]) * 0.5;
    const width = (distance(i, end) + Math.hypot(matrices[i * 16], matrices[i * 16 + 2])) * 0.5;
    for (let p = i; p <= end + Number(withDoor); p++) data.set([cx, cz, width], p * 3);
    i = end + 1 + Number(withDoor);
  }
  // The other instanced finishes share a unit box, except for this attribute.
  mesh.geometry = mesh.geometry.clone();
  mesh.geometry.setAttribute('shop', new T.InstancedBufferAttribute(data, 3));
}

const glassVars = /* glsl */ `
varying vec3 vPane;
varying vec3 vOut;
varying vec3 vShop;
varying vec2 vPaneUv;
varying float vSeed;
varying float vFloor;
`;

const apartment = /* glsl */ `
  // Local blinds, a warm or dark recess and soft curtain folds behind the glass.
  float curtain = 1.0 - smoothstep(0.03, 0.06+vSeed*0.12, min(vPaneUv.x,1.-vPaneUv.x));
  float blind = smoothstep(1.03 - 0.6*vSeed,1.04-0.6*vSeed,vPaneUv.y);
  float pleats = 0.6 + 0.3 * cos(vPaneUv.x * 103.);
  float slats = 0.72 + 0.24 * cos(vPaneUv.y * 215.);
  float fabric = mix(curtain*pleats, slats, blind);
  vec3 recess = mix(vec3(0.028,0.039,0.054), vec3(0.32,0.211,0.123), step(0.81,vSeed));
  vec3 inside = diffuseColor.rgb * (recess + fabric * 0.23);
  float fresnel = 0.23 + 0.48 * pow(1.-angle,4.);
`;

const shop = /* glsl */ `
  // Intersect the sight ray with the back, floor, ceiling and side walls of
  // a box behind the storefront. Sample the panorama from the box's center.
  vec3 tangent=vec3(outward.z,0.,-outward.x);
  vec3 start = vec3(dot(vPane.xz-vShop.xy,tangent.xz), vPane.y-vFloor-1.89, -3.25);
  vec3 ray = vec3(dot(eye,tangent),eye.y,max(0.003,angle));
  vec3 wall = sign(ray) * vec3(vShop.z+0.03,1.76,3.25);
  vec3 t = abs(wall-start) / max(abs(ray),vec3(0.001));
  vec3 hit = normalize(start + ray * min(t.x,min(t.y,t.z)));
  vec2 pano=equirectUv(hit);
  pano.x=fract(1.0-pano.x + vSeed*0.74 - 0.14);
  vec3 room = vSeed < 0.57 ? texture2D(cafe,pano).rgb : texture2D(retail,pano).rgb;
  room *= mix(vec3(1.,0.72,0.56),vec3(1.,0.92,0.88),vSeed);
  vec3 inside=diffuseColor.rgb*min(vec3(2.9),room * (0.24 + vSeed * 0.19));
  float fresnel=0.195 + 0.55*pow(1.-angle,3.);
`;

function glass(store: boolean, street: T.Texture, cafe: T.Texture, retail: T.Texture, graded = false) {
  const mat = new T.MeshBasicMaterial();
  mat.customProgramCacheKey = () => (store ? (graded ? 'store-graded' : 'store-interior') : 'window-blinds');
  mat.onBeforeCompile = (s) => {
    s.uniforms.street = { value: street };
    s.uniforms.cafe = { value: cafe };
    s.uniforms.retail = { value: retail };
    s.vertexShader =
      glassVars +
      (store ? 'attribute vec3 shop;\n' : '') +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      #include <begin_vertex>
      mat4 placement=modelMatrix*instanceMatrix;
      vOut = normalize(placement[2].xyz);
      vPane = (placement*vec4(position,1.)).xyz;
      vFloor = ${graded ? 'placement[3].y - mix(1.493,1.86,step(2.5,placement[1].y))' : '0.'};
      vPaneUv=uv;
      vShop=${store ? 'shop' : 'placement[3].xyz'};
      vSeed=fract(sin(dot(vShop,vec3(13.71,76.43,27.75)))*4129.13);
    `,
      );
    s.fragmentShader =
      glassVars +
      'uniform sampler2D street, cafe, retail;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        vec3 outward=normalize(vOut);
        vec3 eye=normalize(vPane-cameraPosition);
        float angle=clamp(-dot(eye,outward),0.,1.);
        // Slightly different glazing pitch per unit, with a weak bowed edge.
        vec3 n=normalize(outward+vec3(0.,(vSeed-.5)*0.035,0.)+vec3((vPaneUv-0.5)*0.009,0.));
        vec3 reflected=reflect(eye,n);
        // The reflection probe was shot at street level. As a pane moves
        // upward its sight line rises above the opposite roof at ~25 m.
        float rise=max(0.,vPane.y-vFloor-2.) / 25.;
        vec3 view=normalize(reflected+vec3(0.,rise*length(reflected.xz),0.));
        vec2 reflectionUv=equirectUv(view);
        vec3 reflection=texture2D(street,reflectionUv).rgb * vec3(1.14,1.33,1.5);
        float openSky=smoothstep(0.43,0.87,view.y);
        reflection=mix(reflection,vec3(0.65,1.14,1.76),openSky*0.8);
        ${store ? shop : apartment}
        vec2 edge = min(vPaneUv,1.-vPaneUv);
        float seal = 0.62+0.38*smoothstep(0.0,0.022,min(edge.x,edge.y));
        outgoingLight = mix(inside,reflection,fresnel) * seal;
        #include <opaque_fragment>
      `,
      );
  };
  return mat;
}

export function makePaint(
  brickMaps: T.Texture[],
  street: T.Texture,
  interiors: T.Texture[],
  graded = false,
): Paint {
  const [diffuse, normal, arm] = brickMaps;
  diffuse.colorSpace = T.SRGBColorSpace;
  for (const texture of brickMaps) {
    texture.anisotropy = 6;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    // Adapt v002 masonry units to the measured 3 m scan.
    texture.repeat.set(1.89 / 3, 1.82 / 3);
  }
  const brick = new T.MeshStandardMaterial({
    map: diffuse,
    normalMap: normal,
    roughnessMap: arm,
    aoMap: arm,
    vertexColors: true,
  });
  brick.onBeforeCompile = (s) => {
    // Tint the scan by the ratio to a reference red brick, so light mortar
    // retains its color and coarse grain survives on paler façades.
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      vec3 glaze = clamp(vColor.rgb / vec3(0.54,0.20,0.125), vec3(0.18),vec3(3.));
      float mortar = smoothstep(0.25,0.47,diffuseColor.g);
      diffuseColor.rgb *= mix(glaze,vec3(0.85),mortar*0.72);
    `,
    );
  };
  const trim = new T.MeshStandardMaterial({ roughness: 0.73 });
  trim.onBeforeCompile = (s) => {
    // A world-space stone grain prevents stretching across cornices.
    s.uniforms.grain = { value: arm };
    s.vertexShader =
      'varying vec2 vStone;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      #include <begin_vertex>
      vec3 at=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
      vStone=vec2(at.x+at.z,at.y+at.x*0.17-at.z*0.23);
    `,
      );
    s.fragmentShader =
      'varying vec2 vStone; uniform sampler2D grain;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
      #include <color_fragment>
      float grainValue=texture2D(grain, vStone*0.55).g + texture2D(grain,vStone.yx*0.135).g;
      diffuseColor.rgb *= 0.68 + grainValue*0.18;
    `,
      );
  };
  const skyline = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.24 });
  skyline.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec2 vPanel;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPanel=uv;');
    s.fragmentShader =
      'varying vec2 vPanel;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
      #include <color_fragment>
      vec2 q=fract(vPanel);
      vec2 edge=min(q,1.-q);
      float frame=smoothstep(0.015,0.05,edge.x)*smoothstep(0.08,0.11,edge.y);
      float seed=fract(sin(dot(floor(vPanel),vec2(27.92,22.87)))*1567.42);
      diffuseColor.rgb*=mix(vec3(0.78),vec3(0.22,0.31,0.42)*(0.53+0.74*seed),frame);
    `,
      );
  };
  return {
    brick,
    trim,
    skyline,
    window: glass(false, street, interiors[0], interiors[1]),
    store: glass(true, street, interiors[0], interiors[1], graded),
    text: new T.MeshBasicMaterial({ map: signs(), transparent: true, vertexColors: true, depthWrite: false }),
    light: new T.MeshBasicMaterial({ color: new T.Color(3.4, 3.1, 2.6) }),
    brass: new T.MeshStandardMaterial({ roughness: 0.31, metalness: 0.51 }),
  };
}
