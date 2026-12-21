import test from 'node:test';
import assert from 'node:assert/strict';
import { sendersFromEnv, googleVerifier } from '../src/senders.js';

const fakeFetch = (reply, calls = []) => async (url, init) => { calls.push({ url, init }); return { ok: reply.ok ?? true, status: reply.status ?? 200, json: async () => reply.body }; };

test('no keys means no senders', () => { assert.deepEqual(sendersFromEnv({}), { email: null, sms: null }); });
test('email sender posts the code to the mail provider with the key in a header, not the URL', async () => {
  const calls = []; const { email } = sendersFromEnv({ RESEND_API_KEY: 'rk', MAIL_FROM: 'Krikbuzz <no-reply@example.com>' }, fakeFetch({}, calls));
  await email({ to: 'a@b.co', code: '123456' });
  assert.equal(calls[0].url, 'https://api.resend.com/emails'); assert.ok(!calls[0].url.includes('rk'));
  assert.equal(calls[0].init.headers.authorization, 'Bearer rk'); assert.match(calls[0].init.body, /123456/);
});
test('sms sender uses basic auth and form fields', async () => {
  const calls = []; const { sms } = sendersFromEnv({ TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM: '+15550001111' }, fakeFetch({}, calls));
  await sms({ to: '+919876543210', code: '654321' });
  assert.match(calls[0].url, /Accounts\/AC1\/Messages\.json$/); assert.match(calls[0].init.headers.authorization, /^Basic /);
  assert.equal(calls[0].init.body.get('To'), '+919876543210'); assert.match(calls[0].init.body.get('Body'), /654321/);
});
test('a provider failure surfaces without echoing the address or code', async () => {
  const { email } = sendersFromEnv({ RESEND_API_KEY: 'rk', MAIL_FROM: 'x@y.z' }, fakeFetch({ ok: false, status: 422 }));
  await assert.rejects(email({ to: 'private@person.com', code: '111111' }), (e) => /422/.test(e.message) && !/private@person|111111/.test(e.message));
});
test('google tokens must be for this app, from google, and unexpired', async () => {
  const ok = { aud: 'cid', iss: 'https://accounts.google.com', exp: String(Math.floor(Date.now() / 1000) + 600), email: 'A@B.com', email_verified: 'true', name: 'A' };
  assert.deepEqual(await googleVerifier('cid', fakeFetch({ body: ok }))('t'), { email: 'a@b.com', emailVerified: true, name: 'A' });
  await assert.rejects(googleVerifier('other', fakeFetch({ body: ok }))('t'), /different app/);
  await assert.rejects(googleVerifier('cid', fakeFetch({ body: { ...ok, iss: 'evil.com' } }))('t'), /issuer/);
  await assert.rejects(googleVerifier('cid', fakeFetch({ body: { ...ok, exp: '1' } }))('t'), /expired/);
  await assert.rejects(googleVerifier('cid', fakeFetch({ ok: false, status: 400 }))('t'), /rejected/);
});
