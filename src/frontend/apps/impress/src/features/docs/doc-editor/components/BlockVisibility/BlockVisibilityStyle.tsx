import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import * as Y from 'yjs';

import { useAuth } from '@/features/auth';

import { useHeadingStore } from '../../stores/useHeadingStore';

import {
  badgesCss,
  hiddenBlocksCss,
  otherAudience,
  useBlockVisibilities,
} from './visibility';

interface BlockVisibilityStyleProps {
  ydoc: Y.Doc;
  /** Editing: every block, the ones kept for one audience marked. */
  isEditing: boolean;
}

/**
 * Collaborators: in a page read live, the blocks kept for the other audience
 * are hidden; while editing, the blocks kept for one audience are marked.
 *
 * Hiding here is only for the blocks shown through the public link alone,
 * which are public anyway: the signed-in-only ones never reach people who are
 * not signed in (they read a copy without them, see VisibleContentReader).
 */
export const BlockVisibilityStyle = ({
  ydoc,
  isEditing,
}: BlockVisibilityStyleProps) => {
  const { t } = useTranslation();
  const { authenticated } = useAuth();
  const visibilities = useBlockVisibilities(ydoc);

  // the headings of hidden blocks leave the table of contents too
  const setHiddenBlockIds = useHeadingStore((state) => state.setHiddenBlockIds);
  useEffect(() => {
    if (isEditing) {
      setHiddenBlockIds([]);
      return;
    }
    const hidden = otherAudience(authenticated ? 'signed-in' : 'public');
    setHiddenBlockIds(
      Object.entries(visibilities)
        .filter(([, value]) => value === hidden)
        .map(([blockId]) => blockId)
        .sort(),
    );
    return () => setHiddenBlockIds([]);
  }, [authenticated, isEditing, setHiddenBlockIds, visibilities]);

  const css = useMemo(
    () =>
      isEditing
        ? badgesCss(visibilities, {
            public: t('Public link only', {
              description:
                'Badge of a block shown only to people opening the public link',
            }),
            'signed-in': t('Signed-in only', {
              description:
                'Badge of a block shown only to people who are signed in',
            }),
          })
        : hiddenBlocksCss(visibilities, authenticated ? 'signed-in' : 'public'),
    [authenticated, isEditing, t, visibilities],
  );

  if (!css) {
    return null;
  }

  return <style data-testid="block-visibility-style">{css}</style>;
};
