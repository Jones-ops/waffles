-- Step 4: scheduled delivery, push notifications, disappearing letters, photo cleanup.
--
--   Delivery   instant | hour (in 1 hour) | morning (8:00 tomorrow, recipient's time zone)
--   Lifespan   forever | readOnce | fadeAfter 1/7/30 days (counted from first reading)
--
-- A pg_cron job runs public.run_scheduled_jobs() every minute: it releases
-- scheduled letters, fades expired ones, and pings the photo-cleanup Edge
-- Function. Delivering a letter (now or later) sends an Expo push
-- notification straight from the database through pg_net.

do $$
begin
  create extension if not exists pg_cron with schema pg_catalog;
exception when others then
  raise notice 'pg_cron not available here: %', sqlerrm;
end $$;

do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net not available here: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- Profiles: time zone (for "tomorrow morning")
-- ---------------------------------------------------------------------------

alter table public.profiles add column timezone text not null default 'UTC';

create function public.check_profile_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Unknown time zone.' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  return new;
end;
$$;

create trigger profiles_check_timezone
  before insert or update of timezone on public.profiles
  for each row execute function public.check_profile_timezone();

grant update (timezone) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Drafts remember the chosen postage
-- ---------------------------------------------------------------------------

alter table public.drafts
  add column delivery text not null default 'instant' check (delivery in ('instant', 'hour', 'morning')),
  add column lifespan jsonb not null default '{"mode": "forever"}'::jsonb check (
    jsonb_typeof(lifespan) = 'object'
    and lifespan->>'mode' in ('forever', 'readOnce', 'fadeAfter')
    and ((lifespan->>'mode' = 'fadeAfter') = (lifespan->'days' is not null and lifespan->>'days' in ('1', '7', '30')))
  );

-- ---------------------------------------------------------------------------
-- Photos waiting to be removed from storage (by the cleanup Edge Function)
-- ---------------------------------------------------------------------------

create table public.storage_cleanup (
  path text primary key,
  queued_at timestamptz not null default now()
);
alter table public.storage_cleanup enable row level security; -- no policies: server only
revoke all on public.storage_cleanup from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Letter JSON gains delivery/expiry fields
-- ---------------------------------------------------------------------------

create or replace function public.letter_json(l public.letters, include_content boolean)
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
      'music', case when l.faded then null else l.music end,
      'hasMusic', l.music is not null and not l.faded,
      'hasPhoto', l.photo is not null and not l.faded,
      'lifespan', jsonb_build_object('mode', l.lifespan_mode, 'days', l.lifespan_days),
      'willFade', l.lifespan_mode <> 'forever',
      'sentAt', l.sent_at,
      'deliverAt', l.deliver_at,
      'deliveredAt', l.delivered_at,
      'scheduled', l.delivered_at is null,
      'readAt', l.read_at,
      'expiresAt', l.expires_at,
      'isRead', l.read_at is not null,
      'faded', l.faded,
      'isFavorite', coalesce(m.favorite, false),
      'isKept', coalesce(m.kept, false),
      'replyToId', l.reply_to_id
    )
    || case when include_content and not l.faded then jsonb_build_object(
      'greeting', l.greeting, 'body', l.body, 'closing', l.closing, 'signature', l.signature, 'photo', l.photo)
    else '{}'::jsonb end
  from (select 1) as one_row
  left join public.letter_marks m on m.letter_id = l.id and m.user_id = (select auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Fading: the words, song and photo are removed for both people
-- ---------------------------------------------------------------------------

create function public.fade_letter(p_letter_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_photo jsonb;
begin
  select photo into v_photo from public.letters where id = p_letter_id and not faded for update;
  if not found then
    return;
  end if;
  if v_photo is not null then
    insert into public.storage_cleanup (path) values (v_photo->>'path') on conflict do nothing;
  end if;
  update public.letters
  set faded = true, greeting = '', body = '', closing = '', signature = '',
      music = null, photo = null, expires_at = coalesce(expires_at, now())
  where id = p_letter_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sending, with delivery time and lifespan
-- ---------------------------------------------------------------------------

drop function public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb);

create function public.send_letter(
  p_correspondence_id uuid,
  p_greeting text,
  p_body text,
  p_closing text,
  p_signature text,
  p_style jsonb default '{}'::jsonb,
  p_music jsonb default null,
  p_reply_to_id uuid default null,
  p_photo jsonb default null,
  p_delivery text default 'instant',
  p_lifespan_mode text default 'forever',
  p_lifespan_days integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_corr public.correspondences;
  v_recipient uuid;
  v_tz text;
  v_deliver_at timestamptz;
  v_letter public.letters;
begin
  select * into v_corr from public.correspondences where id = p_correspondence_id;
  if not found or not public.is_member(p_correspondence_id) then
    raise exception 'That correspondence isn’t in your desk.' using errcode = 'P0001', hint = 'not_found';
  end if;
  if v_corr.closed then
    raise exception 'This correspondence has been closed.' using errcode = 'P0001', hint = 'closed';
  end if;
  select user_id into v_recipient from public.correspondence_members where correspondence_id = p_correspondence_id and user_id <> v_uid;
  if v_recipient is null then
    raise exception 'Your correspondent hasn’t joined yet. Share the invite code first.' using errcode = 'P0001', hint = 'no_partner';
  end if;
  if trim(coalesce(p_body, '')) = '' and p_photo is null then
    raise exception 'A letter needs a few words in it.' using errcode = 'P0001', hint = 'empty_letter';
  end if;
  if not public.is_valid_style(coalesce(p_style, '{}'::jsonb)) then
    raise exception 'That stationery isn’t in the drawer.' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if not public.is_valid_music(p_music) then
    raise exception 'That song couldn’t be attached.' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if p_photo is not null and (
    not public.is_valid_photo(p_photo)
    or split_part(p_photo->>'path', '/', 1) <> p_correspondence_id::text
    or split_part(p_photo->>'path', '/', 2) <> v_uid::text
    or not exists (select 1 from storage.objects where bucket_id = 'letter-photos' and name = p_photo->>'path')
    or exists (select 1 from public.letters where photo->>'path' = p_photo->>'path')
  ) then
    raise exception 'That photo couldn’t be attached. Please add it again.' using errcode = 'P0001', hint = 'invalid_photo';
  end if;
  if p_reply_to_id is not null and not exists (
    select 1 from public.letters where id = p_reply_to_id and correspondence_id = p_correspondence_id
  ) then
    raise exception 'The letter you’re replying to isn’t in this correspondence.' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if coalesce(p_lifespan_mode, 'forever') not in ('forever', 'readOnce', 'fadeAfter')
     or ((p_lifespan_mode = 'fadeAfter') <> (p_lifespan_days is not null))
     or (p_lifespan_days is not null and p_lifespan_days not in (1, 7, 30)) then
    raise exception 'Choose how long the letter lasts.' using errcode = 'P0001', hint = 'invalid_input';
  end if;

  case coalesce(p_delivery, 'instant')
    when 'instant' then v_deliver_at := now();
    when 'hour' then v_deliver_at := now() + interval '1 hour';
    when 'morning' then
      select timezone into v_tz from public.profiles where id = v_recipient;
      v_tz := coalesce(v_tz, 'UTC');
      v_deliver_at := (date_trunc('day', now() at time zone v_tz) + interval '1 day 8 hours') at time zone v_tz;
    else
      raise exception 'Choose when the letter should arrive.' using errcode = 'P0001', hint = 'invalid_input';
  end case;

  insert into public.letters (
    correspondence_id, sender_id, greeting, body, closing, signature, style, music, photo,
    lifespan_mode, lifespan_days, sent_at, deliver_at, delivered_at, reply_to_id
  ) values (
    p_correspondence_id, v_uid, trim(coalesce(p_greeting, '')), coalesce(p_body, ''), trim(coalesce(p_closing, '')),
    trim(coalesce(p_signature, '')), coalesce(p_style, '{}'::jsonb), p_music, p_photo,
    coalesce(p_lifespan_mode, 'forever'), p_lifespan_days, now(), v_deliver_at,
    case when coalesce(p_delivery, 'instant') = 'instant' then now() else null end,
    p_reply_to_id
  )
  returning * into v_letter;

  delete from public.drafts where correspondence_id = p_correspondence_id and user_id = v_uid;
  return public.letter_json(v_letter, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading starts the clock on disappearing letters
-- ---------------------------------------------------------------------------

-- Read-once letters stay readable for a 15-minute grace period (so the open
-- letter doesn't vanish mid-sentence); the app ends it early with finish_reading().
create or replace function public.mark_letter_read(p_letter_id uuid)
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
  update public.letters
  set read_at = now(),
      expires_at = case lifespan_mode
        when 'readOnce' then now() + interval '15 minutes'
        when 'fadeAfter' then now() + make_interval(days => lifespan_days)
        else null end
  where id = p_letter_id and read_at is null;
end;
$$;

create function public.finish_reading(p_letter_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_letter public.letters := public.visible_letter(p_letter_id);
begin
  if v_letter.sender_id <> v_uid and v_letter.lifespan_mode = 'readOnce' and v_letter.read_at is not null and not v_letter.faded then
    perform public.fade_letter(p_letter_id);
    return jsonb_build_object('faded', true);
  end if;
  return jsonb_build_object('faded', v_letter.faded);
end;
$$;

-- Deleting a letter also queues its photo for removal.
create or replace function public.delete_letter(p_letter_id uuid)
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
  if v_letter.photo is not null then
    insert into public.storage_cleanup (path) values (v_letter.photo->>'path') on conflict do nothing;
  end if;
  delete from public.letters where id = v_letter.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Push notification when a letter is delivered
-- ---------------------------------------------------------------------------

create function public.notify_letter_delivered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_settings jsonb;
  v_sender text;
begin
  if new.delivered_at is null or (tg_op = 'UPDATE' and old.delivered_at is not null) then
    return null;
  end if;

  select p.push_token, p.settings into v_token, v_settings
  from public.correspondence_members m
  join public.profiles p on p.id = m.user_id
  where m.correspondence_id = new.correspondence_id and m.user_id is distinct from new.sender_id;

  if v_token is null or v_token !~ '^Expo(nent)?PushToken\[[^\]]+\]$'
     or coalesce((v_settings->>'notifications')::boolean, true) = false then
    return null;
  end if;

  select name into v_sender from public.profiles where id = new.sender_id;

  begin
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := jsonb_build_object(
        'to', v_token,
        'title', 'Waffles',
        'body', format('A letter from %s has arrived ✉️', coalesce(v_sender, 'your correspondent')),
        'sound', 'default',
        'channelId', 'letters',
        'data', jsonb_build_object('letterId', new.id, 'correspondenceId', new.correspondence_id)
      ),
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
    );
  exception when others then
    -- Never let a notification problem block a delivery.
    raise warning 'push notification failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger letters_notify_delivered
  after insert or update of delivered_at on public.letters
  for each row execute function public.notify_letter_delivered();

-- ---------------------------------------------------------------------------
-- Scheduled jobs (every minute)
-- ---------------------------------------------------------------------------

create function public.run_scheduled_jobs()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivered integer;
  v_faded integer := 0;
  v_id uuid;
  v_url text;
  v_secret text;
  v_pinged boolean := false;
begin
  -- 1. Release scheduled letters (the trigger sends the push notifications).
  update public.letters set delivered_at = now()
  where delivered_at is null and deliver_at <= now();
  get diagnostics v_delivered = row_count;

  -- 2. Fade disappearing letters whose time is up.
  for v_id in
    select id from public.letters
    where not faded and lifespan_mode <> 'forever' and expires_at is not null and expires_at <= now()
  loop
    perform public.fade_letter(v_id);
    v_faded := v_faded + 1;
  end loop;

  -- 3. Ask the cleanup Edge Function to remove queued photos (and, every
  --    15 minutes, photos stranded in abandoned drafts). Needs two Vault
  --    secrets: waffles_functions_url and waffles_cron_secret.
  if exists (select 1 from public.storage_cleanup) or extract(minute from now())::int % 15 = 0 then
    begin
      select decrypted_secret into v_url from vault.decrypted_secrets where name = 'waffles_functions_url';
      select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'waffles_cron_secret';
      if v_url is not null and v_secret is not null then
        perform net.http_post(
          url := v_url || '/cleanup-photos',
          body := '{}'::jsonb,
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret)
        );
        v_pinged := true;
      end if;
    exception when others then
      raise warning 'photo cleanup ping failed: %', sqlerrm;
    end;
  end if;

  return jsonb_build_object('delivered', v_delivered, 'faded', v_faded, 'cleanupPinged', v_pinged);
end;
$$;

-- Photos to remove: queued ones, plus uploads older than 3 days that no letter
-- or draft refers to (a photo added to a draft that was then abandoned).
create function public.photos_to_clean(p_limit integer default 200)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  (select path from public.storage_cleanup order by queued_at limit p_limit)
  union
  (select o.name from storage.objects o
   where o.bucket_id = 'letter-photos'
     and o.created_at < now() - interval '3 days'
     and not exists (select 1 from public.letters l where l.photo->>'path' = o.name)
     and not exists (select 1 from public.drafts d where d.photo->>'path' = o.name)
   limit p_limit)
$$;

create function public.photos_cleaned(p_paths text[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.storage_cleanup where path = any (p_paths)
$$;

do $$
begin
  perform cron.schedule('waffles-scheduled-jobs', '* * * * *', 'select public.run_scheduled_jobs()');
exception when others then
  raise notice 'cron schedule not created: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke execute on function
  public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, text, text, integer),
  public.finish_reading(uuid),
  public.fade_letter(uuid),
  public.run_scheduled_jobs(),
  public.photos_to_clean(integer),
  public.photos_cleaned(text[]),
  public.notify_letter_delivered(),
  public.check_profile_timezone()
from public, anon, authenticated;

grant execute on function
  public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, text, text, integer),
  public.finish_reading(uuid)
to authenticated;

grant execute on function public.photos_to_clean(integer), public.photos_cleaned(text[]) to service_role;
