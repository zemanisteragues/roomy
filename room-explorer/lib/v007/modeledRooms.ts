import type { Point } from '../navigation';
import { footprint } from '../v001/motion';
import type { Opening, Plan, RoomObject } from '../v001/types';
import type { Home } from '../v005/site';

// A modeled waterfront corner unit. Keep the dimensions in metres, including
// the glazing and the furniture, so walking and the drawing use one layout.
const halfDepth = 2.9;
const livingWidth = 8.4;
const bedroomWidth = 5;

function piece(
  id: string,
  label: string,
  color: string,
  [x, z]: Point,
  [width, depth, height]: [number, number, number],
  yaw = 0,
  detail: Partial<Pick<RoomObject, 'base' | 'shape' | 'support' | 'style' | 'arc'>> = {},
): RoomObject {
  return {
    id,
    label,
    color,
    x,
    z,
    width,
    depth,
    height,
    yaw,
    solid: !detail.base && detail.style !== 'pendant',
    shape: ['plant', 'vase', 'lamp'].includes(label) ? 'ellipse' : 'box',
    source: 'modeled',
    evidence: [],
    ...detail,
  };
}

function glazing(x: number, z: number, width: number, side: 0 | 1 | 3, panes: number): Opening {
  return {
    x,
    z,
    width,
    side,
    yaw: side === 0 ? 0 : side === 1 ? -Math.PI / 2 : Math.PI / 2,
    bottom: 0.24,
    height: 2.48,
    bars: Array.from({ length: panes - 1 }, (_, i) => (i + 1) / panes),
    // During the first exterior render, show the blue-gray margin of the
    // plan as a neutral fallback behind the live glass.
    uv: [0, 0, 0.005, 0.005],
    evidence: [],
  };
}

function living() {
  return [
    piece('settee', 'sofa', '#235765', [-3.38, -0.44], [3.2, 0.97, 0.91], Math.PI / 2, {
      style: 'arc',
      arc: 1.28,
    }),
    piece('marble', 'table', '#cbc3b4', [-1.96, -0.44], [1.39, 0.82, 0.39], Math.PI / 2, {
      shape: 'ellipse',
      style: 'stone',
    }),
    piece('orchids', 'vase', '#acc9c4', [-1.96, -0.57], [0.38, 0.38, 0.45], 0, {
      base: 0.39,
      support: 'marble',
      style: 'arrangement',
    }),
    piece('armchair', 'chair', '#b5724d', [-1.31, -2.02], [0.88, 0.83, 0.89], -0.77, { style: 'lounge' }),
    piece('fig', 'plant', '#708775', [3.64, -2.18], [0.73, 0.73, 1.91]),
    piece('reading', 'lamp', '#e9dcbd', [-3.58, 1.56], [0.46, 0.46, 1.67]),
    piece('dining', 'table', '#b78c5a', [2.23, -1.42], [1.8, 0.86, 0.77], 0, { style: 'wood' }),
    ...[-1, 1].flatMap((i) =>
      [-1, 1].map((j) =>
        piece(
          'seat-' + i + '-' + j,
          'chair',
          '#956849',
          [2.23 + 0.47 * i, -1.42 + 0.77 * j],
          [0.48, 0.51, 0.9],
          j < 0 ? 0 : Math.PI,
        ),
      ),
    ),
    piece('basket', 'lamp', '#d59d5e', [2.23, -1.42], [0.68, 0.68, 1.25], 0, { style: 'pendant' }),
    piece('credenza', 'cabinet', '#72513a', [2.86, 2.58], [2.03, 0.51, 0.82], Math.PI),
    piece('ceramic', 'lamp', '#94b0b2', [3.52, 2.58], [0.39, 0.39, 0.58], 0, {
      style: 'tabletop',
      base: 0.82,
      support: 'credenza',
    }),
  ];
}

function bedroom() {
  return [
    piece('queen', 'bed', '#457975', [1.33, -0.23], [1.85, 2.21, 1.17], -Math.PI / 2),
    ...[-1, 1].flatMap((i) => {
      const at: Point = [2.14, -0.23 + 1.35 * i];
      const name = 'nightstand-' + i;
      return [
        piece(name, 'cabinet', '#815636', at, [0.56, 0.56, 0.59], -Math.PI / 2),
        piece('shade-' + i, 'lamp', '#efd9b2', at, [0.37, 0.37, 0.54], 0, {
          style: 'tabletop',
          base: 0.59,
          support: name,
        }),
      ];
    }),
    piece('reading', 'chair', '#dfc99f', [-1.45, -1.98], [0.82, 0.83, 0.96], 0.61, { style: 'lounge' }),
    piece('fern', 'plant', '#597057', [1.75, -2.36], [0.65, 0.65, 1.44]),
    piece('dresser', 'cabinet', '#a47e57', [0.64, 2.58], [1.76, 0.53, 0.88], Math.PI),
    piece('bough', 'vase', '#82a3af', [1.22, 2.58], [0.42, 0.42, 0.61], 0, {
      style: 'arrangement',
      base: 0.88,
      support: 'dresser',
    }),
  ];
}

const margin = 0.32;
const cm = (metres: number) => Math.round(metres * 100);

// Floor plan and room thumbnails are vector drawings of the actual modeled
// footprints. This home has no source photograph or panorama.
function drawing(plans: Plan[]) {
  const w = plans.reduce((sum, p) => sum + 2 * p.boundary[2][0], 2 * margin);
  const h = 2 * (plans[0].boundary[2][1] + margin);
  let start = margin;
  const content = plans.map((p) => {
    const width = p.boundary[2][0] * 2;
    const offset = start + width / 2;
    start += width;
    const items = p.objects
      .filter((o) => o.solid)
      .map((o) => {
        const points = footprint(o)
          .map(([x, z]) => cm(x + offset) + ',' + cm(z + h / 2))
          .join(' ');
        return `<polygon points="${points}" fill="${o.color}" stroke="#655f53" stroke-width="2"/>`;
      });
    const panes = p.windows.map((o) => {
      const u = o.side === 0 ? o.width / 2 : 0;
      const v = o.side % 2 ? o.width / 2 : 0;
      const x = o.x + offset,
        z = o.z + h / 2;
      return `<path d="M${cm(x - u)} ${cm(z - v)}L${cm(x + u)} ${cm(z + v)}" stroke="#81b6c2" stroke-width="8"/>`;
    });
    return (
      `<rect x="${cm(offset - width / 2)}" y="${cm(margin)}" width="${cm(width)}" height="${cm(h - 2 * margin)}" fill="#faf7ee" stroke="#283e41" stroke-width="10"/>` +
      items.join('') +
      panes.join('')
    );
  });
  // The shared pocket door is centered on the dividing wall.
  if (plans.length === 2) {
    content.push(
      `<path d="M${cm(margin + 2 * plans[0].boundary[2][0])} ${cm(h / 2 - 0.5)}v100" stroke="#faf7ee" stroke-width="14"/>`,
    );
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cm(w)}" height="${cm(h)}"><rect width="100%" height="100%" fill="#cedee3"/>${content.join('')}</svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

function room(
  id: string,
  title: string,
  width: number,
  wall: string,
  spawn: Point,
  heading: number,
  objects: RoomObject[],
  windows: Opening[],
  d = halfDepth,
): Plan {
  const w = width / 2;
  const boundary: Point[] = [
    [-w, -d],
    [w, -d],
    [w, d],
    [-w, d],
  ];
  const size: Point = [cm(width + 2 * margin), cm(2 * (d + margin))];
  for (const item of objects) {
    item.evidence = [footprint(item).map(([x, z]) => [0.5 + (100 * x) / size[0], 0.5 + (100 * z) / size[1]])];
  }
  const plan: Plan = {
    id,
    title,
    photo: '',
    modeled: true,
    panorama: false,
    objects,
    windows,
    spawn,
    heading,
    size,
    boundary,
    previous: boundary,
    height: 3.06,
    wall,
    floor: '#b99c7b',
    rug: '#d8cbb4',
    corridor: false,
  };
  plan.photo = drawing([plan]);
  return plan;
}

export function harborHome(home: Home): Home {
  const main = room(
    'harbor-living',
    'Living & dining',
    livingWidth,
    '#d8e4e1',
    [0.14, 2.17],
    -0.06,
    living(),
    [glazing(0, -halfDepth, 7.24, 0, 6), glazing(-livingWidth / 2, -0.4, 3.9, 3, 3)],
  );
  const second = room('harbor-bedroom', 'Bedroom', bedroomWidth, '#c0d5d0', [-1.64, 1.52], 0.86, bedroom(), [
    glazing(0, -halfDepth, 3.94, 0, 3),
  ]);
  const width = 2 * margin + livingWidth + bedroomWidth;
  return {
    ...home,
    plan: main,
    layout: {
      drawing: drawing([main, second]),
      width,
      rooms: [
        {
          name: main.title,
          plan: main,
          x: (margin + livingWidth / 2) / width,
          y: 0.5,
          north: 0,
          parent: null,
        },
        {
          name: second.title,
          plan: second,
          x: 1 - (margin + bedroomWidth / 2) / width,
          y: 0.5,
          north: 0,
          parent: 0,
        },
      ],
    },
  };
}

// The Daylight drawing shows a small east-facing room with two windows,
// a round table and a chair. Keep the curved banquette in Garden House.
export function sunroom(): Plan {
  const width = 4.68,
    half = 2.11;
  const plan = room(
    'daylight-sunroom',
    'Sunroom',
    width,
    '#e4ddce',
    [-1.18, 1.47],
    0.58,
    [
      piece('bistro', 'table', '#ab7952', [-0.12, -0.25], [1.32, 1.32, 0.73], 0, {
        style: 'stone',
        shape: 'ellipse',
      }),
      piece('orchids', 'vase', '#bf6e51', [-0.18, -0.34], [0.43, 0.43, 0.53], 0, {
        base: 0.73,
        support: 'bistro',
        style: 'arrangement',
      }),
      piece('seat', 'chair', '#ba754d', [0.94, -1.15], [0.86, 0.85, 0.92], -0.91, { style: 'lounge' }),
      piece('woven', 'chair', '#738a76', [1.04, 0.53], [0.84, 0.78, 0.88], -2.15, { style: 'lounge' }),
      piece('ficus', 'plant', '#708357', [-1.85, -1.52], [0.78, 0.78, 2.04]),
      piece('fern', 'plant', '#92a255', [1.83, 1.59], [0.69, 0.69, 1.23]),
      piece('citrus', 'plant', '#8a944e', [1.92, -1.72], [0.51, 0.51, 1.46]),
      piece('console', 'cabinet', '#9e744c', [0.02, 1.86], [1.26, 0.39, 0.86], Math.PI),
      piece('lamp', 'lamp', '#f3d1a5', [0.34, 1.84], [0.29, 0.29, 0.48], 0, {
        base: 0.86,
        support: 'console',
        style: 'tabletop',
      }),
    ],
    [glazing(0.28, -half, 2.65, 0, 3), glazing(width / 2, 0.05, 2.33, 1, 3)],
    half,
  );
  return { ...plan, floor: '#cbb99b', rug: null };
}
