import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type * as Y from 'yjs';

import { APIError, errorCauses, fetchAPI } from '@/api';
import { Loading, Text } from '@/components';
import { KEY_DOC } from '@/docs/doc-management/api/useDoc';
import { type Doc } from '@/docs/doc-management/types';
import { base64ToYDoc } from '@/docs/doc-management/utils';

import { BlockNoteReader } from '../BlockNoteEditor';

import { pageText } from './pageText';
import { useKeepReadingPlace } from './useKeepReadingPlace';
import { useVisibleContentStore } from './useVisibleContentStore';
import type { Audience } from './visibility';

export const KEY_VISIBLE_CONTENT = 'visible-content';

// how often the copy read instead of the live page is read again
const REFRESH_INTERVAL_MS = 30_000;

interface VisibleContent {
  id: string;
  audience: Audience;
  content: string;
  updated_at: string;
}

const getVisibleContent = async (
  docId: string,
  audience?: Audience,
): Promise<VisibleContent> => {
  const query = audience ? `?audience=${audience}` : '';
  const response = await fetchAPI(
    `documents/${docId}/visible-content/${query}`,
  );
  if (!response.ok) {
    throw new APIError('Failed to get the page', await errorCauses(response));
  }
  return response.json() as Promise<VisibleContent>;
};

interface VisibleContentReaderProps {
  doc: Doc;
  /** Signed in: preview the page as this audience sees it. */
  audience?: Audience;
}

/**
 * Collaborators: a page as one audience sees it, read from the copy the
 * backend makes without the blocks that audience may not see, and read again
 * every so often. People who are not signed in read pages this way (they are
 * not given the live document); signed-in people see it in a preview.
 */
export const VisibleContentReader = ({
  doc,
  audience,
}: VisibleContentReaderProps) => {
  const { t } = useTranslation();
  const setContent = useVisibleContentStore((state) => state.setContent);
  const queryClient = useQueryClient();
  const { data, error, isError } = useQuery<VisibleContent, APIError>({
    queryKey: [KEY_VISIBLE_CONTENT, doc.id, audience ?? 'mine'],
    queryFn: () => getVisibleContent(doc.id, audience),
    refetchInterval: REFRESH_INTERVAL_MS,
    retry: (failureCount, error) =>
      ![401, 403, 404].includes(error.status ?? 0) && failureCount < 2,
  });

  // a new document only when the content changed, so the reader is not
  // rebuilt for nothing every time it is read again
  const content = data?.content;
  const readDoc = useMemo(
    () => (content !== undefined ? base64ToYDoc(content) : undefined),
    [content],
  );
  // nor when only its encoding changed: what the page shows is compared, its
  // blocks, its Loop tables and its settings
  const shown = useRef<{ ydoc: Y.Doc; text: string } | undefined>(undefined);
  const text = useMemo(
    () => (readDoc ? pageText(readDoc) : undefined),
    [readDoc],
  );
  if (readDoc && text !== undefined && shown.current?.text !== text) {
    shown.current = { ydoc: readDoc, text };
  }
  const ydoc = shown.current?.ydoc;
  useKeepReadingPlace(ydoc);

  // access withdrawn while reading (the page made private, say): stop showing
  // what was read before, and ask again what this reader may do with it
  const isDenied = [401, 403, 404].includes(error?.status ?? 0);

  useEffect(() => {
    // the preview is not the page: what reads the page keeps the live one
    if (audience || !ydoc || isDenied) {
      return;
    }
    setContent(doc.id, ydoc);
    return () => setContent(undefined, undefined);
  }, [audience, doc.id, isDenied, setContent, ydoc]);

  useEffect(() => {
    if (isDenied) {
      void queryClient.invalidateQueries({
        queryKey: [KEY_DOC, { id: doc.id }],
      });
    }
  }, [doc.id, isDenied, queryClient]);

  if (isDenied || (isError && !ydoc)) {
    return (
      <Text $variation="secondary" $padding={{ horizontal: 'base' }}>
        {t('This page cannot be shown.', {
          description: 'A page whose content failed to load',
        })}
      </Text>
    );
  }

  if (!ydoc) {
    return <Loading />;
  }

  return (
    <BlockNoteReader
      // rebuilt only when the content changed: the backend makes the same
      // copy, byte for byte, from the same page
      key={`${audience ?? 'mine'}-${ydoc.guid}`}
      initialContent={ydoc.getXmlFragment('document-store')}
      docId={doc.id}
      // the editor of the page while shown: downloading or presenting the
      // page gives what is previewed
      isMainEditor
    />
  );
};
