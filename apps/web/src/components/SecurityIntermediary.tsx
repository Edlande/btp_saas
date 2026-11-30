const STEPS = [
  {
    num: '01',
    title: 'Inscription',
    detail:
      'Créez votre espace Propriétaire ou Entreprise BTP en moins de 2 minutes avec vérification OTP.',
  },
  {
    num: '02',
    title: 'Cadrage GPS',
    detail:
      'Définissez les coordonnées du terrain (rayon 200 m), les lots techniques pondérés et le budget FCFA.',
  },
  {
    num: '03',
    title: 'Preuves Terrain',
    detail:
      'Les équipes capturent photos, vidéos et incidents sur site — même sans connexion mobile.',
  },
  {
    num: '04',
    title: 'Validation & PDF',
    detail:
      'Validez ou contestez chaque jalon à distance et téléchargez vos rapports PDF certifiés.',
  },
];

const SECURITY_FACTS = [
  { label: 'Chiffrement au repos', value: 'AES-256-GCM (coffre-fort foncier isolé)' },
  { label: 'Contrôle des fichiers', value: 'Scan antivirus ClamAV avant stockage' },
  { label: 'Consultation sécurisée', value: 'Filigrane dynamique nominatif · URL 5 min' },
  { label: 'Cadre réglementaire', value: 'Loi n° 2013-450 · Conformité ARTCI Côte d’Ivoire' },
];

export function SecurityIntermediary() {
  return (
    <section id="securite" className="bg-[var(--color-ivory)] text-[var(--color-text-primary)]">
      {/* 05A — Frise Processus Horizontal */}
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-24 sm:py-28">
        <div className="max-w-[680px] mb-14">
          <p className="eyebrow mb-4">05 · Déroulé d&apos;un chantier sur Neria</p>
          <h2
            className="font-editorial font-normal text-[var(--color-text-primary)] leading-[1.08] tracking-[-0.015em] m-0"
            style={{ fontSize: 'clamp(2.1rem, 4vw, 3.2rem)' }}
          >
            Quatre temps simples, du premier coup de pioche à la{' '}
            <em className="italic text-[var(--color-bronze)]">remise des clés.</em>
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-b border-[var(--color-border-default)] divide-y sm:divide-y-0 lg:divide-x divide-[var(--color-border-default)]">
          {STEPS.map((step) => (
            <div key={step.num} className="py-8 lg:px-7 first:lg:pl-0 last:lg:pr-0">
              <div className="flex items-center justify-between mb-5">
                <span className="font-editorial text-[32px] font-light text-[var(--color-bronze)] leading-none tabular-nums">
                  {step.num}
                </span>
                <span className="text-[12px] text-[var(--color-text-tertiary)]" aria-hidden="true">
                  →
                </span>
              </div>
              <h3 className="font-editorial text-[24px] font-medium text-[var(--color-text-primary)] m-0">
                {step.title}
              </h3>
              <p className="mt-3 text-[13.5px] text-[var(--color-text-secondary)] leading-[1.68] m-0">
                {step.detail}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* 05B — Bloc Statut d'Intermédiaire Technologique Pur */}
      <div className="bg-[var(--color-travertine)] hairline-t hairline-b py-20 sm:py-24">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-6">
              <p className="eyebrow mb-4">Statut juridique &amp; protection foncière</p>
              <h3
                className="font-editorial font-normal text-[var(--color-text-primary)] leading-[1.1] m-0"
                style={{ fontSize: 'clamp(1.9rem, 3.2vw, 2.75rem)' }}
              >
                Intermédiaire technologique pur.{' '}
                <em className="italic text-[var(--color-bronze)]">
                  Zéro ambiguïté juridique.
                </em>
              </h3>
              <p className="mt-5 text-[14.5px] text-[var(--color-text-secondary)] leading-[1.75] m-0">
                Neria fournit exclusivement une infrastructure logicielle de
                traçabilité, de communication et d&apos;archivage sécurisé. La
                plateforme n&apos;est ni maître d&apos;œuvre, ni constructeur, ni
                mandataire financier, et n&apos;engage aucune garantie sur
                l&apos;exécution matérielle des travaux ni sur les règlements
                convenus entre propriétaires et prestataires.
              </p>
              <p className="mt-4 text-[13.5px] text-[var(--color-text-secondary)] leading-[1.7] m-0">
                Cette neutralité totale protège vos droits : chaque partie
                dispose d&apos;un journal horodaté indépendant, exportable à tout
                moment.
              </p>
            </div>

            <div className="lg:col-span-6 bg-[var(--color-ivory)] hairline p-7 sm:p-9">
              <div className="flex items-center justify-between pb-5 hairline-b">
                <span className="eyebrow">Coffre-fort Documents Terrain</span>
                <span className="font-mono text-[11px] text-[var(--color-status-verified)] bg-[var(--color-status-verified-bg)] px-2.5 py-1 rounded-full">
                  AES-256 · Actif
                </span>
              </div>

              <dl className="divide-y divide-[var(--color-border-default)] m-0">
                {SECURITY_FACTS.map((fact) => (
                  <div
                    key={fact.label}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                  >
                    <dt className="text-[12.5px] uppercase tracking-[0.08em] text-[var(--color-text-secondary)] font-medium">
                      {fact.label}
                    </dt>
                    <dd className="text-[13.5px] font-medium text-[var(--color-text-primary)] m-0 sm:text-right">
                      {fact.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
