'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PersonDetails, UpdatePersonPayload } from '@/lib/types';

export type EditTarget = PersonDetails & { personId?: string; name: string; email?: string };

const FIELDS: { key: keyof PersonDetails; label: string; type?: string }[] = [
  { key: 'phone', label: 'Phone number', type: 'tel' },
  { key: 'birthday', label: 'Birthday', type: 'date' },
  { key: 'gender', label: 'Gender' },
  { key: 'location', label: 'Where they live' },
  { key: 'occupation', label: 'School or work' },
  { key: 'emergencyContact', label: 'Parent or emergency contact' },
];

export function EditPersonDialog({ person, showEmail, onSave, onClose }: {
  person: EditTarget;
  showEmail: boolean;
  onSave: (payload: UpdatePersonPayload) => Promise<void>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { name, email, ...details } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    try {
      await onSave({ personId: person.personId || '', name, details, email });
      onClose();
    } catch {
      setSaving(false); // the page already shows the error; keep what was typed
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="edit-person-title"
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 backdrop:bg-black/60"
    >
      <form onSubmit={submit} className="space-y-4">
        <h3 id="edit-person-title" className="font-serif text-lg font-bold text-[var(--deep)]">Edit {person.name}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-xs font-semibold text-[var(--deep)] sm:col-span-2">
            <span className="block mb-1">Full name</span>
            <input name="name" required maxLength={80} defaultValue={person.name} className="regal-input text-sm" />
          </label>
          {showEmail && (
            <label className="block text-xs font-semibold text-[var(--deep)] sm:col-span-2">
              <span className="block mb-1">Google email (they sign in with this)</span>
              <input name="email" type="email" maxLength={200} defaultValue={person.email || ''} className="regal-input text-sm" />
            </label>
          )}
          {FIELDS.map(f => (
            <label key={f.key} className="block text-xs font-semibold text-[var(--deep)]">
              <span className="block mb-1">{f.label}</span>
              {f.key === 'gender' ? (
                <select name="gender" defaultValue={person.gender || ''} className="regal-input text-sm">
                  <option value="">Not set</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              ) : (
                <input name={f.key} type={f.type || 'text'} defaultValue={person[f.key] || ''} maxLength={f.type === 'date' ? undefined : 200} className="regal-input text-sm" />
              )}
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-xs font-semibold">Cancel</button>
          <button type="submit" disabled={saving} className="btn-gold px-4 py-2 text-xs font-semibold">{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  );
}
