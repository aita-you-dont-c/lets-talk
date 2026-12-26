# Let's Talk

**Live Demo:** https://lets-talk-sable-pi.vercel.app

A personal **City & Language Diary** with a visible third-person AI voice intermediary and street-sign camera that turns real-world interactions across India into spoken language and local-culture confidence.

## Supported Indian Languages (10)

Every city gets its own isolated **Diary** with 1-tap starter presets, native-script rendering, street rescue chips, simulated local scenarios, and spoken audio across **10 Indian languages**:

| City Preset | Language | Script | BCP-47 |
|---|---|---|---|
| **Bengaluru** *(pre-seeded)* | Kannada | ಕನ್ನಡ | `kn-IN` |
| **Chennai** *(pre-seeded)* | Tamil | தமிழ் | `ta-IN` |
| **Mumbai** | Marathi | मराठी (Devanagari) | `mr-IN` |
| **Hyderabad** | Telugu | తెలుగు | `te-IN` |
| **Kolkata** | Bengali | বাংলা | `bn-IN` |
| **Kochi** | Malayalam | മലയാളം | `ml-IN` |
| **Delhi** | Hindi | हिन्दी (Devanagari) | `hi-IN` |
| **Ahmedabad** | Gujarati | ગુજરાતી | `gu-IN` |
| **Amritsar** | Punjabi | ਪੰਜਾਬੀ (Gurmukhi) | `pa-IN` |
| **Bhubaneswar** | Odia | ଓଡ଼ିଆ | `od-IN` |

## Core Experience (`S1`–`S8b` + Street Camera)

1. **Diary Home (`S1`):** Jump straight into errand-based prep, open the **Sign & Menu Camera**, launch a 1-click **Simulated Local Stranger** encounter, check your city-scoped stats, or switch/create cities.
2. **Sign & Menu Camera (`Document AI` / `Sarvam Vision`):** Navigate a new city without needing to learn the written script — snap or upload a street signboard, bus board, shop menu, or fare card (or tap **Try Sample** on desktop) to see instant English meaning, hear how to pronounce key items aloud (`Bulbul`), save reusable city notes or spoken phrases, or jump straight into Live Bridge to ask a local.
3. **Prep Mode (`S2`):** Quick Refresher strip for returning cities, situation filter tabs (Greetings, Auto / Transit, Prices, Polite, etc.), large Indic script + romanized phonetics + cultural tips, Slow (`0.75×`) and Normal (`1.0×`) audio playback, pinned survival phrases (up to 5), and custom topic pack generation.
4. **Live Bridge Mode (`S3`):** Visible third-person AI intermediary (**Let's Talk Bridge**) translating between you and a local speaker with:
   - **Hands-Free simultaneous WAV/VAD mode** with live mic level meter and automatic speech-segment detection alongside **Manual** turn-taking (`My Turn` / `Local's Turn`).
   - **3-line turn cards** (large Indic script, romanized phonetics, English meaning) with cultural tip notes, quick rescue chips (`+3 rescues` in all 10 languages), and keyboard text fallback when muted or without mic permissions.
   - **1-click Simulated Local Stranger** scenarios for solo desk testing without a second speaker.
5. **Flip & Glance Card (`S4`):** Full-screen high-contrast local-script display with 180° table-flip rotation and instant normal/slow audio replay.
6. **Post-Encounter Souvenir (`S5`):** Instant encounter snapshot with background auto-capture of new vocabulary and city/culture notes, undoable inline edits and deletions, and direct jump to practice.
7. **Leisure Mode (`S6`):** Browse saved encounters, auto-captured phrasebook (with `Register:` context notes and slow/normal/expressive playback using Sarvam's latest TTS model when configured), and city notes.
8. **Spoken Practice Drills (`S7`):** Focused 1-phrase speaking modal processed live and never saved, with calibrated 7-segment **Clarity / Intelligibility** and **Politeness / Register** meters plus muted text-practice fallback.
9. **City Switcher (`S8a`) & Insights / Telemetry (`S8b`):** Duplicate-diary protection and inline validation on city creation across all 10 Indian languages, plus a collapsible desktop side rail / mobile drawer displaying zero-PII session metrics, guardrail meters, sample/live mode toggle, and quick simulator launchers.

## Sarvam AI Stack (`src/lib/sarvam/`)

All API calls go through a single server-side gateway using the official [`sarvamai`](https://www.npmjs.com/package/sarvamai) SDK across **6 Sarvam AI products**:

- **Sarvam 105B** (`sarvam-105b-conversations` & `sarvam-105b`) — Culturally natural bridge translation, simulated local stranger dialogue, structured vocabulary/city note extraction, signboard navigation digest, and custom prep pack generation.
- **Saaras v4** (`saaras:v4`) — Indian-language & code-mixed speech-to-text for live WAV/VAD street conversations and spoken practice drills.
- **Bulbul** (`bulbul:v4-flash` + configurable expressive playback via Sarvam's latest TTS model) — Natural Indian-language persona TTS at normal (`1.0×`) and slow (`0.75×`) learning paces.
- **Mayura / Sarvam Translate** (`mayura:v1`) — Translation and romanized transliteration across Indian scripts.
- **Sarvam Prism** (`sarvam-prism`) — Calibrated mastery and politeness/register probability scoring.
- **Document AI** (`sarvam-vision-v1`) — Asynchronous OCR & layout parsing for street signboards, bus route boards, menus, and fare cards (`POST /doc-ai/v1/job/parse` → poll status → structured JSON blocks).

## Architecture, Guardrails & Privacy

- **Mobile-First PWA Shell:** Full-screen edge-to-edge on phones (`< 768px`) with safe-area insets and `>= 48px` touch targets; centered `390×844` mobile device frame on desktop (`>= 1024px`) alongside a collapsible **Insights & Simulator** rail.
- **5-Layer Usage Guardrails (`src/lib/sarvam/guardrails.ts`):** Burst cap (`15 req/min`), daily cap (`200 calls/day`, 75% soft warning / 100% hard stop), per-session cap (`25 live calls/session`), payload clamps (`max_tokens`, context turn window, TTS char limit, 20s / 2 MB STT limit, 4 MB document scan limit), SHA-256 response/audio/scan caching, and zero-credit `SARVAM_MOCK_MODE`.
- **Privacy-Safe Telemetry (`src/lib/sarvam/telemetry.ts` & `src/lib/clientTelemetry.ts`):** Tracks funnel events, per-product call counts across all 6 Sarvam products, cache hit rate, p50/p95 latency, `request_id`s, and 1-tap 👍/👎 feedback with zero PII, zero raw audio storage, and zero photo storage.

## Local Development

```bash
cp .env.example .env.local
# Add your SARVAM_API_KEY in .env.local, or keep SARVAM_MOCK_MODE=true for 0-credit local iteration
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start local development server
- `npm run typecheck` — Run TypeScript strict type checking
- `npm run build` — Production Next.js build
- `npm test` — Run Vitest unit tests (guardrails, cache, JSON parser, storage, VAD recorder, backend regressions)
- `npm run eval` — Run offline golden eval suite in mock/schema mode (0 credits)
- `npm run eval -- --live` — Run capped live golden evals (`<= 15` live API calls max)
- `npm run test:e2e` — Run Playwright E2E suite across mobile (`390×844`) and desktop (`1280×800`) viewports
- `npm run test:e2e:live` — Run `@smoke` Playwright checks against the live deployment
