import * as T from 'three';
import { district, type District } from '../../../lib/v003/district';
import { canvas, colorMap, instances, Model, type V } from './geometry';

const tau = 2 * Math.PI,
  dark = 0x263032,
  bronze = 0x564738,
  pale = 0xffebca;

function lamp() {
  const model = new Model();
  const profile = [
    [0.216, 0],
    [0.216, 0.087],
    [0.181, 0.129],
    [0.173, 0.21],
    [0.127, 0.78],
    [0.152, 0.83],
    [0.152, 0.879],
    [0.105, 0.95],
    [0.09, 1.07],
    [0.062, 4.22],
    [0.09, 4.231],
    [0.09, 4.288],
    [0.146, 4.327],
    [0.197, 4.4],
    [0.197, 4.46],
  ];
  const bottom = profile.map(([w, y]) => new T.Vector2(w, y));
  model.add(new T.LatheGeometry(bottom, 10), dark);
  model.tube(pale, [0, 4.45, 0], [0, 4.977, 0], 0.17, 0.255, 6);
  const cap = [
    [0.268, 4.967],
    [0.285, 5.04],
    [0.223, 5.067],
    [0.081, 5.232],
    [0.071, 5.28],
    [0, 5.345],
  ];
  model.add(
    new T.LatheGeometry(
      cap.map(([w, y]) => new T.Vector2(w, y)),
      12,
    ),
    dark,
  );
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6;
    const point = (r: number, y: number): V => [Math.sin(a) * r, y, Math.cos(a) * r];
    model.tube(dark, point(0.176, 4.415), point(0.26, 4.989), 0.015, 0.016, 4);
  }
  model.box(0x393e3c, [0, 0.43, 0.131], [0.106, 0.127, 0.061]);
  model.box(bronze, [0, 0.43, 0.164], [0.087, 0.109, 0.009]);
  return model.finish();
}

function hydrant() {
  const model = new Model(),
    red = 0x9f3324;
  const profile = [
    [0.165, 0],
    [0.165, 0.047],
    [0.136, 0.062],
    [0.128, 0.497],
    [0.155, 0.512],
    [0.155, 0.571],
    [0.141, 0.601],
    [0.114, 0.654],
    [0, 0.682],
  ];
  model.add(
    new T.LatheGeometry(
      profile.map(([w, y]) => new T.Vector2(w, y)),
      12,
    ),
    red,
  );
  model.tube(0x654f38, [0, 0.65, 0], [0, 0.713, 0], 0.036, 0.036, 6);
  for (const sign of [-1, 1]) {
    model.tube(red, [0, 0.396, 0], [sign * 0.196, 0.396, 0], 0.083, 0.079);
    model.tube(0xad9476, [sign * 0.189, 0.396, 0], [sign * 0.217, 0.396, 0], 0.083, 0.073);
    model.box(0x8f8167, [sign * 0.214, 0.396, 0], [0.064, 0.05, 0.05]);
  }
  model.tube(red, [0, 0.338, 0], [0, 0.338, 0.183], 0.102, 0.098);
  model.tube(dark, [0, 0.338, 0.177], [0, 0.338, 0.206], 0.105, 0.098);
  model.box(0x514a40, [0, 0.337, 0.204], [0.068, 0.068, 0.028]);
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6;
    model.box(0x514a40, [Math.sin(a) * 0.139, 0.575, Math.cos(a) * 0.139], [0.023, 0.016, 0.023]);
  }
  return model.finish();
}

function grate() {
  const m = new Model();
  m.box(0x211d19, [0, 0, 0], [1.16, 0.015, 1.16]);
  for (let i = -8; i <= 8; i++) m.box(0x504d45, [0.067 * i, 0.01, 0], [0.038, 0.014, 1.106]);
  for (const side of [-1, 1]) m.box(0x4b4a43, [0, 0.01, 0.56 * side], [1.16, 0.018, 0.036]);
  return m.finish();
}

// Fine relief underfoot without thousands of individual metal studs or grooves.
function coverTexture() {
  const c = canvas(512);
  c.fillStyle = '#585445';
  c.fillRect(0, 0, 512, 512);
  c.translate(256, 256);
  c.strokeStyle = '#221f1f';
  c.lineWidth = 12;
  for (const radius of [189, 216, 248]) {
    c.beginPath();
    c.arc(0, 0, radius, 0, tau);
    c.stroke();
  }
  c.fillStyle = '#2a2925';
  for (let i = 0; i < 20; i++) {
    c.rotate(tau / 20);
    c.fillRect(-9, 226, 18, 10);
  }
  for (let y = -150; y <= 150; y += 25)
    for (let x = -170; x < 190; x += 29) {
      if (Math.hypot(x, y) > 168 || Math.abs(y) < 44) continue;
      c.fillStyle = '#2a2620';
      c.fillRect(x - 9, y - 5, 21, 12);
      c.fillStyle = '#787461';
      c.fillRect(x - 9, y - 5, 21, 3);
    }
  c.textAlign = 'center';
  c.font = 'bold 62px Arial';
  c.fillStyle = '#29251f';
  c.fillText('BOSTON', 0, 22);
  return colorMap(c);
}

function tactileTexture() {
  const c = canvas(256);
  c.fillStyle = '#aa642c';
  c.fillRect(0, 0, 256, 256);
  for (let x = 16; x < 256; x += 32)
    for (let y = 16; y < 256; y += 32) {
      const gradient = c.createRadialGradient(x - 2, y - 3, 3, x, y, 11);
      gradient.addColorStop(0, '#d99344');
      gradient.addColorStop(0.7, '#cb8040');
      gradient.addColorStop(1, '#744823');
      c.fillStyle = gradient;
      c.beginPath();
      c.arc(x, y, 11, 0, tau);
      c.fill();
    }
  const map = colorMap(c);
  map.wrapT = T.RepeatWrapping;
  map.repeat.set(1, 4);
  return map;
}
function shadeTexture() {
  const c = canvas(128);
  const gradient = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, '#0d0e0ae6');
  gradient.addColorStop(0.4, '#110f0a55');
  gradient.addColorStop(1, '#1d1a1300');
  c.fillStyle = gradient;
  c.fillRect(0, 0, 128, 128);
  return colorMap(c);
}

function streetSign(i: number, j: number, { streetX, streetZ }: District) {
  const c = canvas(1024, 1024);
  const names = [...[-1, 0, 1].map((k) => streetX(i + k)), ...[-2, -1, 0, 1, 2].map((k) => streetZ(j + k))];
  names.forEach((label, k) => {
    const y = k * 128;
    c.fillStyle = '#0c4e40';
    c.fillRect(0, y, 1024, 128);
    c.strokeStyle = '#deddd1';
    c.lineWidth = 4;
    c.strokeRect(6, y + 5, 1012, 118);
    c.fillStyle = '#faf8ed';
    c.font = '600 104px Arial';
    c.textAlign = 'center';
    c.fillText(label, 512, y + 101, 920);
    for (const pin of [28, 996]) {
      c.fillStyle = '#899187';
      c.beginPath();
      c.arc(pin, y + 64, 5, 0, tau);
      c.fill();
    }
  });
  return colorMap(c);
}
function signFace(m: Model, x: number, z: number, y: number, rotation: number, id: number, w: number) {
  for (const rev of [0, Math.PI]) {
    const g = m.add(
      new T.PlaneGeometry(w, 0.366)
        .translate(0, 0, 0.026)
        .rotateY(rotation + rev)
        .translate(x, y, z),
    );
    const { uv } = g.attributes;
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (id + 0.01 + 0.98 * (1 - uv.getY(k))) / 8);
  }
}

export function furnishings() {
  const pole = new Model();
  pole.tube(0x596461, [0, 0.07, 0], [0, 2.99, 0], 0.05, 0.042, 10);
  pole.tube(0x3e4747, [0, 2.87, 0], [0, 2.985, 0], 0.065, 0.061, 10);
  pole.tube(dark, [0, 0.08, 0], [0, 0.33, 0], 0.086, 0.061, 10);
  const cover = coverTexture(),
    warning = tactileTexture(),
    shade = shadeTexture();
  return {
    geometry: {
      lamp: lamp(),
      hydrant: hydrant(),
      grate: grate(),
      pole: pole.finish(),
      utility: new T.CircleGeometry(0.378, 32).rotateX(-Math.PI / 2),
      plane: new T.PlaneGeometry().rotateX(-Math.PI / 2),
      signBack: new T.BoxGeometry(1, 0.376, 0.043),
      drain: new T.BoxGeometry(1, 0.012, 0.043),
    },
    materials: {
      metal: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.59, metalness: 0.27 }),
      painted: new T.MeshStandardMaterial({ color: '#23443e', metalness: 0.18, roughness: 0.65 }),
      iron: new T.MeshStandardMaterial({ color: '#29231c', metalness: 0.4, roughness: 0.69 }),
      manhole: new T.MeshStandardMaterial({
        map: cover,
        bumpMap: cover,
        bumpScale: 0.006,
        roughness: 0.67,
        metalness: 0.4,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      tactile: new T.MeshStandardMaterial({
        map: warning,
        bumpMap: warning,
        bumpScale: 0.009,
        roughness: 0.89,
      }),
      contact: new T.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, opacity: 0.74 }),
    },
    maps: [cover, warning, shade],
  };
}

export function furniture(
  ix: number,
  iz: number,
  assets: ReturnType<typeof furnishings>,
  grid: District = district,
) {
  const { crossX, crossZ, fixturesNear, streetX, streetZ } = grid;
  const { geometry: g, materials: m } = assets;
  const { lamps, trees, hydrants } = fixturesNear(ix, iz);
  const lights = instances(g.lamp, m.metal, lamps.length);
  const grates = instances(g.grate, m.metal, trees.length, false);
  const pumps = instances(g.hydrant, m.metal, hydrants.length);
  const poles = instances(g.pole, m.metal, 30);
  const signs = instances(g.signBack, m.painted, 60);
  const tactile = instances(g.plane, m.tactile, 120, false);
  const shades = instances(g.plane, m.contact, lamps.length + trees.length + hydrants.length + 30, false);
  const utility = instances(g.utility, m.manhole, 15 * 8, false);
  const drains = instances(g.drain, m.iron, 15 * 4 * 2 * 7, false);
  const labels = new Model();
  const contact = (x: number, z: number, w: number) => shades.at(x, 0.145, z, 0, w, 1, w);
  for (const [x, z] of lamps) {
    lights.at(x, 0.138, z);
    contact(x, z, 1.23);
  }
  for (const [x, z] of trees) {
    grates.at(x, 0.144, z);
    contact(x, z, 2.63);
  }
  for (const [x, z] of hydrants) {
    pumps.at(x, 0.14, z, x * 0.9 + z);
    contact(x, z, 1.13);
  }
  for (let i = ix - 1; i <= ix + 1; i++)
    for (let j = iz - 2; j <= iz + 2; j++) {
      const x = crossX(i),
        z = crossZ(j);
      for (const s of [-1, 1]) {
        const X = x + s * 7.05,
          Z = z - s * 10.3;
        poles.at(X, 0, Z);
        contact(X, Z, 0.93);
        for (const vertical of [true, false]) {
          const width = Math.max(1.56, (vertical ? streetX(i) : streetZ(j)).length * 0.174);
          const y = vertical ? 3.17 : 3.55,
            angle = vertical ? Math.PI / 2 : 0;
          const id = vertical ? i - ix + 1 : j - iz + 5;
          signs.at(X, y, Z, angle, width, 1, 1);
          signFace(labels, X, Z, y, angle, id, width);
          utility.at(x + (vertical ? 1.63 : 21 * s), 0.009, z + (vertical ? 21 * s : -1.45));
          for (const side of [-1, 1]) {
            const a = side * 7.55,
              b = 8.69 * s;
            tactile.at(
              x + (vertical ? a : b),
              0.143,
              z + (vertical ? b : a),
              angle === 0 ? Math.PI / 2 : 0,
              0.53,
              1,
              1.72,
            );
            for (let k = 0; k < 7; k++) {
              const u = 5.78 * side,
                v = (15.64 + k * 0.084) * s;
              drains.at(
                x + (vertical ? u : v),
                0.009,
                z + (vertical ? v : u),
                vertical ? 0 : Math.PI / 2,
                0.286,
                1,
                1,
              );
            }
          }
        }
      }
    }
  const atlas = streetSign(ix, iz, grid);
  const faces = new T.Mesh(labels.finish(), new T.MeshStandardMaterial({ map: atlas, roughness: 0.58 }));
  faces.receiveShadow = true;
  const meshes = [lights, pumps, poles, signs, grates, shades, utility, tactile, drains].map((o) => o.mesh);
  return { meshes, faces };
}
