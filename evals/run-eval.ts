import fs from 'node:fs';
import path from 'node:path';
import type { LanguageCode, PrepCategory, UserLanguage } from '@/types';
import { resetCaches } from '@/lib/sarvam/cache';
import {
  evaluatePractice,
  generatePrepPack,
  runBridgeTurn,
  runSimulatedStranger,
  runSoundLine,
  scanStreetDocument,
  synthesizeSpeech,
  transcribeSpeech,
} from '@/lib/sarvam/client';
import { inLocalScript, isMeaningFor } from '@/lib/sarvam/direction';
import { setRuntimeMockModeOverride } from '@/lib/sarvam/env';
import {
  getGuardrailStatus,
  GuardrailError,
  resetGuardrails,
} from '@/lib/sarvam/guardrails';
import { soundLinesAgree } from '@/lib/sarvam/align';
import { numbersIn, wordForOne } from '@/lib/sarvam/numbers';
import { soundFor } from '@/lib/script';

const MAX_LIVE_CALLS = 15;
const EVAL_SESSION_ID = 'golden-eval-session';

interface GoldenAssertions {
  expectCameThrough?: boolean;
  expectTip?: boolean;
  /** A number that must reach the reader unchanged. */
  expectNumber?: string;
  expectSound?: string;
  /** Words the meaning must have, as a pattern. */
  expectMeaning?: string;
  expectMinPhrases?: number;
  verifyTtsAudio?: boolean;
  maxLatencyMs: number;
}

interface GoldenBase<Type extends string, Input> {
  id: string;
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  /** Defaults to English. */
  userLanguage?: UserLanguage;
  /** Needs something a live run does not have, such as a photo. */
  sampleOnly?: boolean;
  /** Checks the real models' judgement, which sample answers can't show. */
  liveOnly?: boolean;
  /** Which live run it belongs to. Each run stays within MAX_LIVE_CALLS. */
  live?: string;
  type: Type;
  input: Input;
  assertions: GoldenAssertions;
}

type GoldenCase =
  | GoldenBase<'bridge', { diaryId: string; speaker: 'user' | 'local'; text: string; scenario?: string }>
  | GoldenBase<'practice', { targetNative: string; targetRomanized: string; targetEnglish: string; spokenTranscript: string }>
  | GoldenBase<'prep', { topic: string; category: PrepCategory }>
  | GoldenBase<'simulate', { scenario: string; localRole: string; text: string }>
  | GoldenBase<'sound', { text: string }>
  | GoldenBase<'roundtrip', { text: string }>
  | GoldenBase<'scan', Record<string, never>>;

interface CaseResult {
  id: string;
  type: GoldenCase['type'];
  city: string;
  languageCode: LanguageCode;
  passed: boolean;
  skippedDueToCap: boolean;
  latencyMs: number;
  /** Right or wrong. */
  errors: string[];
  /** Slower than it should be, which is a different problem from being wrong. */
  slow: boolean;
  /** What came back, for a person to read. */
  answer: string;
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
  let slow = false;
  let answer = '';
  const { assertions } = golden;
  const reader = golden.userLanguage ?? 'en-IN';
  const common = {
    city: golden.city,
    languageName: golden.languageName,
    languageCode: golden.languageCode,
    userLanguage: reader,
    sessionId: EVAL_SESSION_ID,
  };
  const check = (ok: boolean, message: string) => {
    if (!ok) errors.push(message);
  };
  const checkLine = (line: { nativeScript: string; sound: string; meaning: string }) => {
    check(inLocalScript(line.nativeScript, golden.languageCode), `Not in the local script: ${line.nativeScript}`);
    check(isMeaningFor(line.meaning, reader), `Meaning is not for this reader: ${line.meaning}`);
    check(
      line.sound.trim() !== '' && !(reader === 'hi-IN' ? /[\u0980-\u0D7F]/ : /[\u0900-\u0D7F]/).test(line.sound),
      `Sound is not in the reader's script: ${line.sound}`
    );
  };

  try {
    switch (golden.type) {
      case 'bridge': {
        const res = await runBridgeTurn({ ...common, ...golden.input, sound: 'later' });
        reportedLatency = res.latencyMs;
        answer = `${res.nativeScript} | ${res.romanized} | ${res.meaning}`;
        checkLine({ ...res, sound: res.romanized });
        check(res.unsureNumbers.length === 0, `Numbers changed: ${res.unsureNumbers.join(' / ')}`);
        if (assertions.expectTip !== undefined) check(res.isTip === assertions.expectTip, `isTip was ${res.isTip}`);
        if (assertions.expectNumber) {
          for (const line of [res.meaning, res.nativeScript]) {
            const { digits, words } = numbersIn(line);
            check(digits.includes(assertions.expectNumber) || words.includes(Number(assertions.expectNumber)), `Lost the number: ${line}`);
          }
        }
        if (assertions.expectMeaning) check(new RegExp(assertions.expectMeaning, 'i').test(res.meaning), `Lost the meaning: ${res.meaning}`);
        break;
      }
      case 'simulate': {
        const { text, ...where } = golden.input;
        const res = await runSimulatedStranger({ ...common, ...where, userMessageEnglish: text });
        reportedLatency = res.latencyMs;
        answer = [res.localNativeScript, res.meaning, ...res.suggestedReplies.map((line) => `${line.nativeScript} (${line.meaning})`)].join(' | ');
        [{ ...res, nativeScript: res.localNativeScript }, ...res.suggestedReplies].forEach(checkLine);
        check(res.suggestedReplies.length >= 1 && res.suggestedReplies.length <= 2, 'Expected one or two replies');
        break;
      }
      case 'sound': {
        const res = await runSoundLine({ ...common, text: golden.input.text });
        reportedLatency = res.latencyMs;
        answer = res.sound;
        checkLine({ nativeScript: golden.input.text, sound: res.sound, meaning: reader === 'hi-IN' ? 'हाँ' : 'Yes' });
        // Live, Sarvam's own spelling may win.
        if (!isLive) check(res.sound === assertions.expectSound, `Sound was ${res.sound}`);
        break;
      }
      case 'scan': {
        const res = await scanStreetDocument({ ...common, fileBuffer: Buffer.alloc(64), mimeType: 'image/png' });
        reportedLatency = res.latencyMs;
        res.items.forEach(checkLine);
        check(isMeaningFor(res.headline, reader), `Headline is not for this reader: ${res.headline}`);
        break;
      }
      case 'roundtrip': {
        // Our voice says it, and our ears must hear the same words, in the right language, unprompted.
        const voice = await synthesizeSpeech({ ...common, text: golden.input.text, mode: 'live' });
        check(isValidWavBase64(voice.audioBase64), 'Expected WAV audio');
        const heard = await transcribeSpeech({
          audioBuffer: Buffer.from(voice.audioBase64, 'base64'),
          mimeType: 'audio/wav',
          languageCode: 'unknown',
          sessionId: EVAL_SESSION_ID,
        });
        reportedLatency = Math.max(voice.latencyMs, heard.latencyMs);
        answer = `${golden.input.text} -> ${heard.transcript} [${heard.languageCode}] voice ${voice.latencyMs}ms, ears ${heard.latencyMs}ms`;
        check(heard.languageCode === golden.languageCode, `Heard as ${heard.languageCode}`);
        const [said, got] = [golden.input.text, wordForOne(heard.transcript, golden.languageCode)].map((line) => soundFor(line, golden.languageCode, 'en-IN'));
        check(soundLinesAgree(said, got), `Said "${said}", heard "${got}"`);
        break;
      }
      case 'practice': {
        const res = await evaluatePractice({ ...common, ...golden.input });
        reportedLatency = res.latencyMs;
        answer = `${golden.input.spokenTranscript} for ${golden.input.targetNative}: ${res.masteryProbability}`;
        check(res.cameThrough === assertions.expectCameThrough, `cameThrough was ${res.cameThrough}`);
        check(res.parts.length > 0 && res.parts.every((part) => part.hit) === res.cameThrough, 'Words contradict the decision');
        break;
      }
      case 'prep': {
        const prep = await generatePrepPack({ ...common, ...golden.input });
        reportedLatency = prep.latencyMs;
        const least = assertions.expectMinPhrases ?? 1;
        check(prep.phrases.length >= least, `Expected at least ${least} lines, got ${prep.phrases.length}`);
        answer = prep.phrases.map((line) => `${line.nativeScript} (${line.meaning})`).join(' | ');
        prep.phrases.forEach(checkLine);
        const callsLeft = !isLive || getGuardrailStatus(EVAL_SESSION_ID).dailyCallsUsed < MAX_LIVE_CALLS;
        if (assertions.verifyTtsAudio && prep.phrases[0] && callsLeft) {
          const tts = await synthesizeSpeech({
            text: prep.phrases[0].nativeScript,
            languageCode: golden.languageCode,
            pace: 0.75,
            mode: 'live',
            sessionId: EVAL_SESSION_ID,
          });
          check(isValidWavBase64(tts.audioBase64) && tts.mimeType === 'audio/wav', 'Expected WAV audio');
        }
        break;
      }
    }
    reportedLatency ||= Date.now() - start;
    slow = reportedLatency > assertions.maxLatencyMs;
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
        slow: false,
        answer: '',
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
    slow,
    answer,
    errors,
  };
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const isLive = args.has('--live');
  // One run, one group: npm run eval -- --live --group=say
  const group = [...args].find((arg) => arg.startsWith('--group='))?.slice(8) ?? 'core';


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

  // Repeats one case, to see if the model answers it the same way each time: --only=<id> --times=3
  const option = (name: string) => [...args].find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const only = option('only');
  const times = Math.min(MAX_LIVE_CALLS, Number(option('times')) || 1);

  const casesPath = path.resolve(__dirname, 'golden-cases.json');
  const allCases = JSON.parse(fs.readFileSync(casesPath, 'utf8')) as GoldenCase[];
  const casesToRun = only
    ? allCases.filter((c) => c.id === only && (isLive ? !c.sampleOnly : !c.liveOnly)).flatMap((c) => Array<GoldenCase>(times).fill(c))
    : isLive ? allCases.filter((c) => c.live === group) : allCases.filter((c) => !c.liveOnly);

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

  console.log('\n=== Sartha Golden Eval Report ===');
  console.log(`Mode           : ${isLive ? `LIVE (capped), group ${group}` : 'MOCK / SCHEMA (0 credits)'}`);
  console.log(`Cases Loaded   : ${allCases.length}`);
  console.log(`Cases Evaluated: ${results.length}${stoppedEarly ? ` (stopped at MAX_LIVE_CALLS=${MAX_LIVE_CALLS})` : ''}`);
  console.log(`Passed         : ${passedCount}`);
  console.log(`Failed         : ${failedCount}`);
  console.log(`Latency p50/p95: ${p50}ms / ${p95}ms`);
  console.log(`Live Calls Used: ${liveCallsUsed} / ${MAX_LIVE_CALLS}`);
  console.log('-------------------------------------');

  for (const r of results) {
    const badge = `${r.passed ? 'PASS' : 'FAIL'}${r.slow ? ' SLOW' : ''}`;
    console.log(
      `[${badge}] ${r.id} (${r.type}, ${r.city} / ${r.languageCode}) — ${r.latencyMs}ms`
    );
    if (isLive) console.log(`       ${r.answer}`);
    for (const err of r.errors) {
      console.log(`       -> ${err}`);
    }
  }
  console.log('=====================================\n');

  // Slow counts as a failure in sample mode, where nothing outside this code can cause it.
  const slowCount = results.filter((r) => r.slow).length;
  if (failedCount > 0 || results.length === 0 || stoppedEarly || (!isLive && slowCount > 0)) {
    process.exitCode = 1;
  } else {
    process.exitCode = 0;
  }
}

void main();
