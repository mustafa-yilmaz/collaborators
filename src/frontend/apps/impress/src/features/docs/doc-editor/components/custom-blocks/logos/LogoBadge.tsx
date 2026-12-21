import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { Logo, MAX_LOGO_SCALE, siteName } from './model';
import { useLogoScale } from './useLogoScale';

/** Height of a wide logo in its badge; square ones are a little taller */
const BADGE_LOGO_PX = 72;

/**
 * Collaborators: the badge of a logo, telling who it is of (the logo
 * bigger, the name of the institution, an introduction, its website), shown while a pointer or the keyboard rests on the
 * logo, or after a tap on a touch screen. While it shows, the logos stand
 * still.
 */

interface Shown {
  logo: Logo;
  anchor: HTMLElement;
}

interface BadgeControls {
  shown: Shown | null;
  show: (logo: Logo, anchor: HTMLElement) => void;
  /** Hides the badge soon: a pointer moving onto it keeps it */
  hideSoon: () => void;
  hide: () => void;
}

const BadgeContext = createContext<BadgeControls | null>(null);

export const useLogoBadge = () => useContext(BadgeContext);

const HIDE_MS = 200;

/** The badge of the logos of one block, and whether one shows. */
export const useBadgeControls = (): BadgeControls => {
  const [shown, setShown] = useState<Shown | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((logo: Logo, anchor: HTMLElement) => {
    clearTimeout(timer.current);
    setShown((current) =>
      current?.anchor === anchor && current.logo === logo
        ? current
        : { logo, anchor },
    );
  }, []);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setShown(null);
  }, []);
  const hideSoon = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(null), HIDE_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return useMemo(
    () => ({ shown, show, hide, hideSoon }),
    [shown, show, hide, hideSoon],
  );
};

export const LogoBadgeProvider = BadgeContext.Provider;

/** Whether the screen has no pointer to hover with (a phone, a tablet). */
export const isTouchScreen = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(hover: none)').matches;

/** The logo in its badge: every logo as big as the others, small images
 * enlarged. */
const BadgeLogo = ({ src }: { src: string }) => {
  const shape = useLogoScale(src);
  return (
    <img
      ref={shape.ref}
      onLoad={shape.onLoad}
      src={src}
      alt=""
      draggable={false}
      referrerPolicy="no-referrer"
      style={{
        display: 'block',
        height: Math.round(BADGE_LOGO_PX * shape.scale),
        width: 'auto',
        maxWidth: '100%',
        objectFit: 'contain',
      }}
    />
  );
};

/** The badge shown, above its logo, or under it near the top. */
export const LogoBadge = ({ controls }: { controls: BadgeControls }) => {
  const { t } = useTranslation();
  const { shown, hide, hideSoon, show } = controls;
  const badge = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{
    top: number;
    left: number;
    below: boolean;
  }>();

  useLayoutEffect(() => {
    if (!shown) {
      setPosition(undefined);
      return;
    }
    const place = () => {
      if (!shown.anchor.isConnected) {
        hide();
        return;
      }
      const rect = shown.anchor.getBoundingClientRect();
      const width = badge.current?.offsetWidth ?? 280;
      const height = badge.current?.offsetHeight ?? 0;
      const below = rect.top - height - 10 < 8;
      const left = Math.max(
        8,
        Math.min(
          rect.left + rect.width / 2 - width / 2,
          window.innerWidth - width - 8,
        ),
      );
      setPosition({
        top: below ? rect.bottom + 10 : rect.top - height - 10,
        left,
        below,
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    // placed again once its logo has loaded and it has its full size, so
    // that it never comes over the logo it is of
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    if (badge.current) {
      observer?.observe(badge.current);
    }
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      observer?.disconnect();
    };
  }, [shown, hide]);

  // a tap, or Escape, elsewhere closes it
  useEffect(() => {
    if (!shown) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!badge.current?.contains(target) && !shown.anchor.contains(target)) {
        hide();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        hide();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [shown, hide]);

  if (!shown || typeof document === 'undefined') {
    return null;
  }
  const { logo } = shown;

  return createPortal(
    <div
      ref={badge}
      data-testid="logos-badge"
      // what it says is read out with the logo (aria-description)
      aria-hidden
      onMouseEnter={() => show(logo, shown.anchor)}
      onMouseLeave={() => {
        if (!isTouchScreen()) {
          hideSoon();
        }
      }}
      style={{
        position: 'fixed',
        zIndex: 2000,
        top: position?.top ?? -9999,
        left: position?.left ?? -9999,
        // as wide as the name on one line, between 300 and 440 pixels:
        // the logo and the introduction take the width they are given
        width: 'max-content',
        minWidth: 'min(300px, calc(100vw - 16px))',
        maxWidth: 'min(440px, calc(100vw - 16px))',
        boxSizing: 'border-box',
        padding: '12px 14px',
        background: 'var(--c--contextuals--background--surface--primary, #fff)',
        color: 'var(--c--contextuals--content--semantic--neutral--primary)',
        border: '1px solid var(--c--contextuals--border--surface--primary)',
        borderRadius: 10,
        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.16)',
        fontSize: 14,
        lineHeight: 1.45,
        textAlign: 'left',
        overflowWrap: 'anywhere',
      }}
    >
      {/* the logo again, bigger */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: Math.round(BADGE_LOGO_PX * MAX_LOGO_SCALE) + 24,
          padding: 12,
          marginBottom: 10,
          boxSizing: 'border-box',
          contain: 'inline-size',
          borderRadius: 8,
          background:
            'var(--c--contextuals--background--surface--secondary, #f6f6f6)',
        }}
      >
        <BadgeLogo src={logo.src} />
      </div>
      {logo.name && (
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 2 }}>
          {logo.name}
        </div>
      )}
      {logo.about && (
        <div
          style={{
            color:
              'var(--c--contextuals--content--semantic--neutral--secondary)',
            whiteSpace: 'pre-line',
            contain: 'inline-size',
          }}
        >
          {logo.about}
        </div>
      )}
      {logo.href && (
        <a
          href={logo.href}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={-1}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            marginTop: logo.name || logo.about ? 8 : 0,
            fontWeight: 600,
            color: 'var(--c--contextuals--content--semantic--brand--primary)',
            textDecoration: 'none',
          }}
          title={t('Official website', {
            description: 'Link to the website of who a logo is of',
          })}
        >
          {siteName(logo.href)}
          <span aria-hidden className="material-icons" style={{ fontSize: 16 }}>
            open_in_new
          </span>
        </a>
      )}
    </div>,
    document.body,
  );
};
