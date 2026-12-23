import type { Journey } from '../v005/journey';
import { atmosphere } from '../v006/atmosphere';
import { roadNoise } from './vehicle';

// Loopable filtered noise beds, with spatially panned passing traffic.
// A user gesture owns the entire context, including footsteps and elevator cues.
export class CityAudio {
  private ctx?: AudioContext;
  private tick?: (j: Journey, paused: boolean) => void;
  dispose() {
    this.ctx?.close();
    this.ctx = undefined;
    this.tick = undefined;
  }
  update(j: Journey, paused: boolean) {
    this.tick?.(j, paused);
  }
  enable() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    ctx.resume();
    const main = ctx.createGain();
    main.gain.value = 0;
    main.connect(ctx.destination);
    const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const bed = (hz: number, type: BiquadFilterType = 'lowpass', q = 1) => {
      const n = ctx.createBufferSource(),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain(),
        p = ctx.createStereoPanner();
      n.loop = true;
      n.buffer = noise;
      f.type = type;
      f.Q.value = q;
      f.frequency.value = hz;
      g.gain.value = 0;
      n.connect(f).connect(g).connect(p).connect(main);
      n.start(0, Math.random() * 3);
      return (v: number, x = 0, tone?: number) => {
        if (tone !== undefined) f.frequency.setTargetAtTime(tone, ctx.currentTime, 0.045);
        g.gain.setTargetAtTime(v, ctx.currentTime, 0.12);
        p.pan.setTargetAtTime(x, ctx.currentTime, 0.12);
      };
    };
    const rain = bed(4200, 'bandpass'),
      surf = bed(640),
      wind = bed(195),
      road = bed(510, 'bandpass'),
      scrub = bed(1320, 'bandpass', 23),
      lift = bed(104);
    const sound = (hz: number, vol: number, seconds: number, to = hz, delay = 0) => {
      const osc = ctx.createOscillator(),
        gain = ctx.createGain(),
        t = ctx.currentTime + delay;
      osc.frequency.setValueAtTime(hz, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
      gain.gain.setValueAtTime(0.00001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.013);
      gain.gain.exponentialRampToValueAtTime(0.00001, t + seconds);
      osc.connect(gain).connect(main);
      osc.start(t);
      osc.stop(t + seconds + 0.01);
    };
    let next = 0,
      chirp = 0,
      ride = false,
      horn = 0;
    this.tick = (j, paused) => {
      const t = ctx.currentTime;
      main.gain.setTargetAtTime(paused ? 0 : j.inside ? 0.19 : j.driving ? 0.67 : 1, t, 0.1);
      if (paused) return;
      const [x, z] = j.pos;
      rain(atmosphere.rain.value * 0.087);
      const coast = /Harbor|Point|Bay|Library|Bridge|Channel|Ocean/i.test(j.street);
      surf(coast ? 0.085 + 0.042 * Math.sin(t * 1.5) : 0);
      wind(0.062 + 0.023 * Math.sin(t * 0.66) + j.roadSpeed * 0.003);
      // A narrow resonance above DriveAudio's tread noise follows the
      // faster-moving, loaded outside tire. Reuse one filter for the ride.
      const slip = j.driving && !roadNoise.rough ? roadNoise.slip : 0;
      scrub(
        0.42 * slip * slip,
        -0.46 * Math.tanh(j.lateralAcceleration / 6),
        1030 + 14 * j.roadSpeed + 140 * slip + 22 * Math.sin(t * 33),
      );
      const cab = j.manualVisit;
      const running = !!cab && cab.ride.height > 0 && cab.ride.height < cab.height;
      lift(running ? 0.29 : 0);
      if (ride && cab && !running) {
        sound(782, 0.043, 0.55);
        sound(1175, 0.026, 0.63, 1175, 0.09);
      }
      ride = running;
      let near = 42,
        pan = 0,
        speed = 0;
      for (const c of j.traffic.cars) {
        const d = Math.hypot(c.x - x, c.z - z);
        if (d >= near) continue;
        near = d;
        pan = ((c.x - x) * Math.cos(j.yaw) + (c.z - z) * Math.sin(j.yaw)) / (d + 0.1);
        speed = Math.abs(c.speed);
      }
      road(0.015 + 0.38 * (1 - near / 42) ** 3 * Math.min(speed / 9 + 0.12, 1), pan);
      if (near < 6 && speed < 0.3 && j.driving && t > horn) {
        sound(392, 0.025, 0.26);
        sound(490, 0.018, 0.25);
        horn = t + 19;
      }
      if (t > chirp && atmosphere.night.value < 0.5 && !j.driving && !j.inside && !j.visit) {
        sound(1880, 0.009, 0.2, 2790);
        sound(2820, 0.007, 0.19, 1880, 0.23);
        chirp = t + 8 + Math.random() * 24;
      }
      const moving = j.inside
        ? (j.nav?.pose.speed ?? 0) > 0.15
        : j.path.length > 0 ||
          j.input.stick.some((v) => Math.abs(v) > 0.1) ||
          ['KeyA', 'KeyS', 'KeyW', 'KeyD'].some((k) => j.input.keys.has(k));
      if ((j.mode === 'walk' || j.mode === 'room' || !!cab) && moving && t >= next) {
        sound(j.inside || cab ? 215 : j.offRoad ? 105 : 154, j.inside ? 0.19 : 0.047, 0.13, 53);
        next = t + (j.walkingFast ? 0.27 : 0.47);
      }
    };
  }
}
