import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { DepartmentsClient } from './_components/departments-client';

import { hasAdminAccess } from '@/lib/admin-access';

export default async function DepartmentsPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (!hasAdminAccess(session.user as any)) redirect('/dashboard');
  return <DepartmentsClient />;
}
