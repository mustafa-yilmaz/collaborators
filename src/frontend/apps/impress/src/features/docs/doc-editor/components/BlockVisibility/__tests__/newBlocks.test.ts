import { BlockNoteEditor } from '@blocknote/core';
import { TextSelection } from '@tiptap/pm/state';
import { afterEach, describe, expect, it } from 'vitest';

import { visibilitiesOfNewBlocks } from '../newBlocks';
import type { BlockVisibility } from '../visibility';

const editors: BlockNoteEditor[] = [];

const makeEditor = () => {
  const editor = BlockNoteEditor.create({
    initialContent: [
      { id: 'shared', type: 'paragraph', content: 'Hello world' },
      { id: 'public-one', type: 'paragraph', content: 'Only public' },
    ],
  });
  const element = document.createElement('div');
  document.body.appendChild(element);
  editor.mount(element);
  editors.push(editor);
  return editor;
};

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.unmount());
  document.body.innerHTML = '';
});

const pressEnter = (editor: BlockNoteEditor) => {
  const view = editor.prosemirrorView;
  const event = new KeyboardEvent('keydown', { key: 'Enter' });
  view.someProp('handleKeyDown', (handle) => handle(view, event));
};

/** What the change made in the editor gives the new blocks, in public view. */
const chosenAfter = (
  editor: BlockNoteEditor,
  change: () => void,
  visibilities: Record<string, BlockVisibility> = {
    'public-one': 'public',
  },
) => {
  let chosen: Record<string, BlockVisibility> = {};
  // eslint-disable-next-line jest/unbound-method -- given by the callback, not a method
  const unsubscribe = editor.onChange((_editor, { getChanges }) => {
    chosen = {
      ...chosen,
      ...visibilitiesOfNewBlocks(
        getChanges(),
        'public',
        (blockId) => visibilities[blockId] ?? 'everyone',
      ),
    };
  });
  change();
  unsubscribe?.();
  return chosen;
};

describe('visibilitiesOfNewBlocks', () => {
  it('gives a block added after another to the view', () => {
    const editor = makeEditor();
    const chosen = chosenAfter(editor, () => {
      editor.setTextCursorPosition('shared', 'end');
      pressEnter(editor);
    });
    const added = editor.document[1];
    expect(added.id).not.toBe('shared');
    expect(chosen).toEqual({ [added.id]: 'public' });
  });

  it('gives inserted blocks to the view, not what they hold', () => {
    const editor = makeEditor();
    const chosen = chosenAfter(editor, () => {
      editor.insertBlocks(
        [
          {
            id: 'list',
            type: 'bulletListItem',
            content: 'A',
            children: [{ id: 'child', type: 'paragraph', content: 'B' }],
          },
        ],
        'shared',
        'after',
      );
    });
    expect(chosen).toEqual({ list: 'public' });
  });

  it('keeps the visibility of text split from a block', () => {
    const editor = makeEditor();
    const chosen = chosenAfter(editor, () => {
      editor.setTextCursorPosition('shared', 'start');
      const view = editor.prosemirrorView;
      // after "Hello"
      const position = view.state.doc.resolve(view.state.selection.from + 5);
      view.dispatch(view.state.tr.setSelection(TextSelection.near(position)));
      pressEnter(editor);
    });
    const [first, second] = editor.document;
    expect(first.id).toBe('shared');
    expect(chosen).toEqual({ [second.id]: 'everyone' });
  });

  it('gives the view the empty block left by a split at the start', () => {
    const editor = makeEditor();
    const chosen = chosenAfter(editor, () => {
      editor.setTextCursorPosition('shared', 'start');
      pressEnter(editor);
    });
    const [first, second] = editor.document;
    const texts = [first, second].map((block) =>
      (block.content as { text: string }[]).map((item) => item.text).join(''),
    );
    // whichever block holds the text keeps its visibility
    const withText = texts[0] ? first : second;
    const empty = texts[0] ? second : first;
    expect(withText.id === 'shared' || chosen[withText.id] === 'everyone').toBe(
      true,
    );
    expect(empty.id === 'shared' ? chosen.shared : chosen[empty.id]).toBe(
      'public',
    );
  });

  it('leaves undone and others’ changes alone', () => {
    expect(
      visibilitiesOfNewBlocks(
        [
          { type: 'insert', block: { id: 'a' }, source: { type: 'undo' } },
          {
            type: 'insert',
            block: { id: 'b' },
            source: { type: 'yjs-remote' },
          },
        ],
        'signed-in',
        () => 'everyone',
      ),
    ).toEqual({});
  });

  it('gives pasted blocks to the view', () => {
    expect(
      visibilitiesOfNewBlocks(
        [
          {
            type: 'insert',
            block: { id: 'a', content: [{ text: 'x' }] },
            source: { type: 'paste' },
          },
        ],
        'signed-in',
        () => 'everyone',
      ),
    ).toEqual({ a: 'signed-in' });
  });
});
