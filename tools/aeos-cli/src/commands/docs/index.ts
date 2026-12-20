import chalk from 'chalk';
import {Command} from 'commander';
import open from 'open';
import type {AeosConfig} from '../../lib/config.js';

const DOCS_URL = 'https://pankajpatel-123.github.io/agentic-engineering-os/';

export async function openDocs() {
  console.log(`Opening AEOS documentation: ${chalk.blue(DOCS_URL)}`);

  // Brief pause before opening browser
  await new Promise((resolve) => setTimeout(resolve, 500));

  // Open browser
  await open(DOCS_URL);
}

export function createDocsCommand(_: AeosConfig): Command {
  const docsCommand = new Command('docs');
  docsCommand
    .description('Open the AEOS documentation in your browser')
    .action(openDocs);

  return docsCommand;
}
