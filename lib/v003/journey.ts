import { Journey as BaseJourney, type Place } from '../v002/journey';
import type { Plan } from '../v001/types';
import { StreetMotion } from './streets';
import { TrafficSimulation } from './traffic';
import { streetAt, groundLevel, crossX, crossZ, indexX, indexZ, parkingNear } from './district';

export class Journey extends BaseJourney {
  declare readonly nav: StreetMotion;
  declare readonly traffic: TrafficSimulation;
  sprintToggle = false;
  constructor(room: Plan) {
    super(room, new StreetMotion(room), new TrafficSimulation());
  }
  get sprinting() {
    return (
      !this.driving &&
      this.trip === 'idle' &&
      (this.sprintToggle || this.input.keys.has('ShiftLeft') || this.input.keys.has('ShiftRight'))
    );
  }
  get streetName() {
    return streetAt(this.pose.x, this.pose.z);
  }
  get generated() {
    return this.pose.x < -201 || this.pose.x > 190 || this.pose.z < -115 || this.pose.z > 95;
  }
  get ix() {
    return indexX(this.pose.x);
  }
  get iz() {
    return indexZ(this.pose.z);
  }
  override get place(): Place {
    if (!this.upper && (this.pose.x > 23.55 || this.pose.x < 11 || this.pose.z < 19.2 || this.pose.z > 28.8))
      return 'street';
    return super.place;
  }
  override get level() {
    return this.place === 'street' ? groundLevel(this.pose.x, this.pose.z) : super.level;
  }
  override get car() {
    return { speed: this.carSpeed, steering: this.steer };
  }
  override reset() {
    super.reset();
    this.sprintToggle = false;
    this.nav.sprint = false;
    this.pose.pitch = 0.138;
  }
  protected override approachLobby() {
    const { x, z } = this.pose;
    if (Math.max(Math.abs(x), Math.abs(z - 12)) < 28) {
      this.nav.stream(x, z, true);
      if (x < 0 && z > 6 && this.nav.goTo(8.58, 8.45)) {
        this.route.push([8.58, 24]);
        return true;
      }
      if (x < 0 && Math.abs(z) <= 6) return this.nav.approach();
      return super.approachLobby();
    }
    return this.nav.approach();
  }
  override advance() {
    if (!this.upper && !this.driving && this.trip === 'idle') this.nav.stream(this.pose.x, this.pose.z);
    this.nav.sprint = this.sprinting;
    super.advance();
  }
  override drive() {
    if (this.place !== 'street') return false;
    const p = this.pose;
    this.cancel();
    const cx = crossX(this.ix),
      cz = crossZ(this.iz);
    const vertical = Math.abs(p.x - cx) < Math.abs(p.z - cz);
    const side = Math.sign(vertical ? p.x - cx : p.z - cz) || 1;
    const base = vertical ? p.z : p.x;
    const parking = this.driving;
    for (let i = 0; i <= 72; i++) {
      const a = base + Math.ceil(i / 2) * (i % 2 ? -1 : 1);
      const b = side * (parking ? 8.55 : 1.1);
      const [x, z] = vertical ? [cx + b, a] : [a, cz + b];
      if (
        parking
          ? Math.abs(a - (vertical ? crossZ(indexZ(a)) : crossX(indexX(a)))) < 6.8
          : !this.roadFree(x, z)
      )
        continue;
      this.waiting = this.sprintToggle = false;
      this.driving = !parking;
      this.carYaw = parking ? Math.atan2(11 - x, z - 24) : vertical ? Math.PI : -Math.PI / 2;
      this.steer = this.carSpeed = 0;
      Object.assign(p, { x, z, yaw: this.carYaw, pitch: 0, speed: 0 });
      this.input.keys.clear();
      this.input.stick = [0, 0];
      if (parking) this.nav.stream(x, z, true);
      return true;
    }
    return false;
  }
  protected override roadFree(x: number, z: number) {
    const i = indexX(x),
      k = indexZ(z);
    if (Math.min(Math.abs(x - crossX(i)), Math.abs(z - crossZ(k))) > 4.05 || this.traffic.blocked(x, z, 1.98))
      return false;
    return !parkingNear(i, k).some((p) => {
      if (Math.abs(x - p.x) > 5 || Math.abs(z - p.z) > 5) return false;
      const vertical = p.yaw === Math.PI;
      const dx = Math.max(0, Math.abs(x - p.x) - (vertical ? 1 : 2.5)),
        dz = Math.max(0, Math.abs(z - p.z) - (vertical ? 2.5 : 1));
      return dx * dx + dz * dz < 1.98 ** 2;
    });
  }
}
