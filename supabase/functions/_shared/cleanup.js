// Photo cleanup, called by the database's scheduled job (pg_net) with a shared
// secret header. Removes photos from faded/deleted letters and photos left in
// abandoned drafts.

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Compare secrets without leaking how much matched through timing. */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/**
 * deps: {
 *   cronSecret,
 *   listPaths(): Promise<string[]>,          // public.photos_to_clean()
 *   removePaths(paths): Promise<void>,       // storage remove (service role)
 *   markCleaned(paths): Promise<void>,       // public.photos_cleaned()
 * }
 */
export async function handleCleanup(req, deps) {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!deps.cronSecret) return json(503, { error: 'not_configured' });
  if (!safeEqual(req.headers.get('x-cron-secret') || '', deps.cronSecret)) return json(401, { error: 'unauthorized' });

  const paths = (await deps.listPaths()).filter((p) => typeof p === 'string' && p.length > 0);
  if (!paths.length) return json(200, { removed: 0 });

  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    await deps.removePaths(batch); // removing a file that is already gone is fine
    await deps.markCleaned(batch);
    removed += batch.length;
  }
  return json(200, { removed });
}
