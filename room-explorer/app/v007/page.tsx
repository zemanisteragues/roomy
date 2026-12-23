import plans from '../../public/rebuilt/index.json';
import type { Plan } from '../../lib/v001/types';
import Boston from '../../components/v006/Boston';
import '../v001/viewer.css';
import '../v004/atlas.css';
import '../v005/boston.css';
import '../v006/terrain.css';
import './roam.css';

export const metadata = {
  title: 'Roam v007 — Living Boston',
  description: 'Walk or drive from Beacon Hill to Columbia Point across a continuous Boston landscape.',
};
export default function Page() {
  return <Boston v007 plans={plans as unknown as Plan[]} />;
}
