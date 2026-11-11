import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { loadUserTaskViewDepartmentIds } from '@/lib/task-department-access';
import { TasksClient } from './_components/tasks-client';

export default async function TasksPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  // Departments whose tasks this user may view (PM grants) — their people appear in the assignee filter.
  const taskViewDepartmentIds = await loadUserTaskViewDepartmentIds((session.user as any).id);
  return (
    <Suspense fallback={<div className="h-40 bg-muted rounded-lg animate-pulse" />}>
      <TasksClient user={session.user as any} taskViewDepartmentIds={taskViewDepartmentIds} />
    </Suspense>
  );
}
