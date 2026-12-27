import React from 'react';
import { THEME_IMAGE_MAP } from '../lib/gamification';
import type { ThemeId } from '../types/gamification';

interface AppBackgroundProps {
  /** 'hero' keeps the dial crisp and vivid (Home / Auth); 'content' softens it for dense reading views */
  intensity?: 'hero' | 'content';
  /** Offsets the background center on desktop so it aligns with the main viewport next to the sidebar */
  offsetForSidebar?: boolean;
  /** Optional equipped theme to activate custom uploaded background artwork */
  themeId?: ThemeId;
}

export const AppBackground: React.FC<AppBackgroundProps> = ({
  intensity = 'content',
  offsetForSidebar = false,
  themeId,
}) => {
  const isHero = intensity === 'hero';
  const useCustomBg =
    themeId === 'dashboard_cyber' ||
    themeId === 'animated_crimson' ||
    themeId === 'profile_crimson' ||
    themeId === 'rare_cavern';
  const customBgUrl = useCustomBg && themeId ? THEME_IMAGE_MAP[themeId] : null;
  const isAnimated = themeId === 'animated_crimson';

  return (
    <div
      aria-hidden="true"
      style={{ backgroundColor: 'var(--md-bg, #141418)' }}
      className={`pointer-events-none fixed inset-0 z-0 select-none overflow-hidden transition-opacity duration-500 ${
        offsetForSidebar ? 'lg:ms-64' : ''
      }`}
    >
      {customBgUrl ? (
        <img
          src={customBgUrl}
          alt=""
          decoding="async"
          className={`h-full w-full object-cover object-center transition-[opacity,transform,filter] duration-500 ${
            isAnimated ? 'animate-bg-float' : ''
          } ${
            isHero
              ? 'opacity-[0.72] brightness-[1.05]'
              : 'opacity-[0.42] blur-[1px] brightness-[0.95]'
          }`}
        />
      ) : (
        <picture className="block h-full w-full">
          <source media="(min-width: 768px)" srcSet="./assets/aistudio/bg-desktop.webp" type="image/webp" />
          <source media="(min-width: 768px)" srcSet="./assets/aistudio/image_e2bee24d.png" type="image/png" />
          <source srcSet="./assets/aistudio/bg-mobile.webp" type="image/webp" />
          <img
            src="./assets/aistudio/image_4e427d12.png"
            alt=""
            decoding="async"
            fetchPriority="high"
            className={`h-full w-full object-cover object-center transition-[opacity,transform,filter] duration-500 ${
              isHero
                ? 'scale-[1.02] brightness-[1.08] opacity-[0.68] sm:opacity-[0.76]'
                : 'scale-[1.04] brightness-[1.04] opacity-[0.40] blur-[1.5px] sm:opacity-[0.46]'
            }`}
          />
        </picture>
      )}

      {/* Dynamic theme overlay preserving contrast */}
      <div
        style={{ background: 'var(--md-overlay)' }}
        className="absolute inset-0 transition-opacity duration-500"
      />
      <div
        style={{
          background:
            'linear-gradient(to bottom, color-mix(in srgb, var(--md-bg, #141418) 52%, transparent), transparent 45%, color-mix(in srgb, var(--md-bg, #141418) 70%, transparent))',
        }}
        className="absolute inset-0"
      />
    </div>
  );
};
