# PRD / Spec: Krikbuzz Live — V1

## Objective
A real-time cricket match centre that fans keep open through a match. Millions open the same screen at the same second, so: every ball reaches every fan in < 1 s, a fan who drops network catches up without missing a ball, and the app feels alive (AI commentary, predictions, chat, "Ask the match").

**Users:** `fan` (watch, predict, chat, ask) and `admin` (drive the simulator).
**Success:** all contract endpoints behave as below, 50 concurrent WS clients receive every ball within 1 s, reconnect replay is gapless and ordered, AI never invents a number.

### Assumptions (stated, not silently filled)
1. Node >= 22.5 (built-in `node:sqlite`) + Express + `ws`; SQLite file for persistence; vanilla JS mobile-first client (no build step).
2. LLM provider is pluggable (Gemini / Groq / OpenRouter via env keys). With no key the system still works: template commentary, deterministic grounded Q&A, heuristic moderation. This is stated honestly in the README.
3. Players/teams are fictional. Demo match id `demo` loops forever; innings number increases monotonically; each innings is 5 overs (`OVERS_PER_INNINGS`), 2nd innings chases the 1st.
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
| M6a | One commentary line per ball, generated from that ball's data only; template line is attached instantly, LLM refinement arrives async as a `commentary` WS message; output validated (numbers/number-words must exist in ball data). Never blocks the feed. |
| M6b | `POST /ask {question}` → `{answer}`. Deterministic intents over stored data first; LLM fallback gets a facts JSON only and its answer is rejected unless every number appears in the facts. Unanswerable / predictive / unknown-player questions are refused. |
| M7 | Responsive UI with loading, empty, error states; keyboard + screen-reader basics (tablist, aria-live, labels, focus). |
| G1 | Redis pub/sub bus across 2 instances (optional, enabled by `REDIS_URL`). |
| G2 | AI innings summary with exactly 3 highlights at innings end (validated, deterministic fallback). |
| Bonus | PWA offline scorecard (service worker), wicket notifications, voice "Ask the match" (Web Speech API). |

## Commands
```
Install: npm install
Run:     npm start                      # PORT=3000
Test:    npm test
Load:    npm run load -- ws://localhost:3000 50 20   # url, clients, balls
Env:     PORT TICK_MS(2500) OVERS_PER_INNINGS(5) DB_PATH ADMIN_EMAIL ADMIN_PASSWORD
         TOKEN_SECRET GEMINI_API_KEY|GROQ_API_KEY|OPENROUTER_API_KEY REDIS_URL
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
src/app.js        Express routes + wiring (createApp for tests)
src/index.js      entry
public/           mobile-first client, service worker, manifest
tests/            unit + contract tests (node:test)
scripts/          WS load test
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

## Out of scope (deferred to V2)
Real match data feeds; multiple concurrent live matches; OAuth/social login; web-push via VAPID (V1 uses in-page Notifications); Postgres adapter; per-user chat mutes/admin moderation UI.

## Open questions
- Admin credential handoff for graders (seeded default, overridable via env).
