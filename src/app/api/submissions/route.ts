import { NextRequest, NextResponse } from 'next/server';
import { can, errorResponse, inMyFold, requireAccess } from '@/lib/auth';
import { getSubmissions, addSubmission } from '@/lib/db';

export async function GET(req: NextRequest) {
  try {
    const me = await requireAccess();
    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || undefined;
    const data = await getSubmissions(period);
    return NextResponse.json(can(me, 'admin') ? data : { submissions: inMyFold(me, data.submissions) });
  } catch (error: any) {
    return errorResponse(error, 'Failed to fetch submissions', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const me = await requireAccess();
    // Always filed under the signed-in leader, whatever the request says.
    const body = { ...(await req.json()), leaderId: me.id, leaderName: me.name };
    const res = await addSubmission(body);
    return NextResponse.json(res);
  } catch (error: any) {
    return errorResponse(error, 'Failed to submit report', 400);
  }
}
