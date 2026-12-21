import { useEffect, useRef } from 'react';

import { MAIN_LAYOUT_ID } from '@/layouts/conf';

/** How long the page may take to grow back to where the reader was. */
const RESTORE_MS = 3000;

/**
 * Collaborators: the page read again (its copy changed) is shown anew, which
 * empties it for a moment: the reader is brought back where they were, as the
 * page grows back (images loading), until they move themselves.
 */
export const useKeepReadingPlace = (content: unknown) => {
  const shownContent = useRef(content);
  const place = useRef<number | undefined>(undefined);

  // during the render that swaps the content, before the page empties
  if (shownContent.current !== content) {
    const main = document.getElementById(MAIN_LAYOUT_ID);
    place.current = shownContent.current && main ? main.scrollTop : undefined;
    shownContent.current = content;
  }

  useEffect(() => {
    const top = place.current;
    const main = document.getElementById(MAIN_LAYOUT_ID);
    place.current = undefined;
    if (top === undefined || !main || top === 0) {
      return;
    }

    let done = false;
    const stop = () => {
      done = true;
      observer.disconnect();
      main.removeEventListener('load', restore, true);
      clearTimeout(timeout);
      moves.forEach((event) => main.removeEventListener(event, stop));
      window.removeEventListener('keydown', stop);
    };
    const restore = () => {
      if (done) {
        return;
      }
      main.scrollTop = top;
      if (Math.abs(main.scrollTop - top) < 1) {
        stop();
      }
    };

    const moves = ['wheel', 'touchmove', 'mousedown'] as const;
    moves.forEach((event) =>
      main.addEventListener(event, stop, { passive: true }),
    );
    window.addEventListener('keydown', stop);
    // tried again as the page grows back
    const observer = new MutationObserver(restore);
    observer.observe(main, { childList: true, subtree: true });
    // images loading (their load does not bubble: caught on the way down)
    main.addEventListener('load', restore, true);
    const timeout = setTimeout(stop, RESTORE_MS);
    restore();

    return stop;
  }, [content]);
};
