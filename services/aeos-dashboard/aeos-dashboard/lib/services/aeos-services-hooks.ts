import { useQuery } from '@tanstack/react-query';

import { retryQueryHandler } from '@/lib/utils/query-retry';
import { useNamespace } from '@/providers/NamespaceProvider';

import { aeosServicesService } from './aeos-services';

export const HELM_RELEASES_QUERY_KEY = 'helm-releases';

export const useHelmReleases = () => {
  const { namespace } = useNamespace();

  return useQuery({
    queryKey: [HELM_RELEASES_QUERY_KEY, namespace],
    queryFn: () => aeosServicesService.getAll(namespace),
    enabled: Boolean(namespace),
    retry: retryQueryHandler,
  });
};
