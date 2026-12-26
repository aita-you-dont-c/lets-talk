# Let's Talk

**Live Demo:** https://lets-talk-sable-pi.vercel.app

A personal **City & Language Diary** with a visible third-person AI voice intermediary that turns real-world street conversations into personalized language and local-culture learning.

## Core Experience (`S1`–`S8b`)

Every city you visit gets its own isolated **Diary** (pre-seeded with *Bengaluru — Kannada* plus a dormant returning *Chennai — Tamil* diary, with 1-tap presets for *Mumbai — Marathi*, *Hyderabad — Telugu*, *Kolkata — Bengali*, *Kochi — Malayalam*, *Delhi — Hindi*, *Ahmedabad — Gujarati*, or any custom city):

1. **Diary Home (`S1`):** Jump straight into errand-based prep, launch a 1-click **Simulated Local Stranger** encounter, check your city-scoped stats, or switch/create cities.
2. **Prep Mode (`S2`):** Quick Refresher strip for returning cities, situation filter tabs (Greetings, Auto / Transit, Prices, Polite, etc.), large Indic script + romanized phonetics + cultural tips, Slow (`0.75×`) and Normal (`1.0×`) audio playback, pinned survival phrases (up to 5), and custom topic pack generation.
3. **Live Bridge Mode (`S3`):** Visible third-person AI intermediary (**Let's Talk Bridge**) translating between you and a local speaker with:
   - **Hands-Free simultaneous WAV/VAD mode** with live mic level meter and automatic speech-segment detection alongside **Manual** turn-taking (`My Turn` / `Local's Turn`).
   - **3-line turn cards** (large Indic script, romanized phonetics, English meaning) with cultural tip notes, quick rescue chips (`+3 rescues`), and keyboard text fallback when muted or without mic permissions.
   - **1-click Simulated Local Stranger** scenarios for solo desk testing without a second speaker.
4. **Flip & Glance Card (`S4`):** Full-screen high-contrast local-script display with 180° table-flip rotation and instant normal/slow audio replay.
5. **Post-Encounter Souvenir (`S5`):** Instant encounter snapshot with background auto-capture of new vocabulary and city/culture notes, undoable inline edits and deletions, and direct jump to practice.
6. **Leisure Mode (`S6`):** Browse saved encounters, auto-captured phrasebook (with `Register:` context notes and slow/normal/expressive playback using Sarvam's latest TTS model when configured), and city notes.
7. **Spoken Practice Drills (`S7`):** Focused 1-phrase speaking modal processed live and never saved, with calibrated 7-segment **Clarity / Intelligibility** and **Politeness / Register** meters plus muted text-practice fallback.
8. **City Switcher (`S8a`) & Insights / Telemetry (`S8b`):** Duplicate-diary protection and inline validation on city creation, plus a collapsible desktop side rail / mobile drawer displaying zero-PII session metrics, guardrail meters, sample/live mode toggle, and quick simulator launchers.

## Sarvam AI Stack (`src/lib/sarvam/`)

All API calls go through a single server-side gateway using the official [`sarvamai`](https://www.npmjs.com/package/sarvamai) SDK:

- **Sarvam 105B** (`sarvam-105b-conversations` & `sarvam-105b`) — Culturally natural bridge translation, simulated local stranger dialogue, structured vocabulary/city note extraction, and custom prep pack generation.
- **Saaras v4** (`saaras:v4`) — Indian-language & code-mixed speech-to-text for live WAV/VAD street conversations and spoken practice drills.
- **Bulbul** (`bulbul:v4-flash` + configurable expressive playback via Sarvam's latest TTS model) — Natural Indian-language persona TTS at normal (`1.0×`) and slow (`0.75×`) learning paces.
- **Mayura / Sarvam Translate** (`mayura:v1`) — Translation and romanized transliteration across Indian scripts.
- **Sarvam Prism** (`sarvam-prism`) — Calibrated mastery and politeness/register probability scoring.

## Architecture, Guardrails & Privacy

- **Mobile-First PWA Shell:** Full-screen edge-to-edge on phones (`< 768px`) with safe-area insets and `>= 48px` touch targets; centered `390×844` mobile device frame on desktop (`>= 1024px`) alongside a collapsible **Insights & Simulator** rail.
- **5-Layer Usage Guardrails (`src/lib/sarvam/guardrails.ts`):** Burst cap (`15 req/min`), daily cap (`200 calls/day`, 75% soft warning / 100% hard stop), per-session cap (`25 live calls/session`), payload clamps (`max_tokens`, context turn window, TTS char limit, 20s / 2 MB STT limit), SHA-256 response/audio caching, and zero-credit `SARVAM_MOCK_MODE`.
- **Privacy-Safe Telemetry (`src/lib/sarvam/telemetry.ts` & `src/lib/clientTelemetry.ts`):** Tracks funnel events, per-product call counts, cache hit rate, p50/p95 latency, `request_id`s, and 1-tap 👍/👎 feedback with zero PII and zero raw audio storage.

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
