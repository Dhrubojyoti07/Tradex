import axios from 'axios';
import { useAuthStore } from '@/stores/useAuthStore';

function resolveApiBaseUrl() {
  const raw = (import.meta.env.VITE_API_BASE_URL || '').trim();
  if (!raw) {
    return 'http://localhost:5000/api';
  }
  if (raw.startsWith('/')) {
    return raw.replace(/\/+$/, '') || '/api';
  }
  try {
    const parsed = new URL(raw);
    const trimmedPath = parsed.pathname.replace(/\/+$/, '');
    if (!trimmedPath) {
      return `${parsed.origin}/api`;
    }
    return `${parsed.origin}${trimmedPath}`;
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

const API_BASE_URL = resolveApiBaseUrl();

const NO_REFRESH_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout'];

export function getCookieValue(name) {
  if (typeof document === 'undefined') {
    return null;
  }
  const match = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let refreshPromise = null;

export function refreshSessionSingleFlight() {
  if (!refreshPromise) {
    refreshPromise = apiClient
      .post('/auth/refresh', undefined, {
        skipAuthHeader: true,
        skipAuthRefresh: true,
      })
      .then((response) => {
        const { accessToken, user } = response.data || {};
        if (!accessToken || !user) {
          throw new Error('Invalid refresh response');
        }
        useAuthStore.getState().setSession({ user, accessToken });
        return { accessToken, user };
      })
      .catch((error) => {
        useAuthStore.getState().clearSession();
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

apiClient.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase();
  if (['post', 'put', 'patch', 'delete'].includes(method)) {
    const csrfToken = getCookieValue('tradex_csrf_token');
    if (csrfToken) {
      config.headers['x-csrf-token'] = csrfToken;
    }
  }

  if (!config.skipAuthHeader && !config.headers?.Authorization) {
    const { accessToken } = useAuthStore.getState();
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;
    const url = originalRequest?.url || '';

    const isAuthExcluded = NO_REFRESH_PATHS.some((path) => url.includes(path));

    if (
      status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      originalRequest.skipAuthRefresh ||
      isAuthExcluded
    ) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      const { accessToken } = await refreshSessionSingleFlight();
      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return apiClient(originalRequest);
    } catch (refreshError) {
      return Promise.reject(refreshError);
    }
  },
);
