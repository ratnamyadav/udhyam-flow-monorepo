import { useMutation, useQueryClient } from '@tanstack/react-query';
import { expoAuthClient, useSession } from './auth';

/**
 * Makes another workspace the active one for this session. Every tenant query
 * is scoped to it, so cached data is refetched (TRPCProvider also drops the
 * cache when the session's active workspace changes).
 */
export function useSwitchWorkspace() {
  const { refetch } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (organizationId: string) => {
      const res = await expoAuthClient.organization.setActive({ organizationId });
      if (res.error) throw new Error("Couldn't switch business. Try again.");
      await refetch();
      await queryClient.invalidateQueries();
    },
  });
}
