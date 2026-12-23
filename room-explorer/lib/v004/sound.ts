import { garage, roadNoise, transmission, vehicles } from '../v007/vehicle';
import { atmosphere } from '../v006/atmosphere';
import type { Impact } from './handling';

type Contact = Pick<Impact, 'id' | 'time' | 'speed'> & { kind: Impact['kind'] | 'landing' };
type Immersion = { speed: number; time: number };

// A hard hit excites the body first, followed by several shorter metal
// rattles. A glancing contact has mostly the quieter friction sound.
function crash(ctx: AudioContext, hit: Contact) {
  const landing = hit.kind === 'landing';
  const force = Math.min(1, Math.abs(hit.speed) / (landing ? 5 : 13));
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
    samples[i] =
      Math.min(1, 1500 * t) *
      (landing
        ? force * (thud + 0.19 * grit * Math.exp(-19 * t))
        : Math.sqrt(force) * scrape + force * (thud + rattle));
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.onended = () => source.disconnect();
  return source;
}

// One looping noise source drives tread rumble, water spray and skid
// noise. Automating the filter avoids allocating new buffers per frame.
function tires(ctx: AudioContext, output: GainNode) {
  const source = ctx.createBufferSource();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  const level = ctx.createGain();
  level.gain.value = 0;
  source.connect(filter).connect(level).connect(output);
  source.start();
  return { source, buffer, filter, level };
}

// Reuse the tire noise buffer. A short low slap leads the brighter spray,
// which falls in pitch as the car slips below the surface.
function splash(ctx: AudioContext, output: GainNode, noise: AudioBuffer, speed: number) {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const t = ctx.currentTime;
  const force = Math.min(1, Math.abs(speed) / 15);
  const wash = (hz: number, end: number, gain: number, peak: number, duration: number) => {
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(hz, t);
    filter.frequency.exponentialRampToValueAtTime(end, t + duration);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, t);
    level.gain.linearRampToValueAtTime(gain, t + peak);
    level.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter).connect(level).connect(output);
  };
  wash(360, 72, 0.6 + force * 1.5, 0.014, 0.57);
  wash(1600 + force * 1800, 240, 0.17 + force * 0.49, 0.13, 1.85);
  source.onended = () => source.disconnect();
  source.start();
}

function engine(ctx: AudioContext, enhanced: boolean) {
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
  return { ctx, motor, volume, output, road: enhanced ? tires(ctx, output) : null };
}

export class DriveAudio {
  constructor(private enhanced = false) {}
  private graph?: ReturnType<typeof engine>;
  private immersion?: Immersion;
  private lastId?: number;
  private lastTime = -Infinity;

  // Only a user gesture should create or resume a browser audio context.
  enable() {
    if (typeof AudioContext === 'undefined') return false;
    let ctx = this.graph?.ctx;
    try {
      ctx ??= new AudioContext();
      this.graph ??= engine(ctx, this.enhanced);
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

  update(speed: number, impact: Contact | null, active: boolean, water?: Immersion, airborne = false) {
    if (!this.graph) return;
    const { ctx, output, volume, motor } = this.graph;
    const t = ctx.currentTime;
    const revs = Math.min(1, Math.abs(speed) / 15);
    const road = this.graph.road;
    if (water !== this.immersion) {
      this.immersion = water;
      if (water && active && road && water.time < 0.25) splash(ctx, output, road.buffer, water.speed);
    }
    if (road) {
      const { vehicle, view } = garage();
      const { rpm } = transmission(speed, vehicle);
      const { wet, snow } = atmosphere;
      const { rough, slip } = roadNoise;
      const spray = wet.value * (1 - snow.value);
      output.gain.setTargetAtTime(active ? (view === 'Cockpit' ? 0.52 : 0.77) : 0, t, 0.018);
      motor.frequency.setTargetAtTime((rpm * vehicles[vehicle].cylinders) / 240, t, 0.058);
      volume.gain.setTargetAtTime(water ? 0 : 0.046 + (0.057 * rpm) / 4200, t, 0.07);
      road.filter.frequency.setTargetAtTime(rough ? 190 : 370 + 2300 * spray + 730 * slip, t, 0.09);
      road.filter.Q.setTargetAtTime(0.75 + slip * 10, t, 0.04);
      road.level.gain.setTargetAtTime(
        water || airborne ? 0 : (0.08 + (rough ? 0.13 : 0) + 0.048 * spray + 0.28 * slip) * revs,
        t,
        0.05,
      );
    } else {
      output.gain.setTargetAtTime(active ? 0.8 : 0, t, 0.014);
      volume.gain.setTargetAtTime(0.045 + 0.064 * revs, t, 0.12);
      motor.frequency.setTargetAtTime(17 + 34 * revs, t, 0.09);
    }

    if (water || !impact || impact.id === this.lastId) return;
    this.lastId = impact.id;
    if (!active || impact.time > 0.24 || t - this.lastTime < 0.13) return;
    this.lastTime = t;
    const hit = crash(ctx, impact);
    hit.connect(output);
    hit.start();
  }

  dispose() {
    if (!this.graph) return;
    const { motor, ctx, road } = this.graph;
    road?.source.stop();
    this.graph = undefined;
    this.lastTime = -Infinity;
    motor.stop();
    void ctx.close().catch(() => {});
  }
}
