export type GamificationPageId =
  | 'home'
  | 'habits'
  | 'challenges'
  | 'friends'
  | 'study'
  | 'workouts'
  | 'progression'
  | 'profile'
  | 'achievements'
  | 'store'
  | 'stats'
  | 'settings';

export type RankTier =
  | 'beginner'
  | 'apprentice'
  | 'disciplined'
  | 'elite'
  | 'master'
  | 'legend';

export type AchievementCategory = 'daily' | 'weekly' | 'monthly' | 'permanent';
export type AchievementDifficulty = 'easy' | 'medium' | 'hard' | 'legendary';

export type StoreCategory =
  | 'themes'
  | 'accents'
  | 'sounds'
  | 'avatars'
  | 'frames'
  | 'boosts_xp'
  | 'boosts_coins'
  | 'exclusive';

export type ThemeId =
  | 'default_crimson'
  | 'midnight_obsidian'
  | 'deep_graphite'
  | 'royal_velvet'
  | 'aurora_night'
  | 'minimal_slate'
  | 'ember_dusk'
  | 'dashboard_cyber'
  | 'animated_crimson'
  | 'profile_crimson'
  | 'rare_cavern';

export type AccentId = 'crimson' | 'rose' | 'purple' | 'blue' | 'emerald' | 'silver';

export type SoundPackId =
  | 'classic'
  | 'soft_bell'
  | 'digital_chime'
  | 'minimal_click'
  | 'deep_focus'
  | 'break_complete'
  | 'study_complete'
  | 'level_up'
  | 'victory_fanfare'
  | 'zen_bowl';

export type FrameId = 'none' | 'crimson' | 'elite' | 'shadow' | 'master' | 'legendary';

export type AvatarId =
  | 'monogram'
  | 'flame'
  | 'mountain'
  | 'compass'
  | 'owl'
  | 'shield'
  | 'crimson'
  | 'elite'
  | 'shadow'
  | 'rare'
  | 'master'
  | 'legendary'
  | 'star'
  | 'crown';

export type BoostType = 'double_xp' | 'double_coins';

export interface PlayerProfile {
  uid: string;
  username: string | null;
  normalizedUsername: string | null;
  displayName: string;
  photoURL: string | null;
  xpTotal: number;
  coins: number;
  coinsEarnedTotal: number;
  coinsSpentTotal: number;
  level: number;
  rank: RankTier;
  equippedTheme: ThemeId;
  equippedAccent: AccentId;
  equippedSound: SoundPackId;
  equippedFrame: FrameId;
  equippedAvatar: AvatarId;
  profileBackgroundId: ThemeId;
  profileVisibility: 'public' | 'private';
  showcasedAchievements: string[];
  earnedBadges: string[];
  activeXpBoostEndsAt: number | null;
  activeCoinsBoostEndsAt: number | null;
  longestHabitStreak: number;
  longestStudyStreak: number;
  longestWorkoutStreak: number;
  longestOverallStreak: number;
  updatedAt: string;
  createdAt: string;
}

export interface PublicProfile {
  uid: string;
  username: string;
  normalizedUsername?: string;
  displayName: string;
  photoURL?: string | null;
  avatarId: AvatarId;
  frameId: FrameId;
  profileBackgroundId?: ThemeId;
  level: number;
  xpTotal?: number;
  rank: RankTier;
  visibility: 'public' | 'private';
  showcasedAchievements: string[];
  earnedBadges: string[];
  longestOverallStreak: number;
  completedChallengesCount?: number;
  lastSeenAt?: number | null;
  updatedAt: string;
}

export interface FriendRequest {
  id: string; // `${fromUid}_${toUid}`
  fromUid: string;
  fromUsername: string;
  fromDisplayName: string;
  fromPhotoURL?: string | null;
  fromAvatarId: AvatarId;
  fromFrameId: FrameId;
  fromLevel: number;
  fromRank: RankTier;
  toUid: string;
  toUsername: string;
  toDisplayName: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

export interface Friendship {
  id: string; // `${sortedUidA}_${sortedUidB}`
  memberUids: [string, string];
  createdAt: string;
}

export interface XpTransaction {
  id: string;
  amount: number; // positive earn, negative reversal
  baseAmount: number;
  multiplier: number;
  sourceType:
    | 'habit'
    | 'habit_reversal'
    | 'daily_bonus'
    | 'workout'
    | 'study_session'
    | 'study_milestone'
    | 'pomodoro'
    | 'achievement'
    | 'challenge_win'
    | 'weekly_review';
  sourceId: string;
  description: string;
  createdAt: string;
}

export interface CoinTransaction {
  id: string;
  amount: number; // positive earn, negative spend/reversal
  baseAmount: number;
  multiplier: number;
  sourceType:
    | 'habit'
    | 'habit_reversal'
    | 'daily_bonus'
    | 'workout'
    | 'study_milestone'
    | 'pomodoro'
    | 'achievement'
    | 'challenge_win'
    | 'store_purchase';
  sourceId: string;
  description: string;
  createdAt: string;
}

export interface AchievementDef {
  id: string;
  category: AchievementCategory;
  difficulty: AchievementDifficulty;
  icon: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  target: number;
  xpReward: number;
  coinReward: number;
  badgeId?: string;
}

export interface AchievementClaim {
  id: string; // `${achievementId}_${periodKey}`
  achievementId: string;
  periodKey: string;
  category: AchievementCategory;
  xpAwarded: number;
  coinsAwarded: number;
  claimedAt: string;
}

export interface StoreItemDef {
  id: string;
  category: StoreCategory;
  price: number;
  consumable: boolean;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  accentHex?: string;
  imageUrl?: string;
  themeId?: ThemeId;
  accentId?: AccentId;
  soundId?: SoundPackId;
  frameId?: FrameId;
  avatarId?: AvatarId;
  boostType?: BoostType;
  boostMinutes?: number;
  requiredLevel?: number;
  requiredAchievementId?: string;
  exclusive?: boolean;
  defaultOwned?: boolean;
}

export interface InventoryItem {
  id: string; // itemId for permanent, or unique/itemId with quantity for consumable
  itemId: string;
  category: StoreCategory;
  consumable: boolean;
  quantity: number;
  acquiredAt: string;
}

export interface PurchaseRecord {
  id: string;
  itemId: string;
  category: StoreCategory;
  pricePaid: number;
  createdAt: string;
}

export interface StudySessionRecord {
  id: string;
  uid: string;
  mode: 'stopwatch' | 'pomodoro';
  subject: string;
  sessionName: string;
  durationSeconds: number;
  pomodorosCompleted: number;
  roomId: string | null;
  startedAt: string;
  completedAt: string;
  dateStr: string;
  xpAwarded: number;
}

export interface PomodoroSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  autoTransition: boolean;
  soundEnabled: boolean;
  showCountdown: boolean;
}

export interface StudyRoom {
  id: string;
  name: string;
  subject: string;
  hostUid: string;
  hostUsername: string;
  status: 'active' | 'ended';
  timerMode: 'stopwatch' | 'pomodoro';
  timerRunning: boolean;
  timerStartedAtMs: number | null;
  timerAccumulatedSeconds: number;
  targetMinutes: number;
  participantUids: string[];
  invitedUids: string[];
  createdAt: string;
  updatedAt: string;
}

export interface StudyRoomParticipant {
  uid: string;
  username: string;
  displayName: string;
  avatarId: AvatarId;
  frameId: FrameId;
  status: 'studying' | 'break' | 'idle' | 'invited';
  sessionSeconds: number;
  joinedAt: string;
  updatedAt: string;
}

export interface StudyRoomInvitation {
  id: string;
  roomId: string;
  roomName: string;
  subject: string;
  fromUid: string;
  fromUsername: string;
  toUid: string;
  toUsername: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeHabitDef {
  id: string;
  title: string;
  dailyTarget?: string;
}

export interface Challenge {
  id: string;
  name: string;
  creatorUid: string;
  creatorUsername: string;
  durationDays: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  habits: ChallengeHabitDef[];
  habitsLocked?: boolean;
  round?: number;
  status: 'pending' | 'active' | 'completed';
  participantUids: string[];
  invitedUids: string[];
  winnerUid: string | null;
  winnerUsername: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeParticipant {
  uid: string;
  username: string;
  displayName: string;
  avatarId: AvatarId;
  frameId: FrameId;
  role: 'creator' | 'member';
  totalCompleted: number;
  totalPossible: number;
  completionRate: number; // 0..100 normalized
  todayCompleted: number;
  todayPossible: number;
  todayRate: number; // 0..100 normalized
  points: number;
  rewardClaimed: boolean;
  joinedAt: string;
  updatedAt: string;
}

export interface ChallengeProgressEntry {
  id: string; // `${uid}_${dateStr}_${habitId}`
  uid: string;
  dateStr: string;
  habitId: string;
  completedAt: string;
}

export interface ChallengeInvitation {
  id: string;
  challengeId: string;
  challengeName: string;
  durationDays: number;
  fromUid: string;
  fromUsername: string;
  toUid: string;
  toUsername: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

export interface RewardToast {
  id: string;
  kind: 'xp' | 'coins' | 'level_up' | 'achievement' | 'boost' | 'purchase' | 'error' | 'info';
  title: string;
  subtitle?: string;
}
