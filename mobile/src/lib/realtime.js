import { useEffect } from 'react';
import { supabase } from './supabase';
import { queryClient, keys } from './queryClient';
import { haptics } from './haptics';
import { toast } from '../store/toast';

/**
 * Live updates via Supabase Realtime. Row-level security applies, so each
 * person only receives changes to letters they can see.
 *  - New letter from the partner → toast + haptic, refresh desk & mailbox
 *  - Letter read / changed / deleted → refresh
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

        if (payload.eventType === 'INSERT' && row.sender_id !== userId) {
          const desk = queryClient.getQueryData(keys.desk) || [];
          const name = desk.find((c) => c.id === correspondenceId)?.partner?.name;
          haptics.medium();
          toast(name ? `A letter from ${name} has arrived ✉️` : 'A letter has arrived ✉️', 'success');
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
