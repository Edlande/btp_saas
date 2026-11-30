export type KycStatus = 'pending' | 'approved' | 'complement';

export interface KycDocumentItem {
  id: string;
  owner: string;
  role: string;
  project: string;
  docType: string;
  submittedAt: string;
  hash: string;
  status: KycStatus;
}

export interface InfraComponentItem {
  name: string;
  role: string;
  port: string;
  latencyMs: number;
  status: 'operational' | 'degraded';
  uptime: string;
}

export interface MicroserviceItem {
  name: string;
  port: number;
  p95: number;
  status: 'operational' | 'degraded';
  uptime: string;
}

export type GlobalUserRole = 'Propriétaire' | 'Prestataire' | 'Architecte';

export interface GlobalUserItem {
  id: string;
  name: string;
  role: GlobalUserRole;
  city: string;
  project: string;
  progress: number;
  status: 'active' | 'pending';
}

export interface ProjectItem {
  id: string;
  name: string;
  location: string;
  owner: string;
  contractor: string;
  budgetFcfa: number;
  progress: number;
  status: 'active' | 'review' | 'completed';
}

export interface AuditLogItem {
  id: string;
  time: string;
  event: string;
  actor: string;
  detail: string;
}

export const INITIAL_KYC_DOCS: KycDocumentItem[] = [
  {
    id: 'KYC-2026-014',
    owner: 'Amadou Koné',
    role: 'Propriétaire',
    project: 'Villa Cocody Riviera 4',
    docType: 'Arrêté de Concession Définitive (ACD)',
    submittedAt: '29 nov. 14:12',
    hash: 'e3b0c44298fc1c14...8a92',
    status: 'pending',
  },
  {
    id: 'KYC-2026-015',
    owner: 'Ivoire Bâtir SARL',
    role: 'Prestataire',
    project: 'Résidence Bingerville Nord',
    docType: 'CNI Gérant & RCCM',
    submittedAt: '29 nov. 13:48',
    hash: '7f41b902a11c3d09...4f10',
    status: 'pending',
  },
  {
    id: 'KYC-2026-016',
    owner: 'Fatou Diallo',
    role: 'Propriétaire',
    project: 'Duplex Assinie Mafia',
    docType: 'Titre Foncier & Extrait Topographique',
    submittedAt: '29 nov. 11:30',
    hash: '9c12ab77d408f12e...c031',
    status: 'pending',
  },
  {
    id: 'KYC-2026-017',
    owner: 'Cabinet Kouamé Archi',
    role: 'Architecte',
    project: 'Immeuble R+3 Marcory Zone 4',
    docType: 'Permis de Construire n°PC-2026-412',
    submittedAt: '28 nov. 17:05',
    hash: '4a90d81c55be002f...91aa',
    status: 'pending',
  },
];

export const INITIAL_MICROSERVICES: MicroserviceItem[] = [
  { name: 'identity-service', port: 3001, p95: 28, status: 'operational', uptime: '99.98%' },
  { name: 'projects-service', port: 3002, p95: 34, status: 'operational', uptime: '99.97%' },
  { name: 'journal-service', port: 3003, p95: 41, status: 'operational', uptime: '99.95%' },
  { name: 'media-service', port: 3004, p95: 49, status: 'operational', uptime: '99.96%' },
  { name: 'chat-service', port: 3005, p95: 22, status: 'operational', uptime: '99.99%' },
  { name: 'documents-service', port: 3006, p95: 45, status: 'operational', uptime: '99.94%' },
  { name: 'notifications-service', port: 3007, p95: 37, status: 'operational', uptime: '99.98%' },
];

export const INFRA_CORE_CONTAINERS: InfraComponentItem[] = [
  { name: 'Traefik v3', role: 'Reverse Proxy · TLS', port: '80 / 443', latencyMs: 4, status: 'operational', uptime: '99.99%' },
  { name: 'PostgreSQL 16', role: '7 bases isolées', port: '5432', latencyMs: 9, status: 'operational', uptime: '99.99%' },
  { name: 'RabbitMQ 3.13', role: 'Outbox · DLQ 0', port: '5672', latencyMs: 6, status: 'operational', uptime: '99.98%' },
  { name: 'Redis 7', role: 'Sessions OTP · PubSub', port: '6379', latencyMs: 2, status: 'operational', uptime: '99.99%' },
  { name: 'MinIO S3', role: 'Stockage SSE-AES-256', port: '9000', latencyMs: 14, status: 'operational', uptime: '99.97%' },
  { name: 'Gotenberg + ClamAV', role: 'PDF & Scan antivirus', port: '3000 / 3310', latencyMs: 42, status: 'operational', uptime: '99.92%' },
];

export const GLOBAL_USERS: GlobalUserItem[] = [
  {
    id: 'USR-101',
    name: 'Amadou Koné',
    role: 'Propriétaire',
    city: 'Paris / Abidjan',
    project: 'Villa Cocody Riviera 4',
    progress: 68,
    status: 'active',
  },
  {
    id: 'USR-102',
    name: 'Sékou Traoré',
    role: 'Prestataire',
    city: 'Abidjan',
    project: 'Villa Cocody Riviera 4',
    progress: 68,
    status: 'active',
  },
  {
    id: 'USR-103',
    name: 'Fatou Diallo',
    role: 'Propriétaire',
    city: 'Lyon / Assinie',
    project: 'Duplex Assinie Mafia',
    progress: 42,
    status: 'pending',
  },
  {
    id: 'USR-104',
    name: 'Ivoire Bâtir SARL',
    role: 'Prestataire',
    city: 'Bingerville',
    project: 'Résidence Bingerville Nord',
    progress: 55,
    status: 'active',
  },
  {
    id: 'USR-105',
    name: 'Cabinet Kouamé Archi',
    role: 'Architecte',
    city: 'Abidjan',
    project: 'Immeuble R+3 Marcory',
    progress: 81,
    status: 'active',
  },
  {
    id: 'USR-106',
    name: "Yao N'Guessan",
    role: 'Propriétaire',
    city: 'Montréal / Bassam',
    project: 'Villa Grand-Bassam',
    progress: 24,
    status: 'active',
  },
];

export const PROJECTS_LIST: ProjectItem[] = [
  {
    id: 'PRJ-041',
    name: 'Villa Cocody Riviera 4',
    location: 'Cocody, Abidjan',
    owner: 'Amadou Koné',
    contractor: 'Sékou Traoré',
    budgetFcfa: 85000000,
    progress: 68,
    status: 'active',
  },
  {
    id: 'PRJ-042',
    name: 'Résidence Bingerville Nord',
    location: 'Bingerville',
    owner: 'SCI Lagune',
    contractor: 'Ivoire Bâtir SARL',
    budgetFcfa: 142000000,
    progress: 55,
    status: 'active',
  },
  {
    id: 'PRJ-043',
    name: 'Duplex Assinie Mafia',
    location: 'Assinie-Mafia',
    owner: 'Fatou Diallo',
    contractor: 'Bâti Sud-Comoé',
    budgetFcfa: 64500000,
    progress: 42,
    status: 'review',
  },
  {
    id: 'PRJ-044',
    name: 'Immeuble R+3 Marcory Zone 4',
    location: 'Marcory, Abidjan',
    owner: 'Groupe Kouassi',
    contractor: 'Cabinet Kouamé Archi',
    budgetFcfa: 230000000,
    progress: 81,
    status: 'active',
  },
  {
    id: 'PRJ-045',
    name: 'Villa Grand-Bassam',
    location: 'Grand-Bassam',
    owner: "Yao N'Guessan",
    contractor: 'Sékou Traoré',
    budgetFcfa: 52000000,
    progress: 24,
    status: 'active',
  },
];

export const INITIAL_AUDIT_LOGS: AuditLogItem[] = [
  {
    id: 'log-1',
    time: '15:18:04 UTC',
    event: 'legal.consent_accepted',
    actor: 'Fatou Diallo',
    detail: 'CGU intermédiaire v1.1 validées',
  },
  {
    id: 'log-2',
    time: '15:04:19 UTC',
    event: 'security.clamav_scan',
    actor: 'documents-service',
    detail: 'KYC-2026-017 analysé sans menace',
  },
  {
    id: 'log-3',
    time: '14:49:52 UTC',
    event: 'chat.ws_revoked',
    actor: 'chat-service',
    detail: 'Révocation WS exécutée en 1.8 s (Marcory)',
  },
  {
    id: 'log-4',
    time: '14:22:11 UTC',
    event: 'document.url_expired',
    actor: 'documents-service',
    detail: 'URL présignée 5 min expirée (KYC-2026-011)',
  },
  {
    id: 'log-5',
    time: '13:55:00 UTC',
    event: 'infra.health_check',
    actor: 'scheduler',
    detail: '7/7 microservices opérationnels · DLQ 0',
  },
];
