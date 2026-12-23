import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { DriveAudio },
} = await runnerImport('./lib/v004/sound.ts');

test('water entry plays once, mutes engine and tires, and restores them on dry land', () => {
  const gains = [],
    starts = [];
  function node() {
    const param = {
      setTargetAtTime(v) {
        this.value = v;
      },
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
    };
    return {
      gain: param,
      frequency: param,
      Q: param,
      connect: (next) => next,
      setPeriodicWave() {},
      start() {},
      stop() {},
    };
  }
  const original = globalThis.AudioContext;
  globalThis.AudioContext = class {
    currentTime = 0;
    sampleRate = 24000;
    createOscillator = node;
    createBiquadFilter = node;
    createPeriodicWave() {}
    createBuffer = (_, length) => ({ getChannelData: () => new Float32Array(length) });
    createBufferSource() {
      return {
        ...node(),
        start() {
          starts.push(this.buffer);
        },
      };
    }
    createGain() {
      const gain = node();
      gains.push(gain.gain);
      return gain;
    }
    async resume() {}
    async close() {}
  };
  const drive = new DriveAudio(true);
  try {
    const entry = { time: 0.04, speed: -6 };
    drive.update(-6, null, true, entry);
    assert.equal(starts.length, 0);
    assert.equal(drive.enable(), true);
    const [output, motor, tires] = gains;
    drive.update(-6, null, true);
    assert.ok(motor.value > 0 && tires.value > 0);
    drive.update(-6, null, true, entry);
    assert.equal(starts.length, 2);
    assert.equal(starts[1], starts[0], 'reuse the noise buffer');
    assert.ok(output.value > 0);
    assert.equal(motor.value, 0);
    assert.equal(tires.value, 0);
    drive.update(-3, null, false, entry);
    assert.equal(output.value, 0);
    drive.update(-3, null, true, entry);
    assert.equal(starts.length, 2, 'resuming must not replay the splash');
    drive.update(2, null, true);
    assert.ok(motor.value > 0 && tires.value > 0);
    drive.update(0, null, true, { time: 2, speed: 12 });
    assert.equal(starts.length, 2, 'no late impact when sound starts underwater');
    drive.update(12, null, true, { time: 0, speed: 12 });
    assert.equal(starts.length, 3);
  } finally {
    drive.dispose();
    if (original === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = original;
  }
});
