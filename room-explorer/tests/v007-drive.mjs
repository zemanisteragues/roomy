import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const browser = await launch();
const errors = [];
try {
  for (const mobile of [false, true]) {
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const p = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile });
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error' && /GL_INVALID|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    p.setDefaultTimeout(16000);
    const key = (k) => p.keyboard.press(k);
    const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' });
    const snap = async (name) => {
      await p.waitForTimeout(480);
      await p.screenshot({ path: folder + '/' + name + '.jpg', quality: 93 });
    };
    await p.goto(url + '/v007');
    await p.locator('main[data-ready=true]').waitFor({ timeout: 60000 });
    if (!mobile) {
      await key('m');
      await button('Places').click();
      await p.locator('.stopRow5').filter({ hasText: 'Harbor bench' }).click();
      await button('Sit on bench').click();
      await button('Stand up').waitFor();
      await p.locator('main[data-x="434.62"]').waitFor();
      await snap('bench');
      await button('Stand up').click();
      await p.locator('main[data-x="436.20"]').waitFor();
      await button('Sit on bench').click();
      await button('Stand up').waitFor();
      await p.keyboard.down('w');
      await button('Stand up').waitFor({ state: 'hidden' });
      await p.keyboard.up('w');
      await key('r');
    }
    if (mobile) await button('Garage').click();
    else await key('b');
    const dialog = p.getByRole('dialog', { name: 'Garage' });
    await dialog.waitFor();
    await button(/Summit/).click();
    await button('Atlantic').click();
    if (!mobile) await snap('garage');
    if (mobile) {
      await dialog.getByRole('combobox').selectOption({ label: 'Cockpit' });
      await dialog.getByRole('checkbox').uncheck();
    }
    await button('Apply changes').click();
    if (mobile) await button('Drive').click();
    else await key('v');
    await p.locator('main[data-mode=drive] [data-car=suv]').waitFor();
    const choice = JSON.parse(await p.evaluate(() => localStorage.getItem('roam.garage7')));
    assert.equal(choice.paint, 'Atlantic');
    assert.equal(choice.vehicle, 'suv');
    assert.equal(choice.mirrors, !mobile);
    if (mobile) {
      await p.locator('[data-camera="Cockpit"]').waitFor();
      await snap('mobile-cockpit');
      await button(/Change driving camera/).click();
      await p.locator('[data-camera="Hood"]').waitFor();
    } else {
      await key('c');
      await p.locator('[data-camera="Close chase"]').waitFor();
      await key('3');
      await p.locator('[data-camera="Cockpit"]').waitFor();
      await key('h');
      await p.keyboard.down('w');
      await p.waitForFunction(() => Number(document.querySelector('main').dataset.speed) > 4);
      await snap('cockpit');
      await p.keyboard.up('w');
      await key('h');
      await key('4');
      await p.locator('[data-camera="Hood"]').waitFor();
      await key('5');
      await p.locator('[data-camera="Cinematic"]').waitFor();
      await snap('cinematic');
      await key('1');
      await p.locator('[data-camera="Chase"]').waitFor();
    }
    await button('Park').click();
    await p.locator('main[data-mode=walk]').waitFor();
    assert.deepEqual(errors, []);
    console.log('v007 driving passed on', mobile ? 'mobile' : 'desktop');
    await p.close();
  }
} finally {
  await browser.close();
}
