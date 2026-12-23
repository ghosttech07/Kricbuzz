const WAIT = 10_000; // a provider that does not answer must not keep a person waiting for ever
/** Real delivery of one-time codes, and checking of Google sign-in tokens. Nothing here runs unless its keys are set. */
export function sendersFromEnv(env = process.env, fetchImpl = fetch) {
  const email = env.RESEND_API_KEY && env.MAIL_FROM ? async ({ to, code }) => {
    const r = await fetchImpl('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(WAIT), headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: 'Your Krikbuzz sign-in code', text: `Your Krikbuzz sign-in code is ${code}. It expires in 5 minutes. If you did not ask for it, you can ignore this message.` }) });
    if (!r.ok) throw new Error(`mail provider answered ${r.status}`);
  } : null;
  const sms = env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM ? async ({ to, code }) => {
    const r = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(env.TWILIO_ACCOUNT_SID)}/Messages.json`, { method: 'POST', signal: AbortSignal.timeout(WAIT),
      headers: { authorization: `Basic ${Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: env.TWILIO_FROM, Body: `Your Krikbuzz code is ${code}. It expires in 5 minutes.` }) });
    if (!r.ok) throw new Error(`sms provider answered ${r.status}`);
  } : null;
  return { email, sms };
}

/** Google's own endpoint checks the signature; we check the token was issued for this app and is still valid. */
export const googleVerifier = (clientId, fetchImpl = fetch) => async (credential) => {
  const r = await fetchImpl(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, { signal: AbortSignal.timeout(WAIT) });
  if (!r.ok) throw new Error('google rejected the token');
  const t = await r.json();
  if (t.aud !== clientId) throw new Error('token was issued for a different app');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(t.iss)) throw new Error('wrong issuer');
  if (!(Number(t.exp) * 1000 > Date.now())) throw new Error('token expired');
  return { email: String(t.email ?? '').toLowerCase(), emailVerified: t.email_verified === true || t.email_verified === 'true', name: t.name };
};
