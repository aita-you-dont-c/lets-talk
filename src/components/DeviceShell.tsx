'use client';

import { useEffect, useState } from 'react';
import { Activity, ChevronLeft, ChevronRight, Users, X } from 'lucide-react';
import type { GuardrailStatus } from '@/types';

interface DeviceShellProps {
  children: React.ReactNode;
  telemetryPanel: React.ReactNode;
  telemetryDrawerOpen: boolean;
  onCloseTelemetryDrawer: () => void;
  guardrails?: GuardrailStatus;
  onLaunchSimStranger: () => void;
}

export function DeviceShell({
  children,
  telemetryPanel,
  telemetryDrawerOpen,
  onCloseTelemetryDrawer,
  guardrails,
  onLaunchSimStranger,
}: DeviceShellProps) {
  const [railExpanded, setRailExpanded] = useState(true);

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
    <div className="min-h-dvh w-full bg-[#FAF8F5] md:flex md:items-center md:justify-center md:gap-5 md:bg-[#EFECE6] md:p-5">
      {/* Main Phone Viewport (edge-to-edge on mobile, realistic phone frame on desktop) */}
      <div className="safe-top safe-bottom relative flex min-h-dvh w-full flex-col bg-[#FAF8F5] md:h-[844px] md:min-h-0 md:max-h-[92vh] md:w-[396px] md:shrink-0 md:overflow-hidden md:rounded-[40px] md:border-[10px] md:border-slate-900 md:pt-0 md:pb-0 md:shadow-2xl">
        {/* Subtle speaker-notch bar visible only on desktop phone frame */}
        <div
          className="hidden shrink-0 items-center justify-center bg-[#FAF8F5] pt-2.5 pb-1 md:flex"
          aria-hidden="true"
        >
          <div className="h-1.5 w-20 rounded-full bg-slate-900/15" />
        </div>

        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>

      {/* Desktop Collapsible Side Rail (unobtrusive Insights, Telemetry & Sim Stranger) */}
      <aside
        aria-label="Desktop insights and simulation controls"
        className="hidden md:flex md:max-h-[92vh] md:flex-col"
      >
        {railExpanded ? (
          <div className="flex max-h-[844px] w-[336px] flex-col overflow-hidden rounded-3xl border border-stone-300/80 bg-[#FAF8F5]/95 shadow-lg backdrop-blur-xs">
            <div className="flex items-center justify-between border-b border-stone-200 px-4 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-600">
                Studio Companion
              </span>
              <button
                type="button"
                onClick={() => setRailExpanded(false)}
                aria-label="Collapse insights rail"
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl text-stone-600 transition hover:bg-stone-200/70 hover:text-stone-900"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{telemetryPanel}</div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5 rounded-3xl border border-stone-300/80 bg-[#FAF8F5]/95 p-2.5 shadow-md">
            <button
              type="button"
              onClick={() => setRailExpanded(true)}
              aria-label="Expand insights rail"
              title="Open Insights & Telemetry"
              className="flex min-h-12 min-w-12 items-center justify-center rounded-2xl border border-stone-200 bg-white text-stone-800 shadow-xs transition hover:bg-stone-50"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onLaunchSimStranger}
              aria-label="Quick launch Simulated Local Stranger"
              title="Launch Simulated Local Stranger"
              className="flex min-h-12 min-w-12 items-center justify-center rounded-2xl bg-orange-700 text-white shadow-xs transition hover:bg-orange-800"
            >
              <Users className="h-5 w-5" aria-hidden="true" />
            </button>
            <div
              className="rounded-xl bg-stone-100 px-2 py-1 text-center text-[11px] font-semibold text-stone-700"
              title="Daily API calls used"
            >
              <Activity className="mx-auto mb-0.5 h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              {dailyUsed}/{dailyCap}
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Slide-Over Telemetry Drawer (< 768px) */}
      {telemetryDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-stone-950/50 backdrop-blur-[1px] md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Insights and telemetry drawer"
          onClick={onCloseTelemetryDrawer}
        >
          <div
            className="safe-top safe-bottom flex h-full w-full max-w-sm flex-col bg-[#FAF8F5] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
              <span className="text-sm font-semibold text-stone-900">Diary Telemetry</span>
              <button
                type="button"
                onClick={onCloseTelemetryDrawer}
                aria-label="Close telemetry drawer"
                className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-800"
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
