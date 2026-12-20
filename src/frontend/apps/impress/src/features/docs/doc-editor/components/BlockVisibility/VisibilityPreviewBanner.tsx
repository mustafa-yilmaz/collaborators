import { Button } from '@gouvfr-lasuite/ui-components';
import { useTranslation } from 'react-i18next';

import { Box, Text } from '@/components';

import { useVisibilityPreviewStore } from './useVisibleContentStore';
import type { Audience } from './visibility';

interface VisibilityPreviewBannerProps {
  audience: Audience;
}

/**
 * Collaborators: above a page previewed as one audience sees it, which one,
 * a switch to the other, and the way back.
 */
export const VisibilityPreviewBanner = ({
  audience,
}: VisibilityPreviewBannerProps) => {
  const { t } = useTranslation();
  const { docId, startPreview, stopPreview } = useVisibilityPreviewStore();
  const other: Audience = audience === 'public' ? 'signed-in' : 'public';

  return (
    <Box
      role="status"
      $direction="row"
      $align="center"
      $justify="space-between"
      $wrap="wrap"
      $gap="xs"
      $margin={{ horizontal: 'base', bottom: 'sm' }}
      $padding={{ vertical: 'xs', horizontal: 'sm' }}
      $radius="8px"
      $background="var(--c--contextuals--background--semantic--brand--tertiary, #eef0ff)"
      className="--docs--visibility-preview-banner"
    >
      <Text $size="sm" $weight="600">
        {audience === 'public'
          ? t('Preview: what people opening the public link see', {
              description:
                'Banner above a page previewed as people who are not signed in see it',
            })
          : t('Preview: what signed-in people see', {
              description:
                'Banner above a page previewed as signed-in people see it',
            })}
      </Text>
      <Box $direction="row" $gap="xs">
        <Button
          size="small"
          variant="tertiary"
          onClick={() => docId && startPreview(docId, other)}
        >
          {other === 'public'
            ? t('Show the public link view', {
                description: 'Switches the preview to the public link view',
              })
            : t('Show the signed-in view', {
                description: 'Switches the preview to the signed-in view',
              })}
        </Button>
        <Button size="small" variant="secondary" onClick={stopPreview}>
          {t('Exit preview', {
            description: 'Leaves the preview of a page',
          })}
        </Button>
      </Box>
    </Box>
  );
};
