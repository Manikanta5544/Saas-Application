import React, { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { AuthService, type User } from '../lib/auth';
import { supabase } from '../lib/supabase';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  signOutEverywhere: () => Promise<void>;
  /** True while the user arrived from a password-reset email and must choose a new password. */
  recovery: boolean;
  finishRecovery: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovery, setRecovery] = useState(false);
  const userId = useRef<string | null>(null);

  const apply = useCallback((next: User | null) => {
    userId.current = next?.id ?? null;
    setUser(next);
  }, []);

  useEffect(() => {
    AuthService.getCurrentUser().then(apply).finally(() => setLoading(false));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecovery(true);
      }
      if (event === 'SIGNED_OUT') {
        setRecovery(false);
        apply(null);
      } else if (event === 'SIGNED_IN' && session?.user && session.user.id !== userId.current) {
        // supabase-js re-emits SIGNED_IN when a tab regains focus; only reload for a different user.
        // Deferred so the callback does not call back into supabase-js while holding its lock.
        setTimeout(() => AuthService.getCurrentUser().then(apply), 0);
      }
    });
    return () => subscription.unsubscribe();
  }, [apply]);

  const signIn = async (email: string, password: string) => {
    apply(await AuthService.signIn(email, password));
  };

  const signOut = async () => {
    await AuthService.signOut();
    apply(null);
  };

  const signOutEverywhere = async () => {
    await AuthService.signOutEverywhere();
    apply(null);
  };

  const refreshUser = async () => {
    apply(await AuthService.getCurrentUser());
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut, refreshUser, signOutEverywhere, recovery, finishRecovery: () => setRecovery(false) }}>
      {children}
    </AuthContext.Provider>
  );
}

export { AuthContext };
