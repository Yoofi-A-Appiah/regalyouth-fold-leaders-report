#!/usr/bin/env node
/**
 * Gives every leader and member a permanent personId and links attendance, submissions,
 * prayer and needs-info records to it. Safe to run again: only fills in what is missing.
 *
 *   node scripts/person-ids.mjs --test                      self-check, no database
 *   node --env-file=.env scripts/person-ids.mjs             dry run, changes nothing
 *   node --env-file=.env scripts/person-ids.mjs --apply     saves a backup file, then writes
 */
import assert from 'assert';
import { randomUUID } from 'crypto';
import { writeFileSync } from 'fs';
import { MongoClient } from 'mongodb';

const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const digits = s => String(s || '').replace(/\D/g, '').slice(-9);

/** people: {personId, name, phone, foldId, isLeader}. Returns [record, personId | null, reason]. */
export function linkRecords(people, records) {
  const byName = Map.groupBy(people, p => norm(p.name));
  // Same-named people in one fold were saved as one attendance row each per event, so hand rows out one per person.
  const slot = r => `${r.eventId}|${r.leaderId}|${r.personId}`;
  const used = new Set(records.filter(r => r.eventId && r.personId).map(slot));
  return records.filter(r => !r.personId).map(r => {
    let found = byName.get(norm(r.memberName)) || [];
    if (!found.length) return [r, null, 'not on roster'];
    const narrow = test => {
      const hit = found.filter(test);
      if (hit.length) found = hit;
    };
    if (found.length > 1) {
      if (digits(r.memberPhone)) narrow(p => digits(p.phone) === digits(r.memberPhone));
      narrow(p => p.foldId === (r.leaderId || ''));
      narrow(p => p.isLeader === !!r.isLeader);
      const sameFold = found.every(p => p.foldId === (r.leaderId || ''));
      if (found.length > 1 && r.eventId && sameFold) found = found.filter(p => !used.has(slot({ ...r, personId: p.personId }))).slice(0, 1);
    }
    if (found.length !== 1) return [r, null, 'shared name, cannot tell who'];
    if (r.eventId) used.add(slot({ ...r, personId: found[0].personId }));
    return [r, found[0].personId, 'linked'];
  });
}

function selfTest() {
  const P = (personId, name, foldId, phone = '', isLeader = false) => ({ personId, name, foldId, phone, isLeader });
  const people = [P('a', 'Ama Osei', 'F1', '0241111111'), P('b', 'ama  osei', 'F1', '0242222222'), P('c', 'Kofi', 'F1'), P('d', 'Kofi', 'F2'), P('e', 'Yaw', 'F2', '', true)];
  const ids = recs => linkRecords(people, recs).map(x => x[1]);
  assert.deepEqual(ids([{ memberName: 'AMA OSEI', leaderId: 'F1', memberPhone: '+233242222222' }]), ['b']);
  assert.deepEqual(ids([{ memberName: 'Ama Osei', leaderId: 'F1' }]), [null]);
  assert.deepEqual(ids([1, 2].map(() => ({ memberName: 'Ama Osei', leaderId: 'F1', eventId: 'x' }))), ['a', 'b']);
  assert.deepEqual(ids([{ memberName: 'Kofi', leaderId: 'F2' }, { memberName: 'Kofi', leaderId: 'F9', eventId: 'x' }]), ['d', null]);
  assert.deepEqual(ids([{ memberName: 'Yaw', leaderId: 'F1' }, { memberName: 'Gone', leaderId: 'F1' }]), ['e', null]);
  assert.deepEqual(ids([{ memberName: 'Yaw', personId: 'e' }]), []);
  console.log('self-check ok');
}

async function main() {
  const apply = process.argv.includes('--apply');
  const uri = process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) throw new Error('MONGODB_URI is not set');
  const client = await new MongoClient(uri, { serverSelectionTimeoutMS: 20000 }).connect();
  try {
    const db = client.db('regalyouth');
    const RECORDS = ['attendance', 'submissions', 'prayerList', 'needsInfoList'];
    const data = {};
    for (const c of ['leaders', 'unassigned', ...RECORDS]) data[c] = await db.collection(c).find({}).toArray();

    if (apply) {
      const file = `backup-before-person-ids-${Date.now()}.json`;
      writeFileSync(file, JSON.stringify(data), { mode: 0o600, flag: 'wx' });
      console.log(`Backup saved: ${file} (contains personal details, keep it private)`);
    }

    const people = [];
    const ops = { leaders: [], unassigned: [] };
    const missing = { $in: [null, ''] };
    for (const l of data.leaders) {
      const personId = l.personId || randomUUID();
      people.push({ personId, name: l.name, phone: l.phone, foldId: l.id, isLeader: true });
      if (!l.personId) ops.leaders.push({ updateOne: { filter: { _id: l._id, personId: missing }, update: { $set: { personId } } } });
      (l.members || []).forEach((m, i) => {
        const id = m.personId || randomUUID();
        people.push({ personId: id, name: m.name, phone: m.phone, foldId: l.id, isLeader: false });
        // Also match the name at that position, so a roster edit made meanwhile can't get the wrong ID.
        if (!m.personId) ops.leaders.push({ updateOne: { filter: { _id: l._id, [`members.${i}.name`]: m.name, [`members.${i}.personId`]: missing }, update: { $set: { [`members.${i}.personId`]: id } } } });
      });
    }
    for (const m of data.unassigned) {
      const personId = m.personId || randomUUID();
      people.push({ personId, name: m.name, phone: m.phone, foldId: '', isLeader: false });
      if (!m.personId) ops.unassigned.push({ updateOne: { filter: { _id: m._id, personId: missing }, update: { $set: { personId } } } });
    }
    console.log(`${people.length} people, ${ops.leaders.length + ops.unassigned.length} need an ID`);
    for (const [, same] of Map.groupBy(people, p => norm(p.name))) {
      if (same.length > 1) console.log(`  same name: ${same.map(p => `${p.name} (${p.foldId || 'unassigned'}${p.isLeader ? ', leader' : ''})`).join(' / ')}`);
    }

    for (const c of RECORDS) {
      const links = linkRecords(people, data[c]);
      ops[c] = links.filter(x => x[1]).map(([r, personId]) => ({ updateOne: { filter: { _id: r._id }, update: { $set: { personId } } } }));
      console.log(`${c}: ${data[c].length} records,`, Object.fromEntries([...Map.groupBy(links, x => x[2])].map(([k, v]) => [k, v.length])));
    }

    if (!apply) return console.log('\nDry run, nothing changed. Add --apply to write.');
    for (const [c, list] of Object.entries(ops)) {
      if (!list.length) continue;
      const res = await db.collection(c).bulkWrite(list, { ordered: true });
      if (['leaders', 'unassigned'].includes(c) && res.matchedCount !== list.length) throw new Error('The roster changed while this was running. Run it again.');
    }
    console.log('\nDone.');
  } finally {
    await client.close();
  }
}

if (process.argv.includes('--test')) selfTest();
else await main();
