import {Command} from 'commander';
import type {AeosConfig} from '../../lib/config.js';

import {createGetCommand} from './get.js';

export function createClusterCommand(_: AeosConfig): Command {
  const cluster = new Command('cluster');
  cluster.description('Cluster management commands');

  cluster.addCommand(createGetCommand());

  return cluster;
}
