-- Waffles MVP schema: profiles, correspondences (pairs), letters, private marks, drafts.
--
-- Security model
--   * Row-level security on every table. A user only sees correspondences they
--     belong to, and only letters they sent or that have been delivered to them.
--   * Clients may read tables directly, and may write only their own drafts and
--     a few profile columns. Every other write goes through the functions below,
--     which enforce the rules (two members max, only the recipient marks read, ...).
--   * "security definer" functions pin search_path = '' and qualify every name.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Allowed stationery values (mobile/src/theme/stationery.js uses the same ids)
-- ---------------------------------------------------------------------------

create function public.is_valid_style(s jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(s) = 'object'
    and coalesce(s->>'font', 'caveat') in ('caveat', 'homemadeApple', 'dancingScript', 'indieFlower', 'shadowsIntoLight', 'reenieBeanie')
    and coalesce(s->>'inkColor', 'navy') in ('black', 'navy', 'sepia', 'forest', 'burgundy', 'violet')
    and coalesce(s->>'paper', 'cream') in ('cream', 'lined', 'grid', 'parchment', 'aged')
    and coalesce(s->>'fontSize', 'medium') in ('small', 'medium', 'large')
    and coalesce(jsonb_typeof(s->'naturalEffect'), 'boolean') = 'boolean'
$$;

-- Song metadata only (never audio).
create function public.is_valid_music(m jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select m is null or (
    jsonb_typeof(m) = 'object'
    and (m->>'spotifyTrackId') ~ '^[A-Za-z0-9]{10,40}$'
    and (m->>'spotifyUri') = 'spotify:track:' || (m->>'spotifyTrackId')
    and coalesce(jsonb_typeof(m->'startAtMs'), 'number') = 'number'
    and coalesce(jsonb_typeof(m->'loop'), 'boolean') = 'boolean'
  )
$$;

create function public.normalize_style(s jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'font', coalesce(s->>'font', 'caveat'),
    'inkColor', coalesce(s->>'inkColor', 'navy'),
    'paper', coalesce(s->>'paper', 'cream'),
    'fontSize', coalesce(s->>'fontSize', 'medium'),
    'naturalEffect', coalesce((s->>'naturalEffect')::boolean, true)
  )
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  push_token text check (char_length(push_token) <= 300),
  settings jsonb not null default '{"sounds": false, "haptics": true, "reducedMotion": false}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.correspondences (
  id uuid primary key default gen_random_uuid(),
  -- No 0/O or 1/I/L, so codes survive being read aloud or handwritten.
  invite_code text not null unique check (invite_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  -- Set when a member leaves: no new letters or joins; the other member keeps the letters.
  closed boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.correspondence_members (
  correspondence_id uuid not null references public.correspondences (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (correspondence_id, user_id)
);
create index correspondence_members_user_idx on public.correspondence_members (user_id);

create table public.letters (
  id uuid primary key default gen_random_uuid(),
  correspondence_id uuid not null references public.correspondences (id) on delete cascade,
  sender_id uuid references auth.users (id) on delete set null,
  greeting text not null default '' check (char_length(greeting) <= 200),
  body text not null default '' check (char_length(body) <= 20000),
  closing text not null default '' check (char_length(closing) <= 200),
  signature text not null default '' check (char_length(signature) <= 100),
  -- {font, inkColor, paper, fontSize, naturalEffect, seed}; seed is set from the id on insert
  style jsonb not null default '{}'::jsonb check (public.is_valid_style(style)),
  music jsonb check (public.is_valid_music(music)),
  lifespan_mode text not null default 'forever' check (lifespan_mode in ('forever', 'readOnce', 'fadeAfter')),
  lifespan_days integer check (lifespan_days in (1, 7, 30)),
  sent_at timestamptz not null default now(),
  deliver_at timestamptz not null default now(),
  delivered_at timestamptz,
  read_at timestamptz,
  expires_at timestamptz,
  faded boolean not null default false,
  reply_to_id uuid references public.letters (id) on delete set null,
  check ((lifespan_mode = 'fadeAfter') = (lifespan_days is not null))
);
create index letters_mailbox_idx on public.letters (correspondence_id, sent_at desc, id desc);
create index letters_pending_delivery_idx on public.letters (deliver_at) where delivered_at is null;

-- Per-person marks. Kept separate so neither person sees the other's favourites.
create table public.letter_marks (
  letter_id uuid not null references public.letters (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  favorite boolean not null default false,
  kept boolean not null default false,
  primary key (letter_id, user_id)
);
create index letter_marks_user_idx on public.letter_marks (user_id);

create table public.drafts (
  correspondence_id uuid not null,
  user_id uuid not null,
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object' and pg_column_size(content) < 100000),
  style jsonb not null default '{}'::jsonb check (public.is_valid_style(style)),
  music jsonb check (public.is_valid_music(music)),
  reply_to_id uuid references public.letters (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (correspondence_id, user_id),
  -- Leaving a correspondence removes your draft for it.
  foreign key (correspondence_id, user_id)
    references public.correspondence_members (correspondence_id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Helpers used by policies (security definer so policies don't recurse)
-- ---------------------------------------------------------------------------

create function public.is_member(p_correspondence_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.correspondence_members
    where correspondence_id = p_correspondence_id and user_id = (select auth.uid())
  )
$$;

create function public.shares_correspondence(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.correspondence_members mine
    join public.correspondence_members theirs using (correspondence_id)
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user_id
  )
$$;

create function public.seed_from_id(p_id uuid)
returns integer
language sql
immutable
set search_path = ''
as $$
  select (('x' || right(replace(p_id::text, '-', ''), 8))::bit(32)::integer) & 2147483647
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Create a profile for every new auth user. Name comes from sign-up metadata.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1), 'Friend'), 60)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Exactly two people per correspondence.
create function public.enforce_two_members()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.correspondence_members where correspondence_id = new.correspondence_id) >= 2 then
    raise exception 'That correspondence already has two people.' using errcode = 'P0001', hint = 'full';
  end if;
  return new;
end;
$$;

create trigger correspondence_members_limit
  before insert on public.correspondence_members
  for each row execute function public.enforce_two_members();

-- When someone leaves (or deletes their account) the correspondence closes;
-- once nobody is left it is deleted with all its letters.
create function public.handle_member_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.correspondence_members where correspondence_id = old.correspondence_id) then
    update public.correspondences set closed = true where id = old.correspondence_id;
  else
    delete from public.correspondences where id = old.correspondence_id;
  end if;
  return null;
end;
$$;

create trigger correspondence_member_left
  after delete on public.correspondence_members
  for each row execute function public.handle_member_left();

-- The handwriting wobble is seeded by the letter id so both phones render the same.
create function public.set_letter_seed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.style := public.normalize_style(new.style) || jsonb_build_object('seed', public.seed_from_id(new.id));
  return new;
end;
$$;

create trigger letters_set_seed
  before insert on public.letters
  for each row execute function public.set_letter_seed();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.correspondences enable row level security;
alter table public.correspondence_members enable row level security;
alter table public.letters enable row level security;
alter table public.letter_marks enable row level security;
alter table public.drafts enable row level security;

create policy "see own and correspondents' profiles" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_correspondence(id));

create policy "update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "members see their correspondences" on public.correspondences
  for select to authenticated
  using (public.is_member(id));

create policy "members see membership" on public.correspondence_members
  for select to authenticated
  using (public.is_member(correspondence_id));

create policy "see sent and delivered letters" on public.letters
  for select to authenticated
  using (
    public.is_member(correspondence_id)
    and (sender_id = (select auth.uid()) or (delivered_at is not null and delivered_at <= now()))
  );

create policy "see own marks" on public.letter_marks
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "own drafts" on public.drafts
  for all to authenticated
  using (user_id = (select auth.uid()) and public.is_member(correspondence_id))
  with check (user_id = (select auth.uid()) and public.is_member(correspondence_id));

-- Table privileges: read through RLS; write only drafts and a few profile columns.
revoke all on public.profiles, public.correspondences, public.correspondence_members,
  public.letters, public.letter_marks, public.drafts from anon, authenticated;
grant select on public.profiles, public.correspondences, public.correspondence_members,
  public.letters, public.letter_marks, public.drafts to authenticated;
grant update (name, push_token, settings) on public.profiles to authenticated;
grant insert, update, delete on public.drafts to authenticated;

-- ---------------------------------------------------------------------------
-- Read functions (security invoker: RLS decides what is visible)
-- ---------------------------------------------------------------------------

create function public.letter_json(l public.letters, include_content boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
      'id', l.id,
      'correspondenceId', l.correspondence_id,
      'senderId', l.sender_id,
      'senderName', coalesce((select p.name from public.profiles p where p.id = l.sender_id), 'Your former correspondent'),
      'isMine', l.sender_id is not distinct from (select auth.uid()),
      'style', l.style,
      'music', l.music,
      'hasMusic', l.music is not null,
      'lifespan', jsonb_build_object('mode', l.lifespan_mode, 'days', l.lifespan_days),
      'willFade', l.lifespan_mode <> 'forever',
      'sentAt', l.sent_at,
      'deliveredAt', l.delivered_at,
      'readAt', l.read_at,
      'isRead', l.read_at is not null,
      'faded', l.faded,
      'isFavorite', coalesce(m.favorite, false),
      'isKept', coalesce(m.kept, false),
      'replyToId', l.reply_to_id
    )
    || case when include_content and not l.faded then jsonb_build_object(
      'greeting', l.greeting, 'body', l.body, 'closing', l.closing, 'signature', l.signature)
    else '{}'::jsonb end
  from (select 1) as one_row
  left join public.letter_marks m on m.letter_id = l.id and m.user_id = (select auth.uid())
$$;

-- The desk: every correspondence with partner name and unread count.
create function public.list_correspondences()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.sort_key desc), '[]'::jsonb)
  from (
    select
      c.id,
      case when p.id is null then null else jsonb_build_object('id', p.id, 'name', p.name) end as partner,
      (partner_member.user_id is null and not c.closed) as "waitingForPartner",
      c.closed,
      case when c.closed then null else c.invite_code end as "inviteCode",
      case when c.closed then null else 'waffles://join/' || c.invite_code end as "inviteLink",
      (select count(*) from public.letters l
         where l.correspondence_id = c.id
           and l.sender_id is distinct from (select auth.uid())
           and l.read_at is null and not l.faded
           and l.delivered_at is not null and l.delivered_at <= now()) as "unreadCount",
      (select max(l.delivered_at) from public.letters l where l.correspondence_id = c.id) as "lastLetterAt",
      c.created_at as "createdAt",
      coalesce((select max(l.delivered_at) from public.letters l where l.correspondence_id = c.id), c.created_at) as sort_key
    from public.correspondences c
    join public.correspondence_members me on me.correspondence_id = c.id and me.user_id = (select auth.uid())
    left join public.correspondence_members partner_member
      on partner_member.correspondence_id = c.id and partner_member.user_id <> (select auth.uid())
    left join public.profiles p on p.id = partner_member.user_id
  ) x
$$;

-- The mailbox: one page of envelopes (no letter text), newest first.
-- p_filter: all | unread | favorites | music.  Cursor = (sentAt, id) of the last item.
create function public.list_letters(
  p_correspondence_id uuid,
  p_filter text default 'all',
  p_query text default null,
  p_cursor_sent_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_query text := nullif(lower(trim(coalesce(p_query, ''))), '');
  v_page jsonb;
  v_has_more boolean;
  v_last_sent_at timestamptz;
  v_last_id uuid;
begin
  if not public.is_member(p_correspondence_id) then
    raise exception 'That correspondence isn’t in your desk.' using errcode = 'P0001', hint = 'not_found';
  end if;
  if p_filter not in ('all', 'unread', 'favorites', 'music') then
    raise exception 'Unknown filter.' using errcode = 'P0001', hint = 'invalid_input';
  end if;

  with page as (
    select l, row_number() over (order by l.sent_at desc, l.id desc) as rn
    from public.letters l
    where l.correspondence_id = p_correspondence_id
      and (p_cursor_sent_at is null or (l.sent_at, l.id) < (p_cursor_sent_at, p_cursor_id))
      and (p_filter <> 'unread' or (l.sender_id is distinct from v_uid and l.read_at is null and not l.faded))
      and (p_filter <> 'music' or l.music is not null)
      and (p_filter <> 'favorites' or exists (
        select 1 from public.letter_marks m where m.letter_id = l.id and m.user_id = v_uid and m.favorite))
      and (v_query is null or (not l.faded and (
        position(v_query in lower(l.body)) > 0
        or position(v_query in lower(l.greeting)) > 0
        or position(v_query in lower(l.closing)) > 0
        or position(v_query in lower(l.signature)) > 0)))
    order by l.sent_at desc, l.id desc
    limit v_limit + 1
  )
  select
    coalesce(jsonb_agg(public.letter_json(p.l, false) order by p.rn) filter (where p.rn <= v_limit), '[]'::jsonb),
    count(*) > v_limit,
    max((p.l).sent_at) filter (where p.rn = v_limit),
    (array_agg((p.l).id) filter (where p.rn = v_limit))[1]
  into v_page, v_has_more, v_last_sent_at, v_last_id
  from page p;

  return jsonb_build_object(
    'letters', v_page,
    'nextCursor', case when v_has_more
      then jsonb_build_object('sentAt', v_last_sent_at, 'id', v_last_id) else null end);
end;
$$;

-- One full letter, plus a short quote of the letter it replies to.
create function public.get_letter(p_letter_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_letter public.letters;
  v_original public.letters;
  v_out jsonb;
  v_text text;
begin
  select * into v_letter from public.letters where id = p_letter_id;
  if not found then
    raise exception 'That letter can’t be found.' using errcode = 'P0001', hint = 'not_found';
  end if;
  v_out := public.letter_json(v_letter, true);

  if v_letter.reply_to_id is not null then
    select * into v_original from public.letters where id = v_letter.reply_to_id;
    if found and not v_original.faded then
      v_text := trim(regexp_replace(v_original.body, '\s+', ' ', 'g'));
      v_out := v_out || jsonb_build_object('replyTo', jsonb_build_object(
        'id', v_original.id,
        'senderName', coalesce((select name from public.profiles where id = v_original.sender_id), ''),
        'excerpt', case when char_length(v_text) > 140 then left(v_text, 140) || '…' else v_text end));
    end if;
  end if;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- Write functions (security definer: they check membership themselves)
-- ---------------------------------------------------------------------------

create function public.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Please sign in again.' using errcode = 'P0001', hint = 'unauthorized';
  end if;
  return v_uid;
end;
$$;

create function public.create_correspondence()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  v_bytes bytea;
  v_id uuid;
begin
  for attempt in 1..10 loop
    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    for i in 0..5 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % length(v_alphabet)) + 1, 1);
    end loop;
    begin
      insert into public.correspondences (invite_code) values (v_code) returning id into v_id;
      exit;
    exception when unique_violation then
      v_id := null; -- code taken, try another
    end;
  end loop;
  if v_id is null then
    raise exception 'Could not create an invite code. Please try again.' using errcode = 'P0001';
  end if;

  insert into public.correspondence_members (correspondence_id, user_id) values (v_id, v_uid);
  return jsonb_build_object('id', v_id, 'inviteCode', v_code, 'inviteLink', 'waffles://join/' || v_code);
end;
$$;

create function public.join_correspondence(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_corr public.correspondences;
begin
  if v_code !~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'Invite codes are 6 letters and numbers.' using errcode = 'P0001', hint = 'invalid_input';
  end if;

  -- Row lock so two people can't take the last seat at the same moment.
  select * into v_corr from public.correspondences where invite_code = v_code for update;
  if not found or v_corr.closed then
    raise exception 'No correspondence matches that code.' using errcode = 'P0001', hint = 'not_found';
  end if;

  if not exists (select 1 from public.correspondence_members where correspondence_id = v_corr.id and user_id = v_uid) then
    insert into public.correspondence_members (correspondence_id, user_id) values (v_corr.id, v_uid);
  end if;
  return jsonb_build_object('id', v_corr.id);
end;
$$;

create function public.leave_correspondence(p_correspondence_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
begin
  delete from public.correspondence_members where correspondence_id = p_correspondence_id and user_id = v_uid;
  if not found then
    raise exception 'That correspondence isn’t in your desk.' using errcode = 'P0001', hint = 'not_found';
  end if;
end;
$$;

-- Send a letter. MVP: instant delivery, kept forever. Scheduled delivery and
-- disappearing letters arrive in build step 4.
create function public.send_letter(
  p_correspondence_id uuid,
  p_greeting text,
  p_body text,
  p_closing text,
  p_signature text,
  p_style jsonb default '{}'::jsonb,
  p_music jsonb default null,
  p_reply_to_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_corr public.correspondences;
  v_letter public.letters;
begin
  select * into v_corr from public.correspondences where id = p_correspondence_id;
  if not found or not public.is_member(p_correspondence_id) then
    raise exception 'That correspondence isn’t in your desk.' using errcode = 'P0001', hint = 'not_found';
  end if;
  if v_corr.closed then
    raise exception 'This correspondence has been closed.' using errcode = 'P0001', hint = 'closed';
  end if;
  if not exists (select 1 from public.correspondence_members where correspondence_id = p_correspondence_id and user_id <> v_uid) then
    raise exception 'Your correspondent hasn’t joined yet. Share the invite code first.' using errcode = 'P0001', hint = 'no_partner';
  end if;
  if trim(coalesce(p_body, '')) = '' then
    raise exception 'A letter needs a few words in it.' using errcode = 'P0001', hint = 'empty_letter';
  end if;
  if not public.is_valid_style(coalesce(p_style, '{}'::jsonb)) then
    raise exception 'That stationery isn’t in the drawer.' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if not public.is_valid_music(p_music) then
    raise exception 'That song couldn’t be attached.' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if p_reply_to_id is not null and not exists (
    select 1 from public.letters where id = p_reply_to_id and correspondence_id = p_correspondence_id
  ) then
    raise exception 'The letter you’re replying to isn’t in this correspondence.' using errcode = 'P0001', hint = 'invalid_input';
  end if;

  insert into public.letters (
    correspondence_id, sender_id, greeting, body, closing, signature, style, music,
    lifespan_mode, sent_at, deliver_at, delivered_at, reply_to_id
  ) values (
    p_correspondence_id, v_uid, trim(coalesce(p_greeting, '')), p_body, trim(coalesce(p_closing, '')),
    trim(coalesce(p_signature, '')), coalesce(p_style, '{}'::jsonb), p_music,
    'forever', now(), now(), now(), p_reply_to_id
  )
  returning * into v_letter;

  delete from public.drafts where correspondence_id = p_correspondence_id and user_id = v_uid;
  return public.letter_json(v_letter, true);
end;
$$;

-- Visible-to-me check for write functions (mirrors the letters select policy).
create function public.visible_letter(p_letter_id uuid)
returns public.letters
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_letter public.letters;
begin
  select * into v_letter from public.letters
  where id = p_letter_id
    and public.is_member(correspondence_id)
    and (sender_id = (select auth.uid()) or (delivered_at is not null and delivered_at <= now()));
  if not found then
    raise exception 'That letter can’t be found.' using errcode = 'P0001', hint = 'not_found';
  end if;
  return v_letter;
end;
$$;

create function public.mark_letter_read(p_letter_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_letter public.letters := public.visible_letter(p_letter_id);
begin
  if v_letter.sender_id = v_uid then
    raise exception 'Only the recipient can open a letter.' using errcode = 'P0001', hint = 'forbidden';
  end if;
  update public.letters set read_at = now() where id = p_letter_id and read_at is null;
end;
$$;

create function public.set_letter_favorite(p_letter_id uuid, p_favorite boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_letter public.letters := public.visible_letter(p_letter_id);
begin
  insert into public.letter_marks (letter_id, user_id, favorite) values (v_letter.id, v_uid, p_favorite)
  on conflict (letter_id, user_id) do update set favorite = excluded.favorite;
end;
$$;

create function public.set_letter_kept(p_letter_id uuid, p_kept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_letter public.letters := public.visible_letter(p_letter_id);
begin
  if v_letter.sender_id = v_uid then
    raise exception 'Only the recipient can keep a letter.' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if v_letter.lifespan_mode <> 'forever' then
    raise exception 'Disappearing letters can’t be kept.' using errcode = 'P0001', hint = 'ephemeral';
  end if;
  insert into public.letter_marks (letter_id, user_id, kept) values (v_letter.id, v_uid, p_kept)
  on conflict (letter_id, user_id) do update set kept = excluded.kept;
end;
$$;

create function public.delete_letter(p_letter_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_letter public.letters;
begin
  perform public.require_user();
  v_letter := public.visible_letter(p_letter_id);
  if exists (select 1 from public.letter_marks where letter_id = v_letter.id and kept) then
    raise exception 'This letter was kept as a keepsake and can’t be deleted.' using errcode = 'P0001', hint = 'kept';
  end if;
  delete from public.letters where id = v_letter.id;
end;
$$;

-- Functions are callable only by signed-in users.
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.list_correspondences(),
  public.list_letters(uuid, text, text, timestamptz, uuid, integer),
  public.get_letter(uuid),
  public.create_correspondence(),
  public.join_correspondence(text),
  public.leave_correspondence(uuid),
  public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid),
  public.mark_letter_read(uuid),
  public.set_letter_favorite(uuid, boolean),
  public.set_letter_kept(uuid, boolean),
  public.delete_letter(uuid),
  -- used inside RLS policies and invoker functions
  public.is_member(uuid),
  public.shares_correspondence(uuid),
  public.letter_json(public.letters, boolean),
  public.is_valid_style(jsonb),
  public.is_valid_music(jsonb)
to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: letter arrivals/reads and partner joins reach the app instantly.
-- Realtime applies the select policies above, so each person only receives
-- changes they are allowed to see.
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.letters, public.correspondence_members;
  end if;
end;
$$;
