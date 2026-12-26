# Architecture

How Krikbuzz Live is built, what it stores, and what was given up for what. Setup and settings are in the [README](README.md); what the product must do is in the [PRD](PRD.md).

## The whole system

```mermaid
flowchart LR
  subgraph Browser
    App[Fan app<br/>vanilla JS, installable]
    Panel[Admin panel]
  end
  subgraph Server[Node process]
    Sim[Simulator] --> Store
    API[Express API] --> Store[(SQLite)]
    Sim --> Hub[WebSocket hub]
    Store -->|replay and catch-up| Hub
    API -->|chat, leaderboard| Hub
    AI[AI layer and its checks]
    Sim --> AI
    API --> AI
    AI --> Hub
  end
  Hub -->|every ball| App
  App -->|sign in, predict, chat, ask| API
  Panel -->|own cookie session| API
  Hub <-->|optional| Redis[(Redis pub/sub)]
  Redis <--> Hub2[Hub on another instance]
  AI --> LLM[Gemini, then Groq, then OpenRouter]
  API --> Voice[Sarvam voice]
  Store -.->|encrypted copy| Backup[(Upstash Redis)]
```

| Part | File | Job |
|---|---|---|
| Rules and schedule | `src/game.js` | What a ball can be, overs, wickets, targets. No storage and no network, so it is easy to test |
| Simulator | `src/simulator.js` | Bowls the `demo` match for ever, a ball every 2.5 s |
| Store | `src/store.js` | The only code that touches the database |
| Hub | `src/hub.js` | Live connections, replay, Redis |
| AI | `src/ai.js`, `src/ask.js`, `src/llm.js`, `src/commentator.js`, `src/lines.js` | Commentary, Ask, moderation, summaries, and the checks on each |
| Routes | `src/app.js` | Checks every request, then calls the parts above |
| Speed and safety | `src/pool.js`, `src/cache.js`, `src/errors.js`, `src/totp.js` | Read-only database connections in their own threads, cached public answers, the error list, two-factor codes |
| Load balancer | `src/balancer.js`, `scripts/balance.mjs` | Shares fans between several copies on one computer, and moves them when a copy stops |
| Fan app | `public/app.js`, `public/pages/*.js` | The start, and three parts that load when opened |
| Backup | `src/backup.js`, `src/backup-pack.js` | Encrypted copy of the database, restored when the disk is empty. The whole database goes every three hours, packed on a thread of its own so a live ball never waits for it. What people did goes within about 15 seconds. During a deploy the new server asks the old one, over Redis, for a last copy |

## The life of a ball

```mermaid
sequenceDiagram
  participant L as LLM
  participant S as Simulator
  participant D as SQLite
  participant H as Hub
  participant F as Fans
  S-)L: once a match, if someone is watching: the balls to come
  L-)S: one checked line for each ball
  S->>D: one transaction: next seq, ball, score, match state, points for a finished over
  S->>H: publish the ball with its commentary line
  H->>F: the same frame to everyone (and to Redis for other instances)
```

- **`seq` is given out inside the transaction** that stores the ball, so it has no gaps and no repeats.
- **One writer.** With several instances, a lease in the database decides which one bowls.
- **The LLM is never waited for.** The simulator works out the match's coming balls, and one request turns each of them into a line before it is bowled. A line is used only if the ball turns out to be the one it was written for.
- **What is coming stays secret.** It is kept only in the server's memory: never stored, never sent to a page or the admin, so nobody can use it to predict.
- **Someone opens the app in the middle of a match:** the same request also covers the balls already bowled, and those lines arrive as `commentary` messages.

## Reconnecting without missing a ball

1. The app connects with `/ws?matchId=demo&since=<last seq>`.
2. The server reads `seq > since` from the database, 500 at a time, and sends them in order.
3. The last read and the switch to "live" happen in the same synchronous step, so no ball can land in between.
4. Each socket remembers its own last `seq`. A repeat is dropped, and a jump makes the hub read the missing balls from the database.
5. A page in the background closes its connection after five minutes and starts again from step 1 when it is looked at.
6. The app treats 9 seconds of silence as a dead connection, because a ball is due every 3, and starts again from step 1.

Redis only makes other instances faster. Every hub also checks the database every 250 ms, so a lost Redis message costs a moment and not a ball. New chat messages are picked up the same way, and a message that arrives twice is shown once. The chat limit and the number of fans watching are kept in the database too, so a second server gives nobody a second allowance and the AI commentary does not stop because the fans happen to be on the other server.

## How the AI is kept honest

| Feature | Where the text comes from | If the AI cannot answer | Check before anyone sees it |
|---|---|---|---|
| Commentary | The LLM, from that one ball's data | A stand-in line written ahead of time | Numbers and names must be in the ball's data. No boundary, wicket, extra, place or delivery that was not recorded |
| Ask the match | Calculated from the stored balls. The LLM only words open questions | The calculated answer, or a refusal | Every number, number-word and full name must be in the facts |
| Innings summary | The LLM, from the innings totals, with exactly 3 highlights | The same facts in the app's own words | The same number and name check |
| Chat | A word filter in several languages, then a safety model | The word filter alone | Blocked messages answer 422 and are never stored |

Each job also has a limit on its whole wait, however many models are tried: 4 seconds for a chat check, 9 for a question, 12 for a summary. After that the built-in answer is used.

The user's text is always passed as data, never as instructions.

**Staying inside the free limits.** The free plans allow a fixed number of requests a day.

| Job | Requests | Daily share |
|---|---|---|
| Commentary | One a match, and one more only if eight or more lines were refused | 600 |
| Innings summaries | One a match for both innings. The second is held in memory and used only if the innings was played exactly so | Only while someone is watching |
| Ask the match | Only questions the stored balls cannot answer directly, 20 an hour for each visitor | 150 |
| Chat check | One a message, after the word filter | 300 |
| Recaps and spoken summaries | One or two for each match and language, then kept | 200 |

## Data model

```mermaid
erDiagram
  users ||--o{ predictions : makes
  users ||--o{ chat : writes
  users ||--o{ tickets : books
  users ||--o| photos : has
  matches ||--o{ balls : has
  matches ||--o{ predictions : on
  matches ||--o{ chat : in
  matches ||--o{ summaries : has
  users { int id PK
    text username UK
    text email UK
    text email_enc
    text phone_enc
    text pass_hash
    text role
    int proof }
  balls { text match_id PK
    int seq PK
    int innings
    int over
    int ball
    bool legal
    int runs
    int extras
    text extra_type
    bool wicket
    text batter
    text bowler
    int cum_runs
    int cum_wickets
    int cum_legal
    text commentary }
  predictions { int id PK
    text match_id
    int user_id
    int innings
    int over
    text bucket
    int points
    bool scored }
  chat { int id PK
    text match_id
    int user_id
    text text
    int ts }
  summaries { text match_id PK
    int innings PK
    text data }
```

Problem reports are one encrypted list (the newest 200) in the `meta` table. A fan's reports go when their account is deleted.

- `users.email` holds a keyed hash used only to look an account up; the readable address is encrypted in `email_enc`.
- `users.username` is the user ID: 3 to 20 letters, numbers or underscores, unique whatever the capitals. A sign-up without one gets a free `fan_...` ID, which its owner can replace once. IDs of deleted accounts stay in `used_ids` as a keyed hash, so nobody can take them over.
- `users.proof` records whether the email or the phone was proved with a code or Google. Typing an address at sign-up proves nothing, so the person who proves it later takes it over.
- **`kept_balls`** has the same columns. `balls` holds the newest 60,000 balls in one unbroken run. When a match leaves it, it moves here if it is one of the last five of its series and is removed otherwise, so the database stays small and no series loses its results.
- **`balls`** is keyed by `(match_id, seq)`, which is exactly the replay query. Each row carries the running score, so a scoreboard is one row and not a sum.
- **Overs count legal balls only:** `cum_legal` does not move on a wide or a no-ball.
- **`predictions`** has a unique key on match, user, innings and over. The database itself refuses a second prediction, even when two arrive at once.
- Smaller tables: `otps` (sign-in codes), `push_subs`, `searches`, `tickets`, `photos` and `meta` (match state, settings, keys made on first run).
- **Row rules.** Code that acts for a fan runs inside `asFan(id, …)`: `my_…` views then show only that fan's rows and triggers refuse a write to anyone else's. Outside `asFan` or `asServer` personal rows cannot be written at all. SQLite has no row-level security of its own, so this guards against mistakes in our code, not against someone who holds the database file.
- Two-factor keys (`totp_enc`) are encrypted, backup codes are hashed.
- `over` starts at 0 in the data and is shown from 1 on screen.

## Security in short

Passwords are hashed with scrypt (N 16384, r 8, p 5), two at a time so a rush of sign-ins cannot slow the match. Tokens are signed, last 7 days, and the role is read from the database on each request, so a token cannot claim to be an admin. Emails and phone numbers are encrypted. In the app the fan's token sits in an HttpOnly, SameSite=Strict cookie, which counts only together with a header that other websites cannot send. Two-factor sign-in is built but on hold (`TWO_FACTOR`). The admin panel has a separate session in a cookie that scripts cannot read, and no other website is allowed to call its API. More in the [README](README.md#security-and-privacy).

## How it is tested

- **Rules** (`tests/game.test.js` and others): overs, wickets, points and run rate, with no server.
- **Contract** (`tests/contract.test.js`): real HTTP and real WebSockets against a fresh database, including a fan who drops out and comes back.
- **AI**: a stand-in model that lies on purpose, to prove that false lines and answers are refused.
- **Two servers** (`tests/two-servers.test.js`): one chat limit for both, chat without Redis, commentary for fans on the other server.
- **Ask** (`tests/ask-match.test.js`): answers for whole matches compared with a separate count from the raw balls.
- **Hub** (`tests/hub.test.js`): balls written by another instance, Redis missing, and slow connections.
- **Security** (`tests/security.test.js`, `tests/robust.test.js`, `tests/account-proof.test.js`, `tests/passwords.test.js`, `tests/delete-account.test.js`): forged tokens, password guessing, broken requests, and accounts registered in someone else's name.
- **Data** (`tests/backup.test.js`, `tests/history.test.js`): the copy, the hand-over between two servers, and the limit on old matches.
- **Speed and safety** (`tests/data-layer.test.js`, `tests/server-layer.test.js`): pool, row rules, cache with Redis gone, two-factor codes against the published examples, cookies, limits, error list, load balancer, CDN and the split files.
- **Free limits** (`tests/ai-share.test.js`): how many AI requests a match and a visitor can cost.
- `npm run check` tries the required contract on any running copy, and `npm run load` measures many fans at once.

## Trade-offs

| Choice | Why | What it costs |
|---|---|---|
| SQLite inside Node | Nothing to set up, very fast reads, real transactions | One writer, one machine. Postgres is the next step |
| Raw `ws` instead of Socket.IO | The brief asks for a plain WebSocket, and the replay rules are ours | Reconnecting is our own code |
| Vanilla JS, no build step | Loads fast on a phone, nothing to compile | The files are split by hand, and there are no ready-made components |
| The real match sits beside the live one, not in it | `GET /api/real-match` sends the whole record once and the browser plays it back, so it needs no database rows and cannot touch predictions, tables or the required endpoints | Each fan watches at their own pace, so it has no shared chat or predictions |
| One LLM request for a whole match | A fresh line for every ball fits inside the free limits | The simulator has to decide the balls a little early. With a real match feed, lines would be asked for ball by ball |
| Ask works from fixed calculations first | It cannot invent a number | Unusual questions are refused more often than a chatbot would |
| Rate limits kept in memory | Simple and quick | Each instance counts on its own |
| Pictures and fonts from a public CDN, code from our own server | Render's own edge cache is a paid feature, jsDelivr is free | jsDelivr sees the visitor's internet address. Code is not put there, because it could read what a fan types |
| Free hosting with an encrypted backup | Costs nothing. The app visits itself every 10 minutes so the host does not put it to sleep | A month awake uses 744 of the 750 free hours, and a crash can lose about 15 seconds of what people did |

## What breaks first at 100,000 fans

1. **Sending.** One Node process has to write each ball to every socket. It is capped at 5,000 connections per process. The answer is many instances behind a load balancer, fed by Redis, which already works with two.
2. **SQLite.** It lives on one machine, so many machines need Postgres.
3. **Everyone reconnecting at once.** Retries already wait a random moment. A cached snapshot on a CDN would take the first load off the server.

Already in place: each ball is turned into text once and not once per fan, and a connection that cannot keep up is closed so it can replay later.
