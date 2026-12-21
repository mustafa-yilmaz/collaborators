import { insertOrUpdateBlockForSlashMenu } from '@blocknote/core/extensions';
import { createReactBlockSpec } from '@blocknote/react';
import { Button } from '@gouvfr-lasuite/ui-components';
import { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, Icon, Text } from '@/components';

import { DocsBlockNoteEditor } from '../../../types';

import { LogosDisplay } from './LogosDisplay';
import { LogosEditor, LogosSettings } from './LogosEditor';
import {
  LOGO_SIZES,
  LOGO_SPEEDS,
  LogoDisplay,
  LogoSize,
  LogoSpeed,
  asDisplay,
  parseLogos,
  serializeLogos,
} from './model';

interface LogosViewProps {
  logosJson: string;
  caption: string;
  display: LogoDisplay;
  speed: LogoSpeed;
  size: LogoSize;
  grayscale: boolean;
  editable: boolean;
  upload?: (file: File) => Promise<unknown>;
  onChange: (props: {
    logos?: string;
    caption?: string;
    display?: LogoDisplay;
    speed?: LogoSpeed;
    size?: LogoSize;
    grayscale?: boolean;
  }) => void;
}

const LogosView = ({
  logosJson,
  caption,
  display,
  speed,
  size,
  grayscale,
  editable,
  upload,
  onChange,
}: LogosViewProps) => {
  const { t } = useTranslation();
  const logos = parseLogos(logosJson);
  // a new block opens on its settings, for its editor to add the logos
  const [editing, setEditing] = useState(logos.length === 0);

  if (!editable && !logos.length) {
    return null;
  }

  const change = ({ logos: next, ...rest }: Partial<LogosSettings>) =>
    onChange({ ...rest, ...(next ? { logos: serializeLogos(next) } : {}) });

  return (
    <Box
      $width="100%"
      $gap="xs"
      $css={css`
        position: relative;
        &:hover [data-logos-edit],
        &:focus-within [data-logos-edit] {
          opacity: 1;
        }
      `}
    >
      {caption && (
        <Box
          role="heading"
          aria-level={2}
          data-testid="logos-caption"
          $css={css`
            margin: 0 0 clamp(10px, 1.6vw, 16px);
            text-align: center;
            font-size: clamp(1.25rem, 3vw, 1.5rem);
            font-weight: 700;
            line-height: 1.3;
            overflow-wrap: anywhere;
          `}
        >
          {caption}
        </Box>
      )}
      {logos.length > 0 ? (
        <LogosDisplay
          label={caption || undefined}
          logos={logos}
          display={display}
          speed={speed}
          size={size}
          grayscale={grayscale}
        />
      ) : (
        <Box
          $direction="row"
          $gap="xs"
          $align="center"
          $padding={{ vertical: 'xs' }}
        >
          <Icon iconName="view_carousel" $size="20px" $variation="secondary" />
          <Text $variation="secondary">
            {t('Add logos to show them here.', {
              description: 'Placeholder of an empty logos block',
            })}
          </Text>
        </Box>
      )}
      {editable && editing && (
        <LogosEditor
          logos={logos}
          caption={caption}
          display={display}
          speed={speed}
          size={size}
          grayscale={grayscale}
          upload={upload}
          onChange={change}
          onDone={() => setEditing(false)}
        />
      )}
      {editable && !editing && (
        <Box
          data-logos-edit
          $css={css`
            position: absolute;
            top: 4px;
            right: 4px;
            opacity: 0;
            transition: opacity 0.15s;
            background: var(--c--contextuals--background--surface--primary);
            border-radius: 4px;
            /* no pointer to hover with on a touch screen: always shown */
            @media (hover: none) {
              opacity: 1;
            }
          `}
        >
          <Button
            size="small"
            variant="secondary"
            icon={<Icon iconName="edit" $size="16px" $color="inherit" />}
            onClick={() => setEditing(true)}
          >
            {t('Edit logos', {
              description: 'Opens the settings of a logos block',
            })}
          </Button>
        </Box>
      )}
    </Box>
  );
};

/** The editor's upload, if it has one, for one file of no block. */
const editorUpload = (
  uploadFile?: (file: File) => Promise<unknown> | unknown,
) =>
  uploadFile ? (file: File) => Promise.resolve(uploadFile(file)) : undefined;

export const LogosBlock = createReactBlockSpec(
  {
    type: 'logos',
    content: 'none',
    propSchema: {
      // the logos, as JSON: [{ src, name, href, about? }]
      logos: { default: '[]' as const },
      // a title shown above the logos
      caption: { default: '' },
      // no list of values: a block saved with a display no longer offered
      // (the two rows) keeps its value, shown as scrolling (asDisplay)
      display: { default: 'scroll' },
      speed: { default: 'slow' as const, values: LOGO_SPEEDS },
      size: { default: 'medium' as const, values: LOGO_SIZES },
      grayscale: { default: false },
    },
  },
  {
    render: ({ block, editor }) => (
      <Box
        $width="100%"
        contentEditable={false}
        draggable={false}
        data-testid="logos-block"
      >
        <LogosView
          logosJson={block.props.logos}
          caption={block.props.caption}
          display={asDisplay(block.props.display)}
          speed={block.props.speed}
          size={block.props.size}
          grayscale={block.props.grayscale}
          editable={editor.isEditable}
          upload={editorUpload(editor.uploadFile)}
          onChange={(props) => editor.updateBlock(block, { props })}
        />
      </Box>
    ),
  },
);

export const getLogosReactSlashMenuItems = (
  editor: DocsBlockNoteEditor,
  t: TFunction<'translation', undefined>,
  group: string,
) => [
  {
    title: t('Logos', { description: 'Name of the logos block' }),
    onItemClick: () => {
      insertOrUpdateBlockForSlashMenu(editor, { type: 'logos' });
    },
    aliases: [
      t('logos', { description: 'Search keyword for the logos block' }),
      t('partners', { description: 'Search keyword for the logos block' }),
      t('sponsors', { description: 'Search keyword for the logos block' }),
      t('ticker', { description: 'Search keyword for the logos block' }),
      'marquee',
      'carousel',
    ],
    group,
    icon: <Icon iconName="view_carousel" $size="18px" />,
    subtext: t('Logos scrolling slowly or standing still', {
      description: 'Description of the logos block in the slash menu',
    }),
  },
];
