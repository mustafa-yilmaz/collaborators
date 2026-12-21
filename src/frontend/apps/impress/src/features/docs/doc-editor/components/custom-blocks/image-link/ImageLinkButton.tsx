import {
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
} from '@blocknote/react';
import { Button } from '@gouvfr-lasuite/ui-components';
import { FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, Icon, Text } from '@/components';

import { JOIN_PAGE_LINK, imageLinkTarget } from './model';

/**
 * Collaborators: in the toolbar of a selected image, sets where clicking the
 * image leads readers: the page's sign-up / sign-in screen, a web address,
 * or nowhere.
 */
export const ImageLinkButton = () => {
  const { t } = useTranslation();
  const Components = useComponentsContext();
  const editor = useBlockNoteEditor();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [invalid, setInvalid] = useState(false);

  const block = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (!editor.isEditable) {
        return undefined;
      }
      const blocks = editor.getSelection()?.blocks ?? [
        editor.getTextCursorPosition().block,
      ];
      const [only] = blocks;
      if (blocks.length !== 1 || only.type !== 'image') {
        return undefined;
      }
      return only;
    },
  });

  if (!Components || !block) {
    return null;
  }

  const link = ((block.props as { link?: string }).link ?? '').trim();
  const setLink = (value: string) => {
    editor.updateBlock(block.id, { props: { link: value } });
  };

  const label = t('Image link', {
    description: 'Image toolbar: button setting where clicking the image leads',
  });

  const onAddress = (event: FormEvent) => {
    event.preventDefault();
    const value = address.trim();
    if (!value || value === JOIN_PAGE_LINK || !imageLinkTarget(value, '')) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setLink(value);
    setAddress('');
    setOpen(false);
  };

  return (
    <Components.Generic.Popover.Root open={open} onOpenChange={setOpen}>
      <Components.Generic.Popover.Trigger>
        <Components.FormattingToolbar.Button
          className="bn-button"
          label={label}
          mainTooltip={label}
          isSelected={!!link}
          icon={<Icon iconName="link" $size="18px" $color="inherit" />}
          onClick={() => setOpen((value) => !value)}
          data-testid="image-link-button"
        />
      </Components.Generic.Popover.Trigger>
      <Components.Generic.Popover.Content
        className="bn-popover-content bn-form-popover"
        variant="form-popover"
      >
        <Box $gap="xs" $padding="2xs" $width="300px">
          <Text $size="sm" $weight="600">
            {t('Clicking the image opens', {
              description: 'Image link menu: title',
            })}
          </Text>
          <Text $size="xs" $variation="secondary">
            {link === JOIN_PAGE_LINK
              ? t('The sign-up / sign-in page of this page', {
                  description: 'Image link menu: the current link',
                })
              : link ||
                t('Nothing: the image has no link', {
                  description: 'Image link menu: no link yet',
                })}
          </Text>
          <Button
            size="small"
            variant={link === JOIN_PAGE_LINK ? 'secondary' : 'tertiary'}
            icon={<Icon iconName="person_add" $size="16px" $color="inherit" />}
            onClick={() => {
              setLink(JOIN_PAGE_LINK);
              setOpen(false);
            }}
            data-testid="image-link-join"
          >
            {t('The sign-up / sign-in page', {
              description:
                'Image link menu: links the image to the page’s sign-up screen, like the join button',
            })}
          </Button>
          <Box as="form" $direction="row" $gap="3xs" onSubmit={onAddress}>
            <Box
              as="input"
              type="text"
              value={address}
              placeholder="https://…"
              aria-label={t('Web address', {
                description: 'Image link menu: field for an address',
              })}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                setAddress(event.target.value);
                setInvalid(false);
              }}
              $css={css`
                flex: 1;
                min-width: 0;
                padding: 4px 8px;
                font: inherit;
                border: 1px solid
                  var(--c--contextuals--border--surface--primary);
                border-radius: 4px;
              `}
            />
            <Button size="small" type="submit">
              {t('Link', { description: 'Image link menu: sets the address' })}
            </Button>
          </Box>
          {invalid && (
            <Text $size="xs" $theme="danger">
              {t('This address is not valid.', {
                description: 'Image link menu: wrong address',
              })}
            </Text>
          )}
          {link && (
            <Button
              size="small"
              variant="tertiary"
              icon={<Icon iconName="link_off" $size="16px" $color="inherit" />}
              onClick={() => {
                setLink('');
                setOpen(false);
              }}
            >
              {t('Remove the link', {
                description: 'Image link menu: removes the link',
              })}
            </Button>
          )}
        </Box>
      </Components.Generic.Popover.Content>
    </Components.Generic.Popover.Root>
  );
};
