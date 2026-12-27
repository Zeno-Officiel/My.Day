import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Camera,
  Check,
  Coins,
  Eye,
  Flame,
  Loader2,
  Lock,
  Pencil,
  Settings,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  formatDurationShort,
  getLevelProgress,
  getRankLabel,
  getThemeMeta,
  isSafeImageUrl,
  looksLikeEmail,
  STORE_ITEMS,
  THEME_IMAGE_MAP,
  validateUsernameInput,
} from '../lib/gamification';
import { useLanguage } from '../lib/i18n';
import { AvatarWithFrame } from '../components/AvatarWithFrame';
import { AnimatedNumber } from '../components/ui/MotionPrimitives';
import type { PageId } from '../types/database';
import type {
  AchievementClaim,
  AvatarId,
  Challenge,
  FrameId,
  PlayerProfile,
  StudySessionRecord,
  ThemeId,
} from '../types/gamification';

interface ProfilePageProps {
  profile: PlayerProfile | null;
  ownedItemIds: Set<string>;
  claims: AchievementClaim[];
  challenges: Challenge[];
  studySessions: StudySessionRecord[];
  streaks: {
    habits: { current: number; longest: number };
    study: { current: number; longest: number };
    workouts: { current: number; longest: number };
    overall: { current: number; longest: number };
  };
  onCheckUsername: (
    raw: string
  ) => Promise<{
    ok: boolean;
    available: boolean;
    displayUsername: string;
    normalized: string;
    error?: string;
  }>;
  onClaimUsername: (raw: string) => Promise<{ ok: boolean; error?: string }>;
  onUploadPhoto: (file: File) => Promise<{ ok: boolean; url?: string; error?: string }>;
  onUpdateProfile: (
    patch: Partial<
      Pick<
        PlayerProfile,
        | 'displayName'
        | 'photoURL'
        | 'equippedAvatar'
        | 'equippedFrame'
        | 'profileBackgroundId'
        | 'profileVisibility'
        | 'showcasedAchievements'
      >
    >
  ) => Promise<{ ok: boolean; error?: string }>;
  onSyncAuthProfile: (patch: {
    displayName?: string;
    photoURL?: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  onNavigate: (page: PageId) => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  profile,
  ownedItemIds,
  claims,
  challenges,
  studySessions,
  streaks,
  onCheckUsername,
  onClaimUsername,
  onUploadPhoto,
  onUpdateProfile,
  onSyncAuthProfile,
  onNavigate,
}) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [checkingHandle, setCheckingHandle] = useState(false);
  const [handleStatus, setHandleStatus] = useState<{ tone: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Draft form state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [avatarId, setAvatarId] = useState<AvatarId>('monogram');
  const [frameId, setFrameId] = useState<FrameId>('none');
  const [bgId, setBgId] = useState<ThemeId>('default_crimson');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [showcased, setShowcased] = useState<string[]>([]);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setUsername(profile.username ?? '');
    setPhotoURL(profile.photoURL ?? '');
    setAvatarId(profile.equippedAvatar);
    setFrameId(profile.equippedFrame);
    setBgId(profile.profileBackgroundId || profile.equippedTheme);
    setVisibility(profile.profileVisibility);
    setShowcased(profile.showcasedAchievements.slice(0, 6));
  }, [profile, editing]);

  const ownedAvatars = useMemo(
    () => STORE_ITEMS.filter((i) => i.avatarId && (i.defaultOwned || ownedItemIds.has(i.id))),
    [ownedItemIds]
  );
  const ownedFrames = useMemo(
    () => STORE_ITEMS.filter((i) => i.frameId && (i.defaultOwned || ownedItemIds.has(i.id))),
    [ownedItemIds]
  );
  const ownedBackgrounds = useMemo(
    () => STORE_ITEMS.filter((i) => i.themeId && (i.defaultOwned || ownedItemIds.has(i.id))),
    [ownedItemIds]
  );

  const claimedAchievementIds = useMemo(
    () => Array.from(new Set(claims.map((c) => c.achievementId))),
    [claims]
  );

  if (!profile) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="h-56 animate-pulse rounded-2xl border border-white/[0.08] bg-[#141418]/75" />
      </div>
    );
  }

  const lvl = getLevelProgress(profile.xpTotal);
  const activeBgId = editing ? bgId : profile.profileBackgroundId || profile.equippedTheme;
  const themeMeta = getThemeMeta(activeBgId);
  const completedChallenges = challenges.filter(
    (c) => c.status === 'completed' && c.participantUids.includes(profile.uid)
  ).length;
  const totalStudySec = studySessions.reduce((sum, s) => sum + s.durationSeconds, 0);

  const handleCheckUsername = async () => {
    setHandleStatus(null);
    const local = validateUsernameInput(username, lang);
    if (!local.ok) {
      setHandleStatus({ tone: 'err', text: local.error ?? 'Invalid username.' });
      return;
    }
    setCheckingHandle(true);
    try {
      const res = await onCheckUsername(username);
      if (res.ok && res.available) {
        setHandleStatus({
          tone: 'ok',
          text: ar
            ? `@${res.displayUsername} متاح للاستخدام.`
            : `@${res.displayUsername} is available.`,
        });
      } else {
        setHandleStatus({
          tone: 'err',
          text: res.error ?? (ar ? 'اسم المستخدم غير متاح.' : 'Username unavailable.'),
        });
      }
    } finally {
      setCheckingHandle(false);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setUploading(true);
    try {
      const res = await onUploadPhoto(file);
      if (res.ok && res.url) {
        setPhotoURL(res.url);
        setAvatarId('monogram');
        setFeedback({
          tone: 'ok',
          text: ar
            ? 'تم رفع الصورة. اضغط حفظ لتثبيتها.'
            : 'Photo uploaded. Click Save Profile to apply.',
        });
      } else {
        setFeedback({
          tone: 'err',
          text: res.error ?? (ar ? 'تعذر رفع الصورة.' : 'Photo upload failed.'),
        });
      }
    } finally {
      setUploading(false);
    }
  };

  const toggleShowcased = (achId: string) => {
    setShowcased((prev) => {
      if (prev.includes(achId)) return prev.filter((x) => x !== achId);
      if (prev.length >= 6) return prev;
      return [...prev, achId];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const cleanDisplay = displayName.trim();
    if (!cleanDisplay) {
      setFeedback({
        tone: 'err',
        text: ar ? 'أدخل الاسم المعروض.' : 'Display Name cannot be empty.',
      });
      return;
    }
    if (looksLikeEmail(cleanDisplay)) {
      setFeedback({
        tone: 'err',
        text: ar
          ? 'يرجى عدم استخدام البريد الإلكتروني كاسم معروض عام.'
          : 'Please do not use an email address as your public Display Name.',
      });
      return;
    }

    const cleanPhoto = photoURL.trim();
    if (cleanPhoto && !isSafeImageUrl(cleanPhoto)) {
      setFeedback({
        tone: 'err',
        text: ar
          ? 'يجب أن يبدأ رابط الصورة بـ https://.'
          : 'Profile picture URL must start with https://.',
      });
      return;
    }

    setSaving(true);
    try {
      const cleanUser = username.trim().replace(/^@+/, '');
      if (cleanUser && cleanUser !== (profile.username ?? '')) {
        const uCheck = validateUsernameInput(cleanUser, lang);
        if (!uCheck.ok) {
          setFeedback({ tone: 'err', text: uCheck.error ?? 'Invalid username' });
          return;
        }
        const uRes = await onClaimUsername(cleanUser);
        if (!uRes.ok) {
          setFeedback({ tone: 'err', text: uRes.error ?? 'Username update failed' });
          return;
        }
      }

      const pRes = await onUpdateProfile({
        displayName: cleanDisplay.slice(0, 120),
        photoURL: cleanPhoto || null,
        equippedAvatar: avatarId,
        equippedFrame: frameId,
        profileBackgroundId: bgId,
        profileVisibility: visibility,
        showcasedAchievements: showcased.slice(0, 6),
      });
      if (!pRes.ok) {
        setFeedback({ tone: 'err', text: pRes.error ?? 'Failed to save profile' });
        return;
      }

      await onSyncAuthProfile({
        displayName: cleanDisplay.slice(0, 120),
        photoURL: cleanPhoto || null,
      });

      setFeedback({
        tone: 'ok',
        text: ar
          ? 'تم حفظ الملف الشخصي ومزامنته في جميع الصفحات.'
          : 'Profile saved and synced across My Day.',
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* Editorial Showcase Hero Banner */}
      <section
        className="relative overflow-hidden rounded-3xl border border-white/[0.12] p-6 sm:p-10 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)]"
        style={{ backgroundColor: themeMeta.bg }}
      >
        {THEME_IMAGE_MAP[activeBgId] && (
          <img
            src={THEME_IMAGE_MAP[activeBgId]}
            alt=""
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-45 ${
              activeBgId === 'animated_crimson' ? 'animate-bg-float' : ''
            }`}
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: themeMeta.overlay }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/25"
        />

        {/* Top-right Actions */}
        <div className="relative z-10 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setEditing((prev) => !prev);
              setFeedback(null);
              setHandleStatus(null);
            }}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-all whitespace-nowrap ${
              editing
                ? 'border border-white/[0.2] bg-black/55 text-white backdrop-blur-md hover:bg-black/75'
                : 'btn-crimson text-white'
            }`}
          >
            {editing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
            {editing
              ? ar
                ? 'إلغاء التعديل'
                : 'Cancel Edit'
              : ar
                ? 'تعديل الملف الشخصي'
                : 'Edit Profile'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.16] bg-black/45 px-4 text-xs font-medium text-zinc-100 backdrop-blur-md transition-colors hover:border-white/35 hover:text-white whitespace-nowrap"
          >
            <Settings className="h-3.5 w-3.5" />
            {ar ? 'إعدادات الحساب' : 'Settings'}
          </button>
        </div>

        {/* Centerpiece Identity */}
        <div className="relative z-10 mt-8 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center min-w-0">
            <AvatarWithFrame
              displayName={editing ? displayName || profile.displayName : profile.displayName}
              photoURL={editing ? photoURL || null : profile.photoURL}
              avatarId={editing ? avatarId : profile.equippedAvatar}
              frameId={editing ? frameId : profile.equippedFrame}
              size="xl"
            />
            <div className="min-w-0">
              <h1 className="truncate text-3xl font-bold tracking-tight text-white sm:text-4xl">
                {editing ? displayName || profile.displayName : profile.displayName}
              </h1>
              <p className="mt-1 font-mono text-sm text-zinc-300" dir="ltr">
                {profile.username
                  ? `@${editing ? username || profile.username : profile.username}`
                  : ar
                    ? 'لم يُحدد اسم مستخدم بعد'
                    : 'No @username claimed yet'}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-200">
                <span className="font-medium text-white">{getRankLabel(lvl.rank, lang)}</span>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span className="inline-flex items-center gap-1">
                  {profile.profileVisibility === 'private' ? (
                    <Lock className="h-3.5 w-3.5 text-zinc-400" />
                  ) : (
                    <Eye className="h-3.5 w-3.5 text-[var(--md-accent,#dc2626)]" />
                  )}
                  {profile.profileVisibility === 'private'
                    ? ar
                      ? 'ملف خاص'
                      : 'Private'
                    : ar
                      ? 'ملف عام'
                      : 'Public'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex gap-7 shrink-0">
            <div>
              <p className="text-xs text-zinc-400">{ar ? 'المستوى' : 'Level'}</p>
              <p className="mt-1 font-mono text-3xl font-bold text-white">
                <AnimatedNumber value={lvl.level} />
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-400">{ar ? 'العملات' : 'Coins'}</p>
              <p className="mt-1 flex items-center gap-1.5 font-mono text-3xl font-bold text-white">
                <Coins className="h-5 w-5 text-[var(--md-accent,#dc2626)]" />
                <AnimatedNumber value={profile.coins} />
              </p>
            </div>
          </div>
        </div>

        {/* XP Bar */}
        <div className="relative z-10 mt-7 border-t border-white/[0.14] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-zinc-100">
              <TrendingUp className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
              <span className="font-mono tabular-nums">{lvl.xpTotal.toLocaleString()} XP</span>
            </span>
            <span className="font-mono tabular-nums text-zinc-300">
              {lvl.level >= 100
                ? ar
                  ? 'أعلى مستوى'
                  : 'Max Level'
                : ar
                  ? `متبقي للمستوى ${lvl.level + 1}: ${lvl.xpToNext.toLocaleString()} XP (${lvl.pct}%)`
                  : `${lvl.xpToNext.toLocaleString()} XP to Level ${lvl.level + 1} (${lvl.pct}%)`}
            </span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-black/55">
            <div
              className="bar-expand h-full rounded-full transition-all duration-500"
              style={{ width: `${lvl.pct}%`, backgroundColor: 'var(--md-accent, #dc2626)' }}
            />
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`mt-5 rounded-xl border px-4 py-3 text-sm ${
            feedback.tone === 'ok'
              ? 'border-white/[0.2] bg-white/[0.06] text-white'
              : 'border-red-600/45 bg-red-950/35 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Edit Profile Form */}
      {editing && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="mt-6 surface-obsidian space-y-6 rounded-2xl p-6 sm:p-7"
        >
          <h2 className="text-base font-semibold text-white">
            {ar ? 'تعديل الهوية والمظهر' : 'Edit Identity & Appearance'}
          </h2>

          {/* Display Name & Username */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs text-zinc-300">
                {ar ? 'الاسم المعروض (يظهر للجميع)' : 'Display Name (shown publicly)'}
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={120}
                placeholder={ar ? 'اسمك الذي يظهر للأصدقاء' : 'Your public name'}
                className="focus-crimson h-10 w-full rounded-xl border border-white/[0.12] bg-[#0e0e12] px-3.5 text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                {ar ? 'لا تستخدم بريدك الإلكتروني كاسم معروض.' : 'Never use your email address here.'}
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-zinc-300">
                {ar ? 'اسم المستخدم الفريد (للبحث والإضافة)' : 'Unique @Username (for friend search)'}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setHandleStatus(null);
                  }}
                  maxLength={24}
                  placeholder="Akram_99"
                  className="focus-crimson h-10 flex-1 rounded-xl border border-white/[0.12] bg-[#0e0e12] px-3.5 font-mono text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={checkingHandle}
                  onClick={() => void handleCheckUsername()}
                  className="h-10 shrink-0 rounded-xl border border-white/[0.14] bg-white/[0.05] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.1] disabled:opacity-50 whitespace-nowrap"
                >
                  {checkingHandle ? <Loader2 className="h-4 w-4 animate-spin" /> : ar ? 'تحقق' : 'Check'}
                </button>
              </div>
              {handleStatus ? (
                <p
                  className={`mt-1 text-[11px] ${
                    handleStatus.tone === 'ok' ? 'text-white' : 'text-red-400'
                  }`}
                >
                  {handleStatus.text}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-zinc-500">
                  {ar
                    ? '3-24 حرفاً إنجليزياً أو أرقاماً أو _. فريد بغض النظر عن حالة الأحرف.'
                    : '3-24 chars (A-Z, 0-9, _). Unique case-insensitively.'}
                </p>
              )}
            </div>
          </div>

          {/* Profile Picture Upload / URL */}
          <div className="space-y-3 border-t border-white/[0.08] pt-5">
            <h3 className="text-xs font-semibold text-zinc-400">
              {ar ? 'صورة الملف الشخصي' : 'Profile Picture'}
            </h3>
            <div className="flex flex-wrap items-center gap-3">
              <AvatarWithFrame
                displayName={displayName || profile.displayName}
                photoURL={photoURL || null}
                avatarId={avatarId}
                frameId={frameId}
                size="lg"
              />
              <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[220px]">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handlePhotoSelect(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.06] px-3.5 text-xs font-medium text-white hover:bg-white/[0.12] disabled:opacity-50"
                >
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                  {uploading ? (ar ? 'جارٍ الرفع...' : 'Uploading...') : ar ? 'رفع صورة' : 'Upload Photo'}
                </button>
                {photoURL && (
                  <button
                    type="button"
                    onClick={() => setPhotoURL('')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-900/50 bg-red-950/30 px-3 text-xs text-red-300 hover:bg-red-950/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {ar ? 'إزالة الصورة' : 'Remove'}
                  </button>
                )}
              </div>
            </div>
            <input
              type="url"
              dir="ltr"
              value={photoURL}
              onChange={(e) => setPhotoURL(e.target.value)}
              placeholder="https://example.com/avatar.jpg"
              className="focus-crimson h-9 w-full rounded-xl border border-white/[0.1] bg-[#0e0e12] px-3.5 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
            />
            <p className="text-[11px] text-zinc-500">
              {ar
                ? 'تظهر صورتك عندما يكون الأفاتار مضبوطاً على (Monogram).'
                : 'Your photo is shown when your Avatar is set to Monogram.'}
            </p>
          </div>

          {/* Owned Store Avatars */}
          <div className="space-y-2.5 border-t border-white/[0.08] pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-400">
                {ar ? 'الأفاتار المملوكة' : 'Owned Avatars'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('store')}
                className="inline-flex items-center gap-1 text-xs text-[var(--md-accent,#dc2626)] hover:underline"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                {ar ? 'المتجر' : 'Get more in Store'}
              </button>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {ownedAvatars.map((item) => {
                const active = avatarId === item.avatarId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.avatarId && setAvatarId(item.avatarId)}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-[11px] transition-colors ${
                      active
                        ? 'border-[var(--md-accent,#dc2626)] bg-white/[0.08] text-white'
                        : 'border-white/[0.08] bg-[#0e0e12] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    <AvatarWithFrame
                      displayName={displayName || profile.displayName}
                      photoURL={photoURL || null}
                      avatarId={item.avatarId}
                      frameId={frameId}
                      size="md"
                    />
                    <span className="max-w-[74px] truncate">{ar ? item.nameAr : item.nameEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Owned Store Frames */}
          <div className="space-y-2.5 border-t border-white/[0.08] pt-5">
            <h3 className="text-xs font-semibold text-zinc-400">
              {ar ? 'إطارات الملف المملوكة' : 'Owned Profile Frames'}
            </h3>
            <div className="flex flex-wrap gap-2.5">
              {ownedFrames.map((item) => {
                const active = frameId === item.frameId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.frameId && setFrameId(item.frameId)}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-[11px] transition-colors ${
                      active
                        ? 'border-[var(--md-accent,#dc2626)] bg-white/[0.08] text-white'
                        : 'border-white/[0.08] bg-[#0e0e12] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    <AvatarWithFrame
                      displayName={displayName || profile.displayName}
                      photoURL={photoURL || null}
                      avatarId={avatarId}
                      frameId={item.frameId}
                      size="md"
                    />
                    <span className="max-w-[74px] truncate">{ar ? item.nameAr : item.nameEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Owned Store Profile Backgrounds */}
          <div className="space-y-2.5 border-t border-white/[0.08] pt-5">
            <h3 className="text-xs font-semibold text-zinc-400">
              {ar ? 'خلفيات بطاقة الملف المملوكة' : 'Owned Profile Backgrounds'}
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {ownedBackgrounds.map((item) => {
                if (!item.themeId) return null;
                const active = bgId === item.themeId;
                const meta = getThemeMeta(item.themeId);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.themeId && setBgId(item.themeId)}
                    className={`overflow-hidden rounded-xl border text-start transition-colors ${
                      active
                        ? 'border-[var(--md-accent,#dc2626)]'
                        : 'border-white/[0.1] hover:border-white/30'
                    }`}
                  >
                    <div
                      className="relative h-12 w-full overflow-hidden"
                      style={{ background: `${meta.overlay}, ${meta.bg}` }}
                    >
                      {item.imageUrl && (
                        <img
                          src={item.imageUrl}
                          alt=""
                          aria-hidden="true"
                          className="h-full w-full object-cover object-center opacity-80"
                        />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1 bg-[#0e0e12] px-2.5 py-2 text-[11px] text-zinc-200">
                      <span className="truncate">{ar ? item.nameAr : item.nameEn}</span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--md-accent,#dc2626)]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Privacy & Showcased Achievements */}
          <div className="grid grid-cols-1 gap-5 border-t border-white/[0.08] pt-5 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-zinc-400">
                {ar ? 'ظهور الملف الشخصي' : 'Profile Visibility'}
              </h3>
              <div className="mt-2.5 flex rounded-xl border border-white/[0.1] bg-[#0e0e12] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={`flex-1 rounded-lg py-2 font-medium ${
                    visibility === 'public' ? 'bg-[var(--md-accent,#dc2626)] text-white' : 'text-zinc-400'
                  }`}
                >
                  {ar ? 'عام (يظهر في البحث)' : 'Public (searchable)'}
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('private')}
                  className={`flex-1 rounded-lg py-2 font-medium ${
                    visibility === 'private' ? 'bg-[var(--md-accent,#dc2626)] text-white' : 'text-zinc-400'
                  }`}
                >
                  {ar ? 'خاص (للأصدقاء فقط)' : 'Private (friends only)'}
                </button>
              </div>
            </div>

            {claimedAchievementIds.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-zinc-400">
                  {ar
                    ? `الإنجازات المميزة (${showcased.length}/6)`
                    : `Showcased Achievements (${showcased.length}/6)`}
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {claimedAchievementIds.slice(0, 14).map((id) => {
                    const def = ACHIEVEMENTS.find((a) => a.id === id);
                    const active = showcased.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleShowcased(id)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${
                          active
                            ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent-soft,rgba(220,38,38,0.16))] text-white'
                            : 'border-white/[0.08] bg-[#0e0e12] text-zinc-300'
                        }`}
                      >
                        {def ? (ar ? def.titleAr : def.titleEn) : id}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="h-10 rounded-xl border border-white/[0.12] px-4 text-xs text-zinc-200 hover:bg-white/[0.06]"
            >
              {ar ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="btn-crimson inline-flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {saving
                ? ar
                  ? 'جارٍ الحفظ...'
                  : 'Saving...'
                : ar
                  ? 'حفظ الملف الشخصي'
                  : 'Save Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Hairline-divided Public Stats Rail */}
      <section className="mt-8 grid grid-cols-2 divide-y divide-white/[0.08] border-y border-white/[0.08] sm:grid-cols-4 sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse">
        <div className="py-5 pe-4 sm:px-5 sm:first:ps-0">
          <p className="text-xs text-zinc-400">{ar ? 'السلسلة الحالية' : 'Current Streak'}</p>
          <p className="mt-1.5 flex items-center gap-2 font-mono text-3xl font-bold text-white">
            <Flame className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
            <AnimatedNumber value={streaks.overall.current} />
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
            {ar ? `الأطول: ${streaks.overall.longest}` : `Best: ${streaks.overall.longest}`}
          </p>
        </div>

        <div className="py-5 ps-4 sm:px-5">
          <p className="text-xs text-zinc-400">{ar ? 'التحديات المكتملة' : 'Completed Challenges'}</p>
          <p className="mt-1.5 flex items-center gap-2 font-mono text-3xl font-bold text-white">
            <Trophy className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
            <AnimatedNumber value={completedChallenges} />
          </p>
        </div>

        <div className="py-5 pe-4 sm:px-5">
          <p className="text-xs text-zinc-400">{ar ? 'الإنجازات والأوسمة' : 'Achievements'}</p>
          <p className="mt-1.5 flex items-center gap-2 font-mono text-3xl font-bold text-white">
            <Award className="h-4 w-4 text-zinc-200" />
            <AnimatedNumber value={claims.length} />
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500">
            {ar ? `${profile.earnedBadges.length} أوسمة` : `${profile.earnedBadges.length} badges`}
          </p>
        </div>

        <div className="py-5 ps-4 sm:px-5 sm:last:pe-0">
          <p className="text-xs text-zinc-400">{ar ? 'إجمالي وقت الدراسة' : 'Total Study Time'}</p>
          <p className="mt-1.5 font-mono text-3xl font-bold text-white">
            {formatDurationShort(totalStudySec, lang)}
          </p>
        </div>
      </section>

      {/* Editorial Showcase Split */}
      <section className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div>
          <h2 className="border-b border-white/[0.09] pb-3 text-sm font-semibold text-white">
            {ar ? 'الإنجازات المميزة' : 'Showcased Achievements'}
          </h2>
          {profile.showcasedAchievements.length === 0 ? (
            <p className="py-8 text-sm text-zinc-500">
              {ar
                ? 'اضغط تعديل الملف الشخصي لاختيار الإنجازات التي تود إبرازها.'
                : 'Click Edit Profile to feature up to 6 claimed achievements.'}
            </p>
          ) : (
            <div className="mt-4 divide-y divide-white/[0.06]">
              {profile.showcasedAchievements.map((id) => {
                const def = ACHIEVEMENTS.find((a) => a.id === id);
                return (
                  <div key={id} className="flex items-center gap-3 py-3 text-sm text-zinc-100">
                    <Award className="h-4 w-4 shrink-0 text-[var(--md-accent,#dc2626)]" />
                    <span>{def ? (ar ? def.titleAr : def.titleEn) : id}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <h2 className="border-b border-white/[0.09] pb-3 text-sm font-semibold text-white">
            {ar ? 'الأوسمة المفتوحة' : 'Unlocked Badges'}
          </h2>
          {profile.earnedBadges.length === 0 ? (
            <p className="py-8 text-sm text-zinc-500">
              {ar ? 'أكمل الإنجازات لفتح أوسمة جديدة.' : 'Complete achievements to unlock badges.'}
            </p>
          ) : (
            <div className="mt-4 divide-y divide-white/[0.06]">
              {profile.earnedBadges.map((bid) => (
                <div key={bid} className="flex items-center gap-3 py-3 font-mono text-xs text-zinc-200">
                  <Award className="h-4 w-4 shrink-0 text-white" />
                  <span>{bid}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
