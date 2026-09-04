import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { hasAdminAccess } from '@/lib/admin-access';
import { ProductsClient } from './_components/products-client';

export default async function ProductsPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (!hasAdminAccess(session.user as { role?: string; isSuperAdmin?: boolean })) {
    redirect('/dashboard');
  }

  return <ProductsClient canManage />;
}
