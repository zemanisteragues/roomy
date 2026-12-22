import * as T from 'three';
import { makePaint as basePaint, type Paint } from '../../v003/buildings/materials';

// A measured wall face carries distances along its surface, total length,
// roof elevation and the height of the neighbouring mass across the street.
const envelope = /* glsl */ `
varying vec4 vFace;
varying vec3 vWorld;
varying vec3 vNormalOut;
varying float vFloorY;
`;

function wallSurface(
  material: T.MeshStandardMaterial,
  fragment: string,
  params: Record<string, T.IUniform>,
  metresPerTile?: number,
) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, params);
    shader.vertexShader =
      envelope +
      'attribute vec4 panel;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vFace=panel;
      vWorld=position;
      vFloorY=${metresPerTile ? 'uv.y*' + metresPerTile : 'position.y'};
      vNormalOut=normal;`,
      );
    shader.fragmentShader =
      envelope +
      'uniform sampler2D relief, cityView;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', fragment);
  };
}

// The camera moves through a large area. Derive all of the dirt and
// shading coordinates from the building and its street, never the eye.
const firedClay = /* glsl */ `
  float y=vFloorY;
  float top=vFace.z;
  float roof=top-.24;
  vec2 st=vec2(vWorld.x+vWorld.z,y);
  // Mortar retains its stone hue as the colour of the clay changes.
  vec3 brick=diffuseColor.rgb;
  float joint=smoothstep(.205,.42,brick.g);
  vec3 tint=clamp(vColor.rgb/vec3(.45,.187,.116),vec3(.11),vec3(3.7));
  vec3 body=brick*mix(tint,vec3(.85,.86,.88),joint*.78);
  vec3 grit=texture2D(relief,st*vec2(.051,.037)).rgb;
  float run=texture2D(relief,st*vec2(.38,.032)).r;
  float runoff=(1.-run)*(.8+.6*grit.g);
  body=mix(body,vec3(dot(body,vec3(.34,.46,.2))),.12);
  body*=.91+.18*grit.g-.34*runoff;

  // Contact darkening at the bottom courses, shelter beneath the eaves
  // and weathering below projecting sills persist outside the shadow map.
  float courses=.63+.37*smoothstep(.12,2.15,y);
  float alley=.74+.26*smoothstep(-9.,5.,y-vFace.w);
  float shelter=.54+.46*smoothstep(.25,.87,top-y);
  float drip=1.;
  float floors=floor((roof-4.18)/3.32+.5);
  if(floors>=1. && y>4.1 && vFace.y>1.07){
    float floorHeight=(roof-4.18)/floors;
    float bay=vFace.y/max(1.,floor(vFace.y/2.87+.5));
    float x=abs(mod(vFace.x,bay)-bay*.5);
    float level=(y-4.18)/floorHeight;
    float h=min(level<1.?2.21:2.037,floorHeight-.52);
    float u=x-min(bay*.315,.9425);
    float v=(fract(level)-.5)*floorHeight;
    float reveal=length(max(vec2(u-.05,abs(v)-.5*h-.07),vec2(0.)));
    float sill=v+.5*h+.13;
    float recess=.6+.4*smoothstep(0.,.13,reveal);
    float streak=(1.-smoothstep(.08,.24,abs(u)))*(1.-smoothstep(.03,.6,-sill))*(1.-step(.0,sill));
    drip=recess*(1.-(.11+.64*runoff)*streak);
  }
  float band=.66+.34*smoothstep(.0,.34,abs(y-3.91));
  diffuseColor.rgb=body*clamp(courses*alley*shelter*band*drip,.24,1.);
`;

// Terracotta spandrels and insulated glazing wrap the taller buildings.
// Reflect the local HDR street and sky through the same glass at oblique
// angles. The stepped blinds repeat by floor, independently of the camera.
const curtainWall = /* glsl */ `
  vec2 cell = vec2(vFace.x/max(1.,vFace.y)*max(1.,floor(vFace.y/1.73+.5)), (vFloorY-.5)/3.3);
  vec2 ij=floor(cell);
  vec2 u=fract(cell);
  vec2 edge=min(u,1.-u);
  float seed=fract(sin(dot(ij,vec2(47.92,22.87)))*1567.);
  vec3 n=normalize(vNormalOut+vec3(.007,.013,-.007)*(seed-.5));
  vec3 eye=normalize(vWorld-cameraPosition);
  vec3 ray=reflect(eye,n);
  ray.y+=min(vFloorY*.017,.82)*length(ray.xz);
  vec3 street=texture2D(cityView,equirectUv(normalize(ray))).rgb;
  vec3 reflected=min(street,vec3(1.36))*vec3(.28,.47,.58);
  vec2 aa=clamp(fwidth(cell)*.4,vec2(.002),vec2(.045));
  vec2 frame=smoothstep(vec2(.019,.047)-aa,vec2(.019,.047)+aa,edge);
  float windowMask=frame.x*frame.y*smoothstep(.16,.19,u.y);
  float blinds=smoothstep(1.29-.64*seed,1.31-.64*seed,u.y);
  vec3 concrete=vColor.rgb*(.39+.37*smoothstep(.0,.08,u.y));
  vec3 pane=mix(vec3(.031,.061,.08),vec3(.13,.11,.089),blinds);
  pane+=reflected*mix(.27,.54,seed);
  float floorBand=smoothstep(.124,.13,u.y)*(1.-smoothstep(.155,.163,u.y));
  diffuseColor.rgb=mix(concrete,pane,windowMask);
  diffuseColor.rgb*=1.-.64*floorBand;
`;

function windows(material: T.MeshBasicMaterial, street: T.Texture, rooms: T.Texture[]) {
  const vars = /* glsl */ `
    varying vec3 vPane, vOut;
    varying vec2 vGlassUv, vExtent, vRandom;
  `;
  material.customProgramCacheKey = () => 'backbay-sashes';
  material.onBeforeCompile = (s) => {
    s.uniforms.cityView = { value: street };
    s.uniforms.roomView = { value: rooms[0] };
    s.vertexShader =
      vars +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      #include <begin_vertex>
      mat4 transform=modelMatrix*instanceMatrix;
      vPane=(transform*vec4(position,1.)).xyz;
      vOut=normalize(transform[2].xyz);
      vGlassUv=uv;
      vExtent=vec2(length(transform[0].xyz),length(transform[1].xyz));
      vec3 k=fract(transform[3].xyz*vec3(.1031,.103,.0973));
      k+=dot(k,k.yzx+33.33);
      vRandom=fract((k.xx+k.yz)*k.zy);
    `,
      );
    s.fragmentShader =
      vars +
      'uniform sampler2D cityView,roomView;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      vec3 eye=normalize(vPane-cameraPosition);
      vec3 n=normalize(vOut);
      vec3 side=vec3(n.z,0.,-n.x);
      float cosine=clamp(-dot(eye,n),.001,1.);
      float seed=vRandom.x;
      float unit=vRandom.y;

      // Recess a fabric layer and a room behind each sash. Project the ray
      // onto the higher floor, walls and ceiling of the virtual interior.
      vec3 origin=vec3((vGlassUv-.5)*vExtent,-2.);
      vec3 sight=vec3(dot(eye,side),eye.y,cosine);
      vec3 wall=sign(sight)*vec3(max(1.9,vExtent.x*.68),max(1.68,vExtent.y*.56),2.);
      vec3 dist=abs(wall-origin)/max(abs(sight),vec3(.001));
      vec3 roomHit=normalize(origin+sight*min(dist.x,min(dist.y,dist.z)));
      vec2 pano=equirectUv(roomHit);
      pano.x=fract(unit*1.2-pano.x);
      vec3 room=texture2D(roomView,pano).rgb;
      float lit=step(.79,unit);
      vec3 lamp=mix(vec3(.019,.027,.034),vec3(.43,.26,.12),lit);
      vec3 inside=lamp*(.25+min(room,vec3(1.37)))+.007;
      vec2 drape=vGlassUv+sight.xy*(.17/max(cosine,.12))/vExtent;
      float cloth=1.-smoothstep(.04,.093+.17*seed,min(drape.x,1.-drape.x));
      float pleats=.62+.31*cos(drape.x*74.)+.08*cos(drape.x*166.);
      float blind=smoothstep(1.19-.84*seed,1.2-.84*seed,drape.y);
      float slats=.76+.17*cos(drape.y*198.)*(1.-smoothstep(.008,.03,fwidth(drape.y)));
      float shade=mix(cloth*pleats,slats,blind);
      vec3 clothColor=mix(vec3(.21,.18,.14),vec3(.73,.59,.41),unit);
      inside=mix(inside,shade*clothColor,.43*max(cloth,blind));

      // Slightly mismatched sashes, with a shallow bow in the glass. Limit
      // the brightest sky reflections so the curtains remain discernible.
      vec2 offset=(vGlassUv-.5)*.018+(vRandom-.5)*.046;
      vec3 ray=reflect(eye,normalize(n+side*offset.x+vec3(0.,offset.y,0.)));
      ray.y+=min(.94,max(0.,vPane.y-2.)*.025)*length(ray.xz);
      vec3 probe=texture2D(cityView,equirectUv(normalize(ray))).rgb;
      vec3 reflected=probe/(1.+probe*.47)*vec3(.86,1.02,1.14);
      float fresnel=.11+seed*.085+.39*pow(1.-cosine,4.);
      vec2 edge=min(vGlassUv,1.-vGlassUv)*vExtent;
      float seal=.43+.57*smoothstep(.0,.087,min(edge.x,edge.y));
      float shadow=.7+.3*smoothstep(.0,.26,edge.y);
      outgoingLight=(inside*diffuseColor.rgb+reflected*fresnel)*seal*shadow;
      #include <opaque_fragment>
    `,
      );
  };
}

export function makePaint(
  maps: T.Texture[],
  street: T.Texture,
  interiors: T.Texture[],
  graded = false,
): Paint {
  const paint = basePaint(maps, street, interiors, graded);
  paint.brick.normalScale.setScalar(0.77);
  paint.skyline.roughness = 0.66;
  paint.brick.customProgramCacheKey = () => (graded ? 'boston-masonry' : 'backbay-masonry');
  paint.skyline.customProgramCacheKey = () => (graded ? 'boston-highrise' : 'backbay-highrise');
  // Raw wall UVs start at each parcel's own level floor. Use that local
  // height for sashes and weathering while preserving world-space reflections.
  wallSurface(paint.brick, firedClay, { relief: { value: maps[2] } }, graded ? 1.82 : undefined);
  wallSurface(paint.skyline, curtainWall, { cityView: { value: street } }, graded ? 3.3 : undefined);
  windows(paint.window, street, interiors);
  return paint;
}
