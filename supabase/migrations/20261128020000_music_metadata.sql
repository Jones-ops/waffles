-- Tighten song metadata on letters and drafts.
-- Album art may only come from Spotify's image CDN, so a letter can't make the
-- reader's phone load an arbitrary URL (e.g. a tracking pixel). Text fields and
-- times are bounded.

create or replace function public.is_valid_music(m jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select m is null or (
    jsonb_typeof(m) = 'object'
    and (m->>'spotifyTrackId') ~ '^[A-Za-z0-9]{10,40}$'
    and (m->>'spotifyUri') = 'spotify:track:' || (m->>'spotifyTrackId')
    and coalesce(char_length(m->>'title'), 0) <= 300
    and coalesce(char_length(m->>'artist'), 0) <= 300
    and (m->'albumArtUrl' is null or jsonb_typeof(m->'albumArtUrl') = 'null'
         or (m->>'albumArtUrl') ~ '^https://i\.scdn\.co/image/[A-Za-z0-9]{10,80}$')
    and (m->'durationMs' is null or (jsonb_typeof(m->'durationMs') = 'number' and (m->>'durationMs')::numeric between 0 and 86400000))
    and coalesce(jsonb_typeof(m->'startAtMs'), 'number') = 'number'
    and coalesce((m->>'startAtMs')::numeric, 0) >= 0
    and (m->'durationMs' is null or coalesce((m->>'startAtMs')::numeric, 0) < (m->>'durationMs')::numeric)
    and coalesce(jsonb_typeof(m->'loop'), 'boolean') = 'boolean'
  )
$$;
