import { createContext } from 'react';
import type { Texture } from 'three';
import type { Paint } from '../v003/buildings/materials';
import type { windowBlock } from './windowScene';

// One owner per canvas. The street loans its materials to the apartment,
// including when the street group is hidden during a visit.
export type WindowResources = {
  paint?: Paint;
  reflections?: Texture;
  block?: ReturnType<typeof windowBlock>;
};
export const WindowContext = createContext<WindowResources | null>(null);
