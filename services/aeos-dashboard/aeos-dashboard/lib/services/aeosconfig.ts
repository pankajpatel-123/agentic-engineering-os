import { apiClient } from '../api/client';
import type { components } from '../api/generated/types';

export type AeosConfigResponse = components['schemas']['AeosConfigResponse'];
export type AeosConfigUpdateRequest =
  components['schemas']['AeosConfigUpdateRequest'];

export const aeosConfigService = {
  async get(): Promise<AeosConfigResponse> {
    return apiClient.get<AeosConfigResponse>('/api/v1/aeosconfig');
  },

  async update(request: AeosConfigUpdateRequest): Promise<AeosConfigResponse> {
    return apiClient.put<AeosConfigResponse>('/api/v1/aeosconfig', request);
  },

  async clear(): Promise<void> {
    return apiClient.delete('/api/v1/aeosconfig');
  },
};
