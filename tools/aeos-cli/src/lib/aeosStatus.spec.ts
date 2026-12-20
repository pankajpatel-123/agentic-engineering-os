import {describe, it, expect, vi, beforeEach} from 'vitest';

// Mock execa using unstable_mockModule
vi.mock('execa', () => ({
  execa: vi.fn(),
}));

// Dynamic imports after mock
const {execa} = await import('execa');
const {isAeosReady} = await import('./aeosStatus.js');

describe('aeosStatus with __mocks__', () => {
  describe('isAeosReady', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('should return true when aeos-controller is deployed and ready', async () => {
      // Mock successful kubectl response with ready deployment
      const mockDeployment = {
        metadata: {name: 'aeos-controller'},
        spec: {replicas: 3},
        status: {
          readyReplicas: 3,
          availableReplicas: 3,
        },
      };

      (execa as any).mockResolvedValue({
        stdout: JSON.stringify(mockDeployment),
        stderr: '',
        exitCode: 0,
        failed: false,
      });

      const result = await isAeosReady();

      expect(result).toBe(true);
      expect(execa).toHaveBeenCalledWith(
        'kubectl',
        [
          'get',
          'deployment',
          'aeos-controller',
          '-n',
          'aeos-system',
          '-o',
          'json',
        ],
        {stdio: 'pipe'}
      );
    });

    it('should return false when kubectl fails', async () => {
      // Mock kubectl failure
      (execa as any).mockRejectedValue(new Error('kubectl not found'));

      const result = await isAeosReady();

      expect(result).toBe(false);
    });
  });
});
