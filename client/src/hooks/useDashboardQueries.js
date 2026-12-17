import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchCurrentUser } from '@/services/authService';
import { fetchApiHealth } from '@/services/healthService';
import { useAuthStore } from '@/stores/useAuthStore';

export const dashboardQueryKeys = {
  currentUser: ['auth', 'me'],
  apiHealth: ['system', 'health'],
};

export function useCurrentUserQuery() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const accessToken = useAuthStore((state) => state.accessToken);
  const setSession = useAuthStore((state) => state.setSession);

  const query = useQuery({
    queryKey: dashboardQueryKeys.currentUser,
    queryFn: fetchCurrentUser,
    enabled: isAuthenticated,
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (query.data) {
      const latestToken = useAuthStore.getState().accessToken || accessToken;
      if (latestToken) {
        setSession({ user: query.data, accessToken: latestToken });
      }
    }
  }, [accessToken, query.data, setSession]);

  return query;
}

export function useApiHealthQuery() {
  return useQuery({
    queryKey: dashboardQueryKeys.apiHealth,
    queryFn: fetchApiHealth,
    staleTime: 30 * 1000,
  });
}
