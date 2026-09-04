import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { hasAdminAccess } from '@/lib/admin-access';
import { UsersClient } from './_components/users-client';

export default async function UsersPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (!hasAdminAccess(session.user as any)) redirect('/dashboard');
  return <UsersClient />;
}
