import { useState } from 'react';
import { AlertIcon, CameraIcon } from './Icons';
import type { OfflineQueueItem } from '../lib/offline-db';

interface FieldViewProps {
  online: boolean;
  queue: OfflineQueueItem[];
  syncProgress: number | null;
  onCaptureSubmit: (payload: {
    milestone: string;
    note: string;
    gpsLat: number;
    gpsLng: number;
    gpsAccuracy: number;
  }) => void;
  onOpenIncidentModal: () => void;
  onSyncNow: () => void;
  onToggleNetwork: (nextOnline: boolean) => void;
  onToast: (msg: string) => void;
}

export function FieldView({
  online,
  queue,
  syncProgress,
  onCaptureSubmit,
  onOpenIncidentModal,
  onSyncNow,
  onToggleNetwork,
  onToast,
}: FieldViewProps) {
  const [gps, setGps] = useState({ lat: 5.359952, lng: -4.008256, acc: 8 });
  const [captureStepOpen, setCaptureStepOpen] = useState(false);
  const [milestone, setMilestone] = useState('Jalon #3 — Dalle R+1');
  const [note, setNote] = useState('');

  const handleRefreshGps = () => {
    const latOffset = (Math.random() - 0.5) * 0.00004;
    const lngOffset = (Math.random() - 0.5) * 0.00004;
    const acc = Math.floor(5 + Math.random() * 5);
    setGps({
      lat: Number((5.359952 + latOffset).toFixed(6)),
      lng: Number((-4.008256 + lngOffset).toFixed(6)),
      acc,
    });
    onToast(`Position GPS actualisée (±${acc} m)`);
  };

  const handleConfirmCapture = () => {
    onCaptureSubmit({
      milestone,
      note: note.trim() || 'Contrôle visuel sur chantier',
      gpsLat: gps.lat,
      gpsLng: gps.lng,
      gpsAccuracy: gps.acc,
    });
    setNote('');
    setCaptureStepOpen(false);
  };

  return (
    <div className="max-w-[640px] mx-auto flex flex-col gap-[18px]">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[21px] font-semibold tracking-[-0.02em] m-0">Mode Terrain</h1>
          <p className="text-[13px] text-[var(--color-text-secondary)] mt-1 mb-0">
            Capture certifiée en 2 gestes · Utilisable d&apos;une main
          </p>
        </div>
        <span className="neria-pill neria-pill-verified">Périmètre 200 m</span>
      </div>

      {/* Verrou GPS non modifiable */}
      <div className="neria-card p-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <span className="neria-pill neria-pill-verified">GPS verrouillé sur site</span>
              <span className="text-[12px] text-[var(--color-text-tertiary)]">Non modifiable</span>
            </div>
            <div className="font-mono-tabular text-[13.5px] font-medium text-[var(--color-text-primary)] mt-1.5">
              {gps.lat.toFixed(6)}, {gps.lng.toFixed(6)} · ±{gps.acc} m
            </div>
            <div className="text-[12px] text-[var(--color-text-secondary)] mt-0.5">
              À 42 m du centre · Cocody Riviera 4
            </div>
          </div>
          <button
            type="button"
            onClick={handleRefreshGps}
            className="h-[32px] px-3 rounded-[8px] neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] text-[12px] font-medium cursor-pointer"
          >
            Actualiser
          </button>
        </div>
      </div>

      {/* Actions 2 gestes */}
      <div className="neria-card p-5">
        <div className="mb-3.5">
          <h2 className="text-[14.5px] font-semibold m-0">Ajouter une preuve terrain</h2>
          <div className="text-[12px] text-[var(--color-text-secondary)] mt-0.5">
            Horodatage UTC, WGS84 et empreinte SHA-256 scellés automatiquement
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => setCaptureStepOpen(true)}
            className="w-full h-[54px] rounded-[12px] bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-white text-[14.5px] font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <CameraIcon className="w-[18px] h-[18px]" />
            Prendre une photo / vidéo
          </button>
          <button
            type="button"
            onClick={onOpenIncidentModal}
            className="w-full h-[48px] rounded-[12px] neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] text-[var(--color-text-primary)] text-[14px] font-medium flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <AlertIcon className="w-[17px] h-[17px]" />
            Déclarer un incident grave (RG-14)
          </button>
        </div>

        {captureStepOpen && (
          <div className="mt-4 p-4 rounded-[12px] border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-subtle)]">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <strong className="text-[13.5px]">Preuve prête · Compression 1,1 Mo</strong>
              <span className="neria-pill neria-pill-verified">SHA-256 scellé</span>
            </div>
            <div className="font-mono-tabular text-[11.5px] text-[var(--color-text-secondary)] mb-3">
              GPS : {gps.lat.toFixed(6)}, {gps.lng.toFixed(6)} (±{gps.acc} m) · Hash : 9f4c...b81e
            </div>

            <div className="mb-2.5">
              <label
                htmlFor="capture-milestone"
                className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1"
              >
                Associer au jalon
              </label>
              <select
                id="capture-milestone"
                value={milestone}
                onChange={(e) => setMilestone(e.target.value)}
                className="w-full h-[40px] px-3 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px] outline-none"
              >
                <option>Jalon #3 — Dalle R+1</option>
                <option>Jalon #2 — Élévation murs RDC</option>
                <option>Jalon #4 — Charpente &amp; Toiture</option>
              </select>
            </div>

            <div className="mb-3.5">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Note courte (ex. Reprise ferraillage angle nord)"
                className="w-full h-[40px] px-3 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px] outline-none focus:border-[var(--color-brand-primary)]"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConfirmCapture}
                className="flex-1 h-[42px] rounded-[10px] bg-[var(--color-brand-primary)] hover:bg-[var(--color-brand-primary-hover)] text-white text-[13px] font-medium cursor-pointer"
              >
                {online ? 'Enregistrer la preuve' : 'Mettre en file hors ligne'}
              </button>
              <button
                type="button"
                onClick={() => setCaptureStepOpen(false)}
                className="h-[42px] px-4 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13px] font-medium cursor-pointer"
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Simulateur hors connexion & File locale persistante */}
      <div className="neria-card p-5">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <div>
            <h2 className="text-[14.5px] font-semibold m-0">File locale hors connexion</h2>
            <div className="text-[12px] text-[var(--color-text-secondary)] mt-0.5">
              {queue.length === 0
                ? 'IndexedDB / localStorage · Tout est synchronisé'
                : `IndexedDB · ${queue.length} élément${queue.length > 1 ? 's' : ''} en attente (UUIDv7)`}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleNetwork(!online)}
              className="h-[30px] px-2.5 rounded-[8px] neria-border bg-[var(--color-surface-subtle)] text-[12px] font-medium cursor-pointer"
            >
              {online ? 'Simuler hors ligne' : 'Revenir en ligne'}
            </button>
            <button
              type="button"
              onClick={onSyncNow}
              className="h-[30px] px-3 rounded-[8px] bg-[var(--color-brand-primary)] text-white text-[12px] font-medium cursor-pointer"
            >
              Synchroniser
            </button>
          </div>
        </div>

        {syncProgress !== null && (
          <div className="mb-3">
            <div className="neria-progress-track">
              <div
                className="h-full rounded-full bg-[var(--color-brand-accent)] transition-all duration-300"
                style={{ width: `${syncProgress}%` }}
              />
            </div>
          </div>
        )}

        {queue.length === 0 ? (
          <div className="text-[12.5px] text-[var(--color-text-tertiary)] py-1.5">
            Aucune capture ni brouillon en attente d&apos;envoi.
          </div>
        ) : (
          <div className="divide-y divide-[var(--color-border-default)]">
            {queue.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--color-text-primary)] truncate">
                    {item.title}
                  </div>
                  <div className="text-[11.5px] text-[var(--color-text-secondary)] truncate">
                    {item.milestone ?? item.channel_id ?? 'Journal terrain'} · {item.size_label}
                  </div>
                  <div className="font-mono-tabular text-[10.5px] text-[var(--color-text-tertiary)]">
                    UUIDv7 : {item.id.slice(0, 18)}…
                  </div>
                </div>
                <span className="neria-pill neria-pill-warning">En attente</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
