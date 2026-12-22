import { Batch, Facade } from './batch';
import { apartment, shop } from './street';

const brass = 0xdeab62,
  stone = 0xd7b999,
  charcoal = 0x233037,
  bronze = 0x674732,
  glow = 0xffebbc;
const sides = [-1, 1];

function entrance(f: Facade) {
  // The automatic doors live in the lobby controller. No mesh here crosses
  // their clear opening of 2.8 m, centred on Exeter at z = 24 m.
  f.box(charcoal, 0, 3.61, -0.023, 8.86, 0.94, 0.068);
  for (const side of sides) {
    f.box(stone, side * 2.68, 2.09, 0.014, 2.56, 3.905, 0.1);
    f.box(charcoal, side * 1.461, 1.643, 0.052, 0.122, 3.007, 0.122);
    f.box(brass, side * 1.572, 1.643, 0.096, 0.036, 3.007, 0.096, 'brass');
    f.box(bronze, side * 2.216, 1.711, 0.045, 1.115, 3.14, 0.115);
    for (let i = 0; i < 16; i++) {
      f.box(0x9e7045, side * (1.692 + i * 0.07), 1.717, 0.128, 0.042, 3.15, 0.093);
    }
    f.box(charcoal, side * 2.225, 1.779, 0.184, 0.223, 1.29, 0.099);
    f.box(brass, side * 2.225, 1.779, 0.241, 0.185, 1.222, 0.043, 'brass');
    f.box(glow, side * 2.225, 1.779, 0.265, 0.145, 1.117, 0.037, 'light');
    for (const end of sides) {
      f.box(brass, side * 2.225, 1.779 + end * 0.48, 0.284, 0.219, 0.048, 0.058, 'brass');
    }
    f.box(stone, side * 3.45, 2.095, 0.04, 1.245, 3.91, 0.202);
    f.box(0x926c4d, side * 3.45, 0.331, 0.071, 1.297, 0.418, 0.276);
    for (const fluting of sides)
      f.box(brass, side * 3.45 + fluting * 0.52, 1.874, 0.15, 0.02, 2.674, 0.034, 'brass');
    f.box(brass, side * 3.45, 1.861, 0.188, 0.787, 1.11, 0.068, 'brass');
    f.box(charcoal, side * 3.45, 1.861, 0.219, 0.746, 1.067, 0.034);
    f.sign('28', glow, side * 3.45, 1.945, 0.247, 0.55, 0.493);
    f.box(brass, side * 3.45, 1.62, 0.244, 0.451, 0.017, 0.022, 'brass');
    for (const x of [1.78, 2.687, 3.038]) {
      f.box(brass, side * x, 3.204, 1.29, 0.035, 0.041, 2.58, 'brass');
    }
    f.box(charcoal, side * 3.067, 3.572, 1.32, 0.147, 0.754, 2.63);
    f.sign('28 EXETER', glow, side * 3.148, 3.57, 1.338, 1.873, 0.348, (side * Math.PI) / 2);
    for (const y of [3.262, 3.881]) f.box(brass, side * 3.14, y, 1.34, 0.032, 0.026, 2.669, 'brass');
  }
  f.box(charcoal, 0, 3.187, 0.04, 3.124, 0.094, 0.223);
  f.box(brass, 0, 3.148, 0.121, 3.064, 0.015, 0.084, 'brass');
  f.box(charcoal, 0, 3.718, 1.27, 6.11, 0.32, 2.542);
  f.box(0x4c6a70, 0, 3.268, 1.364, 6.133, 0.082, 2.64, 'window');
  for (const x of [-2.94, -1.47, 0, 1.47, 2.94]) {
    f.box(charcoal, x, 3.276, 1.322, 0.084, 0.105, 2.512);
  }
  for (const z of [0.544, 2.153]) {
    f.box(brass, 0, 3.225, z, 5.9, 0.046, 0.108, 'brass');
    f.box(glow, 0, 3.194, z, 5.62, 0.023, 0.073, 'light');
  }
  f.box(charcoal, 0, 3.566, 2.574, 6.335, 0.758, 0.217);
  for (const y of [3.229, 3.9]) f.box(brass, 0, y, 2.681, 6.371, 0.039, 0.059, 'brass');
  f.sign('28 EXETER', 0xffebc3, 0, 3.561, 2.696, 3.186, 0.575);
  for (const side of sides) {
    f.box(brass, side * 2.351, 3.575, 2.692, 1.135, 0.025, 0.025, 'brass');
    f.box(brass, side * 1.794, 3.575, 2.694, 0.092, 0.092, 0.024, 'brass', 0, 0, Math.PI / 4);
  }
}

function groundWindows(f: Facade, from: number, to: number) {
  const n = Math.round((to - from) / 2.41),
    width = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const x = from + width * (0.5 + i);
    f.box(charcoal, x, 2.01, -0.021, width, 4.005, 0.075);
    f.box(0xf4e1cb, x, 1.943, 0.063, width - 0.271, 3.033, 0.098, 'store');
    f.box(charcoal, x, 2.795, 0.138, width, 0.071, 0.094);
    f.box(charcoal, x, 1.928, 0.142, 0.064, 3.065, 0.143);
    f.box(stone, x, 3.725, 0.013, width, 0.451, 0.286);
    f.box(stone, x, 0.25, 0.041, width, 0.343, 0.324);
    f.box(stone, x - width / 2 + 0.081, 2, 0.08, 0.205, 4.01, 0.241);
    f.box(brass, x, 3.46, 0.057, width, 0.032, 0.228, 'brass');
  }
}

function upper(f: Facade, width: number, bays: number) {
  const spacing = width / bays;
  f.box(stone, 0, 4.2, 0.131, width, 0.327, 0.401);
  f.box(bronze, 0, 4.365, 0.107, width, 0.058, 0.288);
  for (let floor = 0; floor < 8; floor++) {
    const y = 5.924 + floor * 3.16;
    for (let bay = 0; bay < bays; bay++) {
      const x = ((bay + 0.5) / bays - 0.5) * width;
      const balcony = bay === 1 || bay === bays - 2;
      const w = spacing * (balcony ? 0.84 : 0.685);
      apartment(f, x, y, 0, w, balcony ? 2.413 : 1.964, stone, floor * 3 + bay, charcoal, true);
      if (!balcony) continue;
      const b = spacing * 0.93;
      f.box(stone, x, y - 1.391, 0.465, b, 0.179, 1.037);
      for (const dy of [0.0, 0.86]) {
        f.box(charcoal, x, y - 1.213 + dy, 0.904, b, 0.063, 0.065);
        for (const side of sides)
          f.box(charcoal, x + side * (b / 2 - 0.034), y - 1.213 + dy, 0.486, 0.047, 0.062, 0.88);
      }
      for (let i = 0; i <= 15; i++) {
        f.box(charcoal, x + (i / 15 - 0.5) * (b - 0.065), y - 0.787, 0.904, 0.029, 0.921, 0.042);
      }
      for (const s of sides) f.box(charcoal, x + s * (b / 2 - 0.034), y - 0.794, 0.069, 0.051, 0.926, 0.06);
    }
  }
  for (let i = 0; i <= bays; i++) {
    const x = (i / bays - 0.5) * width;
    f.box(0x9e543e, x, 17, 0.043, 0.278, 25.391, 0.152);
    f.box(stone, x, 29.476, 0.077, 0.345, 0.445, 0.244);
  }
  f.box(stone, 0, 29.743, 0.091, width, 0.18, 0.307);
  f.box(bronze, 0, 29.959, 0.143, width, 0.235, 0.42);
}

export function exeter(batch: Batch) {
  const world = new Facade(batch, 0, 0, 0);
  // The lobby and lift have a separate model. Keep the base completely
  // hollow, wrapping only the skin around the occupied floors.
  world.wall(0xbe7055, 30, 17.043, 28, 38, 25.804, 34);
  world.box(charcoal, 48.78, 2, 28, 0.391, 4.28, 34);
  world.box(charcoal, 30, 2, 44.822, 38, 4.28, 0.334);
  const newbury = new Facade(batch, 30, 11, Math.PI);
  newbury.box(stone, 0, 2, -0.218, 38, 4.283, 0.409);
  for (let i = 0; i < 4; i++) shop(newbury, (i - 1.5) * 9.5, 9.5, 12 + i, stone);
  const exeter = new Facade(batch, 11, 24, -Math.PI / 2);
  groundWindows(exeter, -13, -3.95);
  groundWindows(exeter, 3.95, 21);
  entrance(exeter);
  upper(newbury, 38, 10);
  upper(new Facade(batch, 11, 28, -Math.PI / 2), 34, 9);
  // A parapet, elevator penthouse and ventilators are visible in the map.
  world.box(0x797772, 30, 29.99, 28, 37.893, 0.129, 33.888);
  for (const side of sides) {
    world.box(stone, 30 + 18.89 * side, 30.207, 28, 0.189, 0.509, 34);
    world.box(stone, 30, 30.207, 28 + 16.89 * side, 38, 0.509, 0.189);
  }
  world.box(0xa9856a, 33, 31.31, 27, 11.415, 2.74, 10);
  world.box(0xd6cab6, 33, 32.701, 27, 11.718, 0.248, 10.23);
  for (let i = 0; i < 4; i++) {
    const z = 19 + i * 4.6;
    world.box(0xb1afab, 42, 30.635, z, 2.86, 1.144, 2.991);
    world.box(0x605c5b, 42, 31.209, z, 2.28, 0.048, 2.376);
    for (let j = -4; j <= 4; j++) world.box(0xaaa39c, 42, 31.24, z + j * 0.237, 2.27, 0.02, 0.04);
  }
}
