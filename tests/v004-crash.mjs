import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, url } from './chrome.mjs';

// Capture a manual impact from the starting intersection. Drive through
// the gap in the curbside row and hold W until we pass the struck car.
const browser = await launch();
const size = { width: 1440, height: 900 };
const dir = mkdtempSync(join(tmpdir(), 'roam-impact-'));
const output = join('screenshots', 'v004');
mkdirSync(output, { recursive: true });
const p = await browser.newPage({ viewport: size, recordVideo: { dir, size } });
const video = p.video();
const issues = [];
p.on('pageerror', (e) => issues.push(e.message));
p.on('console', (m) => {
  if (m.type() === 'error') issues.push(m.text());
});
const button = (name) => p.getByRole('button', { name, exact: true });
const state = () => p.locator('main').evaluate((e) => ({ ...e.dataset }));
const shot = (name) => p.screenshot({ path: join(output, name + '.jpg'), quality: 96 });
try {
  // Playwright records silent video. Capture the game's Web Audio output
  // in parallel, starting when the player enables sound.
  await p.addInitScript(() => {
    // Keep the audio clock running on headless machines without speakers.
    window.AudioContext = class extends AudioContext {
      constructor(options) {
        super({ ...options, sinkId: { type: 'none' } });
      }
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (...args) {
      const result = connect.apply(this, args);
      if (args[0] === this.context.destination && !window.finishRecording) {
        const stream = this.context.createMediaStreamDestination();
        connect.call(this, stream);
        const recorder = new MediaRecorder(stream.stream, { mimeType: 'audio/webm;codecs=opus' });
        const chunks = [];
        recorder.ondataavailable = (event) => chunks.push(event.data);
        window.finishRecording = () =>
          new Promise((resolve) => {
            recorder.onstop = async () => resolve([...new Uint8Array(await new Blob(chunks).arrayBuffer())]);
            recorder.stop();
          });
        recorder.start();
      }
      return result;
    };
  });
  const start = performance.now();
  await p.goto(url + '/v004');
  await p.locator('main[data-ready=true]').waitFor({ timeout: 60000 });
  await p.waitForTimeout(380);
  await p.keyboard.press('v');
  await button('Enable driving sounds').click();
  await button('Mute driving sounds').waitFor();
  const begin = (performance.now() - start) / 1000;
  await p.waitForTimeout(600);
  await p.keyboard.down('w');
  await p.waitForFunction(() => +document.querySelector('main').dataset.x < -39);
  await p.keyboard.down('a');
  // Snapshot the initial impact before a second contact can replace it.
  const impact = await p.waitForFunction(
    () => {
      const main = document.querySelector('main[data-impact=parked]');
      return main && { ...main.dataset };
    },
    undefined,
    { timeout: 5000 },
  );
  await p.keyboard.up('a');
  const hit = await impact.jsonValue();
  console.log('Contact at', hit.x, hit.z, 'speed', hit.impactSpeed, 'age', hit.impactAge);
  assert.ok(+hit.impactSpeed > 3);
  assert.equal(hit.stopped, 'false');
  await p.waitForFunction(() => +document.querySelector('main').dataset.impactAge >= 0.16);
  await shot('impact');
  const continueWest = (metres) =>
    p.waitForFunction((x) => +document.querySelector('main').dataset.x < x, +hit.x - metres, {
      timeout: 6000,
    });
  await continueWest(7);
  await shot('recovery');
  await continueWest(30);
  const after = await state();
  console.log(
    'Impact',
    hit.impactSpeed,
    'm/s. Forward speed after contact',
    hit.speed,
    'm/s. Continued west',
    (+hit.x - after.x).toFixed(1),
    'm at',
    after.speed,
    'm/s.',
  );
  assert.ok(+hit.speed > 0, 'Impact arrested forward motion');
  assert.ok(+after.speed > 6 && after.auto === 'false', 'Expected manual acceleration past the car');
  await p.keyboard.up('w');
  await p.keyboard.down('Space');
  await p.waitForSelector('main[data-speed="0.0"]');
  await p.keyboard.up('Space');
  const samples = await p.evaluate(() => window.finishRecording());
  await button('Mute driving sounds').click();
  await p.waitForTimeout(550);
  console.log('Recorded audio bytes', samples.length);
  const audio = join(dir, 'drive.webm');
  writeFileSync(audio, Buffer.from(samples));
  await p.close();
  assert.deepEqual(issues, []);
  const pcm = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    audio,
    '-ac',
    '1',
    '-ar',
    '8000',
    '-f',
    's16le',
    '-',
  ]);
  let peak = 0;
  for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
  assert.ok(peak > 0.12 * 32768, 'Expected a crash louder than the engine');
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-ss',
    String(begin),
    '-i',
    await video.path(),
    '-i',
    audio,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-pix_fmt',
    'yuv420p',
    '-codec:v',
    'libx264',
    '-crf',
    '18',
    '-movflags',
    '+faststart',
    join(output, 'impact.mp4'),
  ]);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
