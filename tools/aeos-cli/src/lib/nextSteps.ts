import chalk from 'chalk';

/**
 * Print helpful next steps after successful AEOS installation
 */
export function printNextSteps(): void {
  console.log();
  console.log(chalk.green.bold('✓ Installation complete'));
  console.log();
  console.log(chalk.gray('Next steps:'));
  console.log();
  console.log(
    `  ${chalk.gray('docs:')}              ${chalk.blue('https://pankajpatel-123.github.io/agentic-engineering-os/')}`
  );
  console.log(
    `  ${chalk.gray('create model:')}      ${chalk.white.bold('aeos models create default')}`
  );
  console.log(
    `  ${chalk.gray('open dashboard:')}    ${chalk.white.bold('aeos dashboard')}`
  );
  console.log(
    `  ${chalk.gray('show agents:')}       ${chalk.white.bold('kubectl get agents')}`
  );
  console.log(
    `  ${chalk.gray('run a query:')}       ${chalk.white.bold('aeos query model/default "What are large language models?"')}`
  );
  console.log(
    `  ${chalk.gray('interactive chat:')}  ${chalk.white.bold('aeos')} ${chalk.gray("# then choose 'Chat'")}`
  );
  console.log(
    `  ${chalk.gray('new project:')}       ${chalk.white.bold('aeos generate project my-agents')}`
  );
  console.log(
    `  ${chalk.gray('install faeos:')}      ${chalk.blue('https://pankajpatel-123.github.io/agentic-engineering-os/developer-guide/cli-tools/')}`
  );
  console.log();
}
