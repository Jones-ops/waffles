// Song search through the spotify-search Edge Function (the client secret
// stays on the server).
import { supabase } from './supabase';
import { AppError, OFFLINE_MESSAGE } from './api';

async function invoke(body) {
  let result;
  try {
    result = await supabase.functions.invoke('spotify-search', { body });
  } catch {
    throw new AppError(OFFLINE_MESSAGE, 'offline');
  }
  if (result.error) {
    let message = 'Couldn’t reach Spotify. Please try again.';
    let code = 'spotify_error';
    try {
      const payload = await result.error.context?.json?.();
      if (payload?.error?.message) message = payload.error.message;
      if (payload?.error?.code) code = payload.error.code;
    } catch {
      if (/fetch|network/i.test(result.error.message || '')) {
        message = OFFLINE_MESSAGE;
        code = 'offline';
      }
    }
    throw new AppError(message, code);
  }
  return result.data;
}

/** → { tracks: Track[], nextOffset: number | null } */
export const searchTracks = (q, offset = 0) => invoke({ q, offset });

/** → Track */
export const getTrack = async (trackId) => (await invoke({ trackId })).track;

/** The metadata a letter stores (never audio). */
export function toLetterMusic(track, { startAtMs = 0, loop = false } = {}) {
  return {
    spotifyTrackId: track.spotifyTrackId,
    spotifyUri: track.spotifyUri,
    title: track.title,
    artist: track.artist,
    ...(track.albumArtUrl ? { albumArtUrl: track.albumArtUrl } : {}),
    durationMs: track.durationMs,
    startAtMs: Math.max(0, Math.min(Math.round(startAtMs), (track.durationMs || 1) - 1)),
    loop,
  };
}

export function formatTime(ms) {
  const total = Math.max(0, Math.floor((ms || 0) / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export const spotifyWebUrl = (trackId) => `https://open.spotify.com/track/${trackId}`;
