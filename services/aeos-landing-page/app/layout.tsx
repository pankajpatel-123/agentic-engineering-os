import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AEOS Demos',
  description: 'Explore AEOS demonstrations',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
