'use client';

import React, { useRef } from 'react';
import {
  LayoutDashboard, Users, HelpCircle, Crown, Calendar, ClipboardList, UserCheck, FileText,
  BarChart3, TrendingUp, Flame, Shuffle, Gift, Trophy, Menu, X, LucideIcon,
} from 'lucide-react';

export type AdminTab =
  | 'overview' | 'members' | 'needsinfo' | 'executives' | 'events' | 'attendance' | 'memberAttendance'
  | 'submissions' | 'performance' | 'analytics' | 'prayer' | 'awards' | 'random' | 'christmas';

type Section = { id: AdminTab; label: string; about: string; icon: LucideIcon; superAdmin?: boolean };

const GROUPS: { title: string; sections: Section[] }[] = [
  {
    title: 'Home',
    sections: [{ id: 'overview', label: 'Overview', about: 'Totals for this period and the list of fold leaders.', icon: LayoutDashboard }],
  },
  {
    title: 'People',
    sections: [
      { id: 'members', label: 'Member directory', about: 'Add, edit, move or remove members.', icon: Users },
      { id: 'needsinfo', label: 'Missing details', about: 'Members whose fold leader says their details need updating.', icon: HelpCircle },
      { id: 'executives', label: 'Roles & executives', about: 'Choose coordinators and executives, and manage the files executives see.', icon: Crown, superAdmin: true },
    ],
  },
  {
    title: 'Events & attendance',
    sections: [
      { id: 'events', label: 'Manage events', about: 'Create or delete events.', icon: Calendar },
      { id: 'attendance', label: 'Attendance by event', about: 'Pick an event to see who came, fold by fold.', icon: ClipboardList },
      { id: 'memberAttendance', label: 'Attendance by person', about: 'Each person’s history, and who has been missing.', icon: UserCheck },
    ],
  },
  {
    title: 'Follow-up',
    sections: [
      { id: 'submissions', label: 'All reports', about: 'Every follow-up and visit report from fold leaders.', icon: FileText },
      { id: 'performance', label: 'Leader activity', about: 'How many of their members each fold leader has reported on.', icon: BarChart3 },
      { id: 'analytics', label: 'Follow-up results', about: 'Whether members who are followed up attend more.', icon: TrendingUp },
      { id: 'prayer', label: 'Prayer requests', about: 'Active prayer requests from every fold.', icon: Flame },
    ],
  },
  {
    title: 'Awards & activities',
    sections: [
      { id: 'awards', label: 'Awards', about: 'Who leads the Zeo Award and the Enlarged Tents Award.', icon: Trophy },
      { id: 'random', label: 'Random picker', about: 'Pick a random person for a game or task.', icon: Shuffle },
      { id: 'christmas', label: 'Christmas gifts', about: 'Sign-ups and pairing for the gift exchange.', icon: Gift, superAdmin: true },
    ],
  },
];

export const adminSection = (id: AdminTab) => GROUPS.flatMap(g => g.sections).find(s => s.id === id)!;

interface Props {
  active: AdminTab;
  isSuperAdmin: boolean;
  onSelect: (tab: AdminTab) => void;
}

/** Grouped sidebar on large screens; below that, a sticky button that opens every section at once. */
export function AdminNav({ active, isSuperAdmin, onSelect }: Props) {
  const menu = useRef<HTMLDialogElement>(null);
  const current = adminSection(active);

  const select = (id: AdminTab) => {
    menu.current?.close();
    onSelect(id);
    window.scrollTo({ top: 0 });
  };

  const renderGroups = (listClass: string, itemClass: string) =>
    GROUPS.map(g => (
      <div key={g.title}>
        <h3 className="px-2.5 mb-1 text-xs font-semibold text-[var(--muted)]">{g.title}</h3>
        <ul className={listClass}>
          {g.sections.filter(s => !s.superAdmin || isSuperAdmin).map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => select(id)}
                aria-current={id === active ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 text-left text-[13px] leading-tight font-medium rounded-lg transition-colors ${itemClass} ${
                  id === active ? 'bg-[var(--deep)] text-[var(--gold-light)]' : 'text-[var(--text2)] hover:bg-[var(--bg2)]'
                }`}
              >
                <Icon className="w-4 h-4 flex-shrink-0" aria-hidden />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    ));

  return (
    <>
      <nav
        aria-label="Admin sections"
        className="hidden lg:block w-52 flex-shrink-0 sticky top-[calc(var(--header-h)+1rem)] max-h-[calc(100vh-var(--header-h)-2rem)] overflow-y-auto space-y-3 no-print"
      >
        {renderGroups('space-y-0.5', 'py-2')}
      </nav>

      <div className="lg:hidden sticky top-[var(--header-h)] z-30 -mx-4 px-4 py-2 bg-[var(--bg)] border-b border-[var(--border)] no-print">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => menu.current?.showModal()}
          className="w-full min-h-[48px] flex items-center gap-3 px-3.5 rounded-xl bg-[var(--card)] border border-[var(--border)] text-left"
        >
          <current.icon className="w-5 h-5 text-[#7A5C00] flex-shrink-0" aria-hidden />
          <span className="flex-1 min-w-0 truncate font-semibold text-[15px] text-[var(--deep)]">{current.label}</span>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
            <Menu className="w-4 h-4" aria-hidden /> Menu
          </span>
        </button>
      </div>

      <dialog
        ref={menu}
        aria-label="Admin sections"
        onClick={e => e.target === e.currentTarget && menu.current?.close()}
        className="lg:hidden fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none max-h-[90dvh] overflow-y-auto rounded-t-2xl bg-[var(--card)] backdrop:bg-black/60"
      >
        <div className="px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3">
          <div className="flex items-center justify-between pl-2.5">
            <h2 className="font-serif text-lg font-bold text-[var(--deep)]">Admin menu</h2>
            <button type="button" aria-label="Close menu" onClick={() => menu.current?.close()} className="w-11 h-11 flex items-center justify-center rounded-full text-[var(--muted)]">
              <X className="w-5 h-5" />
            </button>
          </div>
          {renderGroups('grid grid-cols-2 gap-1.5', 'min-h-[44px] border border-[var(--border-light)]')}
        </div>
      </dialog>
    </>
  );
}
