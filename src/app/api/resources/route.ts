import { NextRequest, NextResponse } from 'next/server';
import { errorResponse, requireAccess } from '@/lib/auth';
import { getResources, addResource, deleteResource } from '@/lib/db';

export async function GET() {
  try {
    const me = await requireAccess();
    const data = me.isExecutive || me.isSuperAdmin ? await getResources() : { resources: [] };
    return NextResponse.json(data);
  } catch (error: any) {
    return errorResponse(error, 'Failed to fetch resources', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAccess('superAdmin');
    const body = await req.json();
    const { action } = body;

    if (action === 'deleteResource') {
      const res = await deleteResource(body.id);
      return NextResponse.json(res);
    }

    const res = await addResource(body);
    return NextResponse.json(res);
  } catch (error: any) {
    return errorResponse(error, 'Resource operation failed', 400);
  }
}
