import type { Stop } from '../v005/columbia';
import type { Point } from '../navigation';

export const extended: Stop[] = [
  {
    name: 'North End',
    description: 'Commercial Street · Waterfront',
    pos: [-1038.28, -5698.37],
    yaw: 3.0959,
  },
  { name: 'Charlestown', description: 'Monument Square', pos: [-1878.1, -7007.41], yaw: -2.7639 },
  {
    name: 'Logan Airport',
    description: 'Terminal Road · Fast travel',
    pos: [1648.77, -5694.99],
    yaw: 0.5653,
  },
  {
    name: 'East Boston',
    description: 'Maverick Street · Fast travel',
    pos: [298.97, -6045.17],
    yaw: -1.0317,
  },
  { name: 'Castle Island', description: 'William J Day Boulevard', pos: [1585.3, -2746.65], yaw: 1.4585 },
  { name: 'Dorchester', description: 'Adams Street', pos: [-1790.42, 1290.34], yaw: -0.3265 },
  { name: 'Science Park', description: 'Charles River Dam', pos: [-2534.46, -5924.86], yaw: -0.9814 },
  { name: 'Head Island', description: 'Scenic causeway', pos: [1433.8, -2055.03], yaw: 2.2241 },
  {
    name: 'Thompson Island',
    description: 'Harbor island · Fast travel',
    pos: [2425.78, -469.53],
    yaw: -0.6923,
  },
];
export function district([x, z]: Point) {
  if (z < -4750 && x > 1100) return 'Logan Airport';
  if (z < -5140 && x > -350) return 'East Boston';
  if (z < -6160 && x < 0) return 'Charlestown';
  if (z < -5550 && x < 0) return x < -2170 ? 'West End' : 'North End';
  if (x > 1250 && z > -1480) return 'Harbor Islands';
  if (x > 700 && z > -3600) return 'South Boston';
}
