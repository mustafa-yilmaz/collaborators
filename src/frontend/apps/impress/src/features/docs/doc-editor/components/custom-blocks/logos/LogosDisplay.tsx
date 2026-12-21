import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { css, keyframes } from 'styled-components';

import { Box } from '@/components';

import {
  LogoBadge,
  LogoBadgeProvider,
  isTouchScreen,
  useBadgeControls,
  useLogoBadge,
} from './LogoBadge';
import {
  COVERFLOW_MS,
  Logo,
  LogoDisplay,
  LogoSize,
  LogoSpeed,
  ROTATE_MS,
  SIZE_PX,
  SPEED_PX,
  copiesToFill,
  coverflowTurnAt,
  hasBadge,
  nearestCard,
  nextRotation,
  slotsFor,
  startRotation,
  staticColumns,
} from './model';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** Whether the reader asked their device for less motion. */
const useReducedMotion = () => {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      !!window.matchMedia?.(REDUCED_MOTION).matches,
  );
  useEffect(() => {
    const query = window.matchMedia?.(REDUCED_MOTION);
    if (!query) {
      return;
    }
    const onChange = () => setReduced(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
};

const slide = keyframes`
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(calc(-1 * var(--logos-shift)), 0, 0); }
`;

/** How long a logo of the rotating grid takes to fade out, then in */
const FADE_MS = 450;

/* Sizes follow the width of the screen, between a phone's and a wide one's */
const logoCss = (size: LogoSize, grayscale: boolean) => {
  const { phone, wide } = SIZE_PX[size];
  return css`
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    height: clamp(${phone}px, ${(wide / 8).toFixed(1)}vw, ${wide}px);

    img {
      display: block;
      height: 100%;
      width: auto;
      max-width: clamp(${phone * 3.5}px, 35vw, ${wide * 4}px);
      object-fit: contain;
      user-select: none;
      -webkit-user-drag: none;
      ${
        grayscale &&
        css`
          filter: grayscale(1);
          opacity: 0.7;
          transition:
            filter 0.3s,
            opacity 0.3s;
        `
      }
    }
    ${
      grayscale &&
      css`
        &:hover img,
        &:focus-visible img {
          filter: none;
          opacity: 1;
        }
      `
    }
  `;
};

const gapCss = (size: LogoSize) =>
  size === 'large'
    ? 'clamp(28px, 6vw, 72px)'
    : size === 'small'
      ? 'clamp(20px, 4vw, 40px)'
      : 'clamp(24px, 5vw, 56px)';

const LogoItem = ({
  logo,
  hidden,
  size,
  grayscale,
}: {
  logo: Logo;
  /** A copy for the scrolling strip, not read out nor reached by Tab */
  hidden?: boolean;
  size: LogoSize;
  grayscale: boolean;
}) => {
  const badge = useLogoBadge();
  const withBadge = !!badge && hasBadge(logo);
  // the badge shows under a pointer or the keyboard; on a touch screen the
  // first tap shows it, the next one follows the link
  const badgeProps = withBadge
    ? {
        onMouseEnter: (event: React.MouseEvent<HTMLElement>) => {
          if (!isTouchScreen()) {
            badge.show(logo, event.currentTarget);
          }
        },
        // on a touch screen, it closes on a tap elsewhere only
        onMouseLeave: () => {
          if (!isTouchScreen()) {
            badge.hideSoon();
          }
        },
        onFocus: (event: React.FocusEvent<HTMLElement>) => {
          if (!isTouchScreen()) {
            badge.show(logo, event.currentTarget);
          }
        },
        onBlur: () => {
          if (!isTouchScreen()) {
            badge.hideSoon();
          }
        },
        onClick: (event: React.MouseEvent<HTMLElement>) => {
          if (isTouchScreen() && badge.shown?.anchor !== event.currentTarget) {
            event.preventDefault();
            badge.show(logo, event.currentTarget);
          }
        },
      }
    : {};
  const image = (
    <img
      src={logo.src}
      alt={hidden ? '' : logo.name}
      title={(!withBadge && logo.name) || undefined}
      loading="lazy"
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
    />
  );
  if (logo.href) {
    return (
      <Box
        as="a"
        href={logo.href}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={hidden ? -1 : undefined}
        aria-hidden={hidden || undefined}
        aria-description={(!hidden && logo.about) || undefined}
        $css={logoCss(size, grayscale)}
        data-testid="logos-item"
        {...badgeProps}
      >
        {image}
      </Box>
    );
  }
  return (
    <Box
      as="span"
      aria-hidden={hidden || undefined}
      aria-description={(!hidden && logo.about) || undefined}
      // reached by Tab when it has a badge to show
      tabIndex={withBadge && !hidden ? 0 : undefined}
      $css={logoCss(size, grayscale)}
      data-testid="logos-item"
      {...badgeProps}
    >
      {image}
    </Box>
  );
};

interface LogosDisplayProps {
  logos: Logo[];
  /** The block's title, naming the group of logos */
  label?: string;
  display: LogoDisplay;
  speed: LogoSpeed;
  size: LogoSize;
  grayscale: boolean;
  /** A badge shows: the logos stand still */
  frozen?: boolean;
}

/** One strip of logos, sliding from right to left, or the other way. */
const ScrollingStrip = ({
  logos,
  speed,
  size,
  grayscale,
  reverse = false,
  hidden = false,
  roundGap = false,
  frozen = false,
}: Omit<LogosDisplayProps, 'display'> & {
  reverse?: boolean;
  /** A strip of logos already read out in another one */
  hidden?: boolean;
  /** An empty stretch, a logo wide, between the last logo and the first */
  roundGap?: boolean;
}) => {
  const viewport = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState({ visible: 0, row: 0, logo: 0 });

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const measure = () => {
      const items = Array.from(row.current?.children ?? []) as HTMLElement[];
      const logosWidth = items.reduce((sum, item) => sum + item.offsetWidth, 0);
      setWidths({
        visible: viewport.current?.clientWidth ?? 0,
        row: row.current?.scrollWidth ?? 0,
        logo: items.length ? logosWidth / items.length : 0,
      });
    };
    const observer = new ResizeObserver(measure);
    if (viewport.current) {
      observer.observe(viewport.current);
    }
    if (row.current) {
      // the border box, so that a new gap after the last logo (padding)
      // measures the row again and the strip slides by its whole width
      observer.observe(row.current, { box: 'border-box' });
    }
    measure();
    return () => observer.disconnect();
  }, [logos]);

  const gap = gapCss(size);
  const spacer = roundGap ? Math.round(widths.logo) : 0;
  const copies = copiesToFill(widths.visible, widths.row);
  const duration = widths.row > 0 ? widths.row / SPEED_PX[speed] : 0;

  const rowOf = (copy: number) => (
    <Box
      key={copy}
      ref={copy === 0 ? row : undefined}
      aria-hidden={copy > 0 || hidden || undefined}
      $direction="row"
      $align="center"
      $css={css`
        flex: 0 0 auto;
        gap: ${gap};
        padding-right: calc(${gap} + ${spacer}px);
      `}
    >
      {logos.map((logo, index) => (
        <LogoItem
          key={`${logo.src}-${index}`}
          logo={logo}
          hidden={copy > 0 || hidden}
          size={size}
          grayscale={grayscale}
        />
      ))}
    </Box>
  );

  return (
    <Box
      ref={viewport}
      $width="100%"
      $css={css`
        overflow: hidden;
        /* the logos come in and go out softly at both ends */
        mask-image: linear-gradient(
          to right,
          transparent,
          #000 8%,
          #000 92%,
          transparent
        );
      `}
    >
      <Box
        $direction="row"
        style={{
          '--logos-shift': `${widths.row}px`,
          animationDuration: `${duration}s`,
          animationDirection: reverse ? 'reverse' : 'normal',
        }}
        $css={css`
          width: max-content;
          will-change: transform;
          animation: ${slide} linear infinite;
          animation-play-state: ${
            duration > 0 && !frozen ? 'running' : 'paused'
          };

          /* resting a pointer or the keyboard on a logo stops the strip */
          &:hover,
          &:focus-within {
            animation-play-state: paused;
          }
          @media ${REDUCED_MOTION} {
            animation: none;
          }
        `}
      >
        {Array.from({ length: copies }, (_, copy) => rowOf(copy))}
      </Box>
    </Box>
  );
};

/** A few spots, where one logo at a time fades out for the next. */
const RotatingGrid = ({
  logos,
  speed,
  size,
  grayscale,
  frozen = false,
}: Omit<LogosDisplayProps, 'display'>) => {
  const grid = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [paused, setPaused] = useState(false);
  const slots = slotsFor(width, size, logos.length);
  const [rotation, setRotation] = useState(() => startRotation(slots));
  const [fading, setFading] = useState(-1);
  const turn = useRef(0);
  turn.current = rotation.turn;

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const measure = () => setWidth(grid.current?.clientWidth ?? 0);
    const observer = new ResizeObserver(measure);
    if (grid.current) {
      observer.observe(grid.current);
    }
    measure();
    return () => observer.disconnect();
  }, []);

  // a new width or new logos start the spots again from the first logos
  useEffect(() => {
    setRotation(startRotation(slots));
  }, [slots, logos.length]);

  const rotates = logos.length > slots;
  useEffect(() => {
    if (!rotates || paused || frozen) {
      return;
    }
    let swap: ReturnType<typeof setTimeout> | undefined;
    const tick = setInterval(() => {
      // the spot fades out, changes logo, and fades back in
      setFading(turn.current % slots);
      swap = setTimeout(() => {
        setRotation((latest) => nextRotation(latest, logos.length));
        setFading(-1);
      }, FADE_MS);
    }, ROTATE_MS[speed]);
    return () => {
      clearInterval(tick);
      clearTimeout(swap);
      setFading(-1);
    };
  }, [rotates, paused, frozen, speed, slots, logos.length]);

  return (
    <Box
      $width="100%"
      $css={css`
        /* while the keyboard is in the full list, it shows instead */
        &:has([data-logos-all]:focus-within) [data-logos-grid] {
          display: none;
        }
      `}
    >
      {/* Every logo, read out and reached by Tab: the spots show only a
          few at a time. Seen only while the keyboard is in it. */}
      <Box
        as="ul"
        data-logos-all
        data-testid="logos-all"
        $direction="row"
        $wrap="wrap"
        $justify="center"
        $align="center"
        $css={css`
          list-style: none;
          margin: 0;
          padding: 0;
          gap: clamp(16px, 3vw, 32px) ${gapCss(size)};
          &:not(:focus-within) {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
          }
        `}
      >
        {logos.map((logo, index) => (
          <li key={`${logo.src}-${index}`}>
            <LogoItem logo={logo} size={size} grayscale={grayscale} />
          </li>
        ))}
      </Box>
      <Box
        ref={grid}
        data-logos-grid
        aria-hidden
        $width="100%"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        $css={css`
          display: grid;
          grid-template-columns: repeat(${slots}, minmax(0, 1fr));
          align-items: center;
          justify-items: center;
          gap: ${gapCss(size)};
        `}
      >
        {rotation.shown.slice(0, slots).map((logoIndex, slot) => {
          const logo = logos[logoIndex % logos.length];
          return (
            <Box
              key={slot}
              data-testid="logos-slot"
              $css={css`
                max-width: 100%;
                transition: opacity ${FADE_MS}ms ease;
                opacity: ${fading === slot ? 0 : 1};
                & img {
                  max-width: 100% !important;
                }
              `}
            >
              <LogoItem logo={logo} hidden size={size} grayscale={grayscale} />
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};

/* Each logo turns as it crosses the strip: towards the reader in the
   middle, away from them on both sides (a scroll-driven animation, see
   https://developer.mozilla.org/docs/Web/CSS/animation-timeline/view) */
const coverflowTurn = keyframes`
  0% {
    transform: translateX(30%) rotateY(-55deg) scale(0.75);
    opacity: 0.4;
  }
  35% {
    transform: translateX(8%) rotateY(-35deg) scale(0.9);
    opacity: 0.85;
  }
  50% {
    transform: none;
    opacity: 1;
    z-index: 1;
  }
  65% {
    transform: translateX(-8%) rotateY(35deg) scale(0.9);
    opacity: 0.85;
  }
  100% {
    transform: translateX(-30%) rotateY(55deg) scale(0.75);
    opacity: 0.4;
  }
`;

/**
 * A row of cards coming one after the other to the middle, where the logo
 * faces the reader; they can swipe through it as well.
 */
const Coverflow = ({
  logos,
  speed,
  size,
  grayscale,
  frozen = false,
  reducedMotion = false,
}: Omit<LogosDisplayProps, 'display'> & {
  frozen?: boolean;
  reducedMotion?: boolean;
}) => {
  const { t } = useTranslation();
  const { phone, wide } = SIZE_PX[size];
  const cardHeight = `clamp(${phone * 2}px, ${((wide * 2) / 8).toFixed(1)}vw, ${wide * 2}px)`;
  const strip = useRef<HTMLUListElement>(null);
  // a pointer or the keyboard on the strip stops it; a swipe, for a while
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;
  const touched = useRef(0);

  /** Where the strip is scrolled to for a card to be in the middle. */
  const scrollFor = (ul: HTMLElement, card: HTMLElement) =>
    card.offsetLeft + card.offsetWidth / 2 - ul.clientWidth / 2;

  // the cards come one after the other to the middle, then back to the first
  useEffect(() => {
    if (reducedMotion || frozen || held || logos.length < 2) {
      return;
    }
    const tick = setInterval(() => {
      const ul = strip.current;
      if (!ul || Date.now() - touched.current < 4000) {
        return;
      }
      const cards = Array.from(ul.children) as HTMLElement[];
      const centre = ul.scrollLeft + ul.clientWidth / 2;
      const current = nearestCard(
        cards.map((card) => card.offsetLeft + card.offsetWidth / 2),
        centre,
      );
      const next = cards[(current + 1) % cards.length];
      ul.scrollTo({ left: scrollFor(ul, next), behavior: 'smooth' });
    }, COVERFLOW_MS[speed]);
    return () => clearInterval(tick);
  }, [reducedMotion, frozen, held, speed, logos.length]);

  // browsers without scroll-driven animations turn the cards from here
  useEffect(() => {
    const ul = strip.current;
    if (
      !ul ||
      reducedMotion ||
      typeof CSS === 'undefined' ||
      CSS.supports?.('animation-timeline: view()')
    ) {
      return;
    }
    let frame = 0;
    const turn = () => {
      frame = 0;
      const half = ul.clientWidth / 2;
      const centre = ul.scrollLeft + half;
      (Array.from(ul.children) as HTMLElement[]).forEach((card) => {
        const reach = half + card.offsetWidth / 2;
        const { translate, rotate, scale, opacity } = coverflowTurnAt(
          (card.offsetLeft + card.offsetWidth / 2 - centre) / reach,
        );
        card.style.transform = `translateX(${translate}%) rotateY(${rotate}deg) scale(${scale})`;
        card.style.opacity = String(opacity);
        card.style.zIndex = String(Math.round(scale * 100));
      });
    };
    const onScroll = () => {
      if (!frame) {
        frame = requestAnimationFrame(turn);
      }
    };
    turn();
    ul.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      ul.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      // flat again, should less motion be asked meanwhile
      (Array.from(ul.children) as HTMLElement[]).forEach((card) => {
        card.style.transform = '';
        card.style.opacity = '';
        card.style.zIndex = '';
      });
    };
  }, [reducedMotion, logos.length]);

  const touch = () => {
    touched.current = Date.now();
  };

  return (
    <Box
      as="ul"
      ref={strip}
      tabIndex={0}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event: React.FocusEvent<HTMLElement>) => {
        // moving between the logos of the strip keeps it held
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false);
        }
      }}
      onPointerDown={touch}
      onWheel={touch}
      onKeyDown={touch}
      onTouchStart={touch}
      aria-label={t('Logos, to scroll sideways', {
        description: 'Accessible name of logos one swipes through',
      })}
      data-testid="logos-coverflow"
      $direction="row"
      $align="center"
      $width="100%"
      $css={css`
        position: relative;
        list-style: none;
        margin: 0;
        gap: clamp(4px, 1vw, 12px);
        /* the first and the last logos can reach the middle */
        padding: var(--c--globals--spacings--sm)
          calc(50% - ${cardHeight} * 0.75);
        overflow-x: auto;
        overscroll-behavior-x: contain;
        scroll-snap-type: x mandatory;
        scrollbar-width: none;
        perspective: 900px;
        &::-webkit-scrollbar {
          display: none;
        }
        &:focus-visible {
          outline: 2px solid
            var(--c--contextuals--border--semantic--brand--primary);
          outline-offset: 2px;
        }

        & > li {
          flex: 0 0 auto;
          width: calc(${cardHeight} * 1.5);
          height: ${cardHeight};
          scroll-snap-align: center;
          display: flex;
          align-items: center;
          justify-content: center;
          box-sizing: border-box;
          padding: 0;
          border-radius: 8px;
          background: var(--c--contextuals--background--surface--primary, #fff);
          border: 1px solid var(--c--contextuals--border--surface--primary);
          box-shadow: 0 6px 18px rgb(0 0 0 / 12%);
        }
        & > li > * {
          height: auto;
          width: auto;
          min-width: 0;
        }
        /* the logo fits a box well inside its card, whatever its shape:
           sizes in lengths, not percentages, which some browsers (Safari)
           leave unresolved in a flex card, the logo then touching its
           border */
        & > li img {
          width: calc(${cardHeight} * 1.5 * 0.62) !important;
          height: calc(${cardHeight} * 0.56) !important;
          max-width: none !important;
          object-fit: contain;
        }

        @supports (animation-timeline: view()) {
          @media (prefers-reduced-motion: no-preference) {
            & > li {
              animation: ${coverflowTurn} linear both;
              animation-timeline: view(inline);
            }
          }
        }
      `}
    >
      {logos.map((logo, index) => (
        <li key={`${logo.src}-${index}`}>
          <LogoItem logo={logo} size={size} grayscale={grayscale} />
        </li>
      ))}
    </Box>
  );
};

/** Logos standing still, in rows as even as the width allows. */
const StaticGrid = ({
  logos,
  size,
  grayscale,
}: Omit<LogosDisplayProps, 'display' | 'speed'>) => {
  const grid = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const measure = () => setWidth(grid.current?.clientWidth ?? 0);
    const observer = new ResizeObserver(measure);
    if (grid.current) {
      observer.observe(grid.current);
    }
    measure();
    return () => observer.disconnect();
  }, []);

  const columns = staticColumns(width, size, logos.length);
  return (
    <Box
      ref={grid}
      data-testid="logos-static"
      $width="100%"
      $css={css`
        --logos-gap: ${gapCss(size)};
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
        justify-content: center;
        align-items: center;
        gap: clamp(16px, 3vw, 32px) var(--logos-gap);
        /* ${columns} in each row, the last one centred */
        && > * {
          flex: 0 0
            calc((100% - ${columns - 1} * var(--logos-gap)) / ${columns});
          min-width: 0;
        }
        & img {
          max-width: 100% !important;
        }
      `}
    >
      {logos.map((logo, index) => (
        <LogoItem
          key={`${logo.src}-${index}`}
          logo={logo}
          size={size}
          grayscale={grayscale}
        />
      ))}
    </Box>
  );
};

/** The logos: scrolling, rotating, swiped through or still. */
export const LogosDisplay = ({
  logos,
  label: title,
  display,
  speed,
  size,
  grayscale,
}: LogosDisplayProps) => {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const badge = useBadgeControls();
  const frozen = !!badge.shown;
  const label =
    title || t('Logos', { description: 'Accessible name of a logos block' });
  const moving = display !== 'static' && !reducedMotion && logos.length > 0;
  const shared = { logos, size, grayscale };

  let content;
  let testId = 'logos-group';
  if (display === 'coverflow' && logos.length > 0) {
    // swiped through by the reader too; with reduce motion, still and flat
    content = (
      <Coverflow
        frozen={frozen}
        reducedMotion={reducedMotion}
        speed={speed}
        {...shared}
      />
    );
  } else if (moving && display === 'scroll') {
    testId = 'logos-scroll';
    content = (
      <ScrollingStrip roundGap frozen={frozen} speed={speed} {...shared} />
    );
  } else if (moving && display === 'rotate') {
    testId = 'logos-rotate';
    content = <RotatingGrid frozen={frozen} speed={speed} {...shared} />;
  } else {
    content = <StaticGrid {...shared} />;
  }

  return (
    <LogoBadgeProvider value={badge}>
      <Box
        role="group"
        aria-label={label}
        data-testid={testId}
        $width="100%"
        $css={css`
          padding: var(--c--globals--spacings--sm) 0;
        `}
      >
        {content}
      </Box>
      <LogoBadge controls={badge} />
    </LogoBadgeProvider>
  );
};
