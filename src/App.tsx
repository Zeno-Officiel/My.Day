import { useEffect, useMemo, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import type { PageId } from './types/database';
import { useTrackerData } from './hooks/useTrackerData';
import { useGamification } from './hooks/useGamification';
import { useFirebaseAuth } from './hooks/useFirebaseAuth';
import { firebaseInitError } from './lib/firebase';
import { isHabitScheduledOn } from './lib/dates';
import { useLanguage } from './lib/i18n';
import { getNavItems, Sidebar } from './components/Sidebar';
import { SaveStatusBar } from './components/SaveStatusBar';
import { RewardToastStack } from './components/RewardToastStack';
import { AppBackground } from './components/AppBackground';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { HomePage } from './pages/HomePage';
import { HabitsPage } from './pages/HabitsPage';
import { ChallengesPage } from './pages/ChallengesPage';
import { FriendsPage } from './pages/FriendsPage';
import { StudyPage } from './pages/StudyPage';
import { WorkoutsPage } from './pages/WorkoutsPage';
import { ProgressionPage } from './pages/ProgressionPage';
import { AchievementsPage } from './pages/AchievementsPage';
import { StorePage } from './pages/StorePage';
import { StatisticsPage } from './pages/StatisticsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthPage } from './pages/AuthPage';
import { LandingPage } from './pages/LandingPage';
import { UserProfileModal } from './components/UserProfileModal';

const VALID_PAGES = new Set<PageId>([
  'home',
  'habits',
  'challenges',
  'friends',
  'study',
  'workouts',
  'progression',
  'achievements',
  'store',
  'stats',
  'profile',
  'settings',
]);

function getInitialRoute(): { page: PageId; showAuth: boolean; showLanding: boolean } {
  if (typeof window === 'undefined') return { page: 'home', showAuth: false, showLanding: true };
  const param = new URLSearchParams(window.location.search).get('page');
  if (param === 'auth' || param === 'login' || param === 'signup') {
    return { page: 'home', showAuth: true, showLanding: false };
  }
  if (param === 'dashboard' || param === 'home') {
    return { page: 'home', showAuth: false, showLanding: false };
  }
  if (param && VALID_PAGES.has(param as PageId)) {
    return { page: param as PageId, showAuth: false, showLanding: false };
  }
  return { page: 'home', showAuth: false, showLanding: true };
}

export default function App() {
  const { dir, lang, t } = useLanguage();
  const navItems = getNavItems(t, lang);

  const initial = getInitialRoute();
  const [activePage, setActivePage] = useState<PageId>(initial.page);
  const [showAuthPage, setShowAuthPage] = useState<boolean>(initial.showAuth);
  const [showLanding, setShowLanding] = useState<boolean>(initial.showLanding);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [viewingProfileUid, setViewingProfileUid] = useState<string | null>(null);
  const sawSignedOutRef = useRef(false);
  const cameFromLandingRef = useRef(false);
  const prevUserUidRef = useRef<string | null>(null);

  const firebaseAuth = useFirebaseAuth();
  const tracker = useTrackerData(firebaseAuth.user);
  const gamification = useGamification(
    firebaseAuth.user,
    tracker.todayStr,
    tracker.habits,
    tracker.completions,
    tracker.workoutSessions
  );

  const hasActiveWorkout = useMemo(
    () => tracker.workoutSessions.some((s) => s.status === 'active'),
    [tracker.workoutSessions]
  );

  const pendingChallengeInvites = useMemo(
    () => gamification.challengeInvites.filter((i) => i.status === 'pending'),
    [gamification.challengeInvites]
  );

  const pendingStudyInvites = useMemo(
    () => gamification.studyInvites.filter((i) => i.status === 'pending'),
    [gamification.studyInvites]
  );

  const claimableAchievementsCount = useMemo(
    () => gamification.achievementProgress.filter((a) => a.completed && !a.claimed).length,
    [gamification.achievementProgress]
  );

  const syncUrl = (page: PageId, authOpen: boolean, landingOpen = false) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (landingOpen) {
      url.searchParams.delete('page');
    } else if (authOpen) {
      url.searchParams.set('page', 'auth');
    } else if (page === 'home') {
      url.searchParams.set('page', 'dashboard');
    } else {
      url.searchParams.set('page', page);
    }
    window.history.replaceState({}, '', url.toString());
  };

  useEffect(() => {
    if (!firebaseAuth.authReady) return;
    const currentUid = firebaseAuth.user?.uid ?? null;
    if (!currentUid) {
      sawSignedOutRef.current = true;
      prevUserUidRef.current = null;
      return;
    }

    const transitionedFromSignedOut = prevUserUidRef.current === null && sawSignedOutRef.current;
    prevUserUidRef.current = currentUid;

    if (transitionedFromSignedOut) {
      sawSignedOutRef.current = false;
      if (cameFromLandingRef.current) {
        cameFromLandingRef.current = false;
        setShowLanding(false);
        setShowAuthPage(false);
        setActivePage('home');
        syncUrl('home', false, false);
      } else {
        setShowLanding(true);
        setShowAuthPage(false);
        setActivePage('home');
        syncUrl('home', false, true);
      }
    }
  }, [firebaseAuth.authReady, firebaseAuth.user]);

  const handleEnterDashboard = () => {
    setShowLanding(false);
    setActivePage('home');
    if (!firebaseAuth.authReady) {
      cameFromLandingRef.current = true;
      setShowAuthPage(false);
      syncUrl('home', false, false);
      return;
    }
    if (firebaseAuth.user) {
      cameFromLandingRef.current = false;
      setShowAuthPage(false);
      syncUrl('home', false, false);
    } else {
      cameFromLandingRef.current = true;
      setShowAuthPage(true);
      syncUrl('home', true, false);
    }
  };

  const handleAuthBackHome = () => {
    // Only navigate away immediately when already authenticated; otherwise
    // let the authReady/user transition effect handle post-login routing so
    // cameFromLandingRef isn't cleared before onAuthStateChanged settles.
    if (firebaseAuth.user) {
      cameFromLandingRef.current = false;
      setShowLanding(false);
      setShowAuthPage(false);
      setActivePage('home');
      syncUrl('home', false, false);
    }
  };

  const handleSelectPage = (page: PageId) => {
    setShowLanding(false);
    setShowAuthPage(false);
    setActivePage(page);
    syncUrl(page, false, false);
  };

  const handleOpenAuth = () => {
    setShowLanding(false);
    setShowAuthPage(true);
    syncUrl(activePage, true, false);
  };

  const handleSignOut = async () => {
    const res = await firebaseAuth.signOut();
    if (res.ok) {
      cameFromLandingRef.current = false;
      setShowAuthPage(false);
      setActivePage('home');
      setShowLanding(true);
      syncUrl('home', false, true);
    }
    return res;
  };

  const handleToggleHabitCompletion = async (
    habitId: string,
    dateStr: string,
    currentlyCompleted: boolean
  ) => {
    const res = await tracker.toggleHabitCompletion(habitId, dateStr, currentlyCompleted);
    if (res.ok) {
      if (!currentlyCompleted) {
        const scheduled = tracker.habits.filter((h) => isHabitScheduledOn(h, dateStr));
        const existingDone = new Set(
          tracker.completions
            .filter((c) => c.completed_date === dateStr)
            .map((c) => c.habit_id)
        );
        existingDone.add(habitId);
        const doneCount = scheduled.filter((h) => existingDone.has(h.id)).length;
        void gamification.onHabitCompleted(habitId, dateStr, scheduled.length, doneCount);
      } else {
        void gamification.onHabitUndone(habitId, dateStr);
      }
    }
    return res;
  };

  const handleFinishWorkoutSession = async (
    sessionId: string,
    elapsedSeconds: number,
    totalSetsCompleted: number
  ) => {
    const res = await tracker.finishWorkoutSession(sessionId, elapsedSeconds, totalSetsCompleted);
    if (res.ok && totalSetsCompleted > 0) {
      void gamification.onWorkoutCompleted(sessionId);
    }
    return res;
  };

  const activeNavLabel = showAuthPage
    ? t.nav.account
    : navItems.find((item) => item.id === activePage)?.label ?? t.nav.home;

  if (firebaseInitError) {
    return (
      <div
        dir={dir}
        className="relative flex min-h-dvh flex-col items-center justify-center bg-[#141418] px-5 py-10 text-[#f5f5f4]"
      >
        <AppBackground intensity="hero" />
        <div className="relative z-10 w-full max-w-md rounded-2xl border border-red-900/60 bg-[#18181f]/90 p-6 text-center shadow-[0_24px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:p-8">
          <p
            dir="ltr"
            className="font-display text-xl font-light tracking-[0.22em] text-[#f5f5f4]"
          >
            My <span className="font-medium text-red-600">Day</span>
          </p>
          <h1 className="mt-5 text-lg font-semibold text-white">{t.app.firebaseInitFailedTitle}</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-300">{firebaseInitError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-xl bg-red-600 px-5 text-sm font-medium text-white transition-colors hover:bg-red-500"
          >
            {t.common.reload}
          </button>
        </div>
      </div>
    );
  }

  if (showLanding) {
    return <LandingPage onEnter={handleEnterDashboard} />;
  }

  // Strict auth gate: nobody can enter the app before signing in or creating an account
  if (!firebaseAuth.authReady) {
    return (
      <div
        dir={dir}
        className="relative flex min-h-dvh flex-col items-center justify-center bg-[#141418] text-[#f5f5f4]"
      >
        <AppBackground intensity="hero" />
        <div className="relative z-10 flex flex-col items-center">
          <p dir="ltr" className="font-display text-2xl font-light tracking-[0.22em] drop-shadow-[0_6px_24px_rgba(0,0,0,0.75)]">
            My <span className="font-medium text-red-600">Day</span>
          </p>
          <div
            aria-label={t.app.checkingAccount}
            className="mt-6 h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-red-600"
          />
        </div>
      </div>
    );
  }

  if (!firebaseAuth.user) {
    return (
      <div dir={dir} className="relative min-h-dvh bg-[#141418] text-[#f5f5f4]">
        <AppBackground intensity="hero" />
        <div className="relative z-10">
          <AuthPage
            user={null}
            authReady={true}
            externalError={firebaseAuth.redirectError}
            onClearExternalError={firebaseAuth.clearRedirectError}
            onBackHome={handleAuthBackHome}
            onSignInGoogle={firebaseAuth.signInWithGoogle}
            onSignInEmail={firebaseAuth.signInWithEmail}
            onSignUpEmail={firebaseAuth.signUpWithEmail}
            onResetPassword={firebaseAuth.resetPassword}
            onSignOut={handleSignOut}
          />
        </div>
      </div>
    );
  }

  return (
    <div dir={dir} className="relative min-h-dvh bg-[var(--md-bg,#141418)] text-[#f5f5f4]">
      <AppBackground
        intensity={!showAuthPage && activePage === 'home' ? 'hero' : 'content'}
        offsetForSidebar={true}
        themeId={gamification.profile?.equippedTheme}
      />

      <Sidebar
        activePage={showAuthPage ? 'home' : activePage}
        onSelectPage={handleSelectPage}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        user={firebaseAuth.user}
        profile={gamification.profile}
        pendingFriendRequestsCount={gamification.incomingFriendRequests.length}
        pendingChallengesCount={pendingChallengeInvites.length}
        pendingStudyCount={pendingStudyInvites.length}
        claimableAchievementsCount={claimableAchievementsCount}
        onOpenAuth={handleOpenAuth}
        onSignOut={() => {
          void handleSignOut();
        }}
        hasActiveWorkout={hasActiveWorkout}
      />

      {/* Mobile Header */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0b0b0f]/90 px-3 backdrop-blur-2xl sm:px-4 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label={t.nav.openMenu}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-200 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <Menu className="h-5 w-5" />
        </button>

        <span className="flex items-center gap-2 truncate text-sm font-semibold tracking-wide text-[#f5f5f4] whitespace-nowrap">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--md-accent,#dc2626)] shadow-[0_0_8px_rgba(220,38,38,0.8)]" />
          {!showAuthPage && activePage === 'home' ? 'MY DAY' : activeNavLabel}
        </span>

        <div className="flex shrink-0 items-center gap-1">
          <LanguageSwitcher compact />
        </div>
      </header>

      <main className="relative z-10 min-h-[calc(100dvh-3.5rem)] lg:ms-64 lg:min-h-dvh">
        {showAuthPage ? (
          <div key="auth" className="page-enter">
            <AuthPage
              user={firebaseAuth.user}
              authReady={firebaseAuth.authReady}
              onBackHome={() => handleSelectPage('home')}
              onSignInGoogle={firebaseAuth.signInWithGoogle}
              onSignInEmail={firebaseAuth.signInWithEmail}
              onSignUpEmail={firebaseAuth.signUpWithEmail}
              onResetPassword={firebaseAuth.resetPassword}
              onSignOut={handleSignOut}
            />
          </div>
        ) : (
          <div key={activePage} className="page-enter">
            {activePage !== 'home' && tracker.loadError && (
              <div className="mx-auto max-w-5xl px-5 pt-4 sm:px-8">
                <div className="flex items-start justify-between gap-3 rounded-xl border border-red-900/60 bg-[#221215] px-4 py-3 text-sm text-red-200">
                  <span>
                    {t.app.loadDataError}: {tracker.loadError}
                  </span>
                  <button
                    type="button"
                    onClick={() => void tracker.refreshAll()}
                    className="text-xs font-medium text-white underline whitespace-nowrap"
                  >
                    {t.app.retry}
                  </button>
                </div>
              </div>
            )}

            {activePage === 'home' && (
              <HomePage
                todayStr={tracker.todayStr}
                photoURL={firebaseAuth.user.photoURL}
                profile={gamification.profile}
                habits={tracker.habits}
                completions={tracker.completions}
                workoutSessions={tracker.workoutSessions}
                studySessions={gamification.studySessions}
                streaks={gamification.streaks}
                pendingChallengeInvites={pendingChallengeInvites}
                pendingStudyInvites={pendingStudyInvites}
                claimableAchievementsCount={claimableAchievementsCount}
                onNavigate={handleSelectPage}
              />
            )}

            {activePage === 'habits' && (
              <HabitsPage
                todayStr={tracker.todayStr}
                habits={tracker.habits}
                habitNameMap={tracker.habitNameMap}
                completions={tracker.completions}
                loading={tracker.dataLoading}
                onCreateHabit={tracker.createHabit}
                onUpdateHabit={tracker.updateHabit}
                onDeleteHabit={tracker.deleteHabit}
                onToggleCompletion={handleToggleHabitCompletion}
              />
            )}

            {activePage === 'challenges' && (
              <ChallengesPage
                todayStr={tracker.todayStr}
                profile={gamification.profile}
                friends={gamification.friends}
                challenges={gamification.challenges}
                challengeInvites={gamification.challengeInvites}
                onCreateChallenge={gamification.createChallenge}
                onInviteFriend={gamification.inviteFriendToChallenge}
                onRespondInvite={gamification.respondChallengeInvite}
                onUpdateDraft={gamification.updateChallengeDraft}
                onStartChallenge={gamification.startChallenge}
                onRestartChallenge={gamification.restartChallenge}
                onCancelChallenge={gamification.cancelChallenge}
                onLeaveChallenge={gamification.leaveChallenge}
                onAwardReward={gamification.awardReward}
                onLoadPublicProfile={gamification.getPublicProfileByUid}
                onOpenProfile={(uid) => setViewingProfileUid(uid)}
                onNavigate={handleSelectPage}
              />
            )}

            {activePage === 'friends' && (
              <FriendsPage
                profile={gamification.profile}
                friends={gamification.friends}
                friendUids={gamification.friendUids}
                incomingRequests={gamification.incomingFriendRequests}
                outgoingRequests={gamification.outgoingFriendRequests}
                challenges={gamification.challenges}
                onSearchUsers={gamification.searchUsersByUsername}
                onSendRequest={gamification.sendFriendRequest}
                onRespondRequest={gamification.respondFriendRequest}
                onCancelRequest={gamification.cancelFriendRequest}
                onRemoveFriend={gamification.removeFriend}
                onOpenProfile={(uid) => setViewingProfileUid(uid)}
                onNavigate={handleSelectPage}
              />
            )}

            {activePage === 'study' && (
              <StudyPage
                todayStr={tracker.todayStr}
                profile={gamification.profile}
                studySessions={gamification.studySessions}
                studyRooms={gamification.studyRooms}
                studyInvites={gamification.studyInvites}
                studyStreak={gamification.streaks.study}
                onRecordSession={gamification.recordStudySession}
                onCreateRoom={gamification.createStudyRoom}
                onInviteToRoom={gamification.inviteToStudyRoom}
                onRespondInvite={gamification.respondStudyInvite}
                onLoadPublicProfile={gamification.getPublicProfileByUid}
                onOpenProfile={(uid) => setViewingProfileUid(uid)}
              />
            )}

            {activePage === 'workouts' && (
              <WorkoutsPage
                routines={tracker.routines}
                exercises={tracker.exercises}
                workoutSessions={tracker.workoutSessions}
                setLogs={tracker.setLogs}
                loading={tracker.dataLoading}
                onCreateRoutine={tracker.createRoutine}
                onUpdateRoutine={tracker.updateRoutine}
                onDeleteRoutine={tracker.deleteRoutine}
                onCreateExercise={tracker.createExercise}
                onUpdateExercise={tracker.updateExercise}
                onDeleteExercise={tracker.deleteExercise}
                onReorderExercises={tracker.reorderExercises}
                onStartSession={tracker.startWorkoutSession}
                onUpdateSession={tracker.updateWorkoutSession}
                onLogSet={tracker.logCompletedSet}
                onFinishSession={handleFinishWorkoutSession}
              />
            )}

            {activePage === 'progression' && (
              <ProgressionPage
                profile={gamification.profile}
                xpHistory={gamification.xpHistory}
                coinHistory={gamification.coinHistory}
                claims={gamification.claims}
                studySessions={gamification.studySessions}
                challenges={gamification.challenges}
                streaks={gamification.streaks}
                onNavigate={handleSelectPage}
              />
            )}

            {activePage === 'achievements' && (
              <AchievementsPage
                entries={gamification.achievementProgress}
                claims={gamification.claims}
                onClaim={gamification.claimAchievement}
              />
            )}

            {activePage === 'store' && (
              <StorePage
                profile={gamification.profile}
                inventory={gamification.inventory}
                ownedItemIds={gamification.ownedItemIds}
                claims={gamification.claims}
                onPurchase={gamification.purchaseStoreItem}
                onActivateBoost={gamification.activateBoost}
                onEquip={gamification.updateProfilePrefs}
              />
            )}

            {activePage === 'stats' && (
              <StatisticsPage
                todayStr={tracker.todayStr}
                habits={tracker.habits}
                completions={tracker.completions}
                workoutSessions={tracker.workoutSessions}
                setLogs={tracker.setLogs}
                loading={tracker.dataLoading}
                profile={gamification.profile}
                studySessions={gamification.studySessions}
                xpHistory={gamification.xpHistory}
                coinHistory={gamification.coinHistory}
                claims={gamification.claims}
                challenges={gamification.challenges}
                streaks={gamification.streaks}
              />
            )}

            {activePage === 'profile' && (
              <ProfilePage
                profile={gamification.profile}
                ownedItemIds={gamification.ownedItemIds}
                claims={gamification.claims}
                challenges={gamification.challenges}
                studySessions={gamification.studySessions}
                streaks={gamification.streaks}
                onCheckUsername={gamification.checkUsernameAvailability}
                onClaimUsername={gamification.claimUsername}
                onUploadPhoto={gamification.uploadProfilePhoto}
                onUpdateProfile={gamification.updateProfilePrefs}
                onSyncAuthProfile={firebaseAuth.updateAuthProfile}
                onNavigate={handleSelectPage}
              />
            )}

            {activePage === 'settings' && (
              <SettingsPage
                user={firebaseAuth.user}
                profile={gamification.profile}
                ownedItemIds={gamification.ownedItemIds}
                onCheckUsername={gamification.checkUsernameAvailability}
                onClaimUsername={gamification.claimUsername}
                onUpdatePrefs={gamification.updateProfilePrefs}
                onSyncAuthProfile={firebaseAuth.updateAuthProfile}
                onChangePassword={firebaseAuth.changePassword}
                onChangeEmail={firebaseAuth.changeEmail}
                onSendVerificationEmail={firebaseAuth.sendVerificationEmail}
                onResetPassword={firebaseAuth.resetPassword}
                onReloadUser={firebaseAuth.reloadUser}
                onSignOut={handleSignOut}
                onNavigate={handleSelectPage}
              />
            )}
          </div>
        )}
      </main>

      <SaveStatusBar
        status={tracker.saveStatus}
        message={tracker.saveMessage}
        onDismiss={tracker.clearSaveNotice}
      />

      <RewardToastStack
        toasts={gamification.toasts}
        onDismiss={gamification.dismissToast}
      />

      <UserProfileModal
        open={Boolean(viewingProfileUid)}
        targetUid={viewingProfileUid}
        currentUid={firebaseAuth.user.uid}
        isFriend={Boolean(viewingProfileUid && gamification.friendUids.has(viewingProfileUid))}
        hasOutgoingRequest={Boolean(
          viewingProfileUid && gamification.outgoingFriendRequests.some((r) => r.toUid === viewingProfileUid)
        )}
        hasIncomingRequest={Boolean(
          viewingProfileUid && gamification.incomingFriendRequests.some((r) => r.fromUid === viewingProfileUid)
        )}
        onClose={() => setViewingProfileUid(null)}
        onLoadProfile={gamification.getPublicProfileByUid}
        onSendFriendRequest={gamification.sendFriendRequest}
        onOpenOwnProfile={() => {
          setViewingProfileUid(null);
          handleSelectPage('profile');
        }}
      />
    </div>
  );
}
