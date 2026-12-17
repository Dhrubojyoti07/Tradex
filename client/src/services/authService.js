import {
  apiClient,
  getCookieValue,
  refreshSessionSingleFlight,
} from '@/lib/axios';
import { queryClient } from '@/lib/queryClient';
import { disconnectMarketSocket } from '@/lib/socket';
import { useAuthStore } from '@/stores/useAuthStore';

export async function registerAccount({ name, email, password }) {
  const response = await apiClient.post(
    '/auth/register',
    { name, email, password },
    { skipAuthHeader: true, skipAuthRefresh: true },
  );
  return response.data;
}

export async function verifyEmailWithOtp({ email, otp }) {
  const response = await apiClient.post(
    '/auth/verify-email',
    { email, otp },
    { skipAuthHeader: true, skipAuthRefresh: true },
  );
  return response.data;
}

export async function resendVerificationCode({ email }) {
  const response = await apiClient.post(
    '/auth/resend-otp',
    { email },
    { skipAuthHeader: true, skipAuthRefresh: true },
  );
  return response.data;
}

export async function loginWithPassword({ email, password }) {
  const response = await apiClient.post(
    '/auth/login',
    { email, password },
    { skipAuthHeader: true, skipAuthRefresh: true },
  );

  const { accessToken, user } = response.data || {};
  if (!accessToken || !user) {
    throw new Error('Unexpected response from authentication server');
  }

  useAuthStore.getState().setSession({ user, accessToken });
  return { accessToken, user };
}

export async function fetchCurrentUser() {
  const response = await apiClient.get('/auth/me');
  return response.data?.user ?? null;
}

export async function bootstrapAuthSession() {
  const store = useAuthStore.getState();
  if (store.isAuthenticated) {
    return true;
  }

  if (!hasCsrfCookieHint()) {
    store.clearSession();
    return false;
  }

  store.setAuthStatus('checking');
  try {
    await refreshSessionSingleFlight();
    return true;
  } catch {
    useAuthStore.getState().clearSession();
    return false;
  }
}

export function hasCsrfCookieHint() {
  return Boolean(getCookieValue('tradex_csrf_token'));
}

export async function logoutSession() {
  try {
    await apiClient.post('/auth/logout', undefined, {
      skipAuthRefresh: true,
    });
  } finally {
    disconnectMarketSocket({ resetData: true });
    queryClient.clear();
    useAuthStore.getState().clearSession();
  }
}

export function getAuthErrorMessage(
  error,
  fallback = 'Something went wrong. Please try again.',
) {
  if (!error) {
    return fallback;
  }

  if (!error.response) {
    return 'Unable to reach the TradeX server. Please check your connection and try again.';
  }

  const data = error.response.data;
  if (typeof data?.message === 'string' && data.message.trim()) {
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      return data.errors[0]?.message || data.message;
    }
    return data.message;
  }

  return fallback;
}
