import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Timer,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { formatDurationHms, formatDurationShort, normalizeUsername } from '../lib/gamification';
import { getDaysShort, shiftDate } from '../lib/dates';
import { getSoundPreferences, saveSoundPreferences, unlockAudio } from '../lib/sound';
import { useLanguage } from '../lib/i18n';
import { playBreakCompleteSound, playStudyCompleteSound } from '../lib/themes';
import { AvatarWithFrame } from '../components/AvatarWithFrame';
import type {
  PlayerProfile,
  PublicProfile,
  StudyRoom,
  StudyRoomInvitation,
  StudyRoomParticipant,
  StudySessionRecord,
} from '../types/gamification';

const COUNTDOWN_KEY = 'myday_study_countdown_v2';

type TimerPhase = 'study' | 'break';
type TimerStatus = 'idle' | 'running' | 'paused';

interface PersistedCountdown {
  phase: TimerPhase;
  status: TimerStatus;
  studyMinutes: number;
  breakMinutes: number;
  phaseEndAtMs: number | null;
  remainingSec: number;
  phaseStartedAtMs: number | null;
  cycleNumber: number;
  cycleId: string;
  subject: string;
  lastCompletedKey: string | null;
}

const DEFAULT_COUNTDOWN: PersistedCountdown = {
  phase: 'study',
  status: 'idle',
  studyMinutes: 60,
  breakMinutes: 5,
  phaseEndAtMs: null,
  remainingSec: 60 * 60,
  phaseStartedAtMs: null,
  cycleNumber: 1,
  cycleId: 'init',
  subject: '',
  lastCompletedKey: null,
};

function makeCycleId(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadCountdown(): PersistedCountdown {
  if (typeof window === 'undefined') return { ...DEFAULT_COUNTDOWN, cycleId: makeCycleId() };
  try {
    const raw = window.localStorage.getItem(COUNTDOWN_KEY);
    if (!raw) return { ...DEFAULT_COUNTDOWN, cycleId: makeCycleId() };
    const p = JSON.parse(raw) as Partial<PersistedCountdown>;
    const studyMinutes = Math.max(1, Math.min(360, Number(p.studyMinutes) || 60));
    const breakMinutes = Math.max(1, Math.min(120, Number(p.breakMinutes) || 5));
    const phase: TimerPhase = p.phase === 'break' ? 'break' : 'study';
    const status: TimerStatus =
      p.status === 'running' || p.status === 'paused' ? p.status : 'idle';
    const defaultRem = (phase === 'study' ? studyMinutes : breakMinutes) * 60;
    return {
      phase,
      status,
      studyMinutes,
      breakMinutes,
      phaseEndAtMs: typeof p.phaseEndAtMs === 'number' ? p.phaseEndAtMs : null,
      remainingSec: Math.max(0, Number(p.remainingSec ?? defaultRem)),
      phaseStartedAtMs: typeof p.phaseStartedAtMs === 'number' ? p.phaseStartedAtMs : null,
      cycleNumber: Math.max(1, Number(p.cycleNumber) || 1),
      cycleId: typeof p.cycleId === 'string' && p.cycleId ? p.cycleId : makeCycleId(),
      subject: typeof p.subject === 'string' ? p.subject : '',
      lastCompletedKey: typeof p.lastCompletedKey === 'string' ? p.lastCompletedKey : null,
    };
  } catch {
    return { ...DEFAULT_COUNTDOWN, cycleId: makeCycleId() };
  }
}

function formatMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h)}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface StudyPageProps {
  todayStr: string;
  profile: PlayerProfile | null;
  studySessions: StudySessionRecord[];
  studyRooms: StudyRoom[];
  studyInvites: StudyRoomInvitation[];
  studyStreak: { current: number; longest: number };
  onRecordSession: (input: {
    sessionId?: string;
    mode: 'stopwatch' | 'pomodoro';
    subject: string;
    sessionName: string;
    durationSeconds: number;
    pomodorosCompleted: number;
    roomId?: string | null;
    startedAt: string;
  }) => Promise<{ ok: boolean; error?: string; xpAwarded?: number }>;
  onCreateRoom: (input: {
    name: string;
    subject: string;
    timerMode: 'stopwatch' | 'pomodoro';
    targetMinutes: number;
  }) => Promise<{ ok: boolean; roomId?: string; error?: string }>;
  onInviteToRoom: (room: StudyRoom, friendUsername: string) => Promise<{ ok: boolean; error?: string }>;
  onRespondInvite: (inv: StudyRoomInvitation, accept: boolean) => Promise<{ ok: boolean; error?: string }>;
  onLoadPublicProfile?: (uid: string) => Promise<PublicProfile | null>;
  onOpenProfile?: (uid: string) => void;
}

type StudyTab = 'timer' | 'rooms' | 'stats';

export const StudyPage: React.FC<StudyPageProps> = ({
  todayStr,
  profile,
  studySessions,
  studyRooms,
  studyInvites,
  studyStreak,
  onRecordSession,
  onCreateRoom,
  onInviteToRoom,
  onRespondInvite,
  onLoadPublicProfile,
  onOpenProfile,
}) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const daysShort = getDaysShort(lang);

  const [tab, setTab] = useState<StudyTab>('timer');
  const [timer, setTimer] = useState<PersistedCountdown>(() => loadCountdown());
  const [banner, setBanner] = useState<{ kind: 'study' | 'break' | 'info'; text: string } | null>(null);
  const [tick, setTick] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(() => getSoundPreferences().enabled);
  const handledCompletionRef = useRef<string | null>(timer.lastCompletedKey);

  // Study Rooms state
  const [roomName, setRoomName] = useState('');
  const [roomSubject, setRoomSubject] = useState('');
  const [roomTargetMin, setRoomTargetMin] = useState(60);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [inviteUsername, setInviteUsername] = useState('');
  const [roomParticipants, setRoomParticipants] = useState<StudyRoomParticipant[]>([]);
  const [liveProfiles, setLiveProfiles] = useState<Record<string, PublicProfile>>({});
  const attemptedProfilesRef = useRef<Set<string>>(new Set());
  const [roomNotice, setRoomNotice] = useState<string | null>(null);

  const equippedSound = profile?.equippedSound ?? 'classic';

  // Persist countdown state accurately
  useEffect(() => {
    try {
      window.localStorage.setItem(COUNTDOWN_KEY, JSON.stringify(timer));
    } catch {
      // ignore
    }
  }, [timer]);

  // Compute remaining seconds strictly from timestamps (never negative, survives inactive tab/refresh)
  const remainingSec = useMemo(() => {
    void tick;
    if (timer.status === 'running' && timer.phaseEndAtMs) {
      return Math.max(0, Math.ceil((timer.phaseEndAtMs - Date.now()) / 1000));
    }
    return Math.max(0, Math.floor(timer.remainingSec));
  }, [timer, tick]);

  const totalPhaseSec = (timer.phase === 'study' ? timer.studyMinutes : timer.breakMinutes) * 60;
  const progressPct =
    totalPhaseSec > 0 ? Math.min(100, Math.max(0, ((totalPhaseSec - remainingSec) / totalPhaseSec) * 100)) : 0;

  // Handle phase completion cleanly & idempotently
  const handlePhaseComplete = useCallback(
    (snapshot: PersistedCountdown) => {
      const completionKey = `${snapshot.cycleId}_${snapshot.phase}_${snapshot.cycleNumber}`;
      if (handledCompletionRef.current === completionKey || snapshot.lastCompletedKey === completionKey) {
        return;
      }
      handledCompletionRef.current = completionKey;

      const now = Date.now();
      if (snapshot.phase === 'study') {
        playStudyCompleteSound(equippedSound);
        setBanner({
          kind: 'break',
          text: ar
            ? 'انتهت جلسة الدراسة — حان وقت الراحة!'
            : 'Study session completed — Time to rest!',
        });

        // Persist completed study session once (deterministic sessionId prevents duplicate XP)
        const durationSec = snapshot.studyMinutes * 60;
        const startedIso = snapshot.phaseStartedAtMs
          ? new Date(snapshot.phaseStartedAtMs).toISOString()
          : new Date(now - durationSec * 1000).toISOString();

        void onRecordSession({
          sessionId: `study_cd_${completionKey}`,
          mode: 'pomodoro',
          subject: snapshot.subject || (ar ? 'دراسة عامة' : 'General Study'),
          sessionName: snapshot.subject || (ar ? 'جلسة دراسة' : 'Study Session'),
          durationSeconds: durationSec,
          pomodorosCompleted: 1,
          startedAt: startedIso,
        });

        const nextBreakSec = snapshot.breakMinutes * 60;
        setTimer({
          ...snapshot,
          phase: 'break',
          status: 'running',
          phaseStartedAtMs: now,
          phaseEndAtMs: now + nextBreakSec * 1000,
          remainingSec: nextBreakSec,
          lastCompletedKey: completionKey,
        });
      } else {
        playBreakCompleteSound(equippedSound);
        setBanner({
          kind: 'study',
          text: ar
            ? 'انتهت فترة الراحة — حان وقت العودة للدراسة!'
            : 'Break completed — Time to get back to work!',
        });
        const nextStudySec = snapshot.studyMinutes * 60;
        setTimer({
          ...snapshot,
          phase: 'study',
          status: 'running',
          cycleNumber: snapshot.cycleNumber + 1,
          cycleId: makeCycleId(),
          phaseStartedAtMs: now,
          phaseEndAtMs: now + nextStudySec * 1000,
          remainingSec: nextStudySec,
          lastCompletedKey: completionKey,
        });
      }
    },
    [equippedSound, ar, onRecordSession]
  );

  // Interval + visibilitychange check to catch expiration immediately after tab switch or refresh
  useEffect(() => {
    if (timer.status !== 'running' || !timer.phaseEndAtMs) return;

    const check = () => {
      if (timer.status === 'running' && timer.phaseEndAtMs && Date.now() >= timer.phaseEndAtMs) {
        handlePhaseComplete(timer);
      } else {
        setTick((n) => n + 1);
      }
    };

    check();
    const id = window.setInterval(check, 250);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [timer, handlePhaseComplete]);

  // ---------------------------------------------------------------------------
  // 5 ESSENTIAL CONTROLS: Start, Pause, Resume, Reset, Stop
  // ---------------------------------------------------------------------------
  const handleStart = () => {
    unlockAudio();
    setBanner(null);
    const now = Date.now();
    const sec = (timer.phase === 'study' ? timer.studyMinutes : timer.breakMinutes) * 60;
    setTimer((prev) => ({
      ...prev,
      status: 'running',
      cycleId: prev.status === 'idle' ? makeCycleId() : prev.cycleId,
      phaseStartedAtMs: now,
      phaseEndAtMs: now + sec * 1000,
      remainingSec: sec,
    }));
  };

  const handlePause = () => {
    setTimer((prev) => {
      if (prev.status !== 'running' || !prev.phaseEndAtMs) return prev;
      const rem = Math.max(0, Math.ceil((prev.phaseEndAtMs - Date.now()) / 1000));
      return {
        ...prev,
        status: 'paused',
        phaseEndAtMs: null,
        remainingSec: rem,
      };
    });
  };

  const handleResume = () => {
    unlockAudio();
    setTimer((prev) => {
      if (prev.status !== 'paused') return prev;
      const rem = Math.max(1, prev.remainingSec);
      const now = Date.now();
      return {
        ...prev,
        status: 'running',
        phaseEndAtMs: now + rem * 1000,
      };
    });
  };

  const handleReset = () => {
    const fullSec = (timer.phase === 'study' ? timer.studyMinutes : timer.breakMinutes) * 60;
    const now = Date.now();
    setTimer((prev) => ({
      ...prev,
      status: prev.status === 'running' ? 'running' : 'paused',
      phaseStartedAtMs: prev.status === 'running' ? now : prev.phaseStartedAtMs,
      phaseEndAtMs: prev.status === 'running' ? now + fullSec * 1000 : null,
      remainingSec: fullSec,
    }));
  };

  const handleStop = async () => {
    // Save partial study progress if stopped during study after >= 60s
    if (timer.phase === 'study' && timer.status !== 'idle') {
      const fullSec = timer.studyMinutes * 60;
      const elapsed = Math.max(0, fullSec - remainingSec);
      if (elapsed >= 60) {
        const key = `study_stop_${timer.cycleId}_${timer.cycleNumber}`;
        await onRecordSession({
          sessionId: key,
          mode: 'pomodoro',
          subject: timer.subject || (ar ? 'دراسة عامة' : 'General Study'),
          sessionName: timer.subject || (ar ? 'جلسة دراسة' : 'Study Session'),
          durationSeconds: elapsed,
          pomodorosCompleted: 0,
          startedAt: timer.phaseStartedAtMs
            ? new Date(timer.phaseStartedAtMs).toISOString()
            : new Date(Date.now() - elapsed * 1000).toISOString(),
        });
        setBanner({
          kind: 'info',
          text: ar
            ? `تم حفظ ${formatDurationShort(elapsed, lang)} من جلسة الدراسة.`
            : `Saved ${formatDurationShort(elapsed, lang)} of your study session.`,
        });
      }
    }
    setTimer((prev) => ({
      ...prev,
      phase: 'study',
      status: 'idle',
      phaseEndAtMs: null,
      phaseStartedAtMs: null,
      remainingSec: prev.studyMinutes * 60,
      cycleNumber: 1,
      cycleId: makeCycleId(),
    }));
  };

  const updateStudyMinutes = (mins: number) => {
    const clean = Math.max(1, Math.min(360, Math.round(mins) || 1));
    setTimer((prev) => ({
      ...prev,
      studyMinutes: clean,
      remainingSec: prev.status === 'idle' && prev.phase === 'study' ? clean * 60 : prev.remainingSec,
    }));
  };

  const updateBreakMinutes = (mins: number) => {
    const clean = Math.max(1, Math.min(120, Math.round(mins) || 1));
    setTimer((prev) => ({
      ...prev,
      breakMinutes: clean,
      remainingSec: prev.status === 'idle' && prev.phase === 'break' ? clean * 60 : prev.remainingSec,
    }));
  };

  const toggleSound = () => {
    const prefs = getSoundPreferences();
    const next = saveSoundPreferences({ ...prefs, enabled: !prefs.enabled });
    setSoundEnabled(next.enabled);
  };

  // ---------------------------------------------------------------------------
  // STUDY ROOMS (Preserved real-time rooms)
  // ---------------------------------------------------------------------------
  const activeRoom = useMemo(
    () => studyRooms.find((r) => r.id === selectedRoomId) ?? studyRooms[0] ?? null,
    [studyRooms, selectedRoomId]
  );

  useEffect(() => {
    if (!activeRoom) {
      setRoomParticipants([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'study_rooms', activeRoom.id, 'participants'),
      (snap) => {
        setRoomParticipants(
          snap.docs.map((d) => {
            const r = d.data();
            return {
              uid: String(r.uid ?? d.id),
              username: String(r.username ?? ''),
              displayName: String(r.displayName ?? ''),
              avatarId: (r.avatarId as StudyRoomParticipant['avatarId']) || 'monogram',
              frameId: (r.frameId as StudyRoomParticipant['frameId']) || 'none',
              status: (r.status as StudyRoomParticipant['status']) || 'idle',
              sessionSeconds: Number(r.sessionSeconds ?? 0),
              joinedAt: String(r.joinedAt ?? ''),
              updatedAt: new Date().toISOString(),
            };
          })
        );
      },
      () => setRoomParticipants([])
    );
    return () => unsub();
  }, [activeRoom?.id]);

  useEffect(() => {
    if (!onLoadPublicProfile || !activeRoom) return;
    const uids = Array.from(
      new Set([activeRoom.hostUid, ...roomParticipants.map((p) => p.uid)])
    ).filter((id) => Boolean(id) && !attemptedProfilesRef.current.has(id));
    if (uids.length === 0) return;

    uids.forEach((id) => attemptedProfilesRef.current.add(id));
    let active = true;
    void Promise.all(
      uids.map(async (id) => {
        const pub = await onLoadPublicProfile(id).catch(() => null);
        return pub ? ([id, pub] as const) : null;
      })
    ).then((entries) => {
      if (!active) return;
      const updates: Record<string, PublicProfile> = {};
      for (const e of entries) {
        if (e) updates[e[0]] = e[1];
      }
      if (Object.keys(updates).length > 0) {
        setLiveProfiles((prev) => ({ ...prev, ...updates }));
      }
    });
    return () => {
      active = false;
    };
  }, [activeRoom?.id, activeRoom?.hostUid, roomParticipants, onLoadPublicProfile]);

  const resolveRoomPerson = (
    uid: string,
    fallback: {
      displayName?: string;
      username?: string;
      avatarId?: StudyRoomParticipant['avatarId'];
      frameId?: StudyRoomParticipant['frameId'];
    }
  ) => {
    const live = liveProfiles[uid];
    const selfMatch = profile?.uid === uid ? profile : null;
    const username = selfMatch?.username ?? live?.username ?? fallback.username ?? '';
    const displayName =
      selfMatch?.displayName ??
      live?.displayName ??
      (fallback.displayName && fallback.displayName.trim() ? fallback.displayName : username || 'Player');
    const photoURL = selfMatch?.photoURL ?? live?.photoURL ?? null;
    const avatarId = selfMatch?.equippedAvatar ?? live?.avatarId ?? fallback.avatarId ?? 'monogram';
    const frameId = selfMatch?.equippedFrame ?? live?.frameId ?? fallback.frameId ?? 'none';
    return { uid, displayName, username, photoURL, avatarId, frameId };
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomName.trim()) return;
    const res = await onCreateRoom({
      name: roomName.trim(),
      subject: roomSubject.trim() || (ar ? 'دراسة عامة' : 'General Study'),
      timerMode: 'pomodoro',
      targetMinutes: roomTargetMin,
    });
    if (res.ok && res.roomId) {
      setRoomName('');
      setRoomSubject('');
      setSelectedRoomId(res.roomId);
      setRoomNotice(ar ? 'تم إنشاء الغرفة.' : 'Study room created.');
    } else if (res.error) setRoomNotice(res.error);
  };

  const handleInviteRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom) return;
    const res = await onInviteToRoom(activeRoom, normalizeUsername(inviteUsername));
    if (res.ok) {
      setInviteUsername('');
      setRoomNotice(ar ? 'تم إرسال الدعوة.' : 'Invitation sent.');
    } else if (res.error) setRoomNotice(res.error);
  };

  const updateMyRoomStatus = async (status: StudyRoomParticipant['status']) => {
    if (!activeRoom || !profile) return;
    await updateDoc(doc(db, 'study_rooms', activeRoom.id, 'participants', profile.uid), {
      status,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  };

  const handleRoomTimerToggle = async () => {
    if (!activeRoom || !profile || activeRoom.hostUid !== profile.uid) return;
    const now = Date.now();
    if (activeRoom.timerRunning && activeRoom.timerStartedAtMs) {
      const add = Math.max(0, Math.floor((now - activeRoom.timerStartedAtMs) / 1000));
      await updateDoc(doc(db, 'study_rooms', activeRoom.id), {
        timerRunning: false,
        timerStartedAtMs: null,
        timerAccumulatedSeconds: activeRoom.timerAccumulatedSeconds + add,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        doc(db, 'study_rooms', activeRoom.id),
        {
          timerRunning: true,
          timerStartedAtMs: now,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  };

  // ---------------------------------------------------------------------------
  // STUDY STATISTICS
  // ---------------------------------------------------------------------------
  const stats = useMemo(() => {
    const weekStart = shiftDate(todayStr, -6);
    const monthPrefix = todayStr.slice(0, 7);
    const todaySec = studySessions.filter((s) => s.dateStr === todayStr).reduce((a, s) => a + s.durationSeconds, 0);
    const weekSec = studySessions.filter((s) => s.dateStr >= weekStart).reduce((a, s) => a + s.durationSeconds, 0);
    const monthSec = studySessions.filter((s) => s.dateStr.startsWith(monthPrefix)).reduce((a, s) => a + s.durationSeconds, 0);
    const totalSec = studySessions.reduce((a, s) => a + s.durationSeconds, 0);
    const longestSec = studySessions.reduce((m, s) => Math.max(m, s.durationSeconds), 0);
    const totalPomos = studySessions.reduce((a, s) => a + s.pomodorosCompleted, 0);
    return { todaySec, weekSec, monthSec, totalSec, longestSec, totalPomos };
  }, [studySessions, todayStr]);

  const last7Days = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const s of studySessions) {
      byDate.set(s.dateStr, (byDate.get(s.dateStr) ?? 0) + s.durationSeconds);
    }
    const rows = [];
    for (let i = 6; i >= 0; i--) {
      const dateStr = shiftDate(todayStr, -i);
      const dow = new Date(`${dateStr}T12:00:00`).getDay();
      rows.push({ dateStr, label: daysShort[dow], sec: byDate.get(dateStr) ?? 0 });
    }
    return rows;
  }, [studySessions, todayStr, daysShort]);
  const maxDaySec = Math.max(60, ...last7Days.map((d) => d.sec));

  // SVG Ring metrics — strict crimson (study) & silver-white (break)
  const radius = 128;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (progressPct / 100) * circumference;
  const isBreak = timer.phase === 'break';
  const ringColor = isBreak ? '#e4e4e7' : 'var(--md-accent, #dc2626)';

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <header className="flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--md-accent,#dc2626)]">
            {ar ? 'غرفة التركيز العميق' : 'Deep Focus Chamber'}
          </p>
          <h1 className="mt-1.5 flex items-center gap-2.5 font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            <BookOpen className="h-6 w-6 text-[var(--md-accent,#dc2626)]" />
            <span>{ar ? 'الدراسة والتركيز' : 'Study & Focus'}</span>
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {ar
              ? 'اختر مدة الدراسة ومدة الراحة، ثم اضغط ابدأ ليعمل المؤقت التنازلي تلقائياً.'
              : 'Choose your study and break durations, then press Start for automatic countdown cycles.'}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] bg-black/45 p-1">
          {[
            { id: 'timer' as StudyTab, label: ar ? 'المؤقت' : 'Focus', icon: Timer },
            { id: 'rooms' as StudyTab, label: ar ? 'غرف الدراسة' : 'Rooms', icon: Users },
            { id: 'stats' as StudyTab, label: ar ? 'الإحصائيات' : 'Stats', icon: BookOpen },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-all whitespace-nowrap ${
                tab === id
                  ? 'bg-[var(--md-accent,#dc2626)] text-white shadow-[0_6px_16px_-8px_rgba(220,38,38,0.8)]'
                  : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </header>

      {/* =================================================================== */}
      {/* TAB 1: CLEAN STUDY / BREAK COUNTDOWN TIMER                          */}
      {/* =================================================================== */}
      {tab === 'timer' && (
        <div className="mt-6 space-y-6">
          {banner && (
            <div
              className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium ${
                banner.kind === 'break'
                  ? 'border-white/[0.25] bg-white/[0.07] text-white'
                  : banner.kind === 'study'
                  ? 'surface-crimson text-red-100'
                  : 'border-white/[0.12] bg-[#16161c] text-zinc-100'
              }`}
            >
              <span>{banner.text}</span>
              <button type="button" onClick={() => setBanner(null)} className="text-zinc-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Main Distraction-Free Countdown Chamber */}
          <div
            className={`relative mx-auto max-w-2xl overflow-hidden rounded-[2rem] border p-7 text-center backdrop-blur-xl transition-all duration-500 sm:p-10 ${
              isBreak
                ? 'border-white/[0.16] bg-gradient-to-b from-[#17171d]/95 to-[#0b0b0f]/95'
                : 'surface-obsidian'
            }`}
          >
            {/* Ambient pulsing glow behind timer ring */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-opacity duration-700 ${
                timer.status === 'running' ? 'crimson-glow-pulse opacity-65' : 'opacity-25'
              }`}
              style={{
                background: isBreak
                  ? 'radial-gradient(circle, rgba(255,255,255,0.18), transparent 70%)'
                  : 'radial-gradient(circle, rgba(220,38,38,0.42), transparent 70%)',
              }}
            />

            <div className="relative z-10">
              {/* Mode label + cycle */}
              <p
                className={`text-xs font-bold tracking-[0.3em] uppercase ${
                  isBreak ? 'text-zinc-200' : 'text-[var(--md-accent,#dc2626)]'
                }`}
              >
                {isBreak ? (ar ? 'راحة · BREAK' : 'BREAK') : ar ? 'دراسة · FOCUS' : 'FOCUS'}
              </p>
              <p className="mt-1.5 font-mono text-xs tabular-nums text-zinc-500">
                {ar ? `الدورة #${timer.cycleNumber}` : `Cycle #${timer.cycleNumber}`} · {timer.studyMinutes}m / {timer.breakMinutes}m
                {timer.subject ? ` · ${timer.subject}` : ''}
              </p>

              {/* Oversized Circular Countdown Ring */}
              <div className="relative mx-auto mt-7 flex h-68 w-68 items-center justify-center sm:h-80 sm:w-80">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 300 300">
                  <circle
                    cx="150"
                    cy="150"
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="9"
                  />
                  <circle
                    cx="150"
                    cy="150"
                    r={radius}
                    fill="none"
                    stroke={ringColor}
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    style={{
                      transition: 'stroke-dashoffset 0.35s linear',
                      filter: isBreak
                        ? 'drop-shadow(0 0 10px rgba(255,255,255,0.28))'
                        : 'drop-shadow(0 0 14px rgba(220,38,38,0.65))',
                    }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span
                    dir="ltr"
                    className="font-mono text-5xl font-semibold tracking-tight tabular-nums text-white sm:text-6xl"
                  >
                    {formatMmSs(remainingSec)}
                  </span>
                  <span className="mt-2.5 text-xs font-medium tracking-wider text-zinc-400">
                    {timer.status === 'running'
                      ? isBreak
                        ? ar
                          ? 'وقت الراحة جارٍ'
                          : 'Resting...'
                        : ar
                        ? 'التركيز جارٍ'
                        : 'Focusing...'
                      : timer.status === 'paused'
                      ? ar
                        ? 'متوقف مؤقتاً'
                        : 'Paused'
                      : ar
                      ? 'جاهز للبدء'
                      : 'Ready'}
                  </span>
                </div>
              </div>

              {/* 5 Essential Controls */}
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                {timer.status === 'idle' && (
                  <button
                    type="button"
                    onClick={handleStart}
                    className={`inline-flex h-12 min-w-[156px] items-center justify-center gap-2 rounded-xl px-7 text-sm font-semibold transition-all ${
                      isBreak
                        ? 'bg-white text-black hover:bg-zinc-200'
                        : 'btn-crimson text-white'
                    }`}
                  >
                    <Play className="h-4 w-4" />
                    <span>{ar ? 'ابدأ' : 'Start Focus'}</span>
                  </button>
                )}

                {timer.status === 'running' && (
                  <button
                    type="button"
                    onClick={handlePause}
                    className="inline-flex h-12 min-w-[136px] items-center justify-center gap-2 rounded-xl border border-white/[0.2] bg-white/[0.08] px-6 text-sm font-semibold text-white transition-all hover:bg-white/[0.15]"
                  >
                    <Pause className="h-4 w-4" />
                    <span>{ar ? 'إيقاف مؤقت' : 'Pause'}</span>
                  </button>
                )}

                {timer.status === 'paused' && (
                  <button
                    type="button"
                    onClick={handleResume}
                    className={`inline-flex h-12 min-w-[136px] items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold ${
                      isBreak ? 'bg-white text-black hover:bg-zinc-200' : 'btn-crimson text-white'
                    }`}
                  >
                    <Play className="h-4 w-4" />
                    <span>{ar ? 'استئناف' : 'Resume'}</span>
                  </button>
                )}

                {timer.status !== 'idle' && (
                  <>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 text-sm text-zinc-200 hover:bg-white/[0.09]"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>{ar ? 'إعادة' : 'Reset'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStop()}
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-red-800/55 bg-red-950/35 px-4 text-sm text-red-200 hover:bg-red-900/45"
                    >
                      <Square className="h-4 w-4" />
                      <span>{ar ? 'إيقاف' : 'Stop'}</span>
                    </button>
                  </>
                )}
              </div>

              {/* Sound Controls & Preview */}
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3 border-t border-white/[0.07] pt-5 text-xs">
                <button
                  type="button"
                  onClick={toggleSound}
                  className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white"
                >
                  {soundEnabled ? (
                    <Volume2 className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-zinc-500" />
                  )}
                  <span>{soundEnabled ? (ar ? 'الصوت مفعل' : 'Sound On') : ar ? 'الصوت مكتوم' : 'Muted'}</span>
                </button>
                <span className="text-zinc-700">·</span>
                <button
                  type="button"
                  onClick={() => playStudyCompleteSound(equippedSound, true)}
                  className="text-zinc-400 hover:text-white"
                >
                  {ar ? 'معاينة صوت نهاية الدراسة' : 'Preview Study End'}
                </button>
                <span className="text-zinc-700">·</span>
                <button
                  type="button"
                  onClick={() => playBreakCompleteSound(equippedSound, true)}
                  className="text-zinc-400 hover:text-white"
                >
                  {ar ? 'معاينة صوت نهاية الراحة' : 'Preview Break End'}
                </button>
              </div>
            </div>
          </div>

          {/* Independent Study & Break Duration Pickers */}
          <div className="mx-auto grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="surface-obsidian rounded-2xl p-4 sm:p-5">
              <label className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-300">
                {ar ? 'مدة الدراسة (دقيقة)' : 'Study Duration (min)'}
              </label>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[25, 50, 60, 90].map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={timer.status === 'running'}
                    onClick={() => updateStudyMinutes(m)}
                    className={`h-8 rounded-lg border px-3 font-mono text-xs tabular-nums transition-all disabled:opacity-40 ${
                      timer.studyMinutes === m
                        ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)]/18 text-white'
                        : 'border-white/[0.08] bg-black/35 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={360}
                disabled={timer.status === 'running'}
                value={timer.studyMinutes}
                onChange={(e) => updateStudyMinutes(Number(e.target.value))}
                className="mt-3 h-9 w-full rounded-lg border border-white/[0.1] bg-black/45 px-3 font-mono text-sm text-white disabled:opacity-40 focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                placeholder={ar ? 'مدة مخصصة' : 'Custom'}
              />
            </div>

            <div className="surface-obsidian rounded-2xl p-4 sm:p-5">
              <label className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-300">
                {ar ? 'مدة الراحة (دقيقة)' : 'Break Duration (min)'}
              </label>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[5, 10, 15].map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={timer.status === 'running'}
                    onClick={() => updateBreakMinutes(m)}
                    className={`h-8 rounded-lg border px-3 font-mono text-xs tabular-nums transition-all disabled:opacity-40 ${
                      timer.breakMinutes === m
                        ? 'border-white/60 bg-white/[0.12] text-white'
                        : 'border-white/[0.08] bg-black/35 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={120}
                disabled={timer.status === 'running'}
                value={timer.breakMinutes}
                onChange={(e) => updateBreakMinutes(Number(e.target.value))}
                className="mt-3 h-9 w-full rounded-lg border border-white/[0.1] bg-black/45 px-3 font-mono text-sm text-white disabled:opacity-40 focus:border-white/50 focus:outline-none"
                placeholder={ar ? 'مدة مخصصة' : 'Custom'}
              />
            </div>
          </div>

          {/* Optional subject + Today summary */}
          <div className="mx-auto flex max-w-xl flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#18181f]/75 p-4 sm:flex-row sm:items-center">
            <input
              type="text"
              value={timer.subject}
              onChange={(e) => setTimer((prev) => ({ ...prev, subject: e.target.value }))}
              placeholder={ar ? 'المادة أو الموضوع (اختياري)' : 'Subject / topic (optional)'}
              className="h-9 flex-1 rounded-lg border border-white/[0.1] bg-[#121217] px-3 text-xs text-white placeholder:text-zinc-500 focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
            />
            <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-400">
              {ar ? 'اليوم:' : 'Today:'} {formatDurationShort(stats.todaySec, lang)}
            </span>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: PRIVATE STUDY ROOMS                                          */}
      {/* =================================================================== */}
      {tab === 'rooms' && (
        <div className="mt-6 space-y-5">
          {roomNotice && (
            <div className="flex items-center justify-between rounded-xl border border-white/[0.12] bg-[#1a1a22] px-4 py-2.5 text-sm text-zinc-100">
              <span>{roomNotice}</span>
              <button type="button" onClick={() => setRoomNotice(null)} className="text-zinc-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {studyInvites.length > 0 && (
            <section className="surface-crimson rounded-2xl p-4 sm:p-5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-100">
                {ar ? 'دعوات غرف الدراسة' : 'Study Room Invitations'}
              </h2>
              <div className="mt-3 space-y-2.5">
                {studyInvites.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/50 p-3.5">
                    <div>
                      <p className="text-sm font-semibold text-white">{inv.roomName}</p>
                      <p className="text-xs text-zinc-400">@{inv.fromUsername} · {inv.subject}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void onRespondInvite(inv, true)}
                        className="btn-crimson inline-flex h-8 items-center gap-1 rounded-lg px-3.5 text-xs font-semibold text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {ar ? 'انضمام' : 'Join'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onRespondInvite(inv, false)}
                        className="h-8 rounded-lg border border-white/[0.12] px-3 text-xs text-zinc-300 hover:text-white"
                      >
                        {ar ? 'رفض' : 'Decline'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <form onSubmit={(e) => void handleCreateRoom(e)} className="grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-4 sm:grid-cols-4">
            <input
              type="text"
              required
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder={ar ? 'اسم الغرفة' : 'Room name'}
              className="h-10 rounded-lg border border-white/[0.12] bg-[#121217] px-3 text-sm text-white"
            />
            <input
              type="text"
              value={roomSubject}
              onChange={(e) => setRoomSubject(e.target.value)}
              placeholder={ar ? 'المادة' : 'Subject'}
              className="h-10 rounded-lg border border-white/[0.12] bg-[#121217] px-3 text-sm text-white"
            />
            <input
              type="number"
              min={5}
              max={240}
              value={roomTargetMin}
              onChange={(e) => setRoomTargetMin(Number(e.target.value) || 60)}
              className="h-10 rounded-lg border border-white/[0.12] bg-[#121217] px-3 font-mono text-sm text-white"
            />
            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--md-accent,#dc2626)] px-4 text-xs font-medium text-white"
            >
              <Plus className="h-4 w-4" />
              {ar ? 'إنشاء غرفة' : 'Create Room'}
            </button>
          </form>

          {activeRoom && (
            <div className="rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-white">{activeRoom.name}</h3>
                  <p className="text-xs text-zinc-400">
                    {activeRoom.subject} ·{' '}
                    {(() => {
                      const host = resolveRoomPerson(activeRoom.hostUid, {
                        username: activeRoom.hostUsername,
                      });
                      return (
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(host.uid)}
                          className="text-zinc-200 hover:text-white hover:underline"
                        >
                          {host.displayName}
                          {host.username ? <span dir="ltr" className="ms-1 text-zinc-400">(@{host.username})</span> : null}
                        </button>
                      );
                    })()}
                  </p>
                </div>
                {profile?.uid === activeRoom.hostUid && (
                  <button
                    type="button"
                    onClick={() => void handleRoomTimerToggle()}
                    className="h-9 rounded-lg bg-[var(--md-accent,#dc2626)] px-4 text-xs font-medium text-white"
                  >
                    {activeRoom.timerRunning ? (ar ? 'إيقاف المؤقت' : 'Pause Room') : ar ? 'تشغيل المؤقت' : 'Start Room'}
                  </button>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {(['studying', 'break', 'idle'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => void updateMyRoomStatus(st)}
                    className="h-8 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 text-xs text-zinc-200 hover:bg-white/[0.1]"
                  >
                    {st === 'studying' ? (ar ? 'أدرس الآن' : 'Studying') : st === 'break' ? (ar ? 'في راحة' : 'On Break') : ar ? 'متوقف' : 'Idle'}
                  </button>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {roomParticipants.map((p) => {
                  const person = resolveRoomPerson(p.uid, p);
                  return (
                    <div key={p.uid} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#121217] p-3">
                      <button
                        type="button"
                        onClick={() => onOpenProfile?.(p.uid)}
                        className="flex items-center gap-2.5 min-w-0 text-start group"
                      >
                        <AvatarWithFrame
                          displayName={person.displayName}
                          photoURL={person.photoURL}
                          avatarId={person.avatarId}
                          frameId={person.frameId}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-white group-hover:underline">
                            {person.displayName}
                          </p>
                          {person.username && (
                            <p className="text-[11px] text-zinc-400" dir="ltr">
                              @{person.username}
                            </p>
                          )}
                        </div>
                      </button>
                      <span className="shrink-0 text-xs text-zinc-400">{p.status}</span>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={(e) => void handleInviteRoom(e)} className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={inviteUsername}
                  onChange={(e) => setInviteUsername(e.target.value)}
                  dir="ltr"
                  placeholder={ar ? 'اسم مستخدم الصديق' : 'Friend username'}
                  className="h-9 flex-1 rounded-lg border border-white/[0.12] bg-[#121217] px-3 text-xs text-white"
                />
                <button
                  type="submit"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.05] px-3 text-xs text-white"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {ar ? 'دعوة' : 'Invite'}
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: STUDY STATISTICS                                             */}
      {/* =================================================================== */}
      {tab === 'stats' && (
        <div className="mt-6 space-y-5">
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <div className="rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-4">
              <p className="text-xs text-zinc-400">{ar ? 'اليوم' : 'Today'}</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-white">
                {formatDurationShort(stats.todaySec, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-4">
              <p className="text-xs text-zinc-400">{ar ? 'آخر 7 أيام' : 'Last 7 Days'}</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-white">
                {formatDurationShort(stats.weekSec, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-4">
              <p className="text-xs text-zinc-400">{ar ? 'هذا الشهر' : 'This Month'}</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-white">
                {formatDurationShort(stats.monthSec, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-4">
              <p className="text-xs text-zinc-400">{ar ? 'سلسلة الدراسة' : 'Study Streak'}</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-white">
                {studyStreak.current} <span className="text-xs text-zinc-500">{ar ? 'يوم' : 'd'}</span>
              </p>
            </div>
          </div>

          <section className="surface-obsidian rounded-2xl p-5 sm:p-6">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
              {ar ? 'نشاط آخر 7 أيام' : 'Last 7 Days Focus'}
            </h2>
            <div className="mt-5 grid h-44 grid-cols-7 items-end gap-2 sm:gap-3">
              {last7Days.map((d, i) => {
                const pct = d.sec > 0 ? Math.max(8, Math.round((d.sec / maxDaySec) * 100)) : 0;
                return (
                  <div key={d.dateStr} className="group flex h-full flex-col items-center justify-end gap-2">
                    <span className="font-mono text-[10px] tabular-nums text-zinc-400 transition-colors group-hover:text-white">
                      {d.sec > 0 ? `${Math.round(d.sec / 60)}m` : '—'}
                    </span>
                    <div className="flex w-full max-w-[40px] flex-1 items-end overflow-hidden rounded-lg bg-white/[0.06]">
                      {d.sec > 0 && (
                        <div
                          className="bar-rise w-full rounded-lg bg-gradient-to-t from-[#7f1d1d] via-[var(--md-accent,#dc2626)] to-red-400 transition-all group-hover:brightness-115"
                          style={{ height: `${pct}%`, '--bar-delay': `${i * 50}ms` } as React.CSSProperties}
                        />
                      )}
                    </div>
                    <span className="text-[10px] text-zinc-400">{d.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">{ar ? 'سجل الجلسات' : 'Study History'}</h2>
              <span className="font-mono text-xs text-zinc-400">
                {ar ? `الأطول: ${formatDurationHms(stats.longestSec)} · الجلسات: ${studySessions.length}` : `Longest: ${formatDurationHms(stats.longestSec)} · ${studySessions.length} sessions`}
              </span>
            </div>
            <div className="mt-3 divide-y divide-white/[0.06]">
              {studySessions.slice(0, 15).map((s) => (
                <div key={s.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">{s.subject}</p>
                    <p className="font-mono text-[11px] text-zinc-500">{s.dateStr}</p>
                  </div>
                  <span className="font-mono tabular-nums text-zinc-200">{formatDurationShort(s.durationSeconds, lang)}</span>
                </div>
              ))}
              {studySessions.length === 0 && (
                <p className="py-6 text-center text-xs text-zinc-500">
                  {ar ? 'لم تسجل أي جلسات دراسة بعد.' : 'No study sessions recorded yet.'}
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
