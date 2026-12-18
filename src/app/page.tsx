import { getCurrentUser } from '@/lib/session';
import { getState } from '@/lib/actions';
import TrackerApp from '@/components/TrackerApp';

export const dynamic = 'force-dynamic';

export default async function Home() {
  await getCurrentUser();
  const state = await getState();
  return <TrackerApp initial={state} />;
}
