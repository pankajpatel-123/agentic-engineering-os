import axios from 'axios';
import type {AeosService, ServiceCollection} from '../types/aeosService.js';
import type {
  AnthropicMarketplaceManifest,
  AnthropicMarketplaceItem,
} from '../types/marketplace.js';
import {getMarketplaceRepoUrl, getMarketplaceRegistry} from './config.js';

export async function fetchMarketplaceManifest(): Promise<AnthropicMarketplaceManifest | null> {
  const repoUrl = getMarketplaceRepoUrl();
  const manifestUrl = `${repoUrl}/raw/main/marketplace.json`;

  try {
    const response = await axios.get<AnthropicMarketplaceManifest>(
      manifestUrl,
      {
        timeout: 10000,
        headers: {
          Accept: 'application/json',
        },
      }
    );

    const manifest = response.data;
    if (!Array.isArray(manifest?.items)) return manifest;
    return {
      ...manifest,
      items: manifest.items.map((item) =>
        !item.aeos && 'ark' in item && item.ark
          ? {...item, aeos: item.ark as AnthropicMarketplaceItem['aeos']}
          : item
      ),
    };
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
        return null;
      }
    }
    return null;
  }
}

export function mapMarketplaceItemToAeosService(
  item: AnthropicMarketplaceItem,
  registry?: string
): AeosService {
  const defaultRegistry = registry || getMarketplaceRegistry();

  const serviceName = item.name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '');
  const chartPath = item.aeos?.chartPath || `${defaultRegistry}/${serviceName}`;

  return {
    name: serviceName,
    helmReleaseName: item.aeos?.helmReleaseName || serviceName,
    description: item.description,
    enabled: true,
    category: 'marketplace',
    namespace: item.aeos?.namespace || serviceName,
    chartPath,
    installArgs: item.aeos?.installArgs || ['--create-namespace'],
    k8sServiceName: item.aeos?.k8sServiceName || serviceName,
    k8sServicePort: item.aeos?.k8sServicePort,
    k8sPortForwardLocalPort: item.aeos?.k8sPortForwardLocalPort,
    k8sDeploymentName: item.aeos?.k8sDeploymentName || serviceName,
    k8sDevDeploymentName: item.aeos?.k8sDevDeploymentName,
  };
}

export async function getMarketplaceServicesFromManifest(): Promise<ServiceCollection | null> {
  const manifest = await fetchMarketplaceManifest();
  if (!manifest || !manifest.items) {
    return null;
  }

  const services: ServiceCollection = {};
  for (const item of manifest.items) {
    if (item.aeos && item.type === 'service') {
      const serviceName = item.name
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/^-+|-+$/g, '');
      services[serviceName] = mapMarketplaceItemToAeosService(item);
    }
  }

  return Object.keys(services).length > 0 ? services : null;
}

export async function getMarketplaceAgentsFromManifest(): Promise<ServiceCollection | null> {
  const manifest = await fetchMarketplaceManifest();
  if (!manifest || !manifest.items) {
    return null;
  }

  const agents: ServiceCollection = {};
  for (const item of manifest.items) {
    if (item.aeos && item.type === 'agent') {
      const agentName = item.name
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/^-+|-+$/g, '');
      agents[agentName] = mapMarketplaceItemToAeosService(item);
    }
  }

  return Object.keys(agents).length > 0 ? agents : null;
}

export async function getMarketplaceExecutorsFromManifest(): Promise<ServiceCollection | null> {
  const manifest = await fetchMarketplaceManifest();
  if (!manifest || !manifest.items) {
    return null;
  }

  const executors: ServiceCollection = {};
  for (const item of manifest.items) {
    if (item.aeos && item.type === 'executor') {
      const executorName = item.name
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/^-+|-+$/g, '');
      executors[executorName] = mapMarketplaceItemToAeosService(item);
    }
  }

  return Object.keys(executors).length > 0 ? executors : null;
}
