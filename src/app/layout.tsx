import type { Metadata, Viewport } from 'next';
import './globals.css';
import { PreferencesProvider } from '@/components/PreferencesProvider';
import { DialogProvider } from '@/components/DialogProvider';

export const metadata: Metadata = {
  title: 'Web Note',
  description: '1인 전용 개인용 웹 쪽지 및 메모 시스템',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Web Note',
  },
  icons: {
    icon: '/icons/icon.svg',
    apple: '/icons/icon.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#132238',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="h-full" suppressHydrationWarning>
      <body className="h-full bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <PreferencesProvider>
          <DialogProvider>{children}</DialogProvider>
        </PreferencesProvider>
      </body>
    </html>
  );
}
