import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { runnerImport } from 'vite';
import { launch, url } from './chrome.mjs';
import { verifyDoors } from './v007-doors.mjs';

// Use the actual browser decoder and the local inference service. Deliberately
// keep the supplied, unrelated drawing separate from the camera survey.
const flat2 = process.argv.includes('--flat2');
const sample = 'samples/v007/' + (flat2 ? 'flat2/' : '');
const output = process.env.ROAM_SHOTS ?? '.cache/v007/flat-test';
const drawing = process.env.ROAM_PLAN;
const matched = !drawing;
if (flat2 && !matched) throw new Error('Use the bundled survey with --flat2.');
const prefix = flat2 ? 'flat2' : matched ? 'flat' : 'drawing';
// Each clip is a four-frame-per-second excerpt. The selected source
// frame determines the pin, even when sharpness reorders the previews.
const rooms = flat2
  ? [
      { clip: 'living', label: 'Living area', wanted: 2.55, first: 2230, north: 90 },
      { clip: 'kitchen', label: 'Kitchen', wanted: 2.2, first: 2280, north: 270 },
    ]
  : [
      { clip: 'kitchen', label: 'Kitchen', wanted: 1.75, first: 524, north: 0 },
      { clip: 'living', label: 'Living room', wanted: 1.7, first: 1275, north: 0 },
    ];
const save = process.env.ROAM_TEST_UPLOAD === '1';
const positions = matched ? JSON.parse(await readFile(sample + 'positions.json', 'utf8')) : {};

// Check both routes with the saved collision footprints. Opening the plan
// and jumping to the other room in Chrome would miss a blocked doorway.
async function walkBothWays(home) {
  const {
    module: { Journey },
  } = await runnerImport('./lib/v005/journey.ts');
  const j = new Journey(home);
  j.mode = 'room';
  j.switchRoom(0);
  for (const destination of [1, 0]) {
    const door = j.portals.find((d) => d.to === destination);
    assert.ok(door, 'missing connecting door');
    const x = door.x - 0.42 * Math.sin(door.yaw);
    const z = door.z + 0.42 * Math.cos(door.yaw);
    assert.ok(j.nav.goTo(x, z), 'no route to door');
    for (let tick = 0; tick < 1000 && j.nav.route.length; tick++) j.advance();
    assert.ok(Math.hypot(j.nav.pose.x - x, j.nav.pose.z - z) < 0.08, 'blocked approach');
    j.input.turn = door.yaw - j.nav.pose.yaw;
    const from = j.roomIndex;
    j.input.keys.add('KeyW');
    j.advance();
    assert.equal(j.roomIndex, from, 'switched before reaching the sill');
    for (let tick = 0; tick < 90 && j.roomIndex === from; tick++) j.advance();
    assert.equal(j.roomIndex, destination, 'could not walk through the opening');
    assert.ok(j.input.keys.has('KeyW'), 'lost movement input at the sill');
    for (let tick = 0; tick < 18; tick++) j.advance();
    j.input.keys.delete('KeyW');
    assert.equal(j.roomIndex, destination, 'bounced into the previous room');
    const entry = j.portals.find((d) => d.to === from);
    assert.ok(Math.hypot(j.nav.pose.x - entry.x, j.nav.pose.z - entry.z) > 0.32, 'stuck in doorway');
    assert.ok(j.nav.isFree(j.nav.pose.x, j.nav.pose.z));
  }
}
await mkdir(output, { recursive: true });
const report = {
  name: flat2 ? 'Insta360 X4 · Flat 2' : matched ? 'Insta360 X4 · Flat 1' : 'Insta360 X4 · Drawing test',
  rooms: [],
};
const browser = await launch();
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [],
    posts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (/GL_INVALID|shader error|context lost|framebuffer incomplete/i.test(m.text()))
      errors.push(m.text().slice(0, 320));
  });
  p.on('request', (r) => {
    if (r.method() === 'POST') posts.push(new URL(r.url()).pathname);
  });
  await p.addInitScript(() => localStorage.setItem('roam.graphics', 'High'));
  const tap = (name) => p.getByRole('button', { name, exact: true }).click();
  const input = (name) => p.getByLabel(name, { exact: true });
  const pose = () => p.locator('main').evaluate((m) => [+m.dataset.roomX, +m.dataset.roomZ]);
  const main = (selector) => p.locator('main' + selector).waitFor({ timeout: 75000 });
  const shot = async (name, wait = 450) => {
    await p.waitForTimeout(wait);
    await p.screenshot({ path: output + '/' + prefix + '-' + name + '.jpg', quality: 95 });
  };
  const posted = async (endpoint, action) => {
    const response = p.waitForResponse(
      (r) => r.url().endsWith('/v007/' + endpoint) && r.request().method() === 'POST',
      { timeout: 180000 },
    );
    const [res] = await Promise.all([response, action()]);
    if (!res.ok()) throw Error(endpoint + ' ' + res.status() + ': ' + (await res.text()).slice(0, 300));
    const data = await res.json();
    return data;
  };
  const choose = async ({ clip, label, wanted, first, north }) => {
    for (let d = 0; d < north; d += 90) await tap('Room orientation · ' + d + '°');
    await input('Room name').fill(label);
    const count = posts.length;
    await input('360° video').setInputFiles(sample + clip + '.mp4');
    await p.locator('.frames7 button').first().waitFor();
    const times = await p
      .locator('.frames7 button')
      .evaluateAll((bs) => bs.map((b) => Number(b.dataset.time)));
    assert.ok(times.length > 1 && times.length <= 6);
    assert.equal(posts.length, count, 'video must stay in the browser');
    console.log(clip, 'frame options', times);
    const index = times.map((t, i) => ({ i, d: Math.abs(t - wanted) })).sort((a, b) => a.d - b.d)[0].i;
    const time = times[index];
    await p.locator('.frames7 button').nth(index).scrollIntoViewIfNeeded();
    await shot(clip + '-frames');
    const frame = first + Math.floor(time * 4);
    if (matched) {
      const [x, y] = positions[frame];
      const paper = await p.locator('.paper7').boundingBox();
      const dot = p.locator('.pindot7[aria-pressed="true"]');
      const box = await dot.boundingBox();
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await p.mouse.down();
      await p.mouse.move(paper.x + x * paper.width, paper.y + y * paper.height, { steps: 7 });
      await p.mouse.up();
      assert.equal(
        await p.locator('.frames7 button').count(),
        times.length,
        'dragging current pin cleared frame picker',
      );
    }
    if (!save) return;
    const plan = await posted('captures', () => tap('Use frame ' + (index + 1)));
    assert.ok(plan.panorama && plan.objects.length > 0);
    await p.locator('.photo7 img').waitFor();
    await p.locator('fieldset:not([disabled])').waitFor();
    const record = {
      clip,
      north,
      time,
      frame,
      labels: plan.objects.map((o) => o.label),
      windows: plan.windows.length,
      capture: plan.id,
    };
    console.log(record);
    report.rooms.push(record);
  };
  await p.goto(url + '/v007');
  await main('[data-ready=true]');
  await tap('Add home');
  // Give the second apartment a different street outlook on new installs.
  // Preserve the original test's location and deep link in existing libraries.
  const library = flat2 && save ? await (await p.request.get(url + '/service/v007/homes')).json() : [];
  const previous = library.find((h) => h.title === report.name && h.buildingId === 'b98359');
  const commonwealth = flat2 && !previous;
  const address = commonwealth ? '631 Commonwealth Ave' : '28 Exeter St';
  await input('Search street addresses').fill(address);
  await p.locator('.atlas7 .stopRow5').getByText(address, { exact: true }).first().click();
  await input('Home name').fill(report.name);
  if (commonwealth) await input('Floor').fill('7');
  // Illustrative full sheet widths, including margins. Neither source is dimensioned.
  await input('Plan width (m)').fill(flat2 ? '11' : matched ? '11.5' : '14');
  const plan = await posted('drawings', () =>
    input('Upload floor plan').setInputFiles(drawing || sample + (flat2 ? 'flat2.png' : 'flat1.png')),
  );
  console.log('Detected areas', plan.areas.length);
  await p.getByAltText('Floor plan').waitFor();
  await p.locator('.area7.current').waitFor();
  assert.equal(plan.areas.length, flat2 ? 2 : matched ? 3 : 5);
  report.candidates = plan.areas.length;
  await shot('areas');
  if (matched) {
    assert.equal(await p.locator('.area7.current').getAttribute('aria-label'), 'Detected area 1');
    await choose(rooms[0]);
    await tap('Add room');
    assert.equal(await p.locator('.area7.current').getAttribute('aria-label'), 'Detected area 2');
    await choose(rooms[1]);
  } else {
    await tap('Detected area 2');
    await tap('Detected area 1');
    await choose(rooms[1]);
  }
  if (save) {
    await shot('import');
    const home = await posted('homes', () => tap('Save home to map'));
    assert.equal(home.layout.rooms.length, matched ? 2 : 1);
    assert.equal(home.layout.areas.length, plan.areas.length);
    for (const [i, r] of home.layout.rooms.entries()) {
      const area = plan.areas[i];
      assert.deepEqual(r.bounds, area.bounds);
      assert.equal(report.rooms[i].capture, r.plan.id);
      assert.equal(report.rooms[i].north, r.north);
      assert.equal(r.parent, i === 0 ? null : 0);
      const [[x, z], , [u, v]] = r.plan.boundary;
      const dims = [u - x, v - z].map((d) => Number(d.toFixed(2)));
      report.rooms[i].size = dims;
      report.rooms[i].pin = [r.x, r.y];
      if (matched) {
        const [x, y] = positions[report.rooms[i].frame];
        assert.ok(Math.hypot(x - r.x, y - r.y) < 0.002, 'camera pin moved');
      }
    }
    if (matched) await walkBothWays(home);
    report.url = url + '/v007?tour=' + home.id;
    await main('[data-home="' + home.id + '"]');
    await p.goto(report.url);
    await main('[data-home="' + home.id + '"][data-mode=room][data-ready=true]');
    await p.keyboard.press('p');
    await p.getByRole('button', { name: 'Close floor plan' }).waitFor();
    await shot('plan');
    await tap('Close floor plan');
    for (const [i, r] of report.rooms.entries()) {
      if (i) {
        await tap('Floor plan');
        await tap('Pin 2 ' + rooms[1].label);
        await main('[data-room="1"]');
      }
      await shot(r.clip + '-3d', 1300);
      await tap('360° photo');
      await main('[data-mode=photo]');
      if (!flat2 && r.clip === 'living') {
        // Face the sofa to the right of the masked camera operator.
        await p.mouse.move(980, 470);
        await p.mouse.down();
        await p.mouse.move(580, 330, { steps: 8 });
        await p.mouse.up();
      }
      await shot(r.clip + '-360', 1000);
      await tap('3D room');
      await main('[data-mode=room]');
      const [x, z] = await pose();
      await p.keyboard.down('w');
      await p.waitForTimeout(450);
      await p.keyboard.up('w');
      await shot(r.clip + '-walk');
      const [u, v] = await pose();
      assert.ok(Math.hypot(x - u, z - v) > 0.1, 'could not move from spawn');
    }
    await p.goto(report.url);
    await main('[data-home="' + home.id + '"][data-mode=room][data-ready=true]');
    await p.waitForTimeout(1200);
    await verifyDoors(p, home, shot, flat2);
    console.log(report.url);
    await writeFile(output + '/' + prefix + '.json', JSON.stringify(report, null, 2) + '\n');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
