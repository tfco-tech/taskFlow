import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { AppFrame } from '@/components/layouts/app-frame';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  return (
    <AppFrame user={session.user as any}>
      {children}
    </AppFrame>
  );
}
