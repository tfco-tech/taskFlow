import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { TeamClient } from './_components/team-client';

export default async function TeamPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  return <TeamClient />;
}
