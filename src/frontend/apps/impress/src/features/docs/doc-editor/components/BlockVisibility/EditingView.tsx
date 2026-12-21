import { nodeToBlock } from '@blocknote/core';
import { useEffect } from 'react';
import * as Y from 'yjs';

import { Doc, LinkReach, getDocLinkReach } from '@/docs/doc-management';

import type { DocsBlockNoteEditor } from '../../types';

import {
  joinsAcrossAudiences,
  selectedNodesWithoutHidden,
  selectionHoldsHidden,
  touchesHiddenBlocks,
  visibilitiesOfNewBlocks,
  visibleRangesOfSelection,
} from './newBlocks';
import {
  useEditingAudience,
  useEditingView,
  useEditingViewStore,
} from './useVisibleContentStore';
import {
  getBlockVisibility,
  hiddenBlockIds,
  readVisibilities,
  setBlockVisibility,
  useBlockVisibilities,
} from './visibility';

/**
 * Collaborators: while the view of one audience is edited, the blocks added
 * are for that audience alone (see visibilitiesOfNewBlocks), and the blocks
 * it does not show are left as they are (see touchesHiddenBlocks).
 */
export const useNewBlocksInEditingView = (
  editor: DocsBlockNoteEditor,
  ydoc: Y.Doc,
  docId: string,
) => {
  const audience = useEditingAudience(docId);

  useEffect(() => {
    if (!audience) {
      return;
    }
    const unsubscribeBefore = editor.onBeforeChange(({ tr }) => {
      const visibilities = readVisibilities(ydoc);
      return (
        !touchesHiddenBlocks(tr, hiddenBlockIds(visibilities, audience)) &&
        !joinsAcrossAudiences(tr, visibilities)
      );
    });
    const unsubscribe = editor.onChange((_editor, { getChanges }) => {
      const chosen = visibilitiesOfNewBlocks(
        getChanges(),
        audience,
        (blockId) => getBlockVisibility(ydoc, blockId),
      );
      const entries = Object.entries(chosen);
      if (!entries.length) {
        return;
      }
      ydoc.transact(() => {
        entries.forEach(([blockId, visibility]) =>
          setBlockVisibility(ydoc, blockId, visibility),
        );
      });
    });

    // copying across hidden blocks copies the selected blocks without them
    const view = editor.prosemirrorView;
    // what goes on the clipboard, or with a drag: the selection without the
    // hidden blocks, if it runs across any
    const writeVisible = (data: DataTransfer | null) => {
      const hidden = hiddenBlockIds(readVisibilities(ydoc), audience);
      if (!view || !data || !selectionHoldsHidden(view.state, hidden)) {
        return false;
      }
      const blocks = selectedNodesWithoutHidden(view.state, hidden).map(
        (node) => nodeToBlock(node, view.state.doc),
      ) as Parameters<typeof editor.blocksToFullHTML>[0];
      data.clearData();
      data.setData('blocknote/html', editor.blocksToFullHTML(blocks));
      data.setData('text/html', editor.blocksToHTMLLossy(blocks));
      data.setData('text/plain', editor.blocksToMarkdownLossy(blocks));
      return hidden;
    };
    const onCopy = (event: ClipboardEvent) => {
      const hidden = writeVisible(event.clipboardData);
      if (!hidden || !view) {
        return;
      }
      // ProseMirror leaves an event already handled to others
      event.preventDefault();
      if (event.type === 'cut') {
        // what is selected around the hidden blocks, which stay
        const tr = view.state.tr;
        visibleRangesOfSelection(view.state, hidden).forEach(([from, to]) =>
          tr.delete(from, to),
        );
        view.dispatch(tr);
      }
    };
    // after BlockNote's handle has selected the blocks dragged and given them
    // to the drag (they may be dropped in another page)
    const onDragStart = (event: DragEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest('.bn-side-menu')
      ) {
        writeVisible(event.dataTransfer);
      }
    };
    // selected text dragged across hidden blocks: ProseMirror would carry
    // them along, so such a drag does not start (copy and paste does it)
    const onTextDragStart = (event: DragEvent) => {
      const hidden = hiddenBlockIds(readVisibilities(ydoc), audience);
      if (view && selectionHoldsHidden(view.state, hidden)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('dragstart', onDragStart);
    view?.dom.addEventListener('copy', onCopy, true);
    view?.dom.addEventListener('cut', onCopy, true);
    view?.dom.addEventListener('dragstart', onTextDragStart, true);

    return () => {
      unsubscribeBefore();
      unsubscribe?.();
      view?.dom.removeEventListener('copy', onCopy, true);
      view?.dom.removeEventListener('cut', onCopy, true);
      view?.dom.removeEventListener('dragstart', onTextDragStart, true);
      document.removeEventListener('dragstart', onDragStart);
    };
  }, [audience, editor, ydoc]);
};

interface EditingViewDefaultProps {
  doc: Doc;
  ydoc: Y.Doc;
}

/**
 * Collaborators: while a page is edited, where the choice of an editing view
 * matters (pages with a public link, or with blocks already kept for one
 * audience), the signed-in view is edited unless another is chosen in the tab
 * bar under the Editing button (EditingViewTabs). Each time editing starts,
 * it is again the signed-in view.
 */
export const EditingViewDefault = ({ doc, ydoc }: EditingViewDefaultProps) => {
  const view = useEditingView(doc.id);
  const setEditingView = useEditingViewStore((state) => state.setEditingView);
  const visibilities = useBlockVisibilities(ydoc);
  const isOffered =
    getDocLinkReach(doc) === LinkReach.PUBLIC ||
    Object.keys(visibilities).length > 0;

  useEffect(() => {
    if (isOffered && !view) {
      setEditingView(doc.id, 'signed-in');
    }
  }, [doc.id, isOffered, setEditingView, view]);

  // reading the page again, or leaving it, leaves its view
  useEffect(
    () => () => setEditingView(doc.id, undefined),
    [doc.id, setEditingView],
  );

  return null;
};
