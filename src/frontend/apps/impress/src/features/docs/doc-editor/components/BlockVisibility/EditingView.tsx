import { Button } from '@gouvfr-lasuite/ui-components';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import * as Y from 'yjs';

import { Box, Text } from '@/components';
import { Doc, LinkReach, getDocLinkReach } from '@/docs/doc-management';

import type { DocsBlockNoteEditor } from '../../types';

import {
  selectionHoldsHidden,
  touchesHiddenBlocks,
  visibilitiesOfNewBlocks,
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
  withoutHiddenBlocks,
} from './visibility';

interface NestedBlock {
  id: string;
  children?: NestedBlock[];
}

/** Whether a block is hidden, or holds one that is. */
const holdsHidden = (block: NestedBlock, hidden: Set<string>): boolean =>
  hidden.has(block.id) ||
  !!block.children?.some((child) => holdsHidden(child, hidden));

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
    const unsubscribeBefore = editor.onBeforeChange(
      ({ tr }) =>
        !touchesHiddenBlocks(
          tr,
          hiddenBlockIds(readVisibilities(ydoc), audience),
        ),
    );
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
    const onCopy = (event: ClipboardEvent) => {
      const hidden = hiddenBlockIds(readVisibilities(ydoc), audience);
      if (!view || !selectionHoldsHidden(view.state, hidden)) {
        return;
      }
      const selected = editor.getSelection()?.blocks ?? [];
      const blocks = withoutHiddenBlocks(selected, hidden);
      // ProseMirror leaves an event already handled to others
      event.preventDefault();
      event.clipboardData?.setData(
        'blocknote/html',
        editor.blocksToFullHTML(blocks),
      );
      event.clipboardData?.setData(
        'text/html',
        editor.blocksToHTMLLossy(blocks),
      );
      event.clipboardData?.setData(
        'text/plain',
        editor.blocksToMarkdownLossy(blocks),
      );
      if (event.type === 'cut') {
        // the hidden blocks stay, and the blocks holding them
        editor.removeBlocks(
          selected.filter((block) => !holdsHidden(block, hidden)),
        );
      }
    };
    view?.dom.addEventListener('copy', onCopy, true);
    view?.dom.addEventListener('cut', onCopy, true);

    return () => {
      unsubscribeBefore();
      unsubscribe?.();
      view?.dom.removeEventListener('copy', onCopy, true);
      view?.dom.removeEventListener('cut', onCopy, true);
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
  const isShown = isPublic || Object.keys(visibilities).length > 0;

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
