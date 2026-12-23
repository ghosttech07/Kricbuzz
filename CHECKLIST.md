# Your checklist

Everything here needs you: an account, a key or a decision. In Render, open the Krikbuzz service, then **Environment**. Never paste a key or a `rediss://` address in a chat.

## 1. Storage: do this first

The live site keeps its database on Render's own disk, and the free plan empties that disk at every restart and every update. Until this is done, accounts, photos, predictions, chat **and everything you change in the admin panel** can be lost.

- [ ] **Add the Redis backup.** The app then saves an encrypted copy of the whole database there and brings it back after a restart. You do not need a separate database.
  1. Create a free Redis database at Upstash (upstash.com). Do not use Render's free Key Value: it loses everything when it restarts.
  2. Copy the address that starts with `rediss://` (not the one that starts with `https://`).
  3. In Render, add it as `BACKUP_REDIS_URL` and save.
  4. To check: `/admin`, App, System, "Backup (Redis)" says On.
- [ ] **Check that `DATA_KEY` is there** in the same list. It locks the emails and phone numbers, and the backup needs it. Never change it once people have signed up.
- [ ] Afterwards, tell me. I will check that an account survives a restart.

## 2. Server

- [ ] **Sign in at `/admin` on the live site** with the `ADMIN_PASSWORD` you set in Render.
- [ ] **Decide about the server plan.** The free plan goes to sleep when nobody visits, so the first visitor waits while it wakes up and the live match stops meanwhile. A paid plan stays awake.

## 3. Keys

- [ ] **Voice:** `SARVAM_API_KEY`. Until then the live voice summary uses the phone's own voice. To check: `/admin`, App, System, "Voice (Sarvam)" says On.
- [ ] **Sign in with Google:** `GOOGLE_CLIENT_ID`.
- [ ] **Email codes:** `RESEND_API_KEY` and `MAIL_FROM`.
- [ ] **Phone codes:** `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM`.

Each sign-in button appears on the live site only when its keys are there. Email and password work without any.

## 4. Decide and try

- [ ] **The Bowl 1 / 6 / 30 buttons on the admin Home page:** keep them or remove them? The assignment asks for an admin-only way to push the match on, so that part of the server stays either way.
- [ ] Try the app on a real phone: alerts, voice and adding it to the home screen.
- [ ] Ask someone who speaks Hindi, Telugu, Tamil or Kannada to listen to the voice summaries.
- [ ] Read the Terms and the Privacy Policy, and have them checked before real customers use the app.
- [ ] Tell me when the project is 100% finished, and I will write the final README. The one there now is a first version.
