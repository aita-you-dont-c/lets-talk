import {
  Anek_Bangla,
  Anek_Devanagari,
  Anek_Gujarati,
  Anek_Gurmukhi,
  Anek_Kannada,
  Anek_Latin,
  Anek_Malayalam,
  Anek_Odia,
  Anek_Tamil,
  Anek_Telugu,
} from 'next/font/google';

/*
 * Anek, one family across every script (SIL Open Font License, see /fonts/OFL.txt).
 * Next hosts the files with the app. Only Latin is preloaded: each other file has a
 * unicode-range, so the browser fetches it when that script first appears on screen.
 */
const latin = Anek_Latin({ subsets: ['latin'], variable: '--f-latin', display: 'swap' });
const devanagari = Anek_Devanagari({ preload: false, variable: '--f-hi', display: 'swap' });
const kannada = Anek_Kannada({ preload: false, variable: '--f-kn', display: 'swap' });
const tamil = Anek_Tamil({ preload: false, variable: '--f-ta', display: 'swap' });
const telugu = Anek_Telugu({ preload: false, variable: '--f-te', display: 'swap' });
const malayalam = Anek_Malayalam({ preload: false, variable: '--f-ml', display: 'swap' });
const bangla = Anek_Bangla({ preload: false, variable: '--f-bn', display: 'swap' });
const gujarati = Anek_Gujarati({ preload: false, variable: '--f-gu', display: 'swap' });
const gurmukhi = Anek_Gurmukhi({ preload: false, variable: '--f-pa', display: 'swap' });
const odia = Anek_Odia({ preload: false, variable: '--f-or', display: 'swap' });

export const fontVariables = [
  latin, devanagari, kannada, tamil, telugu, malayalam, bangla, gujarati, gurmukhi, odia,
].map((font) => font.variable).join(' ');
