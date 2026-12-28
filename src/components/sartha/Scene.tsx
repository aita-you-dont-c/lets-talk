'use client';

import { useEffect, useRef } from 'react';
import { curlPath, ease, type CurlScript } from '@/lib/curl';
import { prefersStill } from './ui';

const TURN_SECONDS = 0.6;
const SIZE = 1.15;

export interface CurlState {
  /** 0 = curl, 1 = the letter. In between, someone is heard but we don't know who yet. */
  open: number;
  speaking?: boolean;
}

const step = (value: number, goal: number, by: number) =>
  value < goal ? Math.min(goal, value + by) : Math.max(goal, value - by);

/** The two curls between the speakers. `facing`: the local's curl is turned towards them. */
export function Scene({ you, them, yourScript, theirScript, facing = true }: {
  you: CurlState;
  them: CurlState;
  yourScript: CurlScript;
  theirScript: CurlScript;
  facing?: boolean;
}) {
  const yours = useRef<SVGPathElement>(null);
  const theirs = useRef<SVGPathElement>(null);
  const goal = useRef({ you, them });
  goal.current = { you, them };

  useEffect(() => {
    const still = prefersStill();
    const now = { you: { open: 0, turn: 0 }, them: { open: 0, turn: 0 } };
    const drawn = { you: '', them: '' };
    let frame = 0;
    let last = 0;
    const draw = (time: number) => {
      const dt = still ? 1 : Math.min(0.1, (time - last) / 1000 || 0) / TURN_SECONDS;
      last = time;
      for (const who of ['you', 'them'] as const) {
        const mine = goal.current[who];
        const other = goal.current[who === 'you' ? 'them' : 'you'];
        const it = now[who];
        it.open = step(it.open, mine.open, dt);
        it.turn = step(it.turn, other.open === 1 && other.speaking && mine.open === 0 ? 1 : 0, dt);
        const beat = mine.speaking && !still ? 0.025 * Math.sin((time / 1000) * 7) : 0;
        const open = ease(it.open);
        const upright = who === 'them' && !facing ? 180 * (1 - open) : 0;
        const turn = upright + 120 * ease(it.turn) * (1 - open);
        const key = [open.toFixed(3), turn.toFixed(1), beat.toFixed(4)].join();
        const path = who === 'you' ? yours.current : theirs.current;
        if (path && key !== drawn[who]) {
          drawn[who] = key;
          const [x, y] = who === 'you' ? [100, 165] : [260, 95];
          const size = SIZE * (1 + beat);
          path.setAttribute('d', curlPath(who === 'you' ? yourScript : theirScript, open, turn));
          path.setAttribute('transform', `translate(${x} ${y}) scale(${size})`);
          path.setAttribute('stroke-width', String(18 / size));
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [yourScript, theirScript, facing]);

  const look = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg viewBox="0 15 360 230" aria-hidden="true">
      <path ref={yours} {...look} stroke="var(--you)" />
      <g transform={facing ? 'rotate(180 260 95)' : undefined}>
        <path ref={theirs} {...look} stroke="var(--them)" />
      </g>
    </svg>
  );
}
