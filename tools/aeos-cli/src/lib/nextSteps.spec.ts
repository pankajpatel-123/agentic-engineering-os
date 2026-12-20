import {vi} from 'vitest';
import {printNextSteps} from './nextSteps.js';

describe('printNextSteps', () => {
  let consoleLogSpy: vi.SpiedFunction<typeof console.log>;
  let output: string[] = [];

  beforeEach(() => {
    output = [];
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation((...args) => {
      output.push(args.join(' '));
    });
  });

  afterEach(() => {
    consoleLogSpy.mockRestore();
  });

  it('prints successful installation message', () => {
    printNextSteps();
    const fullOutput = output.join('\n');
    expect(fullOutput).toContain('✓ Installation complete');
  });

  it('includes all required commands', () => {
    printNextSteps();
    const fullOutput = output.join('\n');

    // Check for each command
    expect(fullOutput).toContain('aeos models create default');
    expect(fullOutput).toContain('aeos dashboard');
    expect(fullOutput).toContain('kubectl get agents');
    expect(fullOutput).toContain(
      'aeos query model/default "What are large language models?"'
    );
    expect(fullOutput).toContain('aeos');
    expect(fullOutput).toContain("# then choose 'Chat'");
    expect(fullOutput).toContain('aeos generate project my-agents');
  });

  it('includes all required links', () => {
    printNextSteps();
    const fullOutput = output.join('\n');

    // Check for documentation links
    expect(fullOutput).toContain(
      'https://pankajpatel-123.github.io/agentic-engineering-os/'
    );
    expect(fullOutput).toContain(
      'https://pankajpatel-123.github.io/agentic-engineering-os/developer-guide/cli-tools/'
    );
  });

  it('includes all section labels', () => {
    printNextSteps();
    const fullOutput = output.join('\n');

    // Check for labels
    expect(fullOutput).toContain('Next steps:');
    expect(fullOutput).toContain('docs:');
    expect(fullOutput).toContain('create model:');
    expect(fullOutput).toContain('open dashboard:');
    expect(fullOutput).toContain('show agents:');
    expect(fullOutput).toContain('run a query:');
    expect(fullOutput).toContain('interactive chat:');
    expect(fullOutput).toContain('new project:');
    expect(fullOutput).toContain('install faeos:');
  });

  it('has correct structure with empty lines', () => {
    printNextSteps();

    // Should have empty lines for formatting
    expect(output[0]).toBe('');
    expect(output[output.length - 1]).toBe('');
  });
});
