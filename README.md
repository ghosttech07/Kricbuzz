<div align="center">

<img src="public/logo.webp" alt="Krikbuzz: live cricket scores" width="260">

# Krikbuzz Live

**Follow a cricket match ball by ball, ask it anything, and get answers the scorebook can prove.**

[Open the live app](https://krikbuzz-live-zwq7.onrender.com) · [Try it in two minutes](#try-it-in-two-minutes) · [Why it stands out](#why-it-stands-out) · [Run it yourself](#quick-start) · [What comes next](#limits-and-what-comes-next) · [Requirements](PRD.md) · [Architecture](ARCHITECTURE.md)

![Node 24+](https://img.shields.io/badge/Node-24%2B-11713f) ![No build step](https://img.shields.io/badge/build_step-none-d3122e) ![WebSocket](https://img.shields.io/badge/realtime-WebSocket-151a2d) ![PWA](https://img.shields.io/badge/PWA-installable-151a2d) ![448 tests](https://img.shields.io/badge/tests-448_passing-11713f)

</div>

<p align="center">
  <img src="docs/welcome.webp" width="24%" alt="Opening screen with the Krikbuzz logo over a stadium at sunset">
  <img src="docs/home.webp" width="24%" alt="Matches page with a live score, series and Test matches">
  <img src="docs/live.webp" width="24%" alt="Live match with the scorecard">
  <img src="docs/recap.webp" width="24%" alt="AI match recap with pictures from the match">
</p>

## What is it?

Krikbuzz Live is a website you can use like an app. It does four things:

1. **Shows a live match.** A new ball arrives every 2.5 seconds, and every open phone sees it at once.
2. **Explains it with AI.** An AI writes a line for each ball, sums up each innings, and answers your questions about the match.
3. **Lets fans join in.** Guess the runs in the next over, win points, climb the leaderboard, and talk in a live chat.
4. **Gives you the rest of cricket.** Series, points tables, Test matches, rankings, player and team pages, news, graphs and tickets.

> **Is it real cricket?** The matches, players, rankings, news and tickets are made up, so there is always something live to try. One match is real and marked as real: the 2024 T20 World Cup final, India v South Africa, which you can play back ball by ball.

## Why it stands out

| | What you get | How it is done |
|---|---|---|
| **An AI that does not make up scores** | Ask "Who is the top scorer?" and you get the real figure. Ask about someone who is not playing and it says it cannot answer. | The answer is calculated from the stored balls first. AI wording is shown only if every number and full name in it is in the match data. |
| **You never miss a ball** | Lose your signal in a lift, come back, and every ball you missed arrives in order. | Each ball has a number. Your phone tells the server the last one it saw, and gets the rest. |
| **An AI line for every ball, for free** | Commentary arrives together with the ball, not seconds later. | One AI request writes the lines for a whole match. If the AI is away, a ready-made line is used, so nothing goes blank. |
| **Speaks five languages** | Match summaries are read aloud in English, Hindi, Telugu, Tamil and Kannada. The menus come in all five too. | You choose under Account, Languages. |
| **Works like a phone app** | Add it to your home screen, read the scorecard with no internet, and get wicket alerts while it is closed. | It is a PWA: no app store needed. |
| **Private by design** | Your email and phone number are never shown to anyone else, not even on the admin panel. | They are encrypted in the database. You can delete your account and everything in it. |

## Try it in two minutes

1. [Open the live app](https://krikbuzz-live-zwq7.onrender.com), tap **Continue**, then tap the live match and watch the score move.
2. In the match's **Summary**, open **Ask** and try "Who is the top scorer?". Then try "How many runs did Virat Kohli score?". He is not in this match, so it refuses instead of guessing.
3. Sign up with any email (no code is sent), then guess the next over and say something in the chat.
4. Turn your internet off. The scorecard stays, with the time of the last score, and pages that need the internet say so. Turn it on again: they open by themselves and every missed ball arrives.
5. Open **Account** for rankings, dark mode and languages. Under **Notification Settings**, **Send a test alert** shows whether wicket alerts reach your phone.

To check every required endpoint of the brief: `npm run check -- https://krikbuzz-live-zwq7.onrender.com`

## Everything inside

<p align="center">
  <img src="docs/rankings-teams.webp" width="24%" alt="Men's ODI team rankings with flags, matches, points and rating">
  <img src="docs/rankings-players.webp" width="24%" alt="Women's T20I batter rankings with drawn portraits and arrows for places gained or lost">
  <img src="docs/account.webp" width="24%" alt="Account menu with rankings, fixtures, series and app settings">
  <img src="docs/dark.webp" width="24%" alt="The live match in the dark theme">
</p>

| | |
|---|---|
| **Live match** | Score, commentary, scorecard, partnership and win chance, all moving with every ball |
| **Ask the match** | Type or speak. Either innings, one over, one player, the toss or the ground |
| **AI match reports** | A written recap with pictures, and a spoken summary in five languages |
| **Predict** | 10 points for the right range of runs, 3 for being one away. Guesses lock when the over starts |
| **Fan chat** | Live, with a filter that catches abuse in several languages before anyone sees it |
| **Rankings** | Teams, batters, bowlers and all-rounders, men and women, in ODI, T20I and Test (women: ODI and T20I). Made-up figures, not official ones |
| **Graphs** | Runs per over, wagon wheel, pitch map and more |
| **Fixtures and series** | The next 20 matches, series by month, points tables, Test matches |
| **Following** | Pick teams and players. Alerts can be limited to them |
| **Real match** | The 2024 T20 World Cup final at your own pace. Data: [Cricsheet](https://cricsheet.org/), [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1.0/) |
| **Your settings** | Light, dark or same as your phone; text size; sounds; which alerts you get; language |
| **Report a problem** | Goes straight to the admin panel, encrypted in the database |

<p align="center">
  <img src="docs/graphs.webp" width="24%" alt="Runs per over as a bar graph">
  <img src="docs/news.webp" width="24%" alt="News written from the matches">
  <img src="docs/hindi.webp" width="24%" alt="The Account menu in Hindi">
</p>

## The admin panel

<p align="center"><img src="docs/admin.webp" width="92%" alt="Admin home page with the live match, what needs attention and a map of every section"></p>

Open `/admin` and sign in with the admin email and password. It asks every time.

Home shows what is happening, what needs attention, and a map of every section with a search. The sections sit in four areas:

- **Cricket:** live match (pause, speed, bowl by hand), coming matches, series, players, rankings.
- **Content:** news, match reports, a notice for every fan, the welcome screen.
- **Fans:** members, fan chat, predictions, tickets, problem reports. Remove a message, stop someone from chatting, delete an account, cancel the bookings of a match.
- **App:** colours, show and hide, health, error list, security. A part that is switched off closes for everyone at once, on the server too. A part can also be shown to some of the fans first: half, 1 in 5, 1 in 20, or only the members you pick.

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
| Bonus | Wicket alerts, offline app with a no-internet screen, voice questions | Done |
| Extra | Rankings by format, dark theme, menus in five languages, problem reports, a real match, admin panel | Done |
| Extra | Sign in with Google, an email code or a phone code; two-factor sign-in | Built and tested, on hold. The app shows them as "Coming soon" |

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

## Speed and strength

| | What it does here |
|---|---|
| **Code splitting** | The first visit downloads 25 KB of app code (compressed) instead of 59 KB. Account, cricket pages and the match centre load when opened, or quietly once the start is done |
| **CDN** | On Render, team pictures and fonts come from jsDelivr, straight from this repository at the exact version that is running. If it does not answer, our own server does. Scripts and styles never come from there |
| **Database indexes** | The leaderboard, chat, replay and history read through an index instead of the whole table |
| **Connection pool** | Long reads of ball history run on up to two extra read-only database connections in their own threads. Reading 60,000 balls used to hold everything up for 306 ms, now for 17 ms |
| **Row-level security** | SQLite has none built in, so the store does it: a fan's own rows are read through views that only show that fan's rows, and triggers refuse a write to someone else's |
| **Caching** | Public answers (series, rankings, players, news) are kept in memory, and the slow ones in Redis too. Nothing personal is cached, and without Redis everything still works |
| **Load balancer** | `npm run balance` starts several copies with one in front. A fan stays on one copy, and moves when it stops. The free Render plan runs one copy, so there it is not in use |
| **Health checks** | `/api/health` says the server is up. `/api/health/ready` checks the database, live match, Redis, AI and backup |
| **Error tracking** | Faults in the app or on the server are grouped in the admin panel, with emails, phones and tokens removed first |
| **In the app** | A chat message or prediction shows at once and is taken back if refused. Mistakes in a form are named under each box. Grey shapes show what is coming, a slow connection is named after six seconds, and with no internet a page says so and opens by itself later. Pages slide in (not for people who asked for less motion) |

## Security and privacy

- Two-factor sign-in with an authenticator app is built and tested but on hold: the app shows it as "Coming soon" and nobody can set it up until `TWO_FACTOR=on`. The key is encrypted, a code works once, and ten backup codes help if the phone is lost.
- In the app, a fan's session is a cookie that no script can read and no other site can use. The API also still takes the `Authorization: Bearer` token from sign-up and login, as the assignment asks.
- Every endpoint has a limit per address, with stricter ones for signing in, chatting, predicting, asking and reporting.

- Passwords are hashed with scrypt at the strength OWASP advises. Older ones are upgraded at the next sign-in.
- A fan can sign out their other devices, and can delete their account with everything in it. Both are under Account.
- Emails and phone numbers are encrypted in the database and are never sent to other people.
- The admin panel has its own session in a cookie that scripts cannot read. A fan's token, another site or the app's own admin token does not open it, and five wrong tries lock that address out for 15 minutes. Thirty wrong tries from anywhere make every new address wait too, while the places the admin signed in from before still work. The panel signs itself out after 30 minutes without use.
- Sign-up can only ever make a fan. The one admin account comes from the server settings, and email codes and Google cannot sign in to it.
- Signing in with Google or a code proves an email or phone is yours. Someone who only typed it into an account before you loses that password, or that number.
- Pages load no scripts or styles from other companies. On Render, pictures and fonts come from the public jsDelivr network; `CDN=off` serves them from here. The font is Plus Jakarta Sans, open licence. Google's script loads only if Google sign-in is switched on.
- A strict content security policy, limits on how often each action can be used, and no secrets in this repository.
- Not collected: location, contacts, date of birth, address, bank or card details. The app's Privacy Policy lists what is.

## API

| | |
|---|---|
| Accounts | `POST /api/auth/signup` · `POST /api/auth/login` · `GET /api/auth/user-id/:id` (is it free?) · `POST /api/auth/2fa` (the second step: `ticket`, `code`) · `POST /api/auth/logout` |
| Match | `GET /api/health` · `GET /api/health/ready` · `GET /api/matches` · `GET /api/matches/:id` · `GET /api/matches/:id/balls?since=` (or `?match=` for one whole match) · `WS /ws?matchId=&since=` |
| Fans | `POST /api/matches/:id/predictions` · `GET .../predictions/me` · `GET .../leaderboard` · `GET, POST .../chat` · `POST .../ask` · `GET .../summary?innings=` |
| More | `GET /api/rankings` · `POST /api/problems` (5 an hour) |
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
| `TWO_FACTOR` | off | `on` opens two-factor sign-in, for fans and the admin |
| `CDN` | on at Render | `off` serves pictures and fonts from this server |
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

| | Result |
|---|---|
| **Automatic tests** | 448, all passing: unit, contract, security and live connections (`npm test`) |
| **Required contract** | Every line, on the live site on 24 December 2026. The parts that need no account are checked there again after each update |
| **Missed balls** | None. 2,000 connections over two servers with Redis on one computer, every fan dropped for four seconds and moved to the other server: 95% of balls arrived within 30 ms, the slowest in 68 ms |
| **The free live site** | 50 connections for 40 seconds: no missed balls, everyone within 0.1 seconds of each other |
| **Updates** | Two servers hand over without losing a ball or an account. On the live site the longest pause during an update was 14 seconds |
| **Attack checks** | 517 of 517 refused what they should, on a copy of the app |
| **Accessibility** | 40 screens in phone and computer sizes, light and dark, in five languages: axe found no fault |
| **Score arithmetic** | 3,705 balls recounted, none wrong |
| **By people** | Voice questions and the home-screen app on a real phone; the spoken summaries and menu words by people who read the languages |
| **Wicket alerts** | Sent through Google's push service to a real Chrome browser with the app closed: shown, with sound |

## AI usage log

**Building it.** The code, tests and documents were written with Claude Code (Claude Opus 5.6). The project owner chose the features and the design, gave the feedback, tried the app and set up the hosting and keys. Commits made with it carry a `Co-Authored-By: Claude` line.

| Date | What AI helped with |
|---|---|
| 21 Dec 2026 | Spec, simulator, live hub, first tests, first designs, Gemini and Groq, match analysis |
| 22 Dec 2026 | Security pass, encrypted emails and phone numbers, sign-in options, series pages |
| 23 Dec 2026 | Red and white design, account, rankings, player and team pages, wicket alerts, encrypted backup |
| 24 Dec 2026 | Spoken summaries, graphs, Test matches, admin panel, live checks, commentary for every ball, these documents |
| 25 Dec 2026 | Full audit of the front end, back end, security and database, and the fixes for what it found |
| 26 Dec 2026 | Rankings by format, the new Account menu, dark theme, menu translations, problem reports, final audit, speed and security additions, wicket alert repairs, no-internet screen, this README |

**What AI got wrong, and how it was caught**

- Its slow match speed sent a ball every 5 seconds, against the 3-second rule. Found by timing the match against the brief.
- A phone that lost signal kept showing "LIVE" with a frozen score. Found by freezing a connection on purpose.
- A check command it wrote printed "PASS" after a failed sign-in. Found by running it, then corrected.
- Its first commentary plan ran out of free AI requests. Found on the live admin page. One request now covers a whole match, not six balls.
- It let the innings summary ask the AI even when nobody was watching, which used up a day's allowance overnight. Found in the audit by counting requests.
- Its sign-in with a code or Google trusted an email that a stranger could have registered first. Found in the audit, before those sign-ins were switched on.
- Its history table grew for ever, and an update could lose the last minutes. Found in the second audit. The size is now limited, and servers hand over to each other.
- Its wicket alerts were silent, expired after a minute and could be held back by a "match starting" alert, so a phone could seem to get none. Found by the project owner on a real phone, then traced one step at a time.
- Its new women's rankings table ran off the side of a phone, and a Tamil label covered the word LIVE. Found by looking at screenshots of every page in every language.

The Hindi, Telugu, Tamil and Kannada menu words were written by AI and looked over by a reader of the languages. The few lines about test alerts and lost internet came after that.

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
| `src/app.js`, `src/auth.js`, `src/totp.js`, `src/content.js` | Routes, sign-in, two-factor codes, and what the admin changed |
| `src/pool.js`, `src/cache.js`, `src/errors.js`, `src/balancer.js` | Extra database connections, cache, error list, load balancer |
| `src/realmatch.js`, `public/real.js`, `data/` | The real match: its record, the lines made from it, and the playback |
| `src/ranks.js`, `public/flags.js`, `public/lang.js` | Rankings, their flags, and the menus in four more languages |
| `src/recap.js`, `src/voice.js`, `src/story.js`, `src/news.js` | Spoken summaries, written recaps and news |
| `public/` | The app (`app.js` starts it, `pages/` load later), the service worker and the admin page |
| `tests/`, `scripts/` | Tests, the contract check and the load test |

## Alerts while the app is closed

Tap the bell on a match, or turn notifications on under Account, Notification Settings.

- **When:** wickets arrive with Krikbuzz closed, at most one every two minutes. Match starts can be switched on too. "Only what I follow" is respected.
- **Sound:** an alert sounds when the app is closed and is silent while it is on the screen. The demo never stops, so after three hours without opening the app the alerts go on without a sound.
- **Weak signal:** an alert waits up to ten minutes for the phone, and a newer one takes its place.
- **Check it:** **Send a test alert** goes the whole way through the push service and says whether it arrived.
- **iPhone:** add the app to the home screen first and open it from there.

The words are encrypted for that one browser. No key setup is needed: the signing key is made on the first run and kept in the database. If the database is reset, or the push service ends a subscription, the browser makes a new one at its next visit. Only the addresses of the four browser push services are accepted.

## Limits and what comes next

| Today | Next |
|---|---|
| The live match is simulated | Connect a licensed live score feed. The simulator is one file, and everything after it only needs balls with a `seq` |
| One server and SQLite on a free plan | Postgres and several copies behind the load balancer that is already here |
| Free AI models with a daily limit; stand-in lines fill the gaps | A paid model, once there are enough fans to need it |
| Google, email code, phone code and two-factor sign-in are on hold | Add their keys and switch them on |
| Free hosting may restart the app; it comes back with its data in seconds | A paid plan with its own disk |
