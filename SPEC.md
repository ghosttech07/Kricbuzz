# PRD / Spec: Krikbuzz Live — V2

Updated 24 December 2026. V1 was the assignment's required list. V2 adds the product around it.

Live site: https://krikbuzz-live-zwq7.onrender.com

## Objective
A real-time cricket match centre that fans keep open through a match. Millions open the same screen at the same second, so: every ball reaches every fan in < 1 s, a fan who drops network catches up without missing a ball, and the app feels alive (AI commentary, predictions, chat, "Ask the match").

**Users:** `fan` (watch, predict, chat, ask) and `admin` (drive the simulator and look after matches, series, players, news, reports, chat, members and what the app shows).
**Success:** all contract endpoints behave as below, 50 concurrent WS clients receive every ball within 1 s, reconnect replay is gapless and ordered, AI never invents a number.

### Assumptions (stated, not silently filled)
1. Node >= 24 (built-in `node:sqlite`) + Express + `ws`; SQLite file for persistence; vanilla JS mobile-first client (no build step).
2. LLM provider is pluggable (Gemini / Groq / OpenRouter via env keys). With no key the system still works: commentary from lines written ahead of time by an AI, deterministic grounded Q&A, heuristic moderation. This is stated honestly in the README.
3. All matches, scores, players and statistics are simulated. Teams are countries (men, women, Under-19) and leagues (IPL, PSL, Big Bash and others). Demo match id `demo` loops forever; innings number increases monotonically; each innings is 5 overs (`OVERS_PER_INNINGS`), 2nd innings chases the 1st.
4. An admin account is seeded from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (default dev values documented). Signup can only ever create `fan`.
5. Single writer (simulator leader, DB lease) so `seq` is gap-free; Redis pub/sub fans out across instances when `REDIS_URL` is set.

## Functional requirements
| ID | Requirement |
|---|---|
| M1 | `POST /api/auth/signup`, `/login` → `{token,user}`; scrypt hashes; HMAC bearer tokens; role loaded from DB per request; `simulate` admin-only (401 no token, 403 fan). |
| M2 | Every delivery stored with per-match increasing `seq`. Scoreboard = runs, wickets, overs (legal balls only), run rate, correct to the ball (cumulative snapshot stored on each ball). `GET /api/matches/:id/balls?since=` returns all balls with seq > since, in order. |
| M3 | WS `/ws?matchId&since`: server replays every ball > since in order, then switches to live atomically (no gap, no duplicate). Per-socket `lastSeq` guard + DB catch-up if a live message skips ahead. Ball JSON has `type:"ball"` and integer `seq`. |
| M4 | `POST /predictions {innings,over,bucket}` bucket ∈ `0-5`,`6-10`,`11+`. Allowed only for an unstarted over of the current innings. Locked once the first delivery of that over is bowled (409). One per fan per over (DB UNIQUE → 409). Scored when the over completes: 10 exact, 3 adjacent bucket, else 0. Live leaderboard. |
| M5 | Chat per match over REST + WS broadcast. 5 msgs / 10 s per user (429). AI + heuristic moderation: abusive text → HTTP 422, not stored, not broadcast. |
| M6a | One commentary line per ball, generated from that ball's data only; the LLM writes a fresh line for every ball, one request for a whole match, so the line is attached when the ball is bowled; lines for balls already bowled arrive async as a `commentary` WS message; output validated (numbers/number-words must exist in ball data). Never blocks the feed. |
| M6b | `POST /ask {question}` → `{answer}`. Deterministic intents over stored data first; LLM fallback gets a facts JSON only and its answer is rejected unless every number appears in the facts. Unanswerable / predictive / unknown-player questions are refused. |
| M7 | Responsive UI with loading, empty, error states; keyboard + screen-reader basics (tablist, aria-live, labels, focus). |
| G1 | Redis pub/sub bus across 2 instances (optional, enabled by `REDIS_URL`). |
| G2 | AI innings summary with exactly 3 highlights at innings end (validated, deterministic fallback). |
| Bonus | PWA offline scorecard (service worker), web push alerts that arrive with the app closed, voice "Ask the match" (Web Speech API). |

## Architecture and how it is met
| Expected | What we have |
|---|---|
| Mobile-first web client | Plain JavaScript, HTML and CSS: live scoreboard, ball-by-ball feed, predictions, leaderboard, fan chat, Ask the match |
| API and WebSocket hub | Node, Express and `ws`; every ball goes to every connected fan |
| Always-live simulator, match `demo`, a ball at least every 3 s | A ball every 2.5 s, looping forever |
| Persistent storage and an LLM | SQLite for users, balls, predictions and chat; an encrypted copy in Redis when `BACKUP_REDIS_URL` is set; Gemini, then Groq, for commentary, answers and moderation; Sarvam for voice |

## Required contract
| Call | Result |
|---|---|
| `GET /api/health` | `{"status":"ok"}` |
| `POST /api/auth/signup` `{email,password,name}`, `POST /api/auth/login` `{email,password}` | `{token,user}`; the token is sent as `Authorization: Bearer` |
| `GET /api/matches` | every match with its score |
| `GET /api/matches/:id/balls?since=<seq>` | `{balls}`: every ball after that number, in order. A fan who lost the network asks for what was missed |
| `WS /ws?matchId=<id>&since=<seq>` | the missed balls, then each new one, as `"type":"ball"` with an increasing integer `seq` |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | bucket `0-5`, `6-10` or `11+` |
| `GET /api/matches/:id/leaderboard`, `POST .../chat` `{text}`, `POST .../ask` `{question}` | the table; the message, or 422 if abusive; `{answer}` |
| `POST /api/matches/:id/simulate` | admin only: 401 signed out, 403 for a fan |

`npm run check` tests each line and prints PASS or FAIL.

## Product requirements (V2)
| ID | Requirement |
|---|---|
| P1 | **Match page.** Live and finished matches have the same sections in the same order: Overview, Summary, Scorecard, Commentary, Statistics, Graphs, Squads, then Points table in a league or Head to head in a series. A finished match adds the AI voice summary and the AI match recap to Summary. Predict, Leaderboard, Chat and Ask open from Summary during a live match. |
| P2 | **AI voice summary** in English, Hindi, Telugu, Tamil and Kannada. Audio only, no text shown. |
| P3 | **AI match recap** with drawn pictures. Every number and name is checked against the match; built-in wording is used if the check fails. |
| P4 | **Graphs:** Manhattan, worm and innings progression. |
| P5 | **Points tables** for leagues and tournaments only, with earlier seasons. Never for a series between two sides. |
| P6 | **Head to head** for a series between two sides: the score of the series that match belongs to, the last ten meetings and the series' results. |
| P7 | **Series:** current and upcoming ones first, then all by year and month, men's and women's. Test series such as the Ashes have their own pages. |
| P8 | **Account:** name, phone and email (hidden until the owner taps Show), photo, password, teams and players followed, alerts, demo tickets, ICC-style rankings, terms and privacy. |
| P9 | **Sign-in** by email and password, Google, email code or phone code. Each of the last three appears only when its keys are set on the server. |
| P10 | **Admin panel** at `/admin`, a page of its own that asks for the admin email and password on every visit. Five areas: Home, Cricket, News, Fans and App. Home (the live match, quick jobs, what needs a look, totals), matches (add, change, remove), series (add, remove), player lists, ranking points, news, AI reports, predictions as totals, chat and members (remove), switches that close a part of the app, a theme (main colour and background, always readable, applied to open apps at once), a notice and the welcome words, pause and speed of the live match, and a list of recent changes. It never shows an email, phone number or photo. |
| P11 | **AI allowance.** Free models allow a fixed number of requests a day, so each company has a spare model and commentary stops at `AI_COMMENTARY_PER_DAY` (600). Every ball always has its built-in line. |
| P12 | **Privacy.** Email and phone are encrypted in the database, never sent to other users, and nothing more than these is asked for. The Privacy Policy says what is collected, what is not, and what the admin can see. |
| P14 | **Account backup.** An encrypted copy of the database goes to Upstash Redis within three minutes of a fan doing something, and on shutdown; it comes back when the server starts with an empty disk. It holds every account and the newest 20,000 balls, so it stays under the 10 MB request limit. Next step if the app grows: Postgres. |
| P15 | **Chat safety without AI.** Threats, hate, sexual messages and abuse in English, Hindi, Telugu, Tamil and Kannada are blocked by built-in rules; AI checks what the rules let through. |
| P13 | **Design.** Light mode only, red and white, four tabs at the bottom: Matches, News, Play, Account. |

## Commands
```
Install: npm install
Run:     npm start                      # PORT=3000
Test:    npm test
Check:   npm run check                  # the required contract, line by line
Load:    npm run load -- ws://localhost:3000 50 20   # url, clients, balls
Env:     PORT TICK_MS(2500) OVERS_PER_INNINGS(5) DB_PATH ADMIN_EMAIL ADMIN_PASSWORD
         TOKEN_SECRET GEMINI_API_KEY|GROQ_API_KEY|OPENROUTER_API_KEY REDIS_URL
         DATA_KEY SARVAM_API_KEY BACKUP_REDIS_URL AI_COMMENTARY_PER_DAY
         GOOGLE_CLIENT_ID RESEND_API_KEY MAIL_FROM TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN TWILIO_FROM
```

## Project structure
```
src/game.js       pure cricket logic (scoreboard, delivery generation, scoring, stats)
src/store.js      SQLite schema + all data access (transactions)
src/auth.js       hashing, tokens, middleware
src/llm.js        provider adapter (Gemini/Groq/OpenRouter)
src/ai.js         commentary, moderation, ask, summary + grounding validators
src/hub.js        WebSocket hub, replay, optional Redis bus
src/simulator.js  always-live demo match driver (leased leader)
src/voice.js      Sarvam voice and writer
src/recap.js      match summary for the voice
src/story.js      written match recap
src/stats.js      tables, records, rankings, series scores
src/venue.js      ground records and head to head
src/testcricket.js, src/pasttables.js   Test series and earlier seasons
src/privacy.js    encryption of email and phone
src/backup.js     encrypted copy of the database in Redis
src/app.js        Express routes + wiring (createApp for tests)
src/index.js      entry
public/           mobile-first client, service worker, manifest
tests/            unit + contract tests (node:test)
scripts/          WS load test, contract check
```

## Code style
ESM, 2-space indent, small pure functions, errors returned as `{error:{code,message}}` JSON with correct HTTP status.
```js
export const bucketOf = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');
```

## Testing strategy
`node:test`. Unit: scoreboard/legal-ball overs, bucket + points, delivery state machine, stats, moderation, grounding validator, ask intents. Contract (real HTTP + real WS against an in-memory DB, seeded RNG, simulator driven by admin `simulate`): health, auth + roles, balls since, WS replay-then-live ordering, predictions lock/duplicate/scoring, leaderboard, chat rate limit + 422, ask grounded/refusal. TDD: write the failing test, then the code.

## Boundaries
- **Always:** validate inputs; roles from the DB; parameterised SQL; escape user text in UI (`textContent`); run tests before commit.
- **Ask first:** new heavy dependencies, schema-breaking changes, changing the public contract.
- **Never:** commit secrets/API keys; trust client-sent role; let AI output reach users unvalidated; block the ball pipeline on an LLM call.

## Success criteria
- `npm test` green. Load test: 50 clients, every ball delivered to every client with p100 latency < 1000 ms.
- Kill a WS mid-stream, reconnect with last seq → receives exactly the missed seqs in order, then live, no dupes.
- Concurrent duplicate predictions → exactly one stored.
- "Who is the top scorer?" answers from data; "How many runs did Virat Kohli score?" is refused; no number in any AI text that is absent from source data.

## Walkthrough answers (design notes)
- **Reconnect:** client sends last `seq`; server queries DB `seq > since` in chunks, then does a final synchronous drain and flips the socket to live in the same tick; per-socket `lastSeq` makes delivery idempotent.
- **No invented stats:** facts come from SQL; LLM sees facts only; numeric/number-word validator rejects ungrounded output → fallback to deterministic text; refuse out-of-data questions.
- **First to break at 100k fans:** single-node WS fan-out (memory, send loop CPU, per-socket buffers) and SQLite single writer. Mitigation: shard WS nodes behind LB + Redis pub/sub (G1), serialize frame once, drop slow consumers (they replay on reconnect), cache `balls` reads / put a CDN-cached snapshot endpoint in front, move DB to Postgres with the simulator as the single writer, Redis-backed rate limiter.

## Out of scope (deferred to V3)
Real match data feeds; several matches live at once; Postgres adapter; muting or banning a fan; a delete-account button; real ticket payments.

## Open questions
- How the graders get the admin password. The live site refuses the published default, so it has to be given to them privately.
- `BACKUP_REDIS_URL` and `SARVAM_API_KEY` are not confirmed on the live site. Without the first, a restart can wipe accounts.
- Alerts and voice have not been tried on a real phone.
