import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { TaskDetailClient } from './_components/task-detail-client';

export default async function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect('/login');
  const { id } = await params;
  return <TaskDetailClient taskId={id} user={session.user as any} />;
}
