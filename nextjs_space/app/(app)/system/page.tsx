import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { hasAdminAccess } from '@/lib/admin-access';
import { SystemHealthClient } from './_components/system-health-client';

export default async function SystemPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (!hasAdminAccess(session.user as { role?: string; isSuperAdmin?: boolean })) {
    redirect('/dashboard');
  }

  return <SystemHealthClient />;
}
