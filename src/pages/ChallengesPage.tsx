import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crown,
  Lock,
  LogOut,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Swords,
  Trash2,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { REWARDS } from '../lib/gamification';
import { useLanguage } from '../lib/i18n';
import { AvatarWithFrame } from '../components/AvatarWithFrame';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { PageId } from '../types/database';
import type {
  Challenge,
  ChallengeHabitDef,
  ChallengeInvitation,
  ChallengeParticipant,
  ChallengeProgressEntry,
  PlayerProfile,
  PublicProfile,
} from '../types/gamification';

interface ChallengesPageProps {
  todayStr: string;
  profile: PlayerProfile | null;
  friends: PublicProfile[];
  challenges: Challenge[];
  challengeInvites: ChallengeInvitation[];
  onCreateChallenge: (input: {
    name: string;
    durationDays: number;
    friendUids: string[];
    habits?: ChallengeHabitDef[];
  }) => Promise<{ ok: boolean; challengeId?: string; error?: string }>;
  onInviteFriend: (challenge: Challenge, friend: PublicProfile) => Promise<{ ok: boolean; error?: string }>;
  onRespondInvite: (inv: ChallengeInvitation, accept: boolean) => Promise<{ ok: boolean; error?: string }>;
  onUpdateDraft: (
    challengeId: string,
    patch: { name?: string; durationDays?: number; habits?: ChallengeHabitDef[] }
  ) => Promise<{ ok: boolean; error?: string }>;
  onStartChallenge: (challenge: Challenge) => Promise<{ ok: boolean; error?: string }>;
  onRestartChallenge: (challenge: Challenge) => Promise<{ ok: boolean; error?: string }>;
  onCancelChallenge: (challengeId: string) => Promise<{ ok: boolean; error?: string }>;
  onLeaveChallenge: (challenge: Challenge) => Promise<{ ok: boolean; error?: string }>;
  onAwardReward: (opts: {
    xpTxId: string;
    coinTxId?: string;
    baseXp: number;
    baseCoins?: number;
    xpSourceType: 'challenge_win';
    coinSourceType?: 'challenge_win';
    sourceId: string;
    descriptionAr: string;
    descriptionEn: string;
    applyBoosts?: boolean;
  }) => Promise<{ awarded: boolean; xp: number; coins: number; leveledUp: boolean; newLevel: number }>;
  onLoadPublicProfile?: (uid: string) => Promise<PublicProfile | null>;
  onOpenProfile?: (uid: string) => void;
  onNavigate: (page: PageId) => void;
}

export const ChallengesPage: React.FC<ChallengesPageProps> = ({
  todayStr,
  profile,
  friends,
  challenges,
  challengeInvites,
  onCreateChallenge,
  onInviteFriend,
  onRespondInvite,
  onUpdateDraft,
  onStartChallenge,
  onRestartChallenge,
  onCancelChallenge,
  onLeaveChallenge,
  onAwardReward,
  onLoadPublicProfile,
  onOpenProfile,
  onNavigate,
}) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';

  const [view, setView] = useState<'active' | 'history'>('active');
  const [leaderboardMode, setLeaderboardMode] = useState<'overall' | 'daily'>('overall');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Create form state (strictly pick from accepted friends)
  const [name, setName] = useState('');
  const [durationPreset, setDurationPreset] = useState<number | 'custom'>(7);
  const [customDuration, setCustomDuration] = useState(14);
  const [selectedFriendUids, setSelectedFriendUids] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Leader shared habit builder state (before start)
  const [newHabitTitle, setNewHabitTitle] = useState('');
  const [newHabitTarget, setNewHabitTarget] = useState('');
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [editHabitTitle, setEditHabitTitle] = useState('');
  const [editHabitTarget, setEditHabitTarget] = useState('');
  const [draftDuration, setDraftDuration] = useState(7);

  // Confirm dialogs
  const [confirmAction, setConfirmAction] = useState<
    'start' | 'restart' | 'end' | 'cancel' | 'leave' | null
  >(null);

  // Live subcollections
  const [participants, setParticipants] = useState<ChallengeParticipant[]>([]);
  const [progress, setProgress] = useState<ChallengeProgressEntry[]>([]);
  const [pendingInvitesForActive, setPendingInvitesForActive] = useState<ChallengeInvitation[]>([]);
  const [liveProfiles, setLiveProfiles] = useState<Record<string, PublicProfile>>({});
  const attemptedProfilesRef = useRef<Set<string>>(new Set());

  const visibleChallenges = useMemo(
    () =>
      challenges.filter((c) =>
        view === 'history' ? c.status === 'completed' : c.status !== 'completed'
      ),
    [challenges, view]
  );

  const activeChallenge = useMemo(
    () => visibleChallenges.find((c) => c.id === selectedId) ?? visibleChallenges[0] ?? null,
    [visibleChallenges, selectedId]
  );

  useEffect(() => {
    if (activeChallenge) setDraftDuration(activeChallenge.durationDays);
  }, [activeChallenge?.id, activeChallenge?.durationDays]);

  useEffect(() => {
    if (!activeChallenge) {
      setParticipants([]);
      setProgress([]);
      setPendingInvitesForActive([]);
      return;
    }
    const unsubP = onSnapshot(
      collection(db, 'challenges', activeChallenge.id, 'participants'),
      (snap) => {
        setParticipants(
          snap.docs.map((d) => {
            const r = d.data();
            return {
              uid: String(r.uid ?? d.id),
              username: String(r.username ?? ''),
              displayName: String(r.displayName ?? ''),
              avatarId: (r.avatarId as ChallengeParticipant['avatarId']) || 'monogram',
              frameId: (r.frameId as ChallengeParticipant['frameId']) || 'none',
              role: r.role === 'creator' ? 'creator' : 'member',
              totalCompleted: Number(r.totalCompleted ?? 0),
              totalPossible: Number(r.totalPossible ?? 0),
              completionRate: Number(r.completionRate ?? 0),
              todayCompleted: Number(r.todayCompleted ?? 0),
              todayPossible: Number(r.todayPossible ?? 0),
              todayRate: Number(r.todayRate ?? 0),
              points: Number(r.points ?? 0),
              rewardClaimed: Boolean(r.rewardClaimed),
              joinedAt: String(r.joinedAt ?? ''),
              updatedAt: new Date().toISOString(),
            };
          })
        );
      },
      () => setParticipants([])
    );

    const unsubProg = onSnapshot(
      collection(db, 'challenges', activeChallenge.id, 'progress'),
      (snap) => {
        setProgress(
          snap.docs.map((d) => {
            const r = d.data();
            return {
              id: d.id,
              uid: String(r.uid ?? ''),
              dateStr: String(r.dateStr ?? ''),
              habitId: String(r.habitId ?? ''),
              completedAt: new Date().toISOString(),
            };
          })
        );
      },
      () => setProgress([])
    );

    const unsubInvs = onSnapshot(
      query(
        collection(db, 'challenge_invitations'),
        where('challengeId', '==', activeChallenge.id),
        where('fromUid', '==', activeChallenge.creatorUid)
      ),
      (snap) => {
        setPendingInvitesForActive(
          snap.docs
            .map((d) => {
              const r = d.data();
              return {
                id: d.id,
                challengeId: String(r.challengeId ?? ''),
                challengeName: String(r.challengeName ?? ''),
                durationDays: Number(r.durationDays ?? 7),
                fromUid: String(r.fromUid ?? ''),
                fromUsername: String(r.fromUsername ?? ''),
                toUid: String(r.toUid ?? ''),
                toUsername: String(r.toUsername ?? ''),
                status: (r.status as ChallengeInvitation['status']) || 'pending',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
            })
            .filter((i) => i.status === 'pending')
        );
      },
      () => setPendingInvitesForActive([])
    );

    return () => {
      unsubP();
      unsubProg();
      unsubInvs();
    };
  }, [activeChallenge?.id, activeChallenge?.creatorUid]);

  useEffect(() => {
    if (!onLoadPublicProfile || !activeChallenge) return;
    const uids = Array.from(
      new Set([
        activeChallenge.creatorUid,
        ...(activeChallenge.winnerUid ? [activeChallenge.winnerUid] : []),
        ...participants.map((p) => p.uid),
        ...pendingInvitesForActive.map((i) => i.toUid),
      ])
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
  }, [activeChallenge?.id, activeChallenge?.creatorUid, activeChallenge?.winnerUid, participants, pendingInvitesForActive, onLoadPublicProfile]);

  const resolvePerson = (
    uid: string,
    fallback: {
      displayName?: string;
      username?: string;
      photoURL?: string | null;
      avatarId?: ChallengeParticipant['avatarId'];
      frameId?: ChallengeParticipant['frameId'];
    }
  ) => {
    const friendMatch = friends.find((f) => f.uid === uid);
    const live = liveProfiles[uid] ?? friendMatch;
    const selfMatch = profile?.uid === uid ? profile : null;
    const username = selfMatch?.username ?? live?.username ?? fallback.username ?? '';
    const displayName =
      selfMatch?.displayName ??
      live?.displayName ??
      (fallback.displayName && fallback.displayName.trim() ? fallback.displayName : username || 'Player');
    const photoURL = selfMatch?.photoURL ?? live?.photoURL ?? fallback.photoURL ?? null;
    const avatarId = selfMatch?.equippedAvatar ?? live?.avatarId ?? fallback.avatarId ?? 'monogram';
    const frameId = selfMatch?.equippedFrame ?? live?.frameId ?? fallback.frameId ?? 'none';
    return { uid, displayName, username, photoURL, avatarId, frameId };
  };

  const isLeader = Boolean(activeChallenge && profile && activeChallenge.creatorUid === profile.uid);
  const myParticipant = useMemo(
    () => participants.find((p) => p.uid === profile?.uid) ?? null,
    [participants, profile?.uid]
  );

  // Progress strictly filtered to current competition window
  const scopedProgress = useMemo(() => {
    if (!activeChallenge) return [];
    return progress.filter(
      (p) => p.dateStr >= activeChallenge.startDate && p.dateStr <= activeChallenge.endDate
    );
  }, [progress, activeChallenge]);

  const sortedLeaderboard = useMemo(() => {
    const arr = [...participants];
    if (leaderboardMode === 'daily') {
      arr.sort((a, b) => b.todayRate - a.todayRate || b.todayCompleted - a.todayCompleted);
    } else {
      arr.sort((a, b) => b.completionRate - a.completionRate || b.points - a.points);
    }
    return arr;
  }, [participants, leaderboardMode]);

  const todayCompletionLookup = useMemo(() => {
    const map = new Set<string>();
    for (const p of scopedProgress) {
      if (p.dateStr === todayStr) {
        map.add(`${p.uid}__${p.habitId}`);
      }
    }
    return map;
  }, [scopedProgress, todayStr]);

  const invitableFriends = useMemo(() => {
    if (!activeChallenge) return [];
    return friends.filter(
      (f) =>
        !activeChallenge.participantUids.includes(f.uid) &&
        !activeChallenge.invitedUids.includes(f.uid)
    );
  }, [friends, activeChallenge]);

  const handleToggleFriendPick = (uid: string) => {
    setSelectedFriendUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setNotice(null);
    const dur = durationPreset === 'custom' ? Math.max(1, Math.min(365, customDuration)) : durationPreset;
    const res = await onCreateChallenge({
      name: name.trim(),
      durationDays: dur,
      friendUids: selectedFriendUids,
      habits: [],
    });
    setSubmitting(false);
    if (res.ok && res.challengeId) {
      setShowCreate(false);
      setName('');
      setSelectedFriendUids([]);
      setView('active');
      setSelectedId(res.challengeId);
      setNotice(
        ar
          ? 'تم إنشاء المسابقة! الآن أضف العادات المشتركة وانتظر انضمام أصدقائك ثم اضغط "بدء المسابقة".'
          : 'Competition created! Now configure the shared habits, wait for friends to join, and click Start Competition.'
      );
    } else if (res.error) {
      setNotice(res.error);
    }
  };

  const handleAddSharedHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChallenge || !isLeader || activeChallenge.status !== 'pending') return;
    const title = newHabitTitle.trim();
    if (!title) return;
    const nextHabits: ChallengeHabitDef[] = [
      ...activeChallenge.habits,
      {
        id: `sh_${Date.now().toString(36)}_${activeChallenge.habits.length}`,
        title: title.slice(0, 100),
        ...(newHabitTarget.trim() ? { dailyTarget: newHabitTarget.trim().slice(0, 80) } : {}),
      },
    ];
    const res = await onUpdateDraft(activeChallenge.id, { habits: nextHabits });
    if (res.ok) {
      setNewHabitTitle('');
      setNewHabitTarget('');
    } else if (res.error) {
      setNotice(res.error);
    }
  };

  const handleSaveEditHabit = async () => {
    if (!activeChallenge || !editingHabitId || !editHabitTitle.trim()) return;
    const nextHabits = activeChallenge.habits.map((h) =>
      h.id === editingHabitId
        ? {
            ...h,
            title: editHabitTitle.trim().slice(0, 100),
            ...(editHabitTarget.trim() ? { dailyTarget: editHabitTarget.trim().slice(0, 80) } : {}),
          }
        : h
    );
    const res = await onUpdateDraft(activeChallenge.id, { habits: nextHabits });
    if (res.ok) {
      setEditingHabitId(null);
      setEditHabitTitle('');
      setEditHabitTarget('');
    } else if (res.error) {
      setNotice(res.error);
    }
  };

  const handleRemoveSharedHabit = async (habitId: string) => {
    if (!activeChallenge || !isLeader || activeChallenge.status !== 'pending') return;
    const nextHabits = activeChallenge.habits.filter((h) => h.id !== habitId);
    const res = await onUpdateDraft(activeChallenge.id, { habits: nextHabits });
    if (!res.ok && res.error) setNotice(res.error);
  };

  const handleUpdateDraftDuration = async () => {
    if (!activeChallenge || !isLeader || activeChallenge.status !== 'pending') return;
    const d = Math.max(1, Math.min(365, draftDuration));
    const res = await onUpdateDraft(activeChallenge.id, { durationDays: d });
    if (res.ok) {
      setNotice(ar ? `تم تحديث المدة إلى ${d} يوم.` : `Duration updated to ${d} days.`);
    } else if (res.error) {
      setNotice(res.error);
    }
  };

  const handleCancelPendingInvite = async (inv: ChallengeInvitation) => {
    if (!activeChallenge || !isLeader) return;
    try {
      await deleteDoc(doc(db, 'challenge_invitations', inv.id));
      await updateDoc(doc(db, 'challenges', activeChallenge.id), {
        invitedUids: activeChallenge.invitedUids.filter((id) => id !== inv.toUid),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to cancel invite');
    }
  };

  const handleToggleMyHabit = async (habitId: string) => {
    if (!activeChallenge || !profile || activeChallenge.status !== 'active') return;
    const entryId = `${profile.uid}_${todayStr}_${habitId}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const progRef = doc(db, 'challenges', activeChallenge.id, 'progress', entryId);
    const done = todayCompletionLookup.has(`${profile.uid}__${habitId}`);

    try {
      if (done) {
        await deleteDoc(progRef);
      } else {
        await setDoc(progRef, {
          uid: profile.uid,
          dateStr: todayStr,
          habitId,
          completedAt: serverTimestamp(),
        });
      }

      const validHabitIds = new Set(activeChallenge.habits.map((h) => h.id));
      const myEntries = scopedProgress.filter(
        (p) => p.uid === profile.uid && p.id !== entryId && validHabitIds.has(p.habitId)
      );
      if (!done) {
        myEntries.push({
          id: entryId,
          uid: profile.uid,
          dateStr: todayStr,
          habitId,
          completedAt: new Date().toISOString(),
        });
      }
      const totalPossible = Math.max(1, activeChallenge.habits.length * activeChallenge.durationDays);
      const totalCompleted = Math.min(totalPossible, myEntries.length);
      const completionRate = Math.min(100, Math.round((totalCompleted / totalPossible) * 100));

      const todayPossible = Math.max(1, activeChallenge.habits.length);
      const todayCompleted = Math.min(
        todayPossible,
        myEntries.filter((p) => p.dateStr === todayStr).length
      );
      const todayRate = Math.min(100, Math.round((todayCompleted / todayPossible) * 100));
      const points = completionRate * 10 + totalCompleted;

      await updateDoc(doc(db, 'challenges', activeChallenge.id, 'participants', profile.uid), {
        totalCompleted,
        totalPossible,
        completionRate,
        todayCompleted,
        todayPossible,
        todayRate,
        points,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleEndCompetition = async () => {
    if (!activeChallenge || !isLeader) return;
    const ranked = [...participants].sort(
      (a, b) => b.completionRate - a.completionRate || b.points - a.points
    );
    const winner = ranked[0] ?? null;
    try {
      await updateDoc(doc(db, 'challenges', activeChallenge.id), {
        status: 'completed',
        winnerUid: winner?.uid ?? null,
        winnerUsername: winner?.username ?? null,
        updatedAt: serverTimestamp(),
      });
      setView('history');
      setNotice(
        winner
          ? ar
            ? `انتهت المسابقة! الفائز: @${winner.username}`
            : `Competition ended! Winner: @${winner.username}`
          : ar
          ? 'انتهت المسابقة وحُفظت في السجل.'
          : 'Competition ended and saved to history.'
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to end competition');
    }
  };

  const handleClaimReward = async () => {
    if (!activeChallenge || !profile || !myParticipant || myParticipant.rewardClaimed) return;
    const isWinner = activeChallenge.winnerUid === profile.uid;
    const baseXp = isWinner ? REWARDS.CHALLENGE_WIN_XP : REWARDS.CHALLENGE_FINISH_XP;
    const baseCoins = isWinner ? REWARDS.CHALLENGE_WIN_COINS : REWARDS.CHALLENGE_FINISH_COINS;

    const res = await onAwardReward({
      xpTxId: `xp_chal_${activeChallenge.id}_r${activeChallenge.round ?? 1}_${profile.uid}`,
      coinTxId: `cn_chal_${activeChallenge.id}_r${activeChallenge.round ?? 1}_${profile.uid}`,
      baseXp,
      baseCoins,
      xpSourceType: 'challenge_win',
      coinSourceType: 'challenge_win',
      sourceId: activeChallenge.id,
      descriptionAr: isWinner ? `فوز في مسابقة: ${activeChallenge.name}` : `إكمال مسابقة: ${activeChallenge.name}`,
      descriptionEn: isWinner ? `Won competition: ${activeChallenge.name}` : `Finished competition: ${activeChallenge.name}`,
      applyBoosts: true,
    });
    if (res.awarded) {
      await updateDoc(doc(db, 'challenges', activeChallenge.id, 'participants', profile.uid), {
        rewardClaimed: true,
        updatedAt: serverTimestamp(),
      });
      setNotice(
        ar
          ? `تم استلام +${res.xp} XP و+${res.coins} عملة!`
          : `Claimed +${res.xp} XP and +${res.coins} Coins!`
      );
    }
  };

  const handleConfirm = async () => {
    if (!activeChallenge) return;
    const action = confirmAction;
    setConfirmAction(null);
    if (action === 'start') {
      const res = await onStartChallenge(activeChallenge);
      setNotice(
        res.ok
          ? ar
            ? 'بدأت المسابقة وتم قفل العادات المشتركة!'
            : 'Competition started! Shared habits are now locked.'
          : res.error ?? 'Error'
      );
    } else if (action === 'restart') {
      const res = await onRestartChallenge(activeChallenge);
      if (res.ok && profile) {
        await updateDoc(doc(db, 'challenges', activeChallenge.id, 'participants', profile.uid), {
          totalCompleted: 0,
          completionRate: 0,
          todayCompleted: 0,
          todayRate: 0,
          points: 0,
          rewardClaimed: false,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      setNotice(
        res.ok
          ? ar
            ? 'تمت إعادة فتح المسابقة لتعديل العادات المشتركة.'
            : 'Competition reopened so you can edit shared habits before restarting.'
          : res.error ?? 'Error'
      );
    } else if (action === 'end') {
      await handleEndCompetition();
    } else if (action === 'cancel') {
      const res = await onCancelChallenge(activeChallenge.id);
      if (res.ok) {
        setSelectedId(null);
        setNotice(ar ? 'تم إلغاء المسابقة.' : 'Competition cancelled.');
      } else if (res.error) setNotice(res.error);
    } else if (action === 'leave') {
      const res = await onLeaveChallenge(activeChallenge);
      if (res.ok) {
        setSelectedId(null);
        setNotice(ar ? 'غادرت المسابقة.' : 'You left the competition.');
      } else if (res.error) setNotice(res.error);
    }
  };

  const confirmCopy = (() => {
    if (confirmAction === 'start') {
      return {
        title: ar ? 'بدء المسابقة وقفل العادات' : 'Start Competition & Lock Habits',
        desc: ar
          ? 'بعد البدء سيتم قفل جميع العادات المشتركة لمنع أي تعديل غير عادل. هل أنت مستعد للبدء؟'
          : 'Once started, shared habits will be locked to keep the competition fair. Ready to start?',
        label: ar ? 'بدء المسابقة' : 'Start Competition',
        danger: false,
      };
    }
    if (confirmAction === 'restart') {
      return {
        title: ar ? 'إعادة تشغيل المسابقة' : 'Restart Competition',
        desc: ar
          ? 'سيتم فتح العادات المشتركة للتعديل وإعادة تعيين جدول التواريخ لجولة جديدة.'
          : 'This will reopen shared habits for editing and reset the competition schedule for a fresh round.',
        label: ar ? 'إعادة الفتح' : 'Reopen & Restart',
        danger: true,
      };
    }
    if (confirmAction === 'end') {
      return {
        title: ar ? 'إنهاء المسابقة' : 'End Competition',
        desc: ar
          ? 'سيتم إعلان الفائز وفق الترتيب الحالي وحفظ المسابقة في السجل.'
          : 'This will announce the winner based on current rankings and move the competition to history.',
        label: ar ? 'إنهاء المسابقة' : 'End Competition',
        danger: true,
      };
    }
    if (confirmAction === 'cancel') {
      return {
        title: ar ? 'إلغاء المسابقة' : 'Cancel Competition',
        desc: ar
          ? 'سيتم حذف المسابقة قبل بدئها نهائياً.'
          : 'This competition has not started yet and will be permanently deleted.',
        label: ar ? 'إلغاء نهائي' : 'Delete Competition',
        danger: true,
      };
    }
    return {
      title: ar ? 'مغادرة المسابقة' : 'Leave Competition',
      desc:
        activeChallenge?.status === 'active'
          ? ar
            ? 'المسابقة نشطة حالياً؛ مغادرتك ستفقدك أهلية الفوز والمكافآت وسيتم حذفك من الترتيب.'
            : 'This competition is active. Leaving forfeits winner rewards and removes you from the leaderboard.'
          : ar
          ? 'هل تريد مغادرة هذه المسابقة؟'
          : 'Leave this competition?',
      label: ar ? 'مغادرة' : 'Leave',
      danger: true,
    };
  })();

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <header className="surface-obsidian relative overflow-hidden rounded-3xl p-6 sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -end-16 h-56 w-56 rounded-full opacity-35 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(220,38,38,0.4), transparent 70%)' }}
        />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--md-accent,#dc2626)]">
              {ar ? 'ساحة المنافسة' : 'Competitive Arena'}
            </p>
            <h1 className="mt-1.5 flex items-center gap-2.5 font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              <Swords className="h-6 w-6 text-[var(--md-accent,#dc2626)]" />
              <span>{ar ? 'تحديات الأصدقاء' : 'Friends Challenges'}</span>
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              {ar
                ? 'أضف أصدقاءك أولاً، أنشئ مسابقة، حدد العادات المشتركة كقائد ثم ابدأ المنافسة.'
                : 'Add friends first, create a competition, configure shared habits as leader, then lock & start.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('friends')}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 text-xs font-medium text-zinc-100 transition-colors hover:border-white/30 hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Users className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
              <span>{ar ? `الأصدقاء (${friends.length})` : `Friends (${friends.length})`}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="btn-crimson inline-flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>{ar ? 'مسابقة جديدة' : 'New Competition'}</span>
            </button>
          </div>
        </div>
      </header>

      {notice && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/[0.12] bg-[#1a1a22]/90 px-4 py-3 text-sm text-zinc-100">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-zinc-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Incoming Competition Invitations */}
      {challengeInvites.length > 0 && (
        <section className="mt-5 rounded-xl border border-[var(--md-accent,#dc2626)]/45 bg-[#1b1418]/85 p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            {ar ? 'دعوات المسابقات الواردة' : 'Incoming Competition Invitations'}
          </h2>
          <div className="mt-3 space-y-2.5">
            {challengeInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col gap-3 rounded-lg border border-white/[0.1] bg-[#14141a]/90 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-semibold text-white">{inv.challengeName}</p>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {ar
                      ? `من القائد @${inv.fromUsername} · ${inv.durationDays} يوم`
                      : `From leader @${inv.fromUsername} · ${inv.durationDays} days`}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onRespondInvite(inv, true)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--md-accent,#dc2626)] px-3 text-xs font-medium text-white"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {ar ? 'قبول' : 'Accept'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onRespondInvite(inv, false)}
                    className="inline-flex h-8 items-center rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 text-xs text-zinc-200"
                  >
                    {ar ? 'رفض' : 'Reject'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* View Toggle */}
      <div className="mt-6 flex items-center gap-2 border-b border-white/[0.08] pb-3">
        <button
          type="button"
          onClick={() => setView('active')}
          className={`h-9 rounded-xl px-4 text-xs font-semibold transition-all ${
            view === 'active'
              ? 'bg-[var(--md-accent,#dc2626)] text-white shadow-[0_6px_18px_-8px_rgba(220,38,38,0.8)]'
              : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'
          }`}
        >
          {ar ? 'النشطة والإعداد' : 'Active & Setup'}{' '}
          <span className="ms-1 font-mono opacity-80">
            ({challenges.filter((c) => c.status !== 'completed').length})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setView('history')}
          className={`h-9 rounded-xl px-4 text-xs font-semibold transition-all ${
            view === 'history'
              ? 'bg-[var(--md-accent,#dc2626)] text-white shadow-[0_6px_18px_-8px_rgba(220,38,38,0.8)]'
              : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'
          }`}
        >
          {ar ? 'السجل المنتهي' : 'History'}{' '}
          <span className="ms-1 font-mono opacity-80">
            ({challenges.filter((c) => c.status === 'completed').length})
          </span>
        </button>
      </div>

      {/* Main Content */}
      {visibleChallenges.length === 0 ? (
        <div className="mt-8 rounded-xl border border-white/[0.1] bg-[#18181f]/82 px-5 py-16 text-center">
          <Swords className="mx-auto h-10 w-10 text-zinc-600" />
          <p className="mt-3 text-base font-medium text-zinc-100">
            {view === 'history'
              ? ar
                ? 'لا توجد مسابقات منتهية بعد'
                : 'No completed competitions yet'
              : ar
              ? 'لا توجد مسابقات حالياً'
              : 'No active competitions yet'}
          </p>
          <p className="mt-1.5 text-xs text-zinc-400">
            {friends.length === 0
              ? ar
                ? 'ابدأ بإضافة أصدقائك من قسم الأصدقاء ثم أنشئ أول مسابقة.'
                : 'Start by adding friends in the Friends section, then create your first competition.'
              : ar
              ? 'اضغط "مسابقة جديدة" لدعوة أصدقائك وتحديد العادات المشتركة.'
              : 'Click "New Competition" to invite your accepted friends and set shared habits.'}
          </p>
          {friends.length === 0 && (
            <button
              type="button"
              onClick={() => onNavigate('friends')}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--md-accent,#dc2626)] px-5 text-xs font-medium text-white"
            >
              <Users className="h-4 w-4" />
              {ar ? 'إضافة أصدقاء أولاً' : 'Add Friends First'}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sidebar list of competitions */}
          <aside className="space-y-2.5 lg:col-span-4">
            {visibleChallenges.map((c) => {
              const selected = activeChallenge?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`relative w-full overflow-hidden rounded-2xl border p-4 text-start transition-all duration-200 ${
                    selected
                      ? 'surface-crimson'
                      : 'surface-obsidian hover:border-white/[0.2]'
                  }`}
                >
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-2.5 start-0 w-[3px] rounded-full bg-[var(--md-accent,#dc2626)] shadow-[0_0_10px_rgba(220,38,38,0.85)]"
                    />
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-white">{c.name}</p>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-medium ${
                        c.status === 'active' ? 'text-[var(--md-accent,#dc2626)]' : 'text-zinc-400'
                      }`}
                    >
                      {c.status === 'active' && (
                        <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--md-accent,#dc2626)]" />
                      )}
                      {c.status === 'pending'
                        ? ar
                          ? 'إعداد'
                          : 'Setup'
                        : c.status === 'active'
                        ? ar
                          ? 'نشطة'
                          : 'Active'
                        : ar
                        ? 'منتهية'
                        : 'Ended'}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-xs tabular-nums text-zinc-400">
                    {c.durationDays}{ar ? 'ي' : 'd'} · {c.participantUids.length} {ar ? 'مشاركين' : 'members'} · {c.habits.length} {ar ? 'عادات' : 'habits'}
                  </p>
                </button>
              );
            })}
          </aside>

          {/* Selected Competition Detail */}
          {activeChallenge && (
            <div className="space-y-5 lg:col-span-8">
              {/* Header Card */}
              <div className="surface-obsidian rounded-2xl p-5 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-xl font-semibold text-white">{activeChallenge.name}</h2>
                      {(activeChallenge.habitsLocked || activeChallenge.status === 'active') && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300">
                          <Lock className="h-3.5 w-3.5 text-[var(--md-accent,#dc2626)]" />
                          {ar ? 'العادات مقفلة' : 'Habits locked'}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">
                      {(() => {
                        const leader = resolvePerson(activeChallenge.creatorUid, {
                          username: activeChallenge.creatorUsername,
                        });
                        return (
                          <>
                            {ar ? 'القائد: ' : 'Leader: '}
                            <button
                              type="button"
                              onClick={() => onOpenProfile?.(leader.uid)}
                              className="font-medium text-zinc-200 hover:text-white hover:underline"
                            >
                              {leader.displayName}
                              {leader.username ? <span dir="ltr" className="ms-1 text-zinc-400">(@{leader.username})</span> : null}
                            </button>
                            <span className="font-mono tabular-nums">
                              {' '}· {activeChallenge.durationDays} {ar ? 'يوم' : 'days'} · {activeChallenge.startDate} → {activeChallenge.endDate}
                            </span>
                          </>
                        );
                      })()}
                    </p>
                  </div>

                  {/* Management buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    {isLeader && activeChallenge.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmAction('start')}
                          disabled={activeChallenge.habits.length === 0}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--md-accent,#dc2626)] px-3.5 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {ar ? 'بدء المسابقة' : 'Start Competition'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction('cancel')}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 text-xs text-red-300 hover:bg-red-950/30 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {ar ? 'إلغاء' : 'Cancel'}
                        </button>
                      </>
                    )}
                    {isLeader && activeChallenge.status === 'active' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmAction('restart')}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 text-xs text-zinc-200 hover:bg-white/[0.08] whitespace-nowrap"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {ar ? 'تعديل / إعادة تشغيل' : 'Restart'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction('end')}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-700/60 bg-red-950/40 px-3 text-xs font-medium text-red-200 hover:bg-red-900/50 whitespace-nowrap"
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          {ar ? 'إنهاء المسابقة' : 'End'}
                        </button>
                      </>
                    )}
                    {!isLeader && activeChallenge.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => setConfirmAction('leave')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 text-xs text-zinc-300 hover:text-red-400 whitespace-nowrap"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        {ar ? 'مغادرة' : 'Leave'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Winner banner */}
                {activeChallenge.status === 'completed' && (
                  <div className="surface-crimson mt-4 flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3 text-white">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--md-accent,#dc2626)]/25 text-white">
                        <Trophy className="h-5 w-5" />
                      </span>
                      <p className="text-sm font-semibold">
                        {activeChallenge.winnerUid || activeChallenge.winnerUsername
                          ? (() => {
                              const winner = activeChallenge.winnerUid
                                ? resolvePerson(activeChallenge.winnerUid, {
                                    username: activeChallenge.winnerUsername ?? undefined,
                                  })
                                : null;
                              const label = winner
                                ? `${winner.displayName}${winner.username ? ` (@${winner.username})` : ''}`
                                : `@${activeChallenge.winnerUsername}`;
                              return (
                                <button
                                  type="button"
                                  onClick={() => winner && onOpenProfile?.(winner.uid)}
                                  className="hover:underline"
                                >
                                  {ar ? `الفائز: ${label}` : `Winner: ${label}`}
                                </button>
                              );
                            })()
                          : ar
                          ? 'انتهت المسابقة'
                          : 'Competition Completed'}
                      </p>
                    </div>
                    {myParticipant && !myParticipant.rewardClaimed && (
                      <button
                        type="button"
                        onClick={() => void handleClaimReward()}
                        className="btn-crimson h-9 rounded-xl px-4 text-xs font-semibold text-white"
                      >
                        {ar ? 'استلام المكافأة' : 'Claim Reward'}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Participants & Pending Invitations */}
              <section className="rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-5">
                <h3 className="text-sm font-semibold text-white">
                  {ar ? `المشاركون (${participants.length})` : `Participants (${participants.length})`}
                </h3>
                <div className="mt-3 flex flex-wrap gap-3">
                  {participants.map((p) => {
                    const person = resolvePerson(p.uid, p);
                    return (
                      <button
                        key={p.uid}
                        type="button"
                        onClick={() => onOpenProfile?.(p.uid)}
                        className="flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#121217]/80 px-3 py-2 text-start transition-colors hover:border-white/[0.2] group"
                      >
                        <AvatarWithFrame
                          displayName={person.displayName}
                          photoURL={person.photoURL}
                          avatarId={person.avatarId}
                          frameId={person.frameId}
                          size="sm"
                        />
                        <div className="text-xs min-w-0">
                          <p className="flex items-center gap-1 font-medium text-white group-hover:underline">
                            <span className="truncate">{person.displayName}</span>
                            {p.role === 'creator' && (
                              <Crown className="h-3 w-3 shrink-0 text-[var(--md-accent,#dc2626)]" />
                            )}
                          </p>
                          {person.username && (
                            <p className="text-[11px] text-zinc-400" dir="ltr">
                              @{person.username}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {pendingInvitesForActive.length > 0 && (
                  <div className="mt-4 border-t border-white/[0.07] pt-3">
                    <p className="text-xs font-medium text-zinc-400">
                      {ar ? 'دعوات معلقة:' : 'Pending invitations:'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {pendingInvitesForActive.map((inv) => {
                        const target = resolvePerson(inv.toUid, { username: inv.toUsername });
                        return (
                          <div
                            key={inv.id}
                            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs text-zinc-300"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenProfile?.(inv.toUid)}
                              className="hover:text-white hover:underline"
                            >
                              {target.displayName}
                              {target.username ? <span dir="ltr" className="ms-1 text-zinc-500">@{target.username}</span> : null}
                            </button>
                            {isLeader && (
                              <button
                                type="button"
                                onClick={() => void handleCancelPendingInvite(inv)}
                                aria-label="Cancel invite"
                                className="text-zinc-500 hover:text-red-400"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isLeader && activeChallenge.status === 'pending' && invitableFriends.length > 0 && (
                  <div className="mt-4 border-t border-white/[0.07] pt-3">
                    <p className="text-xs font-medium text-zinc-400">
                      {ar ? 'دعوة المزيد من الأصدقاء:' : 'Invite more accepted friends:'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {invitableFriends.map((f) => (
                        <button
                          key={f.uid}
                          type="button"
                          onClick={() => void onInviteFriend(activeChallenge, f)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-100 hover:border-[var(--md-accent,#dc2626)]"
                        >
                          <UserPlus className="h-3.5 w-3.5 text-[var(--md-accent,#dc2626)]" />
                          <span>{f.displayName}</span>
                          {f.username && <span dir="ltr" className="text-zinc-400">@{f.username}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* PHASE A: SHARED HABITS BUILDER (Before Start) */}
              {activeChallenge.status === 'pending' && (
                <section className="rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">
                      {ar ? 'العادات المشتركة (يحددها القائد)' : 'Shared Habits (Leader Setup)'}
                    </h3>
                    {isLeader && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={draftDuration}
                          onChange={(e) => setDraftDuration(Number(e.target.value) || 7)}
                          className="h-8 w-16 rounded-lg border border-white/[0.12] bg-[#121217] px-2 text-center font-mono text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleUpdateDraftDuration()}
                          className="h-8 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 text-xs text-zinc-200 hover:bg-white/[0.1]"
                        >
                          {ar ? 'حفظ المدة (يوم)' : 'Save Days'}
                        </button>
                      </div>
                    )}
                  </div>

                  {!isLeader && (
                    <p className="mt-2 text-xs text-zinc-400">
                      {ar
                        ? 'بانتظار قائد المجموعة لإتمام قائمة العادات المشتركة وبدء المسابقة.'
                        : 'Waiting for the leader to finalize shared habits and start the competition.'}
                    </p>
                  )}

                  <div className="mt-4 space-y-2">
                    {activeChallenge.habits.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-white/[0.12] py-6 text-center text-xs text-zinc-500">
                        {ar ? 'لم تتم إضافة عادات مشتركة بعد.' : 'No shared habits added yet.'}
                      </p>
                    ) : (
                      activeChallenge.habits.map((h) => (
                        <div
                          key={h.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#121217]/85 px-3.5 py-2.5"
                        >
                          {editingHabitId === h.id ? (
                            <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                              <input
                                type="text"
                                value={editHabitTitle}
                                onChange={(e) => setEditHabitTitle(e.target.value)}
                                className="h-8 flex-1 rounded border border-white/[0.15] bg-[#1a1a22] px-2.5 text-xs text-white"
                              />
                              <input
                                type="text"
                                value={editHabitTarget}
                                onChange={(e) => setEditHabitTarget(e.target.value)}
                                placeholder={ar ? 'الهدف اليومي' : 'Daily target'}
                                className="h-8 rounded border border-white/[0.15] bg-[#1a1a22] px-2.5 text-xs text-white sm:w-40"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEditHabit()}
                                  className="h-8 rounded bg-[var(--md-accent,#dc2626)] px-3 text-xs text-white"
                                >
                                  {ar ? 'حفظ' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingHabitId(null)}
                                  className="h-8 rounded bg-white/[0.06] px-2.5 text-xs text-zinc-300"
                                >
                                  {ar ? 'إلغاء' : 'Cancel'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="min-w-0">
                                <p className="truncate text-sm text-white">{h.title}</p>
                                {h.dailyTarget && (
                                  <p className="text-xs text-zinc-400">{h.dailyTarget}</p>
                                )}
                              </div>
                              {isLeader && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingHabitId(h.id);
                                      setEditHabitTitle(h.title);
                                      setEditHabitTarget(h.dailyTarget ?? '');
                                    }}
                                    className="rounded p-1.5 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveSharedHabit(h.id)}
                                    className="rounded p-1.5 text-zinc-400 hover:bg-white/[0.08] hover:text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {isLeader && (
                    <form onSubmit={(e) => void handleAddSharedHabit(e)} className="mt-4 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={newHabitTitle}
                        onChange={(e) => setNewHabitTitle(e.target.value)}
                        placeholder={ar ? 'اسم العادة (مثال: قراءة القرآن)' : 'Habit (e.g. Read 20 pages)'}
                        className="h-10 flex-1 rounded-lg border border-white/[0.12] bg-[#121217] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={newHabitTarget}
                        onChange={(e) => setNewHabitTarget(e.target.value)}
                        placeholder={ar ? 'الهدف اليومي (اختياري)' : 'Daily target (optional)'}
                        className="h-10 rounded-lg border border-white/[0.12] bg-[#121217] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--md-accent,#dc2626)] focus:outline-none sm:w-44"
                      />
                      <button
                        type="submit"
                        disabled={!newHabitTitle.trim()}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--md-accent,#dc2626)] px-4 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap"
                      >
                        <Plus className="h-4 w-4" />
                        {ar ? 'إضافة عادة' : 'Add Habit'}
                      </button>
                    </form>
                  )}
                </section>
              )}

              {/* PHASE B: ACTIVE CHECK-OFF + MATRIX TABLE */}
              {activeChallenge.status === 'active' && (
                <>
                  <section className="surface-obsidian rounded-2xl p-5">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
                      {ar ? `مهامك اليوم (${todayStr})` : `Your Habits Today (${todayStr})`}
                    </h3>
                    <div className="mt-3.5 space-y-2.5">
                      {activeChallenge.habits.map((h) => {
                        const done = profile ? todayCompletionLookup.has(`${profile.uid}__${h.id}`) : false;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => void handleToggleMyHabit(h.id)}
                            className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-start transition-all duration-200 ${
                              done
                                ? 'border-[var(--md-accent,#dc2626)]/45 bg-[var(--md-accent,#dc2626)]/12'
                                : 'border-white/[0.08] bg-black/40 hover:border-white/[0.22]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className={`text-sm font-semibold ${done ? 'text-zinc-300 line-through' : 'text-white'}`}>
                                {h.title}
                              </p>
                              {h.dailyTarget && <p className="text-xs text-zinc-500">{h.dailyTarget}</p>}
                            </div>
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-all ${
                                done
                                  ? 'check-pop border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)] text-white shadow-[0_0_14px_rgba(220,38,38,0.5)]'
                                  : 'border-white/[0.2] bg-transparent'
                              }`}
                            >
                              {done && <Check className="h-4 w-4 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Participant Progress Matrix Table */}
                  <section className="rounded-xl border border-white/[0.1] bg-[#18181f]/86 p-5">
                    <h3 className="text-sm font-semibold text-white">
                      {ar ? 'جدول تقدم المشاركين اليوم' : "Today's Participant Progress"}
                    </h3>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full border-collapse text-start text-xs">
                        <thead>
                          <tr className="border-b border-white/[0.1] text-zinc-400">
                            <th className="py-2.5 pe-4 text-start font-medium">{ar ? 'العادة' : 'Habit'}</th>
                            {participants.map((p) => {
                              const person = resolvePerson(p.uid, p);
                              return (
                                <th key={p.uid} className="px-3 py-2.5 text-center font-medium whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => onOpenProfile?.(p.uid)}
                                    className="text-zinc-200 hover:text-white hover:underline"
                                  >
                                    <div>{person.displayName}</div>
                                    {person.username && (
                                      <div className="text-[10px] font-normal text-zinc-500" dir="ltr">
                                        @{person.username}
                                      </div>
                                    )}
                                  </button>
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {activeChallenge.habits.map((h) => (
                            <tr key={h.id}>
                              <td className="py-3 pe-4 text-zinc-100 font-medium">{h.title}</td>
                              {participants.map((p) => {
                                const isDone = todayCompletionLookup.has(`${p.uid}__${h.id}`);
                                return (
                                  <td key={p.uid} className="px-3 py-3 text-center whitespace-nowrap">
                                    <span
                                      className={`inline-flex items-center gap-1 font-medium ${
                                        isDone ? 'text-white' : 'text-zinc-600'
                                      }`}
                                    >
                                      {isDone && (
                                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--md-accent,#dc2626)]" />
                                      )}
                                      {isDone
                                        ? ar
                                          ? 'مكتمل'
                                          : 'Done'
                                        : ar
                                        ? 'غير مكتمل'
                                        : 'Pending'}
                                    </span>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              )}

              {/* LEADERBOARD */}
              <section className="surface-obsidian rounded-2xl p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
                    {ar ? 'لوحة الصدارة' : 'Arena Standings'}
                  </h3>
                  <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-black/40 p-1">
                    <button
                      type="button"
                      onClick={() => setLeaderboardMode('overall')}
                      className={`h-7 rounded-lg px-3 text-xs font-semibold transition-all ${
                        leaderboardMode === 'overall'
                          ? 'bg-[var(--md-accent,#dc2626)] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {ar ? 'الإجمالي' : 'Overall'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeaderboardMode('daily')}
                      className={`h-7 rounded-lg px-3 text-xs font-semibold transition-all ${
                        leaderboardMode === 'daily'
                          ? 'bg-[var(--md-accent,#dc2626)] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {ar ? 'اليوم' : 'Daily'}
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  {sortedLeaderboard.map((p, idx) => {
                    const rate = leaderboardMode === 'daily' ? p.todayRate : p.completionRate;
                    const done = leaderboardMode === 'daily' ? p.todayCompleted : p.totalCompleted;
                    const poss = leaderboardMode === 'daily' ? p.todayPossible : p.totalPossible;
                    const person = resolvePerson(p.uid, p);
                    const isFirst = idx === 0 && rate > 0;
                    return (
                      <div
                        key={p.uid}
                        className={`relative overflow-hidden rounded-2xl border p-4 transition-all ${
                          isFirst
                            ? 'surface-crimson'
                            : 'border-white/[0.07] bg-black/35 hover:border-white/[0.16]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => onOpenProfile?.(p.uid)}
                            className="group flex min-w-0 items-center gap-3 text-start"
                          >
                            <span
                              className={`w-7 shrink-0 text-center font-mono text-sm font-bold tabular-nums ${
                                isFirst ? 'text-[var(--md-accent,#dc2626)]' : 'text-zinc-500'
                              }`}
                            >
                              #{idx + 1}
                            </span>
                            <AvatarWithFrame
                              displayName={person.displayName}
                              photoURL={person.photoURL}
                              avatarId={person.avatarId}
                              frameId={person.frameId}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-white group-hover:underline">
                                {person.displayName}
                              </p>
                              <p className="font-mono text-[11px] tabular-nums text-zinc-400">
                                {person.username ? <span dir="ltr">@{person.username} · </span> : null}
                                {done}/{poss} {ar ? 'عادات' : 'habits'} · {p.points} {ar ? 'نقطة' : 'pts'}
                              </p>
                            </div>
                          </button>
                          <span className="shrink-0 font-mono text-lg font-semibold tabular-nums text-white">
                            {rate}%
                          </span>
                        </div>
                        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                          <div
                            className="bar-expand h-full rounded-full"
                            style={{
                              width: `${rate}%`,
                              background: isFirst
                                ? 'linear-gradient(90deg, #7f1d1d, var(--md-accent, #dc2626), #ffffff)'
                                : 'linear-gradient(90deg, rgba(255,255,255,0.28), rgba(255,255,255,0.72))',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* CREATE COMPETITION MODAL */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setShowCreate(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/[0.12] bg-[#16161d] p-6 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {ar ? 'إنشاء مسابقة جديدة' : 'Create New Competition'}
              </h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-zinc-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateSubmit(e)} className="mt-4 space-y-4">
              <div>
                <label className="text-xs text-zinc-300">{ar ? 'اسم المسابقة' : 'Competition Name'}</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={ar ? 'مثال: تحدي الانضباط 7 أيام' : 'e.g. 7-Day Discipline'}
                  className="mt-1.5 h-10 w-full rounded-lg border border-white/[0.12] bg-[#101015] px-3 text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-zinc-300">{ar ? 'المدة (أيام)' : 'Duration (days)'}</label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {[7, 14, 30, 'custom' as const].map((preset) => (
                    <button
                      key={String(preset)}
                      type="button"
                      onClick={() => setDurationPreset(preset)}
                      className={`h-9 rounded-lg border px-3 text-xs font-medium ${
                        durationPreset === preset
                          ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent-soft,rgba(220,38,38,0.16))] text-white'
                          : 'border-white/[0.1] bg-white/[0.03] text-zinc-300'
                      }`}
                    >
                      {preset === 'custom' ? (ar ? 'مخصص' : 'Custom') : `${preset} ${ar ? 'يوم' : 'd'}`}
                    </button>
                  ))}
                </div>
                {durationPreset === 'custom' && (
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={customDuration}
                    onChange={(e) => setCustomDuration(Number(e.target.value) || 7)}
                    className="mt-2 h-9 w-28 rounded-lg border border-white/[0.12] bg-[#101015] px-3 font-mono text-sm text-white"
                  />
                )}
              </div>

              <div>
                <label className="text-xs text-zinc-300">
                  {ar ? 'دعوة أصدقاء (من قائمة أصدقائك المقبولين فقط)' : 'Invite Friends (accepted friends only)'}
                </label>
                {friends.length === 0 ? (
                  <div className="mt-2 rounded-lg border border-dashed border-white/[0.14] p-3 text-xs text-zinc-400">
                    {ar
                      ? 'ليس لديك أصدقاء مقبولون بعد. يمكنك إنشاء المسابقة الآن ودعوتهم بعد قبول طلبات الصداقة.'
                      : 'No accepted friends yet. You can create the competition now or add friends first.'}
                  </div>
                ) : (
                  <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#101015] p-2">
                    {friends.map((f) => {
                      const checked = selectedFriendUids.includes(f.uid);
                      return (
                        <button
                          key={f.uid}
                          type="button"
                          onClick={() => handleToggleFriendPick(f.uid)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-start text-xs ${
                            checked ? 'bg-[var(--md-accent-soft,rgba(220,38,38,0.16))] text-white' : 'text-zinc-300 hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <AvatarWithFrame
                              displayName={f.displayName}
                              photoURL={f.photoURL}
                              avatarId={f.avatarId}
                              frameId={f.frameId}
                              size="sm"
                            />
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-white">{f.displayName}</span>
                              {f.username && (
                                <span className="block text-[11px] text-zinc-400" dir="ltr">
                                  @{f.username}
                                </span>
                              )}
                            </span>
                          </span>
                          {checked && <Check className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <p className="text-xs text-zinc-400">
                {ar
                  ? 'ملاحظة: بصفتك قائد المجموعة، يمكنك إضافة وتعديل العادات المشتركة بعد إنشاء المسابقة وقبل بدئها.'
                  : 'Note: As leader, you will configure and lock the shared habits before starting the competition.'}
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="h-10 rounded-lg border border-white/[0.12] px-4 text-xs text-zinc-300"
                >
                  {ar ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !name.trim()}
                  className="h-10 rounded-lg bg-[var(--md-accent,#dc2626)] px-5 text-xs font-medium text-white disabled:opacity-50"
                >
                  {submitting ? (ar ? 'جارٍ الإنشاء...' : 'Creating...') : ar ? 'إنشاء المسابقة' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmCopy.title}
        description={confirmCopy.desc}
        confirmLabel={confirmCopy.label}
        cancelLabel={ar ? 'تراجع' : 'Cancel'}
        danger={confirmCopy.danger}
        onConfirm={() => void handleConfirm()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
