import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { MAIN_LAYOUT_ID } from '@/layouts/conf';

import {
  findCoverImage,
  useOpenAtCoverImage,
} from '../hook/useOpenAtCoverImage';

// as BlockNote renders them, React block views wrapping their content
const block = (type: string, inner = '', wrapped = type === 'image') =>
  `<div class="bn-block-outer"><div class="bn-block">${wrapped ? '<div class="react-renderer">' : ''}<div class="bn-block-content" data-content-type="${type}">${inner}</div>${wrapped ? '</div>' : ''}</div></div>`;

const page = (...blocks: string[]) => {
  const main = document.createElement('main');
  main.id = MAIN_LAYOUT_ID;
  main.innerHTML = `<header class="--docs--floating-bar"></header><div class="bn-editor"><div class="bn-block-group">${blocks.join('')}</div></div>`;
  document.body.appendChild(main);
  return main;
};

const loadedImage = (main: HTMLElement) => {
  const image = main.querySelector('img') as HTMLImageElement;
  Object.defineProperty(image, 'complete', { value: true });
  Object.defineProperty(image, 'naturalHeight', { value: 400 });
  return image;
};

describe('the public link opening at the cover image', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  test('finds an image among the first blocks, empty lines skipped', () => {
    const main = page(
      block('paragraph'),
      block('heading', 'Calls'),
      block('image', '<img src="cover.png" />'),
    );
    expect(findCoverImage(main)).toBe(main.querySelector('img'));
  });

  test('an image further down the page is no cover', () => {
    const main = page(
      block('paragraph', 'one'),
      block('paragraph', 'two'),
      block('paragraph', 'three'),
      block('image', '<img src="late.png" />'),
    );
    expect(findCoverImage(main)).toBeUndefined();
  });

  test('scrolls the top of the image under the bar of buttons', () => {
    const main = page(
      block('heading', 'Calls'),
      block('image', '<img src="cover.png" />'),
    );
    const image = loadedImage(main);
    const bar = main.querySelector('.--docs--floating-bar') as HTMLElement;
    vi.spyOn(image, 'getBoundingClientRect').mockReturnValue({
      top: 260,
    } as DOMRect);
    vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue({
      height: 68,
    } as DOMRect);
    vi.spyOn(main, 'getBoundingClientRect').mockReturnValue({
      top: 0,
    } as DOMRect);
    const scrollTo = vi.fn();
    main.scrollTo = scrollTo;

    vi.useFakeTimers();
    renderHook(() => useOpenAtCoverImage('p-1', true));

    // not before the page's own return to its top
    expect(scrollTo).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(scrollTo).toHaveBeenCalledWith({ top: 192 });
    vi.useRealTimers();
  });

  test('a key pressed anywhere first keeps the page where it is', () => {
    const main = page(block('image', '<img src="cover.png" />'));
    loadedImage(main);
    const scrollTo = vi.fn();
    main.scrollTo = scrollTo;

    vi.useFakeTimers();
    renderHook(() => useOpenAtCoverImage('p-1', true));
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    vi.advanceTimersByTime(200);

    expect(scrollTo).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  test('stays put for signed-in readers and links to a place (#)', () => {
    const main = page(block('image', '<img src="cover.png" />'));
    loadedImage(main);
    const scrollTo = vi.fn();
    main.scrollTo = scrollTo;

    renderHook(() => useOpenAtCoverImage('p-1', false));
    window.location.hash = '#later';
    renderHook(() => useOpenAtCoverImage('p-1', true));
    window.location.hash = '';

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
