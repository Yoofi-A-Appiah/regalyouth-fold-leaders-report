import { NextResponse } from 'next/server';
import { errorResponse, requireAccess } from '@/lib/auth';
import { getAdminStats } from '@/lib/db';

export async function GET() {
  try {
    await requireAccess('admin');
    const stats = await getAdminStats();
    return NextResponse.json(stats);
  } catch (error: any) {
    return errorResponse(error, 'Failed to fetch admin stats', 500);
  }
}
