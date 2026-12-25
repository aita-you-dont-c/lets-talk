import type { Metadata, Viewport } from 'next';
import {
  Inter,
  Noto_Sans,
  Noto_Sans_Devanagari,
  Noto_Sans_Kannada,
  Noto_Sans_Tamil,
  Noto_Sans_Telugu,
} from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const notoSans = Noto_Sans({
  subsets: ['latin'],
  variable: '--font-noto-sans',
  display: 'swap',
});

const notoKannada = Noto_Sans_Kannada({
  subsets: ['kannada', 'latin'],
  variable: '--font-noto-kannada',
  display: 'swap',
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ['tamil', 'latin'],
  variable: '--font-noto-tamil',
  display: 'swap',
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari', 'latin'],
  variable: '--font-noto-devanagari',
  display: 'swap',
});

const notoTelugu = Noto_Sans_Telugu({
  subsets: ['telugu', 'latin'],
  variable: '--font-noto-telugu',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Setu Diary — City & Language Companion',
  description:
    'A personal city and language diary with a live third-person cultural bridge across Indian cities.',
  applicationName: 'Setu Diary',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Setu Diary',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#FAF8F5',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const fontClasses = [
    inter.variable,
    notoSans.variable,
    notoKannada.variable,
    notoTamil.variable,
    notoDevanagari.variable,
    notoTelugu.variable,
  ].join(' ');

  return (
    <html lang="en" className={fontClasses}>
      <body className="min-h-dvh bg-[#FAF8F5] text-stone-900 antialiased selection:bg-orange-200 selection:text-stone-900">
        {children}
      </body>
    </html>
  );
}
