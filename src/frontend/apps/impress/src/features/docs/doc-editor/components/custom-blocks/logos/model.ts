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
  /** The official website of who the logo is of, where a click goes */
  href: string;
  /** A few words on who they are, shown in a badge on hover */
  about: string;
}

export const MAX_ABOUT = 300;

export const LOGO_DISPLAYS = ['scroll', 'rotate', 'static'] as const;
export type LogoDisplay = (typeof LOGO_DISPLAYS)[number];

/**
 * The display of a block, scrolling for one no longer offered (the two
 * rows, "rows", and the coverflow, "coverflow", both removed on
 * 2026-12-21) or unknown.
 */
export const asDisplay = (value: unknown): LogoDisplay =>
  (LOGO_DISPLAYS as readonly unknown[]).includes(value)
    ? (value as LogoDisplay)
    : 'scroll';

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

/** Time between two logos of the rotating grid changing */
export const ROTATE_MS: Record<LogoSpeed, number> = {
  slow: 3500,
  medium: 2500,
  fast: 1600,
};

/** Height of a logo, on a phone and on a wide screen */
export const SIZE_PX: Record<LogoSize, { phone: number; wide: number }> = {
  small: { phone: 28, wide: 36 },
  medium: { phone: 36, wide: 56 },
  large: { phone: 48, wide: 80 },
};

export const MAX_LOGOS = 60;

/** Longest title of a logos block */
export const MAX_CAPTION = 160;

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
        about: text(entry.about, MAX_ABOUT),
      };
    })
    .filter((logo) => logo.src && isSafeUrl(logo.src))
    .slice(0, MAX_LOGOS);
};

export const serializeLogos = (logos: Logo[]) =>
  JSON.stringify(
    logos.slice(0, MAX_LOGOS).map(({ src, name, href, about }) => ({
      src,
      name,
      href,
      // left out when empty, as in the logos saved before it existed
      ...(about ? { about } : {}),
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

/**
 * How many spots the rotating grid has at a width: 2 on a phone, up to 6,
 * and always one fewer than the logos, so that one is waiting to come in
 * and the grid keeps changing even with a few logos.
 */
export const slotsFor = (width: number, size: LogoSize, count: number) => {
  const spot = SIZE_PX[size].wide * 3;
  const fit = width > 0 ? Math.floor(width / spot) : 4;
  return Math.max(1, Math.min(count - 1, Math.max(2, Math.min(6, fit))));
};

export interface Rotation {
  /** The logo shown in each spot */
  shown: number[];
  /** How many logos were changed so far: the next spot is this one's */
  turn: number;
  /** The logo to show next, unless it is already on screen */
  next: number;
}

/** The first logos in the spots, the next one waiting. */
export const startRotation = (slots: number): Rotation => ({
  shown: [...Array(slots).keys()],
  turn: 0,
  next: slots,
});

/** The grid with its next spot showing the next logo not on screen. */
export const nextRotation = (rotation: Rotation, count: number): Rotation => {
  const { shown, turn } = rotation;
  if (!shown.length || count <= shown.length) {
    return rotation;
  }
  let candidate = rotation.next % count;
  while (shown.includes(candidate)) {
    candidate = (candidate + 1) % count;
  }
  const next = [...shown];
  next[turn % shown.length] = candidate;
  return { shown: next, turn: turn + 1, next: (candidate + 1) % count };
};

/** "https://www.example.org/about" → "example.org", for the badge. */
export const siteName = (href: string) => {
  try {
    return new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return href;
  }
};

/** Whether a logo has anything for its badge to tell: then it shows. */
export const hasBadge = (logo: Logo) =>
  !!(logo.name || logo.about || logo.href);

/**
 * How many logos stand in each row of the static display: as many as fit
 * the width, the rows then evened out (7 logos where 5 fit: 4 and 3).
 */
export const staticColumns = (width: number, size: LogoSize, count: number) => {
  if (count <= 1) {
    return 1;
  }
  const spot = SIZE_PX[size].wide * 2.6;
  const fit = width > 0 ? Math.max(2, Math.floor(width / spot)) : count;
  const rows = Math.ceil(count / Math.min(fit, count));
  return Math.ceil(count / rows);
};

/** How much bigger than the others a logo of that shape is drawn, at most */
export const MAX_LOGO_SCALE = 1.8;

/**
 * How much a logo is enlarged for it to look as big as the others: logos
 * share one height, so a square or round one looked smaller than a wide
 * wordmark. Logos at least three times as wide as tall keep the height; a
 * narrower one gets about the area of a 3:1 one (a square one about 1.7
 * times as tall), never more than MAX_LOGO_SCALE.
 */
export const logoScale = (width: number, height: number) => {
  if (!(width > 0) || !(height > 0)) {
    return 1;
  }
  const scale = Math.sqrt(3 / (width / height));
  return Math.round(Math.min(MAX_LOGO_SCALE, Math.max(1, scale)) * 100) / 100;
};
