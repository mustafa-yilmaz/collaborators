import * as Y from 'yjs';

import { PAGE_SETTINGS_KEY } from '@/docs/doc-table-content/hooks/usePageTableOfContents';

import { LOOP_TABLES_KEY } from '../custom-blocks/loop-table/model';

const FRAGMENT = 'document-store';

const plain = (value: unknown): unknown => {
  if (value instanceof Y.Text) {
    // with its formatting: bold set on a cell is a change
    return value.toDelta();
  }
  if (value instanceof Y.XmlFragment || value instanceof Y.XmlElement) {
    return value.toString();
  }
  if (value instanceof Y.Map) {
    return Object.fromEntries(
      Array.from(value.entries())
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, plain(item)]),
    );
  }
  if (value instanceof Y.Array) {
    return value.toArray().map(plain);
  }
  return value;
};

/**
 * What a reader of the page sees, as text: its blocks, the Loop tables they
 * show and the page's settings. Two copies of the page with the same text show
 * the same thing, however they were encoded.
 */
export const pageText = (ydoc: Y.Doc): string =>
  JSON.stringify([
    ydoc.getXmlFragment(FRAGMENT).toString(),
    plain(ydoc.getMap(LOOP_TABLES_KEY)),
    plain(ydoc.getMap(PAGE_SETTINGS_KEY)),
  ]);
