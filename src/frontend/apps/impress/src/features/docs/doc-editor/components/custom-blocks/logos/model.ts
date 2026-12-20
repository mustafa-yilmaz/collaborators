import { isSafeUrl } from '@/utils/url';

/**
 * Collaborators: the logos block keeps its logos in one string prop, as JSON
 * (a BlockNote prop can only be a string, a number or a boolean).
 */

export interface Logo {
  /** The image: an upload of the page or an address elsewhere */
  src: string;
  /** Who the logo is of, read out by screen readers and shown on hover */
  name: string;
  /** Where a click on the logo goes, if anywhere */
  href: string;
}

export const LOGO_DISPLAYS = ['scroll', 'static'] as const;
export type LogoDisplay = (typeof LOGO_DISPLAYS)[number];

export const LOGO_SPEEDS = ['slow', 'medium', 'fast'] as const;
export type LogoSpeed = (typeof LOGO_SPEEDS)[number];

export const LOGO_SIZES = ['small', 'medium', 'large'] as const;
export type LogoSize = (typeof LOGO_SIZES)[number];

/** Pixels a second the logos travel by */
export const SPEED_PX: Record<LogoSpeed, number> = {
  slow: 25,
  medium: 45,
  fast: 70,
};

/** Height of a logo, on a phone and on a wide screen */
export const SIZE_PX: Record<LogoSize, { phone: number; wide: number }> = {
  small: { phone: 28, wide: 36 },
  medium: { phone: 36, wide: 56 },
  large: { phone: 48, wide: 80 },
};

export const MAX_LOGOS = 60;

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/** The logos a block holds, leaving out anything that isn't a safe logo. */
export const parseLogos = (raw: string): Logo[] => {
  let value: unknown;
  try {
    value = JSON.parse(raw || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item: unknown) => {
      const entry = (item ?? {}) as Record<string, unknown>;
      const src = text(entry.src, 2000);
      const href = text(entry.href, 2000);
      return {
        src,
        name: text(entry.name, 120),
        href: href && isSafeUrl(href) ? href : '',
      };
    })
    .filter((logo) => logo.src && isSafeUrl(logo.src))
    .slice(0, MAX_LOGOS);
};

export const serializeLogos = (logos: Logo[]) =>
  JSON.stringify(
    logos.slice(0, MAX_LOGOS).map(({ src, name, href }) => ({
      src,
      name,
      href,
    })),
  );

/** "acme-logo_final.svg" → "acme logo final" */
export const nameFromFile = (fileName: string) =>
  fileName
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();

/** A typed address, made absolute ("example.org" → "https://example.org"). */
export const normalizeLink = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  // "example.org:8080/a.svg" has a port, not a scheme: only "x://" is one
  const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
  return isSafeUrl(withProtocol) ? withProtocol : '';
};

/** The list with one logo moved by `by` places (−1 left, +1 right). */
export const moveLogo = (logos: Logo[], index: number, by: number) => {
  const target = index + by;
  if (target < 0 || target >= logos.length) {
    return logos;
  }
  const next = [...logos];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
};

/**
 * How many times the row of logos is repeated so that the scrolling strip
 * is always full: enough to cover the visible width, plus one to slide in.
 */
export const copiesToFill = (visibleWidth: number, rowWidth: number) =>
  rowWidth > 0 ? Math.max(2, Math.ceil(visibleWidth / rowWidth) + 1) : 2;
