import { NextRequest, NextResponse } from 'next/server';
import { AuthError, errorResponse, requireAccess, signIn, signOut } from '@/lib/auth';

/** Who is signed in. When nobody is, returns what the Google button needs. */
export async function GET() {
  try {
    return NextResponse.json({ leader: await requireAccess() });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ leader: null, clientId: process.env.GOOGLE_CLIENT_ID || '' });
    return errorResponse(error, 'Failed to check sign-in', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { credential } = await req.json();
    return NextResponse.json({ leader: await signIn(credential) });
  } catch (error) {
    return errorResponse(error, 'Sign-in failed');
  }
}

export async function DELETE() {
  await signOut();
  return NextResponse.json({ ok: true });
}
