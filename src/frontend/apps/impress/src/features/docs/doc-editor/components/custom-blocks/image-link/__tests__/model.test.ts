import { describe, expect, test } from 'vitest';

import { JOIN_PAGE_LINK, imageDescription, imageLinkTarget } from '../model';

describe('imageLinkTarget', () => {
  test('no link', () => {
    expect(imageLinkTarget('', 'p-1')).toBeNull();
    expect(imageLinkTarget(undefined, 'p-1')).toBeNull();
  });

  test('the sign-up / sign-in page of the page', () => {
    expect(imageLinkTarget(JOIN_PAGE_LINK, 'p-1')).toEqual({
      href: '/join-page/?page=p-1',
      external: false,
    });
    expect(imageLinkTarget(JOIN_PAGE_LINK, undefined)).toBeNull();
  });

  test('web, site and e-mail addresses', () => {
    expect(imageLinkTarget('www.example.com', 'p-1')).toEqual({
      href: 'https://www.example.com/',
      external: true,
    });
    expect(imageLinkTarget('/page/abc/', 'p-1')).toEqual({
      href: '/page/abc/',
      external: false,
    });
    expect(imageLinkTarget('me@example.com', 'p-1')).toEqual({
      href: 'mailto:me@example.com',
      external: false,
    });
  });

  test('unsafe addresses lead nowhere', () => {
    expect(imageLinkTarget('javascript:alert(1)', 'p-1')).toBeNull();
    expect(imageLinkTarget('data:text/html,x', 'p-1')).toBeNull();
    expect(imageLinkTarget('not a link', 'p-1')).toBeNull();
  });
});

describe('imageDescription', () => {
  test('a file name is no description', () => {
    expect(imageDescription('Your paragraph text.png', '')).toBe('');
    expect(imageDescription('Cover.JPG', 'The 2027 calls')).toBe(
      'The 2027 calls',
    );
    expect(imageDescription('Europe’s Rail 2027 calls', 'x')).toBe(
      'Europe’s Rail 2027 calls',
    );
    expect(imageDescription(undefined, undefined)).toBe('');
  });
});
