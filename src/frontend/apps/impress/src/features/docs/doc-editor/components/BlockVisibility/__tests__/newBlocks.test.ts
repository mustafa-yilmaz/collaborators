import { BlockNoteEditor } from '@blocknote/core';
import { TextSelection } from '@tiptap/pm/state';
import { afterEach, describe, expect, it } from 'vitest';

import { touchesHiddenBlocks, visibilitiesOfNewBlocks } from '../newBlocks';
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

  it('keeps the visibility of all the text split at the start', () => {
    const editor = makeEditor();
    const chosen = chosenAfter(editor, () => {
      editor.setTextCursorPosition('shared', 'start');
      pressEnter(editor);
    });
    // no block already there changes visibility, so undo gives it back
    expect(chosen.shared).toBeUndefined();
    expect(Object.values(chosen).every((value) => value !== 'public')).toBe(
      true,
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

describe('touchesHiddenBlocks', () => {
  const guard = (editor: BlockNoteEditor, hidden: string[]) =>
    editor.onBeforeChange(
      ({ tr }) => !touchesHiddenBlocks(tr, new Set(hidden)),
    );

  const makeThreeBlocks = () => {
    const editor = makeEditor();
    editor.replaceBlocks(editor.document, [
      { id: 'a', type: 'paragraph', content: 'First' },
      { id: 'hidden', type: 'paragraph', content: 'Not in this view' },
      { id: 'b', type: 'paragraph', content: 'Last' },
    ]);
    return editor;
  };

  it('keeps a selection across a hidden block from deleting it', () => {
    const editor = makeThreeBlocks();
    const unsubscribe = guard(editor, ['hidden']);
    editor.setSelection('a', 'b');
    editor.prosemirrorView.dispatch(
      editor.prosemirrorView.state.tr.deleteSelection(),
    );
    unsubscribe();
    expect(editor.document.map((block) => block.id)).toEqual([
      'a',
      'hidden',
      'b',
    ]);
  });

  it('lets the blocks of the view be edited', () => {
    const editor = makeThreeBlocks();
    const unsubscribe = guard(editor, ['hidden']);
    editor.removeBlocks(['b']);
    editor.updateBlock('a', { content: 'Changed' });
    unsubscribe();
    expect(editor.document.map((block) => block.id)).toEqual(['a', 'hidden']);
  });

  it('keeps a removed block from taking hidden ones it holds', () => {
    const editor = makeEditor();
    editor.replaceBlocks(editor.document, [
      {
        id: 'parent',
        type: 'paragraph',
        content: 'Shown',
        children: [{ id: 'hidden', type: 'paragraph', content: 'Hidden' }],
      },
    ]);
    const unsubscribe = guard(editor, ['hidden']);
    editor.removeBlocks(['parent']);
    unsubscribe();
    expect(editor.document[0].id).toBe('parent');
  });
});
