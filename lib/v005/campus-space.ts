import { buildings, streets, bounds, land, roadWidth } from './campus';
import { fixtures } from '../../components/v005/campus/ground/fixtures';
import { createSpace } from './space';

export const { nearestStreet, onLand, obstructed, terrain, walkable, visible, campusFronts } =
  createSpace({ buildings, streets, bounds, land, roadWidth }, fixtures);
