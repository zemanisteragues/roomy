import type { Material } from 'three';
import { atmosphere } from '../../../lib/v006/atmosphere';
import type { Paint } from '../../v003/buildings/materials';

// At both detail levels the same room gets the same colour and opening
// time. Quantize the centre, never a point moving across a window pane.
export const interiorLight = /* glsl */ `
  uniform float night, dusk;
  vec3 roomLight(vec3 centre, float office) {
    vec3 p = fract(floor(centre*4.+.5)*vec3(.1031,.103,.0973));
    p += dot(p,p.yzx+33.33);
    vec3 key = fract((p.xxy+p.yzz)*p.zyx);
    float occupied = smoothstep(.49+office*.11,.55+office*.11,key.x);
    float on = smoothstep(.02+key.y*.25,.68+key.y*.23,max(night,.64*dusk));
    vec3 warm = mix(vec3(1.,.34,.092),vec3(1.,.68,.37),key.y);
    vec3 source = mix(warm,vec3(.62,.79,1.),.72*office*step(.41,key.z));
    return source * occupied * on * (.28+.64*key.z);
  }
`;

function glazing(mat: Material, key: string, source: string, anchor = '') {
  const base = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => 'boston-' + key;
  mat.onBeforeCompile = (s, renderer) => {
    base.call(mat, s, renderer);
    s.uniforms.night = atmosphere.night;
    s.uniforms.dusk = atmosphere.dusk;
    // Pass one unvarying world address per room or curtain wall. A
    // perspective-interpolated value could straddle a rounding boundary
    // on the far side of the city and toggle a whole room while moving.
    const location = anchor ? 'flat varying vec3 address;\n' : '';
    if (anchor) {
      s.vertexShader =
        location + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + anchor);
    }
    s.fragmentShader =
      location +
      interiorLight +
      s.fragmentShader.replace('#include <opaque_fragment>', source + '\n#include <opaque_fragment>');
  };
}

// Retain the existing parallax interiors and blinds. At night their light
// comes from the room instead of the street reflected in the glass.
export function lightWindows(paint: Paint) {
  glazing(
    paint.window,
    'sashes',
    /* glsl */ `
    vec3 bulb=roomLight(address,0.);
    vec3 contents=.23+min(room,vec3(1.5))*.79;
    contents=mix(contents,vec3(.21+.42*shade),.85*max(cloth,blind));
    outgoingLight*=mix(vec3(1.),vec3(.065,.095,.17),night);
    outgoingLight+=bulb*contents*seal*shadow*(1.-.64*fresnel);
  `,
    // Upper sashes sit 9.5 cm proud of the masonry.
    `address=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz-
             .095*normalize((modelMatrix*instanceMatrix)[2].xyz);`,
  );
  glazing(
    paint.store,
    'shops',
    /* glsl */ `
    float commerce=smoothstep(.05,.78,max(.72*dusk,night));
    vec3 display=min(vec3(1.9),room*.64+.023)*vec3(1.,.79,.54);
    outgoingLight*=mix(vec3(1.),vec3(.075,.095,.15),night);
    outgoingLight+=commerce*display*seal*(1.-.76*fresnel)*mix(.24,1.,step(.13,vSeed));
  `,
  );
  glazing(
    paint.skyline,
    'offices',
    /* glsl */ `
    vec3 side=vec3(vNormalOut.z,0.,-vNormalOut.x);
    float spacing=max(1.,vFace.y)/max(1.,floor(vFace.y/1.73+.5));
    vec3 centre=address+side*spacing*(ij.x+.5)+vec3(0.,3.3*(ij.y+.5),0.);
    vec3 light=roomLight(centre,1.);
    float shade=(1.-.61*blinds)*(.48+.25*u.y);
    outgoingLight+=light*windowMask*shade;
  `,
    `address=position-vec3(normal.z,0.,-normal.x)*panel.x;
     address.y+=.5-uv.y*3.3;`,
  );
  return paint;
}
