import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { getOriginIcon, getOriginLabel } from './origin-icon';

describe('getOriginLabel', () => {
  it('returns AEOS when origin is undefined', () => {
    expect(getOriginLabel(undefined)).toBe('AEOS');
  });

  it('returns AEOS when origin is null', () => {
    expect(getOriginLabel(null)).toBe('AEOS');
  });

  it('returns AEOS when origin is an empty string', () => {
    expect(getOriginLabel('')).toBe('AEOS');
  });

  it('maps a github type to GitHub', () => {
    expect(getOriginLabel(JSON.stringify({ type: 'github' }))).toBe('GitHub');
  });

  it('maps a marketplace type to Marketplace', () => {
    expect(getOriginLabel(JSON.stringify({ type: 'marketplace' }))).toBe(
      'Marketplace',
    );
  });

  it('capitalizes an unmapped type', () => {
    expect(getOriginLabel(JSON.stringify({ type: 'gitlab' }))).toBe('Gitlab');
  });

  it('returns AEOS when the parsed object has no type', () => {
    expect(getOriginLabel(JSON.stringify({ foo: 'bar' }))).toBe('AEOS');
  });

  it('returns AEOS when origin is not valid JSON', () => {
    expect(getOriginLabel('not-json')).toBe('AEOS');
  });
});

describe('getOriginIcon', () => {
  it('renders a github icon for a github type in metadata mode', () => {
    const { container } = render(
      <>{getOriginIcon(JSON.stringify({ type: 'github' }))}</>,
    );
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('returns null for a non-github type in metadata mode', () => {
    expect(getOriginIcon(JSON.stringify({ type: 'marketplace' }))).toBeNull();
  });

  it('returns null for invalid JSON in metadata mode', () => {
    expect(getOriginIcon('not-json')).toBeNull();
  });

  it('returns null when origin is undefined', () => {
    expect(getOriginIcon(undefined)).toBeNull();
  });

  it('renders a github icon for a github URL in repository mode', () => {
    const { container } = render(
      <>{getOriginIcon('https://github.com/org/repo', 'repository')}</>,
    );
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('returns null for a non-github URL in repository mode', () => {
    expect(getOriginIcon('https://example.com/repo', 'repository')).toBeNull();
  });
});
