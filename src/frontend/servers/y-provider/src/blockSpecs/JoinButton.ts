import { createBlockSpec } from '@blocknote/core';

// Collaborators: a button leading public-link readers to sign up and ask to
// join the page. Must stay in sync with the frontend's JoinButtonBlock
// propSchema (custom-blocks/join-button/JoinButtonBlock.tsx).
const joinButtonConfig = {
  type: 'joinButton' as const,
  propSchema: {
    label: { default: '' as string },
    alignment: {
      default: 'center' as const,
      values: ['left', 'center', 'right'] as const,
    },
  },
  content: 'none' as const,
};

// Outside the app (HTML and Markdown exports, the text of the page) it is
// nothing: it only means something on the page's public link.
const buildJoinButtonDom = () => {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-content-type', 'joinButton');
  return wrapper;
};

export const JoinButtonBlock = createBlockSpec(joinButtonConfig, {
  render: () => ({ dom: buildJoinButtonDom() }),
  toExternalHTML: () => ({ dom: buildJoinButtonDom() }),
});
