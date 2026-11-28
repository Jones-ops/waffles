-- A sender can tuck one photo into a letter.
--
-- Photos live in the private "letter-photos" bucket at
--   <correspondence_id>/<sender_id>/<random uuid>.jpg
-- Only the two members of that correspondence can read them (via short-lived
-- signed URLs), only the sender can upload into their own folder, and a photo
-- can't be deleted once it has been sent with a letter.

create function public.is_valid_photo(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and (p->>'path') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and jsonb_typeof(p->'width') = 'number' and (p->>'width')::numeric between 1 and 10000
    and jsonb_typeof(p->'height') = 'number' and (p->>'height')::numeric between 1 and 10000
  )
$$;

alter table public.letters add column photo jsonb check (public.is_valid_photo(photo));
alter table public.drafts add column photo jsonb check (public.is_valid_photo(photo));

-- ---------------------------------------------------------------------------
-- Storage bucket and policies
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('letter-photos', 'letter-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- Folder 1 of a photo path is the correspondence id; folder 2 is the sender.
create function public.photo_correspondence_member(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_folder text := split_part(p_name, '/', 1);
begin
  if v_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.is_member(v_folder::uuid);
end;
$$;

create function public.photo_is_sent(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.letters where photo->>'path' = p_name)
$$;

create policy "members view letter photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'letter-photos' and public.photo_correspondence_member(name));

create policy "senders upload into their own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'letter-photos'
    and split_part(name, '/', 2) = (select auth.uid())::text
    and public.photo_correspondence_member(name)
  );

create policy "senders remove unsent photos" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'letter-photos'
    and split_part(name, '/', 2) = (select auth.uid())::text
    and not public.photo_is_sent(name)
  );

-- ---------------------------------------------------------------------------
-- Letters carry the photo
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
      'music', l.music,
      'hasMusic', l.music is not null,
      'hasPhoto', l.photo is not null and not l.faded,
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
      'greeting', l.greeting, 'body', l.body, 'closing', l.closing, 'signature', l.signature, 'photo', l.photo)
    else '{}'::jsonb end
  from (select 1) as one_row
  left join public.letter_marks m on m.letter_id = l.id and m.user_id = (select auth.uid())
$$;

drop function public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid);

create function public.send_letter(
  p_correspondence_id uuid,
  p_greeting text,
  p_body text,
  p_closing text,
  p_signature text,
  p_style jsonb default '{}'::jsonb,
  p_music jsonb default null,
  p_reply_to_id uuid default null,
  p_photo jsonb default null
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

  insert into public.letters (
    correspondence_id, sender_id, greeting, body, closing, signature, style, music, photo,
    lifespan_mode, sent_at, deliver_at, delivered_at, reply_to_id
  ) values (
    p_correspondence_id, v_uid, trim(coalesce(p_greeting, '')), coalesce(p_body, ''), trim(coalesce(p_closing, '')),
    trim(coalesce(p_signature, '')), coalesce(p_style, '{}'::jsonb), p_music, p_photo,
    'forever', now(), now(), now(), p_reply_to_id
  )
  returning * into v_letter;

  delete from public.drafts where correspondence_id = p_correspondence_id and user_id = v_uid;
  return public.letter_json(v_letter, true);
end;
$$;

revoke execute on function public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb) from public, anon;
revoke execute on function public.is_valid_photo(jsonb), public.photo_correspondence_member(text), public.photo_is_sent(text) from public, anon;
grant execute on function
  public.send_letter(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb),
  public.is_valid_photo(jsonb),
  public.photo_correspondence_member(text),
  public.photo_is_sent(text)
to authenticated;
