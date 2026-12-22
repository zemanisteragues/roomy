import plans from '../../public/rebuilt/index.json';
import type { Plan } from '../../lib/v001/types';
import Boston from '../../components/v002/Boston';
import './boston.css';

export const metadata = {
  title: 'Roam v002 — Back Bay, Boston',
  description: 'Explore Newbury Street, take an elevator and visit a reconstructed apartment.',
};
export default function Page() {
  return <Boston room={plans.find((plan) => plan.id === 'daylight') as unknown as Plan} />;
}
