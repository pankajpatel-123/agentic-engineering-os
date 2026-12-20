import {Command} from 'commander';
import {render} from 'ink';
import ChatUI from '../../components/ChatUI.js';
import {AeosApiProxy} from '../../lib/aeosApiProxy.js';
import type {AeosConfig} from '../../lib/config.js';
import output from '../../lib/output.js';

export function createChatCommand(config: AeosConfig): Command {
  const chatCommand = new Command('chat');
  chatCommand
    .description('Start an interactive chat session with AEOS agents or models')
    .argument(
      '[target]',
      'Target to connect to (e.g., agent/sample-agent, model/default)'
    )
    .action(async (targetArg) => {
      // Direct target argument (e.g., "agent/sample-agent")
      const initialTargetId: string | undefined = targetArg;

      // Config is passed from main

      try {
        const proxy = new AeosApiProxy(
          undefined,
          config.services?.reusePortForwards ?? false
        );
        const aeosApiClient = await proxy.start();

        render(
          <ChatUI
            initialTargetId={initialTargetId}
            aeosApiClient={aeosApiClient}
            aeosApiProxy={proxy}
            config={config}
          />
        );
      } catch (error) {
        // Handle proxy startup failure or other errors
        output.error(
          error instanceof Error ? error.message : 'AEOS API connection failed'
        );
        process.exit(1);
      }
    });

  return chatCommand;
}
