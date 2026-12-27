import React, { useEffect, useState } from 'react';
import { Award, Coins, Flame, ShoppingBag, TrendingUp, Trophy, Zap } from 'lucide-react';
import {
  ACHIEVEMENTS,
  formatDurationHms,
  formatDurationShort,
  getLevelProgress,
  getRankLabel,
} from '../lib/gamification';
import { useLanguage } from '../lib/i18n';
import { AvatarWithFrame } from '../components/AvatarWithFrame';
import { AnimatedNumber, ProgressRing } from '../components/ui/MotionPrimitives';
import type {
  AchievementClaim,
  Challenge,
  CoinTransaction,
  PlayerProfile,
  RankTier,
  StudySessionRecord,
  XpTransaction,
} from '../types/gamification';
import type { PageId } from '../types/database';

interface ProgressionPageProps {
  profile: PlayerProfile | null;
  xpHistory: XpTransaction[];
  coinHistory: CoinTransaction[];
  claims: AchievementClaim[];
  studySessions: StudySessionRecord[];
  challenges: Challenge[];
  streaks: {
    habits: { current: number; longest: number };
    study: { current: number; longest: number };
    workouts: { current: number; longest: number };
    overall: { current: number; longest: number };
  };
  onNavigate: (page: PageId) => void;
}

const RANK_MILESTONES: Array<{ key: RankTier; minLevel: number }> = [
  { key: 'beginner', minLevel: 1 },
  { key: 'apprentice', minLevel: 10 },
  { key: 'disciplined', minLevel: 25 },
  { key: 'elite', minLevel: 45 },
  { key: 'master', minLevel: 70 },
  { key: 'legend', minLevel: 90 },
];

export const ProgressionPage: React.FC<ProgressionPageProps> = ({
  profile,
  xpHistory,
  coinHistory,
  claims,
  studySessions,
  challenges,
  streaks,
  onNavigate,
}) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';

  const [ledgerTab, setLedgerTab] = useState<'xp' | 'coins'>('xp');
  const [nowTick, setNowTick] = useState(Date.now());

  useEffect(() => {
    if (!profile?.activeXpBoostEndsAt && !profile?.activeCoinsBoostEndsAt) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [profile?.activeXpBoostEndsAt, profile?.activeCoinsBoostEndsAt]);

  if (!profile) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="h-56 animate-pulse rounded-2xl border border-white/[0.08] bg-[#141418]/75" />
      </div>
    );
  }

  const lvl = getLevelProgress(profile.xpTotal);
  const xpBoostSec =
    profile.activeXpBoostEndsAt && profile.activeXpBoostEndsAt > nowTick
      ? Math.floor((profile.activeXpBoostEndsAt - nowTick) / 1000)
      : 0;
  const coinBoostSec =
    profile.activeCoinsBoostEndsAt && profile.activeCoinsBoostEndsAt > nowTick
      ? Math.floor((profile.activeCoinsBoostEndsAt - nowTick) / 1000)
      : 0;

  const totalStudySec = studySessions.reduce((a, s) => a + s.durationSeconds, 0);
  const completedChallenges = challenges.filter((c) => c.status === 'completed').length;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-400">
            {ar ? 'سلم التقدم والرتب' : 'Player Progression'}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {ar ? 'التقدم وملف اللاعب' : 'Progression & Rank'}
          </h1>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('achievements')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.03] px-4 text-xs font-medium text-zinc-100 transition-colors hover:border-white/25 hover:bg-white/[0.08] whitespace-nowrap"
          >
            <Award className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
            {ar ? 'الإنجازات' : 'Achievements'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('store')}
            className="btn-crimson inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white whitespace-nowrap"
          >
            <ShoppingBag className="h-4 w-4" />
            {ar ? 'المتجر' : 'Store'}
          </button>
        </div>
      </header>

      {/* Monumental Level & Rank Hero */}
      <section className="relative overflow-hidden rounded-2xl surface-crimson p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 start-1/4 h-72 w-72 rounded-full opacity-20 blur-3xl crimson-glow-pulse"
          style={{ background: 'radial-gradient(circle, var(--md-accent, #dc2626), transparent 70%)' }}
        />

        <div className="relative z-10 flex flex-col items-center gap-7 lg:flex-row lg:items-center lg:justify-between">
          {/* Player Identity */}
          <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-start">
            <AvatarWithFrame
              displayName={profile.displayName}
              photoURL={profile.photoURL}
              avatarId={profile.equippedAvatar}
              frameId={profile.equippedFrame}
              size="xl"
            />
            <div className="min-w-0">
              <h2 className="truncate text-2xl font-bold text-white sm:text-3xl">{profile.displayName}</h2>
              <p className="mt-1 flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-300 sm:justify-start">
                <span dir="ltr" className="font-mono text-zinc-200">
                  {profile.username ? `@${profile.username}` : ar ? 'لم يُحدد اسم مستخدم' : 'No username set'}
                </span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span className="font-medium text-white">{getRankLabel(lvl.rank, lang)}</span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>{profile.profileVisibility === 'public' ? (ar ? 'عام' : 'Public') : (ar ? 'خاص' : 'Private')}</span>
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-4 sm:justify-start">
                <div className="flex items-center gap-2">
                  <Coins className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                  <span className="font-mono text-lg font-bold text-white">
                    <AnimatedNumber value={profile.coins} />
                  </span>
                  <span className="text-xs text-zinc-400">{ar ? 'عملة' : 'Coins'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="h-9 rounded-xl border border-white/[0.14] bg-white/[0.05] px-4 text-xs font-medium text-white transition-colors hover:border-[var(--md-accent,#dc2626)] hover:bg-white/[0.1]"
                >
                  {ar ? 'تعديل الملف الشخصي' : 'Edit Profile'}
                </button>
              </div>
            </div>
          </div>

          {/* Monumental Progress Ring */}
          <div className="flex flex-col items-center gap-3 shrink-0">
            <ProgressRing value={lvl.pct} size={156} strokeWidth={10} glow>
              <span className="text-[11px] font-medium text-zinc-400">{ar ? 'المستوى' : 'Level'}</span>
              <span className="font-mono text-4xl font-bold leading-none text-white">
                <AnimatedNumber value={lvl.level} />
              </span>
              <span className="mt-1 font-mono text-[11px] tabular-nums text-[var(--md-accent,#dc2626)]">
                {lvl.pct}%
              </span>
            </ProgressRing>
            <p className="font-mono text-xs tabular-nums text-zinc-300 text-center">
              {lvl.level >= 100
                ? ar ? 'أعلى مستوى' : 'Max Level'
                : ar
                  ? `${lvl.xpToNext.toLocaleString()} XP للمستوى ${lvl.level + 1}`
                  : `${lvl.xpToNext.toLocaleString()} XP to Level ${lvl.level + 1}`}
            </p>
          </div>
        </div>

        {/* XP Summary Line & Active Boosts */}
        <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.1] pt-4 text-xs">
          <span className="inline-flex items-center gap-2 font-medium text-zinc-200">
            <TrendingUp className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
            <span className="font-mono tabular-nums text-white">{lvl.xpTotal.toLocaleString()} XP</span>
            <span className="text-zinc-400">{ar ? 'الإجمالي الدائم' : 'Lifetime XP'}</span>
          </span>

          {(xpBoostSec > 0 || coinBoostSec > 0) && (
            <div className="flex flex-wrap gap-3">
              {xpBoostSec > 0 && (
                <div className="inline-flex items-center gap-2 text-white">
                  <Zap className="h-3.5 w-3.5 text-[var(--md-accent,#dc2626)]" />
                  <span>{ar ? 'مضاعفة XP' : '2x XP'}</span>
                  <span className="font-mono tabular-nums text-zinc-300">{formatDurationHms(xpBoostSec)}</span>
                </div>
              )}
              {coinBoostSec > 0 && (
                <div className="inline-flex items-center gap-2 text-white">
                  <Coins className="h-3.5 w-3.5 text-zinc-200" />
                  <span>{ar ? 'مضاعفة العملات' : '2x Coins'}</span>
                  <span className="font-mono tabular-nums text-zinc-300">{formatDurationHms(coinBoostSec)}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Rank Milestone Track */}
      <section className="mt-7 surface-obsidian rounded-2xl p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-white">
            {ar ? 'مسار الرتب' : 'Rank Milestones'}
          </h2>
          <span className="font-mono text-xs tabular-nums text-zinc-400">
            {getRankLabel(lvl.rank, lang)}
          </span>
        </div>

        <div className="mt-6 overflow-x-auto pb-1">
          <div className="relative grid min-w-[540px] grid-cols-6 gap-2">
            {/* Base track hairline */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-3.5 start-[8%] end-[8%] h-[2px] bg-white/[0.1]"
            />
            {RANK_MILESTONES.map((step) => {
              const reached = lvl.level >= step.minLevel;
              const isCurrent = lvl.rank === step.key;
              return (
                <div key={step.key} className="relative z-10 flex flex-col items-center text-center">
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-full border font-mono text-[10px] font-bold tabular-nums transition-all ${
                      isCurrent
                        ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)] text-white shadow-[0_0_18px_rgba(220,38,38,0.65)] scale-110'
                        : reached
                          ? 'border-white/50 bg-white text-black'
                          : 'border-white/[0.14] bg-[#141418] text-zinc-500'
                    }`}
                  >
                    {step.minLevel}
                  </div>
                  <p
                    className={`mt-2.5 text-xs font-medium whitespace-nowrap ${
                      isCurrent ? 'text-white' : reached ? 'text-zinc-200' : 'text-zinc-500'
                    }`}
                  >
                    {getRankLabel(step.key, lang)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-500">
                    Lv {step.minLevel}+
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Hairline-divided 4-Column Streak Telemetry Bar */}
      <section className="mt-7 grid grid-cols-2 divide-y divide-white/[0.08] border-y border-white/[0.08] sm:grid-cols-4 sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse">
        <div className="py-5 pe-4 sm:px-5 sm:first:ps-0">
          <p className="text-xs text-zinc-400">{ar ? 'سلسلة العادات' : 'Habit Streak'}</p>
          <p className="mt-1.5 flex items-center gap-2 font-mono text-3xl font-bold text-white">
            <Flame className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
            <AnimatedNumber value={streaks.habits.current} />
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
            {ar ? `الأطول: ${streaks.habits.longest}` : `Best: ${streaks.habits.longest}`}
          </p>
        </div>

        <div className="py-5 ps-4 sm:px-5">
          <p className="text-xs text-zinc-400">{ar ? 'سلسلة الدراسة' : 'Study Streak'}</p>
          <p className="mt-1.5 font-mono text-3xl font-bold text-white">
            <AnimatedNumber value={streaks.study.current} />
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
            {formatDurationShort(totalStudySec, lang)}
          </p>
        </div>

        <div className="py-5 pe-4 sm:px-5">
          <p className="text-xs text-zinc-400">{ar ? 'سلسلة التمارين' : 'Workout Streak'}</p>
          <p className="mt-1.5 font-mono text-3xl font-bold text-white">
            <AnimatedNumber value={streaks.workouts.current} />
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
            {ar ? `الأطول: ${streaks.workouts.longest}` : `Best: ${streaks.workouts.longest}`}
          </p>
        </div>

        <div className="py-5 ps-4 sm:px-5 sm:last:pe-0">
          <p className="text-xs text-zinc-400">{ar ? 'التحديات والإنجازات' : 'Challenges & Claims'}</p>
          <p className="mt-1.5 flex items-center gap-2 font-mono text-3xl font-bold text-white">
            <Trophy className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
            <span className="tabular-nums">{completedChallenges}</span>
            <span className="text-zinc-600">/</span>
            <span className="tabular-nums">{claims.length}</span>
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
            {ar ? `${profile.earnedBadges.length} أوسمة` : `${profile.earnedBadges.length} badges`}
          </p>
        </div>
      </section>

      {/* Earned Badges & Recent Achievements Split */}
      <section className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div>
          <h2 className="border-b border-white/[0.09] pb-3 text-sm font-semibold text-white">
            {ar ? 'الأوسمة المفتوحة' : 'Unlocked Badges'}
          </h2>
          {profile.earnedBadges.length === 0 ? (
            <p className="py-8 text-sm text-zinc-500">
              {ar ? 'أكمل الإنجازات لفتح الأوسمة وعرضها في ملفك.' : 'Claim achievements to unlock profile badges.'}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-white/[0.06]">
              {profile.earnedBadges.map((bid) => (
                <li key={bid} className="flex items-center gap-3 py-2.5 text-sm text-zinc-100">
                  <Award className="h-4 w-4 shrink-0 text-[var(--md-accent,#dc2626)]" />
                  <span className="font-mono text-xs">{bid}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h2 className="border-b border-white/[0.09] pb-3 text-sm font-semibold text-white">
            {ar ? 'أحدث الإنجازات المستلمة' : 'Recent Achievements'}
          </h2>
          {claims.length === 0 ? (
            <p className="py-8 text-sm text-zinc-500">
              {ar ? 'لم تستلم أي إنجاز بعد.' : 'No claimed achievements yet.'}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-white/[0.06]">
              {claims.slice(-5).reverse().map((c) => {
                const def = ACHIEVEMENTS.find((a) => a.id === c.achievementId);
                return (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="truncate text-zinc-100">
                      {def ? (ar ? def.titleAr : def.titleEn) : c.achievementId}
                    </span>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-400">
                      +{c.xpAwarded} XP · +{c.coinsAwarded}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Tabular Rewards Ledger (XP & Coins) */}
      <section className="mt-9 surface-obsidian rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <h2 className="text-sm font-semibold text-white">
            {ar ? 'سجل المكافآت والعمليات' : 'Rewards Ledger'}
          </h2>
          <div className="flex rounded-xl border border-white/[0.08] bg-[#0e0e12] p-1 text-xs">
            <button
              type="button"
              onClick={() => setLedgerTab('xp')}
              className={`rounded-lg px-3.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                ledgerTab === 'xp' ? 'bg-[var(--md-accent,#dc2626)] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              XP · {xpHistory.length}
            </button>
            <button
              type="button"
              onClick={() => setLedgerTab('coins')}
              className={`rounded-lg px-3.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                ledgerTab === 'coins' ? 'bg-[var(--md-accent,#dc2626)] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {ar ? 'العملات' : 'Coins'} · {coinHistory.length}
            </button>
          </div>
        </div>

        {ledgerTab === 'xp' ? (
          xpHistory.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-500">
              {ar ? 'لا توجد معاملات XP بعد.' : 'No XP transactions yet.'}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-white/[0.06]">
              {xpHistory.slice(0, 30).map((tx) => (
                <li
                  key={tx.id}
                  className="flex items-center justify-between gap-4 py-3 text-sm transition-colors hover:bg-white/[0.02]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-zinc-100">{tx.description}</p>
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-zinc-500">
                      {tx.createdAt.slice(0, 10)}
                      {tx.multiplier > 1 ? ` · ${tx.multiplier}x` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                      tx.amount >= 0 ? 'text-white' : 'text-red-400'
                    }`}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} XP
                  </span>
                </li>
              ))}
            </ul>
          )
        ) : coinHistory.length === 0 ? (
          <p className="py-12 text-center text-sm text-zinc-500">
            {ar ? 'لا توجد معاملات عملات بعد.' : 'No Coin transactions yet.'}
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-white/[0.06]">
            {coinHistory.slice(0, 30).map((tx) => (
              <li
                key={tx.id}
                className="flex items-center justify-between gap-4 py-3 text-sm transition-colors hover:bg-white/[0.02]"
              >
                <div className="min-w-0">
                  <p className="truncate text-zinc-100">{tx.description}</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-zinc-500">
                    {tx.createdAt.slice(0, 10)}
                    {tx.multiplier > 1 ? ` · ${tx.multiplier}x` : ''}
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                    tx.amount >= 0 ? 'text-white' : 'text-red-400'
                  }`}
                >
                  {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
