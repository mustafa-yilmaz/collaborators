import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { pageText } from '../pageText';

const page = (bold: boolean, borders: boolean) => {
  const ydoc = new Y.Doc();
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [new Y.XmlText('Hello')]);
  ydoc.getXmlFragment('document-store').insert(0, [paragraph]);
  const table = new Y.Map<unknown>();
  ydoc.getMap('loop-tables').set('t1', table);
  const cell = new Y.Text();
  table.set('cell', cell);
  cell.insert(0, 'Bold plain');
  if (bold) {
    cell.format(0, 4, { bold: true });
  }
  const layout = new Y.Map<unknown>();
  table.set('layout', layout);
  layout.set('showBorders', borders);
  return ydoc;
};

describe('pageText', () => {
  it('is the same for the same page', () => {
    expect(pageText(page(true, true))).toBe(pageText(page(true, true)));
  });

  it('changes when only a Loop table changes', () => {
    expect(pageText(page(false, true))).not.toBe(pageText(page(true, true)));
    expect(pageText(page(true, false))).not.toBe(pageText(page(true, true)));
  });
});
