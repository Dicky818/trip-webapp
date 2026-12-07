import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  connectGitHubRepo,
  ensureIndexLoaded,
  flushPendingGitHubWrites,
  getAuthConfig,
  GitHubAuthConfig,
  resetRemoteSyncFlags,
  setAuthConfig,
  startLocalOnlySession,
} from '../lib/githubStorage';

export interface AppUser {
  id: string;
  email: string;
  user_metadata: {
    full_name: string;
    avatar_url?: string;
  };
}

interface AuthContextType {
  user: AppUser | null;
  authConfig: GitHubAuthConfig | null;
  loading: boolean;
  signInWithGitHub: (token: string, repoName: string) => Promise<void>;
  signInLocally: (displayName?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  authConfig: null,
  loading: true,
  signInWithGitHub: async () => {},
  signInLocally: async () => {},
  signOut: async () => {},
});

function toAppUser(config: GitHubAuthConfig | null): AppUser | null {
  if (!config) return null;
  return {
    id: config.user.id,
    email: config.user.email,
    user_metadata: {
      full_name: config.user.name || config.user.login,
      avatar_url: config.user.avatarUrl || undefined,
    },
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authConfig, setConfigState] = useState<GitHubAuthConfig | null>(() => getAuthConfig());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const existing = getAuthConfig();
    setConfigState(existing);
    if (existing) {
      void ensureIndexLoaded().finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const signInWithGitHub = async (token: string, repoName: string) => {
    const config = await connectGitHubRepo(token, repoName);
    resetRemoteSyncFlags();
    setConfigState(config);
    await ensureIndexLoaded(true);
  };

  const signInLocally = async (displayName?: string) => {
    const config = startLocalOnlySession(displayName);
    resetRemoteSyncFlags();
    setConfigState(config);
  };

  const signOut = async () => {
    await flushPendingGitHubWrites().catch(() => {});
    resetRemoteSyncFlags();
    setAuthConfig(null);
    setConfigState(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user: toAppUser(authConfig),
        authConfig,
        loading,
        signInWithGitHub,
        signInLocally,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
