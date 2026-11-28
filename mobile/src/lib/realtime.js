import { useEffect } from 'react';
import { supabase } from './supabase';
import { queryClient, keys } from './queryClient';
import { haptics } from './haptics';
import { playSound } from './sounds';
import { toast } from '../store/toast';

// ---- Tiny event bus (the mailbox listens for arrivals to play the mail-slot drop)
const listeners = new Set();
export function onLetterArrived(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const announced = new Set();

/** Is this change a letter reaching me just now? (Instant letters arrive as INSERT, scheduled ones as UPDATE.) */
function isArrival(payload, userId) {
  const row = payload.new;
  if (!row || !row.id || row.sender_id === userId || !row.delivered_at || row.read_at || row.faded) return false;
  if (payload.eventType === 'INSERT') return true;
  // A scheduled letter released by the job: delivered moments ago.
  return payload.eventType === 'UPDATE' && Date.now() - new Date(row.delivered_at).getTime() < 90_000;
}

/**
 * Live updates via Supabase Realtime. Row-level security applies, so each
 * person only receives changes to letters they can see.
 *  - A letter arrives → toast + haptic + sound, mail-slot drop in the open mailbox
 *  - Letter read / faded / deleted → refresh
 *  - Partner joined or left → refresh desk
 */
export function useRealtime(userId) {
  useEffect(() => {
    if (!userId) return undefined;

    const channel = supabase
      .channel(`waffles:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'letters' }, (payload) => {
        const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
        const correspondenceId = row?.correspondence_id;

        if (isArrival(payload, userId) && !announced.has(row.id)) {
          announced.add(row.id);
          const desk = queryClient.getQueryData(keys.desk) || [];
          const name = desk.find((c) => c.id === correspondenceId)?.partner?.name;
          haptics.medium();
          playSound('mailDrop');
          toast(name ? `A letter from ${name} has arrived ✉️` : 'A letter has arrived ✉️', 'success');
          listeners.forEach((fn) => fn({ letterId: row.id, correspondenceId }));
        }

        queryClient.invalidateQueries({ queryKey: keys.desk });
        if (correspondenceId) queryClient.invalidateQueries({ queryKey: keys.lettersOf(correspondenceId) });
        else queryClient.invalidateQueries({ queryKey: ['letters'] });
        if (row?.id) queryClient.invalidateQueries({ queryKey: keys.letter(row.id) });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'correspondence_members' }, () => {
        queryClient.invalidateQueries({ queryKey: keys.desk });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);
}
