import { Button } from '@gouvfr-lasuite/ui-components';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, Icon, Text } from '@/components';
import { useMediaUrl } from '@/core';

import { loopCheckDocMediaStatus } from '../../../api';
import { ANALYZE_URL } from '../../../conf';
import { normalizeLink } from '../logos/model';

const ACCEPT = 'image/png,image/jpeg,image/svg+xml,image/webp,image/gif';

interface JoinPicturePickerProps {
  /** empty: the image at the top of the page */
  picture: string;
  upload?: (file: File) => Promise<unknown>;
  onChange: (picture: string) => void;
}

/**
 * The picture of the sign-up screen the button leads to: by default the image
 * at the top of the page, or one the editor sends or links to.
 */
export const JoinPicturePicker = ({
  picture,
  upload,
  onChange,
}: JoinPicturePickerProps) => {
  const { t } = useTranslation();
  const mediaUrl = useMediaUrl();
  const fileInput = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current?.abort();
  }, []);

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

  const onFile = (file?: File) => {
    if (!file || !file.type.startsWith('image/')) {
      return;
    }
    setFailed(false);
    setPending(true);
    sendFile(file)
      .then(onChange)
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setFailed(true);
        }
      })
      .finally(() => setPending(false));
  };

  const onLink = (event: FormEvent) => {
    event.preventDefault();
    const src = normalizeLink(link);
    if (!src) {
      setLinkError(true);
      return;
    }
    setLinkError(false);
    setLink('');
    onChange(src);
  };

  return (
    <Box $gap="2xs" data-testid="join-picture-picker">
      <Text $size="sm" $weight="600">
        {t('Picture of the sign up / sign in page', {
          description:
            'Join button block: title of the setting for the picture shown on the sign-up page',
        })}
      </Text>
      <Box $direction="row" $gap="xs" $align="center" $css="flex-wrap: wrap;">
        {picture ? (
          <Box
            as="img"
            src={picture}
            alt=""
            data-testid="join-picture-preview"
            $css={css`
              width: 72px;
              height: 48px;
              object-fit: cover;
              border-radius: 4px;
              border: 1px solid var(--c--contextuals--border--surface--primary);
            `}
          />
        ) : (
          <Text $size="xs" $variation="secondary">
            {t(
              'None chosen: the sign up / sign in page shows the page’s first image',
              {
                description:
                  'Join button block: no picture chosen, the sign-up page shows the first image of the page',
              },
            )}
          </Text>
        )}
        {upload && (
          <Button
            size="small"
            variant="tertiary"
            disabled={pending}
            icon={<Icon iconName="upload" $size="16px" $color="inherit" />}
            onClick={() => fileInput.current?.click()}
          >
            {pending
              ? t('Sending…', {
                  description: 'Join button block: a picture is being sent',
                })
              : t('Upload a picture', {
                  description:
                    'Join button block: button choosing a picture from the computer',
                })}
          </Button>
        )}
        {picture && (
          <Button
            size="small"
            variant="tertiary"
            icon={<Icon iconName="delete" $size="16px" $color="inherit" />}
            onClick={() => onChange('')}
          >
            {t('Remove this picture', {
              description:
                'Join button block: removes the picture chosen for the sign-up page',
            })}
          </Button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          hidden
          onChange={(event) => {
            onFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </Box>
      <Box
        as="form"
        $direction="row"
        $gap="xs"
        $align="center"
        onSubmit={onLink}
      >
        <Box
          as="input"
          type="text"
          value={link}
          placeholder={t('Or the address of a picture', {
            description:
              'Join button block: field taking the URL of the sign-up page picture',
          })}
          aria-label={t('Address of the picture', {
            description:
              'Join button block: field taking the URL of the sign-up page picture',
          })}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
            setLink(event.target.value);
            setLinkError(false);
          }}
          $css={css`
            flex: 1 1 220px;
            min-width: 0;
            padding: 4px 8px;
            font: inherit;
            border: 1px solid var(--c--contextuals--border--surface--primary);
            border-radius: 4px;
          `}
        />
        <Button size="small" variant="secondary" type="submit">
          {t('Use', {
            description: 'Join button block: uses the picture at this address',
          })}
        </Button>
      </Box>
      {(linkError || failed) && (
        <Text $size="xs" $theme="danger">
          {linkError
            ? t('This address can’t be used.', {
                description: 'Join button block: the picture address is wrong',
              })
            : t('The picture could not be sent.', {
                description: 'Join button block: sending a picture failed',
              })}
        </Text>
      )}
    </Box>
  );
};
