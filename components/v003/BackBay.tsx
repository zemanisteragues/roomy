'use client';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { Plan } from '../../lib/v001/types';
import { Journey } from '../../lib/v003/journey';
import { CityViewer } from '../v002/Boston';
import MapView from './Map';

const World = dynamic(() => import('./World'), { ssr: false });
export default function BackBay({ room }: { room: Plan }) {
  const [j] = useState(() => new Journey(room));
  return <CityViewer journey={j} World={World} MapView={MapView} room={room} free={j} />;
}
