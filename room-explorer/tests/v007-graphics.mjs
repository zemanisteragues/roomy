import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

// Observe actual offscreen draws. A changed DOM label alone cannot verify a
// preset switch or detect a stale light atlas while the simulation is paused.
function inspectDraws() {
  const hooks = (window.__THREE_DEVTOOLS__ = new EventTarget());
  hooks.addEventListener('observe', ({ detail: gl }) => {
    if (!gl.isWebGLRenderer) return;
    const draw = gl.render;
    let sun, room;
    gl.render = function (scene, camera, ...rest) {
      const result = draw.call(this, scene, camera, ...rest);
      const buffer = this.getRenderTarget();
      if (buffer?.texture.name === 'Reflected block')
        window.reflectionDraws = (window.reflectionDraws || 0) + 1;
      if (buffer?.texture.name === 'Apartment outlook') {
        window.outlook = [camera.position.x, camera.position.z];
        const light = scene.children.find((o) => o.isDirectionalLight);
        window.outside = {
          width: buffer.width,
          shadow: light?.shadow.map?.width ?? 0,
          redraws: (window.outside?.redraws ?? 0) + 1,
          trees: !!scene.getObjectByName('Window street trees')?.children.length,
          street: !!scene.getObjectByName('Boston streets below the apartment')?.children.length,
          people: !!scene.getObjectByName('Boston street life')?.children.length,
        };
      }
      if (buffer?.texture.name === 'Rear view') window.mirrorWidth = buffer.width;
      if (scene.isScene && scene.fog && buffer?.depthTexture) {
        if (!sun) sun = scene.getObjectByName('Boston afternoon');
        if (!room && document.querySelector('main')?.dataset.mode === 'room')
          scene.traverseVisible((o) => {
            if (o.isDirectionalLight && o.castShadow) room = o;
          });
        window.frame7 = {
          width: buffer.width,
          samples: buffer.samples,
          shadow: sun?.shadow.map?.height,
          indoor: room?.shadow.map?.width,
        };
      }
      return result;
    };
  });
}

const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const browser = await launch();
try {
  for (const mobile of [false, true]) {
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const p = await browser.newPage({ viewport, hasTouch: mobile, isMobile: mobile });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (/GL_INVALID|shader error|context lost|framebuffer incomplete/i.test(m.text()))
        errors.push(m.text().slice(0, 600));
    });
    await p.addInitScript(inspectDraws);
    const button = (name) => p.getByRole('button', { name, exact: true });
    const dialog = p.getByRole('dialog', { name: 'Graphics quality' });
    const shot = async (name) => {
      await p.waitForTimeout(600);
      await p.screenshot({
        path: folder + '/' + (mobile ? 'mobile-' : '') + 'graphics-' + name + '.jpg',
        quality: 95,
      });
    };
    const ready = async (q) =>
      p.locator('main[data-ready=true][data-quality=' + q + ']').waitFor({ timeout: 75000 });
    const checkToolbar = async () => {
      const hidden = await p.evaluate(() =>
        [...document.querySelectorAll('header button,button.eye4')]
          .filter((b) => {
            const { left, top, width, height } = b.getBoundingClientRect();
            return (
              width &&
              (left < 0 ||
                left + width > innerWidth ||
                !b.contains(document.elementFromPoint(left + width / 2, top + height / 2)))
            );
          })
          .map((b) => b.getAttribute('aria-label')),
      );
      assert.deepEqual(hidden, []);
    };
    try {
      await p.goto(url + '/v007');
      await ready('Medium');
      await p.waitForTimeout(1300);
      await checkToolbar();
      const pose = () => p.locator('main').evaluate((m) => [m.dataset.x, m.dataset.z, m.dataset.mode]);
      const start = await pose();
      const frame = () => p.evaluate(() => window.frame7);
      const medium = await frame();
      assert.equal(medium.shadow, mobile ? 1280 : 2048);
      await button('Graphics').click();
      await dialog.waitFor();
      assert.equal(await button('Medium').getAttribute('aria-pressed'), 'true');
      const select = async (q, shadow) => {
        await button(q).click();
        await ready(q);
        await p.waitForFunction((s) => window.frame7?.shadow === s, shadow, { timeout: 7000 });
        assert.equal(await button(q).getAttribute('aria-pressed'), 'true');
        assert.equal(await p.evaluate(() => localStorage.getItem('roam.graphics')), q);
        assert.deepEqual(await pose(), start);
        return frame();
      };
      const low = await select('Low', mobile ? 768 : 1024);
      assert.equal(low.samples, 0);
      assert.ok(low.width < viewport.width);
      await button('Done').click();
      if (!mobile) await shot('low');
      await p.keyboard.press('q');
      await select('Medium', medium.shadow);
      await button('Done').click();
      if (!mobile) await shot('medium');
      await button('Graphics').click();
      const high = await select('High', mobile ? 1792 : 3072);
      assert.ok(high.width > viewport.width);
      assert.equal(high.samples, medium.samples);
      await shot('menu');
      await p.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      if (!mobile) await shot('high');
      console.log(mobile ? 'phone' : 'desktop', { low, medium, high });
      await p.reload();
      await ready('High');
      if (mobile) {
        for (const width of [320, 360, 412, 430]) {
          await p.setViewportSize({ ...viewport, width });
          await p.waitForTimeout(220);
          await checkToolbar();
        }
      } else {
        await p.keyboard.press('v');
        await p.locator('main[data-mode=drive]').waitFor();
        await p.waitForFunction(() => window.reflectionDraws >= 2);
        await p.keyboard.press('3');
        await p.waitForFunction(() => window.mirrorWidth === 768);
        const reflections = await p.evaluate(() => window.reflectionDraws);
        await button('Graphics').click();
        await button('Low').click();
        await button('Done').click();
        await p.waitForFunction(() => window.mirrorWidth === 256);
        await p.locator('[data-camera="Cockpit"]').waitFor();
        assert.equal(await p.evaluate(() => window.reflectionDraws), reflections);
        await button('Graphics').click();
        await button('High').click();
        await button('Done').click();
        await p.waitForFunction(() => window.mirrorWidth === 768);
        await p.keyboard.press('f');
        await p.locator('main[data-mode=room]').waitFor();
        await p.waitForFunction(() => window.frame7?.indoor === 2048 && !!window.outlook);
        const outside = await p.evaluate(() => window.outside);
        assert.ok(outside.trees && outside.street && outside.people);
        assert.equal(outside.shadow, 2048);
        assert.ok(outside.width >= viewport.width);
        await p.waitForFunction((n) => window.outside.redraws > n + 1, outside.redraws);
        const before = await p.evaluate(() => window.outlook);
        await p.keyboard.down('w');
        await p.waitForFunction(
          ([x, z]) => Math.hypot(window.outlook[0] - x, window.outlook[1] - z) > 0.15,
          before,
          { timeout: 4000 },
        );
        await p.keyboard.up('w');
        await button('Graphics').click();
        await button('Low').click();
        await p.waitForFunction(
          () => window.frame7?.indoor === 768 && window.outside?.width === 840 && window.outside.shadow === 0,
        );
        await button('Done').click();
        await button('Controls').click();
        const list = p.getByLabel('Graphics quality');
        assert.equal(await list.inputValue(), 'Low');
        await list.selectOption('Medium');
        await p.waitForFunction(
          () =>
            window.frame7?.indoor === 1024 &&
            window.outside?.width === 1360 &&
            window.outside.shadow === 1024,
        );
        await button('Close controls').click();
        await ready('Medium');
      }
      assert.deepEqual(errors, []);
    } catch (e) {
      console.error({ errors, frame: await p.evaluate(() => window.frame7) });
      throw e;
    } finally {
      await p.close();
    }
  }
} finally {
  await browser.close();
}
