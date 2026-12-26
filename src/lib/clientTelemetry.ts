import type {
  ApiCallRecord,
  GuardrailStatus,
  SarvamProduct,
  TelemetrySnapshot,
} from '@/types';

export const CLIENT_TELEMETRY_STORAGE_KEY = 'lets_talk_client_telemetry_v1';
const MAX_RECENT_CALLS = 50;
const MAX_LATENCY_SAMPLES = 500;
const MAX_SEEN_KEYS = 400;

const ALL_PRODUCTS: SarvamProduct[] = [
  'sarvam_105b',
  'saaras_v4',
  'bulbul_tts',
  'mayura_translate',
  'sarvam_prism',
  'document_ai',
];

export interface ClientObservedCall {
  id?: string;
  product: SarvamProduct;
  operation?: string;
  model?: string;
  latencyMs: number;
  cached: boolean;
  mocked: boolean;
  requestId: string;
  warnings?: string | null;
  dailyUsed?: number;
  sessionUsed?: number;
  estimatedCreditsUsed?: number;
  cacheHits?: number;
  cacheMisses?: number;
  timestamp?: string;
}

export interface ClientTelemetryState {
  productCounts: Record<SarvamProduct, number>;
  recentCalls: ApiCallRecord[];
  latenciesMs: number[];
  maxDailyCallsUsed: number;
  maxSessionCallsUsed: number;
  maxEstimatedCreditsUsed: number;
  cacheHits: number;
  cacheMisses: number;
  seenRequestKeys: string[];
  updatedAt: string;
}

export interface ApiResponseTelemetryPayload {
  requestId: string;
  latencyMs: number;
  cached?: boolean;
  mocked?: boolean;
  warnings?: string | null;
  guardrailStatus?: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
}

export function createEmptyClientTelemetryState(): ClientTelemetryState {
  return {
    productCounts: {
      sarvam_105b: 0,
      saaras_v4: 0,
      bulbul_tts: 0,
      mayura_translate: 0,
      sarvam_prism: 0,
      document_ai: 0,
    },
    recentCalls: [],
    latenciesMs: [],
    maxDailyCallsUsed: 0,
    maxSessionCallsUsed: 0,
    maxEstimatedCreditsUsed: 0,
    cacheHits: 0,
    cacheMisses: 0,
    seenRequestKeys: [],
    updatedAt: new Date(0).toISOString(),
  };
}

export function computeLatencyPercentile(values: number[], pct: number): number {
  const clean = values.filter((v) => Number.isFinite(v) && v >= 0);
  if (clean.length === 0) return 0;
  const sorted = [...clean].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1)
  );
  return Math.round(sorted[idx]);
}

function makeDedupKey(call: {
  product: SarvamProduct;
  requestId: string;
  operation?: string;
  cached: boolean;
}): string {
  return `${call.product}:${call.operation ?? ''}:${call.requestId}:${call.cached ? 'c' : 'l'}`;
}

function getDefaultStorage(): Storage | undefined {
  try {
    if (typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined') {
      return window.sessionStorage;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function loadClientTelemetryState(storage?: Storage): ClientTelemetryState {
  const target = storage ?? getDefaultStorage();
  if (!target) return createEmptyClientTelemetryState();

  try {
    const raw = target.getItem(CLIENT_TELEMETRY_STORAGE_KEY);
    if (!raw) return createEmptyClientTelemetryState();
    const parsed = JSON.parse(raw) as Partial<ClientTelemetryState>;
    const empty = createEmptyClientTelemetryState();

    const productCounts = { ...empty.productCounts };
    if (parsed.productCounts && typeof parsed.productCounts === 'object') {
      for (const product of ALL_PRODUCTS) {
        const val = parsed.productCounts[product];
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          productCounts[product] = Math.floor(val);
        }
      }
    }

    return {
      productCounts,
      recentCalls: Array.isArray(parsed.recentCalls)
        ? parsed.recentCalls.slice(0, MAX_RECENT_CALLS)
        : [],
      latenciesMs: Array.isArray(parsed.latenciesMs)
        ? parsed.latenciesMs
            .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
            .slice(-MAX_LATENCY_SAMPLES)
        : [],
      maxDailyCallsUsed:
        typeof parsed.maxDailyCallsUsed === 'number' && Number.isFinite(parsed.maxDailyCallsUsed)
          ? Math.max(0, Math.floor(parsed.maxDailyCallsUsed))
          : 0,
      maxSessionCallsUsed:
        typeof parsed.maxSessionCallsUsed === 'number' && Number.isFinite(parsed.maxSessionCallsUsed)
          ? Math.max(0, Math.floor(parsed.maxSessionCallsUsed))
          : 0,
      maxEstimatedCreditsUsed:
        typeof parsed.maxEstimatedCreditsUsed === 'number' &&
        Number.isFinite(parsed.maxEstimatedCreditsUsed)
          ? Math.max(0, Math.floor(parsed.maxEstimatedCreditsUsed))
          : 0,
      cacheHits:
        typeof parsed.cacheHits === 'number' && Number.isFinite(parsed.cacheHits)
          ? Math.max(0, Math.floor(parsed.cacheHits))
          : 0,
      cacheMisses:
        typeof parsed.cacheMisses === 'number' && Number.isFinite(parsed.cacheMisses)
          ? Math.max(0, Math.floor(parsed.cacheMisses))
          : 0,
      seenRequestKeys: Array.isArray(parsed.seenRequestKeys)
        ? parsed.seenRequestKeys.filter((k): k is string => typeof k === 'string').slice(-MAX_SEEN_KEYS)
        : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : empty.updatedAt,
    };
  } catch {
    return createEmptyClientTelemetryState();
  }
}

export function saveClientTelemetryState(
  state: ClientTelemetryState,
  storage?: Storage
): void {
  const target = storage ?? getDefaultStorage();
  if (!target) return;
  try {
    target.setItem(CLIENT_TELEMETRY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors gracefully
  }
}

export function clearClientTelemetryState(storage?: Storage): void {
  const target = storage ?? getDefaultStorage();
  if (!target) return;
  try {
    target.removeItem(CLIENT_TELEMETRY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function recordClientObservedCall(
  prev: ClientTelemetryState,
  call: ClientObservedCall
): ClientTelemetryState {
  const timestamp = call.timestamp ?? new Date().toISOString();
  const safeLatency = Math.max(0, Math.round(Number.isFinite(call.latencyMs) ? call.latencyMs : 0));
  const operation = call.operation ?? call.product;
  const dedupKey = makeDedupKey({
    product: call.product,
    requestId: call.requestId,
    operation,
    cached: call.cached,
  });

  const nextDaily = Math.max(prev.maxDailyCallsUsed, Math.floor(call.dailyUsed ?? 0));
  const nextSession = Math.max(prev.maxSessionCallsUsed, Math.floor(call.sessionUsed ?? 0));
  const nextCredits = Math.max(
    prev.maxEstimatedCreditsUsed,
    Math.floor(call.estimatedCreditsUsed ?? call.dailyUsed ?? 0)
  );

  // Even for already-seen request IDs, keep monotonic counters updated
  if (prev.seenRequestKeys.includes(dedupKey)) {
    return {
      ...prev,
      maxDailyCallsUsed: nextDaily,
      maxSessionCallsUsed: nextSession,
      maxEstimatedCreditsUsed: nextCredits,
      cacheHits: Math.max(prev.cacheHits, Math.floor(call.cacheHits ?? 0)),
      cacheMisses: Math.max(prev.cacheMisses, Math.floor(call.cacheMisses ?? 0)),
      updatedAt: timestamp,
    };
  }

  const record: ApiCallRecord = {
    id: call.id ?? `cli_${call.product}_${call.requestId}_${prev.recentCalls.length + 1}`,
    product: call.product,
    operation,
    model: call.model ?? call.product,
    cached: call.cached,
    mocked: call.mocked,
    latencyMs: safeLatency,
    requestId: call.requestId,
    warnings: call.warnings ?? null,
    timestamp,
  };

  const nextProductCounts: Record<SarvamProduct, number> = {
    ...prev.productCounts,
    [call.product]: (prev.productCounts[call.product] ?? 0) + 1,
  };

  const nextCacheHits =
    call.cacheHits !== undefined
      ? Math.max(prev.cacheHits, Math.floor(call.cacheHits))
      : prev.cacheHits + (call.cached ? 1 : 0);
  const nextCacheMisses =
    call.cacheMisses !== undefined
      ? Math.max(prev.cacheMisses, Math.floor(call.cacheMisses))
      : prev.cacheMisses + (!call.cached && !call.mocked ? 1 : 0);

  return {
    productCounts: nextProductCounts,
    recentCalls: [record, ...prev.recentCalls].slice(0, MAX_RECENT_CALLS),
    latenciesMs: [...prev.latenciesMs, safeLatency].slice(-MAX_LATENCY_SAMPLES),
    maxDailyCallsUsed: nextDaily,
    maxSessionCallsUsed: nextSession,
    maxEstimatedCreditsUsed: nextCredits,
    cacheHits: nextCacheHits,
    cacheMisses: nextCacheMisses,
    seenRequestKeys: [...prev.seenRequestKeys, dedupKey].slice(-MAX_SEEN_KEYS),
    updatedAt: timestamp,
  };
}

export function recordClientApiResponse(
  prev: ClientTelemetryState,
  primaryProduct: SarvamProduct,
  response: ApiResponseTelemetryPayload,
  meta?: { operation?: string; model?: string }
): ClientTelemetryState {
  const gs = response.guardrailStatus;
  let state = prev;

  if (Array.isArray(response.recordedCalls) && response.recordedCalls.length > 0) {
    for (const rec of response.recordedCalls) {
      state = recordClientObservedCall(state, {
        id: rec.id,
        product: rec.product,
        operation: rec.operation,
        model: rec.model,
        latencyMs: rec.latencyMs,
        cached: rec.cached,
        mocked: rec.mocked,
        requestId: rec.requestId,
        warnings: rec.warnings,
        dailyUsed: gs?.dailyCallsUsed,
        sessionUsed: gs?.sessionCallsUsed,
        estimatedCreditsUsed: gs?.estimatedCreditsUsed,
        cacheHits: gs?.cacheHits,
        cacheMisses: gs?.cacheMisses,
        timestamp: rec.timestamp,
      });
    }
    return state;
  }

  return recordClientObservedCall(state, {
    product: primaryProduct,
    operation: meta?.operation ?? primaryProduct,
    model: meta?.model ?? primaryProduct,
    latencyMs: response.latencyMs,
    cached: Boolean(response.cached),
    mocked: Boolean(response.mocked),
    requestId: response.requestId,
    warnings: response.warnings ?? null,
    dailyUsed: gs?.dailyCallsUsed,
    sessionUsed: gs?.sessionCallsUsed,
    estimatedCreditsUsed: gs?.estimatedCreditsUsed,
    cacheHits: gs?.cacheHits,
    cacheMisses: gs?.cacheMisses,
  });
}

export function persistAndRecordClientCall(
  call: ClientObservedCall,
  storage?: Storage
): ClientTelemetryState {
  const current = loadClientTelemetryState(storage);
  const next = recordClientObservedCall(current, call);
  saveClientTelemetryState(next, storage);
  return next;
}

export function mergeTelemetrySnapshot(
  serverSnapshot: TelemetrySnapshot | null,
  clientState: ClientTelemetryState
): TelemetrySnapshot {
  const baseGuardrails: GuardrailStatus = serverSnapshot?.guardrails ?? {
    mockMode: false,
    dailyCallsUsed: 0,
    dailyCallCap: 200,
    burstCallsLastMinute: 0,
    burstRpmCap: 15,
    sessionCallsUsed: 0,
    sessionCallCap: 25,
    warningLevel: 'ok',
    estimatedCreditsUsed: 0,
    cacheHits: 0,
    cacheMisses: 0,
    cacheHitRatePct: 0,
  };

  const dailyCallsUsed = Math.max(baseGuardrails.dailyCallsUsed, clientState.maxDailyCallsUsed);
  const sessionCallsUsed = Math.max(
    baseGuardrails.sessionCallsUsed,
    clientState.maxSessionCallsUsed
  );
  const estimatedCreditsUsed = Math.max(
    baseGuardrails.estimatedCreditsUsed,
    clientState.maxEstimatedCreditsUsed
  );
  const cacheHits = Math.max(baseGuardrails.cacheHits, clientState.cacheHits);
  const cacheMisses = Math.max(baseGuardrails.cacheMisses, clientState.cacheMisses);
  const totalCache = cacheHits + cacheMisses;
  const cacheHitRatePct = totalCache > 0 ? Math.round((cacheHits / totalCache) * 1000) / 10 : 0;

  let warningLevel: GuardrailStatus['warningLevel'] = 'ok';
  if (
    dailyCallsUsed >= baseGuardrails.dailyCallCap ||
    sessionCallsUsed >= baseGuardrails.sessionCallCap ||
    baseGuardrails.burstCallsLastMinute >= baseGuardrails.burstRpmCap
  ) {
    warningLevel = 'hard_stop';
  } else if (dailyCallsUsed >= Math.ceil(baseGuardrails.dailyCallCap * 0.75)) {
    warningLevel = 'soft_warning';
  }

  const productCounts: Record<SarvamProduct, number> = {
    sarvam_105b: 0,
    saaras_v4: 0,
    bulbul_tts: 0,
    mayura_translate: 0,
    sarvam_prism: 0,
    document_ai: 0,
  };
  for (const product of ALL_PRODUCTS) {
    productCounts[product] = Math.max(
      serverSnapshot?.productCounts?.[product] ?? 0,
      clientState.productCounts[product] ?? 0
    );
  }

  // Merge recent calls without duplicates (newest first)
  const seen = new Set<string>();
  const combinedCalls: ApiCallRecord[] = [];
  const pushUnique = (rec: ApiCallRecord) => {
    const key = makeDedupKey({
      product: rec.product,
      requestId: rec.requestId,
      operation: rec.operation,
      cached: rec.cached,
    });
    if (seen.has(key)) return;
    seen.add(key);
    combinedCalls.push(rec);
  };

  for (const rec of clientState.recentCalls) pushUnique(rec);
  for (const rec of serverSnapshot?.recentCalls ?? []) pushUnique(rec);

  combinedCalls.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const recentCalls = combinedCalls.slice(0, MAX_RECENT_CALLS);

  // Preserve client-observed latencies when serverless cold starts report 0ms
  const clientLatencies = clientState.latenciesMs.filter((v) => Number.isFinite(v) && v >= 0);
  const serverP50 = serverSnapshot?.p50LatencyMs ?? 0;
  const serverP95 = serverSnapshot?.p95LatencyMs ?? 0;

  let p50LatencyMs = serverP50;
  let p95LatencyMs = serverP95;
  if (clientLatencies.length > 0) {
    const mergedLatencies = [...clientLatencies];
    const clientSeen = new Set(clientState.seenRequestKeys);
    for (const rec of serverSnapshot?.recentCalls ?? []) {
      const key = makeDedupKey({
        product: rec.product,
        requestId: rec.requestId,
        operation: rec.operation,
        cached: rec.cached,
      });
      if (!clientSeen.has(key) && Number.isFinite(rec.latencyMs) && rec.latencyMs >= 0) {
        mergedLatencies.push(rec.latencyMs);
      }
    }
    p50LatencyMs = computeLatencyPercentile(mergedLatencies, 50);
    p95LatencyMs = computeLatencyPercentile(mergedLatencies, 95);
  }

  return {
    guardrails: {
      ...baseGuardrails,
      dailyCallsUsed,
      sessionCallsUsed,
      estimatedCreditsUsed,
      cacheHits,
      cacheMisses,
      cacheHitRatePct,
      warningLevel,
    },
    productCounts,
    funnelCounts: serverSnapshot?.funnelCounts ?? {
      diary_created: 0,
      prep_phrase_played: 0,
      bridge_turn_completed: 0,
      diary_item_auto_captured: 0,
      leisure_practice_completed: 0,
      sign_scanned: 0,
      feedback_submitted: 0,
    },
    p50LatencyMs,
    p95LatencyMs,
    recentCalls,
    feedbackSummary: serverSnapshot?.feedbackSummary ?? {
      up: 0,
      down: 0,
      recent: [],
    },
    expressiveTtsLabel: serverSnapshot?.expressiveTtsLabel ?? 'Bulbul v4 Flash',
  };
}
