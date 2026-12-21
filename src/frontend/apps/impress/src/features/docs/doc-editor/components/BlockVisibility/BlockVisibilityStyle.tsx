import { useEffect, useMemo } from 'react';
import * as Y from 'yjs';

import { useAuth } from '@/features/auth';

import { useHeadingStore } from '../../stores/useHeadingStore';

import {
  Audience,
  hiddenBlocksCss,
  otherAudience,
  useBlockVisibilities,
} from './visibility';

interface BlockVisibilityStyleProps {
  ydoc: Y.Doc;
  /** Editing: every block, unmarked (the editing views tell them apart). */
  isEditing: boolean;
  /** Editing the view of one audience: only the blocks it sees. */
  editingAudience?: Audience;
}

/**
 * Collaborators: in a page read live, the blocks kept for the other audience
 * are hidden; while editing one audience's view, those it does not show.
 *
 * Hiding here is only for the blocks shown through the public link alone,
 * which are public anyway: the signed-in-only ones never reach people who are
 * not signed in (they read a copy without them, see VisibleContentReader).
 */
export const BlockVisibilityStyle = ({
  ydoc,
  isEditing,
  editingAudience,
}: BlockVisibilityStyleProps) => {
  const { authenticated } = useAuth();
  const visibilities = useBlockVisibilities(ydoc);

  // the headings of hidden blocks leave the table of contents too
  const setHiddenBlockIds = useHeadingStore((state) => state.setHiddenBlockIds);
  useEffect(() => {
    if (isEditing && !editingAudience) {
      setHiddenBlockIds([]);
      return;
    }
    const hidden = otherAudience(
      editingAudience ?? (authenticated ? 'signed-in' : 'public'),
    );
    setHiddenBlockIds(
      Object.entries(visibilities)
        .filter(([, value]) => value === hidden)
        .map(([blockId]) => blockId)
        .sort(),
    );
    return () => setHiddenBlockIds([]);
  }, [
    authenticated,
    editingAudience,
    isEditing,
    setHiddenBlockIds,
    visibilities,
  ]);

  const css = useMemo(
    () =>
      isEditing
        ? editingAudience
          ? hiddenBlocksCss(visibilities, editingAudience)
          : ''
        : hiddenBlocksCss(visibilities, authenticated ? 'signed-in' : 'public'),
    [authenticated, editingAudience, isEditing, visibilities],
  );

  if (!css) {
    return null;
  }

  return <style data-testid="block-visibility-style">{css}</style>;
};
