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

export const LOGO_DISPLAYS = [
  'scroll',
  'rows',
  'rotate',
  'coverflow',
  'static',
] as const;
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

/**
 * The two strips of the two-row display: every other logo in each. With
 * fewer than four logos both strips show them all, the second one in the
 * other order and hidden from screen readers, as the first is read out.
 */
export const twoRows = (
  logos: Logo[],
): [Logo[], { logos: Logo[]; repeated: boolean }] => {
  if (logos.length < 4) {
    return [logos, { logos: [...logos].reverse(), repeated: true }];
  }
  return [
    logos.filter((_, index) => index % 2 === 0),
    { logos: logos.filter((_, index) => index % 2 === 1), repeated: false },
  ];
};

/** How many spots the rotating grid has at a width: 2 on a phone, up to 6. */
export const slotsFor = (width: number, size: LogoSize, count: number) => {
  const spot = SIZE_PX[size].wide * 3;
  const fit = width > 0 ? Math.floor(width / spot) : 4;
  return Math.max(1, Math.min(count, Math.max(2, Math.min(6, fit))));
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
