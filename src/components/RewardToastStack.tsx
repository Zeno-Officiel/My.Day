import React from 'react';
import { Award, Coins, ShoppingBag, TrendingUp, X, Zap } from 'lucide-react';
import {
  ACHIEVEMENT_UNLOCK_EFFECT_URL,
  HABIT_COMPLETE_EFFECT_URL,
  LEVEL_UP_EFFECT_URL,
} from '../lib/gamification';
import type { RewardToast } from '../types/gamification';

interface RewardToastStackProps {
  toasts: RewardToast[];
  onDismiss: (id: string) => void;
}

export const RewardToastStack: React.FC<RewardToastStackProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 end-4 z-50 flex w-[calc(100vw-2rem)] max-w-xs flex-col gap-2.5 sm:bottom-6 sm:end-6"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.kind === 'level_up'
            ? TrendingUp
            : toast.kind === 'achievement'
            ? Award
            : toast.kind === 'coins'
            ? Coins
            : toast.kind === 'purchase'
            ? ShoppingBag
            : Zap;

        const accent =
          toast.kind === 'level_up'
            ? 'border-[var(--md-accent,#dc2626)]/70 text-white'
            : toast.kind === 'achievement'
            ? 'border-white/40 text-white'
            : toast.kind === 'boost'
            ? 'border-[var(--md-accent,#dc2626)]/55 text-red-300'
            : 'border-red-600/60 text-red-400';

        const effectImg =
          toast.kind === 'level_up'
            ? LEVEL_UP_EFFECT_URL
            : toast.kind === 'achievement'
            ? ACHIEVEMENT_UNLOCK_EFFECT_URL
            : toast.kind === 'xp'
            ? HABIT_COMPLETE_EFFECT_URL
            : null;

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-3 rounded-xl border bg-[#16161d]/95 p-3 shadow-[0_14px_38px_rgba(0,0,0,0.65)] backdrop-blur-xl animate-fade-rise ${accent}`}
          >
            {effectImg ? (
              <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-red-500/40 bg-black shadow-[0_0_16px_rgba(220,38,38,0.4)]">
                <img
                  src={effectImg}
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <Icon className="h-5 w-5 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">{toast.title}</p>
              {toast.subtitle && (
                <p className="mt-0.5 truncate text-xs text-zinc-300">{toast.subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss"
              className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
