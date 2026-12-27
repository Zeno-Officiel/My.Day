import React, { useMemo, useState } from 'react';
import type { Habit, HabitCompletion, WorkoutSession, WorkoutSetLog } from '../types/database';
import type {
  AchievementClaim,
  Challenge,
  CoinTransaction,
  PlayerProfile,
  StudySessionRecord,
  XpTransaction,
} from '../types/gamification';
import { formatDurationShort } from '../lib/gamification';
import { formatShortDate, getDaysShort, isHabitScheduledOn, shiftDate } from '../lib/dates';
import { useLanguage } from '../lib/i18n';
import { AnimatedNumber } from '../components/ui/MotionPrimitives';

interface StatisticsPageProps {
  todayStr: string;
  habits: Habit[];
  completions: HabitCompletion[];
  workoutSessions: WorkoutSession[];
  setLogs: WorkoutSetLog[];
  loading: boolean;
  profile?: PlayerProfile | null;
  studySessions?: StudySessionRecord[];
  xpHistory?: XpTransaction[];
  coinHistory?: CoinTransaction[];
  claims?: AchievementClaim[];
  challenges?: Challenge[];
  streaks?: {
    habits: { current: number; longest: number };
    study: { current: number; longest: number };
    workouts: { current: number; longest: number };
    overall: { current: number; longest: number };
  };
}

export const StatisticsPage: React.FC<StatisticsPageProps> = ({
  todayStr,
  habits,
  completions,
  workoutSessions,
  setLogs,
  loading,
  profile = null,
  studySessions = [],
  xpHistory = [],
  coinHistory = [],
  claims = [],
  challenges = [],
  streaks,
}) => {
  const { lang, t } = useLanguage();
  const ar = lang === 'ar';
  const daysShort = getDaysShort(lang);
  const [selectedExercise, setSelectedExercise] = useState('');
  const [range, setRange] = useState<'7d' | '30d'>('7d');
  const [hoveredHeat, setHoveredHeat] = useState<{
    dateStr: string;
    habitDone: number;
    workouts: number;
    studyCount: number;
  } | null>(null);

  const completionSet = useMemo(() => {
    const s = new Set<string>();
    for (const c of completions) s.add(`${c.habit_id}::${c.completed_date}`);
    return s;
  }, [completions]);

  const completedSessions = useMemo(
    () => workoutSessions.filter((s) => s.status === 'completed'),
    [workoutSessions]
  );

  const completedSessionIds = useMemo(
    () => new Set(completedSessions.map((s) => s.id)),
    [completedSessions]
  );

  const verifiedLogs = useMemo(
    () => setLogs.filter((l) => completedSessionIds.has(l.session_id)),
    [setLogs, completedSessionIds]
  );

  const calcPeriodHabits = (days: number) => {
    let scheduled = 0;
    let done = 0;
    for (let i = 0; i < days; i++) {
      const dateStr = shiftDate(todayStr, -i);
      for (const h of habits) {
        if (isHabitScheduledOn(h, dateStr)) {
          scheduled += 1;
          if (completionSet.has(`${h.id}::${dateStr}`)) done += 1;
        }
      }
    }
    return { scheduled, done, pct: scheduled > 0 ? Math.round((done / scheduled) * 100) : null };
  };

  const dailyStats = useMemo(() => calcPeriodHabits(1), [habits, completionSet, todayStr]);
  const weeklyStats = useMemo(() => calcPeriodHabits(7), [habits, completionSet, todayStr]);
  const monthlyStats = useMemo(() => calcPeriodHabits(30), [habits, completionSet, todayStr]);

  const rangeDays = range === '7d' ? 7 : 30;
  const activePeriodStats = range === '7d' ? weeklyStats : monthlyStats;

  const habitBars = useMemo(() => {
    const rows: Array<{
      dateStr: string;
      dayLabel: string;
      done: number;
      scheduled: number;
      pct: number;
    }> = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const dateStr = shiftDate(todayStr, -i);
      const dow = new Date(`${dateStr}T12:00:00`).getDay();
      let scheduled = 0;
      let done = 0;
      for (const h of habits) {
        if (isHabitScheduledOn(h, dateStr)) {
          scheduled += 1;
          if (completionSet.has(`${h.id}::${dateStr}`)) done += 1;
        }
      }
      rows.push({
        dateStr,
        dayLabel: range === '7d' ? daysShort[dow] : dateStr.slice(8),
        done,
        scheduled,
        pct: scheduled > 0 ? Math.round((done / scheduled) * 100) : 0,
      });
    }
    return rows;
  }, [habits, completionSet, todayStr, daysShort, range, rangeDays]);

  const studyBars = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const s of studySessions) {
      byDate.set(s.dateStr, (byDate.get(s.dateStr) ?? 0) + s.durationSeconds);
    }
    const rows: Array<{ dateStr: string; dayLabel: string; seconds: number }> = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const dateStr = shiftDate(todayStr, -i);
      const dow = new Date(`${dateStr}T12:00:00`).getDay();
      rows.push({
        dateStr,
        dayLabel: range === '7d' ? daysShort[dow] : dateStr.slice(8),
        seconds: byDate.get(dateStr) ?? 0,
      });
    }
    return rows;
  }, [studySessions, todayStr, daysShort, range, rangeDays]);

  const maxStudyDaySec = Math.max(60, ...studyBars.map((d) => d.seconds));
  const totalStudySeconds = useMemo(
    () => studySessions.reduce((sum, s) => sum + s.durationSeconds, 0),
    [studySessions]
  );

  const workoutCountLast7 = useMemo(() => {
    const cutoff = shiftDate(todayStr, -6);
    return completedSessions.filter((s) => (s.completed_at ?? s.started_at).slice(0, 10) >= cutoff)
      .length;
  }, [completedSessions, todayStr]);

  const workoutCountLast30 = useMemo(() => {
    const cutoff = shiftDate(todayStr, -29);
    return completedSessions.filter((s) => (s.completed_at ?? s.started_at).slice(0, 10) >= cutoff)
      .length;
  }, [completedSessions, todayStr]);

  const workoutsByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of completedSessions) {
      const d = (s.completed_at ?? s.started_at).slice(0, 10);
      map.set(d, (map.get(d) ?? 0) + 1);
    }
    return map;
  }, [completedSessions]);

  const habitsDoneByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of completions) {
      map.set(c.completed_date, (map.get(c.completed_date) ?? 0) + 1);
    }
    return map;
  }, [completions]);

  const studyCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of studySessions) {
      map.set(s.dateStr, (map.get(s.dateStr) ?? 0) + 1);
    }
    return map;
  }, [studySessions]);

  const consistencyDays = useMemo(() => {
    const arr: Array<{ dateStr: string; habitDone: number; workouts: number; studyCount: number }> =
      [];
    for (let i = 27; i >= 0; i--) {
      const dateStr = shiftDate(todayStr, -i);
      arr.push({
        dateStr,
        habitDone: habitsDoneByDate.get(dateStr) ?? 0,
        workouts: workoutsByDate.get(dateStr) ?? 0,
        studyCount: studyCountByDate.get(dateStr) ?? 0,
      });
    }
    return arr;
  }, [todayStr, habitsDoneByDate, workoutsByDate, studyCountByDate]);

  const loggedExerciseNames = useMemo(() => {
    const set = new Set<string>();
    for (const l of verifiedLogs) set.add(l.exercise_name);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [verifiedLogs]);

  const activeExName =
    selectedExercise && loggedExerciseNames.includes(selectedExercise)
      ? selectedExercise
      : loggedExerciseNames[0] ?? '';

  const exerciseSeries = useMemo(() => {
    if (!activeExName) return [];
    const byDate = new Map<string, { value: number; sets: number; type: 'reps' | 'timed' }>();
    for (const l of verifiedLogs) {
      if (l.exercise_name !== activeExName) continue;
      const d = l.completed_at.slice(0, 10);
      const metric = l.exercise_type === 'reps' ? l.actual_reps ?? 0 : l.duration_seconds ?? 0;
      const cur = byDate.get(d);
      if (cur) {
        cur.value += metric;
        cur.sets += 1;
      } else {
        byDate.set(d, { value: metric, sets: 1, type: l.exercise_type });
      }
    }
    return Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dateStr, info]) => ({ dateStr, ...info }));
  }, [verifiedLogs, activeExName]);

  const maxSeriesValue =
    exerciseSeries.length > 0 ? Math.max(...exerciseSeries.map((e) => e.value), 1) : 1;

  const completedChallengesCount = challenges.filter((c) => c.status === 'completed').length;
  const hasHabitData = habits.length > 0 && completions.length > 0;
  const hasWorkoutData = completedSessions.length > 0;
  const hasStudyData = studySessions.length > 0;
  const hasGamificationData =
    (profile?.xpTotal ?? 0) > 0 || claims.length > 0 || xpHistory.length > 0;
  const hasAnyData = hasHabitData || hasWorkoutData || hasStudyData || hasGamificationData;

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <div className="h-36 animate-pulse rounded-2xl border border-white/[0.08] bg-[#141418]/75" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* Analytical Suite Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-400">
            {ar ? 'التحليل والأداء' : 'Performance Analytics'}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {t.stats.title}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">{t.stats.subtitle}</p>
        </div>

        {/* Interactive Weekly vs Monthly Toggle */}
        <div className="flex rounded-xl border border-white/[0.09] bg-[#0e0e12] p-1 text-xs">
          <button
            type="button"
            onClick={() => setRange('7d')}
            className={`min-h-[36px] rounded-lg px-4 font-medium transition-colors whitespace-nowrap ${
              range === '7d'
                ? 'bg-[var(--md-accent,#dc2626)] text-white shadow-[0_6px_16px_-6px_rgba(220,38,38,0.65)]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            {ar ? 'آخر 7 أيام' : 'Last 7 Days'}
          </button>
          <button
            type="button"
            onClick={() => setRange('30d')}
            className={`min-h-[36px] rounded-lg px-4 font-medium transition-colors whitespace-nowrap ${
              range === '30d'
                ? 'bg-[var(--md-accent,#dc2626)] text-white shadow-[0_6px_16px_-6px_rgba(220,38,38,0.65)]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            {ar ? 'آخر 30 يوماً' : 'Last 30 Days'}
          </button>
        </div>
      </header>

      {!hasAnyData ? (
        <div className="surface-obsidian rounded-2xl px-6 py-24 text-center">
          <p className="text-base font-semibold text-white">{t.stats.emptyTitle}</p>
          <p className="mt-2 text-sm text-zinc-400">{t.stats.emptyDesc}</p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Hairline-divided Core KPI Telemetry Rail */}
          <section className="grid grid-cols-2 divide-y divide-white/[0.08] border-y border-white/[0.08] lg:grid-cols-4 lg:divide-y-0 lg:divide-x rtl:lg:divide-x-reverse">
            <div className="py-5 pe-4 lg:px-5 lg:first:ps-0">
              <p className="text-xs text-zinc-400">{t.stats.todayHabits}</p>
              <p className="mt-2 font-mono text-3xl font-bold text-white">
                {dailyStats.pct !== null ? (
                  <>
                    <AnimatedNumber value={dailyStats.pct} />%
                  </>
                ) : (
                  '—'
                )}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
                {dailyStats.scheduled > 0
                  ? `${dailyStats.done} / ${dailyStats.scheduled}`
                  : t.stats.noScheduledHabits}
              </p>
            </div>

            <div className="py-5 ps-4 lg:px-5">
              <p className="text-xs text-zinc-400">
                {range === '7d'
                  ? t.stats.last7DaysHabits
                  : ar
                    ? 'إنجاز العادات (30 يوماً)'
                    : 'Habits (30 Days)'}
              </p>
              <p className="mt-2 font-mono text-3xl font-bold text-[var(--md-accent,#dc2626)]">
                {activePeriodStats.pct !== null ? (
                  <>
                    <AnimatedNumber value={activePeriodStats.pct} />%
                  </>
                ) : (
                  '—'
                )}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
                {activePeriodStats.scheduled > 0
                  ? `${activePeriodStats.done} / ${activePeriodStats.scheduled}`
                  : t.stats.noData}
              </p>
            </div>

            <div className="py-5 pe-4 lg:px-5">
              <p className="text-xs text-zinc-400">{t.stats.completedWorkouts}</p>
              <p className="mt-2 font-mono text-3xl font-bold text-white">
                <AnimatedNumber value={completedSessions.length} />
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
                {t.stats.workoutsSummary(workoutCountLast7, workoutCountLast30)}
              </p>
            </div>

            <div className="py-5 ps-4 lg:px-5 lg:last:pe-0">
              <p className="text-xs text-zinc-400">{t.stats.totalCompletedSets}</p>
              <p className="mt-2 font-mono text-3xl font-bold text-white">
                <AnimatedNumber value={verifiedLogs.length} />
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
                {t.stats.last30Habits(monthlyStats.pct !== null ? `${monthlyStats.pct}%` : '—')}
              </p>
            </div>
          </section>

          {/* Secondary Gamification Summary Strip */}
          {profile && (
            <section className="grid grid-cols-2 gap-x-6 gap-y-5 border-b border-white/[0.08] pb-7 lg:grid-cols-4">
              <div>
                <p className="text-xs text-zinc-400">
                  {ar ? 'إجمالي وقت الدراسة' : 'Total Study Time'}
                </p>
                <p className="mt-1.5 font-mono text-2xl font-bold text-white">
                  {formatDurationShort(totalStudySeconds, lang)}
                </p>
                <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
                  {ar ? `${studySessions.length} جلسة مسجلة` : `${studySessions.length} sessions logged`}
                </p>
              </div>

              <div>
                <p className="text-xs text-zinc-400">{ar ? 'إجمالي XP والمستوى' : 'Total XP & Level'}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold text-white">
                  <AnimatedNumber value={profile.xpTotal} />{' '}
                  <span className="text-sm text-[var(--md-accent,#dc2626)]">XP</span>
                </p>
                <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
                  {ar ? `المستوى ${profile.level}` : `Level ${profile.level}`}
                </p>
              </div>

              <div>
                <p className="text-xs text-zinc-400">
                  {ar ? 'العملات المكتسبة' : 'Coins Earned'}
                </p>
                <p className="mt-1.5 font-mono text-2xl font-bold text-white">
                  <AnimatedNumber value={profile.coinsEarnedTotal} />
                </p>
                <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
                  {ar
                    ? `تم إنفاق ${profile.coinsSpentTotal} عملة`
                    : `${profile.coinsSpentTotal} coins spent`}
                </p>
              </div>

              <div>
                <p className="text-xs text-zinc-400">
                  {ar ? 'الإنجازات والتحديات' : 'Achievements & Challenges'}
                </p>
                <p className="mt-1.5 font-mono text-2xl font-bold text-white">
                  <AnimatedNumber value={claims.length} />
                </p>
                <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
                  {ar
                    ? `${completedChallengesCount} تحديات منتهية · أفضل سلسلة ${streaks?.overall.longest ?? profile.longestOverallStreak} ي`
                    : `${completedChallengesCount} challenges · Best ${streaks?.overall.longest ?? profile.longestOverallStreak}d`}
                </p>
              </div>
            </section>
          )}

          {/* Dual Interactive Bar Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Habits Bar Chart (Crimson gradient) */}
            <section className="surface-obsidian rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">
                  {range === '7d'
                    ? t.stats.chart7DaysTitle
                    : ar
                      ? 'إنجاز العادات (آخر 30 يوماً)'
                      : 'Habit Completion (Last 30 Days)'}
                </h2>
                <span className="font-mono text-xs text-zinc-500">
                  {range === '7d' ? '7D' : '30D'}
                </span>
              </div>

              {!hasHabitData ? (
                <p className="py-12 text-center text-sm text-zinc-500">{t.stats.noHabitCompletions}</p>
              ) : (
                <div
                  className={`mt-6 grid h-48 items-end ${
                    range === '7d' ? 'grid-cols-7 gap-2.5 sm:gap-3.5' : 'grid-cols-15 gap-1 sm:grid-cols-30'
                  }`}
                >
                  {habitBars.map((day, idx) => (
                    <div
                      key={day.dateStr}
                      className="group relative flex h-full flex-col items-center justify-end gap-2"
                    >
                      {/* Hover tooltip */}
                      <div className="pointer-events-none absolute -top-9 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/[0.14] bg-[#0b0b0f] px-2.5 py-1 font-mono text-[10px] text-white opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100">
                        {formatShortDate(day.dateStr, lang)} · {day.done}/{day.scheduled} ({day.pct}%)
                      </div>

                      {range === '7d' && (
                        <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                          {day.scheduled > 0 ? `${day.done}/${day.scheduled}` : '—'}
                        </span>
                      )}

                      <div className="relative flex w-full flex-1 items-end overflow-hidden rounded-md bg-white/[0.06]">
                        {day.scheduled > 0 && (
                          <div
                            className="bar-rise w-full rounded-md transition-all duration-200 group-hover:brightness-125"
                            style={
                              {
                                height: `${day.pct}%`,
                                '--bar-delay': `${Math.min(idx * 25, 360)}ms`,
                                background:
                                  'linear-gradient(180deg, var(--md-accent, #dc2626), rgba(220,38,38,0.45))',
                              } as React.CSSProperties
                            }
                          />
                        )}
                      </div>

                      {(range === '7d' || idx % 5 === 0 || idx === habitBars.length - 1) && (
                        <span className="truncate max-w-full font-mono text-[10px] text-zinc-400">
                          {day.dayLabel}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Study Focus Bar Chart (Crisp Silver-White gradient) */}
            <section className="surface-obsidian rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">
                  {range === '7d'
                    ? ar
                      ? 'وقت الدراسة خلال آخر 7 أيام'
                      : 'Study Focus (Last 7 Days)'
                    : ar
                      ? 'وقت الدراسة خلال آخر 30 يوماً'
                      : 'Study Focus (Last 30 Days)'}
                </h2>
                <span className="font-mono text-xs text-zinc-500">
                  {range === '7d' ? '7D' : '30D'}
                </span>
              </div>

              {!hasStudyData ? (
                <p className="py-12 text-center text-sm text-zinc-500">
                  {ar ? 'لا توجد جلسات دراسة مسجلة بعد.' : 'No study sessions recorded yet.'}
                </p>
              ) : (
                <div
                  className={`mt-6 grid h-48 items-end ${
                    range === '7d' ? 'grid-cols-7 gap-2.5 sm:gap-3.5' : 'grid-cols-15 gap-1 sm:grid-cols-30'
                  }`}
                >
                  {studyBars.map((day, idx) => {
                    const pct =
                      day.seconds > 0
                        ? Math.max(8, Math.round((day.seconds / maxStudyDaySec) * 100))
                        : 0;
                    const mins = Math.round(day.seconds / 60);
                    return (
                      <div
                        key={day.dateStr}
                        className="group relative flex h-full flex-col items-center justify-end gap-2"
                      >
                        <div className="pointer-events-none absolute -top-9 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/[0.14] bg-[#0b0b0f] px-2.5 py-1 font-mono text-[10px] text-white opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100">
                          {formatShortDate(day.dateStr, lang)} · {mins}m
                        </div>

                        {range === '7d' && (
                          <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                            {day.seconds > 0 ? `${mins}m` : '—'}
                          </span>
                        )}

                        <div className="relative flex w-full flex-1 items-end overflow-hidden rounded-md bg-white/[0.06]">
                          {day.seconds > 0 && (
                            <div
                              className="bar-rise w-full rounded-md transition-all duration-200 group-hover:brightness-110"
                              style={
                                {
                                  height: `${pct}%`,
                                  '--bar-delay': `${Math.min(idx * 25, 360)}ms`,
                                  background:
                                    'linear-gradient(180deg, #f4f4f5, rgba(161,161,170,0.45))',
                                } as React.CSSProperties
                              }
                            />
                          )}
                        </div>

                        {(range === '7d' || idx % 5 === 0 || idx === studyBars.length - 1) && (
                          <span className="truncate max-w-full font-mono text-[10px] text-zinc-400">
                            {day.dayLabel}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Exercise Progression & 28-Day Heatmap */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Exercise Performance Progress */}
            <section className="surface-obsidian rounded-2xl p-5 sm:p-6 lg:col-span-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-sm font-semibold text-white">
                  {t.stats.exerciseProgressTitle}
                </h2>
                {loggedExerciseNames.length > 0 && (
                  <select
                    value={activeExName}
                    onChange={(e) => setSelectedExercise(e.target.value)}
                    className="focus-crimson h-9 w-full max-w-full rounded-lg border border-white/[0.12] bg-[#0e0e12] px-3 text-xs text-zinc-100 focus:border-[var(--md-accent,#dc2626)] focus:outline-none sm:w-auto"
                  >
                    {loggedExerciseNames.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {exerciseSeries.length === 0 ? (
                <p className="py-12 text-center text-sm text-zinc-500">{t.stats.noCompletedSets}</p>
              ) : (
                <div className="mt-5 space-y-3.5">
                  {exerciseSeries.map((pt) => {
                    const widthPct = Math.max(4, Math.round((pt.value / maxSeriesValue) * 100));
                    return (
                      <div key={pt.dateStr} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono tabular-nums text-zinc-400">
                            {formatShortDate(pt.dateStr, lang)} · {t.stats.setsCount(pt.sets)}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-white">
                            {pt.type === 'reps'
                              ? t.stats.repsValue(pt.value)
                              : t.stats.secondsValue(pt.value)}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                          <div
                            className="bar-expand h-full rounded-full"
                            style={{
                              width: `${widthPct}%`,
                              background:
                                'linear-gradient(90deg, rgba(220,38,38,0.6), var(--md-accent, #dc2626))',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 28-Day Crimson Consistency Heatmap */}
            <section className="surface-obsidian rounded-2xl p-5 sm:p-6 lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">{t.stats.consistencyTitle}</h2>
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <span>{ar ? 'أقل' : 'Less'}</span>
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1f1f26]" />
                  <span className="h-2.5 w-2.5 rounded-sm bg-red-950" />
                  <span className="h-2.5 w-2.5 rounded-sm bg-red-800" />
                  <span className="h-2.5 w-2.5 rounded-sm bg-[var(--md-accent,#dc2626)]" />
                  <span>{ar ? 'أكثر' : 'More'}</span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-7 gap-2">
                {consistencyDays.map((day) => {
                  const activity = day.habitDone + day.workouts + day.studyCount;
                  const tone =
                    activity === 0
                      ? 'bg-[#1f1f26] border-white/[0.05]'
                      : activity === 1
                        ? 'bg-red-950/95 border-red-900/50'
                        : activity <= 3
                          ? 'bg-red-800/90 border-red-700/60'
                          : 'bg-[var(--md-accent,#dc2626)] border-red-400/40 shadow-[0_0_12px_rgba(220,38,38,0.35)]';
                  return (
                    <button
                      type="button"
                      key={day.dateStr}
                      onMouseEnter={() => setHoveredHeat(day)}
                      onFocus={() => setHoveredHeat(day)}
                      onClick={() => setHoveredHeat(day)}
                      aria-label={`${day.dateStr}: ${day.habitDone} habits, ${day.studyCount} study, ${day.workouts} workouts`}
                      className={`aspect-square rounded-md border transition-transform duration-150 hover:scale-110 focus-crimson ${tone}`}
                    />
                  );
                })}
              </div>

              <div className="mt-4 min-h-[20px] border-t border-white/[0.08] pt-3 font-mono text-xs tabular-nums text-zinc-400">
                {hoveredHeat ? (
                  <span>
                    <strong className="text-white">{formatShortDate(hoveredHeat.dateStr, lang)}</strong>
                    {' · '}
                    {hoveredHeat.habitDone} {ar ? 'عادات' : 'habits'}
                    {' · '}
                    {hoveredHeat.studyCount} {ar ? 'دراسة' : 'study'}
                    {' · '}
                    {hoveredHeat.workouts} {ar ? 'تمارين' : 'workouts'}
                  </span>
                ) : (
                  <span>
                    {ar
                      ? 'مرّر فوق أي يوم لعرض التفاصيل.'
                      : 'Hover or tap any square to inspect daily activity.'}
                  </span>
                )}
              </div>
            </section>
          </div>

          {/* Monochrome-Crimson XP & Coins History */}
          {(xpHistory.length > 0 || coinHistory.length > 0) && (
            <div className="grid grid-cols-1 gap-8 border-t border-white/[0.08] pt-7 lg:grid-cols-2">
              <section>
                <h2 className="border-b border-white/[0.09] pb-3 text-sm font-semibold text-white">
                  {ar ? 'أحدث حركات XP' : 'Recent XP History'}
                </h2>
                <div className="mt-2 divide-y divide-white/[0.06]">
                  {xpHistory.slice(0, 8).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <span className="truncate text-zinc-300">{tx.description}</span>
                      <span
                        className={`shrink-0 font-mono font-semibold tabular-nums ${
                          tx.amount >= 0 ? 'text-white' : 'text-red-400'
                        }`}
                      >
                        {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} XP
                      </span>
                    </div>
                  ))}
                  {xpHistory.length === 0 && (
                    <p className="py-6 text-xs text-zinc-500">
                      {ar ? 'لا توجد حركات بعد.' : 'No XP entries yet.'}
                    </p>
                  )}
                </div>
              </section>

              <section>
                <h2 className="border-b border-white/[0.09] pb-3 text-sm font-semibold text-white">
                  {ar ? 'أحدث حركات العملات' : 'Recent Coins History'}
                </h2>
                <div className="mt-2 divide-y divide-white/[0.06]">
                  {coinHistory.slice(0, 8).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <span className="truncate text-zinc-300">{tx.description}</span>
                      <span
                        className={`shrink-0 font-mono font-semibold tabular-nums ${
                          tx.amount >= 0 ? 'text-white' : 'text-red-400'
                        }`}
                      >
                        {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                      </span>
                    </div>
                  ))}
                  {coinHistory.length === 0 && (
                    <p className="py-6 text-xs text-zinc-500">
                      {ar ? 'لا توجد حركات بعد.' : 'No coin entries yet.'}
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
