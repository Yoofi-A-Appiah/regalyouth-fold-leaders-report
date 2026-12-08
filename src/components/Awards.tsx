'use client';

import React, { useMemo, useState } from 'react';
import { Trophy, TrendingUp, LucideIcon } from 'lucide-react';
import { AttendanceRecord, EventItem, Leader, Member } from '@/lib/types';
import { AwardRow, computeAwards } from '@/lib/awards';

const TOP = 10;
const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

function AwardCard({ title, subtitle, icon: Icon, rows, result, empty }: {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  rows: AwardRow[];
  result: (r: AwardRow) => React.ReactNode;
  empty: string;
}) {
  const shown = rows.filter(r => r.rank <= TOP);
  return (
    <section className="regal-card p-5 space-y-4">
      <div>
        <h3 className="font-serif text-lg font-bold text-[var(--deep)] flex items-center gap-2">
          <Icon className="w-5 h-5 text-[var(--gold)]" aria-hidden /> {title}
        </h3>
        <p className="text-xs text-[var(--muted)] mt-1">{subtitle}</p>
      </div>
      {shown.length === 0 && <p className="text-sm text-[var(--muted)] py-4">{empty}</p>}
      <ol className="space-y-1">
        {shown.map(r => (
          <li key={r.key} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl ${r.rank === 1 ? 'bg-[var(--gold-pale)] ring-1 ring-inset ring-[var(--gold)]' : ''}`}>
            <span className="w-6 text-center font-serif font-bold text-[var(--deep)] tnum">{r.rank}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-[var(--deep)]">{r.name}</span>
              <span className="block text-xs text-[var(--muted)]">{r.fold}</span>
            </span>
            <span className="text-right text-sm font-semibold text-[var(--deep)] tnum whitespace-nowrap">{result(r)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Awards(props: { leaders: Leader[]; unassigned: Member[]; events: EventItem[]; attendance: AttendanceRecord[] }) {
  const { leaders, unassigned, events, attendance } = props;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [includeLeaders, setIncludeLeaders] = useState(false);
  const a = useMemo(
    () => computeAwards({ leaders, unassigned, events, attendance, from, to, includeLeaders }),
    [leaders, unassigned, events, attendance, from, to, includeLeaders]
  );
  const n = a.events.length;

  return (
    <div className="space-y-6">
      <div className="regal-card p-5 space-y-3">
        <div className="flex flex-wrap items-end gap-3 no-print">
          <label className="text-xs font-semibold text-[var(--deep)]">
            <span className="block mb-1">From</span>
            <input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} className="regal-input text-sm" />
          </label>
          <label className="text-xs font-semibold text-[var(--deep)]">
            <span className="block mb-1">To</span>
            <input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} className="regal-input text-sm" />
          </label>
          <label className="flex items-center gap-2 min-h-[44px] text-sm text-[var(--deep)]">
            <input type="checkbox" checked={includeLeaders} onChange={e => setIncludeLeaders(e.target.checked)} className="w-4 h-4 accent-[#8A6800]" />
            Include fold leaders
          </label>
        </div>
        <p className="text-xs text-[var(--muted)]">
          {n ? `Based on ${n} event${n === 1 ? '' : 's'}, ${fmt(a.events[0].date)} to ${fmt(a.events[n - 1].date)}.` : 'No marked events in these dates.'}
          {a.skipped > 0 && ` ${a.skipped} left out because only a few folds marked attendance.`}
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <AwardCard
          title="Zeo Award"
          subtitle={
            a.punctual
              ? `Most punctual: on time most often, over the ${a.timed.length} event${a.timed.length === 1 ? '' : 's'} where arrivals were marked. Absent counts as not on time.`
              : `Highest attendance, not punctuality: ${
                  a.timed.length ? `only ${a.timed.length} of these ${n} events have` : 'none of these events have'
                } On time / Late marks. It switches to punctuality when most of them do.`
          }
          icon={Trophy}
          rows={a.zeo}
          result={r => `${r.zeo.present} of ${r.zeo.marked}${a.punctual ? ' on time' : ''}`}
          empty="Nobody to show for these dates."
        />
        <AwardCard
          title="Enlarged Tents Award"
          subtitle={a.half >= 2 ? `Biggest rise in attendance: first ${a.half} events compared with the last ${n - a.half}.` : 'Biggest rise in attendance, earlier events compared with later ones.'}
          icon={TrendingUp}
          rows={a.improved}
          result={r => (
            <>
              {r.before.present} of {r.before.marked} <span aria-label="to">→</span> {r.after.present} of {r.after.marked}
            </>
          )}
          empty={a.half >= 2 ? 'Nobody’s attendance went up in these dates.' : 'Needs at least 4 events. Try wider dates.'}
        />
      </div>
    </div>
  );
}
