import fs from 'node:fs';
import path from 'node:path';

export interface SarvamConfig {
  apiKey: string;
  chatModel: string;
  reasoningModel: string;
  sttModel: string;
  ttsModel: string;
  expressiveTtsModel: string;
  mockMode: boolean;
  dailyCallCap: number;
  burstRpm: number;
  sessionCallCap: number;
}

const globalForEnv = globalThis as unknown as {
  __setuSarvamEnvLoaded?: boolean;
  __setuSarvamMockOverride?: boolean | null;
};

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseEnvFileIntoProcess(filePath: string): void {
  try {
    if (!fs.existsSync(filePath)) return;
    const raw = fs.readFileSync(filePath, 'utf8');
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const withoutExport = trimmed.startsWith('export ')
        ? trimmed.slice(7).trim()
        : trimmed;
      const eqIdx = withoutExport.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = withoutExport.slice(0, eqIdx).trim();
      const rawVal = withoutExport.slice(eqIdx + 1);
      if (!key) continue;
      const existing = process.env[key];
      if (existing === undefined || existing === '') {
        process.env[key] = stripQuotes(rawVal);
      }
    }
  } catch {
    // Ignore unreadable local env files in constrained runtimes
  }
}

function ensureLocalEnvLoaded(): void {
  if (globalForEnv.__setuSarvamEnvLoaded) return;
  globalForEnv.__setuSarvamEnvLoaded = true;

  if (process.env.VITEST || process.env.NODE_ENV === 'test') {
    return;
  }

  if (!process.env.SARVAM_API_KEY) {
    const cwd = process.cwd();
    const candidates = [
      path.resolve(cwd, '.env.local'),
      path.resolve(cwd, '..', '.env'),
    ];
    for (const candidate of candidates) {
      parseEnvFileIntoProcess(candidate);
    }
  }
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getSarvamConfig(): SarvamConfig {
  ensureLocalEnvLoaded();

  const apiKey = (process.env.SARVAM_API_KEY ?? '').trim();
  const chatModel = (process.env.SARVAM_CHAT_MODEL ?? 'sarvam-105b-conversations').trim() || 'sarvam-105b-conversations';
  const reasoningModel = (process.env.SARVAM_REASONING_MODEL ?? 'sarvam-105b').trim() || 'sarvam-105b';
  const sttModel = (process.env.SARVAM_STT_MODEL ?? 'saaras:v4').trim() || 'saaras:v4';
  const ttsModel = (process.env.SARVAM_TTS_MODEL ?? 'bulbul:v4-flash').trim() || 'bulbul:v4-flash';
  const expressiveTtsModel = (process.env.SARVAM_EXPRESSIVE_TTS_MODEL ?? 'bulbul:v4-flash').trim() || 'bulbul:v4-flash';

  const envMockMode = process.env.SARVAM_MOCK_MODE === 'true';
  const override = globalForEnv.__setuSarvamMockOverride;
  const mockMode = override !== undefined && override !== null ? override : envMockMode;

  return {
    apiKey,
    chatModel,
    reasoningModel,
    sttModel,
    ttsModel,
    expressiveTtsModel,
    mockMode,
    dailyCallCap: parsePositiveInt(process.env.SARVAM_DAILY_CALL_CAP, 250),
    burstRpm: parsePositiveInt(process.env.SARVAM_BURST_RPM, 30),
    sessionCallCap: parsePositiveInt(process.env.SARVAM_SESSION_CALL_CAP, 60),
  };
}

export function isMockMode(): boolean {
  return getSarvamConfig().mockMode;
}

export function setRuntimeMockModeOverride(val: boolean | null): void {
  globalForEnv.__setuSarvamMockOverride = val;
}

export function getExpressiveTtsPublicLabel(): string {
  const { expressiveTtsModel } = getSarvamConfig();
  return expressiveTtsModel !== 'bulbul:v4-flash'
    ? "Sarvam's latest TTS model"
    : 'Bulbul v4 Flash';
}
