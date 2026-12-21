import { Button } from '@gouvfr-lasuite/ui-components';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { css } from 'styled-components';

import { Box, Icon, Loading, StyledLink, Text } from '@/components';
import { Title } from '@/components/Title';
import { useConfig } from '@/core';
import {
  gotoLogout,
  gotoProviderLogin,
  setAuthUrl,
  useAuth,
} from '@/features/auth';
import { Footer } from '@/features/footer';
import {
  clearJoinPageCookie,
  pageLogoUrl,
  setJoinPageCookie,
  useAskToJoin,
  usePublicJoinInfo,
} from '@/features/page-signups/api';
import { useJoinPicture } from '@/features/page-signups/picture';
import { ProviderLogo } from '@/features/signin/ProviderLogo';
import { PROVIDER_NAMES } from '@/features/signin/SignIn';
import { useResponsiveStore } from '@/stores';
import { NextPageWithLayout } from '@/types/next';
import { safeSessionStorage } from '@/utils/storages';

/** Set when leaving to sign in from here: ask once back, signed in. */
const ASK_AFTER_SIGN_IN = 'collaborators-join-page';

/**
 * /join-page/?page=…: where the button of a public page leads. It shows the
 * page (its logo and name) and the ways to sign up or sign in; signed in, it
 * asks the page's managers to let one join it. A newcomer's registration
 * then waits for those managers (see the backend's core.page_signups).
 */
const Page: NextPageWithLayout = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { isSmallMobile } = useResponsiveStore();
  const pageId = typeof router.query.page === 'string' ? router.query.page : '';
  const { user, authenticated, isAuthLoading } = useAuth();
  const {
    data: info,
    isLoading,
    isError,
  } = usePublicJoinInfo(pageId, authenticated);
  const { data: config } = useConfig();
  const askToJoin = useAskToJoin();
  const [logoFailed, setLogoFailed] = useState(false);
  const { data: picture } = useJoinPicture(pageId);
  const [pictureFailed, setPictureFailed] = useState(false);
  const tried = useRef(false);
  const providers = config?.COLLABORATORS_SIGNIN_PROVIDERS ?? [];
  const withPassword = !!config?.COLLABORATORS_SIGNIN_PASSWORD;

  // Back from signing in to join: ask straight away
  useEffect(() => {
    if (
      tried.current ||
      !authenticated ||
      !info ||
      safeSessionStorage.getItem(ASK_AFTER_SIGN_IN) !== pageId
    ) {
      return;
    }
    tried.current = true;
    safeSessionStorage.removeItem(ASK_AFTER_SIGN_IN);
    clearJoinPageCookie();
    if (info.status === null) {
      askToJoin.mutate(pageId);
    }
  }, [authenticated, info, pageId, askToJoin]);

  const status = askToJoin.data?.status ?? info?.status ?? null;

  // Already a member, signed in: straight to the page, nothing to ask
  useEffect(() => {
    if (!authenticated || !info || status !== 'member') {
      return;
    }
    safeSessionStorage.removeItem(ASK_AFTER_SIGN_IN);
    clearJoinPageCookie();
    void router.replace(`/${info.kind}/${info.id}/`);
  }, [authenticated, info, status, router]);

  const signInWith = (provider?: string) => {
    safeSessionStorage.setItem(ASK_AFTER_SIGN_IN, pageId);
    setJoinPageCookie(pageId);
    setAuthUrl();
    gotoProviderLogin(provider);
  };

  const pageTitle =
    info?.title ||
    t('Untitled page', { description: 'Name of a page without title' });
  const title = t('Join a page', {
    description: 'Title of the screen joining a public page',
  });

  return (
    <>
      <Head>
        <title>{`${title} - Collaborators`}</title>
      </Head>
      <Box as="main" $minHeight="100vh" $css="overflow-y: auto;">
        <Box
          $flex={1}
          $align="center"
          $justify="center"
          $gap="lg"
          $padding={{
            horizontal: isSmallMobile ? 'sm' : 'lg',
            vertical: 'lg',
          }}
        >
          <Title headingLevel="h2" $size={isSmallMobile ? '1.6rem' : '2rem'} />
          {(isLoading || isAuthLoading) && <Loading />}
          {(isError || (!pageId && !isLoading)) && (
            <Text $variation="secondary" $textAlign="center" $maxWidth="420px">
              {t(
                'This page can’t be joined from here: it is no longer public, or its link is incomplete.',
                { description: 'Join screen for a page that is not public' },
              )}
            </Text>
          )}
          {info && (
            <Box
              $align="center"
              $gap="md"
              $width="100%"
              $maxWidth="420px"
              $padding={isSmallMobile ? 'md' : 'lg'}
              data-testid="public-join-card"
              $css={css`
                border: 1px solid
                  var(--c--contextuals--border--surface--primary);
                border-radius: var(--c--globals--spacings--sm);
                background: var(--c--contextuals--background--surface--primary);
              `}
            >
              {picture && !pictureFailed ? (
                <Box
                  as="img"
                  src={picture}
                  alt=""
                  data-testid="join-page-picture"
                  onError={() => setPictureFailed(true)}
                  $width="100%"
                  $css={css`
                    display: block;
                    height: auto;
                    max-height: 240px;
                    object-fit: contain;
                    border-radius: var(--c--globals--spacings--sm);
                  `}
                />
              ) : (
                <Box
                  $width="96px"
                  $height="96px"
                  $align="center"
                  $justify="center"
                  $css={css`
                    overflow: hidden;
                    border-radius: var(--c--globals--spacings--sm);
                    background: var(
                      --c--contextuals--background--semantic--brand--tertiary
                    );
                  `}
                >
                  {info.has_logo && !logoFailed ? (
                    <img
                      src={pageLogoUrl(info.id)}
                      alt=""
                      width={96}
                      height={96}
                      style={{ objectFit: 'contain' }}
                      onError={() => setLogoFailed(true)}
                    />
                  ) : (
                    <Icon
                      iconName={
                        info.kind === 'space' ? 'folder' : 'description'
                      }
                      $size="48px"
                      $theme="brand"
                    />
                  )}
                </Box>
              )}
              <Box $align="center" $gap="2xs">
                <Text $size="sm" $variation="secondary" $textAlign="center">
                  {t('Become a member of', {
                    description: 'Above the name of the page to join',
                  })}
                </Text>
                <Text
                  as="h1"
                  $size="h4"
                  $weight="700"
                  $margin="none"
                  $textAlign="center"
                >
                  {pageTitle}
                </Text>
              </Box>

              {!authenticated ? (
                <Box $gap="xs" $width="100%">
                  <Text $size="sm" $weight="600" $textAlign="center">
                    {t('Sign up or sign in to access this page’s content.', {
                      description: 'Join screen, signed out',
                    })}
                  </Text>
                  <Text $size="sm" $variation="secondary" $textAlign="center">
                    {t(
                      'When you sign up, the page’s managers are asked to let you join, and you’ll be informed by email once your request is accepted.',
                      {
                        description:
                          'Join screen, signed out, how joining works',
                      },
                    )}
                  </Text>
                  {providers.map((provider) => (
                    <Button
                      key={provider}
                      fullWidth
                      variant="secondary"
                      icon={<ProviderLogo provider={provider} />}
                      onClick={() => signInWith(provider)}
                      data-testid={`join-page-${provider}`}
                    >
                      {t('Continue with {{provider}}', {
                        description:
                          'Button signing in with an identity provider',
                        provider: PROVIDER_NAMES[provider] ?? provider,
                      })}
                    </Button>
                  ))}
                  {withPassword && (
                    <Button
                      fullWidth
                      variant="tertiary"
                      onClick={() => signInWith()}
                    >
                      {t('Use a test account', {
                        description:
                          'Button signing in with a development account and password',
                      })}
                    </Button>
                  )}
                  <Text $size="xs" $variation="secondary" $textAlign="center">
                    {t(
                      'No password to remember: an account you already have signs you in. The first time, it creates your Collaborators account.',
                      { description: 'Explanation under the sign-in buttons' },
                    )}
                  </Text>
                </Box>
              ) : (
                <Box $gap="xs" $width="100%" $align="center">
                  {status === 'member' && (
                    <StyledLink
                      href={`/${info.kind}/${info.id}/`}
                      $css="width: 100%;"
                    >
                      <Button fullWidth>
                        {t('You are a member: open the page', {
                          description: 'Join screen, already a member',
                        })}
                      </Button>
                    </StyledLink>
                  )}
                  {status === 'pending' && (
                    <Text $textAlign="center" data-testid="public-join-pending">
                      {t(
                        'Your request was sent. The page’s managers will review it; you will receive an email once they accept.',
                        { description: 'Join screen, request sent' },
                      )}
                    </Text>
                  )}
                  {status === null && (
                    <Button
                      fullWidth
                      disabled={askToJoin.isPending}
                      onClick={() => askToJoin.mutate(pageId)}
                    >
                      {t('Ask to join', {
                        description:
                          'Button asking the managers of a public page to join it',
                      })}
                    </Button>
                  )}
                  {askToJoin.isError && (
                    <Text $size="sm" $theme="danger" $textAlign="center">
                      {t('The request could not be sent.', {
                        description: 'Join screen, asking failed',
                      })}
                    </Text>
                  )}
                  <Text $size="xs" $variation="secondary" $textAlign="center">
                    <Trans
                      i18nKey="Signed in as <strong>{{email}}</strong>."
                      values={{ email: user?.email ?? '' }}
                      tOptions={{
                        description: 'Who asks, on the join screen',
                      }}
                      components={{ strong: <strong /> }}
                    />{' '}
                    <Box
                      as="button"
                      type="button"
                      onClick={() => gotoLogout()}
                      $display="inline"
                      $css={css`
                        border: none;
                        background: none;
                        padding: 0;
                        color: var(
                          --c--contextuals--content--semantic--brand--primary
                        );
                        text-decoration: underline;
                        cursor: pointer;
                        font: inherit;
                      `}
                    >
                      {t('Not you?', {
                        description: 'Link signing out on the join screen',
                      })}
                    </Box>
                  </Text>
                </Box>
              )}
            </Box>
          )}
        </Box>
        <Footer />
      </Box>
    </>
  );
};

export default Page;
