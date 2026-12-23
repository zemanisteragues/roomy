// Filter in linear HDR before bloom and tone mapping. Measure contrast in
// compressed luma so one bright lamp cannot dominate an entire neighbourhood.
export const edgeResolve = /* glsl */ `
#ifdef ROAM8
float visibleLuma(vec3 rgb){
  float v=dot(max(rgb,vec3(0.)),vec3(.2126,.7152,.0722));
  return v/(v+.45);
}
vec3 resolveDetail(vec3 center){
  vec2 x=vec2(texel.x,0.), y=vec2(0.,texel.y);
  vec3 n=textureLod(sceneMap,uv0+y,0.).rgb;
  vec3 s=textureLod(sceneMap,uv0-y,0.).rgb;
  vec3 w=textureLod(sceneMap,uv0-x,0.).rgb;
  vec3 e=textureLod(sceneMap,uv0+x,0.).rgb;
  vec3 lo=min(min(n,s),min(e,w));
  vec3 hi=max(max(n,s),max(e,w));
  vec4 l=vec4(visibleLuma(n),visibleLuma(s),visibleLuma(e),visibleLuma(w));
  float lum=visibleLuma(center);
  float top=max(lum,max(max(l.x,l.y),max(l.z,l.w)));
  float bot=min(lum,min(min(l.x,l.y),min(l.z,l.w)));
  float span=top-bot;
  vec3 local=(n+s+w+e)*.25;
  // Keep continuous textures crisp but do not enhance individual noisy
  // pixels, one-pixel wires, or high-contrast silhouette discontinuities.
  float gain=smoothstep(.006,.055,span)*(1.-smoothstep(.16,.49,span));
  vec3 detail=(center-local)*gain*.42;
  vec3 limit=(center+.01)*.13;
  vec3 crisp=clamp(center+clamp(detail,-limit,limit),min(center,lo),max(center,hi));
  if(span<.068) return crisp;
  // Trace along the edge, never across its normal. This reduces stair steps
  // on moving rooflines and road markings without smearing parallel detail.
  vec2 tangent=vec2(l.y-l.x,l.z-l.w);
  float strength=max(abs(tangent.x),abs(tangent.y));
  if(strength<span*.34) return crisp;
  vec2 d=texel*tangent*(.80/strength);
  vec3 along=(textureLod(sceneMap,uv0-d,0.).rgb+textureLod(sceneMap,uv0+d,0.).rgb)*.5;
  float weight=smoothstep(.068,.24,span)*smoothstep(.34,.9,strength/span);
  #ifdef FINE_DETAIL
    weight*=.30;
  #else
    weight*=.67;
  #endif
  return mix(crisp,clamp(along,min(center,lo),max(center,hi)),weight);
}
#endif
`;
