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
  title: "Let's Talk — City & Language Diary",
  description:
    'A personal city-isolated language diary and visible third-person live voice bridge for real-world street conversations.',
  applicationName: "Let's Talk",
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: "Let's Talk",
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
  themeColor: '#f5f5f4',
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
      <body className="min-h-dvh bg-[#f5f5f4] text-[#111111] antialiased selection:bg-[#111111] selection:text-white">
        {children}
      </body>
    </html>
  );
}
