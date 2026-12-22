import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';

const open = (dbPath, adminPassword) => createApp({ dbPath, autosim: false, secret: 's', adminPassword });
async function login(ctx, password) {
  await ctx.listen(0);
  const r = await fetch(`http://127.0.0.1:${ctx.server.address().port}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@krikbuzz.live', password }) });
  return r.status;
}

test('a new ADMIN_PASSWORD replaces the old one on the existing admin account at startup', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-admin-')), db = join(dir, 'db.sqlite'), keep = process.env.ADMIN_PASSWORD;
  let ctx;
  const restart = async (password) => { await ctx?.close(); ctx = await open(db, password); };
  try {
    delete process.env.ADMIN_PASSWORD;
    await restart('First-Admin-Pass-1');
    await restart('Second-Admin-Pass-2');
    assert.equal(await login(ctx, 'Second-Admin-Pass-2'), 200);
    await restart('Second-Admin-Pass-2');
    assert.equal(await login(ctx, 'First-Admin-Pass-1'), 401);
    await restart(undefined);
    assert.equal(await login(ctx, 'Second-Admin-Pass-2'), 200, 'with no password configured, the stored one is left alone');
  } finally {
    await ctx?.close();
    if (keep !== undefined) process.env.ADMIN_PASSWORD = keep;
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});
