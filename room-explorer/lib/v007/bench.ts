import type { Journey } from '../v005/journey';
import type { Point } from '../navigation';
import type { City } from '../v006/city';
import type { Fixture } from '../../components/v006/ground/fixtures';
import { occupied } from '../v006/sidewalks';
import { isCity } from '../v006/isCity';

type Session = { bench: Fixture; start: Point };
const resting = new WeakMap<Journey, Session>();
const benches = new WeakMap<City, Fixture[]>();

export function currentSeat(j: Journey) {
  const session = resting.get(j);
  if (!session) return;
  if (j.mode !== 'walk' || j.pos[0] !== session.bench.x || j.pos[1] !== session.bench.z) {
    resting.delete(j);
    return;
  }
  return session.bench;
}

export function nearbyBench(j: Journey) {
  const city = j.campus;
  if (!isCity(city) || !city.v007 || j.mode !== 'walk') return;
  if (!benches.has(city))
    benches.set(
      city,
      city.trees.filter((f) => f.kind === 'bench' && !occupied(f)),
    );
  const [x, z] = j.pos;
  return benches.get(city)!.find((f) => {
    if ((f.x - x) ** 2 + (f.z - z) ** 2 > 2.55 ** 2) return false;
    // The final metre belongs to the bench's own collision volume.
    const d = Math.hypot(f.x - x, f.z - z);
    if (d < 1.05) return false;
    const end: Point = [f.x + ((x - f.x) * 1.14) / d, f.z + ((z - f.z) * 1.14) / d];
    return city.visible(j.pos, end);
  });
}

export function sit(j: Journey) {
  const bench = nearbyBench(j);
  if (!bench) return;
  resting.set(j, { bench, start: j.pos });
  j.clear();
  j.cancel();
  j.pos = [bench.x, bench.z];
  j.yaw = Math.PI - bench.yaw;
  j.pitch = 0;
  j.speed = 0;
}

export function stand(j: Journey) {
  if (!currentSeat(j)) return;
  const { start } = resting.get(j)!;
  resting.delete(j);
  j.pos = j.landing(start);
  j.pitch = 0;
}
export function updateBench(j: Journey) {
  if (!currentSeat(j)) return;
  const { keys, stick } = j.input;
  if (
    stick[0] ||
    stick[1] ||
    j.path.length ||
    keys.has('KeyW') ||
    keys.has('KeyS') ||
    keys.has('KeyA') ||
    keys.has('KeyD') ||
    keys.has('ArrowUp') ||
    keys.has('ArrowDown')
  )
    stand(j);
}
