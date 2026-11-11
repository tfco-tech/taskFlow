import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { resolveOfferAccessUser } from '@/lib/offer-access';
import { OfferDetailClient } from './_components/offer-detail-client';

export default async function OfferDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect('/login');
  const user = await resolveOfferAccessUser(session.user as any);
  if (!user) redirect('/dashboard');
  const { id } = await params;
  return <OfferDetailClient offerId={id} userId={user.id} />;
}
