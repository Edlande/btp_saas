import { useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { APP_CONFIG } from '../config';
import type { WaitlistProfile } from './Pricing';

interface WaitlistFormProps {
  selectedProfile: WaitlistProfile;
  onProfileChange: (profile: WaitlistProfile) => void;
}

const COUNTRY_RULES = [
  { code: '+225', label: 'Côte d’Ivoire (+225)', digits: 10, placeholder: '0707123456' },
  { code: '+33', label: 'France (+33)', digits: 9, placeholder: '612345678' },
  { code: '+1', label: 'Canada / USA (+1)', digits: 10, placeholder: '5145550199' },
  { code: '+44', label: 'Royaume-Uni (+44)', digits: 10, placeholder: '7700900123' },
  { code: '+32', label: 'Belgique (+32)', digits: 9, placeholder: '470123456' },
  { code: '+41', label: 'Suisse (+41)', digits: 9, placeholder: '791234567' },
] as const;

const PROFILE_OPTIONS: {
  value: WaitlistProfile;
  apiValue: 'diaspora_owner' | 'local_owner' | 'contractor' | 'architect';
  label: string;
}[] = [
  { value: 'owner_diaspora', apiValue: 'diaspora_owner', label: 'Propriétaire · Diaspora' },
  { value: 'owner_local', apiValue: 'local_owner', label: 'Propriétaire · Côte d’Ivoire' },
  { value: 'contractor', apiValue: 'contractor', label: 'Entreprise BTP / Promoteur' },
  { value: 'architect', apiValue: 'architect', label: 'Architecte / Ingénieur' },
];

type FieldName = 'fullName' | 'email' | 'phone' | 'city' | 'cgu';

const emailSchema = z.string().email('Veuillez saisir une adresse e-mail valide.');

export function WaitlistForm({ selectedProfile, onProfileChange }: WaitlistFormProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState<string>('+225');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [city, setCity] = useState('');
  const [message, setMessage] = useState('');
  const [cguAccepted, setCguAccepted] = useState(false);

  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<{
    reference: string;
    mode: 'live' | 'local';
  } | null>(null);

  const fullNameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const cguRef = useRef<HTMLInputElement>(null);

  const activeCountry =
    COUNTRY_RULES.find((c) => c.code === countryCode) ?? COUNTRY_RULES[0];

  const clearError = (field: FieldName) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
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
    clearError('phone');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const nextErrors: Partial<Record<FieldName, string>> = {};
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      nextErrors.fullName = 'Veuillez renseigner votre nom complet (2 caractères minimum).';
    }
    if (!cleanEmail || !emailSchema.safeParse(cleanEmail).success) {
      nextErrors.email = 'Veuillez saisir une adresse e-mail valide.';
    }
    if (phoneDigits.length !== activeCountry.digits) {
      nextErrors.phone = `Numéro invalide : exactement ${activeCountry.digits} chiffres attendus pour ${activeCountry.code}.`;
    }
    if (!cguAccepted) {
      nextErrors.cgu =
        'L’acceptation du statut d’intermédiaire technologique pur Neria est requise.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.fullName) fullNameRef.current?.focus();
      else if (nextErrors.email) emailRef.current?.focus();
      else if (nextErrors.phone) phoneRef.current?.focus();
      else if (nextErrors.cgu) cguRef.current?.focus();
      return;
    }

    setSubmitting(true);
    const profileMeta =
      PROFILE_OPTIONS.find((p) => p.value === selectedProfile) ?? PROFILE_OPTIONS[0];
    const phoneE164 = `${activeCountry.code}${phoneDigits}`;

    const payload = {
      full_name: cleanName,
      email: cleanEmail,
      phone_e164: phoneE164,
      profile_type: profileMeta ? profileMeta.apiValue : ('diaspora_owner' as const),
      city: city.trim() || undefined,
      message: message.trim() || undefined,
      source: 'landing_web',
    };

    try {
      const res = await fetch(`${APP_CONFIG.apiUrl}/v1/public/waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = (await res.json()) as { id?: string; reference?: string };
        setSubmittedRef({
          reference: data.reference || data.id?.slice(0, 8).toUpperCase() || `NER-${Date.now().toString().slice(-6)}`,
          mode: 'live',
        });
      } else {
        throw new Error('api_error');
      }
    } catch {
      const localRef = `PIL-${Math.floor(100000 + Math.random() * 900000)}`;
      try {
        const existing = JSON.parse(localStorage.getItem('neria_waitlist_backup') || '[]') as unknown[];
        existing.push({ ...payload, reference: localRef, saved_at: new Date().toISOString() });
        localStorage.setItem('neria_waitlist_backup', JSON.stringify(existing));
      } catch {
        // ignore storage quota errors
      }
      setSubmittedRef({ reference: localRef, mode: 'local' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="pilote" className="bg-[var(--color-travertine)] py-24 sm:py-32">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
          {/* Colonne éditoriale */}
          <div className="lg:col-span-5">
            <p className="eyebrow mb-4">07 · Programme Pilote Abidjan &amp; Diaspora</p>
            <h2
              className="font-editorial font-normal text-[var(--color-text-primary)] leading-[1.08] m-0"
              style={{ fontSize: 'clamp(2.1rem, 4vw, 3.2rem)' }}
            >
              Réservez votre place parmi les{' '}
              <em className="italic text-[var(--color-bronze)]">30 chantiers pilotes.</em>
            </h2>
            <p className="mt-5 text-[14.5px] text-[var(--color-text-secondary)] leading-[1.75] m-0">
              Un conseiller Neria vous accompagne pour configurer le périmètre GPS
              de votre parcelle, structurer vos jalons pondérés et inviter votre
              conducteur de travaux.
            </p>

            <div className="mt-9 pt-7 hairline-t space-y-4 text-[13px] text-[var(--color-text-secondary)]">
              <div className="flex items-center justify-between">
                <span>Accès pilote offert</span>
                <span className="font-medium text-[var(--color-text-primary)] tabular-nums">
                  90 jours · 0 FCFA
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Zones couvertes</span>
                <span className="font-medium text-[var(--color-text-primary)]">
                  Grand Abidjan, Bassam, Yamoussoukro
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Délai de réponse</span>
                <span className="font-medium text-[var(--color-text-primary)]">
                  Sous 24 h ouvrées
                </span>
              </div>
            </div>
          </div>

          {/* Formulaire */}
          <div className="lg:col-span-7 bg-[var(--color-ivory)] hairline p-7 sm:p-10">
            {submittedRef ? (
              <div className="py-8 text-center">
                <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--color-status-verified-bg)] text-[var(--color-status-verified)] text-[11.5px] font-semibold uppercase tracking-[0.12em]">
                  Demande enregistrée
                </span>
                <h3 className="font-editorial text-[32px] font-normal text-[var(--color-text-primary)] mt-5 mb-3">
                  Merci, votre dossier pilote est ouvert.
                </h3>
                <p className="text-[14px] text-[var(--color-text-secondary)] max-w-[460px] mx-auto leading-relaxed">
                  Notre équipe vous contactera sous 24 h ouvrées pour planifier
                  le cadrage GPS de votre chantier.
                </p>
                <div className="mt-6 inline-block px-5 py-3 bg-[var(--color-travertine)] hairline font-mono text-[13px] text-[var(--color-text-primary)] tabular-nums">
                  Référence dossier : <strong>{submittedRef.reference}</strong>
                </div>
                {submittedRef.mode === 'local' && (
                  <p className="mt-3 text-[12px] text-[var(--color-text-tertiary)]">
                    Sauvegarde locale sécurisée (mode hors ligne actif).
                  </p>
                )}
                <div className="mt-8">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedRef(null);
                      setFullName('');
                      setEmail('');
                      setPhoneDigits('');
                      setCity('');
                      setMessage('');
                      setCguAccepted(false);
                    }}
                    className="h-[42px] px-6 rounded-full hairline text-[12px] uppercase tracking-[0.12em] font-medium hover:bg-[var(--color-sand)] transition-colors cursor-pointer"
                  >
                    Nouvelle inscription
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-6">
                {/* Profil */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)] mb-2.5">
                    Votre profil
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {PROFILE_OPTIONS.map((opt) => {
                      const active = selectedProfile === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onProfileChange(opt.value)}
                          className={`h-[44px] px-4 rounded-full text-[12.5px] font-medium text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0E0F11] text-[#F6F3ED] border border-[#0E0F11]'
                              : 'bg-[var(--color-travertine)] text-[var(--color-text-primary)] hairline hover:bg-[var(--color-sand)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Nom + Email */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="waitlist-name"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)] mb-2"
                    >
                      Nom complet *
                    </label>
                    <input
                      ref={fullNameRef}
                      id="waitlist-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        clearError('fullName');
                      }}
                      placeholder="Ex. Kouassi Jean-Marc"
                      className={`w-full h-[46px] px-4 rounded-[10px] bg-[var(--color-travertine)] text-[14px] text-[var(--color-text-primary)] outline-none transition-colors ${
                        errors.fullName
                          ? 'border border-[#DC2626]'
                          : 'hairline focus:border-[var(--color-bronze)]'
                      }`}
                    />
                    {errors.fullName && (
                      <p className="mt-1.5 text-[12px] text-[#DC2626] m-0">{errors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="waitlist-email"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)] mb-2"
                    >
                      Adresse e-mail *
                    </label>
                    <input
                      ref={emailRef}
                      id="waitlist-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value.replace(/\s/g, ''));
                        clearError('email');
                      }}
                      placeholder="prenom.nom@domaine.com"
                      className={`w-full h-[46px] px-4 rounded-[10px] bg-[var(--color-travertine)] text-[14px] text-[var(--color-text-primary)] outline-none transition-colors ${
                        errors.email
                          ? 'border border-[#DC2626]'
                          : 'hairline focus:border-[var(--color-bronze)]'
                      }`}
                    />
                    {errors.email && (
                      <p className="mt-1.5 text-[12px] text-[#DC2626] m-0">{errors.email}</p>
                    )}
                  </div>
                </div>

                {/* Téléphone strict + Ville */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="waitlist-phone"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)] mb-2"
                    >
                      Téléphone / WhatsApp * ({activeCountry.digits} chiffres)
                    </label>
                    <div className="flex gap-2">
                      <select
                        aria-label="Indicatif pays"
                        value={countryCode}
                        onChange={(e) => {
                          setCountryCode(e.target.value);
                          setPhoneDigits('');
                          clearError('phone');
                        }}
                        className="h-[46px] px-2.5 rounded-[10px] bg-[var(--color-travertine)] hairline text-[13px] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-bronze)] shrink-0"
                      >
                        {COUNTRY_RULES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code}
                          </option>
                        ))}
                      </select>
                      <input
                        ref={phoneRef}
                        id="waitlist-phone"
                        type="tel"
                        inputMode="numeric"
                        value={phoneDigits}
                        onChange={(e) => handlePhoneChange(e.target.value)}
                        placeholder={activeCountry.placeholder}
                        className={`w-full h-[46px] px-4 rounded-[10px] bg-[var(--color-travertine)] text-[14px] text-[var(--color-text-primary)] tabular-nums outline-none transition-colors ${
                          errors.phone
                            ? 'border border-[#DC2626]'
                            : 'hairline focus:border-[var(--color-bronze)]'
                        }`}
                      />
                    </div>
                    {errors.phone && (
                      <p className="mt-1.5 text-[12px] text-[#DC2626] m-0">{errors.phone}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="waitlist-city"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)] mb-2"
                    >
                      Localisation du chantier
                    </label>
                    <input
                      id="waitlist-city"
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Ex. Cocody Riviera, Assinie, Bingerville"
                      className="w-full h-[46px] px-4 rounded-[10px] bg-[var(--color-travertine)] hairline focus:border-[var(--color-bronze)] text-[14px] text-[var(--color-text-primary)] outline-none transition-colors"
                    />
                  </div>
                </div>

                {/* Message optionnel */}
                <div>
                  <label
                    htmlFor="waitlist-msg"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)] mb-2"
                  >
                    Votre projet (optionnel)
                  </label>
                  <textarea
                    id="waitlist-msg"
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Villa R+1, immeuble locatif, stade actuel des travaux…"
                    className="w-full p-4 rounded-[10px] bg-[var(--color-travertine)] hairline focus:border-[var(--color-bronze)] text-[14px] text-[var(--color-text-primary)] outline-none transition-colors resize-none"
                  />
                </div>

                {/* Consentement CGU Intermédiaire */}
                <div>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      ref={cguRef}
                      type="checkbox"
                      checked={cguAccepted}
                      onChange={(e) => {
                        setCguAccepted(e.target.checked);
                        clearError('cgu');
                      }}
                      className="mt-1 w-4 h-4 accent-[#0E0F11] shrink-0 cursor-pointer"
                    />
                    <span className="text-[12.5px] text-[var(--color-text-secondary)] leading-relaxed">
                      J&apos;accepte les{' '}
                      <strong className="text-[var(--color-text-primary)] font-medium">
                        CGU Intermédiaire technologique pur Neria
                      </strong>{' '}
                      et reconnais que Neria fournit exclusivement un outil de
                      suivi documentaire et géolocalisé, sans engagement sur
                      l&apos;exécution des travaux.
                    </span>
                  </label>
                  {errors.cgu && (
                    <p className="mt-1.5 text-[12px] text-[#DC2626] m-0">{errors.cgu}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="arch-cta w-full h-[50px] px-7 rounded-full bg-[#0E0F11] hover:bg-[var(--color-bronze)] text-[#F6F3ED] text-[12px] font-semibold uppercase tracking-[0.14em] inline-flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Enregistrement en cours…'
                      : 'Rejoindre le programme pilote'}
                  </span>
                  {!submitting && (
                    <span className="arch-arrow" aria-hidden="true">→</span>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
