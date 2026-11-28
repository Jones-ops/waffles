// Spotify App Remote: full-track playback through the installed Spotify app
// (Premium required). Sign-in uses the Spotify SDK with our spotify-token Edge
// Function as the token swap server, so the client secret never ships.
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { AppError } from './api';

let sdk = null;
try {
  // Native module; absent on web.
  sdk = Platform.OS === 'web' ? null : require('@wwdrew/expo-spotify-sdk');
} catch {
  sdk = null;
}

const CLIENT_ID = process.env.EXPO_PUBLIC_SPOTIFY_CLIENT_ID;
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SWAP_URL = `${SUPABASE_URL}/functions/v1/spotify-token/swap`;
const REFRESH_URL = `${SUPABASE_URL}/functions/v1/spotify-token/refresh`;
const SCOPES = ['app-remote-control', 'user-read-private'];
const REFRESH_KEY = 'waffles.spotify.refresh';
const STATUS_KEY = 'waffles:spotify';

/** App Remote is possible on this build (native module present + client ID configured). */
export const remoteSupported = () => Boolean(sdk && CLIENT_ID && SUPABASE_URL && sdk.Auth.isAvailable());

/**
 * status: 'disconnected' | 'connected'
 * premium: true | false | null (unknown)
 */
export const useSpotify = create((set) => ({
  status: 'disconnected',
  premium: null,
  displayName: null,
  loaded: false,
  setState: (patch) => set(patch),
}));

let session = null; // { accessToken, expirationDate }

function persist() {
  const { status, premium, displayName } = useSpotify.getState();
  AsyncStorage.setItem(STATUS_KEY, JSON.stringify({ status, premium, displayName })).catch(() => {});
}

/** Restore the saved connection state at launch (tokens are refreshed lazily). */
export async function loadSpotifyState() {
  try {
    const raw = await AsyncStorage.getItem(STATUS_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    const hasToken = Boolean(await SecureStore.getItemAsync(REFRESH_KEY));
    useSpotify.setState({
      ...(saved && hasToken ? saved : { status: 'disconnected', premium: null, displayName: null }),
      loaded: true,
    });
  } catch {
    useSpotify.setState({ loaded: true });
  }
}

async function fetchProfile(accessToken) {
  try {
    const res = await fetch('https://api.spotify.com/v1/me', { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return { premium: null, displayName: null };
    const me = await res.json();
    return { premium: me.product === 'premium', displayName: me.display_name || null };
  } catch {
    return { premium: null, displayName: null };
  }
}

async function adopt(newSession) {
  session = { accessToken: newSession.accessToken, expirationDate: newSession.expirationDate };
  if (newSession.refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, newSession.refreshToken);
}

/** Sign in to Spotify (opens the Spotify app or a browser sheet). */
export async function connectSpotify() {
  if (!remoteSupported()) {
    throw new AppError('Spotify sign-in isn’t set up in this build yet.', 'not_configured');
  }
  try {
    await sdk.Auth.cancelPending();
    const s = await sdk.Auth.authenticate({ scopes: SCOPES, tokenSwapURL: SWAP_URL, tokenRefreshURL: REFRESH_URL });
    await adopt(s);
    const profile = await fetchProfile(s.accessToken);
    useSpotify.setState({ status: 'connected', ...profile });
    persist();
    return profile;
  } catch (err) {
    if (err?.code === 'USER_CANCELLED') return null;
    throw new AppError('Couldn’t connect to Spotify. Please try again.', err?.code || 'spotify_auth');
  }
}

export async function disconnectSpotify() {
  session = null;
  try {
    await sdk?.AppRemote.disconnect();
  } catch {
    // already disconnected
  }
  await SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => {});
  useSpotify.setState({ status: 'disconnected', premium: null, displayName: null });
  persist();
}

/** A valid access token, refreshing through the swap server when needed. */
async function accessToken() {
  if (session && session.expirationDate - 60_000 > Date.now()) return session.accessToken;
  const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  if (!refreshToken) throw new AppError('Connect Spotify in Settings to play full songs.', 'not_connected');
  try {
    const s = await sdk.Auth.refresh({ refreshToken, tokenRefreshURL: REFRESH_URL });
    await adopt(s);
    return s.accessToken;
  } catch (err) {
    if (err?.code === 'REFRESH_TOKEN_EXPIRED') {
      // Spotify refresh tokens last six months; sign in again.
      await disconnectSpotify();
      throw new AppError('Your Spotify sign-in has expired. Connect again in Settings.', 'expired');
    }
    throw new AppError('Couldn’t reach Spotify. Please try again.', 'spotify_error');
  }
}

/** Can a letter's song play through the Spotify app right now? */
export function canUseRemote() {
  const { status, premium } = useSpotify.getState();
  return remoteSupported() && status === 'connected' && premium !== false;
}

/**
 * Remote-control playback of one track.
 * Returns a controller: { start(), pause(), resume(), stop(), subscribe(cb) }.
 * start() rejects with code 'premium_required' when the account can't play on demand.
 */
export function createRemotePlayer({ uri, startAtMs = 0, loop = false }) {
  let started = false;
  let sub = null;

  const wrap = (err) => {
    if (err?.code === 'PREMIUM_REQUIRED') {
      useSpotify.setState({ premium: false });
      persist();
      return new AppError('Full songs need Spotify Premium. Playing a preview instead.', 'premium_required');
    }
    if (err instanceof AppError) return err;
    return new AppError('Couldn’t play through Spotify.', err?.code || 'spotify_error');
  };

  return {
    async start() {
      try {
        const token = await accessToken();
        try {
          await sdk.AppRemote.connect(token);
        } catch (err) {
          if (err?.code !== 'CONNECTION_FAILED') throw err;
          // Spotify is suspended in the background: wake it, start the track, connect.
          await sdk.AppRemote.authorizeAndPlay(token, uri);
        }
        await sdk.Player.play(sdk.SpotifyURI.from(uri));
        if (startAtMs > 0) await sdk.Player.seekTo(startAtMs);
        await sdk.Player.setRepeatMode(loop ? 1 : 0).catch(() => {});
        started = true;
      } catch (err) {
        throw wrap(err);
      }
    },
    async pause() {
      if (started) await sdk.Player.pause().catch(() => {});
    },
    async resume() {
      try {
        if (!started) return this.start();
        await sdk.Player.resume();
      } catch (err) {
        throw wrap(err);
      }
    },
    /** Called when the reader leaves the letter. */
    async stop() {
      sub?.remove();
      sub = null;
      if (started) {
        await sdk.Player.pause().catch(() => {});
        await sdk.Player.setRepeatMode(0).catch(() => {});
      }
      await sdk.AppRemote.disconnect().catch(() => {});
    },
    /** cb({ isPlaying, positionMs, durationMs, isOurTrack }) */
    subscribe(cb) {
      sub?.remove();
      sub = sdk.Player.addListener('playerStateChange', (state) => {
        cb({
          isPlaying: !state.isPaused,
          positionMs: state.playbackPosition,
          durationMs: state.track?.duration,
          isOurTrack: state.track?.uri === uri,
        });
      });
    },
  };
}
