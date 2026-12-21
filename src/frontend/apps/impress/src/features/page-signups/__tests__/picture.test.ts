import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { joinPicture } from '../picture';

type Block = [string, Record<string, string>?, string?];

const page = (blocks: Block[]) => {
  const ydoc = new Y.Doc();
  const fragment = ydoc.getXmlFragment('document-store');
  const group = new Y.XmlElement('blockGroup');
  fragment.insert(0, [group]);
  blocks.forEach(([type, attrs = {}, text], index) => {
    const container = new Y.XmlElement('blockContainer');
    container.setAttribute('id', `b${index}`);
    const content = new Y.XmlElement(type);
    Object.entries(attrs).forEach(([key, value]) =>
      content.setAttribute(key, value),
    );
    if (text) {
      content.insert(0, [new Y.XmlText(text)]);
    }
    container.insert(0, [content]);
    group.insert(group.length, [container]);
  });
  return fragment;
};

describe('joinPicture', () => {
  it('is the image at the top of the page', () => {
    expect(
      joinPicture(
        page([
          ['paragraph'],
          ['image', { url: 'https://example.org/cover.png' }],
          ['joinButton'],
        ]),
      ),
    ).toBe('https://example.org/cover.png');
  });

  it('is not an image further down the page', () => {
    expect(
      joinPicture(
        page([
          ['heading', {}, 'One'],
          ['paragraph', {}, 'Two'],
          ['paragraph', {}, 'Three'],
          ['image', { url: 'https://example.org/late.png' }],
        ]),
      ),
    ).toBeUndefined();
  });

  it('is the picture set on the Join button first', () => {
    expect(
      joinPicture(
        page([
          ['image', { url: 'https://example.org/cover.png' }],
          ['joinButton', { picture: 'https://example.org/chosen.jpg' }],
        ]),
      ),
    ).toBe('https://example.org/chosen.jpg');
  });

  it('leaves out unsafe addresses', () => {
    expect(
      joinPicture(page([['joinButton', { picture: 'javascript:alert(1)' }]])),
    ).toBeUndefined();
  });
});
