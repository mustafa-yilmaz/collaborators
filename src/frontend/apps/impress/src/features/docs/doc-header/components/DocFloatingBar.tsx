import { Box } from '@/components';
import { CardFloatingBar, FloatingBar } from '@/components/FloatingBar';
import { FindReplace } from '@/docs/doc-find-replace/components/FindReplace';
import { useFindReplaceStore } from '@/docs/doc-find-replace/stores/useFindReplaceStore';
import { DocToolBox } from '@/docs/doc-management/components/DocToolBox';
import { useDocStore } from '@/docs/doc-management/stores/useDocStore';
import { DocShareButton } from '@/docs/doc-share/components/DocShareButton';
import { PublicJoinButton } from '@/features/page-signups/PublicJoinButton';
import { RightPanelCollapseButton } from '@/features/right-panel/components/RightPanelCollapseButton';

import { DocLeftPanelCollapseButton } from './DocLeftPanelCollapseButton';
import { DocViewModeSwitch } from './DocViewModeSwitch';

export const DocFloatingBar = () => {
  const currentDoc = useDocStore((state) => state.currentDoc);
  const isDeletedDoc = !!currentDoc?.deleted_at;
  const isFindReplaceOpen = useFindReplaceStore((state) => state.isOpen);

  return (
    <FloatingBar>
      <DocLeftPanelCollapseButton />
      {isFindReplaceOpen ? (
        <FindReplace />
      ) : (
        <Box $direction="row" $align="center" $gap="2xs">
          {/* Collaborators: reading or editing, for those who may edit */}
          {!isDeletedDoc && currentDoc?.abilities.partial_update && (
            <DocViewModeSwitch doc={currentDoc} />
          )}
          {!isDeletedDoc && currentDoc && <DocShareButton doc={currentDoc} />}
          {/* Collaborators: signed out on a public page */}
          {currentDoc && <PublicJoinButton doc={currentDoc} />}
          <CardFloatingBar>
            <RightPanelCollapseButton />
            {!isDeletedDoc && currentDoc && (
              <DocToolBox doc={currentDoc} isCurrentDoc={true} />
            )}
          </CardFloatingBar>
        </Box>
      )}
    </FloatingBar>
  );
};
