import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';
const {
  module: { floorGeometry },
} = await runnerImport('./components/v007/floorGeometry.ts');

test('all floor finishes meet the room boundary and keep contact shading fixed to the plan', () => {
  for (const kind of ['oak', 'walnut', 'tile', 'parquet']) {
    for (const [w, d] of [
      [3.6, 4.5],
      [5.2, 3.31],
      [3.66, 2.44],
    ]) {
      const mesh = floorGeometry(w, d, kind);
      const { position: p, uv1: ao } = mesh.attributes;
      for (let i = 0; i < p.count; i++) {
        assert.ok(Math.abs(p.getX(i)) <= w / 2 + 1e-6);
        assert.ok(Math.abs(p.getY(i)) <= d / 2 + 1e-6);
        assert.ok(Math.abs(p.getX(i) / w + 0.5 - ao.getX(i)) < 1e-6);
        assert.ok(Math.abs(p.getY(i) / d + 0.5 - ao.getY(i)) < 1e-6);
        assert.ok(p.getZ(i) >= 0 && p.getZ(i) < 0.006, 'bevel protrudes through rug');
      }
      let area = 0;
      const index = mesh.index;
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i),
          b = index.getX(i + 1),
          c = index.getX(i + 2);
        const twice =
          (p.getX(b) - p.getX(a)) * (p.getY(c) - p.getY(a)) -
          (p.getX(c) - p.getX(a)) * (p.getY(b) - p.getY(a));
        assert.ok(twice > 0, 'floor faces point up');
        area += twice / 2;
      }
      assert.ok(Math.abs(area - w * d) < 1e-5, kind + ' should cover the floor once');
      mesh.dispose();
    }
  }
});

test('the long axis follows the wood grain for different strip widths', () => {
  for (const [w, d] of [
    [5, 3],
    [3, 5],
  ]) {
    const width = [];
    for (const kind of ['oak', 'walnut']) {
      const mesh = floorGeometry(w, d, kind);
      const { uv } = mesh.attributes;
      assert.ok(Math.abs(uv.getX(3) - uv.getX(0)) > 2);
      assert.equal(uv.getX(0) === uv.getX(1), w < d);
      width.push(Math.abs(uv.getY(3) - uv.getY(0)));
      mesh.dispose();
    }
    assert.ok(width[0] > width[1], 'oak should show more courses than walnut');
  }
});
