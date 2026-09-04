import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { canManageNews } from '@/lib/news';
import { NewsClient } from './_components/news-client';

export default async function NewsPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const canManage = canManageNews(session.user as { role?: string; isSuperAdmin?: boolean });
  return <NewsClient canManage={canManage} />;
}
