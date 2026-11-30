import { useEffect, useState } from 'react';
import { APP_ROUTES } from '../config';

interface NavbarProps {
  theme: 'normal' | 'sunlight';
  onToggleTheme: () => void;
}

const NAV_LINKS = [
  { href: '#proprietaires', label: 'Propriétaires' },
  { href: '#professionnels', label: 'Professionnels' },
  { href: '#securite', label: 'Sécurité' },
  { href: '#tarifs', label: 'Tarifs' },
];

export function Navbar({ theme, onToggleTheme }: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`fixed top-0 inset-x-0 z-50 h-[72px] transition-all duration-500 ${
        scrolled
          ? 'bg-[#0E0F11]/88 backdrop-blur-md border-b border-[#F6F3ED]/12'
          : 'bg-transparent border-b border-transparent'
      }`}
    >
      <div className="max-w-[1280px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-6">
        {/* Logo Serif NERIA */}
        <a
          href="#"
          className="group inline-flex items-center gap-3 text-[#F6F3ED] no-underline"
          aria-label="Neria — Accueil"
        >
          <span className="w-7 h-7 rounded-full border border-[#D4B483]/50 grid place-items-center text-[11px] font-editorial tracking-widest text-[#D4B483] group-hover:border-[#D4B483] transition-colors">
            N
          </span>
          <span className="font-editorial text-[23px] font-medium tracking-[0.22em] uppercase leading-none">
            NERIA
          </span>
        </a>

        {/* Liens centraux */}
        <nav className="hidden lg:flex items-center gap-9" aria-label="Navigation principale">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#F6F3ED]/78 hover:text-[#D4B483] transition-colors no-underline"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Actions */}
        <div className="hidden md:flex items-center gap-5">
          <button
            type="button"
            onClick={onToggleTheme}
            title="Basculer le contraste Plein Soleil (WCAG AAA)"
            className="text-[11px] uppercase tracking-[0.14em] text-[#F6F3ED]/65 hover:text-[#F6F3ED] transition-colors cursor-pointer px-2.5 py-1.5 rounded-full border border-[#F6F3ED]/15 hover:border-[#F6F3ED]/35"
          >
            {theme === 'sunlight' ? 'Soleil · On' : 'Plein Soleil'}
          </button>

          <a
            href={APP_ROUTES.login}
            className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#F6F3ED]/85 hover:text-[#D4B483] transition-colors no-underline"
          >
            Connexion
          </a>

          <a
            href={APP_ROUTES.register}
            className="arch-cta inline-flex items-center gap-2 h-[40px] px-5 rounded-full bg-[#F6F3ED] text-[#0E0F11] hover:bg-[#D4B483] hover:text-[#0E0F11] text-[11.5px] font-semibold uppercase tracking-[0.12em] transition-colors no-underline"
          >
            <span>Créer un compte</span>
            <span className="arch-arrow" aria-hidden="true">→</span>
          </a>
        </div>

        {/* Bouton Menu Mobile */}
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="md:hidden w-10 h-10 rounded-full border border-[#F6F3ED]/20 grid place-items-center text-[#F6F3ED] cursor-pointer"
          aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
        >
          {menuOpen ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M4 8h16M4 16h16" />
            </svg>
          )}
        </button>
      </div>

      {/* Menu Mobile */}
      {menuOpen && (
        <div className="md:hidden bg-[#0E0F11]/96 backdrop-blur-xl border-b border-[#F6F3ED]/15 px-6 py-6 flex flex-col gap-5">
          <div className="flex flex-col gap-3.5">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="text-[12px] uppercase tracking-[0.16em] text-[#F6F3ED]/85 hover:text-[#D4B483] no-underline py-1"
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="pt-4 border-t border-[#F6F3ED]/12 flex flex-col gap-3">
            <a
              href={APP_ROUTES.login}
              className="h-[42px] rounded-full border border-[#F6F3ED]/22 text-[#F6F3ED] flex items-center justify-center text-[11.5px] uppercase tracking-[0.14em] no-underline"
            >
              Connexion
            </a>
            <a
              href={APP_ROUTES.register}
              className="h-[42px] rounded-full bg-[#F6F3ED] text-[#0E0F11] flex items-center justify-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.12em] no-underline"
            >
              <span>Créer un compte</span>
              <span aria-hidden="true">→</span>
            </a>
            <button
              type="button"
              onClick={onToggleTheme}
              className="text-[11px] uppercase tracking-[0.14em] text-[#F6F3ED]/65 py-2 cursor-pointer"
            >
              Mode Plein Soleil : {theme === 'sunlight' ? 'Activé' : 'Désactivé'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
