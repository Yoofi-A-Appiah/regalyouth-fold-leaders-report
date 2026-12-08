import { randomUUID } from 'crypto';
import { MongoClient, Db } from 'mongodb';
import { Leader, Member, Submission, PrayerRequest, NeedsInfoItem, EventItem, AttendanceRecord, AdminStats, ExecResource, PersonDetails, UpdatePersonPayload } from './types';
import { INITIAL_LEADERS, INITIAL_UNASSIGNED, INITIAL_EVENTS } from './seed-data';
import { currentPeriodKey } from './period';
import { emailKey, personKey } from './person';

// In-Memory Fallback Store (active if MONGODB_URI is not set or has placeholders)
const withId = <T extends object>(p: T) => ({ ...p, personId: randomUUID() as string });
class MemoryStore {
  leaders: Leader[] = INITIAL_LEADERS.map(l => withId({ ...l, members: l.members.map(withId) }));
  unassigned: Member[] = INITIAL_UNASSIGNED.map(withId);
  submissions: Submission[] = [];
  prayerList: PrayerRequest[] = [];
  needsInfoList: NeedsInfoItem[] = [];
  events: EventItem[] = JSON.parse(JSON.stringify(INITIAL_EVENTS));
  attendance: AttendanceRecord[] = [];
  resources: ExecResource[] = [];
}

const globalForStore = globalThis as unknown as {
  __rymStore?: MemoryStore;
  __mongoClientPromise?: Promise<MongoClient>;
};

const memStore = globalForStore.__rymStore ?? (globalForStore.__rymStore = new MemoryStore());

function getMongoClientPromise(): Promise<MongoClient> | null {
  const uri = process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri || uri.includes('<db_username>') || uri.includes('<db_password>')) {
    return null;
  }

  if (!globalForStore.__mongoClientPromise) {
    const client = new MongoClient(uri);
    globalForStore.__mongoClientPromise = client.connect();
  }
  return globalForStore.__mongoClientPromise;
}

export async function getDb(): Promise<Db | null> {
  const promise = getMongoClientPromise();
  if (!promise) return null;
  try {
    const client = await promise;
    return client.db('regalyouth');
  } catch (err) {
    console.error('MongoDB connection error, falling back to local store:', err);
    return null;
  }
}

/** The editable details of a person. Use wherever a person is read or moved so nothing gets dropped. */
function pickDetails(d: any) {
  return {
    phone: d.phone || '',
    birthday: d.birthday || '',
    gender: d.gender || '',
    location: d.location || '',
    occupation: d.occupation || '',
    emergencyContact: d.emergencyContact || '',
  };
}

/** Everything that must travel with a person when they move between folds and roles. */
const pickPerson = (d: any) => ({ personId: (d.personId || '') as string, name: d.name as string, ...pickDetails(d) });

// Ensure database is initialized with seed data if empty
let isInitialized = false;
export async function initDb() {
  const db = await getDb();
  if (!db) return { ok: true, mode: 'in-memory' };

  if (isInitialized) return { ok: true, mode: 'mongodb' };

  try {
    const leadersCol = db.collection('leaders');
    const count = await leadersCol.countDocuments();
    if (count === 0) {
      // Seed leaders and their members
      await leadersCol.insertMany(
        INITIAL_LEADERS.map(l => ({
          id: l.id,
          personId: randomUUID(),
          name: l.name,
          addedAt: new Date().toISOString(),
          members: l.members.map(m => ({
            personId: randomUUID(),
            name: m.name,
            phone: m.phone || '',
            leaderId: l.id,
            addedAt: new Date().toISOString(),
          })),
        }))
      );

      // Seed unassigned members
      if (INITIAL_UNASSIGNED.length > 0) {
        await db.collection('unassigned').insertMany(
          INITIAL_UNASSIGNED.map(m => ({
            personId: randomUUID(),
            name: m.name,
            phone: m.phone || '',
            leaderId: '',
            addedAt: new Date().toISOString(),
          }))
        );
      }

      // Seed events
      if (INITIAL_EVENTS.length > 0) {
        await db.collection('events').insertMany(
          INITIAL_EVENTS.map(ev => ({
            id: ev.id,
            name: ev.name,
            type: ev.type,
            date: ev.date,
            createdAt: ev.createdAt,
            createdBy: ev.createdBy || 'admin',
          }))
        );
      }
    }

    isInitialized = true;
    return { ok: true, mode: 'mongodb' };
  } catch (err) {
    console.error('Error initializing MongoDB tables:', err);
    return { ok: true, mode: 'in-memory' };
  }
}

// ──────────────── ROSTER ────────────────
export async function getRoster(): Promise<{ leaders: Leader[]; unassigned: Member[] }> {
  const db = await getDb();
  if (!db) {
    return { leaders: memStore.leaders, unassigned: memStore.unassigned };
  }

  await initDb();
  const [leadersDocs, unassignedDocs] = await Promise.all([
    db.collection('leaders').find({}).sort({ id: 1 }).toArray(),
    db.collection('unassigned').find({}).sort({ name: 1 }).toArray(),
  ]);

  const leaders: Leader[] = leadersDocs.map(doc => ({
    id: doc.id,
    ...pickPerson(doc),
    addedAt: doc.addedAt,
    email: doc.email || '',
    isExecutive: !!doc.isExecutive,
    isSuperAdmin: !!doc.isSuperAdmin,
    isFoldCoordinator: !!doc.isFoldCoordinator,
    members: (doc.members || []).map((m: any) => ({
      ...pickPerson(m),
      leaderId: doc.id,
      addedAt: m.addedAt,
    })),
  }));

  const unassigned: Member[] = unassignedDocs.map(doc => ({
    ...pickPerson(doc),
    leaderId: '',
    addedAt: doc.addedAt,
  }));

  return { leaders, unassigned };
}

export async function addLeader(data: { id: string; name: string }): Promise<{ ok: boolean }> {
  const db = await getDb();
  const id = data.id.trim().toUpperCase();
  const name = data.name.trim();

  if (!db) {
    if (memStore.leaders.some(l => l.id.toLowerCase() === id.toLowerCase())) {
      throw new Error('Leader with this ID already exists');
    }
    memStore.leaders.push({ id, personId: randomUUID(), name, members: [] });
    return { ok: true };
  }

  await initDb();
  const existing = await db.collection('leaders').findOne({ id });
  if (existing) throw new Error('Leader with this ID already exists');

  await db.collection('leaders').insertOne({
    id,
    personId: randomUUID(),
    name,
    addedAt: new Date().toISOString(),
    members: [],
  });
  return { ok: true };
}

export async function setLeaderExecutive(data: { leaderId: string; isExecutive: boolean }): Promise<{ ok: boolean }> {
  const db = await getDb();
  const leaderId = data.leaderId.trim().toUpperCase();

  if (!db) {
    const leader = memStore.leaders.find(l => l.id === leaderId);
    if (!leader) throw new Error('Leader not found');
    leader.isExecutive = data.isExecutive;
    return { ok: true };
  }

  await initDb();
  const res = await db.collection('leaders').updateOne({ id: leaderId }, { $set: { isExecutive: data.isExecutive } });
  if (res.matchedCount === 0) throw new Error('Leader not found');
  return { ok: true };
}

// Super Admin is set by hand directly in MongoDB (exactly one person, not an app feature):
//   db.leaders.updateOne({ id: "FL-XXX" }, { $set: { isSuperAdmin: true } })
// No endpoint mutates it -- getRoster() below just reads whatever is already there.

export async function setLeaderFoldCoordinator(data: { leaderId: string; isFoldCoordinator: boolean }): Promise<{ ok: boolean }> {
  const db = await getDb();
  const leaderId = data.leaderId.trim().toUpperCase();

  if (!db) {
    const leader = memStore.leaders.find(l => l.id === leaderId);
    if (!leader) throw new Error('Leader not found');
    leader.isFoldCoordinator = data.isFoldCoordinator;
    return { ok: true };
  }

  await initDb();
  const res = await db.collection('leaders').updateOne({ id: leaderId }, { $set: { isFoldCoordinator: data.isFoldCoordinator } });
  if (res.matchedCount === 0) throw new Error('Leader not found');
  return { ok: true };
}

export async function addMember(data: { name: string; phone?: string; leaderId?: string }): Promise<{ ok: boolean }> {
  const db = await getDb();
  const name = data.name.trim();
  const phone = data.phone?.trim() || '';
  const leaderId = data.leaderId?.trim() || '';
  const member = { personId: randomUUID(), name, phone, leaderId, addedAt: new Date().toISOString() };
  // Two people may share a name; same name and same phone is a double entry.
  const isSame = (m: any) => m.name.toLowerCase() === name.toLowerCase() && (m.phone || '') === phone;

  if (!db) {
    const leader = memStore.leaders.find(l => l.id === leaderId);
    if (leaderId && !leader) throw new Error('Fold leader not found');
    if (leader?.members.some(isSame)) throw new Error('Member already exists in this fold');
    (leader ? leader.members : memStore.unassigned).push(member);
    return { ok: true };
  }

  await initDb();
  if (leaderId) {
    const leader = await db.collection('leaders').findOne({ id: leaderId });
    if (!leader) throw new Error('Fold leader not found');
    if ((leader.members || []).some(isSame)) throw new Error('Member already exists in this fold');
    await db.collection('leaders').updateOne({ id: leaderId }, { $push: { members: member } as any });
  } else {
    await db.collection('unassigned').insertOne(member);
  }
  return { ok: true };
}

function requirePersonId(id: unknown): string {
  if (typeof id !== 'string' || !id) throw new Error('Refresh the page and try again');
  return id;
}

/** Finds a member (not a leader) by ID, in whichever fold they are in. foldId '' = unassigned. */
async function findMember(db: Db | null, personId: string): Promise<{ foldId: string; member: any }> {
  const leader = db
    ? await db.collection('leaders').findOne({ 'members.personId': personId })
    : memStore.leaders.find(l => l.members.some(m => m.personId === personId));
  const member = leader
    ? leader.members.find((m: any) => m.personId === personId)
    : db
      ? await db.collection('unassigned').findOne({ personId })
      : memStore.unassigned.find(m => m.personId === personId);
  if (!member) throw new Error('Member not found. Refresh the page and try again.');
  return { foldId: leader?.id || '', member };
}

async function pullMember(db: Db | null, foldId: string, personId: string) {
  if (!db) {
    const keep = (m: Member) => m.personId !== personId;
    const leader = memStore.leaders.find(l => l.id === foldId);
    if (leader) leader.members = leader.members.filter(keep);
    else memStore.unassigned = memStore.unassigned.filter(keep);
  } else if (foldId) {
    await db.collection('leaders').updateOne({ id: foldId }, { $pull: { members: { personId } } } as any);
  } else {
    await db.collection('unassigned').deleteOne({ personId });
  }
}

const RECORD_COLLECTIONS = ['attendance', 'submissions', 'prayerList', 'needsInfoList'] as const;

export async function updatePerson(data: UpdatePersonPayload): Promise<{ ok: boolean }> {
  const personId = requirePersonId(data.personId);
  const name = String(data.name || '').trim().replace(/\s+/g, ' ');
  if (!name || name.length > 80) throw new Error('Enter a name');
  const details = pickDetails(data.details || {});
  for (const k of Object.keys(details) as (keyof PersonDetails)[]) details[k] = String(details[k]).trim().slice(0, 200);
  if (details.birthday && (!/^\d{4}-\d{2}-\d{2}$/.test(details.birthday) || details.birthday > new Date().toISOString().slice(0, 10))) {
    throw new Error('Enter a valid birthday');
  }
  if (!['', 'male', 'female'].includes(details.gender)) throw new Error('Select a valid gender');

  const set = { name, ...details };
  const db = await getDb();
  // Only leaders sign in, so an email is only ever stored on a leader.
  const leaderSet: typeof set & { email?: string } = { ...set };
  if (data.email !== undefined) {
    const email = String(data.email).trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email');
    const { leaders } = await getRoster();
    const other = email && leaders.find(l => l.personId !== personId && emailKey(l.email) === emailKey(email));
    if (other) throw new Error(`That email is already linked to ${other.name}`);
    leaderSet.email = email;
  }
  if (!db) {
    const leader = memStore.leaders.find(l => l.personId === personId);
    const person = leader ?? (await findMember(db, personId)).member;
    const oldName = person.name;
    Object.assign(person, leader ? leaderSet : set);
    for (const c of RECORD_COLLECTIONS) {
      for (const r of memStore[c]) {
        if (r.personId === personId) r.memberName = name;
        if (leader && r.leaderId === leader.id && r.leaderName === oldName) r.leaderName = name;
      }
    }
    return { ok: true };
  }

  await initDb();
  const leader = await db.collection('leaders').findOneAndUpdate({ personId }, { $set: leaderSet }); // returns the old document
  let oldName = leader?.name;
  if (!leader) {
    const { foldId, member } = await findMember(db, personId);
    oldName = member.name;
    const res = foldId
      ? await db.collection('leaders').updateOne(
          { id: foldId, 'members.personId': personId },
          { $set: Object.fromEntries(Object.entries(set).map(([k, v]) => [`members.$.${k}`, v])) }
        )
      : await db.collection('unassigned').updateOne({ personId }, { $set: set });
    if (!res.matchedCount) throw new Error('Member not found. Refresh the page and try again.');
  }
  // Records store the name for display only; keep it current.
  if (oldName !== name) {
    for (const c of RECORD_COLLECTIONS) {
      await db.collection(c).updateMany({ personId }, { $set: { memberName: name } });
      if (leader) await db.collection(c).updateMany({ leaderId: leader.id, leaderName: oldName }, { $set: { leaderName: name } });
    }
  }
  return { ok: true };
}

export async function assignMember(data: { personId: string; toLeaderId?: string }): Promise<{ ok: boolean }> {
  const personId = requirePersonId(data.personId);
  const toLeaderId = data.toLeaderId?.trim() || '';
  const db = await getDb();
  if (db) await initDb();

  const { foldId, member } = await findMember(db, personId);
  if (foldId === toLeaderId) return { ok: true };
  const moved = { ...pickPerson(member), leaderId: toLeaderId, addedAt: member.addedAt || new Date().toISOString() };

  // Add to the new fold before removing from the old one, so a failure can't lose the person.
  if (!db) {
    const to = memStore.leaders.find(l => l.id === toLeaderId);
    if (toLeaderId && !to) throw new Error('Fold leader not found');
    (to ? to.members : memStore.unassigned).push(moved);
  } else if (toLeaderId) {
    const res = await db.collection('leaders').updateOne({ id: toLeaderId }, { $push: { members: moved } as any });
    if (!res.matchedCount) throw new Error('Fold leader not found');
  } else {
    await db.collection('unassigned').insertOne(moved);
  }
  await pullMember(db, foldId, personId);
  return { ok: true };
}

export async function removeMember(data: { personId: string }): Promise<{ ok: boolean }> {
  const personId = requirePersonId(data.personId);
  const db = await getDb();
  if (db) await initDb();
  const { foldId } = await findMember(db, personId);
  await pullMember(db, foldId, personId);
  return { ok: true };
}

export async function promoteToLeader(data: { personId: string; newLeaderId: string }): Promise<{ ok: boolean }> {
  const personId = requirePersonId(data.personId);
  const newLeaderId = data.newLeaderId.trim().toUpperCase();
  if (!newLeaderId) throw new Error('New leader ID is required');
  const db = await getDb();
  if (db) await initDb();

  const { foldId, member } = await findMember(db, personId);
  const taken = db
    ? await db.collection('leaders').findOne({ id: newLeaderId })
    : memStore.leaders.find(l => l.id === newLeaderId);
  if (taken) throw new Error('A leader with this ID already exists');

  const leader = { id: newLeaderId, ...pickPerson(member), addedAt: new Date().toISOString(), members: [] };
  if (db) await db.collection('leaders').insertOne(leader);
  else memStore.leaders.push(leader);
  await pullMember(db, foldId, personId);
  return { ok: true };
}

export async function demoteLeaderToMember(data: {
  leaderId: string;
  toLeaderId?: string;
}): Promise<{ ok: boolean }> {
  const db = await getDb();
  const leaderId = data.leaderId.trim().toUpperCase();
  const toLeaderId = data.toLeaderId?.trim().toUpperCase() || '';

  if (!db) {
    const leaderIdx = memStore.leaders.findIndex(l => l.id === leaderId);
    if (leaderIdx === -1) throw new Error('Leader not found');
    const [leader] = memStore.leaders.splice(leaderIdx, 1);
    for (const m of leader.members) {
      memStore.unassigned.push({ ...m, leaderId: '' });
    }
    const newMember: Member = { ...pickPerson(leader), leaderId: '' };
    if (toLeaderId) {
      const toLead = memStore.leaders.find(l => l.id === toLeaderId);
      if (toLead) toLead.members.push({ ...newMember, leaderId: toLeaderId });
      else memStore.unassigned.push(newMember);
    } else {
      memStore.unassigned.push(newMember);
    }
    return { ok: true };
  }

  await initDb();
  const leaderDoc = await db.collection('leaders').findOne({ id: leaderId });
  if (!leaderDoc) throw new Error('Leader not found');
  const foldMembers: any[] = leaderDoc.members || [];

  await db.collection('leaders').deleteOne({ id: leaderId });

  const ops: Promise<any>[] = [];
  if (foldMembers.length > 0) {
    ops.push(
      db.collection('unassigned').insertMany(
        foldMembers.map((m: any) => ({
          ...pickPerson(m),
          leaderId: '',
          addedAt: m.addedAt || new Date().toISOString(),
        }))
      )
    );
  }

  const demotedEntry = { ...pickPerson(leaderDoc), addedAt: new Date().toISOString() };
  if (toLeaderId) {
    const toLead = await db.collection('leaders').findOne({ id: toLeaderId });
    if (toLead) {
      ops.push(
        db.collection('leaders').updateOne(
          { id: toLeaderId },
          { $push: { members: { ...demotedEntry, leaderId: toLeaderId } } } as any
        )
      );
    } else {
      ops.push(db.collection('unassigned').insertOne({ ...demotedEntry, leaderId: '' }));
    }
  } else {
    ops.push(db.collection('unassigned').insertOne({ ...demotedEntry, leaderId: '' }));
  }
  await Promise.all(ops);
  return { ok: true };
}

// ──────────────── SUBMISSIONS ────────────────
export async function getSubmissions(period?: string): Promise<{ submissions: Submission[] }> {
  const db = await getDb();
  if (!db) {
    const filtered = period
      ? memStore.submissions.filter(s => s.period === period)
      : memStore.submissions;
    return { submissions: filtered };
  }

  await initDb();
  const filter: any = {};
  if (period) filter.period = period;

  const docs = await db.collection('submissions').find(filter).sort({ submittedAt: -1 }).toArray();
  const submissions: Submission[] = docs.map(d => ({
    id: d._id.toString() as any,
    submittedAt: d.submittedAt,
    period: d.period,
    leaderId: d.leaderId,
    leaderName: d.leaderName,
    personId: d.personId || '',
    memberName: d.memberName,
    memberPhone: d.memberPhone || '',
    date: d.date,
    type: d.type,
    context: d.context || '',
    method: d.method || '',
    response: d.response || '',
    prayerNeeds: d.prayerNeeds || '',
    reason: d.reason || '',
    observations: d.observations || '',
    outcomes: d.outcomes || '',
  }));

  return { submissions };
}

export async function addSubmission(data: any): Promise<{ ok: boolean }> {
  const db = await getDb();
  const type = data.type === 'visitation' ? 'visitation' : 'followup';
  const submittedAt = data.submittedAt || new Date().toISOString();
  const period = data.period || currentPeriodKey();

  const doc = {
    ...data,
    type,
    period,
    submittedAt,
  };

  if (!db) {
    memStore.submissions.unshift({ ...doc, id: Date.now() });
    return { ok: true };
  }

  await initDb();
  await db.collection('submissions').insertOne(doc);
  return { ok: true };
}

// ──────────────── ADMIN STATS ────────────────
export async function getAdminStats(): Promise<AdminStats> {
  const db = await getDb();
  const period = currentPeriodKey();

  if (!db) {
    const totalSubmissions = memStore.submissions.length;
    const thisPeriodSubs = memStore.submissions.filter(s => s.period === period);
    const leaderCounts: Record<string, number> = {};
    thisPeriodSubs.forEach(s => {
      leaderCounts[s.leaderId] = (leaderCounts[s.leaderId] || 0) + 1;
    });
    return {
      totalSubmissions,
      thisPeriodSubmissions: thisPeriodSubs.length,
      leaderCounts,
      recentSubmissions: memStore.submissions.slice(0, 10),
    };
  }

  await initDb();
  const [totalSubmissions, periodDocs, recentDocs] = await Promise.all([
    db.collection('submissions').countDocuments(),
    db.collection('submissions').find({ period }).toArray(),
    db.collection('submissions').find({}).sort({ submittedAt: -1 }).limit(10).toArray(),
  ]);

  const leaderCounts: Record<string, number> = {};
  periodDocs.forEach(d => {
    leaderCounts[d.leaderId] = (leaderCounts[d.leaderId] || 0) + 1;
  });

  const recentSubmissions: Submission[] = recentDocs.map(d => ({
    id: d._id.toString() as any,
    submittedAt: d.submittedAt,
    period: d.period,
    leaderId: d.leaderId,
    leaderName: d.leaderName,
    personId: d.personId || '',
    memberName: d.memberName,
    memberPhone: d.memberPhone || '',
    date: d.date,
    type: d.type,
    context: d.context || '',
    method: d.method || '',
    response: d.response || '',
    prayerNeeds: d.prayerNeeds || '',
    reason: d.reason || '',
    observations: d.observations || '',
    outcomes: d.outcomes || '',
  }));

  return {
    totalSubmissions,
    thisPeriodSubmissions: periodDocs.length,
    leaderCounts,
    recentSubmissions,
  };
}

/** Matches one person's entries on a fold's prayer / needs-info list. Entries never linked to an ID match by exact name. */
const samePerson = (d: { leaderId: string; personId?: string; memberName: string }) =>
  d.personId
    ? { leaderId: String(d.leaderId), personId: String(d.personId) }
    : { leaderId: String(d.leaderId), memberName: String(d.memberName), personId: { $in: ['', null] as any[] } };

// ──────────────── PRAYER LIST ────────────────
export async function getPrayerList(): Promise<{ prayerList: PrayerRequest[] }> {
  const db = await getDb();
  if (!db) {
    return { prayerList: memStore.prayerList.filter(p => p.active !== false && p.active !== 'false') };
  }

  await initDb();
  const docs = await db.collection('prayerList').find({ active: { $ne: false } }).sort({ addedAt: -1 }).toArray();
  const prayerList: PrayerRequest[] = docs.map(d => ({
    id: d._id.toString() as any,
    addedAt: d.addedAt,
    leaderId: d.leaderId,
    leaderName: d.leaderName,
    personId: d.personId || '',
    memberName: d.memberName,
    memberPhone: d.memberPhone || '',
    reason: d.reason || '',
    active: d.active,
  }));
  return { prayerList };
}

export async function addPrayerRequest(data: any): Promise<{ ok: boolean }> {
  const db = await getDb();
  const addedAt = data.addedAt || new Date().toISOString();

  if (!db) {
    memStore.prayerList = memStore.prayerList.filter(
      item => !(item.leaderId === data.leaderId && personKey(item) === personKey(data))
    );
    memStore.prayerList.unshift({
      id: Date.now(),
      addedAt,
      leaderId: data.leaderId,
      leaderName: data.leaderName,
      personId: data.personId || '',
      memberName: data.memberName,
      memberPhone: data.memberPhone || '',
      reason: data.reason || '',
      active: true,
    });
    return { ok: true };
  }

  await initDb();
  await db.collection('prayerList').deleteMany(samePerson(data));

  await db.collection('prayerList').insertOne({
    addedAt,
    leaderId: data.leaderId,
    leaderName: data.leaderName,
    personId: data.personId || '',
    memberName: data.memberName,
    memberPhone: data.memberPhone || '',
    reason: data.reason || '',
    active: true,
  });
  return { ok: true };
}

export async function removePrayerRequest(data: { leaderId: string; personId?: string; memberName: string }): Promise<{ ok: boolean }> {
  const db = await getDb();
  if (!db) {
    memStore.prayerList = memStore.prayerList.filter(
      item => !(item.leaderId === data.leaderId && personKey(item) === personKey(data))
    );
    return { ok: true };
  }

  await initDb();
  await db.collection('prayerList').deleteMany(samePerson(data));
  return { ok: true };
}

// ──────────────── NEEDS INFO LIST ────────────────
export async function getNeedsInfoList(): Promise<{ needsInfoList: NeedsInfoItem[] }> {
  const db = await getDb();
  if (!db) {
    return { needsInfoList: memStore.needsInfoList.filter(n => n.active !== false && n.active !== 'false') };
  }

  await initDb();
  const docs = await db.collection('needsInfoList').find({ active: { $ne: false } }).sort({ addedAt: -1 }).toArray();
  const needsInfoList: NeedsInfoItem[] = docs.map(d => ({
    id: d._id.toString() as any,
    addedAt: d.addedAt,
    leaderId: d.leaderId,
    leaderName: d.leaderName,
    personId: d.personId || '',
    memberName: d.memberName,
    memberPhone: d.memberPhone || '',
    reason: d.reason || '',
    active: d.active,
  }));
  return { needsInfoList };
}

export async function addNeedsInfo(data: any): Promise<{ ok: boolean }> {
  const db = await getDb();
  const addedAt = data.addedAt || new Date().toISOString();

  if (!db) {
    memStore.needsInfoList = memStore.needsInfoList.filter(
      item => !(item.leaderId === data.leaderId && personKey(item) === personKey(data))
    );
    memStore.needsInfoList.unshift({
      id: Date.now(),
      addedAt,
      leaderId: data.leaderId,
      leaderName: data.leaderName,
      personId: data.personId || '',
      memberName: data.memberName,
      memberPhone: data.memberPhone || '',
      reason: data.reason || '',
      active: true,
    });
    return { ok: true };
  }

  await initDb();
  await db.collection('needsInfoList').deleteMany(samePerson(data));

  await db.collection('needsInfoList').insertOne({
    addedAt,
    leaderId: data.leaderId,
    leaderName: data.leaderName,
    personId: data.personId || '',
    memberName: data.memberName,
    memberPhone: data.memberPhone || '',
    reason: data.reason || '',
    active: true,
  });
  return { ok: true };
}

export async function removeNeedsInfo(data: { leaderId: string; personId?: string; memberName: string }): Promise<{ ok: boolean }> {
  const db = await getDb();
  if (!db) {
    memStore.needsInfoList = memStore.needsInfoList.filter(
      item => !(item.leaderId === data.leaderId && personKey(item) === personKey(data))
    );
    return { ok: true };
  }

  await initDb();
  await db.collection('needsInfoList').deleteMany(samePerson(data));
  return { ok: true };
}

// ──────────────── EVENTS ────────────────
export async function getEvents(): Promise<{ events: EventItem[] }> {
  const db = await getDb();
  if (!db) {
    return { events: memStore.events };
  }

  await initDb();
  const docs = await db.collection('events').find({}).sort({ date: -1 }).toArray();
  const events: EventItem[] = docs.map(d => ({
    id: d.id,
    name: d.name,
    type: d.type || 'OT',
    date: d.date,
    createdAt: d.createdAt,
    createdBy: d.createdBy || 'admin',
  }));
  return { events };
}

export async function addEvent(data: { id?: string; name: string; type?: string; date: string; createdBy?: string }): Promise<{ ok: boolean }> {
  const db = await getDb();
  const id = data.id || `ev-${Date.now()}`;
  const createdAt = new Date().toISOString();

  const doc: EventItem = {
    id,
    name: data.name,
    type: data.type || 'OT',
    date: data.date,
    createdAt,
    createdBy: data.createdBy || 'admin',
  };

  if (!db) {
    memStore.events.unshift(doc);
    return { ok: true };
  }

  await initDb();
  await db.collection('events').insertOne(doc);
  return { ok: true };
}

export async function deleteEvent(eventId: string): Promise<{ ok: boolean }> {
  const db = await getDb();
  if (!db) {
    memStore.events = memStore.events.filter(e => e.id !== eventId);
    return { ok: true };
  }

  await initDb();
  await db.collection('events').deleteOne({ id: eventId });
  return { ok: true };
}

// ──────────────── ATTENDANCE ────────────────
export async function getAttendance(eventId?: string, leaderId?: string): Promise<{ attendance: AttendanceRecord[] }> {
  const db = await getDb();
  if (!db) {
    const filtered = memStore.attendance.filter(
      a => (!eventId || a.eventId === eventId) && (!leaderId || a.leaderId === leaderId)
    );
    return { attendance: filtered };
  }

  await initDb();
  const filter: any = {};
  if (eventId) filter.eventId = eventId;
  if (leaderId) filter.leaderId = leaderId;

  const docs = await db.collection('attendance').find(filter).toArray();
  const attendance: AttendanceRecord[] = docs.map(d => ({
    id: d._id.toString() as any,
    markedAt: d.markedAt,
    eventId: d.eventId,
    eventName: d.eventName,
    leaderId: d.leaderId,
    leaderName: d.leaderName,
    personId: d.personId || '',
    memberName: d.memberName,
    present: d.present,
    late: typeof d.late === 'boolean' ? d.late : undefined,
    isLeader: !!d.isLeader,
  }));
  return { attendance };
}

export async function markAttendance(data: {
  eventId: string;
  eventName: string;
  leaderId: string;
  leaderName: string;
  attendance: { personId?: string; memberName: string; present: boolean; late?: boolean; isLeader?: boolean }[];
  markedAt?: string;
}): Promise<{ ok: boolean }> {
  const db = await getDb();
  const markedAt = data.markedAt || new Date().toISOString();

  if (!db) {
    memStore.attendance = memStore.attendance.filter(
      a => !(a.eventId === data.eventId && a.leaderId === data.leaderId)
    );
    data.attendance.forEach(item => {
      memStore.attendance.push({
        id: Date.now() + Math.floor(Math.random() * 1000),
        markedAt,
        eventId: data.eventId,
        eventName: data.eventName,
        leaderId: data.leaderId,
        leaderName: data.leaderName,
        personId: item.personId || '',
        memberName: item.memberName,
        present: item.present,
        ...(item.present && typeof item.late === 'boolean' ? { late: item.late } : {}),
        isLeader: !!item.isLeader,
      });
    });
    return { ok: true };
  }

  await initDb();
  // Clear existing attendance for this event & fold
  await db.collection('attendance').deleteMany({
    eventId: data.eventId,
    leaderId: data.leaderId,
  });

  if (data.attendance && data.attendance.length > 0) {
    await db.collection('attendance').insertMany(
      data.attendance.map(item => ({
        markedAt,
        eventId: data.eventId,
        eventName: data.eventName,
        leaderId: data.leaderId,
        leaderName: data.leaderName,
        personId: item.personId || '',
        memberName: item.memberName,
        present: item.present,
        ...(item.present && typeof item.late === 'boolean' ? { late: item.late } : {}),
        isLeader: !!item.isLeader,
      }))
    );
  }
  return { ok: true };
}

// ──────────────── YOUTH EXECUTIVE RESOURCES ────────────────
export async function getResources(): Promise<{ resources: ExecResource[] }> {
  const db = await getDb();
  if (!db) {
    return { resources: memStore.resources };
  }

  await initDb();
  const docs = await db.collection('resources').find({}).sort({ addedAt: -1 }).toArray();
  const resources: ExecResource[] = docs.map(d => ({
    id: d.id,
    title: d.title,
    url: d.url,
    kind: d.kind || 'other',
    addedAt: d.addedAt,
  }));
  return { resources };
}

export async function addResource(data: { title: string; url: string; kind?: string }): Promise<{ ok: boolean }> {
  const db = await getDb();
  const id = `res-${Date.now()}`;
  const kind: ExecResource['kind'] =
    data.kind === 'doc' || data.kind === 'sheet' ? data.kind : /spreadsheets/.test(data.url) ? 'sheet' : /docs\.google\.com\/document/.test(data.url) ? 'doc' : 'other';

  const doc: ExecResource = {
    id,
    title: data.title.trim(),
    url: data.url.trim(),
    kind,
    addedAt: new Date().toISOString(),
  };

  if (!db) {
    memStore.resources.unshift(doc);
    return { ok: true };
  }

  await initDb();
  await db.collection('resources').insertOne(doc);
  return { ok: true };
}

export async function deleteResource(id: string): Promise<{ ok: boolean }> {
  const db = await getDb();
  if (!db) {
    memStore.resources = memStore.resources.filter(r => r.id !== id);
    return { ok: true };
  }

  await initDb();
  await db.collection('resources').deleteOne({ id });
  return { ok: true };
}
