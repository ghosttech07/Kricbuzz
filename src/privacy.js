import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

/**
 * Personal data protection.
 *  seal/open  AES-256-GCM with a random nonce per value. Used for email and phone, so the database never holds them readable.
 *  blind      keyed HMAC-SHA-256 of a value. Lets us look an account up by email or phone without storing either one.
 * Both keys are derived from one secret (DATA_KEY), and the two derivations are independent.
 */
export function makePrivacy(secret) {
  if (!secret) throw new Error('A data key is required');
  const derive = (label) => Buffer.from(hkdfSync('sha256', String(secret), 'krikbuzz-live', label, 32));
  const encKey = derive('encrypt'), indexKey = derive('index');
  const b64 = (b) => Buffer.from(b).toString('base64url');
  return {
    seal(text) {
      const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', encKey, iv), ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
      return `v1.${b64(iv)}.${b64(c.getAuthTag())}.${b64(ct)}`;
    },
    open(sealed) {
      const [v, iv, tag, ct] = String(sealed).split('.'); if (v !== 'v1' || !iv || !tag || ct === undefined) throw new Error('unreadable value');
      const d = createDecipheriv('aes-256-gcm', encKey, Buffer.from(iv, 'base64url')); d.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
    },
    blind: (value) => createHmac('sha256', indexKey).update(String(value)).digest('hex'),
    maskEmail(email) { const [l = '', d = ''] = String(email).split('@'); return `${l.slice(0, 1)}***@${d}`; },
    maskPhone(phone) { const p = String(phone); return p.length <= 6 ? '••••' : `${p.slice(0, 3)}${'•'.repeat(p.length - 5)}${p.slice(-2)}`; },
  };
}
