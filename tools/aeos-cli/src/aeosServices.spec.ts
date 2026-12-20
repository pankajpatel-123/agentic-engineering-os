import {vi} from 'vitest';

const mockLoadConfig = vi.fn();
const mockGetMarketplaceRegistry = vi.fn();

vi.mock('./lib/config.js', () => ({
  loadConfig: mockLoadConfig,
  getMarketplaceRegistry: mockGetMarketplaceRegistry,
}));

mockLoadConfig.mockReturnValue({});
mockGetMarketplaceRegistry.mockReturnValue('oci://test-registry/charts');

const {
  aeosDependencies,
  aeosServices: originalAeosServices,
  getInstallableServices,
} = await import('./aeosServices.js');

describe('aeosServices', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadConfig.mockReturnValue({});
    mockGetMarketplaceRegistry.mockReturnValue('oci://test-registry/charts');
  });

  it('exports aeosDependencies with expected structure', () => {
    expect(aeosDependencies).toBeDefined();
    expect(aeosDependencies['cert-manager']).toBeDefined();
    expect(aeosDependencies['cert-manager'].command).toBe('helm');
  });

  it('exports aeosServices with expected structure', () => {
    expect(originalAeosServices).toBeDefined();
    expect(originalAeosServices['aeos-controller']).toBeDefined();
    expect(originalAeosServices['aeos-controller'].namespace).toBe(
      'aeos-system'
    );
    expect(originalAeosServices['aeos-api'].namespace).toBeUndefined();
    expect(originalAeosServices['aeos-dashboard'].namespace).toBeUndefined();
    expect(originalAeosServices['localhost-gateway'].namespace).toBe(
      'aeos-system'
    );
  });

  it('requires aeos-broker for aeos-tenant and passes the memory override when it is skipped', () => {
    const service = originalAeosServices['aeos-tenant'];

    expect(service.requires).toEqual(['aeos-broker']);
    expect(service.dependencyOverrideArgs).toEqual([
      '--set',
      'memory.requireBroker=false',
    ]);
  });

  it('exposes kubernetes-mcp-server as a marketplace-backed optional service', () => {
    const service = originalAeosServices['kubernetes-mcp-server'];

    expect(service).toBeDefined();
    expect(service.category).toBe('service');
    expect(service.enabled).toBe(true);
    expect(service.chartPath).toBe(
      'oci://test-registry/charts/kubernetes-mcp-server'
    );
  });

  it('exposes argo-make-author as a marketplace-backed optional agent, disabled by default', () => {
    const service = originalAeosServices['argo-make-author'];

    expect(service).toBeDefined();
    expect(service.category).toBe('service');
    expect(service.enabled).toBe(false);
    expect(service.chartPath).toBe(
      'oci://test-registry/charts/argo-make-author'
    );
  });

  it('excludes argo-make-author from installable services while disabled', () => {
    const installable = getInstallableServices();

    expect(installable['argo-make-author']).toBeUndefined();
  });

  it('getInstallableServices returns services with chartPath', () => {
    const installable = getInstallableServices();

    expect(installable['aeos-controller']).toBeDefined();
    expect(installable['aeos-api']).toBeDefined();
    expect(installable['aeos-api-a2a']).toBeUndefined();
  });

  describe('applyConfigOverrides', () => {
    it('applies no overrides when config has no services section', async () => {
      mockLoadConfig.mockReturnValue({});

      vi.resetModules();
      const {aeosServices} = await import('./aeosServices.js');

      expect(aeosServices['aeos-controller'].enabled).toBe(true);
      expect(aeosServices['aeos-api'].enabled).toBe(true);
    });

    it('applies overrides to enable a disabled service', async () => {
      mockLoadConfig.mockReturnValue({
        services: {
          'localhost-gateway': {enabled: true},
        },
      });

      vi.resetModules();
      const {aeosServices} = await import('./aeosServices.js');

      expect(aeosServices['localhost-gateway'].enabled).toBe(true);
    });

    it('applies overrides to disable an enabled service', async () => {
      mockLoadConfig.mockReturnValue({
        services: {
          'aeos-controller': {enabled: false},
        },
      });

      vi.resetModules();
      const {aeosServices} = await import('./aeosServices.js');

      expect(aeosServices['aeos-controller'].enabled).toBe(false);
    });

    it('applies overrides to multiple services', async () => {
      mockLoadConfig.mockReturnValue({
        services: {
          'aeos-controller': {enabled: false},
          'aeos-api': {enabled: false},
          'localhost-gateway': {enabled: true},
        },
      });

      vi.resetModules();
      const {aeosServices} = await import('./aeosServices.js');

      expect(aeosServices['aeos-controller'].enabled).toBe(false);
      expect(aeosServices['aeos-api'].enabled).toBe(false);
      expect(aeosServices['localhost-gateway'].enabled).toBe(true);
    });

    it('applies overrides to namespace', async () => {
      mockLoadConfig.mockReturnValue({
        services: {
          'aeos-api': {namespace: 'custom-namespace'},
        },
      });

      vi.resetModules();
      const {aeosServices} = await import('./aeosServices.js');

      expect(aeosServices['aeos-api'].namespace).toBe('custom-namespace');
    });

    it('applies overrides to chartPath', async () => {
      mockLoadConfig.mockReturnValue({
        services: {
          'aeos-controller': {
            chartPath: 'oci://custom-registry/charts/aeos-controller',
          },
        },
      });

      vi.resetModules();
      const {aeosServices} = await import('./aeosServices.js');

      expect(aeosServices['aeos-controller'].chartPath).toBe(
        'oci://custom-registry/charts/aeos-controller'
      );
    });

    it('applies partial overrides without affecting other properties', async () => {
      mockLoadConfig.mockReturnValue({
        services: {
          'aeos-controller': {enabled: false},
        },
      });

      vi.resetModules();
      const {aeosServices} = await import('./aeosServices.js');

      expect(aeosServices['aeos-controller'].enabled).toBe(false);
      expect(aeosServices['aeos-controller'].namespace).toBe('aeos-system');
      expect(aeosServices['aeos-controller'].category).toBe('core');
      expect(aeosServices['aeos-controller'].description).toBe(
        'Core AEOS controller for managing AI resources'
      );
    });

    it('applies overrides to installArgs', async () => {
      mockLoadConfig.mockReturnValue({
        services: {
          'aeos-controller': {installArgs: ['--set', 'custom.value=true']},
        },
      });

      vi.resetModules();
      const {aeosServices} = await import('./aeosServices.js');

      expect(aeosServices['aeos-controller'].installArgs).toEqual([
        '--set',
        'custom.value=true',
      ]);
    });

    it('does not affect services without overrides', async () => {
      mockLoadConfig.mockReturnValue({
        services: {
          'aeos-controller': {enabled: false},
        },
      });

      vi.resetModules();
      const {aeosServices} = await import('./aeosServices.js');

      expect(aeosServices['aeos-api'].enabled).toBe(true);
      expect(aeosServices['aeos-dashboard'].enabled).toBe(true);
    });
  });
});
