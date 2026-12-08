import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SignJWT, createRemoteJWKSet, jwtVerify } from 'jose';
import { getRoster } from './db';
import { emailKey } from './person';
import { Leader } from './types';

const COOKIE = 'rym_session';
const MAX_AGE = 60 * 60 * 24 * 30;
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export type Access = 'leader' | 'markAll' | 'admin' | 'superAdmin';
export class AuthError extends Error {
  constructor(message: string, public status: 401 | 403) {
    super(message);
  }
}

export function can(me: Leader, access: Access): boolean {
  if (access === 'leader' || me.isSuperAdmin) return true;
  if (access === 'superAdmin') return false;
  return !!me.isFoldCoordinator || (access === 'markAll' && !!me.isExecutive);
}

function secret() {
  const s = process.env.SESSION_SECRET || '';
  if (s.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 characters');
  return new TextEncoder().encode(s);
}

/** No sign-up: only an email already linked to a leader gets in. SUPER_ADMIN_EMAIL always opens the Super Admin's account, so they can't be locked out. */
async function leaderForEmail(email: string): Promise<Leader | undefined> {
  const key = emailKey(email);
  if (!key) return undefined;
  const { leaders } = await getRoster();
  return (
    leaders.find(l => emailKey(l.email) === key) ||
    (key === emailKey(process.env.SUPER_ADMIN_EMAIL) ? leaders.find(l => l.isSuperAdmin) : undefined)
  );
}

export async function signIn(credential: unknown): Promise<Leader> {
  const audience = process.env.GOOGLE_CLIENT_ID;
  if (!audience) throw new Error('Google sign-in is not set up yet');
  const { payload } = await jwtVerify(String(credential), googleKeys, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience,
    algorithms: ['RS256'],
  }).catch(() => {
    throw new AuthError('Google sign-in failed. Please try again.', 401);
  });
  const email = payload.email_verified === true && typeof payload.email === 'string' ? payload.email : '';
  const leader = await leaderForEmail(email);
  if (!leader) throw new AuthError(`${email || 'This account'} is not linked to a fold leader. Try another Google account, or ask your admin to link this one.`, 403);

  const token = await new SignJWT({ email }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(secret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: MAX_AGE });
  return leader;
}

export async function signOut() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in leader, looked up fresh each time so unlinking an email or removing a role applies immediately. Throws if not allowed. */
export async function requireAccess(access: Access = 'leader'): Promise<Leader> {
  const token = (await cookies()).get(COOKIE)?.value;
  const session = token ? await jwtVerify(token, secret(), { algorithms: ['HS256'] }).catch(() => null) : null;
  const me = session ? await leaderForEmail(String(session.payload.email || '')) : undefined;
  if (!me) throw new AuthError('Please sign in', 401);
  if (!can(me, access)) throw new AuthError('You do not have access to this', 403);
  return me;
}

/** Records a fold leader may see: ones filed under their fold, or about someone now in it. */
export function inMyFold<T extends { leaderId: string; personId?: string }>(me: Leader, rows: T[]): T[] {
  const ids = new Set([me.personId, ...me.members.map(m => m.personId)].filter(Boolean));
  return rows.filter(r => r.leaderId === me.id || (!!r.personId && ids.has(r.personId)));
}

export const errorResponse = (error: any, fallback: string, status = 400) =>
  NextResponse.json({ error: error?.message || fallback }, { status: error instanceof AuthError ? error.status : status });
