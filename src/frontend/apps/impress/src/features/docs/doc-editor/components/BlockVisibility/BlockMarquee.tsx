import { TextSelection } from '@tiptap/pm/state';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';
import * as Y from 'yjs';

import { Box, BoxButton, Icon, Text } from '@/components';

import type { DocsBlockNoteEditor } from '../../types';

import {
  BlockVisibility,
  SAFE_ID,
  blockSelector,
  setBlockVisibility,
} from './visibility';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const rectBetween = (
  a: { x: number; y: number },
  b: { x: number; y: number },
): Rect => ({
  left: Math.min(a.x, b.x),
  top: Math.min(a.y, b.y),
  right: Math.max(a.x, b.x),
  bottom: Math.max(a.y, b.y),
});

const overlaps = (a: Rect, b: Rect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * The blocks a rectangle drawn over the page touches, by what each block
 * holds itself (its text, not the blocks nested in it). Blocks not shown
 * (another audience's, in an editing view) take no room and are left out.
 */
export const blocksInRect = (
  blocks: { id: string; rect: Rect }[],
  area: Rect,
) =>
  blocks
    .filter(
      ({ rect }) =>
        rect.right > rect.left &&
        rect.bottom > rect.top &&
        overlaps(rect, area),
    )
    .map(({ id }) => id);

const blocksOnScreen = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('.bn-block[data-id]')].flatMap(
    (block) => {
      const content = block.querySelector(':scope > .bn-block-content');
      const id = block.dataset.id;
      return content && id
        ? [{ id, rect: content.getBoundingClientRect() }]
        : [];
    },
  );

// where a press starts a rectangle: the page's blank space, not its text,
// the block handles or anything that does something when pressed
const NOT_BLANK =
  '.bn-block-content, .bn-side-menu, button, a, input, textarea, select, label, [role="menu"], [role="dialog"], [contenteditable="false"]';

// how far the pointer moves before a press becomes a rectangle
const THRESHOLD = 4;

interface BlockMarqueeProps {
  editor: DocsBlockNoteEditor;
  ydoc: Y.Doc;
  container: HTMLElement | null;
}

/**
 * Collaborators: while editing, a rectangle dragged from the blank space of the
 * page (its margins, below its last block), the way a screen capture is
 * drawn, selects the blocks it touches. Their visibility is then set at once,
 * from the bar shown where the rectangle ends.
 */
export const BlockMarquee = ({
  editor,
  ydoc,
  container,
}: BlockMarqueeProps) => {
  const { t } = useTranslation();
  const [area, setArea] = useState<Rect>();
  const [selected, setSelected] = useState<string[]>([]);
  const [barAt, setBarAt] = useState<{ x: number; y: number }>();
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const view = editor.prosemirrorView;
    if (!container || !view) {
      return;
    }
    let start: { x: number; y: number } | undefined;
    let isDrawing = false;

    const clear = () => {
      setSelected([]);
      setBarAt(undefined);
    };

    const onMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (
        barRef.current &&
        target instanceof Node &&
        barRef.current.contains(target)
      ) {
        return;
      }
      clear();
      if (
        event.button !== 0 ||
        !(target instanceof Element) ||
        !container.contains(target) ||
        target.closest(NOT_BLANK)
      ) {
        return;
      }
      // the press is the rectangle's, not a text selection's
      event.preventDefault();
      event.stopPropagation();
      start = { x: event.clientX, y: event.clientY };
      isDrawing = false;
    };

    const onMouseMove = (event: MouseEvent) => {
      if (!start) {
        return;
      }
      const at = { x: event.clientX, y: event.clientY };
      if (
        !isDrawing &&
        Math.hypot(at.x - start.x, at.y - start.y) < THRESHOLD
      ) {
        return;
      }
      isDrawing = true;
      const drawn = rectBetween(start, at);
      setArea(drawn);
      setSelected(blocksInRect(blocksOnScreen(view.dom), drawn));
    };

    const onMouseUp = (event: MouseEvent) => {
      if (!start) {
        return;
      }
      const wasDrawing = isDrawing;
      start = undefined;
      isDrawing = false;
      setArea(undefined);
      if (wasDrawing) {
        setBarAt({ x: event.clientX, y: event.clientY });
        return;
      }
      // a plain click in the blank space: the cursor goes to the nearest text
      const found = view.posAtCoords({
        left: event.clientX,
        top: event.clientY,
      });
      if (found) {
        view.dispatch(
          view.state.tr.setSelection(
            TextSelection.near(view.state.doc.resolve(found.pos)),
          ),
        );
      }
      view.focus();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clear();
      }
    };

    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [container, editor]);

  const selectedCss = useMemo(() => {
    const selectors = selected
      .filter((id) => SAFE_ID.test(id))
      .map((id) => `${blockSelector(id, 'bn-block')} > .bn-block-content`);
    return selectors.length
      ? `${selectors.join(',\n')} {
  background: var(--c--contextuals--background--semantic--brand--tertiary, rgba(92, 92, 230, 0.12));
  border-radius: 4px;
}`
      : '';
  }, [selected]);

  const choose = (visibility: BlockVisibility) => {
    ydoc.transact(() =>
      selected.forEach((id) => setBlockVisibility(ydoc, id, visibility)),
    );
    setSelected([]);
    setBarAt(undefined);
  };

  const options: { value: BlockVisibility; label: string; icon: string }[] = [
    {
      value: 'everyone',
      label: t('Everyone', {
        description: 'Block visibility: shown to everyone who opens the page',
      }),
      icon: 'visibility',
    },
    {
      value: 'public',
      label: t('Public link only', {
        description:
          'Block visibility: shown only to people opening the public link without signing in',
      }),
      icon: 'public',
    },
    {
      value: 'signed-in',
      label: t('Signed-in only', {
        description: 'Block visibility: shown only to people who are signed in',
      }),
      icon: 'lock',
    },
  ];

  return (
    <>
      {selectedCss && <style>{selectedCss}</style>}
      {area &&
        createPortal(
          <Box
            aria-hidden
            data-testid="block-marquee"
            $css={css`
              position: fixed;
              left: ${area.left}px;
              top: ${area.top}px;
              width: ${area.right - area.left}px;
              height: ${area.bottom - area.top}px;
              border: 1px solid
                var(--c--contextuals--border--semantic--brand--primary, #5c5ce6);
              background: rgba(92, 92, 230, 0.08);
              pointer-events: none;
              z-index: 1000;
            `}
          />,
          document.body,
        )}
      {barAt &&
        selected.length > 0 &&
        createPortal(
          <Box
            ref={barRef}
            role="toolbar"
            aria-label={t('Visibility of the selected blocks', {
              description:
                'Bar setting who sees the blocks selected with a rectangle',
            })}
            $direction="row"
            $align="center"
            $gap="4xs"
            $padding="4xs"
            $css={css`
              position: fixed;
              left: max(8px, min(${barAt.x}px, calc(100vw - 30rem)));
              max-width: calc(100vw - 16px);
              flex-wrap: wrap;
              top: max(8px, min(${barAt.y + 12}px, calc(100vh - 6rem)));
              z-index: 1000;
              background: var(
                --c--contextuals--background--surface--primary,
                #fff
              );
              border: 1px solid
                var(--c--contextuals--border--surface--primary, #ddd);
              border-radius: 8px;
              box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
            `}
          >
            <Text
              $size="sm"
              $variation="secondary"
              $padding={{ horizontal: 'xs' }}
            >
              {selected.length === 1
                ? t('1 block:', {
                    description: 'One block selected with a rectangle',
                  })
                : t('{{count}} blocks:', {
                    count: selected.length,
                    description: 'Number of blocks selected with a rectangle',
                  })}
            </Text>
            {options.map((option) => (
              <BoxButton
                key={option.value}
                onClick={() => choose(option.value)}
                $direction="row"
                $align="center"
                $gap="3xs"
                $padding={{ horizontal: 'xs', vertical: '3xs' }}
                $css={css`
                  border-radius: 4px;
                  white-space: nowrap;
                  &:hover {
                    background: var(
                      --c--contextuals--background--semantic--contextual--primary
                    );
                  }
                `}
              >
                <Icon iconName={option.icon} $size="16px" $color="inherit" />
                <Text $size="sm" $color="inherit">
                  {option.label}
                </Text>
              </BoxButton>
            ))}
            <BoxButton
              aria-label={t('Cancel', { description: 'Clears the selection' })}
              onClick={() => {
                setSelected([]);
                setBarAt(undefined);
              }}
              $padding="3xs"
            >
              <Icon iconName="close" $size="16px" $color="inherit" />
            </BoxButton>
          </Box>,
          document.body,
        )}
    </>
  );
};
