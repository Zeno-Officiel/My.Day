import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Check,
  Coins,
  Dumbbell,
  Flame,
  ShoppingBag,
  Swords,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  formatDurationHms,
  formatDurationShort,
  getLevelProgress,
  getRankLabel,
} from '../lib/gamification';
import { formatDisplayDate, isHabitScheduledOn } from '../lib/dates';
import { useLanguage } from '../lib/i18n';
import { AvatarWithFrame } from '../components/AvatarWithFrame';
import { AnimatedNumber, ProgressRing } from '../components/ui/MotionPrimitives';
import type { Habit, HabitCompletion, PageId, WorkoutSession } from '../types/database';
import type {
  ChallengeInvitation,
  PlayerProfile,
  StudyRoomInvitation,
  StudySessionRecord,
} from '../types/gamification';

interface HomePageProps {
  todayStr: string;
  photoURL?: string | null;
  profile: PlayerProfile | null;
  habits: Habit[];
  completions: HabitCompletion[];
  workoutSessions: WorkoutSession[];
  studySessions: StudySessionRecord[];
  streaks: {
    habits: { current: number; longest: number };
    study: { current: number; longest: number };
    workouts: { current: number; longest: number };
    overall: { current: number; longest: number };
  };
  pendingChallengeInvites: ChallengeInvitation[];
  pendingStudyInvites: StudyRoomInvitation[];
  claimableAchievementsCount: number;
  onNavigate: (page: PageId) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  todayStr,
  photoURL,
  profile,
  habits,
  completions,
  workoutSessions,
  studySessions,
  streaks,
  pendingChallengeInvites,
  pendingStudyInvites,
  claimableAchievementsCount,
  onNavigate,
}) => {
  const { lang, isRtl } = useLanguage();
  const ar = lang === 'ar';
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const hasBoost =
      (profile?.activeXpBoostEndsAt ?? 0) > Date.now() ||
      (profile?.activeCoinsBoostEndsAt ?? 0) > Date.now();
    if (!hasBoost) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [profile?.activeXpBoostEndsAt, profile?.activeCoinsBoostEndsAt]);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return ar ? 'صباح الانضباط' : 'Good morning';
    if (hour < 18) return ar ? 'مساء التركيز' : 'Good afternoon';
    return ar ? 'مساء الإنجاز' : 'Good evening';
  }, [ar]);

  const progress = profile ? getLevelProgress(profile.xpTotal) : null;
  const xpBoostSec = profile?.activeXpBoostEndsAt
    ? Math.max(0, Math.floor((profile.activeXpBoostEndsAt - nowMs) / 1000))
    : 0;
  const coinBoostSec = profile?.activeCoinsBoostEndsAt
    ? Math.max(0, Math.floor((profile.activeCoinsBoostEndsAt - nowMs) / 1000))
    : 0;

  const todayHabits = useMemo(() => {
    const scheduled = habits.filter((h) => isHabitScheduledOn(h, todayStr));
    const completedIds = new Set(
      completions.filter((c) => c.completed_date === todayStr).map((c) => c.habit_id)
    );
    const done = scheduled.filter((h) => completedIds.has(h.id)).length;
    const pct = scheduled.length > 0 ? Math.round((done / scheduled.length) * 100) : 0;
    const preview = scheduled.slice(0, 4).map((h) => ({
      id: h.id,
      name: h.name,
      done: completedIds.has(h.id),
    }));
    return { scheduled: scheduled.length, done, pct, preview };
  }, [habits, completions, todayStr]);

  const todayStudy = useMemo(() => {
    const list = studySessions.filter((s) => s.dateStr === todayStr);
    const seconds = list.reduce((sum, s) => sum + s.durationSeconds, 0);
    return { count: list.length, seconds };
  }, [studySessions, todayStr]);

  const workoutSummary = useMemo(() => {
    const completed = workoutSessions.filter((s) => s.status === 'completed');
    const today = completed.filter((s) => (s.completed_at ?? s.started_at).slice(0, 10) === todayStr).length;
    return { today, total: completed.length };
  }, [workoutSessions, todayStr]);

  const pendingInvitesTotal = pendingChallengeInvites.length + pendingStudyInvites.length;

  return (
    <section
      className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10"
      aria-label="My Day Dashboard"
    >
      {/* ASYMMETRIC COMMAND CENTER HERO */}
      <div className="surface-obsidian relative overflow-hidden rounded-3xl p-6 sm:p-8 lg:p-10">
        {/* Ambient crimson lighting */}
        <div
          aria-hidden="true"
          className="crimson-glow-pulse pointer-events-none absolute -top-24 -end-20 h-72 w-72 rounded-full opacity-55 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(220,38,38,0.34), transparent 70%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px crimson-hairline opacity-60"
        />

        <div className="relative z-10 flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Personalized Welcome & Identity */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5 font-medium uppercase tracking-[0.18em] text-[var(--md-accent,#dc2626)]">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--md-accent,#dc2626)]" />
                {greeting}
              </span>
              <span className="text-zinc-700">/</span>
              <span className="font-mono text-zinc-400">{formatDisplayDate(todayStr, lang)}</span>
            </div>

            <div className="mt-4 flex items-center gap-4">
              {profile && (
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="shrink-0 transition-transform duration-200 hover:scale-105 focus-crimson rounded-full"
                >
                  <AvatarWithFrame
                    displayName={profile.displayName}
                    photoURL={profile.photoURL ?? photoURL}
                    avatarId={profile.equippedAvatar}
                    frameId={profile.equippedFrame}
                    size="lg"
                  />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="truncate font-display text-2xl font-semibold tracking-tight text-white sm:text-4xl">
                  {profile?.displayName ?? 'MY DAY'}
                </h1>
                {profile && progress && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs sm:text-sm text-zinc-400">
                    {profile.username && (
                      <span dir="ltr" className="font-mono text-zinc-300">
                        @{profile.username}
                      </span>
                    )}
                    <span className="text-zinc-700">·</span>
                    <span className="font-mono font-semibold text-[var(--md-accent,#dc2626)]">
                      Lv.{progress.level}
                    </span>
                    <span className="text-zinc-700">·</span>
                    <span>{getRankLabel(progress.rank, lang)}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Level XP Progress & Coins Bar */}
            {profile && progress && (
              <div className="mt-6 max-w-xl">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono tabular-nums text-zinc-300">
                    <AnimatedNumber value={progress.xpTotal} /> XP
                  </span>
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums text-white">
                      <Coins className="h-3.5 w-3.5 text-[var(--md-accent,#dc2626)]" />
                      <AnimatedNumber value={profile.coins} />
                    </span>
                    <span className="font-mono tabular-nums text-zinc-500">
                      {progress.pct}% → Lv.{progress.level + 1}
                    </span>
                  </div>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="bar-expand h-full rounded-full bg-gradient-to-r from-[#7f1d1d] via-[var(--md-accent,#dc2626)] to-white/95"
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Active Boost Readouts */}
            {(xpBoostSec > 0 || coinBoostSec > 0) && (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                {xpBoostSec > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--md-accent,#dc2626)]/40 bg-[var(--md-accent,#dc2626)]/12 px-2.5 py-1 text-red-100">
                    <Zap className="h-3.5 w-3.5 text-[var(--md-accent,#dc2626)]" />
                    {ar ? '2x XP:' : '2x XP:'} {formatDurationHms(xpBoostSec)}
                  </span>
                )}
                {coinBoostSec > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.16] bg-white/[0.06] px-2.5 py-1 text-zinc-100">
                    <Coins className="h-3.5 w-3.5 text-white" />
                    {ar ? '2x عملات:' : '2x Coins:'} {formatDurationHms(coinBoostSec)}
                  </span>
                )}
              </div>
            )}

            {/* Primary CTA Buttons */}
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('habits')}
                className="btn-crimson inline-flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white whitespace-nowrap"
              >
                <Flame className="h-4 w-4" />
                <span>{ar ? 'إنجاز عادات اليوم' : 'Open Habits'}</span>
                <ArrowIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('study')}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 text-xs font-medium text-zinc-100 transition-all hover:border-white/[0.28] hover:bg-white/[0.08] whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                <span>{ar ? 'جلسة تركيز' : 'Start Focus'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('workouts')}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 text-xs font-medium text-zinc-100 transition-all hover:border-white/[0.28] hover:bg-white/[0.08] whitespace-nowrap"
              >
                <Dumbbell className="h-4 w-4 text-zinc-300" />
                <span>{ar ? 'التمارين' : 'Workouts'}</span>
              </button>
            </div>
          </div>

          {/* Right: Live Daily Momentum Ring */}
          <div className="flex shrink-0 items-center justify-center lg:ps-4">
            <button
              type="button"
              onClick={() => onNavigate('habits')}
              className="group flex flex-col items-center focus-crimson rounded-2xl p-2"
            >
              <ProgressRing value={todayHabits.pct} size={168} strokeWidth={11}>
                <span className="font-mono text-4xl font-semibold tracking-tight text-white">
                  <AnimatedNumber value={todayHabits.pct} format={(v) => `${v}%`} />
                </span>
                <span className="mt-1 text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
                  {todayHabits.scheduled > 0
                    ? `${todayHabits.done} / ${todayHabits.scheduled}`
                    : ar
                    ? 'اليوم'
                    : 'TODAY'}
                </span>
              </ProgressRing>
              <span className="mt-3 text-xs font-medium text-zinc-400 transition-colors group-hover:text-white">
                {ar ? 'معدل إنجاز اليوم' : 'Daily Completion'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* PENDING INVITATIONS BANNER */}
      {pendingInvitesTotal > 0 && (
        <div className="surface-crimson stagger-in mt-5 flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--md-accent,#dc2626)]/20 text-[var(--md-accent,#dc2626)]">
              <Swords className="h-4 w-4" />
            </span>
            <p className="text-sm font-medium text-zinc-100">
              {ar
                ? `لديك ${pendingInvitesTotal} دعوة معلقة (${pendingChallengeInvites.length} تحديات · ${pendingStudyInvites.length} دراسة).`
                : `You have ${pendingInvitesTotal} pending invite(s) (${pendingChallengeInvites.length} challenges · ${pendingStudyInvites.length} study rooms).`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {pendingChallengeInvites.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('challenges')}
                className="btn-crimson h-8 rounded-lg px-3.5 text-xs font-medium text-white whitespace-nowrap"
              >
                {ar ? 'عرض التحديات' : 'View Challenges'}
              </button>
            )}
            {pendingStudyInvites.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('study')}
                className="h-8 rounded-lg border border-white/[0.16] bg-white/[0.06] px-3.5 text-xs font-medium text-white hover:bg-white/[0.12] whitespace-nowrap"
              >
                {ar ? 'غرف الدراسة' : 'Study Rooms'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ASYMMETRIC DAILY OVERVIEW BENTO */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Today's Habits Preview (Wide) */}
        <button
          type="button"
          onClick={() => onNavigate('habits')}
          className="surface-obsidian surface-interactive group flex flex-col justify-between rounded-2xl p-5 text-start lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-300">
              <Flame className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
              {ar ? 'عادات اليوم' : "Today's Habits"}
            </span>
            <ArrowIcon className="h-4 w-4 text-zinc-600 transition-transform duration-200 group-hover:translate-x-1 rtl:group-hover:-translate-x-1 group-hover:text-white" />
          </div>

          {todayHabits.preview.length > 0 ? (
            <div className="mt-4 space-y-2">
              {todayHabits.preview.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-black/30 px-3 py-2 text-xs"
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      h.done
                        ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)] text-white'
                        : 'border-zinc-600'
                    }`}
                  >
                    {h.done && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <span className={`truncate ${h.done ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}>
                    {h.name}
                  </span>
                </div>
              ))}
              {todayHabits.scheduled > todayHabits.preview.length && (
                <p className="pt-0.5 text-[11px] font-mono text-zinc-500">
                  +{todayHabits.scheduled - todayHabits.preview.length} {ar ? 'عادات أخرى' : 'more'}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-6">
              <p className="font-mono text-3xl font-semibold text-white">—</p>
              <p className="mt-1 text-xs text-zinc-500">
                {ar ? 'لا توجد عادات مجدولة اليوم' : 'No habits scheduled today'}
              </p>
            </div>
          )}
        </button>

        {/* Study Today */}
        <button
          type="button"
          onClick={() => onNavigate('study')}
          className="surface-obsidian surface-interactive group flex flex-col justify-between rounded-2xl p-5 text-start lg:col-span-4"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-300">
              <BookOpen className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
              {ar ? 'الدراسة اليوم' : 'Study Today'}
            </span>
            <ArrowIcon className="h-4 w-4 text-zinc-600 transition-transform duration-200 group-hover:translate-x-1 rtl:group-hover:-translate-x-1 group-hover:text-white" />
          </div>
          <div className="mt-6">
            <p className="font-mono text-3xl font-semibold tracking-tight text-white">
              {formatDurationShort(todayStudy.seconds, lang)}
            </p>
            <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-zinc-400">
              <span>{ar ? 'جلسات مكتملة اليوم' : 'Sessions today'}</span>
              <span className="font-mono font-semibold text-white">
                <AnimatedNumber value={todayStudy.count} />
              </span>
            </div>
          </div>
        </button>

        {/* Workouts Today */}
        <button
          type="button"
          onClick={() => onNavigate('workouts')}
          className="surface-obsidian surface-interactive group flex flex-col justify-between rounded-2xl p-5 text-start lg:col-span-3"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-300">
              <Dumbbell className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
              {ar ? 'التمارين' : 'Workouts'}
            </span>
            <ArrowIcon className="h-4 w-4 text-zinc-600 transition-transform duration-200 group-hover:translate-x-1 rtl:group-hover:-translate-x-1 group-hover:text-white" />
          </div>
          <div className="mt-6">
            <p className="font-mono text-4xl font-semibold tracking-tight text-white">
              <AnimatedNumber value={workoutSummary.today} />
            </p>
            <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-zinc-400">
              <span>{ar ? 'الإجمالي' : 'Total done'}</span>
              <span className="font-mono font-semibold text-white">
                <AnimatedNumber value={workoutSummary.total} />
              </span>
            </div>
          </div>
        </button>
      </div>

      {/* STREAK TELEMETRY RAIL (Hairline divided, not separate boxed cards) */}
      <div className="surface-obsidian mt-5 rounded-2xl p-5 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/[0.07]">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-300">
            {ar ? 'مؤشرات الاستمرارية' : 'Active Streaks'}
          </h2>
          <span className="font-mono text-xs tabular-nums text-zinc-400">
            {ar
              ? `أطول سلسلة عامة: ${streaks.overall.longest} يوم`
              : `Best overall: ${streaks.overall.longest}d`}
          </span>
        </div>
        <div className="grid grid-cols-2 divide-y divide-white/[0.06] sm:grid-cols-4 sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse">
          {[
            { label: ar ? 'العادات' : 'Habits', cur: streaks.habits.current, best: streaks.habits.longest },
            { label: ar ? 'الدراسة' : 'Study', cur: streaks.study.current, best: streaks.study.longest },
            { label: ar ? 'التمارين' : 'Workouts', cur: streaks.workouts.current, best: streaks.workouts.longest },
            { label: ar ? 'العام' : 'Overall', cur: streaks.overall.current, best: streaks.overall.longest },
          ].map((item, idx) => (
            <div
              key={item.label}
              className={`py-4 sm:py-3 ${idx % 2 === 0 ? 'pe-4' : 'ps-4'} ${idx > 0 ? 'sm:px-6' : 'sm:pe-6 sm:ps-0'}`}
            >
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    item.cur > 0 ? 'bg-[var(--md-accent,#dc2626)]' : 'bg-zinc-700'
                  }`}
                />
                <span>{item.label}</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white sm:text-3xl">
                <AnimatedNumber value={item.cur} />
                <span className="ms-1 text-xs font-normal text-zinc-500">{ar ? 'ي' : 'd'}</span>
              </p>
              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-zinc-500">
                {ar ? `الأفضل ${item.best}` : `Best ${item.best}`}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* QUICK LAUNCHPAD */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          {
            id: 'challenges' as PageId,
            label: ar ? 'التحديات' : 'Challenges',
            sub: ar ? 'منافسات خاصة' : 'Compete',
            icon: Swords,
            hint: pendingChallengeInvites.length > 0 ? String(pendingChallengeInvites.length) : undefined,
          },
          {
            id: 'progression' as PageId,
            label: ar ? 'التقدم' : 'Progression',
            sub: ar ? 'المستوى والخبرة' : 'XP & Rank',
            icon: TrendingUp,
          },
          {
            id: 'achievements' as PageId,
            label: ar ? 'الإنجازات' : 'Achievements',
            sub: ar ? 'الجوائز' : 'Trophies',
            icon: Award,
            hint: claimableAchievementsCount > 0 ? String(claimableAchievementsCount) : undefined,
          },
          {
            id: 'store' as PageId,
            label: ar ? 'المتجر' : 'Store',
            sub: ar ? 'المظهر والمزايا' : 'Customize',
            icon: ShoppingBag,
          },
          {
            id: 'stats' as PageId,
            label: ar ? 'الإحصائيات' : 'Statistics',
            sub: ar ? 'تحليل الأداء' : 'Analytics',
            icon: BarChart3,
          },
        ].map(({ id, label, sub, icon: Icon, hint }, idx) => (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            style={{ '--stagger-delay': `${idx * 45}ms` } as React.CSSProperties}
            className="stagger-in surface-obsidian surface-interactive crimson-sheen group flex flex-col justify-between rounded-2xl p-4 text-start"
          >
            <div className="flex w-full items-center justify-between">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.04] text-[var(--md-accent,#dc2626)] transition-colors group-hover:bg-[var(--md-accent,#dc2626)]/15">
                <Icon className="h-4 w-4" />
              </span>
              {hint && (
                <span className="rounded-md bg-[var(--md-accent,#dc2626)] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-white">
                  {hint}
                </span>
              )}
            </div>
            <div className="mt-4">
              <p className="text-xs font-semibold text-white">{label}</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">{sub}</p>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
};
