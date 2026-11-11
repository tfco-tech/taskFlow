import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { resolveOfferAccessUser } from '@/lib/offer-access';
import { isOfferManager } from '@/lib/offer-stages';
import { OffersClient } from './_components/offers-client';

export default async function OffersPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  const user = await resolveOfferAccessUser(session.user as any);
  if (!user) redirect('/dashboard');
  return (
    <OffersClient
      userId={user.id}
      isManager={isOfferManager(user)}
      sharesDepartment={!isOfferManager(user) && user.sharesDepartmentRequests}
      canViewAll={!isOfferManager(user) && user.canViewAllOffers}
    />
  );
}
