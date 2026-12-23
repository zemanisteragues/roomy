import type * as T from 'three';
import type { Paint } from '../../v003/buildings/materials';
import { atmosphere } from '../../../lib/v006/atmosphere';

// Use the same geometry, room addresses and light sampling in all presets.
// The uniform is shared by the close materials and the distant wall shader.
function detail(
  mat: T.Material,
  name: string,
  high: T.IUniform<number>,
  stage: string,
  source: string,
  placement?: string,
) {
  const base = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => 'boston-facade-' + name;
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.uniforms.closeDetail = high;
    shader.uniforms.cloudCover = atmosphere.cloud;
    shader.uniforms.wallWet = atmosphere.wet;
    const vars = placement ? 'varying vec4 vCut; flat varying float vCourse;\n' : '';
    if (placement) {
      shader.vertexShader =
        vars +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + placement);
    }
    shader.fragmentShader =
      vars +
      'uniform float closeDetail, cloudCover, wallWet;\n' +
      shader.fragmentShader.replace(stage, 'if(closeDetail > .5){\n' + source + '\n}\n' + stage);
  };
}

// Weathering changes with the lot, while the image-space mortar and normal
// map stay registered. Keep lime deposits along the lower courses and fine
// soot streaks under the coping. The texture channels are already resident.
const brick = /* glsl */ `
  float firing = .5+.5*sin(dot(vColor.rgb,vec3(34.,51.,72.))+top*2.81);
  vec3 patina=mix(vec3(.84,.89,.99),vec3(1.13,1.04,.91),firing);
  float tone=dot(diffuseColor.rgb,vec3(.25,.57,.18));
  float salts=(1.-smoothstep(.3,2.25,y))*smoothstep(.34,.72,grit.g)*
              (.32+.68*smoothstep(.6,.96,run));
  float deposits=clamp(salts*.25+joint*.13,0.,.42);
  diffuseColor.rgb=mix(diffuseColor.rgb*patina,vec3(tone)*vec3(1.21,1.10,1.03),.14+deposits);
  float sideDistance=min(vFace.x,vFace.y-vFace.x);
  float corner=mix(1.,.81+.19*smoothstep(.02,.36,sideDistance),smoothstep(1.,3.,vFace.y));
  float stain=(1.-smoothstep(.0,3.7,top-y))*(1.-run);
  float splash=(1.-smoothstep(.16,1.85,y))*(1.-.53*grit.r);
  diffuseColor.rgb*=corner*(1.-.42*stain-.36*splash-.16*wallWet);
`;

// Broad sandstone courses were single strips. Cut alternating joints in
// face-local metres. Anti-alias the narrow grooves before they disappear.
const stone = /* glsl */ `
  vec2 footprint=max(fwidth(vCut.xy),vec2(.0005));
  vec2 edge=.5*vCut.zw-abs(vCut.xy);
  float stoneMask=smoothstep(.077,.19,diffuseColor.g);
  float wide=step(2.2,vCut.z)*step(.20,vCut.w);
  float pitch=vCut.z/max(1.,floor(vCut.z/1.39+.5));
  float jointAt=(vCut.x+vCut.z*.5)/pitch+vCourse;
  float dist=abs(fract(jointAt+.5)-.5)*pitch;
  float cut=(1.-smoothstep(.004,.012+footprint.x,dist))*.012/(.012+footprint.x);
  float rim=1.-smoothstep(.002,.022+footprint.y,edge.y);
  float pitting=texture2D(grain,vStone*vec2(1.6,1.21)).g;
  diffuseColor.rgb*=mix(1.,.87+.21*pitting-.51*cut*wide-.21*rim,stoneMask);
  diffuseColor.rgb*=1.-.13*wallWet;
`;

// Project the eye ray through a deep sash. The hidden jamb grows on the
// correct side when looking down the block. Muntins use physical width,
// with pixel filtering to avoid sparkling at driving speed.
const sash = /* glsl */ `
  vec2 pixel=max(fwidth(vGlassUv)*vExtent,vec2(.0005));
  float nearPane=1.-smoothstep(.055,.145,max(pixel.x,pixel.y));
  float frameStyle=.5+.5*sin(dot(vExtent,vec2(9.17,12.39)));
  float sunlit=(1.-night)*(1.-.65*cloudCover);
  float glaze=clamp(.12+.56*pow(1.-cosine,2.)+.11*seed,0.,.69);
  vec3 skyTint=mix(vec3(.12,.24,.35),vec3(.62,.49,.34),dusk);
  float skyVis=smoothstep(-.12,.47,ray.y);
  vec3 skylight=(skyTint*skyVis+vec3(.06,.085,.096))*(.09+.91*sunlit);
  float polish=.24+.76*smoothstep(.16,.91,unit);
  float coating=.33+.67*smoothstep(.17,.81,seed);
  outgoingLight+=skylight*(.16+glaze)*seal*shadow*polish*(1.-.57*blind);
  outgoingLight+=reflected*vec3(.085,.119,.098)*sunlit*coating*seal;
  vec2 behind=(vGlassUv-.5)*vExtent+sight.xy*(.106/max(.16,cosine));
  vec2 recess=.5*vExtent-abs(behind);
  vec2 jamb=1.-smoothstep(vec2(.007)-pixel*.65,vec2(.035)+pixel*.65,recess);
  vec2 pitch=vExtent/vec2(2.,4.);
  vec2 section=abs(fract(vGlassUv*vec2(2.,4.)+.5)-.5)*pitch;
  vec2 bar=(1.-smoothstep(vec2(.005)-pixel*.5,vec2(.018)+pixel*.5,section))*
           min(vec2(1.),.04/pixel);
  float rails=max(bar.x,bar.y)*smoothstep(.18,.26,frameStyle);
  vec3 wood=mix(vec3(.025,.032,.035),vec3(.36,.32,.25),smoothstep(.49,.76,frameStyle));
  wood*=.11+.89*sunlit+.19*dusk;
  float recessShade=.44+.56*smoothstep(.01,.14,min(edge.x,edge.y));
  outgoingLight=mix(outgoingLight,wood*recessShade,nearPane*max(jamb.x,jamb.y));
  outgoingLight=mix(outgoingLight,wood*1.16,.94*nearPane*rails);
`;

// Select a different glass tint per frontage. Use the same split between
// plinth and vision glass as the regular curtain wall, including at night.
const office = /* glsl */ `
  float variation=fract(dot(floor(address.xz*.5+.5),vec2(.637,.421)));
  vec3 coating=mix(vec3(.34,.45,.49),vec3(.15,.32,.45),variation);
  float skyVis=smoothstep(-.18,.76,ray.y);
  float horizon=pow(1.-clamp(abs(dot(eye,vNormalOut)),.0,1.),3.);
  float glare=(.17+.31*skyVis+.28*horizon)*(1.-night)*(1.-.61*cloudCover);
  float lowerShade=smoothstep(.13,.65,u.y);
  float jamb=1.-smoothstep(.021-aa.x,.051+aa.x,edge.x);
  float shadeBand=1.-smoothstep(.05-aa.y,.14+aa.y,edge.y);
  vec3 sheen=mix(coating,vec3(.83,.58,.34),.65*dusk)*glare;
  outgoingLight+=sheen*windowMask*(.77+.23*lowerShade)*(.82+.26*seed);
  outgoingLight*=1.-.25*jamb-.16*shadeBand;
`;

export function detailedFacades(paint: Paint, high: T.IUniform<number>) {
  detail(paint.brick, 'masonry', high, '#include <roughnessmap_fragment>', brick);
  detail(
    paint.trim,
    'trim',
    high,
    '#include <roughnessmap_fragment>',
    stone,
    `vec2 blockSize=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
     vCut=vec4(position.xy*blockSize,blockSize);
     vCourse=.5*mod(floor(instanceMatrix[3].y*2.4),2.);`,
  );
  detail(paint.window, 'sash', high, '#include <opaque_fragment>', sash);
  detail(paint.skyline, 'office', high, '#include <opaque_fragment>', office);
  return paint;
}
