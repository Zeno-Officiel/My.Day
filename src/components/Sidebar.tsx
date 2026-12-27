import React from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Coins,
  Dumbbell,
  Flame,
  Home,
  LogIn,
  LogOut,
  Settings,
  ShoppingBag,
  Swords,
  TrendingUp,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { PageId } from '../types/database';
import type { PlayerProfile } from '../types/gamification';
import { getLevelProgress, getRankLabel } from '../lib/gamification';
import { useLanguage, type Language, type Translations } from '../lib/i18n';
import { AvatarWithFrame } from './AvatarWithFrame';
import { LanguageSwitcher } from './LanguageSwitcher';

export function getNavItems(
  t: Translations,
  lang: Language = 'ar'
): Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }> {
  const ar = lang === 'ar';
  return [
    { id: 'home', label: ar ? 'لوحة التحكم' : 'Dashboard', icon: Home },
    { id: 'habits', label: t.nav.habits, icon: Flame },
    { id: 'challenges', label: ar ? 'تحديات الأصدقاء' : 'Friends Challenges', icon: Swords },
    { id: 'friends', label: ar ? 'الأصدقاء' : 'Friends', icon: Users },
    { id: 'study', label: ar ? 'الدراسة' : 'Study', icon: BookOpen },
    { id: 'workouts', label: t.nav.workouts, icon: Dumbbell },
    { id: 'progression', label: ar ? 'التقدم' : 'Progression', icon: TrendingUp },
    { id: 'achievements', label: ar ? 'الإنجازات' : 'Achievements', icon: Award },
    { id: 'store', label: ar ? 'المتجر' : 'Store', icon: ShoppingBag },
    { id: 'stats', label: t.nav.stats, icon: BarChart3 },
    { id: 'profile', label: ar ? 'الملف الشخصي' : 'Profile', icon: UserIcon },
    { id: 'settings', label: ar ? 'الإعدادات' : 'Settings', icon: Settings },
  ];
}

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  user: User | null;
  profile: PlayerProfile | null;
  pendingFriendRequestsCount: number;
  pendingChallengesCount: number;
  pendingStudyCount: number;
  claimableAchievementsCount: number;
  onOpenAuth: () => void;
  onSignOut: () => void;
  hasActiveWorkout: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onSelectPage,
  mobileOpen,
  onCloseMobile,
  user,
  profile,
  pendingFriendRequestsCount,
  pendingChallengesCount,
  pendingStudyCount,
  claimableAchievementsCount,
  onOpenAuth,
  onSignOut,
  hasActiveWorkout,
}) => {
  const { lang, t } = useLanguage();
  const ar = lang === 'ar';
  const navItems = getNavItems(t, lang);
  const navById = new Map(navItems.map((item) => [item.id, item]));
  const progress = profile ? getLevelProgress(profile.xpTotal) : null;

  const sections: Array<{ label: string; ids: PageId[] }> = [
    { label: ar ? 'نظرة عامة' : 'Overview', ids: ['home'] },
    { label: ar ? 'الإنتاجية' : 'Discipline', ids: ['habits', 'study', 'workouts'] },
    { label: ar ? 'المجتمع' : 'Social', ids: ['challenges', 'friends'] },
    { label: ar ? 'التقدم والمكافآت' : 'Growth', ids: ['progression', 'achievements', 'store', 'stats'] },
    { label: ar ? 'الحساب' : 'Account', ids: ['profile', 'settings'] },
  ];

  const getBadge = (id: PageId): { text: string; pulse?: boolean } | null => {
    if (id === 'workouts' && hasActiveWorkout) return { text: t.nav.activeBadge, pulse: true };
    if (id === 'friends' && pendingFriendRequestsCount > 0) return { text: String(pendingFriendRequestsCount) };
    if (id === 'challenges' && pendingChallengesCount > 0) return { text: String(pendingChallengesCount) };
    if (id === 'study' && pendingStudyCount > 0) return { text: String(pendingStudyCount) };
    if (id === 'achievements' && claimableAchievementsCount > 0) return { text: String(claimableAchievementsCount) };
    return null;
  };

  const content = (
    <div className="relative flex h-full flex-col justify-between overflow-y-auto border-e border-white/[0.08] bg-[#0b0b0f]/95 backdrop-blur-2xl">
      {/* Subtle top crimson ambient light */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-44 opacity-40"
        style={{
          background:
            'radial-gradient(ellipse at 50% -20%, rgba(220,38,38,0.34), transparent 72%)',
        }}
      />

      <div className="relative z-10">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3.5 sm:px-6 sm:pt-6">
          <button
            type="button"
            onClick={() => {
              onSelectPage('home');
              onCloseMobile();
            }}
            className="group flex items-center gap-2.5 text-start whitespace-nowrap shrink-0 focus-crimson rounded-md"
            dir="ltr"
          >
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--md-accent,#dc2626)] shadow-[0_0_12px_rgba(220,38,38,0.8)] transition-transform duration-300 group-hover:rotate-45" />
            <span className="font-display text-lg font-semibold tracking-[0.2em] text-[#f5f5f4]">
              MY <span className="text-[var(--md-accent,#dc2626)]">DAY</span>
            </span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={t.nav.closeMenu}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Player Identity Card */}
        {profile && progress && (
          <div className="px-3 pb-3">
            <button
              type="button"
              onClick={() => {
                onSelectPage('profile');
                onCloseMobile();
              }}
              className="group relative flex w-full items-center gap-3 overflow-hidden rounded-xl border border-white/[0.08] bg-gradient-to-br from-white/[0.05] to-black/40 p-2.5 text-start transition-all duration-200 hover:border-[var(--md-accent,#dc2626)]/45 hover:from-white/[0.07]"
            >
              <AvatarWithFrame
                displayName={profile.displayName}
                photoURL={profile.photoURL ?? user?.photoURL}
                avatarId={profile.equippedAvatar}
                frameId={profile.equippedFrame}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-white group-hover:text-white">
                    {profile.displayName}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-[var(--md-accent,#dc2626)]">
                    LV.{progress.level}
                  </span>
                </div>
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.1]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#991b1b] via-[var(--md-accent,#dc2626)] to-white/90 transition-all duration-500"
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px]">
                  <span className="truncate text-zinc-400">{getRankLabel(progress.rank, lang)}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-mono font-medium tabular-nums text-zinc-100">
                    <Coins className="h-2.5 w-2.5 text-[var(--md-accent,#dc2626)]" />
                    {profile.coins.toLocaleString()}
                  </span>
                </div>
              </div>
            </button>
          </div>
        )}

        <div aria-hidden="true" className="crimson-hairline mx-4 mb-2 h-px opacity-35" />

        {/* Grouped Navigation */}
        <nav className="space-y-3.5 px-3 pb-4 pt-1" aria-label={t.nav.mainMenu}>
          {sections.map((section) => (
            <div key={section.label}>
              <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                {section.label}
              </p>
              <div className="space-y-0.5">
                {section.ids.map((id) => {
                  const item = navById.get(id);
                  if (!item) return null;
                  const Icon = item.icon;
                  const active = activePage === id;
                  const badge = getBadge(id);

                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        onSelectPage(id);
                        onCloseMobile();
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 py-1.5 text-[13px] font-medium transition-all duration-200 whitespace-nowrap focus-crimson ${
                        active
                          ? 'bg-gradient-to-r from-[var(--md-accent,#dc2626)]/22 via-[var(--md-accent,#dc2626)]/10 to-transparent text-white'
                          : 'text-zinc-400 hover:bg-white/[0.045] hover:text-zinc-100'
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-1.5 start-0 w-[3px] rounded-full bg-[var(--md-accent,#dc2626)] shadow-[0_0_10px_rgba(220,38,38,0.85)]"
                        />
                      )}
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon
                          className={`h-[16px] w-[16px] shrink-0 transition-transform duration-200 ${
                            active
                              ? 'text-[var(--md-accent,#dc2626)] scale-105'
                              : 'text-zinc-500 group-hover:text-zinc-200 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {badge && (
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                            badge.pulse
                              ? 'bg-[var(--md-accent,#dc2626)]/20 text-red-200 live-dot'
                              : 'bg-white/[0.08] text-white'
                          }`}
                        >
                          {badge.text}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Footer Controls */}
      <div className="relative z-10 space-y-1 border-t border-white/[0.07] bg-black/25 p-3">
        <div className="pb-1">
          <LanguageSwitcher className="w-full" />
        </div>

        {user ? (
          <div className="mt-1 flex items-center justify-between gap-1 border-t border-white/[0.06] pt-2">
            <button
              type="button"
              onClick={() => {
                onOpenAuth();
                onCloseMobile();
              }}
              className="min-w-0 flex-1 rounded-lg px-3 py-1.5 text-start transition-colors hover:bg-white/[0.05]"
            >
              <span className="block truncate font-mono text-[11px] text-zinc-400" dir={profile?.username ? 'ltr' : undefined}>
                {profile?.username ? `@${profile.username}` : profile?.displayName ?? t.nav.account}
              </span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              title={t.nav.signOut}
              aria-label={t.nav.signOut}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-red-950/60 hover:text-red-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenAuth();
              onCloseMobile();
            }}
            className="flex min-h-[38px] w-full items-center gap-3 rounded-lg px-3 py-1.5 text-[13px] font-medium text-zinc-200 transition-colors hover:bg-[var(--md-accent,#dc2626)]/15 hover:text-white whitespace-nowrap"
          >
            <LogIn className="h-[16px] w-[16px] shrink-0 text-[var(--md-accent,#dc2626)]" />
            <span>{t.nav.signIn}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:start-0 lg:z-30 lg:block lg:w-64">
        {content}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm transition-opacity lg:hidden"
          onClick={onCloseMobile}
        >
          <aside
            className="fixed inset-y-0 start-0 w-72 max-w-[84vw] shadow-[0_0_60px_rgba(0,0,0,0.85)]"
            onClick={(e) => e.stopPropagation()}
          >
            {content}
          </aside>
        </div>
      )}
    </>
  );
};
