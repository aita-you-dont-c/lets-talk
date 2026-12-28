'use client';

import { useLayoutEffect, type RefObject } from 'react';

/** Shrinks the words on a talk screen until both halves fit. One size for both, so neither gets less. */
export function useFit(screen: RefObject<HTMLElement | null>, content: unknown) {
  useLayoutEffect(() => {
    const el = screen.current;
    if (!el) return;
    const tooTall = (side: HTMLElement) => {
      const box = getComputedStyle(side);
      const room = side.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom) + 1;
      let used = 0;
      for (const child of side.children) {
        const css = getComputedStyle(child);
        used += (child as HTMLElement).offsetHeight + parseFloat(css.marginTop) + parseFloat(css.marginBottom);
      }
      return used > room;
    };
    const fit = () => {
      const sides = [...el.querySelectorAll<HTMLElement>('.side')];
      for (const tight of [false, true]) {
        el.classList.toggle('tight', tight);
        for (let k = 1; k > 0.5; k -= 0.05) {
          el.style.setProperty('--k', k.toFixed(2));
          if (!sides.some(tooTall)) return;
        }
      }
    };
    fit();
    let on = true;
    void document.fonts?.ready.then(() => on && fit());
    window.addEventListener('resize', fit);
    return () => {
      on = false;
      window.removeEventListener('resize', fit);
    };
  }, [screen, content]);
}
