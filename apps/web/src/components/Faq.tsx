import { useState } from 'react';

const FAQ_ITEMS = [
  {
    q: 'Comment Neria garantit-elle qu’une photo a bien été prise sur mon terrain ?',
    a: 'Lors de la capture depuis la PWA terrain, Neria relève les coordonnées GPS natives, la précision en mètres et l’horodatage UTC, puis calcule immédiatement l’empreinte SHA-256 du fichier. La distance au centre de votre parcelle (formule de Haversine) classe automatiquement la preuve : « Vérifiée sur site » dans un rayon de 200 m, ou « Hors périmètre » / « Import galerie » le cas échéant.',
  },
  {
    q: 'Que se passe-t-il si mon chantier se trouve dans une zone sans réseau 4G ?',
    a: 'La PWA Neria fonctionne hors connexion grâce au stockage local IndexedDB. Le chef de chantier capture ses photos (compressées automatiquement sous 1,5 Mo) et rédige ses comptes rendus sur place ; dès le retour du réseau, la file se synchronise par lots sans perte et conserve l’horodatage et la position GPS d’origine.',
  },
  {
    q: 'Mes documents sensibles (ACD, titre foncier, plans) sont-ils protégés contre le partage non autorisé ?',
    a: 'Oui. Chaque document déposé est analysé par ClamAV puis chiffré en AES-256 dans un espace isolé par organisation. Toute consultation génère une URL signée valable 5 minutes et applique un filigrane dynamique portant le nom de l’utilisateur, la date et l’adresse IP.',
  },
  {
    q: 'Neria gère-t-elle les paiements ou garantit-elle la qualité des travaux ?',
    a: 'Non. Neria opère en tant qu’intermédiaire technologique pur. La plateforme vous fournit des preuves objectives, des jalons structurés et des exports PDF pour prendre vos décisions éclairées, mais n’encaisse aucun fonds chantier et n’intervient pas dans le contrat liant le propriétaire à son prestataire.',
  },
  {
    q: 'Comment fonctionne le programme Pilote à 0 FCFA ?',
    a: 'Les 30 premiers propriétaires ou professionnels inscrits bénéficient de 90 jours d’accès complet gratuit pour un chantier actif, avec accompagnement direct pour le cadrage GPS initial et la configuration des jalons.',
  },
];

export function Faq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="bg-[var(--color-ivory)] py-24 sm:py-28 hairline-b">
      <div className="max-w-[920px] mx-auto px-5 sm:px-8">
        <div className="mb-12">
          <p className="eyebrow mb-4">Questions fréquentes</p>
          <h2
            className="font-editorial font-normal text-[var(--color-text-primary)] leading-[1.08] m-0"
            style={{ fontSize: 'clamp(2rem, 3.8vw, 3rem)' }}
          >
            Tout savoir avant de{' '}
            <em className="italic text-[var(--color-bronze)]">démarrer.</em>
          </h2>
        </div>

        <div className="border-t border-[var(--color-border-default)] divide-y divide-[var(--color-border-default)]">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full py-6 flex items-center justify-between gap-6 text-left cursor-pointer group"
                >
                  <span className="font-editorial text-[22px] sm:text-[25px] font-normal text-[var(--color-text-primary)] group-hover:text-[var(--color-bronze)] transition-colors leading-snug">
                    {item.q}
                  </span>
                  <span
                    className={`w-8 h-8 rounded-full hairline grid place-items-center shrink-0 text-[16px] text-[var(--color-bronze)] transition-transform duration-300 ${
                      isOpen ? 'rotate-45 bg-[#0E0F11] text-[#F6F3ED] border-[#0E0F11]' : ''
                    }`}
                    aria-hidden="true"
                  >
                    +
                  </span>
                </button>
                {isOpen && (
                  <div className="pb-7 pr-8 text-[14px] text-[var(--color-text-secondary)] leading-[1.75]">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
