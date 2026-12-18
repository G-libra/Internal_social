import { create } from 'zustand';

export interface ToastItem { id: number; kind: 'success' | 'error' | 'info'; text: string }
interface UiState {
  toasts: ToastItem[];
  push: (kind: ToastItem['kind'], text: string) => void;
  dismiss: (id: number) => void;
  online: Set<string>;
  setOnline: (id: string, on: boolean) => void;
  seedOnline: (ids: string[]) => void;
  typing: Record<string, Record<string, number>>; // conversationId -> userId -> expiresAt
  setTyping: (c: string, u: string, on: boolean) => void;
  composerOpen: boolean;
  openComposer: (o: boolean) => void;
}
let seq = 0;

export const useUi = create<UiState>((set) => ({
  toasts: [],
  push: (kind, text) => {
    const id = ++seq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 6000 : 3500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  online: new Set(),
  setOnline: (id, on) => set((s) => { const n = new Set(s.online); if (on) n.add(id); else n.delete(id); return { online: n }; }),
  seedOnline: (ids) => set({ online: new Set(ids) }),
  typing: {},
  setTyping: (c, u, on) => set((s) => {
    const conv = { ...(s.typing[c] ?? {}) };
    if (on) conv[u] = Date.now() + 5000; else delete conv[u];
    return { typing: { ...s.typing, [c]: conv } };
  }),
  composerOpen: false,
  openComposer: (composerOpen) => set({ composerOpen }),
}));

export const toast = {
  success: (t: string) => useUi.getState().push('success', t),
  error: (t: string) => useUi.getState().push('error', t),
  info: (t: string) => useUi.getState().push('info', t),
};
