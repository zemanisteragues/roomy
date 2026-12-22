import type { Impact } from './handling';

type Contact = Pick<Impact, 'id' | 'time' | 'speed' | 'kind'>;

// A hard hit excites the body first, followed by several shorter metal
// rattles. A glancing contact has mostly the quieter friction sound.
function crash(ctx: AudioContext, hit: Contact) {
  const force = Math.min(1, Math.abs(hit.speed) / 13);
  const metal = hit.kind === 'curb' ? 0.22 : 1;
  const buffer = ctx.createBuffer(1, Math.ceil(0.48 * ctx.sampleRate), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  let grit = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / ctx.sampleRate;
    const noise = 2 * Math.random() - 1;
    grit += (noise - grit) * 0.32;
    const scrape = (noise - grit) * 0.11 * Math.exp(-12 * t);
    const thud = Math.sin(2 * Math.PI * (56 * t + 2.3 * (1 - Math.exp(-43 * t)))) * 0.44 * Math.exp(-23 * t);
    const rattle =
      metal *
      (0.53 * grit + 0.09 * Math.sin(2 * Math.PI * 341 * t)) *
      (Math.exp(-40 * t) +
        0.55 * Math.exp(-117 * Math.abs(t - 0.043)) +
        0.32 * Math.exp(-79 * Math.abs(t - 0.092)));
    samples[i] = Math.min(1, 1500 * t) * (Math.sqrt(force) * scrape + force * (thud + rattle));
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.onended = () => source.disconnect();
  return source;
}

function engine(ctx: AudioContext) {
  const output = ctx.createGain(),
    volume = ctx.createGain(),
    motor = ctx.createOscillator();
  output.gain.value = volume.gain.value = 0;
  motor.frequency.value = 17;
  // Stronger even harmonics give two firing pulses per shaft revolution.
  motor.setPeriodicWave(
    ctx.createPeriodicWave(new Float32Array(9), [0, 0.12, 1, 0.21, 0.54, 0.1, 0.26, 0.08, 0.14]),
  );
  motor.connect(volume).connect(output).connect(ctx.destination);
  motor.start();
  return { ctx, motor, volume, output };
}

export class DriveAudio {
  private graph?: ReturnType<typeof engine>;
  private lastId?: number;
  private lastTime = -Infinity;

  // Only a user gesture should create or resume a browser audio context.
  enable() {
    if (typeof AudioContext === 'undefined') return false;
    let ctx = this.graph?.ctx;
    try {
      ctx ??= new AudioContext();
      this.graph ??= engine(ctx);
      void ctx.resume().catch(() => {
        if (this.graph?.ctx === ctx) this.dispose();
      });
      return true;
    } catch {
      this.graph = undefined;
      void ctx?.close().catch(() => {});
      return false;
    }
  }

  update(speed: number, impact: Contact | null, active: boolean) {
    if (!this.graph) return;
    const { ctx, output, volume, motor } = this.graph;
    const t = ctx.currentTime;
    const revs = Math.min(1, Math.abs(speed) / 15);
    output.gain.setTargetAtTime(active ? 0.8 : 0, t, 0.014);
    volume.gain.setTargetAtTime(0.045 + 0.064 * revs, t, 0.12);
    motor.frequency.setTargetAtTime(17 + 34 * revs, t, 0.09);

    if (!impact || impact.id === this.lastId) return;
    this.lastId = impact.id;
    if (!active || impact.time > 0.24 || t - this.lastTime < 0.13) return;
    this.lastTime = t;
    const hit = crash(ctx, impact);
    hit.connect(output);
    hit.start();
  }

  dispose() {
    if (!this.graph) return;
    const { motor, ctx } = this.graph;
    this.graph = undefined;
    this.lastTime = -Infinity;
    motor.stop();
    void ctx.close().catch(() => {});
  }
}
