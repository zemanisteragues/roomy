import type { Campus } from '../v005/columbia';
import type { City } from './city';

export function isCity(area?: Campus): area is City {
  return !!area?.ground;
}
