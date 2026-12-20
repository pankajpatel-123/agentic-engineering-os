import {execa} from 'execa';
import {aeosServices} from '../aeosServices.js';
import type {HelmRelease} from './types.js';

/**
 * Version information for AEOS
 */
export interface AeosVersionInfo {
  current?: string;
  latest?: string;
  updateAvailable?: boolean;
}

/**
 * Fetch the latest AEOS version from GitHub releases
 * @returns Latest version string or undefined if fetch fails
 */
export async function fetchLatestVersion(): Promise<string | undefined> {
  try {
    const response = await fetch(
      'https://api.github.com/repos/pankajpatel-123/agentic-engineering-os/releases/latest'
    );
    if (response.ok) {
      const data = (await response.json()) as {tag_name: string};
      // Remove 'v' prefix if present for consistent comparison
      return data.tag_name.replace(/^v/, '');
    }
  } catch {
    // Silently fail
  }
  return undefined;
}

/**
 * Get current installed AEOS version from Helm
 * @returns Current version string or undefined if not found
 */
export async function fetchCurrentVersion(): Promise<string | undefined> {
  try {
    const controller = aeosServices['aeos-controller'];
    const {stdout} = await execa(
      'helm',
      ['list', '-n', controller.namespace!, '-o', 'json'],
      {stdio: 'pipe'}
    );
    const releases = JSON.parse(stdout) as HelmRelease[];
    const aeosController = releases.find(
      (r) => r.name === controller.helmReleaseName
    );
    return aeosController?.app_version;
  } catch {
    return undefined;
  }
}

/**
 * Fetch both current and latest versions in parallel
 * @returns Version information
 */
export async function fetchVersionInfo(): Promise<AeosVersionInfo> {
  const [current, latest] = await Promise.all([
    fetchCurrentVersion(),
    fetchLatestVersion(),
  ]);

  return {
    current,
    latest,
    updateAvailable: current && latest ? current !== latest : undefined,
  };
}
