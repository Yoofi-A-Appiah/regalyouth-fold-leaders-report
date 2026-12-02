'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Gift, Play, Shuffle, Send, Trash2, ExternalLink, RotateCcw, MessageCircle, Clock } from 'lucide-react';

type Row = { id: string; name: string; gender: string; phone: string; group: number | null; giftTo: string | null; sms: string | null; inDatabase: boolean; waNumber: string; message: string | null };
type State = { endsAt: string | null; status: 'idle' | 'open' | 'pairing' | 'paired'; count: number };

// ponytail: same client-side passcode model as LoginScreen; move to a server session when the portal gets real auth.
const KEY = 'regalsuperadmin2026';

const post = async (body: object) => {
  const res = await fetch('/api/christmas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: KEY, ...body }) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
};

const STATUS: Record<State['status'], string> = {
  idle: 'Not started',
  open: 'Sign-ups open',
  pairing: 'Pairing…',
  paired: 'Paired & SMS sent',
};

export function ChristmasAdmin() {
  const [rows, setRows] = useState<Row[]>([]);
  const [state, setState] = useState<State | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [s, list] = await Promise.all([fetch('/api/christmas', { cache: 'no-store' }).then(r => r.json()), post({ action: 'list' })]);
      setState(s);
      setRows(list.participants);
    } catch (e: any) {
      setErr(e.message);
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const run = async (body: { action: string; phone?: string; hours?: number }, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    setErr('');
    setBusy(true);
    try {
      await post(body);
      await refresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const failed = rows.filter(r => r.sms === 'failed').length;

  return (
    <div className="space-y-6">
      <div className="regal-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="font-serif text-lg font-bold text-[var(--deep)] flex items-center gap-2">
              <Gift className="w-5 h-5 text-[var(--gold)]" />
              Christmas Exchange of Gifts
            </h3>
            <p className="text-xs text-[var(--muted)]">
              {state ? STATUS[state.status] : '…'}
              {state?.status === 'open' && state.endsAt && ` · closes ${new Date(state.endsAt).toLocaleString()}`}
              {` · ${rows.length} signed up`}
            </p>
          </div>
          <a href="/christmas" target="_blank" className="btn-secondary px-3 py-2 text-xs flex items-center gap-1.5">
            Open sign-up page <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={busy} className="btn-gold px-4 py-2 text-xs flex items-center gap-1.5" onClick={() => run({ action: 'start' }, 'Start (or restart) the 24-hour countdown from now?')}>
            <Play className="w-3.5 h-3.5" /> Start 24h countdown
          </button>
          {state?.status === 'open' && (
            <button
              disabled={busy}
              className="btn-secondary px-4 py-2 text-xs flex items-center gap-1.5"
              onClick={() => {
                const hours = Number(prompt('How many hours do you want to add to the countdown?', '6'));
                if (hours > 0) run({ action: 'addTime', hours });
              }}
            >
              <Clock className="w-3.5 h-3.5" /> Add time
            </button>
          )}
          {state?.status === 'paired' && (
            <button
              disabled={busy}
              className="btn-secondary px-4 py-2 text-xs flex items-center gap-1.5"
              onClick={() => {
                const hours = Number(prompt(`Reopen sign-ups for how many hours?\n\nAll ${rows.length} sign-ups stay. The current pairs are cleared and everyone is re-drawn when the time runs out (or when you press Pair now).`, '24'));
                if (hours > 0) run({ action: 'reopen', hours });
              }}
            >
              <Clock className="w-3.5 h-3.5" /> Reopen with more time
            </button>
          )}
          <button disabled={busy} className="btn-secondary px-4 py-2 text-xs flex items-center gap-1.5" onClick={() => run({ action: 'pair' }, 'Close sign-ups, pair everyone and send SMS now?')}>
            <Shuffle className="w-3.5 h-3.5" /> Pair now
          </button>
          {failed > 0 && (
            <button disabled={busy} className="btn-secondary px-4 py-2 text-xs flex items-center gap-1.5" onClick={() => run({ action: 'resend' })}>
              <Send className="w-3.5 h-3.5" /> Resend {failed} failed SMS
            </button>
          )}
          <button
            disabled={busy}
            className="ml-auto px-4 py-2 text-xs rounded-xl flex items-center gap-1.5 text-[var(--error)] border border-[var(--error)]/40 hover:bg-[var(--error-bg)] disabled:opacity-60"
            onClick={() => {
              if (prompt(`This deletes all ${rows.length} registrations, all pairs and the countdown. It cannot be undone.\n\nType RESET to confirm.`) === 'RESET') run({ action: 'reset' });
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset everything
          </button>
        </div>
        {err && <p role="alert" className="text-sm text-[var(--error)] bg-[var(--error-bg)] px-3 py-2 rounded-xl">{err}</p>}
      </div>

      <div className="regal-card overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border)] text-[var(--muted)]">
              <th className="p-3 font-semibold">Name</th>
              <th className="p-3 font-semibold">Gender</th>
              <th className="p-3 font-semibold">Phone</th>
              <th className="p-3 font-semibold">Buys for</th>
              <th className="p-3 font-semibold">SMS</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={6} className="p-6 text-center text-[var(--muted)]">No sign-ups yet.</td></tr>
            )}
            {rows.map(r => (
              <tr key={r.id} className="border-b border-[var(--border-light)]">
                <td className="p-3 font-medium text-[var(--deep)]">
                  {r.name} {r.inDatabase ? <span className="badge badge-needsinfo ml-1">In database</span> : <span className="badge badge-done ml-1">New</span>}
                </td>
                <td className="p-3 capitalize">{r.gender}</td>
                <td className="p-3 tnum">{r.phone}</td>
                <td className="p-3">{r.giftTo ?? '—'}</td>
                <td className="p-3">{r.sms ?? '—'}</td>
                <td className="p-3 text-right whitespace-nowrap">
                  {r.message && (
                    <a
                      href={`https://wa.me/${r.waNumber}?text=${encodeURIComponent(r.message)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-white bg-[#1E8E4E] hover:bg-[#177A42]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </a>
                  )}
                  {r.group == null && (
                    <button aria-label={`Remove ${r.name}`} disabled={busy} onClick={() => run({ action: 'remove', phone: r.phone }, `Remove ${r.name}?`)} className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--error)] hover:bg-[var(--error-bg)]">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
