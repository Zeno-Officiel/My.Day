import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import { getCasablancaDateString, shiftDate } from '../lib/dates';
import {
  ACHIEVEMENTS,
  computeStreaksFromDates,
  generateDefaultUsername,
  getLevelFromXp,
  getPeriodKey,
  getRankForLevel,
  getStoreItem,
  isSafeImageUrl,
  isValidUsername,
  looksLikeEmail,
  normalizeUsername,
  REWARDS,
  sanitizePublicDisplayName,
  validateUsernameInput,
} from '../lib/gamification';
import { applyThemeAndAccent, playSoundPack } from '../lib/themes';
import type {
  AccentId,
  AchievementClaim,
  AvatarId,
  BoostType,
  Challenge,
  ChallengeHabitDef,
  ChallengeInvitation,
  CoinTransaction,
  FrameId,
  FriendRequest,
  InventoryItem,
  PlayerProfile,
  PomodoroSettings,
  PublicProfile,
  PurchaseRecord,
  RewardToast,
  SoundPackId,
  StudyRoom,
  StudyRoomInvitation,
  StudySessionRecord,
  ThemeId,
  XpTransaction,
} from '../types/gamification';
import type { Habit, HabitCompletion, WorkoutSession } from '../types/database';
import { useLanguage } from '../lib/i18n';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

const DEFAULT_POMODORO: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  autoTransition: false,
  soundEnabled: true,
  showCountdown: true,
};

const POMODORO_STORAGE_KEY = 'myday_pomodoro_settings';

export function loadPomodoroSettings(): PomodoroSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_POMODORO };
  try {
    const raw = window.localStorage.getItem(POMODORO_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_POMODORO };
    const p = JSON.parse(raw) as Partial<PomodoroSettings>;
    return {
      focusMinutes: Math.max(1, Math.min(180, Number(p.focusMinutes) || 25)),
      shortBreakMinutes: Math.max(1, Math.min(60, Number(p.shortBreakMinutes) || 5)),
      longBreakMinutes: Math.max(1, Math.min(90, Number(p.longBreakMinutes) || 15)),
      sessionsBeforeLongBreak: Math.max(1, Math.min(12, Number(p.sessionsBeforeLongBreak) || 4)),
      autoTransition: Boolean(p.autoTransition),
      soundEnabled: typeof p.soundEnabled === 'boolean' ? p.soundEnabled : true,
      showCountdown: typeof p.showCountdown === 'boolean' ? p.showCountdown : true,
    };
  } catch {
    return { ...DEFAULT_POMODORO };
  }
}

export function savePomodoroSettings(next: PomodoroSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function defaultProfile(user: User): PlayerProfile {
  const now = new Date().toISOString();
  return {
    uid: user.uid,
    username: null,
    normalizedUsername: null,
    displayName: sanitizePublicDisplayName(user.displayName, 'Player'),
    photoURL: user.photoURL && isSafeImageUrl(user.photoURL) ? user.photoURL : null,
    xpTotal: 0,
    coins: 0,
    coinsEarnedTotal: 0,
    coinsSpentTotal: 0,
    level: 1,
    rank: 'beginner',
    equippedTheme: 'default_crimson',
    equippedAccent: 'crimson',
    equippedSound: 'classic',
    equippedFrame: 'none',
    equippedAvatar: 'monogram',
    profileBackgroundId: 'default_crimson',
    profileVisibility: 'public',
    showcasedAchievements: [],
    earnedBadges: [],
    activeXpBoostEndsAt: null,
    activeCoinsBoostEndsAt: null,
    longestHabitStreak: 0,
    longestStudyStreak: 0,
    longestWorkoutStreak: 0,
    longestOverallStreak: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function useGamification(
  user: User | null,
  todayStr: string,
  habits: Habit[],
  completions: HabitCompletion[],
  workoutSessions: WorkoutSession[]
) {
  const uid = user?.uid ?? null;
  const { lang } = useLanguage();
  const langRef = useRef(lang);
  langRef.current = lang;

  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [xpHistory, setXpHistory] = useState<XpTransaction[]>([]);
  const [coinHistory, setCoinHistory] = useState<CoinTransaction[]>([]);
  const [claims, setClaims] = useState<AchievementClaim[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [studySessions, setStudySessions] = useState<StudySessionRecord[]>([]);
  const [studyRooms, setStudyRooms] = useState<StudyRoom[]>([]);
  const [studyInvites, setStudyInvites] = useState<StudyRoomInvitation[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [challengeInvites, setChallengeInvites] = useState<ChallengeInvitation[]>([]);
  const [incomingFriendRequests, setIncomingFriendRequests] = useState<FriendRequest[]>([]);
  const [outgoingFriendRequests, setOutgoingFriendRequests] = useState<FriendRequest[]>([]);
  const [friends, setFriends] = useState<PublicProfile[]>([]);
  const [friendshipDocIds, setFriendshipDocIds] = useState<Record<string, string>>({});
  const [toasts, setToasts] = useState<RewardToast[]>([]);
  const [loading, setLoading] = useState(false);

  const pushToast = useCallback((toast: Omit<RewardToast, 'id'>) => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Apply theme & accent whenever equipped cosmetic changes
  useEffect(() => {
    applyThemeAndAccent(
      profile?.equippedTheme ?? 'default_crimson',
      profile?.equippedAccent ?? 'crimson'
    );
  }, [profile?.equippedTheme, profile?.equippedAccent]);

  const mapProfileDoc = useCallback((u: User, raw: Record<string, unknown>): PlayerProfile => {
    const xpTotal = Math.max(0, Math.floor(Number(raw.xpTotal ?? 0)));
    const level = getLevelFromXp(xpTotal);
    const nowMs = Date.now();
    const rawXpBoost = typeof raw.activeXpBoostEndsAt === 'number' ? raw.activeXpBoostEndsAt : null;
    const rawCoinBoost = typeof raw.activeCoinsBoostEndsAt === 'number' ? raw.activeCoinsBoostEndsAt : null;
    const rawUsername = typeof raw.username === 'string' && raw.username ? raw.username : null;
    const rawNorm =
      typeof raw.normalizedUsername === 'string' && raw.normalizedUsername
        ? raw.normalizedUsername
        : rawUsername
          ? normalizeUsername(rawUsername)
          : null;
    const rawPhoto =
      typeof raw.photoURL === 'string' && isSafeImageUrl(raw.photoURL)
        ? raw.photoURL
        : u.photoURL && isSafeImageUrl(u.photoURL) && raw.photoURL !== null
          ? u.photoURL
          : null;
    const equippedTheme = (raw.equippedTheme as ThemeId) || 'default_crimson';
    return {
      uid: u.uid,
      username: rawUsername,
      normalizedUsername: rawNorm,
      displayName: sanitizePublicDisplayName(
        (raw.displayName as string) || u.displayName,
        'Player'
      ),
      photoURL: rawPhoto,
      xpTotal,
      coins: Math.max(0, Math.floor(Number(raw.coins ?? 0))),
      coinsEarnedTotal: Math.max(0, Math.floor(Number(raw.coinsEarnedTotal ?? 0))),
      coinsSpentTotal: Math.max(0, Math.floor(Number(raw.coinsSpentTotal ?? 0))),
      level,
      rank: getRankForLevel(level),
      equippedTheme,
      equippedAccent: (raw.equippedAccent as AccentId) || 'crimson',
      equippedSound: (raw.equippedSound as SoundPackId) || 'classic',
      equippedFrame: (raw.equippedFrame as FrameId) || 'none',
      equippedAvatar: (raw.equippedAvatar as AvatarId) || 'monogram',
      profileBackgroundId: (raw.profileBackgroundId as ThemeId) || equippedTheme,
      profileVisibility: raw.profileVisibility === 'private' ? 'private' : 'public',
      showcasedAchievements: Array.isArray(raw.showcasedAchievements)
        ? (raw.showcasedAchievements as string[]).slice(0, 12)
        : [],
      earnedBadges: Array.isArray(raw.earnedBadges) ? (raw.earnedBadges as string[]) : [],
      activeXpBoostEndsAt: rawXpBoost && rawXpBoost > nowMs ? rawXpBoost : null,
      activeCoinsBoostEndsAt: rawCoinBoost && rawCoinBoost > nowMs ? rawCoinBoost : null,
      longestHabitStreak: Number(raw.longestHabitStreak ?? 0),
      longestStudyStreak: Number(raw.longestStudyStreak ?? 0),
      longestWorkoutStreak: Number(raw.longestWorkoutStreak ?? 0),
      longestOverallStreak: Number(raw.longestOverallStreak ?? 0),
      createdAt: toIso(raw.createdAt),
      updatedAt: toIso(raw.updatedAt),
    };
  }, []);

  const profileRef = useRef<PlayerProfile | null>(null);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const challengesRef = useRef<Challenge[]>([]);
  useEffect(() => {
    challengesRef.current = challenges;
  }, [challenges]);

  const assigningDefaultUsernameUidRef = useRef<string | null>(null);

  const syncPublicProfile = useCallback(async (next: PlayerProfile) => {
    if (!next.username) return;
    const normalized = next.normalizedUsername || normalizeUsername(next.username);
    if (!isValidUsername(normalized)) return;
    const safeDisplay = sanitizePublicDisplayName(next.displayName, 'Player').slice(0, 120);
    const safePhoto = next.photoURL && isSafeImageUrl(next.photoURL) ? next.photoURL.slice(0, 1000) : null;
    const completedChallengesCount = challengesRef.current.filter(
      (c) => c.status === 'completed' && c.participantUids.includes(next.uid)
    ).length;
    try {
      await setDoc(
        doc(db, 'public_profiles', next.uid),
        {
          uid: next.uid,
          username: next.username,
          normalizedUsername: normalized,
          displayName: safeDisplay,
          photoURL: safePhoto,
          avatarId: next.equippedAvatar,
          frameId: next.equippedFrame,
          profileBackgroundId: next.profileBackgroundId || next.equippedTheme,
          level: getLevelFromXp(next.xpTotal),
          xpTotal: next.xpTotal,
          rank: getRankForLevel(getLevelFromXp(next.xpTotal)),
          visibility: next.profileVisibility,
          showcasedAchievements: next.showcasedAchievements.slice(0, 12),
          earnedBadges: next.earnedBadges.slice(0, 100),
          longestOverallStreak: next.longestOverallStreak,
          completedChallengesCount,
          lastSeenAt: Date.now(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      // non-fatal
    }
  }, []);

  // Lightweight online presence heartbeat (every 2 minutes while visible)
  useEffect(() => {
    if (!uid || !profile?.username) return;
    const ping = () => {
      if (document.visibilityState !== 'visible') return;
      void updateDoc(doc(db, 'public_profiles', uid), {
        lastSeenAt: Date.now(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    };
    ping();
    const id = window.setInterval(ping, 120_000);
    document.addEventListener('visibilitychange', ping);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', ping);
    };
  }, [uid, profile?.username]);

  // Load initial gamification state
  const refreshGamification = useCallback(async () => {
    if (!user || !uid) {
      setProfile(null);
      setXpHistory([]);
      setCoinHistory([]);
      setClaims([]);
      setInventory([]);
      setPurchases([]);
      setStudySessions([]);
      setStudyRooms([]);
      setStudyInvites([]);
      setChallenges([]);
      setChallengeInvites([]);
      setIncomingFriendRequests([]);
      setOutgoingFriendRequests([]);
      setFriends([]);
      setFriendshipDocIds({});
      return;
    }

    setLoading(true);
    try {
      const profRef = doc(db, 'users', uid, 'gamification', 'profile');
      let profSnap = await getDoc(profRef);

      const assignUniqueDefaultUsername = async (mode: 'create' | 'update'): Promise<boolean> => {
        if (assigningDefaultUsernameUidRef.current === uid) return false;
        assigningDefaultUsernameUidRef.current = uid;
        const init = defaultProfile(user);
        const safeFallbackDisplay = sanitizePublicDisplayName(init.displayName, 'Player').slice(0, 120);
        const completedChallengesCount = challengesRef.current.filter(
          (c) => c.status === 'completed' && c.participantUids.includes(uid)
        ).length;

        try {
          for (let attempt = 0; attempt < 5; attempt++) {
            const digits = attempt < 2 ? 6 : attempt < 4 ? 7 : 8;
            const candidate = generateDefaultUsername(digits);
            const uRef = doc(db, 'usernames', candidate);
            const pubRef = doc(db, 'public_profiles', uid);
            try {
              await runTransaction(db, async (tx) => {
                const [uSnap, pSnap] = await Promise.all([tx.get(uRef), tx.get(profRef)]);
                if (uSnap.exists() && uSnap.data()?.uid !== uid) {
                  throw new Error('USERNAME_COLLISION');
                }

                if (pSnap.exists()) {
                  const pData = pSnap.data() as Record<string, unknown>;
                  if (typeof pData.username === 'string' && pData.username.trim()) {
                    return; // Already has a username; keep it untouched
                  }
                  const safeDisplay = sanitizePublicDisplayName(
                    (pData.displayName as string) || user.displayName,
                    safeFallbackDisplay
                  ).slice(0, 120);
                  const safePhoto =
                    typeof pData.photoURL === 'string' && isSafeImageUrl(pData.photoURL)
                      ? pData.photoURL.slice(0, 1000)
                      : null;
                  const xpVal = Math.max(0, Math.floor(Number(pData.xpTotal ?? 0)));
                  const lvl = getLevelFromXp(xpVal);

                  if (!uSnap.exists()) {
                    tx.set(uRef, {
                      uid,
                      username: candidate,
                      normalizedUsername: candidate,
                      displayName: safeDisplay,
                      createdAt: serverTimestamp(),
                    });
                  }
                  tx.update(profRef, {
                    username: candidate,
                    normalizedUsername: candidate,
                    updatedAt: serverTimestamp(),
                  });
                  tx.set(
                    pubRef,
                    {
                      uid,
                      username: candidate,
                      normalizedUsername: candidate,
                      displayName: safeDisplay,
                      photoURL: safePhoto,
                      avatarId: (pData.equippedAvatar as AvatarId) || 'monogram',
                      frameId: (pData.equippedFrame as FrameId) || 'none',
                      profileBackgroundId:
                        (pData.profileBackgroundId as ThemeId) ||
                        (pData.equippedTheme as ThemeId) ||
                        'default_crimson',
                      level: lvl,
                      xpTotal: xpVal,
                      rank: getRankForLevel(lvl),
                      visibility: pData.profileVisibility === 'private' ? 'private' : 'public',
                      showcasedAchievements: Array.isArray(pData.showcasedAchievements)
                        ? (pData.showcasedAchievements as string[]).slice(0, 12)
                        : [],
                      earnedBadges: Array.isArray(pData.earnedBadges)
                        ? (pData.earnedBadges as string[]).slice(0, 100)
                        : [],
                      longestOverallStreak: Number(pData.longestOverallStreak ?? 0),
                      completedChallengesCount,
                      lastSeenAt: Date.now(),
                      updatedAt: serverTimestamp(),
                    },
                    { merge: true }
                  );
                } else {
                  if (mode === 'update') return;
                  if (!uSnap.exists()) {
                    tx.set(uRef, {
                      uid,
                      username: candidate,
                      normalizedUsername: candidate,
                      displayName: safeFallbackDisplay,
                      createdAt: serverTimestamp(),
                    });
                  }
                  tx.set(profRef, {
                    uid,
                    username: candidate,
                    normalizedUsername: candidate,
                    displayName: safeFallbackDisplay,
                    photoURL: init.photoURL,
                    xpTotal: 0,
                    coins: 0,
                    coinsEarnedTotal: 0,
                    coinsSpentTotal: 0,
                    equippedTheme: 'default_crimson',
                    equippedAccent: 'crimson',
                    equippedSound: 'classic',
                    equippedFrame: 'none',
                    equippedAvatar: 'monogram',
                    profileBackgroundId: 'default_crimson',
                    profileVisibility: 'public',
                    showcasedAchievements: [],
                    earnedBadges: [],
                    activeXpBoostEndsAt: null,
                    activeCoinsBoostEndsAt: null,
                    longestHabitStreak: 0,
                    longestStudyStreak: 0,
                    longestWorkoutStreak: 0,
                    longestOverallStreak: 0,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                  tx.set(pubRef, {
                    uid,
                    username: candidate,
                    normalizedUsername: candidate,
                    displayName: safeFallbackDisplay,
                    photoURL: init.photoURL,
                    avatarId: 'monogram',
                    frameId: 'none',
                    profileBackgroundId: 'default_crimson',
                    level: 1,
                    xpTotal: 0,
                    rank: 'beginner',
                    visibility: 'public',
                    showcasedAchievements: [],
                    earnedBadges: [],
                    longestOverallStreak: 0,
                    completedChallengesCount: 0,
                    lastSeenAt: Date.now(),
                    updatedAt: serverTimestamp(),
                  });
                }
              });
              return true;
            } catch (txErr) {
              if (txErr instanceof Error && txErr.message === 'USERNAME_COLLISION') {
                continue;
              }
              throw txErr;
            }
          }
          return false;
        } finally {
          assigningDefaultUsernameUidRef.current = null;
        }
      };

      if (!profSnap.exists()) {
        let createdWithUsername = false;
        try {
          createdWithUsername = await assignUniqueDefaultUsername('create');
        } catch (err) {
          console.warn('Default username creation failed:', err instanceof Error ? err.message : String(err));
        }
        if (!createdWithUsername) {
          const init = defaultProfile(user);
          await setDoc(profRef, {
            uid,
            username: null,
            displayName: init.displayName.slice(0, 120),
            photoURL: init.photoURL,
            xpTotal: 0,
            coins: 0,
            coinsEarnedTotal: 0,
            coinsSpentTotal: 0,
            equippedTheme: 'default_crimson',
            equippedAccent: 'crimson',
            equippedSound: 'classic',
            equippedFrame: 'none',
            equippedAvatar: 'monogram',
            profileBackgroundId: 'default_crimson',
            profileVisibility: 'public',
            showcasedAchievements: [],
            earnedBadges: [],
            activeXpBoostEndsAt: null,
            activeCoinsBoostEndsAt: null,
            longestHabitStreak: 0,
            longestStudyStreak: 0,
            longestWorkoutStreak: 0,
            longestOverallStreak: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        profSnap = await getDoc(profRef);
      } else {
        const existingRaw = profSnap.data() as Record<string, unknown>;
        const hasUsername = typeof existingRaw.username === 'string' && existingRaw.username.trim().length > 0;
        if (!hasUsername) {
          try {
            const assigned = await assignUniqueDefaultUsername('update');
            if (assigned) {
              profSnap = await getDoc(profRef);
            }
          } catch (err) {
            console.warn('Default username backfill failed:', err instanceof Error ? err.message : String(err));
          }
        }
      }

      if (profSnap.exists()) {
        const rawData = profSnap.data() as Record<string, unknown>;
        const mapped = mapProfileDoc(user, rawData);
        profileRef.current = mapped;
        setProfile(mapped);
        // Safe non-destructive migration for legacy accounts missing normalizedUsername
        if (mapped.username && !rawData.normalizedUsername && mapped.normalizedUsername) {
          const norm = mapped.normalizedUsername;
          const uname = mapped.username;
          const disp = sanitizePublicDisplayName(mapped.displayName, uname).slice(0, 120);
          void (async () => {
            try {
              const uRef = doc(db, 'usernames', norm);
              const uSnap = await getDoc(uRef);
              if (uSnap.exists() && uSnap.data()?.uid !== uid) return;
              const batch = writeBatch(db);
              if (uSnap.exists()) {
                batch.update(uRef, {
                  username: uname,
                  normalizedUsername: norm,
                  displayName: disp,
                });
              } else {
                batch.set(uRef, {
                  uid,
                  username: uname,
                  normalizedUsername: norm,
                  displayName: disp,
                  createdAt: serverTimestamp(),
                });
              }
              batch.update(profRef, {
                normalizedUsername: norm,
                updatedAt: serverTimestamp(),
              });
              await batch.commit();
            } catch {
              // non-fatal legacy backfill
            }
          })();
        }
        if (mapped.username) {
          void syncPublicProfile(mapped);
        }
      }

      const [xpSnap, coinSnap, claimsSnap, invSnap, purSnap, studySnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'xp_transactions'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'coin_transactions'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'achievement_claims'), limit(250))),
        getDocs(query(collection(db, 'users', uid, 'inventory'), limit(150))),
        getDocs(query(collection(db, 'users', uid, 'purchases'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'study_sessions'), orderBy('createdAt', 'desc'), limit(200))),
      ]);

      setXpHistory(
        xpSnap.docs.map((d) => {
          const r = d.data();
          return {
            id: d.id,
            amount: Number(r.amount ?? 0),
            baseAmount: Number(r.baseAmount ?? 0),
            multiplier: Number(r.multiplier ?? 1),
            sourceType: r.sourceType as XpTransaction['sourceType'],
            sourceId: String(r.sourceId ?? ''),
            description: String(r.description ?? ''),
            createdAt: toIso(r.createdAt),
          };
        })
      );

      setCoinHistory(
        coinSnap.docs.map((d) => {
          const r = d.data();
          return {
            id: d.id,
            amount: Number(r.amount ?? 0),
            baseAmount: Number(r.baseAmount ?? 0),
            multiplier: Number(r.multiplier ?? 1),
            sourceType: r.sourceType as CoinTransaction['sourceType'],
            sourceId: String(r.sourceId ?? ''),
            description: String(r.description ?? ''),
            createdAt: toIso(r.createdAt),
          };
        })
      );

      setClaims(
        claimsSnap.docs.map((d) => {
          const r = d.data();
          return {
            id: d.id,
            achievementId: String(r.achievementId ?? ''),
            periodKey: String(r.periodKey ?? ''),
            category: r.category as AchievementClaim['category'],
            xpAwarded: Number(r.xpAwarded ?? 0),
            coinsAwarded: Number(r.coinsAwarded ?? 0),
            claimedAt: toIso(r.claimedAt),
          };
        })
      );

      setInventory(
        invSnap.docs.map((d) => {
          const r = d.data();
          return {
            id: d.id,
            itemId: String(r.itemId ?? d.id),
            category: r.category as InventoryItem['category'],
            consumable: Boolean(r.consumable),
            quantity: Number(r.quantity ?? 0),
            acquiredAt: toIso(r.acquiredAt),
          };
        })
      );

      setPurchases(
        purSnap.docs.map((d) => {
          const r = d.data();
          return {
            id: d.id,
            itemId: String(r.itemId ?? ''),
            category: r.category as PurchaseRecord['category'],
            pricePaid: Number(r.pricePaid ?? 0),
            createdAt: toIso(r.createdAt),
          };
        })
      );

      setStudySessions(
        studySnap.docs.map((d) => {
          const r = d.data();
          return {
            id: d.id,
            uid: String(r.uid ?? uid),
            mode: r.mode === 'pomodoro' ? 'pomodoro' : 'stopwatch',
            subject: String(r.subject ?? ''),
            sessionName: String(r.sessionName ?? ''),
            durationSeconds: Number(r.durationSeconds ?? 0),
            pomodorosCompleted: Number(r.pomodorosCompleted ?? 0),
            roomId: typeof r.roomId === 'string' ? r.roomId : null,
            startedAt: String(r.startedAt ?? ''),
            completedAt: String(r.completedAt ?? ''),
            dateStr: String(r.dateStr ?? getCasablancaDateString()),
            xpAwarded: Number(r.xpAwarded ?? 0),
          };
        })
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.GET, `users/${uid}/gamification`);
      } catch {
        // surface gracefully without crashing app
      }
    } finally {
      setLoading(false);
    }
  }, [user, uid, mapProfileDoc]);

  useEffect(() => {
    void refreshGamification();
  }, [refreshGamification]);

  // Real-time listeners for study rooms, study invites, challenges, challenge invites
  useEffect(() => {
    if (!uid) return;
    const unsubs: Array<() => void> = [];

    // Study Rooms where user is participant
    unsubs.push(
      onSnapshot(
        query(collection(db, 'study_rooms'), where('participantUids', 'array-contains', uid), limit(25)),
        (snap) => {
          setStudyRooms(
            snap.docs
              .map((d) => {
                const r = d.data();
                return {
                  id: d.id,
                  name: String(r.name ?? ''),
                  subject: String(r.subject ?? ''),
                  hostUid: String(r.hostUid ?? ''),
                  hostUsername: String(r.hostUsername ?? ''),
                  status: (r.status === 'ended' ? 'ended' : 'active') as StudyRoom['status'],
                  timerMode: (r.timerMode === 'pomodoro' ? 'pomodoro' : 'stopwatch') as StudyRoom['timerMode'],
                  timerRunning: Boolean(r.timerRunning),
                  timerStartedAtMs: typeof r.timerStartedAtMs === 'number' ? r.timerStartedAtMs : null,
                  timerAccumulatedSeconds: Number(r.timerAccumulatedSeconds ?? 0),
                  targetMinutes: Number(r.targetMinutes ?? 25),
                  participantUids: Array.isArray(r.participantUids) ? (r.participantUids as string[]) : [],
                  invitedUids: Array.isArray(r.invitedUids) ? (r.invitedUids as string[]) : [],
                  createdAt: toIso(r.createdAt),
                  updatedAt: toIso(r.updatedAt),
                };
              })
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          );
        },
        (err) => {
          console.warn('Study rooms listener error:', err.message);
        }
      )
    );

    // Study Room Invitations sent to user
    unsubs.push(
      onSnapshot(
        query(collection(db, 'study_invitations'), where('toUid', '==', uid), limit(25)),
        (snap) => {
          setStudyInvites(
            snap.docs
              .map((d) => {
                const r = d.data();
                return {
                  id: d.id,
                  roomId: String(r.roomId ?? ''),
                  roomName: String(r.roomName ?? ''),
                  subject: String(r.subject ?? ''),
                  fromUid: String(r.fromUid ?? ''),
                  fromUsername: String(r.fromUsername ?? ''),
                  toUid: String(r.toUid ?? ''),
                  toUsername: String(r.toUsername ?? ''),
                  status: r.status as StudyRoomInvitation['status'],
                  createdAt: toIso(r.createdAt),
                  updatedAt: toIso(r.updatedAt),
                };
              })
              .filter((i) => i.status === 'pending')
          );
        },
        (err) => {
          console.warn('Study invites listener error:', err.message);
        }
      )
    );

    // Challenges where user is participant
    unsubs.push(
      onSnapshot(
        query(collection(db, 'challenges'), where('participantUids', 'array-contains', uid), limit(30)),
        (snap) => {
          setChallenges(
            snap.docs
              .map((d) => {
                const r = d.data();
                return {
                  id: d.id,
                  name: String(r.name ?? ''),
                  creatorUid: String(r.creatorUid ?? ''),
                  creatorUsername: String(r.creatorUsername ?? ''),
                  durationDays: Number(r.durationDays ?? 7),
                  startDate: String(r.startDate ?? ''),
                  endDate: String(r.endDate ?? ''),
                  habits: Array.isArray(r.habits) ? (r.habits as ChallengeHabitDef[]) : [],
                  habitsLocked: Boolean(r.habitsLocked),
                  round: Number(r.round ?? 1),
                  status: (r.status as Challenge['status']) ?? 'pending',
                  participantUids: Array.isArray(r.participantUids) ? (r.participantUids as string[]) : [],
                  invitedUids: Array.isArray(r.invitedUids) ? (r.invitedUids as string[]) : [],
                  winnerUid: typeof r.winnerUid === 'string' ? r.winnerUid : null,
                  winnerUsername: typeof r.winnerUsername === 'string' ? r.winnerUsername : null,
                  createdAt: toIso(r.createdAt),
                  updatedAt: toIso(r.updatedAt),
                };
              })
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          );
        },
        (err) => {
          console.warn('Challenges listener error:', err.message);
        }
      )
    );

    // Challenge invitations sent to user
    unsubs.push(
      onSnapshot(
        query(collection(db, 'challenge_invitations'), where('toUid', '==', uid), limit(25)),
        (snap) => {
          setChallengeInvites(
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
                  status: r.status as ChallengeInvitation['status'],
                  createdAt: toIso(r.createdAt),
                  updatedAt: toIso(r.updatedAt),
                };
              })
              .filter((i) => i.status === 'pending')
          );
        },
        (err) => {
          console.warn('Challenge invites listener error:', err.message);
        }
      )
    );

    // Incoming Friend Requests
    unsubs.push(
      onSnapshot(
        query(collection(db, 'friend_requests'), where('toUid', '==', uid), limit(40)),
        (snap) => {
          setIncomingFriendRequests(
            snap.docs
              .map((d) => {
                const r = d.data();
                return {
                  id: d.id,
                  fromUid: String(r.fromUid ?? ''),
                  fromUsername: String(r.fromUsername ?? ''),
                  fromDisplayName: sanitizePublicDisplayName(String(r.fromDisplayName ?? ''), String(r.fromUsername ?? 'Player')),
                  fromPhotoURL: typeof r.fromPhotoURL === 'string' && isSafeImageUrl(r.fromPhotoURL) ? r.fromPhotoURL : null,
                  fromAvatarId: (r.fromAvatarId as AvatarId) || 'monogram',
                  fromFrameId: (r.fromFrameId as FrameId) || 'none',
                  fromLevel: Number(r.fromLevel ?? 1),
                  fromRank: (r.fromRank as PublicProfile['rank']) || 'beginner',
                  toUid: String(r.toUid ?? ''),
                  toUsername: String(r.toUsername ?? ''),
                  toDisplayName: sanitizePublicDisplayName(String(r.toDisplayName ?? ''), String(r.toUsername ?? 'Player')),
                  status: (r.status as FriendRequest['status']) || 'pending',
                  createdAt: toIso(r.createdAt),
                  updatedAt: toIso(r.updatedAt),
                };
              })
              .filter((i) => i.status === 'pending')
          );
        },
        (err) => {
          console.warn('Incoming friend requests error:', err.message);
        }
      )
    );

    // Outgoing Friend Requests
    unsubs.push(
      onSnapshot(
        query(collection(db, 'friend_requests'), where('fromUid', '==', uid), limit(40)),
        (snap) => {
          setOutgoingFriendRequests(
            snap.docs
              .map((d) => {
                const r = d.data();
                return {
                  id: d.id,
                  fromUid: String(r.fromUid ?? ''),
                  fromUsername: String(r.fromUsername ?? ''),
                  fromDisplayName: sanitizePublicDisplayName(String(r.fromDisplayName ?? ''), String(r.fromUsername ?? 'Player')),
                  fromPhotoURL: typeof r.fromPhotoURL === 'string' && isSafeImageUrl(r.fromPhotoURL) ? r.fromPhotoURL : null,
                  fromAvatarId: (r.fromAvatarId as AvatarId) || 'monogram',
                  fromFrameId: (r.fromFrameId as FrameId) || 'none',
                  fromLevel: Number(r.fromLevel ?? 1),
                  fromRank: (r.fromRank as PublicProfile['rank']) || 'beginner',
                  toUid: String(r.toUid ?? ''),
                  toUsername: String(r.toUsername ?? ''),
                  toDisplayName: sanitizePublicDisplayName(String(r.toDisplayName ?? ''), String(r.toUsername ?? 'Player')),
                  status: (r.status as FriendRequest['status']) || 'pending',
                  createdAt: toIso(r.createdAt),
                  updatedAt: toIso(r.updatedAt),
                };
              })
              .filter((i) => i.status === 'pending')
          );
        },
        (err) => {
          console.warn('Outgoing friend requests error:', err.message);
        }
      )
    );

    // Accepted Friendships
    unsubs.push(
      onSnapshot(
        query(collection(db, 'friendships'), where('memberUids', 'array-contains', uid), limit(100)),
        (snap) => {
          const docIdMap: Record<string, string> = {};
          const otherUids: string[] = [];
          for (const d of snap.docs) {
            const members = Array.isArray(d.data()?.memberUids) ? (d.data().memberUids as string[]) : [];
            const other = members.find((m) => m !== uid);
            if (other) {
              docIdMap[other] = d.id;
              otherUids.push(other);
            }
          }
          setFriendshipDocIds(docIdMap);
          if (otherUids.length === 0) {
            setFriends([]);
            return;
          }
          void Promise.all(
            otherUids.map(async (fUid): Promise<PublicProfile | null> => {
              try {
                const pSnap = await getDoc(doc(db, 'public_profiles', fUid));
                if (!pSnap.exists()) return null;
                const r = pSnap.data();
                return {
                  uid: fUid,
                  username: String(r.username ?? fUid.slice(0, 8)),
                  normalizedUsername: typeof r.normalizedUsername === 'string' ? r.normalizedUsername : normalizeUsername(String(r.username ?? '')),
                  displayName: sanitizePublicDisplayName(String(r.displayName ?? ''), String(r.username ?? 'Friend')),
                  photoURL: typeof r.photoURL === 'string' && isSafeImageUrl(r.photoURL) ? r.photoURL : null,
                  avatarId: (r.avatarId as AvatarId) || 'monogram',
                  frameId: (r.frameId as FrameId) || 'none',
                  profileBackgroundId: (r.profileBackgroundId as ThemeId) || 'default_crimson',
                  level: Number(r.level ?? 1),
                  xpTotal: typeof r.xpTotal === 'number' ? r.xpTotal : undefined,
                  rank: (r.rank as PublicProfile['rank']) || 'beginner',
                  visibility: r.visibility === 'private' ? 'private' : 'public',
                  showcasedAchievements: Array.isArray(r.showcasedAchievements) ? (r.showcasedAchievements as string[]) : [],
                  earnedBadges: Array.isArray(r.earnedBadges) ? (r.earnedBadges as string[]) : [],
                  longestOverallStreak: Number(r.longestOverallStreak ?? 0),
                  completedChallengesCount: Number(r.completedChallengesCount ?? 0),
                  lastSeenAt: typeof r.lastSeenAt === 'number' ? r.lastSeenAt : null,
                  updatedAt: toIso(r.updatedAt),
                };
              } catch {
                return null;
              }
            })
          ).then((list) => {
            setFriends(list.filter((x): x is PublicProfile => x !== null));
          });
        },
        (err) => {
          console.warn('Friendships listener error:', err.message);
        }
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [uid]);

  // Live streaks derived from real records
  const streaks = useMemo(() => {
    const habitDates = new Set(completions.map((c) => c.completed_date));
    const studyDates = new Set(studySessions.map((s) => s.dateStr));
    const workoutDates = new Set(
      workoutSessions
        .filter((w) => w.status === 'completed')
        .map((w) => (w.completed_at ?? w.started_at).slice(0, 10))
    );
    const overallDates = new Set<string>([...habitDates, ...studyDates, ...workoutDates]);
    return {
      habits: computeStreaksFromDates(habitDates, todayStr),
      study: computeStreaksFromDates(studyDates, todayStr),
      workouts: computeStreaksFromDates(workoutDates, todayStr),
      overall: computeStreaksFromDates(overallDates, todayStr),
    };
  }, [completions, studySessions, workoutSessions, todayStr]);

  // Helper: check if boost is currently active (never stacks)
  const getActiveMultipliers = (raw: Record<string, unknown>) => {
    const now = Date.now();
    const xpEnd = typeof raw.activeXpBoostEndsAt === 'number' ? raw.activeXpBoostEndsAt : 0;
    const coinEnd = typeof raw.activeCoinsBoostEndsAt === 'number' ? raw.activeCoinsBoostEndsAt : 0;
    return {
      xpMult: xpEnd > now ? 2 : 1,
      coinMult: coinEnd > now ? 2 : 1,
    };
  };

  // Core Atomic Reward Transaction (Idempotent!)
  const awardReward = useCallback(
    async (opts: {
      xpTxId: string;
      coinTxId?: string;
      baseXp: number;
      baseCoins?: number;
      xpSourceType: XpTransaction['sourceType'];
      coinSourceType?: CoinTransaction['sourceType'];
      sourceId: string;
      descriptionAr: string;
      descriptionEn: string;
      applyBoosts?: boolean;
      grantBadgeId?: string;
    }): Promise<{ awarded: boolean; xp: number; coins: number; leveledUp: boolean; newLevel: number }> => {
      if (!uid || !user) return { awarded: false, xp: 0, coins: 0, leveledUp: false, newLevel: 1 };

      const profRef = doc(db, 'users', uid, 'gamification', 'profile');
      const xpRef = doc(db, 'users', uid, 'xp_transactions', safeId(opts.xpTxId));
      const coinRef =
        opts.coinTxId && opts.baseCoins
          ? doc(db, 'users', uid, 'coin_transactions', safeId(opts.coinTxId))
          : null;

      try {
        const result = await runTransaction(db, async (tx) => {
          const [profSnap, xpSnap, coinSnap] = await Promise.all([
            tx.get(profRef),
            tx.get(xpRef),
            coinRef ? tx.get(coinRef) : Promise.resolve(null),
          ]);

          if (xpSnap.exists()) {
            return { awarded: false, xp: 0, coins: 0, leveledUp: false, newLevel: 1, nextProfile: null as PlayerProfile | null };
          }
          if (!profSnap.exists()) {
            return { awarded: false, xp: 0, coins: 0, leveledUp: false, newLevel: 1, nextProfile: null as PlayerProfile | null };
          }

          const raw = profSnap.data() as Record<string, unknown>;
          const { xpMult, coinMult } = opts.applyBoosts === false ? { xpMult: 1, coinMult: 1 } : getActiveMultipliers(raw);

          const xpDelta = Math.round(opts.baseXp * (opts.baseXp > 0 ? xpMult : 1));
          const coinDelta =
            coinRef && opts.baseCoins && !(coinSnap && coinSnap.exists())
              ? Math.round(opts.baseCoins * (opts.baseCoins > 0 ? coinMult : 1))
              : 0;

          const oldXp = Math.max(0, Number(raw.xpTotal ?? 0));
          const newXp = Math.max(0, oldXp + xpDelta);
          const oldLevel = getLevelFromXp(oldXp);
          const newLevel = getLevelFromXp(newXp);
          const oldCoins = Math.max(0, Number(raw.coins ?? 0));
          const newCoins = Math.max(0, oldCoins + coinDelta);
          const oldEarned = Math.max(0, Number(raw.coinsEarnedTotal ?? 0));
          const newEarned = coinDelta > 0 ? oldEarned + coinDelta : oldEarned;
          const desc = (langRef.current === 'en' ? opts.descriptionEn : opts.descriptionAr).slice(0, 240);

          const badges = Array.isArray(raw.earnedBadges) ? [...(raw.earnedBadges as string[])] : [];
          if (opts.grantBadgeId && !badges.includes(opts.grantBadgeId)) {
            badges.push(opts.grantBadgeId);
          }

          tx.set(xpRef, {
            amount: xpDelta,
            baseAmount: opts.baseXp,
            multiplier: opts.baseXp > 0 ? xpMult : 1,
            sourceType: opts.xpSourceType,
            sourceId: opts.sourceId.slice(0, 128),
            description: desc,
            createdAt: serverTimestamp(),
          });

          if (coinRef && opts.baseCoins && !(coinSnap && coinSnap.exists())) {
            tx.set(coinRef, {
              amount: coinDelta,
              baseAmount: opts.baseCoins,
              multiplier: opts.baseCoins > 0 ? coinMult : 1,
              sourceType: opts.coinSourceType ?? 'habit',
              sourceId: opts.sourceId.slice(0, 128),
              description: desc,
              createdAt: serverTimestamp(),
            });
          }

          tx.update(profRef, {
            xpTotal: newXp,
            coins: newCoins,
            coinsEarnedTotal: newEarned,
            earnedBadges: badges,
            updatedAt: serverTimestamp(),
          });

          const updated = mapProfileDoc(user, {
            ...raw,
            xpTotal: newXp,
            coins: newCoins,
            coinsEarnedTotal: newEarned,
            earnedBadges: badges,
          });

          return {
            awarded: true,
            xp: xpDelta,
            coins: coinDelta,
            leveledUp: newLevel > oldLevel,
            newLevel,
            nextProfile: updated,
            xpTx: {
              id: safeId(opts.xpTxId),
              amount: xpDelta,
              baseAmount: opts.baseXp,
              multiplier: opts.baseXp > 0 ? xpMult : 1,
              sourceType: opts.xpSourceType,
              sourceId: opts.sourceId,
              description: desc,
              createdAt: new Date().toISOString(),
            } as XpTransaction,
            coinTx:
              coinRef && opts.baseCoins && !(coinSnap && coinSnap.exists())
                ? ({
                    id: safeId(opts.coinTxId!),
                    amount: coinDelta,
                    baseAmount: opts.baseCoins,
                    multiplier: opts.baseCoins > 0 ? coinMult : 1,
                    sourceType: opts.coinSourceType ?? 'habit',
                    sourceId: opts.sourceId,
                    description: desc,
                    createdAt: new Date().toISOString(),
                  } as CoinTransaction)
                : null,
          };
        });

        if (result.awarded && result.nextProfile) {
          setProfile(result.nextProfile);
          if (result.xpTx) setXpHistory((prev) => [result.xpTx!, ...prev]);
          if (result.coinTx) setCoinHistory((prev) => [result.coinTx!, ...prev]);
          void syncPublicProfile(result.nextProfile);

          if (result.xp > 0) {
            pushToast({
              kind: 'xp',
              title: `+${result.xp} XP${result.coins > 0 ? ` · +${result.coins} 🪙` : ''}`,
              subtitle: langRef.current === 'en' ? opts.descriptionEn : opts.descriptionAr,
            });
          }

          if (result.leveledUp) {
            playSoundPack('victory_fanfare');
            pushToast({
              kind: 'level_up',
              title:
                langRef.current === 'en'
                  ? `Level Up! Level ${result.newLevel}`
                  : `ترقية مستوى! المستوى ${result.newLevel}`,
              subtitle: getRankForLevel(result.newLevel).toUpperCase(),
            });
          }
        }
        return {
          awarded: result.awarded,
          xp: result.xp,
          coins: result.coins,
          leveledUp: result.leveledUp,
          newLevel: result.newLevel,
        };
      } catch (err) {
        console.warn('Reward transaction failed:', err instanceof Error ? err.message : String(err));
        return { awarded: false, xp: 0, coins: 0, leveledUp: false, newLevel: 1 };
      }
    },
    [uid, user, mapProfileDoc, syncPublicProfile, pushToast]
  );

  // Hook for habit completion toggle (rewards & reconciles reversals cleanly)
  const onHabitCompleted = useCallback(
    async (habitId: string, dateStr: string, totalScheduledToday: number, newCompletedCount: number) => {
      await awardReward({
        xpTxId: `xp_h_${habitId}_${dateStr}`,
        coinTxId: `cn_h_${habitId}_${dateStr}`,
        baseXp: REWARDS.HABIT_NORMAL_XP,
        baseCoins: REWARDS.HABIT_NORMAL_COINS,
        xpSourceType: 'habit',
        coinSourceType: 'habit',
        sourceId: habitId,
        descriptionAr: 'إكمال عادة يومية',
        descriptionEn: 'Completed daily habit',
        applyBoosts: true,
      });

      if (totalScheduledToday > 0 && newCompletedCount >= totalScheduledToday) {
        await awardReward({
          xpTxId: `xp_daily_all_${dateStr}`,
          coinTxId: `cn_daily_all_${dateStr}`,
          baseXp: REWARDS.DAILY_ALL_HABITS_BONUS_XP,
          baseCoins: REWARDS.DAILY_ALL_HABITS_BONUS_COINS,
          xpSourceType: 'daily_bonus',
          coinSourceType: 'daily_bonus',
          sourceId: dateStr,
          descriptionAr: 'مكافأة إكمال جميع عادات اليوم',
          descriptionEn: 'Full daily habit plan bonus',
          applyBoosts: true,
        });
      }
    },
    [awardReward]
  );

  const onHabitUndone = useCallback(
    async (habitId: string, dateStr: string) => {
      if (!uid) return;
      const origXpSnap = await getDoc(doc(db, 'users', uid, 'xp_transactions', safeId(`xp_h_${habitId}_${dateStr}`)));
      const origCoinSnap = await getDoc(doc(db, 'users', uid, 'coin_transactions', safeId(`cn_h_${habitId}_${dateStr}`)));
      if (!origXpSnap.exists()) return;
      const origXp = Number(origXpSnap.data()?.amount ?? REWARDS.HABIT_NORMAL_XP);
      const origCoins = origCoinSnap.exists() ? Number(origCoinSnap.data()?.amount ?? REWARDS.HABIT_NORMAL_COINS) : 0;

      await awardReward({
        xpTxId: `xp_rev_h_${habitId}_${dateStr}_${Date.now()}`,
        coinTxId: origCoins > 0 ? `cn_rev_h_${habitId}_${dateStr}_${Date.now()}` : undefined,
        baseXp: -Math.abs(origXp),
        baseCoins: origCoins > 0 ? -Math.abs(origCoins) : undefined,
        xpSourceType: 'habit_reversal',
        coinSourceType: 'habit_reversal',
        sourceId: habitId,
        descriptionAr: 'تعديل نقاط بعد التراجع عن عادة',
        descriptionEn: 'Reconciled after undoing habit',
        applyBoosts: false,
      });
    },
    [uid, awardReward]
  );

  const onWorkoutCompleted = useCallback(
    async (sessionId: string) => {
      await awardReward({
        xpTxId: `xp_w_${sessionId}`,
        coinTxId: `cn_w_${sessionId}`,
        baseXp: REWARDS.WORKOUT_XP,
        baseCoins: REWARDS.WORKOUT_COINS,
        xpSourceType: 'workout',
        coinSourceType: 'workout',
        sourceId: sessionId,
        descriptionAr: 'إكمال تمرين رياضي',
        descriptionEn: 'Completed workout session',
        applyBoosts: true,
      });
    },
    [awardReward]
  );

  // Check username availability (case-insensitive)
  const checkUsernameAvailability = useCallback(
    async (
      rawInput: string
    ): Promise<{ ok: boolean; available: boolean; displayUsername: string; normalized: string; error?: string }> => {
      const check = validateUsernameInput(rawInput, langRef.current);
      if (!check.ok) {
        return {
          ok: false,
          available: false,
          displayUsername: check.displayUsername,
          normalized: check.normalized,
          error: check.error,
        };
      }
      try {
        const snap = await getDoc(doc(db, 'usernames', check.normalized));
        const takenByOther = snap.exists() && snap.data()?.uid !== uid;
        return {
          ok: true,
          available: !takenByOther,
          displayUsername: check.displayUsername,
          normalized: check.normalized,
          error: takenByOther
            ? langRef.current === 'en'
              ? `@${check.displayUsername} is already taken.`
              : `اسم المستخدم @${check.displayUsername} مستخدم بالفعل.`
            : undefined,
        };
      } catch (err) {
        return {
          ok: false,
          available: false,
          displayUsername: check.displayUsername,
          normalized: check.normalized,
          error: err instanceof Error ? err.message : 'Check failed',
        };
      }
    },
    [uid]
  );

  // Username registration / update (atomic case-insensitive unique reservation)
  const claimUsername = useCallback(
    async (rawInput: string): Promise<{ ok: boolean; error?: string }> => {
      if (!uid || !user) return { ok: false, error: 'Auth required' };
      const check = validateUsernameInput(rawInput, langRef.current);
      if (!check.ok) {
        return { ok: false, error: check.error };
      }
      const { displayUsername, normalized } = check;

      try {
        const usernameRef = doc(db, 'usernames', normalized);
        const profRef = doc(db, 'users', uid, 'gamification', 'profile');
        const pubRef = doc(db, 'public_profiles', uid);
        const completedChallengesCount = challengesRef.current.filter(
          (c) => c.status === 'completed' && c.participantUids.includes(uid)
        ).length;

        await runTransaction(db, async (tx) => {
          const [uSnap, pSnap] = await Promise.all([tx.get(usernameRef), tx.get(profRef)]);
          if (uSnap.exists() && uSnap.data()?.uid !== uid) {
            throw new Error(
              langRef.current === 'en'
                ? 'That username is already taken (usernames are case-insensitive).'
                : 'اسم المستخدم مستخدم بالفعل (لا يُفرّق بين الأحرف الكبيرة والصغيرة).'
            );
          }
          const pData = pSnap.exists() ? pSnap.data() : {};
          const oldUsername = typeof pData?.username === 'string' && pData.username ? pData.username : null;
          const oldNorm =
            typeof pData?.normalizedUsername === 'string' && pData.normalizedUsername
              ? pData.normalizedUsername
              : oldUsername
                ? normalizeUsername(oldUsername)
                : null;
          if (oldNorm && oldNorm !== normalized) {
            tx.delete(doc(db, 'usernames', oldNorm));
          }

          const safeDisplay = sanitizePublicDisplayName(
            (pData?.displayName as string) || user.displayName,
            'Player'
          ).slice(0, 120);
          const safePhoto =
            typeof pData?.photoURL === 'string' && isSafeImageUrl(pData.photoURL)
              ? pData.photoURL.slice(0, 1000)
              : null;
          const xpVal = Math.max(0, Math.floor(Number(pData?.xpTotal ?? 0)));
          const lvl = getLevelFromXp(xpVal);

          if (uSnap.exists() && uSnap.data()?.uid === uid) {
            tx.update(usernameRef, {
              username: displayUsername,
              normalizedUsername: normalized,
              displayName: safeDisplay,
            });
          } else {
            tx.set(usernameRef, {
              uid,
              username: displayUsername,
              normalizedUsername: normalized,
              displayName: safeDisplay,
              createdAt: serverTimestamp(),
            });
          }

          tx.update(profRef, {
            username: displayUsername,
            normalizedUsername: normalized,
            updatedAt: serverTimestamp(),
          });

          tx.set(
            pubRef,
            {
              uid,
              username: displayUsername,
              normalizedUsername: normalized,
              displayName: safeDisplay,
              photoURL: safePhoto,
              avatarId: (pData?.equippedAvatar as AvatarId) || 'monogram',
              frameId: (pData?.equippedFrame as FrameId) || 'none',
              profileBackgroundId:
                (pData?.profileBackgroundId as ThemeId) ||
                (pData?.equippedTheme as ThemeId) ||
                'default_crimson',
              level: lvl,
              xpTotal: xpVal,
              rank: getRankForLevel(lvl),
              visibility: pData?.profileVisibility === 'private' ? 'private' : 'public',
              showcasedAchievements: Array.isArray(pData?.showcasedAchievements)
                ? (pData.showcasedAchievements as string[]).slice(0, 12)
                : [],
              earnedBadges: Array.isArray(pData?.earnedBadges)
                ? (pData.earnedBadges as string[]).slice(0, 100)
                : [],
              longestOverallStreak: Number(pData?.longestOverallStreak ?? 0),
              completedChallengesCount,
              lastSeenAt: Date.now(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        });

        if (profileRef.current) {
          const updatedLocal: PlayerProfile = {
            ...profileRef.current,
            username: displayUsername,
            normalizedUsername: normalized,
            updatedAt: new Date().toISOString(),
          };
          profileRef.current = updatedLocal;
          setProfile(updatedLocal);
        } else {
          setProfile((prev) =>
            prev
              ? { ...prev, username: displayUsername, normalizedUsername: normalized, updatedAt: new Date().toISOString() }
              : prev
          );
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Failed to save username' };
      }
    },
    [uid, user]
  );

  const mapPublicDoc = useCallback((targetUid: string, r: Record<string, unknown>): PublicProfile => {
    const uname = String(r.username ?? '');
    return {
      uid: targetUid,
      username: uname,
      normalizedUsername:
        typeof r.normalizedUsername === 'string' && r.normalizedUsername
          ? r.normalizedUsername
          : normalizeUsername(uname),
      displayName: sanitizePublicDisplayName(String(r.displayName ?? ''), uname || 'Player'),
      photoURL: typeof r.photoURL === 'string' && isSafeImageUrl(r.photoURL) ? r.photoURL : null,
      avatarId: (r.avatarId as AvatarId) || 'monogram',
      frameId: (r.frameId as FrameId) || 'none',
      profileBackgroundId: (r.profileBackgroundId as ThemeId) || 'default_crimson',
      level: Number(r.level ?? 1),
      xpTotal: typeof r.xpTotal === 'number' ? r.xpTotal : undefined,
      rank: (r.rank as PublicProfile['rank']) || 'beginner',
      visibility: r.visibility === 'private' ? 'private' : 'public',
      showcasedAchievements: Array.isArray(r.showcasedAchievements) ? (r.showcasedAchievements as string[]) : [],
      earnedBadges: Array.isArray(r.earnedBadges) ? (r.earnedBadges as string[]) : [],
      longestOverallStreak: Number(r.longestOverallStreak ?? 0),
      completedChallengesCount: Number(r.completedChallengesCount ?? 0),
      lastSeenAt: typeof r.lastSeenAt === 'number' ? r.lastSeenAt : null,
      updatedAt: toIso(r.updatedAt),
    };
  }, []);

  const findUserByUsername = useCallback(
    async (rawInput: string): Promise<PublicProfile | null> => {
      const normalized = normalizeUsername(rawInput);
      if (!isValidUsername(normalized)) return null;
      try {
        const uSnap = await getDoc(doc(db, 'usernames', normalized));
        if (!uSnap.exists()) return null;
        const targetUid = String(uSnap.data()?.uid ?? '');
        if (!targetUid) return null;
        try {
          const pubSnap = await getDoc(doc(db, 'public_profiles', targetUid));
          if (pubSnap.exists()) {
            return mapPublicDoc(targetUid, pubSnap.data() as Record<string, unknown>);
          }
        } catch {
          // Private profile fallback: expose handle reservation identity only
        }
        const dispUsername = String(uSnap.data()?.username ?? normalized);
        return {
          uid: targetUid,
          username: dispUsername,
          normalizedUsername: normalized,
          displayName: sanitizePublicDisplayName(String(uSnap.data()?.displayName ?? ''), dispUsername),
          photoURL: null,
          avatarId: 'monogram',
          frameId: 'none',
          profileBackgroundId: 'default_crimson',
          level: 1,
          rank: 'beginner',
          visibility: 'private',
          showcasedAchievements: [],
          earnedBadges: [],
          longestOverallStreak: 0,
          completedChallengesCount: 0,
          updatedAt: new Date().toISOString(),
        };
      } catch {
        return null;
      }
    },
    [mapPublicDoc]
  );

  // Search users strictly by exact or partial Username (never Display Name or Email)
  const searchUsersByUsername = useCallback(
    async (rawInput: string): Promise<PublicProfile[]> => {
      const clean = normalizeUsername(rawInput);
      if (clean.length < 2) return [];
      const results = new Map<string, PublicProfile>();

      // 1) Exact match via unique username reservation (also finds legacy accounts & private handles)
      if (clean.length >= 3) {
        const exact = await findUserByUsername(clean);
        if (exact) results.set(exact.uid, exact);
      }

      // 2) Partial/prefix search across public_profiles strictly on normalizedUsername
      try {
        const q = query(
          collection(db, 'public_profiles'),
          where('visibility', '==', 'public'),
          where('normalizedUsername', '>=', clean),
          where('normalizedUsername', '<=', `${clean}\uf8ff`),
          limit(12)
        );
        const snap = await getDocs(q);
        for (const d of snap.docs) {
          if (!results.has(d.id)) {
            results.set(d.id, mapPublicDoc(d.id, d.data() as Record<string, unknown>));
          }
        }
      } catch {
        // Composite index may not yet exist; exact match result is still returned
      }

      return Array.from(results.values());
    },
    [findUserByUsername, mapPublicDoc]
  );

  const getPublicProfileByUid = useCallback(
    async (targetUid: string): Promise<PublicProfile | null> => {
      if (!targetUid) return null;
      if (profile && targetUid === profile.uid) {
        return {
          uid: profile.uid,
          username: profile.username ?? '',
          normalizedUsername: profile.normalizedUsername ?? undefined,
          displayName: profile.displayName,
          photoURL: profile.photoURL,
          avatarId: profile.equippedAvatar,
          frameId: profile.equippedFrame,
          profileBackgroundId: profile.profileBackgroundId,
          level: profile.level,
          xpTotal: profile.xpTotal,
          rank: profile.rank,
          visibility: profile.profileVisibility,
          showcasedAchievements: profile.showcasedAchievements,
          earnedBadges: profile.earnedBadges,
          longestOverallStreak: profile.longestOverallStreak,
          completedChallengesCount: challengesRef.current.filter(
            (c) => c.status === 'completed' && c.participantUids.includes(profile.uid)
          ).length,
          lastSeenAt: Date.now(),
          updatedAt: profile.updatedAt,
        };
      }
      try {
        const snap = await getDoc(doc(db, 'public_profiles', targetUid));
        if (snap.exists()) {
          return mapPublicDoc(targetUid, snap.data() as Record<string, unknown>);
        }
      } catch {
        // fallback to cached friend entry if available
      }
      return friends.find((f) => f.uid === targetUid) ?? null;
    },
    [profile, friends, mapPublicDoc]
  );

  // Upload profile picture (resized JPEG -> Firebase Storage -> safe HTTPS download URL)
  const uploadProfilePhoto = useCallback(
    async (file: File): Promise<{ ok: boolean; url?: string; error?: string }> => {
      if (!uid) return { ok: false, error: 'Not signed in' };
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'Please upload a JPG, PNG, or WebP image.'
              : 'يرجى رفع صورة بصيغة JPG أو PNG أو WebP.',
        };
      }
      if (file.size > 5 * 1024 * 1024) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'Image must be smaller than 5 MB.'
              : 'يجب أن يكون حجم الصورة أقل من 5 ميغابايت.',
        };
      }
      if (!storage) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'Cloud photo upload is not configured. Paste an HTTPS image URL or choose a Store avatar.'
              : 'رفع الصور غير متاح حالياً. يمكنك لصق رابط صورة HTTPS أو اختيار أفاتار من المتجر.',
        };
      }

      try {
        const bitmap = await createImageBitmap(file);
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.drawImage(bitmap, 0, 0, width, height);
        bitmap.close();
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Image compression failed'))),
            'image/jpeg',
            0.84
          );
        });
        const fileRef = storageRef(storage, `avatars/${uid}/profile_${Date.now()}.jpg`);
        await uploadBytes(fileRef, blob, { contentType: 'image/jpeg' });
        const downloadUrl = await getDownloadURL(fileRef);
        return { ok: true, url: downloadUrl };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? `Photo upload failed (${msg}). You can also paste an HTTPS image link or pick a Store avatar.`
              : `تعذر رفع الصورة. يمكنك أيضاً لصق رابط صورة HTTPS أو اختيار أفاتار من المتجر.`,
        };
      }
    },
    [uid]
  );

  // Update profile preferences / cosmetics / photo / background / visibility / showcase
  const updateProfilePrefs = useCallback(
    async (
      patch: Partial<
        Pick<
          PlayerProfile,
          | 'displayName'
          | 'photoURL'
          | 'profileBackgroundId'
          | 'profileVisibility'
          | 'showcasedAchievements'
          | 'equippedTheme'
          | 'equippedAccent'
          | 'equippedSound'
          | 'equippedFrame'
          | 'equippedAvatar'
        >
      >
    ): Promise<{ ok: boolean; error?: string }> => {
      const currentProfile = profileRef.current ?? profile;
      if (!uid || !currentProfile) return { ok: false, error: 'Not signed in' };

      const cleanPatch: Record<string, unknown> = { ...patch };
      if (patch.displayName !== undefined) {
        const trimmed = patch.displayName.trim().slice(0, 120);
        if (!trimmed) {
          return {
            ok: false,
            error: langRef.current === 'en' ? 'Display name cannot be empty.' : 'لا يمكن ترك الاسم المعروض فارغاً.',
          };
        }
        if (looksLikeEmail(trimmed)) {
          return {
            ok: false,
            error:
              langRef.current === 'en'
                ? 'Please do not use an email address as your public Display Name.'
                : 'يرجى عدم استخدام البريد الإلكتروني كاسم معروض عام.',
          };
        }
        cleanPatch.displayName = trimmed;
      }
      if (patch.photoURL !== undefined) {
        if (patch.photoURL && !isSafeImageUrl(patch.photoURL)) {
          return {
            ok: false,
            error:
              langRef.current === 'en'
                ? 'Profile picture URL must start with https://.'
                : 'يجب أن يبدأ رابط الصورة بـ https://.',
          };
        }
        cleanPatch.photoURL = patch.photoURL ? patch.photoURL.trim().slice(0, 1000) : null;
      }

      try {
        await updateDoc(doc(db, 'users', uid, 'gamification', 'profile'), {
          ...cleanPatch,
          updatedAt: serverTimestamp(),
        });

        // Keep /users/{uid} and /usernames/{norm} display info in sync
        const userPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (cleanPatch.displayName !== undefined) userPatch.displayName = cleanPatch.displayName;
        if (cleanPatch.photoURL !== undefined) userPatch.photoURL = cleanPatch.photoURL;
        if (Object.keys(userPatch).length > 1) {
          void updateDoc(doc(db, 'users', uid), userPatch).catch(() => undefined);
        }
        if (cleanPatch.displayName !== undefined && currentProfile.username) {
          const norm = currentProfile.normalizedUsername || normalizeUsername(currentProfile.username);
          if (isValidUsername(norm)) {
            void updateDoc(doc(db, 'usernames', norm), {
              displayName: String(cleanPatch.displayName).slice(0, 120),
            }).catch(() => undefined);
          }
        }

        const next: PlayerProfile = {
          ...currentProfile,
          ...(cleanPatch as Partial<PlayerProfile>),
          updatedAt: new Date().toISOString(),
        };
        profileRef.current = next;
        setProfile(next);
        await syncPublicProfile(next);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Update failed' };
      }
    },
    [uid, profile, syncPublicProfile]
  );

  // Store Purchase (Atomic transaction, prevents duplicate permanent purchases and negative balances)
  const purchaseStoreItem = useCallback(
    async (itemId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!uid || !user || !profile) return { ok: false, error: 'Not signed in' };
      const item = getStoreItem(itemId);
      if (!item) return { ok: false, error: 'Item not found' };

      if (item.exclusive) {
        const levelOk = !item.requiredLevel || profile.level >= item.requiredLevel;
        const achOk =
          !item.requiredAchievementId || claims.some((c) => c.achievementId === item.requiredAchievementId);
        if (!levelOk || !achOk) {
          return {
            ok: false,
            error:
              langRef.current === 'en'
                ? 'Requirement not yet met for this exclusive item.'
                : 'لم تتحقق شروط فتح هذا العنصر الحصري بعد.',
          };
        }
      }

      const profRef = doc(db, 'users', uid, 'gamification', 'profile');
      const invRef = doc(db, 'users', uid, 'inventory', safeId(item.id));
      const purchaseRef = doc(db, 'users', uid, 'purchases', makeId('buy'));
      const coinRef = doc(db, 'users', uid, 'coin_transactions', makeId('cn_buy'));

      try {
        const res = await runTransaction(db, async (tx) => {
          const [pSnap, invSnap] = await Promise.all([tx.get(profRef), tx.get(invRef)]);
          if (!pSnap.exists()) throw new Error('Profile missing');
          const raw = pSnap.data() as Record<string, unknown>;
          const curCoins = Math.max(0, Number(raw.coins ?? 0));
          const curSpent = Math.max(0, Number(raw.coinsSpentTotal ?? 0));

          if (!item.consumable && invSnap.exists()) {
            throw new Error(
              langRef.current === 'en' ? 'You already own this item.' : 'تمتلك هذا العنصر بالفعل.'
            );
          }
          if (curCoins < item.price) {
            throw new Error(
              langRef.current === 'en' ? 'Insufficient coins.' : 'رصيد العملات غير كافٍ.'
            );
          }

          const newCoins = curCoins - item.price;
          const newSpent = curSpent + item.price;
          const prevQty = invSnap.exists() ? Number(invSnap.data()?.quantity ?? 0) : 0;

          tx.update(profRef, {
            coins: newCoins,
            coinsSpentTotal: newSpent,
            updatedAt: serverTimestamp(),
          });

          if (invSnap.exists()) {
            tx.update(invRef, { quantity: prevQty + 1 });
          } else {
            tx.set(invRef, {
              itemId: item.id,
              category: item.category,
              consumable: item.consumable,
              quantity: 1,
              acquiredAt: serverTimestamp(),
            });
          }

          tx.set(purchaseRef, {
            itemId: item.id,
            category: item.category,
            pricePaid: item.price,
            createdAt: serverTimestamp(),
          });

          if (item.price > 0) {
            tx.set(coinRef, {
              amount: -item.price,
              baseAmount: -item.price,
              multiplier: 1,
              sourceType: 'store_purchase',
              sourceId: item.id,
              description: (langRef.current === 'en' ? `Store: ${item.nameEn}` : `المتجر: ${item.nameAr}`).slice(0, 240),
              createdAt: serverTimestamp(),
            });
          }

          return { newCoins, newSpent, newQty: prevQty + 1 };
        });

        setProfile((prev) =>
          prev ? { ...prev, coins: res.newCoins, coinsSpentTotal: res.newSpent } : prev
        );
        setInventory((prev) => {
          const exists = prev.find((i) => i.itemId === item.id);
          if (exists) return prev.map((i) => (i.itemId === item.id ? { ...i, quantity: res.newQty } : i));
          return [
            ...prev,
            {
              id: safeId(item.id),
              itemId: item.id,
              category: item.category,
              consumable: item.consumable,
              quantity: res.newQty,
              acquiredAt: new Date().toISOString(),
            },
          ];
        });
        setPurchases((prev) => [
          {
            id: makeId('buy'),
            itemId: item.id,
            category: item.category,
            pricePaid: item.price,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        if (item.price > 0) {
          setCoinHistory((prev) => [
            {
              id: makeId('cn'),
              amount: -item.price,
              baseAmount: -item.price,
              multiplier: 1,
              sourceType: 'store_purchase',
              sourceId: item.id,
              description: langRef.current === 'en' ? `Store: ${item.nameEn}` : `المتجر: ${item.nameAr}`,
              createdAt: new Date().toISOString(),
            },
            ...prev,
          ]);
        }

        playSoundPack(profile.equippedSound);
        pushToast({
          kind: 'purchase',
          title: langRef.current === 'en' ? `Unlocked: ${item.nameEn}` : `تم الشراء: ${item.nameAr}`,
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Purchase failed' };
      }
    },
    [uid, user, profile, claims, pushToast]
  );

  // Activate a consumable Double XP or Double Coins boost from inventory (non-stacking)
  const activateBoost = useCallback(
    async (itemId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!uid || !profile) return { ok: false, error: 'Not signed in' };
      const item = getStoreItem(itemId);
      if (!item || !item.boostType || !item.boostMinutes) {
        return { ok: false, error: 'Invalid boost item' };
      }

      const now = Date.now();
      const fieldKey: 'activeXpBoostEndsAt' | 'activeCoinsBoostEndsAt' =
        item.boostType === 'double_xp' ? 'activeXpBoostEndsAt' : 'activeCoinsBoostEndsAt';
      const activeEnd = profile[fieldKey];
      if (activeEnd && activeEnd > now) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'An identical boost is already active. Wait until it expires.'
              : 'يوجد مضاعف مماثل نشط حالياً. انتظر حتى ينتهي أولاً.',
        };
      }

      const profRef = doc(db, 'users', uid, 'gamification', 'profile');
      const invRef = doc(db, 'users', uid, 'inventory', safeId(item.id));
      const expiresAt = now + item.boostMinutes * 60_000;

      try {
        await runTransaction(db, async (tx) => {
          const [pSnap, invSnap] = await Promise.all([tx.get(profRef), tx.get(invRef)]);
          if (!invSnap.exists() || Number(invSnap.data()?.quantity ?? 0) < 1) {
            throw new Error(langRef.current === 'en' ? 'You do not own this boost.' : 'لا تمتلك هذا المضاعف في حقيبتك.');
          }
          const raw = (pSnap.data() ?? {}) as Record<string, unknown>;
          const curEnd = Number(raw[fieldKey] ?? 0);
          if (curEnd > Date.now()) {
            throw new Error(
              langRef.current === 'en' ? 'Boost already active.' : 'المضاعف نشط بالفعل.'
            );
          }
          tx.update(invRef, { quantity: Number(invSnap.data()?.quantity ?? 1) - 1 });
          tx.update(profRef, { [fieldKey]: expiresAt, updatedAt: serverTimestamp() });
        });

        setProfile((prev) => (prev ? { ...prev, [fieldKey]: expiresAt } : prev));
        setInventory((prev) =>
          prev.map((i) => (i.itemId === item.id ? { ...i, quantity: Math.max(0, i.quantity - 1) } : i))
        );
        playSoundPack('victory_fanfare');
        pushToast({
          kind: 'boost',
          title: langRef.current === 'en' ? `Boost active: ${item.nameEn}` : `تم تفعيل: ${item.nameAr}`,
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Activation failed' };
      }
    },
    [uid, profile, pushToast]
  );

  // Save completed Study / Pomodoro session + reward XP/Coins (with daily cap & optional deterministic sessionId)
  const recordStudySession = useCallback(
    async (input: {
      sessionId?: string;
      mode: 'stopwatch' | 'pomodoro';
      subject: string;
      sessionName: string;
      durationSeconds: number;
      pomodorosCompleted: number;
      roomId?: string | null;
      startedAt: string;
    }): Promise<{ ok: boolean; error?: string; xpAwarded?: number }> => {
      if (!uid) return { ok: false, error: 'Not signed in' };
      const cleanSec = Math.max(1, Math.min(86400, Math.round(input.durationSeconds)));
      const cleanSubject = input.subject.trim().slice(0, 120) || (langRef.current === 'en' ? 'General Study' : 'دراسة عامة');
      const cleanName = input.sessionName.trim().slice(0, 160) || cleanSubject;
      const completedAt = new Date().toISOString();
      const dateStr = todayStr;
      const id = input.sessionId ? safeId(input.sessionId) : makeId('study');

      if (input.sessionId && studySessions.some((s) => s.id === id)) {
        return { ok: true, xpAwarded: 0 };
      }

      const todayStudyXp = studySessions
        .filter((s) => s.dateStr === dateStr)
        .reduce((acc, s) => acc + s.xpAwarded, 0);
      const remainingCap = Math.max(0, REWARDS.DAILY_STUDY_XP_CAP - todayStudyXp);

      let baseXp = 0;
      let baseCoins = 0;
      if (cleanSec >= REWARDS.MIN_STUDY_SECONDS_FOR_REWARD && remainingCap > 0) {
        if (input.mode === 'pomodoro' && input.pomodorosCompleted > 0) {
          baseXp = Math.min(remainingCap, REWARDS.POMODORO_XP * Math.max(1, input.pomodorosCompleted));
          baseCoins = REWARDS.POMODORO_COINS * Math.max(1, input.pomodorosCompleted);
        } else {
          baseXp = Math.min(remainingCap, REWARDS.STUDY_SESSION_XP);
          baseCoins = cleanSec >= 1500 ? REWARDS.STUDY_MILESTONE_COINS : 0;
        }
      }

      try {
        if (input.sessionId) {
          const existingSnap = await getDoc(doc(db, 'users', uid, 'study_sessions', id));
          if (existingSnap.exists()) {
            return { ok: true, xpAwarded: 0 };
          }
        }
        await setDoc(doc(db, 'users', uid, 'study_sessions', id), {
          uid,
          mode: input.mode,
          subject: cleanSubject,
          sessionName: cleanName,
          durationSeconds: cleanSec,
          pomodorosCompleted: Math.max(0, Math.min(50, Math.round(input.pomodorosCompleted))),
          roomId: input.roomId ?? null,
          startedAt: input.startedAt.slice(0, 40),
          completedAt: completedAt.slice(0, 40),
          dateStr,
          xpAwarded: baseXp,
          createdAt: serverTimestamp(),
        });

        setStudySessions((prev) => [
          {
            id,
            uid,
            mode: input.mode,
            subject: cleanSubject,
            sessionName: cleanName,
            durationSeconds: cleanSec,
            pomodorosCompleted: input.pomodorosCompleted,
            roomId: input.roomId ?? null,
            startedAt: input.startedAt,
            completedAt,
            dateStr,
            xpAwarded: baseXp,
          },
          ...prev,
        ]);

        if (baseXp > 0) {
          await awardReward({
            xpTxId: `xp_study_${id}`,
            coinTxId: baseCoins > 0 ? `cn_study_${id}` : undefined,
            baseXp,
            baseCoins: baseCoins > 0 ? baseCoins : undefined,
            xpSourceType: input.mode === 'pomodoro' ? 'pomodoro' : 'study_session',
            coinSourceType: input.mode === 'pomodoro' ? 'pomodoro' : 'study_milestone',
            sourceId: id,
            descriptionAr: `جلسة دراسة: ${cleanSubject}`,
            descriptionEn: `Study session: ${cleanSubject}`,
            applyBoosts: true,
          });
        }
        return { ok: true, xpAwarded: baseXp };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Save failed' };
      }
    },
    [uid, todayStr, studySessions, awardReward]
  );

  // Achievement Progress Calculator
  const achievementProgress = useMemo(() => {
    const weekStart = shiftDate(todayStr, -6);
    const monthPrefix = todayStr.slice(0, 7);

    const todayHabits = completions.filter((c) => c.completed_date === todayStr).length;
    const todayScheduled = habits.filter((h) => {
      if (h.frequency === 'daily') return true;
      const dow = new Date(`${todayStr}T12:00:00`).getDay();
      return h.days_of_week.includes(dow);
    }).length;
    const todayStudy = studySessions.filter((s) => s.dateStr === todayStr);
    const todayPomodoros = todayStudy.reduce((sum, s) => sum + s.pomodorosCompleted, 0);
    const todayWorkouts = workoutSessions.filter(
      (w) => w.status === 'completed' && (w.completed_at ?? w.started_at).slice(0, 10) === todayStr
    ).length;

    const weekCompletions = completions.filter((c) => c.completed_date >= weekStart && c.completed_date <= todayStr);
    const weekHabitDays = new Set(weekCompletions.map((c) => c.completed_date)).size;
    const weekStudy = studySessions.filter((s) => s.dateStr >= weekStart && s.dateStr <= todayStr);
    const weekStudyMins = Math.floor(weekStudy.reduce((s, r) => s + r.durationSeconds, 0) / 60);
    const weekPomodoros = weekStudy.reduce((s, r) => s + r.pomodorosCompleted, 0);
    const weekWorkouts = workoutSessions.filter(
      (w) => w.status === 'completed' && (w.completed_at ?? w.started_at).slice(0, 10) >= weekStart
    ).length;

    const monthCompletions = completions.filter((c) => c.completed_date.startsWith(monthPrefix));
    const monthStudy = studySessions.filter((s) => s.dateStr.startsWith(monthPrefix));
    const monthStudyMins = Math.floor(monthStudy.reduce((s, r) => s + r.durationSeconds, 0) / 60);
    const monthPomodoros = monthStudy.reduce((s, r) => s + r.pomodorosCompleted, 0);
    const monthWorkouts = workoutSessions.filter(
      (w) => w.status === 'completed' && (w.completed_at ?? w.started_at).startsWith(monthPrefix)
    ).length;
    const monthActiveDays = new Set([
      ...monthCompletions.map((c) => c.completed_date),
      ...monthStudy.map((s) => s.dateStr),
      ...workoutSessions
        .filter((w) => w.status === 'completed' && (w.completed_at ?? w.started_at).startsWith(monthPrefix))
        .map((w) => (w.completed_at ?? w.started_at).slice(0, 10)),
    ]).size;

    const totalStudyMins = Math.floor(studySessions.reduce((s, r) => s + r.durationSeconds, 0) / 60);
    const totalWorkouts = workoutSessions.filter((w) => w.status === 'completed').length;
    const completedChallengesCount = challenges.filter((c) => c.status === 'completed').length;
    const sectionsUsedToday = (todayHabits > 0 ? 1 : 0) + (todayStudy.length > 0 ? 1 : 0) + (todayWorkouts > 0 ? 1 : 0);

    const claimSet = new Set(claims.map((c) => `${c.achievementId}__${c.periodKey}`));

    return ACHIEVEMENTS.map((def) => {
      const periodKey = getPeriodKey(def.category, todayStr);
      let current = 0;
      switch (def.id) {
        case 'daily_first_step':
        case 'daily_discipline':
          current = todayHabits;
          break;
        case 'daily_perfect':
          current = todayScheduled > 0 && todayHabits >= todayScheduled ? 1 : 0;
          break;
        case 'daily_study_mode':
          current = todayStudy.filter((s) => s.durationSeconds >= 300).length;
          break;
        case 'daily_focus_master':
          current = todayPomodoros;
          break;
        case 'daily_active':
          current = todayWorkouts;
          break;
        case 'daily_explorer':
          current = sectionsUsedToday;
          break;
        case 'weekly_seven_day':
          current = weekHabitDays;
          break;
        case 'weekly_study_champion':
          current = weekStudyMins;
          break;
        case 'weekly_workout_consistency':
          current = weekWorkouts;
          break;
        case 'weekly_habit_builder':
          current = weekCompletions.length;
          break;
        case 'weekly_focus_master':
          current = weekPomodoros;
          break;
        case 'weekly_social_competitor':
          current = challenges.filter((c) => c.status === 'active' || c.status === 'completed').length;
          break;
        case 'monthly_discipline':
          current = monthCompletions.length;
          break;
        case 'monthly_30_days':
          current = monthActiveDays;
          break;
        case 'monthly_study_expert':
          current = monthStudyMins;
          break;
        case 'monthly_fitness_commitment':
          current = monthWorkouts;
          break;
        case 'monthly_focus_legend':
          current = monthPomodoros;
          break;
        case 'perm_xp_100':
          current = profile?.xpTotal ?? 0;
          break;
        case 'perm_level_10':
        case 'perm_level_25':
        case 'perm_level_50':
        case 'perm_level_100':
          current = profile?.level ?? 1;
          break;
        case 'perm_first_challenge':
          current = completedChallengesCount;
          break;
        case 'perm_first_study_room':
          current = studyRooms.length;
          break;
        case 'perm_100_habits':
          current = completions.length;
          break;
        case 'perm_50_workouts':
          current = totalWorkouts;
          break;
        case 'perm_100_hours_study':
          current = totalStudyMins;
          break;
        case 'perm_365_milestone':
          current = Math.max(streaks.overall.longest, profile?.longestOverallStreak ?? 0);
          break;
        default:
          current = 0;
      }

      const completed = current >= def.target;
      const claimed = claimSet.has(`${def.id}__${periodKey}`);
      return { def, periodKey, current, completed, claimed };
    });
  }, [todayStr, habits, completions, studySessions, workoutSessions, challenges, studyRooms, claims, profile, streaks]);

  const claimAchievement = useCallback(
    async (achievementId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!uid) return { ok: false, error: 'Not signed in' };
      const entry = achievementProgress.find((a) => a.def.id === achievementId);
      if (!entry) return { ok: false, error: 'Achievement not found' };
      if (!entry.completed) return { ok: false, error: langRef.current === 'en' ? 'Not yet unlocked.' : 'لم يكتمل الشرط بعد.' };
      if (entry.claimed) return { ok: false, error: langRef.current === 'en' ? 'Already claimed.' : 'تم استلام المكافأة بالفعل.' };

      const claimId = safeId(`${entry.def.id}_${entry.periodKey}`);
      const claimRef = doc(db, 'users', uid, 'achievement_claims', claimId);
      try {
        await setDoc(claimRef, {
          achievementId: entry.def.id,
          periodKey: entry.periodKey,
          category: entry.def.category,
          xpAwarded: entry.def.xpReward,
          coinsAwarded: entry.def.coinReward,
          claimedAt: serverTimestamp(),
        });

        setClaims((prev) => [
          ...prev,
          {
            id: claimId,
            achievementId: entry.def.id,
            periodKey: entry.periodKey,
            category: entry.def.category,
            xpAwarded: entry.def.xpReward,
            coinsAwarded: entry.def.coinReward,
            claimedAt: new Date().toISOString(),
          },
        ]);

        // Achievements are not repeatedly multiplied by boosts
        await awardReward({
          xpTxId: `xp_ach_${claimId}`,
          coinTxId: `cn_ach_${claimId}`,
          baseXp: entry.def.xpReward,
          baseCoins: entry.def.coinReward,
          xpSourceType: 'achievement',
          coinSourceType: 'achievement',
          sourceId: entry.def.id,
          descriptionAr: `إنجاز: ${entry.def.titleAr}`,
          descriptionEn: `Achievement: ${entry.def.titleEn}`,
          applyBoosts: false,
          grantBadgeId: entry.def.badgeId,
        });

        playSoundPack('victory_fanfare');
        pushToast({
          kind: 'achievement',
          title: langRef.current === 'en' ? `Achievement: ${entry.def.titleEn}` : `إنجاز: ${entry.def.titleAr}`,
          subtitle: `+${entry.def.xpReward} XP · +${entry.def.coinReward} 🪙`,
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Claim failed' };
      }
    },
    [uid, achievementProgress, awardReward, pushToast]
  );

  // Study Rooms API
  const createStudyRoom = useCallback(
    async (input: { name: string; subject: string; timerMode: 'stopwatch' | 'pomodoro'; targetMinutes: number }): Promise<{ ok: boolean; roomId?: string; error?: string }> => {
      if (!uid || !profile) return { ok: false, error: 'Not signed in' };
      const id = makeId('room');
      const nowIso = new Date().toISOString();
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'study_rooms', id), {
          name: input.name.trim().slice(0, 120),
          subject: input.subject.trim().slice(0, 120),
          hostUid: uid,
          hostUsername: profile.username || profile.displayName.slice(0, 24),
          status: 'active',
          timerMode: input.timerMode,
          timerRunning: false,
          timerStartedAtMs: null,
          timerAccumulatedSeconds: 0,
          targetMinutes: Math.max(1, Math.min(480, Math.round(input.targetMinutes))),
          participantUids: [uid],
          invitedUids: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'study_rooms', id, 'participants', uid), {
          uid,
          username: profile.username || profile.displayName.slice(0, 24),
          displayName: profile.displayName.slice(0, 120),
          avatarId: profile.equippedAvatar,
          frameId: profile.equippedFrame,
          status: 'idle',
          sessionSeconds: 0,
          joinedAt: nowIso,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return { ok: true, roomId: id };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Create room failed' };
      }
    },
    [uid, profile]
  );

  const inviteToStudyRoom = useCallback(
    async (room: StudyRoom, friendUsername: string): Promise<{ ok: boolean; error?: string }> => {
      if (!uid || !profile) return { ok: false, error: 'Not signed in' };
      const friend = await findUserByUsername(friendUsername);
      if (!friend) return { ok: false, error: langRef.current === 'en' ? 'User not found.' : 'المستخدم غير موجود.' };
      if (friend.uid === uid) return { ok: false, error: langRef.current === 'en' ? 'Cannot invite yourself.' : 'لا يمكنك دعوة نفسك.' };
      if (room.participantUids.includes(friend.uid)) {
        return { ok: false, error: langRef.current === 'en' ? 'Already in room.' : 'المستخدم موجود في الغرفة بالفعل.' };
      }

      try {
        const invId = safeId(`${room.id}_${friend.uid}`);
        const batch = writeBatch(db);
        batch.update(doc(db, 'study_rooms', room.id), {
          invitedUids: arrayUnion(friend.uid),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'study_invitations', invId), {
          roomId: room.id,
          roomName: room.name.slice(0, 120),
          subject: room.subject.slice(0, 120),
          fromUid: uid,
          fromUsername: profile.username || profile.displayName.slice(0, 24),
          toUid: friend.uid,
          toUsername: friend.username,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Invite failed' };
      }
    },
    [uid, profile, findUserByUsername]
  );

  const respondStudyInvite = useCallback(
    async (inv: StudyRoomInvitation, accept: boolean): Promise<{ ok: boolean; error?: string }> => {
      if (!uid || !profile) return { ok: false, error: 'Not signed in' };
      try {
        const invRef = doc(db, 'study_invitations', inv.id);
        await updateDoc(invRef, {
          status: accept ? 'accepted' : 'rejected',
          updatedAt: serverTimestamp(),
        });
        if (accept) {
          await updateDoc(doc(db, 'study_rooms', inv.roomId), {
            participantUids: arrayUnion(uid),
            invitedUids: arrayRemove(uid),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'study_rooms', inv.roomId, 'participants', uid), {
            uid,
            username: profile.username || profile.displayName.slice(0, 24),
            displayName: profile.displayName.slice(0, 120),
            avatarId: profile.equippedAvatar,
            frameId: profile.equippedFrame,
            status: 'idle',
            sessionSeconds: 0,
            joinedAt: new Date().toISOString(),
            updatedAt: serverTimestamp(),
          });
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Action failed' };
      }
    },
    [uid, profile]
  );

  // Friends System API
  const friendUids = useMemo(() => new Set(friends.map((f) => f.uid)), [friends]);

  const sendFriendRequest = useCallback(
    async (target: PublicProfile): Promise<{ ok: boolean; error?: string }> => {
      if (!uid || !profile) return { ok: false, error: 'Not signed in' };
      if (!profile.username) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'Claim your own username in Profile or Settings before adding friends.'
              : 'احجز اسم مستخدم خاصاً بك في ملفك أو الإعدادات قبل إضافة الأصدقاء.',
        };
      }
      if (target.uid === uid) {
        return {
          ok: false,
          error: langRef.current === 'en' ? 'You cannot add yourself.' : 'لا يمكنك إضافة نفسك.',
        };
      }
      if (friendUids.has(target.uid)) {
        return {
          ok: false,
          error: langRef.current === 'en' ? 'Already friends.' : 'أنتما صديقان بالفعل.',
        };
      }
      if (outgoingFriendRequests.some((r) => r.toUid === target.uid)) {
        return {
          ok: false,
          error: langRef.current === 'en' ? 'Friend request already sent.' : 'تم إرسال طلب الصداقة بالفعل.',
        };
      }
      try {
        const reqId = safeId(`${uid}_${target.uid}`);
        await setDoc(doc(db, 'friend_requests', reqId), {
          fromUid: uid,
          fromUsername: profile.username,
          fromDisplayName: sanitizePublicDisplayName(profile.displayName, profile.username).slice(0, 120),
          fromPhotoURL: profile.photoURL && isSafeImageUrl(profile.photoURL) ? profile.photoURL.slice(0, 1000) : null,
          fromAvatarId: profile.equippedAvatar,
          fromFrameId: profile.equippedFrame,
          fromLevel: profile.level,
          fromRank: profile.rank,
          toUid: target.uid,
          toUsername: target.username,
          toDisplayName: sanitizePublicDisplayName(target.displayName, target.username).slice(0, 120),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Request failed' };
      }
    },
    [uid, profile, friendUids, outgoingFriendRequests]
  );

  const respondFriendRequest = useCallback(
    async (req: FriendRequest, accept: boolean): Promise<{ ok: boolean; error?: string }> => {
      if (!uid || !profile) return { ok: false, error: 'Not signed in' };
      try {
        const reqRef = doc(db, 'friend_requests', req.id);
        if (accept) {
          const sorted = [req.fromUid, uid].sort() as [string, string];
          const friendshipId = safeId(`${sorted[0]}_${sorted[1]}`);
          const batch = writeBatch(db);
          batch.update(reqRef, {
            status: 'accepted',
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'friendships', friendshipId), {
            memberUids: sorted,
            createdAt: serverTimestamp(),
          });
          await batch.commit();
        } else {
          await updateDoc(reqRef, {
            status: 'rejected',
            updatedAt: serverTimestamp(),
          });
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Action failed' };
      }
    },
    [uid, profile]
  );

  const cancelFriendRequest = useCallback(async (req: FriendRequest): Promise<{ ok: boolean; error?: string }> => {
    if (!uid) return { ok: false, error: 'Not signed in' };
    try {
      await deleteDoc(doc(db, 'friend_requests', req.id));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Cancel failed' };
    }
  }, [uid]);

  const removeFriend = useCallback(
    async (friendUid: string): Promise<{ ok: boolean; error?: string }> => {
      if (!uid) return { ok: false, error: 'Not signed in' };
      try {
        const fid = friendshipDocIds[friendUid] ?? safeId([uid, friendUid].sort().join('_'));
        await deleteDoc(doc(db, 'friendships', fid));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Remove failed' };
      }
    },
    [uid, friendshipDocIds]
  );

  // Friends Competitions API (strict friendship workflow + leader-configured locked habits)
  const createChallenge = useCallback(
    async (input: {
      name: string;
      durationDays: number;
      friendUids: string[];
      habits?: ChallengeHabitDef[];
    }): Promise<{ ok: boolean; challengeId?: string; error?: string }> => {
      if (!uid || !profile) return { ok: false, error: 'Not signed in' };
      if (!input.name.trim()) {
        return { ok: false, error: langRef.current === 'en' ? 'Enter a competition name.' : 'أدخل اسم المسابقة.' };
      }

      const validFriends = friends.filter((f) => input.friendUids.includes(f.uid));
      const duration = Math.max(1, Math.min(365, Math.round(input.durationDays)));
      const startDate = todayStr;
      const endDate = shiftDate(startDate, duration - 1);
      const id = makeId('chal');
      const initialHabits = (input.habits ?? []).slice(0, 20);

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'challenges', id), {
          name: input.name.trim().slice(0, 120),
          creatorUid: uid,
          creatorUsername: profile.username || profile.displayName.slice(0, 24),
          durationDays: duration,
          startDate,
          endDate,
          habits: initialHabits,
          habitsLocked: false,
          round: 1,
          status: 'pending',
          participantUids: [uid],
          invitedUids: validFriends.map((f) => f.uid),
          winnerUid: null,
          winnerUsername: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'challenges', id, 'participants', uid), {
          uid,
          username: profile.username || profile.displayName.slice(0, 24),
          displayName: profile.displayName.slice(0, 120),
          avatarId: profile.equippedAvatar,
          frameId: profile.equippedFrame,
          role: 'creator',
          totalCompleted: 0,
          totalPossible: initialHabits.length * duration,
          completionRate: 0,
          todayCompleted: 0,
          todayPossible: initialHabits.length,
          todayRate: 0,
          points: 0,
          rewardClaimed: false,
          joinedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });

        for (const f of validFriends) {
          const invId = safeId(`${id}_${f.uid}`);
          batch.set(doc(db, 'challenge_invitations', invId), {
            challengeId: id,
            challengeName: input.name.trim().slice(0, 120),
            durationDays: duration,
            fromUid: uid,
            fromUsername: profile.username || profile.displayName.slice(0, 24),
            toUid: f.uid,
            toUsername: f.username,
            status: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        return { ok: true, challengeId: id };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Failed to create competition' };
      }
    },
    [uid, profile, todayStr, friends]
  );

  const inviteFriendToChallenge = useCallback(
    async (challenge: Challenge, friend: PublicProfile): Promise<{ ok: boolean; error?: string }> => {
      if (!uid || !profile) return { ok: false, error: 'Not signed in' };
      if (!friendUids.has(friend.uid)) {
        return {
          ok: false,
          error: langRef.current === 'en' ? 'Only accepted friends can be invited.' : 'يمكن دعوة الأصدقاء المقبولين فقط.',
        };
      }
      if (challenge.participantUids.includes(friend.uid) || challenge.invitedUids.includes(friend.uid)) {
        return {
          ok: false,
          error: langRef.current === 'en' ? 'Friend is already in or invited to this competition.' : 'الصديق منضم أو مدعو بالفعل.',
        };
      }
      try {
        const invId = safeId(`${challenge.id}_${friend.uid}`);
        const batch = writeBatch(db);
        batch.update(doc(db, 'challenges', challenge.id), {
          invitedUids: arrayUnion(friend.uid),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'challenge_invitations', invId), {
          challengeId: challenge.id,
          challengeName: challenge.name.slice(0, 120),
          durationDays: challenge.durationDays,
          fromUid: uid,
          fromUsername: profile.username || profile.displayName.slice(0, 24),
          toUid: friend.uid,
          toUsername: friend.username,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Invite failed' };
      }
    },
    [uid, profile, friendUids]
  );

  const respondChallengeInvite = useCallback(
    async (inv: ChallengeInvitation, accept: boolean): Promise<{ ok: boolean; error?: string }> => {
      if (!uid || !profile) return { ok: false, error: 'Not signed in' };
      try {
        await updateDoc(doc(db, 'challenge_invitations', inv.id), {
          status: accept ? 'accepted' : 'rejected',
          updatedAt: serverTimestamp(),
        });
        if (accept) {
          const cRef = doc(db, 'challenges', inv.challengeId);
          const cSnap = await getDoc(cRef);
          const cData = cSnap.data();
          const habitsCount = Array.isArray(cData?.habits) ? cData.habits.length : 0;
          const durationDays = Number(cData?.durationDays ?? inv.durationDays);
          // Do NOT force-start competition; leader configures shared habits and starts!
          await updateDoc(cRef, {
            participantUids: arrayUnion(uid),
            invitedUids: arrayRemove(uid),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'challenges', inv.challengeId, 'participants', uid), {
            uid,
            username: profile.username || profile.displayName.slice(0, 24),
            displayName: profile.displayName.slice(0, 120),
            avatarId: profile.equippedAvatar,
            frameId: profile.equippedFrame,
            role: 'member',
            totalCompleted: 0,
            totalPossible: habitsCount * durationDays,
            completionRate: 0,
            todayCompleted: 0,
            todayPossible: habitsCount,
            todayRate: 0,
            points: 0,
            rewardClaimed: false,
            joinedAt: new Date().toISOString(),
            updatedAt: serverTimestamp(),
          });
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Action failed' };
      }
    },
    [uid, profile]
  );

  const updateChallengeDraft = useCallback(
    async (
      challengeId: string,
      patch: { name?: string; durationDays?: number; habits?: ChallengeHabitDef[] }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!uid) return { ok: false, error: 'Not signed in' };
      try {
        const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (typeof patch.name === 'string' && patch.name.trim()) {
          cleanPatch.name = patch.name.trim().slice(0, 120);
        }
        if (typeof patch.durationDays === 'number') {
          const d = Math.max(1, Math.min(365, Math.round(patch.durationDays)));
          cleanPatch.durationDays = d;
          cleanPatch.endDate = shiftDate(todayStr, d - 1);
        }
        if (Array.isArray(patch.habits)) {
          cleanPatch.habits = patch.habits.slice(0, 20).map((h) => ({
            id: h.id,
            title: h.title.trim().slice(0, 100),
            ...(h.dailyTarget?.trim() ? { dailyTarget: h.dailyTarget.trim().slice(0, 80) } : {}),
          }));
        }
        await updateDoc(doc(db, 'challenges', challengeId), cleanPatch);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Update failed' };
      }
    },
    [uid, todayStr]
  );

  const startChallenge = useCallback(
    async (challenge: Challenge): Promise<{ ok: boolean; error?: string }> => {
      if (!uid) return { ok: false, error: 'Not signed in' };
      if (challenge.habits.length === 0) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'Add at least one shared habit before starting.'
              : 'أضف عادة مشتركة واحدة على الأقل قبل بدء المسابقة.',
        };
      }
      try {
        const startDate = todayStr;
        const endDate = shiftDate(startDate, challenge.durationDays - 1);
        await updateDoc(doc(db, 'challenges', challenge.id), {
          status: 'active',
          habitsLocked: true,
          startDate,
          endDate,
          updatedAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Failed to start competition' };
      }
    },
    [uid, todayStr]
  );

  const restartChallenge = useCallback(
    async (challenge: Challenge): Promise<{ ok: boolean; error?: string }> => {
      if (!uid) return { ok: false, error: 'Not signed in' };
      try {
        const nextRound = (challenge.round ?? 1) + 1;
        await updateDoc(doc(db, 'challenges', challenge.id), {
          status: 'pending',
          habitsLocked: false,
          round: nextRound,
          winnerUid: null,
          winnerUsername: null,
          startDate: todayStr,
          endDate: shiftDate(todayStr, challenge.durationDays - 1),
          updatedAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Failed to restart competition' };
      }
    },
    [uid, todayStr]
  );

  const cancelChallenge = useCallback(
    async (challengeId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!uid) return { ok: false, error: 'Not signed in' };
      try {
        await deleteDoc(doc(db, 'challenges', challengeId));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Cancel failed' };
      }
    },
    [uid]
  );

  const leaveChallenge = useCallback(
    async (challenge: Challenge): Promise<{ ok: boolean; error?: string }> => {
      if (!uid) return { ok: false, error: 'Not signed in' };
      if (challenge.creatorUid === uid) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'Leaders must end or cancel the competition instead of leaving.'
              : 'يجب على قائد المجموعة إنهاء المسابقة أو إلغاؤها بدلاً من المغادرة.',
        };
      }
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'challenges', challenge.id), {
          participantUids: arrayRemove(uid),
          updatedAt: serverTimestamp(),
        });
        batch.delete(doc(db, 'challenges', challenge.id, 'participants', uid));
        await batch.commit();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Leave failed' };
      }
    },
    [uid]
  );

  const ownedItemIds = useMemo(() => {
    const set = new Set<string>([
      'theme_default_crimson',
      'accent_crimson',
      'sound_classic',
      'avatar_monogram',
      'frame_none',
    ]);
    for (const inv of inventory) {
      if (inv.quantity > 0 || !inv.consumable) set.add(inv.itemId);
    }
    return set;
  }, [inventory]);

  return {
    profile,
    xpHistory,
    coinHistory,
    claims,
    inventory,
    ownedItemIds,
    purchases,
    studySessions,
    studyRooms,
    studyInvites,
    challenges,
    challengeInvites,
    friends,
    friendUids,
    incomingFriendRequests,
    outgoingFriendRequests,
    toasts,
    dismissToast,
    loading,
    streaks,
    achievementProgress,
    refreshGamification,
    awardReward,
    onHabitCompleted,
    onHabitUndone,
    onWorkoutCompleted,
    claimUsername,
    checkUsernameAvailability,
    findUserByUsername,
    searchUsersByUsername,
    getPublicProfileByUid,
    uploadProfilePhoto,
    updateProfilePrefs,
    purchaseStoreItem,
    activateBoost,
    recordStudySession,
    claimAchievement,
    createStudyRoom,
    inviteToStudyRoom,
    respondStudyInvite,
    sendFriendRequest,
    respondFriendRequest,
    cancelFriendRequest,
    removeFriend,
    createChallenge,
    inviteFriendToChallenge,
    respondChallengeInvite,
    updateChallengeDraft,
    startChallenge,
    restartChallenge,
    cancelChallenge,
    leaveChallenge,
  };
}
