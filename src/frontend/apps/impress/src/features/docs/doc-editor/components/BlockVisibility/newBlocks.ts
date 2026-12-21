import { Fragment, type Node } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';

import type { Audience, BlockVisibility, Visibilities } from './visibility';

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

interface InlineItem {
  type?: string;
  text?: string;
  content?: InlineItem[];
}

/**
 * A block's own content (not its children's), one piece per character of
 * text and one per other inline item (a mention, a page link, a formula).
 */
const piecesOf = (block?: ChangedBlock): string[] => {
  const pieces = (items: InlineItem[]): string[] =>
    items.flatMap((item) =>
      typeof item.text === 'string'
        ? [...item.text].map((char) => `t${char}`)
        : Array.isArray(item.content)
          ? pieces(item.content)
          : [`n${JSON.stringify(item)}`],
    );
  return Array.isArray(block?.content)
    ? pieces(block.content as InlineItem[])
    : [];
};

/** What an edit moved out of the end of a block, if it did. */
const movedPieces = ({ block, prevBlock }: BlockChange) => {
  const before = piecesOf(prevBlock);
  const after = piecesOf(block);
  let kept = 0;
  while (kept < before.length && before[kept] === after[kept]) {
    kept += 1;
  }
  return before.slice(kept);
};

/** Whether `end` is all of the end of `pieces`, and not nothing. */
const endsWithAll = (pieces: string[], end: string[]) =>
  end.length > 0 &&
  end.length <= pieces.length &&
  end.every(
    (piece, index) => piece === pieces[pieces.length - end.length + index],
  );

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
 * Splitting a block in two (Enter) is not adding one: the block the end of
 * its text moves to keeps the visibility of the block it comes from (all of
 * its text, if split at its very start). Nor is changing blocks into others
 * (converting Markdown, rewriting with AI): what replaces them keeps their
 * visibility, the view's if they had several. What is pasted or dropped is
 * added, even where it splits or replaces a block: in doubt, a block is for
 * the view's audience, never shown to the other one by mistake. What added
 * blocks hold is for the same audience, so it stays so when moved out of
 * them. The visibility of blocks already there never changes, so undoing an
 * edit gives back what it was.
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

  // a block added with what it holds
  const nested = new Set<string>();
  inserted.forEach((change) => descendantIds(change.block, nested));
  const isPasted = inserted.some(({ source }) => source.type !== 'local');

  // what replaces blocks keeps their visibility: if they had several, the
  // view's, which is one of them (the view shows no other)
  const replacedVisibilities = new Set(
    own
      .filter(
        (change) => change.type === 'delete' && change.source.type === 'local',
      )
      .flatMap((change) => [change.block.id, ...descendantIds(change.block)])
      .map(visibilityOf),
  );

  // a block split in two by Enter: the block added holds the text after
  // the split
  const splits = own
    .filter((change) => change.type === 'update' && !isPasted)
    .map((change) => ({
      blockId: change.block.id,
      moved: movedPieces(change),
    }))
    .filter(({ moved }) => moved.length > 0);

  const result: Record<string, BlockVisibility> = {};
  const outermost = inserted.filter(({ block }) => !nested.has(block.id));
  const added =
    !isPasted && replacedVisibilities.size === 1
      ? [...replacedVisibilities][0]
      : audience;
  outermost.forEach(({ block }) => {
    result[block.id] = added;
    descendantIds(block).forEach((id) => {
      result[id] = added;
    });
  });
  splits.forEach(({ blockId, moved }) => {
    const holder = outermost.find(({ block }) =>
      // Enter brings nothing new: the new block holds the end of what left
      // the block (what was selected, and so deleted, is not in it)
      endsWithAll(moved, piecesOf(block)),
    );
    if (holder) {
      result[holder.block.id] = visibilityOf(blockId);
    }
  });
  return result;
};

const idOf = (node: Node) => {
  const id = node.attrs.id as unknown;
  return typeof id === 'string' ? id : undefined;
};

/**
 * The mark of a change the app makes by itself, not the person editing (a
 * file's block replacing its upload's once checked): made in any view.
 */
export const APP_CHANGE = 'collaborators-app-change';

interface FoundBlock {
  node: Node;
  from: number;
  to: number;
  ancestorIds: string[];
}

const blocksAmong = (doc: Node, ids: Set<string>) => {
  const found = new Map<string, FoundBlock>();
  doc.descendants((node, pos) => {
    const id = idOf(node);
    if (id && ids.has(id)) {
      const $pos = doc.resolve(pos);
      const ancestorIds: string[] = [];
      for (let depth = $pos.depth; depth > 0; depth -= 1) {
        const ancestorId = idOf($pos.node(depth));
        if (ancestorId) {
          ancestorIds.push(ancestorId);
        }
      }
      found.set(id, { node, from: pos, to: pos + node.nodeSize, ancestorIds });
    }
  });
  return found;
};

/**
 * Collaborators: whether a change made while editing the view of one
 * audience changes or removes a block that view does not show: by a
 * selection running over it (deleted, replaced or formatted), a block joined
 * to it (Delete, Backspace), a block holding it removed, Find and Replace...
 * Such a change is not made: what a view hides is edited from the views
 * showing it. Changes from others, undoing one's own, and those the app marks
 * as its own (APP_CHANGE: an upload becoming its file) go through.
 */
export const touchesHiddenBlocks = (
  tr: Transaction,
  hiddenIds: Set<string>,
) => {
  if (
    !hiddenIds.size ||
    !tr.docChanged ||
    tr.getMeta('y-sync$') ||
    tr.getMeta(APP_CHANGE)
  ) {
    return false;
  }
  const after = blocksAmong(tr.doc, hiddenIds);
  return [...blocksAmong(tr.before, hiddenIds)].some(
    ([id, block]) => !after.get(id)?.node.eq(block.node),
  );
};

/** What a block holds itself (its text), not the blocks nested in it. */
const ownContent = (node: Node) =>
  node.type.name === 'blockContainer' ? node.firstChild : null;

/**
 * Collaborators: whether a change joins blocks kept for different audiences
 * (Backspace at the start of a block, Delete at the end of one, a selection
 * deleted from one into another): the text of the block removed would go
 * into one that other readers see, under its visibility. Such a change is
 * not made: the blocks stay apart. Removing a block whole, or joining blocks
 * for the same readers, goes through.
 */
export const joinsAcrossAudiences = (
  tr: Transaction,
  visibilities: Visibilities,
) => {
  if (
    !Object.keys(visibilities).length ||
    !tr.docChanged ||
    tr.getMeta('y-sync$') ||
    tr.getMeta(APP_CHANGE)
  ) {
    return false;
  }
  const visibilityOf = (id: string): BlockVisibility =>
    visibilities[id] ?? 'everyone';
  const contentsAfter = new Map<string, Node | null>();
  tr.doc.descendants((node) => {
    const id = idOf(node);
    if (id) {
      contentsAfter.set(id, ownContent(node));
    }
  });
  // blocks removed with text of their own, by visibility; blocks whose own
  // text changed
  const removed = new Set<BlockVisibility>();
  const changed: string[] = [];
  tr.before.descendants((node) => {
    const id = idOf(node);
    if (!id) {
      return;
    }
    const content = ownContent(node);
    if (!contentsAfter.has(id)) {
      if (content?.content.size) {
        removed.add(visibilityOf(id));
      }
    } else if (content && !contentsAfter.get(id)?.eq(content)) {
      changed.push(id);
    }
  });
  return [...removed].some((visibility) =>
    changed.some((id) => visibilityOf(id) !== visibility),
  );
};

/** Whether the selection runs across blocks hidden from the view edited. */
export const selectionHoldsHidden = (
  state: EditorState,
  hiddenIds: Set<string>,
) => {
  if (!hiddenIds.size || state.selection.empty) {
    return false;
  }
  let holds = false;
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node) => {
    const id = node.attrs.id as unknown;
    if (typeof id === 'string' && hiddenIds.has(id)) {
      holds = true;
    }
    return !holds;
  });
  return holds;
};

/** A node without the hidden blocks it holds, or nothing if it is one. */
const withoutHidden = (node: Node, hiddenIds: Set<string>): Node | null => {
  const id = idOf(node);
  if (id && hiddenIds.has(id)) {
    return null;
  }
  if (node.isLeaf || node.isTextblock) {
    return node;
  }
  const children: Node[] = [];
  node.content.forEach((child) => {
    const kept = withoutHidden(child, hiddenIds);
    if (kept) {
      children.push(kept);
    }
  });
  return node.copy(Fragment.from(children));
};

/**
 * The outermost blocks of the selection, cut to what is selected (the start
 * of the first block, the end of the last), without the hidden blocks.
 */
export const selectedNodesWithoutHidden = (
  state: EditorState,
  hiddenIds: Set<string>,
): Node[] => {
  const blocks: Node[] = [];
  const collect = (node: Node) => {
    if (node.type.isInGroup('bnBlock')) {
      const kept = withoutHidden(node, hiddenIds);
      if (kept) {
        blocks.push(kept);
      }
      return;
    }
    node.content.forEach(collect);
  };
  state.selection.content().content.forEach(collect);
  return blocks;
};

/** The parts of the selection outside the hidden blocks, last first. */
export const visibleRangesOfSelection = (
  state: EditorState,
  hiddenIds: Set<string>,
): [number, number][] => {
  const { from, to } = state.selection;
  const ranges: [number, number][] = [];
  let start = from;
  state.doc.nodesBetween(from, to, (node, pos) => {
    const id = idOf(node);
    if (!id || !hiddenIds.has(id)) {
      return true;
    }
    if (pos > start) {
      ranges.push([start, pos]);
    }
    start = Math.max(start, pos + node.nodeSize);
    return false;
  });
  if (to > start) {
    ranges.push([start, to]);
  }
  return ranges.reverse();
};
