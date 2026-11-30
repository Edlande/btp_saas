import { APP_ROUTES } from '../config';

const HERO_LANDMARKS = [
  {
    code: 'GPS ±8 m',
    label: 'Preuve certifiée · SHA-256 & Geofencing 200 m',
  },
  {
    code: 'AES-256',
    label: 'Documents fonciers chiffrés & filigranés (5 min)',
  },
  {
    code: '100 % Neutre',
    label: 'Intermédiaire technologique pur · Loi 2013-450',
  },
];

export function Hero() {
  return (
    <section
      id="accueil"
      className="relative min-h-screen w-full bg-[#0E0F11] text-[#F6F3ED] flex flex-col justify-between overflow-hidden"
    >
      {/* Photographie plein bord + Voile cinématographique */}
      <div className="absolute inset-0 z-0">
        <img
          src="/images/hero-villa-abidjan.png"
          alt="Architecture résidentielle contemporaine à Abidjan, Cocody Riviera"
          className="w-full h-full object-cover object-center scale-[1.01]"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(14,15,17,0.62) 0%, rgba(14,15,17,0.22) 44%, rgba(14,15,17,0.86) 100%)',
          }}
        />
      </div>

      {/* Espace réservé Navbar */}
      <div className="h-[72px] shrink-0 relative z-10" />

      {/* Contenu éditorial central */}
      <div className="relative z-10 max-w-[1280px] w-full mx-auto px-5 sm:px-8 py-14 sm:py-20">
        <div className="max-w-[880px]">
          <p className="eyebrow-light mb-6">
            Suivi de chantiers · Côte d&apos;Ivoire &amp; Diaspora
          </p>

          <h1
            className="font-editorial font-light text-[#F6F3ED] tracking-[-0.02em] leading-[1.02] m-0"
            style={{ fontSize: 'clamp(3rem, 6.8vw, 5.8rem)' }}
          >
            Bâtissez en Côte d&apos;Ivoire en toute{' '}
            <em className="italic font-light text-[#D4B483]">sérénité.</em>
          </h1>

          <p className="mt-7 max-w-[560px] text-[15px] sm:text-[16px] leading-[1.7] text-[#F6F3ED]/80 font-normal">
            Chaque étape de votre chantier documentée par preuves photographiques
            géolocalisées non falsifiables, échanges centralisés par jalon et
            coffre-fort foncier chiffré.
          </p>

          {/* Double CTA architectural */}
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <a
              href={APP_ROUTES.registerOwner}
              className="arch-cta inline-flex items-center gap-3 h-[50px] px-7 rounded-full bg-[#F6F3ED] text-[#0E0F11] hover:bg-[#D4B483] text-[12px] font-semibold uppercase tracking-[0.14em] transition-colors no-underline"
            >
              <span>Je fais construire</span>
              <span className="arch-arrow" aria-hidden="true">→</span>
            </a>

            <a
              href={APP_ROUTES.registerPro}
              className="arch-cta inline-flex items-center gap-3 h-[50px] px-7 rounded-full bg-[#0E0F11]/45 hover:bg-[#0E0F11]/70 text-[#F6F3ED] border border-[#F6F3ED]/28 hover:border-[#D4B483]/70 backdrop-blur-md text-[12px] font-medium uppercase tracking-[0.14em] transition-colors no-underline"
            >
              <span>Je suis un pro du BTP</span>
              <span className="arch-arrow" aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </div>

      {/* Barre flottante inférieure en verre dépoli */}
      <div className="relative z-10 w-full border-t border-[#F6F3ED]/15 bg-[#0E0F11]/52 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#F6F3ED]/14">
            {HERO_LANDMARKS.map((item) => (
              <div key={item.code} className="py-4 sm:py-5 md:px-6 first:md:pl-0 last:md:pr-0 flex items-center justify-between md:justify-start gap-4">
                <span className="font-mono text-[11.5px] font-medium tracking-[0.06em] text-[#D4B483] tabular-nums shrink-0">
                  {item.code}
                </span>
                <span className="text-[12.5px] text-[#F6F3ED]/78 leading-snug">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
