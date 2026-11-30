'use client';

import React, { useCallback, useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { AlertCircle } from 'lucide-react';

type State = { endsAt: string | null; status: 'idle' | 'open' | 'pairing' | 'paired'; count: number };

const post = async (body: object) => {
  const res = await fetch('/api/christmas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
};

const pad = (n: number) => String(n).padStart(2, '0');

export default function ChristmasPage() {
  const [state, setState] = useState<State | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [form, setForm] = useState({ name: '', gender: '', phone: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const load = useCallback(() => fetch('/api/christmas', { cache: 'no-store' }).then(r => r.json()).then(setState).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = state?.endsAt ? Math.max(0, new Date(state.endsAt).getTime() - now) : 0;
  const isOpen = state?.status === 'open' && left > 0;
  const isClosed = state?.status === 'pairing' || state?.status === 'paired' || (state?.status === 'open' && left === 0);
  // Countdown just hit zero -> refetch; the server pairs everyone and sends SMS.
  useEffect(() => {
    if (state?.status === 'open' && state.endsAt && left === 0) load();
  }, [left, state, load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await post({ action: 'register', ...form });
      try { localStorage.setItem(TOKEN_KEY, token); } catch {}
      setDone(true);
      load();
      confetti({ particleCount: 160, spread: 90, origin: { y: 0.55 }, colors: ['#1C7A4D', '#E9C46A', '#F6E7CB', '#0B3D26'] });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const h = Math.floor(left / 3_600_000), m = Math.floor((left % 3_600_000) / 60_000), s = Math.floor((left % 60_000) / 1000);

  return (
    <main className="wrap relative min-h-[100dvh] overflow-x-hidden pb-8">
      <style>{CSS}</style>
      <div aria-hidden className="ribbon-v" />

      <header className="relative z-10 mx-auto max-w-3xl px-4 pt-6 pb-12 text-center sm:pb-14">
        <h1 className="title"><span className="title-sm">Regal Youth</span>Exchange of Gifts</h1>
        <p className="mx-auto mt-3 max-w-sm rounded-xl bg-[#6B0A13]/85 px-4 py-2 text-sm leading-snug text-balance text-[#F6E7CB] shadow-[0_6px_16px_rgba(40,0,0,0.35)]">
          {isClosed ? 'Registration is closed.' : 'Register before the time runs out.'}{state && state.count > 0 && ` ${state.count} ${state.count === 1 ? 'person has' : 'people have'} registered.`}
        </p>
      </header>

      {/* The horizontal ribbon carries the countdown; the bow ties it to the vertical ribbon. */}
      <section aria-label="Time left to sign up" className="ribbon-h relative z-20">
        <Bow />
        <div className="relative flex items-end justify-center gap-4 px-4 pt-6 pb-2.5 sm:gap-8">
          {state?.status === 'open' && !isClosed ? (
            [['hrs', h], ['min', m], ['sec', s]].map(([label, v]) => (
              <React.Fragment key={label}>
                <span className="flex w-[4.5rem] flex-col items-center sm:w-24">
                  <span className="digit">{state ? pad(v as number) : '--'}</span>
                  <span className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F6E7CB]/85">{label}</span>
                </span>
              </React.Fragment>
            ))
          ) : (
            <span className="ribbon-word">{!state ? 'Loading…' : isClosed ? 'Registration closed' : 'Registration not open yet'}</span>
          )}
        </div>
      </section>

      <div className="relative z-10 mx-auto w-full max-w-[25rem] px-4">
        <Twine />
        <div className="tag-shadow">
          <div key={done ? 'back' : 'front'} className={`tag ${done ? 'flip-in' : ''}`}>
            <span aria-hidden className="tag-hole" />

            {!state && <p className="hand pt-4 text-center text-3xl">Loading…</p>}

            {state?.status === 'idle' && (
              <div className="pt-2 text-center">
                <p className="hand text-4xl font-bold">Not open yet</p>
                <p className="mt-2 text-[15px] text-[#4A321C]">Registration has not started. Please check this link again later.</p>
              </div>
            )}

            {isClosed && <PartnerLookup />}

            {isOpen && done && (
              <div className="pt-2 text-center">
                <p className="hand text-[2.6rem] font-bold leading-none">Thank you, {form.name.split(' ')[0]}!</p>
                <p className="mt-3 text-[15px] text-[#4A321C]">You are registered. When the time runs out, open this page again on this phone to see your gift partner. We will also send it to <strong className="font-semibold text-[#2B1A0E]">{form.phone}</strong> on WhatsApp.</p>
              </div>
            )}

            {isOpen && !done && (
              <form onSubmit={submit} className="space-y-3">
                <label className="block">
                  <span className="field-label">Full name</span>
                  <input className="field" required autoFocus autoComplete="name" placeholder="Ama Mensah" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                </label>
                <fieldset>
                  <legend className="field-label">Gender</legend>
                  <div className="mt-1.5 grid grid-cols-2 gap-3">
                    {['male', 'female'].map((g, i) => (
                      <label key={g} className={`stamp ${form.gender === g ? 'on' : ''}`} style={{ rotate: i ? '1.5deg' : '-1.5deg' }}>
                        <input type="radio" name="gender" value={g} required className="sr-only" checked={form.gender === g} onChange={() => setForm({ ...form, gender: g })} />
                        {g}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="block">
                  <span className="field-label">Phone number</span>
                  <input className="field" required type="tel" inputMode="tel" autoComplete="tel" placeholder="024 123 4567" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
                  <span className="mt-1 block text-[13px] leading-snug text-[#4A321C]">Use your WhatsApp number. We will send your gift partner&apos;s details to it.</span>
                </label>
                {error && (
                  <p role="alert" className="flex items-start gap-2 text-sm font-medium text-[#8A0F1A]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                  </p>
                )}
                <button disabled={busy} className="save-btn">{busy ? 'Saving…' : 'Save'}</button>
              </form>
            )}

          </div>
        </div>

      </div>
    </main>
  );
}

const TOKEN_KEY = 'regal-xmas-token';

function PartnerLookup() {
  const [result, setResult] = useState<{ name: string; partners: { name: string; phone: string }[] } | null>(null);
  const [status, setStatus] = useState<'loading' | 'none' | 'error' | 'ok'>('loading');

  useEffect(() => {
    let token: string | null = null;
    try { token = localStorage.getItem(TOKEN_KEY); } catch {}
    if (!token) { setStatus('none'); return; }
    post({ action: 'lookup', token })
      .then(r => { setResult(r); setStatus('ok'); })
      .catch(() => setStatus('error'));
  }, []);

  if (status === 'ok' && result) {
    return (
      <div className="pt-1 text-center">
        <p className="text-[15px] text-[#4A321C]">{result.name.split(' ')[0]}, your gift partner{result.partners.length > 1 ? 's are' : ' is'}:</p>
        {result.partners.map(p => (
          <div key={p.phone} className="mt-3">
            <p className="hand text-[2.4rem] font-bold leading-none">{p.name}</p>
            <a href={`tel:${p.phone}`} className="mt-1 inline-block text-lg font-semibold text-[#0F5132] underline underline-offset-4">{p.phone}</a>
          </div>
        ))}
        <p className="mt-4 text-[15px] text-[#4A321C]">Please call them and prepare a gift. Merry Christmas!</p>
      </div>
    );
  }

  return (
    <div className="pt-2 text-center">
      <p className="hand text-4xl font-bold">{status === 'loading' ? 'Loading…' : 'Registration closed'}</p>
      {status !== 'loading' && (
        <p className="mt-2 text-[15px] text-[#4A321C]">Everyone has been paired. Your gift partner&apos;s name and number will be sent to you on WhatsApp. Merry Christmas!</p>
      )}
    </div>
  );
}

function Bow() {
  return (
    <svg aria-hidden className="bow" viewBox="0 0 160 112" width="150" height="105">
      <defs>
        <linearGradient id="satin" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#0B3D26" />
          <stop offset=".45" stopColor="#2E9C64" />
          <stop offset=".6" stopColor="#1C7A4D" />
          <stop offset="1" stopColor="#0B3D26" />
        </linearGradient>
      </defs>
      <path d="M74 54 L50 108 L61 101 L68 111 L82 58Z" fill="url(#satin)" />
      <path d="M86 54 L110 108 L99 101 L92 111 L78 58Z" fill="url(#satin)" />
      <path d="M80 50 C58 8 6 6 12 40 C16 68 60 64 80 50Z" fill="url(#satin)" />
      <path d="M80 50 C102 8 154 6 148 40 C144 68 100 64 80 50Z" fill="url(#satin)" />
      <path d="M78 48 C62 26 30 22 30 40 C32 54 60 54 78 48Z" fill="#082C1B" opacity=".55" />
      <path d="M82 48 C98 26 130 22 130 40 C128 54 100 54 82 48Z" fill="#082C1B" opacity=".55" />
      <rect x="67" y="36" width="26" height="28" rx="9" fill="url(#satin)" stroke="#E9C46A" strokeOpacity=".5" />
    </svg>
  );
}

function Twine() {
  return (
    <svg aria-hidden className="mx-auto -mt-px block h-6 w-16" viewBox="0 0 64 40" preserveAspectRatio="none" fill="none">
      <path d="M32 0 C24 14 40 24 32 40" stroke="#F6E7CB" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="5 3" />
    </svg>
  );
}

const PAPER = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Cg fill='%23E9C46A'%3E%3Cpath d='M28 14l3.5 8.5L40 26l-8.5 3.5L28 38l-3.5-8.5L16 26l8.5-3.5z'/%3E%3Cpath d='M88 72l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z'/%3E%3C/g%3E%3Cg fill='%23F6E7CB'%3E%3Ccircle cx='86' cy='22' r='3'/%3E%3Ccircle cx='26' cy='88' r='2.5'/%3E%3Ccircle cx='58' cy='54' r='1.8'/%3E%3Ccircle cx='108' cy='108' r='1.8'/%3E%3C/g%3E%3Cg fill='none' stroke='%23F6E7CB' stroke-width='2' stroke-linecap='round' opacity='.55'%3E%3Cpath d='M60 96v16M52 104h16M54.5 98.5l11 11M65.5 98.5l-11 11'/%3E%3C/g%3E%3C/svg%3E")`;
const KRAFT = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3'/%3E%3CfeColorMatrix values='0 0 0 0 .32 0 0 0 0 .2 0 0 0 0 .08 0 0 0 .22 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;
const SATIN_V = 'linear-gradient(90deg, #0B3D26 0%, #1C7A4D 30%, #3DAA72 48%, #1C7A4D 62%, #0B3D26 100%)';
const SATIN_H = 'linear-gradient(180deg, #0B3D26 0%, #1C7A4D 28%, #3DAA72 46%, #1C7A4D 64%, #0B3D26 100%)';

const CSS = `
.wrap {
  background-color: #A3121F;
  background-image: radial-gradient(ellipse at 50% 30%, transparent 40%, rgba(60,0,8,.45) 100%), ${PAPER}, repeating-linear-gradient(45deg, rgba(138,15,26,.55) 0 14px, transparent 14px 28px);
  color: #F6E7CB;
  caret-color: #0F5132;
}
.wrap ::selection { background: #E9C46A; color: #2B1A0E; }
.ribbon-v { position: absolute; top: 0; bottom: 0; left: 50%; width: 64px; transform: translateX(-50%); background: ${SATIN_V}; box-shadow: 0 0 0 1px rgba(0,0,0,.15), 6px 0 18px rgba(40,0,0,.35); }
.ribbon-v::before, .ribbon-v::after, .ribbon-h::before, .ribbon-h::after { content: ''; position: absolute; border: 0 dashed rgba(233,196,106,.55); }
.ribbon-v::before { top: 0; bottom: 0; left: 6px; border-left-width: 1px; }
.ribbon-v::after { top: 0; bottom: 0; right: 6px; border-right-width: 1px; }
.ribbon-h { background: ${SATIN_H}; box-shadow: 0 10px 24px rgba(40,0,0,.45); animation: unroll 1s cubic-bezier(.16,1,.3,1) both; }
.ribbon-h::before { left: 0; right: 0; top: 7px; border-top-width: 1px; }
.ribbon-h::after { left: 0; right: 0; bottom: 7px; border-bottom-width: 1px; }
.bow { position: absolute; left: 50%; top: -48px; width: 116px; height: auto; transform: translateX(-50%); filter: drop-shadow(0 8px 10px rgba(40,0,0,.45)); animation: pop .7s .55s cubic-bezier(.34,1.56,.64,1) both; z-index: 2; }
.title { font-family: var(--font-display), serif; font-size: clamp(2.1rem, 9.5vw, 4.5rem); line-height: 1; letter-spacing: -0.01em; color: #F6E7CB; text-shadow: 0 3px 0 #6B0A13, 0 10px 24px rgba(40,0,0,.5); text-wrap: balance; }
.title-sm { display: block; font-size: .42em; line-height: 1.2; margin-bottom: .15em; }
.digit { font-family: var(--font-display), serif; font-size: clamp(2.1rem, 9vw, 3.25rem); line-height: 1; color: #F6E7CB; font-variant-numeric: tabular-nums; text-shadow: 0 2px 6px rgba(0,0,0,.35); }
.ribbon-word { font-family: var(--font-display), serif; font-size: clamp(1.9rem, 8vw, 2.75rem); line-height: 1.1; color: #F6E7CB; text-shadow: 0 2px 6px rgba(0,0,0,.35); padding: .75rem 0 .25rem; }
.hand { font-family: var(--font-hand), cursive; color: #2B1A0E; }
.tag-shadow { filter: drop-shadow(0 22px 26px rgba(40,0,0,.5)) drop-shadow(0 2px 3px rgba(40,0,0,.3)); rotate: -1.5deg; }
.tag { position: relative; padding: 2.75rem 1.5rem 1.25rem; color: #2B1A0E; background-color: #D8B68A; background-image: ${KRAFT}; clip-path: polygon(16% 0, 84% 0, 100% 10%, 100% 100%, 0 100%, 0 10%); }
.tag-hole { position: absolute; top: 12px; left: 50%; width: 22px; height: 22px; transform: translateX(-50%); border-radius: 9999px; background: #6B0A13; box-shadow: 0 0 0 5px #F1E2C4, inset 0 2px 3px rgba(0,0,0,.5); }
.field-label { display: block; font-size: 12px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #4A321C; }
.field { width: 100%; background: transparent; border: 0; border-bottom: 2px dashed rgba(43,26,14,.45); padding: 2px 4px 4px; font-family: var(--font-hand), cursive; font-size: 1.6rem; font-weight: 700; line-height: 1.1; color: #2B1A0E; border-radius: 4px 4px 0 0; transition: background-color .2s, border-color .2s; }
.field::placeholder { color: #5A4029; opacity: .7; font-weight: 500; }
.field:focus { outline: none; border-bottom-style: solid; border-color: #0F5132; background: rgba(255,248,232,.4); }
.stamp { display: block; cursor: pointer; text-align: center; text-transform: uppercase; letter-spacing: .16em; font-weight: 800; font-size: 13px; padding: .55rem 0; border: 2.5px solid #2B1A0E; border-radius: 6px; color: #2B1A0E; transition: background-color .15s, color .15s, transform .15s; }
.stamp:hover { background: rgba(255,248,232,.35); }
.stamp.on { background: #8A0F1A; border-color: #8A0F1A; color: #F6E7CB; transform: scale(1.03); }
.stamp:has(input:focus-visible) { outline: 3px solid #0F5132; outline-offset: 2px; }
.save-btn { width: 100%; padding: .8rem 1rem; border-radius: 10px; font-weight: 700; font-size: 1rem; color: #FFFFFF; background: #0F5132; box-shadow: 0 4px 10px rgba(11,61,38,.35); transition: background-color .15s; }
.save-btn:hover:not(:disabled) { background: #146B42; }
.save-btn:focus-visible { outline: 3px solid #E9C46A; outline-offset: 3px; }
.save-btn:disabled { opacity: .7; cursor: progress; }
.flip-in { animation: flip .7s cubic-bezier(.16,1,.3,1) both; }
@keyframes unroll { from { clip-path: inset(0 50% 0 50%); } to { clip-path: inset(-80px 0 0 0); } }
@keyframes pop { from { transform: translateX(-50%) scale(.4) rotate(-12deg); opacity: 0; } to { transform: translateX(-50%) scale(1); opacity: 1; } }
@keyframes flip { from { transform: perspective(900px) rotateY(-90deg); } to { transform: perspective(900px) rotateY(0); } }
@media (prefers-reduced-motion: reduce) { .ribbon-h, .bow, .flip-in { animation: none; } }
`;
