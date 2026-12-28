import type { Metadata, Viewport } from 'next';

const TITLE = 'Sartha';
const TAGLINE = 'Learn a city by talking to it.';
const DESCRIPTION =
  'Put your phone between you and someone who speaks another language. You each speak your own. Sartha carries it across, and keeps the words for you.';

/** Where the app is hosted, so link previews get a full address. Vercel sets its own, without https://. */
function siteUrl(): URL {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const site = process.env.NEXT_PUBLIC_SITE_URL || (vercel && `https://${vercel}`);
  return new URL(site || 'http://localhost:3000');
}

const image = { url: '/og.png', width: 1200, height: 630, alt: `Sartha. ${TAGLINE}` };

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: TITLE, template: `%s · ${TITLE}` },
  description: DESCRIPTION,
  applicationName: TITLE,
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
    apple: { url: '/icons/apple-touch-180.png', sizes: '180x180', type: 'image/png' },
  },
  appleWebApp: { capable: true, title: TITLE, statusBarStyle: 'default' },
  openGraph: {
    type: 'website',
    siteName: TITLE,
    title: `${TITLE}. ${TAGLINE}`,
    description: DESCRIPTION,
    locale: 'en_IN',
    images: [image],
  },
  twitter: { card: 'summary_large_image', title: `${TITLE}. ${TAGLINE}`, description: DESCRIPTION, images: [image] },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#FFFFFF',
};
