/// <reference types="@webgpu/types" />
import { SphericalHarmonics3, Vector3 } from 'three';

// The existing reflection pass downsamples a stitched frame to 512 × 256.
// Sample the same image on an equal-angle grid, weighting by solid angle.
// Longitude zero looks down -Z in Roam. No light data is sent off-device.
const columns = 128,
  rows = 64;
const tau = 2 * Math.PI;

export function projectCPU(rgba: Uint8ClampedArray) {
  const sh = new SphericalHarmonics3(),
    basis: number[] = [];
  const normal = new Vector3();
  let total = 0;
  const linear = Array.from({ length: 256 }, (_, v) =>
    v <= 10 ? v / (255 * 12.92) : Math.pow((v / 255 + 0.055) / 1.055, 2.4),
  );
  for (let y = 0; y < rows; y++) {
    const theta = ((y + 0.5) * Math.PI) / rows;
    const w = Math.sin(theta);
    for (let x = 0; x < columns; x++) {
      const lon = ((x + 0.5) / columns - 0.5) * tau;
      normal.set(w * Math.sin(lon), Math.cos(theta), -w * Math.cos(lon));
      SphericalHarmonics3.getBasisAt(normal, basis);
      const i = ((y * 4 + 2) * 512 + x * 4 + 2) * 4;
      const r = linear[rgba[i]],
        g = linear[rgba[i + 1]],
        b = linear[rgba[i + 2]];
      for (let j = 0; j < 9; j++) {
        const c = sh.coefficients[j],
          amount = basis[j] * w;
        c.x += r * amount;
        c.y += g * amount;
        c.z += b * amount;
      }
      total += w;
    }
  }
  return sh.scale((4 * Math.PI) / total);
}

// One workgroup per real SH coefficient, one lane per latitude. Return
// just nine RGB vectors to Three. The renderer never waits on a frame readback.
const projection = /* wgsl */ `
@group(0) @binding(0) var<storage, read> pixels: array<u32>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f,9>;
var<workgroup> sums: array<vec4f,64>;

@compute @workgroup_size(64)
fn main(@builtin(local_invocation_index) row:u32, @builtin(workgroup_id) band:vec3u) {
  let pi=3.14159265359;
  let theta=(f32(row)+.5)*pi/64.;
  let w=sin(theta);
  let y=cos(theta);
  var sum=vec3f(0.);
  for (var i=0u;i<128u;i++){
    let lon=((f32(i)+.5)/128.-.5)*2.*pi;
    let x=w*sin(lon);
    let z=-w*cos(lon);
    let basis=array<f32,9>(.282095,.488603*y,.488603*z,.488603*x,1.092548*x*y,1.092548*y*z,
                          .315392*(3.*z*z-1.),1.092548*x*z,.546274*(x*x-y*y));
    let c=unpack4x8unorm(pixels[(row*4u+2u)*512u+i*4u+2u]).rgb;
    let rgb=select(c/12.92,pow((c+.055)/1.055,vec3f(2.4)),c>vec3f(.04045));
    sum+=basis[band.x]*rgb;
  }
  sums[row]=vec4f(sum*w,128.*w);
  for(var n=32u;n>0u;n=n>>1u) {
    workgroupBarrier();
    if(row<n){sums[row]+=sums[row+n];}
  }
  if(row==0u){result[band.x]=vec4f(sums[0].rgb*(4.*pi/sums[0].a),1.);}
}`;

async function setup() {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) return;
  const device = await adapter.requestDevice();
  device.lost.then(() => {
    pipeline = undefined;
  });
  const module = device.createShaderModule({ code: projection });
  const compute = await device.createComputePipelineAsync({
    layout: 'auto',
    compute: { module, entryPoint: 'main' },
  });
  return { device, compute };
}
let pipeline: ReturnType<typeof setup> | undefined;

async function projectGPU(pixels: Uint8ClampedArray<ArrayBuffer>) {
  const context = await (pipeline ??= setup());
  if (!context) return;
  const { device, compute } = context,
    size = 9 * 16;
  const input = device.createBuffer({
    size: pixels.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const output = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const read = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  try {
    device.queue.writeBuffer(input, 0, pixels);
    const group = device.createBindGroup({
      layout: compute.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: input } },
        { binding: 1, resource: { buffer: output } },
      ],
    });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(compute);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(9);
    pass.end();
    encoder.copyBufferToBuffer(output, 0, read, 0, size);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const values = new Float32Array(read.getMappedRange());
    const sh = new SphericalHarmonics3();
    for (let i = 0; i < 9; i++) {
      if (values[i * 4 + 3] !== 1) return;
      sh.coefficients[i].fromArray(values, 4 * i);
    }
    return sh;
  } finally {
    input.destroy();
    output.destroy();
    read.destroy();
  }
}

export async function projectLight(pixels: Uint8ClampedArray<ArrayBuffer>) {
  if (pixels.length !== 512 * 256 * 4) throw Error('Expected a 512 × 256 light probe.');
  try {
    const sh = await projectGPU(pixels);
    if (sh) return { sh, backend: 'webgpu' as const };
  } catch {
    // Lost adapters, unsupported WGSL and disabled WebGPU still produce the
    // same light field via the CPU. This path runs once per panorama.
  }
  return { sh: projectCPU(pixels), backend: 'cpu' as const };
}
