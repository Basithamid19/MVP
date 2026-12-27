import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { stripe } from '@/lib/stripe';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  // NextResponse.redirect requires an ABSOLUTE URL — a relative '/login' throws
  // ERR_INVALID_URL (500). Resolve a base from NEXTAUTH_URL, falling back to the
  // request's own origin so the callback never crashes if the env is unset.
  const base = process.env.NEXTAUTH_URL ?? new URL(request.url).origin;

  const session = await auth();
  if (!session?.user || (session.user as any).role !== 'PROVIDER') {
    return NextResponse.redirect(new URL('/login', base));
  }

  const userId = (session.user as any).id;
  const provider = await prisma.providerProfile.findUnique({
    where: { userId },
    select: { stripeAccountId: true, stripeOnboarded: true },
  });

  // stripeOnboarded gates quoting, quote acceptance and checkout, so it must
  // mean "this account can actually take destination charges AND be paid out":
  // charges_enabled && payouts_enabled. The previous check (details submitted,
  // nothing currently due) could be true while Stripe still had the account
  // under review, which left bookings stuck at checkout. The flag is written
  // both ways so an account Stripe later restricts stops taking new bookings.
  let status = 'pending';
  if (provider?.stripeAccountId) {
    try {
      const account = await stripe.accounts.retrieve(provider.stripeAccountId);
      const ready = !!account.charges_enabled && !!account.payouts_enabled;
      status = ready ? 'ready' : 'pending';
      if (ready !== provider.stripeOnboarded) {
        await prisma.providerProfile.update({
          where: { userId },
          data: { stripeOnboarded: ready },
          select: { id: true },
        });
      }
    } catch (err) {
      console.error('[stripe-connect/callback] account check failed:', err);
      status = 'error';
    }
  }

  const url = new URL('/provider/earnings', base);
  url.searchParams.set('stripe', status);
  return NextResponse.redirect(url);
}
