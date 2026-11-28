// Spotify helpers shared by the Edge Functions.
// Web-standard APIs only (fetch, Request, Response, URLSearchParams, btoa), so the
// same code runs in Supabase's Deno runtime and in Node for tests.

const ACCOUNTS_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
const TRACK_ID = /^[A-Za-z0-9]{10,40}$/;

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'error';
  }
}

export function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

const basicAuth = (id, secret) => `Basic ${btoa(`${id}:${secret}`)}`;

/** Spotify Web API client using Client Credentials, with the app token cached until shortly before expiry. */
export function createSpotifyClient({ clientId, clientSecret, fetchImpl = fetch, now = () => Date.now() }) {
  let cached = null; // { token, expiresAt }

  async function appToken() {
    if (!clientId || !clientSecret) throw new HttpError(503, 'Spotify isn’t set up on the server yet.', 'not_configured');
    if (cached && cached.expiresAt - 60_000 > now()) return cached.token;
    const res = await fetchImpl(ACCOUNTS_TOKEN_URL, {
      method: 'POST',
      headers: { Authorization: basicAuth(clientId, clientSecret), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
    });
    if (!res.ok) throw new HttpError(502, 'Couldn’t reach Spotify. Please try again.', 'spotify_auth');
    const body = await res.json();
    cached = { token: body.access_token, expiresAt: now() + (body.expires_in || 3600) * 1000 };
    return cached.token;
  }

  async function api(path) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await appToken();
      const res = await fetchImpl(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.status === 401 && attempt === 0) {
        cached = null; // token revoked or expired early: fetch a new one once
        continue;
      }
      if (res.status === 404) throw new HttpError(404, 'That song couldn’t be found.', 'not_found');
      if (res.status === 429) throw new HttpError(503, 'Spotify is busy. Try again in a moment.', 'rate_limited');
      if (!res.ok) throw new HttpError(502, 'Couldn’t reach Spotify. Please try again.', 'spotify_error');
      return res.json();
    }
    throw new HttpError(502, 'Couldn’t reach Spotify. Please try again.', 'spotify_auth');
  }

  return {
    async search(query, offset = 0) {
      const params = new URLSearchParams({ q: query, type: 'track', limit: '10', offset: String(offset) });
      const body = await api(`/search?${params}`);
      const items = (body.tracks?.items || []).filter(Boolean).map(toTrack);
      const total = body.tracks?.total ?? items.length;
      return { tracks: items, nextOffset: offset + items.length < Math.min(total, 100) && items.length > 0 ? offset + items.length : null };
    },
    async track(id) {
      return toTrack(await api(`/tracks/${id}`));
    },
  };
}

/** Only the metadata a letter stores. Album art is the ~300 px image from Spotify's image CDN. */
export function toTrack(t) {
  const images = (t.album?.images || []).filter((i) => typeof i?.url === 'string' && i.url.startsWith('https://i.scdn.co/image/'));
  const art = images.reduce((best, img) => (!best || Math.abs((img.width || 0) - 300) < Math.abs((best.width || 0) - 300) ? img : best), null);
  return {
    spotifyTrackId: t.id,
    spotifyUri: t.uri,
    title: t.name,
    artist: (t.artists || []).map((a) => a.name).join(', '),
    album: t.album?.name || null,
    albumArtUrl: art ? art.url : null,
    durationMs: t.duration_ms,
    explicit: Boolean(t.explicit),
  };
}

/** POST { q, offset? } → { tracks, nextOffset }   |   POST { trackId } → { track } */
export async function handleSearch(req, client) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Use POST.', 'method');
    let body;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, 'Malformed request.', 'invalid_input');
    }
    if (body.trackId !== undefined) {
      if (typeof body.trackId !== 'string' || !TRACK_ID.test(body.trackId)) throw new HttpError(400, 'Invalid track id.', 'invalid_input');
      return json(200, { track: await client.track(body.trackId) });
    }
    const q = typeof body.q === 'string' ? body.q.trim() : '';
    if (!q || q.length > 100) throw new HttpError(400, 'Search for 1–100 characters.', 'invalid_input');
    const offset = Number.isInteger(body.offset) && body.offset >= 0 && body.offset < 100 ? body.offset : 0;
    return json(200, await client.search(q, offset));
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { error: { message: err.message, code: err.code } });
    console.error(err);
    return json(500, { error: { message: 'Something went wrong.', code: 'server_error' } });
  }
}

/**
 * Token swap / refresh server for the Spotify iOS and Android SDKs.
 *   POST .../swap     form: code=…            → Spotify token response
 *   POST .../refresh  form: refresh_token=…   → Spotify token response
 * The client secret stays here. Spotify's errors are forwarded verbatim so the
 * SDK can recognise an expired refresh token (invalid_grant).
 */
export async function handleToken(req, { clientId, clientSecret, redirectUri, fetchImpl = fetch }) {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!clientId || !clientSecret || !redirectUri) return json(503, { error: 'server_not_configured' });

  const path = new URL(req.url).pathname;
  const action = path.endsWith('/swap') ? 'swap' : path.endsWith('/refresh') ? 'refresh' : null;
  if (!action) return json(404, { error: 'not_found' });

  const text = await req.text();
  if (text.length > 4096) return json(400, { error: 'invalid_request' });
  const form = new URLSearchParams(text);

  const params = new URLSearchParams();
  let originalRefresh = null;
  if (action === 'swap') {
    const code = form.get('code');
    if (!code) return json(400, { error: 'invalid_request', error_description: 'Missing code' });
    params.set('grant_type', 'authorization_code');
    params.set('code', code);
    params.set('redirect_uri', redirectUri);
  } else {
    originalRefresh = form.get('refresh_token');
    if (!originalRefresh) return json(400, { error: 'invalid_request', error_description: 'Missing refresh_token' });
    params.set('grant_type', 'refresh_token');
    params.set('refresh_token', originalRefresh);
  }

  const res = await fetchImpl(ACCOUNTS_TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: basicAuth(clientId, clientSecret), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  let body;
  try {
    body = await res.json();
  } catch {
    return json(502, { error: 'bad_gateway' });
  }
  if (!res.ok) return json(res.status >= 500 ? 502 : res.status, body);
  // Spotify may omit a new refresh token on refresh: keep using the old one.
  if (action === 'refresh' && !body.refresh_token) body.refresh_token = originalRefresh;
  return json(200, body);
}
