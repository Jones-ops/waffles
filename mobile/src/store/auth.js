import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { fetchProfile } from '../lib/api';

/**
 * Auth state. `status`: 'loading' while the stored session is restored,
 * then 'signedIn' or 'signedOut'.
 */
export const useAuth = create((set, get) => ({
  status: 'loading',
  session: null,
  user: null,
  profile: null,

  async loadProfile() {
    const user = get().user;
    if (!user) return;
    try {
      set({ profile: await fetchProfile(user.id) });
    } catch {
      // Profile is cosmetic (name); keep going offline.
    }
  },
}));

let started = false;

/** Restore the saved session and follow sign-in / sign-out events. Call once at launch. */
export function startAuthListener() {
  if (started) return;
  started = true;

  const apply = (session) => {
    const prevUserId = useAuth.getState().user?.id;
    useAuth.setState({
      session,
      user: session?.user ?? null,
      status: session ? 'signedIn' : 'signedOut',
      ...(session ? {} : { profile: null }),
    });
    if (session && session.user.id !== prevUserId) useAuth.getState().loadProfile();
  };

  supabase.auth
    .getSession()
    .then(({ data }) => apply(data.session))
    .catch(() => apply(null));

  supabase.auth.onAuthStateChange((_event, session) => {
    // Supabase recommends not awaiting other Supabase calls inside this callback.
    setTimeout(() => apply(session), 0);
  });
}
