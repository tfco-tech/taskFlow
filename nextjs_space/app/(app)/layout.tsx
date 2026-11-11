import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { AppFrame } from '@/components/layouts/app-frame';
import { loadOfferFlags } from '@/lib/offer-access';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  // Offer flags are read from the DB so granting /offers access works without re-login.
  const offerFlags = await loadOfferFlags((session.user as any).id);

  return (
    <AppFrame user={{ ...(session.user as any), ...offerFlags }}>
      {children}
    </AppFrame>
  );
}
