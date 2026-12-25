// A free host puts an app to sleep after 15 minutes with no visitors. The app visits its own public address every 10 minutes, so nobody has to wait for it to wake.
// A month of this is at most 744 hours, inside the 750 free ones. KEEP_AWAKE=off stops it.
export function keepAwake({ env = process.env, everyMs = 10 * 60_000, fetchImpl = globalThis.fetch } = {}) {
  const site = env.RENDER_EXTERNAL_URL; if (!site?.startsWith('https://') || env.KEEP_AWAKE === 'off') return () => {};
  const visit = async () => { try { const r = await fetchImpl(`${site}/api/health`, { signal: AbortSignal.timeout(20_000) }); await r.body?.cancel(); } catch (e) { console.warn('[awake] a visit failed:', e.message); } };
  const timer = setInterval(visit, everyMs); timer.unref(); return () => clearInterval(timer);
}
