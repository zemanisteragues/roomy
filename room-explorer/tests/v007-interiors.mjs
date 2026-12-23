import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

const output = process.env.ROAM_SHOTS ?? 'screenshots/v007/interiors';
await mkdir(output, { recursive: true });
const browser = await launch();
try {
  const shots = new Map();
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (/GL_INVALID|shader error|context lost|framebuffer incomplete/i.test(m.text()))
      errors.push(m.text().slice(0, 270));
  });
  await p.addInitScript(() => localStorage.setItem('roam.graphics', 'High'));
  const wait = (selector) =>
    p.locator('main[data-mode=room][data-ready=true]' + selector).waitFor({ timeout: 65000 });
  const visit = async (id, names) => {
    await p.goto(url + '/v007?tour=' + id);
    await wait('[data-home="' + id + '"][data-room="0"]');
    for (const [index, name] of names.entries()) {
      if (index) {
        await p.keyboard.press('p');
        await p.locator('.floorList7 button').nth(index).click();
        await wait('[data-room="' + index + '"]');
      }
      await p.waitForTimeout(1650);
      if (id === 'demo-harbor' || name === 'sunroom')
        assert.equal(await p.getByRole('button', { name: '360° photo' }).count(), 0);
      const image = await p.screenshot({ path: output + '/' + name + '.jpg', quality: 94 });
      // Sample the scene itself, excluding the navigation and settings HUD.
      // JPEG sizes or exact bytes change even on duplicate rooms as traffic moves.
      const pixels = await p.evaluate(async (data) => {
        const img = new Image();
        img.src = 'data:image/jpeg;base64,' + data;
        await img.decode();
        const c = new OffscreenCanvas(36, 18).getContext('2d');
        c.imageSmoothingQuality = 'high';
        c.drawImage(img, 0, 90, 1440, 600, 0, 0, 36, 18);
        return Array.from(c.getImageData(0, 0, 36, 18).data).filter((_, i) => i % 4 !== 3);
      }, image.toString('base64'));
      assert.ok(Math.max(...pixels) - Math.min(...pixels) > 48, name + ' failed to render');
      for (const [other, prev] of shots) {
        const distance = pixels.reduce((sum, v, i) => sum + Math.abs(v - prev[i]), 0) / pixels.length;
        assert.ok(distance > 10, name + ' and ' + other + ' look too similar: ' + distance);
      }
      shots.set(name, pixels);
      console.log(name, image.length);
      assert.deepEqual(errors, []);
    }
  };
  const response = await p.request.get(url + '/service/v007/homes');
  assert.ok(response.ok());
  const homes = await response.json();
  for (const [flat, names] of [
    [1, ['flat-kitchen', 'flat-living']],
    [2, ['flat2-living', 'flat2-kitchen']],
  ]) {
    const home = homes.find((h) => h.title === 'Insta360 X4 · Flat ' + flat);
    if (home) await visit(home.id, names);
  }
  await visit('demo-harbor', ['harbor', 'harbor-bedroom']);
  await visit('demo-daylight', ['daylight', 'sunroom', 'gallery']);
  await visit('demo-loft', ['loft']);
  await visit('demo-villa', ['villa']);
  await visit('demo-studio', ['studio']);
} finally {
  await browser.close();
}
