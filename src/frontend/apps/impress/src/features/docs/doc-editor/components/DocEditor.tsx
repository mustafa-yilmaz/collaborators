import clsx from 'clsx';
import { PropsWithChildren, useEffect, useState } from 'react';
import { css } from 'styled-components';

import { Box, SCREEN_MAX_WIDTH } from '@/components';
import { DocHeader } from '@/docs/doc-header/';
import {
  Doc,
  LinkReach,
  getDocLinkReach,
  useIsDocEditable,
  useProviderStore,
} from '@/docs/doc-management';
import { useAuth } from '@/features/auth/';
import { SkeletonEditorCore, useSkeletonStore } from '@/features/skeletons';
import { useSkeletonFadeOut } from '@/features/skeletons/hooks/useFadeOut';
import { SpaceContents } from '@/features/workspaces/components/SpaceContents';
import { useAnalytics } from '@/libs';
import { useResponsiveStore } from '@/stores';

import { useCollaboration } from '../hook/useCollaboration';
import { useOpenAtCoverImage } from '../hook/useOpenAtCoverImage';

import { BlockNoteEditor, BlockNoteReader } from './BlockNoteEditor';
import {
  BlockVisibilityStyle,
  EditingViewDefault,
  VisibilityPreviewBanner,
  VisibleContentReader,
  useEditingAudience,
  usePreviewAudience,
} from './BlockVisibility';

const DOCS_EDITOR_CLASS = '--docs--doc-editor';

interface DocEditorContainerProps {
  docHeader: React.ReactNode;
  isDeletedDoc: boolean;
  readOnly: boolean;
}

export const DocEditorContainer = ({
  children,
  docHeader,
  isDeletedDoc,
  readOnly,
}: PropsWithChildren<DocEditorContainerProps>) => {
  const { isDesktop } = useResponsiveStore();

  return (
    <>
      <Box
        $maxWidth={SCREEN_MAX_WIDTH}
        $width="100%"
        $flex="1"
        className={DOCS_EDITOR_CLASS}
        $margin={{ horizontal: 'auto' }}
      >
        <Box
          $padding={{ horizontal: isDesktop ? '54px' : 'base' }}
          className="--docs--doc-editor-header"
        >
          {docHeader}
        </Box>

        <Box
          $direction="row"
          $width="100%"
          $css="flex: 1;"
          $position="relative"
          className="--docs--doc-editor-content"
        >
          <Box $css="flex:1;" $position="relative" $width="100%">
            <Box
              $padding={{ top: 'md', bottom: '2rem' }}
              $background="var(--c--contextuals--background--surface--primary)"
              className={clsx('--docs--editor-container', {
                '--docs--doc-readonly': readOnly,
                '--docs--doc-deleted': isDeletedDoc,
              })}
              $height="100%"
            >
              {children}
            </Box>
          </Box>
        </Box>
      </Box>
    </>
  );
};

interface DocEditorProps {
  doc: Doc;
}

export const DocEditor = ({ doc }: DocEditorProps) => {
  const isDeletedDoc = !!doc.deleted_at;
  // Collaborators: editable only in editing view (a page opens in reading view)
  const readOnly = !useIsDocEditable(doc);
  // the collaboration providers are built from this too: a reader publishes no
  // presence, on either transport
  // Collaborators: who is not signed in reads a copy of the page instead of
  // its live document (see BlockVisibility), and opens no connection
  useCollaboration(isLiveContent(doc) ? doc.id : '', readOnly);
  const { trackEvent } = useAnalytics();
  const [hasTracked, setHasTracked] = useState(false);
  const { authenticated } = useAuth();
  const isPublicDoc = getDocLinkReach(doc) === LinkReach.PUBLIC;
  const { setIsSkeletonVisible } = useSkeletonStore();
  const { isDesktop } = useResponsiveStore();

  useEffect(() => {
    setIsSkeletonVisible(false);
  }, [setIsSkeletonVisible, doc.id]);

  // Collaborators: the public link opens at the page's cover image
  useOpenAtCoverImage(
    doc.id,
    readOnly && !authenticated && isPublicDoc && !isDeletedDoc,
  );

  /**
   * Track doc view event only once per doc change
   */
  useEffect(() => {
    setHasTracked(false);
  }, [doc.id]);

  /**
   * Track doc view event
   */
  useEffect(() => {
    if (hasTracked) {
      return;
    }

    setHasTracked(true);

    trackEvent({
      eventName: 'doc',
      isPublic: isPublicDoc,
      authenticated,
    });
  }, [authenticated, hasTracked, isPublicDoc, trackEvent]);

  return (
    <DocEditorContainer
      docHeader={<DocHeader doc={doc} />}
      isDeletedDoc={isDeletedDoc}
      readOnly={readOnly}
    >
      <DocCoreEditor doc={doc} readOnly={readOnly} />
      {/* Collaborators: a space opens as a folder of its pages, below its
          own text */}
      {doc.kind === 'space' && (
        <Box $padding={{ horizontal: isDesktop ? '54px' : 'base', top: 'md' }}>
          <SpaceContents space={doc} />
        </Box>
      )}
    </DocEditorContainer>
  );
};

interface DocCoreEditorProps {
  doc: Doc;
  readOnly: boolean;
}

/** Collaborators: whether this page is read from its live document. */
export const isLiveContent = (doc: Doc) => doc.abilities.content_live !== false;

export const DocCoreEditor = ({ doc, readOnly }: DocCoreEditorProps) => {
  const { provider, isReady } = useProviderStore();
  const isProviderReady = isReady && provider;
  const showContent = !!(isProviderReady && provider?.roomname === doc.id);
  const { skeletonVisible, isFadingOut } = useSkeletonFadeOut(showContent);
  const previewAudience = usePreviewAudience(doc.id);
  const editingAudience = useEditingAudience(doc.id);

  // Collaborators: the page as one audience sees it
  if (previewAudience) {
    return (
      <>
        <VisibilityPreviewBanner audience={previewAudience} />
        <VisibleContentReader doc={doc} audience={previewAudience} />
      </>
    );
  }

  // Collaborators: no live document, a copy without what is not for them
  if (!isLiveContent(doc)) {
    return <VisibleContentReader doc={doc} />;
  }

  if (skeletonVisible || !isProviderReady || provider?.roomname !== doc.id) {
    return (
      <SkeletonEditorCore
        isFadingOut={isFadingOut}
        $css={css`
          padding-top: 0px;
        `}
      />
    );
  }

  if (readOnly) {
    return (
      <>
        <BlockVisibilityStyle ydoc={provider.doc} isEditing={false} />
        <BlockNoteReader
          initialContent={provider.doc.getXmlFragment('document-store')}
          docId={doc.id}
        />
      </>
    );
  }

  return (
    <>
      <EditingViewDefault doc={doc} ydoc={provider.doc} />
      <BlockVisibilityStyle
        ydoc={provider.doc}
        isEditing
        editingAudience={editingAudience}
      />
      <BlockNoteEditor doc={doc} provider={provider} />
    </>
  );
};
