export type UserRoleKey = 'owner' | 'field' | 'architect';

export interface UserProfile {
  roleKey: UserRoleKey;
  name: string;
  roleLabel: string;
  initials: string;
  phone: string;
  defaultScreen: ScreenId;
}

export type ScreenId = 'dashboard' | 'field' | 'map' | 'chat' | 'auth';

export interface Milestone {
  id: number;
  name: string;
  weight: number;
  progress: number;
  status: 'validated' | 'contested' | 'in_progress' | 'upcoming';
  reason?: string;
}

export interface SitePhoto {
  id: string;
  title: string;
  date: string;
  geoStatus: 'verified_on_site' | 'outside_geofence' | 'gallery_import';
  badgeText: string;
  coords: string;
  distance: string;
  sha256: string;
  threadId: string;
  svgType: 'slab' | 'rebar' | 'depot';
  mapX: number;
  mapY: number;
}

export interface MultiSite {
  id: string;
  name: string;
  city: string;
  progress: string;
  budget: string;
  status: 'warning' | 'verified' | 'neutral';
  statusLabel: string;
  mapX: number;
  mapY: number;
}

export interface ChatChannel {
  id: string;
  name: string;
  sub: string;
}

export interface ChatMessage {
  id: string;
  system?: boolean;
  author?: string;
  initials?: string;
  role?: string;
  time?: string;
  text: string;
  gpsCard?: {
    coords: string;
    label: string;
  };
  pendingOffline?: boolean;
}

export interface KycVaultDoc {
  id: string;
  docType: string;
  filename: string;
  uploadedAt: string;
  status: 'verified' | 'pending';
  encryption: string;
}

export const USER_PROFILES: Record<UserRoleKey, UserProfile> = {
  owner: {
    roleKey: 'owner',
    name: 'Amadou Koné',
    roleLabel: 'Propriétaire Diaspora',
    initials: 'AK',
    phone: '+225 07 08 42 19 30',
    defaultScreen: 'dashboard',
  },
  field: {
    roleKey: 'field',
    name: 'Moussa Traoré',
    roleLabel: 'Chef de chantier',
    initials: 'MT',
    phone: '+225 05 44 19 82 10',
    defaultScreen: 'field',
  },
  architect: {
    roleKey: 'architect',
    name: 'Claire Yao',
    roleLabel: 'Architecte DPLG',
    initials: 'CY',
    phone: '+225 01 02 90 14 55',
    defaultScreen: 'dashboard',
  },
};

export const INITIAL_MILESTONES: Milestone[] = [
  { id: 1, name: 'Fondations & semelles', weight: 15, progress: 100, status: 'validated' },
  { id: 2, name: 'Élévation murs RDC', weight: 25, progress: 100, status: 'validated' },
  {
    id: 3,
    name: 'Dalle R+1 & ferraillage',
    weight: 20,
    progress: 85,
    status: 'contested',
    reason: 'Enrobage acier à vérifier angle nord',
  },
  { id: 4, name: 'Charpente & toiture', weight: 15, progress: 50, status: 'in_progress' },
  { id: 5, name: 'Second œuvre & réseaux', weight: 15, progress: 0, status: 'upcoming' },
  { id: 6, name: 'Finitions & peinture', weight: 10, progress: 0, status: 'upcoming' },
];

export const INITIAL_PHOTOS: SitePhoto[] = [
  {
    id: 'Photo #12',
    title: 'Coulage poutre centrale R+1',
    date: "Aujourd'hui · 11:42 UTC",
    geoStatus: 'verified_on_site',
    badgeText: 'Vérifiée · ±8 m',
    coords: '5.359952, -4.008256',
    distance: '42 m du centre',
    sha256: '8a4f2c91e7b0d41a93c5f8021b6e4d9a7c3f1082e4b9a6d1c8e2f5a7b3c9d014',
    threadId: 'general',
    svgType: 'slab',
    mapX: 306,
    mapY: 186,
  },
  {
    id: 'Photo #13',
    title: 'Ferraillage poteaux façade sud',
    date: 'Hier · 16:18 UTC',
    geoStatus: 'verified_on_site',
    badgeText: 'Vérifiée · ±6 m',
    coords: '5.359810, -4.008090',
    distance: '58 m du centre',
    sha256: '4e91b7c2d05a8f31c6e4a2b9f07d13e8a5c2b4f6e1d9a8c3b7e2f4a9d1c6e805',
    threadId: 'milestone-3',
    svgType: 'rebar',
    mapX: 364,
    mapY: 220,
  },
  {
    id: 'Photo #14',
    title: 'Livraison ciment CPJ 45 (dépôt)',
    date: '26 nov. · 09:05 UTC',
    geoStatus: 'outside_geofence',
    badgeText: 'Hors périmètre · 2,4 km',
    coords: '5.378120, -3.991400',
    distance: '2 410 m du centre',
    sha256: 'c2f8a1e4b906d37f5e1a8c4b2d9f6e0a3c7b5d1e8f2a4c9b6d0e3f7a1c5b8e29',
    threadId: 'photo-14',
    svgType: 'depot',
    mapX: 568,
    mapY: 212,
  },
];

export const MULTI_SITES: MultiSite[] = [
  {
    id: 'site-1',
    name: 'Villa Cocody Riviera 4',
    city: 'Cocody, Abidjan',
    progress: '64,5 %',
    budget: '44 620 000 / 48 500 000 FCFA',
    status: 'warning',
    statusLabel: '1 jalon contesté',
    mapX: 235,
    mapY: 185,
  },
  {
    id: 'site-2',
    name: 'Résidence Bingerville',
    city: 'Bingerville, Abidjan',
    progress: '81,0 %',
    budget: '61 200 000 / 75 000 000 FCFA',
    status: 'verified',
    statusLabel: 'Conforme',
    mapX: 430,
    mapY: 195,
  },
  {
    id: 'site-3',
    name: 'Villa Assinie Mafia',
    city: 'Assinie, Sud-Comoé',
    progress: '34,0 %',
    budget: '18 500 000 / 54 000 000 FCFA',
    status: 'neutral',
    statusLabel: 'En cours',
    mapX: 625,
    mapY: 332,
  },
];

export const INITIAL_CHANNELS: ChatChannel[] = [
  { id: 'general', name: '# general', sub: 'Canal principal du chantier · Villa Cocody Riviera 4' },
  { id: 'milestone-3', name: 'Jalon #3 Dalle · Contesté', sub: 'Fil contextuel · Validation RG-06' },
  { id: 'incident-1', name: 'Incident Fissure', sub: 'Fil contextuel · Suivi correctif' },
  { id: 'photo-14', name: 'Photo #14 · Hors périmètre', sub: 'Fil contextuel · Preuve géolocalisée' },
];

export const INITIAL_MESSAGES: Record<string, ChatMessage[]> = {
  general: [
    {
      id: 'm-1',
      author: 'Moussa Traoré',
      initials: 'MT',
      role: 'Chef de chantier',
      time: '09:15',
      text: "Bonjour @proprietaire et @architecte, l'équipe a repris le coffrage de la dalle R+1 ce matin.",
    },
    {
      id: 'm-2',
      system: true,
      text: 'Photo #12 certifiée ajoutée au journal · Vérifiée sur chantier (±8 m · SHA-256 scellé).',
    },
    {
      id: 'm-3',
      author: 'Amadou Koné',
      initials: 'AK',
      role: 'Propriétaire Diaspora',
      time: '11:50',
      text: "Merci Moussa, les photos sont nettes. On valide la suite dès le retour de @architecte sur l'angle nord.",
    },
  ],
  'milestone-3': [
    {
      id: 'm-4',
      system: true,
      text: 'Jalon #3 (Dalle R+1) contesté par Amadou Koné · Motif : « Enrobage acier à vérifier angle nord » (RG-06).',
    },
    {
      id: 'm-5',
      author: 'Claire Yao',
      initials: 'CY',
      role: 'Architecte DPLG',
      time: '13:10',
      text: 'Bien noté @proprietaire. Je passe sur site à 15h30 avec @chef pour contrôler les cales à béton avant coulage.',
    },
  ],
  'incident-1': [
    {
      id: 'm-6',
      system: true,
      text: 'Incident mineur clos · Micro-fissure de retrait sur enduit clôture est, reprise effectuée.',
    },
    {
      id: 'm-7',
      author: 'Moussa Traoré',
      initials: 'MT',
      role: 'Chef de chantier',
      time: 'Hier 17:05',
      text: 'Reprise terminée et vérifiée par photo géolocalisée.',
    },
  ],
  'photo-14': [
    {
      id: 'm-8',
      system: true,
      text: 'Alerte Geofence · Photo #14 prise à 2,4 km du périmètre autorisé (200 m).',
    },
    {
      id: 'm-9',
      author: 'Moussa Traoré',
      initials: 'MT',
      role: 'Chef de chantier',
      time: '26 nov. 09:12',
      text: 'Photo prise au dépôt fournisseur avant chargement du camion pour justifier le bon de livraison.',
    },
  ],
};

export const INITIAL_KYC_DOCS: KycVaultDoc[] = [
  {
    id: 'KYC-2026-014',
    docType: 'ACD · Arrêté de Concession Définitive',
    filename: 'acd_riviera4_lot218.pdf',
    uploadedAt: '24 nov. 2026',
    status: 'verified',
    encryption: 'SSE-AES-256 · ClamAV Sain',
  },
  {
    id: 'KYC-2026-019',
    docType: 'Permis de Construire',
    filename: 'permis_construire_cocody.pdf',
    uploadedAt: '26 nov. 2026',
    status: 'pending',
    encryption: 'SSE-AES-256 · ClamAV Sain',
  },
];

export const WEEKLY_CADENCE = [
  { week: 'S1', pct: '12%', height: 22 },
  { week: 'S2', pct: '20%', height: 32 },
  { week: 'S3', pct: '29%', height: 44 },
  { week: 'S4', pct: '38%', height: 56 },
  { week: 'S5', pct: '46%', height: 66 },
  { week: 'S6', pct: '54%', height: 76 },
  { week: 'S7', pct: '60%', height: 86 },
];

export const BUDGET_ITEMS = [
  { name: 'Gros œuvre & béton', amount: '22 100 000 FCFA', pct: 92, accent: true },
  { name: 'Matériaux & ferraillage', amount: '13 420 000 FCFA', pct: 78, accent: false },
  { name: "Main-d'œuvre locale", amount: '7 200 000 FCFA', pct: 64, accent: false },
  { name: 'Finitions & menuiserie', amount: '1 900 000 FCFA', pct: 18, accent: false },
];
