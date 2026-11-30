import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Regal Youth Ministry — Fold Reports',
  description: 'Fold follow-up system, member visitation, prayer lists, event attendance, and ministry analytics for Regal Youth Ministry.',
  robots: { index: false, follow: false },
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
