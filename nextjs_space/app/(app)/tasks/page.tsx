import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TasksClient } from './_components/tasks-client';

export default async function TasksPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  return (
    <Suspense fallback={<div className="h-40 bg-muted rounded-lg animate-pulse" />}>
      <TasksClient user={session.user as any} />
    </Suspense>
  );
}
