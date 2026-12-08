import { NextRequest, NextResponse } from 'next/server';
import { can, errorResponse, inMyFold, requireAccess } from '@/lib/auth';
import { getPrayerList, addPrayerRequest, removePrayerRequest } from '@/lib/db';

export async function GET() {
  try {
    const me = await requireAccess();
    const data = await getPrayerList();
    return NextResponse.json(can(me, 'admin') ? data : { prayerList: inMyFold(me, data.prayerList) });
  } catch (error: any) {
    return errorResponse(error, 'Failed to fetch prayer list', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const me = await requireAccess();
    // Always filed under the signed-in leader, whatever the request says.
    const body = { ...(await req.json()), leaderId: me.id, leaderName: me.name };
    const { action } = body;

    if (action === 'removePrayerRequest') {
      const res = await removePrayerRequest(body);
      return NextResponse.json(res);
    }

    const res = await addPrayerRequest(body);
    return NextResponse.json(res);
  } catch (error: any) {
    return errorResponse(error, 'Prayer request operation failed', 400);
  }
}
