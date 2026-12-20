import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import {
  BLOCK_VISIBILITY_KEY,
  badgesCss,
  getBlockVisibility,
  hiddenBlocksCss,
  readVisibilities,
  setBlockVisibility,
} from '../visibility';

const LABELS = { public: 'Public link only', 'signed-in': 'Signed-in only' };

describe('block visibility', () => {
  it('is everyone unless chosen, and kept in the page', () => {
    const ydoc = new Y.Doc();
    expect(getBlockVisibility(ydoc, 'a')).toBe('everyone');

    setBlockVisibility(ydoc, 'a', 'signed-in');
    setBlockVisibility(ydoc, 'b', 'public');
    expect(readVisibilities(ydoc)).toEqual({ a: 'signed-in', b: 'public' });
    expect(ydoc.getMap(BLOCK_VISIBILITY_KEY).get('a')).toBe('signed-in');

    setBlockVisibility(ydoc, 'a', 'everyone');
    expect(getBlockVisibility(ydoc, 'a')).toBe('everyone');
    expect(ydoc.getMap(BLOCK_VISIBILITY_KEY).has('a')).toBe(false);
  });

  it('ignores values it does not know', () => {
    const ydoc = new Y.Doc();
    ydoc.getMap(BLOCK_VISIBILITY_KEY).set('a', 'nobody');
    expect(readVisibilities(ydoc)).toEqual({});
    expect(getBlockVisibility(ydoc, 'a')).toBe('everyone');
  });

  it('hides from each audience the blocks kept for the other one', () => {
    const visibilities = { a: 'signed-in', b: 'public' } as const;

    const signedIn = hiddenBlocksCss(visibilities, 'signed-in');
    expect(signedIn).toContain('.bn-block-outer[data-id="b"]');
    expect(signedIn).not.toContain('"a"');
    expect(signedIn).toContain('display: none');

    const visitors = hiddenBlocksCss(visibilities, 'public');
    expect(visitors).toContain('.bn-block-outer[data-id="a"]');
    expect(visitors).not.toContain('"b"');

    expect(hiddenBlocksCss({}, 'public')).toBe('');
  });

  it('marks the blocks kept for one audience while editing', () => {
    const css = badgesCss({ a: 'signed-in', b: 'public' }, LABELS);
    expect(css).toContain('.bn-block[data-id="a"]::after');
    expect(css).toContain('"Signed-in only"');
    expect(css).toContain('"Public link only"');
    expect(badgesCss({}, LABELS)).toBe('');
  });

  it('leaves out ids that are not block ids', () => {
    const css = hiddenBlocksCss({ 'a"] {} body {': 'public' }, 'signed-in');
    expect(css).toBe('');
  });
});

describe('headings of hidden blocks', () => {
  it('leave the table of contents, and come back', async () => {
    const { useHeadingStore } = await import('../../../stores/useHeadingStore');
    const heading = (id: string) =>
      ({
        id,
        type: 'heading',
        props: { level: 1 },
        content: [{ type: 'text', text: id, styles: {} }],
        children: [],
      }) as never;
    const editor = { document: [heading('a'), heading('b')] } as never;

    useHeadingStore.getState().setHeadings(editor);
    useHeadingStore.getState().setHiddenBlockIds(['b']);
    expect(useHeadingStore.getState().headings.map((h) => h.id)).toEqual(['a']);

    useHeadingStore.getState().setHiddenBlockIds([]);
    expect(useHeadingStore.getState().headings.map((h) => h.id)).toEqual([
      'a',
      'b',
    ]);
  });
});

describe('withoutHiddenBlocks', () => {
  it('leaves out hidden blocks and what they hold, at any depth', async () => {
    const { hiddenBlockIds, withoutHiddenBlocks } =
      await import('../visibility');
    const hidden = hiddenBlockIds({ b: 'public', c: 'signed-in' }, 'signed-in');
    interface TestBlock {
      id: string;
      children?: TestBlock[];
    }
    const blocks: TestBlock[] = [
      { id: 'a', children: [{ id: 'b', children: [{ id: 'x' }] }] },
      { id: 'b' },
      { id: 'c' },
    ];
    expect(withoutHiddenBlocks(blocks, hidden)).toEqual([
      { id: 'a', children: [] },
      { id: 'c' },
    ]);
  });
});
