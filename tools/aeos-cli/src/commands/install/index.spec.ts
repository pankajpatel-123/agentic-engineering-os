import {vi} from 'vitest';
import {Command} from 'commander';

const mockExeca = vi.fn(() => Promise.resolve()) as any;
vi.mock('execa', () => ({
  execa: mockExeca,
}));

const mockPrompt = vi.fn();
vi.mock('inquirer', () => ({
  default: {
    prompt: mockPrompt,
    Separator: vi.fn(function (text) {
      return {type: 'separator', line: text};
    }),
  },
}));

const mockGetClusterInfo = vi.fn() as any;
vi.mock('../../lib/cluster.js', () => ({
  getClusterInfo: mockGetClusterInfo,
}));

const mockGetInstallableServices = vi.fn() as any;
const mockAeosServices = {};
const mockAeosDependencies = {};
vi.mock('../../aeosServices.js', () => ({
  getInstallableServices: mockGetInstallableServices,
  aeosServices: mockAeosServices,
  aeosDependencies: mockAeosDependencies,
}));

const mockIsMarketplaceService = vi.fn();
const mockGetMarketplaceItem = vi.fn();
const mockGetAllMarketplaceServices = vi.fn();
const mockGetAllMarketplaceAgents = vi.fn();
const mockGetAllMarketplaceExecutors = vi.fn();
vi.mock('../../marketplaceServices.js', () => ({
  isMarketplaceService: mockIsMarketplaceService,
  getMarketplaceItem: mockGetMarketplaceItem,
  getAllMarketplaceServices: mockGetAllMarketplaceServices,
  getAllMarketplaceAgents: mockGetAllMarketplaceAgents,
  getAllMarketplaceExecutors: mockGetAllMarketplaceExecutors,
}));

const mockOutput = {
  error: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
};
vi.mock('../../lib/output.js', () => ({
  default: mockOutput,
}));

const mockExit = vi.spyOn(process, 'exit').mockImplementation((() => {
  throw new Error('process.exit called');
}) as any);

vi.spyOn(console, 'log').mockImplementation(() => {});
vi.spyOn(console, 'error').mockImplementation(() => {});

const mockRunReadinessChecks = vi.fn();
vi.mock('../../lib/readinessChecks.js', () => ({
  runReadinessChecks: mockRunReadinessChecks,
}));

const {createInstallCommand} = await import('./index.js');

describe('install command', () => {
  const mockConfig = {
    clusterInfo: {
      context: 'test-cluster',
      type: 'minikube',
      namespace: 'default',
    },
  } as any;

  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(mockAeosServices)) {
      delete (mockAeosServices as any)[key];
    }
    for (const key of Object.keys(mockAeosDependencies)) {
      delete (mockAeosDependencies as any)[key];
    }
    mockGetClusterInfo.mockResolvedValue({
      context: 'test-cluster',
      type: 'minikube',
      namespace: 'default',
    });
    mockIsMarketplaceService.mockReturnValue(false);
    // Mock successful readiness checks by default
    mockRunReadinessChecks.mockResolvedValue([
      {name: 'APIServices available', passed: true, durationMs: 100},
      {name: 'API group registered', passed: true, durationMs: 100},
    ]);
  });

  it('creates command with correct structure', () => {
    const command = createInstallCommand(mockConfig);

    expect(command).toBeInstanceOf(Command);
    expect(command.name()).toBe('install');
  });

  it('installs single service with correct helm parameters', async () => {
    const mockService = {
      name: 'aeos-api',
      helmReleaseName: 'aeos-api',
      chartPath: './charts/aeos-api',
      namespace: 'aeos-system',
      installArgs: ['--set', 'image.tag=latest'],
    };
    mockGetInstallableServices.mockReturnValue({
      'aeos-api': mockService,
    });

    const command = createInstallCommand(mockConfig);
    await command.parseAsync(['node', 'test', 'aeos-api']);

    expect(mockExeca).toHaveBeenCalledWith(
      'helm',
      [
        'upgrade',
        '--install',
        'aeos-api',
        './charts/aeos-api',
        '--namespace',
        'aeos-system',
        '--set',
        'image.tag=latest',
      ],
      {
        stdout: 'inherit',
        stderr: 'pipe',
      }
    );
    expect(mockOutput.success).toHaveBeenCalledWith(
      'aeos-api installed successfully'
    );
  });

  it('installs multiple services sequentially', async () => {
    const mockServices = {
      'aeos-api': {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath: './charts/aeos-api',
        namespace: 'aeos-system',
      },
      'aeos-dashboard': {
        name: 'aeos-dashboard',
        helmReleaseName: 'aeos-dashboard',
        chartPath: './charts/aeos-dashboard',
        namespace: 'aeos-system',
      },
    };
    mockGetInstallableServices.mockReturnValue(mockServices);
    mockExeca.mockResolvedValue({stdout: ''});

    const command = createInstallCommand(mockConfig);
    await command.parseAsync(['node', 'test', 'aeos-api', 'aeos-dashboard']);

    expect(mockOutput.success).toHaveBeenCalledWith(
      'aeos-api installed successfully'
    );
    expect(mockOutput.success).toHaveBeenCalledWith(
      'aeos-dashboard installed successfully'
    );
  });

  it('shows error when service not found', async () => {
    mockGetInstallableServices.mockReturnValue({
      'aeos-api': {name: 'aeos-api'},
      'aeos-controller': {name: 'aeos-controller'},
    });

    const command = createInstallCommand(mockConfig);

    await expect(
      command.parseAsync(['node', 'test', 'invalid-service'])
    ).rejects.toThrow('process.exit called');
    expect(mockOutput.error).toHaveBeenCalledWith(
      "service 'invalid-service' not found"
    );
    expect(mockOutput.info).toHaveBeenCalledWith('available services:');
    expect(mockOutput.info).toHaveBeenCalledWith('  aeos-api');
    expect(mockOutput.info).toHaveBeenCalledWith('  aeos-controller');
    expect(mockExit).toHaveBeenCalledWith(1);
  });

  it('handles service without namespace (uses current context)', async () => {
    const mockService = {
      name: 'aeos-dashboard',
      helmReleaseName: 'aeos-dashboard',
      chartPath: './charts/aeos-dashboard',
      // namespace is undefined - should use current context
      installArgs: ['--set', 'replicas=2'],
    };
    mockGetInstallableServices.mockReturnValue({
      'aeos-dashboard': mockService,
    });

    const command = createInstallCommand(mockConfig);
    await command.parseAsync(['node', 'test', 'aeos-dashboard']);

    // Should NOT include --namespace flag
    expect(mockExeca).toHaveBeenCalledWith(
      'helm',
      [
        'upgrade',
        '--install',
        'aeos-dashboard',
        './charts/aeos-dashboard',
        '--set',
        'replicas=2',
      ],
      {
        stdout: 'inherit',
        stderr: 'pipe',
      }
    );
  });

  it('handles service without installArgs', async () => {
    const mockService = {
      name: 'simple-service',
      helmReleaseName: 'simple-service',
      chartPath: './charts/simple',
      namespace: 'default',
    };
    mockGetInstallableServices.mockReturnValue({
      'simple-service': mockService,
    });

    const command = createInstallCommand(mockConfig);
    await command.parseAsync(['node', 'test', 'simple-service']);

    expect(mockExeca).toHaveBeenCalledWith(
      'helm',
      [
        'upgrade',
        '--install',
        'simple-service',
        './charts/simple',
        '--namespace',
        'default',
      ],
      {
        stdout: 'inherit',
        stderr: 'pipe',
      }
    );
  });

  it('uninstalls prerequisites before installing service', async () => {
    const mockService = {
      name: 'aeos-api',
      helmReleaseName: 'aeos-api',
      chartPath: './charts/aeos-api',
      namespace: 'aeos-system',
      prerequisiteUninstalls: [
        {releaseName: 'old-release', namespace: 'aeos-system'},
      ],
    };
    mockGetInstallableServices.mockReturnValue({
      'aeos-api': mockService,
    });
    mockExeca.mockResolvedValue({stdout: ''});

    const command = createInstallCommand(mockConfig);
    await command.parseAsync(['node', 'test', 'aeos-api']);

    expect(mockExeca).toHaveBeenCalledWith(
      'helm',
      [
        'uninstall',
        'old-release',
        '--ignore-not-found',
        '--namespace',
        'aeos-system',
      ],
      {stdio: 'inherit'}
    );
  });

  it('exits when cluster not connected', async () => {
    mockGetClusterInfo.mockResolvedValue({error: true});

    const command = createInstallCommand({});

    await expect(
      command.parseAsync(['node', 'test', 'aeos-api'])
    ).rejects.toThrow('process.exit called');
    expect(mockExit).toHaveBeenCalledWith(1);
  });

  it('shows error when marketplace item not found', async () => {
    mockIsMarketplaceService.mockReturnValue(true);
    mockGetMarketplaceItem.mockResolvedValue(null);
    mockGetAllMarketplaceServices.mockResolvedValue({
      phoenix: {name: 'phoenix'},
    });
    mockGetAllMarketplaceAgents.mockResolvedValue(null);
    mockGetAllMarketplaceExecutors.mockResolvedValue(null);

    const command = createInstallCommand(mockConfig);

    await expect(
      command.parseAsync(['node', 'test', 'marketplace/services/nonexistent'])
    ).rejects.toThrow('process.exit called');
    expect(mockOutput.error).toHaveBeenCalledWith(
      "marketplace item 'marketplace/services/nonexistent' not found"
    );
    expect(mockOutput.info).toHaveBeenCalledWith(
      'available marketplace items:'
    );
    expect(mockExit).toHaveBeenCalledWith(1);
  });

  describe('checkAndCleanFailedRelease', () => {
    it('uninstalls release in pending-install state', async () => {
      const mockService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath: './charts/aeos-api',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-api': mockService,
      });

      mockExeca
        .mockResolvedValueOnce({
          stdout: 'NAME: aeos-api\nSTATUS: pending-install\n',
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-api']);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        ['status', 'aeos-api', '--namespace', 'aeos-system'],
        {}
      );
      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        ['uninstall', 'aeos-api', '--namespace', 'aeos-system'],
        {stdio: 'inherit'}
      );
      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        [
          'upgrade',
          '--install',
          'aeos-api',
          './charts/aeos-api',
          '--namespace',
          'aeos-system',
        ],
        {
          stdout: 'inherit',
          stderr: 'pipe',
        }
      );
    });

    it('uninstalls release in failed state', async () => {
      const mockService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath: './charts/aeos-api',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-api': mockService,
      });

      mockExeca
        .mockResolvedValueOnce({
          stdout: 'NAME: aeos-api\nSTATUS: failed\n',
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-api']);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        ['uninstall', 'aeos-api', '--namespace', 'aeos-system'],
        {stdio: 'inherit'}
      );
    });

    it('uninstalls release in uninstalling state', async () => {
      const mockService = {
        name: 'aeos-dashboard',
        helmReleaseName: 'aeos-dashboard',
        chartPath: './charts/aeos-dashboard',
        namespace: 'default',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-dashboard': mockService,
      });

      mockExeca
        .mockResolvedValueOnce({
          stdout: 'NAME: aeos-dashboard\nSTATUS: uninstalling\nREVISION: 2\n',
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-dashboard']);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        ['uninstall', 'aeos-dashboard', '--namespace', 'default'],
        {stdio: 'inherit'}
      );
    });

    it('does not uninstall release in deployed state', async () => {
      const mockService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath: './charts/aeos-api',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-api': mockService,
      });

      mockExeca
        .mockResolvedValueOnce({
          stdout: 'NAME: aeos-api\nSTATUS: deployed\n',
        })
        .mockResolvedValueOnce({});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-api']);

      const uninstallCalls = mockExeca.mock.calls.filter(
        (call: any) => call[0] === 'helm' && call[1][0] === 'uninstall'
      );
      expect(uninstallCalls).toHaveLength(0);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        [
          'upgrade',
          '--install',
          'aeos-api',
          './charts/aeos-api',
          '--namespace',
          'aeos-system',
        ],
        {
          stdout: 'inherit',
          stderr: 'pipe',
        }
      );
    });

    it('handles helm status errors gracefully', async () => {
      const mockService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath: './charts/aeos-api',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-api': mockService,
      });

      mockExeca
        .mockRejectedValueOnce(new Error('release not found'))
        .mockResolvedValueOnce({});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-api']);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        [
          'upgrade',
          '--install',
          'aeos-api',
          './charts/aeos-api',
          '--namespace',
          'aeos-system',
        ],
        {
          stdout: 'inherit',
          stderr: 'pipe',
        }
      );
    });

    it('errors when --wait-for-ready used without -y flag', async () => {
      const command = createInstallCommand(mockConfig);

      await expect(
        command.parseAsync(['node', 'test', '--wait-for-ready', '30s'])
      ).rejects.toThrow('process.exit called');
      expect(mockOutput.error).toHaveBeenCalledWith(
        '--wait-for-ready requires -y flag for non-interactive mode'
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('handles install failure for single service', async () => {
      const mockService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath: './charts/aeos-api',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-api': mockService,
      });

      mockExeca
        .mockResolvedValueOnce({stdout: ''})
        .mockRejectedValueOnce(new Error('helm upgrade failed'));

      const command = createInstallCommand(mockConfig);

      await expect(
        command.parseAsync(['node', 'test', 'aeos-api'])
      ).rejects.toThrow('process.exit called');
      expect(mockOutput.error).toHaveBeenCalledWith(
        'failed to install aeos-api'
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('handles service without namespace', async () => {
      const mockService = {
        name: 'aeos-dashboard',
        helmReleaseName: 'aeos-dashboard',
        chartPath: './charts/aeos-dashboard',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-dashboard': mockService,
      });

      mockExeca
        .mockResolvedValueOnce({
          stdout: 'NAME: aeos-dashboard\nSTATUS: failed\n',
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-dashboard']);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        ['status', 'aeos-dashboard'],
        {}
      );
      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        ['uninstall', 'aeos-dashboard'],
        {stdio: 'inherit'}
      );
    });
  });

  describe('interactive install', () => {
    const setupInteractiveMocks = () => {
      Object.assign(mockAeosServices, {
        'aeos-controller': {
          name: 'aeos-controller',
          helmReleaseName: 'aeos-controller',
          chartPath: './charts/aeos-controller',
          namespace: 'aeos-system',
          category: 'core',
          description: 'Core AEOS controller',
          enabled: true,
          mandatory: true,
        },
        'aeos-api': {
          name: 'aeos-api',
          helmReleaseName: 'aeos-api',
          chartPath: './charts/aeos-api',
          namespace: 'aeos-system',
          category: 'service',
          description: 'API service',
          enabled: true,
        },
      });
      Object.assign(mockAeosDependencies, {
        'cert-manager-repo': {
          name: 'cert-manager-repo',
          command: 'helm',
          args: ['repo', 'add', 'jetstack', 'https://charts.jetstack.io'],
          description: 'Add Jetstack Helm repository',
        },
        'helm-repo-update': {
          name: 'helm-repo-update',
          command: 'helm',
          args: ['repo', 'update'],
          description: 'Update Helm repositories',
        },
        'cert-manager': {
          name: 'cert-manager',
          command: 'helm',
          args: [
            'upgrade',
            '--install',
            'cert-manager',
            'jetstack/cert-manager',
          ],
          description: 'Certificate management',
        },
        'gateway-api-crds': {
          name: 'gateway-api-crds',
          command: 'kubectl',
          args: ['apply', '-f', 'https://example.com/gateway-api.yaml'],
          description: 'Gateway API CRDs',
        },
      });
      mockGetInstallableServices.mockReturnValue(mockAeosServices);
    };

    it('prompts for components when no service name and no -y flag', async () => {
      setupInteractiveMocks();
      mockPrompt.mockResolvedValue({components: ['aeos-api']});
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test']);

      expect(mockPrompt).toHaveBeenCalled();
    });

    it('installs mandatory components even when no optional components selected', async () => {
      setupInteractiveMocks();
      mockPrompt.mockResolvedValue({components: []});
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test']);

      expect(mockPrompt).toHaveBeenCalled();
      expect(mockExeca).toHaveBeenCalled();
    });

    it('handles Ctrl-C gracefully during component selection', async () => {
      setupInteractiveMocks();
      const exitError = new Error('User cancelled');
      (exitError as any).name = 'ExitPromptError';
      mockPrompt.mockRejectedValue(exitError);

      const command = createInstallCommand(mockConfig);

      await expect(command.parseAsync(['node', 'test'])).rejects.toThrow(
        'process.exit called'
      );
      expect(mockExit).toHaveBeenCalledWith(130);
    });
  });

  describe('version override flags', () => {
    it('replaces AEOS service version with --aeos-version flag', async () => {
      const mockService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath:
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:0.1.57',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-api': mockService,
      });
      mockExeca.mockResolvedValue({stdout: '', stderr: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync([
        'node',
        'test',
        'aeos-api',
        '--aeos-version',
        '0.1.50',
      ]);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        [
          'upgrade',
          '--install',
          'aeos-api',
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:0.1.50',
          '--namespace',
          'aeos-system',
        ],
        {
          stdout: 'inherit',
          stderr: 'pipe',
        }
      );
    });

    it('appends marketplace version with --marketplace-version flag', async () => {
      const mockService = {
        name: 'phoenix',
        helmReleaseName: 'phoenix',
        chartPath:
          'oci://ghcr.io/mckinsey/agents-at-scale-marketplace/charts/phoenix',
        namespace: 'default',
      };
      mockIsMarketplaceService.mockReturnValue(true);
      mockGetMarketplaceItem.mockResolvedValue(mockService);
      mockExeca
        .mockResolvedValueOnce({stdout: '', stderr: ''}) // for checkAndCleanFailedRelease
        .mockResolvedValueOnce({stdout: '', stderr: ''}); // for actual install

      const command = createInstallCommand(mockConfig);
      await command.parseAsync([
        'node',
        'test',
        'marketplace/services/phoenix',
        '--marketplace-version',
        '0.1.7',
      ]);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        [
          'upgrade',
          '--install',
          'phoenix',
          'oci://ghcr.io/mckinsey/agents-at-scale-marketplace/charts/phoenix:0.1.7',
          '--namespace',
          'default',
        ],
        {
          stdout: 'inherit',
          stderr: 'pipe',
        }
      );
    });

    it('uses both --aeos-version and --marketplace-version together', async () => {
      const aeosService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath:
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:0.1.57',
        namespace: 'aeos-system',
      };
      const marketplaceService = {
        name: 'phoenix',
        helmReleaseName: 'phoenix',
        chartPath:
          'oci://ghcr.io/mckinsey/agents-at-scale-marketplace/charts/phoenix',
        namespace: 'default',
      };

      mockGetInstallableServices.mockReturnValue({'aeos-api': aeosService});
      mockIsMarketplaceService.mockImplementation(
        (name) => name === 'marketplace/services/phoenix'
      );
      mockGetMarketplaceItem.mockResolvedValue(marketplaceService);
      mockExeca
        .mockResolvedValue({stdout: '', stderr: ''}) // for checkAndCleanFailedRelease calls
        .mockResolvedValue({stdout: '', stderr: ''}) // for aeos-api install
        .mockResolvedValue({stdout: '', stderr: ''}) // for checkAndCleanFailedRelease
        .mockResolvedValue({stdout: '', stderr: ''}); // for phoenix install

      const command = createInstallCommand(mockConfig);
      await command.parseAsync([
        'node',
        'test',
        'aeos-api',
        'marketplace/services/phoenix',
        '--aeos-version',
        '0.1.50',
        '--marketplace-version',
        '0.1.7',
      ]);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        expect.arrayContaining([
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:0.1.50',
        ]),
        expect.any(Object)
      );

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        expect.arrayContaining([
          'oci://ghcr.io/mckinsey/agents-at-scale-marketplace/charts/phoenix:0.1.7',
        ]),
        expect.any(Object)
      );
    });

    it('shows warning and continues when AEOS version not found', async () => {
      const mockService = {
        name: 'aeos-completions',
        helmReleaseName: 'aeos-completions',
        chartPath:
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-completions:0.1.57',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-completions': mockService,
        'aeos-api': {
          name: 'aeos-api',
          helmReleaseName: 'aeos-api',
          chartPath:
            'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:0.1.57',
          namespace: 'aeos-system',
        },
      });

      mockExeca
        .mockResolvedValueOnce({stdout: '', stderr: ''})
        .mockRejectedValueOnce({
          stderr:
            'Error: failed to perform "FetchReference" on source: ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-completions:0.1.50: not found',
          message: 'Command failed',
        })
        .mockResolvedValueOnce({stdout: '', stderr: ''})
        .mockResolvedValueOnce({stdout: '', stderr: ''});

      const command = createInstallCommand(mockConfig);
      await expect(
        command.parseAsync([
          'node',
          'test',
          'aeos-completions',
          'aeos-api',
          '--aeos-version',
          '0.1.50',
        ])
      ).rejects.toThrow('process.exit called');

      expect(mockOutput.success).toHaveBeenCalledWith(
        'aeos-api installed successfully'
      );
      expect(mockOutput.warning).not.toHaveBeenCalled();
      expect(mockOutput.error).toHaveBeenCalledWith(
        'installation incomplete: 1 service(s) skipped because the requested version was not found: aeos-completions@0.1.50'
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('shows warning and continues when marketplace version not found', async () => {
      const mockService = {
        name: 'phoenix',
        helmReleaseName: 'phoenix',
        chartPath:
          'oci://ghcr.io/mckinsey/agents-at-scale-marketplace/charts/phoenix',
        namespace: 'default',
      };
      mockIsMarketplaceService.mockReturnValue(true);
      mockGetMarketplaceItem.mockResolvedValue(mockService);

      mockExeca
        .mockResolvedValueOnce({stdout: '', stderr: ''})
        .mockRejectedValueOnce({
          stderr:
            'Error: failed to perform "FetchReference" on source: ghcr.io/mckinsey/agents-at-scale-marketplace/charts/phoenix:99.99.99: not found',
          message: 'Command failed',
        });

      const command = createInstallCommand(mockConfig);
      await expect(
        command.parseAsync([
          'node',
          'test',
          'marketplace/services/phoenix',
          '--marketplace-version',
          '99.99.99',
        ])
      ).rejects.toThrow('process.exit called');

      expect(mockOutput.warning).not.toHaveBeenCalled();
      expect(mockOutput.error).toHaveBeenCalledWith(
        'installation incomplete: 1 service(s) skipped because the requested version was not found: phoenix@99.99.99'
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('exits successfully when all requested versions exist', async () => {
      mockGetInstallableServices.mockReturnValue({
        'aeos-api': {
          name: 'aeos-api',
          helmReleaseName: 'aeos-api',
          chartPath:
            'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:0.1.57',
          namespace: 'aeos-system',
        },
      });

      mockExeca.mockResolvedValue({stdout: '', stderr: ''});

      const command = createInstallCommand(mockConfig);
      await expect(
        command.parseAsync([
          'node',
          'test',
          'aeos-api',
          '--aeos-version',
          '0.1.57',
        ])
      ).resolves.not.toThrow();

      expect(mockOutput.success).toHaveBeenCalledWith(
        'aeos-api installed successfully'
      );
      expect(mockOutput.warning).not.toHaveBeenCalled();
      expect(mockExit).not.toHaveBeenCalled();
    });

    it('in -y mode, installs the rest then exits non-zero for the skipped version', async () => {
      mockGetInstallableServices.mockReturnValue({
        'aeos-controller': {
          name: 'aeos-controller',
          helmReleaseName: 'aeos-controller',
          chartPath:
            'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-controller:0.0.0-bad',
          namespace: 'aeos-system',
          category: 'core',
        },
        'aeos-completions': {
          name: 'aeos-completions',
          helmReleaseName: 'aeos-completions',
          chartPath:
            'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-completions:0.0.0-bad',
          namespace: 'aeos-system',
          category: 'core',
        },
      });

      mockExeca
        .mockResolvedValueOnce({stdout: '', stderr: ''})
        .mockResolvedValueOnce({stdout: '', stderr: ''})
        .mockResolvedValueOnce({stdout: '', stderr: ''})
        .mockRejectedValueOnce({
          stderr:
            'Error: failed to perform "FetchReference" on source: ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-completions:0.0.0-bad: not found',
          message: 'Command failed',
        });

      const command = createInstallCommand(mockConfig);
      await expect(
        command.parseAsync([
          'node',
          'test',
          '-y',
          '--aeos-version',
          '0.0.0-bad',
        ])
      ).rejects.toThrow('process.exit called');

      const helmUpgradeCalls = mockExeca.mock.calls.filter(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );
      expect(
        helmUpgradeCalls.some((call: any) =>
          call[1].some((arg: any) => String(arg).includes('aeos-controller'))
        )
      ).toBe(true);

      expect(mockOutput.warning).not.toHaveBeenCalled();
      expect(mockOutput.error).toHaveBeenCalledWith(
        'installation incomplete: 1 service(s) skipped because the requested version was not found: aeos-completions@0.0.0-bad'
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('fails on other helm errors (not version-not-found)', async () => {
      const mockService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath:
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:0.1.57',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({'aeos-api': mockService});

      mockExeca
        .mockResolvedValueOnce({stdout: '', stderr: ''})
        .mockRejectedValueOnce({
          stderr: 'Error: network timeout',
          message: 'Command failed',
        });

      const command = createInstallCommand(mockConfig);

      await expect(
        command.parseAsync([
          'node',
          'test',
          'aeos-api',
          '--aeos-version',
          '0.1.50',
        ])
      ).rejects.toThrow('process.exit called');

      expect(mockOutput.error).toHaveBeenCalledWith(
        'failed to install aeos-api'
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('does not modify chart path when version flag does not match registry', async () => {
      const mockService = {
        name: 'custom-service',
        helmReleaseName: 'custom-service',
        chartPath: 'oci://custom-registry.io/charts/service:1.0.0',
        namespace: 'default',
      };
      mockGetInstallableServices.mockReturnValue({
        'custom-service': mockService,
      });
      mockExeca.mockResolvedValue({stdout: '', stderr: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync([
        'node',
        'test',
        'custom-service',
        '--aeos-version',
        '0.1.50',
      ]);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        expect.arrayContaining([
          'oci://custom-registry.io/charts/service:1.0.0',
        ]),
        expect.any(Object)
      );
    });

    it('replaces existing marketplace version instead of appending', async () => {
      const mockService = {
        name: 'phoenix',
        helmReleaseName: 'phoenix',
        chartPath:
          'oci://ghcr.io/mckinsey/agents-at-scale-marketplace/charts/phoenix:0.1.5',
        namespace: 'default',
      };
      mockIsMarketplaceService.mockReturnValue(true);
      mockGetMarketplaceItem.mockResolvedValue(mockService);
      mockExeca.mockResolvedValue({stdout: '', stderr: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync([
        'node',
        'test',
        'marketplace/services/phoenix',
        '--marketplace-version',
        '0.1.7',
      ]);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        expect.arrayContaining([
          'oci://ghcr.io/mckinsey/agents-at-scale-marketplace/charts/phoenix:0.1.7',
        ]),
        expect.any(Object)
      );
    });
  });

  describe('controller-first ordering', () => {
    it('installs aeos-controller before aeos-apiserver in non-interactive mode', async () => {
      const mockServices = {
        'aeos-apiserver': {
          name: 'aeos-apiserver',
          helmReleaseName: 'aeos-apiserver',
          chartPath: './charts/aeos-apiserver',
          namespace: 'aeos-system',
          category: 'core',
        },
        'aeos-controller': {
          name: 'aeos-controller',
          helmReleaseName: 'aeos-controller',
          chartPath: './charts/aeos-controller',
          namespace: 'aeos-system',
          category: 'core',
        },
        'aeos-api': {
          name: 'aeos-api',
          helmReleaseName: 'aeos-api',
          chartPath: './charts/aeos-api',
          namespace: 'aeos-system',
          category: 'core',
        },
      };
      mockGetInstallableServices.mockReturnValue(mockServices);
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', '-y']);

      const helmInstallCalls = mockExeca.mock.calls.filter(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );

      // aeos-controller should be first
      expect(helmInstallCalls[0][1]).toContain('aeos-controller');
      // aeos-api and aeos-apiserver should come after (in alphabetical order)
      expect(helmInstallCalls[1][1]).toContain('aeos-api');
      expect(helmInstallCalls[2][1]).toContain('aeos-apiserver');
    });

    it('installs aeos-controller first in interactive mode', async () => {
      Object.assign(mockAeosServices, {
        'aeos-apiserver': {
          name: 'aeos-apiserver',
          helmReleaseName: 'aeos-apiserver',
          chartPath: './charts/aeos-apiserver',
          namespace: 'aeos-system',
          category: 'core',
          description: 'API server',
          enabled: true,
          mandatory: true,
        },
        'aeos-controller': {
          name: 'aeos-controller',
          helmReleaseName: 'aeos-controller',
          chartPath: './charts/aeos-controller',
          namespace: 'aeos-system',
          category: 'core',
          description: 'Controller',
          enabled: true,
          mandatory: true,
        },
        'aeos-completions': {
          name: 'aeos-completions',
          helmReleaseName: 'aeos-completions',
          chartPath: './charts/aeos-completions',
          namespace: 'aeos-system',
          category: 'core',
          description: 'Completions',
          enabled: true,
          mandatory: true,
        },
      });
      Object.assign(mockAeosDependencies, {
        'cert-manager-repo': {
          name: 'cert-manager-repo',
          command: 'helm',
          args: ['repo', 'add', 'jetstack', 'https://charts.jetstack.io'],
          description: 'Add Jetstack Helm repository',
        },
        'helm-repo-update': {
          name: 'helm-repo-update',
          command: 'helm',
          args: ['repo', 'update'],
          description: 'Update Helm repositories',
        },
        'cert-manager': {
          name: 'cert-manager',
          command: 'helm',
          args: [
            'upgrade',
            '--install',
            'cert-manager',
            'jetstack/cert-manager',
          ],
          description: 'Certificate management',
        },
        'gateway-api-crds': {
          name: 'gateway-api-crds',
          command: 'kubectl',
          args: ['apply', '-f', 'https://example.com/gateway-api.yaml'],
          description: 'Gateway API CRDs',
        },
      });
      mockGetInstallableServices.mockReturnValue(mockAeosServices);
      mockPrompt.mockResolvedValue({components: []});
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test']);

      const helmInstallCalls = mockExeca.mock.calls.filter(
        (call: any) =>
          call[0] === 'helm' &&
          call[1][0] === 'upgrade' &&
          call[1][1] === '--install'
      );

      // Find the index of controller install
      const controllerIndex = helmInstallCalls.findIndex((call: any) =>
        call[1].includes('aeos-controller')
      );
      const apiserverIndex = helmInstallCalls.findIndex((call: any) =>
        call[1].includes('aeos-apiserver')
      );
      const completionsIndex = helmInstallCalls.findIndex((call: any) =>
        call[1].includes('aeos-completions')
      );

      // aeos-controller should be installed before both aeos-apiserver and aeos-completions
      expect(controllerIndex).toBeGreaterThanOrEqual(0);
      expect(apiserverIndex).toBeGreaterThan(controllerIndex);
      expect(completionsIndex).toBeGreaterThan(controllerIndex);
    });

    it('handles single service install when aeos-controller is the only service', async () => {
      const mockService = {
        name: 'aeos-controller',
        helmReleaseName: 'aeos-controller',
        chartPath: './charts/aeos-controller',
        namespace: 'aeos-system',
        category: 'core',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-controller': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-controller']);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        expect.arrayContaining(['aeos-controller']),
        expect.any(Object)
      );
      expect(mockOutput.success).toHaveBeenCalledWith(
        'aeos-controller installed successfully'
      );
    });

    it('maintains alphabetical order for non-controller services', async () => {
      const mockServices = {
        'aeos-dashboard': {
          name: 'aeos-dashboard',
          helmReleaseName: 'aeos-dashboard',
          chartPath: './charts/aeos-dashboard',
          namespace: 'default',
          category: 'core',
        },
        'aeos-controller': {
          name: 'aeos-controller',
          helmReleaseName: 'aeos-controller',
          chartPath: './charts/aeos-controller',
          namespace: 'aeos-system',
          category: 'core',
        },
        'aeos-broker': {
          name: 'aeos-broker',
          helmReleaseName: 'aeos-broker',
          chartPath: './charts/aeos-broker',
          namespace: 'default',
          category: 'core',
        },
        'aeos-api': {
          name: 'aeos-api',
          helmReleaseName: 'aeos-api',
          chartPath: './charts/aeos-api',
          namespace: 'default',
          category: 'core',
        },
      };
      mockGetInstallableServices.mockReturnValue(mockServices);
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', '-y']);

      const helmInstallCalls = mockExeca.mock.calls.filter(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );

      // aeos-controller should be first
      expect(helmInstallCalls[0][1]).toContain('aeos-controller');
      // Others should be alphabetical
      expect(helmInstallCalls[1][1]).toContain('aeos-api');
      expect(helmInstallCalls[2][1]).toContain('aeos-broker');
      expect(helmInstallCalls[3][1]).toContain('aeos-dashboard');
    });
  });

  describe('storage backend', () => {
    const pgConfig = {
      clusterInfo: {
        context: 'test-cluster',
        type: 'minikube',
        namespace: 'default',
      },
      storage: {
        backend: 'postgresql',
        postgresql: {
          host: 'db.example.com',
          port: 5432,
          database: 'aeos',
          user: 'aeos_user',
          passwordSecretName: 'my-secret',
          passwordSecretKey: 'password',
          sslMode: 'require',
        },
      },
    } as any;

    it('rejects unknown backend value from CLI flag', async () => {
      const command = createInstallCommand(mockConfig);

      await expect(
        command.parseAsync(['node', 'test', '--backend', 'mysql'])
      ).rejects.toThrow('process.exit called');

      expect(mockOutput.error).toHaveBeenCalledWith(
        "Invalid backend value: mysql. Expected 'etcd' or 'postgresql'."
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('errors when storage.backend is postgresql but storage.postgresql block is missing', async () => {
      const brokenConfig = {
        ...mockConfig,
        storage: {backend: 'postgresql'},
      };
      const command = createInstallCommand(brokenConfig);

      await expect(command.parseAsync(['node', 'test'])).rejects.toThrow(
        'process.exit called'
      );

      expect(mockOutput.error).toHaveBeenCalledWith(
        expect.stringContaining("missing 'storage.postgresql' block")
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('errors when storage.postgresql is missing required fields', async () => {
      const brokenConfig = {
        ...mockConfig,
        storage: {
          backend: 'postgresql',
          postgresql: {host: 'db.example.com'},
        },
      };
      const command = createInstallCommand(brokenConfig);

      await expect(command.parseAsync(['node', 'test'])).rejects.toThrow(
        'process.exit called'
      );

      expect(mockOutput.error).toHaveBeenCalledWith(
        expect.stringContaining('storage.postgresql.user')
      );
    });

    it('reads backend from config.storage.backend by default', async () => {
      const mockService = {
        name: 'aeos-controller',
        helmReleaseName: 'aeos-controller',
        chartPath: './charts/aeos-controller',
        namespace: 'aeos-system',
        installArgs: ['--create-namespace', '--set', 'rbac.enable=true'],
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-controller': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(pgConfig);
      await command.parseAsync(['node', 'test', 'aeos-controller']);

      const installCall = mockExeca.mock.calls.find(
        (call: any) =>
          call[0] === 'helm' &&
          call[1][0] === 'upgrade' &&
          call[1].includes('aeos-controller')
      );
      expect(installCall).toBeDefined();
      const args = installCall![1];
      expect(args).toContain('storage.backend=postgresql');
    });

    it('CLI --backend overrides config.storage.backend', async () => {
      const mockService = {
        name: 'aeos-controller',
        helmReleaseName: 'aeos-controller',
        chartPath: './charts/aeos-controller',
        namespace: 'aeos-system',
        installArgs: ['--create-namespace', '--set', 'rbac.enable=true'],
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-controller': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(pgConfig);
      await command.parseAsync([
        'node',
        'test',
        'aeos-controller',
        '--backend',
        'etcd',
      ]);

      const installCall = mockExeca.mock.calls.find(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );
      expect(installCall).toBeDefined();
      const args = installCall![1];
      expect(args.join(' ')).not.toContain('storage.backend=postgresql');
    });

    it('passes only storage.backend=postgresql to aeos-controller (no connection details)', async () => {
      const mockService = {
        name: 'aeos-controller',
        helmReleaseName: 'aeos-controller',
        chartPath: './charts/aeos-controller',
        namespace: 'aeos-system',
        installArgs: ['--create-namespace', '--set', 'rbac.enable=true'],
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-controller': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(pgConfig);
      await command.parseAsync(['node', 'test', 'aeos-controller']);

      const installCall = mockExeca.mock.calls.find(
        (call: any) =>
          call[0] === 'helm' &&
          call[1][0] === 'upgrade' &&
          call[1].includes('aeos-controller')
      );
      expect(installCall).toBeDefined();
      const args = installCall![1];
      expect(args).toContain('storage.backend=postgresql');
      expect(args.join(' ')).not.toContain('postgresql.host');
    });

    it('passes translated --set keys to aeos-apiserver in postgresql mode', async () => {
      const mockService = {
        name: 'aeos-apiserver',
        helmReleaseName: 'aeos-apiserver',
        chartPath: './charts/aeos-apiserver',
        namespace: 'aeos-system',
        requiresBackend: 'postgresql',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-apiserver': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(pgConfig);
      await command.parseAsync(['node', 'test', 'aeos-apiserver']);

      const installCall = mockExeca.mock.calls.find(
        (call: any) =>
          call[0] === 'helm' &&
          call[1][0] === 'upgrade' &&
          call[1].includes('aeos-apiserver')
      );
      expect(installCall).toBeDefined();
      const args = installCall![1];
      expect(args).toContain('postgresql.host=db.example.com');
      expect(args).toContain('postgresql.user=aeos_user');
      expect(args).toContain('postgresql.passwordSecretName=my-secret');
      expect(args).toContain('postgresql.sslMode=require');
      expect(args.join(' ')).not.toContain('storage.backend=postgresql');
    });

    it('does not append backend args in etcd mode (default)', async () => {
      const mockService = {
        name: 'aeos-controller',
        helmReleaseName: 'aeos-controller',
        chartPath: './charts/aeos-controller',
        namespace: 'aeos-system',
        installArgs: ['--create-namespace', '--set', 'rbac.enable=true'],
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-controller': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-controller']);

      const installCall = mockExeca.mock.calls.find(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );
      expect(installCall).toBeDefined();
      const args = installCall![1];
      expect(args.join(' ')).not.toContain('storage.backend');
      expect(args.join(' ')).not.toContain('postgresql.host');
    });
  });

  describe('aeos-apiserver readiness checks', () => {
    const pgConfig = {
      clusterInfo: {
        context: 'test-cluster',
        type: 'minikube',
        namespace: 'default',
      },
      storage: {
        backend: 'postgresql',
        postgresql: {
          host: 'db.example.com',
          user: 'aeos_user',
          passwordSecretName: 'my-secret',
          sslMode: 'require',
        },
      },
    } as any;

    it('waits for aeos-apiserver readiness after install in postgresql mode', async () => {
      const mockService = {
        name: 'aeos-apiserver',
        helmReleaseName: 'aeos-apiserver',
        chartPath: './charts/aeos-apiserver',
        namespace: 'aeos-system',
        requiresBackend: 'postgresql',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-apiserver': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});
      mockRunReadinessChecks.mockResolvedValue([
        {name: 'APIServices available', passed: true, durationMs: 100},
        {name: 'API group registered', passed: true, durationMs: 100},
      ]);

      const command = createInstallCommand(pgConfig);
      await command.parseAsync(['node', 'test', 'aeos-apiserver']);

      expect(mockRunReadinessChecks).toHaveBeenCalledWith(120, 'postgresql');
    });

    it('exits with error if aeos-apiserver readiness check fails', async () => {
      const mockService = {
        name: 'aeos-apiserver',
        helmReleaseName: 'aeos-apiserver',
        chartPath: './charts/aeos-apiserver',
        namespace: 'aeos-system',
        requiresBackend: 'postgresql',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-apiserver': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});
      mockRunReadinessChecks.mockResolvedValue([
        {
          name: 'APIServices available',
          passed: false,
          durationMs: 100,
          message: 'timed out',
        },
      ]);

      const command = createInstallCommand(pgConfig);
      await expect(
        command.parseAsync(['node', 'test', 'aeos-apiserver'])
      ).rejects.toThrow('process.exit called');

      expect(mockOutput.error).toHaveBeenCalledWith(
        'aeos-apiserver is not ready. Stopping installation.'
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('exits with error if aeos-apiserver readiness check throws', async () => {
      const mockService = {
        name: 'aeos-apiserver',
        helmReleaseName: 'aeos-apiserver',
        chartPath: './charts/aeos-apiserver',
        namespace: 'aeos-system',
        requiresBackend: 'postgresql',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-apiserver': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});
      mockRunReadinessChecks.mockRejectedValue(new Error('kubectl not found'));

      const command = createInstallCommand(pgConfig);
      await expect(
        command.parseAsync(['node', 'test', 'aeos-apiserver'])
      ).rejects.toThrow('process.exit called');

      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('does not run readiness checks for aeos-apiserver in etcd mode', async () => {
      const mockService = {
        name: 'aeos-apiserver',
        helmReleaseName: 'aeos-apiserver',
        chartPath: './charts/aeos-apiserver',
        namespace: 'aeos-system',
        requiresBackend: 'postgresql',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-apiserver': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-apiserver']);

      expect(mockRunReadinessChecks).not.toHaveBeenCalled();
    });

    it('does not run readiness checks for other services in postgresql mode', async () => {
      const mockService = {
        name: 'aeos-controller',
        helmReleaseName: 'aeos-controller',
        chartPath: './charts/aeos-controller',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-controller': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(pgConfig);
      await command.parseAsync(['node', 'test', 'aeos-controller']);

      expect(mockRunReadinessChecks).not.toHaveBeenCalled();
    });

    it('waits for aeos-apiserver readiness in interactive mode', async () => {
      const mockService = {
        name: 'aeos-apiserver',
        helmReleaseName: 'aeos-apiserver',
        chartPath: './charts/aeos-apiserver',
        namespace: 'aeos-system',
        requiresBackend: 'postgresql',
        category: 'core',
        mandatory: true,
        enabled: true,
      };
      Object.assign(mockAeosServices, {'aeos-apiserver': mockService});
      Object.assign(mockAeosDependencies, {
        'cert-manager-repo': {
          name: 'cert-manager-repo',
          command: 'helm',
          args: ['repo', 'add', 'jetstack', 'https://charts.jetstack.io'],
          description: 'Add Jetstack Helm repository',
        },
        'helm-repo-update': {
          name: 'helm-repo-update',
          command: 'helm',
          args: ['repo', 'update'],
          description: 'Update Helm repositories',
        },
        'cert-manager': {
          name: 'cert-manager',
          command: 'helm',
          args: [
            'upgrade',
            '--install',
            'cert-manager',
            'jetstack/cert-manager',
          ],
          description: 'Certificate management',
        },
        'gateway-api-crds': {
          name: 'gateway-api-crds',
          command: 'kubectl',
          args: ['apply', '-f', 'https://example.com/gateway-api.yaml'],
          description: 'Gateway API CRDs',
        },
      });
      mockGetInstallableServices.mockReturnValue({
        'aeos-apiserver': mockService,
      });
      mockExeca.mockResolvedValue({stdout: ''});
      mockPrompt.mockResolvedValue({
        components: ['aeos-apiserver'],
        installGatewayApi: false,
      });
      mockRunReadinessChecks.mockResolvedValue([
        {name: 'APIServices available', passed: true, durationMs: 100},
        {name: 'API group registered', passed: true, durationMs: 100},
      ]);

      const command = createInstallCommand(pgConfig);
      await command.parseAsync(['node', 'test']);

      expect(mockRunReadinessChecks).toHaveBeenCalledWith(120, 'postgresql');
    });
  });

  describe('service dependencies (requires)', () => {
    const brokerService = {
      name: 'aeos-broker',
      helmReleaseName: 'aeos-broker',
      chartPath: './charts/aeos-broker',
    };
    const tenantService = {
      name: 'aeos-tenant',
      helmReleaseName: 'aeos-tenant',
      chartPath: './charts/aeos-tenant',
      requires: ['aeos-broker'],
    };

    it('installs a required dependency before the requested service', async () => {
      mockGetInstallableServices.mockReturnValue({
        'aeos-broker': brokerService,
        'aeos-tenant': tenantService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-tenant']);

      const helmInstallCalls = mockExeca.mock.calls.filter(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );
      expect(helmInstallCalls).toHaveLength(2);
      expect(helmInstallCalls[0][1]).toContain('aeos-broker');
      expect(helmInstallCalls[1][1]).toContain('aeos-tenant');
      expect(mockOutput.success).toHaveBeenCalledWith(
        'aeos-broker installed successfully'
      );
      expect(mockOutput.success).toHaveBeenCalledWith(
        'aeos-tenant installed successfully'
      );
    });

    it('does not install a required dependency twice when it is also requested explicitly', async () => {
      mockGetInstallableServices.mockReturnValue({
        'aeos-broker': brokerService,
        'aeos-tenant': tenantService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-broker', 'aeos-tenant']);

      const brokerInstallCalls = mockExeca.mock.calls.filter(
        (call: any) =>
          call[0] === 'helm' &&
          call[1][0] === 'upgrade' &&
          call[1].includes('aeos-broker')
      );
      expect(brokerInstallCalls).toHaveLength(1);
    });

    it('skips dependency installation and warns when --no-deps is passed', async () => {
      mockGetInstallableServices.mockReturnValue({
        'aeos-broker': brokerService,
        'aeos-tenant': tenantService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-tenant', '--no-deps']);

      const helmInstallCalls = mockExeca.mock.calls.filter(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );
      expect(helmInstallCalls).toHaveLength(1);
      expect(helmInstallCalls[0][1]).toContain('aeos-tenant');
      expect(mockOutput.warning).toHaveBeenCalledWith(
        expect.stringContaining('--no-deps')
      );
    });

    it('does not loop on a circular requires chain', async () => {
      const serviceA = {
        name: 'service-a',
        helmReleaseName: 'service-a',
        chartPath: './charts/service-a',
        requires: ['service-b'],
      };
      const serviceB = {
        name: 'service-b',
        helmReleaseName: 'service-b',
        chartPath: './charts/service-b',
        requires: ['service-a'],
      };
      mockGetInstallableServices.mockReturnValue({
        'service-a': serviceA,
        'service-b': serviceB,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'service-a']);

      const helmInstallCalls = mockExeca.mock.calls.filter(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );
      expect(helmInstallCalls).toHaveLength(2);
    });

    it('does not warn on --no-deps when the requested service has no dependency to skip', async () => {
      mockGetInstallableServices.mockReturnValue({
        'aeos-broker': brokerService,
        'aeos-tenant': tenantService,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-broker', '--no-deps']);

      expect(mockOutput.warning).not.toHaveBeenCalled();
    });

    it('passes the dependency override args to helm when --no-deps skips a requires', async () => {
      const tenantWithOverride = {
        ...tenantService,
        dependencyOverrideArgs: ['--set', 'memory.requireBroker=false'],
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-broker': brokerService,
        'aeos-tenant': tenantWithOverride,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-tenant', '--no-deps']);

      const tenantInstallCall = mockExeca.mock.calls.find(
        (call: any) =>
          call[0] === 'helm' &&
          call[1][0] === 'upgrade' &&
          call[1].includes('aeos-tenant')
      );
      expect(tenantInstallCall).toBeDefined();
      expect(tenantInstallCall![1].join(' ')).toContain(
        '--set memory.requireBroker=false'
      );
    });

    // The override must key on the dependency actually being absent, not on
    // --no-deps having been passed: with both named, the broker IS installed
    // alongside, so overriding its preflight away would be wrong. `= skipDeps`
    // passed every other test in this file.
    it('does not pass the override when --no-deps is given but the dependency is installed alongside', async () => {
      const tenantWithOverride = {
        ...tenantService,
        dependencyOverrideArgs: ['--set', 'memory.requireBroker=false'],
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-broker': brokerService,
        'aeos-tenant': tenantWithOverride,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync([
        'node',
        'test',
        'aeos-broker',
        'aeos-tenant',
        '--no-deps',
      ]);

      const tenantInstallCall = mockExeca.mock.calls.find(
        (call: any) =>
          call[0] === 'helm' &&
          call[1][0] === 'upgrade' &&
          call[1].includes('aeos-tenant')
      );
      expect(tenantInstallCall).toBeDefined();
      expect(tenantInstallCall![1].join(' ')).not.toContain(
        'memory.requireBroker=false'
      );
    });

    // The mirror: without --no-deps and with the dependency present, the
    // override must also stay off. `missingRequires = true` passed everything.
    it('does not pass the override on a normal install that pulls the dependency in', async () => {
      const tenantWithOverride = {
        ...tenantService,
        dependencyOverrideArgs: ['--set', 'memory.requireBroker=false'],
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-broker': brokerService,
        'aeos-tenant': tenantWithOverride,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-tenant']);

      const tenantInstallCall = mockExeca.mock.calls.find(
        (call: any) =>
          call[0] === 'helm' &&
          call[1][0] === 'upgrade' &&
          call[1].includes('aeos-tenant')
      );
      expect(tenantInstallCall).toBeDefined();
      expect(tenantInstallCall![1].join(' ')).not.toContain(
        'memory.requireBroker=false'
      );
    });

    it('skips (with a warning) a dependency that is not installable, without failing the install', async () => {
      const tenantWithMissingDep = {
        ...tenantService,
        requires: ['missing-dep'],
      };
      mockGetInstallableServices.mockReturnValue({
        'aeos-tenant': tenantWithMissingDep,
      });
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', 'aeos-tenant']);

      expect(mockOutput.warning).toHaveBeenCalledWith(
        expect.stringContaining('missing-dep')
      );
      expect(mockOutput.error).not.toHaveBeenCalledWith(
        "service 'missing-dep' not found"
      );
      expect(mockOutput.success).toHaveBeenCalledWith(
        'aeos-tenant installed successfully'
      );
    });
  });

  describe('requires ordering outside the named-service path', () => {
    it('installs a required dependency before the mandatory service that needs it in interactive mode', async () => {
      Object.assign(mockAeosServices, {
        'aeos-broker': {
          name: 'aeos-broker',
          helmReleaseName: 'aeos-broker',
          chartPath: './charts/aeos-broker',
          category: 'service',
          description: 'Broker',
          enabled: true,
          mandatory: true,
        },
        'aeos-tenant': {
          name: 'aeos-tenant',
          helmReleaseName: 'aeos-tenant',
          chartPath: './charts/aeos-tenant',
          category: 'core',
          description: 'Tenant',
          enabled: true,
          mandatory: true,
          requires: ['aeos-broker'],
        },
      });
      Object.assign(mockAeosDependencies, {
        'cert-manager-repo': {
          name: 'cert-manager-repo',
          command: 'helm',
          args: ['repo', 'add', 'jetstack', 'https://charts.jetstack.io'],
          description: 'Add Jetstack Helm repository',
        },
        'helm-repo-update': {
          name: 'helm-repo-update',
          command: 'helm',
          args: ['repo', 'update'],
          description: 'Update Helm repositories',
        },
        'cert-manager': {
          name: 'cert-manager',
          command: 'helm',
          args: [
            'upgrade',
            '--install',
            'cert-manager',
            'jetstack/cert-manager',
          ],
          description: 'Certificate management',
        },
        'gateway-api-crds': {
          name: 'gateway-api-crds',
          command: 'kubectl',
          args: ['apply', '-f', 'https://example.com/gateway-api.yaml'],
          description: 'Gateway API CRDs',
        },
      });
      mockGetInstallableServices.mockReturnValue(mockAeosServices);
      mockPrompt.mockResolvedValue({components: []});
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test']);

      const helmInstallCalls = mockExeca.mock.calls.filter(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );
      const brokerIndex = helmInstallCalls.findIndex((call: any) =>
        call[1].includes('aeos-broker')
      );
      const tenantIndex = helmInstallCalls.findIndex((call: any) =>
        call[1].includes('aeos-tenant')
      );
      expect(brokerIndex).toBeGreaterThanOrEqual(0);
      expect(tenantIndex).toBeGreaterThan(brokerIndex);
    });

    it('installs a required dependency before its dependent in -y mode even against alphabetical order', async () => {
      // 'graph-a' requires 'graph-z' — alphabetical order alone would install
      // the dependent first, which is exactly the bug this test guards against.
      const mockServices = {
        'graph-a': {
          name: 'graph-a',
          helmReleaseName: 'graph-a',
          chartPath: './charts/graph-a',
          category: 'service',
          requires: ['graph-z'],
        },
        'graph-z': {
          name: 'graph-z',
          helmReleaseName: 'graph-z',
          chartPath: './charts/graph-z',
          category: 'service',
        },
      };
      mockGetInstallableServices.mockReturnValue(mockServices);
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', '-y']);

      const helmInstallCalls = mockExeca.mock.calls.filter(
        (call: any) => call[0] === 'helm' && call[1][0] === 'upgrade'
      );
      const zIndex = helmInstallCalls.findIndex((call: any) =>
        call[1].includes('graph-z')
      );
      const aIndex = helmInstallCalls.findIndex((call: any) =>
        call[1].includes('graph-a')
      );
      expect(zIndex).toBeGreaterThanOrEqual(0);
      expect(aIndex).toBeGreaterThan(zIndex);
    });

    it('applies the dependency override in -y mode when a requires is not installable', async () => {
      // Mirrors a dependency disabled via .aeosrc.yaml: getInstallableServices
      // never returns it, so resolveServiceOrder drops it with a warning
      // rather than installing it — the dependent still needs the override.
      const mockServices = {
        'graph-a': {
          name: 'graph-a',
          helmReleaseName: 'graph-a',
          chartPath: './charts/graph-a',
          category: 'service',
          requires: ['graph-z'],
          dependencyOverrideArgs: ['--set', 'requireGraphZ=false'],
        },
      };
      mockGetInstallableServices.mockReturnValue(mockServices);
      mockExeca.mockResolvedValue({stdout: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync(['node', 'test', '-y']);

      const aInstallCall = mockExeca.mock.calls.find(
        (call: any) =>
          call[0] === 'helm' &&
          call[1][0] === 'upgrade' &&
          call[1].includes('graph-a')
      );
      expect(aInstallCall).toBeDefined();
      expect(aInstallCall![1]).toEqual(
        expect.arrayContaining(['--set', 'requireGraphZ=false'])
      );
    });
  });

  describe('version validation', () => {
    it('rejects invalid AEOS version format', async () => {
      const command = createInstallCommand(mockConfig);

      await expect(
        command.parseAsync([
          'node',
          'test',
          'aeos-api',
          '--aeos-version',
          'invalid',
        ])
      ).rejects.toThrow('process.exit called');

      expect(mockOutput.error).toHaveBeenCalledWith(
        'Invalid AEOS version format: invalid. Expected semantic versioning (e.g., 0.1.50)'
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('rejects invalid marketplace version format', async () => {
      const command = createInstallCommand(mockConfig);

      await expect(
        command.parseAsync([
          'node',
          'test',
          'marketplace/services/phoenix',
          '--marketplace-version',
          'v1.2',
        ])
      ).rejects.toThrow('process.exit called');

      expect(mockOutput.error).toHaveBeenCalledWith(
        'Invalid marketplace version format: v1.2. Expected semantic versioning (e.g., 0.1.7)'
      );
      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it('accepts version with pre-release tag', async () => {
      const mockService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath:
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:0.1.57',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({'aeos-api': mockService});
      mockExeca.mockResolvedValue({stdout: '', stderr: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync([
        'node',
        'test',
        'aeos-api',
        '--aeos-version',
        '1.0.0-rc1',
      ]);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        expect.arrayContaining([
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:1.0.0-rc1',
        ]),
        expect.any(Object)
      );
    });

    it('accepts version with build metadata', async () => {
      const mockService = {
        name: 'aeos-api',
        helmReleaseName: 'aeos-api',
        chartPath:
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:0.1.57',
        namespace: 'aeos-system',
      };
      mockGetInstallableServices.mockReturnValue({'aeos-api': mockService});
      mockExeca.mockResolvedValue({stdout: '', stderr: ''});

      const command = createInstallCommand(mockConfig);
      await command.parseAsync([
        'node',
        'test',
        'aeos-api',
        '--aeos-version',
        '1.0.0+20240101',
      ]);

      expect(mockExeca).toHaveBeenCalledWith(
        'helm',
        expect.arrayContaining([
          'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-api:1.0.0+20240101',
        ]),
        expect.any(Object)
      );
    });

    it('rejects version with special characters', async () => {
      const command = createInstallCommand(mockConfig);

      await expect(
        command.parseAsync([
          'node',
          'test',
          'aeos-api',
          '--aeos-version',
          '0.1.50; rm -rf /',
        ])
      ).rejects.toThrow('process.exit called');

      expect(mockOutput.error).toHaveBeenCalledWith(
        'Invalid AEOS version format: 0.1.50; rm -rf /. Expected semantic versioning (e.g., 0.1.50)'
      );
    });
  });
});
