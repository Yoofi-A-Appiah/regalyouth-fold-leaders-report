import { NextRequest, NextResponse } from 'next/server';
import { errorResponse, requireAccess } from '@/lib/auth';
import { getEvents, addEvent, deleteEvent } from '@/lib/db';

export async function GET() {
  try {
    await requireAccess();
    const data = await getEvents();
    return NextResponse.json(data);
  } catch (error: any) {
    return errorResponse(error, 'Failed to fetch events', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAccess('admin');
    const body = await req.json();
    const { action } = body;

    if (action === 'deleteEvent') {
      const res = await deleteEvent(body.eventId);
      return NextResponse.json(res);
    }

    const res = await addEvent(body);
    return NextResponse.json(res);
  } catch (error: any) {
    return errorResponse(error, 'Event operation failed', 400);
  }
}
