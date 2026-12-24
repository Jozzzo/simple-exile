import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Simple Exile: Path of Exile 2 Passive Tree',
  description: 'A beginner-friendly passive skill tree for Path of Exile 2',
};

export const viewport: Viewport = { themeColor: '#07090c' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
