import { insertOrUpdateBlockForSlashMenu } from '@blocknote/core/extensions';
import { createReactBlockSpec } from '@blocknote/react';
import { Button } from '@gouvfr-lasuite/ui-components';
import { TFunction } from 'i18next';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, Icon, Text } from '@/components';
import { useConfig } from '@/core';
import { LinkReach } from '@/docs/doc-management/types';
import { useAuth } from '@/features/auth';
import { useDocStore } from '@/features/docs/doc-management/stores/useDocStore';
import { joinPageUrl } from '@/features/page-signups/api';
import { appUrl } from '@/features/publishing/utils';
import { useResponsiveStore } from '@/stores';

import { DocsBlockNoteEditor } from '../../../types';
import { usePreviewAudience } from '../../BlockVisibility/useVisibleContentStore';

import { JoinPicturePicker } from './JoinPicturePicker';

export const JOIN_BUTTON_ALIGNMENTS = ['left', 'center', 'right'] as const;
export type JoinButtonAlignment = (typeof JOIN_BUTTON_ALIGNMENTS)[number];

const JUSTIFY: Record<JoinButtonAlignment, string> = {
  left: 'flex-start',
  center: 'center',
  right: 'flex-end',
};

/**
 * The button where the page places it and, while that place is still below
 * the screen, also pinned at the bottom of the screen: whatever comes before
 * it (a large image, on a phone), readers see it as soon as the page opens.
 */
const JoinButtonReader = ({
  href,
  alignment,
  children,
}: {
  href: string;
  alignment: JoinButtonAlignment;
  children: ReactNode;
}) => {
  const placeRef = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(false);

  useEffect(() => {
    const place = placeRef.current;
    if (!place) {
      return;
    }
    // measured on every scroll (of the page or of a panel holding it) and
    // resize: an observer of intersections misses a jump over the button
    let frame = 0;
    const update = () => {
      frame = 0;
      setBelow(place.getBoundingClientRect().top > window.innerHeight);
    };
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(update);
      }
    };
    update();
    window.addEventListener('scroll', schedule, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', schedule, { passive: true });
    // and when what comes before it grows (an image loading, new content)
    const layout =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(schedule);
    layout?.observe(place.closest('.bn-editor') ?? document.body);
    layout?.observe(document.body);
    return () => {
      layout?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, []);

  const link = (
    <a href={href} style={{ textDecoration: 'none' }}>
      {children}
    </a>
  );

  return (
    <>
      <Box
        ref={placeRef}
        $width="100%"
        $direction="row"
        $css={`justify-content: ${JUSTIFY[alignment]};`}
      >
        {link}
      </Box>
      {below &&
        createPortal(
          <Box
            data-testid="join-button-pinned"
            $direction="row"
            $css={css`
              position: fixed;
              left: 0;
              right: 0;
              bottom: calc(16px + env(safe-area-inset-bottom, 0px));
              justify-content: center;
              pointer-events: none;
              z-index: 1000;
              & > a {
                pointer-events: auto;
                border-radius: 8px;
                box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
              }
            `}
          >
            {link}
          </Box>,
          document.body,
        )}
    </>
  );
};

interface JoinButtonViewProps {
  label: string;
  alignment: JoinButtonAlignment;
  /** of the sign-up page; empty: the image at the top of the page */
  picture?: string;
  editable: boolean;
  upload?: (file: File) => Promise<unknown>;
  onChange: (props: {
    label?: string;
    alignment?: JoinButtonAlignment;
    picture?: string;
  }) => void;
}

/**
 * Collaborators: a button, placed by the page's editors, leading people who
 * read the page through its public link (signed out) to sign up or sign in
 * and ask to join the page (see /join-page/ and the backend's
 * core.page_signups). Nobody else sees it, except its editors, who see where
 * it stands and set its text.
 */
export const JoinButtonView = ({
  label,
  alignment,
  picture = '',
  editable,
  upload,
  onChange,
}: JoinButtonViewProps) => {
  const { t } = useTranslation();
  const { authenticated } = useAuth();
  const { data: config } = useConfig();
  const doc = useDocStore((state) => state.currentDoc);
  const { isSmallMobile } = useResponsiveStore();
  const previewedAsPublic = usePreviewAudience(doc?.id) === 'public';

  const defaultLabel = t('Sign up or sign in to join', {
    description:
      'Default text of the join button block, on a page’s public link',
  });
  // the default text is shortened on phones, as the fixed button was
  const text =
    label.trim() ||
    (isSmallMobile && !editable
      ? t('Join', {
          description:
            'Short label of the button joining a public page, on phones',
        })
      : defaultLabel);
  const isPublic = doc?.computed_link_reach === LinkReach.PUBLIC;
  const shown =
    !doc?.deleted_at && (previewedAsPublic || (!authenticated && isPublic));

  const button = (
    <Button
      size="medium"
      color="brand"
      icon={<Icon iconName="person_add" $size="18px" $color="inherit" />}
      aria-label={label.trim() || defaultLabel}
      disabled={editable}
      data-testid="join-button"
    >
      {text}
    </Button>
  );

  if (!editable) {
    if (!doc || !shown) {
      return null;
    }
    return (
      <JoinButtonReader
        href={appUrl(joinPageUrl(doc.id), config)}
        alignment={alignment}
      >
        {button}
      </JoinButtonReader>
    );
  }

  return (
    <Box
      $width="100%"
      $gap="xs"
      $padding="xs"
      $css={css`
        border: 1px dashed var(--c--contextuals--border--surface--primary);
        border-radius: 4px;
      `}
    >
      <Box $direction="row" $css={`justify-content: ${JUSTIFY[alignment]};`}>
        {button}
      </Box>
      <Box $direction="row" $gap="xs" $align="center" $css="flex-wrap: wrap;">
        <Box
          as="input"
          type="text"
          value={label}
          placeholder={defaultLabel}
          maxLength={80}
          aria-label={t('Text of the button', {
            description: 'Field setting the text of the join button block',
          })}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            onChange({ label: event.target.value })
          }
          $css={css`
            flex: 1 1 220px;
            min-width: 0;
            padding: 4px 8px;
            font: inherit;
            border: 1px solid var(--c--contextuals--border--surface--primary);
            border-radius: 4px;
          `}
        />
        <Box $direction="row" $gap="3xs">
          {JOIN_BUTTON_ALIGNMENTS.map((value) => (
            <Button
              key={value}
              size="small"
              variant={value === alignment ? 'secondary' : 'tertiary'}
              aria-pressed={value === alignment}
              aria-label={
                {
                  left: t('Align left', {
                    description: 'Aligns the join button to the left',
                  }),
                  center: t('Center', {
                    description: 'Centers the join button',
                  }),
                  right: t('Align right', {
                    description: 'Aligns the join button to the right',
                  }),
                }[value]
              }
              icon={
                <Icon
                  iconName={`format_align_${value}`}
                  $size="16px"
                  $color="inherit"
                />
              }
              onClick={() => onChange({ alignment: value })}
            />
          ))}
        </Box>
      </Box>
      <JoinPicturePicker
        picture={picture}
        upload={upload}
        onChange={(value) => onChange({ picture: value })}
      />
      <Text $size="xs" $variation="secondary">
        {isPublic
          ? t(
              'Shown only to people reading this page through its public link without being signed in. It lets them sign up or sign in and ask to join the page.',
              { description: 'Explanation under the join button block' },
            )
          : t(
              'Shown only on the public link: share this page publicly for people to see it.',
              {
                description:
                  'Explanation under the join button block, on a page that is not public',
              },
            )}
      </Text>
    </Box>
  );
};

export const JoinButtonBlock = createReactBlockSpec(
  {
    type: 'joinButton',
    content: 'none',
    propSchema: {
      // empty: the default text, in the reader's language
      label: { default: '' as const },
      alignment: { default: 'center' as const, values: JOIN_BUTTON_ALIGNMENTS },
      // the picture of the sign-up page; empty: the image at the top of the
      // page (see features/page-signups/picture.ts)
      picture: { default: '' as const },
    },
  },
  {
    render: ({ block, editor }) => (
      <Box
        $width="100%"
        contentEditable={false}
        draggable={false}
        data-testid="join-button-block"
      >
        <JoinButtonView
          label={block.props.label}
          alignment={block.props.alignment}
          picture={block.props.picture}
          editable={editor.isEditable}
          upload={
            editor.uploadFile
              ? (file: File) => Promise.resolve(editor.uploadFile?.(file))
              : undefined
          }
          onChange={(props) => editor.updateBlock(block, { props })}
        />
      </Box>
    ),
    // copied or exported HTML: nothing, as for people signed in
    toExternalHTML: () => <div />,
  },
);

export const getJoinButtonReactSlashMenuItems = (
  editor: DocsBlockNoteEditor,
  t: TFunction<'translation', undefined>,
  group: string,
) => [
  {
    title: t('Join button', { description: 'Name of the join button block' }),
    onItemClick: () => {
      insertOrUpdateBlockForSlashMenu(editor, { type: 'joinButton' });
    },
    aliases: [
      t('sign up', { description: 'Search keyword for the join button block' }),
      t('join', { description: 'Search keyword for the join button block' }),
      'signup',
      'register',
    ],
    group,
    icon: <Icon iconName="person_add" $size="18px" />,
    subtext: t('Lets public-link readers sign up and ask to join', {
      description: 'Description of the join button block in the slash menu',
    }),
  },
];
