import axios, { type AxiosRequestConfig } from 'axios';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';

function isPrivateLanHost(host: string): boolean {
  return /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/i.test(
    host,
  );
}

function resolveApiBaseUrl(): string {
  const configured =
    process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:3001';
  try {
    const metroUri = Linking.createURL('/');
    const metroHost = metroUri.match(/^[a-zA-Z+.-]+:\/\/([^/:]+)/)?.[1];
    const configuredMatch = configured.match(/^(https?:)\/\/([^/:]+)(:\d+)?(.*)$/i);
    if (
      metroHost &&
      configuredMatch &&
      isPrivateLanHost(metroHost) &&
      metroHost !== 'localhost' &&
      metroHost !== '127.0.0.1' &&
      isPrivateLanHost(configuredMatch[2])
    ) {
      const protocol = configuredMatch[1];
      const port = configuredMatch[3] || ':3001';
      return `${protocol}//${metroHost}${port}`;
    }
  } catch {
    // Fall back to configured EXPO_PUBLIC_API_URL
  }
  return configured;
}

export const API_BASE_URL = resolveApiBaseUrl();

export const WEB_BASE_URL =
  process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, '') ||
  API_BASE_URL.replace(/:3001$/, ':5173');

const ACCESS_TOKEN_KEY = 'prepsync_access_token';
const REFRESH_TOKEN_KEY = 'prepsync_refresh_token';

let accessTokenMemory: string | null = null;
let refreshTokenMemory: string | null = null;

export async function loadStoredTokens(): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
}> {
  const [access, refresh] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  ]);
  accessTokenMemory = access;
  refreshTokenMemory = refresh;
  return { accessToken: access, refreshToken: refresh };
}

export async function setStoredTokens(
  accessToken: string | null,
  refreshToken?: string | null,
): Promise<void> {
  accessTokenMemory = accessToken;
  if (accessToken) {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
  } else {
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
  }

  if (refreshToken !== undefined) {
    refreshTokenMemory = refreshToken;
    if (refreshToken) {
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
    } else {
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    }
  }
}

export function getAccessToken(): string | null {
  return accessTokenMemory;
}

export function getRefreshToken(): string | null {
  return refreshTokenMemory;
}

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    'x-client-type': 'mobile',
  },
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  if (accessTokenMemory) {
    config.headers.Authorization = `Bearer ${accessTokenMemory}`;
  }
  config.headers['x-client-type'] = 'mobile';
  return config;
});

let isRefreshing = false;
let refreshQueue: Array<{
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}> = [];

function flushQueue(err: unknown, token: string | null) {
  refreshQueue.forEach((p) => {
    if (err || !token) p.reject(err);
    else p.resolve(token);
  });
  refreshQueue = [];
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config as AxiosRequestConfig & { _retry?: boolean };
    const status = error.response?.status;
    const isAuthPath =
      original.url?.includes('/auth/login') ||
      original.url?.includes('/auth/refresh') ||
      original.url?.includes('/auth/register');

    if (status !== 401 || original._retry || isAuthPath || !refreshTokenMemory) {
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        refreshQueue.push({
          resolve: (token) => {
            original.headers = { ...original.headers, Authorization: `Bearer ${token}` };
            resolve(api(original));
          },
          reject,
        });
      });
    }

    original._retry = true;
    isRefreshing = true;

    try {
      const { data } = await axios.post<{ accessToken: string; refreshToken?: string }>(
        `${API_BASE_URL}/auth/refresh`,
        { refreshToken: refreshTokenMemory, clientType: 'mobile' },
        { headers: { 'x-client-type': 'mobile' } },
      );
      await setStoredTokens(data.accessToken, data.refreshToken ?? refreshTokenMemory);
      flushQueue(null, data.accessToken);
      original.headers = { ...original.headers, Authorization: `Bearer ${data.accessToken}` };
      return api(original);
    } catch (refreshErr) {
      flushQueue(refreshErr, null);
      await setStoredTokens(null, null);
      return Promise.reject(refreshErr);
    } finally {
      isRefreshing = false;
    }
  },
);

export default api;
