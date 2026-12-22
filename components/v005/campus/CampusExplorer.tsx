'use client';
import type { Plan } from '../../../lib/v001/types';
import { columbia } from '../../../lib/v005/columbia';
import Explorer from '../Explorer';

export default function CampusExplorer({ plans }: { plans: Plan[] }) {
  return <Explorer plans={plans} campus={columbia} />;
}
