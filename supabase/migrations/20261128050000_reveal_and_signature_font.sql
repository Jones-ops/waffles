-- The sender chooses how the letter reveals itself to the reader, and
-- (optionally) a separate handwriting for the signature.
--   reveal         inkBleed (default) | handwritten | fade | none
--   signatureFont  auto (default: a flowing script that differs from the body) | any handwriting font

create or replace function public.is_valid_style(s jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(s) = 'object'
    and coalesce(s->>'font', 'caveat') in ('caveat', 'homemadeApple', 'dancingScript', 'indieFlower', 'shadowsIntoLight', 'reenieBeanie')
    and coalesce(s->>'signatureFont', 'auto') in ('auto', 'caveat', 'homemadeApple', 'dancingScript', 'indieFlower', 'shadowsIntoLight', 'reenieBeanie')
    and coalesce(s->>'inkColor', 'navy') in ('black', 'navy', 'sepia', 'forest', 'burgundy', 'violet')
    and coalesce(s->>'paper', 'cream') in ('cream', 'lined', 'grid', 'parchment', 'aged')
    and coalesce(s->>'fontSize', 'medium') in ('small', 'medium', 'large')
    and coalesce(s->>'reveal', 'inkBleed') in ('inkBleed', 'handwritten', 'fade', 'none')
    and coalesce(jsonb_typeof(s->'naturalEffect'), 'boolean') = 'boolean'
$$;

create or replace function public.normalize_style(s jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'font', coalesce(s->>'font', 'caveat'),
    'signatureFont', coalesce(s->>'signatureFont', 'auto'),
    'inkColor', coalesce(s->>'inkColor', 'navy'),
    'paper', coalesce(s->>'paper', 'cream'),
    'fontSize', coalesce(s->>'fontSize', 'medium'),
    'reveal', coalesce(s->>'reveal', 'inkBleed'),
    'naturalEffect', coalesce((s->>'naturalEffect')::boolean, true)
  )
$$;
