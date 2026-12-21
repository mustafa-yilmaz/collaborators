import { BlockNoteEditor, nodeToBlock } from '@blocknote/core';
import { TextSelection } from '@tiptap/pm/state';
import { afterEach, describe, expect, it } from 'vitest';

import {
  APP_CHANGE,
  selectedNodesWithoutHidden,
  selectionHoldsHidden,
  touchesHiddenBlocks,
  visibilitiesOfNewBlocks,
  visibleRangesOfSelection,
} from '../newBlocks';
import type { BlockVisibility } from '../visibility';

// jsdom has no clipboard events, which pasting in ProseMirror makes
if (typeof globalThis.ClipboardEvent === 'undefined') {
  globalThis.ClipboardEvent = class extends Event {
    clipboardData = null;
  };
}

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

  it('gives inserted blocks to the view, with what they hold', () => {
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
    expect(chosen).toEqual({ list: 'public', child: 'public' });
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

  it('keeps the visibility of the text after a selection Enter replaced', () => {
    const editor = makeEditor();
    editor.updateBlock('shared', { content: 'Hello brave world' });
    const chosen = chosenAfter(editor, () => {
      editor.setTextCursorPosition('shared', 'start');
      const view = editor.prosemirrorView;
      const from = view.state.selection.from + 6;
      view.dispatch(
        view.state.tr.setSelection(
          TextSelection.create(view.state.doc, from, from + 6),
        ),
      );
      pressEnter(editor);
    });
    const texts = editor.document.map((block) =>
      (block.content as { text: string }[]).map((item) => item.text).join(''),
    );
    const holder = editor.document[texts.indexOf('world')];
    expect(holder.id).not.toBe('shared');
    expect(chosen[holder.id]).toBe('everyone');
  });

  it('gives the view what is pasted, even where it splits a block', () => {
    const editor = makeEditor();
    const chosen = chosenAfter(editor, () => {
      editor.setTextCursorPosition('shared', 'start');
      const view = editor.prosemirrorView;
      const position = view.state.doc.resolve(view.state.selection.from + 5);
      view.dispatch(view.state.tr.setSelection(TextSelection.near(position)));
      view.pasteHTML('<p>One</p><p>Two</p><p>Three</p>');
    });
    const texts = editor.document.map((block) =>
      (block.content as { text: string }[]).map((item) => item.text).join(''),
    );
    const holder =
      editor.document[texts.findIndex((text) => text.endsWith(' world'))];
    expect(holder.id).not.toBe('shared');
    // in doubt, for the view: pasted text is never shown to the other one
    expect(chosen[holder.id]).toBe('public');
    const pasted = editor.document.filter(
      (block) =>
        block.id !== 'shared' &&
        block.id !== holder.id &&
        block.id !== 'public-one',
    );
    pasted.forEach((block) => expect(chosen[block.id]).toBe('public'));
  });

  it('keeps the visibility of the text after a selection pasted over', () => {
    const editor = makeEditor();
    const chosen = chosenAfter(editor, () => {
      editor.setTextCursorPosition('shared', 'start');
      const view = editor.prosemirrorView;
      const from = view.state.selection.from + 5;
      // " brave" is not there: select " worl" in "Hello world" instead
      view.dispatch(
        view.state.tr.setSelection(
          TextSelection.create(view.state.doc, from, from + 5),
        ),
      );
      view.pasteHTML('<p>One</p><p>Two</p>');
    });
    const texts = editor.document.map((block) =>
      (block.content as { text: string }[]).map((item) => item.text).join(''),
    );
    const holder = editor.document[texts.indexOf('Twod')];
    expect(holder.id).not.toBe('shared');
    // "d" alone is too little to tell: the block is for the view
    expect(chosen[holder.id]).toBe('public');
  });

  it('gives the view a pasted text ending like the text pasted over', () => {
    const editor = makeEditor();
    editor.updateBlock('shared', { content: 'Hello brave world' });
    const chosen = chosenAfter(editor, () => {
      editor.setTextCursorPosition('shared', 'start');
      const view = editor.prosemirrorView;
      const from = view.state.selection.from + 5;
      view.dispatch(
        view.state.tr.setSelection(
          TextSelection.create(view.state.doc, from, from + 6),
        ),
      );
      view.pasteHTML('<p>One</p><p>Two</p>');
    });
    const texts = editor.document.map((block) =>
      (block.content as { text: string }[]).map((item) => item.text).join(''),
    );
    const holder = editor.document[texts.indexOf('Two world')];
    expect(holder.id).not.toBe('shared');
    expect(chosen[holder.id]).toBe('public');
  });

  it('keeps the visibility of a block replaced, as by Markdown', () => {
    const editor = makeEditor();
    const chosen = chosenAfter(editor, () => {
      editor.replaceBlocks(
        ['shared'],
        [{ id: 'heading', type: 'heading', content: 'Shared heading' }],
      );
    });
    expect(chosen).toEqual({ heading: 'everyone' });
  });

  it('keeps replaced blocks of several visibilities to the view', () => {
    const editor = makeEditor();
    const chosen = chosenAfter(editor, () => {
      editor.replaceBlocks(
        ['shared', 'public-one'],
        [
          { id: 'one', type: 'paragraph', content: 'Translated' },
          { id: 'two', type: 'paragraph', content: 'Also translated' },
        ],
      );
    });
    expect(chosen).toEqual({ one: 'public', two: 'public' });
  });

  it('keeps the visibility of a mention split from a block', () => {
    const mention = { type: 'mention', props: { userId: 'u1' } };
    expect(
      visibilitiesOfNewBlocks(
        [
          {
            type: 'update',
            block: { id: 'shared', content: [{ type: 'text', text: 'Hi ' }] },
            prevBlock: {
              id: 'shared',
              content: [{ type: 'text', text: 'Hi ' }, mention],
            },
            source: { type: 'local' },
          },
          {
            type: 'insert',
            block: { id: 'new', content: [mention] },
            source: { type: 'local' },
          },
        ],
        'public',
        () => 'everyone',
      ),
    ).toEqual({ new: 'everyone' });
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

  it('lets the app replace a hidden block (an upload once checked)', () => {
    const editor = makeThreeBlocks();
    const unsubscribe = guard(editor, ['hidden']);
    editor.transact((tr) => {
      tr.setMeta(APP_CHANGE, true);
      editor.updateBlock('hidden', { content: 'Checked' });
    });
    unsubscribe();
    expect(editor.document[1].content).toMatchObject([{ text: 'Checked' }]);
  });

  it('lets the app change a hidden block, unmarked', () => {
    const editor = makeThreeBlocks();
    const unsubscribe = guard(editor, ['hidden']);
    editor.setTextCursorPosition('a', 'end');
    editor.replaceBlocks(
      ['hidden'],
      [{ id: 'file', type: 'paragraph', content: 'A file' }],
    );
    unsubscribe();
    expect(editor.document.map((block) => block.id)).toEqual([
      'a',
      'file',
      'b',
    ]);
  });

  it.each([
    [[] as string[], ['a', 'b']],
    [['hidden'], ['a', 'hidden', 'b']],
  ])('lets Delete join a block unless it is hidden (%j)', (hidden, ids) => {
    const editor = makeThreeBlocks();
    const unsubscribe = guard(editor, hidden);
    editor.setTextCursorPosition('a', 'end');
    const view = editor.prosemirrorView;
    view.someProp('handleKeyDown', (handle) =>
      handle(view, new KeyboardEvent('keydown', { key: 'Delete' })),
    );
    unsubscribe();
    expect(editor.document.map((block) => block.id)).toEqual(ids);
  });

  it.each([
    [[] as string[], { bold: true }],
    [['hidden'], {}],
  ])('formats across a block unless it is hidden (%j)', (hidden, styles) => {
    const editor = makeThreeBlocks();
    const unsubscribe = guard(editor, hidden);
    editor.setSelection('a', 'b');
    editor.addStyles({ bold: true });
    unsubscribe();
    expect(editor.document[1].content).toEqual([
      { type: 'text', text: 'Not in this view', styles },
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

  it('finds hidden blocks in a selection', () => {
    const editor = makeThreeBlocks();
    editor.setSelection('a', 'b');
    expect(
      selectionHoldsHidden(editor.prosemirrorView.state, new Set(['hidden'])),
    ).toBe(true);
    editor.setSelection('hidden', 'b');
    expect(
      selectionHoldsHidden(editor.prosemirrorView.state, new Set(['a'])),
    ).toBe(false);
  });

  // "First" and "Last" selected from their middle: "rst" … "La"
  const selectMiddles = (editor: BlockNoteEditor) => {
    const view = editor.prosemirrorView;
    editor.setTextCursorPosition('a', 'start');
    const from = view.state.selection.from + 2;
    editor.setTextCursorPosition('b', 'start');
    const to = view.state.selection.from + 2;
    view.dispatch(
      view.state.tr.setSelection(
        TextSelection.create(view.state.doc, from, to),
      ),
    );
    return view;
  };

  it('copies only what is selected around hidden blocks', () => {
    const editor = makeThreeBlocks();
    const view = selectMiddles(editor);
    const nodes = selectedNodesWithoutHidden(view.state, new Set(['hidden']));
    expect(nodes.map((node) => node.textContent)).toEqual(['rst', 'La']);
    const blocks = nodes.map((node) =>
      nodeToBlock(node, view.state.doc),
    ) as Parameters<typeof editor.blocksToMarkdownLossy>[0];
    expect(editor.blocksToMarkdownLossy(blocks)).toBe('rst\n\nLa\n');
  });

  it('cuts only what is selected around hidden blocks', () => {
    const editor = makeThreeBlocks();
    const unsubscribe = guard(editor, ['hidden']);
    const view = selectMiddles(editor);
    const tr = view.state.tr;
    visibleRangesOfSelection(view.state, new Set(['hidden'])).forEach(
      ([from, to]) => tr.delete(from, to),
    );
    view.dispatch(tr);
    unsubscribe();
    const texts = editor.document.map((block) =>
      (block.content as { text: string }[]).map((item) => item.text).join(''),
    );
    expect(texts).toEqual(['Fi', 'Not in this view', 'st']);
    expect(editor.document[1].id).toBe('hidden');
  });
});
