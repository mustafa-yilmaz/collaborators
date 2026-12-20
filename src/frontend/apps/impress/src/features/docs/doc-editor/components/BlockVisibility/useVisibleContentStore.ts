import * as Y from 'yjs';
import { create } from 'zustand';

import type { Audience } from './visibility';

/**
 * Collaborators: the copy of a page read instead of its live document (people
 * not signed in), so what reads the page's Y.Doc (its table of contents, the
 * right panel, Loop table exports) finds it there.
 */
interface VisibleContentState {
  docId?: string;
  ydoc?: Y.Doc;
  setContent: (docId?: string, ydoc?: Y.Doc) => void;
}

export const useVisibleContentStore = create<VisibleContentState>((set) => ({
  docId: undefined,
  ydoc: undefined,
  setContent: (docId, ydoc) => set({ docId, ydoc }),
}));

/** Collaborators: a page previewed as one audience sees it. */
interface VisibilityPreviewState {
  docId?: string;
  audience?: Audience;
  startPreview: (docId: string, audience: Audience) => void;
  stopPreview: () => void;
}

export const useVisibilityPreviewStore = create<VisibilityPreviewState>(
  (set) => ({
    docId: undefined,
    audience: undefined,
    startPreview: (docId, audience) => set({ docId, audience }),
    stopPreview: () => set({ docId: undefined, audience: undefined }),
  }),
);

/** The audience a page is previewed as, if it is. */
export const usePreviewAudience = (docId?: string) =>
  useVisibilityPreviewStore((state) =>
    docId && state.docId === docId ? state.audience : undefined,
  );
