import { useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, BoxButton, Icon, Text } from '@/components';
import { CardFloatingBar } from '@/components/FloatingBar';
import { useResponsiveStore } from '@/stores';

import {
  EditingView,
  useEditingView,
  useEditingViewStore,
} from './useVisibleContentStore';

const tabCss = (isSelected: boolean) => css`
  border-radius: var(--c--globals--spacings--3xs);
  white-space: nowrap;
  color: ${
    isSelected
      ? 'var(--c--contextuals--content--semantic--brand--tertiary)'
      : 'var(--c--contextuals--content--semantic--neutral--secondary)'
  };
  background: ${
    isSelected
      ? 'var(--c--contextuals--background--semantic--brand--tertiary)'
      : 'transparent'
  };
  font-weight: ${isSelected ? 600 : 400};
  &:hover {
    background: var(
      --c--contextuals--background--semantic--contextual--primary
    );
  }
`;

/**
 * Collaborators: under the Editing button, while a page is edited where it
 * matters, the choice of what to edit: the signed-in view (the default), the
 * public link view, or all blocks. A tab bar that folds away to the view
 * edited.
 */
export const EditingViewTabs = ({ docId }: { docId: string }) => {
  const { t } = useTranslation();
  const view = useEditingView(docId);
  const setEditingView = useEditingViewStore((state) => state.setEditingView);
  const isCollapsed = useEditingViewStore((state) => state.isCollapsed);
  const setCollapsed = useEditingViewStore((state) => state.setCollapsed);
  // on narrow screens the tabs are stacked, so the header row keeps its width
  const { isMobile } = useResponsiveStore();

  if (!view) {
    return null;
  }

  const views: { value: EditingView; label: string }[] = [
    {
      value: 'signed-in',
      label: t('Signed-in view', {
        description: 'Editing view showing only what signed-in people see',
      }),
    },
    {
      value: 'public',
      label: t('Public link view', {
        description:
          'Editing view showing only what people opening the public link see',
      }),
    },
    {
      value: 'all',
      label: t('All blocks', {
        description: 'Editing view showing every block of the page',
      }),
    },
  ];
  const note =
    view === 'public'
      ? t('Blocks you add here are shown only through the public link.', {
          description: 'Note while editing the public link view of a page',
        })
      : view === 'signed-in'
        ? t('Blocks you add here are shown only to signed-in people.', {
            description: 'Note while editing the signed-in view of a page',
          })
        : undefined;
  const current = views.find((option) => option.value === view);
  const groupLabel = t('Editing view', {
    description: 'Label of the choice of which view of a page to edit',
  });

  return (
    <Box
      $align="flex-end"
      $gap="4xs"
      className="--collaborators--editing-view-tabs"
    >
      <CardFloatingBar>
        {isCollapsed ? (
          <BoxButton
            aria-expanded={false}
            aria-label={t('Show the editing views ({{view}})', {
              view: current?.label,
              description: 'Unfolds the tab bar of editing views',
            })}
            title={note}
            onClick={() => setCollapsed(false)}
            $direction="row"
            $align="center"
            $gap="3xs"
            $padding={{ horizontal: 'xs', vertical: '3xs' }}
            $css={tabCss(true)}
          >
            <Text $size="sm" $color="inherit" $weight="inherit">
              {current?.label}
            </Text>
            <Icon iconName="expand_more" $size="18px" $color="inherit" />
          </BoxButton>
        ) : (
          <Box
            role="radiogroup"
            aria-label={groupLabel}
            $direction={isMobile ? 'column' : 'row'}
            $align={isMobile ? 'stretch' : 'center'}
            $gap="4xs"
            $padding="4xs"
          >
            {views.map((option) => {
              const isSelected = option.value === view;
              return (
                <BoxButton
                  key={option.value}
                  role="radio"
                  aria-checked={isSelected}
                  title={isSelected ? note : undefined}
                  onClick={() => setEditingView(docId, option.value)}
                  $padding={{ horizontal: 'xs', vertical: '3xs' }}
                  $css={tabCss(isSelected)}
                >
                  <Text $size="sm" $color="inherit" $weight="inherit">
                    {option.label}
                  </Text>
                </BoxButton>
              );
            })}
            <BoxButton
              aria-expanded
              aria-label={t('Hide the editing views', {
                description: 'Folds the tab bar of editing views',
              })}
              title={t('Hide the editing views', {
                description: 'Folds the tab bar of editing views',
              })}
              onClick={() => setCollapsed(true)}
              $padding="3xs"
              $css={tabCss(false)}
            >
              <Icon iconName="expand_less" $size="18px" $color="inherit" />
            </BoxButton>
          </Box>
        )}
      </CardFloatingBar>
      {!isCollapsed && note && (
        <Text
          $size="xs"
          $variation="secondary"
          $css={css`
            max-width: min(22rem, 60vw);
            text-align: end;
          `}
        >
          {note}
        </Text>
      )}
    </Box>
  );
};
