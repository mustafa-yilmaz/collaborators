import isEqual from 'lodash/isEqual';
import { create } from 'zustand';

import { DocsBlockNoteEditor, HeadingBlock } from '../types';

const recursiveTextContent = (content: HeadingBlock['content']): string => {
  if (!content) {
    return '';
  }

  return content.reduce((acc, content) => {
    if (content.type === 'text') {
      return acc + content.text;
    } else if (content.type === 'link') {
      return acc + recursiveTextContent(content.content);
    }

    return acc;
  }, '');
};

export interface UseHeadingStore {
  headings: HeadingBlock[];
  // Collaborators: every heading, and the blocks hidden from this reader (see
  // BlockVisibility), which `headings` leaves out
  allHeadings: HeadingBlock[];
  hiddenBlockIds: string[];
  setHeadings: (editor: DocsBlockNoteEditor) => void;
  setHiddenBlockIds: (blockIds: string[]) => void;
  resetHeadings: () => void;
}

const visibleHeadings = (headings: HeadingBlock[], hiddenBlockIds: string[]) =>
  hiddenBlockIds.length
    ? headings.filter((heading) => !hiddenBlockIds.includes(heading.id))
    : headings;

export const useHeadingStore = create<UseHeadingStore>((set, get) => ({
  headings: [],
  allHeadings: [],
  hiddenBlockIds: [],
  setHeadings: (editor) => {
    // Check if editor and its view are mounted before accessing document
    if (!editor?.document) {
      return;
    }

    const headingBlocks = editor?.document
      .filter(
        (block) =>
          block.type === 'heading' &&
          block.props.level >= 1 &&
          block.props.level <= 3,
      )
      .map((block) => ({
        ...block,
        contentText: recursiveTextContent(
          block.content as unknown as HeadingBlock['content'],
        ),
      })) as unknown as HeadingBlock[];

    if (!isEqual(get().allHeadings, headingBlocks)) {
      set(() => ({
        allHeadings: headingBlocks,
        headings: visibleHeadings(headingBlocks, get().hiddenBlockIds),
      }));
    }
  },
  setHiddenBlockIds: (blockIds) => {
    if (isEqual(get().hiddenBlockIds, blockIds)) {
      return;
    }
    set(() => ({
      hiddenBlockIds: blockIds,
      headings: visibleHeadings(get().allHeadings, blockIds),
    }));
  },
  resetHeadings: () => set(() => ({ headings: [], allHeadings: [] })),
}));
