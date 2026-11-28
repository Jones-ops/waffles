-- Step 5: safe offline sending and the correspondence "book" export.
--
-- Letters written offline wait in the phone's outbox and are sent when the
-- connection returns. Each carries a client-generated id, so a retry after a
-- lost response returns the letter that was already posted instead of
-- posting it twice.

alter table public.letters add column client_id uuid;
create unique index letters_sender_client_id_idx on public.letters (sender_id, client_id) where client_id is not null;

drop function public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, text, text, integer);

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
  p_lifespan_days integer default null,
  p_client_id uuid default null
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
  -- Already posted (a retry from the outbox): return the existing letter.
  if p_client_id is not null then
    select * into v_letter from public.letters where sender_id = v_uid and client_id = p_client_id;
    if found then
      return public.letter_json(v_letter, true) || jsonb_build_object('duplicate', true);
    end if;
  end if;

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
    lifespan_mode, lifespan_days, sent_at, deliver_at, delivered_at, reply_to_id, client_id
  ) values (
    p_correspondence_id, v_uid, trim(coalesce(p_greeting, '')), coalesce(p_body, ''), trim(coalesce(p_closing, '')),
    trim(coalesce(p_signature, '')), coalesce(p_style, '{}'::jsonb), p_music, p_photo,
    coalesce(p_lifespan_mode, 'forever'), p_lifespan_days, now(), v_deliver_at,
    case when coalesce(p_delivery, 'instant') = 'instant' then now() else null end,
    p_reply_to_id, p_client_id
  )
  returning * into v_letter;

  delete from public.drafts where correspondence_id = p_correspondence_id and user_id = v_uid;
  return public.letter_json(v_letter, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Export: every letter kept forever, oldest first, with text, for the PDF book.
-- Disappearing letters are never exported. Runs as the caller (RLS applies).
-- ---------------------------------------------------------------------------

create function public.export_correspondence(p_correspondence_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_partner text;
  v_me text;
begin
  if not public.is_member(p_correspondence_id) then
    raise exception 'That correspondence isn’t in your desk.' using errcode = 'P0001', hint = 'not_found';
  end if;
  select name into v_me from public.profiles where id = v_uid;
  select p.name into v_partner
  from public.correspondence_members m join public.profiles p on p.id = m.user_id
  where m.correspondence_id = p_correspondence_id and m.user_id <> v_uid;

  return jsonb_build_object(
    'me', v_me,
    'partner', v_partner,
    'letters', coalesce((
      select jsonb_agg(public.letter_json(l, true) order by l.delivered_at, l.id)
      from public.letters l
      where l.correspondence_id = p_correspondence_id
        and l.lifespan_mode = 'forever'
        and not l.faded
        and l.delivered_at is not null and l.delivered_at <= now()
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function
  public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, text, text, integer, uuid),
  public.export_correspondence(uuid)
from public, anon;
grant execute on function
  public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, text, text, integer, uuid),
  public.export_correspondence(uuid)
to authenticated;
