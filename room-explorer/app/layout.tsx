import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/space-grotesk/index.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Roam — 3D Space Explorer',
  description: 'Walk or drive inside a 3D reconstruction of a 360° photo.',
};
export const viewport: Viewport = { themeColor: '#151614', viewportFit: 'cover' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
