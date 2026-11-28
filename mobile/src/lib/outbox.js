// Offline outbox. A letter sealed without a connection waits here and is
// posted when the connection (or the app) comes back. Each letter carries a
// client id, so a retry after a lost response never posts it twice.
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { create } from 'zustand';
import { sendLetter } from './api';
import { queryClient, keys } from './queryClient';
import { toast } from '../store/toast';

const keyFor = (userId) => `waffles:outbox:${userId}`;

export const useOutbox = create(() => ({ userId: null, items: [] }));

async function save(items) {
  const { userId } = useOutbox.getState();
  useOutbox.setState({ items });
  if (userId) await AsyncStorage.setItem(keyFor(userId), JSON.stringify(items)).catch(() => {});
}

/** Queue a letter. item: { clientId, correspondenceId, partnerName, letter: sendLetter args } */
export async function enqueue(item) {
  const items = useOutbox.getState().items.filter((i) => i.clientId !== item.clientId);
  await save([...items, { ...item, queuedAt: new Date().toISOString() }]);
}

/** Put a letter the server refused back into the composer's local draft. */
async function restoreDraft(item) {
  const key = `waffles:draft:${item.correspondenceId}`;
  if (await AsyncStorage.getItem(key)) return; // don't overwrite a newer draft
  const l = item.letter;
  await AsyncStorage.setItem(
    key,
    JSON.stringify({
      content: l.content,
      style: l.style,
      music: l.music || null,
      photo: l.photo || null,
      replyToId: l.replyToId || null,
      delivery: l.delivery || 'instant',
      lifespan: l.lifespan || { mode: 'forever' },
      updatedAt: new Date().toISOString(),
    })
  );
}

let flushing = false;

/** Try to post everything waiting. Stops at the first sign of being offline. */
export async function flushOutbox() {
  if (flushing || !useOutbox.getState().userId) return;
  flushing = true;
  try {
    for (const item of [...useOutbox.getState().items]) {
      try {
        await sendLetter({ ...item.letter, correspondenceId: item.correspondenceId, clientId: item.clientId });
        await save(useOutbox.getState().items.filter((i) => i.clientId !== item.clientId));
        toast(`Your letter${item.partnerName ? ` to ${item.partnerName}` : ''} has been posted ✉️`, 'success');
        queryClient.invalidateQueries({ queryKey: keys.lettersOf(item.correspondenceId) });
        queryClient.invalidateQueries({ queryKey: keys.desk });
      } catch (err) {
        if (err.code === 'offline') break; // still no connection: try again later
        await save(useOutbox.getState().items.filter((i) => i.clientId !== item.clientId));
        await restoreDraft(item);
        toast(`A letter couldn’t be posted: ${err.message} It’s back in your drafts.`, 'error', 6000);
      }
    }
  } finally {
    flushing = false;
  }
}

let unsubscribe = null;

/** Load this user's outbox and post it whenever the connection or the app comes back. */
export async function startOutbox(userId) {
  unsubscribe?.();
  unsubscribe = null;
  if (!userId) {
    useOutbox.setState({ userId: null, items: [] });
    return;
  }
  let items = [];
  try {
    items = JSON.parse((await AsyncStorage.getItem(keyFor(userId))) || '[]');
  } catch {
    items = [];
  }
  useOutbox.setState({ userId, items });

  const net = NetInfo.addEventListener((s) => s.isConnected && flushOutbox());
  const app = AppState.addEventListener('change', (s) => s === 'active' && flushOutbox());
  unsubscribe = () => {
    net();
    app.remove();
  };
  flushOutbox();
}
