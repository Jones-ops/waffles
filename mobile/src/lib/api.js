import { supabase } from './supabase';

/** An error whose message is safe to show the user. `code` comes from the database function's HINT. */
export class AppError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

export const OFFLINE_MESSAGE = 'The post office is closed. Check your connection.';

function toAppError(error) {
  if (!error) return new AppError('Something went wrong at the post office.');
  const message = error.message || '';
  if (/network request failed|failed to fetch|fetch failed|timeout/i.test(message)) {
    return new AppError(OFFLINE_MESSAGE, 'offline');
  }
  // Our database functions raise friendly messages with a hint code.
  if (error.hint && error.code === 'P0001') return new AppError(message, error.hint);
  if (error.code === 'PGRST301' || /jwt/i.test(message)) {
    return new AppError('Please sign in again.', 'unauthorized');
  }
  return new AppError(message || 'Something went wrong at the post office.', error.code);
}

async function rpc(fn, args) {
  let result;
  try {
    result = await supabase.rpc(fn, args);
  } catch (err) {
    throw toAppError(err);
  }
  if (result.error) throw toAppError(result.error);
  return result.data;
}

async function table(promise) {
  let result;
  try {
    result = await promise;
  } catch (err) {
    throw toAppError(err);
  }
  if (result.error) throw toAppError(result.error);
  return result.data;
}

// ---- Auth -------------------------------------------------------------------

export async function signUp({ name, email, password }) {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { name: name.trim() } },
  });
  if (error) throw authError(error);
  // With email confirmation on, there is no session until the link is clicked.
  return { needsConfirmation: !data.session };
}

export async function signIn({ email, password }) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw authError(error);
}

/** Permanently delete the signed-in account (via the delete-account Edge Function). */
export async function deleteAccount() {
  let result;
  try {
    result = await supabase.functions.invoke('delete-account', { body: { confirm: 'DELETE' } });
  } catch (err) {
    throw toAppError(err);
  }
  if (result.error) throw new AppError('Couldn’t delete your account. Please try again.', 'delete_failed');
}

export async function signOut() {
  await supabase.auth.signOut();
}

function authError(error) {
  const msg = error.message || '';
  if (/invalid login credentials/i.test(msg)) return new AppError('That email and password don’t match.', 'bad_credentials');
  if (/already registered|already exists/i.test(msg)) return new AppError('An account with that email already exists.', 'email_taken');
  if (/email not confirmed/i.test(msg)) return new AppError('Please confirm your email first. Check your inbox.', 'unconfirmed');
  if (/password/i.test(msg)) return new AppError('Passwords need at least 8 characters.', 'weak_password');
  if (/rate limit/i.test(msg)) return new AppError('Too many attempts. Rest your pen and try again shortly.', 'rate_limited');
  return toAppError(error);
}

// ---- Profile ----------------------------------------------------------------

export async function fetchProfile(userId) {
  return table(supabase.from('profiles').select('id, name, settings, timezone, created_at').eq('id', userId).single());
}

export function updateProfile(userId, patch) {
  return table(supabase.from('profiles').update(patch).eq('id', userId));
}

// ---- Correspondences ------------------------------------------------------------

export const listCorrespondences = () => rpc('list_correspondences');
export const createCorrespondence = () => rpc('create_correspondence');
export const joinCorrespondence = (code) => rpc('join_correspondence', { p_code: code });
export const leaveCorrespondence = (id) => rpc('leave_correspondence', { p_correspondence_id: id });

// ---- Letters --------------------------------------------------------------------

export function listLetters({ correspondenceId, filter = 'all', query = '', cursor = null, limit = 20 }) {
  return rpc('list_letters', {
    p_correspondence_id: correspondenceId,
    p_filter: filter,
    p_query: query || null,
    p_cursor_sent_at: cursor ? cursor.sentAt : null,
    p_cursor_id: cursor ? cursor.id : null,
    p_limit: limit,
  });
}

export const getLetter = (id) => rpc('get_letter', { p_letter_id: id });

export function sendLetter({
  correspondenceId,
  content,
  style,
  music = null,
  replyToId = null,
  photo = null,
  delivery = 'instant',
  lifespan = { mode: 'forever' },
  clientId = null,
}) {
  return rpc('send_letter', {
    p_correspondence_id: correspondenceId,
    p_greeting: content.greeting || '',
    p_body: content.body || '',
    p_closing: content.closing || '',
    p_signature: content.signature || '',
    p_style: style,
    p_music: music,
    p_reply_to_id: replyToId,
    p_photo: photo ? { path: photo.path, width: photo.width, height: photo.height } : null,
    p_delivery: delivery,
    p_lifespan_mode: lifespan.mode,
    p_lifespan_days: lifespan.mode === 'fadeAfter' ? lifespan.days : null,
    p_client_id: clientId,
  });
}

export const markLetterRead = (id) => rpc('mark_letter_read', { p_letter_id: id });
/** Ends a read-once letter as the reader closes it. */
export const finishReading = (id) => rpc('finish_reading', { p_letter_id: id });
export const setLetterFavorite = (id, favorite) => rpc('set_letter_favorite', { p_letter_id: id, p_favorite: favorite });
export const setLetterKept = (id, kept) => rpc('set_letter_kept', { p_letter_id: id, p_kept: kept });
export const deleteLetter = (id) => rpc('delete_letter', { p_letter_id: id });

// ---- Drafts ----------------------------------------------------------------------

export async function fetchDraft(correspondenceId, userId) {
  const rows = await table(
    supabase.from('drafts').select('*').eq('correspondence_id', correspondenceId).eq('user_id', userId).limit(1)
  );
  return rows[0] || null;
}

export function saveDraft({ correspondenceId, userId, content, style, replyToId, photo, music, delivery, lifespan, updatedAt }) {
  return table(
    supabase.from('drafts').upsert({
      correspondence_id: correspondenceId,
      user_id: userId,
      content,
      style,
      reply_to_id: replyToId || null,
      photo: photo ? { path: photo.path, width: photo.width, height: photo.height } : null,
      music: music || null,
      delivery: delivery || 'instant',
      lifespan: lifespan || { mode: 'forever' },
      updated_at: updatedAt,
    })
  );
}

export function deleteDraft(correspondenceId, userId) {
  return table(supabase.from('drafts').delete().eq('correspondence_id', correspondenceId).eq('user_id', userId));
}
