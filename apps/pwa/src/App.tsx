import { useEffect, useMemo, useState } from 'react';
import { AuthView, type AuthSuccessPayload, type AuthTab } from './components/AuthView';
import { ChatView } from './components/ChatView';
import { DashboardView } from './components/DashboardView';
import { FieldView } from './components/FieldView';
import {
  CameraIcon,
  ChatIcon,
  DashboardIcon,
  LockIcon,
  LogoMark,
  MapPinIcon,
  PhotoThumbnail,
} from './components/Icons';
import { MapView } from './components/MapView';
import {
  INITIAL_CHANNELS,
  INITIAL_KYC_DOCS,
  INITIAL_MESSAGES,
  INITIAL_MILESTONES,
  INITIAL_PHOTOS,
  USER_PROFILES,
  type ChatMessage,
  type KycVaultDoc,
  type Milestone,
  type ScreenId,
  type SitePhoto,
  type UserRoleKey,
} from './data/mockData';
import {
  clearSession,
  loadSession,
  neriaApi,
  type AccountType,
  type StoredSession,
} from './lib/api';
import {
  clearOfflineQueue,
  enqueueOfflineItem,
  loadOfflineQueue,
  type OfflineQueueItem,
} from './lib/offline-db';

const PROJECT_ID = 'proj-riviera-4';
const WEB_URL = (import.meta.env.VITE_WEB_URL as string | undefined) || 'http://localhost:8000';

function parseAuthHash(): { isAuth: boolean; tab: AuthTab; accountType: AccountType } {
  if (typeof window === 'undefined') {
    return { isAuth: false, tab: 'login', accountType: 'owner' };
  }
  const raw = window.location.hash.replace(/^#/, '').trim();
  const [route, query = ''] = raw.split('?');
  const params = new URLSearchParams(query);
  const roleParam = params.get('role');
  const accountType: AccountType = roleParam === 'pro' ? 'pro' : 'owner';

  if (route === 'login') {
    return { isAuth: true, tab: 'login', accountType };
  }
  if (route === 'register') {
    return { isAuth: true, tab: 'register', accountType };
  }
  return { isAuth: false, tab: 'login', accountType: 'owner' };
}

type ActiveModal =
  | { type: 'contest'; milestone: Milestone }
  | { type: 'sha'; photo: SitePhoto }
  | { type: 'incident' }
  | { type: 'pdf' }
  | null;

export function App() {
  const initialHash = useMemo(() => parseAuthHash(), []);
  const initialSession = useMemo(() => loadSession(), []);
  const [session, setSession] = useState<StoredSession | null>(initialSession);
  const [screen, setScreen] = useState<ScreenId>(
    initialHash.isAuth ? 'auth' : initialSession ? 'dashboard' : 'dashboard'
  );
  const [authTab, setAuthTab] = useState<AuthTab>(initialHash.tab);
  const [authAccountType, setAuthAccountType] = useState<AccountType>(initialHash.accountType);
  const [customUserName, setCustomUserName] = useState<string | null>(
    initialSession?.user.full_name ?? null
  );
  const [customRoleLabel, setCustomRoleLabel] = useState<string | null>(() => {
    if (!initialSession) return null;
    if (initialSession.user.global_role === 'professional') {
      return initialSession.user.company_name
        ? `Pro BTP · ${initialSession.user.company_name}`
        : 'Professionnel BTP';
    }
    return 'Propriétaire / Porteur de projet';
  });
  const [theme, setTheme] = useState<'normal' | 'sunlight'>('normal');
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [roleKey, setRoleKey] = useState<UserRoleKey>(
    initialSession?.user.global_role === 'professional'
      ? initialSession.user.specialty === 'architect'
        ? 'architect'
        : 'field'
      : 'owner'
  );
  const [milestones, setMilestones] = useState<Milestone[]>(INITIAL_MILESTONES);
  const [photos, setPhotos] = useState<SitePhoto[]>(INITIAL_PHOTOS);
  const [kycDocs, setKycDocs] = useState<KycVaultDoc[]>(INITIAL_KYC_DOCS);
  const [messagesByChannel, setMessagesByChannel] =
    useState<Record<string, ChatMessage[]>>(INITIAL_MESSAGES);
  const [activeChannel, setActiveChannel] = useState<string>('general');
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() => loadOfflineQueue());
  const [syncProgress, setSyncProgress] = useState<number | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [contestReason, setContestReason] = useState('');
  const [incidentType, setIncidentType] = useState('Sécurité / structure');
  const [incidentDesc, setIncidentDesc] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const baseProfile = USER_PROFILES[roleKey];
  const profile = {
    ...baseProfile,
    name: customUserName || baseProfile.name,
    roleLabel: customRoleLabel || baseProfile.roleLabel,
    initials: customUserName
      ? customUserName
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0]?.toUpperCase() ?? '')
          .join('')
      : baseProfile.initials,
  };

  const weightedProgress = useMemo(
    () => milestones.reduce((acc, m) => acc + (m.weight * m.progress) / 100, 0),
    [milestones]
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseAuthHash();
      if (parsed.isAuth) {
        setAuthTab(parsed.tab);
        setAuthAccountType(parsed.accountType);
        setScreen('auth');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const appendChannelMessage = (channelId: string, msg: ChatMessage) => {
    setMessagesByChannel((prev) => ({
      ...prev,
      [channelId]: [...(prev[channelId] ?? []), msg],
    }));
  };

  const handleToggleNetwork = (nextOnline: boolean) => {
    setOnline(nextOnline);
    if (!nextOnline && offlineQueue.length === 0) {
      const queued = enqueueOfflineItem({
        kind: 'journal_entry',
        project_id: PROJECT_ID,
        title: 'Photo ferraillage poutre nord',
        milestone: 'Jalon #3 — Dalle R+1',
        payload: { note: 'Capture auto-compressée hors ligne' },
        size_label: '1,2 Mo · Compressé',
        gps_lat: 5.359952,
        gps_lng: -4.008256,
        gps_accuracy_m: 8,
      });
      setOfflineQueue([queued]);
    }
    showToast(
      nextOnline
        ? 'Connexion rétablie'
        : 'Mode hors connexion activé · Stockage local IndexedDB'
    );
  };

  const handleSyncQueue = async () => {
    if (offlineQueue.length === 0) {
      showToast('Aucun élément à synchroniser');
      return;
    }
    if (!online) setOnline(true);
    setSyncProgress(25);
    await new Promise((r) => window.setTimeout(r, 220));
    setSyncProgress(70);
    await neriaApi.syncOfflineBatch(PROJECT_ID, offlineQueue);
    await new Promise((r) => window.setTimeout(r, 220));
    setSyncProgress(100);

    const syncedCount = offlineQueue.length;
    clearOfflineQueue();
    setOfflineQueue([]);

    setMessagesByChannel((prev) => {
      const updated: Record<string, ChatMessage[]> = {};
      for (const [chId, list] of Object.entries(prev)) {
        updated[chId] = list.map((m) => (m.pendingOffline ? { ...m, pendingOffline: false } : m));
      }
      return updated;
    });

    window.setTimeout(() => {
      setSyncProgress(null);
      showToast(
        `${syncedCount} élément${syncedCount > 1 ? 's synchronisés' : ' synchronisé'} sans perte`
      );
    }, 250);
  };

  const handleAuthenticated = (payload: AuthSuccessPayload) => {
    setSession(payload.session);
    setRoleKey(payload.role);
    if (payload.fullName) setCustomUserName(payload.fullName);
    if (payload.accountType === 'pro') {
      setCustomRoleLabel(payload.companyName ? `Pro BTP · ${payload.companyName}` : 'Professionnel BTP');
    } else {
      setCustomRoleLabel('Propriétaire / Porteur de projet');
    }
    const target = USER_PROFILES[payload.role];
    setScreen(target.defaultScreen);
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    showToast(
      `Connecté · ${payload.fullName} · Session Neria active`
    );
  };

  const handleLogout = async () => {
    await neriaApi.logout(session?.refresh_token);
    clearSession();
    setSession(null);
    setCustomUserName(null);
    setCustomRoleLabel(null);
    setRoleKey('owner');
    setAuthTab('login');
    setScreen('auth');
    showToast('Vous avez été déconnecté en toute sécurité.');
  };

  const handleValidateMilestone = async (id: number) => {
    const target = milestones.find((m) => m.id === id);
    if (!target) return;
    await neriaApi.validateMilestone(PROJECT_ID, id);
    const nextMilestones = milestones.map((m) =>
      m.id === id ? { ...m, status: 'validated' as const, progress: 100, reason: '' } : m
    );
    setMilestones(nextMilestones);
    const nextPct = nextMilestones
      .reduce((acc, m) => acc + (m.weight * m.progress) / 100, 0)
      .toFixed(1)
      .replace('.', ',');
    appendChannelMessage('general', {
      id: `sys-${Date.now()}`,
      system: true,
      text: `Jalon « ${target.name} » validé par ${profile.name} · Avancement pondéré recalculé (${nextPct} %).`,
    });
    showToast('Jalon validé · Avancement pondéré mis à jour');
  };

  const handleSubmitContest = async () => {
    if (modal?.type !== 'contest') return;
    const clean = contestReason.trim();
    if (!clean) {
      showToast('Veuillez indiquer un motif obligatoire (RG-06)');
      return;
    }
    await neriaApi.contestMilestone(PROJECT_ID, modal.milestone.id, clean);
    setMilestones((prev) =>
      prev.map((m) =>
        m.id === modal.milestone.id ? { ...m, status: 'contested', reason: clean } : m
      )
    );
    appendChannelMessage('milestone-3', {
      id: `sys-${Date.now()}`,
      system: true,
      text: `Contestation enregistrée sur ${modal.milestone.name} · Motif : « ${clean} » (RG-06).`,
    });
    setModal(null);
    setContestReason('');
    showToast('Jalon contesté · Fil contextuel mis à jour');
  };

  const handleUploadKycDoc = async (docType: string, filename: string) => {
    const res = await neriaApi.uploadKycDocument(PROJECT_ID, { doc_type: docType, filename });
    const newDoc: KycVaultDoc = {
      id: res.data.id,
      docType,
      filename,
      uploadedAt: "Aujourd'hui",
      status: 'pending',
      encryption: 'SSE-AES-256 · ClamAV Sain',
    };
    setKycDocs((prev) => [newDoc, ...prev]);
    showToast(`Document chiffré AES-256 déposé (${newDoc.id})`);
  };

  const handleCaptureSubmit = (payload: {
    milestone: string;
    note: string;
    gpsLat: number;
    gpsLng: number;
    gpsAccuracy: number;
  }) => {
    if (!online) {
      const queued = enqueueOfflineItem({
        kind: 'journal_entry',
        project_id: PROJECT_ID,
        title: payload.note,
        milestone: payload.milestone,
        payload: { note: payload.note, milestone: payload.milestone },
        size_label: '1,1 Mo · Compressé',
        gps_lat: payload.gpsLat,
        gps_lng: payload.gpsLng,
        gps_accuracy_m: payload.gpsAccuracy,
      });
      setOfflineQueue((prev) => [queued, ...prev]);
      showToast('Preuve enregistrée hors connexion (IndexedDB · UUIDv7)');
      return;
    }

    const newPhoto: SitePhoto = {
      id: `Photo #${12 + photos.length}`,
      title: payload.note,
      date: "À l'instant · UTC",
      geoStatus: 'verified_on_site',
      badgeText: `Vérifiée · ±${payload.gpsAccuracy} m`,
      coords: `${payload.gpsLat.toFixed(6)}, ${payload.gpsLng.toFixed(6)}`,
      distance: '42 m du centre',
      sha256: '9f4c2b81e7a0d51c82f4e901a3b7c6d2e8f1a4b9c7d0e2f5a8b3c1d6e9f4b81e',
      threadId: 'general',
      svgType: 'slab',
      mapX: 324,
      mapY: 196,
    };
    setPhotos((prev) => [newPhoto, ...prev]);
    showToast('Preuve certifiée SHA-256 envoyée au chantier');
  };

  const handleSubmitIncident = () => {
    const desc = incidentDesc.trim() || 'Incident signalé depuis le chantier';
    if (!online) {
      const queued = enqueueOfflineItem({
        kind: 'incident_report',
        project_id: PROJECT_ID,
        title: `Incident RG-14 : ${incidentType}`,
        milestone: 'Alerte prioritaire',
        payload: { type: incidentType, desc },
        size_label: 'Alerte JSON · 4 Ko',
        gps_lat: 5.359952,
        gps_lng: -4.008256,
        gps_accuracy_m: 8,
      });
      setOfflineQueue((prev) => [queued, ...prev]);
    }
    appendChannelMessage('incident-1', {
      id: `inc-${Date.now()}`,
      system: true,
      text: `Incident grave (${incidentType}) · ${desc} · GPS verrouillé 5.359952, -4.008256 (RG-14).`,
    });
    setModal(null);
    setIncidentDesc('');
    showToast(
      online
        ? 'Alerte incident envoyée (Push + WhatsApp)'
        : 'Incident stocké hors ligne · Relais SMS/WhatsApp préparé'
    );
  };

  const handleSendMessage = (channelId: string, text: string, withGps = false) => {
    const nowTime = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (!online) {
      const queued = enqueueOfflineItem({
        kind: 'chat_draft',
        project_id: PROJECT_ID,
        title: `Message ${channelId} : ${text.slice(0, 32)}`,
        channel_id: channelId,
        payload: { text, withGps },
        size_label: 'Brouillon chat · 1 Ko',
      });
      setOfflineQueue((prev) => [queued, ...prev]);
    }
    appendChannelMessage(channelId, {
      id: `msg-${Date.now()}`,
      author: profile.name,
      initials: profile.initials,
      role: profile.roleLabel,
      time: nowTime,
      text,
      gpsCard: withGps
        ? { coords: '5.359952, -4.008256 (±8 m)', label: 'Cocody Riviera 4' }
        : undefined,
      pendingOffline: !online,
    });
    if (!online) {
      showToast('Message mis en file hors ligne · Relais WhatsApp prêt');
    }
  };

  const navItems: { id: ScreenId; label: string; shortLabel: string; badge?: number }[] = [
    { id: 'dashboard', label: 'Aperçu', shortLabel: 'Aperçu' },
    {
      id: 'field',
      label: 'Mode Terrain',
      shortLabel: 'Terrain',
      badge: offlineQueue.length > 0 ? offlineQueue.length : undefined,
    },
    { id: 'map', label: 'Carte & GPS', shortLabel: 'Carte' },
    { id: 'chat', label: 'Échanges', shortLabel: 'Chat', badge: 3 },
    { id: 'auth', label: 'Connexion OTP', shortLabel: 'OTP' },
  ];

  const renderNavIcon = (id: ScreenId) => {
    switch (id) {
      case 'dashboard':
        return <DashboardIcon />;
      case 'field':
        return <CameraIcon />;
      case 'map':
        return <MapPinIcon />;
      case 'chat':
        return <ChatIcon />;
      case 'auth':
        return <LockIcon />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--color-surface-canvas)]">
      {/* Barre supérieure discrète (masquée sur l'écran Auth split-screen plein cadre) */}
      {screen !== 'auth' && (
        <header className="sticky top-0 z-40 h-[48px] bg-[var(--color-surface-card)] neria-border-b px-4 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[12px] text-[var(--color-text-secondary)]">
            <a
              href={WEB_URL}
              className="font-editorial text-[17px] font-medium tracking-[0.16em] uppercase text-[var(--color-text-primary)] no-underline hover:text-[var(--color-bronze)] transition-colors"
            >
              NERIA
            </a>
            <span>·</span>
            <span className="hidden sm:inline">Espace Chantier</span>
            <span
              className={`neria-pill ${online ? 'neria-pill-verified' : 'neria-pill-warning'}`}
            >
              {online ? 'En ligne' : 'Hors ligne'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex bg-[var(--color-surface-canvas)] neria-border rounded-[8px] p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => setTheme('normal')}
                className={`px-2.5 py-1 rounded-[6px] text-[11.5px] cursor-pointer ${
                  theme === 'normal'
                    ? 'bg-[var(--color-surface-card)] text-[var(--color-text-primary)] font-semibold shadow-xs'
                    : 'text-[var(--color-text-secondary)]'
                }`}
              >
                Normal
              </button>
              <button
                type="button"
                onClick={() => setTheme('sunlight')}
                className={`px-2.5 py-1 rounded-[6px] text-[11.5px] cursor-pointer ${
                  theme === 'sunlight'
                    ? 'bg-[var(--color-surface-card)] text-[var(--color-text-primary)] font-semibold shadow-xs'
                    : 'text-[var(--color-text-secondary)]'
                }`}
              >
                Plein Soleil
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleToggleNetwork(!online)}
              className="hidden sm:inline-flex items-center h-[28px] px-2.5 rounded-[7px] neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] text-[11.5px] font-medium cursor-pointer"
            >
              {online ? 'Simuler hors ligne' : 'Revenir en ligne'}
            </button>

            {session ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center h-[28px] px-3 rounded-full bg-[#0E0F11] hover:bg-[#B88B4A] text-[#F6F3ED] text-[11px] font-medium tracking-[0.06em] transition-colors cursor-pointer"
              >
                Déconnexion
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setScreen('auth');
                }}
                className="inline-flex items-center h-[28px] px-3 rounded-full bg-[#0E0F11] hover:bg-[#B88B4A] text-[#F6F3ED] text-[11px] font-medium tracking-[0.06em] transition-colors cursor-pointer"
              >
                Se connecter
              </button>
            )}
          </div>
        </header>
      )}

      {screen === 'auth' ? (
        <AuthView
          initialTab={authTab}
          initialAccountType={authAccountType}
          webUrl={WEB_URL}
          onAuthenticated={handleAuthenticated}
          onCancelDemo={() => {
            if (window.location.hash) {
              window.history.replaceState(null, '', window.location.pathname);
            }
            setScreen('dashboard');
          }}
          onToast={showToast}
        />
      ) : (
        <div className="flex-1 flex min-h-0">
          {/* Sidebar claire Desktop (220px) */}
          <aside className="hidden md:flex w-[224px] shrink-0 bg-[var(--color-surface-card)] neria-border-r px-3.5 py-5 flex-col justify-between gap-6 sticky top-[44px] h-[calc(100vh-44px)]">
            <div>
              <div className="flex items-center gap-2.5 px-2 pb-4">
                <div className="w-7 h-7 rounded-[8px] bg-[var(--color-brand-primary)] text-white grid place-items-center shrink-0">
                  <LogoMark size={15} />
                </div>
                <div>
                  <div className="font-[var(--font-display)] text-[15px] font-bold tracking-[-0.02em] leading-tight">
                    Neria
                  </div>
                  <span className="text-[11px] text-[var(--color-text-tertiary)] font-medium block">
                    Suivi de chantier
                  </span>
                </div>
              </div>

              <div className="text-[11px] font-medium text-[var(--color-text-tertiary)] px-2.5 my-2 tracking-[0.02em]">
                Espace
              </div>
              <nav className="flex flex-col gap-1" aria-label="Navigation principale">
                {navItems.map((item) => {
                  const active = screen === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setScreen(item.id)}
                      className={`w-full px-2.5 py-2 rounded-[10px] flex items-center gap-2.5 text-[13.5px] text-left transition cursor-pointer ${
                        active
                          ? 'bg-[var(--color-brand-primary-soft)] text-[var(--color-text-primary)] font-semibold'
                          : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-text-primary)] font-medium'
                      }`}
                    >
                      {renderNavIcon(item.id)}
                      <span>{item.label}</span>
                      {item.badge !== undefined && (
                        <span className="ml-auto text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--color-surface-canvas)] text-[var(--color-text-secondary)] tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="neria-border-t pt-3.5 flex flex-col gap-2.5">
              <div className="p-2.5 rounded-[10px] neria-border bg-[var(--color-surface-subtle)]">
                <div className="text-[12.5px] font-semibold text-[var(--color-text-primary)] truncate">
                  Villa Cocody Riviera 4
                </div>
                <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                  Abidjan · Geofence 200 m
                </div>
              </div>

              <div className="flex items-center gap-2.5 px-1.5 py-1">
                <div className="w-7 h-7 rounded-full bg-[var(--color-brand-primary-soft)] neria-border text-[11px] font-semibold grid place-items-center shrink-0">
                  {profile.initials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-semibold leading-tight truncate">
                    {profile.name}
                  </div>
                  <div className="text-[11px] text-[var(--color-text-secondary)] truncate">
                    {profile.roleLabel}
                  </div>
                </div>
              </div>

              {session && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full h-[34px] rounded-full neria-border bg-[var(--color-surface-canvas)] hover:bg-[var(--color-surface-hover)] text-[11.5px] font-medium text-[var(--color-text-primary)] transition-colors cursor-pointer"
                >
                  Déconnexion
                </button>
              )}
            </div>
          </aside>

          {/* Zone principale */}
          <main className="flex-1 min-w-0 flex flex-col pb-[72px] md:pb-0">
            {/* Bandeau hors connexion */}
            {(!online || offlineQueue.length > 0) && (
              <div className="bg-[var(--color-status-warning-bg)] neria-border-b px-4 sm:px-7 py-2 flex items-center justify-between gap-3 flex-wrap text-[12.5px] text-[var(--color-status-warning)]">
                <div className="flex items-center gap-2 font-medium">
                  <span className="neria-pill neria-pill-warning">
                    {online ? 'File locale prête' : 'Hors connexion'}
                  </span>
                  <span>
                    {offlineQueue.length === 0
                      ? 'Les captures sont enregistrées localement (IndexedDB).'
                      : `${offlineQueue.length} élément${offlineQueue.length > 1 ? 's' : ''} en attente de synchronisation.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSyncQueue}
                  className="h-[28px] px-3 rounded-[7px] neria-border bg-[var(--color-surface-card)] text-[var(--color-text-primary)] text-[12px] font-medium cursor-pointer"
                >
                  Synchroniser
                </button>
              </div>
            )}

            <div className="w-full max-w-[1180px] mx-auto px-4 sm:px-8 py-5 sm:py-7">
              {screen === 'dashboard' && (
                <DashboardView
                  milestones={milestones}
                  photos={photos}
                  kycDocs={kycDocs}
                  weightedProgress={weightedProgress}
                  onValidateMilestone={handleValidateMilestone}
                  onOpenContestModal={(m) => {
                    setContestReason(m.reason ?? '');
                    setModal({ type: 'contest', milestone: m });
                  }}
                  onOpenShaModal={(photo) => setModal({ type: 'sha', photo })}
                  onOpenPdfModal={() => setModal({ type: 'pdf' })}
                  onUploadKycDoc={handleUploadKycDoc}
                  onGoField={() => setScreen('field')}
                  onGoMap={() => setScreen('map')}
                />
              )}

              {screen === 'field' && (
                <FieldView
                  online={online}
                  queue={offlineQueue}
                  syncProgress={syncProgress}
                  onCaptureSubmit={handleCaptureSubmit}
                  onOpenIncidentModal={() => setModal({ type: 'incident' })}
                  onSyncNow={handleSyncQueue}
                  onToggleNetwork={handleToggleNetwork}
                  onToast={showToast}
                />
              )}

              {screen === 'map' && (
                <MapView
                  photos={photos}
                  onOpenShaModal={(photo) => setModal({ type: 'sha', photo })}
                  onOpenThread={(threadId) => {
                    setActiveChannel(threadId);
                    setScreen('chat');
                  }}
                />
              )}

              {screen === 'chat' && (
                <ChatView
                  online={online}
                  channels={INITIAL_CHANNELS}
                  activeChannel={activeChannel}
                  messagesByChannel={messagesByChannel}
                  onSelectChannel={setActiveChannel}
                  onSendMessage={handleSendMessage}
                />
              )}
            </div>
          </main>
        </div>
      )}

      {/* Bottom Nav Mobile */}
      {screen !== 'auth' && (
        <nav
          className="md:hidden fixed bottom-0 left-0 right-0 h-[64px] bg-[var(--color-surface-card)] neria-border-t px-2 py-1.5 grid grid-cols-5 z-40"
          aria-label="Navigation mobile"
        >
          {navItems.map((item) => {
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setScreen(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-[10px] text-[10.5px] cursor-pointer ${
                  active
                    ? 'text-[var(--color-text-primary)] font-semibold'
                    : 'text-[var(--color-text-tertiary)] font-medium'
                }`}
              >
                {renderNavIcon(item.id)}
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Modales interactives */}
      {modal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          <div className="neria-card w-full max-w-[480px] p-6 shadow-xl">
            {modal.type === 'contest' && (
              <>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-[16px] font-semibold m-0">Contester le jalon</h3>
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] px-2 py-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <p className="text-[13px] text-[var(--color-text-secondary)] mb-4">
                  Conformément à la règle <strong className="text-[var(--color-text-primary)]">RG-06</strong>,
                  le motif est obligatoire et ouvre automatiquement un fil de discussion dédié.
                </p>
                <div className="mb-3">
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Jalon concerné
                  </label>
                  <input
                    disabled
                    value={modal.milestone.name}
                    className="w-full h-[40px] px-3 rounded-[10px] neria-border bg-[var(--color-surface-subtle)] text-[13px]"
                  />
                </div>
                <div className="mb-5">
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Motif de contestation
                  </label>
                  <textarea
                    rows={3}
                    value={contestReason}
                    onChange={(e) => setContestReason(e.target.value)}
                    placeholder="Décrivez le point à vérifier sur chantier…"
                    className="w-full p-3 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px] outline-none focus:border-[var(--color-brand-primary)]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="h-[38px] px-4 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px] font-medium cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitContest}
                    className="h-[38px] px-4 rounded-[10px] bg-[var(--color-brand-primary)] text-white text-[13px] font-medium cursor-pointer"
                  >
                    Enregistrer la contestation
                  </button>
                </div>
              </>
            )}

            {modal.type === 'sha' && (
              <>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-[16px] font-semibold m-0">Certificat de preuve terrain</h3>
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] px-2 py-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <div className="flex items-center gap-3.5 mb-5">
                  <div className="w-[66px] h-[66px] rounded-[10px] overflow-hidden neria-border shrink-0">
                    <PhotoThumbnail type={modal.photo.svgType} />
                  </div>
                  <div>
                    <div className="text-[14.5px] font-semibold">{modal.photo.title}</div>
                    <div className="text-[12px] text-[var(--color-text-secondary)] my-1">
                      {modal.photo.id} · {modal.photo.date}
                    </div>
                    <span
                      className={`neria-pill ${
                        modal.photo.geoStatus === 'verified_on_site'
                          ? 'neria-pill-verified'
                          : 'neria-pill-danger'
                      }`}
                    >
                      {modal.photo.badgeText}
                    </span>
                  </div>
                </div>
                <div className="divide-y divide-[var(--color-border-default)] text-[12.5px]">
                  <div className="py-2 flex justify-between gap-3">
                    <span className="text-[var(--color-text-secondary)]">Coordonnées WGS84</span>
                    <span className="font-mono-tabular font-medium">{modal.photo.coords}</span>
                  </div>
                  <div className="py-2 flex justify-between gap-3">
                    <span className="text-[var(--color-text-secondary)]">Distance au chantier</span>
                    <span className="tabular-nums font-medium">{modal.photo.distance}</span>
                  </div>
                  <div className="py-2 flex justify-between gap-3">
                    <span className="text-[var(--color-text-secondary)]">Horodatage scellé</span>
                    <span className="font-mono-tabular font-medium">{modal.photo.date}</span>
                  </div>
                  <div className="py-2 flex justify-between gap-3">
                    <span className="text-[var(--color-text-secondary)] shrink-0">Empreinte SHA-256</span>
                    <span className="font-mono-tabular text-[11px] font-medium break-all text-right">
                      {modal.photo.sha256}
                    </span>
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-5">
                  <button
                    type="button"
                    onClick={() => {
                      const targetThread = modal.photo.threadId;
                      setModal(null);
                      setActiveChannel(targetThread);
                      setScreen('chat');
                    }}
                    className="h-[38px] px-4 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px] font-medium cursor-pointer"
                  >
                    Ouvrir le fil
                  </button>
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="h-[38px] px-4 rounded-[10px] bg-[var(--color-brand-primary)] text-white text-[13px] font-medium cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </>
            )}

            {modal.type === 'incident' && (
              <>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-[16px] font-semibold m-0">Déclarer un incident grave (RG-14)</h3>
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] px-2 py-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <p className="text-[13px] text-[var(--color-text-secondary)] mb-4">
                  Déclenche une alerte immédiate auprès du propriétaire et de l&apos;architecte (Push + WhatsApp).
                </p>
                <div className="mb-3">
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Catégorie
                  </label>
                  <select
                    value={incidentType}
                    onChange={(e) => setIncidentType(e.target.value)}
                    className="w-full h-[40px] px-3 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px]"
                  >
                    <option>Sécurité / structure</option>
                    <option>Non-conformité matériau</option>
                    <option>Arrêt de chantier / intempérie</option>
                  </select>
                </div>
                <div className="mb-5">
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Description précise
                  </label>
                  <textarea
                    rows={3}
                    value={incidentDesc}
                    onChange={(e) => setIncidentDesc(e.target.value)}
                    placeholder="Ex. Livraison acier diamètre non conforme au plan béton…"
                    className="w-full p-3 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px] outline-none focus:border-[var(--color-brand-primary)]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="h-[38px] px-4 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px] font-medium cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitIncident}
                    className="h-[38px] px-4 rounded-[10px] bg-[var(--color-brand-primary)] text-white text-[13px] font-medium cursor-pointer"
                  >
                    Envoyer l&apos;alerte
                  </button>
                </div>
              </>
            )}

            {modal.type === 'pdf' && (
              <>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-[16px] font-semibold m-0">Aperçu · Rapport mensuel PDF</h3>
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] px-2 py-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <div className="p-4 rounded-[12px] neria-border bg-[var(--color-surface-subtle)] mb-5">
                  <div className="flex items-start justify-between gap-3 mb-3.5">
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.06em] text-[var(--color-text-tertiary)]">
                        Rapport certifié · Novembre 2026
                      </div>
                      <div className="text-[16px] font-semibold mt-0.5">Villa Cocody Riviera 4</div>
                    </div>
                    <span className="neria-pill neria-pill-verified">Signé SHA-256</span>
                  </div>
                  <div className="divide-y divide-[var(--color-border-default)] text-[12.5px]">
                    <div className="py-2 flex justify-between">
                      <span className="text-[var(--color-text-secondary)]">Avancement global pondéré</span>
                      <span className="tabular-nums font-semibold">
                        {weightedProgress.toFixed(1).replace('.', ',')} %
                      </span>
                    </div>
                    <div className="py-2 flex justify-between">
                      <span className="text-[var(--color-text-secondary)]">Budget engagé (déclaratif)</span>
                      <span className="tabular-nums font-medium">44 620 000 FCFA (92 %)</span>
                    </div>
                    <div className="py-2 flex justify-between">
                      <span className="text-[var(--color-text-secondary)]">Preuves géolocalisées incluses</span>
                      <span className="tabular-nums font-medium">24 photos vérifiées</span>
                    </div>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="h-[38px] px-4 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px] font-medium cursor-pointer"
                  >
                    Fermer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModal(null);
                      showToast('Rapport PDF mensuel généré (Gotenberg · SHA-256)');
                    }}
                    className="h-[38px] px-4 rounded-[10px] bg-[var(--color-brand-primary)] text-white text-[13px] font-medium cursor-pointer"
                  >
                    Télécharger le PDF
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-5 z-50 bg-[var(--color-brand-primary)] text-white px-4 py-2.5 rounded-[10px] text-[13px] font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
