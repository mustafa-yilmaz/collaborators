import { useEffect } from 'react';

import { MAIN_LAYOUT_ID } from '@/layouts/conf';

/** How many of the page's first blocks may hold its cover image. */
const COVER_WITHIN_BLOCKS = 3;
/** How long to wait for the page's content and its image to arrive. */
const WAIT_MS = 10000;
/**
 * Not before the page's own return to its top, on opening (150 ms after, see
 * pages/page/[id]), which would undo it.
 */
const AFTER_RESET_MS = 200;

/**
 * A top-level block's own content (the first in it: its children come after),
 * which a React block view wraps in a renderer of its own.
 */
const contentOf = (block: Element) =>
  block.querySelector(':scope > .bn-block .bn-block-content');

const isEmptyParagraph = (block: Element) => {
  const content = contentOf(block);
  return (
    content?.getAttribute('data-content-type') === 'paragraph' &&
    !content.textContent?.trim()
  );
};

/** The blocks that can open a public page: what their cover is. */
const COVERS: Record<string, (content: Element) => HTMLElement | null> = {
  image: (content) => content.querySelector('img'),
  // the slides, whose height their ratio sets
  presentation: (content) =>
    content.querySelector<HTMLElement>('[data-testid="presentation-block"]'),
};

/** The cover (image or presentation) among the page's first blocks, if any. */
export const findCover = (root: ParentNode) => {
  const blocks = Array.from(
    root.querySelectorAll('.bn-editor > .bn-block-group > .bn-block-outer'),
  ).filter((block) => !isEmptyParagraph(block));
  for (const block of blocks.slice(0, COVER_WITHIN_BLOCKS)) {
    const content = contentOf(block);
    const cover = COVERS[content?.getAttribute('data-content-type') ?? '']?.(
      content as Element,
    );
    if (cover) {
      return cover;
    }
  }
  return undefined;
};

/** Whether the cover has its height: an image once loaded. */
const isLaidOut = (cover: HTMLElement) =>
  cover instanceof HTMLImageElement
    ? cover.complete && cover.naturalHeight > 0
    : cover.getBoundingClientRect().height > 0;

/**
 * Collaborators: a page read through its public link opens at its cover (an
 * image or a presentation among its first blocks), the page's header
 * scrolled past: the top of the cover sits under the bar of buttons. Not when the address
 * points elsewhere in the page (#…), nor once the reader has moved.
 */
export const useOpenAtCoverImage = (docId: string, active: boolean) => {
  useEffect(() => {
    const main = document.getElementById(MAIN_LAYOUT_ID);
    if (!active || !main || window.location.hash) {
      return;
    }

    let finished = false;
    let cover: HTMLElement | undefined;
    const finish = () => {
      finished = true;
      observer.disconnect();
      clearTimeout(timeout);
      clearTimeout(settle);
      cover?.removeEventListener('load', align);
      moves.forEach((event) => main.removeEventListener(event, finish));
      window.removeEventListener('keydown', finish);
    };

    let settled = false;
    const align = () => {
      // once the page has settled, and the cover has its height
      if (finished || !settled || !cover || !isLaidOut(cover)) {
        return;
      }
      const bar = main.querySelector('.--docs--floating-bar');
      const barHeight = bar?.getBoundingClientRect().height ?? 0;
      main.scrollTo({
        top:
          main.scrollTop +
          cover.getBoundingClientRect().top -
          main.getBoundingClientRect().top -
          barHeight,
      });
      finish();
    };

    const look = () => {
      if (finished) {
        return;
      }
      if (!cover) {
        cover = findCover(main);
        if (cover instanceof HTMLImageElement) {
          cover.addEventListener('load', align, { once: true });
        }
      }
      // a presentation gets its height as it renders: looked at again then
      align();
    };

    // the reader moving first wins (keys pressed anywhere: the focus may
    // not be in the page yet)
    const moves = ['wheel', 'touchmove', 'mousedown'] as const;
    moves.forEach((event) =>
      main.addEventListener(event, finish, { passive: true }),
    );
    window.addEventListener('keydown', finish);
    const settle = setTimeout(() => {
      settled = true;
      align();
    }, AFTER_RESET_MS);
    const observer = new MutationObserver(look);
    observer.observe(main, { childList: true, subtree: true });
    const timeout = setTimeout(finish, WAIT_MS);
    look();

    return finish;
  }, [docId, active]);
};
