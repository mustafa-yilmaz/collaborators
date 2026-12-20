import { SideMenuExtension } from '@blocknote/core/extensions';
import {
  useBlockNoteEditor,
  useComponentsContext,
  useExtensionState,
} from '@blocknote/react';
import { useTranslation } from 'react-i18next';

import { Box, Icon } from '@/components';
import {
  LinkReach,
  LinkRole,
  getDocLinkReach,
  getDocLinkRole,
  useDocStore,
} from '@/docs/doc-management';
import { useProviderStore } from '@/docs/doc-management/stores/useProviderStore';

import type { DocsBlockNoteEditor } from '../../types';

import {
  BlockVisibility,
  getBlockVisibility,
  setBlockVisibility,
  useBlockVisibilities,
} from './visibility';

/**
 * Collaborators: "Visibility" in a block's ⋮⋮ menu — who sees the block:
 * everyone, people opening the public link without signing in, or signed-in
 * people. It works the same for every kind of block.
 */
export const BlockVisibilityItem = () => {
  const { t } = useTranslation();
  const Components = useComponentsContext();
  const editor: DocsBlockNoteEditor = useBlockNoteEditor();
  const ydoc = useProviderStore((state) => state.provider?.doc);
  const { currentDoc } = useDocStore();
  const block = useExtensionState(SideMenuExtension, {
    editor,
    selector: (state) => state?.block,
  });
  // read so the checked option follows changes made elsewhere
  useBlockVisibilities(ydoc);

  if (Components === undefined || block === undefined || !ydoc) {
    return null;
  }

  const current = getBlockVisibility(ydoc, block.id);
  // anyone with the link may edit: they are given the live document
  const isPublicEditable =
    !!currentDoc &&
    getDocLinkReach(currentDoc) === LinkReach.PUBLIC &&
    getDocLinkRole(currentDoc) === LinkRole.EDITOR;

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
    <Components.Generic.Menu.Root position="right" sub={true}>
      <Components.Generic.Menu.Trigger sub={true}>
        <Components.Generic.Menu.Item
          className="bn-menu-item"
          subTrigger={true}
        >
          <Box $align="center" $gap="xxs" $direction="row">
            <Icon iconName="visibility" $size="16px" $color="inherit" />
            {t('Visibility', {
              description: 'Block menu item choosing who sees the block',
            })}
          </Box>
        </Components.Generic.Menu.Item>
      </Components.Generic.Menu.Trigger>
      <Components.Generic.Menu.Dropdown
        sub={true}
        className="bn-menu-dropdown --docs--block-visibility-menu"
      >
        {options.map((option) => (
          <Components.Generic.Menu.Item
            key={option.value}
            className="bn-menu-item"
            checked={current === option.value}
            icon={<Icon iconName={option.icon} $size="16px" $color="inherit" />}
            onClick={() => setBlockVisibility(ydoc, block.id, option.value)}
          >
            {option.label}
          </Components.Generic.Menu.Item>
        ))}
        {isPublicEditable && (
          <Components.Generic.Menu.Label>
            <Box $maxWidth="220px" $css="white-space: normal;">
              {t(
                'Anyone with the link can edit this page, so they see every block.',
                {
                  description:
                    'Note in the block visibility menu of a page anyone may edit',
                },
              )}
            </Box>
          </Components.Generic.Menu.Label>
        )}
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  );
};
