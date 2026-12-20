import { Button } from '@gouvfr-lasuite/ui-components';
import { useTranslation } from 'react-i18next';

import { Icon, StyledLink } from '@/components';
import { CardFloatingBar } from '@/components/FloatingBar';
import { Doc, LinkReach } from '@/docs/doc-management/types';
import { useAuth } from '@/features/auth';
import { useResponsiveStore } from '@/stores';

import { joinPageUrl } from './api';

/**
 * Collaborators: on a page's public link only (signed out, reading a public
 * page), a way to sign up or sign in and ask to join the page.
 */
export const PublicJoinButton = ({ doc }: { doc: Doc }) => {
  const { t } = useTranslation();
  const { authenticated } = useAuth();
  const { isSmallMobile } = useResponsiveStore();

  if (
    authenticated ||
    doc.deleted_at ||
    doc.computed_link_reach !== LinkReach.PUBLIC
  ) {
    return null;
  }

  const label = t('Sign up or sign in to join', {
    description:
      'Button on a public page, signed out, to join the page on Collaborators',
  });

  return (
    <CardFloatingBar className="--docs--card--public-join">
      <StyledLink href={joinPageUrl(doc.id)} data-testid="public-join-button">
        <Button
          size="small"
          color="brand"
          variant="primary"
          aria-label={label}
          icon={<Icon iconName="person_add" $size="18px" $color="inherit" />}
        >
          {isSmallMobile
            ? t('Join', {
                description:
                  'Short label of the button joining a public page, on phones',
              })
            : label}
        </Button>
      </StyledLink>
    </CardFloatingBar>
  );
};
