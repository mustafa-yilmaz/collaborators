import { joinPageUrl } from '@/features/page-signups/api';

/** The link of an image leading to the page's sign-up / sign-in screen. */
export const JOIN_PAGE_LINK = 'join';

export interface ImageLinkTarget {
  href: string;
  /** opens in a new tab: it leaves the site */
  external: boolean;
}

/**
 * Where a linked image leads: the page's sign-up / sign-in screen, a page of
 * the site (an address starting with "/"), or a web or e-mail address. Any
 * other value (javascript:, data:…) leads nowhere.
 */
export const imageLinkTarget = (
  link: string | undefined,
  pageId: string | undefined,
): ImageLinkTarget | null => {
  const value = (link ?? '').trim();
  if (!value) {
    return null;
  }
  if (value === JOIN_PAGE_LINK) {
    return pageId ? { href: joinPageUrl(pageId), external: false } : null;
  }
  if (value.startsWith('/') && !value.startsWith('//')) {
    return { href: value, external: false };
  }
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(value)) {
    return { href: `mailto:${value}`, external: false };
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value)
    ? value
    : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol === 'mailto:') {
      return { href: url.href, external: false };
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') {
      return null;
    }
    return { href: url.href, external: true };
  } catch {
    return null;
  }
};

const FILE_NAME = /.+\.(png|jpe?g|gif|webp|svg|avif|bmp|tiff?)$/i;

/**
 * What an image shows, for screen readers: its name, unless that is only
 * the name of its file ("Your paragraph text.png" says nothing), else its
 * caption, else nothing (the image is then decorative). The same rule as the
 * backend's link previews (core.link_preview.image_description).
 */
export const imageDescription = (name?: string, caption?: string) => {
  const shown = (name ?? '').trim();
  if (shown && !FILE_NAME.test(shown)) {
    return shown;
  }
  return (caption ?? '').trim();
};
