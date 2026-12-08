import { NextRequest, NextResponse } from 'next/server';
import { getRoster, addLeader, addMember, updatePerson, assignMember, removeMember, setLeaderExecutive, setLeaderFoldCoordinator, promoteToLeader, demoteLeaderToMember } from '@/lib/db';
import { Access, can, errorResponse, requireAccess } from '@/lib/auth';

export async function GET() {
  try {
    const me = await requireAccess();
    if (!can(me, 'markAll')) return NextResponse.json({ leaders: [me], unassigned: [] });
    const data = await getRoster();
    if (!can(me, 'superAdmin')) data.leaders = data.leaders.map(l => ({ ...l, email: undefined }));
    return NextResponse.json(data);
  } catch (error) {
    return errorResponse(error, 'Failed to fetch roster', 500);
  }
}

const ACTIONS: Record<string, [Access, (body: any) => Promise<{ ok: boolean }>]> = {
  addMember: ['admin', addMember],
  updatePerson: ['admin', updatePerson],
  assignMember: ['admin', assignMember],
  removeMember: ['admin', removeMember],
  addLeader: ['superAdmin', addLeader],
  setExecutive: ['superAdmin', setLeaderExecutive],
  setFoldCoordinator: ['superAdmin', setLeaderFoldCoordinator],
  promoteToLeader: ['superAdmin', promoteToLeader],
  demoteLeader: ['superAdmin', demoteLeaderToMember],
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const entry = Object.hasOwn(ACTIONS, body.action) ? ACTIONS[body.action] : null;
    const me = await requireAccess(entry?.[0] ?? 'superAdmin');
    if (!entry) return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    // The email decides who can sign in as that leader, so only the Super Admin may change it.
    if (!can(me, 'superAdmin')) delete body.email;
    return NextResponse.json(await entry[1](body));
  } catch (error) {
    return errorResponse(error, 'Operation failed');
  }
}
