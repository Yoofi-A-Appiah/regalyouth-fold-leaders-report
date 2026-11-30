import type { Metadata } from 'next';
import { Shrikhand, Caveat } from 'next/font/google';

const display = Shrikhand({ weight: '400', subsets: ['latin'], variable: '--font-display', display: 'swap' });
const hand = Caveat({ weight: ['500', '700'], subsets: ['latin'], variable: '--font-hand', display: 'swap' });

export const metadata: Metadata = {
  title: 'Regal Youth Exchange of Gifts',
  description: 'Sign up for the Regal Youth Christmas exchange of gifts.',
};

export default function ChristmasLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${display.variable} ${hand.variable}`}>{children}</div>;
}
