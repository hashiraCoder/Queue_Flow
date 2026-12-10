import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchAuthMe, logoutSession } from '../lib/api-client';

export const AUTH_ME_QUERY_KEY = ['auth', 'me'] as const;

export function useAuth() {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
    queryFn: fetchAuthMe,
    retry: 1,
  });

  const logoutMutation = useMutation({
    mutationFn: logoutSession,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY });
    },
  });

  async function refreshAuth() {
    await queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY });
    return queryClient.fetchQuery({
      queryKey: AUTH_ME_QUERY_KEY,
      queryFn: fetchAuthMe,
    });
  }

  return {
    ...meQuery,
    auth: meQuery.data,
    logout: logoutMutation.mutateAsync,
    isLoggingOut: logoutMutation.isPending,
    refreshAuth,
  };
}
