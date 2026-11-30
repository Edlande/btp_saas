import { useEffect, useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import type { UserRoleKey } from '../data/mockData';
import {
  neriaApi,
  saveSession,
  type AccountType,
  type OtpChannel,
  type ProfessionalSpecialty,
  type PublicUser,
  type StoredSession,
} from '../lib/api';

export type AuthTab = 'login' | 'register';

export interface AuthSuccessPayload {
  role: UserRoleKey;
  accountType: AccountType;
  fullName: string;
  companyName?: string | null;
  session: StoredSession;
}

interface AuthViewProps {
  initialTab?: AuthTab;
  initialAccountType?: AccountType;
  webUrl: string;
  onAuthenticated: (payload: AuthSuccessPayload) => void;
  onCancelDemo: () => void;
  onToast: (message: string) => void;
}

const COUNTRY_RULES = [
  { code: '+225', iso: 'CI', digits: 10, placeholder: '0707123456' },
  { code: '+33', iso: 'FR', digits: 9, placeholder: '612345678' },
  { code: '+1', iso: 'CA', digits: 10, placeholder: '5145550199' },
  { code: '+44', iso: 'GB', digits: 10, placeholder: '7700900123' },
  { code: '+32', iso: 'BE', digits: 9, placeholder: '470123456' },
  { code: '+41', iso: 'CH', digits: 9, placeholder: '791234567' },
] as const;

const SPECIALTY_OPTIONS: { value: ProfessionalSpecialty; label: string }[] = [
  { value: 'contractor', label: 'Entreprise générale BTP' },
  { value: 'architect', label: 'Cabinet d’architecture' },
  { value: 'developer', label: 'Promoteur immobilier' },
  { value: 'site_manager', label: 'Conducteur de travaux' },
  { value: 'engineer', label: 'Bureau d’études / Ingénieur' },
];

const emailSchema = z.string().email('Veuillez saisir une adresse e-mail valide.');

function GoogleLogo() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.57.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76Z"
      />
    </svg>
  );
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a21.8 21.8 0 0 1 5.06-6.94" />
      <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-3.17 4.74" />
      <path d="M1 1l22 22" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function mapUserToAuthPayload(
  accessToken: string,
  refreshToken: string | undefined,
  user: PublicUser,
  fallbackAccountType: AccountType
): AuthSuccessPayload {
  const isPro = user.global_role === 'professional' || fallbackAccountType === 'pro';
  const session: StoredSession = {
    access_token: accessToken,
    refresh_token: refreshToken,
    user,
  };
  saveSession(session);
  return {
    role: isPro ? (user.specialty === 'architect' ? 'architect' : 'field') : 'owner',
    accountType: isPro ? 'pro' : 'owner',
    fullName: user.full_name,
    companyName: user.company_name,
    session,
  };
}

export function AuthView({
  initialTab = 'login',
  initialAccountType = 'owner',
  webUrl,
  onAuthenticated,
  onCancelDemo,
  onToast,
}: AuthViewProps) {
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [accountType, setAccountType] = useState<AccountType>(initialAccountType);

  // Login mode: OTP (email/sms/whatsapp) vs password
  const [loginMethod, setLoginMethod] = useState<'otp' | 'password'>('otp');
  const [otpChannel, setOtpChannel] = useState<OtpChannel>('email');
  const [loginTarget, setLoginTarget] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // Register fields
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [countryCode, setCountryCode] = useState<string>('+225');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPwd, setShowRegPwd] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [specialty, setSpecialty] = useState<ProfessionalSpecialty>('contractor');
  const [city, setCity] = useState('Abidjan');
  const [cguAccepted, setCguAccepted] = useState(false);

  // Google quick panel
  const [googlePanelOpen, setGooglePanelOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('amadou.kone@gmail.com');
  const [googleName, setGoogleName] = useState('Amadou Koné');

  // OTP verification step
  const [otpStep, setOtpStep] = useState<{
    target: string;
    channel: OtpChannel;
    devCode?: string;
    fullName?: string;
  } | null>(null);
  const [otpCode, setOtpCode] = useState('');

  // Status & errors
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Refs for auto-focus on first invalid field
  const fullNameRef = useRef<HTMLInputElement>(null);
  const regEmailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const regPwdRef = useRef<HTMLInputElement>(null);
  const companyRef = useRef<HTMLInputElement>(null);
  const cguRef = useRef<HTMLInputElement>(null);
  const loginTargetRef = useRef<HTMLInputElement>(null);
  const loginEmailRef = useRef<HTMLInputElement>(null);
  const loginPwdRef = useRef<HTMLInputElement>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setAccountType(initialAccountType);
  }, [initialAccountType]);

  const activeCountry =
    COUNTRY_RULES.find((c) => c.code === countryCode) ?? COUNTRY_RULES[0];

  const clearFieldError = (key: string) => {
    setApiError(null);
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handlePhoneChange = (raw: string) => {
    let digits = raw.replace(/\D/g, '');
    const prefixDigits = activeCountry.code.replace('+', '');
    if (digits.startsWith(prefixDigits) && digits.length > activeCountry.digits) {
      digits = digits.slice(prefixDigits.length);
    }
    digits = digits.slice(0, activeCountry.digits);
    setPhoneDigits(digits);
    clearFieldError('phone');
  };

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setOtpStep(null);
    setOtpCode('');
    setApiError(null);
    setFieldErrors({});
  };

  // --- 1. GOOGLE OAUTH LIVE ---
  const handleGoogleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setApiError(null);
    const cleanEmail = googleEmail.trim().toLowerCase();
    if (!emailSchema.safeParse(cleanEmail).success) {
      setFieldErrors({ googleEmail: 'Adresse e-mail Google invalide.' });
      return;
    }

    setLoading(true);
    const res = await neriaApi.googleAuth({
      email: cleanEmail,
      name: googleName.trim() || cleanEmail.split('@')[0] || 'Utilisateur Neria',
      accountType,
      company_name: accountType === 'pro' ? companyName.trim() || 'Atelier BTP Abidjan' : undefined,
      specialty: accountType === 'pro' ? specialty : undefined,
      city: city.trim() || 'Abidjan',
    });
    setLoading(false);

    if (!res.ok || !res.data) {
      setApiError(res.error || 'Échec de la connexion Google.');
      return;
    }

    const payload = mapUserToAuthPayload(
      res.data.access_token,
      res.data.refresh_token,
      res.data.user,
      accountType
    );
    onAuthenticated(payload);
  };

  // --- 2. REGISTER LIVE (/v1/auth/register -> OTP) ---
  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setApiError(null);
    const nextErrors: Record<string, string> = {};

    const cleanName = fullName.trim();
    const cleanEmail = regEmail.trim().toLowerCase();

    if (cleanName.length < 2) {
      nextErrors.fullName = 'Veuillez saisir votre nom complet (2 caractères min.).';
    }
    if (!emailSchema.safeParse(cleanEmail).success) {
      nextErrors.regEmail = 'Veuillez saisir une adresse e-mail valide.';
    }
    if (phoneDigits.length !== activeCountry.digits) {
      nextErrors.phone = `Numéro invalide : exactement ${activeCountry.digits} chiffres requis pour ${activeCountry.code}.`;
    }
    if (regPassword.length < 8) {
      nextErrors.regPassword = 'Le mot de passe doit contenir au moins 8 caractères.';
    }
    if (accountType === 'pro' && companyName.trim().length < 2) {
      nextErrors.companyName = 'Le nom de l’entreprise ou du cabinet est obligatoire.';
    }
    if (!cguAccepted) {
      nextErrors.cgu = 'L’acceptation des CGU Intermédiaire pur Neria est obligatoire.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      if (nextErrors.fullName) fullNameRef.current?.focus();
      else if (nextErrors.regEmail) regEmailRef.current?.focus();
      else if (nextErrors.phone) phoneRef.current?.focus();
      else if (nextErrors.regPassword) regPwdRef.current?.focus();
      else if (nextErrors.companyName) companyRef.current?.focus();
      else if (nextErrors.cgu) cguRef.current?.focus();
      return;
    }

    setLoading(true);
    const res = await neriaApi.registerAccount({
      accountType,
      full_name: cleanName,
      email: cleanEmail,
      phone_e164: `${activeCountry.code}${phoneDigits}`,
      country_code: activeCountry.iso,
      password: regPassword,
      company_name: accountType === 'pro' ? companyName.trim() : undefined,
      specialty: accountType === 'pro' ? specialty : undefined,
      city: city.trim() || undefined,
      cgu_accepted: true,
    });
    setLoading(false);

    if (!res.ok || !res.data) {
      setApiError(res.error || 'Impossible de créer votre compte.');
      return;
    }

    const devCode = res.data.dev_otp_code ?? res.data.otp?.dev_otp_code;
    setOtpStep({
      target: cleanEmail,
      channel: 'email',
      devCode,
      fullName: cleanName,
    });
    setOtpCode('');
    onToast('Compte créé · Code de vérification envoyé par e-mail');
    window.setTimeout(() => otpInputRef.current?.focus(), 80);
  };

  // --- 3. LOGIN LIVE (OTP OR PASSWORD) ---
  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setApiError(null);
    const nextErrors: Record<string, string> = {};

    if (loginMethod === 'password') {
      const cleanEmail = loginEmail.trim().toLowerCase();
      if (!emailSchema.safeParse(cleanEmail).success) {
        nextErrors.loginEmail = 'Veuillez saisir une adresse e-mail valide.';
      }
      if (!loginPassword) {
        nextErrors.loginPassword = 'Veuillez saisir votre mot de passe.';
      }
      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
        if (nextErrors.loginEmail) loginEmailRef.current?.focus();
        else if (nextErrors.loginPassword) loginPwdRef.current?.focus();
        return;
      }

      setLoading(true);
      const res = await neriaApi.loginWithPassword({
        email: cleanEmail,
        password: loginPassword,
      });
      setLoading(false);

      if (!res.ok || !res.data) {
        setApiError(res.error || 'Identifiants incorrects.');
        return;
      }

      const payload = mapUserToAuthPayload(
        res.data.access_token,
        res.data.refresh_token,
        res.data.user,
        res.data.user.global_role === 'professional' ? 'pro' : 'owner'
      );
      onAuthenticated(payload);
      return;
    }

    // OTP Login request
    const cleanTarget = loginTarget.trim();
    if (otpChannel === 'email') {
      if (!emailSchema.safeParse(cleanTarget.toLowerCase()).success) {
        nextErrors.loginTarget = 'Veuillez saisir une adresse e-mail valide.';
      }
    } else {
      const cleanDigits = cleanTarget.replace(/\s/g, '');
      if (cleanDigits.length < 8) {
        nextErrors.loginTarget = 'Veuillez saisir un numéro au format international (ex. +2250707123456).';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      loginTargetRef.current?.focus();
      return;
    }

    const normalizedTarget =
      otpChannel === 'email' ? cleanTarget.toLowerCase() : cleanTarget.replace(/\s/g, '');

    setLoading(true);
    const res = await neriaApi.requestOtp(normalizedTarget, otpChannel);
    setLoading(false);

    if (!res.ok || !res.data) {
      setApiError(res.error || 'Impossible d’envoyer le code OTP.');
      return;
    }

    setOtpStep({
      target: normalizedTarget,
      channel: otpChannel,
      devCode: res.data.dev_otp_code,
    });
    setOtpCode('');
    onToast(`Code OTP à 6 chiffres envoyé (${otpChannel})`);
    window.setTimeout(() => otpInputRef.current?.focus(), 80);
  };

  // --- 4. VERIFY OTP LIVE ---
  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!otpStep) return;
    setApiError(null);

    if (!/^[0-9]{6}$/.test(otpCode)) {
      setFieldErrors({ otpCode: 'Le code OTP doit contenir exactement 6 chiffres.' });
      otpInputRef.current?.focus();
      return;
    }

    setLoading(true);
    const res = await neriaApi.verifyOtp({
      target: otpStep.target,
      code: otpCode,
      full_name: otpStep.fullName,
    });
    setLoading(false);

    if (!res.ok || !res.data) {
      setApiError(res.error || 'Code OTP incorrect ou expiré.');
      return;
    }

    const payload = mapUserToAuthPayload(
      res.data.access_token,
      res.data.refresh_token,
      res.data.user,
      accountType
    );
    onAuthenticated(payload);
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#F6F3ED] text-[#121210]">
      {/* PANNEAU GAUCHE 50% — OBSIDIENNE & ARCHITECTURE */}
      <aside className="relative lg:w-1/2 min-h-[260px] lg:min-h-screen bg-[#0E0F11] text-[#F6F3ED] flex flex-col justify-between p-6 sm:p-10 lg:p-12 overflow-hidden">
        <div className="absolute inset-0 z-0">
          <img
            src="/images/hero-villa-abidjan.png"
            alt="Villa contemporaine à Cocody Riviera 4, Abidjan"
            className="w-full h-full object-cover object-center"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(14,15,17,0.68) 0%, rgba(14,15,17,0.28) 48%, rgba(14,15,17,0.88) 100%)',
            }}
          />
        </div>

        {/* Logo Serif NERIA cliquable vers le site public */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <a
            href={webUrl}
            className="group inline-flex items-center gap-3 text-[#F6F3ED] no-underline"
          >
            <span className="w-8 h-8 rounded-full border border-[#D4B483]/55 grid place-items-center text-[12px] font-editorial tracking-widest text-[#D4B483] group-hover:border-[#D4B483] transition-colors">
              N
            </span>
            <span className="font-editorial text-[24px] font-medium tracking-[0.22em] uppercase leading-none">
              NERIA
            </span>
          </a>

          <a
            href={webUrl}
            className="text-[11px] uppercase tracking-[0.14em] text-[#F6F3ED]/72 hover:text-[#D4B483] transition-colors no-underline"
          >
            ← Site public
          </a>
        </div>

        {/* Carte verre dépoli en bas */}
        <div className="relative z-10 mt-10 lg:mt-0">
          <div className="max-w-[460px] p-5 sm:p-6 rounded-[12px] bg-[#0E0F11]/55 backdrop-blur-md border border-[#F6F3ED]/18">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#D4B483] mb-2">
              Cocody Riviera 4 · Abidjan
            </p>
            <p className="font-editorial text-[22px] sm:text-[26px] font-light leading-[1.2] text-[#F6F3ED] m-0">
              Portail Propriétaires &amp; Professionnels BTP
            </p>
            <div className="mt-4 pt-3.5 border-t border-[#F6F3ED]/14 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11.5px] text-[#F6F3ED]/72 font-mono">
              <span>GPS ±8 m</span>
              <span>·</span>
              <span>AES-256 Foncier</span>
              <span>·</span>
              <span>Intermédiaire pur</span>
            </div>
          </div>
        </div>
      </aside>

      {/* PANNEAU DROIT 50% — IVOIRE CHAUD #F6F3ED */}
      <section className="lg:w-1/2 flex-1 flex flex-col justify-center px-5 sm:px-10 py-10 sm:py-14 bg-[#F6F3ED]">
        <div className="w-full max-w-[440px] mx-auto">
          <p className="eyebrow mb-3">Accès privé · Neria</p>

          <h1
            className="font-editorial font-normal text-[#121210] leading-[1.06] tracking-[-0.015em] m-0"
            style={{ fontSize: 'clamp(2.2rem, 3.6vw, 2.95rem)' }}
          >
            {otpStep ? (
              <>
                Vérifiez votre <em className="italic text-[#B88B4A]">identité.</em>
              </>
            ) : tab === 'login' ? (
              <>
                Accédez à votre <em className="italic text-[#B88B4A]">espace.</em>
              </>
            ) : (
              <>
                Rejoignez <em className="italic text-[#B88B4A]">Neria.</em>
              </>
            )}
          </h1>

          {/* Onglets Se connecter | Créer un compte avec filet bronze 1.5px */}
          {!otpStep && (
            <div className="mt-7 flex items-center gap-8 border-b border-[rgba(18,18,16,0.12)]">
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`pb-3.5 text-[12px] font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer relative ${
                  tab === 'login'
                    ? 'text-[#121210]'
                    : 'text-[#6F665B] hover:text-[#121210]'
                }`}
              >
                Se connecter
                {tab === 'login' && (
                  <span className="absolute left-0 right-0 bottom-[-1px] h-[1.5px] bg-[#B88B4A]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => switchTab('register')}
                className={`pb-3.5 text-[12px] font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer relative ${
                  tab === 'register'
                    ? 'text-[#121210]'
                    : 'text-[#6F665B] hover:text-[#121210]'
                }`}
              >
                Créer un compte
                {tab === 'register' && (
                  <span className="absolute left-0 right-0 bottom-[-1px] h-[1.5px] bg-[#B88B4A]" />
                )}
              </button>
            </div>
          )}

          {/* Alerte erreur HTTP réelle (hairline 1px uniforme, zéro bordure épaisse) */}
          {apiError && (
            <div
              role="alert"
              className="mt-5 p-3.5 rounded-[10px] border border-[#DC2626]/35 bg-[#FEF2F2] text-[#DC2626] text-[13px] leading-snug"
            >
              {apiError}
            </div>
          )}

          {/* ============================================================== */}
          {/* ÉTAPE VÉRIFICATION OTP 6 CHIFFRES                              */}
          {/* ============================================================== */}
          {otpStep ? (
            <form onSubmit={handleVerifyOtp} noValidate className="mt-7 space-y-5">
              <p className="text-[13.5px] text-[#6F665B] leading-relaxed m-0">
                Un code à 6 chiffres a été envoyé à{' '}
                <strong className="text-[#121210] font-semibold">{otpStep.target}</strong>.
              </p>

              {/* Bandeau code de test local (dev_otp_code) */}
              {otpStep.devCode && (
                <div className="p-4 rounded-[10px] bg-[#EFE9DF] border border-[rgba(18,18,16,0.12)] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#B88B4A]">
                      Code serveur local
                    </div>
                    <div className="font-mono text-[20px] font-semibold tracking-[0.22em] text-[#121210] tabular-nums mt-0.5">
                      {otpStep.devCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpCode(otpStep.devCode || '');
                      clearFieldError('otpCode');
                    }}
                    className="h-[36px] px-3.5 rounded-full bg-[#0E0F11] hover:bg-[#B88B4A] text-[#F6F3ED] text-[11px] font-semibold uppercase tracking-[0.1em] transition-colors cursor-pointer shrink-0"
                  >
                    Remplir auto
                  </button>
                </div>
              )}

              <div>
                <label
                  htmlFor="otp-code"
                  className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-2"
                >
                  Code de vérification (6 chiffres)
                </label>
                <input
                  ref={otpInputRef}
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => {
                    setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    clearFieldError('otpCode');
                  }}
                  placeholder="••••••"
                  className={`w-full h-[52px] px-4 rounded-[10px] bg-[#EFE9DF] text-center font-mono text-[24px] tracking-[0.35em] text-[#121210] tabular-nums outline-none transition-colors ${
                    fieldErrors.otpCode
                      ? 'border border-[#DC2626]'
                      : 'border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A]'
                  }`}
                />
                {fieldErrors.otpCode && (
                  <p className="mt-1.5 text-[12px] text-[#DC2626] m-0">{fieldErrors.otpCode}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-[48px] rounded-full bg-[#0E0F11] hover:bg-[#B88B4A] text-[#F6F3ED] text-[12px] font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Vérification…' : 'Valider et accéder à mon espace →'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setOtpStep(null);
                  setOtpCode('');
                  setApiError(null);
                }}
                className="w-full py-2 text-[12px] text-[#6F665B] hover:text-[#121210] cursor-pointer"
              >
                ← Modifier l’adresse ou revenir en arrière
              </button>
            </form>
          ) : (
            <div className="mt-6">
              {/* Bouton Continuer avec Google (hairline 1px) */}
              <button
                type="button"
                onClick={() => {
                  setGooglePanelOpen((prev) => !prev);
                  setApiError(null);
                }}
                className="w-full h-[46px] px-4 rounded-full bg-transparent hover:bg-[#EAE2D6] border border-[rgba(18,18,16,0.18)] flex items-center justify-center gap-3 text-[13px] font-medium text-[#121210] transition-colors cursor-pointer"
              >
                <GoogleLogo />
                <span>Continuer avec Google</span>
              </button>

              {/* Mini-panneau Google OAuth live en 1 clic */}
              {googlePanelOpen && (
                <form
                  onSubmit={handleGoogleSubmit}
                  className="mt-3 p-4 rounded-[10px] bg-[#EFE9DF] border border-[rgba(18,18,16,0.12)] space-y-3"
                >
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B88B4A]">
                    Connexion Google OAuth (/v1/auth/google)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="email"
                      value={googleEmail}
                      onChange={(e) => {
                        setGoogleEmail(e.target.value.replace(/\s/g, ''));
                        clearFieldError('googleEmail');
                      }}
                      placeholder="votre.nom@gmail.com"
                      className="h-[40px] px-3 rounded-[8px] bg-[#F6F3ED] border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A] text-[13px] outline-none"
                    />
                    <input
                      type="text"
                      value={googleName}
                      onChange={(e) => setGoogleName(e.target.value)}
                      placeholder="Nom complet"
                      className="h-[40px] px-3 rounded-[8px] bg-[#F6F3ED] border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A] text-[13px] outline-none"
                    />
                  </div>
                  {fieldErrors.googleEmail && (
                    <p className="text-[12px] text-[#DC2626] m-0">{fieldErrors.googleEmail}</p>
                  )}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-[40px] rounded-full bg-[#0E0F11] hover:bg-[#B88B4A] text-[#F6F3ED] text-[11.5px] font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {loading ? 'Connexion Google…' : 'Confirmer avec Google →'}
                  </button>
                </form>
              )}

              {/* Séparateur */}
              <div className="my-6 flex items-center gap-3">
                <span className="flex-1 h-[1px] bg-[rgba(18,18,16,0.12)]" />
                <span className="text-[10.5px] uppercase tracking-[0.16em] text-[#8C8275]">
                  ou par identifiants
                </span>
                <span className="flex-1 h-[1px] bg-[rgba(18,18,16,0.12)]" />
              </div>

              {/* ============================================================ */}
              {/* ONGLET CONNEXION                                             */}
              {/* ============================================================ */}
              {tab === 'login' ? (
                <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                  {/* Sélecteur OTP vs Mot de passe */}
                  <div className="grid grid-cols-2 p-1 rounded-full bg-[#EFE9DF] border border-[rgba(18,18,16,0.1)]">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMethod('otp');
                        setApiError(null);
                        setFieldErrors({});
                      }}
                      className={`h-[36px] rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                        loginMethod === 'otp'
                          ? 'bg-[#0E0F11] text-[#F6F3ED]'
                          : 'text-[#6F665B] hover:text-[#121210]'
                      }`}
                    >
                      Code par E-mail / SMS
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMethod('password');
                        setApiError(null);
                        setFieldErrors({});
                      }}
                      className={`h-[36px] rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                        loginMethod === 'password'
                          ? 'bg-[#0E0F11] text-[#F6F3ED]'
                          : 'text-[#6F665B] hover:text-[#121210]'
                      }`}
                    >
                      E-mail &amp; Mot de passe
                    </button>
                  </div>

                  {loginMethod === 'otp' ? (
                    <>
                      {/* Canal OTP */}
                      <div className="flex items-center gap-2">
                        {(
                          [
                            { id: 'email', label: 'E-mail' },
                            { id: 'whatsapp', label: 'WhatsApp' },
                            { id: 'sms', label: 'SMS' },
                          ] as const
                        ).map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              setOtpChannel(ch.id);
                              setLoginTarget('');
                              clearFieldError('loginTarget');
                            }}
                            className={`h-[32px] px-3.5 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                              otpChannel === ch.id
                                ? 'bg-[#B88B4A] text-[#F6F3ED]'
                                : 'bg-[#EFE9DF] text-[#6F665B] hover:text-[#121210]'
                            }`}
                          >
                            {ch.label}
                          </button>
                        ))}
                      </div>

                      <div>
                        <label
                          htmlFor="login-target"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-2"
                        >
                          {otpChannel === 'email'
                            ? 'Adresse e-mail'
                            : 'Numéro de téléphone (format +225…)'}
                        </label>
                        <input
                          ref={loginTargetRef}
                          id="login-target"
                          type={otpChannel === 'email' ? 'email' : 'tel'}
                          value={loginTarget}
                          onChange={(e) => {
                            const val =
                              otpChannel === 'email'
                                ? e.target.value.replace(/\s/g, '')
                                : e.target.value.replace(/[^\d+]/g, '');
                            setLoginTarget(val);
                            clearFieldError('loginTarget');
                          }}
                          placeholder={
                            otpChannel === 'email'
                              ? 'prenom.nom@domaine.com'
                              : '+2250707123456'
                          }
                          className={`w-full h-[46px] px-4 rounded-[10px] bg-[#EFE9DF] text-[14px] text-[#121210] outline-none transition-colors ${
                            fieldErrors.loginTarget
                              ? 'border border-[#DC2626]'
                              : 'border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A]'
                          }`}
                        />
                        {fieldErrors.loginTarget && (
                          <p className="mt-1.5 text-[12px] text-[#DC2626] m-0">
                            {fieldErrors.loginTarget}
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor="login-email"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-2"
                        >
                          Adresse e-mail
                        </label>
                        <input
                          ref={loginEmailRef}
                          id="login-email"
                          type="email"
                          value={loginEmail}
                          onChange={(e) => {
                            setLoginEmail(e.target.value.replace(/\s/g, ''));
                            clearFieldError('loginEmail');
                          }}
                          placeholder="prenom.nom@domaine.com"
                          className={`w-full h-[46px] px-4 rounded-[10px] bg-[#EFE9DF] text-[14px] text-[#121210] outline-none transition-colors ${
                            fieldErrors.loginEmail
                              ? 'border border-[#DC2626]'
                              : 'border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A]'
                          }`}
                        />
                        {fieldErrors.loginEmail && (
                          <p className="mt-1.5 text-[12px] text-[#DC2626] m-0">
                            {fieldErrors.loginEmail}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="login-password"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-2"
                        >
                          Mot de passe
                        </label>
                        <div className="relative">
                          <input
                            ref={loginPwdRef}
                            id="login-password"
                            type={showLoginPwd ? 'text' : 'password'}
                            value={loginPassword}
                            onChange={(e) => {
                              setLoginPassword(e.target.value);
                              clearFieldError('loginPassword');
                            }}
                            placeholder="Votre mot de passe"
                            className={`w-full h-[46px] pl-4 pr-11 rounded-[10px] bg-[#EFE9DF] text-[14px] text-[#121210] outline-none transition-colors ${
                              fieldErrors.loginPassword
                                ? 'border border-[#DC2626]'
                                : 'border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A]'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowLoginPwd((v) => !v)}
                            aria-label={showLoginPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6F665B] hover:text-[#121210] cursor-pointer p-1"
                          >
                            <EyeIcon visible={showLoginPwd} />
                          </button>
                        </div>
                        {fieldErrors.loginPassword && (
                          <p className="mt-1.5 text-[12px] text-[#DC2626] m-0">
                            {fieldErrors.loginPassword}
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-[48px] mt-2 rounded-full bg-[#0E0F11] hover:bg-[#B88B4A] text-[#F6F3ED] text-[12px] font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {loading
                      ? 'Connexion en cours…'
                      : loginMethod === 'otp'
                      ? 'Recevoir mon code de connexion →'
                      : 'Se connecter →'}
                  </button>
                </form>
              ) : (
                /* ========================================================== */
                /* ONGLET CRÉER UN COMPTE                                     */
                /* ========================================================== */
                <form onSubmit={handleRegisterSubmit} noValidate className="space-y-4">
                  {/* Double Profil */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setAccountType('owner')}
                      className={`p-3 rounded-[10px] text-left transition-colors cursor-pointer ${
                        accountType === 'owner'
                          ? 'bg-[#0E0F11] text-[#F6F3ED] border border-[#0E0F11]'
                          : 'bg-[#EFE9DF] text-[#121210] border border-[rgba(18,18,16,0.12)] hover:bg-[#EAE2D6]'
                      }`}
                    >
                      <div className="text-[12px] font-semibold">Propriétaire</div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          accountType === 'owner' ? 'text-[#D4B483]' : 'text-[#6F665B]'
                        }`}
                      >
                        Diaspora &amp; Local
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setAccountType('pro')}
                      className={`p-3 rounded-[10px] text-left transition-colors cursor-pointer ${
                        accountType === 'pro'
                          ? 'bg-[#0E0F11] text-[#F6F3ED] border border-[#0E0F11]'
                          : 'bg-[#EFE9DF] text-[#121210] border border-[rgba(18,18,16,0.12)] hover:bg-[#EAE2D6]'
                      }`}
                    >
                      <div className="text-[12px] font-semibold">Professionnel BTP</div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          accountType === 'pro' ? 'text-[#D4B483]' : 'text-[#6F665B]'
                        }`}
                      >
                        Entreprise / Architecte
                      </div>
                    </button>
                  </div>

                  {/* Nom complet */}
                  <div>
                    <label
                      htmlFor="reg-name"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-1.5"
                    >
                      Nom complet *
                    </label>
                    <input
                      ref={fullNameRef}
                      id="reg-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        clearFieldError('fullName');
                      }}
                      placeholder="Ex. Yao Kouadio"
                      className={`w-full h-[44px] px-4 rounded-[10px] bg-[#EFE9DF] text-[14px] text-[#121210] outline-none ${
                        fieldErrors.fullName
                          ? 'border border-[#DC2626]'
                          : 'border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A]'
                      }`}
                    />
                    {fieldErrors.fullName && (
                      <p className="mt-1 text-[12px] text-[#DC2626] m-0">{fieldErrors.fullName}</p>
                    )}
                  </div>

                  {/* Email */}
                  <div>
                    <label
                      htmlFor="reg-email"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-1.5"
                    >
                      Adresse e-mail *
                    </label>
                    <input
                      ref={regEmailRef}
                      id="reg-email"
                      type="email"
                      value={regEmail}
                      onChange={(e) => {
                        setRegEmail(e.target.value.replace(/\s/g, ''));
                        clearFieldError('regEmail');
                      }}
                      placeholder="prenom.nom@domaine.com"
                      className={`w-full h-[44px] px-4 rounded-[10px] bg-[#EFE9DF] text-[14px] text-[#121210] outline-none ${
                        fieldErrors.regEmail
                          ? 'border border-[#DC2626]'
                          : 'border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A]'
                      }`}
                    />
                    {fieldErrors.regEmail && (
                      <p className="mt-1 text-[12px] text-[#DC2626] m-0">{fieldErrors.regEmail}</p>
                    )}
                  </div>

                  {/* Téléphone strict */}
                  <div>
                    <label
                      htmlFor="reg-phone"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-1.5"
                    >
                      Téléphone * ({activeCountry.digits} chiffres)
                    </label>
                    <div className="flex gap-2">
                      <select
                        aria-label="Indicatif pays"
                        value={countryCode}
                        onChange={(e) => {
                          setCountryCode(e.target.value);
                          setPhoneDigits('');
                          clearFieldError('phone');
                        }}
                        className="h-[44px] px-2.5 rounded-[10px] bg-[#EFE9DF] border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A] text-[13px] outline-none shrink-0"
                      >
                        {COUNTRY_RULES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code}
                          </option>
                        ))}
                      </select>
                      <input
                        ref={phoneRef}
                        id="reg-phone"
                        type="tel"
                        inputMode="numeric"
                        value={phoneDigits}
                        onChange={(e) => handlePhoneChange(e.target.value)}
                        placeholder={activeCountry.placeholder}
                        className={`w-full h-[44px] px-4 rounded-[10px] bg-[#EFE9DF] text-[14px] text-[#121210] tabular-nums outline-none ${
                          fieldErrors.phone
                            ? 'border border-[#DC2626]'
                            : 'border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A]'
                        }`}
                      />
                    </div>
                    {fieldErrors.phone && (
                      <p className="mt-1 text-[12px] text-[#DC2626] m-0">{fieldErrors.phone}</p>
                    )}
                  </div>

                  {/* Champs Pro */}
                  {accountType === 'pro' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="reg-company"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-1.5"
                        >
                          Entreprise / Cabinet *
                        </label>
                        <input
                          ref={companyRef}
                          id="reg-company"
                          type="text"
                          value={companyName}
                          onChange={(e) => {
                            setCompanyName(e.target.value);
                            clearFieldError('companyName');
                          }}
                          placeholder="Ex. Ivoire Bâti SARL"
                          className={`w-full h-[44px] px-3.5 rounded-[10px] bg-[#EFE9DF] text-[13.5px] outline-none ${
                            fieldErrors.companyName
                              ? 'border border-[#DC2626]'
                              : 'border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A]'
                          }`}
                        />
                        {fieldErrors.companyName && (
                          <p className="mt-1 text-[12px] text-[#DC2626] m-0">
                            {fieldErrors.companyName}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="reg-specialty"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-1.5"
                        >
                          Spécialité *
                        </label>
                        <select
                          id="reg-specialty"
                          value={specialty}
                          onChange={(e) => setSpecialty(e.target.value as ProfessionalSpecialty)}
                          className="w-full h-[44px] px-3 rounded-[10px] bg-[#EFE9DF] border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A] text-[13px] outline-none"
                        >
                          {SPECIALTY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Mot de passe + Ville */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="reg-password"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-1.5"
                      >
                        Mot de passe * (8+ car.)
                      </label>
                      <div className="relative">
                        <input
                          ref={regPwdRef}
                          id="reg-password"
                          type={showRegPwd ? 'text' : 'password'}
                          value={regPassword}
                          onChange={(e) => {
                            setRegPassword(e.target.value);
                            clearFieldError('regPassword');
                          }}
                          placeholder="••••••••"
                          className={`w-full h-[44px] pl-3.5 pr-10 rounded-[10px] bg-[#EFE9DF] text-[14px] outline-none ${
                            fieldErrors.regPassword
                              ? 'border border-[#DC2626]'
                              : 'border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPwd((v) => !v)}
                          aria-label={showRegPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6F665B] hover:text-[#121210] cursor-pointer p-1"
                        >
                          <EyeIcon visible={showRegPwd} />
                        </button>
                      </div>
                      {fieldErrors.regPassword && (
                        <p className="mt-1 text-[12px] text-[#DC2626] m-0">
                          {fieldErrors.regPassword}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="reg-city"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F665B] mb-1.5"
                      >
                        Ville
                      </label>
                      <input
                        id="reg-city"
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Abidjan, Paris…"
                        className="w-full h-[44px] px-3.5 rounded-[10px] bg-[#EFE9DF] border border-[rgba(18,18,16,0.12)] focus:border-[#B88B4A] text-[14px] outline-none"
                      />
                    </div>
                  </div>

                  {/* Case CGU Intermédiaire */}
                  <div>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        ref={cguRef}
                        type="checkbox"
                        checked={cguAccepted}
                        onChange={(e) => {
                          setCguAccepted(e.target.checked);
                          clearFieldError('cgu');
                        }}
                        className="mt-1 w-4 h-4 accent-[#0E0F11] shrink-0 cursor-pointer"
                      />
                      <span className="text-[12px] text-[#6F665B] leading-relaxed">
                        J&apos;accepte les{' '}
                        <strong className="text-[#121210] font-medium">
                          CGU Intermédiaire pur Neria
                        </strong>{' '}
                        (outil technologique sans engagement sur l&apos;exécution des
                        travaux).
                      </span>
                    </label>
                    {fieldErrors.cgu && (
                      <p className="mt-1 text-[12px] text-[#DC2626] m-0">{fieldErrors.cgu}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-[48px] rounded-full bg-[#0E0F11] hover:bg-[#B88B4A] text-[#F6F3ED] text-[12px] font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {loading ? 'Création du compte…' : 'Créer mon compte Neria →'}
                  </button>
                </form>
              )}

              {/* Lien discret aperçu démo */}
              <div className="mt-6 pt-5 border-t border-[rgba(18,18,16,0.1)] flex items-center justify-between text-[12px] text-[#6F665B]">
                <span>Découvrir sans compte</span>
                <button
                  type="button"
                  onClick={onCancelDemo}
                  className="text-[#121210] font-medium hover:text-[#B88B4A] transition-colors cursor-pointer"
                >
                  Aperçu tableau de bord →
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
