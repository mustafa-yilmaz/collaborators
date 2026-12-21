import { useQuery } from '@tanstack/react-query';
import * as Y from 'yjs';

import { fetchAPI } from '@/api';
import { base64ToYDoc } from '@/docs/doc-management/utils';
import { isSafeUrl } from '@/utils/url';

/** How many blocks from the top count as the top of the page. */
const TOP_BLOCKS = 3;

const elements = (node: Y.XmlFragment | Y.XmlElement) =>
  node
    .toArray()
    .filter((child): child is Y.XmlElement => child instanceof Y.XmlElement);

const usable = (url: unknown): url is string =>
  typeof url === 'string' && url.trim() !== '' && isSafeUrl(url.trim());

/** The first picture an editor set on a Join button block of the page. */
const chosenPicture = (
  node: Y.XmlFragment | Y.XmlElement,
): string | undefined => {
  for (const element of elements(node)) {
    const picture = element.getAttribute('picture') as unknown;
    if (element.nodeName === 'joinButton' && usable(picture)) {
      return picture.trim();
    }
    const nested = chosenPicture(element);
    if (nested) {
      return nested;
    }
  }
  return undefined;
};

/** The image at the top of the page: in its first blocks, empty ones aside. */
const topImage = (fragment: Y.XmlFragment): string | undefined => {
  const containers = elements(fragment).flatMap((group) =>
    group.nodeName === 'blockGroup' ? elements(group) : [],
  );
  let seen = 0;
  for (const container of containers) {
    const content = elements(container)[0];
    if (!content) {
      continue;
    }
    const empty =
      content.nodeName === 'paragraph' &&
      !content
        .toString()
        .replace(/<[^>]*>/g, '')
        .trim();
    if (empty) {
      continue;
    }
    const url = content.getAttribute('url') as unknown;
    if (content.nodeName === 'image' && usable(url)) {
      return url.trim();
    }
    seen += 1;
    if (seen >= TOP_BLOCKS) {
      break;
    }
  }
  return undefined;
};

/**
 * The picture of the join page: the one set on the page's Join button, else
 * the image at the top of the page, as people reading its public link see it.
 */
export const joinPicture = (fragment: Y.XmlFragment): string | undefined =>
  chosenPicture(fragment) ?? topImage(fragment);

export const useJoinPicture = (pageId: string) =>
  useQuery<string | null>({
    queryKey: ['join-picture', pageId],
    queryFn: async () => {
      const response = await fetchAPI(
        `documents/${pageId}/visible-content/?audience=public`,
      );
      if (!response.ok) {
        return null;
      }
      const { content } = (await response.json()) as { content?: string };
      if (!content) {
        return null;
      }
      return (
        joinPicture(base64ToYDoc(content).getXmlFragment('document-store')) ??
        null
      );
    },
    enabled: !!pageId,
    retry: false,
    staleTime: Infinity,
  });
