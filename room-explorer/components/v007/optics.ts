// High shares the resolved depth and HDR buffers with the existing AO pass.
// Opaque pavement writes 1 - wetness into otherwise unused scene alpha.
// Water uses .48. Only these surfaces need the extra depth lookups.
export const optics = /* glsl */ `
#ifdef FINE_DETAIL
uniform mat4 toWorld;
uniform float dusk, wet, rain, fog;
uniform bool inRoom;

vec2 projectEye(vec3 p) {
  return .5 - .5 * p.xy / (lens * p.z);
}
float depthHere(vec2 uv) {
  return clipRange.x / (1. - textureLod(depthMap,uv,0.).x*clipRange.y);
}
float inFrame(vec2 uv) {
  vec2 edge = min(uv,1.-uv);
  return smoothstep(0.,.068,min(edge.x,edge.y));
}

// Trace only to objects present in the main view. Keep the environment
// reflection where a ray misses or leaves the screen. Reject the backs of
// thin objects at depth discontinuities, then refine the first intersection.
vec4 reflectedScene(vec3 p, vec3 ray, bool water) {
  float stepSize=.105-.015*p.z;
  float nearT=.054;
  for (int i=0;i<17;i++) {
    float farT=nearT+stepSize;
    vec3 q=p+farT*ray;
    if(q.z>-.22) break;
    vec2 uv=projectEye(q);
    float weight=inFrame(uv);
    if(weight<=0.) break;
    float gap=-q.z-depthHere(uv);
    if(gap>=.0) {
      // A large step can cross both a silhouette and empty space.
      if(gap>stepSize*2.2+1.) break;
      for(int k=0;k<4;k++) {
        float midT=(nearT+farT)*.5;
        vec3 mid=p+midT*ray;
        if(-mid.z>=depthHere(projectEye(mid))) farT=midT;
        else nearT=midT;
      }
      q=p+farT*ray;
      uv=projectEye(q);
      float residual=abs(q.z+depthHere(uv));
      weight*=1.-smoothstep(.12,.42+stepSize*.12,residual);
      weight*=smoothstep(.11,.76,farT)*(1.-smoothstep(28.,80.,farT));
      if(weight<.002) break;
      // A slight anisotropic blur follows the reflection away from the
      // contact point. Filter HDR radiance before display conversion.
      vec2 blur=texel*(water?vec2(1.7,2.5):vec2(.73,1.9))*min(2.2,farT*.44);
      vec3 sampleRGB=textureLod(sceneMap,uv,0.).rgb*.4;
      sampleRGB+=.15*(textureLod(sceneMap,uv+blur,0.).rgb+textureLod(sceneMap,uv-blur,0.).rgb
        +textureLod(sceneMap,uv+vec2(-blur.x,blur.y),0.).rgb+textureLod(sceneMap,uv+vec2(blur.x,-blur.y),0.).rgb);
      return vec4(min(sampleRGB,vec3(6.)),weight);
    }
    nearT=farT;
    stepSize*=1.32;
  }
  return vec4(0.);
}

vec3 wetReflection(vec3 base, vec3 p, vec3 normalEye, float alpha) {
  if(alpha>.981 || alpha<.24 || p.z< -85. || p.z>-.7) return base;
  vec3 up=vec3(toWorld[0].y,toWorld[1].y,toWorld[2].y);
  if(dot(normalEye,up)<.78) return base;
  bool water=abs(alpha-.48)<.002;
  // Perturb in world space, so stones stay fixed during a turn.
  vec2 plane=(toWorld*vec4(p,1.)).xz;
  vec2 wave=sin(plane*vec2(3.61,5.7)+plane.yx*4.1)+.41*sin(plane.yx*19.85);
  vec3 bump=vec3(wave.x,0.,wave.y)*(water?.032:.007);
  vec3 n=normalize(normalEye+bump*mat3(toWorld));
  vec3 incident=normalize(p);
  float grazing=1.-clamp(-dot(n,incident),0.,1.);
  vec4 bounce=reflectedScene(p+n*.044,reflect(incident,n),water);
  float gain=bounce.a*(1.-alpha)*(.23+.82*grazing*grazing);
  if(water) return mix(base,bounce.rgb,gain*.94);
  vec3 reflected=bounce.rgb*(.92+.46*night);
  return mix(base,reflected,gain);
}

// The sun brightens the air only along unoccluded portions of its path.
// Screen-edge fades keep tree gaps, roof lines and tunnel mouths stable.
vec3 airLight(vec3 p,float mu) {
  if(toSun.z>=-.25 || mu<.72 || cloud>.86 || night>.82) return vec3(0.);
  vec2 source=projectEye(toSun);
  float visibility=inFrame(source)*(1.-night)*(1.-cloud)*smoothstep(.72,.96,mu);
  if(visibility<=0.)return vec3(0.);
  float light=0.;
  for(int i=0;i<9;i++) {
    float t=(float(i)+.5)/9.;
    vec2 sampleUV=mix(uv0,source,t*.76);
    light+=smoothstep(240.,950.,depthHere(sampleUV))*(1.-.56*t);
  }
  return mix(vec3(1.,.89,.74),vec3(1.,.54,.24),dusk)*visibility*light*(.006+.011*dusk);
}
#endif
`;
