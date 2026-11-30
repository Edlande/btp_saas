/**
 * Gestionnaire de file hors connexion persistant (localStorage + miroir IndexedDB)
 * Conforme au mode terrain Neria : UUIDv7, entrées journal, brouillons chat, synchronisation par lots sans perte.
 */

export type OfflineItemKind = 'journal_entry' | 'chat_draft' | 'incident_report';

export interface OfflineQueueItem {
  id: string; // UUIDv7
  kind: OfflineItemKind;
  project_id: string;
  title: string;
  milestone?: string;
  channel_id?: string;
  payload: Record<string, unknown>;
  size_label: string;
  gps_lat?: number;
  gps_lng?: number;
  gps_accuracy_m?: number;
  created_at: string;
  status: 'pending' | 'syncing' | 'failed';
}

const STORAGE_KEY = 'neria_pwa_offline_queue_v1';
const IDB_NAME = 'neria_pwa_offline_db';
const IDB_STORE = 'sync_queue';

/**
 * Génère un identifiant UUID v7 conforme RFC 9562 (horodatage 48 bits + aléa)
 */
export function generateUuidV7(): string {
  const nowMs = BigInt(Date.now());
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[0] = Number((nowMs >> 40n) & 0xffn);
  bytes[1] = Number((nowMs >> 32n) & 0xffn);
  bytes[2] = Number((nowMs >> 24n) & 0xffn);
  bytes[3] = Number((nowMs >> 16n) & 0xffn);
  bytes[4] = Number((nowMs >> 8n) & 0xffn);
  bytes[5] = Number(nowMs & 0xffn);

  // Version 7
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  // Variant 10xx
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function mirrorToIndexedDb(items: OfflineQueueItem[]): void {
  if (typeof indexedDB === 'undefined') return;
  try {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.clear();
      for (const item of items) {
        store.put(item);
      }
    };
  } catch {
    // Fallback silencieux sur localStorage seul
  }
}

export function loadOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed as OfflineQueueItem[];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: OfflineQueueItem[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    mirrorToIndexedDb(items);
  } catch {
    // Ignore quota errors in restricted environments
  }
}

export function enqueueOfflineItem(
  input: Omit<OfflineQueueItem, 'id' | 'created_at' | 'status'>
): OfflineQueueItem {
  const item: OfflineQueueItem = {
    ...input,
    id: generateUuidV7(),
    created_at: new Date().toISOString(),
    status: 'pending',
  };
  const current = loadOfflineQueue();
  const next = [item, ...current];
  saveOfflineQueue(next);
  return item;
}

export function clearOfflineQueue(): void {
  saveOfflineQueue([]);
}
