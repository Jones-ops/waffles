import { create } from 'zustand';

/** An invite code that arrived by deep link (waffles://join/ABC123), waiting for the user to be signed in. */
export const usePendingJoin = create((set) => ({
  code: null,
  setCode: (code) => set({ code }),
  clear: () => set({ code: null }),
}));

const CODE_RX = /join\/([A-Za-z0-9]{6})/;

export function joinCodeFromUrl(url) {
  if (!url) return null;
  const match = CODE_RX.exec(url);
  return match ? match[1].toUpperCase() : null;
}
