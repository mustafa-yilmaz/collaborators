/**
 * Collaborators: who sees each block of a page.
 *
 * Any block can be shown to everyone (the default), only to people who open
 * the page through its public link without signing in, or only to people who
 * are signed in. The choice is kept with the content, in the page's Y.Doc,
 * under `ydoc.getMap(BLOCK_VISIBILITY_KEY)` (block id -> visibility), so it
 * follows the page everywhere at once, works for every kind of block, and
 * changes only for those who may edit it.
 *
 * Signed-in-only blocks never reach people who are not signed in: they are
 * not given the live document, but a copy the backend makes without those
 * blocks (`documents/<id>/visible-content/`, see core/block_visibility.py).
 * Public-only blocks are public anyway: the browser hides them from signed-in
 * readers, and editors see every block with a badge.
 */
import { useCallback, useRef, useSyncExternalStore } from 'react';
import * as Y from 'yjs';

import { useHeadingStore } from '../../stores/useHeadingStore';

export const BLOCK_VISIBILITY_KEY = 'block-visibility';

export type Audience = 'public' | 'signed-in';
export type BlockVisibility = 'everyone' | Audience;
export type Visibilities = Record<string, Audience>;

const AUDIENCES: Audience[] = ['public', 'signed-in'];

const isAudience = (value: unknown): value is Audience =>
  AUDIENCES.includes(value as Audience);

/** The other audience: the one a block shown to `audience` is hidden from. */
export const otherAudience = (audience: Audience): Audience =>
  audience === 'public' ? 'signed-in' : 'public';

/** Who sees a block, by its id: everyone unless chosen. */
export const readVisibilities = (ydoc: Y.Doc): Visibilities => {
  const visibilities: Visibilities = {};
  ydoc.getMap(BLOCK_VISIBILITY_KEY).forEach((value, blockId) => {
    if (isAudience(value)) {
      visibilities[blockId] = value;
    }
  });
  return visibilities;
};

export const getBlockVisibility = (
  ydoc: Y.Doc,
  blockId: string,
): BlockVisibility => {
  const value = ydoc.getMap(BLOCK_VISIBILITY_KEY).get(blockId);
  return isAudience(value) ? value : 'everyone';
};

export const setBlockVisibility = (
  ydoc: Y.Doc,
  blockId: string,
  visibility: BlockVisibility,
) => {
  const map = ydoc.getMap(BLOCK_VISIBILITY_KEY);
  if (visibility === 'everyone') {
    map.delete(blockId);
  } else {
    map.set(blockId, visibility);
  }
};

const EMPTY: Visibilities = {};

/** The visibilities of a page's blocks, kept up to date. */
export const useBlockVisibilities = (ydoc?: Y.Doc | null): Visibilities => {
  const snapshot = useRef<{ doc?: Y.Doc; value: Visibilities }>({
    value: EMPTY,
  });

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!ydoc) {
        return () => {};
      }
      const map = ydoc.getMap(BLOCK_VISIBILITY_KEY);
      const listener = () => {
        snapshot.current = { doc: ydoc, value: readVisibilities(ydoc) };
        onChange();
      };
      map.observe(listener);
      return () => map.unobserve(listener);
    },
    [ydoc],
  );

  const getSnapshot = () => {
    if (!ydoc) {
      return EMPTY;
    }
    if (snapshot.current.doc !== ydoc) {
      snapshot.current = { doc: ydoc, value: readVisibilities(ydoc) };
    }
    return snapshot.current.value;
  };

  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
};

// BlockNote's ids are uuids; anything else is left out of the style sheet
export const SAFE_ID = /^[\w-]+$/;

export const blockSelector = (blockId: string, part: string) =>
  `.--docs--main-editor .${part}[data-id="${blockId}"]`;

/**
 * The style sheet hiding, in a page read live, the blocks shown only to the
 * other audience.
 */
export const hiddenBlocksCss = (
  visibilities: Visibilities,
  audience: Audience,
) => {
  const hidden = otherAudience(audience);
  const selectors = Object.entries(visibilities)
    .filter(([blockId, value]) => value === hidden && SAFE_ID.test(blockId))
    .map(([blockId]) => blockSelector(blockId, 'bn-block-outer'));
  return selectors.length ? `${selectors.join(',\n')} { display: none; }` : '';
};

/** The ids of the blocks a page hides from `audience`. */
export const hiddenBlockIds = (
  visibilities: Visibilities,
  audience: Audience,
): Set<string> => {
  const hidden = otherAudience(audience);
  return new Set(
    Object.entries(visibilities)
      .filter(([, value]) => value === hidden)
      .map(([blockId]) => blockId),
  );
};

/** Blocks without the hidden ones, nor what those hold. */
export const withoutHiddenBlocks = <T extends { id: string; children?: T[] }>(
  blocks: T[],
  hiddenIds: Set<string>,
): T[] =>
  hiddenIds.size
    ? blocks
        .filter((block) => !hiddenIds.has(block.id))
        .map((block) =>
          block.children?.length
            ? {
                ...block,
                children: withoutHiddenBlocks(block.children, hiddenIds),
              }
            : block,
        )
    : blocks;

/**
 * The blocks of the page open as its reader sees them: without those hidden
 * from them in the reading view (none while editing, previewing, or reading a
 * copy, which holds none). What downloads or presents the page starts here.
 */
export const visibleBlocks = <T extends { id: string; children?: T[] }>(
  blocks: T[],
): T[] =>
  withoutHiddenBlocks(
    blocks,
    new Set(useHeadingStore.getState().hiddenBlockIds),
  );
