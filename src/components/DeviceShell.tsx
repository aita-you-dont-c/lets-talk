'use client';

import { useEffect, useState } from 'react';
import { Activity, ChevronLeft, ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import type { GuardrailStatus } from '@/types';

interface DeviceShellProps {
  children: React.ReactNode;
  telemetryPanel: React.ReactNode;
  telemetryDrawerOpen: boolean;
  onToggleTelemetryDrawer: () => void;
  onCloseTelemetryDrawer: () => void;
  guardrails?: GuardrailStatus;
  frameRef: React.RefObject<HTMLDivElement | null>;
  frameOverlay?: React.ReactNode;
}

export function DeviceShell({
  children,
  telemetryPanel,
  telemetryDrawerOpen,
  onToggleTelemetryDrawer,
  onCloseTelemetryDrawer,
  guardrails,
  frameRef,
  frameOverlay,
}: DeviceShellProps) {
  const [desktopRailExpanded, setDesktopRailExpanded] = useState(true);

  useEffect(() => {
    if (!telemetryDrawerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseTelemetryDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [telemetryDrawerOpen, onCloseTelemetryDrawer]);

  const dailyUsed = guardrails?.dailyCallsUsed ?? 0;
  const dailyCap = guardrails?.dailyCallCap ?? 200;

  return (
    <div className="h-dvh w-full overflow-hidden bg-[#f5f5f4] md:flex md:items-center md:justify-center md:gap-6 md:bg-[#ebebea] md:p-4">
      {/* Centered 390×844 Reference Frame (edge-to-edge on <768px mobile PWA) */}
      <div
        ref={frameRef}
        className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#f5f5f4] md:h-[min(844px,calc(100dvh-32px))] md:min-h-0 md:w-[390px] md:shrink-0 md:rounded-[28px] md:border-2 md:border-[#111111] md:shadow-[0_12px_36px_rgba(17,17,17,0.12)]"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
        {frameOverlay}
      </div>

      {/* Tablet (768–1023px) Outer Margin Toggle for Slide-Over S8b Drawer */}
      <button
        type="button"
        onClick={onToggleTelemetryDrawer}
        aria-label="Toggle Insights and Simulator drawer"
        className="hidden md:fixed md:right-4 md:top-1/2 md:inline-flex md:min-h-12 md:min-w-12 md:-translate-y-1/2 md:flex-col md:items-center md:justify-center md:gap-1 md:rounded-xl md:border-2 md:border-[#111111] md:bg-white md:px-2 md:py-2.5 md:text-[#111111] lg:hidden"
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        <span className="text-[11px] font-semibold leading-none">Insights</span>
      </button>

      {/* Wide Desktop (≥1024px) Persistent Collapsible 320px Outside Side Rail */}
      <aside
        aria-label="Insights and simulated launcher rail"
        className="hidden lg:flex lg:max-h-[min(844px,calc(100dvh-32px))] lg:flex-col"
      >
        {desktopRailExpanded ? (
          <div className="flex max-h-[min(844px,calc(100dvh-32px))] w-[320px] flex-col overflow-hidden rounded-2xl border border-[#d4d4d4] bg-white">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#d4d4d4] px-4">
              <span className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                Insights &amp; Simulator
              </span>
              <button
                type="button"
                onClick={() => setDesktopRailExpanded(false)}
                aria-label="Collapse side rail"
                className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-transparent text-[#525252] transition hover:border-[#d4d4d4] hover:text-[#111111]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{telemetryPanel}</div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[#d4d4d4] bg-white p-2">
            <button
              type="button"
              onClick={() => setDesktopRailExpanded(true)}
              aria-label="Expand Insights and Simulator rail"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#111111] bg-[#111111] text-white"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
            <div
              className="rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] px-2 py-1.5 text-center text-[11px] font-semibold text-[#111111]"
              title="Daily live API calls used"
            >
              <Activity className="mx-auto mb-0.5 h-3.5 w-3.5" aria-hidden="true" />
              {dailyUsed}/{dailyCap}
            </div>
          </div>
        )}
      </aside>

      {/* Mobile (<768px) & Tablet (768–1023px) Slide-Over S8b Drawer */}
      {telemetryDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#111111]/45 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Insights and simulator drawer"
          onClick={onCloseTelemetryDrawer}
        >
          <div
            className="safe-top safe-bottom flex h-full w-full max-w-[340px] flex-col border-l-2 border-[#111111] bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#d4d4d4] px-4">
              <span className="text-sm font-bold text-[#111111]">Insights &amp; Simulator</span>
              <button
                type="button"
                onClick={onCloseTelemetryDrawer}
                aria-label="Close insights drawer"
                className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] text-[#111111]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{telemetryPanel}</div>
          </div>
        </div>
      )}
    </div>
  );
}
