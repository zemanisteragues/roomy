import plans from '../../public/rebuilt/index.json';
import type { Plan } from '../../lib/v001/types';
import BackBay from '../../components/v003/BackBay';
import '../v002/boston.css';
import './city.css';

export const metadata = {
  title: 'Roam v003 — Explore Back Bay',
  description: 'Walk, sprint or drive through an expanding city and tour 28 Exeter.',
};
export default function Page() {
  return <BackBay room={plans.find((plan) => plan.id === 'daylight') as unknown as Plan} />;
}
