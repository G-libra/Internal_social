import { create } from 'zustand';
import type { SessionUser } from '@/lib/types';

interface AuthState {
  user: SessionUser | null;
  status: 'loading' | 'authed' | 'anon';
  setUser: (u: SessionUser) => void;
  clear: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  status: 'loading',
  setUser: (user) => set({ user, status: 'authed' }),
  clear: () => set({ user: null, status: 'anon' }),
}));
