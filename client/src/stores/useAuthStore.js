import { create } from 'zustand';

export const useAuthStore = create((set) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  authStatus: 'idle', // 'idle' | 'checking' | 'authenticated' | 'unauthenticated'
  setAuthStatus: (authStatus) => set({ authStatus }),
  setSession: ({ user, accessToken }) => {
    const authenticated = Boolean(user && accessToken);
    set({
      user: user ?? null,
      accessToken: accessToken ?? null,
      isAuthenticated: authenticated,
      authStatus: authenticated ? 'authenticated' : 'unauthenticated',
    });
  },
  clearSession: () =>
    set({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      authStatus: 'unauthenticated',
    }),
}));
