import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import {
  type ResolvedMarketplaceItem,
  getRawMarketplaceItemById,
} from '@/lib/services/marketplace-server';

const AEOS_CLI_MARKETPLACE_URLS = new Set([
  'https://raw.githubusercontent.com/mckinsey/agents-at-scale-marketplace/main/marketplace.json',
  'https://github.com/mckinsey/agents-at-scale-marketplace/raw/main/marketplace.json',
]);

const AEOS_CLI_CATEGORY_PATHS: Record<string, string> = {
  service: 'services',
  agent: 'agents',
  executor: 'executors',
};

/**
 * Helm release name validation (max 53 chars, RFC 1123)
 */
const helmReleaseNameSchema = z
  .string()
  .min(1, 'Helm release name is required')
  .max(53, 'Helm release name must be 53 characters or less')
  .regex(
    /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/,
    'Helm release name must consist of lowercase letters, numbers, hyphens, and dots, ' +
      'and must start and end with an alphanumeric character',
  );

/**
 * Kubernetes namespace validation (RFC 1123)
 */
const helmNamespaceSchema = z
  .string()
  .min(1, 'Namespace is required')
  .max(63, 'Namespace must be 63 characters or less')
  .regex(
    /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/,
    'Namespace must consist of lowercase letters, numbers, and hyphens, ' +
      'and must start and end with an alphanumeric character (RFC 1123)',
  );

/**
 * Builds the AEOS CLI install command, or undefined when the CLI cannot resolve the item.
 */
function buildAeosCommand(
  id: string,
  sourceUrl?: string,
  itemType?: string,
): string | undefined {
  if (!sourceUrl || !AEOS_CLI_MARKETPLACE_URLS.has(sourceUrl) || !itemType)
    return undefined;
  const categoryPath = AEOS_CLI_CATEGORY_PATHS[itemType];
  return categoryPath
    ? `aeos install marketplace/${categoryPath}/${id}`
    : undefined;
}

/**
 * Validate Helm release name and namespace inputs
 */
function validateHelmInputs(
  releaseName: string,
  namespace?: string,
): NextResponse | null {
  try {
    helmReleaseNameSchema.parse(releaseName);
    if (namespace) {
      helmNamespaceSchema.parse(namespace);
    }
    return null;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: `Validation failed: ${error.issues[0].message}` },
        { status: 400 },
      );
    }
    throw error;
  }
}

/**
 * Fetch and validate marketplace item exists
 */
async function fetchAndValidateMarketplaceItem(
  request: NextRequest,
  id: string,
  namespace: string,
) {
  const resolved = await getRawMarketplaceItemById(request, id, namespace);

  if (!resolved) {
    return {
      resolved: null,
      item: null,
      error: NextResponse.json(
        { error: 'Marketplace item not found' },
        { status: 404 },
      ),
    };
  }

  return { resolved, item: resolved.item, error: null };
}

/**
 * Build command response for installation
 */
function buildCommandResponse(
  { item, sourceUrl }: ResolvedMarketplaceItem,
  id: string,
  helmCommand: string,
  namespace?: string,
) {
  const aeosCommand = buildAeosCommand(id, sourceUrl, item.type);
  return NextResponse.json({
    status: 'command',
    name: item.name || id,
    helmCommand,
    aeosCommand,
    namespace,
    message: aeosCommand
      ? 'Run one of these commands in your terminal to install'
      : 'Run this command in your terminal to install',
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const namespace = request.nextUrl.searchParams.get('namespace');
    if (!namespace) {
      return NextResponse.json(
        { error: 'namespace query parameter is required' },
        { status: 400 },
      );
    }

    const { resolved, item, error } = await fetchAndValidateMarketplaceItem(
      request,
      id,
      namespace,
    );
    if (error) return error;

    if (!item.aeos?.chartPath || !item.aeos?.helmReleaseName) {
      return NextResponse.json(
        { error: 'Item does not have installation configuration' },
        { status: 400 },
      );
    }

    const aeos = item.aeos;

    const validationError = validateHelmInputs(
      aeos.helmReleaseName!,
      aeos.namespace,
    );
    if (validationError) return validationError;

    console.log(`Installing ${item.name} from ${aeos.chartPath}`);

    const helmArgs: string[] = [
      'upgrade',
      '--install',
      aeos.helmReleaseName!,
      aeos.chartPath!,
    ];

    if (aeos.namespace) {
      helmArgs.push('--namespace', aeos.namespace);
    }

    if (aeos.installArgs) {
      helmArgs.push(...aeos.installArgs);
    }

    const helmCommand = `helm ${helmArgs.join(' ')}`;

    return buildCommandResponse(resolved!, id, helmCommand, aeos.namespace);
  } catch (error) {
    console.error('Error installing marketplace item:', error);
    return NextResponse.json(
      { error: 'Failed to install marketplace item' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const namespace = request.nextUrl.searchParams.get('namespace');
    if (!namespace) {
      return NextResponse.json(
        { error: 'namespace query parameter is required' },
        { status: 400 },
      );
    }

    const { item, error } = await fetchAndValidateMarketplaceItem(
      request,
      id,
      namespace,
    );
    if (error) return error;

    if (!item.aeos?.helmReleaseName) {
      return NextResponse.json(
        { error: 'Item does not have uninstallation configuration' },
        { status: 400 },
      );
    }

    const aeos = item.aeos;

    const validationError = validateHelmInputs(
      aeos.helmReleaseName!,
      aeos.namespace,
    );
    if (validationError) return validationError;

    console.log(`Uninstalling ${item.name}`);

    const helmArgs: string[] = ['uninstall', aeos.helmReleaseName!];

    if (aeos.namespace) {
      helmArgs.push('--namespace', aeos.namespace);
    }

    const helmCommand = `helm ${helmArgs.join(' ')}`;

    return NextResponse.json({
      status: 'command',
      name: item.name,
      helmCommand,
      namespace: aeos.namespace,
      message: 'Run this command in your terminal to uninstall',
    });
  } catch (error) {
    console.error('Error uninstalling marketplace item:', error);
    return NextResponse.json(
      { error: 'Failed to uninstall marketplace item' },
      { status: 500 },
    );
  }
}
