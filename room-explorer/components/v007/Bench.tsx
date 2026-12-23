'use client';
import { Armchair, Footprints } from 'lucide-react';
import type { Journey } from '../../lib/v005/journey';
import { currentSeat, nearbyBench, sit, stand } from '../../lib/v007/bench';

export default function Bench({ j }: { j: Journey }) {
  const seated = currentSeat(j);
  if (!seated && !nearbyBench(j)) return null;
  return (
    <button className="bench7 frost" onClick={() => (seated ? stand(j) : sit(j))}>
      {seated ? (
        <>
          <Footprints /> Stand up
        </>
      ) : (
        <>
          <Armchair /> Sit on bench
        </>
      )}
    </button>
  );
}
