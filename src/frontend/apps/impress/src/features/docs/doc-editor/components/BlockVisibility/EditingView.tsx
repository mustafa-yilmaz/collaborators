import { nodeToBlock } from '@blocknote/core';
import { Button } from '@gouvfr-lasuite/ui-components';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import * as Y from 'yjs';

import { Box, Text } from '@/components';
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
  useEditingViewStore,
} from './useVisibleContentStore';
import {
  Audience,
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

interface EditingViewSwitchProps {
  doc: Doc;
  ydoc: Y.Doc;
}

/**
 * Collaborators: above a page being edited, a choice of what to edit: all its
 * blocks, the public link view, or the signed-in view. Each view shows the
 * blocks for everyone and those for its audience only; what is added there
 * is for its audience only. Shown where it matters: on pages with a public
 * link, or with blocks already kept for one audience.
 */
export const EditingViewSwitch = ({ doc, ydoc }: EditingViewSwitchProps) => {
  const { t } = useTranslation();
  const audience = useEditingAudience(doc.id);
  const setEditingView = useEditingViewStore((state) => state.setEditingView);
  const visibilities = useBlockVisibilities(ydoc);
  const isPublic = getDocLinkReach(doc) === LinkReach.PUBLIC;
  // and while a view is edited, to leave it
  const isShown =
    isPublic || Object.keys(visibilities).length > 0 || !!audience;

  // leaving the page leaves its view
  useEffect(
    () => () => setEditingView(doc.id, undefined),
    [doc.id, setEditingView],
  );

  if (!isShown) {
    return null;
  }

  const views: { audience?: Audience; label: string }[] = [
    {
      audience: undefined,
      label: t('All blocks', {
        description: 'Editing view showing every block of the page',
      }),
    },
    {
      audience: 'public',
      label: t('Public link view', {
        description:
          'Editing view showing only what people opening the public link see',
      }),
    },
    {
      audience: 'signed-in',
      label: t('Signed-in view', {
        description: 'Editing view showing only what signed-in people see',
      }),
    },
  ];

  return (
    <Box
      $direction="row"
      $align="center"
      $wrap="wrap"
      $gap="xs"
      $margin={{ horizontal: 'base', bottom: 'sm' }}
      className="--docs--editing-view-switch"
    >
      <Box
        role="group"
        aria-label={t('Editing view', {
          description: 'Label of the choice of which view of a page to edit',
        })}
        $direction="row"
        $gap="4px"
      >
        {views.map((view) => {
          const isCurrent = view.audience === audience;
          return (
            <Button
              key={view.audience ?? 'all'}
              size="small"
              variant={isCurrent ? 'primary' : 'tertiary'}
              aria-pressed={isCurrent}
              onClick={() => setEditingView(doc.id, view.audience)}
            >
              {view.label}
            </Button>
          );
        })}
      </Box>
      {audience && (
        <Text $size="xs" $variation="secondary">
          {audience === 'public'
            ? t('Blocks you add here are shown only through the public link.', {
                description:
                  'Note while editing the public link view of a page',
              })
            : t('Blocks you add here are shown only to signed-in people.', {
                description: 'Note while editing the signed-in view of a page',
              })}
        </Text>
      )}
    </Box>
  );
};
