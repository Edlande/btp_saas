import { APP_ROUTES } from '../config';

export function Footer() {
  return (
    <footer className="bg-[#0E0F11] text-[#F6F3ED] pt-20 sm:pt-28 pb-12">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
        {/* Bandeau supérieur */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-12 pb-16 hairline-dark-b">
          <div className="md:col-span-5">
            <div className="font-editorial text-[34px] font-light tracking-[0.22em] uppercase leading-none text-[#F6F3ED]">
              NERIA
            </div>
            <p className="mt-5 max-w-[360px] text-[13.5px] text-[#F6F3ED]/65 leading-[1.75] m-0">
              Plateforme d&apos;intermédiation technologique pour le suivi
              documenté de chantiers BTP en Côte d&apos;Ivoire et depuis la
              diaspora.
            </p>
            <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.14em] text-[#D4B483]">
              Abidjan · Paris · Montréal
            </p>
          </div>

          <div className="md:col-span-2">
            <p className="eyebrow-light mb-4">Navigation</p>
            <ul className="space-y-2.5 list-none p-0 m-0 text-[13px] text-[#F6F3ED]/72">
              <li>
                <a href="#proprietaires" className="hover:text-[#D4B483] transition-colors no-underline text-inherit">
                  Propriétaires
                </a>
              </li>
              <li>
                <a href="#professionnels" className="hover:text-[#D4B483] transition-colors no-underline text-inherit">
                  Professionnels
                </a>
              </li>
              <li>
                <a href="#securite" className="hover:text-[#D4B483] transition-colors no-underline text-inherit">
                  Sécurité &amp; Foncier
                </a>
              </li>
              <li>
                <a href="#tarifs" className="hover:text-[#D4B483] transition-colors no-underline text-inherit">
                  Tarifs Pilote
                </a>
              </li>
              <li>
                <a href="#faq" className="hover:text-[#D4B483] transition-colors no-underline text-inherit">
                  FAQ
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2">
            <p className="eyebrow-light mb-4">Espace Privé</p>
            <ul className="space-y-2.5 list-none p-0 m-0 text-[13px] text-[#F6F3ED]/72">
              <li>
                <a href={APP_ROUTES.login} className="hover:text-[#D4B483] transition-colors no-underline text-inherit">
                  Se connecter
                </a>
              </li>
              <li>
                <a href={APP_ROUTES.registerOwner} className="hover:text-[#D4B483] transition-colors no-underline text-inherit">
                  Compte Propriétaire
                </a>
              </li>
              <li>
                <a href={APP_ROUTES.registerPro} className="hover:text-[#D4B483] transition-colors no-underline text-inherit">
                  Compte Pro BTP
                </a>
              </li>
              <li>
                <a href="#pilote" className="hover:text-[#D4B483] transition-colors no-underline text-inherit">
                  Rejoindre le pilote
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <p className="eyebrow-light mb-4">Conformité</p>
            <p className="text-[12.5px] text-[#F6F3ED]/60 leading-[1.7] m-0">
              Traitement des données personnelles conforme à la Loi n° 2013-450
              (ARTCI · Côte d&apos;Ivoire). Statut d&apos;intermédiaire
              technologique pur : aucune maîtrise d&apos;œuvre ni garantie sur
              les travaux.
            </p>
          </div>
        </div>

        {/* Bas de page */}
        <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[12px] text-[#F6F3ED]/48">
          <span>© {new Date().getFullYear()} Neria. Tous droits réservés.</span>
          <span className="font-mono text-[11px] tracking-[0.08em]">
            AES-256 · SHA-256 · WGS84
          </span>
        </div>
      </div>
    </footer>
  );
}
