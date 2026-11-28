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
