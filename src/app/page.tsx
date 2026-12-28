import { App } from '@/components/sartha/App';
import { Splash } from '@/components/sartha/Splash';

// Every screen is this one page (see next.config.ts), so moving between them never waits for the network.
export const dynamic = 'force-static';

export default function Page() {
  return <App splash={<Splash />} />;
}
