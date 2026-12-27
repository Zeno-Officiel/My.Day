import type {
  AccentId,
  AchievementDef,
  AvatarId,
  FrameId,
  RankTier,
  StoreItemDef,
  ThemeId,
} from '../types/gamification';
import { shiftDate } from './dates';

// =============================================================================
// 1. ECONOMY CONSTANTS
// =============================================================================
export const REWARDS = {
  HABIT_NORMAL_XP: 10,
  HABIT_HARD_XP: 20,
  HABIT_NORMAL_COINS: 2,
  DAILY_ALL_HABITS_BONUS_XP: 30,
  DAILY_ALL_HABITS_BONUS_COINS: 10,
  WORKOUT_XP: 30,
  WORKOUT_COINS: 8,
  STUDY_SESSION_XP: 20,
  STUDY_MILESTONE_XP: 25,
  STUDY_MILESTONE_COINS: 5,
  POMODORO_XP: 15,
  POMODORO_COINS: 3,
  WEEKLY_REVIEW_XP: 50,
  CHALLENGE_WIN_XP: 50,
  CHALLENGE_WIN_COINS: 25,
  CHALLENGE_FINISH_XP: 25,
  CHALLENGE_FINISH_COINS: 10,
  DAILY_STUDY_XP_CAP: 180,
  MIN_STUDY_SECONDS_FOR_REWARD: 300, // 5 minutes minimum for verified study XP
} as const;

export const MAX_LEVEL = 100;

/**
 * Balanced cumulative XP curve for levels 1..100.
 * Early levels feel rewarding quickly; higher levels scale smoothly.
 */
export function getCumulativeXpForLevel(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  if (clamped <= 1) return 0;
  let total = 0;
  for (let l = 1; l < clamped; l++) {
    total += Math.round(75 + (l - 1) * 32 + Math.pow(l - 1, 1.45) * 3.5);
  }
  return total;
}

export function getLevelFromXp(xpTotal: number): number {
  const safeXp = Math.max(0, Math.floor(xpTotal));
  let level = 1;
  while (level < MAX_LEVEL && safeXp >= getCumulativeXpForLevel(level + 1)) {
    level++;
  }
  return level;
}

export function getRankForLevel(level: number): RankTier {
  if (level >= 76) return 'legend';
  if (level >= 51) return 'master';
  if (level >= 31) return 'elite';
  if (level >= 16) return 'disciplined';
  if (level >= 6) return 'apprentice';
  return 'beginner';
}

export function getRankLabel(rank: RankTier, lang: 'ar' | 'en'): string {
  const map: Record<RankTier, { ar: string; en: string }> = {
    beginner: { ar: 'مبتدئ', en: 'Beginner' },
    apprentice: { ar: 'متدرب', en: 'Apprentice' },
    disciplined: { ar: 'منضبط', en: 'Disciplined' },
    elite: { ar: 'نخبة', en: 'Elite' },
    master: { ar: 'أستاذ', en: 'Master' },
    legend: { ar: 'أسطورة', en: 'Legend' },
  };
  return map[rank][lang];
}

export function getLevelProgress(xpTotal: number) {
  const safeXp = Math.max(0, Math.floor(xpTotal));
  const level = getLevelFromXp(safeXp);
  const rank = getRankForLevel(level);
  const currentFloor = getCumulativeXpForLevel(level);
  const nextCeiling = level >= MAX_LEVEL ? currentFloor : getCumulativeXpForLevel(level + 1);
  const span = Math.max(1, nextCeiling - currentFloor);
  const intoLevel = safeXp - currentFloor;
  const pct = level >= MAX_LEVEL ? 100 : Math.min(100, Math.max(0, Math.round((intoLevel / span) * 100)));
  const xpToNext = level >= MAX_LEVEL ? 0 : Math.max(0, nextCeiling - safeXp);
  return { level, rank, currentFloor, nextCeiling, intoLevel, span, pct, xpToNext, xpTotal: safeXp };
}

// =============================================================================
// 2. PERIOD KEYS (UTC / Africa/Casablanca aligned)
// =============================================================================
export function getIsoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((dt.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getPeriodKey(category: 'daily' | 'weekly' | 'monthly' | 'permanent', todayStr: string): string {
  if (category === 'daily') return `d_${todayStr}`;
  if (category === 'weekly') return `w_${getIsoWeekKey(todayStr)}`;
  if (category === 'monthly') return `m_${todayStr.slice(0, 7)}`;
  return 'perm';
}

// =============================================================================
// 3. STREAK CALCULATOR (Timezone-aware, never punishes XP/level)
// =============================================================================
export function computeStreaksFromDates(datesSet: Set<string>, todayStr: string): {
  current: number;
  longest: number;
} {
  if (datesSet.size === 0) return { current: 0, longest: 0 };

  // Current streak: allow today or yesterday as anchor so users don't lose streak mid-day
  let current = 0;
  let anchor = todayStr;
  if (!datesSet.has(todayStr)) {
    const yesterday = shiftDate(todayStr, -1);
    if (datesSet.has(yesterday)) {
      anchor = yesterday;
    } else {
      anchor = '';
    }
  }
  if (anchor) {
    let cursor = anchor;
    while (datesSet.has(cursor)) {
      current++;
      cursor = shiftDate(cursor, -1);
    }
  }

  // Longest streak across all recorded dates
  const sorted = Array.from(datesSet).sort();
  let longest = 0;
  let run = 0;
  let prev = '';
  for (const d of sorted) {
    if (prev && shiftDate(prev, 1) === d) {
      run++;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prev = d;
  }

  return { current, longest };
}

// =============================================================================
// 4. ACHIEVEMENT CATALOG (Daily, Weekly, Monthly, Permanent)
// =============================================================================
export const ACHIEVEMENTS: AchievementDef[] = [
  // Daily
  {
    id: 'daily_first_step',
    category: 'daily',
    difficulty: 'easy',
    icon: 'footprints',
    titleAr: 'الخطوة الأولى',
    titleEn: 'First Step',
    descAr: 'أكمل عادة واحدة اليوم.',
    descEn: 'Complete 1 habit today.',
    target: 1,
    xpReward: 20,
    coinReward: 5,
  },
  {
    id: 'daily_discipline',
    category: 'daily',
    difficulty: 'medium',
    icon: 'check-circle',
    titleAr: 'انضباط يومي',
    titleEn: 'Daily Discipline',
    descAr: 'أكمل 3 عادات اليوم.',
    descEn: 'Complete 3 habits today.',
    target: 3,
    xpReward: 50,
    coinReward: 10,
  },
  {
    id: 'daily_perfect',
    category: 'daily',
    difficulty: 'hard',
    icon: 'crown',
    titleAr: 'يوم مثالي',
    titleEn: 'Perfect Day',
    descAr: 'أكمل جميع عاداتك المجدولة اليوم.',
    descEn: 'Complete all scheduled habits today.',
    target: 1,
    xpReward: 100,
    coinReward: 20,
    badgeId: 'perfect_day',
  },
  {
    id: 'daily_study_mode',
    category: 'daily',
    difficulty: 'easy',
    icon: 'book-open',
    titleAr: 'وضع الدراسة',
    titleEn: 'Study Mode',
    descAr: 'أكمل جلسة دراسة واحدة اليوم (5 دقائق على الأقل).',
    descEn: 'Complete 1 study session today (5+ min).',
    target: 1,
    xpReward: 20,
    coinReward: 5,
  },
  {
    id: 'daily_focus_master',
    category: 'daily',
    difficulty: 'medium',
    icon: 'timer',
    titleAr: 'سيد التركيز اليومي',
    titleEn: 'Daily Focus Master',
    descAr: 'أكمل جلستَي بومودورو اليوم.',
    descEn: 'Complete 2 Pomodoro sessions today.',
    target: 2,
    xpReward: 50,
    coinReward: 12,
  },
  {
    id: 'daily_active',
    category: 'daily',
    difficulty: 'medium',
    icon: 'dumbbell',
    titleAr: 'يوم نشط',
    titleEn: 'Active Day',
    descAr: 'أكمل تمريناً رياضياً اليوم.',
    descEn: 'Complete 1 workout session today.',
    target: 1,
    xpReward: 50,
    coinReward: 10,
  },
  {
    id: 'daily_explorer',
    category: 'daily',
    difficulty: 'easy',
    icon: 'compass',
    titleAr: 'مستكشف اليوم',
    titleEn: 'Daily Explorer',
    descAr: 'سجّل نشاطاً في قسمين مختلفين اليوم (عادات، دراسة، تمرين).',
    descEn: 'Log activity in 2 different sections today.',
    target: 2,
    xpReward: 20,
    coinReward: 6,
  },

  // Weekly
  {
    id: 'weekly_seven_day',
    category: 'weekly',
    difficulty: 'hard',
    icon: 'flame',
    titleAr: 'رحلة السبعة أيام',
    titleEn: 'Seven Day Journey',
    descAr: 'أكمل عادة واحدة على الأقل في 7 أيام هذا الأسبوع.',
    descEn: 'Complete at least 1 habit on 7 days this week.',
    target: 7,
    xpReward: 100,
    coinReward: 25,
    badgeId: 'seven_day_runner',
  },
  {
    id: 'weekly_study_champion',
    category: 'weekly',
    difficulty: 'medium',
    icon: 'graduation-cap',
    titleAr: 'بطل الدراسة الأسبوعي',
    titleEn: 'Study Champion',
    descAr: 'ادرس لمدة 3 ساعات خلال هذا الأسبوع.',
    descEn: 'Study for 180 minutes this week.',
    target: 180,
    xpReward: 50,
    coinReward: 15,
  },
  {
    id: 'weekly_workout_consistency',
    category: 'weekly',
    difficulty: 'medium',
    icon: 'dumbbell',
    titleAr: 'ثبات رياضي',
    titleEn: 'Workout Consistency',
    descAr: 'أكمل 3 تمارين رياضية هذا الأسبوع.',
    descEn: 'Complete 3 workouts this week.',
    target: 3,
    xpReward: 50,
    coinReward: 15,
  },
  {
    id: 'weekly_habit_builder',
    category: 'weekly',
    difficulty: 'medium',
    icon: 'layers',
    titleAr: 'باني العادات',
    titleEn: 'Habit Builder',
    descAr: 'أكمل 15 عادة هذا الأسبوع.',
    descEn: 'Complete 15 habits this week.',
    target: 15,
    xpReward: 50,
    coinReward: 15,
  },
  {
    id: 'weekly_focus_master',
    category: 'weekly',
    difficulty: 'hard',
    icon: 'target',
    titleAr: 'إتقان التركيز',
    titleEn: 'Focus Master',
    descAr: 'أكمل 8 جلسات بومودورو هذا الأسبوع.',
    descEn: 'Complete 8 Pomodoro sessions this week.',
    target: 8,
    xpReward: 100,
    coinReward: 25,
  },
  {
    id: 'weekly_social_competitor',
    category: 'weekly',
    difficulty: 'easy',
    icon: 'users',
    titleAr: 'منافس اجتماعي',
    titleEn: 'Social Competitor',
    descAr: 'شارك في تحدي أصدقاء نشط أو مكتمل.',
    descEn: 'Participate in an active or completed challenge.',
    target: 1,
    xpReward: 20,
    coinReward: 8,
  },

  // Monthly
  {
    id: 'monthly_discipline',
    category: 'monthly',
    difficulty: 'hard',
    icon: 'shield',
    titleAr: 'الانضباط الشهري',
    titleEn: 'Monthly Discipline',
    descAr: 'أكمل 50 عادة خلال هذا الشهر.',
    descEn: 'Complete 50 habits this month.',
    target: 50,
    xpReward: 100,
    coinReward: 30,
  },
  {
    id: 'monthly_30_days',
    category: 'monthly',
    difficulty: 'legendary',
    icon: 'calendar-check',
    titleAr: 'ثبات 25 يوماً',
    titleEn: 'Monthly Consistency',
    descAr: 'سجّل نشاطاً في 25 يوماً خلال هذا الشهر.',
    descEn: 'Stay active on 25 days this month.',
    target: 25,
    xpReward: 250,
    coinReward: 60,
    badgeId: 'monthly_iron',
  },
  {
    id: 'monthly_study_expert',
    category: 'monthly',
    difficulty: 'hard',
    icon: 'book-open',
    titleAr: 'خبير الدراسة',
    titleEn: 'Study Expert',
    descAr: 'ادرس لمدة 15 ساعة خلال هذا الشهر.',
    descEn: 'Study for 900 minutes this month.',
    target: 900,
    xpReward: 100,
    coinReward: 35,
  },
  {
    id: 'monthly_fitness_commitment',
    category: 'monthly',
    difficulty: 'hard',
    icon: 'trophy',
    titleAr: 'التزام اللياقة',
    titleEn: 'Fitness Commitment',
    descAr: 'أكمل 12 تمريناً رياضياً خلال هذا الشهر.',
    descEn: 'Complete 12 workouts this month.',
    target: 12,
    xpReward: 100,
    coinReward: 30,
  },
  {
    id: 'monthly_focus_legend',
    category: 'monthly',
    difficulty: 'legendary',
    icon: 'zap',
    titleAr: 'أسطورة التركيز',
    titleEn: 'Focus Legend',
    descAr: 'أكمل 30 جلسة بومودورو هذا الشهر.',
    descEn: 'Complete 30 Pomodoro sessions this month.',
    target: 30,
    xpReward: 250,
    coinReward: 55,
  },

  // Permanent Milestones
  {
    id: 'perm_xp_100',
    category: 'permanent',
    difficulty: 'easy',
    icon: 'zap',
    titleAr: 'أول 100 XP',
    titleEn: 'First 100 XP',
    descAr: 'اجمع 100 نقطة خبرة إجمالية.',
    descEn: 'Earn 100 total XP.',
    target: 100,
    xpReward: 20,
    coinReward: 10,
    badgeId: 'starter_spark',
  },
  {
    id: 'perm_level_10',
    category: 'permanent',
    difficulty: 'medium',
    icon: 'award',
    titleAr: 'المستوى 10',
    titleEn: 'Level 10',
    descAr: 'وصل إلى المستوى 10.',
    descEn: 'Reach Level 10.',
    target: 10,
    xpReward: 50,
    coinReward: 25,
    badgeId: 'lvl_10',
  },
  {
    id: 'perm_level_25',
    category: 'permanent',
    difficulty: 'hard',
    icon: 'award',
    titleAr: 'المستوى 25',
    titleEn: 'Level 25',
    descAr: 'وصل إلى المستوى 25.',
    descEn: 'Reach Level 25.',
    target: 25,
    xpReward: 100,
    coinReward: 50,
    badgeId: 'lvl_25',
  },
  {
    id: 'perm_level_50',
    category: 'permanent',
    difficulty: 'legendary',
    icon: 'crown',
    titleAr: 'المستوى 50',
    titleEn: 'Level 50',
    descAr: 'وصل إلى المستوى 50.',
    descEn: 'Reach Level 50.',
    target: 50,
    xpReward: 250,
    coinReward: 100,
    badgeId: 'lvl_50',
  },
  {
    id: 'perm_level_100',
    category: 'permanent',
    difficulty: 'legendary',
    icon: 'crown',
    titleAr: 'المستوى 100',
    titleEn: 'Level 100 Legend',
    descAr: 'وصل إلى أعلى مستوى في My Day.',
    descEn: 'Reach Level 100.',
    target: 100,
    xpReward: 250,
    coinReward: 250,
    badgeId: 'lvl_100',
  },
  {
    id: 'perm_first_challenge',
    category: 'permanent',
    difficulty: 'medium',
    icon: 'swords',
    titleAr: 'أول تحدي مكتمل',
    titleEn: 'First Challenge Completed',
    descAr: 'أكمل أول تحدي أصدقاء.',
    descEn: 'Complete your first Friends Challenge.',
    target: 1,
    xpReward: 50,
    coinReward: 20,
    badgeId: 'challenger',
  },
  {
    id: 'perm_first_study_room',
    category: 'permanent',
    difficulty: 'easy',
    icon: 'users',
    titleAr: 'أول غرفة دراسة',
    titleEn: 'First Study Room',
    descAr: 'أنشئ أو انضم إلى أول غرفة دراسة خاصة.',
    descEn: 'Create or join your first private Study Room.',
    target: 1,
    xpReward: 20,
    coinReward: 10,
  },
  {
    id: 'perm_100_habits',
    category: 'permanent',
    difficulty: 'hard',
    icon: 'check-circle',
    titleAr: '100 عادة مكتملة',
    titleEn: '100 Completed Habits',
    descAr: 'أكمل 100 عادة في المجموع.',
    descEn: 'Complete 100 total habits.',
    target: 100,
    xpReward: 100,
    coinReward: 40,
    badgeId: 'century_habits',
  },
  {
    id: 'perm_50_workouts',
    category: 'permanent',
    difficulty: 'legendary',
    icon: 'dumbbell',
    titleAr: '50 تمريناً مكتملًا',
    titleEn: '50 Completed Workouts',
    descAr: 'أكمل 50 جلسة تمرين رياضي.',
    descEn: 'Complete 50 workout sessions.',
    target: 50,
    xpReward: 250,
    coinReward: 80,
    badgeId: 'iron_will',
  },
  {
    id: 'perm_100_hours_study',
    category: 'permanent',
    difficulty: 'legendary',
    icon: 'graduation-cap',
    titleAr: '100 ساعة دراسة',
    titleEn: '100 Hours of Study',
    descAr: 'سجّل 100 ساعة دراسة إجمالية.',
    descEn: 'Record 100 total hours of study.',
    target: 6000,
    xpReward: 250,
    coinReward: 120,
    badgeId: 'scholar_100',
  },
  {
    id: 'perm_365_milestone',
    category: 'permanent',
    difficulty: 'legendary',
    icon: 'flame',
    titleAr: 'إنجاز 365 يوماً',
    titleEn: '365-Day Milestone',
    descAr: 'حافظ على سلسلة التزام 365 يوماً.',
    descEn: 'Reach a 365-day consistency streak.',
    target: 365,
    xpReward: 250,
    coinReward: 200,
    badgeId: 'year_legend',
  },
];

// =============================================================================
// 5. STORE CATALOG & UPLOADED COSMETIC ARTWORK
// =============================================================================
export const THEME_IMAGE_MAP: Partial<Record<ThemeId, string>> = {
  default_crimson: './assets/aistudio/Crimson_Theme_fe7e2b63.png',
  midnight_obsidian: './assets/aistudio/Midnight_Theme_5ed94487.png',
  deep_graphite: './assets/aistudio/Dark_Theme_ae1d1d28.png',
  minimal_slate: './assets/aistudio/Minimalist_Theme_08983a0f.png',
  aurora_night: './assets/aistudio/Seasonal_Theme_fbd44dc5.png',
  ember_dusk: './assets/aistudio/Premium_Theme_900ec767.png',
  dashboard_cyber: './assets/aistudio/Dashboard_Background_386eb037.png',
  animated_crimson: './assets/aistudio/Animated_Background_43bde88d.png',
  profile_crimson: './assets/aistudio/Profile_Background_7034b7b9.png',
  rare_cavern: './assets/aistudio/Rare_Background_b1313bfc.png',
};

export const AVATAR_IMAGE_MAP: Partial<Record<AvatarId, string>> = {
  crimson: './assets/aistudio/Crimson_Avatar_adbae49d.png',
  elite: './assets/aistudio/Elite_Avatar_1098fdbd.png',
  shadow: './assets/aistudio/Shadow_Avatar_93c61167.png',
  rare: './assets/aistudio/Rare_Avatar_fb0ef44d.png',
  master: './assets/aistudio/Master_Avatar_7fdf26df.png',
  legendary: './assets/aistudio/Legendary_Avatar_174cd0cd.png',
};

export const FRAME_IMAGE_MAP: Partial<Record<FrameId, string>> = {
  crimson: './assets/aistudio/Crimson_Frame_6a6665fa.png',
  elite: './assets/aistudio/Elite_Frame_1c7680f1.png',
  shadow: './assets/aistudio/Shadow_Frame_77672942.png',
  master: './assets/aistudio/Master_Frame_421850fb.png',
  legendary: './assets/aistudio/Legendary_Frame_d2f02cb7.png',
};

export const ACHIEVEMENT_UNLOCK_EFFECT_URL =
  './assets/aistudio/Achievement_Unlock_Animation_Effect_bd4e9701.png';
export const LEVEL_UP_EFFECT_URL =
  './assets/aistudio/Level_Up_Animation_Effect_64213382.png';
export const HABIT_COMPLETE_EFFECT_URL =
  './assets/aistudio/Habit_Completion_Animation_Effect_b0294eba.png';

export const STORE_ITEMS: StoreItemDef[] = [
  // Themes & Backgrounds
  {
    id: 'theme_default_crimson',
    category: 'themes',
    price: 0,
    consumable: false,
    defaultOwned: true,
    themeId: 'default_crimson',
    accentHex: '#dc2626',
    imageUrl: './assets/aistudio/Crimson_Theme_fe7e2b63.png',
    nameAr: 'My Day القرمزي الكلاسيكي',
    nameEn: 'My Day Classic Crimson',
    descAr: 'الهوية الأصلية السوداء والقرمزية.',
    descEn: 'Original obsidian and crimson identity.',
  },
  {
    id: 'theme_midnight_obsidian',
    category: 'themes',
    price: 80,
    consumable: false,
    themeId: 'midnight_obsidian',
    accentHex: '#0f172a',
    imageUrl: './assets/aistudio/Midnight_Theme_5ed94487.png',
    nameAr: 'ثيم منتصف الليل',
    nameEn: 'Midnight Theme',
    descAr: 'ألواح زجاجية داكنة مع وهج قرمزي خافت لتركيز ليلي مريح.',
    descEn: 'Layered obsidian glass panels with subtle crimson rim glow.',
  },
  {
    id: 'theme_deep_graphite',
    category: 'themes',
    price: 100,
    consumable: false,
    themeId: 'deep_graphite',
    accentHex: '#27272a',
    imageUrl: './assets/aistudio/Dark_Theme_ae1d1d28.png',
    nameAr: 'الثيم الداكن الهندسي',
    nameEn: 'Dark Theme',
    descAr: 'تصميم داكن هندسي بأقل قدر من التشتيت.',
    descEn: 'Matte geometric dark theme with subtle crimson rims.',
  },
  {
    id: 'theme_minimal_slate',
    category: 'themes',
    price: 110,
    consumable: false,
    themeId: 'minimal_slate',
    accentHex: '#e4e4e7',
    imageUrl: './assets/aistudio/Minimalist_Theme_08983a0f.png',
    nameAr: 'الثيم البسيط',
    nameEn: 'Minimalist Theme',
    descAr: 'تباين نظيف بين الأسود والأبيض مع خط قرمزي دقيق.',
    descEn: 'Crisp minimalist layers with a razor-thin crimson accent.',
  },
  {
    id: 'theme_royal_velvet',
    category: 'themes',
    price: 140,
    consumable: false,
    themeId: 'royal_velvet',
    accentHex: '#581c87',
    nameAr: 'مخمل ملكي',
    nameEn: 'Royal Velvet',
    descAr: 'تدرج بنفسجي داكن فاخر مع تباين مريح للعين.',
    descEn: 'Refined deep violet-black ambiance.',
  },
  {
    id: 'theme_aurora_night',
    category: 'themes',
    price: 160,
    consumable: false,
    themeId: 'aurora_night',
    accentHex: '#064e3b',
    imageUrl: './assets/aistudio/Seasonal_Theme_fbd44dc5.png',
    nameAr: 'الثيم الموسمي الجليدي',
    nameEn: 'Seasonal Theme',
    descAr: 'ألواح جليدية متجمدة مع بلورات قرمزية موسمية.',
    descEn: 'Frosted obsidian glass frames with seasonal crimson crystals.',
  },
  {
    id: 'theme_ember_dusk',
    category: 'themes',
    price: 180,
    consumable: false,
    themeId: 'ember_dusk',
    accentHex: '#7f1d1d',
    imageUrl: './assets/aistudio/Premium_Theme_900ec767.png',
    nameAr: 'الثيم الفاخر',
    nameEn: 'Premium Theme',
    descAr: 'درع سداسي معدني داكن بحواف قرمزية عالية الفخامة.',
    descEn: 'Elevated metallic obsidian emblem with crimson illumination.',
  },
  {
    id: 'theme_dashboard_cyber',
    category: 'themes',
    price: 150,
    consumable: false,
    themeId: 'dashboard_cyber',
    accentHex: '#b91c1c',
    imageUrl: './assets/aistudio/Dashboard_Background_386eb037.png',
    nameAr: 'خلفية لوحة التحكم الهندسية',
    nameEn: 'Dashboard Background',
    descAr: 'خلفية هندسية داكنة بمسارات ليزر قرمزية متقاطعة.',
    descEn: 'Layered dark metallic panels with diagonal crimson beams.',
  },
  {
    id: 'theme_animated_crimson',
    category: 'themes',
    price: 220,
    consumable: false,
    themeId: 'animated_crimson',
    accentHex: '#ef4444',
    imageUrl: './assets/aistudio/Animated_Background_43bde88d.png',
    nameAr: 'الخلفية المتحركة القرمزية',
    nameEn: 'Animated Background',
    descAr: 'موجات طاقة قرمزية متوهجة بحركة هادئة ومستمرة.',
    descEn: 'Glowing crimson energy waves with subtle ambient motion.',
  },
  {
    id: 'theme_profile_crimson',
    category: 'themes',
    price: 140,
    consumable: false,
    themeId: 'profile_crimson',
    accentHex: '#991b1b',
    imageUrl: './assets/aistudio/Profile_Background_7034b7b9.png',
    nameAr: 'خلفية الملف الشخصي الدخانية',
    nameEn: 'Profile Background',
    descAr: 'إضاءة قرمزية علوية مع ضباب وجزيئات متوهجة.',
    descEn: 'Smoky obsidian backdrop with a glowing crimson spotlight.',
  },
  {
    id: 'theme_rare_cavern',
    category: 'themes',
    price: 260,
    consumable: false,
    themeId: 'rare_cavern',
    accentHex: '#dc2626',
    imageUrl: './assets/aistudio/Rare_Background_b1313bfc.png',
    nameAr: 'خلفية كهف الكريستال النادرة',
    nameEn: 'Rare Background',
    descAr: 'كهف بركاني نادر مليء ببلورات قرمزية متوهجة.',
    descEn: 'Rare obsidian cavern illuminated by glowing red crystals.',
  },

  // Accents
  {
    id: 'accent_crimson',
    category: 'accents',
    price: 0,
    consumable: false,
    defaultOwned: true,
    accentId: 'crimson',
    accentHex: '#dc2626',
    imageUrl: './assets/aistudio/Crimson_Color_e39847ee.png',
    nameAr: 'قرمزي (افتراضي)',
    nameEn: 'Crimson (Default)',
    descAr: 'اللون الأساسي لـ My Day.',
    descEn: 'Default My Day crimson accent.',
  },
  {
    id: 'accent_rose',
    category: 'accents',
    price: 45,
    consumable: false,
    accentId: 'rose',
    accentHex: '#e11d48',
    imageUrl: './assets/aistudio/Rose_Color_b3be4650.png',
    nameAr: 'وردي قاني',
    nameEn: 'Rose Color',
    descAr: 'تباين وردي حديث وحيوي.',
    descEn: 'Modern, energetic rose accent.',
  },
  {
    id: 'accent_purple',
    category: 'accents',
    price: 55,
    consumable: false,
    accentId: 'purple',
    accentHex: '#9333ea',
    imageUrl: './assets/aistudio/Purple_Color_8d3b927c.png',
    nameAr: 'بنفسجي',
    nameEn: 'Purple Color',
    descAr: 'لون بنفسجي متوازن للواجهة والأزرار.',
    descEn: 'Balanced royal purple accent.',
  },
  {
    id: 'accent_blue',
    category: 'accents',
    price: 55,
    consumable: false,
    accentId: 'blue',
    accentHex: '#2563eb',
    imageUrl: './assets/aistudio/Blue_Color_5a1d709a.png',
    nameAr: 'أزرق فولاذي',
    nameEn: 'Blue Color',
    descAr: 'لون تركيز هادئ وواضح.',
    descEn: 'Calm high-clarity sapphire blue accent.',
  },
  {
    id: 'accent_emerald',
    category: 'accents',
    price: 55,
    consumable: false,
    accentId: 'emerald',
    accentHex: '#059669',
    imageUrl: './assets/aistudio/Emerald_Color_5761f819.png',
    nameAr: 'زمردي',
    nameEn: 'Emerald Color',
    descAr: 'إحساس متجدد ومستقر للتقدم.',
    descEn: 'Fresh, disciplined emerald accent.',
  },
  {
    id: 'accent_silver',
    category: 'accents',
    price: 65,
    consumable: false,
    accentId: 'silver',
    accentHex: '#94a3b8',
    imageUrl: './assets/aistudio/Silver_Color_d9fc19b4.png',
    nameAr: 'فضي معدني',
    nameEn: 'Silver Color',
    descAr: 'بساطة أحادية اللون عالية الدقة.',
    descEn: 'Minimalist monochrome diamond silver accent.',
  },

  // Sounds
  {
    id: 'sound_classic',
    category: 'sounds',
    price: 0,
    consumable: false,
    defaultOwned: true,
    soundId: 'classic',
    nameAr: 'النغمة الكلاسيكية',
    nameEn: 'Classic Chime',
    descAr: 'صوت التنبيه الافتراضي الهادئ.',
    descEn: 'Default clean harmonic chime.',
  },
  {
    id: 'sound_soft_bell',
    category: 'sounds',
    price: 35,
    consumable: false,
    soundId: 'soft_bell',
    imageUrl: './assets/aistudio/Soft_Bell_5eadd71a.png',
    nameAr: 'جرس ناعم',
    nameEn: 'Soft Bell',
    descAr: 'رنين دافئ وهادئ مثالي لبداية ونهاية الدراسة.',
    descEn: 'Warm, gentle bell ideal for focus sessions.',
  },
  {
    id: 'sound_digital_chime',
    category: 'sounds',
    price: 35,
    consumable: false,
    soundId: 'digital_chime',
    imageUrl: './assets/aistudio/Digital_Notification_752431e9.png',
    nameAr: 'تنبيه رقمي',
    nameEn: 'Digital Notification',
    descAr: 'نقرة رقمية واضحة وسريعة.',
    descEn: 'Crisp dual-tone digital pulse.',
  },
  {
    id: 'sound_minimal_click',
    category: 'sounds',
    price: 30,
    consumable: false,
    soundId: 'minimal_click',
    imageUrl: './assets/aistudio/Minimal_Click_19b07820.png',
    nameAr: 'نقرة بسيطة',
    nameEn: 'Minimal Click',
    descAr: 'صوت خافت وغير مزعج للأماكن الهادئة.',
    descEn: 'Subtle tactile tone for quiet environments.',
  },
  {
    id: 'sound_deep_focus',
    category: 'sounds',
    price: 50,
    consumable: false,
    soundId: 'deep_focus',
    imageUrl: './assets/aistudio/Deep_Focus_304dd49f.png',
    nameAr: 'تركيز عميق',
    nameEn: 'Deep Focus',
    descAr: 'نغمة رنانة منخفضة تساعد على الهدوء الذهني.',
    descEn: 'Low resonant chord crafted for deep work.',
  },
  {
    id: 'sound_study_complete',
    category: 'sounds',
    price: 45,
    consumable: false,
    soundId: 'study_complete',
    imageUrl: './assets/aistudio/Study_Completed_Sound_bcb141f8.png',
    nameAr: 'نغمة إتمام الدراسة',
    nameEn: 'Study Completed Sound',
    descAr: 'لحن إنجاز دافئ عند إنهاء جلسة الدراسة بنجاح.',
    descEn: 'Rewarding chime when a study session wraps up.',
  },
  {
    id: 'sound_break_complete',
    category: 'sounds',
    price: 45,
    consumable: false,
    soundId: 'break_complete',
    imageUrl: './assets/aistudio/Break_Completed_Sound_04c92eff.png',
    nameAr: 'نغمة انتهاء الاستراحة',
    nameEn: 'Break Completed Sound',
    descAr: 'نغمة واضحة ومميزة للعودة إلى التركيز بعد الاستراحة.',
    descEn: 'Crisp transition cue signaling the end of a break.',
  },
  {
    id: 'sound_level_up',
    category: 'sounds',
    price: 70,
    consumable: false,
    soundId: 'level_up',
    imageUrl: './assets/aistudio/Level_Up_Sound_cafa8054.png',
    nameAr: 'نغمة رفع المستوى',
    nameEn: 'Level Up Sound',
    descAr: 'تدرج صوتي صاعد وحماسي عند الترقية لمستوى جديد.',
    descEn: 'Rising high-energy fanfare for level promotions.',
  },
  {
    id: 'sound_victory_fanfare',
    category: 'sounds',
    price: 60,
    consumable: false,
    soundId: 'victory_fanfare',
    imageUrl: './assets/aistudio/Achievement_Sound_ceec4e41.png',
    nameAr: 'نغمة الإنجاز',
    nameEn: 'Achievement Sound',
    descAr: 'تتابع نغمات احتفالي للإنجازات ورفع المستوى.',
    descEn: 'Uplifting arpeggio for milestones & level-ups.',
  },
  {
    id: 'sound_zen_bowl',
    category: 'sounds',
    price: 65,
    consumable: false,
    soundId: 'zen_bowl',
    nameAr: 'وعاء التأمل',
    nameEn: 'Zen Bowl',
    descAr: 'صدى طويل ومريح عند انتهاء مؤقت البومودورو.',
    descEn: 'Sustained serene harmonic decay.',
  },

  // Avatars
  {
    id: 'avatar_monogram',
    category: 'avatars',
    price: 0,
    consumable: false,
    defaultOwned: true,
    avatarId: 'monogram',
    nameAr: 'حرف الاسم',
    nameEn: 'Initial Monogram',
    descAr: 'الشعار الشخصي الافتراضي (يعرض صورتك المرفوعة).',
    descEn: 'Default monogram avatar (displays your uploaded photo).',
  },
  {
    id: 'avatar_crimson',
    category: 'avatars',
    price: 95,
    consumable: false,
    avatarId: 'crimson',
    imageUrl: './assets/aistudio/Crimson_Avatar_adbae49d.png',
    nameAr: 'الأفاتار القرمزي',
    nameEn: 'Crimson Avatar',
    descAr: 'خوذة مدرّعة قرمزية بواجهة متوهجة باللون الأحمر.',
    descEn: 'Armored obsidian cyber helmet with glowing crimson visor.',
  },
  {
    id: 'avatar_elite',
    category: 'avatars',
    price: 130,
    consumable: false,
    avatarId: 'elite',
    imageUrl: './assets/aistudio/Elite_Avatar_1098fdbd.png',
    nameAr: 'أفاتار النخبة',
    nameEn: 'Elite Avatar',
    descAr: 'درع وخوذة النخبة باللونين الأسود والفضي مع لمسة قرمزية.',
    descEn: 'Sleek black and silver elite armor with crimson accents.',
  },
  {
    id: 'avatar_shadow',
    category: 'avatars',
    price: 145,
    consumable: false,
    avatarId: 'shadow',
    imageUrl: './assets/aistudio/Shadow_Avatar_93c61167.png',
    nameAr: 'أفاتار الظل',
    nameEn: 'Shadow Avatar',
    descAr: 'شخصية مقنّعة غامضة محاطة بدخان الظل الأسود.',
    descEn: 'Hooded shadow guardian shrouded in drifting dark mist.',
  },
  {
    id: 'avatar_rare',
    category: 'avatars',
    price: 185,
    consumable: false,
    avatarId: 'rare',
    imageUrl: './assets/aistudio/Rare_Avatar_fb0ef44d.png',
    nameAr: 'الأفاتار النادر (الثعلب القرمزي)',
    nameEn: 'Rare Avatar',
    descAr: 'ثعلب بلوري قرمزي نادر بأعين بيضاء متوهجة.',
    descEn: 'Faceted crimson crystal fox with luminous eyes.',
  },
  {
    id: 'avatar_master',
    category: 'avatars',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 25,
    avatarId: 'master',
    imageUrl: './assets/aistudio/Master_Avatar_7fdf26df.png',
    nameAr: 'أفاتار الأستاذ الحصري',
    nameEn: 'Master Avatar',
    descAr: 'يُفتح مجاناً عند بلوغ المستوى 25.',
    descEn: 'Unlocks free at Level 25.',
  },
  {
    id: 'avatar_legendary',
    category: 'avatars',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 50,
    avatarId: 'legendary',
    imageUrl: './assets/aistudio/Legendary_Avatar_174cd0cd.png',
    nameAr: 'الأفاتار الأسطوري الحصري',
    nameEn: 'Legendary Avatar',
    descAr: 'يُفتح مجاناً عند بلوغ المستوى 50.',
    descEn: 'Unlocks free at Level 50.',
  },
  {
    id: 'avatar_flame',
    category: 'avatars',
    price: 40,
    consumable: false,
    avatarId: 'flame',
    nameAr: 'شعلة الالتزام',
    nameEn: 'Streak Flame',
    descAr: 'أيقونة الشعلة للمواظبين يومياً.',
    descEn: 'Emblem for consistent streak keepers.',
  },
  {
    id: 'avatar_mountain',
    category: 'avatars',
    price: 45,
    consumable: false,
    avatarId: 'mountain',
    nameAr: 'القمة',
    nameEn: 'Summit Peak',
    descAr: 'رمز الطموح والتقدم المستمر.',
    descEn: 'Symbol of discipline and upward climb.',
  },
  {
    id: 'avatar_compass',
    category: 'avatars',
    price: 45,
    consumable: false,
    avatarId: 'compass',
    nameAr: 'البوصلة',
    nameEn: 'Compass',
    descAr: 'للواضحين في أهدافهم ومسارهم.',
    descEn: 'For focused direction and clarity.',
  },
  {
    id: 'avatar_owl',
    category: 'avatars',
    price: 60,
    consumable: false,
    avatarId: 'owl',
    nameAr: 'حارس الليل',
    nameEn: 'Night Scholar',
    descAr: 'أيقونة دارسي الليل وأهل التركيز.',
    descEn: 'Dedicated badge for late-night studiers.',
  },
  {
    id: 'avatar_shield',
    category: 'avatars',
    price: 70,
    consumable: false,
    avatarId: 'shield',
    nameAr: 'درع الإرادة',
    nameEn: 'Iron Shield',
    descAr: 'رمز الثبات في أصعب الأيام.',
    descEn: 'Steadfast emblem of resilience.',
  },

  // Profile Frames
  {
    id: 'frame_none',
    category: 'frames',
    price: 0,
    consumable: false,
    defaultOwned: true,
    frameId: 'none',
    nameAr: 'بدون إطار',
    nameEn: 'No Frame',
    descAr: 'مظهر نظيف بسيط.',
    descEn: 'Clean borderless avatar.',
  },
  {
    id: 'frame_crimson',
    category: 'frames',
    price: 60,
    consumable: false,
    frameId: 'crimson',
    accentHex: '#dc2626',
    imageUrl: './assets/aistudio/Crimson_Frame_6a6665fa.png',
    nameAr: 'إطار قرمزي',
    nameEn: 'Crimson Frame',
    descAr: 'حلقة قرمزية حادة تعكس هوية My Day.',
    descEn: 'Ornate obsidian & crimson diamond avatar ring.',
  },
  {
    id: 'frame_shadow',
    category: 'frames',
    price: 85,
    consumable: false,
    frameId: 'shadow',
    accentHex: '#64748b',
    imageUrl: './assets/aistudio/Shadow_Frame_77672942.png',
    nameAr: 'إطار الظل',
    nameEn: 'Shadow Frame',
    descAr: 'حلقة فولاذية داكنة يلتف حولها دخان الظل.',
    descEn: 'Dark steel ring wrapped in drifting shadow smoke.',
  },
  {
    id: 'frame_elite',
    category: 'frames',
    price: 120,
    consumable: false,
    frameId: 'elite',
    accentHex: '#2563eb',
    imageUrl: './assets/aistudio/Elite_Frame_1c7680f1.png',
    nameAr: 'إطار النخبة',
    nameEn: 'Elite Frame',
    descAr: 'حلقة معدنية مصقولة مع تفاصيل قرمزية حادة.',
    descEn: 'Brushed steel & crimson elite avatar ring.',
  },

  // Double XP Boosts (Consumable)
  {
    id: 'boost_xp_30m',
    category: 'boosts_xp',
    price: 30,
    consumable: true,
    boostType: 'double_xp',
    boostMinutes: 30,
    imageUrl: './assets/aistudio/Double_XP_30_Minutes_a35a35de.png',
    nameAr: 'مضاعفة XP (30 دقيقة)',
    nameEn: 'Double XP (30 min)',
    descAr: 'يضاعف نقاط XP المؤهلة لمدة 30 دقيقة.',
    descEn: 'Doubles eligible XP rewards for 30 minutes.',
  },
  {
    id: 'boost_xp_60m',
    category: 'boosts_xp',
    price: 55,
    consumable: true,
    boostType: 'double_xp',
    boostMinutes: 60,
    imageUrl: './assets/aistudio/Double_XP_1_Hour_56a3e74d.png',
    nameAr: 'مضاعفة XP (ساعة واحدة)',
    nameEn: 'Double XP (1 hour)',
    descAr: 'يضاعف نقاط XP المؤهلة لمدة ساعة كاملة.',
    descEn: 'Doubles eligible XP rewards for 1 hour.',
  },
  {
    id: 'boost_xp_24h',
    category: 'boosts_xp',
    price: 180,
    consumable: true,
    boostType: 'double_xp',
    boostMinutes: 1440,
    imageUrl: './assets/aistudio/Double_XP_24_Hours_07047489.png',
    nameAr: 'مضاعفة XP (24 ساعة)',
    nameEn: 'Double XP (24 hours)',
    descAr: 'يضاعف نقاط XP المؤهلة ليوم كامل.',
    descEn: 'Doubles eligible XP rewards for 24 hours.',
  },

  // Double Coins Boosts (Consumable)
  {
    id: 'boost_coins_30m',
    category: 'boosts_coins',
    price: 35,
    consumable: true,
    boostType: 'double_coins',
    boostMinutes: 30,
    imageUrl: './assets/aistudio/Double_Coins_30_Minutes_e295b2e3.png',
    nameAr: 'مضاعفة العملات (30 دقيقة)',
    nameEn: 'Double Coins (30 min)',
    descAr: 'يضاعف العملات المكتسبة لمدة 30 دقيقة.',
    descEn: 'Doubles eligible Coin rewards for 30 minutes.',
  },
  {
    id: 'boost_coins_60m',
    category: 'boosts_coins',
    price: 60,
    consumable: true,
    boostType: 'double_coins',
    boostMinutes: 60,
    imageUrl: './assets/aistudio/Double_Coins_1_Hour_d88b4b70.png',
    nameAr: 'مضاعفة العملات (ساعة واحدة)',
    nameEn: 'Double Coins (1 hour)',
    descAr: 'يضاعف العملات المكتسبة لمدة ساعة كاملة.',
    descEn: 'Doubles eligible Coin rewards for 1 hour.',
  },
  {
    id: 'boost_coins_24h',
    category: 'boosts_coins',
    price: 200,
    consumable: true,
    boostType: 'double_coins',
    boostMinutes: 1440,
    imageUrl: './assets/aistudio/Double_Coins_24_Hours_b5fc95d0.png',
    nameAr: 'مضاعفة العملات (24 ساعة)',
    nameEn: 'Double Coins (24 hours)',
    descAr: 'يضاعف العملات المكتسبة ليوم كامل.',
    descEn: 'Doubles eligible Coin rewards for 24 hours.',
  },

  // Exclusive Milestone & Visual Effect Items
  {
    id: 'avatar_crown',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredAchievementId: 'perm_first_challenge',
    avatarId: 'crown',
    imageUrl: './assets/aistudio/Challenge_Winner_Item_a85cc95f.png',
    nameAr: 'كأس بطل التحديات',
    nameEn: 'Challenge Winner Item',
    descAr: 'يُفتح عند إكمال أول تحدي أصدقاء.',
    descEn: 'Unlocks after completing your first challenge.',
  },
  {
    id: 'exclusive_crimson_name_effect',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 15,
    imageUrl: './assets/aistudio/Crimson_Name_Effect_1e17fdc0.png',
    nameAr: 'تأثير الاسم القرمزي',
    nameEn: 'Crimson Name Effect',
    descAr: 'تأثير برق قرمزي فاخر للاسم يُفتح مجاناً عند المستوى 15.',
    descEn: 'Electric crimson nameplate effect unlocked free at Level 15.',
  },
  {
    id: 'exclusive_glowing_name_effect',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 8,
    imageUrl: './assets/aistudio/Glowing_Name_Effect_2e147396.png',
    nameAr: 'تأثير الاسم المتوهج',
    nameEn: 'Glowing Name Effect',
    descAr: 'إطار زجاجي متوهج للاسم يُفتح مجاناً عند المستوى 8.',
    descEn: 'Sleek illuminated crimson nameplate unlocked at Level 8.',
  },
  {
    id: 'exclusive_purple_name_effect',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 20,
    imageUrl: './assets/aistudio/Purple_Name_Effect_98bf40df.png',
    nameAr: 'تأثير الاسم البنفسجي',
    nameEn: 'Purple Name Effect',
    descAr: 'هالة طاقة بنفسجية متموجة حول الاسم. المستوى 20.',
    descEn: 'Violet energy aura nameplate unlocked at Level 20.',
  },
  {
    id: 'exclusive_legendary_name_effect',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 45,
    imageUrl: './assets/aistudio/Legendary_Name_Effect_d6afcc98.png',
    nameAr: 'تأثير الاسم الأسطوري',
    nameEn: 'Legendary Name Effect',
    descAr: 'إطار مجنّح ببرق قرمزي وبلورات نادرة. المستوى 45.',
    descEn: 'Winged lightning & crystal nameplate unlocked at Level 45.',
  },
  {
    id: 'exclusive_habit_effect',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 3,
    imageUrl: './assets/aistudio/Habit_Completion_Animation_Effect_b0294eba.png',
    nameAr: 'تأثير إتمام العادات',
    nameEn: 'Habit Completion Animation Effect',
    descAr: 'علامة إنجاز كريستالية قرمزية تظهر عند كسب XP. المستوى 3.',
    descEn: 'Radiant crystal checkmark burst shown on XP gains. Level 3.',
  },
  {
    id: 'exclusive_achievement_effect',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 5,
    imageUrl: './assets/aistudio/Achievement_Unlock_Animation_Effect_bd4e9701.png',
    nameAr: 'تأثير فتح الإنجازات',
    nameEn: 'Achievement Unlock Animation Effect',
    descAr: 'انفجار كريستالي قرمزي يظهر عند فتح الإنجازات. يُفتح عند المستوى 5.',
    descEn: 'Radiant crimson crystal burst on achievement unlocks. Level 5.',
  },
  {
    id: 'exclusive_level_up_effect',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 10,
    imageUrl: './assets/aistudio/Level_Up_Animation_Effect_64213382.png',
    nameAr: 'تأثير رفع المستوى',
    nameEn: 'Level Up Animation Effect',
    descAr: 'منصة برق قرمزية صاعدة تظهر عند رفع مستواك. المستوى 10.',
    descEn: 'Rising crimson chevron burst shown on level-ups. Level 10.',
  },
  {
    id: 'exclusive_level_unlock',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 12,
    imageUrl: './assets/aistudio/Level_Unlock_Item_8cfc68d4.png',
    nameAr: 'مفتاح فتح المستويات',
    nameEn: 'Level Unlock Item',
    descAr: 'مفتاح بلوري قرمزي حصري يُفتح عند بلوغ المستوى 12.',
    descEn: 'Obsidian & crimson crystal key unlocked at Level 12.',
  },
  {
    id: 'exclusive_rare_achievement',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredAchievementId: 'monthly_discipline',
    imageUrl: './assets/aistudio/Rare_Achievement_Item_4ec00af8.png',
    nameAr: 'وسام الإنجاز النادر',
    nameEn: 'Rare Achievement Item',
    descAr: 'يُفتح بعد تحقيق إنجاز الانضباط الشهري.',
    descEn: 'Unlocks after earning the Monthly Discipline achievement.',
  },
  {
    id: 'exclusive_seasonal_crown',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 30,
    imageUrl: './assets/aistudio/Seasonal_Exclusive_Item_cdf22d00.png',
    nameAr: 'تاج الموسم الحصري',
    nameEn: 'Seasonal Exclusive Item',
    descAr: 'تاج حديدي فاخر مرصّع بالياقوت القرمزي. يُفتح عند المستوى 30.',
    descEn: 'Obsidian & ruby seasonal crown unlocked at Level 30.',
  },
  {
    id: 'frame_master',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 25,
    frameId: 'master',
    accentHex: '#d97706',
    imageUrl: './assets/aistudio/Master_Frame_421850fb.png',
    nameAr: 'إطار الأستاذ الحصري',
    nameEn: 'Master Frame (Exclusive)',
    descAr: 'يُفتح مجاناً عند بلوغ المستوى 25.',
    descEn: 'Unlocks free at Level 25.',
  },
  {
    id: 'frame_legendary',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 50,
    frameId: 'legendary',
    accentHex: '#eab308',
    imageUrl: './assets/aistudio/Legendary_Frame_d2f02cb7.png',
    nameAr: 'الإطار الأسطوري الحصري',
    nameEn: 'Legendary Frame (Exclusive)',
    descAr: 'يُفتح مجاناً عند بلوغ المستوى 50.',
    descEn: 'Unlocks free at Level 50.',
  },
  {
    id: 'avatar_star',
    category: 'exclusive',
    price: 0,
    consumable: false,
    exclusive: true,
    requiredLevel: 10,
    avatarId: 'star',
    nameAr: 'نجمة الانضباط',
    nameEn: 'Discipline Star',
    descAr: 'يُفتح مجاناً عند بلوغ المستوى 10.',
    descEn: 'Unlocks free at Level 10.',
  },
];

export function getStoreItem(id: string): StoreItemDef | undefined {
  return STORE_ITEMS.find((i) => i.id === id);
}

export function getThemeMeta(themeId: ThemeId): { bg: string; overlay: string; surface: string } {
  switch (themeId) {
    case 'midnight_obsidian':
      return {
        bg: '#0d1220',
        overlay: 'radial-gradient(ellipse at 50% 0%, rgba(30,58,138,0.22), rgba(13,18,32,0.88) 70%)',
        surface: 'rgba(18, 25, 43, 0.86)',
      };
    case 'deep_graphite':
      return {
        bg: '#121214',
        overlay: 'radial-gradient(ellipse at 50% 0%, rgba(63,63,70,0.22), rgba(18,18,20,0.9) 70%)',
        surface: 'rgba(24, 24, 27, 0.88)',
      };
    case 'minimal_slate':
      return {
        bg: '#141417',
        overlay: 'radial-gradient(ellipse at 50% 0%, rgba(228,228,231,0.12), rgba(20,20,23,0.9) 72%)',
        surface: 'rgba(24, 24, 29, 0.88)',
      };
    case 'royal_velvet':
      return {
        bg: '#14101d',
        overlay: 'radial-gradient(ellipse at 50% 0%, rgba(107,33,168,0.22), rgba(20,16,29,0.88) 70%)',
        surface: 'rgba(27, 20, 40, 0.86)',
      };
    case 'aurora_night':
      return {
        bg: '#0c1614',
        overlay: 'radial-gradient(ellipse at 50% 0%, rgba(6,95,70,0.22), rgba(12,22,20,0.88) 70%)',
        surface: 'rgba(16, 30, 27, 0.86)',
      };
    case 'ember_dusk':
      return {
        bg: '#181012',
        overlay: 'radial-gradient(ellipse at 50% 0%, rgba(153,27,27,0.26), rgba(24,16,18,0.88) 70%)',
        surface: 'rgba(32, 20, 23, 0.86)',
      };
    case 'dashboard_cyber':
      return {
        bg: '#111216',
        overlay: 'radial-gradient(ellipse at 50% 0%, rgba(185,28,28,0.2), rgba(17,18,22,0.86) 72%)',
        surface: 'rgba(22, 23, 29, 0.86)',
      };
    case 'animated_crimson':
      return {
        bg: '#120d10',
        overlay: 'radial-gradient(ellipse at 50% 25%, rgba(220,38,38,0.22), rgba(18,13,16,0.84) 74%)',
        surface: 'rgba(26, 18, 22, 0.84)',
      };
    case 'profile_crimson':
      return {
        bg: '#140c0f',
        overlay: 'radial-gradient(ellipse at 50% 0%, rgba(185,28,28,0.24), rgba(18,10,13,0.86) 74%)',
        surface: 'rgba(24, 15, 18, 0.86)',
      };
    case 'rare_cavern':
      return {
        bg: '#120b0d',
        overlay: 'radial-gradient(ellipse at 50% 60%, rgba(220,38,38,0.2), rgba(18,11,13,0.88) 75%)',
        surface: 'rgba(26, 15, 18, 0.84)',
      };
    default:
      return {
        bg: '#141418',
        overlay: 'radial-gradient(ellipse at center, rgba(20,20,24,0.34), rgba(20,20,24,0.82) 85%)',
        surface: 'rgba(24, 24, 31, 0.84)',
      };
  }
}

export function getAccentHex(accentId: AccentId): { main: string; hover: string; soft: string } {
  switch (accentId) {
    case 'rose':
      return { main: '#e11d48', hover: '#be123c', soft: 'rgba(225,29,72,0.16)' };
    case 'purple':
      return { main: '#9333ea', hover: '#7e22ce', soft: 'rgba(147,51,234,0.16)' };
    case 'blue':
      return { main: '#2563eb', hover: '#1d4ed8', soft: 'rgba(37,99,235,0.16)' };
    case 'emerald':
      return { main: '#059669', hover: '#047857', soft: 'rgba(5,150,105,0.16)' };
    case 'silver':
      return { main: '#64748b', hover: '#475569', soft: 'rgba(100,116,139,0.2)' };
    default:
      return { main: '#dc2626', hover: '#b91c1c', soft: 'rgba(220,38,38,0.16)' };
  }
}

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
}

export function cleanDisplayUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, 24);
}

export function isValidUsername(raw: string): boolean {
  return /^[a-z0-9_]{3,24}$/.test(raw);
}

/** Generate a default unique-candidate handle like `user482913` (matches ^[a-z0-9_]{3,24}$). */
export function generateDefaultUsername(digits = 6): string {
  const safeDigits = Math.max(4, Math.min(12, Math.floor(digits)));
  const min = 10 ** (safeDigits - 1);
  const span = 9 * min;
  let num: number;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    num = min + (buf[0] % span);
  } else {
    num = min + Math.floor(Math.random() * span);
  }
  return `user${num}`;
}

export function validateUsernameInput(raw: string, lang: 'ar' | 'en'): {
  ok: boolean;
  displayUsername: string;
  normalized: string;
  error?: string;
} {
  const stripped = raw.trim().replace(/^@+/, '');
  if (!stripped) {
    return {
      ok: false,
      displayUsername: '',
      normalized: '',
      error: lang === 'en' ? 'Enter a username.' : 'أدخل اسم مستخدم.',
    };
  }
  if (!/^[a-zA-Z0-9_]+$/.test(stripped)) {
    return {
      ok: false,
      displayUsername: stripped,
      normalized: normalizeUsername(stripped),
      error:
        lang === 'en'
          ? 'Username can only contain English letters (A-Z, a-z), numbers (0-9), and underscore (_).'
          : 'يسمح فقط بالأحرف الإنجليزية والأرقام والشرطة السفلية (_) في اسم المستخدم.',
    };
  }
  if (stripped.length < 3 || stripped.length > 24) {
    return {
      ok: false,
      displayUsername: stripped,
      normalized: stripped.toLowerCase(),
      error:
        lang === 'en'
          ? 'Username must be between 3 and 24 characters.'
          : 'يجب أن يكون اسم المستخدم بين 3 و24 حرفاً.',
    };
  }
  return { ok: true, displayUsername: stripped, normalized: stripped.toLowerCase() };
}

export function looksLikeEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

export function sanitizePublicDisplayName(raw: string | null | undefined, fallback = 'Player'): string {
  const trimmed = (raw ?? '').trim().slice(0, 120);
  if (!trimmed || looksLikeEmail(trimmed)) return fallback;
  return trimmed;
}

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatDurationHms(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatDurationShort(totalSeconds: number, lang: 'ar' | 'en'): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  if (h > 0 && m > 0) return lang === 'ar' ? `${h} س ${m} د` : `${h}h ${m}m`;
  if (h > 0) return lang === 'ar' ? `${h} س` : `${h}h`;
  return lang === 'ar' ? `${m} د` : `${m}m`;
}
