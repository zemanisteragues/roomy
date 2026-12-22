import plans from '../../../public/rebuilt/index.json';
import type { Plan } from '../../../lib/v001/types';
import CampusExplorer from '../../../components/v005/campus/CampusExplorer';
import '../../v001/viewer.css';
import '../../v004/atlas.css';
import '../boston.css';

export const metadata = {
  title: 'Roam v005 — UMass Boston',
  description: 'Walk or drive around UMass Boston, Harbor Point and the Columbia Point waterfront.',
};
export default function Page() {
  return <CampusExplorer plans={plans as unknown as Plan[]} />;
}
