import { create } from 'zustand';

let nextId = 1;

/** Pinned paper-note toasts. tone: 'info' | 'error' | 'success' */
export const useToast = create((set) => ({
  toasts: [],
  show(message, tone = 'info', durationMs = 3200) {
    const id = nextId++;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), durationMs);
  },
  dismiss(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));

export const toast = (message, tone, durationMs) => useToast.getState().show(message, tone, durationMs);
