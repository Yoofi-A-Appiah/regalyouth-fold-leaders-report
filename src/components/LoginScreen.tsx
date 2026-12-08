'use client';

import React, { useRef, useState } from 'react';
import Script from 'next/script';
import { FileText } from 'lucide-react';
import { Leader } from '@/lib/types';

interface LoginScreenProps {
  clientId: string;
  onSignedIn: (leader: Leader) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ clientId, onSignedIn }) => {
  const buttonRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCredential = async ({ credential }: { credential: string }) => {
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onSignedIn(data.leader);
    } catch (e: any) {
      setError(e.message || 'Sign-in failed. Please try again.');
      setBusy(false);
    }
  };

  const showButton = () => {
    const google = (window as any).google;
    if (!google || !buttonRef.current) return;
    google.accounts.id.initialize({ client_id: clientId, callback: handleCredential });
    google.accounts.id.renderButton(buttonRef.current, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', width: 280 });
  };

  return (
    <div className="min-h-[calc(100vh-var(--header-h))] flex flex-col items-center justify-center px-4 py-8 sm:p-6 bg-[radial-gradient(ellipse_at_top,_var(--gold-pale)_0%,_var(--bg)_65%)]">
      {clientId && (
        <Script
          src="https://accounts.google.com/gsi/client"
          onReady={showButton}
          onError={() => setError('Could not load Google sign-in. Check your connection and refresh.')}
        />
      )}
      <div className="w-full max-w-md regal-card p-6 sm:p-8 shadow-xl text-center">
        <img
          src="https://i.ibb.co/NRNJnvg/regal-youth-logo.png"
          alt=""
          className="w-16 h-16 rounded-full object-cover mx-auto mb-4 ring-2 ring-[var(--gold)] ring-offset-4 ring-offset-[var(--card)]"
        />
        <h2 className="font-serif text-3xl font-bold text-[var(--deep)] text-balance">Fold Follow-Up</h2>
        <p className="text-sm text-[var(--muted)] mt-1.5 mb-7">Sign in with the Google account you gave your admin.</p>

        <div ref={buttonRef} className={`min-h-[44px] flex justify-center ${busy ? 'opacity-50 pointer-events-none' : ''}`} />
        {!clientId && <p className="text-sm text-[var(--error)]">Sign-in is not available right now. Refresh the page or tell your admin.</p>}
        {error && (
          <p role="alert" className="text-sm text-[var(--error)] mt-4 font-medium bg-[var(--error-bg)] px-3 py-2 rounded-xl break-words">
            {error}
          </p>
        )}

        <a
          href="/fold-leaders-manual.pdf"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[#8A6800] transition-colors py-1.5"
        >
          <FileText className="w-3.5 h-3.5 text-[var(--gold)]" />
          <span>Fold Leaders Manual</span>
        </a>
      </div>
    </div>
  );
};
