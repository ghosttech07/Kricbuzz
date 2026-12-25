<div align="center">

<img src="public/logo.webp" alt="Krikbuzz: live cricket scores" width="260">

# Krikbuzz Live

**A live cricket match centre with an AI that only says what the scorebook can prove.**

[Open the live app](https://krikbuzz-live-zwq7.onrender.com) · [Product requirements](PRD.md) · [Architecture](ARCHITECTURE.md) · [API](#api) · [Run it yourself](#quick-start)

![Node 24+](https://img.shields.io/badge/Node-24%2B-11713f) ![No build step](https://img.shields.io/badge/build_step-none-d3122e) ![WebSocket](https://img.shields.io/badge/realtime-WebSocket-151a2d) ![PWA](https://img.shields.io/badge/PWA-installable-151a2d)

</div>

<p align="center">
  <img src="docs/welcome.webp" width="24%" alt="Opening screen with the Krikbuzz logo over a stadium at sunset">
  <img src="docs/home.webp" width="24%" alt="Matches page with a live score, series and Test matches">
  <img src="docs/live.webp" width="24%" alt="Live match with the scorecard">
  <img src="docs/recap.webp" width="24%" alt="AI match recap with pictures from the match">
</p>

> Every team sheet, player, result and ticket is simulated, apart from one real match that is marked as real. It runs on a free host and keeps itself awake.

## See it in two minutes

1. [Open the live app](https://krikbuzz-live-zwq7.onrender.com) and tap **Continue**, then the live match. The score moves every 2.5 seconds.
2. In the match's **Summary**, open **Ask** and try "Who is the top scorer?", then "How many runs did Virat Kohli score?". The first is worked out from the recorded balls; the second is refused.
3. Sign up with any email, then predict the next over and say something in the chat.
4. Turn your network off and on. The page says how old the score is, then every missed ball arrives.
5. To check every required endpoint: `npm run check -- https://krikbuzz-live-zwq7.onrender.com`

## What it does

| | |
|---|---|
| **Live, ball by ball** | Score, commentary, scorecard, partnership and win chance move with every ball. If your connection drops, you get every ball you missed, in order. |
| **One real match** | The 2024 T20 World Cup final, India v South Africa, played back ball by ball at your own pace. It is kept apart from the simulated matches. Data: [Cricsheet](https://cricsheet.org/), [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1.0/). |
| **Ask the match** | Type or speak a question. Answers are worked out from the recorded balls of the whole match: either innings, one over, one player, the toss or the ground. A question the data cannot answer is refused, not guessed. |
| **AI match reports** | A written recap with pictures, and a spoken summary in English, Hindi, Telugu, Tamil and Kannada. |
| **Predict and climb** | Call the runs in the next over, score points, and watch the leaderboard change live. |
| **Fan chat** | Live chat with a filter that catches abuse in several languages before anyone sees it. |
| **The full picture** | Graphs, wagon wheel, pitch map, points tables, head to head, Test matches, player and team pages, rankings. |
| **On your phone** | Installs to the home screen, opens offline with both innings of the scorecard and the time they were saved, and can send wicket alerts while closed. |

<p align="center">
  <img src="docs/graphs.webp" width="30%" alt="Runs per over as a bar graph">
  <img src="docs/news.webp" width="30%" alt="News written from the matches">
</p>

## The admin panel

<p align="center"><img src="docs/admin.webp" width="92%" alt="Admin home page with the live match, what needs attention and a map of every section"></p>

Open `/admin` and sign in with the admin email and password. It asks every time.

Home shows what is happening, what needs attention, and a map of every section with a search. The sections sit in four areas:

- **Cricket:** live match (pause, speed, bowl by hand), coming matches, series, players, rankings.
- **Content:** news, match reports, a notice for every fan, the welcome screen.
- **Fans:** members, fan chat, predictions, tickets. Remove a message, stop someone from chatting, delete an account, cancel the bookings of a match.
- **App:** colours, show and hide, health, security. A part that is switched off closes for everyone at once, on the server too.

It never shows an email, a phone number, a photo or a password. Members are listed by name and user ID.

## Quick start

```
npm install
npm start            # http://localhost:3000, a new ball every 2.5 seconds
npm test             # unit, contract, security and live-connection tests
npm run check        # tries every line of the required contract on the running app
npm run load -- ws://localhost:3000 50 30     # 50 live connections for 30 seconds
```

Needs Node 24 or newer (it uses the built-in `node:sqlite`). It runs with no keys at all; keys switch on the AI, voice, sign-in codes and backup. `npm run check -- https://your-site` checks a live site by looking only; add `--signup` to also make a test account there.

### Test logins

| | Your own copy | The live site |
|---|---|---|
| **Fan** | Sign up with any email and a password | The same. No code or confirmation email is needed |
| **Admin** | `admin@krikbuzz.live` / `Admin@12345` | The same email. The password is not published here; it is sent with the submission |

`Admin@12345` works only on your own computer: in production the app refuses to start with it.

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Sign up, log in, fan and admin roles checked on the server | Done |
| M2 | Every ball stored with a `seq`; runs, wickets, legal-ball overs, run rate | Done |
| M3 | Live balls to every fan within a second; missed balls replayed in order | Done |
| M4 | Predictions that lock, one per over, 10 and 3 points, live leaderboard | Done |
| M5 | Live chat, 5 messages in 10 seconds, abuse blocked with 422 | Done |
| M6 | An AI-written line for every ball; Ask the match from stored data | Done. One AI request writes a whole match. Stand-in lines are used if the AI is out of reach |
| M7 | Phone layout, loading, empty and error states, keyboard and screen-reader basics | Done |
| G1 | Two instances through Redis pub/sub | Done, tested on one computer with 2,000 fans. The live site runs one instance |
| G2 | Innings summary with 3 highlights | Done |
| Bonus | Wicket alerts, offline app, voice questions | Done |
| Extra | Sign in with Google, email code or phone code | Built, off on the live site until its keys are added |

## How it works

```mermaid
flowchart LR
  Sim[Match simulator] -->|one ball| DB[(SQLite)]
  DB --> Hub[WebSocket hub]
  Hub <-->|optional| R[(Redis pub/sub)]
  Hub -->|balls, chat, leaderboard| Fan[Fan app]
  Fan -->|sign in, predict, chat, ask| API[Express API]
  API --> DB
  API -->|facts only| AI[Gemini, Groq, OpenRouter]
  AI -->|checked wording| API
  Admin[Admin panel] -->|own session| API
  DB -.->|encrypted copy| B[(Backup)]
```

**How does a reconnecting fan get missed balls?** The app remembers the last `seq` it saw and connects with `?since=<seq>`. The server reads the later balls from the database in order, and the last read and the switch to "live" happen in one step, so no ball slips between them. Each connection also tracks its own last `seq`: a repeat is dropped, and a jump is filled from the database.

**How is the AI stopped from inventing stats?**
1. Questions are answered by calculation from the stored balls first, without the AI.
2. The AI sees only a list of facts. The user's text is passed as data, never as instructions.
3. Its answer is shown only if every number, number-word and full name in it is in those facts.
4. What the data cannot answer, such as an unknown player or a forecast, is refused.
5. Each commentary line comes from one ball's data and may not claim a boundary, wicket, place or delivery that was not recorded.

**How does every ball get an AI line without slowing the match?** The simulator works out the match's coming balls and keeps them secret on the server. One AI request turns them into lines, so each ball leaves with its line already on it. If the AI cannot answer, a stand-in line written ahead of time is used.

**How does it stay free?** Gemini and Groq allow a fixed number of requests a day. A watched match needs two or three: its commentary, both innings summaries together, and a repeat if many lines were refused. Nothing is asked for while nobody is watching, a page left in the background for five minutes stops counting, and questions, chat checks and reports each have a daily share, so visitors cannot use up what the live match needs.

**What breaks first at 100,000 fans?** Sending each ball to every connection from one process, then SQLite's single writer. The answer is many instances behind a load balancer, fed by Redis (this already works with two), and Postgres. [More in the architecture](ARCHITECTURE.md#what-breaks-first-at-100000-fans).

## Security and privacy

- Passwords are hashed with scrypt at the strength OWASP advises. Older ones are upgraded at the next sign-in.
- A fan can sign out their other devices, and can delete their account with everything in it. Both are under Account.
- Emails and phone numbers are encrypted in the database and are never sent to other people.
- The admin panel has its own session in a cookie that scripts cannot read. A fan's token, another site or the app's own admin token does not open it, and five wrong tries lock that address out for 15 minutes. Thirty wrong tries from anywhere make every new address wait too, while the places the admin signed in from before still work. The panel signs itself out after 30 minutes without use.
- Sign-up can only ever make a fan. The one admin account comes from the server settings, and email codes and Google cannot sign in to it.
- Signing in with Google or a code proves an email or phone is yours. Someone who only typed it into an account before you loses that password, or that number.
- Pages load nothing from other companies: the font (Plus Jakarta Sans, open licence) is served from here too. Google's script loads only if Google sign-in is switched on.
- A strict content security policy, limits on how often each action can be used, and no secrets in this repository.
- Not collected: location, contacts, date of birth, address, bank or card details. The app's Privacy Policy lists what is.

## API

| | |
|---|---|
| Accounts | `POST /api/auth/signup` · `POST /api/auth/login` · `GET /api/auth/user-id/:id` (is it free?) |
| Match | `GET /api/health` · `GET /api/matches` · `GET /api/matches/:id` · `GET /api/matches/:id/balls?since=` (or `?match=` for one whole match) · `WS /ws?matchId=&since=` |
| Fans | `POST /api/matches/:id/predictions` · `GET .../predictions/me` · `GET .../leaderboard` · `GET, POST .../chat` · `POST .../ask` · `GET .../summary?innings=` |
| Admin | `POST /api/matches/:id/simulate` with the admin's normal login. Everything under `/api/admin` needs the session from `/admin` |

Errors look like `{ "error": { "code", "message" } }`. Predictions answer 400 if invalid and 409 if locked or repeated. Chat answers 422 if blocked and 429 if too fast. A part that is switched off answers 403 `switched_off`.

## Settings

<details><summary>All environment variables</summary>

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
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` | none | turns on the AI: commentary, chat check, open questions and summaries. They are tried in that order, each company with a spare model; one that answers 429 is rested, and the app's own wording is the last resort. OpenRouter uses its free models. `GEMINI_MODEL`, `GROQ_MODEL` and `OPENROUTER_MODEL` choose others |
| `AI_COMMENTARY_PER_DAY` | 600 | most AI calls a day for commentary, so Ask, the chat check and the recaps keep some of the free allowance |
| `REDIS_URL` | none | enables Redis pub/sub fan-out across instances. Optional at runtime: if Redis is down the app still starts and instances catch up from the shared DB (250 ms poll) |
| `BACKUP_REDIS_URL` | off | keeps accounts, predictions and chat when the host wipes its disk: an encrypted copy of the database goes to this Redis every three hours and on shutdown, and what people did in between goes within about 15 seconds. It is restored when the disk is empty. During a deploy the old server hands over its last copy and stands still, so the new one goes on from the same ball. Use a store that keeps its data, such as Upstash: Render's free Key Value loses everything when it restarts. The copy holds every account and the newest 60,000 balls, which keeps it under Upstash's 10 MB limit. Needs `DATA_KEY`. Keep it separate from `REDIS_URL` |

</details>

Put keys in a `.env` file, which git ignores. See [.env.example](.env.example).

## Put it online (Render)

1. Push this folder to a GitHub repository.
2. In Render choose New, Blueprint, and pick the repository. It reads `render.yaml`.
3. Fill in `ADMIN_PASSWORD`, and any keys you have.
4. Open `https://<service>.onrender.com/api/health`.

On the free plan a service sleeps after 15 minutes without visitors. This one visits itself every 10 minutes, so it stays awake; a full month is at most 744 of the 750 free hours, so keep it the only free service in the Render workspace. `KEEP_AWAKE=off` stops this. GitHub also visits it on a schedule (`.github/workflows/awake.yml`) in case it ever does fall asleep. Its disk is wiped on every deploy or restart. With `BACKUP_REDIS_URL` set, accounts, predictions, chat and the match come back. Only a crash can lose anything: about the last 15 seconds of what people did, and up to three hours of the simulated match. For anything that must stay up, use a paid plan with a disk mounted at `DB_PATH`.

## Checked

- 405 automatic tests: unit, contract, security and live connections. `npm test` runs them.
- 2,000 live connections over two servers with Redis on one computer, every fan dropped for four seconds and moved to the other server: no missed or repeated balls, 95% arrived within 30 ms, the slowest in 68 ms. With Redis stopped (100 fans): no missed balls, slowest 304 ms.
- 50 live connections to the free Render site for 40 seconds: no missed balls, and everyone had each ball within 0.1 seconds of each other.
- Alerts, voice and adding the app to the home screen, on a real phone. The spoken summaries, by people who speak the languages.
- The whole required contract on the live site, on 24 December 2026. The parts that need no account were checked there again on 25 December, after the audit.
- A full audit on 25 December 2026: 29 screens on phone and computer sizes with no errors, no text from a name or chat message ever run as code, no known faults in the packages used, and a first screen in about 2 seconds on a slow phone. What it found is fixed and has tests.
- A second audit the same day: two real servers handing over with no ball or account lost, 30 people signing in at the same second without one late ball, and a history of 58,000 balls trimmed in milliseconds.

## AI usage log

**Building it.** The code, tests and documents were written with Claude Code (Claude Opus 5.6). The project owner chose the features and the design, gave the feedback, tried the app and set up the hosting and keys. Commits made with it carry a `Co-Authored-By: Claude` line.

| Date | What AI helped with |
|---|---|
| 21 Dec 2026 | Spec, simulator, live hub, first tests, first designs, Gemini and Groq, match analysis |
| 22 Dec 2026 | Security pass, encrypted emails and phone numbers, sign-in options, series pages |
| 23 Dec 2026 | Red and white design, account, rankings, player and team pages, wicket alerts, encrypted backup |
| 24 Dec 2026 | Spoken summaries, graphs, Test matches, admin panel, live checks, commentary for every ball, these documents |
| 25 Dec 2026 | Full audit of the front end, back end, security and database, and the fixes for what it found |

**What AI got wrong, and how it was caught**

- Its slow match speed sent a ball every 5 seconds, against the 3-second rule. Found by timing the match against the brief.
- A phone that lost signal kept showing "LIVE" with a frozen score. Found by freezing a connection on purpose.
- A check command it wrote printed "PASS" after a failed sign-in. Found by running it, then corrected.
- Its first commentary plan ran out of free AI requests. Found on the live admin page. One request now covers a whole match, not six balls.
- It let the innings summary ask the AI even when nobody was watching, which used up a day's allowance overnight. Found in the audit by counting requests.
- Its sign-in with a code or Google trusted an email that a stranger could have registered first. Found in the audit, before those sign-ins were switched on.
- Its history table grew for ever, and an update could lose the last minutes. Found in the second audit. The size is now limited, and servers hand over to each other.

**Inside the app**

| Job | Model |
|---|---|
| Commentary, Ask, summaries, recaps | Gemini `gemini-flash-lite-latest`, then Groq `gpt-oss-20b`, then their spares `gemini-3.1-flash-lite` and `gpt-oss-120b` |
| Checking chat | Groq `gpt-oss-safeguard-20b`, after the app's own word filter |
| Stand-in commentary, when no model can answer | Claude, written ahead of time in `src/lines.js` |
| Spoken summaries | Sarvam |

## Where things are

| | |
|---|---|
| `src/game.js`, `src/simulator.js` | The rules, the schedule and the live match |
| `src/store.js`, `src/backup.js`, `src/backup-pack.js`, `src/privacy.js` | The database, its encrypted copy, and encrypted emails and phones |
| `src/hub.js` | Live connections and replay |
| `src/ai.js`, `src/llm.js`, `src/commentator.js`, `src/lines.js` | AI, its checks, and commentary for every ball |
| `src/app.js`, `src/auth.js`, `src/content.js` | Routes, sign-in, and what the admin changed |
| `src/realmatch.js`, `public/real.js`, `data/` | The real match: its record, the lines made from it, and the playback |
| `src/recap.js`, `src/voice.js`, `src/story.js`, `src/news.js` | Spoken summaries, written recaps and news |
| `public/` | The app, the service worker and the admin page |
| `tests/`, `scripts/` | Tests, the contract check and the load test |

## Alerts while the app is closed

The bell on a match subscribes the browser to web push. Wickets (and match starts, if switched on in settings) arrive with Krikbuzz closed, silently, at most once every two minutes per browser. The words are encrypted for that one browser, and "Only what I follow" is respected. No key setup is needed: the signing key is created on first run and kept in the database, and browsers re-subscribe on their next visit if the database is reset. Only the addresses of the four browser push services are accepted. On iPhone, the app has to be added to the home screen first.
