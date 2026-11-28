-- Demo data for local development (loaded by `supabase db reset`).
-- Sign in as ada@waffles.test or ben@waffles.test, password: waffles123
-- Do not run this against a production project.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'ada@waffles.test', extensions.crypt('waffles123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"name":"Ada"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'ben@waffles.test', extensions.crypt('waffles123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"name":"Ben"}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values
  (gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
   '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","email":"ada@waffles.test","email_verified":true}', 'email', now(), now(), now()),
  (gen_random_uuid(), 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002',
   '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","email":"ben@waffles.test","email_verified":true}', 'email', now(), now(), now());

-- Profiles are created by the on_auth_user_created trigger.

insert into public.correspondences (id, invite_code, created_at)
values ('cccccccc-0000-4000-8000-000000000003', 'WAFFES', now() - interval '7 days');

insert into public.correspondence_members (correspondence_id, user_id, joined_at) values
  ('cccccccc-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', now() - interval '7 days'),
  ('cccccccc-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000002', now() - interval '7 days');

insert into public.letters (
  correspondence_id, sender_id, greeting, body, closing, signature, style, music,
  lifespan_mode, sent_at, deliver_at, delivered_at, read_at
) values
  -- 1. Caveat on cream paper, navy ink (read)
  ('cccccccc-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001',
   'Dear Ben,',
   E'The rain finally stopped this morning, and the whole street smelled like wet stone and bread from the bakery on the corner. I thought of you when I passed the bookshop — they had that atlas in the window again.\n\nTell me everything about the new flat. Does the kettle still whistle?',
   'Warmly,', 'Ada',
   '{"font":"caveat","inkColor":"navy","paper":"cream","fontSize":"medium","naturalEffect":true}', null,
   'forever', now() - interval '6 days', now() - interval '6 days', now() - interval '6 days', now() - interval '5 days'),

  -- 2. Indie Flower on lined paper with a Spotify song (metadata only, never audio)
  ('cccccccc-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000002',
   'Dearest Ada,',
   E'The kettle whistles, the radiator knocks, and the neighbour’s cat has decided my window ledge is hers. I have put a record on for you — listen to it while you read this, it is the one from the café.\n\nI miss our Sunday walks more than I expected to.',
   'With love,', 'Ben',
   '{"font":"indieFlower","inkColor":"sepia","paper":"lined","fontSize":"medium","naturalEffect":true}',
   '{"spotifyTrackId":"4uLU6hMCjMI75M1A2tKUQC","spotifyUri":"spotify:track:4uLU6hMCjMI75M1A2tKUQC","title":"Never Gonna Give You Up","artist":"Rick Astley","durationMs":213573,"startAtMs":0,"loop":false}',
   'forever', now() - interval '4 days', now() - interval '4 days', now() - interval '4 days', now() - interval '3 days'),

  -- 3. Shadows Into Light on grid paper, forest ink (unread)
  ('cccccccc-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001',
   'Ben —',
   'A quick note on grid paper because it was the only sheet in my bag. I found a little stationery shop near the station that sells wax in twelve colours. I bought the burgundy.',
   'Yours,', 'A.',
   '{"font":"shadowsIntoLight","inkColor":"forest","paper":"grid","fontSize":"large","naturalEffect":true}', null,
   'forever', now() - interval '2 days', now() - interval '2 days', now() - interval '2 days', null),

  -- 4. Homemade Apple on parchment, read-once (black wax; enforcement arrives in build step 4)
  ('cccccccc-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000002',
   'Psst, Ada,',
   'This one is just for you, and only once. Meet me under the clock at the station on Saturday at noon. Bring the burgundy wax.',
   'Secretly,', 'B.',
   '{"font":"homemadeApple","inkColor":"burgundy","paper":"parchment","fontSize":"small","naturalEffect":true}', null,
   'readOnce', now() - interval '1 day', now() - interval '1 day', now() - interval '1 day', null);
