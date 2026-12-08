import { NextRequest, NextResponse } from 'next/server';
import { can, errorResponse, inMyFold, requireAccess } from '@/lib/auth';
import { getNeedsInfoList, addNeedsInfo, removeNeedsInfo } from '@/lib/db';

export async function GET() {
  try {
    const me = await requireAccess();
    const data = await getNeedsInfoList();
    return NextResponse.json(can(me, 'admin') ? data : { needsInfoList: inMyFold(me, data.needsInfoList) });
  } catch (error: any) {
    return errorResponse(error, 'Failed to fetch needs-info list', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const me = await requireAccess();
    // Always filed under the signed-in leader, whatever the request says.
    const body = { ...(await req.json()), leaderId: me.id, leaderName: me.name };
    const { action } = body;

    if (action === 'removeNeedsInfo') {
      const res = await removeNeedsInfo(body);
      return NextResponse.json(res);
    }

    const res = await addNeedsInfo(body);
    return NextResponse.json(res);
  } catch (error: any) {
    return errorResponse(error, 'Needs-info operation failed', 400);
  }
}
