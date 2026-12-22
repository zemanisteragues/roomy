import plans from '../../public/rebuilt/index.json';
import type { Plan } from '../../lib/v001/types';
import Explorer from '../../components/v004/Explorer';
import '../v001/viewer.css';
import './atlas.css';

export const metadata = {
  title: 'Roam v004 — Back Bay homes',
  description: 'Explore Boston’s Back Bay on foot or by car and attach 360° room photos to buildings.',
};
export default function Page() {
  return <Explorer plans={plans as unknown as Plan[]} />;
}
