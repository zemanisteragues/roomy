'use client';

import { memo, useMemo } from 'react';
import { outsideBuildings } from '../../lib/v005/outskirts';
import type { Building, Entry } from '../../lib/v005/site';
import Buildings from './Buildings';

const noEntrances: Entry[] = [];

// Match the moving street window. The district renderer batches the whole
// ring and streams window and shop detail only as the player approaches.
function Outskirts({ ix, iz }: { ix: number; iz: number }) {
  const parcels = useMemo(() => {
    const lots: Building[] = [];
    for (let i = ix - 2; i <= ix + 1; i++)
      for (let j = iz - 3; j <= iz + 2; j++) lots.push(...outsideBuildings(i, j));
    return lots;
  }, [ix, iz]);
  return <Buildings buildings={parcels} entries={noEntrances} />;
}

export default memo(Outskirts);
