import { randomInt, randomBytes } from 'crypto';
import { getDb, getRoster } from './db';

export type Gender = 'male' | 'female';
export interface Participant {
  _id?: unknown;
  name: string;
  gender: Gender;
  phone: string; // normalized 233XXXXXXXXX
  createdAt: string;
  token?: string; // secret kept on the registering device; reveals the partner after pairing
  group?: number; // position in the gift chain; set once paired
  giftTo?: string; // phone of the person this participant buys for
  sms?: 'sent' | 'failed';
}
interface Config {
  _id: string;
  endsAt: string | null;
  status: 'idle' | 'open' | 'pairing' | 'paired';
  pairedAt?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

let indexed = false;
async function cols() {
  const db = await getDb();
  if (!db) throw new Error('Database not configured');
  const people = db.collection<Participant>('christmas_participants');
  if (!indexed) {
    await people.createIndex({ phone: 1 }, { unique: true });
    indexed = true;
  }
  return { people, config: db.collection<Config>('christmas_config') };
}

/** Ghana numbers: 0XXXXXXXXX / 233XXXXXXXXX / +233XXXXXXXXX -> 233XXXXXXXXX, else null. */
export function normalizePhone(raw: string): string | null {
  const d = String(raw || '').replace(/\D/g, '');
  if (/^0\d{9}$/.test(d)) return '233' + d.slice(1);
  if (/^233\d{9}$/.test(d)) return d;
  return null;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** One random loop: each person buys for the next, the last buys for the first. Nobody gets themselves, and with 3+ people nobody is mutual. */
export function makeChain<T>(people: T[]): [giver: T, receiver: T][] {
  const list = shuffle(people);
  return list.map((p, i) => [p, list[(i + 1) % list.length]]);
}

/** Twilio. TWILIO_FROM is a Twilio phone number (+1...), an approved alphanumeric sender ("RegalYouth"), or a Messaging Service SID (MG...). */
async function sendSms(to: string, content: string): Promise<boolean> {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = process.env;
  if (!sid || !token || !from) {
    console.error('Twilio credentials missing');
    return false;
  }
  const form = new URLSearchParams({ To: '+' + to, Body: content });
  form.set(from.startsWith('MG') ? 'MessagingServiceSid' : 'From', from);
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64') },
      body: form,
    });
    if (!res.ok) console.error('Twilio SMS failed', res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error('Twilio SMS error', err);
    return false;
  }
}

function smsText(me: Participant, to: Participant): string {
  return `Merry Christmas ${me.name.split(' ')[0]}. For the Regal Youth exchange of gifts, you are buying a gift for ${to.name} (0${to.phone.slice(3)}). Keep it a surprise!`;
}

async function sendGiftSms(me: Participant, to: Participant) {
  const { people } = await cols();
  const ok = await sendSms(me.phone, smsText(me, to));
  await people.updateOne({ phone: me.phone }, { $set: { sms: ok ? 'sent' : 'failed' } });
}

// ──────────────── public ────────────────

export async function getState() {
  const { people, config } = await cols();
  const cfg = (await config.findOne({ _id: 'config' })) ?? { _id: 'config', endsAt: null, status: 'idle' as const };
  // Auto-pair on the first request after the deadline. Atomic claim so only one request runs it.
  if (cfg.status === 'open' && cfg.endsAt && new Date(cfg.endsAt).getTime() <= Date.now()) {
    await runPairing(['open']);
    return getState();
  }
  return { endsAt: cfg.endsAt, status: cfg.status, count: await people.countDocuments() };
}

export async function register(body: { name?: string; gender?: string; phone?: string }) {
  const name = String(body.name || '').trim().replace(/\s+/g, ' ');
  const gender = body.gender;
  const phone = normalizePhone(body.phone || '');
  if (name.length < 3 || name.length > 80 || !name.includes(' ')) throw new Error('Please enter your full name');
  if (gender !== 'male' && gender !== 'female') throw new Error('Please select your gender');
  if (!phone) throw new Error('Enter a valid Ghana phone number, e.g. 0241234567');

  const state = await getState();
  if (state.status !== 'open' || !state.endsAt || new Date(state.endsAt).getTime() <= Date.now()) {
    throw new Error('Registration is not open');
  }
  const { people } = await cols();
  const token = randomBytes(24).toString('hex');
  const res = await people.updateOne(
    { phone },
    { $setOnInsert: { name, gender, phone, token, createdAt: new Date().toISOString() } },
    { upsert: true }
  );
  if (!res.upsertedCount) throw new Error('This phone number is already registered');
  return { ok: true, token };
}

// ──────────────── admin ────────────────

export function isAdminKey(key: unknown): boolean {
  return typeof key === 'string' && key === (process.env.CHRISTMAS_ADMIN_KEY || 'regalsuperadmin2026');
}

export async function startCountdown() {
  const { config } = await cols();
  const endsAt = new Date(Date.now() + DAY_MS).toISOString();
  const res = await config.updateOne(
    { _id: 'config', status: { $nin: ['pairing', 'paired'] } },
    { $set: { endsAt, status: 'open' } },
    { upsert: true }
  ).catch(() => null); // duplicate-key on upsert => already paired
  if (!res || (!res.matchedCount && !res.upsertedCount)) throw new Error('Pairing already done');
  return { ok: true };
}

/** Pushes the deadline back by `hours` (from now if it already passed). Only while sign-ups are open. */
export async function addTime(hours: unknown) {
  const h = Number(hours);
  if (!Number.isFinite(h) || h <= 0 || h > 168) throw new Error('Enter a number of hours between 1 and 168');
  const { config } = await cols();
  const cfg = await config.findOne({ _id: 'config' });
  if (cfg?.status !== 'open' || !cfg.endsAt) throw new Error('Sign-ups are not open');
  const base = Math.max(Date.now(), new Date(cfg.endsAt).getTime());
  const endsAt = new Date(base + h * 3_600_000).toISOString();
  // Filter on the old endsAt so a concurrent pairing/extension can't be overwritten.
  const res = await config.updateOne({ _id: 'config', status: 'open', endsAt: cfg.endsAt }, { $set: { endsAt } });
  if (!res.modifiedCount) throw new Error('Countdown changed, please try again');
  return { ok: true, endsAt };
}

/** After pairing: clears every pair (keeps all sign-ups and their reveal tokens) and reopens sign-ups for `hours`. The draw reruns when time is up or on "Pair now". */
export async function reopen(hours: unknown) {
  const h = Number(hours);
  if (!Number.isFinite(h) || h <= 0 || h > 168) throw new Error('Enter a number of hours between 1 and 168');
  const { people, config } = await cols();
  const endsAt = new Date(Date.now() + h * 3_600_000).toISOString();
  const res = await config.updateOne({ _id: 'config', status: 'paired' }, { $set: { status: 'open', endsAt }, $unset: { pairedAt: '' } });
  if (!res.modifiedCount) throw new Error('Only possible after pairing has finished');
  await people.updateMany({}, { $unset: { group: '', giftTo: '', sms: '' } });
  return { ok: true, endsAt };
}

export async function listParticipants() {
  const { people } = await cols();
  const [list, roster] = await Promise.all([people.find({}).sort({ createdAt: 1 }).toArray(), getRoster()]);
  const known = new Set<string>();
  for (const m of [...roster.leaders.flatMap(l => l.members), ...roster.unassigned]) {
    known.add(m.name.trim().toLowerCase());
    const p = normalizePhone(m.phone || '');
    if (p) known.add(p);
  }
  const byPhone = new Map(list.map(p => [p.phone, p]));
  return {
    participants: list.map(p => {
      const to = p.giftTo ? byPhone.get(p.giftTo) : undefined;
      return {
        id: String(p._id),
        name: p.name,
        gender: p.gender,
        phone: '0' + p.phone.slice(3),
        group: p.group ?? null,
        giftTo: to?.name ?? null,
        sms: p.sms ?? null,
        inDatabase: known.has(p.phone) || known.has(p.name.toLowerCase()),
        waNumber: p.phone,
        message: to ? smsText(p, to) : null,
      };
    }),
  };
}

/** Public: the secret token from registration (stored on that device) reveals who that person buys for. */
export async function findPartner(token: unknown) {
  if (typeof token !== 'string' || !/^[0-9a-f]{48}$/.test(token)) throw new Error('Not found');
  const { people } = await cols();
  const me = await people.findOne({ token });
  if (!me) throw new Error('Not found');
  if (!me.giftTo) throw new Error('Pairing has not happened yet. Please check again later.');
  const to = await people.findOne({ phone: me.giftTo });
  if (!to) throw new Error('Not found');
  return { name: me.name, partners: [{ name: to.name, phone: '0' + to.phone.slice(3) }] };
}

export async function removeParticipant(phone: string) {
  const { people } = await cols();
  const p = normalizePhone(phone);
  if (p) await people.deleteOne({ phone: p, group: { $exists: false } });
  return { ok: true };
}

/** Claims the config (status in `from`) -> pairing, chains everyone, saves who buys for whom, sends SMS. */
export async function runPairing(from: Config['status'][] = ['open', 'pairing']) {
  const { people, config } = await cols();
  if ((await people.countDocuments()) < 2) throw new Error('Need at least 2 people to pair');
  const claimed = await config.findOneAndUpdate(
    { _id: 'config', status: { $in: from } },
    { $set: { status: 'pairing' } }
  );
  if (!claimed) throw new Error('Nothing to pair');

  const chain = makeChain(await people.find({}).toArray());
  await Promise.all(
    chain.map(([p, to], i) => people.updateOne({ phone: p.phone }, { $set: { group: i + 1, giftTo: to.phone } }))
  );
  await config.updateOne({ _id: 'config' }, { $set: { status: 'paired', pairedAt: new Date().toISOString() } });
  // ponytail: sequential sends, fine for a few hundred people; switch to a batch endpoint if it gets slow.
  for (const [p, to] of chain) await sendGiftSms(p, to);
  return { ok: true, groups: chain.length };
}

export async function resendFailed() {
  const { people } = await cols();
  const failed = await people.find({ sms: 'failed', giftTo: { $exists: true } }).toArray();
  for (const p of failed) {
    const to = await people.findOne({ phone: p.giftTo });
    if (to) await sendGiftSms(p, to);
  }
  return { ok: true, groups: failed.length };
}


/** Wipes all registrations, pairs and the countdown. */
export async function resetAll() {
  const { people, config } = await cols();
  await Promise.all([people.deleteMany({}), config.deleteOne({ _id: 'config' })]);
  return { ok: true };
}
