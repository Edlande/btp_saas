const PILLARS = [
  {
    id: 'gps',
    title: 'Preuves GPS & Geofencing',
    tagline: 'Voyez ce qui se passe vraiment sur votre parcelle.',
    description:
      'Chaque photo ou vidéo (jusqu’à 60 s) prise sur le terrain verrouille automatiquement ses coordonnées WGS84, l’heure UTC et une empreinte SHA-256. Le périmètre du chantier classe instantanément chaque preuve, même hors connexion.',
    metaLeft: 'Classification Haversine',
    pillLabel: 'Vérifiée sur site',
    pillVariant: 'neria-pill-verified',
    icon: (
      <svg
        width="19"
        height="19"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    ),
  },
  {
    id: 'chat',
    title: 'Chat Temps Réel Contextuel',
    tagline: 'Décidez vite, sans courir après l’information.',
    description:
      'Fini les messages noyés dans WhatsApp. Discutez dans un canal dédié au projet et ouvrez des fils ciblés sur un jalon, un incident ou une photo précise, avec alertes WhatsApp / SMS dès qu’une validation est attendue.',
    metaLeft: 'Fils par jalon & incident',
    pillLabel: 'Sync hors ligne',
    pillVariant: 'neria-pill-neutral',
    icon: (
      <svg
        width="19"
        height="19"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  {
    id: 'pdf-budget',
    title: 'Rapports PDF & Budget FCFA',
    tagline: 'Des comptes clairs pour des relations durables.',
    description:
      'Suivez le budget prévu et vos dépenses déclarées en FCFA poste par poste avec alertes automatiques à 90 % et 100 %. Générez en 2 minutes un rapport PDF mensuel figé regroupant avancement pondéré et preuves terrain.',
    metaLeft: 'Alertes seuil 90 %',
    pillLabel: 'Export PDF 1 clic',
    pillVariant: 'neria-pill-warning',
    icon: (
      <svg
        width="19"
        height="19"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    ),
  },
] as const;

const STEPS = [
  {
    num: '01',
    title: 'Créez le projet & les jalons',
    text: 'Choisissez un modèle (villa, immeuble, rénovation), placez la parcelle sur la carte et invitez vos intervenants par lien WhatsApp ou SMS.',
  },
  {
    num: '02',
    title: 'Documentez sur le terrain',
    text: 'Le chef de chantier capture ses photos, vidéos courtes et notes d’une seule main, même sans réseau, avec synchronisation automatique.',
  },
  {
    num: '03',
    title: 'Suivez, validez et archivez',
    text: 'Vous consultez l’avancement en temps réel, validez ou contestez chaque jalon en 1 clic et téléchargez vos rapports PDF mensuels.',
  },
] as const;

export function Pillars() {
  return (
    <section id="fonctionnement" className="py-16 lg:py-[88px] neria-border-t">
      <div className="mx-auto max-w-[1160px] px-6">
        <div className="mb-12 max-w-[660px]">
          <div className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-brand-accent">
            3 Piliers de Confiance
          </div>
          <h2 className="mb-3 font-display text-[26px] font-semibold leading-[1.2] tracking-[-0.025em] text-text-primary sm:text-[34px]">
            Tout ce qu&apos;il faut pour piloter un chantier sereinement, rien de superflu.
          </h2>
          <p className="text-[15.5px] leading-[1.65] text-text-secondary">
            Conçu pour la réalité du terrain en Côte d&apos;Ivoire (réseau intermittent, soleil
            fort) et l&apos;exigence de clarté des propriétaires à distance.
          </p>
        </div>

        {/* Grille 3 Piliers */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {PILLARS.map((pillar) => (
            <article key={pillar.id} className="neria-card flex flex-col justify-between p-6">
              <div>
                <div className="mb-[18px] grid h-10 w-10 place-items-center rounded-[10px] bg-surface-subtle text-brand-primary neria-border">
                  {pillar.icon}
                </div>
                <h3 className="mb-1.5 font-display text-[16px] font-semibold tracking-[-0.015em] text-text-primary">
                  {pillar.title}
                </h3>
                <p className="mb-2 text-[12.5px] font-medium text-text-primary">{pillar.tagline}</p>
                <p className="mb-4 text-[13.8px] leading-[1.6] text-text-secondary">
                  {pillar.description}
                </p>
              </div>
              <div className="flex items-center justify-between pt-3.5 text-[12px] text-text-secondary neria-border-t">
                <span>{pillar.metaLeft}</span>
                <span className={`neria-pill ${pillar.pillVariant} !px-2 !py-0.5 !text-[11px]`}>
                  {pillar.pillLabel}
                </span>
              </div>
            </article>
          ))}
        </div>

        {/* 3 étapes — Opérationnel en moins de 10 minutes */}
        <div className="mt-10 neria-card p-6 lg:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary">
                Comment ça marche
              </span>
              <h3 className="mt-0.5 font-display text-[18px] font-semibold tracking-[-0.02em] text-text-primary">
                Opérationnel sur votre chantier en moins de 10 minutes.
              </h3>
            </div>
            <span className="neria-pill neria-pill-neutral">PWA sans téléchargement lourd</span>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {STEPS.map((step) => (
              <div key={step.num} className="flex flex-col gap-1.5">
                <span className="font-mono text-[12px] font-semibold text-brand-accent tabular-nums">
                  {step.num}
                </span>
                <h4 className="font-display text-[14.5px] font-semibold text-text-primary">
                  {step.title}
                </h4>
                <p className="text-[13.2px] leading-[1.6] text-text-secondary">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
