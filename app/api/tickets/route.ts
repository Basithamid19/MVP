import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { createNotification } from '@/lib/notifications';
import { sanitizeUrls } from '@/lib/booking-lifecycle';

export const dynamic = 'force-dynamic';

// POST — file a support ticket / issue report. Lands in the AdminTicket table
// (already surfaced in the admin dashboard's tickets section). Previously the
// booking-page 'Report an issue' just alert()'d and threw the text away.
//
// Body: { subject, description, evidenceUrls?: string[] (http(s), max 10),
//         bookingId?: string }
// AdminTicket has no evidence column, so evidence links (and the booking id)
// are appended to the stored description under labelled lines — nothing the
// reporter attached is dropped. Response: { id, status }.
// For money problems on a booking prefer POST /api/disputes (it pauses
// auto-confirmation and can be resolved with a refund).
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => ({} as any));
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 200) : '';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 5000) : '';

  if (!subject || !description) {
    return NextResponse.json({ error: 'Subject and description are required' }, { status: 400 });
  }

  const evidence = sanitizeUrls(body.evidenceUrls);
  if (evidence === null) {
    return NextResponse.json({ error: 'Evidence must be up to 10 http(s) links.' }, { status: 400 });
  }
  const bookingId = typeof body.bookingId === 'string' ? body.bookingId.trim().slice(0, 64) : '';
  const fullDescription = [
    description,
    bookingId ? `Booking: ${bookingId}` : '',
    evidence.length ? `Evidence:\n${evidence.map(u => `- ${u}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n').slice(0, 8000);

  const ticket = await prisma.adminTicket.create({
    data: {
      reporterId: (session.user as any).id,
      subject,
      description: fullDescription,
      status: 'OPEN',
    },
    select: { id: true, status: true },
  });

  // Let admins know — non-fatal if notification fails.
  const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
  for (const admin of admins) {
    createNotification({
      userId: admin.id,
      type: 'status',
      title: 'New support ticket',
      body: subject,
      href: '/admin/dashboard',
    });
  }

  return NextResponse.json({ id: ticket.id, status: ticket.status });
}
