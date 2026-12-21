import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LinkLogo } from '../LinkLogo';
import { linkSite } from '../richText';

describe('linkSite', () => {
  it.each([
    ['http://www.linkedin.com/in/someone', 'linkedin'],
    ['https://tr.linkedin.com/in/someone', 'linkedin'],
    ['https://lnkd.in/abc', 'linkedin'],
    ['http://www.linktr.ee/some.one', 'linktree'],
    ['https://linktr.ee/some.one', 'linktree'],
  ])('knows the site of %s', (href, site) => {
    expect(linkSite(href)).toBe(site);
  });

  it.each([
    'https://example.org/linkedin.com',
    'https://notlinkedin.com/in/someone',
    'https://linkedin.com.example.org/',
    'https://linkedin.com@example.org/',
    'mailto:someone@linkedin.com',
    'not an address',
  ])('gives none to %s', (href) => {
    expect(linkSite(href)).toBeNull();
  });
});

describe('LinkLogo', () => {
  it('draws the mark of a known site, nothing for the others', () => {
    const { container, rerender } = render(
      <LinkLogo href="https://www.linkedin.com/in/someone" />,
    );
    expect(container.querySelector('[data-site="linkedin"] svg')).toBeTruthy();
    rerender(<LinkLogo href="https://linktr.ee/some.one" />);
    expect(container.querySelector('[data-site="linktree"] svg')).toBeTruthy();
    rerender(<LinkLogo href="https://example.org" />);
    expect(container.innerHTML).toBe('');
  });
});
