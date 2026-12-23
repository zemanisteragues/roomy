import { clamp, step, type Input } from '../navigation';
import { Visit } from '../v004/visit';

// BuildingInterior uses local -Z from the street into the lobby. Both
// landings share a lift sill. The apartment is across the upper hall.
const lift = -10;
const unit = -6.05;
const inside = 0.48;
const slide = (open: number, want: boolean, dt: number) => clamp(open + (want ? dt : -dt) / 0.65, 0, 1);

/** v007 keeps Visit's camera and door coordinates for rendering. Only the
 * doors and the vertical motion of a requested ride run on a timer. */
export class WalkVisit extends Visit {
  private seconds = 0;
  private called = false;
  private arrived = false;
  private target: number | null = null;
  private progress = 0;
  private exit: 'street' | 'room' | null = null;

  fromApartment(depth: number, side: number, yaw: number, pitch: number) {
    this.camera.z = unit + Math.min(inside - 0.01, depth);
    this.camera.x = clamp(side, -0.24, 0.24);
    this.camera.yaw = yaw;
    this.camera.pitch = pitch;
    this.ride.unit = 1;
    this.stage = 'Hall';
  }

  override get elapsed() {
    return this.seconds;
  }

  get destination() {
    return this.exit;
  }

  get action(): string | null {
    if (this.floorNumber === 1 || this.exit || this.target !== null) return null;
    const { x, z } = this.camera;
    if (!this.called && !this.ride.lift && z <= lift + 2.15 && Math.abs(x) <= 1.95) return 'Call elevator';
    if (this.ride.lift === 1 && z <= lift - 0.5)
      return this.floor === 1 ? 'Go to floor ' + this.floorNumber : 'Go to lobby';
    return null;
  }

  get hint() {
    if (this.floorNumber === 1) return 'Walk through the door';
    if (this.target !== null)
      return this.target === 1 ? 'Going to the lobby' : 'Going to floor ' + this.target;
    if (this.called && this.ride.lift < 1) return 'Doors opening';
    if (this.stage === 'Elevator' && this.arrived)
      return Math.cos(this.camera.yaw) > 0 ? 'Turn around to exit' : 'Walk out of the elevator';
    if (this.stage === 'Elevator' && this.action) return 'Choose your floor';
    if (this.action) return this.floor === 1 ? 'Lobby' : 'Floor ' + this.floor;
    if (this.called && !this.arrived) return 'Step inside the elevator';
    if (this.arrived) return this.floor === 1 ? 'Walk out to the street' : 'Walk to the apartment door';
    if (this.stage === 'Entrance') return 'Walk through the door';
    return 'Walk to the elevator';
  }

  activate() {
    if (!this.action) return false;
    this.arrived = false;
    if (this.ride.lift === 0) this.called = true;
    else {
      this.target = this.floor === 1 ? this.floorNumber : 1;
      this.called = false;
    }
    return true;
  }

  private animate(dt: number) {
    const { ride: r, camera: c } = this;
    r.entry = slide(r.entry, r.height === 0 && c.z > -2.3, dt);
    if (this.floorNumber === 1) return;
    r.unit = slide(r.unit, r.height === this.height && c.z > unit - 2.1, dt);
    // Hold the doors indefinitely while the player is boarding or exiting.
    if (c.z > lift + 2.5) this.called = false;
    r.lift = slide(r.lift, this.called, dt);
    if (this.target === null || r.lift > 0) return;

    const duration = Math.min(4.6, 1.8 + this.height / 8);
    const t = (this.progress = Math.min(1, this.progress + dt / duration));
    const eased = t * t * (3 - 2 * t);
    const rise = this.target === 1 ? 1 - eased : eased;
    r.height = this.height * rise;
    r.floor = 1 + Math.round((this.floorNumber - 1) * rise);
    c.y = 1.61 + r.height;
    if (t === 1) {
      this.called = true;
      this.arrived = true;
      this.target = null;
      this.progress = 0;
    }
  }

  // Bounds include shoulder clearance from the trim, rails, seating and
  // planters in BuildingInterior. A sliding leaf only admits a player
  // when the actual gap is wide enough at their lateral position.
  private clear(x: number, z: number) {
    const { ride: r } = this;
    const side = Math.abs(x);
    if (this.target !== null && z > lift - 0.4) return false;
    if (this.floorNumber === 1 || (r.height === 0 && z > -0.45)) {
      if (side > 0.68) return false;
      return z > 0.56 || side + 0.24 <= 0.92 * r.entry;
    }
    if (z < lift - 0.4) return z >= -12.28 && side <= 1.02;
    if (z < lift + 0.46) return side + 0.24 <= 1.07 * r.lift;
    if (r.height === this.height) {
      if (z > unit - 0.42) return side + 0.24 <= 0.78 * r.unit;
      return side <= 1.5;
    }
    if (side > 4.42) return false;
    if (side > 3.28 && Math.abs(z + 4.95) < 1.77) return false;
    if (side > 3.16 && Math.abs(z + 8.77) < 0.88) return false;
    if (side > 3.21 && Math.abs(z + 1.35) < 0.82) return false;
    return true;
  }

  private move(dx: number, dz: number) {
    const c = this.camera;
    if (this.clear(c.x + dx, c.z)) c.x += dx;
    if (!this.clear(c.x, c.z + dz)) return;
    const before = c.z;
    c.z += dz;
    // Spawn exactly on a threshold. Only a step *away* from the building
    // can end a visit, including when backing out of the original entrance.
    if (c.z > before && this.streetDepth >= this.streetDistance) {
      c.z = this.streetDistance;
      this.exit = 'street';
    } else if ((this.floorNumber === 1 ? c.z < before : c.z > before) && this.roomDepth >= inside) {
      c.z = this.floorNumber === 1 ? -inside : unit + inside;
      this.exit = 'room';
    }
    this.stage =
      this.floorNumber === 1 || c.z >= 0
        ? 'Entrance'
        : c.z <= lift
          ? 'Elevator'
          : this.floor === 1
            ? 'Lobby'
            : 'Hall';
  }

  walk(input: Input, dt: number, fast: boolean) {
    if (this.exit || !Number.isFinite(dt) || dt <= 0) return;
    const c = this.camera;
    const down = (key: string) => Number(input.keys.has(key));
    const forward = clamp(
      down('KeyW') + down('ArrowUp') - down('KeyS') - down('ArrowDown') - input.stick[1],
      -1,
      1,
    );
    const side = clamp(down('KeyD') - down('KeyA') + input.stick[0], -1, 1);
    const speed = (fast ? 3.8 : 2.25) / Math.max(1, Math.hypot(forward, side));
    const turn = (down('ArrowRight') - down('ArrowLeft')) * 1.7 + (down('KeyL') - down('KeyJ')) * 1.5;
    // Camera yaw is a Three.js Y rotation. Positive input turns right.
    c.yaw -= input.turn;
    c.pitch = clamp(c.pitch + input.tilt + (down('KeyI') - down('KeyK')) * dt, -1.42, 1.42);
    input.turn = input.tilt = 0;
    // Keep even sprinting steps shorter than a door jamb on a slow frame.
    const n = Math.ceil(dt / step);
    const h = dt / n;
    for (let i = 0; i < n && !this.exit; i++) {
      this.seconds += h;
      this.animate(h);
      c.yaw -= turn * h;
      const sin = Math.sin(c.yaw),
        cos = Math.cos(c.yaw);
      this.move((cos * side - sin * forward) * speed * h, (-sin * side - cos * forward) * speed * h);
    }
  }
}
