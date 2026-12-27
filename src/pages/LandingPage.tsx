import React, { useState } from 'react';

interface LandingPageProps {
  onEnter: () => void;
}

const PARTICLES = [
  { id: 1, left: '12%', bottom: '14%', size: 3, delay: '0s', duration: '15s', drift: '18px' },
  { id: 2, left: '19%', bottom: '28%', size: 2, delay: '3.2s', duration: '18s', drift: '-12px' },
  { id: 3, left: '24%', bottom: '8%', size: 3, delay: '6.4s', duration: '16s', drift: '14px' },
  { id: 4, left: '31%', bottom: '22%', size: 2, delay: '1.5s', duration: '20s', drift: '10px' },
  { id: 5, left: '42%', bottom: '12%', size: 2.5, delay: '8.1s', duration: '17s', drift: '-10px' },
  { id: 6, left: '53%', bottom: '9%', size: 3, delay: '4.6s', duration: '19s', drift: '12px' },
  { id: 7, left: '61%', bottom: '19%', size: 2, delay: '10.2s', duration: '15s', drift: '-16px' },
  { id: 8, left: '69%', bottom: '11%', size: 3.5, delay: '2.1s', duration: '18s', drift: '-14px' },
  { id: 9, left: '75%', bottom: '25%', size: 2, delay: '7.3s', duration: '16s', drift: '16px' },
  { id: 10, left: '82%', bottom: '15%', size: 3, delay: '5.2s', duration: '14s', drift: '-18px' },
  { id: 11, left: '87%', bottom: '32%', size: 2, delay: '9.4s', duration: '21s', drift: '-10px' },
  { id: 12, left: '48%', bottom: '26%', size: 2, delay: '11.5s', duration: '19s', drift: '8px' },
] as const;

export const LandingPage: React.FC<LandingPageProps> = ({ onEnter }) => {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <div
      dir="ltr"
      className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-[#0a0607]"
    >
      {/* Layer 1: Provided full-screen background image with slow cinematic motion */}
      {!imageFailed && (
        <img
          src="./assets/aistudio/image_598ff930.png"
          alt=""
          aria-hidden="true"
          onError={() => setImageFailed(true)}
          className="landing-ken-burns pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
        />
      )}

      {/* Layer 2: Subtle crimson atmospheric lighting & slow sweep */}
      <div
        aria-hidden="true"
        className="landing-light-sweep pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 46% 38% at 18% 42%, rgba(220, 38, 38, 0.24), transparent 72%), radial-gradient(ellipse 46% 38% at 82% 42%, rgba(185, 28, 28, 0.24), transparent 72%)',
        }}
      />

      <div
        aria-hidden="true"
        className="landing-beam-drift pointer-events-none absolute -inset-y-10 -left-1/4 w-[65%] mix-blend-screen"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(220, 38, 38, 0.08) 46%, rgba(239, 68, 68, 0.14) 50%, rgba(220, 38, 38, 0.06) 56%, transparent 100%)',
        }}
      />

      {/* Layer 3: Gentle breathing crimson glow near center horizon */}
      <div
        aria-hidden="true"
        className="landing-atmo-glow pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 52% 26% at 50% 82%, rgba(185, 28, 28, 0.28), transparent 72%), radial-gradient(ellipse 36% 24% at 50% 48%, rgba(220, 38, 38, 0.14), transparent 74%)',
        }}
      />

      {/* Layer 4: Subtle slowly drifting red particles */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {PARTICLES.map((p) => (
          <span
            key={p.id}
            className="landing-particle absolute rounded-full bg-red-500/80"
            style={
              {
                left: p.left,
                bottom: p.bottom,
                width: `${p.size}px`,
                height: `${p.size}px`,
                boxShadow: '0 0 8px rgba(239, 68, 68, 0.85)',
                animationDelay: p.delay,
                animationDuration: p.duration,
                '--p-drift': p.drift,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Layer 5: Subtle dark scrim for crisp readability */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 50% 50%, rgba(8, 4, 5, 0.24) 0%, rgba(8, 4, 5, 0.56) 72%, rgba(5, 2, 3, 0.78) 100%)',
        }}
      />

      {/* Foreground: ONLY MY DAY title + ENTER DASHBOARD button */}
      <div className="landing-entry relative z-10 flex flex-col items-center justify-center px-6 text-center">
        <h1
          className="landing-title-float font-display font-bold uppercase leading-none text-white select-none whitespace-nowrap"
          style={{
            fontSize: 'clamp(3.25rem, 11vw, 7.5rem)',
            letterSpacing: '0.2em',
            textIndent: '0.2em',
          }}
        >
          <span>MY </span>
          <span className="text-white drop-shadow-[0_0_26px_rgba(220,38,38,0.65)]">DAY</span>
        </h1>

        <button
          type="button"
          onClick={onEnter}
          className="mt-10 inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border border-red-600/80 bg-[#0d0708]/55 px-9 py-3.5 font-display text-xs font-semibold uppercase text-white shadow-[0_0_24px_rgba(220,38,38,0.28),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-sm transition-all duration-300 ease-out hover:-translate-y-0.5 hover:border-red-500 hover:bg-red-950/45 hover:shadow-[0_0_38px_rgba(220,38,38,0.5),inset_0_1px_0_rgba(255,255,255,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0607] active:translate-y-0 active:scale-[0.98] sm:mt-12 sm:text-sm whitespace-nowrap"
          style={{
            letterSpacing: '0.22em',
            textIndent: '0.22em',
          }}
        >
          ENTER DASHBOARD
        </button>
      </div>
    </div>
  );
};
