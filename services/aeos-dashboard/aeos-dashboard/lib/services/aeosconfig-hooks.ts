import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { type AeosConfigUpdateRequest, aeosConfigService } from './aeosconfig';
import { getErrorMessage } from './resource-error-message';

const AEOS_CONFIG_KEY = ['aeosconfig'] as const;

export const useAeosConfig = () => {
  return useQuery({
    queryKey: AEOS_CONFIG_KEY,
    queryFn: () => aeosConfigService.get(),
  });
};

export const useUpdateAeosConfig = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: AeosConfigUpdateRequest) =>
      aeosConfigService.update(request),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AEOS_CONFIG_KEY });
      toast.success('Settings saved');
    },
    onError: error => {
      toast.error('Failed to save settings', {
        description: getErrorMessage(error),
      });
    },
  });
};

export const useClearAeosConfig = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => aeosConfigService.clear(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AEOS_CONFIG_KEY });
      toast.success('Defaults cleared');
    },
    onError: error => {
      toast.error('Failed to clear defaults', {
        description: getErrorMessage(error),
      });
    },
  });
};
