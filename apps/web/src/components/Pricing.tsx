import { APP_ROUTES } from '../config';

export type WaitlistProfile =
  | 'owner_diaspora'
  | 'owner_local'
  | 'contractor'
  | 'architect';

interface PricingProps {
  onSelectPlan: (profile: WaitlistProfile) => void;
}

const PLANS: {
  name: string;
  tag: string;
  price: string;
  period: string;
  description: string;
  featured?: boolean;
  profile: WaitlistProfile;
  ctaLabel: string;
  href: string;
  features: string[];
}[] = [
  {
    name: 'Pilote Découverte',
    tag: '30 premiers chantiers',
    price: '0 FCFA',
    period: '/ 90 jours',
    description:
      'Testez Neria en conditions réelles sur votre premier projet résidentiel sans engagement.',
    profile: 'owner_diaspora',
    ctaLabel: 'Démarrer le pilote',
    href: APP_ROUTES.registerOwner,
    features: [
      '1 chantier actif géolocalisé (geofence 200 m)',
      'Preuves photo GPS + empreinte SHA-256 illimitées',
      'Mode hors connexion terrain (IndexedDB)',
      'Chat temps réel #general + fils par jalon',
    ],
  },
  {
    name: 'Propriétaire Sérénité',
    tag: 'Recommandé · Diaspora & Local',
    price: '15 000 FCFA',
    period: '/ mois',
    description:
      'La formule complète pour piloter votre construction à distance avec archivage foncier sécurisé.',
    featured: true,
    profile: 'owner_diaspora',
    ctaLabel: 'Choisir Sérénité',
    href: APP_ROUTES.registerOwner,
    features: [
      'Jusqu’à 2 chantiers simultanés & membres illimités',
      'Coffre-fort AES-256 (ACD, Titre foncier, filigrane 5 min)',
      'Validation / contestation motivée par jalon (RG-06)',
      'Rapports PDF mensuels consolidés en FCFA',
    ],
  },
  {
    name: 'Cabinet & Entreprise BTP',
    tag: 'Multi-chantiers · Équipes',
    price: '40 000 FCFA',
    period: '/ mois',
    description:
      'Pour les architectes, promoteurs et entreprises générales souhaitant professionnaliser leur suivi client.',
    profile: 'contractor',
    ctaLabel: 'Ouvrir un espace Pro',
    href: APP_ROUTES.registerPro,
    features: [
      'Jusqu’à 10 chantiers actifs & conducteurs de travaux',
      'Rapports PDF en marque blanche avec logo cabinet',
      'Journal d’audit complet & gestion fine des rôles',
      'Accompagnement prioritaire à Abidjan',
    ],
  },
];

export function Pricing({ onSelectPlan }: PricingProps) {
  return (
    <section id="tarifs" className="bg-[var(--color-ivory)] py-24 sm:py-32 hairline-b">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
          <div className="max-w-[640px]">
            <p className="eyebrow mb-4">06 · Tarifs Pilote FCFA</p>
            <h2
              className="font-editorial font-normal text-[var(--color-text-primary)] leading-[1.08] tracking-[-0.015em] m-0"
              style={{ fontSize: 'clamp(2.1rem, 4vw, 3.2rem)' }}
            >
              Une tarification claire, sans commission sur vos{' '}
              <em className="italic text-[var(--color-bronze)]">travaux.</em>
            </h2>
          </div>
          <p className="max-w-[360px] text-[13.5px] text-[var(--color-text-secondary)] m-0">
            Abonnement fixe en FCFA. Aucun pourcentage prélevé sur vos marchés
            ou vos virements chantier.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-7 items-stretch">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`flex flex-col justify-between p-8 sm:p-9 transition-colors ${
                plan.featured
                  ? 'bg-[#0E0F11] text-[#F6F3ED] border border-[#D4B483]/45'
                  : 'bg-[var(--color-surface-card)] text-[var(--color-text-primary)] hairline'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-3 mb-6">
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-[0.15em] ${
                      plan.featured ? 'text-[#D4B483]' : 'text-[var(--color-bronze)]'
                    }`}
                  >
                    {plan.tag}
                  </span>
                </div>

                <h3 className="font-editorial text-[28px] font-normal leading-tight m-0">
                  {plan.name}
                </h3>

                <div className="mt-6 flex items-baseline gap-2">
                  <span className="font-editorial text-[42px] font-light leading-none tabular-nums">
                    {plan.price}
                  </span>
                  <span
                    className={`text-[12.5px] ${
                      plan.featured ? 'text-[#F6F3ED]/60' : 'text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {plan.period}
                  </span>
                </div>

                <p
                  className={`mt-4 text-[13.5px] leading-[1.68] m-0 ${
                    plan.featured ? 'text-[#F6F3ED]/72' : 'text-[var(--color-text-secondary)]'
                  }`}
                >
                  {plan.description}
                </p>

                <ul
                  className={`mt-7 pt-6 space-y-3.5 list-none p-0 m-0 border-t ${
                    plan.featured
                      ? 'border-[#F6F3ED]/14 text-[#F6F3ED]/85'
                      : 'border-[var(--color-border-default)] text-[var(--color-text-primary)]'
                  }`}
                >
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-3 text-[13px] leading-relaxed">
                      <span
                        className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                          plan.featured ? 'bg-[#D4B483]' : 'bg-[var(--color-bronze)]'
                        }`}
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-9 flex flex-col gap-2.5">
                <a
                  href={plan.href}
                  className={`arch-cta inline-flex items-center justify-between h-[46px] px-6 rounded-full text-[11.5px] font-semibold uppercase tracking-[0.13em] transition-colors no-underline ${
                    plan.featured
                      ? 'bg-[#F6F3ED] text-[#0E0F11] hover:bg-[#D4B483]'
                      : 'bg-[#0E0F11] text-[#F6F3ED] hover:bg-[var(--color-bronze)]'
                  }`}
                >
                  <span>{plan.ctaLabel}</span>
                  <span className="arch-arrow" aria-hidden="true">→</span>
                </a>
                <a
                  href="#pilote"
                  onClick={() => onSelectPlan(plan.profile)}
                  className={`text-center text-[11.5px] py-1.5 no-underline transition-colors ${
                    plan.featured
                      ? 'text-[#F6F3ED]/65 hover:text-[#D4B483]'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-bronze)]'
                  }`}
                >
                  Ou demander un rappel pilote
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
