import { NextRequest, NextResponse } from 'next/server';
import {
  getState,
  register,
  isAdminKey,
  startCountdown,
  addTime,
  reopen,
  listParticipants,
  removeParticipant,
  runPairing,
  resendFailed,
  resetAll,
  findPartner,
} from '@/lib/christmas';

export const dynamic = 'force-dynamic';
export const maxDuration = 300; // pairing sends SMS inline

export async function GET() {
  try {
    return NextResponse.json(await getState());
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to load' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.action === 'register') return NextResponse.json(await register(body));
    if (body.action === 'lookup') return NextResponse.json(await findPartner(body.token));

    if (!isAdminKey(body.key)) return NextResponse.json({ error: 'Invalid admin passcode' }, { status: 401 });
    switch (body.action) {
      case 'list': return NextResponse.json(await listParticipants());
      case 'start': return NextResponse.json(await startCountdown());
      case 'addTime': return NextResponse.json(await addTime(body.hours));
      case 'reopen': return NextResponse.json(await reopen(body.hours));
      case 'remove': return NextResponse.json(await removeParticipant(body.phone));
      case 'pair': return NextResponse.json(await runPairing());
      case 'resend': return NextResponse.json(await resendFailed());
      case 'reset': return NextResponse.json(await resetAll());
      default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Request failed' }, { status: 400 });
  }
}
