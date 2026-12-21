import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';

import { MAIN_LAYOUT_ID } from '@/layouts/conf';

import { useKeepReadingPlace } from '../useKeepReadingPlace';

const page = () => {
  const main = document.createElement('main');
  main.id = MAIN_LAYOUT_ID;
  document.body.appendChild(main);
  // jsdom lays nothing out: the page keeps any place it is given
  let top = 0;
  Object.defineProperty(main, 'scrollTop', {
    get: () => top,
    set: (value: number) => {
      top = value;
    },
  });
  return main;
};

describe('the reader keeping their place', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  test('the page read anew is brought back where the reader was', () => {
    const main = page();
    const { rerender } = renderHook(
      ({ content }) => useKeepReadingPlace(content),
      { initialProps: { content: 'first' } },
    );
    main.scrollTop = 640;

    // the new copy empties the page as it is swapped in
    rerender({ content: 'second' });
    expect(main.scrollTop).toBe(640);
  });

  test('the first copy shown leaves the page where it opens', () => {
    const main = page();
    const { rerender } = renderHook(
      ({ content }) => useKeepReadingPlace(content),
      { initialProps: { content: undefined as string | undefined } },
    );
    rerender({ content: 'first' });
    expect(main.scrollTop).toBe(0);
  });
});
