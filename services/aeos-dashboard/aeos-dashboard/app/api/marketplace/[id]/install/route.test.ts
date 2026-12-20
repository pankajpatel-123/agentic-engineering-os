import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getRawMarketplaceItemById } from '@/lib/services/marketplace-server';
import type { GitHubMarketplaceItem } from '@/lib/services/marketplace-transform';

import { DELETE, POST } from './route';

const { mockSpawn } = vi.hoisted(() => {
  return { mockSpawn: vi.fn() };
});

vi.mock('node:child_process', () => {
  const mod = { spawn: mockSpawn };
  return { default: mod, ...mod };
});

vi.mock('@/lib/services/marketplace-server', () => ({
  getRawMarketplaceItemById: vi.fn(),
}));

const mockGetRawMarketplaceItemById = vi.mocked(getRawMarketplaceItemById);

function createRequest(url: string, options?: RequestInit) {
  const parsed = new URL(url, 'http://localhost');
  if (!parsed.searchParams.has('namespace')) {
    parsed.searchParams.set('namespace', 'team-a');
  }
  return new NextRequest(parsed, options);
}

const DEFAULT_SOURCE = 'agents-at-scale-marketplace';
const DEFAULT_SOURCE_URL =
  'https://raw.githubusercontent.com/mckinsey/agents-at-scale-marketplace/main/marketplace.json';

function mockResolvedItem(
  item: GitHubMarketplaceItem,
  sourceUrl: string = DEFAULT_SOURCE_URL,
  source: string = DEFAULT_SOURCE,
) {
  mockGetRawMarketplaceItemById.mockResolvedValueOnce({
    item,
    source,
    sourceLabel: source,
    sourceUrl,
  });
}

async function requestCommand(id: string) {
  const request = createRequest(
    `http://localhost/api/marketplace/${id}/install`,
    {
      method: 'POST',
      body: JSON.stringify({ mode: 'command' }),
    },
  );
  const response = await POST(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

const baseItem = {
  name: 'Phoenix',
  description: 'Observability platform',
  type: 'service' as const,
  aeos: {
    chartPath: 'oci://ghcr.io/mckinsey/agents-at-scale-marketplace/phoenix',
    helmReleaseName: 'phoenix',
  },
};

describe('POST /api/marketplace/[id]/install', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return 404 when item not found', async () => {
    mockGetRawMarketplaceItemById.mockResolvedValueOnce(null);

    const request = createRequest(
      'http://localhost/api/marketplace/nonexistent/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'nonexistent' }),
    });
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.error).toBe('Marketplace item not found');
  });

  it('should return 400 when no aeos config', async () => {
    mockResolvedItem({
      name: 'No Config',
      description: 'No aeos config',
    });

    const request = createRequest(
      'http://localhost/api/marketplace/no-config/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'no-config' }),
    });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('Item does not have installation configuration');
  });

  it('should return helm and aeos commands in command mode', async () => {
    mockResolvedItem({ ...baseItem });

    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'phoenix' }),
    });
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe('command');
    expect(data.helmCommand).toBe(
      'helm upgrade --install phoenix oci://ghcr.io/mckinsey/agents-at-scale-marketplace/phoenix',
    );
    expect(data.aeosCommand).toBe('aeos install marketplace/services/phoenix');
    expect(data.message).toBe(
      'Run one of these commands in your terminal to install',
    );
  });

  it('should include --namespace in helmCommand when namespace is set', async () => {
    mockResolvedItem({
      ...baseItem,
      aeos: { ...baseItem.aeos, namespace: 'monitoring' },
    });

    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'phoenix' }),
    });
    const data = await response.json();

    expect(data.helmCommand).toContain('--namespace monitoring');
    expect(data.namespace).toBe('monitoring');
  });

  it('should include extra args in helmCommand when installArgs present', async () => {
    mockResolvedItem({
      ...baseItem,
      aeos: { ...baseItem.aeos, installArgs: ['--set', 'key=value'] },
    });

    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'phoenix' }),
    });
    const data = await response.json();

    expect(data.helmCommand).toContain('--set key=value');
  });

  it('should use agents in aeosCommand for agent type', async () => {
    mockResolvedItem({
      ...baseItem,
      type: 'agent',
    });

    const request = createRequest(
      'http://localhost/api/marketplace/my-agent/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'my-agent' }),
    });
    const data = await response.json();

    expect(data.aeosCommand).toBe('aeos install marketplace/agents/my-agent');
  });

  it('should use executors in aeosCommand for executor type', async () => {
    mockResolvedItem({
      ...baseItem,
      type: 'executor',
    });

    const request = createRequest(
      'http://localhost/api/marketplace/my-executor/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'my-executor' }),
    });
    const data = await response.json();

    expect(data.aeosCommand).toBe(
      'aeos install marketplace/executors/my-executor',
    );
  });

  it('builds aeosCommand for a renamed source that points at the default manifest', async () => {
    mockResolvedItem({ ...baseItem }, DEFAULT_SOURCE_URL, 'aeos-official');

    const { data } = await requestCommand('phoenix');

    expect(data.aeosCommand).toBe('aeos install marketplace/services/phoenix');
  });

  it('builds aeosCommand for the github.com raw manifest URL', async () => {
    mockResolvedItem(
      { ...baseItem },
      'https://github.com/mckinsey/agents-at-scale-marketplace/raw/main/marketplace.json',
    );

    const { data } = await requestCommand('phoenix');

    expect(data.aeosCommand).toBe('aeos install marketplace/services/phoenix');
  });

  it('omits aeosCommand when the default source name points at another manifest', async () => {
    mockResolvedItem(
      { ...baseItem },
      'https://internal.example.com/marketplace.json',
      DEFAULT_SOURCE,
    );

    const { data } = await requestCommand('phoenix');

    expect(data.aeosCommand).toBeUndefined();
  });

  it('omits aeosCommand when the source URL is unknown', async () => {
    mockGetRawMarketplaceItemById.mockResolvedValueOnce({
      item: { ...baseItem },
      source: DEFAULT_SOURCE,
      sourceLabel: DEFAULT_SOURCE,
    });

    const { data } = await requestCommand('phoenix');

    expect(data.aeosCommand).toBeUndefined();
  });

  it('omits aeosCommand for items from a non-default source', async () => {
    mockResolvedItem(
      { ...baseItem },
      'https://internal.example.com/marketplace.json',
      'internal-mirror',
    );

    const { status, data } = await requestCommand('phoenix');

    expect(status).toBe(200);
    expect(data.aeosCommand).toBeUndefined();
    expect(data.helmCommand).toBe(
      'helm upgrade --install phoenix oci://ghcr.io/mckinsey/agents-at-scale-marketplace/phoenix',
    );
    expect(data.message).toBe('Run this command in your terminal to install');
  });

  it.each(['demo', 'channel'])(
    'omits aeosCommand for %s items the AEOS CLI cannot install',
    async type => {
      mockResolvedItem({ ...baseItem, type } as GitHubMarketplaceItem);

      const { data } = await requestCommand('item');

      expect(data.aeosCommand).toBeUndefined();
      expect(data.helmCommand).toContain('helm upgrade --install phoenix');
    },
  );

  it('omits aeosCommand when the item has no type', async () => {
    mockResolvedItem({ ...baseItem, type: undefined });

    const { data } = await requestCommand('phoenix');

    expect(data.aeosCommand).toBeUndefined();
  });

  it('looks the item up in the requested namespace', async () => {
    mockResolvedItem({ ...baseItem });

    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install?namespace=team-b',
      { method: 'POST', body: JSON.stringify({ mode: 'command' }) },
    );
    await POST(request, { params: Promise.resolve({ id: 'phoenix' }) });

    expect(mockGetRawMarketplaceItemById).toHaveBeenCalledWith(
      request,
      'phoenix',
      'team-b',
    );
  });

  it('always returns command mode and never spawns helm, even when mode is not command', async () => {
    mockResolvedItem({ ...baseItem });

    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'direct' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'phoenix' }),
    });
    const data = await response.json();

    expect(data.status).toBe('command');
    expect(data.helmCommand).toBeDefined();
    expect(mockSpawn).not.toHaveBeenCalled();
  });

  it('should default to command mode when request body is invalid', async () => {
    mockResolvedItem({ ...baseItem });

    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install',
      {
        method: 'POST',
        body: 'invalid json',
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'phoenix' }),
    });
    const data = await response.json();

    expect(data.status).toBe('command');
    expect(data.helmCommand).toBeDefined();
  });

  it('should return 500 when params rejects', async () => {
    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.reject(new Error('bad params')),
    });
    const data = await response.json();

    expect(response.status).toBe(500);
    expect(data.error).toBe('Failed to install marketplace item');
  });

  it('should reject invalid helmReleaseName', async () => {
    mockResolvedItem({
      ...baseItem,
      aeos: {
        helmReleaseName: 'INVALID-NAME', // uppercase not allowed
        chartPath: 'oci://example.com/chart',
      },
    });

    const request = createRequest(
      'http://localhost/api/marketplace/invalid/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'invalid' }),
    });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toContain('Validation failed');
  });

  it('should reject invalid namespace', async () => {
    mockResolvedItem({
      ...baseItem,
      aeos: {
        helmReleaseName: 'phoenix',
        chartPath: 'oci://example.com/chart',
        namespace: 'INVALID-NS', // uppercase not allowed
      },
    });

    const request = createRequest(
      'http://localhost/api/marketplace/invalid/install',
      {
        method: 'POST',
        body: JSON.stringify({ mode: 'command' }),
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ id: 'invalid' }),
    });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toContain('Validation failed');
  });
});

describe('DELETE /api/marketplace/[id]/install', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return 404 when item not found', async () => {
    mockGetRawMarketplaceItemById.mockResolvedValueOnce(null);

    const request = createRequest(
      'http://localhost/api/marketplace/nonexistent/install',
      {
        method: 'DELETE',
      },
    );
    const response = await DELETE(request, {
      params: Promise.resolve({ id: 'nonexistent' }),
    });
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.error).toBe('Marketplace item not found');
  });

  it('should return 400 when no helmReleaseName', async () => {
    mockResolvedItem({
      name: 'No Release',
      description: 'No helm release',
      aeos: { chartPath: 'some/path' },
    });

    const request = createRequest(
      'http://localhost/api/marketplace/no-release/install',
      {
        method: 'DELETE',
      },
    );
    const response = await DELETE(request, {
      params: Promise.resolve({ id: 'no-release' }),
    });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('Item does not have uninstallation configuration');
  });

  it('should return the uninstall command and not spawn helm', async () => {
    mockResolvedItem({ ...baseItem });

    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install',
      {
        method: 'DELETE',
      },
    );
    const response = await DELETE(request, {
      params: Promise.resolve({ id: 'phoenix' }),
    });
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe('command');
    expect(data.helmCommand).toBe('helm uninstall phoenix');
    expect(mockSpawn).not.toHaveBeenCalled();
  });

  it('should include --namespace in the uninstall command when namespace is set', async () => {
    mockResolvedItem({
      ...baseItem,
      aeos: { ...baseItem.aeos, namespace: 'monitoring' },
    });

    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install',
      {
        method: 'DELETE',
      },
    );
    const response = await DELETE(request, {
      params: Promise.resolve({ id: 'phoenix' }),
    });
    const data = await response.json();

    expect(data.status).toBe('command');
    expect(data.helmCommand).toContain('--namespace monitoring');
    expect(mockSpawn).not.toHaveBeenCalled();
  });

  it('should return 500 when params rejects', async () => {
    const request = createRequest(
      'http://localhost/api/marketplace/phoenix/install',
      {
        method: 'DELETE',
      },
    );
    const response = await DELETE(request, {
      params: Promise.reject(new Error('bad params')),
    });
    const data = await response.json();

    expect(response.status).toBe(500);
    expect(data.error).toBe('Failed to uninstall marketplace item');
  });
});
