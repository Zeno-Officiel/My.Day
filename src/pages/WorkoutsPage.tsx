import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Dumbbell, Flame, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import type { ActionResult } from '../hooks/useTrackerData';
import type {
  ExerciseType,
  WorkoutExercise,
  WorkoutRoutine,
  WorkoutSession,
  WorkoutSetLog,
} from '../types/database';
import { useLanguage } from '../lib/i18n';
import { playStartSignal, unlockAudio } from '../lib/sound';
import { ActiveWorkoutPanel } from '../components/ActiveWorkoutPanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AnimatedNumber } from '../components/ui/MotionPrimitives';

interface WorkoutsPageProps {
  routines: WorkoutRoutine[];
  exercises: WorkoutExercise[];
  workoutSessions: WorkoutSession[];
  setLogs: WorkoutSetLog[];
  loading: boolean;
  onCreateRoutine: (input: { name: string; notes: string | null }) => Promise<ActionResult<WorkoutRoutine>>;
  onUpdateRoutine: (id: string, input: { name: string; notes: string | null }) => Promise<ActionResult>;
  onDeleteRoutine: (id: string) => Promise<ActionResult>;
  onCreateExercise: (input: {
    routine_id: string;
    name: string;
    exercise_type: ExerciseType;
    sets_count: number;
    target_reps: number[];
    duration_seconds: number | null;
    rest_between_sets_seconds: number;
    rest_between_exercises_seconds: number;
    notes: string | null;
  }) => Promise<ActionResult>;
  onUpdateExercise: (
    id: string,
    patch: {
      name: string;
      exercise_type: ExerciseType;
      sets_count: number;
      target_reps: number[];
      duration_seconds: number | null;
      rest_between_sets_seconds: number;
      rest_between_exercises_seconds: number;
      notes: string | null;
    }
  ) => Promise<ActionResult>;
  onDeleteExercise: (id: string) => Promise<ActionResult>;
  onReorderExercises: (routineId: string, exerciseId: string, direction: 'up' | 'down') => Promise<ActionResult>;
  onStartSession: (routine: WorkoutRoutine) => Promise<ActionResult<WorkoutSession>>;
  onUpdateSession: (
    id: string,
    patch: Partial<
      Pick<WorkoutSession, 'current_exercise_index' | 'current_set_index' | 'elapsed_seconds'>
    >,
    silent?: boolean
  ) => Promise<ActionResult>;
  onLogSet: (input: {
    session_id: string;
    exercise_id: string | null;
    exercise_name: string;
    exercise_type: ExerciseType;
    set_number: number;
    target_reps: number | null;
    actual_reps: number | null;
    duration_seconds: number | null;
    next_exercise_index: number;
    next_set_index: number;
    elapsed_seconds: number;
    total_sets_completed: number;
  }) => Promise<ActionResult>;
  onFinishSession: (
    sessionId: string,
    elapsedSeconds: number,
    totalSetsCompleted: number
  ) => Promise<ActionResult>;
}

export const WorkoutsPage: React.FC<WorkoutsPageProps> = ({
  routines,
  exercises,
  workoutSessions,
  setLogs,
  loading,
  onCreateRoutine,
  onUpdateRoutine,
  onDeleteRoutine,
  onCreateExercise,
  onUpdateExercise,
  onDeleteExercise,
  onReorderExercises,
  onStartSession,
  onUpdateSession,
  onLogSet,
  onFinishSession,
}) => {
  const { lang, t } = useLanguage();
  const ar = lang === 'ar';

  const [sessionCollapsed, setSessionCollapsed] = useState(false);
  const [startingRoutineId, setStartingRoutineId] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  // Routine form
  const [routineFormOpen, setRoutineFormOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<WorkoutRoutine | null>(null);
  const [routineName, setRoutineName] = useState('');
  const [routineNotes, setRoutineNotes] = useState('');
  const [routineError, setRoutineError] = useState<string | null>(null);

  // Exercise form
  const [exerciseRoutineId, setExerciseRoutineId] = useState<string | null>(null);
  const [editingExercise, setEditingExercise] = useState<WorkoutExercise | null>(null);
  const [exName, setExName] = useState('');
  const [exType, setExType] = useState<ExerciseType>('reps');
  const [exSetsCount, setExSetsCount] = useState<number>(3);
  const [exRepsList, setExRepsList] = useState<string[]>(['10', '10', '10']);
  const [exDuration, setExDuration] = useState<string>('45');
  const [exRestSets, setExRestSets] = useState<string>('60');
  const [exRestExercises, setExRestExercises] = useState<string>('90');
  const [exNotes, setExNotes] = useState('');
  const [exError, setExError] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const exercisesByRoutine = useMemo(() => {
    const map = new Map<string, WorkoutExercise[]>();
    for (const ex of exercises) {
      const list = map.get(ex.routine_id) ?? [];
      list.push(ex);
      map.set(ex.routine_id, list);
    }
    for (const [key, list] of map.entries()) {
      map.set(key, [...list].sort((a, b) => a.position - b.position));
    }
    return map;
  }, [exercises]);

  const activeSession = useMemo(
    () => workoutSessions.find((s) => s.status === 'active') ?? null,
    [workoutSessions]
  );

  const completedSessionsCount = useMemo(
    () => workoutSessions.filter((s) => s.status === 'completed').length,
    [workoutSessions]
  );

  const activeSessionExercises = useMemo(() => {
    if (!activeSession || !activeSession.routine_id) return [];
    return exercisesByRoutine.get(activeSession.routine_id) ?? [];
  }, [activeSession, exercisesByRoutine]);

  const activeSessionLogs = useMemo(() => {
    if (!activeSession) return [];
    return setLogs.filter((l) => l.session_id === activeSession.id);
  }, [activeSession, setLogs]);

  const handleStartRoutine = async (routine: WorkoutRoutine) => {
    setSessionNotice(null);
    if (activeSession) {
      if (activeSession.routine_id === routine.id) {
        setSessionCollapsed(false);
        return;
      }
      setSessionNotice(t.workouts.sessionActiveNotice);
      return;
    }
    const list = exercisesByRoutine.get(routine.id) ?? [];
    if (list.length === 0) {
      setSessionNotice(t.workouts.addExerciseToStart);
      return;
    }
    unlockAudio();
    setStartingRoutineId(routine.id);
    try {
      const res = await onStartSession(routine);
      if (res.ok) {
        playStartSignal();
        setSessionCollapsed(false);
      } else if (res.error) {
        setSessionNotice(res.error);
      }
    } finally {
      setStartingRoutineId(null);
    }
  };

  const resetRoutineForm = () => {
    setRoutineFormOpen(false);
    setEditingRoutine(null);
    setRoutineName('');
    setRoutineNotes('');
    setRoutineError(null);
  };

  const handleRoutineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoutineError(null);
    if (!routineName.trim()) {
      setRoutineError(t.workouts.errRoutineName);
      return;
    }
    const res = editingRoutine
      ? await onUpdateRoutine(editingRoutine.id, { name: routineName, notes: routineNotes || null })
      : await onCreateRoutine({ name: routineName, notes: routineNotes || null });

    if (res.ok) resetRoutineForm();
    else setRoutineError(res.error ?? t.workouts.errSaveRoutine);
  };

  const resetExerciseForm = () => {
    setExerciseRoutineId(null);
    setEditingExercise(null);
    setExName('');
    setExType('reps');
    setExSetsCount(3);
    setExRepsList(['10', '10', '10']);
    setExDuration('45');
    setExRestSets('60');
    setExRestExercises('90');
    setExNotes('');
    setExError(null);
  };

  const openEditExercise = (ex: WorkoutExercise) => {
    setExerciseRoutineId(ex.routine_id);
    setEditingExercise(ex);
    setExName(ex.name);
    setExType(ex.exercise_type);
    setExSetsCount(ex.sets_count);
    const list: string[] = [];
    for (let i = 0; i < ex.sets_count; i++) {
      list.push(String(ex.target_reps?.[i] ?? ex.target_reps?.[0] ?? 10));
    }
    setExRepsList(list);
    setExDuration(String(ex.duration_seconds ?? 45));
    setExRestSets(String(ex.rest_between_sets_seconds));
    setExRestExercises(String(ex.rest_between_exercises_seconds));
    setExNotes(ex.notes ?? '');
    setExError(null);
  };

  const handleSetsCountChange = (count: number) => {
    const safe = Math.min(20, Math.max(1, Math.round(count || 1)));
    setExSetsCount(safe);
    setExRepsList((prev) => {
      const next = [...prev];
      const fallback = next[next.length - 1] ?? '10';
      while (next.length < safe) next.push(fallback);
      return next.slice(0, safe);
    });
  };

  const handleExerciseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setExError(null);
    if (!exerciseRoutineId) return;
    if (!exName.trim()) {
      setExError(t.workouts.errExerciseName);
      return;
    }

    const parsedReps = exRepsList.slice(0, exSetsCount).map((v) => Math.max(1, Math.round(Number(v) || 1)));
    const parsedDuration = exType === 'timed' ? Math.max(1, Math.round(Number(exDuration) || 30)) : null;
    const restSets = Math.max(0, Math.round(Number(exRestSets) || 0));
    const restEx = Math.max(0, Math.round(Number(exRestExercises) || 0));

    const payload = {
      name: exName.trim(),
      exercise_type: exType,
      sets_count: exSetsCount,
      target_reps: parsedReps,
      duration_seconds: parsedDuration,
      rest_between_sets_seconds: restSets,
      rest_between_exercises_seconds: restEx,
      notes: exNotes.trim() || null,
    };

    const res = editingExercise
      ? await onUpdateExercise(editingExercise.id, payload)
      : await onCreateExercise({ routine_id: exerciseRoutineId, ...payload });

    if (res.ok) resetExerciseForm();
    else setExError(res.error ?? t.workouts.errSaveExercise);
  };

  // Automatically display the active interactive workout session (including after page refresh)
  if (activeSession && !sessionCollapsed) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <ActiveWorkoutPanel
          session={activeSession}
          exercises={activeSessionExercises}
          sessionLogs={activeSessionLogs}
          onLogSet={onLogSet}
          onUpdateSession={onUpdateSession}
          onFinishSession={async (sessionId, elapsedSeconds, totalSetsCompleted) => {
            const res = await onFinishSession(sessionId, elapsedSeconds, totalSetsCompleted);
            if (res.ok) {
              setSessionCollapsed(false);
              setSessionNotice(null);
            }
            return res;
          }}
          onCollapseToPrograms={() => setSessionCollapsed(true)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* Training Deck Hero */}
      <header className="relative overflow-hidden rounded-2xl surface-obsidian p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -end-20 h-64 w-64 rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, var(--md-accent, #dc2626), transparent 70%)' }}
        />
        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wider text-zinc-400">
              {ar ? 'منصة التدريب' : 'Training Deck'}
            </p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-white sm:text-4xl [text-wrap:balance]">
              {t.workouts.title}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-300">
              {t.workouts.subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              resetRoutineForm();
              setRoutineFormOpen(true);
            }}
            className="btn-crimson inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 self-start lg:self-auto"
          >
            <Plus className="h-4 w-4" />
            {t.workouts.newRoutine}
          </button>
        </div>

        {/* Athletic Summary Strip (hairline divided, zero nested boxes) */}
        <div className="relative z-10 mt-7 grid grid-cols-3 divide-x divide-white/[0.08] rtl:divide-x-reverse border-t border-white/[0.08] pt-5">
          <div className="pe-4 sm:pe-6">
            <p className="text-xs text-zinc-400">{ar ? 'البرامج' : 'Routines'}</p>
            <p className="mt-1 font-mono text-2xl font-bold text-white sm:text-3xl">
              <AnimatedNumber value={routines.length} />
            </p>
          </div>
          <div className="px-4 sm:px-6">
            <p className="text-xs text-zinc-400">{ar ? 'التمارين' : 'Exercises'}</p>
            <p className="mt-1 font-mono text-2xl font-bold text-white sm:text-3xl">
              <AnimatedNumber value={exercises.length} />
            </p>
          </div>
          <div className="ps-4 sm:ps-6">
            <p className="text-xs text-zinc-400">{ar ? 'جلسات مكتملة' : 'Completed'}</p>
            <p className="mt-1 flex items-center gap-2 font-mono text-2xl font-bold text-white sm:text-3xl">
              <AnimatedNumber value={completedSessionsCount} />
              <Flame className="h-4 w-4 text-[var(--md-accent,#dc2626)] sm:h-5 sm:w-5" />
            </p>
          </div>
        </div>
      </header>

      <div className="mt-7 space-y-6">
        {activeSession && (
          <div className="surface-crimson flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                {t.workouts.activeSessionBannerTitle(activeSession.routine_name)}
              </p>
              <p className="mt-1 text-xs text-zinc-300">{t.workouts.activeSessionBannerDesc}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                setSessionCollapsed(false);
              }}
              className="btn-crimson inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {t.workouts.resumeWorkout}
            </button>
          </div>
        )}

        {sessionNotice && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-red-600/35 bg-[#1b1113] px-4 py-3 text-sm text-zinc-100">
            <span>{sessionNotice}</span>
            <button
              type="button"
              onClick={() => setSessionNotice(null)}
              aria-label={t.common.close}
              className="rounded-lg p-1.5 text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {routineFormOpen && (
          <form
            onSubmit={handleRoutineSubmit}
            className="surface-obsidian space-y-4 rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
              <h2 className="text-base font-semibold text-white">
                {editingRoutine ? t.workouts.editRoutine : t.workouts.newRoutineTitle}
              </h2>
              <button
                type="button"
                onClick={resetRoutineForm}
                aria-label={t.common.close}
                className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="routine-name" className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {t.workouts.routineName}
                </label>
                <input
                  id="routine-name"
                  type="text"
                  required
                  value={routineName}
                  onChange={(e) => setRoutineName(e.target.value)}
                  placeholder={t.workouts.routineNamePlaceholder}
                  className="focus-crimson h-11 w-full rounded-xl border border-white/[0.1] bg-[#0e0e12] px-3.5 text-sm text-white placeholder:text-zinc-500 transition-colors focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="routine-notes" className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {t.workouts.notesOptional}
                </label>
                <input
                  id="routine-notes"
                  type="text"
                  value={routineNotes}
                  onChange={(e) => setRoutineNotes(e.target.value)}
                  placeholder={t.workouts.routineNotesPlaceholder}
                  className="focus-crimson h-11 w-full rounded-xl border border-white/[0.1] bg-[#0e0e12] px-3.5 text-sm text-white placeholder:text-zinc-500 transition-colors focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                />
              </div>
            </div>

            {routineError && <p className="text-sm text-red-400">{routineError}</p>}

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={resetRoutineForm}
                className="min-h-[40px] rounded-xl border border-white/[0.12] px-4 text-sm text-zinc-200 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="btn-crimson min-h-[40px] rounded-xl px-5 text-sm font-semibold text-white"
              >
                {editingRoutine ? t.workouts.saveChanges : t.workouts.createRoutine}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="space-y-4">
            <div className="h-40 animate-pulse rounded-2xl border border-white/[0.08] bg-[#141418]/75" />
            <div className="h-40 animate-pulse rounded-2xl border border-white/[0.08] bg-[#141418]/75" />
          </div>
        ) : routines.length === 0 ? (
          <div className="surface-obsidian rounded-2xl px-6 py-20 text-center">
            <Dumbbell className="mx-auto h-9 w-9 text-zinc-600" />
            <p className="mt-4 text-base font-semibold text-white">{t.workouts.emptyTitle}</p>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-400">{t.workouts.emptyDesc}</p>
          </div>
        ) : (
          <div className="space-y-6">
            {routines.map((routine, routineIdx) => {
              const list = exercisesByRoutine.get(routine.id) ?? [];
              const isAddingHere = exerciseRoutineId === routine.id;
              const isThisActive = activeSession?.routine_id === routine.id;
              const blockedByOther = Boolean(activeSession && !isThisActive);
              const isStarting = startingRoutineId === routine.id;
              const totalSets = list.reduce((sum, item) => sum + item.sets_count, 0);

              return (
                <section
                  key={routine.id}
                  style={{ '--stagger-delay': `${Math.min(routineIdx * 65, 260)}ms` } as React.CSSProperties}
                  className={`stagger-in overflow-hidden rounded-2xl transition-colors ${
                    isThisActive ? 'surface-crimson' : 'surface-obsidian surface-interactive'
                  }`}
                >
                  {/* Top hairline shimmer */}
                  <div className="crimson-hairline h-[1px] w-full opacity-75" aria-hidden="true" />

                  <div className="p-5 sm:p-7">
                    {/* Program Poster Header */}
                    <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 md:flex-row md:items-center md:justify-between">
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/[0.04] font-mono text-lg font-bold tabular-nums text-white border border-white/[0.09]">
                          {String(routineIdx + 1).padStart(2, '0')}
                        </div>
                        <div className="min-w-0">
                          <h2 className="truncate text-xl font-bold tracking-tight text-white">
                            {routine.name}
                          </h2>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
                            <span className="font-mono tabular-nums text-zinc-300">
                              {t.workouts.exercisesCount(list.length)}
                            </span>
                            {totalSets > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {ar ? `${totalSets} مجموعة` : `${totalSets} sets`}
                                </span>
                              </>
                            )}
                            {routine.notes && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-zinc-300">{routine.notes}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isStarting || (!isThisActive && (list.length === 0 || blockedByOther))}
                          title={
                            list.length === 0
                              ? t.workouts.addExerciseToStart
                              : blockedByOther
                                ? t.workouts.sessionActiveNotice
                                : undefined
                          }
                          onClick={() => void handleStartRoutine(routine)}
                          className="btn-crimson inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          {isThisActive ? t.workouts.resumeWorkout : t.workouts.startWorkout}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resetExerciseForm();
                            setExerciseRoutineId(routine.id);
                          }}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.03] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white whitespace-nowrap"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {t.workouts.addExercise}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRoutine(routine);
                            setRoutineName(routine.name);
                            setRoutineNotes(routine.notes ?? '');
                            setRoutineFormOpen(true);
                          }}
                          aria-label={t.workouts.editRoutineAria}
                          className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-white"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: t.workouts.deleteRoutineTitle,
                              description: t.workouts.deleteRoutineDesc(routine.name),
                              onConfirm: async () => {
                                await onDeleteRoutine(routine.id);
                              },
                            })
                          }
                          aria-label={t.workouts.deleteRoutineAria}
                          className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-red-950/60 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Exercise Add/Edit Form */}
                    {isAddingHere && (
                      <form
                        onSubmit={handleExerciseSubmit}
                        className="mt-5 space-y-4 rounded-xl border border-white/[0.1] bg-[#0d0d11]/95 p-4 sm:p-5"
                      >
                        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                          <h3 className="text-sm font-semibold text-white">
                            {editingExercise ? t.workouts.editExerciseTitle : t.workouts.newExerciseTitle}
                          </h3>
                          <button
                            type="button"
                            onClick={resetExerciseForm}
                            aria-label={t.common.close}
                            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <label className="mb-1.5 block text-xs text-zinc-300">{t.workouts.exerciseName}</label>
                            <input
                              type="text"
                              required
                              value={exName}
                              onChange={(e) => setExName(e.target.value)}
                              placeholder={t.workouts.exerciseNamePlaceholder}
                              className="focus-crimson h-10 w-full rounded-lg border border-white/[0.12] bg-[#141418] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs text-zinc-300">{t.workouts.exerciseType}</label>
                            <div className="flex rounded-lg border border-white/[0.12] bg-[#141418] p-1">
                              <button
                                type="button"
                                onClick={() => setExType('reps')}
                                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                                  exType === 'reps' ? 'bg-[var(--md-accent,#dc2626)] text-white' : 'text-zinc-300 hover:text-white'
                                }`}
                              >
                                {t.workouts.reps}
                              </button>
                              <button
                                type="button"
                                onClick={() => setExType('timed')}
                                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                                  exType === 'timed' ? 'bg-[var(--md-accent,#dc2626)] text-white' : 'text-zinc-300 hover:text-white'
                                }`}
                              >
                                {t.workouts.timed}
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-3">
                          <div>
                            <label className="mb-1.5 block text-xs text-zinc-300">{t.workouts.setsCount}</label>
                            <input
                              type="number"
                              min={1}
                              max={20}
                              dir="ltr"
                              value={exSetsCount}
                              onChange={(e) => handleSetsCountChange(Number(e.target.value))}
                              className="focus-crimson h-10 w-full rounded-lg border border-white/[0.12] bg-[#141418] px-3 font-mono text-sm tabular-nums text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs text-zinc-300">{t.workouts.restBetweenSets}</label>
                            <input
                              type="number"
                              min={0}
                              dir="ltr"
                              value={exRestSets}
                              onChange={(e) => setExRestSets(e.target.value)}
                              className="focus-crimson h-10 w-full rounded-lg border border-white/[0.12] bg-[#141418] px-3 font-mono text-sm tabular-nums text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs text-zinc-300">{t.workouts.restBetweenExercises}</label>
                            <input
                              type="number"
                              min={0}
                              dir="ltr"
                              value={exRestExercises}
                              onChange={(e) => setExRestExercises(e.target.value)}
                              className="focus-crimson h-10 w-full rounded-lg border border-white/[0.12] bg-[#141418] px-3 font-mono text-sm tabular-nums text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                            />
                          </div>
                        </div>

                        {exType === 'reps' ? (
                          <div>
                            <p className="mb-2 text-xs text-zinc-300">{t.workouts.targetRepsTitle}</p>
                            <div className="grid grid-cols-2 gap-2.5 min-[420px]:grid-cols-3 sm:grid-cols-6">
                              {exRepsList.slice(0, exSetsCount).map((val, idx) => (
                                <div key={idx}>
                                  <label className="mb-1 block text-[11px] text-zinc-400">{t.workouts.setLabel(idx + 1)}</label>
                                  <input
                                    type="number"
                                    min={1}
                                    dir="ltr"
                                    value={val}
                                    onChange={(e) => {
                                      const next = [...exRepsList];
                                      next[idx] = e.target.value;
                                      setExRepsList(next);
                                    }}
                                    className="focus-crimson h-9 w-full rounded-lg border border-white/[0.12] bg-[#141418] px-2 text-center font-mono text-sm tabular-nums text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="max-w-xs">
                            <label className="mb-1.5 block text-xs text-zinc-300">{t.workouts.durationPerSet}</label>
                            <input
                              type="number"
                              min={1}
                              dir="ltr"
                              value={exDuration}
                              onChange={(e) => setExDuration(e.target.value)}
                              className="focus-crimson h-10 w-full rounded-lg border border-white/[0.12] bg-[#141418] px-3 font-mono text-sm tabular-nums text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                            />
                          </div>
                        )}

                        <div>
                          <label className="mb-1.5 block text-xs text-zinc-300">{t.workouts.notesOptional}</label>
                          <input
                            type="text"
                            value={exNotes}
                            onChange={(e) => setExNotes(e.target.value)}
                            placeholder={t.workouts.exerciseNotesPlaceholder}
                            className="focus-crimson w-full rounded-lg border border-white/[0.12] bg-[#141418] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                          />
                        </div>

                        {exError && <p className="text-xs text-red-400">{exError}</p>}

                        <div className="flex justify-end gap-2.5">
                          <button
                            type="button"
                            onClick={resetExerciseForm}
                            className="min-h-[38px] rounded-lg border border-white/[0.12] px-4 text-xs text-zinc-200 hover:bg-white/[0.06] hover:text-white"
                          >
                            {t.common.cancel}
                          </button>
                          <button
                            type="submit"
                            className="btn-crimson min-h-[38px] rounded-lg px-4 text-xs font-semibold text-white"
                          >
                            {editingExercise ? t.workouts.saveChanges : t.workouts.saveExercise}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Numbered Sequence Timeline */}
                    {list.length === 0 ? (
                      <p className="pt-6 text-sm text-zinc-400">{t.workouts.emptyExercises}</p>
                    ) : (
                      <ol className="relative mt-5 space-y-1">
                        {list.map((ex, idx) => {
                          const isLast = idx === list.length - 1;
                          return (
                            <li
                              key={ex.id}
                              className="group relative flex flex-col gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="relative flex items-start gap-3.5 min-w-0 flex-1">
                                {/* Sequence node & thin connecting rail */}
                                <div className="relative flex flex-col items-center shrink-0">
                                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.14] bg-[#141418] font-mono text-xs font-semibold tabular-nums text-zinc-200 transition-colors group-hover:border-[var(--md-accent,#dc2626)] group-hover:text-white">
                                    {idx + 1}
                                  </span>
                                  {!isLast && (
                                    <span
                                      aria-hidden="true"
                                      className="mt-1 hidden h-6 w-px bg-white/[0.1] sm:block"
                                    />
                                  )}
                                </div>

                                <div className="min-w-0 flex-1 pt-0.5">
                                  <p className="text-sm font-semibold text-white">{ex.name}</p>
                                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
                                    <span className="font-mono tabular-nums text-zinc-200">
                                      {t.workouts.setsSummary(ex.sets_count)}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    {ex.exercise_type === 'reps' ? (
                                      <span className="font-mono tabular-nums">
                                        {t.workouts.repsSummary((ex.target_reps ?? []).slice(0, ex.sets_count).join(' / '))}
                                      </span>
                                    ) : (
                                      <span className="font-mono tabular-nums">
                                        {t.workouts.durationSummary(ex.duration_seconds ?? 30)}
                                      </span>
                                    )}
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">
                                      {t.workouts.restSummary(ex.rest_between_sets_seconds, ex.rest_between_exercises_seconds)}
                                    </span>
                                    {ex.notes && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-zinc-300">{ex.notes}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1 ps-10 sm:ps-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => void onReorderExercises(routine.id, ex.id, 'up')}
                                  aria-label={t.workouts.moveUp}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === list.length - 1}
                                  onClick={() => void onReorderExercises(routine.id, ex.id, 'down')}
                                  aria-label={t.workouts.moveDown}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditExercise(ex)}
                                  aria-label={t.workouts.editAria(ex.name)}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmState({
                                      title: t.workouts.deleteExerciseTitle,
                                      description: t.workouts.deleteExerciseDesc(ex.name),
                                      onConfirm: async () => {
                                        await onDeleteExercise(ex.id);
                                      },
                                    })
                                  }
                                  aria-label={t.workouts.deleteAria(ex.name)}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-red-950/60 hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmState !== null}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (confirmState) await confirmState.onConfirm();
          setConfirmState(null);
        }}
      />
    </div>
  );
};
