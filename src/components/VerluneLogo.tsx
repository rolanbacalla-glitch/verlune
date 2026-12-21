export const VERLUNE_BRAND_WORDMARK_SRC = '/verlune-wordmark.png';
export const VERLUNE_SPLASH_SVG_SRC = '/splash-screen.svg';

/** Branch the bundle was built from. `main` (production / verlune.stream) gets black; `dev` (dev.verlune.stream) gets red. */
const BUILD_BRANCH = typeof __VERLUNE_BRANCH__ === 'string' ? __VERLUNE_BRANCH__ : 'dev';
const IS_DEV_HOST =
  typeof window !== 'undefined' && /^dev\.verlune\.stream$/i.test(window.location.hostname);
const IS_PROD_HOST =
  typeof window !== 'undefined' &&
  /(^|\.)verlune\.stream$/i.test(window.location.hostname) &&
  !IS_DEV_HOST;
export const IS_MAIN_BUILD = IS_DEV_HOST ? false : IS_PROD_HOST || BUILD_BRANCH === 'main';

export const VERLUNE_BRAND_MARK_SRC = IS_MAIN_BUILD ? '/verlune-mark-black.svg' : '/verlune-mark.svg';

const LOGO_SURFACE = IS_MAIN_BUILD
  ? 'bg-[#09090B] ring-1 ring-zinc-500/40 shadow-[0_6px_18px_rgba(0,0,0,0.55)]'
  : 'bg-[#991B1B] ring-1 ring-red-400/50 shadow-[0_6px_18px_rgba(185,28,28,0.5)]';

interface VerluneLogoProps {
  variant?: 'wordmark' | 'mark';
  className?: string;
  alt?: string;
}

export function VerluneLogo({
  variant = 'mark',
  className = variant === 'wordmark' ? 'h-8' : 'h-8 w-8',
  alt = 'Verlune',
}: VerluneLogoProps) {
  if (variant === 'wordmark') {
    return (
      <span
        data-logo-theme={IS_MAIN_BUILD ? 'black' : 'red'}
        className={`verlune-logo relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl px-3 py-1.5 ${LOGO_SURFACE} ${className}`}
      >
        <img
          src={VERLUNE_BRAND_WORDMARK_SRC}
          alt={alt}
          width={250}
          height={51}
          decoding="async"
          draggable={false}
          className="h-full w-auto max-w-full object-contain object-center select-none"
        />
      </span>
    );
  }

  return (
    <span
      data-logo-theme={IS_MAIN_BUILD ? 'black' : 'red'}
      className={`verlune-logo relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl ${LOGO_SURFACE} ${className}`}
    >
      <img
        src={VERLUNE_BRAND_MARK_SRC}
        alt={alt}
        width={192}
        height={192}
        decoding="async"
        draggable={false}
        className="h-full w-full object-cover object-center select-none"
      />
    </span>
  );
}
