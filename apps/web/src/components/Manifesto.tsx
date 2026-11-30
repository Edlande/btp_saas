const METRICS = [
  {
    value: '±8 m',
    label: 'Précision GPS terrain',
    detail: 'Empreinte SHA-256 scellée à la prise de vue',
  },
  {
    value: '200 m',
    label: 'Rayon geofence chantier',
    detail: 'Vérification Haversine automatique sur site',
  },
  {
    value: '5 min',
    label: 'Validité URL filigranée',
    detail: 'Accès temporaire aux titres fonciers & ACD',
  },
  {
    value: '0 FCFA',
    label: 'Programme pilote',
    detail: '90 jours offerts pour les 30 premiers chantiers',
  },
];

export function Manifesto() {
  return (
    <section className="bg-[var(--color-ivory)] text-[var(--color-text-primary)] py-24 sm:py-32 hairline-b">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
        <div className="max-w-[960px]">
          <p className="eyebrow mb-6">02 · Manifeste de transparence</p>
          <h2
            className="font-editorial font-light leading-[1.15] tracking-[-0.015em] text-[var(--color-text-secondary)] m-0"
            style={{ fontSize: 'clamp(2rem, 4.1vw, 3.35rem)' }}
          >
            Construire à distance ne devrait jamais reposer sur des photos
            floues envoyées par messagerie.{' '}
            <span className="text-[var(--color-text-primary)]">
              Neria remplace le doute par une{' '}
              <em className="italic text-[var(--color-bronze)] font-normal">
                architecture de preuves
              </em>{' '}
              — lisible à Paris, Montréal comme sur le chantier à Abidjan.
            </span>
          </h2>
        </div>

        {/* 4 KPIs monumentaux à filets 1px */}
        <div className="mt-16 sm:mt-20 pt-10 hairline-t grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-10 lg:gap-y-0 lg:divide-x divide-[var(--color-border-default)]">
          {METRICS.map((metric) => (
            <div key={metric.label} className="lg:px-8 first:lg:pl-0 last:lg:pr-0">
              <div className="font-editorial font-light text-[44px] sm:text-[52px] leading-none tracking-[-0.02em] text-[var(--color-text-primary)] tabular-nums">
                {metric.value}
              </div>
              <div className="mt-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--color-bronze)]">
                {metric.label}
              </div>
              <p className="mt-1.5 text-[13px] text-[var(--color-text-secondary)] leading-relaxed m-0">
                {metric.detail}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
