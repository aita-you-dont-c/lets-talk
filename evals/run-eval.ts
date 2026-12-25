import fs from 'node:fs';
import path from 'node:path';
import type { LanguageCode, PrepCategory } from '@/types';
import { resetCaches } from '@/lib/sarvam/cache';
import {
  evaluatePractice,
  generatePrepPack,
  runBridgeTurn,
  synthesizeSpeech,
} from '@/lib/sarvam/client';
import { setRuntimeMockModeOverride } from '@/lib/sarvam/env';
import {
  getGuardrailStatus,
  GuardrailError,
  resetGuardrails,
} from '@/lib/sarvam/guardrails';

const MAX_LIVE_CALLS = 15;
const EVAL_SESSION_ID = 'setu-golden-eval-session';

interface GoldenAssertions {
  expectNonEmptyNative?: boolean;
  expectNonEmptyRomanized?: boolean;
  expectNonEmptyTranslated?: boolean;
  expectNonEmptyFeedback?: boolean;
  expectMinPoliteness?: number;
  expectMinMastery?: number;
  expectMinPhrases?: number;
  verifyTtsAudio?: boolean;
  maxLatencyMs: number;
}

interface GoldenBridgeCase {
  id: string;
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  type: 'bridge';
  input: {
    diaryId: string;
    speaker: 'user' | 'local';
    text: string;
    scenario?: string;
  };
  assertions: GoldenAssertions;
}

interface GoldenPracticeCase {
  id: string;
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  type: 'practice';
  input: {
    targetNative: string;
    targetRomanized: string;
    targetEnglish: string;
    spokenTranscript: string;
  };
  assertions: GoldenAssertions;
}

interface GoldenPrepCase {
  id: string;
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  type: 'prep';
  input: {
    topic: string;
    category: PrepCategory;
  };
  assertions: GoldenAssertions;
}

type GoldenCase = GoldenBridgeCase | GoldenPracticeCase | GoldenPrepCase;

interface CaseResult {
  id: string;
  type: GoldenCase['type'];
  city: string;
  languageCode: LanguageCode;
  passed: boolean;
  skippedDueToCap: boolean;
  latencyMs: number;
  errors: string[];
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[idx];
}

function isValidWavBase64(audioBase64: string): boolean {
  if (!audioBase64 || audioBase64.length < 16) return false;
  const buf = Buffer.from(audioBase64, 'base64');
  if (buf.byteLength < 44) return false;
  return (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WAVE'
  );
}

async function runSingleCase(golden: GoldenCase, isLive: boolean): Promise<CaseResult> {
  const errors: string[] = [];
  const start = Date.now();
  let reportedLatency = 0;

  try {
    if (golden.type === 'bridge') {
      const res = await runBridgeTurn({
        diaryId: golden.input.diaryId,
        city: golden.city,
        languageName: golden.languageName,
        languageCode: golden.languageCode,
        speaker: golden.input.speaker,
        text: golden.input.text,
        scenario: golden.input.scenario,
        sessionId: EVAL_SESSION_ID,
      });
      reportedLatency = res.latencyMs || Date.now() - start;

      if (golden.assertions.expectNonEmptyNative && !res.nativeScript.trim()) {
        errors.push('Expected non-empty nativeScript');
      }
      if (golden.assertions.expectNonEmptyRomanized && !res.romanized.trim()) {
        errors.push('Expected non-empty romanized');
      }
      if (golden.assertions.expectNonEmptyTranslated && !res.translatedText.trim()) {
        errors.push('Expected non-empty translatedText');
      }
      if (!res.setuIntermediaryNote.trim()) {
        errors.push('Expected non-empty setuIntermediaryNote');
      }

      const normalizedPoliteness = res.politenessScore / 100;
      if (
        !Number.isFinite(normalizedPoliteness) ||
        normalizedPoliteness < 0 ||
        normalizedPoliteness > 1
      ) {
        errors.push(`politenessScore out of [0, 100] range: ${res.politenessScore}`);
      } else if (
        golden.assertions.expectMinPoliteness !== undefined &&
        normalizedPoliteness < golden.assertions.expectMinPoliteness
      ) {
        errors.push(
          `Normalized politeness (${normalizedPoliteness.toFixed(2)}) < min (${golden.assertions.expectMinPoliteness})`
        );
      }

      if (reportedLatency > golden.assertions.maxLatencyMs) {
        errors.push(
          `Latency ${reportedLatency}ms exceeded ${golden.assertions.maxLatencyMs}ms`
        );
      }
    } else if (golden.type === 'practice') {
      const res = await evaluatePractice({
        city: golden.city,
        languageName: golden.languageName,
        languageCode: golden.languageCode,
        targetNative: golden.input.targetNative,
        targetRomanized: golden.input.targetRomanized,
        targetEnglish: golden.input.targetEnglish,
        spokenTranscript: golden.input.spokenTranscript,
        sessionId: EVAL_SESSION_ID,
      });
      reportedLatency = res.latencyMs || Date.now() - start;

      if (golden.assertions.expectNonEmptyFeedback && !res.feedbackTip.trim()) {
        errors.push('Expected non-empty feedbackTip');
      }
      if (
        !Number.isFinite(res.masteryProbability) ||
        res.masteryProbability < 0 ||
        res.masteryProbability > 1
      ) {
        errors.push(`masteryProbability out of [0, 1]: ${res.masteryProbability}`);
      } else if (
        golden.assertions.expectMinMastery !== undefined &&
        res.masteryProbability < golden.assertions.expectMinMastery
      ) {
        errors.push(
          `masteryProbability (${res.masteryProbability}) < min (${golden.assertions.expectMinMastery})`
        );
      }

      if (
        !Number.isFinite(res.politenessProbability) ||
        res.politenessProbability < 0 ||
        res.politenessProbability > 1
      ) {
        errors.push(
          `politenessProbability out of [0, 1]: ${res.politenessProbability}`
        );
      } else if (
        golden.assertions.expectMinPoliteness !== undefined &&
        res.politenessProbability < golden.assertions.expectMinPoliteness
      ) {
        errors.push(
          `politenessProbability (${res.politenessProbability}) < min (${golden.assertions.expectMinPoliteness})`
        );
      }

      if (reportedLatency > golden.assertions.maxLatencyMs) {
        errors.push(
          `Latency ${reportedLatency}ms exceeded ${golden.assertions.maxLatencyMs}ms`
        );
      }
    } else if (golden.type === 'prep') {
      const prep = await generatePrepPack({
        city: golden.city,
        languageName: golden.languageName,
        languageCode: golden.languageCode,
        topic: golden.input.topic,
        category: golden.input.category,
        sessionId: EVAL_SESSION_ID,
      });
      reportedLatency = prep.latencyMs || Date.now() - start;

      const minPhrases = golden.assertions.expectMinPhrases ?? 1;
      if (!Array.isArray(prep.phrases) || prep.phrases.length < minPhrases) {
        errors.push(
          `Expected >= ${minPhrases} prep phrases, got ${prep.phrases?.length ?? 0}`
        );
      } else {
        const first = prep.phrases[0];
        if (golden.assertions.expectNonEmptyNative && !first.nativeScript.trim()) {
          errors.push('First prep phrase missing nativeScript');
        }
        if (golden.assertions.expectNonEmptyRomanized && !first.romanized.trim()) {
          errors.push('First prep phrase missing romanized');
        }
        if (!first.english.trim()) {
          errors.push('First prep phrase missing english');
        }

        if (golden.assertions.verifyTtsAudio) {
          const currentLiveCalls = getGuardrailStatus(EVAL_SESSION_ID).dailyCallsUsed;
          if (!isLive || currentLiveCalls < MAX_LIVE_CALLS) {
            const tts = await synthesizeSpeech({
              text: first.nativeScript,
              languageCode: golden.languageCode,
              pace: 0.75,
              mode: 'live',
              sessionId: EVAL_SESSION_ID,
            });
            if (!tts.audioBase64 || !isValidWavBase64(tts.audioBase64)) {
              errors.push('Expected valid non-empty base64 WAV audio from TTS');
            }
            if (tts.mimeType !== 'audio/wav') {
              errors.push(`Unexpected TTS mimeType: ${tts.mimeType}`);
            }
          }
        }
      }

      if (reportedLatency > golden.assertions.maxLatencyMs) {
        errors.push(
          `Latency ${reportedLatency}ms exceeded ${golden.assertions.maxLatencyMs}ms`
        );
      }
    }
  } catch (err) {
    if (err instanceof GuardrailError && isLive) {
      return {
        id: golden.id,
        type: golden.type,
        city: golden.city,
        languageCode: golden.languageCode,
        passed: false,
        skippedDueToCap: true,
        latencyMs: Date.now() - start,
        errors: [`Stopped at live safety cap (${err.code}): ${err.message}`],
      };
    }
    errors.push(err instanceof Error ? err.message : String(err));
  }

  return {
    id: golden.id,
    type: golden.type,
    city: golden.city,
    languageCode: golden.languageCode,
    passed: errors.length === 0,
    skippedDueToCap: false,
    latencyMs: reportedLatency || Date.now() - start,
    errors,
  };
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const isLive = args.has('--live');

  resetGuardrails();
  resetCaches();

  if (isLive) {
    process.env.SARVAM_DAILY_CALL_CAP = String(MAX_LIVE_CALLS);
    process.env.SARVAM_SESSION_CALL_CAP = String(MAX_LIVE_CALLS);
    process.env.SARVAM_BURST_RPM = String(MAX_LIVE_CALLS);
    setRuntimeMockModeOverride(false);
  } else {
    setRuntimeMockModeOverride(true);
  }

  const casesPath = path.resolve(__dirname, 'golden-cases.json');
  const allCases = JSON.parse(fs.readFileSync(casesPath, 'utf8')) as GoldenCase[];
  const casesToRun = isLive ? allCases.slice(0, MAX_LIVE_CALLS) : allCases;

  const results: CaseResult[] = [];
  let stoppedEarly = false;

  for (const testCase of casesToRun) {
    const liveCallsUsed = getGuardrailStatus(EVAL_SESSION_ID).dailyCallsUsed;
    if (isLive && liveCallsUsed >= MAX_LIVE_CALLS) {
      stoppedEarly = true;
      break;
    }

    const res = await runSingleCase(testCase, isLive);
    if (res.skippedDueToCap) {
      stoppedEarly = true;
      break;
    }
    results.push(res);
  }

  const liveCallsUsed = getGuardrailStatus(EVAL_SESSION_ID).dailyCallsUsed;
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  const latencies = results.map((r) => r.latencyMs);
  const p50 = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);

  console.log("\n=== Let's Talk Golden Eval Report ===");
  console.log(`Mode           : ${isLive ? 'LIVE (capped)' : 'MOCK / SCHEMA (0 credits)'}`);
  console.log(`Cases Loaded   : ${allCases.length}`);
  console.log(`Cases Evaluated: ${results.length}${stoppedEarly ? ` (stopped at MAX_LIVE_CALLS=${MAX_LIVE_CALLS})` : ''}`);
  console.log(`Passed         : ${passedCount}`);
  console.log(`Failed         : ${failedCount}`);
  console.log(`Latency p50/p95: ${p50}ms / ${p95}ms`);
  console.log(`Live Calls Used: ${liveCallsUsed} / ${MAX_LIVE_CALLS}`);
  console.log('-------------------------------------');

  for (const r of results) {
    const badge = r.passed ? 'PASS' : 'FAIL';
    console.log(
      `[${badge}] ${r.id} (${r.type}, ${r.city} / ${r.languageCode}) — ${r.latencyMs}ms`
    );
    for (const err of r.errors) {
      console.log(`       -> ${err}`);
    }
  }
  console.log('=====================================\n');

  if (failedCount > 0 || results.length === 0) {
    process.exitCode = 1;
  } else {
    process.exitCode = 0;
  }
}

void main();
