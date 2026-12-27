import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Shield,
  User as UserIcon,
  Volume2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { getSoundPreferences, saveSoundPreferences } from '../lib/sound';
import { playSoundPack } from '../lib/themes';
import { looksLikeEmail, STORE_ITEMS, validateUsernameInput } from '../lib/gamification';
import { useLanguage } from '../lib/i18n';
import { AvatarWithFrame } from '../components/AvatarWithFrame';
import type { PageId } from '../types/database';
import type { PlayerProfile } from '../types/gamification';

interface ActionResult {
  ok: boolean;
  error?: string;
}

interface SettingsPageProps {
  user: User | null;
  profile: PlayerProfile | null;
  ownedItemIds: Set<string>;
  onCheckUsername: (
    raw: string
  ) => Promise<{
    ok: boolean;
    available: boolean;
    displayUsername: string;
    normalized: string;
    error?: string;
  }>;
  onClaimUsername: (raw: string) => Promise<ActionResult>;
  onUpdatePrefs: (
    patch: Partial<
      Pick<
        PlayerProfile,
        | 'displayName'
        | 'profileVisibility'
        | 'equippedSound'
        | 'equippedTheme'
        | 'equippedAccent'
      >
    >
  ) => Promise<ActionResult>;
  onSyncAuthProfile: (patch: {
    displayName?: string;
    photoURL?: string | null;
  }) => Promise<ActionResult>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<ActionResult>;
  onChangeEmail: (newEmail: string, currentPassword?: string) => Promise<ActionResult>;
  onSendVerificationEmail: () => Promise<ActionResult>;
  onResetPassword: (email: string) => Promise<ActionResult>;
  onReloadUser: () => Promise<void>;
  onSignOut: () => Promise<ActionResult>;
  onNavigate: (page: PageId) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  user,
  profile,
  ownedItemIds,
  onCheckUsername,
  onClaimUsername,
  onUpdatePrefs,
  onSyncAuthProfile,
  onChangePassword,
  onChangeEmail,
  onSendVerificationEmail,
  onResetPassword,
  onReloadUser,
  onSignOut,
  onNavigate,
}) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [identitySaving, setIdentitySaving] = useState(false);
  const [checkingHandle, setCheckingHandle] = useState(false);
  const [handleStatus, setHandleStatus] = useState<{ tone: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [soundPrefs, setSoundPrefs] = useState(() => getSoundPreferences());

  // Security: Change password
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Security: Change email
  const [newEmail, setNewEmail] = useState('');
  const [emailPw, setEmailPw] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Email verification & reset
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName ?? '');
    setUsername(profile?.username ?? '');
    setHandleStatus(null);
  }, [profile?.displayName, profile?.username]);

  if (!profile) return null;

  const hasPasswordProvider = Boolean(user?.providerData.some((p) => p.providerId === 'password'));
  const hasGoogleProvider = Boolean(user?.providerData.some((p) => p.providerId === 'google.com'));
  const ownedSounds = STORE_ITEMS.filter((i) => i.soundId && ownedItemIds.has(i.id));

  const handleCheckUsername = async () => {
    const check = validateUsernameInput(username, lang);
    if (!check.ok) {
      setHandleStatus({
        tone: 'err',
        text: check.error ?? (ar ? 'اسم مستخدم غير صالح.' : 'Invalid username.'),
      });
      return;
    }
    setCheckingHandle(true);
    setHandleStatus(null);
    const res = await onCheckUsername(username);
    setCheckingHandle(false);
    if (!res.ok) {
      setHandleStatus({ tone: 'err', text: res.error ?? (ar ? 'تعذر التحقق.' : 'Check failed.') });
      return;
    }
    if (res.available) {
      setHandleStatus({
        tone: 'ok',
        text: ar ? `@${res.displayUsername} متاح!` : `@${res.displayUsername} is available!`,
      });
    } else {
      setHandleStatus({
        tone: 'err',
        text: ar
          ? `@${res.displayUsername} مستخدم بالفعل.`
          : `@${res.displayUsername} is already taken.`,
      });
    }
  };

  const saveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanName = displayName.trim().slice(0, 120);
    if (!cleanName) {
      setFeedback({ tone: 'err', text: ar ? 'أدخل الاسم المعروض.' : 'Display name cannot be empty.' });
      return;
    }
    if (looksLikeEmail(cleanName)) {
      setFeedback({
        tone: 'err',
        text: ar
          ? 'لا يُسمح باستخدام البريد الإلكتروني كاسم عام.'
          : 'Email addresses cannot be used as your public Display Name.',
      });
      return;
    }

    setIdentitySaving(true);
    try {
      const trimmedUser = username.trim().replace(/^@+/, '');
      if (trimmedUser && trimmedUser !== (profile.username ?? '')) {
        const uRes = await onClaimUsername(trimmedUser);
        if (!uRes.ok) {
          setFeedback({
            tone: 'err',
            text: uRes.error ?? (ar ? 'فشل تحديث اسم المستخدم.' : 'Username update failed.'),
          });
          return;
        }
      }
      const res = await onUpdatePrefs({ displayName: cleanName });
      if (!res.ok) {
        setFeedback({ tone: 'err', text: res.error ?? (ar ? 'تعذر الحفظ.' : 'Failed to save.') });
        return;
      }
      await onSyncAuthProfile({ displayName: cleanName }).catch(() => undefined);
      setHandleStatus(null);
      setFeedback({ tone: 'ok', text: ar ? 'تم حفظ الهوية بنجاح.' : 'Identity settings saved.' });
    } finally {
      setIdentitySaving(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (newPw.length < 6) {
      setPwMsg({
        tone: 'err',
        text: ar
          ? 'يجب أن تكون كلمة المرور الجديدة 6 أحرف على الأقل.'
          : 'New password must be at least 6 characters.',
      });
      return;
    }
    if (newPw !== confirmPw) {
      setPwMsg({ tone: 'err', text: ar ? 'كلمتا المرور غير متطابقتين.' : 'New passwords do not match.' });
      return;
    }
    setPwBusy(true);
    const res = await onChangePassword(currentPw, newPw);
    setPwBusy(false);
    if (res.ok) {
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setPwMsg({ tone: 'ok', text: ar ? 'تم تحديث كلمة المرور بنجاح.' : 'Password updated successfully.' });
    } else {
      setPwMsg({
        tone: 'err',
        text: res.error ?? (ar ? 'تعذر تغيير كلمة المرور.' : 'Password update failed.'),
      });
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailMsg(null);
    setEmailBusy(true);
    const res = await onChangeEmail(newEmail, hasPasswordProvider ? emailPw : undefined);
    setEmailBusy(false);
    if (res.ok) {
      const sentTo = newEmail.trim();
      setNewEmail('');
      setEmailPw('');
      setEmailMsg({
        tone: 'ok',
        text: ar
          ? `تم إرسال رابط تأكيد إلى ${sentTo}. افتحه لإكمال تغيير البريد الإلكتروني.`
          : `Verification link sent to ${sentTo}. Confirm it from your inbox to finish updating your email.`,
      });
    } else {
      setEmailMsg({
        tone: 'err',
        text: res.error ?? (ar ? 'تعذر تحديث البريد الإلكتروني.' : 'Email update failed.'),
      });
    }
  };

  const handleSendVerification = async () => {
    setVerifyMsg(null);
    setVerifyBusy(true);
    const res = await onSendVerificationEmail();
    setVerifyBusy(false);
    setVerifyMsg(
      res.ok
        ? { tone: 'ok', text: ar ? 'تم إرسال رسالة تأكيد البريد الإلكتروني.' : 'Verification email sent.' }
        : { tone: 'err', text: res.error ?? (ar ? 'تعذر إرسال الرابط.' : 'Failed to send verification email.') }
    );
  };

  const handleSendResetLink = async () => {
    if (!user?.email) return;
    setPwMsg(null);
    setResetBusy(true);
    const res = await onResetPassword(user.email);
    setResetBusy(false);
    setPwMsg(
      res.ok
        ? {
            tone: 'ok',
            text: ar
              ? `تم إرسال رابط إعادة تعيين كلمة المرور إلى ${user.email}.`
              : `Password reset link sent to ${user.email}.`,
          }
        : { tone: 'err', text: res.error ?? (ar ? 'تعذر إرسال الرابط.' : 'Failed to send reset link.') }
    );
  };

  const sectionLinks = [
    { id: 'settings-identity', label: ar ? 'الهوية والخصوصية' : 'Identity & Privacy' },
    { id: 'settings-email', label: ar ? 'البريد الإلكتروني' : 'Email & Verification' },
    { id: 'settings-password', label: ar ? 'كلمة المرور' : 'Password & Security' },
    { id: 'settings-audio', label: ar ? 'الصوت' : 'Audio' },
    { id: 'settings-session', label: ar ? 'الجلسة' : 'Session' },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.09] pb-6">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-400">
            {ar ? 'التفضيلات والأمان' : 'Preferences'}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {ar ? 'إعدادات الحساب' : 'Account Settings'}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            {ar
              ? 'إدارة هويتك العامة، أمان الحساب، الخصوصية، وإعدادات الصوت.'
              : 'Manage your public identity, account security, privacy, and audio settings.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('profile')}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.14] bg-white/[0.04] px-4 text-xs font-medium text-white transition-colors hover:border-[var(--md-accent,#dc2626)] hover:bg-white/[0.08] whitespace-nowrap"
        >
          <UserIcon className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
          <span>{ar ? 'تعديل الملف الشخصي الكامل' : 'Open Profile Editor'}</span>
        </button>
      </header>

      {feedback && (
        <div
          className={`mt-5 rounded-xl border px-4 py-3 text-sm ${
            feedback.tone === 'ok'
              ? 'border-white/[0.2] bg-white/[0.06] text-white'
              : 'border-red-600/45 bg-red-950/35 text-red-100'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Two-Column Grouped Preference Architecture */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Sticky Anchor Index */}
        <aside className="hidden lg:block lg:col-span-3">
          <nav className="sticky top-8 space-y-1 border-s border-white/[0.08] ps-3">
            {sectionLinks.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                className="block rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.04] hover:text-white"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </aside>

        {/* Hairline-separated Preference Sections */}
        <div className="space-y-10 lg:col-span-9 divide-y divide-white/[0.09]">
          {/* Identity & Visibility */}
          <form id="settings-identity" onSubmit={(e) => void saveIdentity(e)} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Shield className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                {ar ? 'الهوية والخصوصية' : 'Identity & Privacy'}
              </h2>
              <div className="flex items-center gap-2.5">
                <AvatarWithFrame
                  displayName={profile.displayName}
                  photoURL={profile.photoURL}
                  avatarId={profile.equippedAvatar}
                  frameId={profile.equippedFrame}
                  size="sm"
                />
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="text-xs font-medium text-zinc-300 underline decoration-white/25 underline-offset-4 hover:text-white"
                >
                  {ar ? 'تغيير الصورة أو الإطار' : 'Change photo or frame'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">
                  {ar ? 'الاسم المعروض (يظهر للجميع)' : 'Display Name (public)'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="focus-crimson h-10 w-full rounded-xl border border-white/[0.12] bg-[#0e0e12] px-3.5 text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">
                  {ar ? 'اسم المستخدم الفريد (للبحث عن الأصدقاء)' : 'Unique Username (for friend search)'}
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
                    placeholder="my_handle"
                    className="focus-crimson h-10 flex-1 rounded-xl border border-white/[0.12] bg-[#0e0e12] px-3.5 font-mono text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={checkingHandle || !username.trim()}
                    onClick={() => void handleCheckUsername()}
                    className="h-10 shrink-0 rounded-xl border border-white/[0.14] bg-white/[0.04] px-3.5 text-xs text-zinc-200 hover:bg-white/[0.09] disabled:opacity-40"
                  >
                    {checkingHandle ? '...' : ar ? 'تحقق' : 'Check'}
                  </button>
                </div>
                {handleStatus && (
                  <p className={`mt-1 text-xs ${handleStatus.tone === 'ok' ? 'text-white' : 'text-red-400'}`}>
                    {handleStatus.text}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 text-sm text-zinc-200">
                <Eye className="h-4 w-4 text-zinc-400" />
                <span>{ar ? 'ظهور الملف الشخصي للبحث والأصدقاء' : 'Profile visibility'}</span>
              </div>
              <div className="flex rounded-xl border border-white/[0.1] bg-[#0e0e12] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => void onUpdatePrefs({ profileVisibility: 'public' })}
                  className={`rounded-lg px-3.5 py-1.5 font-medium ${
                    profile.profileVisibility === 'public'
                      ? 'bg-[var(--md-accent,#dc2626)] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {ar ? 'عام' : 'Public'}
                </button>
                <button
                  type="button"
                  onClick={() => void onUpdatePrefs({ profileVisibility: 'private' })}
                  className={`rounded-lg px-3.5 py-1.5 font-medium ${
                    profile.profileVisibility === 'private'
                      ? 'bg-[var(--md-accent,#dc2626)] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {ar ? 'خاص' : 'Private'}
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={identitySaving}
                className="btn-crimson rounded-xl px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {identitySaving ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : ar ? 'حفظ التغييرات' : 'Save Changes'}
              </button>
            </div>
          </form>

          {/* Email & Verification */}
          <section id="settings-email" className="space-y-5 pt-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Mail className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                {ar ? 'البريد الإلكتروني والتحقق' : 'Email & Verification'}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                {hasGoogleProvider && <span>Google</span>}
                {hasGoogleProvider && hasPasswordProvider && <span aria-hidden="true">·</span>}
                {hasPasswordProvider && <span>{ar ? 'كلمة مرور' : 'Email & Password'}</span>}
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#101014] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs text-zinc-400">
                  {ar ? 'البريد الإلكتروني الحالي (خاص بك فقط)' : 'Current Email (private)'}
                </p>
                <p className="mt-0.5 truncate font-mono text-sm text-white" dir="ltr">
                  {user?.email ?? '—'}
                </p>
                <p
                  className={`mt-1 inline-flex items-center gap-1.5 text-xs ${
                    user?.emailVerified ? 'text-white' : 'text-[var(--md-accent,#dc2626)]'
                  }`}
                >
                  {user?.emailVerified ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{ar ? 'موثّق' : 'Verified'}</span>
                    </>
                  ) : (
                    <span>{ar ? 'غير موثّق بعد' : 'Not verified yet'}</span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!user?.emailVerified && (
                  <button
                    type="button"
                    disabled={verifyBusy}
                    onClick={() => void handleSendVerification()}
                    className="h-9 rounded-xl border border-white/[0.14] bg-white/[0.06] px-3.5 text-xs font-medium text-white hover:bg-white/[0.12] disabled:opacity-50"
                  >
                    {verifyBusy ? '...' : ar ? 'إرسال رابط التحقق' : 'Send Verification'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onReloadUser()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.12] px-3.5 text-xs text-zinc-300 hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{ar ? 'تحديث الحالة' : 'Refresh'}</span>
                </button>
              </div>
            </div>

            {verifyMsg && (
              <p className={`text-xs ${verifyMsg.tone === 'ok' ? 'text-white' : 'text-red-400'}`}>
                {verifyMsg.text}
              </p>
            )}

            <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3 pt-2">
              <h3 className="text-xs font-semibold text-zinc-200">
                {ar ? 'تغيير البريد الإلكتروني' : 'Update Email Address'}
              </h3>
              <p className="text-xs text-zinc-400">
                {hasPasswordProvider
                  ? ar
                    ? 'يتطلب إعادة إدخال كلمة المرور الحالية، ثم تأكيد الرابط المرسل للبريد الجديد.'
                    : 'Requires your current password for re-authentication and confirmation via the new inbox.'
                  : ar
                    ? 'سيُطلب منك إعادة تسجيل الدخول عبر Google ثم تأكيد الرابط المرسل للبريد الجديد.'
                    : 'You will be asked to re-authenticate with Google and confirm the link sent to your new email.'}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={ar ? 'البريد الإلكتروني الجديد' : 'New email address'}
                  className="focus-crimson h-10 rounded-xl border border-white/[0.12] bg-[#0e0e12] px-3.5 text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                />
                {hasPasswordProvider && (
                  <input
                    type="password"
                    required
                    value={emailPw}
                    onChange={(e) => setEmailPw(e.target.value)}
                    placeholder={ar ? 'كلمة المرور الحالية' : 'Current password'}
                    className="focus-crimson h-10 rounded-xl border border-white/[0.12] bg-[#0e0e12] px-3.5 text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                  />
                )}
              </div>
              {emailMsg && (
                <p className={`text-xs ${emailMsg.tone === 'ok' ? 'text-white' : 'text-red-400'}`}>
                  {emailMsg.text}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={emailBusy || !newEmail.trim()}
                  className="h-9 rounded-xl border border-white/[0.16] bg-white/[0.06] px-4 text-xs font-medium text-white hover:bg-white/[0.12] disabled:opacity-40"
                >
                  {emailBusy ? '...' : ar ? 'إرسال رابط تغيير البريد' : 'Send Email Change Link'}
                </button>
              </div>
            </form>
          </section>

          {/* Password Management */}
          <section id="settings-password" className="space-y-4 pt-10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <KeyRound className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                {ar ? 'كلمة المرور والأمان' : 'Password & Security'}
              </h2>
              {user?.email && (
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => void handleSendResetLink()}
                  className="text-xs text-zinc-300 underline decoration-white/25 underline-offset-4 hover:text-white disabled:opacity-40"
                >
                  {resetBusy
                    ? '...'
                    : ar
                      ? 'إرسال رابط إعادة تعيين كلمة المرور'
                      : 'Send password reset email'}
                </button>
              )}
            </div>

            {hasPasswordProvider ? (
              <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="password"
                    required
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    placeholder={ar ? 'كلمة المرور الحالية' : 'Current password'}
                    className="focus-crimson h-10 rounded-xl border border-white/[0.12] bg-[#0e0e12] px-3.5 text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder={ar ? 'كلمة المرور الجديدة' : 'New password'}
                    className="focus-crimson h-10 rounded-xl border border-white/[0.12] bg-[#0e0e12] px-3.5 text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                    placeholder={ar ? 'تأكيد كلمة المرور' : 'Confirm new password'}
                    className="focus-crimson h-10 rounded-xl border border-white/[0.12] bg-[#0e0e12] px-3.5 text-sm text-white focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
                  />
                </div>
                {pwMsg && (
                  <p className={`text-xs ${pwMsg.tone === 'ok' ? 'text-white' : 'text-red-400'}`}>
                    {pwMsg.text}
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={pwBusy || !currentPw || !newPw || !confirmPw}
                    className="btn-crimson inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{pwBusy ? '...' : ar ? 'تحديث كلمة المرور' : 'Update Password'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2">
                <p className="text-xs leading-relaxed text-zinc-400">
                  {ar
                    ? 'حسابك يسجّل الدخول عبر Google. يمكنك إدارة كلمة المرور مباشرة من إعدادات حساب Google أو إرسال رابط إعادة تعيين أعلاه.'
                    : 'Your account uses Google Sign-In. Manage your password in your Google account settings, or use the password reset link above.'}
                </p>
                {pwMsg && (
                  <p className={`text-xs ${pwMsg.tone === 'ok' ? 'text-white' : 'text-red-400'}`}>
                    {pwMsg.text}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Audio Settings */}
          <section id="settings-audio" className="space-y-5 pt-10">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Volume2 className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
              {ar ? 'إعدادات الصوت' : 'Sound Settings'}
            </h2>
            <label className="flex cursor-pointer items-center justify-between text-sm text-zinc-200">
              <span>
                {ar ? 'تفعيل أصوات المؤقتات والتأثيرات' : 'Enable timer & sound effects'}
              </span>
              <input
                type="checkbox"
                checked={soundPrefs.enabled}
                onChange={(e) => {
                  const next = saveSoundPreferences({ ...soundPrefs, enabled: e.target.checked });
                  setSoundPrefs(next);
                }}
                className="h-4 w-4 accent-red-600"
              />
            </label>
            <div className="flex items-center gap-3">
              <span className="text-xs text-zinc-400">{ar ? 'مستوى الصوت' : 'Volume'}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={soundPrefs.volume}
                onChange={(e) => {
                  const next = saveSoundPreferences({ ...soundPrefs, volume: Number(e.target.value) });
                  setSoundPrefs(next);
                }}
                className="flex-1 accent-red-600"
              />
              <span className="w-10 text-end font-mono text-xs tabular-nums text-zinc-300">
                {Math.round(soundPrefs.volume * 100)}%
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {ownedSounds.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (!s.soundId) return;
                    playSoundPack(s.soundId, true);
                    void onUpdatePrefs({ equippedSound: s.soundId });
                  }}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs transition-colors ${
                    profile.equippedSound === s.soundId
                      ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent-soft,rgba(220,38,38,0.14))] text-white'
                      : 'border-white/[0.1] bg-[#0e0e12] text-zinc-300 hover:text-white'
                  }`}
                >
                  {s.imageUrl && (
                    <img src={s.imageUrl} alt="" aria-hidden="true" className="h-4 w-4 object-contain" />
                  )}
                  {ar ? s.nameAr : s.nameEn}
                </button>
              ))}
            </div>
          </section>

          {/* Session / Sign Out */}
          <section
            id="settings-session"
            className="flex flex-wrap items-center justify-between gap-4 pt-10"
          >
            <div>
              <h2 className="text-base font-semibold text-white">{ar ? 'الجلسة' : 'Session'}</h2>
              <p className="mt-1 text-xs text-zinc-400">
                {ar
                  ? 'تسجيل الخروج من حسابك على هذا الجهاز.'
                  : 'Sign out of your My Day account on this device.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-red-600/45 bg-red-950/35 px-5 text-xs font-semibold text-red-200 transition-colors hover:bg-red-900/50 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
              <span>{ar ? 'تسجيل الخروج' : 'Sign Out'}</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
