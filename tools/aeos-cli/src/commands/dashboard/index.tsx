import chalk from 'chalk';
import {Command} from 'commander';
import open from 'open';
import ora from 'ora';
import type {AeosConfig} from '../../lib/config.js';
import {AeosServiceProxy} from '../../lib/aeosServiceProxy.js';
import {aeosServices} from '../../aeosServices.js';

export async function openDashboard(config: AeosConfig) {
  const spinner = ora('Connecting to dashboard').start();

  try {
    const dashboardService = aeosServices['aeos-dashboard'];
    const proxy = new AeosServiceProxy(
      dashboardService,
      3274, // DASH on phone keypad
      config.services?.reusePortForwards ?? false
    );

    const url = await proxy.start();
    spinner.succeed('Dashboard connected');

    console.log(`AEOS dashboard running on: ${chalk.green(url)}`);
    console.log(chalk.gray('Press Ctrl+C to stop'));

    // Brief pause before opening browser
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Open browser
    await open(url);

    // Handle Ctrl+C gracefully
    process.on('SIGINT', () => {
      proxy.stop();
      process.exit(0);
    });

    // Keep process alive
    process.stdin.resume();
  } catch (error) {
    spinner.fail(
      error instanceof Error ? error.message : 'Failed to start dashboard'
    );
    process.exit(1);
  }
}

export function createDashboardCommand(config: AeosConfig): Command {
  const dashboardCommand = new Command('dashboard');
  dashboardCommand
    .description('Open the AEOS dashboard in your browser')
    .action(() => openDashboard(config));

  return dashboardCommand;
}
