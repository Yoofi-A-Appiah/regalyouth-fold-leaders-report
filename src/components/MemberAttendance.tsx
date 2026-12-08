'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { Search, Download, X, UserCheck, TrendingUp, UserPlus, PhoneCall } from 'lucide-react';
import { Leader, Member, EventItem, AttendanceRecord, Submission } from '@/lib/types';
import { ARRIVAL_LABEL, arrivalOf, bestArrival } from '@/lib/arrival';
import { personKey } from '@/lib/person';
import { exportToCSV } from '@/lib/csv';

interface Props {
  leaders: Leader[];
  unassigned: Member[];
  events: EventItem[];
  attendance: AttendanceRecord[];
  submissions: Submission[];
  onAssignMember?: (payload: { personId: string; memberName: string; toLeaderId?: string }) => Promise<void>;
  /** Fold leader view: only this fold's people, no unassigned list or fold filters. */
  foldOnly?: boolean;
}

type HistoryItem = { eventId: string; eventName: string; date: string; present: boolean; late?: boolean; markedBy: string };
type Person = {
  key: string; // personKey
  personId: string;
  name: string;
  foldId: string; // '' = unassigned, '-' = not on roster
  foldName: string;
  isLeader: boolean;
  present: number;
  marked: number;
  rate: number | null;
  lastAttended: string | null;
  missedInARow: number;
  history: HistoryItem[]; // newest first
  contacts: Submission[]; // follow-ups + visits, newest first
  lastContact: string | null;
  afterContactTested: number; // follow-ups that had a marked event after them
  afterContactReturned: number; // ...where they were present at that next event
  needsFollowUp: boolean; // missed 2+ in a row and nobody has followed up since the streak began
};

const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : '');
const contactDate = (s: Submission) => s.date || s.submittedAt;
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export function MemberAttendance({ leaders, unassigned, events, attendance, submissions, onAssignMember, foldOnly = false }: Props) {
  const [search, setSearch] = useState('');
  const [fold, setFold] = useState('ALL');
  const [sort, setSort] = useState<'needs' | 'rate-asc' | 'rate-desc' | 'missed' | 'followups' | 'name'>('needs');
  const [onlyNeeds, setOnlyNeeds] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [trendFold, setTrendFold] = useState('ALL');
  const [assignTo, setAssignTo] = useState<Record<string, string>>({});
  const [assigning, setAssigning] = useState<string | null>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected) historyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selected]);

  const eventById = useMemo(() => new Map(events.map(e => [e.id, e])), [events]);

  const people = useMemo(() => {
    const map = new Map<string, Person>();
    const add = (who: { personId?: string; name: string }, foldId: string, foldName: string, isLeader: boolean) => {
      const k = personKey(who);
      if (!k || map.has(k)) return;
      map.set(k, { key: k, personId: who.personId || '', name: who.name.trim(), foldId, foldName, isLeader, present: 0, marked: 0, rate: null, lastAttended: null, missedInARow: 0, history: [], contacts: [], lastContact: null, afterContactTested: 0, afterContactReturned: 0, needsFollowUp: false });
    };
    leaders.forEach(l => {
      add(l, l.id, l.name, true);
      l.members.forEach(m => add(m, l.id, l.name, false));
    });
    unassigned.forEach(m => add(m, '', 'Unassigned', false));
    // People marked at events but no longer on the roster (removed) still have history.
    if (!foldOnly) attendance.forEach(a => add({ personId: a.personId, name: a.memberName }, '-', 'Not on roster', !!a.isLeader));

    attendance.forEach(a => {
      const p = map.get(personKey(a));
      if (!p) return;
      const ev = eventById.get(a.eventId);
      p.history.push({
        eventId: a.eventId,
        eventName: ev?.name || a.eventName,
        date: ev?.date || a.markedAt,
        present: a.present,
        late: a.late,
        markedBy: a.leaderId ? `${a.leaderName} (${a.leaderId})` : 'Unassigned list',
      });
    });

    submissions.forEach(sub => map.get(personKey(sub))?.contacts.push(sub));

    map.forEach(p => {
      // One entry per event (a person could be marked by two folds; the better mark wins).
      const byEvent = new Map<string, HistoryItem>();
      p.history.forEach(h => {
        const prev = byEvent.get(h.eventId);
        if (!prev || bestArrival(arrivalOf(prev), arrivalOf(h)) !== arrivalOf(prev)) byEvent.set(h.eventId, h);
      });
      p.history = [...byEvent.values()].sort((a, b) => b.date.localeCompare(a.date));
      p.marked = p.history.length;
      p.present = p.history.filter(h => h.present).length;
      p.rate = p.marked ? Math.round((p.present / p.marked) * 100) : null;
      p.lastAttended = p.history.find(h => h.present)?.date ?? null;
      const firstPresent = p.history.findIndex(h => h.present);
      p.missedInARow = firstPresent === -1 ? p.marked : firstPresent;

      p.contacts.sort((a, b) => contactDate(b).localeCompare(contactDate(a)));
      p.lastContact = p.contacts[0] ? contactDate(p.contacts[0]) : null;
      const oldestFirst = [...p.history].reverse();
      p.contacts.forEach(c => {
        const next = oldestFirst.find(h => day(h.date) > day(contactDate(c)));
        if (!next) return;
        p.afterContactTested++;
        if (next.present) p.afterContactReturned++;
      });
      const streakStart = p.missedInARow > 0 ? p.history[p.missedInARow - 1].date : null;
      p.needsFollowUp = !p.isLeader && p.missedInARow >= 2 && !(p.lastContact && streakStart && day(p.lastContact) >= day(streakStart));
    });
    return [...map.values()];
  }, [leaders, unassigned, attendance, submissions, eventById, foldOnly]);

  // Follow-up vs attendance, members only (leaders don't get follow-up reports).
  const compare = useMemo(() => {
    const members = people.filter(p => !p.isLeader);
    const pooled = (list: Person[]) => {
      const marked = list.reduce((n, p) => n + p.marked, 0);
      return marked ? Math.round((list.reduce((n, p) => n + p.present, 0) / marked) * 100) : null;
    };
    const followed = members.filter(p => p.contacts.length > 0);
    const notFollowed = members.filter(p => p.contacts.length === 0);
    const tested = members.reduce((n, p) => n + p.afterContactTested, 0);
    const returned = members.reduce((n, p) => n + p.afterContactReturned, 0);
    return {
      followedCount: followed.length,
      notFollowedCount: notFollowed.length,
      followedRate: pooled(followed.filter(p => p.marked)),
      notFollowedRate: pooled(notFollowed.filter(p => p.marked)),
      tested,
      returned,
      returnRate: tested ? Math.round((returned / tested) * 100) : null,
      needs: members.filter(p => p.needsFollowUp).length,
    };
  }, [people]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = people.filter(p => (fold === 'ALL' || p.foldId === fold) && (!q || p.name.toLowerCase().includes(q)) && (!onlyNeeds || p.needsFollowUp));
    const rate = (p: Person) => p.rate ?? -1;
    return list.sort((a, b) =>
      sort === 'needs' ? Number(b.needsFollowUp) - Number(a.needsFollowUp) || b.missedInARow - a.missedInARow
      : sort === 'followups' ? b.contacts.length - a.contacts.length
      : sort === 'name' ? a.name.localeCompare(b.name)
      : sort === 'missed' ? b.missedInARow - a.missedInARow
      : sort === 'rate-desc' ? rate(b) - rate(a)
      : rate(a) - rate(b)
    );
  }, [people, search, fold, sort, onlyNeeds]);

  const regulars = useMemo(
    () => people.filter(p => p.foldId === '' && p.present >= 2).sort((a, b) => b.present - a.present || (b.rate ?? 0) - (a.rate ?? 0)),
    [people]
  );

  const names = useMemo(() => new Set(people.map(p => p.key)), [people]);
  const trend = useMemo(() => {
    const inFold = (a: AttendanceRecord) => trendFold === 'ALL' || a.leaderId === trendFold;
    return [...events]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(ev => {
        const recs = attendance.filter(a => a.eventId === ev.id && (foldOnly ? names.has(personKey(a)) : inFold(a)));
        return { label: `${fmt(ev.date)}`, name: ev.name, Present: recs.filter(a => a.present).length, Absent: recs.filter(a => !a.present).length, marked: recs.length };
      })
      .filter(d => d.marked > 0);
  }, [events, attendance, trendFold, foldOnly, names]);

  const person = selected ? people.find(p => p.key === selected) : null;
  type TimelineItem = { kind: 'event'; date: string; h: HistoryItem } | { kind: 'contact'; date: string; c: Submission };
  const timeline: TimelineItem[] = person
    ? [
        ...person.history.map(h => ({ kind: 'event' as const, date: day(h.date), h })),
        ...person.contacts.map(c => ({ kind: 'contact' as const, date: day(contactDate(c)), c })),
      ].sort((a, b) => b.date.localeCompare(a.date) || (a.kind === 'event' ? -1 : 1))
    : [];

  const exportRows = () =>
    exportToCSV(
      shown.map(p => ({
        Name: p.name,
        Fold: p.foldId && p.foldId !== '-' ? `${p.foldName} (${p.foldId})` : p.foldName,
        Role: p.isLeader ? 'Fold Leader' : 'Member',
        Attended: p.present,
        'Events Marked': p.marked,
        'Attendance %': p.rate ?? '',
        'Last Attended': day(p.lastAttended),
        'Missed In A Row': p.missedInARow,
        'Follow-ups & Visits': p.contacts.length,
        'Last Follow-up': day(p.lastContact),
        'Came Next Event After Follow-up': p.afterContactTested ? `${p.afterContactReturned} of ${p.afterContactTested}` : '',
        'Needs Follow-up': p.needsFollowUp ? 'Yes' : '',
      })),
      `member-attendance-${new Date().toISOString().slice(0, 10)}.csv`
    );

  const assign = async (p: Person) => {
    const to = assignTo[p.key] || leaders[0]?.id;
    if (!to || !onAssignMember) return;
    setAssigning(p.key);
    try {
      await onAssignMember({ personId: p.personId, memberName: p.name, toLeaderId: to });
    } finally {
      setAssigning(null);
    }
  };

  const foldOptions = (
    <>
      {leaders.map(l => (
        <option key={l.id} value={l.id}>{l.name} ({l.id})</option>
      ))}
    </>
  );

  const rateClass = (r: number | null) =>
    r === null ? 'text-[var(--muted)]' : r >= 75 ? 'text-[var(--success)]' : r >= 50 ? 'text-[#8F5C00]' : 'text-[var(--error)]';

  return (
    <div className="space-y-6">
      {/* ── Trend ── */}
      <div className="regal-card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-serif text-base font-bold text-[var(--deep)] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[var(--gold)]" /> Attendance over time
          </h3>
          {!foldOnly && <select value={trendFold} onChange={e => setTrendFold(e.target.value)} className="regal-input text-xs sm:w-64" aria-label="Fold for trend">
            <option value="ALL">All folds + unassigned</option>
            <option value="">Unassigned only</option>
            {foldOptions}
          </select>}
        </div>
        {trend.length < 2 ? (
          <p className="text-xs text-[var(--muted)]">Needs attendance marked for at least two events to show a trend.</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={trend} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e7dfc6" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#78716c' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#78716c' }} />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e7dfc6' }}
                labelFormatter={(_, payload) => (payload?.[0]?.payload ? `${payload[0].payload.name} · ${payload[0].payload.label}` : '')}
              />
              <Line type="monotone" dataKey="Present" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="Absent" stroke="#a8a29e" strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* ── Unassigned regulars ── */}
      {!foldOnly && (
      <div className="regal-card p-5 space-y-3">
        <div>
          <h3 className="font-serif text-base font-bold text-[var(--deep)] flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[var(--gold)]" /> Unassigned people who keep coming
          </h3>
          <p className="text-xs text-[var(--muted)] mt-1">Not in any fold, but present at 2 or more events. Give them a fold leader.</p>
        </div>
        {regulars.length === 0 ? (
          <p className="text-xs text-[var(--muted)]">No unassigned regulars yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-light)]">
            {regulars.map(p => (
              <li key={p.key} className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                <button onClick={() => setSelected(p.key)} className="flex-1 text-left min-w-0">
                  <span className="font-medium text-sm text-[var(--deep)] hover:underline">{p.name}</span>
                  <span className="block text-xs text-[var(--muted)] tnum">
                    Present {p.present} of {p.marked} · last came {fmt(p.lastAttended)}
                  </span>
                </button>
                <div className="flex gap-2">
                  <select
                    value={assignTo[p.key] || leaders[0]?.id || ''}
                    onChange={e => setAssignTo({ ...assignTo, [p.key]: e.target.value })}
                    className="regal-input text-xs w-48"
                    aria-label={`Fold for ${p.name}`}
                  >
                    {foldOptions}
                  </select>
                  <button disabled={assigning === p.key} onClick={() => assign(p)} className="btn-gold px-3 py-2 text-xs whitespace-nowrap">
                    {assigning === p.key ? 'Assigning…' : 'Assign'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      )}

      {/* ── Follow-up vs attendance ── */}
      <div className="regal-card p-5 space-y-4">
        <div>
          <h3 className="font-serif text-base font-bold text-[var(--deep)] flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-[var(--gold)]" /> Follow-up reports vs attendance
          </h3>
          <p className="text-xs text-[var(--muted)] mt-1">Compares the follow-up and visit reports leaders submitted with whether members actually came. Members only.</p>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-[var(--bg)] p-4">
            <dt className="text-xs text-[var(--muted)]">Came to the next event after a follow-up</dt>
            <dd className="mt-1 font-serif text-2xl font-bold text-[var(--deep)] tnum">{compare.returnRate === null ? '—' : `${compare.returnRate}%`}</dd>
            <dd className="text-[11px] text-[var(--muted)] tnum">{compare.returned} of {compare.tested} follow-ups that had an event after them</dd>
          </div>
          <div className="rounded-xl bg-[var(--bg)] p-4">
            <dt className="text-xs text-[var(--muted)]">Attendance: followed up vs never followed up</dt>
            <dd className="mt-1 font-serif text-2xl font-bold text-[var(--deep)] tnum">
              {compare.followedRate ?? '—'}{compare.followedRate !== null && '%'} <span className="text-base font-normal text-[var(--muted)]">vs</span> {compare.notFollowedRate ?? '—'}{compare.notFollowedRate !== null && '%'}
            </dd>
            <dd className="text-[11px] text-[var(--muted)] tnum">{compare.followedCount} followed up · {compare.notFollowedCount} never followed up</dd>
          </div>
          <button
            onClick={() => { setOnlyNeeds(true); setFold('ALL'); setSort('needs'); }}
            className="text-left rounded-xl bg-[var(--error-bg)] p-4 hover:ring-2 hover:ring-[var(--error)]/30 transition"
          >
            <span className="block text-xs text-[var(--error)]">Missing events, no follow-up since</span>
            <span className="mt-1 block font-serif text-2xl font-bold text-[var(--error)] tnum">{compare.needs}</span>
            <span className="block text-[11px] text-[var(--error)]">Missed 2+ in a row and nobody has reported a follow-up. Show them →</span>
          </button>
        </dl>
      </div>

      {/* ── Everyone ── */}
      <div className="regal-card p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-base font-bold text-[var(--deep)] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[var(--gold)]" /> Everyone&apos;s attendance
            </h3>
            <p className="text-xs text-[var(--muted)] mt-1">{foldOnly ? 'Everyone in your fold.' : 'Fold members, fold leaders and unassigned people.'} Click a name to see their full history.</p>
          </div>
          <button onClick={exportRows} disabled={shown.length === 0} className="btn-secondary px-3 py-2 text-xs font-semibold flex items-center gap-1.5 self-start disabled:opacity-40">
            <Download className="w-3.5 h-3.5 text-[var(--gold)]" /> Export CSV
          </button>
        </div>

        <div className={`grid grid-cols-1 gap-2 ${foldOnly ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
          <label className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name" className="regal-input text-xs pl-8" aria-label="Search by name" />
          </label>
          {!foldOnly && <select value={fold} onChange={e => setFold(e.target.value)} className="regal-input text-xs" aria-label="Filter by fold">
            <option value="ALL">All folds</option>
            <option value="">Unassigned</option>
            <option value="-">Not on roster</option>
            {foldOptions}
          </select>}
          <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} className="regal-input text-xs" aria-label="Sort">
            <option value="needs">Needs follow-up first</option>
            <option value="rate-asc">Lowest attendance first</option>
            <option value="rate-desc">Highest attendance first</option>
            <option value="missed">Most missed in a row</option>
            <option value="followups">Most followed up</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-xs text-[var(--text2)] cursor-pointer w-fit">
          <input type="checkbox" checked={onlyNeeds} onChange={e => setOnlyNeeds(e.target.checked)} className="accent-[var(--error)]" />
          Only people who need a follow-up
        </label>

        <div className="overflow-x-auto -mx-5">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                <th className="p-3 pl-5 font-semibold">Name</th>
                <th className="p-3 font-semibold">Fold</th>
                <th className="p-3 font-semibold text-right">Attended</th>
                <th className="p-3 font-semibold text-right">Rate</th>
                <th className="p-3 font-semibold">Last attended</th>
                <th className="p-3 font-semibold text-right">Missed in a row</th>
                <th className="p-3 pr-5 font-semibold">Follow-ups</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr><td colSpan={7} className="p-6 text-center text-[var(--muted)]">No one matches.</td></tr>
              )}
              {shown.map(p => (
                <tr
                  key={p.key}
                  onClick={() => setSelected(p.key)}
                  className={`border-b border-[var(--border-light)] cursor-pointer hover:bg-[var(--gold-pale)] ${selected === p.key ? 'bg-[var(--gold-pale)]' : ''}`}
                >
                  <td className="p-3 pl-5 font-medium text-[var(--deep)]">
                    {p.name}
                    {p.isLeader && <span className="badge badge-gold ml-1.5">Leader</span>}
                    {p.needsFollowUp && <span className="badge ml-1.5 bg-[var(--error-bg)] text-[var(--error)] border border-[var(--error)]/25">Needs follow-up</span>}
                  </td>
                  <td className="p-3">
                    {p.foldId === '' ? <span className="badge badge-needsinfo">Unassigned</span> : p.foldId === '-' ? <span className="badge badge-pending">Not on roster</span> : p.foldName}
                  </td>
                  <td className="p-3 text-right tnum">{p.marked ? `${p.present} / ${p.marked}` : '—'}</td>
                  <td className={`p-3 text-right tnum font-semibold ${rateClass(p.rate)}`}>{p.rate === null ? 'No data' : `${p.rate}%`}</td>
                  <td className="p-3 tnum">{fmt(p.lastAttended)}</td>
                  <td className={`p-3 text-right tnum ${p.missedInARow >= 3 ? 'text-[var(--error)] font-semibold' : ''}`}>{p.marked ? p.missedInARow : '—'}</td>
                  <td className="p-3 pr-5 tnum whitespace-nowrap">
                    {p.contacts.length === 0 ? <span className="text-[var(--muted)]">None</span> : (
                      <>
                        {p.contacts.length} · last {fmt(p.lastContact)}
                        {p.afterContactTested > 0 && <span className="block text-[11px] text-[var(--muted)]">came next time {p.afterContactReturned} of {p.afterContactTested}</span>}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-[var(--muted)]">{shown.length} of {people.length} people · &quot;Missed in a row&quot; counts their most recent events, back to the last one they attended.</p>
      </div>

      {/* ── Person history ── */}
      {person && (
        <div ref={historyRef} className="regal-card p-5 space-y-4 border-2 border-[var(--gold)] scroll-mt-36 lg:scroll-mt-20" aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-serif text-lg font-bold text-[var(--deep)]">{person.name}</h3>
              <p className="text-xs text-[var(--muted)] tnum">
                {person.foldName}{person.isLeader ? ' · Fold leader' : ''} · present {person.present} of {person.marked} marked events
                {person.rate !== null && ` (${person.rate}%)`} · {person.contacts.length} follow-up{person.contacts.length === 1 ? '' : 's'}
                {person.afterContactTested > 0 && ` · came to the next event after ${person.afterContactReturned} of ${person.afterContactTested}`}
              </p>
            </div>
            <button onClick={() => setSelected(null)} aria-label="Close history" className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--bg2)]">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-[var(--deep)] mb-2">Events and follow-ups, newest first</h4>
            {timeline.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">Never marked at an event and never followed up.</p>
            ) : (
              <ol className="relative border-l-2 border-[var(--border)] ml-2 space-y-2.5">
                {timeline.map((t, i) => (
                  <li key={i} className="pl-4 relative text-xs">
                    <span
                      aria-hidden
                      className={`absolute -left-[7px] top-1 w-3 h-3 rounded-full border-2 border-[var(--card)] ${
                        t.kind === 'contact' ? 'bg-[var(--purple)]' : t.h.present ? 'bg-[var(--success)]' : 'bg-[#c9bfa8]'
                      }`}
                    />
                    {t.kind === 'event' ? (
                      <div className="flex items-center gap-2">
                        <span className={`badge ${t.h.present ? 'badge-done' : 'badge-pending'} w-16 justify-center`}>{ARRIVAL_LABEL[arrivalOf(t.h)]}</span>
                        <span className="flex-1 min-w-0 truncate text-[var(--deep)]">{t.h.eventName}</span>
                        <span className="text-[var(--muted)] tnum whitespace-nowrap">{fmt(t.h.date)}</span>
                      </div>
                    ) : (
                      <div className="rounded-lg bg-[var(--purple-light)] px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="badge badge-prayer">{t.c.type === 'visitation' ? 'Visit' : 'Follow-up'}</span>
                          <span className="flex-1 min-w-0 truncate text-[var(--deep)]">by {t.c.leaderName}{t.c.type === 'followup' && t.c.method ? ` · ${t.c.method}` : ''}</span>
                          <span className="text-[var(--muted)] tnum whitespace-nowrap">{fmt(contactDate(t.c))}</span>
                        </div>
                        {t.c.type === 'followup' && t.c.response && <p className="text-[var(--text2)] mt-1 line-clamp-2">{t.c.response}</p>}
                        {t.c.type === 'visitation' && t.c.observations && <p className="text-[var(--text2)] mt-1 line-clamp-2">{t.c.observations}</p>}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {person.history.length > 0 && (
              <p className="text-[11px] text-[var(--muted)] mt-3">Most recently marked by {person.history[0].markedBy}.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
