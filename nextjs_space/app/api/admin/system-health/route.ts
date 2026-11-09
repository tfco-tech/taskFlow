export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { hasAdminAccess } from '@/lib/admin-access';
import { getSystemHealth } from '@/lib/system-health';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!hasAdminAccess(session.user as { role?: string; isSuperAdmin?: boolean })) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const health = await getSystemHealth();
  return NextResponse.json(health, { headers: { 'Cache-Control': 'no-store' } });
}
