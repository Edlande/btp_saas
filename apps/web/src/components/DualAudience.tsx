import { APP_ROUTES } from '../config';

const AUDIENCES = [
  {
    id: 'proprietaires',
    badge: 'Propriétaires & Diaspora',
    image: '/images/diaspora-architecture.png',
    imageAlt: 'Suivi de chantier immobilier à distance pour propriétaires et diaspora ivoirienne',
    eyebrow: 'Maîtrise d’ouvrage à distance',
    title: 'Gardez la maîtrise de votre projet, où que vous viviez.',
    description:
      'Suivez l’avancement pondéré réel, validez chaque jalon avant décaissement et conservez vos documents fonciers dans un coffre-fort chiffré.',
    points: [
      'Photos géolocalisées vérifiées dans le périmètre exact du terrain',
      'Validation ou contestation motivée par jalon avec historique scellé',
      'Budget consolidé en FCFA et rapports PDF prêts à archiver',
    ],
    ctaLabel: 'Je fais construire',
    ctaHref: APP_ROUTES.registerOwner,
  },
  {
    id: 'professionnels',
    badge: 'Entreprises & Architectes BTP',
    image: '/images/site-inspection-tablet.png',
    imageAlt: 'Ingénieur et conducteur de travaux inspectant un chantier BTP sur tablette',
    eyebrow: 'Exécution terrain & crédibilité',
    title: 'Valorisez la rigueur de vos chantiers auprès de vos clients.',
    description:
      'Capturez vos preuves même sans réseau mobile, structurez vos échanges par lot technique et réduisez les litiges de facturation.',
    points: [
      'Mode hors connexion natif (IndexedDB) avec synchronisation sans perte',
      'Mode Plein Soleil haute lisibilité utilisable d’une main sur le terrain',
      'Fils de discussion reliés aux jalons, incidents et photos certifiées',
    ],
    ctaLabel: 'Je suis un pro du BTP',
    ctaHref: APP_ROUTES.registerPro,
  },
];

export function DualAudience() {
  return (
    <section className="bg-[var(--color-travertine)] py-24 sm:py-32 hairline-b">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
          <div className="max-w-[620px]">
            <p className="eyebrow mb-4">03 · Deux espaces, une même vérité terrain</p>
            <h2
              className="font-editorial font-normal text-[var(--color-text-primary)] leading-[1.08] tracking-[-0.015em] m-0"
              style={{ fontSize: 'clamp(2.1rem, 4vw, 3.2rem)' }}
            >
              Conçu pour ceux qui financent et ceux qui{' '}
              <em className="italic text-[var(--color-bronze)]">bâtissent.</em>
            </h2>
          </div>
          <p className="max-w-[360px] text-[13.5px] text-[var(--color-text-secondary)] m-0">
            Un langage commun entre la diaspora, les propriétaires locaux, les
            architectes et les entreprises générales de Côte d&apos;Ivoire.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {AUDIENCES.map((item) => (
            <article
              key={item.id}
              id={item.id}
              className="group bg-[var(--color-ivory)] hairline flex flex-col justify-between overflow-hidden"
            >
              <div>
                {/* Image 16/10 avec zoom lent + badge verre dépoli */}
                <div className="relative aspect-[16/10] overflow-hidden bg-[#0E0F11]">
                  <img
                    src={item.image}
                    alt={item.imageAlt}
                    className="w-full h-full object-cover arch-zoom"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(14,15,17,0.06) 40%, rgba(14,15,17,0.58) 100%)',
                    }}
                  />
                  <span className="absolute bottom-4 left-4 px-3.5 py-1.5 rounded-full bg-[#0E0F11]/62 backdrop-blur-md border border-[#F6F3ED]/22 text-[11px] font-medium uppercase tracking-[0.14em] text-[#F6F3ED]">
                    {item.badge}
                  </span>
                </div>

                {/* Corps éditorial */}
                <div className="p-7 sm:p-9">
                  <p className="eyebrow mb-3">{item.eyebrow}</p>
                  <h3 className="font-editorial text-[28px] sm:text-[32px] font-normal leading-[1.15] text-[var(--color-text-primary)] m-0">
                    {item.title}
                  </h3>
                  <p className="mt-4 text-[14px] text-[var(--color-text-secondary)] leading-[1.7] m-0">
                    {item.description}
                  </p>

                  <ul className="mt-7 divide-y divide-[var(--color-border-default)] border-t border-b border-[var(--color-border-default)] list-none p-0 m-0">
                    {item.points.map((point) => (
                      <li
                        key={point}
                        className="py-3.5 flex items-start gap-3 text-[13.5px] text-[var(--color-text-primary)]"
                      >
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[var(--color-bronze)] shrink-0" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="px-7 sm:px-9 pb-8">
                <a
                  href={item.ctaHref}
                  className="arch-cta inline-flex items-center justify-between w-full h-[48px] px-6 rounded-full bg-[#0E0F11] text-[#F6F3ED] hover:bg-[var(--color-bronze)] text-[11.5px] font-semibold uppercase tracking-[0.14em] transition-colors no-underline"
                >
                  <span>{item.ctaLabel}</span>
                  <span className="arch-arrow" aria-hidden="true">→</span>
                </a>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
