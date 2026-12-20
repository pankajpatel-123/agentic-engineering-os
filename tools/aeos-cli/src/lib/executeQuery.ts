/**
 * Shared query execution logic for both universal and resource-specific query commands
 */

import {execa} from 'execa';
import ora from 'ora';
import chalk from 'chalk';
import type {Query, QueryTarget, QueryParameter} from './types.js';
import {ExitCodes} from './errors.js';
import {AeosApiProxy} from './aeosApiProxy.js';
import {ChatClient, ToolCall, AeosMetadata} from './chatClient.js';
import {watchQueryEvents} from './brokerEvents.js';
import {loadConfig} from './config.js';

export interface QueryOptions {
  targetType: string;
  targetName: string;
  message: string;
  timeout?: string;
  watchTimeout?: string;
  verbose?: boolean;
  outputFormat?: string;
  sessionId?: string;
  conversationId?: string;
  parameters?: QueryParameter[];
}

interface StreamState {
  currentAgent?: string;
  toolCalls: Map<number, ToolCall>;
  content: string;
}

export async function executeQuery(options: QueryOptions): Promise<void> {
  if (options.outputFormat) {
    return executeQueryWithFormat(options);
  }

  let aeosApiProxy: AeosApiProxy | undefined;
  const spinner = ora('Connecting to AEOS API...').start();

  try {
    const config = loadConfig();
    aeosApiProxy = new AeosApiProxy(
      undefined,
      config.services?.reusePortForwards ?? false
    );
    const aeosApiClient = await aeosApiProxy.start();
    const chatClient = new ChatClient(aeosApiClient);

    spinner.text = 'Executing query...';

    const targetId = `${options.targetType}/${options.targetName}`;
    const messages = [{role: 'user' as const, content: options.message}];

    const state: StreamState = {
      toolCalls: new Map(),
      content: '',
    };

    let lastAgentName: string | undefined;
    let headerShown = false;
    let firstOutput = true;

    const sessionId = options.sessionId || process.env.AEOS_SESSION_ID;
    const conversationId =
      options.conversationId || process.env.AEOS_CONVERSATION_ID;

    await chatClient.sendMessage(
      targetId,
      messages,
      {
        streamingEnabled: true,
        sessionId,
        conversationId,
        queryTimeout: options.timeout,
        parameters: options.parameters,
      },
      (chunk: string, toolCalls?: ToolCall[], aeosMetadata?: AeosMetadata) => {
        if (firstOutput) {
          spinner.stop();
          firstOutput = false;
        }

        const agentName = aeosMetadata?.agent || aeosMetadata?.team;

        if (agentName && agentName !== lastAgentName) {
          if (lastAgentName) {
            if (state.content) {
              process.stdout.write('\n');
            }
            process.stdout.write('\n');
          }

          const prefix = aeosMetadata?.team ? '◆' : '●';
          const color = aeosMetadata?.team ? 'green' : 'cyan';
          process.stdout.write(chalk[color](`${prefix} ${agentName}\n`));
          lastAgentName = agentName;
          state.content = '';
          state.toolCalls.clear();
          headerShown = true;
        }

        if (toolCalls && toolCalls.length > 0) {
          for (const toolCall of toolCalls) {
            if (!state.toolCalls.has(toolCall.id as any)) {
              state.toolCalls.set(toolCall.id as any, toolCall);
              if (state.content) {
                process.stdout.write('\n');
              }
              process.stdout.write(
                chalk.magenta(`🔧 ${toolCall.function.name}\n`)
              );
            }
          }
        }

        if (chunk) {
          if (state.toolCalls.size > 0 && !state.content) {
            process.stdout.write('\n');
          }
          process.stdout.write(chunk);
          state.content += chunk;
        }
      }
    );

    if (spinner.isSpinning) {
      spinner.stop();
    }

    if ((state.content || state.toolCalls.size > 0) && headerShown) {
      process.stdout.write('\n');
    }

    if (aeosApiProxy) {
      aeosApiProxy.stop();
    }
  } catch (error) {
    if (spinner.isSpinning) {
      spinner.stop();
    }
    if (aeosApiProxy) {
      aeosApiProxy.stop();
    }

    console.error(
      chalk.red(error instanceof Error ? error.message : 'Unknown error')
    );
    process.exit(ExitCodes.CliError);
  }
}

async function executeQueryWithFormat(options: QueryOptions): Promise<void> {
  const timestamp = Date.now();
  const queryName = `cli-query-${timestamp}`;

  const queryManifest: Partial<Query> = {
    apiVersion: 'aeos.pankajpatel-123.github.io/v1alpha1',
    kind: 'Query',
    metadata: {
      name: queryName,
    },
    spec: {
      input: options.message,
      ...(options.timeout && {timeout: options.timeout}),
      ...((options.sessionId || process.env.AEOS_SESSION_ID) && {
        sessionId: options.sessionId || process.env.AEOS_SESSION_ID,
      }),
      ...((options.conversationId || process.env.AEOS_CONVERSATION_ID) && {
        conversationId:
          options.conversationId || process.env.AEOS_CONVERSATION_ID,
      }),
      target: {
        type: options.targetType,
        name: options.targetName,
      },
      ...(options.parameters && options.parameters.length > 0
        ? {parameters: options.parameters}
        : {}),
    },
  };

  try {
    const applied = await execa('kubectl', ['apply', '-f', '-', '-o', 'json'], {
      input: JSON.stringify(queryManifest),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    // Give Kubernetes a moment to process the resource before watching
    await new Promise((resolve) => setTimeout(resolve, 100));

    if (
      options.outputFormat === 'events' ||
      options.outputFormat === 'events-pretty'
    ) {
      await watchQueryEvents({
        queryName,
        queryUid: appliedUid(applied?.stdout),
        pretty: options.outputFormat === 'events-pretty',
      });
      return;
    }

    const timeoutSeconds = 300;
    await execa(
      'kubectl',
      [
        'wait',
        '--for=condition=Completed',
        `query/${queryName}`,
        `--timeout=${timeoutSeconds}s`,
      ],
      {timeout: timeoutSeconds * 1000}
    );

    if (options.outputFormat === 'name') {
      console.log(queryName);
    } else if (
      options.outputFormat === 'json' ||
      options.outputFormat === 'yaml'
    ) {
      const {stdout} = await execa(
        'kubectl',
        ['get', 'query', queryName, '-o', options.outputFormat],
        {stdio: 'pipe'}
      );
      console.log(stdout);
    } else {
      console.error(
        chalk.red(
          `Invalid output format: ${options.outputFormat}. Use: yaml, json, name, events, or events-pretty`
        )
      );
      process.exit(ExitCodes.CliError);
    }
  } catch (error) {
    console.error(
      chalk.red(error instanceof Error ? error.message : 'Unknown error')
    );
    process.exit(ExitCodes.CliError);
  }
}

/**
 * Parse a target string like "model/default" or "agent/weather"
 * Returns QueryTarget or null if invalid
 */
export function parseTarget(target: string): QueryTarget | null {
  const parts = target.split('/');
  if (parts.length !== 2) {
    return null;
  }
  return {
    type: parts[0],
    name: parts[1],
  };
}

/** Parse repeated `name=value` flags into QueryParameters (mirrors the faeos CLI). */
export function parseParameters(parameters: string[]): QueryParameter[] {
  return parameters.map((param) => {
    const idx = param.indexOf('=');
    if (idx === -1) {
      throw new Error(`parameter must be in name=value format, got: ${param}`);
    }
    const name = param.slice(0, idx).trim();
    const value = param.slice(idx + 1).trim();
    if (name === '') {
      throw new Error(`parameter name cannot be empty in: ${param}`);
    }
    return {name, value};
  });
}

function appliedUid(stdout: unknown): string | undefined {
  if (typeof stdout !== 'string' || !stdout) {
    return undefined;
  }
  try {
    const uid = (JSON.parse(stdout) as {metadata?: {uid?: unknown}}).metadata
      ?.uid;
    return typeof uid === 'string' && uid ? uid : undefined;
  } catch {
    return undefined;
  }
}
