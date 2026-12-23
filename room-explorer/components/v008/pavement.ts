// These snippets share the existing terrain pass and sampled asphalt, ARM,
// wheel-path and weather masks. No per-lane meshes or extra render targets.
export const binder = /* glsl */ `
  // Patches of newer binder are cooler, smoother and darker. Weathered
  // aggregate is warm and porous. Turn wheel tracks into polished streaks,
  // keeping the traffic paint, snow, turf and sidewalk materials independent.
  float sealed = smoothstep(.24,.76,.61*broad+.39*patches);
  float bare = road*(1.-stripe);
  float polished = tracks*bare;
  vec3 mineral = mix(vec3(1.18,1.11,1.00),vec3(.79,.83,.88),sealed);
  float fleck = clamp((grit-base.g)*1.35,-.18,.16);
  albedo *= mix(vec3(1.),mineral*(1.+fleck-.08*tracks),bare);
  // Water fills the low parts of the scan first. Break up the puddle rim
  // with the filtered grain so it remains attached to the road in motion.
  float pits8 = clamp((.115-base.g)*3.4,-.28,.28);
  standing = clamp(standing + standing*(1.-standing)*(pits8+.26*polished),0.,1.);
  float sheet = max(standing,damp*(.28+.19*sealed+.22*tracks)*road);
  sheet *= 1.-snowDepth;
`;

export const coating = /* glsl */ `
  // The existing road and concrete scans include small-scale occlusion
  // and roughness. Preserve their variation under the thin wet film.
  float matte = clamp(roadArm.g*.95+.09*(.5-sealed)-.11*polished,.46,.91);
  float finish = mix(matte,.46+.21*(1.-wear*.8),stripe);
  finish = mix(finish,.36,damp*(.86+.14*tracks));
  finish = mix(finish,.155,standing);
  finish = mix(finish,.84,snowDepth*drift);
  roughnessFactor = mix(roughnessFactor,finish,road);
  diffuseColor.rgb *= 1.-.16*sheet*bare;
`;

export const filterNormal = /* glsl */ `
  // Damp the micro-normal where its footprint is unresolved and transfer
  // the lost angular spread to the specular lobe. Evaluate derivatives
  // before the per-pixel ripple branch to avoid flashing in moving glints.
  vec2 gx = dFdx(grooves);
  vec2 gy = dFdy(grooves);
  float variance = min(.10,.72*(dot(gx,gx)+dot(gy,gy)));
  float spread = variance*road*(1.-sheet);
  roughnessFactor = min(.99,sqrt(roughnessFactor*roughnessFactor+spread));
  grooves *= 1.-.43*sheet-2.5*spread;
`;

export const specular = /* glsl */ `
  // The clear surface of water has about 2% normal-incidence reflectance.
  // Set it before Three evaluates direct light, shadows and the sky probe.
  material.specularColor = vec3(mix(.04,.0204,sheet));
  material.specularColorBlended = material.specularColor;
`;

export const rainSky = /* glsl */ `
  // The HDR environment is static. Shift its grazing reflection with the
  // current sky, leaving the directional sun to Three's shadowed BRDF.
  if (sheet > .01) {
    vec3 towardEye = normalize(vViewPosition);
    vec3 ray = reflect(-towardEye,normal);
    float altitude = clamp(dot(ray,viewMatrix[1].xyz),0.,1.);
    float grazing = 1.-clamp(dot(normal,towardEye),0.,1.);
    float fresnel = .0204+.9796*grazing*grazing*grazing*grazing*grazing;
    vec3 sky = mix(vec3(.48,.55,.62),vec3(.22,.31,.41),altitude);
    sky = mix(sky,vec3(.57,.34,.23),weatherDusk*.69);
    sky = mix(sky,vec3(.045,.069,.114),weatherNight);
    outgoingLight += sky*sheet*fresnel*mask.a*(.19+.22*standing);
  }
`;

// Keep the .48 open-water marker separate from road materials. Only the
// high-quality resolve traces reflections, and only on visible smooth film.
export const reflectivity = /* glsl */ `
  if (finePavement && sheet > .01) {
    float gloss = 1.-smoothstep(.28,.57,roughnessFactor);
    float reach = 1.-smoothstep(31.,65.,dist);
    float film = min(.70,gloss*reach*sheet*(.58+.14*standing)*(1.-.27*stripe));
    gl_FragColor.a = 1.-film-.012*step(.514,film);
  }
`;
