import crypto from 'node:crypto';
import type {
  ApiCallRecord,
  FeedbackEntry,
  FunnelEventName,
  SarvamProduct,
  TelemetrySnapshot,
} from '@/types';
import { getExpressiveTtsPublicLabel } from './env';
import { getGuardrailStatus } from './guardrails';

const MAX_RECENT_CALLS = 50;
const MAX_RECENT_FEEDBACK = 50;
const MAX_LATENCY_SAMPLES = 500;

interface TelemetryState {
  productCounts: Record<SarvamProduct, number>;
  funnelCounts: Record<FunnelEventName, number>;
  recentCalls: ApiCallRecord[];
  latenciesMs: number[];
  feedbackUp: number;
  feedbackDown: number;
  recentFeedback: FeedbackEntry[];
}

const globalForTelemetry = globalThis as unknown as {
  __setuSarvamTelemetry?: TelemetryState;
};

function createEmptyState(): TelemetryState {
  return {
    productCounts: {
      sarvam_105b: 0,
      saaras_v4: 0,
      bulbul_tts: 0,
      mayura_translate: 0,
      sarvam_prism: 0,
      document_ai: 0,
    },
    funnelCounts: {
      diary_created: 0,
      prep_phrase_played: 0,
      bridge_turn_completed: 0,
      diary_item_auto_captured: 0,
      leisure_practice_completed: 0,
      sign_scanned: 0,
      feedback_submitted: 0,
    },
    recentCalls: [],
    latenciesMs: [],
    feedbackUp: 0,
    feedbackDown: 0,
    recentFeedback: [],
  };
}

function getState(): TelemetryState {
  if (!globalForTelemetry.__setuSarvamTelemetry) {
    globalForTelemetry.__setuSarvamTelemetry = createEmptyState();
  }
  return globalForTelemetry.__setuSarvamTelemetry;
}

function computePercentile(values: number[], pct: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1)
  );
  return Math.round(sorted[idx]);
}

export interface RecordApiCallInput {
  id?: string;
  product: SarvamProduct;
  operation: string;
  model: string;
  cached: boolean;
  mocked: boolean;
  latencyMs: number;
  requestId: string;
  warnings: string | null;
  guardrailTriggered?: string;
  timestamp?: string;
}

export function recordApiCall(input: RecordApiCallInput): ApiCallRecord {
  const state = getState();
  const record: ApiCallRecord = {
    id: input.id ?? crypto.randomUUID(),
    product: input.product,
    operation: input.operation,
    model: input.model,
    cached: input.cached,
    mocked: input.mocked,
    latencyMs: Math.max(0, Math.round(input.latencyMs)),
    requestId: input.requestId,
    warnings: input.warnings,
    guardrailTriggered: input.guardrailTriggered,
    timestamp: input.timestamp ?? new Date().toISOString(),
  };

  state.productCounts[record.product] = (state.productCounts[record.product] ?? 0) + 1;
  state.recentCalls.push(record);
  if (state.recentCalls.length > MAX_RECENT_CALLS) {
    state.recentCalls.shift();
  }

  state.latenciesMs.push(record.latencyMs);
  if (state.latenciesMs.length > MAX_LATENCY_SAMPLES) {
    state.latenciesMs.shift();
  }

  return record;
}

export function recordFunnelEvent(event: FunnelEventName): void {
  const state = getState();
  if (event in state.funnelCounts) {
    state.funnelCounts[event] += 1;
  }
}

export type RecordFeedbackInput = Omit<FeedbackEntry, 'id' | 'timestamp'> & {
  id?: string;
  timestamp?: string;
};

export function recordFeedback(input: RecordFeedbackInput): FeedbackEntry {
  const state = getState();
  const entry: FeedbackEntry = {
    id: input.id ?? crypto.randomUUID(),
    targetType: input.targetType,
    targetId: input.targetId,
    rating: input.rating,
    requestId: input.requestId,
    note: input.note ? input.note.slice(0, 280) : undefined,
    timestamp: input.timestamp ?? new Date().toISOString(),
  };

  if (entry.rating === 'up') {
    state.feedbackUp += 1;
  } else {
    state.feedbackDown += 1;
  }

  state.recentFeedback.push(entry);
  if (state.recentFeedback.length > MAX_RECENT_FEEDBACK) {
    state.recentFeedback.shift();
  }

  return entry;
}

export function getTelemetrySnapshot(sessionId?: string): TelemetrySnapshot {
  const state = getState();
  return {
    guardrails: getGuardrailStatus(sessionId),
    productCounts: { ...state.productCounts },
    funnelCounts: { ...state.funnelCounts },
    p50LatencyMs: computePercentile(state.latenciesMs, 50),
    p95LatencyMs: computePercentile(state.latenciesMs, 95),
    recentCalls: [...state.recentCalls].reverse(),
    feedbackSummary: {
      up: state.feedbackUp,
      down: state.feedbackDown,
      recent: [], // other visitors' notes stay on the server
    },
    expressiveTtsLabel: getExpressiveTtsPublicLabel(),
  };
}

export function resetTelemetry(): void {
  globalForTelemetry.__setuSarvamTelemetry = createEmptyState();
}
