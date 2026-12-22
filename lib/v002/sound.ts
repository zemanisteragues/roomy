import type { Journey } from './journey';

// Local synthesis. Sound starts only after the listener enables it.
export class Ambience {
  private ctx = new AudioContext();
  private output = this.ctx.createGain();
  private rumble = this.ctx.createGain();
  private motor = this.ctx.createOscillator();
  private level = this.ctx.createGain();
  private previous = '';
  constructor() {
    const c = this.ctx;
    this.output.gain.value = 0.45;
    this.output.connect(c.destination);
    this.motor.frequency.value = 52;
    this.motor.type = 'triangle';
    this.level.gain.value = 0;
    this.motor.connect(this.level).connect(this.output);
    this.motor.start();
    const buffer = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const sound = buffer.getChannelData(0);
    for (let i = 0; i < sound.length; i++) sound[i] = 2 * Math.random() - 1;
    const src = c.createBufferSource(),
      filter = c.createBiquadFilter();
    src.buffer = buffer;
    src.loop = true;
    filter.frequency.value = 620;
    this.rumble.gain.value = 0;
    src.connect(filter).connect(this.rumble).connect(this.output);
    src.start();
    void c.resume();
  }
  sync(j: Journey) {
    const c = this.ctx,
      t = c.currentTime;
    const volume = j.traffic.cars.reduce(
      (sum, v) => sum + v.speed / (1 + Math.hypot(v.x - j.pose.x, v.z - j.pose.z) ** 1.65),
      0,
    );
    const outside = j.place === 'street';
    this.rumble.gain.setTargetAtTime(outside ? 0.18 + Math.min(0.78, volume) : 0.013, t, 0.13);
    this.level.gain.setTargetAtTime(
      j.driving ? 0.19 : j.trip === 'moving' ? 0.11 : outside ? Math.min(0.22, volume * 0.34) : 0,
      t,
      0.1,
    );
    this.motor.frequency.setTargetAtTime(
      j.driving ? 51 + 10 * j.pose.speed : j.trip === 'moving' ? 72 : 49 + Math.min(volume * 31, 46),
      t,
      0.1,
    );
    if (j.trip === 'opening' && this.previous !== j.trip) {
      for (const [freq, delay] of [
        [986, 0.01],
        [740, 0.25],
      ]) {
        const osc = c.createOscillator(),
          gain = c.createGain();
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, t + delay);
        gain.gain.linearRampToValueAtTime(0.21, t + delay + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 1.1);
        osc.connect(gain).connect(this.output);
        osc.start(t + delay);
        osc.stop(t + delay + 1.2);
      }
    }
    this.previous = j.trip;
  }
  mute(muted: boolean) {
    this.output.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.06);
  }
  close() {
    void this.ctx.close();
  }
}
