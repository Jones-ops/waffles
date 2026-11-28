// node --test supabase/functions/_shared/   
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpotifyClient, handleSearch, handleToken, toTrack } from './spotify.js';

const TRACK = {
  id: '4uLU6hMCjMI75M1A2tKUQC',
  uri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC',
  name: 'Never Gonna Give You Up',
  duration_ms: 213573,
  explicit: false,
  artists: [{ name: 'Rick Astley' }],
  album: {
    name: 'Whenever You Need Somebody',
    images: [
      { url: 'https://i.scdn.co/image/large', width: 640 },
      { url: 'https://i.scdn.co/image/medium', width: 300 },
      { url: 'https://i.scdn.co/image/small', width: 64 },
    ],
  },
};

const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const status = (code, body = {}) => new Response(JSON.stringify(body), { status: code });

function fakeSpotify(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    for (const [match, respond] of routes) if (String(url).includes(match)) return respond(String(url), init, calls);
    throw new Error(`unexpected fetch ${url}`);
  };
  return { fetchImpl, calls };
}

const post = (body, url = 'https://x/functions/v1/spotify-search') =>
  new Request(url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

test('toTrack keeps only metadata and picks the ~300px CDN image', () => {
  assert.deepEqual(toTrack(TRACK), {
    spotifyTrackId: TRACK.id,
    spotifyUri: TRACK.uri,
    title: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    album: 'Whenever You Need Somebody',
    albumArtUrl: 'https://i.scdn.co/image/medium',
    durationMs: 213573,
    explicit: false,
  });
  const offCdn = toTrack({ ...TRACK, album: { images: [{ url: 'https://evil.example/pixel.gif', width: 300 }] } });
  assert.equal(offCdn.albumArtUrl, null, 'never pass through non-Spotify image hosts');
});

test('search: caches the app token, retries once on 401, validates input', async () => {
  let t = 0;
  let tokenCalls = 0;
  let firstApi = true;
  const { fetchImpl, calls } = fakeSpotify([
    ['accounts.spotify.com', () => ok({ access_token: `tok${++tokenCalls}`, expires_in: 3600 })],
    [
      'api.spotify.com/v1/search',
      (_u, init) => {
        if (firstApi) {
          firstApi = false;
          return status(401);
        }
        assert.equal(init.headers.Authorization, `Bearer tok${tokenCalls}`);
        return ok({ tracks: { items: [TRACK], total: 1 } });
      },
    ],
  ]);
  const client = createSpotifyClient({ clientId: 'id', clientSecret: 'secret', fetchImpl, now: () => t });

  const r1 = await handleSearch(post({ q: 'rick' }), client);
  assert.equal(r1.status, 200);
  const b1 = await r1.json();
  assert.equal(b1.tracks[0].title, 'Never Gonna Give You Up');
  assert.equal(b1.nextOffset, null);
  assert.equal(tokenCalls, 2, '401 forces one fresh token');

  await handleSearch(post({ q: 'rick' }), client);
  assert.equal(tokenCalls, 2, 'token reused while valid');
  t += 3600 * 1000; // past expiry
  await handleSearch(post({ q: 'rick' }), client);
  assert.equal(tokenCalls, 3, 'token refreshed after expiry');

  const auth = calls.find((c) => c.url.includes('accounts')).init.headers.Authorization;
  assert.equal(auth, `Basic ${btoa('id:secret')}`);

  assert.equal((await handleSearch(post({ q: '' }), client)).status, 400);
  assert.equal((await handleSearch(post({ q: 'x'.repeat(101) }), client)).status, 400);
  assert.equal((await handleSearch(post({ trackId: '../../me' }), client)).status, 400);
  assert.equal((await handleSearch(post('not json'), client)).status, 400);
  assert.equal((await handleSearch(new Request('https://x/', { method: 'GET' }), client)).status, 405);
});

test('search: track lookup, rate limits and missing config', async () => {
  const { fetchImpl } = fakeSpotify([
    ['accounts.spotify.com', () => ok({ access_token: 'tok', expires_in: 3600 })],
    ['/tracks/4uLU6hMCjMI75M1A2tKUQC', () => ok(TRACK)],
    ['/tracks/', () => status(404)],
    ['/search', () => status(429)],
  ]);
  const client = createSpotifyClient({ clientId: 'id', clientSecret: 'secret', fetchImpl });
  const r = await handleSearch(post({ trackId: TRACK.id }), client);
  assert.equal((await r.json()).track.spotifyUri, TRACK.uri);
  assert.equal((await handleSearch(post({ trackId: 'AAAAAAAAAAAAAAAAAAAAAA' }), client)).status, 404);
  assert.equal((await handleSearch(post({ q: 'busy' }), client)).status, 503);

  const unconfigured = createSpotifyClient({ clientId: '', clientSecret: '', fetchImpl });
  const r2 = await handleSearch(post({ q: 'x' }), unconfigured);
  assert.equal(r2.status, 503);
  assert.equal((await r2.json()).error.code, 'not_configured');
});

test('token swap and refresh keep the secret server-side and forward Spotify errors', async () => {
  const seen = [];
  const { fetchImpl } = fakeSpotify([
    [
      'accounts.spotify.com',
      (_u, init) => {
        const form = new URLSearchParams(init.body);
        seen.push(Object.fromEntries(form));
        if (form.get('refresh_token') === 'expired') return status(400, { error: 'invalid_grant', error_description: 'Refresh token revoked' });
        if (form.get('grant_type') === 'authorization_code') return ok({ access_token: 'a1', refresh_token: 'r1', expires_in: 3600 });
        return ok({ access_token: 'a2', expires_in: 3600 });
      },
    ],
  ]);
  const cfg = { clientId: 'id', clientSecret: 'secret', redirectUri: 'waffles://spotify-callback', fetchImpl };
  const form = (s, path) => new Request(`https://x/functions/v1/spotify-token/${path}`, { method: 'POST', body: s, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

  const swap = await handleToken(form('code=abc', 'swap'), cfg);
  assert.equal(swap.status, 200);
  assert.deepEqual(await swap.json(), { access_token: 'a1', refresh_token: 'r1', expires_in: 3600 });
  assert.deepEqual(seen[0], { grant_type: 'authorization_code', code: 'abc', redirect_uri: 'waffles://spotify-callback' });

  const refresh = await handleToken(form('refresh_token=r1', 'refresh'), cfg);
  assert.equal((await refresh.json()).refresh_token, 'r1', 'keeps the old refresh token when Spotify omits one');

  const expired = await handleToken(form('refresh_token=expired', 'refresh'), cfg);
  assert.equal(expired.status, 400);
  assert.equal((await expired.json()).error, 'invalid_grant');

  assert.equal((await handleToken(form('', 'swap'), cfg)).status, 400);
  assert.equal((await handleToken(form('code=abc', 'other'), cfg)).status, 404);
  assert.equal((await handleToken(new Request('https://x/functions/v1/spotify-token/swap'), cfg)).status, 405);
  assert.equal((await handleToken(form('code=abc', 'swap'), { ...cfg, clientSecret: '' })).status, 503);
  assert.equal((await handleToken(form(`code=${'x'.repeat(5000)}`, 'swap'), cfg)).status, 400);
});
