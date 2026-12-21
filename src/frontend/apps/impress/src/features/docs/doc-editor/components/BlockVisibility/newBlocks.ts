import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';

import type { Audience, BlockVisibility } from './visibility';

/** The part of a BlockNote block, and of a change to one, read here. */
export interface ChangedBlock {
  id: string;
  content?: unknown;
  children?: ChangedBlock[];
}

export interface BlockChange {
  type: 'insert' | 'delete' | 'update' | 'move';
  block: ChangedBlock;
  prevBlock?: ChangedBlock;
  source: { type: string };
}

// what the person editing did, not an undo or someone else's change
const OWN_SOURCES = ['local', 'paste', 'drop'];

const hasText = (block?: ChangedBlock) =>
  Array.isArray(block?.content) && block.content.length > 0;

const descendantIds = (block: ChangedBlock, ids = new Set<string>()) => {
  block.children?.forEach((child) => {
    ids.add(child.id);
    descendantIds(child, ids);
  });
  return ids;
};

/**
 * Collaborators: who sees the blocks just added while editing the view of
 * one audience: that audience alone, since what is added there is for it.
 *
 * Splitting a block in two is not adding one: the half that moves to a new
 * block keeps the visibility of the block it comes from (all of its text, if
 * split at its very start). The visibility of blocks already there never
 * changes, so undoing an edit gives back what it was.
 */
export const visibilitiesOfNewBlocks = (
  changes: BlockChange[],
  audience: Audience,
  visibilityOf: (blockId: string) => BlockVisibility,
): Record<string, BlockVisibility> => {
  const own = changes.filter((change) =>
    OWN_SOURCES.includes(change.source.type),
  );
  const inserted = own.filter((change) => change.type === 'insert');
  if (!inserted.length) {
    return {};
  }

  // a block added with what it holds: only the outermost one is chosen for
  const nested = new Set<string>();
  inserted.forEach((change) => descendantIds(change.block, nested));

  const split = own.find(
    (change) =>
      change.type === 'update' &&
      change.source.type === 'local' &&
      hasText(change.prevBlock),
  );

  const result: Record<string, BlockVisibility> = {};
  inserted.forEach(({ block, source }) => {
    if (nested.has(block.id)) {
      return;
    }
    if (split && source.type === 'local' && hasText(block)) {
      result[block.id] = visibilityOf(split.block.id);
      return;
    }
    result[block.id] = audience;
  });
  return result;
};

const blocksAmong = (doc: Node, ids: Set<string>) => {
  const found = new Map<string, Node>();
  doc.descendants((node) => {
    const id = node.attrs.id as unknown;
    if (typeof id === 'string' && ids.has(id)) {
      found.set(id, node);
    }
  });
  return found;
};

/**
 * Collaborators: whether a change made while editing the view of one
 * audience would change or remove blocks that view does not show (by a
 * selection running across them, or removing what holds them). Such a
 * change is not made: what a view hides is edited from the views showing it.
 * Changes from others, and undoing one's own, go through.
 */
export const touchesHiddenBlocks = (
  tr: Transaction,
  hiddenIds: Set<string>,
) => {
  if (!hiddenIds.size || !tr.docChanged || tr.getMeta('y-sync$')) {
    return false;
  }
  const after = blocksAmong(tr.doc, hiddenIds);
  return [...blocksAmong(tr.before, hiddenIds)].some(
    ([id, node]) => !after.get(id)?.eq(node),
  );
};
