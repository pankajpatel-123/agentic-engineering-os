/**
 * Centralized AEOS service definitions used by both install and status commands
 */

import {loadConfig, getMarketplaceRegistry} from './lib/config.js';
import type {
  AeosService,
  ServiceCollection,
  AeosDependency,
  DependencyCollection,
} from './types/aeosService.js';
import {createRequire} from 'module';

const require = createRequire(import.meta.url);
const packageJson = require('../package.json');

export type {
  AeosService,
  ServiceCollection,
  AeosDependency,
  DependencyCollection,
};

const REGISTRY_BASE =
  'oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts';
const CHART_VERSION = `${packageJson.version as string}`;

/**
 * Dependencies that should be installed before AEOS services
 * Note: Dependencies will be installed in the order they are defined here
 */
export const aeosDependencies: DependencyCollection = {
  'cert-manager-repo': {
    name: 'cert-manager-repo',
    command: 'helm',
    args: [
      'repo',
      'add',
      'jetstack',
      'https://charts.jetstack.io',
      '--force-update',
    ],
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
      '--namespace',
      'cert-manager',
      '--create-namespace',
      '--set',
      'crds.enabled=true',
    ],
    description: 'Certificate management for Kubernetes',
  },

  'gateway-api-crds': {
    name: 'gateway-api-crds',
    command: 'kubectl',
    args: [
      'apply',
      '-f',
      'https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.3.0/standard-install.yaml',
    ],
    description: 'Gateway API CRDs',
  },
};

/**
 * Default AEOS services with their installation and status check configurations
 */
const defaultAeosServices: ServiceCollection = {
  'aeos-controller': {
    name: 'aeos-controller',
    helmReleaseName: 'aeos-controller',
    description: 'Core AEOS controller for managing AI resources',
    enabled: true,
    mandatory: true,
    category: 'core',
    namespace: 'aeos-system',
    chartPath: `${REGISTRY_BASE}/aeos-controller:${CHART_VERSION}`,
    installArgs: ['--create-namespace', '--set', 'rbac.enable=true'],
    k8sDeploymentName: 'aeos-controller',
    k8sDevDeploymentName: 'aeos-controller-devspace',
  },

  'aeos-apiserver': {
    name: 'aeos-apiserver',
    helmReleaseName: 'aeos-apiserver',
    description:
      'Aggregated API server serving aeos.pankajpatel-123.github.io APIs from PostgreSQL',
    enabled: true,
    mandatory: true,
    category: 'core',
    namespace: 'aeos-system',
    chartPath: `${REGISTRY_BASE}/aeos-apiserver:${CHART_VERSION}`,
    installArgs: ['--create-namespace'],
    k8sDeploymentName: 'aeos-apiserver',
    requiresBackend: 'postgresql',
  },

  'aeos-completions': {
    name: 'aeos-completions',
    helmReleaseName: 'aeos-completions',
    description: 'Completions execution engine for AEOS queries',
    enabled: true,
    mandatory: true,
    category: 'core',
    namespace: 'aeos-system',
    chartPath: `${REGISTRY_BASE}/aeos-completions:${CHART_VERSION}`,
    installArgs: ['--create-namespace'],
    k8sDeploymentName: 'aeos-completions',
  },

  'aeos-tenant': {
    name: 'aeos-tenant',
    helmReleaseName: 'aeos-tenant',
    description: 'Tenant provisioning with RBAC and resource quotas',
    enabled: true,
    mandatory: true,
    category: 'core',
    chartPath: `${REGISTRY_BASE}/aeos-tenant:${CHART_VERSION}`,
    installArgs: [],
    // Without a broker, a tenant loses conversation history (issue #2642).
    requires: ['aeos-broker'],
    dependencyOverrideArgs: ['--set', 'memory.requireBroker=false'],
  },

  'aeos-api': {
    name: 'aeos-api',
    helmReleaseName: 'aeos-api',
    description: 'API layer for interacting with AEOS resources',
    enabled: true,
    category: 'service',
    chartPath: `${REGISTRY_BASE}/aeos-api:${CHART_VERSION}`,
    installArgs: [],
    k8sServiceName: 'aeos-api',
    k8sServicePort: 80,
    k8sDeploymentName: 'aeos-api',
    k8sDevDeploymentName: 'aeos-api-devspace',
    k8sPortForwardLocalPort: 34780,
  },

  'aeos-dashboard': {
    name: 'aeos-dashboard',
    helmReleaseName: 'aeos-dashboard',
    description: 'AEOS Engineering Console',
    enabled: true,
    category: 'service',
    // namespace: undefined - uses current context namespace
    chartPath: `${REGISTRY_BASE}/aeos-dashboard:${CHART_VERSION}`,
    installArgs: [],
    k8sServiceName: 'aeos-dashboard',
    k8sServicePort: 3000,
    k8sDeploymentName: 'aeos-dashboard',
    k8sDevDeploymentName: 'aeos-dashboard-devspace',
    k8sPortForwardLocalPort: 3274,
  },

  'aeos-mcp': {
    name: 'aeos-mcp',
    helmReleaseName: 'aeos-mcp',
    description: 'AEOS Model Context Protocol server',
    enabled: true,
    category: 'service',
    // namespace: undefined - uses current context namespace
    chartPath: `${REGISTRY_BASE}/aeos-mcp:${CHART_VERSION}`,
    installArgs: [],
    k8sDeploymentName: 'aeos-mcp',
    k8sDevDeploymentName: 'aeos-mcp-devspace',
  },

  // aeos-broker replaces aeos-cluster-memory (renamed in v0.1.49). The old release
  // must be uninstalled first to avoid Helm ownership conflicts on shared
  // resources like the aeos-config-streaming ConfigMap.
  'aeos-broker': {
    name: 'aeos-broker',
    helmReleaseName: 'aeos-broker',
    description:
      'In-memory storage service with streaming support for AEOS queries',
    enabled: true,
    mandatory: true,
    category: 'service',
    chartPath: `${REGISTRY_BASE}/aeos-broker:${CHART_VERSION}`,
    installArgs: [],
    prerequisiteUninstalls: [{releaseName: 'aeos-cluster-memory'}],
    k8sDeploymentName: 'aeos-broker',
    k8sDevDeploymentName: 'aeos-broker-devspace',
  },

  'file-gateway': {
    name: 'file-gateway',
    helmReleaseName: 'file-gateway',
    description:
      'S3-compatible file storage gateway with REST API for shared storage access',
    enabled: true,
    category: 'service',
    namespace: 'default',
    chartPath: `${getMarketplaceRegistry()}/file-gateway`,
    installArgs: ['--create-namespace'],
    k8sServiceName: 'file-gateway-file-api',
    k8sServicePort: 8080,
    k8sPortForwardLocalPort: undefined,
    k8sDeploymentName: 'file-gateway-file-api',
    k8sDevDeploymentName: undefined,
  },

  'localhost-gateway': {
    name: 'localhost-gateway',
    helmReleaseName: 'localhost-gateway',
    description: 'Gateway for local development clusters',
    enabled: false, // Disabled - not needed for most users
    category: 'service',
    namespace: 'aeos-system',
    chartPath: `${REGISTRY_BASE}/localhost-gateway:${CHART_VERSION}`,
    installArgs: [],
  },

  noah: {
    name: 'noah',
    helmReleaseName: 'noah',
    description: 'Runtime administration agent with cluster privileges',
    enabled: true,
    category: 'service',
    chartPath: `${getMarketplaceRegistry()}/noah`,
    installArgs: [],
    k8sServiceName: 'noah-mcp',
    k8sServicePort: 8639,
    k8sDeploymentName: 'noah-mcp',
  },

  'kubernetes-mcp-server': {
    name: 'kubernetes-mcp-server',
    helmReleaseName: 'kubernetes-mcp-server',
    description:
      'Read-only Kubernetes MCP server exposing cluster resources as tools',
    enabled: true,
    category: 'service',
    chartPath: `${getMarketplaceRegistry()}/kubernetes-mcp-server`,
    installArgs: [],
    k8sServiceName: 'kubernetes-mcp-server',
    k8sServicePort: 8080,
    k8sDeploymentName: 'kubernetes-mcp-server',
  },

  'argo-make-author': {
    name: 'argo-make-author',
    helmReleaseName: 'argo-make-author',
    description: 'Conversational Argo WorkflowTemplate authoring agent',
    enabled: false,
    category: 'service',
    chartPath: `${getMarketplaceRegistry()}/argo-make-author`,
    installArgs: [],
  },
};

function applyConfigOverrides(defaults: ServiceCollection): ServiceCollection {
  const config = loadConfig();
  const overrides = config?.services || {};
  const result: ServiceCollection = {};

  for (const [key, service] of Object.entries(defaults)) {
    const override = overrides[key];
    result[key] =
      override && typeof override === 'object'
        ? {...service, ...override}
        : service;
  }

  return result;
}

/**
 * Core AEOS services - initialized with defaults and config overrides applied
 */
export const aeosServices: ServiceCollection =
  applyConfigOverrides(defaultAeosServices);

/**
 * Get services that can be installed via Helm charts (only enabled services).
 * When a backend is specified, services with a non-matching requiresBackend are excluded.
 */
export function getInstallableServices(
  backend: 'etcd' | 'postgresql' = 'etcd'
): ServiceCollection {
  const installable: ServiceCollection = {};

  for (const [key, service] of Object.entries(aeosServices)) {
    if (!service.enabled || !service.chartPath) continue;
    if (service.requiresBackend && service.requiresBackend !== backend)
      continue;
    installable[key] = service;
  }

  return installable;
}
