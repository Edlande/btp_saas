import { useEffect, useMemo, useRef, useState } from 'react';
import { WatermarkModal } from './components/WatermarkModal';
import {
  GLOBAL_USERS,
  INFRA_CORE_CONTAINERS,
  INITIAL_AUDIT_LOGS,
  INITIAL_KYC_DOCS,
  INITIAL_MICROSERVICES,
  PROJECTS_LIST,
  type AuditLogItem,
  type GlobalUserRole,
  type KycDocumentItem,
  type KycStatus,
  type MicroserviceItem,
} from './data/adminData';
import { adminApi } from './lib/api';

const WEB_URL = (import.meta.env.VITE_WEB_URL as string | undefined) || 'http://localhost:8000/';
const PWA_URL = (import.meta.env.VITE_PWA_URL as string | undefined) || 'http://app.localhost:8000/';

type NavTab = 'overview' | 'kyc' | 'users' | 'projects' | 'infra' | 'audit';

const VIEW_TITLES: Record<NavTab, string> = {
  overview: "Vue d'ensemble",
  kyc: 'Dossiers KYC',
  users: 'Utilisateurs',
  projects: 'Chantiers',
  infra: 'Infrastructure',
  audit: "Journal d'audit",
};

const FCFA_FORMATTER = new Intl.NumberFormat('fr-FR');

function formatFcfa(amount: number): string {
  return `${FCFA_FORMATTER.format(amount)} FCFA`;
}

function StatusDot({
  tone,
  label,
}: {
  tone: 'ok' | 'warn' | 'error' | 'neutral';
  label: string;
}) {
  const dotClass =
    tone === 'ok'
      ? 'bg-[var(--color-dot-ok)]'
      : tone === 'warn'
        ? 'bg-[var(--color-dot-warn)]'
        : tone === 'error'
          ? 'bg-[var(--color-dot-error)]'
          : 'bg-[var(--color-dot-neutral)]';

  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-[var(--color-ink)] whitespace-nowrap">
      <span className={`w-[6px] h-[6px] rounded-full shrink-0 ${dotClass}`} />
      <span>{label}</span>
    </span>
  );
}

function NavIcon({ id }: { id: NavTab }) {
  const props = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'shrink-0',
  };

  switch (id) {
    case 'overview':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
      );
    case 'kyc':
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M9 15l2 2 4-4" />
        </svg>
      );
    case 'users':
      return (
        <svg {...props}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'projects':
      return (
        <svg {...props}>
          <path d="M3 21h18" />
          <path d="M5 21V7l7-4 7 4v14" />
          <path d="M9 21v-6h6v6" />
        </svg>
      );
    case 'infra':
      return (
        <svg {...props}>
          <rect x="2" y="4" width="20" height="6" rx="1.5" />
          <rect x="2" y="14" width="20" height="6" rx="1.5" />
          <path d="M6 7h.01" />
          <path d="M6 17h.01" />
        </svg>
      );
    case 'audit':
      return (
        <svg {...props}>
          <path d="M12 8v4l3 3" />
          <circle cx="12" cy="12" r="9" />
        </svg>
      );
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [kycFilter, setKycFilter] = useState<'all' | KycStatus>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | GlobalUserRole>('all');
  const [kycDocs, setKycDocs] = useState<KycDocumentItem[]>(INITIAL_KYC_DOCS);
  const [microservices, setMicroservices] = useState<MicroserviceItem[]>(INITIAL_MICROSERVICES);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>(INITIAL_AUDIT_LOGS);
  const [activeDoc, setActiveDoc] = useState<KycDocumentItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const pendingCount = useMemo(
    () => kycDocs.filter((d) => d.status === 'pending').length,
    [kycDocs]
  );

  const avgLatency = useMemo(
    () => Math.round(microservices.reduce((acc, s) => acc + s.p95, 0) / microservices.length),
    [microservices]
  );

  const q = searchQuery.trim().toLowerCase();

  const filteredKycDocs = useMemo(() => {
    return kycDocs.filter((doc) => {
      const matchStatus = kycFilter === 'all' || doc.status === kycFilter;
      const matchQuery =
        !q ||
        doc.id.toLowerCase().includes(q) ||
        doc.owner.toLowerCase().includes(q) ||
        doc.project.toLowerCase().includes(q) ||
        doc.docType.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [kycDocs, kycFilter, q]);

  const filteredUsers = useMemo(() => {
    return GLOBAL_USERS.filter((u) => {
      const matchRole = roleFilter === 'all' || u.role === roleFilter;
      const matchQuery =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.project.toLowerCase().includes(q) ||
        u.city.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q);
      return matchRole && matchQuery;
    });
  }, [roleFilter, q]);

  const filteredProjects = useMemo(() => {
    return PROJECTS_LIST.filter((p) => {
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.owner.toLowerCase().includes(q) ||
        p.contractor.toLowerCase().includes(q)
      );
    });
  }, [q]);

  const filteredServices = useMemo(() => {
    if (!q) return microservices;
    return microservices.filter(
      (s) => s.name.toLowerCase().includes(q) || String(s.port).includes(q)
    );
  }, [microservices, q]);

  const filteredContainers = useMemo(() => {
    if (!q) return INFRA_CORE_CONTAINERS;
    return INFRA_CORE_CONTAINERS.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.role.toLowerCase().includes(q) ||
        c.port.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredAuditLogs = useMemo(() => {
    if (!q) return auditLogs;
    return auditLogs.filter(
      (log) =>
        log.event.toLowerCase().includes(q) ||
        log.actor.toLowerCase().includes(q) ||
        log.detail.toLowerCase().includes(q)
    );
  }, [auditLogs, q]);

  const pushAudit = (event: string, actor: string, detail: string) => {
    const time = new Date().toISOString().slice(11, 19) + ' UTC';
    setAuditLogs((prev) => [{ id: `log-${Date.now()}`, time, event, actor, detail }, ...prev]);
  };

  const handleOpenDoc = async (doc: KycDocumentItem) => {
    await adminApi.requestPresignedWatermarkUrl(doc.id);
    setActiveDoc(doc);
    pushAudit('document.preview_opened', 'Fondateur', `${doc.id} · ${doc.docType}`);
  };

  const handleDecideKyc = async (id: string, decision: Exclude<KycStatus, 'pending'>) => {
    const target = kycDocs.find((d) => d.id === id);
    if (!target) return;
    await adminApi.decideKyc(id, decision);
    setKycDocs((prev) => prev.map((d) => (d.id === id ? { ...d, status: decision } : d)));
    const label = decision === 'approved' ? 'Dossier validé' : 'Complément demandé';
    pushAudit('kyc.decision', 'Fondateur', `${label} · ${target.id} (${target.owner})`);
    if (activeDoc?.id === id) {
      setActiveDoc(null);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setMicroservices((prev) =>
      prev.map((s) => ({
        ...s,
        p95: Math.max(16, Math.min(62, s.p95 + Math.floor(Math.random() * 9 - 4))),
      }))
    );
    pushAudit('infra.health_check', 'Fondateur', 'Télémétrie actualisée · 7/7 services actifs');
    window.setTimeout(() => setRefreshing(false), 450);
  };

  const selectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const navItems: { id: NavTab; label: string; count?: number }[] = [
    { id: 'overview', label: "Vue d'ensemble" },
    { id: 'kyc', label: 'Dossiers KYC', count: pendingCount },
    { id: 'users', label: 'Utilisateurs' },
    { id: 'projects', label: 'Chantiers' },
    { id: 'infra', label: 'Infrastructure' },
    { id: 'audit', label: "Journal d'audit" },
  ];

  const renderKycStatus = (status: KycStatus) => {
    if (status === 'approved') return <StatusDot tone="ok" label="Validé" />;
    if (status === 'complement') return <StatusDot tone="error" label="Complément" />;
    return <StatusDot tone="warn" label="En attente" />;
  };

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between bg-[var(--color-sidebar)] border-r border-[var(--color-hairline)]">
      <div>
        {/* Wordmark sobre */}
        <div className="h-[56px] px-5 border-b border-[var(--color-hairline)] flex items-baseline gap-2">
          <span className="font-wordmark text-[18px] font-semibold tracking-[0.16em] text-[var(--color-ink)] uppercase">
            Neria
          </span>
          <span className="text-[11px] font-medium text-[var(--color-taupe)]">Admin</span>
        </div>

        {/* Navigation 6 entrées */}
        <nav className="p-3 flex flex-col gap-0.5" aria-label="Navigation principale">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full h-[34px] px-2.5 rounded-[5px] flex items-center gap-2.5 text-[13px] font-medium text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-hairline)]'
                    : 'text-[var(--color-taupe)] hover:text-[var(--color-ink)] hover:bg-[var(--color-hover)] border border-transparent'
                }`}
              >
                <span className={active ? 'text-[var(--color-ink)]' : 'text-[var(--color-muted)]'}>
                  <NavIcon id={item.id} />
                </span>
                <span className="truncate">{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`ml-auto text-[12px] tabular-nums ${
                      item.count > 0 ? 'text-[var(--color-bronze)] font-medium' : 'text-[var(--color-muted)]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Liens bas discrets */}
      <div className="p-3 border-t border-[var(--color-hairline)] flex flex-col gap-0.5">
        <a
          href={WEB_URL}
          className="h-[32px] px-2.5 rounded-[5px] flex items-center justify-between text-[12px] text-[var(--color-taupe)] hover:text-[var(--color-ink)] hover:bg-[var(--color-hover)] transition-colors no-underline"
        >
          <span>Portail public</span>
          <span aria-hidden="true" className="text-[var(--color-muted)]">
            ↗
          </span>
        </a>
        <a
          href={PWA_URL}
          className="h-[32px] px-2.5 rounded-[5px] flex items-center justify-between text-[12px] text-[var(--color-taupe)] hover:text-[var(--color-ink)] hover:bg-[var(--color-hover)] transition-colors no-underline"
        >
          <span>Espace client</span>
          <span aria-hidden="true" className="text-[var(--color-muted)]">
            ↗
          </span>
        </a>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--color-canvas)] text-[var(--color-ink)]">
      {/* Sidebar desktop 220px */}
      <aside className="hidden md:block w-[220px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Tiroir mobile */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden bg-[#121210]/30"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[220px] h-full"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Colonne principale */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header compact 56px */}
        <header className="sticky top-0 z-30 h-[56px] bg-[var(--color-surface)] border-b border-[var(--color-hairline)] px-5 sm:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Ouvrir le menu"
              className="md:hidden w-8 h-8 grid place-items-center rounded-[5px] border border-[var(--color-hairline)] text-[var(--color-ink)] hover:bg-[var(--color-hover)] cursor-pointer"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              >
                <path d="M4 7h16" />
                <path d="M4 12h16" />
                <path d="M4 17h16" />
              </svg>
            </button>
            <h1 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--color-ink)] m-0 truncate">
              {VIEW_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Recherche style Linear */}
            <div className="relative flex items-center">
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="absolute left-2.5 text-[var(--color-muted)] pointer-events-none"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher..."
                aria-label="Rechercher"
                className="h-[32px] w-[170px] sm:w-[230px] pl-8 pr-11 rounded-[5px] border border-[var(--color-hairline)] bg-[var(--color-sidebar)] focus:bg-[var(--color-surface)] focus:border-[var(--color-hairline-strong)] text-[12.5px] text-[var(--color-ink)] placeholder:text-[var(--color-muted)] outline-none transition-colors"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-2 text-[11px] text-[var(--color-taupe)] hover:text-[var(--color-ink)] cursor-pointer"
                >
                  ×
                </button>
              ) : (
                <kbd className="hidden sm:inline-block absolute right-2 px-1.5 py-0.5 text-[10px] font-mono text-[var(--color-muted)] border border-[var(--color-hairline)] rounded-[3px] bg-[var(--color-surface)] pointer-events-none">
                  ⌘K
                </kbd>
              )}
            </div>

            {/* Rafraîchir discret */}
            <button
              type="button"
              onClick={handleRefresh}
              title="Rafraîchir les données"
              aria-label="Rafraîchir les données"
              className="h-[32px] w-[32px] grid place-items-center rounded-[5px] border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:bg-[var(--color-hover)] text-[var(--color-taupe)] hover:text-[var(--color-ink)] transition-colors cursor-pointer"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={refreshing ? 'animate-spin' : ''}
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </button>
          </div>
        </header>

        {/* Contenu principal */}
        <main className="flex-1 p-5 sm:p-7 max-w-[1280px] w-full">
          {/* VUE D'ENSEMBLE */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Barre KPI unique façon Stripe / Mercury */}
              <section
                aria-label="Indicateurs clés"
                className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--color-hairline)]"
              >
                <div className="px-5 py-4">
                  <div className="text-[12px] text-[var(--color-taupe)]">Utilisateurs actifs</div>
                  <div className="mt-1.5 flex items-baseline gap-2.5">
                    <span className="text-[26px] font-semibold tracking-[-0.02em] tabular-nums leading-none">
                      148
                    </span>
                    <span className="text-[12px] text-[var(--color-dot-ok)] tabular-nums">+12%</span>
                  </div>
                </div>

                <div className="px-5 py-4">
                  <div className="text-[12px] text-[var(--color-taupe)]">Chantiers actifs</div>
                  <div className="mt-1.5 flex items-baseline gap-2.5">
                    <span className="text-[26px] font-semibold tracking-[-0.02em] tabular-nums leading-none">
                      42
                    </span>
                    <span className="text-[12px] text-[var(--color-taupe)] tabular-nums">+3 ce mois</span>
                  </div>
                </div>

                <div className="px-5 py-4">
                  <div className="text-[12px] text-[var(--color-taupe)]">KYC en attente</div>
                  <div className="mt-1.5 flex items-baseline gap-2.5">
                    <span className="text-[26px] font-semibold tracking-[-0.02em] tabular-nums leading-none">
                      {pendingCount}
                    </span>
                    <span className="text-[12px] text-[var(--color-taupe)]">
                      {pendingCount === 0 ? 'À jour' : 'À inspecter'}
                    </span>
                  </div>
                </div>

                <div className="px-5 py-4">
                  <div className="text-[12px] text-[var(--color-taupe)]">Latence p95</div>
                  <div className="mt-1.5 flex items-baseline gap-2.5">
                    <span className="text-[26px] font-semibold tracking-[-0.02em] tabular-nums leading-none">
                      {avgLatency} ms
                    </span>
                    <span className="text-[12px] text-[var(--color-taupe)] tabular-nums">7/7 services</span>
                  </div>
                </div>
              </section>

              {/* Dossiers KYC prioritaires */}
              <section className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden">
                <div className="h-[46px] px-5 border-b border-[var(--color-hairline)] flex items-center justify-between">
                  <h2 className="text-[13px] font-semibold text-[var(--color-ink)] m-0">
                    Dossiers KYC
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('kyc')}
                    className="text-[12px] text-[var(--color-taupe)] hover:text-[var(--color-ink)] transition-colors cursor-pointer"
                  >
                    Tout voir →
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-[var(--color-sidebar)] border-b border-[var(--color-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                        <th className="h-[36px] px-5">Référence</th>
                        <th className="h-[36px] px-4">Déposant</th>
                        <th className="h-[36px] px-4">Document</th>
                        <th className="h-[36px] px-4">Statut</th>
                        <th className="h-[36px] px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-hairline)]">
                      {filteredKycDocs.map((doc) => (
                        <tr
                          key={doc.id}
                          className="h-[48px] hover:bg-[var(--color-hover)] transition-colors"
                        >
                          <td className="px-5 font-mono-tabular text-[12px] text-[var(--color-taupe)] whitespace-nowrap">
                            {doc.id}
                          </td>
                          <td className="px-4 whitespace-nowrap">
                            <span className="font-medium text-[var(--color-ink)]">{doc.owner}</span>
                            <span className="text-[var(--color-taupe)]"> · {doc.project}</span>
                          </td>
                          <td className="px-4 text-[var(--color-taupe)] whitespace-nowrap">
                            {doc.docType}
                          </td>
                          <td className="px-4 whitespace-nowrap">{renderKycStatus(doc.status)}</td>
                          <td className="px-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleOpenDoc(doc)}
                              className="h-[28px] px-3 rounded-[5px] border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:bg-[var(--color-hover)] text-[12px] font-medium text-[var(--color-ink)] transition-colors cursor-pointer"
                            >
                              Inspecter
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Activité récente + Résumé infra */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                <section className="xl:col-span-7 bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden">
                  <div className="h-[46px] px-5 border-b border-[var(--color-hairline)] flex items-center justify-between">
                    <h2 className="text-[13px] font-semibold text-[var(--color-ink)] m-0">
                      Journal récent
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('audit')}
                      className="text-[12px] text-[var(--color-taupe)] hover:text-[var(--color-ink)] transition-colors cursor-pointer"
                    >
                      Tout voir →
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-[var(--color-sidebar)] border-b border-[var(--color-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                          <th className="h-[36px] px-5">Événement</th>
                          <th className="h-[36px] px-4">Détail</th>
                          <th className="h-[36px] px-5 text-right">Heure</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-hairline)]">
                        {filteredAuditLogs.slice(0, 5).map((log) => (
                          <tr
                            key={log.id}
                            className="h-[48px] hover:bg-[var(--color-hover)] transition-colors"
                          >
                            <td className="px-5 font-mono-tabular text-[12px] text-[var(--color-ink)] whitespace-nowrap">
                              {log.event}
                            </td>
                            <td className="px-4 text-[var(--color-taupe)] truncate max-w-[280px]">
                              {log.detail}
                            </td>
                            <td className="px-5 text-right font-mono-tabular text-[12px] text-[var(--color-taupe)] whitespace-nowrap">
                              {log.time}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="xl:col-span-5 bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden">
                  <div className="h-[46px] px-5 border-b border-[var(--color-hairline)] flex items-center justify-between">
                    <h2 className="text-[13px] font-semibold text-[var(--color-ink)] m-0">
                      Services critiques
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('infra')}
                      className="text-[12px] text-[var(--color-taupe)] hover:text-[var(--color-ink)] transition-colors cursor-pointer"
                    >
                      Infrastructure →
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-[var(--color-sidebar)] border-b border-[var(--color-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                          <th className="h-[36px] px-5">Service</th>
                          <th className="h-[36px] px-4">Statut</th>
                          <th className="h-[36px] px-5 text-right">p95</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-hairline)]">
                        {microservices.slice(0, 5).map((s) => (
                          <tr
                            key={s.name}
                            className="h-[48px] hover:bg-[var(--color-hover)] transition-colors"
                          >
                            <td className="px-5 font-mono-tabular text-[12.5px] text-[var(--color-ink)] whitespace-nowrap">
                              {s.name}
                            </td>
                            <td className="px-4 whitespace-nowrap">
                              <StatusDot tone="ok" label="Opérationnel" />
                            </td>
                            <td className="px-5 text-right font-mono-tabular text-[12.5px] text-[var(--color-taupe)] whitespace-nowrap">
                              {s.p95} ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* VUE DOSSIERS KYC */}
          {activeTab === 'kyc' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="inline-flex items-center bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[5px] p-0.5">
                  {(
                    [
                      { id: 'all', label: 'Tous' },
                      { id: 'pending', label: 'En attente' },
                      { id: 'approved', label: 'Validés' },
                      { id: 'complement', label: 'Complément' },
                    ] as { id: 'all' | KycStatus; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setKycFilter(f.id)}
                      className={`h-[28px] px-3 rounded-[4px] text-[12px] font-medium transition-colors cursor-pointer ${
                        kycFilter === f.id
                          ? 'bg-[var(--color-ink)] text-white'
                          : 'text-[var(--color-taupe)] hover:text-[var(--color-ink)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[12px] text-[var(--color-taupe)] tabular-nums">
                  {filteredKycDocs.length} dossier{filteredKycDocs.length > 1 ? 's' : ''}
                </span>
              </div>

              <section className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-[var(--color-sidebar)] border-b border-[var(--color-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                        <th className="h-[38px] px-5">Référence</th>
                        <th className="h-[38px] px-4">Déposant</th>
                        <th className="h-[38px] px-4">Chantier</th>
                        <th className="h-[38px] px-4">Pièce</th>
                        <th className="h-[38px] px-4">Statut</th>
                        <th className="h-[38px] px-4 text-right">Dépôt</th>
                        <th className="h-[38px] px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-hairline)]">
                      {filteredKycDocs.map((doc) => (
                        <tr
                          key={doc.id}
                          className="h-[48px] hover:bg-[var(--color-hover)] transition-colors"
                        >
                          <td className="px-5 font-mono-tabular text-[12px] text-[var(--color-taupe)] whitespace-nowrap">
                            {doc.id}
                          </td>
                          <td className="px-4 font-medium text-[var(--color-ink)] whitespace-nowrap">
                            {doc.owner}
                          </td>
                          <td className="px-4 text-[var(--color-taupe)] whitespace-nowrap">
                            {doc.project}
                          </td>
                          <td className="px-4 text-[var(--color-ink)] whitespace-nowrap">
                            {doc.docType}
                          </td>
                          <td className="px-4 whitespace-nowrap">{renderKycStatus(doc.status)}</td>
                          <td className="px-4 text-right font-mono-tabular text-[12px] text-[var(--color-taupe)] whitespace-nowrap">
                            {doc.submittedAt}
                          </td>
                          <td className="px-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleOpenDoc(doc)}
                              className="h-[28px] px-3 rounded-[5px] border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:bg-[var(--color-hover)] text-[12px] font-medium text-[var(--color-ink)] transition-colors cursor-pointer"
                            >
                              Inspecter
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredKycDocs.length === 0 && (
                        <tr className="h-[72px]">
                          <td colSpan={7} className="text-center text-[12.5px] text-[var(--color-taupe)]">
                            Aucun dossier trouvé.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* VUE UTILISATEURS */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="inline-flex items-center bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[5px] p-0.5">
                  {(
                    [
                      { id: 'all', label: 'Tous' },
                      { id: 'Propriétaire', label: 'Propriétaires' },
                      { id: 'Prestataire', label: 'Prestataires' },
                      { id: 'Architecte', label: 'Architectes' },
                    ] as { id: 'all' | GlobalUserRole; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setRoleFilter(f.id)}
                      className={`h-[28px] px-3 rounded-[4px] text-[12px] font-medium transition-colors cursor-pointer ${
                        roleFilter === f.id
                          ? 'bg-[var(--color-ink)] text-white'
                          : 'text-[var(--color-taupe)] hover:text-[var(--color-ink)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[12px] text-[var(--color-taupe)] tabular-nums">
                  {filteredUsers.length} compte{filteredUsers.length > 1 ? 's' : ''}
                </span>
              </div>

              <section className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-[var(--color-sidebar)] border-b border-[var(--color-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                        <th className="h-[38px] px-5">ID</th>
                        <th className="h-[38px] px-4">Nom</th>
                        <th className="h-[38px] px-4">Rôle</th>
                        <th className="h-[38px] px-4">Localisation</th>
                        <th className="h-[38px] px-4">Chantier</th>
                        <th className="h-[38px] px-4">Statut</th>
                        <th className="h-[38px] px-5 text-right">Avancement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-hairline)]">
                      {filteredUsers.map((u) => (
                        <tr
                          key={u.id}
                          className="h-[48px] hover:bg-[var(--color-hover)] transition-colors"
                        >
                          <td className="px-5 font-mono-tabular text-[12px] text-[var(--color-taupe)] whitespace-nowrap">
                            {u.id}
                          </td>
                          <td className="px-4 font-medium text-[var(--color-ink)] whitespace-nowrap">
                            {u.name}
                          </td>
                          <td className="px-4 text-[var(--color-taupe)] whitespace-nowrap">
                            {u.role}
                          </td>
                          <td className="px-4 text-[var(--color-taupe)] whitespace-nowrap">
                            {u.city}
                          </td>
                          <td className="px-4 text-[var(--color-ink)] whitespace-nowrap">
                            {u.project}
                          </td>
                          <td className="px-4 whitespace-nowrap">
                            {u.status === 'active' ? (
                              <StatusDot tone="ok" label="Actif" />
                            ) : (
                              <StatusDot tone="warn" label="En attente" />
                            )}
                          </td>
                          <td className="px-5 text-right tabular-nums font-medium text-[var(--color-ink)] whitespace-nowrap">
                            {u.progress}%
                          </td>
                        </tr>
                      ))}
                      {filteredUsers.length === 0 && (
                        <tr className="h-[72px]">
                          <td colSpan={7} className="text-center text-[12.5px] text-[var(--color-taupe)]">
                            Aucun utilisateur trouvé.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* VUE CHANTIERS */}
          {activeTab === 'projects' && (
            <section className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-[var(--color-sidebar)] border-b border-[var(--color-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                      <th className="h-[38px] px-5">Code</th>
                      <th className="h-[38px] px-4">Chantier</th>
                      <th className="h-[38px] px-4">Propriétaire</th>
                      <th className="h-[38px] px-4">Prestataire</th>
                      <th className="h-[38px] px-4">Statut</th>
                      <th className="h-[38px] px-4 text-right">Budget</th>
                      <th className="h-[38px] px-5 text-right">Avancement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {filteredProjects.map((p) => (
                      <tr
                        key={p.id}
                        className="h-[48px] hover:bg-[var(--color-hover)] transition-colors"
                      >
                        <td className="px-5 font-mono-tabular text-[12px] text-[var(--color-taupe)] whitespace-nowrap">
                          {p.id}
                        </td>
                        <td className="px-4 whitespace-nowrap">
                          <span className="font-medium text-[var(--color-ink)]">{p.name}</span>
                          <span className="text-[var(--color-taupe)]"> · {p.location}</span>
                        </td>
                        <td className="px-4 text-[var(--color-taupe)] whitespace-nowrap">
                          {p.owner}
                        </td>
                        <td className="px-4 text-[var(--color-taupe)] whitespace-nowrap">
                          {p.contractor}
                        </td>
                        <td className="px-4 whitespace-nowrap">
                          {p.status === 'active' ? (
                            <StatusDot tone="ok" label="En cours" />
                          ) : p.status === 'review' ? (
                            <StatusDot tone="warn" label="Revue KYC" />
                          ) : (
                            <StatusDot tone="neutral" label="Clôturé" />
                          )}
                        </td>
                        <td className="px-4 text-right tabular-nums text-[var(--color-ink)] whitespace-nowrap">
                          {formatFcfa(p.budgetFcfa)}
                        </td>
                        <td className="px-5 text-right tabular-nums font-medium text-[var(--color-ink)] whitespace-nowrap">
                          {p.progress}%
                        </td>
                      </tr>
                    ))}
                    {filteredProjects.length === 0 && (
                      <tr className="h-[72px]">
                        <td colSpan={7} className="text-center text-[12.5px] text-[var(--color-taupe)]">
                          Aucun chantier trouvé.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* VUE INFRASTRUCTURE */}
          {activeTab === 'infra' && (
            <div className="space-y-6">
              {/* Tableau des 7 microservices */}
              <section className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden">
                <div className="h-[46px] px-5 border-b border-[var(--color-hairline)] flex items-center justify-between">
                  <h2 className="text-[13px] font-semibold text-[var(--color-ink)] m-0">
                    Microservices (7)
                  </h2>
                  <span className="font-mono-tabular text-[12px] text-[var(--color-taupe)]">
                    p95 moyen {avgLatency} ms
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-[var(--color-sidebar)] border-b border-[var(--color-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                        <th className="h-[38px] px-5">Service</th>
                        <th className="h-[38px] px-4 text-right">Port</th>
                        <th className="h-[38px] px-4 text-right">Latence p95</th>
                        <th className="h-[38px] px-4">Statut</th>
                        <th className="h-[38px] px-5 text-right">Uptime</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-hairline)]">
                      {filteredServices.map((s) => (
                        <tr
                          key={s.name}
                          className="h-[48px] hover:bg-[var(--color-hover)] transition-colors"
                        >
                          <td className="px-5 font-mono-tabular text-[12.5px] font-medium text-[var(--color-ink)] whitespace-nowrap">
                            {s.name}
                          </td>
                          <td className="px-4 text-right font-mono-tabular text-[12.5px] text-[var(--color-taupe)] whitespace-nowrap">
                            :{s.port}
                          </td>
                          <td className="px-4 text-right font-mono-tabular text-[12.5px] text-[var(--color-ink)] whitespace-nowrap">
                            {s.p95} ms
                          </td>
                          <td className="px-4 whitespace-nowrap">
                            <StatusDot
                              tone={s.status === 'operational' ? 'ok' : 'error'}
                              label={s.status === 'operational' ? 'Opérationnel' : 'Dégradé'}
                            />
                          </td>
                          <td className="px-5 text-right font-mono-tabular text-[12.5px] text-[var(--color-taupe)] whitespace-nowrap">
                            {s.uptime}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Tableau des 6 composants Docker */}
              <section className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden">
                <div className="h-[46px] px-5 border-b border-[var(--color-hairline)] flex items-center justify-between">
                  <h2 className="text-[13px] font-semibold text-[var(--color-ink)] m-0">
                    Composants Docker (6)
                  </h2>
                  <span className="font-mono-tabular text-[12px] text-[var(--color-taupe)]">
                    DLQ 0
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-[var(--color-sidebar)] border-b border-[var(--color-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                        <th className="h-[38px] px-5">Composant</th>
                        <th className="h-[38px] px-4">Rôle</th>
                        <th className="h-[38px] px-4 text-right">Port</th>
                        <th className="h-[38px] px-4 text-right">Latence</th>
                        <th className="h-[38px] px-4">Statut</th>
                        <th className="h-[38px] px-5 text-right">Uptime</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-hairline)]">
                      {filteredContainers.map((c) => (
                        <tr
                          key={c.name}
                          className="h-[48px] hover:bg-[var(--color-hover)] transition-colors"
                        >
                          <td className="px-5 font-medium text-[var(--color-ink)] whitespace-nowrap">
                            {c.name}
                          </td>
                          <td className="px-4 text-[var(--color-taupe)] whitespace-nowrap">
                            {c.role}
                          </td>
                          <td className="px-4 text-right font-mono-tabular text-[12.5px] text-[var(--color-taupe)] whitespace-nowrap">
                            {c.port}
                          </td>
                          <td className="px-4 text-right font-mono-tabular text-[12.5px] text-[var(--color-ink)] whitespace-nowrap">
                            {c.latencyMs} ms
                          </td>
                          <td className="px-4 whitespace-nowrap">
                            <StatusDot
                              tone={c.status === 'operational' ? 'ok' : 'error'}
                              label={c.status === 'operational' ? 'Opérationnel' : 'Dégradé'}
                            />
                          </td>
                          <td className="px-5 text-right font-mono-tabular text-[12.5px] text-[var(--color-taupe)] whitespace-nowrap">
                            {c.uptime}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* VUE JOURNAL D'AUDIT */}
          {activeTab === 'audit' && (
            <section className="bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-[var(--color-sidebar)] border-b border-[var(--color-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                      <th className="h-[38px] px-5">Horodatage</th>
                      <th className="h-[38px] px-4">Événement</th>
                      <th className="h-[38px] px-4">Acteur</th>
                      <th className="h-[38px] px-5">Détail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {filteredAuditLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="h-[48px] hover:bg-[var(--color-hover)] transition-colors"
                      >
                        <td className="px-5 font-mono-tabular text-[12px] text-[var(--color-taupe)] whitespace-nowrap">
                          {log.time}
                        </td>
                        <td className="px-4 font-mono-tabular text-[12px] font-medium text-[var(--color-ink)] whitespace-nowrap">
                          {log.event}
                        </td>
                        <td className="px-4 text-[var(--color-taupe)] whitespace-nowrap">
                          {log.actor}
                        </td>
                        <td className="px-5 text-[var(--color-ink)]">{log.detail}</td>
                      </tr>
                    ))}
                    {filteredAuditLogs.length === 0 && (
                      <tr className="h-[72px]">
                        <td colSpan={4} className="text-center text-[12.5px] text-[var(--color-taupe)]">
                          Aucun événement trouvé.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>

      <WatermarkModal
        doc={activeDoc}
        onClose={() => setActiveDoc(null)}
        onDecide={handleDecideKyc}
      />
    </div>
  );
}
