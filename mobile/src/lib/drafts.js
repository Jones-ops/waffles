import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchDraft, saveDraft, deleteDraft } from './api';
import { DEFAULT_STYLE } from '../theme/stationery';

const AUTOSAVE_MS = 2000;
const localKey = (correspondenceId) => `waffles:draft:${correspondenceId}`;

const EMPTY_CONTENT = { greeting: '', body: '', closing: '', signature: '' };

function normalize(draft) {
  return {
    content: { ...EMPTY_CONTENT, ...(draft?.content || {}) },
    style: { ...DEFAULT_STYLE, ...(draft?.style || {}) },
    replyToId: draft?.replyToId ?? draft?.reply_to_id ?? null,
    photo: draft?.photo ?? null,
    music: draft?.music ?? null,
    delivery: draft?.delivery ?? 'instant',
    lifespan: draft?.lifespan ?? { mode: 'forever' },
    updatedAt: draft?.updatedAt ?? draft?.updated_at ?? null,
  };
}

const isEmpty = (d) => !d.content.body.trim() && !d.content.greeting.trim() && !d.content.closing.trim() && !d.photo && !d.music;

/**
 * Draft state for the composer.
 *  - Saves to the phone every 2 s while there are changes (works offline).
 *  - Syncs to Supabase on the same tick when it can; failures retry next tick.
 *  - On open, picks whichever copy (phone or server) was edited last.
 */
export function useDraft({ correspondenceId, userId, defaults }) {
  const [draft, setDraft] = useState(null); // null while loading
  const dirtyLocal = useRef(false);
  const dirtyRemote = useRef(false);
  const latest = useRef(null);
  const syncing = useRef(false);

  // Load
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [localRaw, remote] = await Promise.all([
        AsyncStorage.getItem(localKey(correspondenceId)).catch(() => null),
        fetchDraft(correspondenceId, userId).catch(() => null),
      ]);
      const local = localRaw ? normalize(JSON.parse(localRaw)) : null;
      const server = remote ? normalize(remote) : null;
      let chosen = local || server;
      if (local && server) {
        chosen = new Date(server.updatedAt) > new Date(local.updatedAt) ? server : local;
      }
      chosen = chosen ? { ...chosen } : normalize(null);
      // Fill defaults (e.g. "Dear Ben,", reply target) into a fresh draft.
      if (defaults) {
        if (isEmpty(chosen)) chosen.content = { ...chosen.content, ...defaults.content };
        if (defaults.replyToId) chosen.replyToId = defaults.replyToId;
      }
      if (!cancelled) {
        latest.current = chosen;
        setDraft(chosen);
      }
    })();
    return () => {
      cancelled = true;
    };
    // defaults are only read on first load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [correspondenceId, userId]);

  const flush = useCallback(async () => {
    const d = latest.current;
    if (!d) return;
    if (dirtyLocal.current) {
      dirtyLocal.current = false;
      await AsyncStorage.setItem(localKey(correspondenceId), JSON.stringify(d)).catch(() => {
        dirtyLocal.current = true;
      });
    }
    if (dirtyRemote.current && !syncing.current) {
      dirtyRemote.current = false;
      syncing.current = true;
      try {
        await saveDraft({ correspondenceId, userId, ...d });
      } catch {
        dirtyRemote.current = true; // offline: try again on the next tick
      } finally {
        syncing.current = false;
      }
    }
  }, [correspondenceId, userId]);

  // Autosave tick
  useEffect(() => {
    const t = setInterval(flush, AUTOSAVE_MS);
    return () => {
      clearInterval(t);
      flush();
    };
  }, [flush]);

  const update = useCallback((patch) => {
    setDraft((prev) => {
      const next = {
        ...prev,
        ...patch,
        content: { ...prev.content, ...(patch.content || {}) },
        style: { ...prev.style, ...(patch.style || {}) },
        updatedAt: new Date().toISOString(),
      };
      latest.current = next;
      dirtyLocal.current = true;
      dirtyRemote.current = true;
      return next;
    });
  }, []);

  /** After sending: the server already deleted its copy; clear the phone's. */
  const discard = useCallback(async () => {
    dirtyLocal.current = false;
    dirtyRemote.current = false;
    latest.current = null;
    await AsyncStorage.removeItem(localKey(correspondenceId)).catch(() => {});
    await deleteDraft(correspondenceId, userId).catch(() => {});
  }, [correspondenceId, userId]);

  return { draft, update, flush, discard };
}
