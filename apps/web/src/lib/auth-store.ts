// طبق بخش ۴ سند — store احراز هویت با Zustand + persist (localStorage)
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Role, User } from "./types";
import { clearChatLocalStateForUser } from "./chat-offline-store";
import { clearKioskStationBinding } from "./kiosk-operator-store";

interface AuthState {
  token: string | null;
  user: User | null;
  sessionEpoch: number;
  setAuth: (token: string, user: User) => void;
  updateUser: (user: Partial<User>) => void;
  logout: () => void;
  hasRole: (...roles: Role[]) => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      sessionEpoch: 0,
      setAuth: (token, user) => {
        const prevId = get().user?.id;
        if (prevId && prevId !== user.id) {
          clearKioskStationBinding(prevId);
        }
        set((s) => ({ token, user, sessionEpoch: s.sessionEpoch + 1 }));
      },
      updateUser: (user) =>
        set((s) => (s.user ? { user: { ...s.user, ...user } } : s)),
      logout: () => {
        const prevId = get().user?.id;
        if (prevId) {
          try {
            clearChatLocalStateForUser(prevId);
          } catch {
            /* ignore storage errors on SSR/locked mode */
          }
        }
        clearKioskStationBinding();
        set((s) => ({ token: null, user: null, sessionEpoch: s.sessionEpoch + 1 }));
      },
      hasRole: (...roles) => {
        const u = get().user;
        return !!u && roles.includes(u.role);
      },
    }),
    {
      name: "auto-parts-auth",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ token: s.token, user: s.user }),
    }
  )
);

useAuthStore.subscribe((state, prevState) => {
  const identityChanged =
    state.token !== prevState.token ||
    (state.user?.id ?? null) !== (prevState.user?.id ?? null);
  if (identityChanged && state.sessionEpoch === prevState.sessionEpoch) {
    useAuthStore.setState({ sessionEpoch: state.sessionEpoch + 1 });
  }
});
