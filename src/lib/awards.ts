import { AttendanceRecord, EventItem, Leader, Member } from './types';
import { Arrival, arrivalOf, bestArrival } from './arrival';
import { personKey } from './person';

type Score = { present: number; marked: number };
export type AwardRow = { key: string; name: string; fold: string; rank: number; zeo: Score; before: Score; after: Score };

const rate = (s: Score) => (s.marked ? s.present / s.marked : 0);
const gain = (r: AwardRow) => rate(r.after) - rate(r.before);

/** Sorts best first; people who are equal on every measure share a rank. */
function rankBy(rows: AwardRow[], measures: ((r: AwardRow) => number)[]): AwardRow[] {
  const compare = (a: AwardRow, b: AwardRow) => {
    for (const m of measures) if (Math.abs(m(b) - m(a)) > 1e-9) return m(b) - m(a);
    return 0;
  };
  const sorted = [...rows].sort((a, b) => compare(a, b) || a.name.localeCompare(b.name));
  let rank = 1;
  return sorted.map((r, i) => {
    if (i && compare(sorted[i - 1], r) !== 0) rank = i + 1;
    return { ...r, rank };
  });
}

export function computeAwards(input: {
  leaders: Leader[];
  unassigned: Member[];
  events: EventItem[];
  attendance: AttendanceRecord[];
  from?: string; // YYYY-MM-DD, inclusive
  to?: string;
  includeLeaders?: boolean;
}) {
  const { leaders, unassigned, from, to } = input;
  // event -> person -> how they came (marked by two folds: the better mark wins)
  const marks = new Map<string, Map<string, Arrival>>();
  for (const a of input.attendance) {
    const m = marks.get(a.eventId) ?? new Map<string, Arrival>();
    m.set(personKey(a), bestArrival(m.get(personKey(a)), arrivalOf(a)));
    marks.set(a.eventId, m);
  }
  const held = input.events
    .filter(e => marks.has(e.id) && (!from || e.date.slice(0, 10) >= from) && (!to || e.date.slice(0, 10) <= to))
    .sort((a, b) => a.date.localeCompare(b.date));
  // An event only a few folds marked would be unfair to everyone else, so it must reach half the biggest turnout of marks.
  const biggest = Math.max(0, ...held.map(e => marks.get(e.id)!.size));
  const events = held.filter(e => marks.get(e.id)!.size >= biggest / 2);
  const half = Math.floor(events.length / 2);

  // Zeo goes by on-time arrivals once most events in these dates recorded them; until then, by attendance.
  const timed = events.filter(e => {
    const came = [...marks.get(e.id)!.values()].filter(p => p !== 'absent');
    return came.filter(p => p !== 'present').length > came.length / 2;
  });
  const punctual = timed.length > events.length / 2;
  const zeoEvents = punctual ? timed : events;

  const score = (key: string, list: EventItem[]): Score => {
    const seen = list.map(e => marks.get(e.id)!.get(key)).filter(p => p !== undefined);
    return { marked: seen.length, present: seen.filter(p => p !== 'absent').length };
  };
  // Absent counts against punctuality; a "present" with no arrival recorded is left out.
  const onTime = (key: string): Score => {
    const seen = timed.map(e => marks.get(e.id)!.get(key)).filter(p => p !== undefined && p !== 'present');
    return { marked: seen.length, present: seen.filter(p => p === 'ontime').length };
  };
  const row = (p: { personId?: string; name: string }, fold: string): AwardRow => {
    const key = personKey(p);
    return { key, name: p.name, fold, rank: 0, zeo: punctual ? onTime(key) : score(key, events), before: score(key, events.slice(0, half)), after: score(key, events.slice(half)) };
  };
  const rows = [
    ...leaders.flatMap(l => [...(input.includeLeaders ? [row(l, `${l.name} (leader)`)] : []), ...l.members.map(m => row(m, l.name))]),
    ...unassigned.map(m => row(m, 'Unassigned')),
  ];

  return {
    events,
    skipped: held.length - events.length,
    half,
    punctual,
    timed,
    // Newcomers need to have been marked for at least half the events, so 1 out of 1 can't win.
    zeo: rankBy(rows.filter(r => r.zeo.present > 0 && r.zeo.marked >= zeoEvents.length / 2), [r => rate(r.zeo), r => r.zeo.present]),
    improved: rankBy(rows.filter(r => r.before.marked >= 2 && r.after.marked >= 2 && gain(r) > 1e-9), [gain, r => r.after.present]),
  };
}
