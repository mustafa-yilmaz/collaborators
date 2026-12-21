import { Button, Input } from '@gouvfr-lasuite/ui-components';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, Icon, Text } from '@/components';
import { useMediaUrl } from '@/core';

import { loopCheckDocMediaStatus } from '../../../api';
import { ANALYZE_URL } from '../../../conf';

import {
  LOGO_SIZES,
  LOGO_SPEEDS,
  Logo,
  LogoDisplay,
  LogoSize,
  LogoSpeed,
  MAX_ABOUT,
  MAX_CAPTION,
  MAX_LOGOS,
  moveLogo,
  nameFromFile,
  normalizeLink,
} from './model';

const ACCEPT = 'image/png,image/jpeg,image/svg+xml,image/webp,image/gif';

export interface LogosSettings {
  logos: Logo[];
  caption: string;
  display: LogoDisplay;
  speed: LogoSpeed;
  size: LogoSize;
  grayscale: boolean;
}

interface LogosEditorProps extends LogosSettings {
  /** The editor's upload, giving the address of the file sent */
  upload?: (file: File) => Promise<unknown>;
  onChange: (settings: Partial<LogosSettings>) => void;
  onDone: () => void;
}

const panelCss = css`
  border: 1px solid var(--c--contextuals--border--surface--primary);
  border-radius: 6px;
  padding: var(--c--globals--spacings--sm);
  gap: var(--c--globals--spacings--sm);
`;

/** A row of buttons of which one is chosen. */
const Choice = <T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) => (
  <Box $gap="4px">
    <Text $size="xs" $variation="secondary" $weight={600}>
      {label}
    </Text>
    <Box
      $direction="row"
      $gap="4px"
      $wrap="wrap"
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <Button
          key={option.value}
          size="small"
          variant={option.value === value ? 'primary' : 'tertiary'}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </Box>
  </Box>
);

/** Where the editors of a page choose and arrange the logos of a block. */
export const LogosEditor = ({
  logos,
  caption,
  display,
  speed,
  size,
  grayscale,
  upload,
  onChange,
  onDone,
}: LogosEditorProps) => {
  const { t } = useTranslation();
  const mediaUrl = useMediaUrl();
  const fileInput = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState(false);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(0);
  const controller = useRef<AbortController | null>(null);
  // the latest logos, for uploads that end after other changes
  const latest = useRef(logos);
  latest.current = logos;

  useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current?.abort();
  }, []);

  const add = (added: Logo[]) => {
    const next = [...latest.current, ...added].slice(0, MAX_LOGOS);
    // uploads ending before the next render add to this list, not the last
    latest.current = next;
    onChange({ logos: next });
  };

  const update = (index: number, change: Partial<Logo>) =>
    onChange({
      logos: logos.map((logo, i) =>
        i === index ? { ...logo, ...change } : logo,
      ),
    });

  /** The address of a file once sent, and checked by the antivirus if any. */
  const sendFile = async (file: File) => {
    if (!upload) {
      throw new Error('No upload');
    }
    const result = await upload(file);
    const url = typeof result === 'string' ? result : '';
    if (!url) {
      throw new Error('No address');
    }
    if (!url.includes(ANALYZE_URL)) {
      return url;
    }
    const signal = controller.current?.signal ?? new AbortController().signal;
    const checked = await loopCheckDocMediaStatus(url, signal);
    return `${mediaUrl}${checked.file}`;
  };

  const onFiles = (files: File[]) => {
    const images = files
      .filter((file) => file.type.startsWith('image/'))
      .slice(0, MAX_LOGOS - logos.length);
    setFailed(0);
    setPending((count) => count + images.length);
    images.forEach((file) => {
      sendFile(file)
        .then((src) =>
          add([{ src, name: nameFromFile(file.name), href: '', about: '' }]),
        )
        .catch((error: unknown) => {
          if (!(error instanceof DOMException && error.name === 'AbortError')) {
            setFailed((count) => count + 1);
          }
        })
        .finally(() => setPending((count) => count - 1));
    });
  };

  const onLink = (event: FormEvent) => {
    event.preventDefault();
    const src = normalizeLink(link);
    if (!src) {
      setLinkError(true);
      return;
    }
    add([{ src, name: '', href: '', about: '' }]);
    setLink('');
    setLinkError(false);
  };

  const full = logos.length >= MAX_LOGOS;

  return (
    <Box $css={panelCss} data-testid="logos-editor">
      <Input
        // a title changed elsewhere (undo, a collaborator) is shown
        key={caption}
        fullWidth
        maxLength={MAX_CAPTION}
        label={t('Title (optional, shown above the logos)', {
          description: 'Title of a logos block',
        })}
        defaultValue={caption}
        onBlur={(event) => {
          const value = event.target.value.trim();
          if (value !== caption) {
            onChange({ caption: value });
          }
        }}
      />
      <Box $direction="row" $gap="md" $wrap="wrap" $align="flex-end">
        <Choice<LogoDisplay>
          label={t('Display', {
            description: 'How the logos of a block are shown',
          })}
          value={display}
          onChange={(value) => onChange({ display: value })}
          options={[
            {
              value: 'scroll',
              label: t('Scrolling', {
                description: 'Logos moving slowly from right to left',
              }),
            },
            {
              value: 'rotate',
              label: t('Rotating', {
                description: 'Logos in a few spots, changing one at a time',
              }),
            },
            {
              value: 'coverflow',
              label: t('Coverflow', {
                description:
                  'Logos one swipes through, the middle one facing the reader',
              }),
            },
            {
              value: 'static',
              label: t('Static', {
                description: 'Logos standing still, in rows',
              }),
            },
          ]}
        />
        {display !== 'static' && (
          <Choice<LogoSpeed>
            label={t('Speed', { description: 'How fast scrolling logos move' })}
            value={speed}
            onChange={(value) => onChange({ speed: value })}
            options={LOGO_SPEEDS.map((value) => ({
              value,
              label:
                value === 'slow'
                  ? t('Slow', { description: 'Speed of scrolling logos' })
                  : value === 'medium'
                    ? t('Medium', { description: 'Speed of scrolling logos' })
                    : t('Fast', { description: 'Speed of scrolling logos' }),
            }))}
          />
        )}
        <Choice<LogoSize>
          label={t('Size', { description: 'How big the logos of a block are' })}
          value={size}
          onChange={(value) => onChange({ size: value })}
          options={LOGO_SIZES.map((value) => ({
            value,
            label:
              value === 'small'
                ? t('Small', { description: 'Size of logos' })
                : value === 'medium'
                  ? t('Medium', { description: 'Size of logos' })
                  : t('Large', { description: 'Size of logos' }),
          }))}
        />
        {/* buttons like the other settings: the checkbox could be turned on
            but not off, its tick catching the click */}
        <Choice<'colour' | 'grey'>
          label={t('Colours', { description: 'How the logos are coloured' })}
          value={grayscale ? 'grey' : 'colour'}
          onChange={(value) => onChange({ grayscale: value === 'grey' })}
          options={[
            {
              value: 'colour',
              label: t('In colour', { description: 'Logos in their colours' }),
            },
            {
              value: 'grey',
              label: t('Grey until pointed at', {
                description: 'Logos shown in grey, in colour under the pointer',
              }),
            },
          ]}
        />
      </Box>

      {logos.length > 0 && (
        <Box as="ol" $gap="xs" $css="list-style: none; margin: 0; padding: 0;">
          {logos.map((logo, index) => (
            <Box
              as="li"
              key={`${logo.src}-${index}`}
              $direction="row"
              $gap="xs"
              $align="center"
              $wrap="wrap"
              data-testid="logos-editor-row"
            >
              <Box
                $width="64px"
                $height="40px"
                $align="center"
                $justify="center"
                $css="flex: 0 0 auto;"
              >
                <img
                  src={logo.src}
                  alt=""
                  style={{ maxWidth: '64px', maxHeight: '40px' }}
                />
              </Box>
              <Box $css="flex: 1 1 160px; min-width: 140px;">
                <Input
                  // a new value from elsewhere (undo, a collaborator) is
                  // shown, not overwritten later by what the field held
                  key={logo.name}
                  fullWidth
                  label={t('Name of the institution', {
                    description: 'Name of who a logo is of, read out',
                  })}
                  // kept on leaving the field: saved on each key, the
                  // trimmed name would lose the space just typed
                  defaultValue={logo.name}
                  onBlur={(event) => {
                    if (event.target.value.trim() !== logo.name) {
                      update(index, { name: event.target.value });
                    }
                  }}
                />
              </Box>
              <Box $css="flex: 1 1 200px; min-width: 160px;">
                <Input
                  key={logo.href}
                  fullWidth
                  type="text"
                  inputMode="url"
                  label={t('Website (optional)', {
                    description:
                      'Official website of who a logo is of, opened by a click',
                  })}
                  defaultValue={logo.href}
                  onBlur={(event) => {
                    const href = normalizeLink(event.target.value);
                    if (href !== logo.href) {
                      update(index, { href });
                    }
                  }}
                />
              </Box>
              <Box $css="flex: 1 1 100%; min-width: 0;">
                <Input
                  key={logo.about}
                  fullWidth
                  maxLength={MAX_ABOUT}
                  label={t('Introduction (optional, shown on hover)', {
                    description:
                      'A few words introducing who a logo is of, shown in its badge',
                  })}
                  defaultValue={logo.about}
                  onBlur={(event) => {
                    const about = event.target.value.trim();
                    if (about !== logo.about) {
                      update(index, { about });
                    }
                  }}
                />
              </Box>
              <Box $direction="row" $gap="2px">
                <Button
                  size="small"
                  variant="tertiary"
                  disabled={index === 0}
                  aria-label={t('Move left', { description: 'Move a logo' })}
                  icon={
                    <Icon iconName="arrow_back" $size="18px" $color="inherit" />
                  }
                  onClick={() =>
                    onChange({ logos: moveLogo(logos, index, -1) })
                  }
                />
                <Button
                  size="small"
                  variant="tertiary"
                  disabled={index === logos.length - 1}
                  aria-label={t('Move right', { description: 'Move a logo' })}
                  icon={
                    <Icon
                      iconName="arrow_forward"
                      $size="18px"
                      $color="inherit"
                    />
                  }
                  onClick={() => onChange({ logos: moveLogo(logos, index, 1) })}
                />
                <Button
                  size="small"
                  variant="tertiary"
                  color="error"
                  aria-label={t('Remove logo', {
                    description: 'Remove a logo',
                  })}
                  icon={
                    <Icon iconName="delete" $size="18px" $color="inherit" />
                  }
                  onClick={() =>
                    onChange({ logos: logos.filter((_, i) => i !== index) })
                  }
                />
              </Box>
            </Box>
          ))}
        </Box>
      )}

      <Box $direction="row" $gap="sm" $wrap="wrap" $align="flex-end">
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          data-testid="logos-file-input"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length) {
              onFiles(files);
            }
          }}
        />
        <Button
          size="small"
          disabled={!upload || full}
          icon={<Icon iconName="upload" $size="18px" $color="inherit" />}
          onClick={() => fileInput.current?.click()}
        >
          {t('Upload logos', { description: 'Button sending logo images' })}
        </Button>
        <Box
          as="form"
          $direction="row"
          $gap="xs"
          $align="flex-end"
          $wrap="wrap"
          $css="flex: 1 1 260px; min-width: 0;"
          onSubmit={onLink}
        >
          <Box $css="flex: 1 1 180px; min-width: 0;">
            <Input
              fullWidth
              type="text"
              inputMode="url"
              label={t('Image address', {
                description: 'Address of a logo image hosted elsewhere',
              })}
              value={link}
              state={linkError ? 'error' : 'default'}
              text={
                linkError
                  ? t('This address can’t be used.', {
                      description: 'Error of a wrong logo image address',
                    })
                  : undefined
              }
              onChange={(event) => setLink(event.target.value)}
            />
          </Box>
          <Button size="small" type="submit" disabled={full || !link.trim()}>
            {t('Add', { description: 'Button adding a logo by its address' })}
          </Button>
        </Box>
      </Box>

      {(pending > 0 || failed > 0) && (
        <Text $size="xs" $variation="secondary" aria-live="polite">
          {pending > 0
            ? t('Sending {{count}} logos…', {
                description: 'Logo images being uploaded and checked',
                count: pending,
              })
            : t('{{count}} logos could not be sent.', {
                description: 'Logo images whose upload failed',
                count: failed,
              })}
        </Text>
      )}

      <Box $direction="row" $justify="flex-end">
        {/* closing would drop the logos still being sent */}
        <Button
          size="small"
          variant="secondary"
          disabled={pending > 0}
          onClick={onDone}
        >
          {t('Done', { description: 'Closes the settings of a logos block' })}
        </Button>
      </Box>
    </Box>
  );
};
