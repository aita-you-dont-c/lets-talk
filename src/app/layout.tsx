import type { ReactNode } from 'react';
import { Installer } from '@/components/sartha/Installer';
import { fontVariables } from './fonts';
import './sartha.css';
import './sartha-home.css';

export { metadata, viewport } from './metadata';

export default function SarthaLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        {children}
        <Installer />
      </body>
    </html>
  );
}
