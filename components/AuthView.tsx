import React, { useState } from 'react';
import { User } from '../types';
import { motion, AnimatePresence } from 'framer-motion';
import { auth, isFirebaseConfigured } from '../firebase';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  updateProfile 
} from 'firebase/auth';
import { Logo } from './Logo';
import { useLanguage } from './LanguageContext';
import { useTranslation } from '../i18n';

interface AuthViewProps {
  onLogin: (user: User) => void;
  onKeySelected: () => void;
  isUserLoggedIn: boolean;
  isKeySelected: boolean;
  user?: User | null;
}

const AuthView: React.FC<AuthViewProps> = ({ onLogin, onKeySelected, isUserLoggedIn, isKeySelected, user }) => {
  const [isLogin, setIsLogin] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  
  const { language, setLanguage, isRTL } = useLanguage();
  const { t } = useTranslation(language);

  const handleGoogleSignIn = async () => {
    if (!isFirebaseConfigured) {
      setAuthError(isRTL
        ? "מפתח ה-API של Firebase חסר. יש להגדיר VITE_FIREBASE_API_KEY בהגדרות הסביבה (Secrets) ולבנות מחדש."
        : "Firebase API key is not configured. Please set VITE_FIREBASE_API_KEY in your environment variables / secrets and redeploy.");
      return;
    }
    setIsLoading(true);
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      const fbUser = result.user;
      
      const userProfile: User = {
        id: fbUser.uid,
        email: fbUser.email || 'traveler@wandererlust.ai',
        firstName: fbUser.displayName?.split(' ')[0] || (isRTL ? 'מטייל' : 'Traveler'),
        lastName: fbUser.displayName?.split(' ').slice(1).join(' ') || '',
        interests: [],
        ...(fbUser.photoURL ? { avatar: fbUser.photoURL } : { avatar: `https://picsum.photos/seed/${fbUser.uid}/100` }),
        preferredLanguage: language
      };

      onLogin(userProfile);
    } catch (error: any) {
      console.error("Google sign in error", error);
      const code = error?.code || '';
      if (code === 'auth/popup-blocked') {
        setAuthError(isRTL 
          ? "החלון הקופץ נחסם על ידי הדפדפן. אנא אפשר חלונות קופצים בדפדפן ונסה שוב." 
          : "The sign-in popup was blocked by your browser. Please allow popups for this site and try again.");
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(isRTL 
          ? "ההתחברות בוטלה (החלון הקופץ נסגר)." 
          : "Sign-in cancelled: popup was closed.");
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(isRTL 
          ? `הדומיין הנוכחי (${window.location.hostname}) אינו מורשה ב-Firebase Auth. יש להוסיפו ב-Firebase Console -> Authentication -> Settings -> Authorized Domains.` 
          : `Domain (${window.location.hostname}) is not authorized in Firebase Console -> Authentication -> Settings -> Authorized Domains.`);
      } else {
        const detail = code ? ` (${code})` : '';
        setAuthError(
          (error?.message || (isRTL ? "נכשל להתחבר עם גוגל. אנא נסה שוב." : "Failed to sign in with Google. Please try again.")) + detail
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFirebaseConfigured) {
      setAuthError(isRTL
        ? "מפתח ה-API של Firebase חסר. יש להגדיר VITE_FIREBASE_API_KEY בהגדרות הסביבה (Secrets) ולבנות מחדש."
        : "Firebase API key is not configured. Please set VITE_FIREBASE_API_KEY in your environment variables / secrets and redeploy.");
      return;
    }
    setIsLoading(true);
    setAuthError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setAuthError(isRTL ? "נא להזין אימייל וסיסמה." : "Please enter both email and password.");
      setIsLoading(false);
      return;
    }

    try {
      if (isLogin) {
        const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
        const fbUser = result.user;
        const userProfile: User = {
          id: fbUser.uid,
          email: fbUser.email || cleanEmail,
          firstName: fbUser.displayName?.split(' ')[0] || cleanEmail.split('@')[0] || (isRTL ? 'נווד' : 'Nomad'),
          lastName: fbUser.displayName?.split(' ').slice(1).join(' ') || (isRTL ? 'מגלה ארצות' : 'Explorer'),
          interests: [],
          ...(fbUser.photoURL ? { avatar: fbUser.photoURL } : { avatar: `https://picsum.photos/seed/${encodeURIComponent(cleanEmail)}/100` }),
          preferredLanguage: language
        };
        onLogin(userProfile);
      } else {
        const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const fbUser = result.user;
        const defaultFirstName = cleanEmail.split('@')[0] || (isRTL ? 'נווד' : 'Nomad');
        const defaultLastName = isRTL ? 'מגלה ארצות' : 'Explorer';
        try {
          await updateProfile(fbUser, {
            displayName: `${defaultFirstName} ${defaultLastName}`
          });
        } catch (profileErr) {
          console.warn("Could not update displayName", profileErr);
        }
        const userProfile: User = {
          id: fbUser.uid,
          email: fbUser.email || cleanEmail,
          firstName: defaultFirstName,
          lastName: defaultLastName,
          interests: [],
          avatar: `https://picsum.photos/seed/${encodeURIComponent(cleanEmail)}/100`,
          preferredLanguage: language
        };
        onLogin(userProfile);
      }
    } catch (err: any) {
      console.error("Auth error", err);
      if (err?.code === 'auth/operation-not-allowed') {
        setAuthError(isRTL 
          ? "התחברות באימייל וסיסמה אינה מופעלת בפרויקט Firebase זה. אנא השתמש ב'המשך עם Google' למעלה." 
          : "Email/password sign-in is not enabled in Firebase for this project. Please click 'Continue with Google' above.");
      } else if (err?.code === 'auth/user-not-found' || err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential') {
        setAuthError(isRTL 
          ? "אימייל או סיסמה שגויים. אם עדיין אין לך חשבון, לחץ על 'הירשם'." 
          : "Invalid email or password. If you don't have an account yet, click 'Sign Up' below.");
      } else if (err?.code === 'auth/email-already-in-use') {
        setAuthError(isRTL 
          ? "כתובת האימייל הזו כבר רשומה במערכת. אנא בחר 'התחבר'." 
          : "This email is already in use. Please switch to 'Sign In'.");
      } else if (err?.code === 'auth/weak-password') {
        setAuthError(isRTL 
          ? "הסיסמה חלשה מדי (נדרשים לפחות 6 תווים)." 
          : "Password is too weak (must be at least 6 characters).");
      } else if (err?.code === 'auth/invalid-email') {
        setAuthError(isRTL 
          ? "כתובת האימייל אינה תקינה." 
          : "Please enter a valid email address.");
      } else {
        setAuthError(err?.message || (isRTL ? "שגיאה בתהליך ההתחברות." : "Authentication failed. Please try again."));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGuestSignIn = () => {
    setIsLoading(true);
    setAuthError(null);
    const guestUser: User = {
      id: 'guest_' + Math.random().toString(36).substring(2, 9),
      email: 'guest@wandererlust.ai',
      firstName: isRTL ? 'אורח' : 'Guest',
      lastName: isRTL ? 'מטייל' : 'Explorer',
      interests: ['Sightseeing', 'Food & Dining'],
      avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80',
      preferredLanguage: language
    };
    onLogin(guestUser);
    setIsLoading(false);
  };

  const handleOpenKeyDialog = async () => {
    setIsLoading(true);
    try {
      if (typeof (window as any).aistudio !== 'undefined') {
        await (window as any).aistudio.openSelectKey();
      }
      onKeySelected();
    } catch (e) {
      console.error("Key selection failed", e);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={`min-h-screen flex items-center justify-center bg-slate-900 relative overflow-hidden ${isRTL ? 'font-heebo' : 'font-sans'}`} dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Background elements */}
      <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-amber-500/20 rounded-full blur-[120px] animate-pulse" />
      <div className="absolute bottom-[-10%] left-[-10%] w-[30%] h-[30%] bg-blue-500/10 rounded-full blur-[100px]" />
      
      <div className="absolute top-6 right-6 lg:right-12 z-50 flex gap-2">
        <button 
          onClick={() => setLanguage('en')}
          className={`px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${language === 'en' ? 'bg-amber-500 text-white' : 'bg-white/10 text-white/40 hover:bg-white/20'}`}
        >
          EN
        </button>
        <button 
          onClick={() => setLanguage('he')}
          className={`px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${language === 'he' ? 'bg-amber-500 text-white' : 'bg-white/10 text-white/40 hover:bg-white/20'}`}
        >
          HE
        </button>
      </div>

      <div className="w-full max-w-6xl px-6 grid lg:grid-cols-2 gap-12 lg:gap-24 items-center relative z-10">
        <div className={`space-y-8 ${isRTL ? 'lg:order-2' : ''}`}>
          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
            <div className="w-16 h-16 bg-white rounded-3xl flex items-center justify-center shadow-2xl rotate-3">
              <Logo className="w-10 h-10 text-slate-900" />
            </div>
            <h2 className="text-3xl font-black text-white tracking-tight uppercase italic drop-shadow-sm">
              {t('app_name')}
            </h2>
          </div>
          
          <div className="space-y-4">
            <h1 className="text-6xl lg:text-7xl font-black text-white leading-[0.9] tracking-tighter">
              {t('auth_headline')}
            </h1>
            <p className="text-xl text-slate-400 font-medium max-w-md leading-relaxed">
              {t('auth_subheadline')}
            </p>
          </div>
          
          <div className="flex gap-4">
            <div className="h-1 w-24 bg-amber-500" />
            <div className="h-1 w-12 bg-white/20" />
            <div className="h-1 w-6 bg-white/20" />
          </div>
        </div>

        <div className="bg-white rounded-[3rem] p-8 lg:p-12 shadow-[0_50px_100px_-20px_rgba(0,0,0,0.5)] border border-white/10">
          <AnimatePresence mode="wait">
            {!isUserLoggedIn ? (
              <motion.div 
                key="auth-step"
                initial={{ opacity: 0, x: isRTL ? -20 : 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: isRTL ? 20 : -20 }}
                className="space-y-8"
              >
                <div>
                  <h3 className="text-4xl font-black text-slate-800 tracking-tight mb-2">
                    {isLogin ? t('auth_welcome_back') : t('auth_start_quest')}
                  </h3>
                  <p className="text-slate-500 font-medium">
                    {isLogin ? t('auth_sign_in_desc') : t('auth_sign_up_desc')}
                  </p>
                </div>

                {authError && (
                  <div className={`p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-3 animate-in fade-in ${isRTL ? 'flex-row-reverse text-right' : 'text-left'}`}>
                    <span className="text-lg shrink-0">⚠️</span>
                    <div className="flex-1">
                      <p className="font-bold text-xs uppercase tracking-wider">{isRTL ? 'הודעת שגיאה' : 'Authentication Notice'}</p>
                      <p className="text-xs text-rose-600 mt-0.5 leading-relaxed font-medium">{authError}</p>
                    </div>
                    <button 
                      type="button" 
                      onClick={() => setAuthError(null)} 
                      className="text-rose-400 hover:text-rose-600 font-black text-sm px-1"
                    >
                      ✕
                    </button>
                  </div>
                )}

                <div className="space-y-4">
                  <button 
                    onClick={handleGoogleSignIn}
                    disabled={isLoading}
                    className={`w-full flex items-center justify-center gap-4 bg-slate-50 border border-slate-100 p-5 rounded-2xl hover:bg-slate-100 transition-all active:scale-[0.98] ${isRTL ? 'flex-row-reverse text-right' : ''}`}
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 12-4.53z" fill="#EA4335"/>
                    </svg>
                    <span className="font-black text-slate-700">{t('continue_google')}</span>
                  </button>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest text-center">
                    {t('google_integration')}
                  </p>
                </div>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-100"></div>
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-white px-4 text-slate-400 font-bold tracking-widest leading-none">
                      {t('use_credentials')}
                    </span>
                  </div>
                </div>

                <form onSubmit={handleAuth} className="space-y-4">
                  <input 
                    type="email" required placeholder={t('email_placeholder')}
                    dir="ltr"
                    className={`w-full px-5 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-amber-400 transition-all font-medium text-sm ${isRTL ? 'text-right outline-none' : ''}`}
                    value={email} onChange={(e) => setEmail(e.target.value)}
                  />
                  <input 
                    type="password" required placeholder="••••••••"
                    dir="ltr"
                    className={`w-full px-5 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-amber-400 transition-all font-medium text-sm ${isRTL ? 'text-right outline-none' : ''}`}
                    value={password} onChange={(e) => setPassword(e.target.value)}
                  />
                  <button 
                    type="submit" disabled={isLoading}
                    className="w-full bg-slate-900 text-white py-4 rounded-2xl font-black text-lg shadow-xl hover:bg-black transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-3"
                  >
                    {isLoading ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : (isLogin ? t('sign_in') : t('sign_up'))}
                  </button>
                </form>

                <div className="mt-8 flex flex-col gap-3 text-center">
                  <button onClick={() => { setIsLogin(!isLogin); setAuthError(null); }} className="text-sm font-black text-amber-600 hover:underline">
                    {isLogin ? t('no_account') : t('already_member')}
                  </button>
                  <div className="pt-2 border-t border-slate-100 flex justify-center">
                    <button 
                      type="button"
                      onClick={handleGuestSignIn}
                      className="text-xs font-bold text-slate-400 hover:text-slate-600 transition-colors flex items-center gap-1.5"
                    >
                      <span>🧭</span>
                      <span>{isRTL ? 'המשך כאורח לתצוגה מקדימה' : 'Continue as Guest for quick preview'}</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div 
                key="key-step"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.05 }}
                className="space-y-8"
              >
                <div>
                  <div className={`flex items-center gap-3 mb-4 justify-center ${isRTL ? 'lg:justify-start flex-row-reverse' : 'lg:justify-start'}`}>
                    <img src={user?.avatar} className="w-12 h-12 rounded-full border-2 border-amber-500 shadow-lg" alt="User" referrerPolicy="no-referrer" />
                    <div className={isRTL ? 'text-right' : ''}>
                      <h1 className="text-4xl font-black text-slate-800 tracking-tight">
                        {t('welcome_user')}, {user?.firstName}!
                      </h1>
                      <p className="text-slate-500 font-medium">
                        {t('auth_success')}
                      </p>
                    </div>
                  </div>
                  <h2 className={`text-2xl font-black text-slate-800 tracking-tight mt-10 ${isRTL ? 'text-right' : ''}`}>
                    {t('activate_ai')}
                  </h2>
                  <p className={`text-slate-500 font-medium mt-2 ${isRTL ? 'text-right' : ''}`}>
                    {t('ai_desc')}
                  </p>
                </div>

                <div className="bg-amber-50 p-6 rounded-[2rem] border border-amber-100 mb-8">
                  <div className={`flex items-center gap-3 mb-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                    <span className="text-xl">💡</span>
                    <h4 className="font-black text-slate-800 text-sm">{t('mandatory_setup')}</h4>
                  </div>
                  <p className={`text-xs text-slate-600 leading-relaxed font-medium ${isRTL ? 'text-right' : ''}`}>
                    {t('billing_alert')}
                    <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" className={`text-amber-600 font-bold hover:underline ${isRTL ? 'mr-1' : 'ml-1'}`}>ai.google.dev/billing</a>
                  </p>
                </div>

                <button 
                  onClick={handleOpenKeyDialog}
                  disabled={isLoading}
                  className={`w-full bg-amber-500 text-white py-5 rounded-[2rem] font-black text-xl shadow-2xl shadow-amber-200 hover:bg-amber-600 transition-all active:scale-[0.98] flex items-center justify-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}
                >
                  {isLoading ? (
                    <div className="w-6 h-6 border-4 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>🔑</span>
                      <span>{t('authorize_ai')}</span>
                    </>
                  )}
                </button>
                
                <p className="mt-6 text-[10px] text-slate-400 font-bold uppercase tracking-[0.2em] text-center">
                  {t('powered_by')}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

export default AuthView;
