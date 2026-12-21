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

/** The image among the page's first blocks, if any. */
export const findCoverImage = (root: ParentNode) => {
  const blocks = Array.from(
    root.querySelectorAll('.bn-editor > .bn-block-group > .bn-block-outer'),
  ).filter((block) => !isEmptyParagraph(block));
  for (const block of blocks.slice(0, COVER_WITHIN_BLOCKS)) {
    const content = contentOf(block);
    const image =
      content?.getAttribute('data-content-type') === 'image'
        ? content.querySelector('img')
        : null;
    if (image) {
      return image;
    }
  }
  return undefined;
};

/**
 * Collaborators: a page read through its public link opens at its cover
 * image (an image among its first blocks), the page's header scrolled past:
 * the top of the image sits under the bar of buttons. Not when the address
 * points elsewhere in the page (#…), nor once the reader has moved.
 */
export const useOpenAtCoverImage = (docId: string, active: boolean) => {
  useEffect(() => {
    const main = document.getElementById(MAIN_LAYOUT_ID);
    if (!active || !main || window.location.hash) {
      return;
    }

    let finished = false;
    let image: HTMLImageElement | undefined;
    const finish = () => {
      finished = true;
      observer.disconnect();
      clearTimeout(timeout);
      clearTimeout(settle);
      image?.removeEventListener('load', align);
      moves.forEach((event) => main.removeEventListener(event, finish));
      window.removeEventListener('keydown', finish);
    };

    let settled = false;
    const align = () => {
      if (finished || !image) {
        return;
      }
      if (!settled) {
        // aligned once the page has settled
        return;
      }
      const bar = main.querySelector('.--docs--floating-bar');
      const barHeight = bar?.getBoundingClientRect().height ?? 0;
      main.scrollTo({
        top:
          main.scrollTop +
          image.getBoundingClientRect().top -
          main.getBoundingClientRect().top -
          barHeight,
      });
      finish();
    };

    const look = () => {
      if (finished || image) {
        return;
      }
      image = findCoverImage(main);
      if (!image) {
        return;
      }
      if (image.complete && image.naturalHeight > 0) {
        align();
      } else {
        image.addEventListener('load', align, { once: true });
      }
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
      if (image?.complete && image.naturalHeight > 0) {
        align();
      }
    }, AFTER_RESET_MS);
    const observer = new MutationObserver(look);
    observer.observe(main, { childList: true, subtree: true });
    const timeout = setTimeout(finish, WAIT_MS);
    look();

    return finish;
  }, [docId, active]);
};
