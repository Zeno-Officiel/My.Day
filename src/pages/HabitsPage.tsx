import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { ActionResult } from '../hooks/useTrackerData';
import type { Habit, HabitCompletion, HabitFrequency } from '../types/database';
import {
  formatDisplayDate,
  formatShortDate,
  getDaysShort,
  isHabitScheduledOn,
  shiftDate,
} from '../lib/dates';
import { useLanguage } from '../lib/i18n';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AnimatedNumber, ProgressRing } from '../components/ui/MotionPrimitives';

interface HabitsPageProps {
  todayStr: string;
  habits: Habit[];
  habitNameMap: Record<string, string>;
  completions: HabitCompletion[];
  loading: boolean;
  onCreateHabit: (
    input: {
      name: string;
      frequency: HabitFrequency;
      days_of_week: number[];
    },
    targetDate?: string
  ) => Promise<ActionResult>;
  onUpdateHabit: (
    id: string,
    patch: {
      name: string;
      frequency: HabitFrequency;
      days_of_week: number[];
    },
    targetDate?: string
  ) => Promise<ActionResult>;
  onDeleteHabit: (id: string, targetDate?: string) => Promise<ActionResult>;
  onToggleCompletion: (habitId: string, dateStr: string, currentlyCompleted: boolean) => Promise<ActionResult>;
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export const HabitsPage: React.FC<HabitsPageProps> = ({
  todayStr,
  habits,
  habitNameMap,
  completions,
  loading,
  onCreateHabit,
  onUpdateHabit,
  onDeleteHabit,
  onToggleCompletion,
}) => {
  const { lang, isRtl, t } = useLanguage();
  const ar = lang === 'ar';
  const daysShort = getDaysShort(lang);
  const PrevChevron = isRtl ? ChevronRight : ChevronLeft;
  const NextChevron = isRtl ? ChevronLeft : ChevronRight;
  const separator = ar ? '، ' : ', ';

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [viewMode, setViewMode] = useState<'today' | 'history'>('today');
  const [justCheckedId, setJustCheckedId] = useState<string | null>(null);

  const isToday = selectedDate === todayStr;
  const isPast = selectedDate < todayStr;
  const isFuture = selectedDate > todayStr;

  const [formOpen, setFormOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState<HabitFrequency>('daily');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(ALL_DAYS);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Habit | null>(null);

  useEffect(() => {
    if (!isToday) {
      setFormOpen(false);
      setEditingHabit(null);
      setFormError(null);
      setDeleteTarget(null);
    }
  }, [isToday]);

  const completionSet = useMemo(() => {
    const map = new Set<string>();
    for (const c of completions) {
      map.add(`${c.habit_id}::${c.completed_date}`);
    }
    return map;
  }, [completions]);

  const weekStrip = useMemo(() => {
    const items = [];
    for (let i = -3; i <= 3; i++) {
      const dateStr = shiftDate(selectedDate, i);
      const dow = new Date(`${dateStr}T12:00:00`).getDay();
      const dayNum = Number(dateStr.slice(8, 10));
      const scheduled = habits.filter((h) => isHabitScheduledOn(h, dateStr));
      const doneCount = scheduled.filter((h) => completionSet.has(`${h.id}::${dateStr}`)).length;
      const pct = scheduled.length > 0 ? Math.round((doneCount / scheduled.length) * 100) : 0;
      items.push({ dateStr, label: daysShort[dow], dayNum, scheduled: scheduled.length, doneCount, pct });
    }
    return items;
  }, [selectedDate, habits, completionSet, daysShort]);

  const scheduledForDate = useMemo(
    () => habits.filter((h) => isHabitScheduledOn(h, selectedDate)),
    [habits, selectedDate]
  );

  const incompleteHabits = useMemo(
    () => scheduledForDate.filter((h) => !completionSet.has(`${h.id}::${selectedDate}`)),
    [scheduledForDate, completionSet, selectedDate]
  );

  const completedHabits = useMemo(
    () => scheduledForDate.filter((h) => completionSet.has(`${h.id}::${selectedDate}`)),
    [scheduledForDate, completionSet, selectedDate]
  );

  const completionPercentage =
    scheduledForDate.length > 0 ? Math.round((completedHabits.length / scheduledForDate.length) * 100) : 0;

  const historyByDate = useMemo(() => {
    const groups = new Map<string, HabitCompletion[]>();
    for (const c of completions) {
      const list = groups.get(c.completed_date) ?? [];
      list.push(c);
      groups.set(c.completed_date, list);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [completions]);

  const resetForm = () => {
    setEditingHabit(null);
    setName('');
    setFrequency('daily');
    setDaysOfWeek(ALL_DAYS);
    setFormError(null);
    setFormOpen(false);
  };

  const openEdit = (habit: Habit) => {
    if (!isToday) return;
    setEditingHabit(habit);
    setName(habit.name);
    setFrequency(habit.frequency);
    setDaysOfWeek(habit.days_of_week?.length ? habit.days_of_week : ALL_DAYS);
    setFormError(null);
    setFormOpen(true);
  };

  const toggleDay = (dayIndex: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(dayIndex) ? prev.filter((d) => d !== dayIndex) : [...prev, dayIndex].sort((a, b) => a - b)
    );
  };

  const handleCheck = (habit: Habit, done: boolean) => {
    if (!isToday) return;
    if (!done) {
      setJustCheckedId(habit.id);
      window.setTimeout(() => setJustCheckedId((curr) => (curr === habit.id ? null : curr)), 400);
    }
    void onToggleCompletion(habit.id, selectedDate, done);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!isToday) {
      setFormError(isPast ? t.tracker.onlyTodayPast : t.tracker.onlyTodayFuture);
      return;
    }
    if (!name.trim()) {
      setFormError(t.habits.errEnterName);
      return;
    }
    if (frequency === 'custom' && daysOfWeek.length === 0) {
      setFormError(t.habits.errPickDay);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        frequency,
        days_of_week: frequency === 'daily' ? ALL_DAYS : daysOfWeek,
      };
      const res = editingHabit
        ? await onUpdateHabit(editingHabit.id, payload, selectedDate)
        : await onCreateHabit(payload, selectedDate);
      if (res.ok) resetForm();
      else setFormError(res.error ?? t.habits.errSaveFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const renderHabitRow = (habit: Habit, done: boolean, idx: number) => {
    const freqText =
      habit.frequency === 'daily'
        ? t.habits.daily
        : (habit.days_of_week ?? []).map((d) => daysShort[d]).join(separator);
    const popped = justCheckedId === habit.id;

    return (
      <li
        key={habit.id}
        style={{ '--stagger-delay': `${Math.min(idx, 8) * 35}ms` } as React.CSSProperties}
        className={`stagger-in group flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 transition-all duration-200 sm:px-5 sm:py-4 ${
          done
            ? 'border-white/[0.05] bg-black/35 opacity-80'
            : isToday
            ? 'surface-obsidian hover:border-[var(--md-accent,#dc2626)]/45 hover:translate-x-0.5 rtl:hover:-translate-x-0.5'
            : 'border-white/[0.07] bg-[#14141a]/70'
        }`}
      >
        <button
          type="button"
          disabled={!isToday}
          aria-disabled={!isToday}
          title={!isToday ? (isPast ? t.habits.lockedPastTooltip : t.habits.lockedFutureTooltip) : undefined}
          onClick={() => handleCheck(habit, done)}
          className={`flex min-w-0 flex-1 items-center gap-4 text-start ${isToday ? 'cursor-pointer' : 'cursor-default'}`}
        >
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-all duration-200 ${
              done
                ? `border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)] text-white shadow-[0_0_16px_rgba(220,38,38,0.45)] ${popped ? 'check-pop' : ''}`
                : isToday
                ? 'border-zinc-600 bg-white/[0.02] text-transparent group-hover:border-[var(--md-accent,#dc2626)] group-hover:bg-[var(--md-accent,#dc2626)]/10'
                : 'border-zinc-700 bg-transparent text-transparent opacity-50'
            }`}
          >
            <Check className="h-4 w-4 stroke-[3]" />
          </span>
          <div className="min-w-0">
            <p
              className={`truncate text-sm font-semibold transition-colors sm:text-base ${
                done ? 'text-zinc-500 line-through' : 'text-white'
              }`}
            >
              {habit.name}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span>{freqText}</span>
            </div>
          </div>
        </button>

        {isToday ? (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => openEdit(habit)}
              aria-label={t.habits.editAria(habit.name)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(habit)}
              aria-label={t.habits.deleteAria(habit.name)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-red-950/60 hover:text-red-300"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-600" aria-label={t.habits.readOnlyDayAria} />
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* MOTIVATION HEADER WITH LIVE RING */}
      <header className="surface-obsidian relative overflow-hidden rounded-3xl p-6 sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -start-16 h-48 w-48 rounded-full opacity-40 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(220,38,38,0.35), transparent 70%)' }}
        />
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-5">
            {viewMode === 'today' && (
              <ProgressRing value={completionPercentage} size={86} strokeWidth={7}>
                <span className="font-mono text-lg font-semibold text-white">
                  <AnimatedNumber value={completionPercentage} format={(v) => `${v}%`} />
                </span>
              </ProgressRing>
            )}
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {t.habits.title}
              </h1>
              <p className="mt-1 text-sm text-zinc-400">{formatDisplayDate(selectedDate, lang)}</p>
              {viewMode === 'today' && scheduledForDate.length > 0 && (
                <p className="mt-1.5 text-xs font-medium text-zinc-300">
                  {incompleteHabits.length === 0
                    ? ar
                      ? 'أنجزت جميع عادات هذا اليوم — استمر على هذا المستوى!'
                      : 'All scheduled habits complete — strong finish.'
                    : ar
                    ? `متبقي ${incompleteHabits.length} من أصل ${scheduledForDate.length} عادات`
                    : `${incompleteHabits.length} of ${scheduledForDate.length} remaining`}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={!isToday}
            title={isPast ? t.habits.lockedPastTooltip : isFuture ? t.habits.lockedFutureTooltip : undefined}
            onClick={() => {
              if (!isToday) return;
              resetForm();
              setFormOpen(true);
            }}
            className="btn-crimson inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            {isToday ? <Plus className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            {t.habits.addHabit}
          </button>
        </div>

        {/* Mode toggle + compact date picker */}
        <div className="relative z-10 mt-6 flex flex-col gap-3 border-t border-white/[0.07] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex w-full rounded-xl border border-white/[0.08] bg-black/40 p-1 sm:w-auto">
            <button
              type="button"
              onClick={() => setViewMode('today')}
              className={`min-h-[34px] flex-1 rounded-lg px-4 text-xs font-semibold transition-all whitespace-nowrap sm:flex-none ${
                viewMode === 'today'
                  ? 'bg-[var(--md-accent,#dc2626)] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t.habits.todayTab}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('history')}
              className={`min-h-[34px] flex-1 rounded-lg px-4 text-xs font-semibold transition-all whitespace-nowrap sm:flex-none ${
                viewMode === 'history'
                  ? 'bg-[var(--md-accent,#dc2626)] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t.habits.historyTab}
            </button>
          </div>

          {viewMode === 'today' && (
            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <button
                type="button"
                onClick={() => setSelectedDate((d) => shiftDate(d, -1))}
                aria-label={t.habits.prevDay}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.09] bg-black/35 text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
              >
                <PrevChevron className="h-4 w-4" />
              </button>
              <input
                type="date"
                dir="ltr"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-lg border border-white/[0.09] bg-black/35 px-3 font-mono text-xs tabular-nums text-zinc-100 focus:border-[var(--md-accent,#dc2626)] focus:outline-none sm:flex-none"
              />
              <button
                type="button"
                onClick={() => setSelectedDate((d) => shiftDate(d, 1))}
                aria-label={t.habits.nextDay}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.09] bg-black/35 text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
              >
                <NextChevron className="h-4 w-4" />
              </button>
              {!isToday && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayStr)}
                  className="h-9 shrink-0 rounded-lg border border-[var(--md-accent,#dc2626)]/45 bg-[var(--md-accent,#dc2626)]/12 px-3 text-xs font-medium text-white hover:bg-[var(--md-accent,#dc2626)]/22 whitespace-nowrap"
                >
                  {t.habits.todayBtn}
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* 7-DAY INTERACTIVE STRIP */}
      {viewMode === 'today' && (
        <div className="mt-4 grid grid-cols-7 gap-1.5 sm:gap-2">
          {weekStrip.map((d) => {
            const active = d.dateStr === selectedDate;
            const isCurrentDay = d.dateStr === todayStr;
            const complete = d.scheduled > 0 && d.doneCount >= d.scheduled;
            return (
              <button
                key={d.dateStr}
                type="button"
                onClick={() => setSelectedDate(d.dateStr)}
                className={`flex flex-col items-center rounded-xl border py-2.5 px-1 transition-all ${
                  active
                    ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)]/15 text-white shadow-[0_6px_18px_-10px_rgba(220,38,38,0.65)]'
                    : isCurrentDay
                    ? 'border-white/[0.16] bg-white/[0.04] text-zinc-100 hover:border-white/30'
                    : 'border-white/[0.06] bg-black/30 text-zinc-400 hover:border-white/[0.15] hover:text-zinc-200'
                }`}
              >
                <span className="text-[10px] font-medium truncate max-w-full">{d.label}</span>
                <span className="mt-1 font-mono text-sm font-semibold tabular-nums">{d.dayNum}</span>
                <span
                  className={`mt-1.5 h-1.5 w-1.5 rounded-full ${
                    complete
                      ? 'bg-[var(--md-accent,#dc2626)]'
                      : d.doneCount > 0
                      ? 'bg-zinc-200'
                      : 'bg-zinc-800'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Read-only notice for past and future days */}
      {viewMode === 'today' && !isToday && (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.09] bg-[#16161c]/85 px-4 py-3 text-xs text-zinc-300 sm:text-sm"
        >
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--md-accent,#dc2626)]" />
            <span>{isPast ? t.habits.pastBanner : t.habits.futureBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedDate(todayStr)}
            className="shrink-0 text-xs font-semibold text-white underline decoration-[var(--md-accent,#dc2626)] underline-offset-4 hover:text-red-200 whitespace-nowrap"
          >
            {t.habits.backToToday}
          </button>
        </div>
      )}

      {/* Create / Edit Habit Form */}
      {formOpen && isToday && (
        <form onSubmit={handleSubmit} className="surface-obsidian mt-5 space-y-5 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <h2 className="text-base font-semibold text-white">
              {editingHabit ? t.habits.editHabit : t.habits.newHabit}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              aria-label={t.common.cancel}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div>
            <label htmlFor="habit-name" className="mb-1.5 block text-xs font-medium text-zinc-300">
              {t.habits.habitName}
            </label>
            <input
              id="habit-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.habits.habitNamePlaceholder}
              className="w-full rounded-xl border border-white/[0.1] bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
            />
          </div>

          <div className="space-y-3">
            <span className="block text-xs font-medium text-zinc-300">{t.habits.frequency}</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFrequency('daily')}
                className={`min-h-[38px] rounded-lg border px-4 text-xs font-semibold transition-colors ${
                  frequency === 'daily'
                    ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)]/18 text-white'
                    : 'border-white/[0.1] bg-black/40 text-zinc-400 hover:text-white'
                }`}
              >
                {t.habits.daily}
              </button>
              <button
                type="button"
                onClick={() => setFrequency('custom')}
                className={`min-h-[38px] rounded-lg border px-4 text-xs font-semibold transition-colors ${
                  frequency === 'custom'
                    ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)]/18 text-white'
                    : 'border-white/[0.1] bg-black/40 text-zinc-400 hover:text-white'
                }`}
              >
                {t.habits.custom}
              </button>
            </div>

            {frequency === 'custom' && (
              <div className="flex flex-wrap gap-2 pt-1">
                {daysShort.map((dayLabel, idx) => {
                  const selected = daysOfWeek.includes(idx);
                  return (
                    <button
                      key={dayLabel}
                      type="button"
                      onClick={() => toggleDay(idx)}
                      className={`min-h-[38px] min-w-[54px] rounded-lg border px-3 text-xs font-semibold transition-all ${
                        selected
                          ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)] text-white'
                          : 'border-white/[0.1] bg-black/40 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {dayLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {formError && <p className="text-sm text-red-400">{formError}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[40px] rounded-xl border border-white/[0.1] px-4 text-xs font-medium text-zinc-300 hover:text-white"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-crimson min-h-[40px] rounded-xl px-5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {editingHabit ? t.habits.saveChanges : t.habits.addHabitSubmit}
            </button>
          </div>
        </form>
      )}

      {/* MAIN HABITS LIST / TIMELINE */}
      <div className="mt-6">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-[72px] animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />
            ))}
          </div>
        ) : viewMode === 'today' ? (
          habits.length === 0 ? (
            <div className="surface-obsidian rounded-2xl px-6 py-16 text-center">
              <p className="text-base font-semibold text-white">{t.habits.emptyHabitsTitle}</p>
              <p className="mt-2 text-sm text-zinc-400">{t.habits.emptyHabitsDesc}</p>
            </div>
          ) : scheduledForDate.length === 0 ? (
            <div className="surface-obsidian rounded-2xl px-6 py-14 text-center">
              <p className="text-base font-semibold text-white">{t.habits.emptyScheduledTitle}</p>
              <p className="mt-2 text-sm text-zinc-400">{t.habits.emptyScheduledDesc}</p>
            </div>
          ) : (
            <div className="space-y-6">
              {incompleteHabits.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between px-1">
                    <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
                      {ar ? 'قيد التنفيذ' : 'To Complete'}
                    </h2>
                    <span className="font-mono text-xs text-zinc-500">{incompleteHabits.length}</span>
                  </div>
                  <ul className="space-y-2.5">
                    {incompleteHabits.map((h, i) => renderHabitRow(h, false, i))}
                  </ul>
                </section>
              )}

              {completedHabits.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between px-1">
                    <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
                      {ar ? 'مكتملة' : 'Completed'}
                    </h2>
                    <span className="font-mono text-xs text-[var(--md-accent,#dc2626)]">
                      {completedHabits.length}
                    </span>
                  </div>
                  <ul className="space-y-2">
                    {completedHabits.map((h, i) => renderHabitRow(h, true, i))}
                  </ul>
                </section>
              )}
            </div>
          )
        ) : historyByDate.length === 0 ? (
          <div className="surface-obsidian rounded-2xl px-6 py-16 text-center">
            <p className="text-base font-semibold text-white">{t.habits.emptyHistoryTitle}</p>
            <p className="mt-2 text-sm text-zinc-400">{t.habits.emptyHistoryDesc}</p>
          </div>
        ) : (
          /* Vertical Timeline History */
          <div className="relative space-y-5 ps-6 before:absolute before:inset-y-2 before:start-[7px] before:w-px before:bg-white/[0.1]">
            {historyByDate.map(([dateStr, records]) => {
              const isRecordToday = dateStr === todayStr;
              return (
                <div key={dateStr} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute top-5 -start-[23px] h-3 w-3 rounded-full border-2 border-[#0e0e12] ${
                      isRecordToday
                        ? 'bg-[var(--md-accent,#dc2626)] shadow-[0_0_10px_rgba(220,38,38,0.8)]'
                        : 'bg-zinc-500'
                    }`}
                  />
                  <div className="surface-obsidian rounded-2xl px-4 py-4 sm:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2.5">
                      <span className="text-sm font-semibold text-white">{formatDisplayDate(dateStr, lang)}</span>
                      <span className="font-mono text-xs tabular-nums text-zinc-400">
                        {formatShortDate(dateStr, lang)} · {records.length}
                      </span>
                    </div>
                    <ul className="mt-3 space-y-2">
                      {records.map((rec) => (
                        <li key={rec.id} className="flex items-center justify-between gap-3 text-sm text-zinc-200">
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--md-accent,#dc2626)]" />
                            <span className="truncate">{habitNameMap[rec.habit_id] ?? t.habits.deletedHabit}</span>
                          </span>
                          {isRecordToday ? (
                            <button
                              type="button"
                              onClick={() => void onToggleCompletion(rec.habit_id, rec.completed_date, true)}
                              className="shrink-0 text-xs text-zinc-400 transition-colors hover:text-red-400"
                            >
                              {t.habits.undo}
                            </button>
                          ) : (
                            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-zinc-600">
                              <Lock className="h-3 w-3" />
                              {t.common.readOnly}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Unscheduled habits */}
      {viewMode === 'today' && habits.length > scheduledForDate.length && (
        <section className="mt-10 border-t border-white/[0.08] pt-6">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
            {t.habits.unscheduledTitle}
          </h2>
          <ul className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.07] bg-black/35">
            {habits
              .filter((h) => !isHabitScheduledOn(h, selectedDate))
              .map((habit) => (
                <li key={habit.id} className="flex items-center justify-between gap-4 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-zinc-300">{habit.name}</p>
                    <p className="text-xs text-zinc-500">
                      {(habit.days_of_week ?? []).map((d) => daysShort[d]).join(separator)}
                    </p>
                  </div>
                  {isToday ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(habit)}
                        aria-label={t.habits.editAria(habit.name)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(habit)}
                        aria-label={t.habits.deleteAria(habit.name)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-950/60 hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-600" aria-label={t.habits.readOnlyDayAria} />
                  )}
                </li>
              ))}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={deleteTarget !== null && isToday}
        title={t.habits.deleteTitle}
        description={t.habits.deleteDesc(deleteTarget?.name ?? '')}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget && isToday) {
            await onDeleteHabit(deleteTarget.id, selectedDate);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
