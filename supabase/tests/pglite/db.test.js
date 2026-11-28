// Runs the real migration + seed in PGlite (Postgres in WebAssembly) with a
// minimal stand-in for Supabase's auth schema and roles, then exercises the
// RLS policies and functions as different signed-in users.
//
//   cd supabase/tests/pglite && npm install && npm test
//
// This needs no Docker. With the Supabase CLI and Docker you can also run the
// full stack with `supabase start` / `supabase db reset`.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const supabaseDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const AUTH_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create schema extensions;
  grant usage on schema extensions to anon, authenticated, service_role;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (
    instance_id uuid, id uuid primary key default gen_random_uuid(), aud text, role text, email text unique,
    encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz default now(), updated_at timestamptz default now(),
    confirmation_token text, recovery_token text, email_change_token_new text, email_change text
  );
  create table auth.identities (
    id uuid primary key, user_id uuid references auth.users (id) on delete cascade, provider_id text,
    identity_data jsonb, provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  -- Minimal stand-in for Supabase Storage's tables
  create schema storage;
  grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid default auth.uid(),
    created_at timestamptz default now(),
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant select, insert, delete on storage.objects to authenticated;

  -- Stand-ins for pg_net, pg_cron and Vault: record what would be sent/scheduled
  create schema net;
  create table net.calls (id bigserial primary key, url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000)
    returns bigint language sql as $$ insert into net.calls (url, body, headers) values ($1, $2, $4) returning id $$;
  create schema cron;
  create table cron.jobs (name text primary key, schedule text, command text);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
    $$ insert into cron.jobs values ($1, $2, $3) on conflict (name) do update set schedule = excluded.schedule, command = excluded.command returning 1::bigint $$;
  create schema vault;
  create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
`;

let db;
const ADA = 'aaaaaaaa-0000-4000-8000-000000000001';
const BEN = 'bbbbbbbb-0000-4000-8000-000000000002';
const SEED_CORR = 'cccccccc-0000-4000-8000-000000000003';

/** Run SQL as a signed-in user (role authenticated + JWT sub), like PostgREST does. */
async function as(userId, sql, params = []) {
  await db.exec(`set role ${userId ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId || '']);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}
const rpc = async (userId, sql, params) => (await as(userId, `select ${sql} as r`, params)).rows[0].r;

async function rejects(promise, pattern) {
  await assert.rejects(promise, (err) => {
    assert.match(err.message, pattern);
    return true;
  });
}

async function newUser(name, email) {
  const { rows } = await db.query(
    `insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('name', $2::text)) returning id`,
    [email, name]
  );
  return rows[0].id;
}

before(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(AUTH_STUB);
  for (const file of readdirSync(join(supabaseDir, 'migrations')).sort()) {
    await db.exec(readFileSync(join(supabaseDir, 'migrations', file), 'utf8'));
  }
  await db.exec(readFileSync(join(supabaseDir, 'seed.sql'), 'utf8'));
});

test('seed: profiles from trigger, four letters, one unread each', async () => {
  const names = await as(ADA, `select name from public.profiles order by name`);
  assert.deepEqual(names.rows.map((r) => r.name), ['Ada', 'Ben']);

  const desk = await rpc(ADA, `public.list_correspondences()`);
  assert.equal(desk.length, 1);
  assert.equal(desk[0].partner.name, 'Ben');
  assert.equal(desk[0].unreadCount, 1, 'Ada has one unread letter from Ben (the read-once one)');

  const benDesk = await rpc(BEN, `public.list_correspondences()`);
  assert.equal(benDesk[0].unreadCount, 1, 'Ben has one unread letter from Ada');

  const page = await rpc(ADA, `public.list_letters($1)`, [SEED_CORR]);
  assert.equal(page.letters.length, 4);
  assert.equal(page.letters[0].lifespan.mode, 'readOnce', 'newest first');
  assert.equal(page.letters[0].body, undefined, 'mailbox list carries no letter text');
  assert.ok(page.letters.every((l) => Number.isInteger(l.style.seed) && l.style.seed > 0));

  const withMusic = await rpc(ADA, `public.list_letters($1, 'music')`, [SEED_CORR]);
  assert.equal(withMusic.letters.length, 1);
  assert.equal(withMusic.letters[0].music.title, 'Never Gonna Give You Up');
});

test('full flow: pair, draft, send, read, favorite, reply, keep, paginate, leave', async () => {
  const cleo = await newUser('Cleo', 'cleo@example.com');
  const dev = await newUser('Dev', 'dev@example.com');
  const eve = await newUser('Eve', 'eve@example.com');

  // Not signed in: nothing works
  await rejects(as(null, `select public.create_correspondence()`), /permission denied/);

  // Cleo creates a correspondence
  const created = await rpc(cleo, `public.create_correspondence()`);
  assert.match(created.inviteCode, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  assert.equal(created.inviteLink, `waffles://join/${created.inviteCode}`);
  const cid = created.id;
  assert.equal((await rpc(cleo, `public.list_correspondences()`))[0].waitingForPartner, true);

  // Can't send before a partner joins; Dev can't see it yet
  await rejects(rpc(cleo, `public.send_letter($1, '', 'hi?', '', '')`, [cid]), /hasn’t joined yet/);
  await rejects(rpc(dev, `public.list_letters($1)`, [cid]), /isn’t in your desk/);

  // Dev joins (lowercase works); Eve is turned away
  await rpc(dev, `public.join_correspondence($1)`, [created.inviteCode.toLowerCase()]);
  assert.equal((await rpc(dev, `public.list_correspondences()`))[0].partner.name, 'Cleo');
  await rejects(rpc(eve, `public.join_correspondence($1)`, [created.inviteCode]), /already has two people/);
  await rejects(rpc(eve, `public.join_correspondence('ZZZZZZ')`), /No correspondence matches/);
  await rejects(rpc(eve, `public.join_correspondence('abc')`), /6 letters and numbers/);
  assert.equal((await as(eve, `select * from public.correspondences where id = $1`, [cid])).rows.length, 0);
  assert.equal((await as(eve, `select * from public.profiles where id = $1`, [cleo])).rows.length, 0, 'strangers’ profiles are hidden');

  // Drafts: direct table access, own rows only
  await as(cleo, `insert into public.drafts (correspondence_id, user_id, content, style) values ($1, $2, '{"body":"draft…"}', '{"font":"dancingScript"}')`, [cid, cleo]);
  await rejects(as(eve, `insert into public.drafts (correspondence_id, user_id, content) values ($1, $2, '{}')`, [cid, eve]), /row-level security|foreign key/);
  await rejects(as(cleo, `insert into public.drafts (correspondence_id, user_id, content, style) values ($1, $2, '{}', '{"font":"comic-sans"}')`, [cid, dev]), /row-level security|check constraint/);
  assert.equal((await as(dev, `select * from public.drafts`)).rows.length, 0, 'Dev can’t read Cleo’s draft');

  // Direct writes to letters are refused
  await rejects(as(cleo, `insert into public.letters (correspondence_id, sender_id, body) values ($1, $2, 'x')`, [cid, cleo]), /permission denied/);

  // Validation
  await rejects(rpc(cleo, `public.send_letter($1, '', '   ', '', '')`, [cid]), /few words/);
  await rejects(rpc(cleo, `public.send_letter($1, '', 'x', '', '', '{"font":"comic-sans"}')`, [cid]), /stationery/);
  await rejects(rpc(cleo, `public.send_letter($1, '', 'x', '', '', '{}', '{"spotifyTrackId":"bad"}')`, [cid]), /song/);

  // Cleo sends
  const letter = await rpc(
    cleo,
    `public.send_letter($1, 'Dear Dev,', 'The rain stopped this morning.', 'Warmly,', 'Cleo', '{"font":"caveat","inkColor":"navy","paper":"lined","fontSize":"medium","naturalEffect":true}')`,
    [cid]
  );
  assert.equal(letter.isMine, true);
  assert.equal(letter.style.paper, 'lined');
  assert.ok(letter.style.seed > 0);
  assert.equal((await as(cleo, `select * from public.drafts`)).rows.length, 0, 'sending clears the draft');

  // Dev: unread, search, open
  assert.equal((await rpc(dev, `public.list_correspondences()`))[0].unreadCount, 1);
  assert.equal((await rpc(dev, `public.list_letters($1, 'unread')`, [cid])).letters[0].senderName, 'Cleo');
  assert.equal((await rpc(dev, `public.list_letters($1, 'all', 'RAIN')`, [cid])).letters.length, 1);
  assert.equal((await rpc(dev, `public.list_letters($1, 'all', 'snow')`, [cid])).letters.length, 0);
  assert.equal((await rpc(dev, `public.list_letters($1, 'all', '%_(')`, [cid])).letters.length, 0);
  assert.equal((await rpc(dev, `public.get_letter($1)`, [letter.id])).body, 'The rain stopped this morning.');
  await rejects(rpc(eve, `public.get_letter($1)`, [letter.id]), /can’t be found/);

  // Only the recipient marks read; read_at can't be written directly
  await rejects(as(cleo, `select public.mark_letter_read($1)`, [letter.id]), /Only the recipient/);
  await rejects(as(dev, `update public.letters set read_at = now() where id = $1`, [letter.id]), /permission denied/);
  await as(dev, `select public.mark_letter_read($1)`, [letter.id]);
  assert.equal((await rpc(dev, `public.list_correspondences()`))[0].unreadCount, 0);
  assert.equal((await rpc(cleo, `public.get_letter($1)`, [letter.id])).isRead, true, 'sender sees it was read');

  // Favourites are private to each person
  await as(dev, `select public.set_letter_favorite($1, true)`, [letter.id]);
  assert.equal((await rpc(dev, `public.list_letters($1, 'favorites')`, [cid])).letters.length, 1);
  assert.equal((await rpc(cleo, `public.list_letters($1, 'favorites')`, [cid])).letters.length, 0);
  assert.equal((await as(cleo, `select * from public.letter_marks`)).rows.length, 0);

  // Reply quotes the original
  const reply = await rpc(dev, `public.send_letter($1, 'Dear Cleo,', 'Still raining here.', '', '', '{}', null, $2)`, [cid, letter.id]);
  assert.equal((await rpc(cleo, `public.get_letter($1)`, [reply.id])).replyTo.excerpt, 'The rain stopped this morning.');

  // Keepsake: recipient only, blocks deletion by either person
  await rejects(as(cleo, `select public.set_letter_kept($1, true)`, [letter.id]), /Only the recipient/);
  await as(dev, `select public.set_letter_kept($1, true)`, [letter.id]);
  await rejects(as(cleo, `select public.delete_letter($1)`, [letter.id]), /keepsake/);
  await as(cleo, `select public.delete_letter($1)`, [reply.id]);
  await rejects(rpc(dev, `public.get_letter($1)`, [reply.id]), /can’t be found/);

  // Pagination with a (sentAt, id) cursor
  for (let i = 0; i < 4; i++) await rpc(cleo, `public.send_letter($1, '', $2, '', '')`, [cid, `note ${i}`]);
  const p1 = await rpc(dev, `public.list_letters($1, 'all', null, null, null, 2)`, [cid]);
  assert.equal(p1.letters.length, 2);
  assert.ok(p1.nextCursor);
  const p2 = await rpc(dev, `public.list_letters($1, 'all', null, $2, $3, 2)`, [cid, p1.nextCursor.sentAt, p1.nextCursor.id]);
  assert.equal(p2.letters.length, 2);
  const p3 = await rpc(dev, `public.list_letters($1, 'all', null, $2, $3, 2)`, [cid, p2.nextCursor.sentAt, p2.nextCursor.id]);
  assert.equal(p3.letters.length, 1);
  assert.equal(p3.nextCursor, null);
  const ids = [...p1.letters, ...p2.letters, ...p3.letters].map((l) => l.id);
  assert.equal(new Set(ids).size, 5, 'no duplicates across pages');

  // Profile: own name editable, but not someone else's
  await as(dev, `update public.profiles set name = 'Devon' where id = $1`, [dev]);
  await as(dev, `update public.profiles set name = 'Hacked' where id = $1`, [cleo]);
  assert.equal((await db.query(`select name from public.profiles where id = $1`, [cleo])).rows[0].name, 'Cleo');
  assert.equal((await rpc(cleo, `public.list_correspondences()`))[0].partner.name, 'Devon');

  // Leaving closes it for the other person; they keep the letters
  await as(cleo, `select public.leave_correspondence($1)`, [cid]);
  const devDesk = await rpc(dev, `public.list_correspondences()`);
  assert.equal(devDesk[0].closed, true);
  assert.equal(devDesk[0].inviteCode, null);
  await rejects(rpc(dev, `public.send_letter($1, '', 'hello?', '', '')`, [cid]), /closed/);
  assert.equal((await rpc(dev, `public.list_letters($1)`, [cid])).letters.length, 5);
  assert.equal((await rpc(cleo, `public.list_correspondences()`)).length, 0);

  // Last one out: everything is deleted
  await as(dev, `select public.leave_correspondence($1)`, [cid]);
  assert.equal((await db.query(`select count(*)::int as n from public.letters where correspondence_id = $1`, [cid])).rows[0].n, 0);
});

test('deleting an account closes their correspondences', async () => {
  const a = await newUser('Fay', 'fay@example.com');
  const b = await newUser('Gus', 'gus@example.com');
  const { id, inviteCode } = await rpc(a, `public.create_correspondence()`);
  await rpc(b, `public.join_correspondence($1)`, [inviteCode]);
  const l = await rpc(a, `public.send_letter($1, '', 'Goodbye for now.', '', '')`, [id]);

  await db.query(`delete from auth.users where id = $1`, [a]);
  const desk = await rpc(b, `public.list_correspondences()`);
  assert.equal(desk[0].closed, true);
  const kept = await rpc(b, `public.get_letter($1)`, [l.id]);
  assert.equal(kept.body, 'Goodbye for now.');
  assert.equal(kept.senderName, 'Your former correspondent');
});

test('photos: members-only storage, sender-only uploads, attach on send', async () => {
  const hal = await newUser('Hal', 'hal@example.com');
  const ivy = await newUser('Ivy', 'ivy@example.com');
  const jo = await newUser('Jo', 'jo@example.com');
  const { id: cid, inviteCode } = await rpc(hal, `public.create_correspondence()`);
  await rpc(ivy, `public.join_correspondence($1)`, [inviteCode]);

  const uuid = async () => (await db.query(`select gen_random_uuid()::text as u`)).rows[0].u;
  const halPath = `${cid}/${hal}/${await uuid()}.jpg`;
  const upload = (user, name) => as(user, `insert into storage.objects (bucket_id, name) values ('letter-photos', $1)`, [name]);

  // Uploads: only into your own folder of a correspondence you belong to
  await upload(hal, halPath);
  await rejects(upload(hal, `${cid}/${ivy}/${await uuid()}.jpg`), /row-level security/);
  await rejects(upload(jo, `${cid}/${jo}/${await uuid()}.jpg`), /row-level security/);
  await rejects(upload(hal, `not-a-uuid/${hal}/x.jpg`), /row-level security/);

  // Reads: both members, nobody else
  const visible = (user) => as(user, `select name from storage.objects where bucket_id = 'letter-photos'`);
  assert.equal((await visible(hal)).rows.length, 1);
  assert.equal((await visible(ivy)).rows.length, 1);
  assert.equal((await visible(jo)).rows.length, 0);

  const photo = (path) => JSON.stringify({ path, width: 1200, height: 900 });

  // Attaching: path must be yours, in this correspondence, and actually uploaded
  const ivyPath = `${cid}/${ivy}/${await uuid()}.jpg`;
  await upload(ivy, ivyPath);
  await rejects(rpc(hal, `public.send_letter($1, '', 'look!', '', '', '{}', null, null, $2)`, [cid, photo(ivyPath)]), /photo couldn’t be attached/);
  await rejects(rpc(hal, `public.send_letter($1, '', 'look!', '', '', '{}', null, null, $2)`, [cid, photo(`${cid}/${hal}/${await uuid()}.jpg`)]), /photo couldn’t be attached/);
  await rejects(rpc(hal, `public.send_letter($1, '', 'x', '', '', '{}', null, null, '{"path":"../../etc","width":1,"height":1}')`, [cid]), /photo couldn’t be attached/);

  // A photo-only letter is allowed
  const sent = await rpc(hal, `public.send_letter($1, 'Ivy,', '', '', '', '{}', null, null, $2)`, [cid, photo(halPath)]);
  assert.equal(sent.hasPhoto, true);
  assert.equal(sent.photo.path, halPath);

  // The same photo can't be attached twice
  await rejects(rpc(hal, `public.send_letter($1, '', 'again', '', '', '{}', null, null, $2)`, [cid, photo(halPath)]), /photo couldn’t be attached/);

  // Ivy sees it in the mailbox and the letter
  const page = await rpc(ivy, `public.list_letters($1)`, [cid]);
  assert.equal(page.letters[0].hasPhoto, true);
  assert.equal(page.letters[0].photo, undefined, 'list omits the photo path');
  assert.equal((await rpc(ivy, `public.get_letter($1)`, [sent.id])).photo.width, 1200);

  // Once sent, the photo can't be deleted; an unsent one can
  await as(hal, `delete from storage.objects where name = $1`, [halPath]);
  assert.equal((await db.query(`select count(*)::int as n from storage.objects where name = $1`, [halPath])).rows[0].n, 1);
  await as(ivy, `delete from storage.objects where name = $1`, [ivyPath]);
  assert.equal((await db.query(`select count(*)::int as n from storage.objects where name = $1`, [ivyPath])).rows[0].n, 0);

  // Drafts can hold a photo
  await as(hal, `insert into public.drafts (correspondence_id, user_id, content, photo) values ($1, $2, '{}', $3)`, [cid, hal, photo(`${cid}/${hal}/${await uuid()}.jpg`)]);
  await rejects(as(hal, `update public.drafts set photo = '{"path":"x"}' where user_id = $1`, [hal]), /check constraint/);
});

test('music: metadata only, album art only from Spotify’s CDN', async () => {
  const kay = await newUser('Kay', 'kay@example.com');
  const lee = await newUser('Lee', 'lee@example.com');
  const { id: cid, inviteCode } = await rpc(kay, `public.create_correspondence()`);
  await rpc(lee, `public.join_correspondence($1)`, [inviteCode]);
  const send = (music) => rpc(kay, `public.send_letter($1, '', 'listen', '', '', '{}', $2)`, [cid, JSON.stringify(music)]);
  const base = {
    spotifyTrackId: '4uLU6hMCjMI75M1A2tKUQC',
    spotifyUri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC',
    title: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    albumArtUrl: 'https://i.scdn.co/image/ab67616d00001e02baf89eb11ec7c657805d2da0',
    durationMs: 213573,
    startAtMs: 43000,
    loop: true,
  };

  const sent = await send(base);
  assert.equal(sent.hasMusic, true);
  assert.equal(sent.music.startAtMs, 43000);
  assert.equal((await rpc(lee, `public.list_letters($1, 'music')`, [cid])).letters.length, 1);

  await send({ ...base, albumArtUrl: null });
  await rejects(send({ ...base, albumArtUrl: 'https://evil.example/pixel.gif' }), /song/);
  await rejects(send({ ...base, albumArtUrl: 'https://i.scdn.co/image/../../x' }), /song/);
  await rejects(send({ ...base, startAtMs: 300000 }), /song/);
  await rejects(send({ ...base, startAtMs: -1 }), /song/);
  await rejects(send({ ...base, spotifyUri: 'spotify:track:somethingElse1' }), /song/);
  await rejects(send({ ...base, title: 'x'.repeat(301) }), /song/);
  await rejects(send({ ...base, loop: 'yes' }), /song/);
});

// ---- Step 4: delivery, push, lifespan, cleanup ---------------------------------

async function pair(a, b) {
  const { id, inviteCode } = await rpc(a, `public.create_correspondence()`);
  await rpc(b, `public.join_correspondence($1)`, [inviteCode]);
  return id;
}
const sendWith = (user, cid, { body = 'hello', delivery = 'instant', mode = 'forever', days = null, photo = null } = {}) =>
  rpc(user, `public.send_letter($1, 'Hi,', $2, '', '', '{}', null, null, $3, $4, $5, $6)`, [cid, body, photo, delivery, mode, days]);
const pushes = async (letterId) =>
  (await db.query(`select body from net.calls where url like '%exp.host%' and body->'data'->>'letterId' = $1`, [letterId])).rows.map((r) => r.body);

test('cron job is scheduled every minute', async () => {
  const { rows } = await db.query(`select schedule, command from cron.jobs where name = 'waffles-scheduled-jobs'`);
  assert.deepEqual(rows[0], { schedule: '* * * * *', command: 'select public.run_scheduled_jobs()' });
});

test('scheduled delivery: hidden until due, then delivered with a push', async () => {
  const mo = await newUser('Mo', 'mo@example.com');
  const nia = await newUser('Nia', 'nia@example.com');
  await db.query(`update public.profiles set push_token = 'ExponentPushToken[abc123]' where id = $1`, [nia]);
  const cid = await pair(mo, nia);

  const later = await sendWith(mo, cid, { delivery: 'hour' });
  assert.equal(later.scheduled, true);
  const due = new Date(later.deliverAt) - new Date(later.sentAt);
  assert.ok(Math.abs(due - 3600_000) < 5000, 'about an hour from now');
  assert.equal((await rpc(nia, `public.list_letters($1)`, [cid])).letters.length, 0, 'recipient can’t see it yet');
  assert.equal((await rpc(nia, `public.list_correspondences()`))[0].unreadCount, 0);
  await rejects(rpc(nia, `public.get_letter($1)`, [later.id]), /can’t be found/);
  assert.equal((await pushes(later.id)).length, 0, 'no push before delivery');
  assert.equal((await rpc(mo, `public.list_letters($1)`, [cid])).letters[0].scheduled, true, 'sender sees it as scheduled');

  // Not yet due: the job leaves it alone
  await db.query(`select public.run_scheduled_jobs()`);
  assert.equal((await rpc(nia, `public.list_letters($1)`, [cid])).letters.length, 0);

  // Time passes
  await db.query(`update public.letters set deliver_at = now() - interval '1 second' where id = $1`, [later.id]);
  const result = (await db.query(`select public.run_scheduled_jobs() as r`)).rows[0].r;
  assert.ok(result.delivered >= 1);
  assert.equal((await rpc(nia, `public.list_letters($1)`, [cid])).letters.length, 1);
  const [push] = await pushes(later.id);
  assert.equal(push.to, 'ExponentPushToken[abc123]');
  assert.equal(push.body, 'A letter from Mo has arrived ✉️');
  assert.equal(push.data.correspondenceId, cid);

  // Instant letters push right away; no duplicate on later updates
  const now = await sendWith(mo, cid);
  assert.equal((await pushes(now.id)).length, 1);
  await db.query(`select public.run_scheduled_jobs()`);
  assert.equal((await pushes(now.id)).length, 1);

  // Notifications off, or a malformed token: no push
  await db.query(`update public.profiles set settings = settings || '{"notifications": false}' where id = $1`, [nia]);
  assert.equal((await pushes((await sendWith(mo, cid)).id)).length, 0);
  await db.query(`update public.profiles set settings = settings || '{"notifications": true}', push_token = 'https://evil.example' where id = $1`, [nia]);
  assert.equal((await pushes((await sendWith(mo, cid)).id)).length, 0);

  // The sender never gets pushed about their own letter
  await db.query(`update public.profiles set push_token = 'ExponentPushToken[mo]' where id = $1`, [mo]);
  await sendWith(mo, cid);
  const ownPushes = (await db.query(`select count(*)::int as n from net.calls where body->>'to' = 'ExponentPushToken[mo]'`)).rows[0].n;
  assert.equal(ownPushes, 0);
});

test('tomorrow morning means 8:00 in the recipient’s time zone', async () => {
  const oz = await newUser('Oz', 'oz@example.com');
  const pia = await newUser('Pia', 'pia@example.com');
  await as(pia, `update public.profiles set timezone = 'Asia/Tokyo' where id = $1`, [pia]);
  await rejects(as(pia, `update public.profiles set timezone = 'Mars/Olympus' where id = $1`, [pia]), /Unknown time zone/);
  const cid = await pair(oz, pia);
  const l = await sendWith(oz, cid, { delivery: 'morning' });
  const { rows } = await db.query(
    `select extract(hour from ($1::timestamptz at time zone 'Asia/Tokyo'))::int as h,
            ($1::timestamptz at time zone 'Asia/Tokyo')::date - (now() at time zone 'Asia/Tokyo')::date as days`,
    [l.deliverAt]
  );
  assert.deepEqual(rows[0], { h: 8, days: 1 });
  await rejects(sendWith(oz, cid, { delivery: 'next-week' }), /when the letter should arrive/);
});

test('read once: readable during the visit, gone for both afterwards', async () => {
  const quin = await newUser('Quin', 'quin@example.com');
  const rae = await newUser('Rae', 'rae@example.com');
  const cid = await pair(quin, rae);
  const path = `${cid}/${quin}/${(await db.query(`select gen_random_uuid()::text as u`)).rows[0].u}.jpg`;
  await as(quin, `insert into storage.objects (bucket_id, name) values ('letter-photos', $1)`, [path]);

  const l = await sendWith(quin, cid, { body: 'only once', mode: 'readOnce', photo: JSON.stringify({ path, width: 10, height: 10 }) });
  assert.equal(l.willFade, true);
  await rejects(as(rae, `select public.set_letter_kept($1, true)`, [l.id]), /can’t be kept/);

  // Opening starts a 15-minute grace period; the text is still there
  await as(rae, `select public.mark_letter_read($1)`, [l.id]);
  const open = await rpc(rae, `public.get_letter($1)`, [l.id]);
  assert.equal(open.body, 'only once');
  const grace = new Date(open.expiresAt) - new Date(open.readAt);
  assert.ok(Math.abs(grace - 15 * 60_000) < 5000);

  // The sender closing it does nothing; the reader closing it fades it
  assert.equal((await rpc(quin, `public.finish_reading($1)`, [l.id])).faded, false);
  assert.equal((await rpc(rae, `public.finish_reading($1)`, [l.id])).faded, true);
  for (const who of [rae, quin]) {
    const gone = await rpc(who, `public.get_letter($1)`, [l.id]);
    assert.equal(gone.faded, true);
    assert.equal(gone.body, undefined);
    assert.equal(gone.hasPhoto, false);
  }
  assert.equal((await db.query(`select body from public.letters where id = $1`, [l.id])).rows[0].body, '', 'content removed from the database');
  assert.equal((await db.query(`select count(*)::int as n from public.storage_cleanup where path = $1`, [path])).rows[0].n, 1, 'photo queued for removal');
  assert.equal((await rpc(rae, `public.list_letters($1, 'all', 'once')`, [cid])).letters.length, 0, 'search no longer finds it');
});

test('fades after N days, via the scheduled job', async () => {
  const sol = await newUser('Sol', 'sol@example.com');
  const tam = await newUser('Tam', 'tam@example.com');
  const cid = await pair(sol, tam);
  await rejects(sendWith(sol, cid, { mode: 'fadeAfter', days: 3 }), /how long the letter lasts/);
  await rejects(sendWith(sol, cid, { mode: 'fadeAfter' }), /how long the letter lasts/);
  await rejects(sendWith(sol, cid, { mode: 'readOnce', days: 7 }), /how long the letter lasts/);

  const l = await sendWith(sol, cid, { mode: 'fadeAfter', days: 7 });
  assert.equal(l.expiresAt, null, 'the clock starts when it is read');
  await as(tam, `select public.mark_letter_read($1)`, [l.id]);
  const read = await rpc(tam, `public.get_letter($1)`, [l.id]);
  assert.ok(Math.abs(new Date(read.expiresAt) - new Date(read.readAt) - 7 * 86400_000) < 5000);
  assert.equal((await rpc(tam, `public.finish_reading($1)`, [l.id])).faded, false, 'only read-once letters end on close');

  await db.query(`select public.run_scheduled_jobs()`);
  assert.equal((await rpc(tam, `public.get_letter($1)`, [l.id])).faded, false);
  await db.query(`update public.letters set expires_at = now() - interval '1 second' where id = $1`, [l.id]);
  await db.query(`select public.run_scheduled_jobs()`);
  assert.equal((await rpc(tam, `public.get_letter($1)`, [l.id])).faded, true);

  // Forever letters never fade, even with an expiry set by hand
  const keep = await sendWith(sol, cid);
  await db.query(`update public.letters set expires_at = now() - interval '1 day' where id = $1`, [keep.id]);
  await db.query(`select public.run_scheduled_jobs()`);
  assert.equal((await rpc(tam, `public.get_letter($1)`, [keep.id])).faded, false);
});

test('photo cleanup: server-only functions, pinged when secrets exist', async () => {
  const uma = await newUser('Uma', 'uma@example.com');
  await rejects(as(uma, `select * from public.photos_to_clean()`), /permission denied/);
  await rejects(as(uma, `select public.run_scheduled_jobs()`), /permission denied/);
  await rejects(as(uma, `select * from public.storage_cleanup`), /permission denied/);

  await db.query(`insert into public.storage_cleanup (path) values ('a/b/c.jpg') on conflict do nothing`);
  await db.exec('set role service_role');
  const paths = (await db.query(`select * from public.photos_to_clean()`)).rows.map((r) => Object.values(r)[0]);
  await db.query(`select public.photos_cleaned($1)`, [['a/b/c.jpg']]);
  await db.exec('reset role');
  assert.ok(paths.includes('a/b/c.jpg'));
  assert.equal((await db.query(`select count(*)::int as n from public.storage_cleanup where path = 'a/b/c.jpg'`)).rows[0].n, 0);

  // Without Vault secrets nothing is pinged; with them, the function is called with the secret header
  await db.query(`insert into public.storage_cleanup (path) values ('x/y/z.jpg')`);
  assert.equal((await db.query(`select public.run_scheduled_jobs() as r`)).rows[0].r.cleanupPinged, false);
  await db.query(`insert into vault.decrypted_secrets values ('waffles_functions_url', 'https://proj.supabase.co/functions/v1'), ('waffles_cron_secret', 's3cret')`);
  assert.equal((await db.query(`select public.run_scheduled_jobs() as r`)).rows[0].r.cleanupPinged, true);
  const call = (await db.query(`select url, headers from net.calls where url like '%cleanup-photos' order by id desc limit 1`)).rows[0];
  assert.equal(call.url, 'https://proj.supabase.co/functions/v1/cleanup-photos');
  assert.equal(call.headers['x-cron-secret'], 's3cret');
});

// ---- Step 5: idempotent sending, export ----------------------------------------

test('outbox retries never post a letter twice', async () => {
  const vic = await newUser('Vic', 'vic@example.com');
  const wen = await newUser('Wen', 'wen@example.com');
  const cid = await pair(vic, wen);
  const clientId = (await db.query(`select gen_random_uuid()::text as u`)).rows[0].u;
  const send = () =>
    rpc(vic, `public.send_letter($1, 'Hi,', 'written on a train', '', '', '{}', null, null, null, 'instant', 'forever', null, $2)`, [cid, clientId]);

  const first = await send();
  const retry = await send();
  assert.equal(retry.id, first.id);
  assert.equal(retry.duplicate, true);
  assert.equal((await rpc(wen, `public.list_letters($1)`, [cid])).letters.length, 1);
  assert.equal((await pushes(first.id)).length <= 1, true);

  // Someone else reusing the same client id gets their own letter
  const other = await rpc(wen, `public.send_letter($1, '', 'reply', '', '', '{}', null, null, null, 'instant', 'forever', null, $2)`, [cid, clientId]);
  assert.notEqual(other.id, first.id);
});

test('export: forever letters only, oldest first, members only', async () => {
  const xan = await newUser('Xan', 'xan@example.com');
  const yul = await newUser('Yul', 'yul@example.com');
  const zed = await newUser('Zed', 'zed@example.com');
  const cid = await pair(xan, yul);
  const a = await sendWith(xan, cid, { body: 'first' });
  await sendWith(yul, cid, { body: 'secret', mode: 'readOnce' });
  await sendWith(yul, cid, { body: 'later', delivery: 'hour' });
  const b = await sendWith(yul, cid, { body: 'second' });
  const faded = await sendWith(xan, cid, { body: 'fades', mode: 'fadeAfter', days: 1 });
  await db.query(`select public.fade_letter($1)`, [faded.id]);

  const book = await rpc(xan, `public.export_correspondence($1)`, [cid]);
  assert.equal(book.me, 'Xan');
  assert.equal(book.partner, 'Yul');
  assert.deepEqual(book.letters.map((l) => l.id), [a.id, b.id]);
  assert.equal(book.letters[1].body, 'second');
  await rejects(rpc(zed, `public.export_correspondence($1)`, [cid]), /isn’t in your desk/);
});

// ---- Reveal animation and signature font -----------------------------------------

test('style: reveal and signature font are stored, defaulted and validated', async () => {
  const ana = await newUser('Ana', 'ana@example.com');
  const bo = await newUser('Bo', 'bo@example.com');
  const cid = await pair(ana, bo);
  const send = (style) => rpc(ana, `public.send_letter($1, '', 'hello', '', '', $2)`, [cid, JSON.stringify(style)]);

  const chosen = await send({ font: 'caveat', signatureFont: 'homemadeApple', reveal: 'handwritten' });
  assert.equal(chosen.style.reveal, 'handwritten');
  assert.equal(chosen.style.signatureFont, 'homemadeApple');

  const defaults = await send({ font: 'indieFlower' });
  assert.equal(defaults.style.reveal, 'inkBleed');
  assert.equal(defaults.style.signatureFont, 'auto');

  await rejects(send({ reveal: 'explode' }), /stationery/);
  await rejects(send({ signatureFont: 'comic-sans' }), /stationery/);

  // Drafts keep the choices too
  await as(ana, `insert into public.drafts (correspondence_id, user_id, content, style) values ($1, $2, '{}', $3)`, [
    cid,
    ana,
    JSON.stringify({ reveal: 'fade', signatureFont: 'reenieBeanie' }),
  ]);
  await rejects(as(ana, `update public.drafts set style = '{"reveal":"spin"}' where user_id = $1`, [ana]), /check constraint/);
});
