const PILLARS = [
  {
    num: '01',
    title: 'Preuves GPS & Geofencing 200 m',
    tag: 'SHA-256 · Haversine',
    description:
      'Chaque photographie capture automatiquement les coordonnées WGS84, la précision en mètres et une empreinte cryptographique SHA-256 scellée. Toute prise hors du périmètre de 200 m est signalée sans ambiguïté.',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25">
        <path d="M12 21s-6-5.686-6-11a6 6 0 1 1 12 0c0 5.314-6 11-6 11Z" />
        <circle cx="12" cy="10" r="2.2" />
      </svg>
    ),
  },
  {
    num: '02',
    title: 'Chat Temps Réel Contextuel',
    tag: 'WebSockets · Fils par jalon',
    description:
      'Finis les messages perdus dans des groupes généralistes. Chaque jalon, photo contestée ou incident ouvre son propre fil de discussion horodaté, avec relais de notification WhatsApp et file hors connexion.',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25">
        <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H9l-5 4V6.5Z" />
        <path d="M8.5 9.5h7M8.5 12.5h4.5" />
      </svg>
    ),
  },
  {
    num: '03',
    title: 'Coffre-fort Documents Terrain',
    tag: 'AES-256 · ClamAV · URL 5 min',
    description:
      'Vos ACD, titres fonciers, permis de construire et plans d’architecte sont scannés par antivirus ClamAV, chiffrés AES-256 au repos et consultés uniquement via URL signée valable 5 minutes avec filigrane nominatif.',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25">
        <rect x="4" y="10" width="16" height="10" rx="2" />
        <path d="M8 10V7a4 4 0 1 1 8 0v3" />
        <circle cx="12" cy="15" r="1.25" />
      </svg>
    ),
  },
  {
    num: '04',
    title: 'Rapports PDF & Budget FCFA',
    tag: 'Avancement pondéré · Export',
    description:
      'Suivez le taux d’avancement réel pondéré par lot technique, comparez le budget engagé au prévisionnel en FCFA et générez en un clic un rapport PDF horodaté pour vos archives ou votre banque.',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25">
        <path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </svg>
    ),
  },
];

export function BentoGrid() {
  return (
    <section
      id="fonctionnement"
      className="bg-[#0E0F11] text-[#F6F3ED] py-24 sm:py-32"
    >
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 pb-14 hairline-dark-b">
          <div className="max-w-[680px]">
            <p className="eyebrow-light mb-4">04 · Architecture de confiance</p>
            <h2
              className="font-editorial font-light text-[#F6F3ED] leading-[1.06] tracking-[-0.015em] m-0"
              style={{ fontSize: 'clamp(2.2rem, 4.4vw, 3.6rem)' }}
            >
              Quatre piliers conçus pour l&apos;exigence du{' '}
              <em className="italic text-[#D4B483]">chantier réel.</em>
            </h2>
          </div>
          <p className="max-w-[380px] text-[13.5px] text-[#F6F3ED]/68 leading-[1.7] m-0">
            Zéro gadget superflu. Chaque composant est pensé pour résister aux
            coupures réseau, au plein soleil et aux impératifs juridiques du
            foncier en Côte d&apos;Ivoire.
          </p>
        </div>

        {/* Grille 4 piliers à filets 1px rgba(246,243,237,0.12) */}
        <div className="grid grid-cols-1 md:grid-cols-2 border-b border-[#F6F3ED]/12">
          {PILLARS.map((pillar, idx) => (
            <div
              key={pillar.num}
              className={`p-8 sm:p-10 lg:p-12 transition-colors duration-500 hover:bg-[#18191C] ${
                idx % 2 === 1 ? 'md:border-l md:border-[#F6F3ED]/12' : ''
              } ${idx >= 2 ? 'border-t border-[#F6F3ED]/12' : ''} ${
                idx === 1 ? 'border-t md:border-t-0 border-[#F6F3ED]/12' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-4 mb-8">
                <span className="font-editorial text-[34px] font-light leading-none text-[#D4B483] tabular-nums">
                  {pillar.num}
                </span>
                <span className="text-[#D4B483]">{pillar.icon}</span>
              </div>

              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F6F3ED]/50 mb-3">
                {pillar.tag}
              </p>

              <h3 className="font-editorial text-[27px] sm:text-[30px] font-normal text-[#F6F3ED] leading-[1.15] m-0">
                {pillar.title}
              </h3>

              <p className="mt-4 text-[14px] text-[#F6F3ED]/72 leading-[1.75] m-0">
                {pillar.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
