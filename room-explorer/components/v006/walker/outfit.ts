import * as T from 'three';
import { atmosphere } from '../../../lib/v006/atmosphere';

const { smoothstep } = T.MathUtils;

// The explorer uses one stitched atlas. Use the rest position to mask garments,
// so seams and reflective trim stay sewn to the fabric through each animation.
export function outfit(mesh: T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>) {
  const geometry = mesh.geometry.clone();
  const p = geometry.attributes.position;
  const pattern = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
  geometry.setAttribute('pattern', pattern);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    pattern.setXYZ(i, x, y, z);
    // Turn the expedition roll into a slim flap and shorten the day pack.
    // Leave the harness alone where it meets the shoulders.
    const pack = smoothstep(-z, 0.067, 0.133) * smoothstep(y, 1, 1.045);
    const roll = smoothstep(y, 1.33, 1.51);
    if (pack) {
      p.setXYZ(
        i,
        x * (1 - pack * (0.055 + 0.35 * roll)),
        y + pack * (0.045 - (y - 1.04) * 0.16 - Math.max(0, y - 1.35) * 0.39),
        z - pack * (z + 0.06) * 0.23,
      );
    }
    // The source has no finger joints. Ease the straight fingertips back
    // toward the palm while preserving the wrists and the thumb.
    if (Math.abs(x) > 0.44 && y < 0.922) {
      const curl = smoothstep(0.922 - y, 0, 0.173);
      p.setXYZ(i, x - Math.sign(x) * 0.056 * curl, y + 0.034 * curl, z + 0.011 * curl);
    }
  }
  mesh.geometry = geometry;
  const material = mesh.material.clone();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.duskFill = atmosphere.night;
    shader.vertexShader =
      'attribute vec3 pattern; varying vec3 tailoring;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n tailoring=pattern;');
    shader.fragmentShader =
      'varying vec3 tailoring; uniform float duskFill;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
      #include <map_fragment>
      vec3 p=tailoring;
      vec3 base=diffuseColor.rgb;
      float x=abs(p.x);
      // Preserve folds in the original canvas and fleece. The diffuse
      // albedo of the jacket is a much more saturated red than skin.
      float face=smoothstep(1.51,1.54,p.y)*smoothstep(.03,.09,p.z)*(1.-smoothstep(.076,.09,x));
      float coat=smoothstep(.59,.79,1.-base.g/max(.012,base.r))*(1.-face)*(1.-smoothstep(1.606,1.625,p.y));
      float pack=smoothstep(.06,.108,-p.z)*smoothstep(1.,1.04,p.y);
      coat=max(coat,smoothstep(1.525,1.57,p.y)*(1.-smoothstep(1.61,1.63,p.y))*(1.-smoothstep(-.02,.01,p.z)));
      float nape=smoothstep(1.59,1.632,p.y)*(1.-smoothstep(.033,.067,p.z));
      float beard=1.-smoothstep(.049,.105,base.b/max(.001,base.r));
      float hair=smoothstep(1.512,1.55,p.y)*max(max(smoothstep(1.72,1.742,p.y),nape),beard)*(1.-coat);
      base=mix(base,base*.71+.29*vec3(base.g*1.6,base.r*.43,base.r*.3),face);
      float pants=(1.-smoothstep(.85,.935,p.y))*(1.-smoothstep(.25,.36,x))*smoothstep(.13,.22,p.y);
      float shoe=1.-smoothstep(.128,.135,p.y);
      vec3 fabric=vec3(.075,.38,.395);
      float sleeve=smoothstep(.21,.286,x);
      float yoke=smoothstep(1.342,1.35,p.y+.21*max(0.,x-.2));
      float cuff=1.-smoothstep(.966,.975,p.y);
      fabric=mix(fabric,vec3(.035,.093,.14),max(yoke,cuff*sleeve));
      float stripe=1.-smoothstep(.006,.011,abs(p.y-.908-.78*x));
      fabric=mix(fabric,vec3(1.28,.67,.196),sleeve*stripe);
      diffuseColor.rgb=mix(base,fabric*(base.r+.064),coat);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.83,1.)*(base.r+.022),pants);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.205,.111,.082)*base.r+vec3(.008,.005,.004),hair);
      vec3 sole=mix(vec3(.54,.51,.43),vec3(.065,.058,.055),smoothstep(.032,.038,p.y));
      diffuseColor.rgb=mix(diffuseColor.rgb,sole*(.68+base.r),shoe);
      if(pack>.0){
        float lightness=dot(base,vec3(.23,.64,.13));
        vec3 canvas=vec3(.041,.057,.081)*clamp(lightness*33.+.49,.3,2.3);
        float pocket=smoothstep(.238,.262,-p.z);
        canvas*=.78+.5*pocket;
        float strap=1.-smoothstep(.009,.013,abs(x-.101));
        float trim=smoothstep(.214,.241,-p.z)*smoothstep(1.34,1.35,p.y);
        canvas=mix(canvas,vec3(.26,.12,.049),strap*trim);
        // Embroidered Roam patch above the pocket zipper.
        vec2 q=vec2(p.x,(p.y-1.287)*.82);
        float edge=max(abs(q.x),abs(q.y));
        float front=smoothstep(.242,.277,-p.z);
        canvas=mix(canvas,vec3(.73,.42,.12),front*(1.-smoothstep(.038,.043,edge)));
        canvas=mix(canvas,vec3(.034,.076,.10),front*(1.-smoothstep(.033,.038,edge)));
        float mark=.48*abs(q.x)+abs(q.y-.014)-.011;
        float stitch=abs(.48*abs(q.x)-q.y-.012)-.004;
        float chevron=max(abs(q.x)-.023,min(stitch,abs(.48*abs(q.x)-q.y-.025)-.004));
        canvas=mix(canvas,vec3(.98,.76,.42),front*(1.-smoothstep(-.001,.003,min(mark,chevron))));
        float piping=1.-smoothstep(.002,.006,abs(p.y-1.19+1.25*p.x*p.x));
        canvas=mix(canvas,vec3(.55,.59,.54),piping*pocket);
        diffuseColor.rgb=mix(diffuseColor.rgb,canvas,pack);
      }
    `,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float rim=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
      outgoingLight+=duskFill*(diffuseColor.rgb*.26+vec3(.024,.04,.067)*rim);
      #include <opaque_fragment>
    `,
    );
  };
  mesh.material = material;
}
