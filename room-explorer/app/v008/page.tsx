import plans from '../../public/rebuilt/index.json';
import type { Plan } from '../../lib/v001/types';
import Boston from '../../components/v006/Boston';
import '../v001/viewer.css';
import '../v004/atlas.css';
import '../v005/boston.css';
import '../v006/terrain.css';
import '../v007/roam.css';
import './graphics.css';

export const metadata = {
  title: 'Roam v008 — Boston',
  description: 'Drive through Boston and explore homes reconstructed from 360° footage.',
};

export default function Page() {
  return <Boston v007 v008 plans={plans as unknown as Plan[]} />;
}
