import { redirect } from 'next/navigation';

/** Legacy URL — "My tasks" is now a scope filter on /tasks. */
export default function MyTasksPage() {
  redirect('/tasks?scope=assigned');
}
