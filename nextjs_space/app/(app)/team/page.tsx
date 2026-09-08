import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { canAccessTeamTab } from '@/lib/team-access';
import { TeamClient } from './_components/team-client';

export default async function TeamPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (!canAccessTeamTab(session.user as { role?: string; isSuperAdmin?: boolean; teamAccess?: string })) {
    redirect('/dashboard');
  }
  return <TeamClient />;
}
