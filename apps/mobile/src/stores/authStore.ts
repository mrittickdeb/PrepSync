import { create } from 'zustand';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import type { UserGoal, ReadinessIndex } from '@prepsync/shared';
import api, {
  API_BASE_URL,
  getRefreshToken,
  loadStoredTokens,
  setStoredTokens,
} from '@/services/api';
import { connectSocket, disconnectSocket } from '@/services/socket';

WebBrowser.maybeCompleteAuthSession();

export interface MobileUser {
  _id: string;
  name: string;
  prepId?: string;
  email: string;
  avatarUrl?: string;
  bio?: string;
  githubUrl?: string;
  linkedinUrl?: string;
  goal?: UserGoal;
  targetDomains?: string[];
  weeklyGoal?: number;
  streak?: number;
  followers?: string[];
  following?: string[];
  readinessIndex?: ReadinessIndex;
  onboardingComplete?: boolean;
}

interface AuthState {
  user: MobileUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<string>;
  verifyEmail: (userId: string, otp: string) => Promise<void>;
  completeOnboarding: (payload: {
    goal: UserGoal;
    targetDomains: string[];
    weeklyGoal: number;
  }) => Promise<void>;
  updateProfile: (payload: Partial<MobileUser>) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,

  hydrate: async () => {
    set({ isLoading: true });
    try {
      const { accessToken, refreshToken } = await loadStoredTokens();
      if (!accessToken && !refreshToken) {
        set({ user: null, isAuthenticated: false, isLoading: false });
        return;
      }
      const { data } = await api.get<MobileUser>('/users/me', { timeout: 6000 });
      connectSocket();
      set({ user: data, isAuthenticated: true, isLoading: false });
    } catch {
      await setStoredTokens(null, null);
      set({ user: null, isAuthenticated: false, isLoading: false });
    }
  },

  login: async (email: string, password: string) => {
    const { data } = await api.post<{
      accessToken: string;
      refreshToken?: string;
      user: MobileUser;
    }>('/auth/login', {
      email: email.trim(),
      password,
      clientType: 'mobile',
    });

    await setStoredTokens(data.accessToken, data.refreshToken ?? null);
    connectSocket();
    set({ user: data.user, isAuthenticated: true });
  },

  loginWithGoogle: async () => {
    if (/^http:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(API_BASE_URL)) {
      throw new Error(
        `Google OAuth cannot redirect back over a local Wi-Fi IP (${API_BASE_URL}) because Google rejects private IPs for OAuth callbacks. Use Email Sign-In on Wi-Fi, or set EXPO_PUBLIC_API_URL to your deployed HTTPS API / tunnel URL (or use USB adb reverse with localhost).`,
      );
    }
    const redirectUri = Linking.createURL('auth/callback');
    const authUrl = `${API_BASE_URL}/auth/google?redirect_uri=${encodeURIComponent(redirectUri)}`;
    const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);

    if (result.type !== 'success' || !result.url) {
      if (result.type === 'cancel' || result.type === 'dismiss') {
        throw new Error('Google sign-in was cancelled.');
      }
      throw new Error('Google sign-in could not complete.');
    }

    const parsed = Linking.parse(result.url);
    const accessToken =
      typeof parsed.queryParams?.accessToken === 'string'
        ? parsed.queryParams.accessToken
        : typeof parsed.queryParams?.token === 'string'
          ? parsed.queryParams.token
          : null;
    const refreshToken =
      typeof parsed.queryParams?.refreshToken === 'string'
        ? parsed.queryParams.refreshToken
        : null;

    if (!accessToken) {
      throw new Error('No authentication token returned from Google.');
    }

    await setStoredTokens(accessToken, refreshToken);
    const { data: user } = await api.get<MobileUser>('/users/me');
    connectSocket();
    set({ user, isAuthenticated: true });
  },

  register: async (name: string, email: string, password: string) => {
    const { data } = await api.post<{ userId: string }>('/auth/register', {
      name: name.trim(),
      email: email.trim(),
      password,
    });
    return data.userId;
  },

  verifyEmail: async (userId: string, otp: string) => {
    const { data } = await api.post<{
      accessToken: string;
      refreshToken?: string;
      user: MobileUser;
    }>('/auth/verify-email', {
      userId,
      otp: otp.trim(),
      clientType: 'mobile',
    });

    await setStoredTokens(data.accessToken, data.refreshToken ?? null);
    connectSocket();
    set({ user: data.user, isAuthenticated: true });
  },

  completeOnboarding: async (payload) => {
    const { data } = await api.post<{ user: MobileUser }>('/auth/onboarding', payload);
    set({ user: data.user });
  },

  updateProfile: async (payload) => {
    const { data } = await api.patch<MobileUser>('/users/me', payload);
    set({ user: data });
  },

  refreshUser: async () => {
    try {
      const { data } = await api.get<MobileUser>('/users/me', { timeout: 6000 });
      set({ user: data });
    } catch {
      // Ignore transient refresh errors
    }
  },

  logout: async () => {
    const refreshToken = getRefreshToken();
    try {
      await api.post('/auth/logout', { refreshToken });
    } catch {
      // Clear local session even if server unreachable
    } finally {
      disconnectSocket();
      await setStoredTokens(null, null);
      set({ user: null, isAuthenticated: false });
    }
  },
}));
