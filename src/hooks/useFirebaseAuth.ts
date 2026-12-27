import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, firebaseInitError, googleProvider } from '../lib/firebase';
import { isSafeImageUrl, sanitizePublicDisplayName } from '../lib/gamification';
import { TRANSLATIONS, useLanguage, type Language } from '../lib/i18n';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  redirecting?: boolean;
}

const MAX_DISPLAY_NAME = 120;
const MAX_EMAIL = 254;
const MAX_PHOTO_URL = 1000;

function isInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function mapFirebaseAuthError(
  err: unknown,
  context: 'email' | 'google' | 'reset' = 'email',
  lang: Language = 'ar'
): string {
  const m = TRANSLATIONS[lang].firebaseAuthErrors;
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return m.invalidCredential;
    case 'auth/email-already-in-use':
      return m.emailInUse;
    case 'auth/weak-password':
      return m.weakPassword;
    case 'auth/invalid-email':
      return m.invalidEmail;
    case 'auth/missing-email':
      return m.missingEmail;
    case 'auth/missing-password':
      return m.missingPassword;
    case 'auth/user-disabled':
      return m.userDisabled;
    case 'auth/account-exists-with-different-credential':
      return m.differentCredential;
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return m.unauthorizedDomain(host);
    }
    case 'auth/too-many-requests':
      return m.tooManyRequests;
    case 'auth/popup-closed-by-user':
      return m.popupClosed;
    case 'auth/cancelled-popup-request':
      return m.popupCancelled;
    case 'auth/popup-blocked':
      return m.popupBlocked;
    case 'auth/operation-not-allowed':
      return context === 'google' ? m.googleNotAllowed : m.emailNotAllowed;
    case 'auth/requires-recent-login':
      return lang === 'en'
        ? 'For security, please verify your current password or sign in again before making this change.'
        : 'لأسباب أمنية، يرجى إعادة التحقق من كلمة المرور الحالية أو تسجيل الدخول مجدداً قبل تنفيذ هذا التغيير.';
    case 'auth/network-request-failed':
      return m.networkFailed;
    case 'auth/invalid-api-key':
      return m.invalidApiKey;
    default:
      return err instanceof Error ? err.message : m.unexpected;
  }
}

async function syncUserProfileSafe(
  user: User,
  provider: 'google.com' | 'password',
  explicitName?: string
): Promise<void> {
  if (!db) return;
  const ref = doc(db, 'users', user.uid);
  const email = (user.email ?? '').slice(0, MAX_EMAIL);
  const displayName = sanitizePublicDisplayName(explicitName ?? user.displayName, 'Player').slice(
    0,
    MAX_DISPLAY_NAME
  );
  const photoURL = user.photoURL && isSafeImageUrl(user.photoURL) ? user.photoURL.slice(0, MAX_PHOTO_URL) : null;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        photoURL,
        provider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email,
        displayName: displayName || (snap.data().displayName as string) || '',
        photoURL,
        provider,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Firestore profile sync skipped:', err instanceof Error ? err.message : String(err));
  }
}

export function useFirebaseAuth() {
  const { lang, t } = useLanguage();
  const langRef = useRef(lang);
  langRef.current = lang;
  const tRef = useRef(t);
  tRef.current = t;

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(Boolean(firebaseInitError || !auth));
  const [redirectError, setRedirectError] = useState<string | null>(null);

  useEffect(() => {
    if (firebaseInitError || !auth) {
      setAuthReady(true);
      return;
    }

    let active = true;

    void getRedirectResult(auth)
      .then((result) => {
        if (!active || !result?.user) return;
        const usedGoogle = result.user.providerData.some((p) => p.providerId === 'google.com');
        void syncUserProfileSafe(result.user, usedGoogle ? 'google.com' : 'password');
      })
      .catch((err) => {
        if (!active) return;
        setRedirectError(mapFirebaseAuthError(err, 'google', langRef.current));
      });

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const clearRedirectError = useCallback(() => {
    setRedirectError(null);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<AuthActionResult> => {
    if (firebaseInitError || !auth) {
      return { ok: false, error: firebaseInitError ?? tRef.current.app.firebaseNotReady };
    }
    setRedirectError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await syncUserProfileSafe(cred.user, 'google.com');
      return { ok: true };
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-blocked' && !isInIframe()) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return { ok: true, redirecting: true };
        } catch (redirectErr) {
          return { ok: false, error: mapFirebaseAuthError(redirectErr, 'google', langRef.current) };
        }
      }
      return { ok: false, error: mapFirebaseAuthError(err, 'google', langRef.current) };
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<AuthActionResult> => {
    if (firebaseInitError || !auth) {
      return { ok: false, error: firebaseInitError ?? tRef.current.app.firebaseNotReady };
    }
    setRedirectError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await syncUserProfileSafe(cred.user, 'password');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err, 'email', langRef.current) };
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string): Promise<AuthActionResult> => {
      if (firebaseInitError || !auth) {
        return { ok: false, error: firebaseInitError ?? tRef.current.app.firebaseNotReady };
      }
      setRedirectError(null);
      try {
        const cleanName = name.trim().slice(0, MAX_DISPLAY_NAME);
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (cleanName) {
          try {
            await updateProfile(cred.user, { displayName: cleanName });
          } catch {
            // Profile display name update is non-critical
          }
        }
        await syncUserProfileSafe(cred.user, 'password', cleanName);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err, 'email', langRef.current) };
      }
    },
    []
  );

  const resetPassword = useCallback(async (email: string): Promise<AuthActionResult> => {
    if (firebaseInitError || !auth) {
      return { ok: false, error: firebaseInitError ?? tRef.current.app.firebaseNotReady };
    }
    setRedirectError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err, 'reset', langRef.current) };
    }
  }, []);

  const updateAuthProfile = useCallback(
    async (patch: { displayName?: string; photoURL?: string | null }): Promise<AuthActionResult> => {
      if (firebaseInitError || !auth?.currentUser) {
        return { ok: false, error: firebaseInitError ?? tRef.current.app.firebaseNotReady };
      }
      try {
        const current = auth.currentUser;
        const payload: { displayName?: string; photoURL?: string | null } = {};
        if (patch.displayName !== undefined) {
          payload.displayName = sanitizePublicDisplayName(patch.displayName, 'Player').slice(0, MAX_DISPLAY_NAME);
        }
        if (patch.photoURL !== undefined) {
          payload.photoURL = patch.photoURL && isSafeImageUrl(patch.photoURL) ? patch.photoURL.slice(0, MAX_PHOTO_URL) : '';
        }
        await updateProfile(current, payload);
        if (db) {
          const userUpdate: Record<string, unknown> = { updatedAt: serverTimestamp() };
          if (patch.displayName !== undefined) userUpdate.displayName = payload.displayName;
          if (patch.photoURL !== undefined) userUpdate.photoURL = payload.photoURL || null;
          await updateDoc(doc(db, 'users', current.uid), userUpdate).catch(() => undefined);
        }
        setUser(auth.currentUser);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err, 'email', langRef.current) };
      }
    },
    []
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<AuthActionResult> => {
      if (firebaseInitError || !auth?.currentUser) {
        return { ok: false, error: firebaseInitError ?? tRef.current.app.firebaseNotReady };
      }
      const current = auth.currentUser;
      const hasPasswordProvider = current.providerData.some((p) => p.providerId === 'password');
      if (!hasPasswordProvider || !current.email) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'This account signs in with Google. Manage your password in your Google account or send a password reset email.'
              : 'هذا الحساب مرتبط بـ Google. يمكنك إدارة كلمة المرور من حساب Google أو إرسال رابط إعادة تعيين.',
        };
      }
      if (!currentPassword) {
        return {
          ok: false,
          error: langRef.current === 'en' ? 'Enter your current password.' : 'أدخل كلمة المرور الحالية.',
        };
      }
      if (newPassword.length < 6) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'New password must be at least 6 characters.'
              : 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.',
        };
      }
      try {
        const cred = EmailAuthProvider.credential(current.email, currentPassword);
        await reauthenticateWithCredential(current, cred);
        await updatePassword(current, newPassword);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err, 'email', langRef.current) };
      }
    },
    []
  );

  const changeEmail = useCallback(
    async (newEmail: string, currentPassword?: string): Promise<AuthActionResult> => {
      if (firebaseInitError || !auth?.currentUser) {
        return { ok: false, error: firebaseInitError ?? tRef.current.app.firebaseNotReady };
      }
      const cleanEmail = newEmail.trim();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return {
          ok: false,
          error: langRef.current === 'en' ? 'Enter a valid email address.' : 'أدخل بريداً إلكترونياً صالحاً.',
        };
      }
      const current = auth.currentUser;
      if (current.email?.toLowerCase() === cleanEmail.toLowerCase()) {
        return {
          ok: false,
          error:
            langRef.current === 'en'
              ? 'That is already your current email address.'
              : 'هذا هو بريدك الإلكتروني الحالي بالفعل.',
        };
      }
      try {
        const hasPasswordProvider = current.providerData.some((p) => p.providerId === 'password');
        const hasGoogleProvider = current.providerData.some((p) => p.providerId === 'google.com');
        if (hasPasswordProvider && current.email) {
          if (!currentPassword) {
            return {
              ok: false,
              error:
                langRef.current === 'en'
                  ? 'Enter your current password to confirm your email change.'
                  : 'أدخل كلمة المرور الحالية لتأكيد تغيير البريد الإلكتروني.',
            };
          }
          const cred = EmailAuthProvider.credential(current.email, currentPassword);
          await reauthenticateWithCredential(current, cred);
        } else if (hasGoogleProvider) {
          await reauthenticateWithPopup(current, googleProvider);
        }
        await verifyBeforeUpdateEmail(current, cleanEmail);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err, 'email', langRef.current) };
      }
    },
    []
  );

  const sendVerificationEmail = useCallback(async (): Promise<AuthActionResult> => {
    if (firebaseInitError || !auth?.currentUser) {
      return { ok: false, error: firebaseInitError ?? tRef.current.app.firebaseNotReady };
    }
    try {
      await sendEmailVerification(auth.currentUser);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err, 'email', langRef.current) };
    }
  }, []);

  const reloadUser = useCallback(async (): Promise<void> => {
    if (!auth?.currentUser) return;
    try {
      await auth.currentUser.reload();
      setUser(auth.currentUser);
    } catch {
      // ignore
    }
  }, []);

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (firebaseInitError || !auth) {
      return { ok: false, error: firebaseInitError ?? tRef.current.app.firebaseNotReady };
    }
    setRedirectError(null);
    try {
      await firebaseSignOut(auth);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : tRef.current.auth.errSignOutFailed };
    }
  }, []);

  return {
    user,
    authReady,
    redirectError,
    clearRedirectError,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    updateAuthProfile,
    changePassword,
    changeEmail,
    sendVerificationEmail,
    reloadUser,
    signOut,
  };
}
