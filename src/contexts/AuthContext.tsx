import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOut, signInWithGoogle } from '../lib/firebase';
import { getOrCreateUserProfile, updateUserProfile } from '../lib/firestoreRepo';
import type { UserProfile } from '../types/develuv';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signIn: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  saveProfileUpdates: (
    updates: Parameters<typeof updateUserProfile>[1],
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadProfile = useCallback(async (u: User) => {
    try {
      const p = await getOrCreateUserProfile(u);
      setProfile(p);
    } catch (err) {
      console.error('Failed to load creator profile:', err);
      setAuthError('Unable to load your workspace profile.');
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        await loadProfile(nextUser);
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadProfile]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const result = await signInWithGoogle();
      if (!result.user.email) {
        throw new Error('Google sign-in did not provide an email address.');
      }
      await loadProfile(result.user);
      return result.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in was cancelled before completing.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popups were blocked by your browser. Allow popups for this site and try again.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      }
      return null;
    } finally {
      setSigningIn(false);
    }
  }, [loadProfile]);

  const signOutUser = useCallback(async () => {
    await logOut();
    setProfile(null);
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await loadProfile(user);
    }
  }, [user, loadProfile]);

  const saveProfileUpdates = useCallback(
    async (updates: Parameters<typeof updateUserProfile>[1]) => {
      if (!user) return;
      await updateUserProfile(user.uid, updates);
      await loadProfile(user);
    },
    [user, loadProfile],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        signingIn,
        authError,
        signIn,
        signOutUser,
        refreshProfile,
        saveProfileUpdates,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
