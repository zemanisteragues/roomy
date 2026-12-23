import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

const shots = process.env.ROAM_SHOTS ?? 'screenshots/v008';
await mkdir(shots, { recursive: true });
const browser = await launch();
const errors = [];
const logs = [];
const viewport = { width: 1440, height: 900 };

function inspect(blockGPU) {
  if (blockGPU) Object.defineProperty(navigator, 'gpu', { value: undefined });
  const hooks = (window.__THREE_DEVTOOLS__ = new EventTarget());
  hooks.addEventListener('observe', ({ detail: gl }) => {
    if (!gl.isWebGLRenderer) return;
    const draw = gl.render;
    gl.render = function (scene, camera, ...args) {
      const result = draw.call(this, scene, camera, ...args);
      const target = gl.getRenderTarget();
      if (scene.isScene && scene.fog && target?.depthTexture) {
        window.frame8 = {
          width: target.width,
          height: target.height,
          samples: target.samples,
          msaa: gl.capabilities.maxSamples,
        };
        if (!window.sh8 && document.querySelector('main')?.dataset.mode === 'room') {
          scene.traverseVisible((obj) => {
            if (obj.isLightProbe && obj.intensity > 0) window.sh8 = obj.sh.toArray();
          });
        }
      }
      if (window.sampleFacade && !target && scene.material?.defines?.ROAM8) {
        window.sampleFacade(gl.getContext());
        delete window.sampleFacade;
      }
      return result;
    };
  });
}

// At this viewport Low reuses a depth texel for some pairs of display
// columns. Check that those pairs do not form dark lines on Beacon Hill.
async function checkFacade(p) {
  await p.evaluate(() => {
    window.sampleFacade = (gl) => {
      const x0 = 1100,
        w = 334,
        h = 210;
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(x0, gl.drawingBufferHeight - 360, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const columns = new Float64Array(w);
      for (let i = 0; i < pixels.length; i += 4) {
        columns[(i / 4) % w] += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / (3 * h);
      }
      const source = (x) => Math.floor(((x0 + x + 0.5) * window.frame8.width) / gl.drawingBufferWidth);
      const pair = (x) => (columns[x] + columns[x + 1]) / 2;
      let sum = 0,
        pairs = 0;
      for (let x = 2; x < w - 3; x += 2) {
        if (source(x) !== source(x + 1)) continue;
        sum += (pair(x - 2) + pair(x + 2)) / 2 - pair(x);
        pairs++;
      }
      window.facade8 = { contrast: sum / pairs, pairs, brightest: Math.max(...columns) };
    };
  });
  const sample = await p.waitForFunction(() => window.facade8);
  const { contrast, pairs, brightest } = await sample.jsonValue();
  assert.ok(brightest > 20, 'facade readback was blank');
  assert.ok(pairs > 10, 'expected scaled depth samples');
  assert.ok(Math.abs(contrast) < 4, 'repeated depth samples caused striping: ' + contrast);
  logs.push({ contrast, pairs });
}

async function page(fallback = false, mobile = false) {
  const p = await browser.newPage(
    mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport },
  );
  p.setDefaultTimeout(16000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (msg) => {
    if (
      /GL_INVALID|shader error|context lost|framebuffer incomplete|failed to compile|error while parsing WGSL/i.test(
        msg.text(),
      )
    ) {
      console.error(msg.text().slice(0, 950));
      errors.push(msg.text().slice(0, 300));
    }
  });
  await p.addInitScript(inspect, fallback);
  if (fallback) await p.route('**/v008/terrain.wasm', (r) => r.fulfill({ status: 503, body: 'offline' }));
  return p;
}
async function open(p, path = '') {
  await p.goto(url + '/v008' + path);
  await p.locator('main[data-version=v008][data-ready=true]').waitFor({ timeout: 85000 });
}
async function shot(p, name) {
  await p.waitForTimeout(950);
  const data = await p.screenshot({ path: shots + '/' + name + '.jpg', quality: 94 });
  assert.ok(data.length > 17000, 'empty view ' + name);
  console.log(name, data.length);
}
async function probe(p) {
  await p.locator('main[data-mode=room]:is([data-lighting=webgpu],[data-lighting=cpu])').waitFor();
  await p.waitForFunction(() => window.sh8?.length === 27);
  const lighting = await p.locator('main').getAttribute('data-lighting');
  const coefficients = await p.evaluate(() => window.sh8);
  assert.ok(coefficients.every(Number.isFinite) && coefficients[0] > 0.04);
  logs.push({ lighting, first: coefficients.slice(0, 3) });
  return { lighting, coefficients };
}

try {
  const p = await page();
  await p.setViewportSize({ width: 1437, height: 805 });
  const key = (k) => p.keyboard.press(k);
  const main = p.locator('main');
  const dialog = p.getByRole('dialog', { name: 'Graphics quality' });
  const control = (name) => dialog.getByRole('button', { name, exact: true });
  await open(p);
  assert.equal(await main.getAttribute('data-terrain'), 'wasm-simd');
  await p.waitForFunction(() => window.frame8?.width === innerWidth);
  assert.equal(await p.evaluate(() => window.frame8.samples), 0);
  await key('q');
  await control('Low').click();
  await p.waitForFunction(() => window.frame8.width < innerWidth);
  await checkFacade(p);
  await p.setViewportSize(viewport);
  await control('High').click();
  await p.waitForFunction(() => window.frame8.width > innerWidth);
  const high = await p.evaluate(() => window.frame8);
  if (high.msaa >= 4) assert.equal(high.samples, 4);
  await control('120 FPS').click();
  await dialog.getByRole('checkbox').check();
  await control('Done').click();
  await p.locator('main[data-target="120"][data-quality=High] .timing8').waitFor();
  await p.waitForFunction(() => Number(document.querySelector('main').dataset.fps) > 0);
  await shot(p, 'telemetry');
  for (const width of [320, 390, 768, 1366, 1440]) {
    await p.setViewportSize({ width, height: viewport.height });
    const [nav, label, timing] = await Promise.all(
      ['.hud4 header nav', '.hudLocation', '.timing8'].map((selector) => p.locator(selector).boundingBox()),
    );
    assert.ok(nav.x + nav.width <= width, 'toolbar clipped at ' + width);
    assert.ok(label.y >= nav.y + nav.height, 'street covered by toolbar at ' + width);
    assert.ok(
      timing.y >= label.y + label.height || timing.x + timing.width <= label.x,
      'street covered by FPS at ' + width,
    );
  }
  await p.setViewportSize(viewport);
  await key('q');
  await control('60 FPS').click();
  await dialog.getByRole('checkbox').uncheck();
  await control('Done').click();
  await key('v');
  await p.locator('main[data-mode=drive]').waitFor();
  await p.keyboard.down('w');
  await p.waitForFunction(() => Number(document.querySelector('main').dataset.speed) > 4);
  await p.keyboard.up('w');
  await shot(p, 'drive');
  await key('t');
  const weather = p.getByRole('dialog', { name: 'Time and weather' });
  for (const name of ['Night', 'Rain', 'Done'])
    await weather.getByRole('button', { name, exact: true }).click();
  await p.waitForTimeout(1600);
  await shot(p, 'rain');
  await key('t');
  for (const name of ['Reset', 'Done']) await weather.getByRole('button', { name, exact: true }).click();
  await open(p, '?tour=demo-daylight');
  const gpu = await probe(p);
  if (await p.evaluate(async () => !!(await navigator.gpu?.requestAdapter())))
    assert.equal(gpu.lighting, 'webgpu');
  assert.equal(await main.getAttribute('data-quality'), 'High');
  await shot(p, 'apartment');
  await key('q');
  await dialog.getByText('WebAssembly SIMD').waitFor();
  await shot(p, 'graphics');
  await control('Done').click();
  await p.mouse.click(720, 450);
  await p.locator('main[data-locked=true]').waitFor();
  await key('Escape');
  await p.getByRole('button', { name: 'Use cursor' }).click();
  await key('p');
  await p.getByRole('button', { name: 'Pin 2 Sunroom' }).click();
  await p.locator('main[data-room="1"][data-lighting=none]').waitFor();
  await shot(p, 'sunroom');
  await p.close();
  const fallback = await page(true);
  await open(fallback, '?tour=demo-daylight');
  assert.equal(await fallback.locator('main').getAttribute('data-terrain'), 'js');
  assert.equal(await fallback.locator('main').getAttribute('data-quality'), 'Medium');
  const cpu = await probe(fallback);
  assert.equal(cpu.lighting, 'cpu');
  for (let i = 0; i < 27; i++)
    assert.ok(Math.abs(cpu.coefficients[i] - gpu.coefficients[i]) < 0.002, 'Light coefficient ' + i);
  await fallback.close();
  const phone = await page(false, true);
  await open(phone);
  await phone.getByRole('button', { name: 'Graphics', exact: true }).click();
  const mobileDialog = phone.getByRole('dialog', { name: 'Graphics quality' });
  await mobileDialog.getByRole('button', { name: 'High', exact: true }).click();
  await shot(phone, 'mobile-graphics');
  await mobileDialog.getByRole('button', { name: 'Done' }).click();
  assert.equal(await phone.locator('main').getAttribute('data-quality'), 'High');
  await phone.close();
  assert.deepEqual(errors, []);
} finally {
  console.log(logs, errors);
  await browser.close();
}
