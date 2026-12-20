import { describe, expect, it, vi } from 'vitest';

import { dynamic, metadata } from '@/app/layout';

vi.mock('next/font/google', () => ({
  Inter: () => ({ variable: '--font-inter' }),
}));

vi.mock('next/font/local', () => ({
  default: () => ({ variable: '--font-geist-mono' }),
}));

vi.mock('@/providers/GlobalProviders', () => ({
  GlobalProviders: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

describe('RootLayout metadata', () => {
  it('should have correct title and description', () => {
    expect(metadata.title).toBe('AEOS Engineering Console');
    expect(metadata.description).toBe(
      'Basic Configuration and Monitoring for AEOS',
    );
  });

  it('forces dynamic rendering so AUTH_MODE is read at runtime, not baked at build', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});
