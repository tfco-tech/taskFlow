export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';

/** Public self-registration is disabled. Create users via /api/users (ADMIN / super admin). */
export async function POST() {
  return NextResponse.json(
    { error: 'Public registration is disabled. Ask an administrator to create your account.' },
    { status: 403 },
  );
}
