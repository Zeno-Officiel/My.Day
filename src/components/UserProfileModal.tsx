import React, { useEffect, useState } from 'react';
import { Award, Check, Flame, Lock, TrendingUp, Trophy, UserPlus, X } from 'lucide-react';
import {
  ACHIEVEMENTS,
  getLevelProgress,
  getRankLabel,
  getThemeMeta,
  sanitizePublicDisplayName,
  THEME_IMAGE_MAP,
} from '../lib/gamification';
import { useLanguage } from '../lib/i18n';
import { AvatarWithFrame } from './AvatarWithFrame';
import type { PublicProfile } from '../types/gamification';

interface UserProfileModalProps {
  open: boolean;
  targetUid: string | null;
  currentUid: string | null;
  isFriend: boolean;
  hasOutgoingRequest: boolean;
  hasIncomingRequest: boolean;
  onClose: () => void;
  onLoadProfile: (uid: string) => Promise<PublicProfile | null>;
  onSendFriendRequest?: (target: PublicProfile) => Promise<{ ok: boolean; error?: string }>;
  onOpenOwnProfile?: () => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  open,
  targetUid,
  currentUid,
  isFriend,
  hasOutgoingRequest,
  hasIncomingRequest,
  onClose,
  onLoadProfile,
  onSendFriendRequest,
  onOpenOwnProfile,
}) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';

  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open || !targetUid) {
      setProfile(null);
      setNotice(null);
      return;
    }
    let active = true;
    setLoading(true);
    setNotice(null);
    void onLoadProfile(targetUid)
      .then((res) => {
        if (!active) return;
        setProfile(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, targetUid, onLoadProfile]);

  if (!open || !targetUid) return null;

  const isSelf = Boolean(currentUid && targetUid === currentUid);
  const canSeeDetails =
    isSelf || isFriend || !profile || profile.visibility === 'public';
  const themeMeta = getThemeMeta(profile?.profileBackgroundId ?? 'default_crimson');
  const lvl = profile && typeof profile.xpTotal === 'number' ? getLevelProgress(profile.xpTotal) : null;
  const isOnline =
    typeof profile?.lastSeenAt === 'number' && Date.now() - profile.lastSeenAt < 5 * 60_000;

  const handleAddFriend = async () => {
    if (!profile || !onSendFriendRequest) return;
    setSending(true);
    setNotice(null);
    try {
      const res = await onSendFriendRequest(profile);
      setNotice(
        res.ok
          ? ar
            ? 'تم إرسال طلب الصداقة.'
            : 'Friend request sent.'
          : res.error ?? (ar ? 'تعذر الإرسال.' : 'Could not send request.')
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={ar ? 'الملف الشخصي' : 'User Profile'}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/[0.12] bg-[#141419] text-[#f5f5f4] shadow-[0_24px_80px_rgba(0,0,0,0.72)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Background Banner */}
        <div
          className="relative overflow-hidden px-5 pt-5 pb-6"
          style={{ backgroundColor: themeMeta.bg }}
        >
          {THEME_IMAGE_MAP[profile?.profileBackgroundId ?? 'default_crimson'] && (
            <img
              src={THEME_IMAGE_MAP[profile?.profileBackgroundId ?? 'default_crimson']}
              alt=""
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-35 ${
                profile?.profileBackgroundId === 'animated_crimson' ? 'animate-bg-float' : ''
              }`}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ background: themeMeta.overlay }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={ar ? 'إغلاق' : 'Close'}
            className="absolute top-3.5 end-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-lg bg-black/35 text-zinc-200 transition-colors hover:bg-black/60 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="relative z-10">

          {loading ? (
            <div className="flex items-center gap-4 py-4">
              <div className="h-16 w-16 animate-pulse rounded-full bg-white/[0.08]" />
              <div className="flex-1 space-y-2">
                <div className="h-5 w-40 animate-pulse rounded bg-white/[0.08]" />
                <div className="h-3.5 w-24 animate-pulse rounded bg-white/[0.06]" />
              </div>
            </div>
          ) : !profile ? (
            <div className="py-8 text-center">
              <Lock className="mx-auto h-7 w-7 text-zinc-500" />
              <p className="mt-2 text-sm text-zinc-200">
                {ar ? 'هذا الملف الشخصي خاص أو غير متاح.' : 'This profile is private or unavailable.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative self-start">
                <AvatarWithFrame
                  displayName={profile.displayName}
                  photoURL={profile.photoURL}
                  avatarId={profile.avatarId}
                  frameId={profile.frameId}
                  size="lg"
                />
                {isOnline && (
                  <span
                    className="live-dot absolute bottom-0.5 end-0.5 h-3.5 w-3.5 rounded-full border-2 border-[#141419] bg-[var(--md-accent,#dc2626)]"
                    title={ar ? 'متصل الآن' : 'Online'}
                  />
                )}
              </div>

              <div className="min-w-0 flex-1 pe-8">
                <h2 className="truncate text-xl font-semibold text-white">
                  {sanitizePublicDisplayName(profile.displayName, profile.username || 'Player')}
                </h2>
                {profile.username && (
                  <p className="mt-0.5 font-mono text-xs text-zinc-300" dir="ltr">
                    @{profile.username}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-200">
                  <span className="font-mono font-semibold text-[var(--md-accent,#dc2626)]">
                    Lv.{profile.level}
                  </span>
                  <span className="text-zinc-500">·</span>
                  <span>{getRankLabel(profile.rank, lang)}</span>
                  {profile.visibility === 'private' && (
                    <>
                      <span className="text-zinc-500">·</span>
                      <span className="inline-flex items-center gap-1 text-zinc-400">
                        <Lock className="h-3 w-3" />
                        {ar ? 'خاص' : 'Private'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Body */}
        {profile && !loading && (
          <div className="space-y-4 p-5">
            {canSeeDetails ? (
              <>
                {/* XP Progress */}
                {lvl && (
                  <div>
                    <div className="flex items-center justify-between text-xs text-zinc-300">
                      <span className="inline-flex items-center gap-1.5">
                        <TrendingUp className="h-3.5 w-3.5 text-[var(--md-accent,#dc2626)]" />
                        {lvl.xpTotal.toLocaleString()} XP
                      </span>
                      <span className="font-mono tabular-nums text-zinc-400">{lvl.pct}%</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${lvl.pct}%`,
                          backgroundColor: 'var(--md-accent, #dc2626)',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Public Stats */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-white/[0.08] bg-[#1a1a22]/85 p-3 text-center">
                    <Flame className="mx-auto h-4 w-4 text-red-500" />
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                      {profile.longestOverallStreak}
                    </p>
                    <p className="text-[11px] text-zinc-400">{ar ? 'أطول سلسلة' : 'Best Streak'}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#1a1a22]/85 p-3 text-center">
                    <Trophy className="mx-auto h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                      {profile.completedChallengesCount ?? 0}
                    </p>
                    <p className="text-[11px] text-zinc-400">{ar ? 'تحديات مكتملة' : 'Challenges'}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#1a1a22]/85 p-3 text-center">
                    <Award className="mx-auto h-4 w-4 text-white" />
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                      {profile.earnedBadges.length}
                    </p>
                    <p className="text-[11px] text-zinc-400">{ar ? 'الأوسمة' : 'Badges'}</p>
                  </div>
                </div>

                {/* Showcased Achievements */}
                {profile.showcasedAchievements.length > 0 && (
                  <div className="border-t border-white/[0.08] pt-3.5">
                    <h3 className="text-xs font-semibold text-zinc-300">
                      {ar ? 'الإنجازات المميزة' : 'Showcased Achievements'}
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {profile.showcasedAchievements.map((achId) => {
                        const def = ACHIEVEMENTS.find((a) => a.id === achId);
                        return (
                          <div
                            key={achId}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-100"
                          >
                            <Award className="h-3.5 w-3.5 text-[var(--md-accent,#dc2626)]" />
                            <span>{def ? (ar ? def.titleAr : def.titleEn) : achId}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-white/[0.08] bg-[#1a1a22]/60 px-4 py-6 text-center text-xs text-zinc-400">
                <Lock className="mx-auto mb-2 h-5 w-5 text-zinc-500" />
                {ar
                  ? 'هذا الحساب خاص. أضف المستخدم كصديق لعرض إحصائياته.'
                  : 'This account is private. Add as a friend to see their stats.'}
              </div>
            )}

            {notice && (
              <p className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-xs text-zinc-200">
                {notice}
              </p>
            )}

            {/* Actions (strictly read-only for other users) */}
            <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] pt-3.5">
              {isSelf ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOwnProfile?.();
                  }}
                  style={{ backgroundColor: 'var(--md-accent, #dc2626)' }}
                  className="h-9 rounded-lg px-4 text-xs font-medium text-white hover:opacity-90"
                >
                  {ar ? 'فتح ملفي الشخصي' : 'Open My Profile'}
                </button>
              ) : isFriend ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-white">
                  <Check className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                  {ar ? 'صديق' : 'Friends'}
                </span>
              ) : hasOutgoingRequest ? (
                <span className="text-xs text-zinc-400">
                  {ar ? 'تم إرسال طلب الصداقة' : 'Friend request pending'}
                </span>
              ) : hasIncomingRequest ? (
                <span className="text-xs text-[var(--md-accent,#dc2626)]">
                  {ar ? 'لديك طلب صداقة من هذا المستخدم' : 'Sent you a friend request'}
                </span>
              ) : onSendFriendRequest && profile.username ? (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleAddFriend()}
                  style={{ backgroundColor: 'var(--md-accent, #dc2626)' }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {sending ? (ar ? 'جارٍ الإرسال...' : 'Sending...') : ar ? 'إرسال طلب صداقة' : 'Add Friend'}
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-white/[0.12] px-4 text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                {ar ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
