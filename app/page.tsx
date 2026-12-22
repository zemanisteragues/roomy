import Explorer from '../components/Explorer';
import samples from '../public/scenes/index.json';
import type { Space } from '../lib/navigation';

export default function Page() {
  return <Explorer samples={samples as Space[]} />;
}
