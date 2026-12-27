import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Compass,
  Crown,
  Dumbbell,
  Flame,
  Footprints,
  GraduationCap,
  Layers,
  Shield,
  Swords,
  Target,
  Timer,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { AnimatedNumber, ProgressRing } from '../components/ui/MotionPrimitives';
import type {
  AchievementCategory,
  AchievementClaim,
  AchievementDef,
  AchievementDifficulty,
} from '../types/gamification';

interface AchievementEntry {
  def: AchievementDef;
  periodKey: string;
  current: number;
  completed: boolean;
  claimed: boolean;
}

interface AchievementsPageProps {
  entries: AchievementEntry[];
  claims: AchievementClaim[];
  onClaim: (achievementId: string) => Promise<{ ok: boolean; error?: string }>;
}

function getIcon(name: string) {
  const map: Record<string, React.ComponentType<{ className?: string }>> = {
    footprints: Footprints,
    'check-circle': CheckCircle2,
    crown: Crown,
    'book-open': BookOpen,
    timer: Timer,
    dumbbell: Dumbbell,
    compass: Compass,
    flame: Flame,
    'graduation-cap': GraduationCap,
    layers: Layers,
    target: Target,
    users: Users,
    shield: Shield,
    'calendar-check': CalendarCheck,
    trophy: Trophy,
    zap: Zap,
    award: Award,
    swords: Swords,
  };
  return map[name] ?? Award;
}

function difficultyLabel(d: AchievementDifficulty, ar: boolean): string {
  if (d === 'legendary') return ar ? 'أسطوري' : 'Legendary';
  if (d === 'hard') return ar ? 'صعب' : 'Hard';
  if (d === 'medium') return ar ? 'متوسط' : 'Medium';
  return ar ? 'سهل' : 'Easy';
}

function difficultyTone(d: AchievementDifficulty): string {
  if (d === 'legendary') return 'text-white drop-shadow-[0_0_8px_rgba(220,38,38,0.65)] font-semibold';
  if (d === 'hard') return 'text-red-400 font-medium';
  if (d === 'medium') return 'text-zinc-200';
  return 'text-zinc-400';
}

export const AchievementsPage: React.FC<AchievementsPageProps> = ({ entries, claims, onClaim }) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const [category, setCategory] = useState<AchievementCategory>('daily');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(
    () => entries.filter((e) => e.def.category === category),
    [entries, category]
  );

  const claimableCount = (cat: AchievementCategory) =>
    entries.filter((e) => e.def.category === cat && e.completed && !e.claimed).length;

  const totalReady = useMemo(
    () => entries.filter((e) => e.completed && !e.claimed).length,
    [entries]
  );

  const catClaimed = filtered.filter((e) => e.claimed).length;
  const catPct = filtered.length > 0 ? Math.round((catClaimed / filtered.length) * 100) : 0;

  const handleClaim = async (id: string) => {
    setBusyId(id);
    try {
      await onClaim(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* Trophy Gallery Header */}
      <header className="surface-obsidian rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wider text-zinc-400">
              {ar ? 'خزانة الأوسمة' : 'Trophy Gallery'}
            </p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {ar ? 'الإنجازات والأوسمة' : 'Achievements'}
            </h1>
            <p className="mt-2 max-w-lg text-sm text-zinc-400">
              {ar
                ? 'تتجدد الإنجازات اليومية والأسبوعية والشهرية تلقائياً بينما تبقى الإنجازات الدائمة معك للأبد.'
                : 'Daily, weekly, and monthly goals reset automatically while permanent milestones stay unlocked.'}
            </p>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            <div className="text-end">
              <p className="text-xs text-zinc-400">{ar ? 'إجمالي المستلم' : 'Total Claimed'}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">
                <AnimatedNumber value={claims.length} />
              </p>
              {totalReady > 0 && (
                <p className="mt-0.5 text-xs font-medium text-[var(--md-accent,#dc2626)]">
                  {ar ? `${totalReady} جاهز للاستلام` : `${totalReady} ready to claim`}
                </p>
              )}
            </div>
            <ProgressRing value={catPct} size={88} strokeWidth={7} glow>
              <span className="font-mono text-base font-bold text-white">{catPct}%</span>
            </ProgressRing>
          </div>
        </div>

        {/* Category Segmented Bar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-5">
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/[0.08] bg-[#0e0e12] p-1">
            {(
              [
                { id: 'daily', label: ar ? 'يومية' : 'Daily' },
                { id: 'weekly', label: ar ? 'أسبوعية' : 'Weekly' },
                { id: 'monthly', label: ar ? 'شهرية' : 'Monthly' },
                { id: 'permanent', label: ar ? 'دائمة' : 'Permanent' },
              ] as const
            ).map((tab) => {
              const ready = claimableCount(tab.id);
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`min-h-[38px] rounded-lg px-4 text-xs font-medium whitespace-nowrap transition-all ${
                    active
                      ? 'bg-[var(--md-accent,#dc2626)] text-white shadow-[0_6px_18px_-6px_rgba(220,38,38,0.65)]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                  {ready > 0 && (
                    <span className={`ms-1.5 font-mono tabular-nums ${active ? 'text-white' : 'text-[var(--md-accent,#dc2626)]'}`}>
                      {ready}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <p className="font-mono text-xs tabular-nums text-zinc-400">
            {catClaimed} / {filtered.length} {ar ? 'مكتمل في هذه الفئة' : 'claimed in view'}
          </p>
        </div>
      </header>

      {/* Trophy Cards Grid */}
      <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-2">
        {filtered.map(({ def, current, completed, claimed }, idx) => {
          const Icon = getIcon(def.icon);
          const pct = Math.min(100, Math.round((Math.min(current, def.target) / Math.max(1, def.target)) * 100));
          const isReady = completed && !claimed;

          return (
            <div
              key={def.id}
              style={{ '--stagger-delay': `${Math.min(idx * 40, 280)}ms` } as React.CSSProperties}
              className={`stagger-in flex flex-col justify-between rounded-2xl p-5 transition-all duration-200 ${
                claimed
                  ? 'border border-white/[0.06] bg-[#101014]/70 opacity-85'
                  : isReady
                    ? 'surface-crimson crimson-sheen'
                    : 'surface-obsidian surface-interactive'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                        isReady
                          ? 'border-[var(--md-accent,#dc2626)]/60 bg-[var(--md-accent,#dc2626)]/15 text-white shadow-[0_0_20px_rgba(220,38,38,0.3)]'
                          : claimed
                            ? 'border-white/[0.1] bg-white/[0.05] text-white'
                            : 'border-white/[0.08] bg-white/[0.03] text-zinc-200'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-white">
                        {ar ? def.titleAr : def.titleEn}
                      </h2>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-400">
                        <span className={difficultyTone(def.difficulty)}>
                          {difficultyLabel(def.difficulty, ar)}
                        </span>
                        <span aria-hidden="true" className="text-zinc-600">·</span>
                        <span className="font-mono tabular-nums text-zinc-200">+{def.xpReward} XP</span>
                        <span aria-hidden="true" className="text-zinc-600">·</span>
                        <span className="font-mono tabular-nums text-zinc-300">
                          +{def.coinReward} {ar ? 'عملة' : 'Coins'}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                <p className="mt-3.5 text-sm leading-relaxed text-zinc-300">
                  {ar ? def.descAr : def.descEn}
                </p>
              </div>

              <div className="mt-5">
                <div className="flex items-center justify-between font-mono text-xs tabular-nums text-zinc-400">
                  <span>
                    {Math.min(current, def.target)} / {def.target}
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="bar-expand h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: claimed ? '#e4e4e7' : 'var(--md-accent, #dc2626)',
                    }}
                  />
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <span className="text-xs text-zinc-500">
                    {claimed
                      ? ar ? 'أُضيف إلى سجلك' : 'Added to record'
                      : isReady
                        ? ar ? 'جاهز للاستلام' : 'Ready to claim'
                        : ar ? 'قيد التقدم' : 'In progress'}
                  </span>

                  {claimed ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white">
                      <CheckCircle2 className="h-4 w-4 text-white" />
                      {ar ? 'تم الاستلام' : 'Claimed'}
                    </span>
                  ) : isReady ? (
                    <button
                      type="button"
                      disabled={busyId === def.id}
                      onClick={() => void handleClaim(def.id)}
                      className="btn-crimson min-h-[38px] rounded-xl px-4.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {ar ? 'استلام المكافأة' : 'Claim Reward'}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
