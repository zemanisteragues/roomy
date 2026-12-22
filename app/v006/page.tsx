import plans from '../../public/rebuilt/index.json';
import type { Plan } from '../../lib/v001/types';
import Boston from '../../components/v006/Boston';
import '../v001/viewer.css';
import '../v004/atlas.css';
import '../v005/boston.css';
import './terrain.css';

export const metadata = {
  title: 'Roam v006 — Boston from hill to harbor',
  description: 'Walk or drive from Beacon Hill to Columbia Point across a continuous Boston landscape.',
};
export default function Page() {
  return <Boston plans={plans as unknown as Plan[]} />;
}
