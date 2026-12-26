# Product requirements: Krikbuzz Live

What the product must do, and how we know it does. How it is built is in [ARCHITECTURE.md](ARCHITECTURE.md); how to run it is in the [README](README.md).

| | |
|---|---|
| **Version** | 2, 25 December 2026 |
| **Status** | Built and live at https://krikbuzz-live-zwq7.onrender.com |
| **V1** | The assignment: M1 to M7, G1, G2 and the bonus |
| **V2** | The product around it: match pages, summaries, series, accounts and the admin panel |

## The problem

When a match is on, very many fans open the same screen at the same second. The score has to reach all of them at once, a fan whose network drops must not miss a ball, and the page should feel alive: commentary, predictions, chat and answers to questions.

## Who it is for

- **Fan:** watches, predicts, chats and asks. Can watch without an account; needs one to predict and chat.
- **Admin:** runs the live match and looks after matches, series, players, news, chat, members and what the app shows.

## What success looks like

| Goal | Measure |
|---|---|
| Live for everyone | 50 connected fans each get every ball within 1 second |
| Nothing missed | A fan who reconnects gets exactly the missed balls, in order, then live ones |
| Fair game | One prediction per fan per over, even when two arrive at the same moment |
| Honest AI | No number or name in AI text that is not in the match data |
| Usable by anyone | Works from 320 px wide, by keyboard and with a screen reader |

## The assignment

### Mandatory

| ID | Requirement | Accepted when | Tested in |
|---|---|---|---|
| **M1** | Sign up and log in; fan and admin roles enforced on the server | Sign-up only ever makes a fan. The role is read from the database on each request. `simulate` answers 401 signed out and 403 for a fan | `contract`, `security`, `account-proof` |
| **M2** | Every delivery stored with a sequence number; correct scoreboard | Runs, wickets, overs and run rate are right after every ball. Wides and no-balls do not count towards the over | `game`, `contract` |
| **M3** | Every ball to every fan within 1 second; missed balls replayed on reconnect | The app sends its last `seq` and gets each missed ball once, in order, before live ones. A connection that dies silently is noticed within about 10 seconds | `contract`, `hub`, `layout` |
| **M4** | Predict the runs in the next over | Locks when the over starts, one per fan per over (409 otherwise). 10 points for the right bucket, 3 for the one next to it. The leaderboard updates live | `contract` |
| **M5** | Live chat for each match | 5 messages in 10 seconds, then 429, counted once for all servers. Abuse answers 422 and is neither stored nor shown | `contract`, `moderation-and-ask`, `chat-words`, `two-servers` |
| **M6a** | One line of AI commentary for every ball | Written from that ball's data only, checked before it is shown, and never delays the ball | `commentary-budget`, `ai`, `ai-lines` |
| **M6b** | Ask the match | Answers from the stored balls of both innings, never invents a number, refuses what the data cannot answer | `ask-match`, `ai`, `moderation-and-ask` |
| **M7** | Product quality | Phone layout; loading, empty and error states; labels, focus and live regions | `layout` |

### Good to have and bonus

| ID | Requirement | Accepted when | Tested in |
|---|---|---|---|
| **G1** | Two instances of the live hub through Redis pub/sub | Fans on both instances get every ball in order, and still do if Redis stops | `hub`, `two-servers` |
| **G2** | AI innings summary | Exactly 3 highlights when an innings ends, each checked against the data | `contract`, `ai`, `ai-share` |
| **Bonus** | Alerts for wickets | They arrive with the app closed, with a sound, at most one every two minutes, and only for followed teams if the fan chose that. A test alert in the settings shows whether they reach the phone | `push`, `bonus` |
| **Bonus** | Works offline | The app opens without a connection and shows both innings of the scorecard as the fan last saw them, with the time. A page that needs the internet says so and opens by itself once it is back | `layout`, `bonus` |
| **Bonus** | Ask by voice | A fan can speak a question where the browser supports it, sees the words as they are heard, and hears the answer | `bonus`, and on a phone by hand |

Test names are files in `tests/`, without `.test.js`.

### Required contract

| Call | Result |
|---|---|
| `GET /api/health` | `{ "status": "ok" }` |
| `POST /api/auth/signup` `{email,password,name}` | `{ "token", "user" }` |
| `POST /api/auth/login` `{email,password}` | `{ "token", "user" }`; the token is sent as `Authorization: Bearer` |
| `GET /api/matches` | `{ "matches": [...] }` |
| `GET /api/matches/:id/balls?since=<seq>` | `{ "balls": [...] }`, every ball after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | Each ball is a JSON message with `"type": "ball"` and an increasing integer `seq` |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | `bucket` is `0-5`, `6-10` or `11+` |
| `GET /api/matches/:id/leaderboard` | `{ "leaderboard": [...] }` |
| `POST /api/matches/:id/chat` `{text}` | The message, 422 if abusive, 429 if too fast |
| `POST /api/matches/:id/ask` `{question}` | `{ "answer": "..." }` |
| `POST /api/matches/:id/simulate` | Admin only |

The match `demo` is always live, with a ball every 2.5 seconds (the rule is at least one every 3), and a new match follows each one. `npm run check` tries every line of this table.

## The product around it

| ID | Requirement |
|---|---|
| **P1** | **Match page.** Live and finished matches have the same sections in the same order: Overview, Summary, Scorecard, Commentary, Statistics, Graphs, Squads, then a points table in a league or head to head in a series. Predict, leaderboard, chat and Ask open from Summary while a match is live |
| **P2** | **Spoken summary** of a finished match in English, Hindi, Telugu, Tamil and Kannada |
| **P3** | **AI match recap** with drawn pictures, checked against the match |
| **P4** | **Graphs:** runs per over, worm and innings progression, plus wagon wheel and pitch map |
| **P5** | **Points tables** for leagues and tournaments only, with earlier seasons |
| **P6** | **Head to head** for a series between two sides |
| **P7** | **Series and Test matches,** men's and women's, by year and month |
| **P8** | **Players, teams and rankings,** with search and a list of those followed. Rankings cover teams, batters, bowlers and all-rounders, men (ODI, T20I, Test) and women (ODI, T20I) |
| **P9** | **Account:** details hidden until the owner taps Show, photo, password, signing out other devices, deleting the account, demo tickets. Its menu also opens fixtures, all series, following, match settings, app theme (light, dark or same as the phone), notification settings, menu languages (English, Hindi, Telugu, Tamil, Kannada), report a problem, terms and privacy |
| **P10** | **Other ways to sign in:** Google, email code and phone code. Each appears only when its keys are set |
| **P11** | **Admin panel** at `/admin` with its own sign-in: matches, series, players, rankings, news, match reports, a notice, the welcome screen, members, chat (remove a message or stop a fan from chatting), predictions, ticket totals, colours, health, security, switches for each part of the app, and the pace of the live match |
| **P12** | **Design:** light, red and white, with a dark theme for those who pick it, with four tabs: Matches, News, Play and Account |
| **P13** | **Two-factor sign-in** with an authenticator app, optional for each fan and for the admin, with backup codes. Built, on hold: shown as "Coming soon", like sign-in with Google, an email code or a phone code |
| **P14** | **Quick and clear:** the start loads only what it needs, chat and predictions show at once, form mistakes are named under each box, pages show grey shapes while loading and slide in |
| **P15** | **Running it:** health checks, an error list without personal details, features shown to some fans first, limits on every endpoint, several copies behind a load balancer |

## Rules that always hold

- **Privacy.** Emails and phone numbers are encrypted, never sent to other people and never shown to the admin. Nothing else personal is asked for.
- **Security.** An email or phone counts as someone's only once they prove it. A fan can delete their account and everything in it. Inputs are checked, SQL is parameterised, user text is never treated as HTML, and each action has a limit. Keys and passwords never enter the repository.
- **Reliability.** Nothing waits for the AI, Redis or the voice service. If one is down, the match goes on.
- **Cost.** It runs on free plans. A watched match costs two or three AI requests, nothing is asked while nobody watches, and visitors have a daily share of their own.
- **User ID.** Every account has one that no other account can have or ever had: 3 to 20 letters, numbers or underscores. `username` is an optional extra field at sign-up, so the contract request still works as written.
- **Data kept.** An encrypted copy of the database is saved outside the server: what people did within about 15 seconds, the whole of it every three hours.
- **Honesty.** Every team sheet, player, result and ticket is simulated, and the app says so. The one exception is a real past match, marked as real, with its source credited on the page.

## Decisions

| Question | Decision |
|---|---|
| What if the free AI limits run out? | Commentary uses stand-in lines written ahead of time, Ask keeps answering from the data, and summaries use the app's own wording |
| Should Ask forecast a winner? | No. It answers from recorded balls only. The match page shows a win chance worked out from the score |
| Can the published admin password open the live site? | No. The app refuses to start in production with it |
| Is two-factor sign-in required? | No. It is on hold, and once open it stays off until someone turns it on, so sign-up and login keep working exactly as the contract says |
| How long is an innings? | 5 overs, so a visitor can see a whole match in about three minutes (`OVERS_PER_INNINGS`) |

## Not in this version

A live feed of real matches (one real past match can be played back), several live matches at once, Postgres, muting a fan, and real ticket payments.
