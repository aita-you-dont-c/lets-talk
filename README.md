# Sartha

Learn a city by talking to it.

**Try it:** https://lets-talk-sable-pi.vercel.app

Put your phone between you and someone who speaks another language. You each speak your own. Sartha carries it across, and keeps the words for you, so next time you need the phone a little less.

*Sartha* (सार्थ, "SAAR-tha") is a Sanskrit word for a company of travellers. It also means "having meaning". The app was formerly called Let's Talk, and this repository still has that name.

## How it works

- **Talk.** The phone lies between two people. The top half faces them, in their language. The bottom half faces you, in yours. Speak, pause, and it comes across: the meaning, how it sounds, and the local script. When you say a local line yourself and are understood, the words turn blue and count as yours. You can also type, swap who spoke, or hold up a line for someone to read.
- **Just now & Past talks.** When a chat ends, you see the lines it kept: what they said, what the phone said for you, and what you said yourself. Every chat stays under that person so you can read the full transcript later, fix who said a turn, or keep a missed line.
- **Practise.** Meaning comes first: you see what you want to say, recall it on your own (or peek at the sound and hear it first), and say it. Lines the other person says become quick **Catch it** listening checks. Words you recall on your own across two separate days settle as known. There are no scores or streaks, and nobody marks your accent.
- **People & situations.** Lines are kept with the person you say them to: the tea stall, auto drivers, a barber, the guard downstairs, or any custom role and place. Prepare for any specific situation (such as asking for a trim or fixing a leaking tap) to generate lines for both sides, link a line across people, fix a meaning, or delete with undo.
- **Nobody around?** Practise talking on your own. Pick a suggested line, speak freely, or type anything — the phone plays the other person, without counting practice chats as real-world progress.
- **Read a sign.** Take a photo of a sign, menu or board to see what it says. Then ask someone about it, or keep it.

You can read the app in **English or Hindi**. The sound of every local word is written in the script you read.

| Language | Cities to start with |
|---|---|
| Kannada | Bengaluru, Mysuru |
| Tamil | Chennai, Coimbatore |
| Marathi | Mumbai, Pune |
| Telugu | Hyderabad, Visakhapatnam |
| Bengali | Kolkata |
| Malayalam | Kochi, Thiruvananthapuram |
| Hindi | Delhi, Lucknow, Jaipur |
| Gujarati | Ahmedabad, Surat |
| Punjabi | Amritsar, Ludhiana |
| Odia | Bhubaneswar, Cuttack |

You can add any other city where one of these is spoken.

Sartha can mishear or mistranslate. The built-in lines and the Hindi wording have not been checked by native speakers yet. Check anything that matters, such as a price.

## Run it

You need Node.js 20 or later.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Then open http://localhost:3000.

**Without a key (sample mode):** set `SARVAM_MOCK_MODE=true` in `.env.local`. The app shows a `Sample mode` notice at the top, uses built-in sample answers, calls nothing and costs nothing.

**With live answers:** put your key in `SARVAM_API_KEY` and set `SARVAM_MOCK_MODE=false`. When `SARVAM_MOCK_MODE=false` and no key is configured, live endpoints return a clear setup error (`503`) rather than silently mixing in sample answers.

| Setting | What it does | If not set |
|---|---|---|
| `SARVAM_API_KEY` | Your Sarvam AI key. Only the server reads it | Required unless `SARVAM_MOCK_MODE=true` |
| `SARVAM_MOCK_MODE` | `true` uses built-in sample answers and shows the Sample mode notice | `false` |
| `SARVAM_CHAT_MODEL` | Model for live talk and situation lines | `sarvam-105b-conversations` |
| `SARVAM_REASONING_MODEL` | Model for longer structured extraction | `sarvam-105b` |
| `SARVAM_STT_MODEL` | Speech to text | `saaras:v4` |
| `SARVAM_TTS_MODEL` | Voice | `bulbul:v4-flash` |
| `SARVAM_EXPRESSIVE_TTS_MODEL` | The voice in Practise, if you want a different one | `bulbul:v4-flash` |
| `SARVAM_DAILY_CALL_CAP` | Live calls a day | `250` |
| `SARVAM_BURST_RPM` | Live calls a minute | `30` |
| `SARVAM_SESSION_CALL_CAP` | Live calls in one browser session | `60` |
| `NEXT_PUBLIC_SITE_URL` | The site's full address, for link previews | Vercel's own address, or `http://localhost:3000` |

## Sarvam AI

Every call goes through one place on the server, `src/lib/sarvam/`, using the official [`sarvamai`](https://www.npmjs.com/package/sarvamai) SDK. The browser never sees the key.

| Product | Where it is used |
|---|---|
| **Sarvam 105B** | Talk: carries each line across. Pretend chats. Situation lines for a person. Making sense of a sign |
| **Saaras v4** | Talk, Pretend and Practise: turns speech into text |
| **Bulbul v4 Flash** | Talk, Pretend and Practise: says lines out loud, at normal or slower speed. Practise can use another Sarvam voice model, such as Sarvam's latest TTS model |
| **Mayura** | Meanings that are still missing after the first translation, and re-translating a line when you fix its meaning |
| **Sarvam Prism** | Practise and self-spoken Talk: checks whether a spoken line came through |
| **Document AI** | Read a sign: gets the text out of a photo |

## Keeping use in check

`src/lib/sarvam/guardrails.ts` stands in front of every live call.

- **Limits** on calls per minute, per day and per signed browser session (`HttpOnly` cookie). The day starts at midnight in India. Counts are held in the server's memory, so each running server has its own, and a restart clears them.
- **Size limits:** 2 MB for a recording, 4 MB for a photo, 350 characters for a spoken line (500 in the expressive voice), the last 8 turns of a chat, and a cap on the length of each answer.
- **No paying twice:** recent translations, voices, sign readings and situation lines are reused on the server, and played voice clips are cached locally in the browser for offline replay. Phonetic sound guides in English and Hindi are rendered deterministically on-device at zero API cost.
- **Sample answers** cost nothing. See `SARVAM_MOCK_MODE` above.

When a limit is reached, the app says so in plain words. Everything you have kept still works.

## Where your data lives

- **In this browser, with portable backup.** Cities, people, past talks, tries and lines are saved in the browser's local storage. There is no account and no server database. In **Settings**, **Save a copy** downloads your diary as a JSON file, and **Bring back a copy** restores it on any device. Clearing browser data or choosing **Delete everything** removes local data.
- **Voices and photos are not kept** by Sartha on a server. Played line audio is cached locally in your browser (`CacheStorage`, capped to recent clips) so you can rehearse offline. To translate them, speech, text and photos are sent to Sarvam AI, which has its own terms.
- **The server** keeps recent answers in memory for up to a day so it can reuse them. It also counts calls, and how long they took. It has no database.
- Data saved under earlier versions is migrated automatically when the app opens, keeping a backup copy of the original first.

## Add it to your phone

Open the site in your phone's browser and choose **Add to Home Screen** or **Install**. After one visit the app also opens without a signal. Your saved lines and cached line voices are there. Live translation, new voices and reading signs need a connection.

## Check it

| Command | What it does |
|---|---|
| `npm run typecheck` | Checks types |
| `npm test` | Unit tests |
| `npm run test:e2e` | Runs the app in a browser across phone and desktop sizes in English and Hindi, with sample answers |
| `npm run eval` | Checks a set of example street conversations, with sample answers |
| `npm run eval -- --live` | The same against the live service, 15 calls at most. Uses credits |
| `npm run build` | Builds for production |

## Find your way around

| Folder | What is in it |
|---|---|
| `src/components/sartha/` | The screens (`Home`, `Talk`, `Practise`, `PersonPage`, `PastTalk`, `Add`, `Pretend`, `JustNow`, `YourLines`, `Sign`, `Place`) |
| `src/flows/` | Pure state machines for recall-first practice (`practiceFlow.ts`) and live speaker attribution (`talkFlow.ts`) |
| `src/lib/learn.ts`, `src/lib/script.ts`, `src/lib/audioCache.ts` | Spaced recall queues, deterministic Indic-to-English/Devanagari phonetics, and offline voice clip cache |
| `src/lib/content/`, `src/lib/i18n/` | Cities, people, starter lines, and bilingual (`en-IN` / `hi-IN`) UI strings |
| `src/lib/storage/` | Local storage, v1→v2→v3 schema migration, and JSON backup export/import |
| `src/lib/sarvam/`, `src/app/api/sarvam/` | Server-side Sarvam AI gateway modules, guardrails, signed session cookies, and API routes |
| `public/sw.js`, `public/manifest.webmanifest` | Installing, and opening without a signal |

Built with Next.js and React.

## Font

Sartha is set in [Anek](https://github.com/EkType/Anek) by the Anek Project Authors, under the SIL Open Font License 1.1. The licence is in [`public/fonts/OFL.txt`](public/fonts/OFL.txt).
