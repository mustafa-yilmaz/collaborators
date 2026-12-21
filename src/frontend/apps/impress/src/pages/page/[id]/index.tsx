import { TreeProvider } from '@gouvfr-lasuite/ui-components';
import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { validate as uuidValidate } from 'uuid';

import { Loading } from '@/components';
import { DEFAULT_QUERY_RETRY } from '@/core';
import { DocFloatingBar } from '@/docs/doc-header/components/DocFloatingBar';
import {
  Doc,
  DocPage403,
  KEY_DOC,
  useDoc,
  useDocStore,
  useDocViewMode,
  useDocViewModeStore,
  useTrans,
} from '@/docs/doc-management/';
import { KEY_AUTH, setAuthUrl, useAuth } from '@/features/auth';
import { PresenterRoot } from '@/features/docs/doc-presenter';
import { getDocChildren, subPageToTree } from '@/features/docs/doc-tree/';
import { useLeftPanelStore } from '@/features/left-panel/stores/useLeftPanelStore';
import { usePageAddress, usePublication } from '@/features/publishing/api';
import { DocEditorSkeleton, useSkeletonStore } from '@/features/skeletons';
import { MainLayout } from '@/layouts';
import { MAIN_LAYOUT_ID } from '@/layouts/conf';
import { NextPageWithLayout } from '@/types/next';

const DocEditor = dynamic(
  () =>
    import('@/docs/doc-editor/components/DocEditor').then((mod) => ({
      default: mod.DocEditor,
    })),
  {
    ssr: false,
    loading: () => <DocEditorSkeleton />,
  },
);

/**
 * Collaborators: a page's short address, /page/<address>/, leads to its own
 * address, /page/<id>/, keeping any ?query or #anchor
 */
const ShortAddressRedirect = ({ address }: { address: string }) => {
  const { replace, asPath } = useRouter();
  const { data, error } = usePageAddress(address);

  useEffect(() => {
    if (data) {
      const rest = asPath.replace(/^\/page\/[^/?#]+\/?/, '');
      void replace(`/page/${data.id}/${rest}`);
    } else if (error) {
      void replace(error.status === 502 ? '/offline' : '/404');
    }
  }, [data, error, asPath, replace]);

  return <Loading />;
};

export function DocLayout() {
  const {
    query: { id },
  } = useRouter();
  const isShortAddress = typeof id === 'string' && !uuidValidate(id);
  // Search engines index a page only when it was published allowing it
  const { data: publication } = usePublication(
    typeof id === 'string' && !isShortAddress ? id : '',
  );

  if (typeof id !== 'string') {
    return null;
  }

  if (isShortAddress) {
    return <ShortAddressRedirect address={id} />;
  }

  return (
    <>
      <Head>
        <meta
          name="robots"
          content={publication?.indexable ? 'index, follow' : 'noindex'}
          key="robots"
        />
      </Head>

      <TreeProvider
        initialNodeId={id}
        onLoadChildren={async (docId: string, page: number) => {
          const doc = await getDocChildren({ docId, page });
          return {
            children: subPageToTree(doc.results),
            pagination: {
              currentPage: page,
              hasMore: !!doc.next,
              totalCount: doc.count,
            },
          };
        }}
      >
        <MainLayout enableResizablePanel={true}>
          <DocFloatingBar />
          <DocPage id={id} />
        </MainLayout>
        <PresenterRoot />
      </TreeProvider>
    </>
  );
}

interface DocProps {
  id: string;
}

const DocPage = ({ id }: DocProps) => {
  const { isSkeletonVisible, setIsSkeletonVisible } = useSkeletonStore();
  // Collaborators: each page opens in reading view; while reading, the side
  // panel follows its own choice (hidden at first)
  const openDocView = useDocViewModeStore((state) => state.openDoc);
  const viewMode = useDocViewMode(id);
  const setReading = useLeftPanelStore((state) => state.setReading);
  useEffect(() => {
    openDocView(id);
  }, [id, openDocView]);
  useEffect(() => {
    setReading(viewMode === 'reading');
  }, [viewMode, setReading]);
  useEffect(() => () => setReading(false), [setReading]);
  const {
    data: docQuery,
    isError,
    isFetching,
    error,
  } = useDoc(
    { id },
    {
      staleTime: 30000, // 30 seconds - We keep the data fresh as it is a highly collaborative page
      queryKey: [KEY_DOC, { id }],
      retryDelay: 1000,
      retry: (failureCount, error) => {
        if (error.status == 403 || error.status == 401 || error.status == 404) {
          return false;
        } else {
          return failureCount < DEFAULT_QUERY_RETRY;
        }
      },
    },
  );

  const [doc, setDoc] = useState<Doc>();
  const { setCurrentDoc } = useDocStore();
  const queryClient = useQueryClient();
  const { replace, asPath, pathname } = useRouter();
  const { t } = useTranslation();
  const { authenticated } = useAuth();
  const { untitledDocument } = useTrans();

  /**
   * Show skeleton when loading a document
   */
  useEffect(() => {
    if (!doc && !isError && !isSkeletonVisible) {
      setIsSkeletonVisible(true);
    }

    if (isError) {
      setIsSkeletonVisible(false);
    }
  }, [doc, isError, isSkeletonVisible, setIsSkeletonVisible]);

  /**
   * Scroll to top when navigating to a new document
   * We use a timeout to ensure the scroll happens after the layout has updated.
   */
  useEffect(() => {
    let timeoutId: NodeJS.Timeout | undefined;
    const mainElement = document.getElementById(MAIN_LAYOUT_ID);
    if (mainElement) {
      timeoutId = setTimeout(() => {
        mainElement.scrollTop = 0;
      }, 150);
    }

    return () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [id]);

  useEffect(() => {
    if (!docQuery || isFetching) {
      return;
    }

    setDoc(docQuery);
    setCurrentDoc(docQuery);
  }, [docQuery, setCurrentDoc, isFetching]);

  /**
   * Collaborators: a space lives at /space/<id>/, a page at /page/<id>/;
   * reached by the other address (or an old /docs/ link), it moves to its
   * own, keeping any #anchor or ?query
   */
  useEffect(() => {
    if (!docQuery) {
      return;
    }
    const wanted = docQuery.kind === 'space' ? 'space' : 'page';
    if (!pathname.startsWith(`/${wanted}/`)) {
      void replace(asPath.replace(/^\/(page|space)\//, `/${wanted}/`));
    }
  }, [docQuery, pathname, asPath, replace]);

  /**
   * Reset state when unmounting the component to avoid
   * showing stale data when navigating to another document
   */
  useEffect(() => {
    return () => {
      setCurrentDoc(undefined);
      setIsSkeletonVisible(false);
    };
  }, [setCurrentDoc, setIsSkeletonVisible]);

  useEffect(() => {
    if (!isError || !error?.status || [403].includes(error.status)) {
      return;
    }

    if (error.status === 401) {
      if (authenticated) {
        queryClient.setQueryData([KEY_AUTH], null);
      }
      setAuthUrl();
      void replace('/401');
      return;
    }

    if (error.status === 404) {
      void replace('/404');
      return;
    }

    if (error.status === 502) {
      void replace('/offline');
      return;
    }

    const fromPath = encodeURIComponent(asPath);
    void replace(`/500?from=${fromPath}`);
  }, [isError, error?.status, replace, authenticated, queryClient, asPath]);

  if (isError && error?.status) {
    if (error.status === 403) {
      return <DocPage403 id={id} />;
    }

    return <Loading />;
  }

  if (!doc) {
    return <Loading />;
  }

  return (
    <>
      <Head>
        <title>
          {doc.title || untitledDocument} -{' '}
          {t('Docs', {
            description: 'Product name, shown in page titles and the logo',
          })}
        </title>
        <meta
          property="og:title"
          content={`${doc.title || untitledDocument} - ${t('Docs', { description: 'Product name, shown in page titles and the logo' })}`}
          key="title"
        />
      </Head>
      <DocEditor doc={doc} />
    </>
  );
};

const Page: NextPageWithLayout = () => {
  return null;
};

Page.getLayout = function getLayout() {
  return <DocLayout />;
};

export default Page;
