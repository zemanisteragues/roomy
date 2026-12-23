// Sample once per outdoor draw. Intervals include all work between frames.
// Avoid recording video during this test. Results depend on the device and
// display refresh rate.
import assert from 'node:assert/strict';
import { launch, url } from './chrome.mjs';

function sampleFrames(conditions) {
  const { quality, ...sky } = conditions;
  if (quality) localStorage.setItem('roam.graphics', quality);
  localStorage.setItem('roam.sky', JSON.stringify(sky));
  const hooks = (window.__THREE_DEVTOOLS__ = new EventTarget());
  window.framesDrawn = [];
  hooks.addEventListener('observe', ({ detail: renderer }) => {
    if (!renderer.isWebGLRenderer) return;
    const draw = renderer.render;
    let previous = 0;
    renderer.render = function (scene, camera, ...args) {
      const start = performance.now();
      const result = draw.call(this, scene, camera, ...args);
      // Reflections and mirrors draw extra views between displayed frames.
      const target = this.getRenderTarget();
      if (scene.isScene && scene.fog && camera.isPerspectiveCamera && target?.depthTexture) {
        window.framesDrawn.push({
          ms: start - previous,
          x: camera.position.x,
          width: target.width,
        });
        previous = start;
      }
      return result;
    };
  });
}

const version = process.argv.includes('--v008') ? 'v008' : process.argv.includes('--v007') ? 'v007' : 'v006';
const quality = version !== 'v006' ? process.env.ROAM_QUALITY || 'Medium' : undefined;
if (quality) assert.ok(['Low', 'Medium', 'High'].includes(quality));
const browser = await launch();
try {
  for (const conditions of [
    { hour: 15, weather: 'clear' },
    { hour: 22, weather: 'rain' },
  ]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (/GL_INVALID|shader error|context lost|framebuffer incomplete/i.test(m.text()))
        errors.push(m.text().slice(0, 340));
    });
    await page.addInitScript(sampleFrames, { ...conditions, quality });
    await page.goto(url + '/' + version);
    await page
      .locator(`main[data-ready=true][data-weather=${conditions.weather}]`)
      .waitFor({ timeout: 60000 });
    if (quality) assert.equal(await page.locator('main').getAttribute('data-quality'), quality);
    if (version === 'v008') assert.equal(await page.locator('main').getAttribute('data-version'), version);
    await page.waitForTimeout(850);
    await page.keyboard.press('v');
    await page.waitForTimeout(1000);
    await page.evaluate(() => (window.framesDrawn.length = 0));
    await page.keyboard.down('w');
    await page.waitForTimeout(18000);
    await page.keyboard.up('w');
    const frames = await page.evaluate(() => window.framesDrawn.slice(10));
    await page.close();
    assert.deepEqual(errors, []);
    assert.ok(
      frames.length > 0 && frames[0].x - frames.at(-1).x > 100,
      'The drive must cover at least 100 m',
    );
    const times = frames.map((f) => f.ms).sort((a, b) => a - b);
    const round = (n) => Number(n.toFixed(1));
    console.log({
      version,
      ...(quality && { quality }),
      ...conditions,
      frames: times.length,
      fps: round((times.length * 1000) / times.reduce((a, b) => a + b, 0)),
      medianMs: round(times[Math.floor(times.length * 0.5)]),
      p95Ms: round(times[Math.floor(times.length * 0.95)]),
      maxMs: round(times.at(-1)),
      over33ms: times.filter((ms) => ms >= 33).length,
      renderWidths: [...new Set(frames.map((f) => f.width))],
    });
  }
} finally {
  await browser.close();
}
