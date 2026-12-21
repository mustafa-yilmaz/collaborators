import { BlockNoteEditor } from '@blocknote/core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import fetchMock from 'fetch-mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { AppWrapper } from '@/tests/utils';

import type { DocsBlockNoteEditor } from '../../../types';
import { BlockMarquee, blocksInRect } from '../BlockMarquee';
import { readVisibilities } from '../visibility';

const API = 'http://test.jest/api/v1.0';

describe('blocksInRect', () => {
  const blocks = [
    { id: 'a', rect: { left: 100, right: 500, top: 0, bottom: 20 } },
    { id: 'b', rect: { left: 100, right: 500, top: 30, bottom: 50 } },
    { id: 'hidden', rect: { left: 0, right: 0, top: 0, bottom: 0 } },
    { id: 'c', rect: { left: 100, right: 500, top: 60, bottom: 80 } },
  ];

  it('gives the blocks the rectangle touches', () => {
    expect(
      blocksInRect(blocks, { left: 50, right: 120, top: 10, bottom: 40 }),
    ).toEqual(['a', 'b']);
  });

  it('leaves out blocks not shown, and blocks beside the rectangle', () => {
    expect(
      blocksInRect(blocks, { left: 0, right: 90, top: 0, bottom: 100 }),
    ).toEqual([]);
  });
});

describe('the rectangle selecting blocks', () => {
  const editors: BlockNoteEditor[] = [];

  beforeEach(() => {
    fetchMock.hardReset();
    fetchMock.mockGlobal();
    fetchMock.get(`${API}/config/`, {});
  });

  afterEach(() => {
    editors.splice(0).forEach((editor) => editor.unmount());
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('sets the visibility of the blocks it touches at once', () => {
    const page = document.createElement('div');
    const mount = document.createElement('div');
    page.appendChild(mount);
    document.body.appendChild(page);
    const editor = BlockNoteEditor.create({
      initialContent: [
        { id: 'a', type: 'paragraph', content: 'First' },
        { id: 'b', type: 'paragraph', content: 'Second' },
        { id: 'c', type: 'paragraph', content: 'Third' },
      ],
    });
    editor.mount(mount);
    editors.push(editor);
    // the blocks one under the other, 20px high
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const id = this.parentElement?.getAttribute('data-id');
        const index = ['a', 'b', 'c'].indexOf(id ?? '');
        const top = index * 30;
        return (
          index < 0
            ? { left: 0, right: 0, top: 0, bottom: 0 }
            : { left: 100, right: 500, top, bottom: top + 20 }
        ) as DOMRect;
      },
    );
    const ydoc = new Y.Doc();
    render(
      <BlockMarquee
        editor={editor as unknown as DocsBlockNoteEditor}
        ydoc={ydoc}
        container={page}
      />,
      { wrapper: AppWrapper },
    );

    act(() => {
      fireEvent.mouseDown(page, { button: 0, clientX: 20, clientY: 5 });
      fireEvent.mouseMove(window, { clientX: 150, clientY: 40 });
    });
    expect(screen.getByTestId('block-marquee')).toBeInTheDocument();
    act(() => {
      fireEvent.mouseUp(window, { clientX: 150, clientY: 40 });
    });

    expect(screen.getByText('2 blocks:')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Signed-in only'));

    expect(readVisibilities(ydoc)).toEqual({
      a: 'signed-in',
      b: 'signed-in',
    });
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
  });

  it('leaves presses on text to the editor', () => {
    const page = document.createElement('div');
    document.body.appendChild(page);
    const text = document.createElement('div');
    text.className = 'bn-block-content';
    page.appendChild(text);
    const editor = BlockNoteEditor.create();
    editor.mount(document.createElement('div'));
    editors.push(editor);
    render(
      <BlockMarquee
        editor={editor as unknown as DocsBlockNoteEditor}
        ydoc={new Y.Doc()}
        container={page}
      />,
      { wrapper: AppWrapper },
    );

    const pressed = fireEvent.mouseDown(text, { button: 0 });
    fireEvent.mouseMove(window, { clientX: 150, clientY: 40 });

    expect(pressed).toBe(true);
    expect(screen.queryByTestId('block-marquee')).not.toBeInTheDocument();
  });
});
