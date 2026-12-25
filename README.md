# Let's Talk

A personal **City & Language Diary** with a visible third-person AI voice intermediary that turns real-world street conversations into personalized language and local-culture learning.

## Core Loop

Every city you visit gets its own **Diary** (pre-seeded with *Bengaluru — Kannada*, plus 1-tap presets for *Chennai — Tamil*, *Mumbai — Marathi*, *Hyderabad — Telugu*, *Kolkata — Bengali*, *Kochi — Malayalam*, *Delhi — Hindi*, *Ahmedabad — Gujarati*, or any custom city):

1. **Prep Mode (Before Interaction):** Learn essential survival phrases, polite forms, numbers, transit, and etiquette with Slow (`0.75×`) and Normal (`1.0×`) audio playback plus custom topic pack generation.
2. **Live Bridge Mode (During Interaction):** Visible third-person AI intermediary (**Let's Talk Bridge**) translates live between you and a local speaker with voice capture (iOS/Android MIME auto-detection + 20s auto-stop), text fallback, large native script + romanized phonetics, Flip-Screen card, 1-click **Simulated Local Stranger** scenarios, and silent auto-capture of new vocabulary & city notes into your diary.
3. **Leisure Mode (Recap & Practice):** Review past encounters, browse your auto-captured phrasebook and city notes, replay audio (slow, normal, or expressive playback using Sarvam's latest TTS model when configured), and practice speaking phrases aloud with calibrated mastery and politeness scoring.

## Architecture & Guardrails

- **Mobile-First PWA Shell:** Full-screen edge-to-edge on phones (`< 768px`) with safe-area insets; centered mobile device frame on desktop (`>= 768px`) alongside a collapsible **Insights & Telemetry** rail.
- **Centralized Server-Side Sarvam Gateway (`src/lib/sarvam/`):**
  - Uses the official [`sarvamai`](https://www.npmjs.com/package/sarvamai) SDK across **Sarvam 105B**, **Saaras v4**, **Bulbul**, **Mayura / Sarvam Translate**, and **Sarvam Prism**.
  - **5-Layer Usage Guardrails:** Burst cap (`15 req/min`), daily cap (`200 calls/day`, 75% soft warning / 100% hard stop), per-session cap (`25 live calls/session`), payload clamps (`max_tokens`, context turn window, TTS char limit, 2 MB STT limit), SHA-256 response/audio caching, and zero-credit `SARVAM_MOCK_MODE`.
  - **Privacy-Safe Telemetry:** Tracks funnel metrics, per-product counts, cache hit rate, p50/p95 latency, `request_id`s, and 1-tap 👍/👎 feedback with zero PII and zero raw audio storage.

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
- `npm test` — Run Vitest unit tests (guardrails, cache, JSON parser, diary storage)
- `npm run eval` — Run offline golden eval suite in mock/schema mode (0 credits)
- `npm run eval -- --live` — Run capped live golden evals (`<= 15` live API calls max)
