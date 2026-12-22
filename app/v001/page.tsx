import Lab from '../../components/v001/Lab';
import type { Plan } from '../../lib/v001/types';
import plans from '../../public/rebuilt/index.json';
import './viewer.css';

export const metadata = { title: 'Roam v001 — Reconstructed rooms' };
export default function Page() {
  return <Lab samples={plans as unknown as Plan[]} />;
}
