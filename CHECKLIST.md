# Your checklist

## You asked me to remind you

- [ ] **Add the backup address (Redis) in Render.** Without it, a restart of the live site can wipe accounts, photos, predictions and chat.
  1. Create a free Redis database at Upstash (upstash.com). Do not use Render's free Key Value: it loses everything when it restarts.
  2. On its page, copy the connection URL that starts with `rediss://` (not the one that starts with `https://`).
  3. In Render, open the Krikbuzz service, then Environment, and add it as `BACKUP_REDIS_URL`. Save.
  4. Never paste it in a chat: it contains the password.
  5. To check: open `/admin`, sign in, Overview, "Backup (Redis)" says On.
- [ ] **Add the Sarvam key in Render** as `SARVAM_API_KEY`, in the same Environment page. Until then the live voice summary uses the phone's own voice.
  - To check: open `/admin`, sign in, Overview, "Voice (Sarvam)" says On.

## Also waiting for you

- [ ] Sign-in with Google, email codes and phone codes: each needs its own keys in Render before it appears on the live site (`GOOGLE_CLIENT_ID`; `RESEND_API_KEY` and `MAIL_FROM`; the three `TWILIO_` keys).
- [ ] Try the app on a real phone: alerts, voice and adding it to the home screen.
- [ ] Ask someone who speaks Hindi, Telugu, Tamil or Kannada to listen to the voice summaries.
- [ ] Sign in at `/admin` on the live site with the `ADMIN_PASSWORD` you set in Render.
- [ ] Tell me when the project is 100% finished, and I will write the final README. The one there now is a first version.
- [ ] Read the Terms and the Privacy Policy, and have them checked before real customers use the app.
