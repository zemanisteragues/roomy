import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { launch, url } from './chrome.mjs';

const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const browser = await launch();
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on('console', (m) => {
    if (/GL_INVALID|shader error|context lost|framebuffer incomplete|failed to compile/i.test(m.text())) {
      errors.push(m.text().slice(0, 1500));
      console.error(m.text().slice(0, 1800));
    }
  });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(() => localStorage.setItem('roam.graphics', 'High'));
  const key = (k) => p.keyboard.press(k);
  const shot = async (name, ms = 1100) => {
    await p.waitForTimeout(ms);
    const frame = await p.screenshot({ path: folder + '/high-' + name + '.jpg', quality: 95 });
    assert.ok(frame.length > 40000);
    console.log(name, frame.length);
  };
  const stop = async (name) => {
    await key('m');
    await p
      .locator('.stopRow5')
      .filter({ has: p.getByText(name, { exact: true }) })
      .first()
      .click();
    await p.locator('main[data-mode=walk]').waitFor();
  };
  const weather = async (...opts) => {
    await key('t');
    const d = p.getByRole('dialog', { name: 'Time and weather' });
    for (const name of [...opts, 'Done']) await d.getByRole('button', { name, exact: true }).click();
  };
  await p.goto(url + '/v007');
  await p.locator('main[data-ready=true][data-quality=High]').waitFor({ timeout: 75000 });
  await key('h');
  await shot('beacon', 1800);
  await key('f');
  await p.locator('main[data-mode=room]').waitFor();
  await shot('suite', 1500);
  await p.keyboard.down('w');
  await p.waitForTimeout(570);
  await p.keyboard.up('w');
  await p.keyboard.down('d');
  await p.waitForTimeout(460);
  await p.keyboard.up('d');
  await shot('window', 530);
  await key('h');
  await p.getByRole('button', { name: 'Exit home' }).click();
  await p.getByRole('button', { name: 'Skip ride' }).click();
  await p.locator('main[data-mode=walk]').waitFor();
  await key('h');
  await stop('North End');
  await shot('north-end', 1600);
  await stop('Harbor bench');
  await shot('bench', 1700);
  await stop('HarborWalk');
  await shot('water', 1700);
  await stop('Boston Common');
  await shot('common', 1600);
  await stop('I-93 North');
  await key('v');
  await p.locator('main[data-mode=drive]').waitFor();
  await shot('harbor', 1900);
  await stop('Back Bay');
  await key('v');
  await p.locator('main[data-mode=drive]').waitFor();
  await shot('drive', 1900);
  await weather('Dusk');
  await shot('sunset', 1800);
  await weather('Night', 'Rain');
  await p.locator('main[data-weather=rain]').waitFor();
  await shot('night', 2200);
  await key('3');
  await shot('cockpit', 1100);
  await weather('Reset');
  await key('1');
  await p.locator('main[data-weather=clear]').waitFor();
  await shot('clear', 1700);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
