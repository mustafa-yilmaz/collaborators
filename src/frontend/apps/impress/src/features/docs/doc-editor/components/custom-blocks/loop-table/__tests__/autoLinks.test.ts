import { describe, expect, it } from 'vitest';

import { autoLinks } from '../richText';

describe('autoLinks', () => {
  it('finds web and e-mail addresses in plain text', () => {
    expect(
      autoLinks(
        'Site: https://example.org/a?b=1, or www.example.com.\nE-mail: me@example.eu',
      ),
    ).toEqual([
      { text: 'Site: ' },
      { text: 'https://example.org/a?b=1', href: 'https://example.org/a?b=1' },
      { text: ', or ' },
      { text: 'www.example.com', href: 'https://www.example.com' },
      { text: '.\nE-mail: ' },
      { text: 'me@example.eu', href: 'mailto:me@example.eu' },
    ]);
  });

  it('leaves text without addresses as it is', () => {
    expect(autoLinks('Mobile Phone: +962 7')).toEqual([
      { text: 'Mobile Phone: +962 7' },
    ]);
  });

  it('opens nothing but web and e-mail addresses', () => {
    expect(autoLinks('javascript:alert(1)')).toEqual([
      { text: 'javascript:alert(1)' },
    ]);
  });
});
