# Your checklist

Everything here needs you: an account, a key or a decision. In Render, open the Krikbuzz service, then **Environment**. Never paste a key or a `rediss://` address in a chat.

## 1. Storage

- [x] **Redis backup added** (Upstash, `BACKUP_REDIS_URL` in Render). An encrypted copy of the whole database is saved there and brought back after a restart.
- [x] **Keep a private copy of `DATA_KEY`** from Render, for example in a password manager. The backup cannot be opened without it. Never change it.

## 2. Server

- [x] **Sign in at `/admin` on the live site** with the `ADMIN_PASSWORD` you set in Render.
- [ ] **Decide about the server plan.** The free plan goes to sleep when nobody visits, so the first visitor waits while it wakes up and the live match stops meanwhile. A paid plan stays awake.

## 3. Keys

- [x] **Voice:** `SARVAM_API_KEY`. Until then the live voice summary uses the phone's own voice. To check: `/admin`, App, System, "Voice (Sarvam)" says On.
- [ ] **Sign in with Google:** `GOOGLE_CLIENT_ID`.
- [ ] **Email codes:** `RESEND_API_KEY` and `MAIL_FROM`.
- [ ] **Phone codes:** `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM`.

Each sign-in button appears on the live site only when its keys are there. Email and password work without any.

## 4. Decide and try

- [ ] After the next update, see that the member "Contract check" is still there (`/admin`, Fans, Members), then remove it. Its test chat message is already gone.
- [x] The whole contract passed on the live site on 24 December 2026, including `simulate` with the admin login.
- [x] Try the app on a real phone: alerts, voice and adding it to the home screen.
- [x] Ask someone who speaks Hindi, Telugu, Tamil or Kannada to listen to the voice summaries.
- [ ] Read the Terms and the Privacy Policy, and have them checked before real customers use the app.
- [ ] Tell me when the project is 100% finished, and I will write the final README. The one there now is a first version.

## 5. Before you submit

- [x] The repository is public, and no key or password was ever saved in it.
- [x] The live link works in a private window.
- [x] README has set-up, test logins, feature status and the AI usage log. ARCHITECTURE.md has the diagrams, data model and trade-offs.
- [x] The required endpoints are named exactly as in the brief.
- [ ] **Commits across 5 days.** There are commits on 21, 22, 23 and 24 December. One more real commit on 25 December makes five.
- [ ] **Send the admin email and password privately** with the submission. Do not put the password in the repository. Change it in Render afterwards.
