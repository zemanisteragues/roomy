import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const browser = await launch();
const errors = [];
try {
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    p.on('console', (m) => {
      if (m.type() === 'error' && /GL_INVALID|WebGL|shader|rendering component/.test(m.text()))
        errors.push(m.text().slice(0, 360));
    });
    const name = mobile ? 'mobile-' : '';
    const shot = async (file, delay = 650) => {
      await p.waitForTimeout(delay);
      await p.screenshot({ path: folder + '/' + name + file + '.jpg', quality: 92 });
      console.log(name + file);
    };
    const tap = async (label) => p.getByRole('button', { name: label, exact: true }).click();
    const key = (k) => p.keyboard.press(k);
    const map = async () => {
      await tap('Map and homes');
      await p.getByRole('dialog', { name: 'Boston homes' }).waitFor();
    };
    const ready = async () =>
      p.locator('main[data-version=v007][data-ready=true]').waitFor({ timeout: 75000 });
    const mode = async (m) => p.locator('main[data-mode=' + m + ']').waitFor();
    const stop = async (s) => {
      await map();
      await p.locator('.stopRow5').filter({ hasText: s }).first().click();
      await mode('walk');
    };
    p.setDefaultTimeout(14000);
    try {
      await p.goto(url + '/v007');
      await ready();
      await shot('boston', 1500);
      await map();
      await shot('map');
      assert.ok((await p.locator('.stopRow5').count()) >= 25);
      const cluster = p.locator('.homePin:not([data-count="1"])').first();
      const span = () =>
        p.locator('svg[aria-label="Map of Boston homes"]').evaluate((svg) => svg.viewBox.baseVal.width);
      const cityWidth = await span();
      await cluster.click();
      assert.ok((await span()) < cityWidth);
      await p.locator('.homeRow[aria-pressed=true]').waitFor();
      await tap('Show full map');
      await tap('Streets');
      await tap('Locate me');
      await shot('terrain');
      await tap('Saved');
      await tap('Save my location');
      await p.getByRole('button', { name: 'Remove my location' }).waitFor();
      await tap('Homes');
      await p.locator('button.homeRow').filter({ hasText: 'Daylight Suite' }).click();
      await shot('homes');
      await p.locator('.v4actions .jump5').click();
      await mode('room');
      await shot('apartment', 1100);
      await tap('360° photo');
      await mode('photo');
      await shot('panorama');
      await tap('3D room');
      await tap('Floor plan');
      await shot('floor-plan');
      await p.getByRole('button', { name: 'Pin 2 Sunroom' }).click();
      await p.locator('main[data-room="1"]').waitFor();
      await p.getByRole('button', { name: '360° photo' }).waitFor({ state: 'hidden' });
      await shot('sunroom');
      await p.locator('.switch7 button').last().click();
      await p.locator('main[data-room="2"]').waitFor();
      await tap('Exit home');
      await tap('Skip ride');
      await mode('walk');
      if (mobile) continue;
      await stop('Logan Airport');
      await shot('logan', 1500);
      await stop('North End');
      await shot('north-end', 1600);
      await stop('Castle Island');
      await shot('castle-island', 1500);
      await stop('Back Bay');
      await shot('intersection', 1700);
      await key('t');
      const settings = p.getByRole('dialog', { name: 'Time and weather' });
      for (const label of ['Night', 'Rain', 'Done'])
        await settings.getByRole('button', { name: label, exact: true }).click();
      await shot('rain', 1800);
      await key('t');
      for (const label of ['Reset', 'Done'])
        await settings.getByRole('button', { name: label, exact: true }).click();
      await map();
      await tap('Homes');
      await p.locator('.homeRow').filter({ hasText: 'Common Coffee' }).click();
      await p.locator('.v4actions .jump5').click();
      await mode('room');
      await shot('cafe', 900);
      await tap('Exit home');
      await mode('walk');
      if (!process.env.ROAM_TEST_UPLOAD) continue;
      // Use the included diagram as a PNG upload without touching any owner's data.
      const paper = await browser.newPage();
      await paper.setViewportSize({ width: 900, height: 560 });
      await paper.goto(url + '/v007/plan.svg');
      const buffer = await paper.screenshot();
      await paper.close();
      await tap('Add home');
      await p.getByLabel('Search street addresses').fill('28 Exeter');
      await p.locator('.atlas7 .stopRow5').first().click();
      await p.getByLabel('Home name', { exact: true }).fill('The Bay Residence');
      await p.getByLabel('Plan width (m)').fill('13.6');
      await p
        .getByLabel('Upload floor plan', { exact: true })
        .setInputFiles({ buffer, name: 'layout.png', mimeType: 'image/png' });
      await p.getByAltText('Floor plan').waitFor();
      const rect = await p.locator('.paper7').boundingBox();
      const locate = (a, b) => [rect.x + rect.width * a, rect.y + rect.height * b];
      async function trace(a, b, c, d) {
        await tap('Trace room');
        await p.mouse.move(...locate(a, b));
        await p.mouse.down();
        await p.mouse.move(...locate(c, d), { steps: 6 });
        await p.mouse.up();
        await tap('Finish outline');
      }
      const upload = async (id) => {
        const res = p.waitForResponse(
          (r) => r.url().endsWith('/v007/captures') && r.request().method() === 'POST',
          { timeout: 160000 },
        );
        await p.getByLabel('360° photo', { exact: true }).setInputFiles('samples/originals/' + id + '.jpg');
        const result = await res;
        assert.equal(result.status(), 200);
        await p.locator('.photo7 img').waitFor();
        await p.locator('fieldset:not([disabled])').waitFor();
      };
      await trace(0.06, 0.08, 0.59, 0.91);
      await upload('daylight');
      await tap('Add room');
      await p.getByLabel('Room name').fill('Sunroom');
      await trace(0.6, 0.08, 0.93, 0.56);
      await upload('villa');
      await shot('upload');
      const post = p.waitForResponse(
        (r) => r.url().endsWith('/v007/homes') && r.request().method() === 'POST',
      );
      await tap('Save home to map');
      const res = await post;
      assert.equal(res.status(), 200);
      const item = await res.json();
      assert.equal(item.layout.rooms.length, 2);
      assert.equal(item.layout.rooms[1].parent, 0);
      await p.locator('main[data-home="' + item.id + '"]').waitFor();
      await p.reload();
      await ready();
      await map();
      await tap('Homes');
      await p.locator('button.homeRow').filter({ hasText: 'The Bay Residence' }).first().click();
      await p.getByRole('button', { name: /Edit rooms/ }).click();
      await p.locator('.rooms7 button').last().click();
      await p.getByLabel('Room name').fill('Reading room');
      await tap('Update home');
      await p.locator('dialog.atlas7').waitFor({ state: 'hidden' });
      await key('f');
      await mode('room');
      await tap('Floor plan');
      await shot('uploaded-plan');
      await tap('Pin 2 Reading room');
      await p.locator('main[data-room="1"]').waitFor();
      await tap('360° photo');
      await mode('photo');
      assert.equal(await p.locator('main').getAttribute('data-home'), item.id);
      console.log('Reconstruction, calibration, save, reload, edit and revisit passed');
    } catch (err) {
      await shot('failure');
      console.error(
        await p
          .locator('body')
          .innerText()
          .catch(() => ''),
      );
      throw err;
    } finally {
      await p.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
