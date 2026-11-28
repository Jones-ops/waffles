// Account deletion. The caller proves who they are with their own access
// token; the function deletes exactly that user. Database cascades then:
//   - remove their profile, drafts, marks and memberships
//   - close each correspondence (the other person keeps the letters,
//     shown as from "your former correspondent")
//   - delete correspondences nobody is left in
// Unreferenced photos are swept up by cleanup-photos.

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** deps: { getUserId(accessToken) → id | null, deleteUser(id) } */
export async function handleDeleteAccount(req, deps) {
  if (req.method !== 'POST') return json(405, { error: { message: 'Use POST.', code: 'method' } });

  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return json(401, { error: { message: 'Please sign in again.', code: 'unauthorized' } });

  let body = {};
  try {
    body = await req.json();
  } catch {
    // handled below
  }
  if (body?.confirm !== 'DELETE') {
    return json(400, { error: { message: 'Confirmation missing.', code: 'confirm_required' } });
  }

  const userId = await deps.getUserId(token);
  if (!userId) return json(401, { error: { message: 'Please sign in again.', code: 'unauthorized' } });

  await deps.deleteUser(userId);
  return json(200, { deleted: true });
}
