import { NextResponse } from 'next/server';

// Demo-data endpoints (POST /api/bootstrap, POST /api/admin/seed) create
// accounts with a known password and placeholder providers. They must never
// run against production by accident: in a production build they refuse
// unless the operator deliberately sets ALLOW_DEMO_SEED=true.
// (Vercel previews also run with NODE_ENV=production, so they need the flag.)
export function demoSeedDisabledResponse(): NextResponse | null {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    return NextResponse.json(
      { error: 'Demo seeding is disabled in production. Set ALLOW_DEMO_SEED=true to enable it deliberately.' },
      { status: 403 },
    );
  }
  return null;
}
