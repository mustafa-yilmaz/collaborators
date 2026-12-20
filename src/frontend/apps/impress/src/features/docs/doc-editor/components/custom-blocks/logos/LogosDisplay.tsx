import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { css, keyframes } from 'styled-components';

import { Box } from '@/components';

import {
  Logo,
  LogoDisplay,
  LogoSize,
  LogoSpeed,
  SIZE_PX,
  SPEED_PX,
  copiesToFill,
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
  const image = (
    <img
      src={logo.src}
      alt={hidden ? '' : logo.name}
      title={logo.name || undefined}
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
        $css={logoCss(size, grayscale)}
        data-testid="logos-item"
      >
        {image}
      </Box>
    );
  }
  return (
    <Box
      as="span"
      aria-hidden={hidden || undefined}
      $css={logoCss(size, grayscale)}
      data-testid="logos-item"
    >
      {image}
    </Box>
  );
};

interface LogosDisplayProps {
  logos: Logo[];
  display: LogoDisplay;
  speed: LogoSpeed;
  size: LogoSize;
  grayscale: boolean;
}

/** The logos, standing still in rows or scrolling slowly from right to left. */
export const LogosDisplay = ({
  logos,
  display,
  speed,
  size,
  grayscale,
}: LogosDisplayProps) => {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const viewport = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState({ visible: 0, row: 0 });
  const scrolling = display === 'scroll' && !reducedMotion && logos.length > 0;

  useEffect(() => {
    if (!scrolling || typeof ResizeObserver === 'undefined') {
      return;
    }
    const measure = () =>
      setWidths({
        visible: viewport.current?.clientWidth ?? 0,
        row: row.current?.scrollWidth ?? 0,
      });
    const observer = new ResizeObserver(measure);
    if (viewport.current) {
      observer.observe(viewport.current);
    }
    if (row.current) {
      observer.observe(row.current);
    }
    measure();
    return () => observer.disconnect();
  }, [scrolling, logos]);

  const label = t('Logos', { description: 'Accessible name of a logos block' });
  const gap = gapCss(size);

  if (!scrolling) {
    return (
      <Box
        role="group"
        aria-label={label}
        data-testid="logos-static"
        $direction="row"
        $wrap="wrap"
        $justify="center"
        $align="center"
        $width="100%"
        $css={css`
          gap: clamp(16px, 3vw, 32px) ${gap};
          padding: var(--c--globals--spacings--sm) 0;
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
  }

  const copies = copiesToFill(widths.visible, widths.row);
  const duration = widths.row > 0 ? widths.row / SPEED_PX[speed] : 0;

  const rowOf = (copy: number) => (
    <Box
      key={copy}
      ref={copy === 0 ? row : undefined}
      aria-hidden={copy > 0 || undefined}
      $direction="row"
      $align="center"
      $css={css`
        flex: 0 0 auto;
        gap: ${gap};
        padding-right: ${gap};
      `}
    >
      {logos.map((logo, index) => (
        <LogoItem
          key={`${logo.src}-${index}`}
          logo={logo}
          hidden={copy > 0}
          size={size}
          grayscale={grayscale}
        />
      ))}
    </Box>
  );

  return (
    <Box
      ref={viewport}
      role="group"
      aria-label={label}
      data-testid="logos-scroll"
      $width="100%"
      $css={css`
        overflow: hidden;
        padding: var(--c--globals--spacings--sm) 0;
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
        }}
        $css={css`
          width: max-content;
          will-change: transform;
          animation: ${slide} linear infinite;
          animation-play-state: ${duration > 0 ? 'running' : 'paused'};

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
