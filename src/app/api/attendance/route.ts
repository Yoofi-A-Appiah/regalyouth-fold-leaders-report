import { NextRequest, NextResponse } from 'next/server';
import { can, errorResponse, inMyFold, requireAccess } from '@/lib/auth';
import { getAttendance, markAttendance } from '@/lib/db';

export async function GET(req: NextRequest) {
  try {
    const me = await requireAccess();
    const { searchParams } = new URL(req.url);
    const eventId = searchParams.get('eventId') || undefined;
    const leaderId = searchParams.get('leaderId') || undefined;

    // No eventId -> full attendance history, used by the admin analytics tab.
    const data = await getAttendance(eventId, leaderId);
    return NextResponse.json(can(me, 'markAll') ? data : { attendance: inMyFold(me, data.attendance) });
  } catch (error: any) {
    return errorResponse(error, 'Failed to fetch attendance', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const me = await requireAccess();
    const body = await req.json();
    if (body.leaderId !== me.id) await requireAccess('markAll');
    const res = await markAttendance({ ...body, eventId: String(body.eventId) });
    return NextResponse.json(res);
  } catch (error: any) {
    return errorResponse(error, 'Attendance operation failed', 400);
  }
}
