import { Parts, amber, dark, glass, lamp, paint, red, steel, trim } from './panels';

// Shared batches for a low-floor shuttle and a cab-over delivery truck.
// Distances are in metres, using the same footprints as the lane controller.
export function serviceVehicle(bus: boolean, far: boolean) {
  const p = new Parts(),
    stop = new Parts();
  const l = bus ? 4.4 : 3.4,
    w = 1.2,
    track = 1.04,
    axle = bus ? 2.52 : 1.97,
    radius = 0.44;
  const front = -l,
    cab = bus ? l : -l + 2.12;
  const grey = 0xd8dcd7,
    yellow = 0xf8ba4e,
    highlight = bus ? yellow : paint;
  const soft = far ? 0 : 0.078;
  p.box(trim, [0, 0.55, 0], [2.04, 0.49, l * 2 - 0.22]);
  p.box(grey, [0, 1.72, (front + cab) / 2], [w * 2, 1.62, cab - front], [0, 0, 0], soft);
  p.box(grey, [0, 0.68, -l * 0.01], [2.37, 0.55, 2 * axle - 1.1]);
  p.box(grey, [0, 0.68, (-l - axle - 0.48) / 2], [2.37, 0.55, l - axle - 0.48]);
  p.box(grey, [0, 0.68, (l + axle + 0.48) / 2], [2.37, 0.55, l - axle - 0.48]);
  p.box(glass, [0, 1.88, front - 0.014], [2.24, 1.09, 0.034]);
  p.box(trim, [0, 1.91, front - 0.044], [0.043, 1.13, 0.037]);
  p.box(trim, [0, 0.82, front - 0.028], [1.23, 0.42, 0.07]);
  for (const end of [-1, 1]) p.box(trim, [0, 0.444, end * l], [2.38, 0.19, 0.082]);
  if (bus) {
    p.box(0xf0eadf, [0, 2.68, 0], [2.38, 0.43, l * 2 - 0.03], [0, 0, 0], soft);
    p.box(0x999c9d, [0, 2.999, 0.44], [1.67, 0.27, 4.02], [0, 0, 0], soft);
    p.box(glass, [0, 1.97, l], [2.09, 0.96, 0.036]);
    p.box(0x15181d, [0, 2.644, -l], [2.22, 0.34, 0.033]);
    if (!far) {
      // Dot matrix route number 7.
      for (let i = 0; i < 5; i++)
        p.box(amber, [-0.95 + 0.043 * i, 2.738, front - 0.022], [0.033, 0.033, 0.01]);
      for (let i = 1; i <= 5; i++)
        p.box(amber, [-0.773 - i * 0.02, 2.738 - i * 0.039, front - 0.022], [0.033, 0.033, 0.01]);
      for (let i = 0; i < 18; i++)
        p.box(amber, [-0.51 + 0.079 * i, 2.654, front - 0.022], [0.048, i % 4 === 0 ? 0.056 : 0.099, 0.01]);
      p.box(trim, [0, 1.13, l + 0.008], [1.38, 0.33, 0.036]);
      for (let i = 0; i < 5; i++) p.box(steel, [0, 1.01 + i * 0.061, l + 0.03], [1.33, 0.017, 0.014]);
    }
  } else {
    p.box(0xecf0e9, [0, 1.99, 1.093], [2.39, 2.14, 4.61], [0, 0, 0], soft);
    p.box(trim, [0, 2.023, l], [2.16, 1.98, 0.032]);
    for (const s of [-1, 1]) {
      p.box(grey, [s * 0.524, 2.013, l + 0.03], [1.019, 1.864, 0.05]);
      p.box(steel, [s * 0.19, 2.013, l + 0.066], [0.03, 1.721, 0.03]);
    }
  }
  for (const s of [-1, 1]) {
    p.box(highlight, [s * 1.2, 1.195, 0], [0.014, 0.202, l * 2 - 0.044]);
    if (bus) p.box(trim, [s * 1.2, 1.033, 0], [0.014, 0.108, l * 2 - 0.044]);
    p.box(glass, [s * 1.2, 1.94, (front + cab) / 2], [0.018, 1.033, cab - front - 0.212]);
    for (let i = 0; i < (bus ? 7 : 1); i++)
      p.box(trim, [s * 1.216, 1.932, front + 1.041 + i * 1.12], [0.031, 1.082, 0.077]);
    if (bus && s > 0) {
      for (const d of [front + 0.614, 0.76]) {
        p.box(trim, [1.216, 1.45, d], [0.034, 2.068, 1.072]);
        for (const k of [-1, 1]) p.box(glass, [1.241, 1.45, d + k * 0.239], [0.023, 1.944, 0.431]);
      }
    }
    p.box(lamp, [s * 0.89, 0.889, front - 0.029], [0.377, 0.135, 0.066]);
    p.box(red, [s * 1.037, 0.963, l + 0.058], [0.17, 0.268, 0.063]);
    stop.box(red, [s * 1.037, 0.975, l + 0.104], [0.17, 0.189, 0.02]);
    if (!far) {
      p.rod(trim, [s * 1.19, 2.306, front + 0.291], [s * 1.382, 2.287, front - 0.159], 0.032);
      p.box(trim, [s * 1.382, 2.086, front - 0.159], [0.135, 0.403, 0.118], [0, 0, 0], 0.046);
      p.box(glass, [s * 1.382, 2.086, front - 0.089], [0.103, 0.36, 0.029]);
      p.rod(dark, [s * 0.113, 1.397, front - 0.058], [s * 0.892, 1.467, front - 0.058], 0.013);
      for (let i = 0; i < 4; i++) p.box(steel, [0, 0.682 + i * 0.081, front - 0.067], [1.05, 0.019, 0.01]);
      if (!bus)
        for (let i = 0; i < 18; i++)
          p.box(steel, [s * 1.2, 2.171, cab + 0.2 + i * 0.245], [0.005, 1.35, 0.019]);
    }
  }
  return { shell: p.merge(), brake: stop.merge(), track, axle, radius, l, w, headY: 0.889, tailY: 0.963 };
}
