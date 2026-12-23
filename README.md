# Krikbuzz Live

Real-time cricket match centre: live scoreboard, ball-by-ball feed, predictions, leaderboard, fan chat and "Ask the match". See [SPEC.md](SPEC.md) for the PRD.

```
npm install
npm start            # http://localhost:3000, demo match id "demo", a ball every 2.5s, loops forever
npm test             # unit + contract + hub tests
npm run load -- ws://localhost:3000 50 30     # 50 WS clients for 30s: gaps + latency
```
`npm run check` tests every line of the required contract against the running app and prints PASS or FAIL. Add a site address to check a live site: `npm run check -- https://your-site` only looks, and `--signup` after it also makes a test account there.

Node >= 24 (uses built-in `node:sqlite`). No build step.

## Config (env)
| Var | Default | |
|---|---|---|
| `PORT` / `DB_PATH` | 3000 / `krikbuzz.db` | |
| `TICK_MS` / `OVERS_PER_INNINGS` | 2500 / 5 | simulator pace, innings length |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@krikbuzz.live` / `Admin@12345` | seeded admin. A configured `ADMIN_PASSWORD` is applied to that account at every start. With `NODE_ENV=production` the app refuses to start unless `ADMIN_PASSWORD` is set to something unique of 12+ characters |
| `TOKEN_SECRET` | random, persisted in DB | required when `NODE_ENV=production` |
| `DATA_KEY` | derived from the token secret | encrypts customers' email and phone in the database. **Required in production, and never change it once people have signed up**, or their details can no longer be read |
| `GOOGLE_CLIENT_ID` | off | turns on "Continue with Google" (Google Cloud Console, OAuth client, Web, add your site as an authorised origin) |
| `RESEND_API_KEY` + `MAIL_FROM` | off | sends email sign-in codes. Without them the email option is hidden in production (locally the code prints to the server console) |
| `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_FROM` | off | sends phone sign-in codes by SMS, same rule |
| `TRUST_PROXY` | `0` (`1` in production) | how many reverse proxies sit in front; client IPs for rate limits come from `X-Forwarded-For` only if this is above 0 |
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` | none | enables LLM commentary, moderation, Q&A fallback, summaries. To stay inside free quotas, AI commentary is written only while a client is connected (one call covers six balls, so every ball is offered an AI line; a line that fails its checks, or a call that fails, leaves the template line), and a provider that answers 429 is rested for a minute. All configured providers are used in that order: if one errors or times out the next is tried, then built-in fallbacks. Put them in a git-ignored `.env` (see `.env.example`). `GEMINI_MODEL` / `GROQ_MODEL` override models |
| `AI_COMMENTARY_PER_DAY` | 600 | most AI calls a day for commentary, so Ask, the chat check and the recaps keep some of the free allowance |
| `REDIS_URL` | none | enables Redis pub/sub fan-out across instances. Optional at runtime: if Redis is down the app still starts and instances catch up from the shared DB (250 ms poll) |
| `BACKUP_REDIS_URL` | off | keeps accounts, predictions and chat when the host wipes its disk: an encrypted copy of the database goes to this Redis within three minutes of fan activity and on shutdown, and is restored when the disk is empty. Use a store that keeps its data, such as Upstash: Render's free Key Value loses everything when it restarts. The copy holds every account and the newest 20,000 balls, which keeps it under Upstash's 10 MB limit. Needs `DATA_KEY`. Keep it separate from `REDIS_URL` |

Signup always creates a `fan`; the only way to get `admin` is the seeded account.

## API
`GET /api/health` · `POST /api/auth/signup|login` · `GET /api/matches` · `GET /api/matches/:id` · `GET /api/matches/:id/balls?since=` · `WS /ws?matchId=&since=` · `POST /api/matches/:id/predictions` · `GET .../predictions/me` · `GET .../leaderboard` · `GET|POST .../chat` · `POST .../ask` · `GET .../summary?innings=` · `POST .../simulate {balls}` (admin) · `GET /api/admin/overview` · `DELETE /api/admin/chat/:id` (admin).
Errors: `{ "error": { "code", "message" } }`. Prediction: 400 invalid, 409 locked/duplicate. Chat: 422 blocked, 429 rate-limited.

## Walkthrough answers
**How does a reconnecting fan get missed balls?** The client remembers the last `seq` and connects with `?since=<seq>`. The server pages `seq > since` from the DB in chunks, in order, and the final chunk's query and the switch to "live" happen in the same synchronous tick, so no ball can slip between replay and live. Each socket tracks `lastSeq`: duplicates are dropped and a skipped seq triggers a DB catch-up. (Tested in `tests/contract.test.js`.)

**How is the AI stopped from inventing stats?** (1) Q&A is answered deterministically from SQL-derived facts first. (2) The LLM only ever sees a facts JSON (never raw user text as instructions) and its output is accepted only if every digit, number-word and multi-word name appears in the facts; otherwise we fall back/refuse. (3) Questions the data can't answer (unknown players, forecasts, off-topic) are refused. (4) Commentary is built from the single ball's fields; a template line ships instantly with the ball and an LLM rewrite, if any, arrives later as a `commentary` message after the same validation. The LLM is never on the critical path.
*Honest note:* with no API key set, commentary/summaries are template-generated and moderation is heuristic. The LLM paths are unit-tested with an injected fake LLM, not against a live provider.

**What breaks first at 100,000 fans?** One Node process's WebSocket fan-out (CPU for the send loop, memory per socket, kernel fds) and SQLite's single writer. Mitigations in place: frame serialised once per ball, slow consumers dropped (they replay on reconnect), `REDIS_URL` pub/sub to shard sockets across instances, DB lease so one instance simulates. Next: LB across N WS nodes, Postgres, Redis-backed rate limits, CDN-cached snapshot for cold loads, read replicas for replay, and client reconnect jitter (already in the client).

## Verified
- `npm test`: unit, contract (incl. WS replay, locking, scoring, rate limit, 422), AI guards, hub resilience.
- Load (local, 2 instances + Redis, 50 WS clients, 30 s): 0 gaps, p95 6 ms. With Redis killed: 0 gaps, p95 ~250 ms; Redis restarted while running: instances re-subscribe on their own.
- Live LLM calls verified against real Gemini and Groq keys; the LLM output is still gated by the grounding checks.
- Live link (Render free plan), 50 WS clients for 40 s: 0 gaps, every client had each ball within 0.1 s of the others, reconnect replay in order.
- **Not verified:** push and voice on a real phone.

## Deploy (Render)
1. Push this folder to a GitHub repo. 2. Render, New, Blueprint, pick the repo (it reads `render.yaml`). 3. Fill `ADMIN_PASSWORD` (and the LLM keys, optional). 4. Open `https://<service>.onrender.com/api/health`.
Free-plan limits: the service sleeps after ~15 min idle (first request wakes it in ~30 s) and the SQLite file is on an ephemeral disk, so users and history reset on each deploy or restart unless `BACKUP_REDIS_URL` is set. With it, accounts come back, though anything done in the last three minutes or while two versions overlap during a deploy can be lost. For anything that must stay up, use a paid plan with a persistent disk mounted at `DB_PATH`.

## Layout
`src/game.js` pure logic · `src/store.js` SQLite · `src/hub.js` WS · `src/ai.js` AI + guards · `src/simulator.js` · `src/app.js` routes · `public/` client + PWA.

## Alerts while the app is closed

The bell on a match subscribes the browser to web push. Wickets (and match starts, if switched on in settings) arrive with Krikbuzz closed, silently, at most once every two minutes per browser. No key setup is needed: the signing key is created on first run and kept in the database, and browsers re-subscribe on their next visit if the database is reset. Only the addresses of the four browser push services are accepted. On iPhone, the app has to be added to the home screen first.
