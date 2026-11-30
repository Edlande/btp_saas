import { useState } from 'react';
import {
  BUDGET_ITEMS,
  WEEKLY_CADENCE,
  type KycVaultDoc,
  type Milestone,
  type SitePhoto,
} from '../data/mockData';
import { CameraIcon, FileIcon, PhotoThumbnail, ShieldIcon } from './Icons';

interface DashboardViewProps {
  milestones: Milestone[];
  photos: SitePhoto[];
  kycDocs: KycVaultDoc[];
  weightedProgress: number;
  onValidateMilestone: (id: number) => void;
  onOpenContestModal: (milestone: Milestone) => void;
  onOpenShaModal: (photo: SitePhoto) => void;
  onOpenPdfModal: () => void;
  onUploadKycDoc: (docType: string, filename: string) => void;
  onGoField: () => void;
  onGoMap: () => void;
}

export function DashboardView({
  milestones,
  photos,
  kycDocs,
  weightedProgress,
  onValidateMilestone,
  onOpenContestModal,
  onOpenShaModal,
  onOpenPdfModal,
  onUploadKycDoc,
  onGoField,
  onGoMap,
}: DashboardViewProps) {
  const [kycOpen, setKycOpen] = useState(false);
  const [docType, setDocType] = useState('Titre Foncier / Extrait Topographique');
  const [filename, setFilename] = useState('extrait_topo_riviera4.pdf');

  const pctFormatted = weightedProgress.toFixed(1).replace('.', ',');
  const priorityMilestone = milestones.find((m) => m.id === 3) ?? milestones[0];
  const verifiedPhotosCount = 21 + photos.filter((p) => p.geoStatus === 'verified_on_site').length;
  const totalPhotosCount = 23 + photos.length;

  const handleKycSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!filename.trim()) return;
    onUploadKycDoc(docType, filename.trim());
    setKycOpen(false);
  };

  return (
    <div>
      {/* En-tête de page */}
      <div className="flex items-end justify-between gap-4 flex-wrap mb-6">
        <div>
          <h1 className="text-[21px] font-semibold tracking-[-0.02em] text-[var(--color-text-primary)] m-0">
            Villa Cocody Riviera 4
          </h1>
          <p className="text-[13px] text-[var(--color-text-secondary)] mt-1 mb-0">
            Abidjan, Côte d&apos;Ivoire · Mis à jour aujourd&apos;hui à 14:12 UTC
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenPdfModal}
            className="h-[38px] px-3.5 rounded-[10px] neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] text-[13px] font-medium flex items-center gap-2 cursor-pointer"
          >
            <FileIcon />
            Rapport PDF
          </button>
          <button
            type="button"
            onClick={onGoField}
            className="h-[38px] px-3.5 rounded-[10px] bg-[var(--color-brand-primary)] hover:bg-[var(--color-brand-primary-hover)] text-white text-[13px] font-medium flex items-center gap-2 cursor-pointer"
          >
            <CameraIcon className="w-[15px] h-[15px]" />
            Capture terrain
          </button>
        </div>
      </div>

      {/* 4 KPIs épurés sur 1 ligne */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="neria-card p-4 sm:p-5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--color-text-secondary)]">
            <span>Avancement pondéré</span>
            <span className="font-mono-tabular text-[11px] text-[var(--color-text-tertiary)]">RG-02</span>
          </div>
          <div className="font-[var(--font-display)] text-[22px] sm:text-[27px] font-semibold tracking-[-0.025em] tabular-nums leading-[1.15]">
            {pctFormatted} %
          </div>
          <div className="neria-progress-track">
            <div
              className="h-full rounded-full bg-[var(--color-brand-accent)] transition-all duration-300"
              style={{ width: `${Math.min(100, weightedProgress)}%` }}
            />
          </div>
        </div>

        <div className="neria-card p-4 sm:p-5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--color-text-secondary)]">
            <span>Budget consommé</span>
            <span className="neria-pill neria-pill-warning">92 %</span>
          </div>
          <div className="font-[var(--font-display)] text-[19px] sm:text-[23px] font-semibold tracking-[-0.025em] tabular-nums leading-[1.15]">
            44 620 000{' '}
            <span className="text-[12px] font-medium text-[var(--color-text-secondary)]">FCFA</span>
          </div>
          <div className="text-[12px] text-[var(--color-text-secondary)]">Sur 48 500 000 FCFA</div>
        </div>

        <div className="neria-card p-4 sm:p-5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--color-text-secondary)]">
            <span>Preuves GPS certifiées</span>
            <span className="neria-pill neria-pill-verified">92 %</span>
          </div>
          <div className="font-[var(--font-display)] text-[22px] sm:text-[27px] font-semibold tracking-[-0.025em] tabular-nums leading-[1.15]">
            {verifiedPhotosCount}{' '}
            <span className="text-[16px] font-medium text-[var(--color-text-tertiary)]">
              / {totalPhotosCount}
            </span>
          </div>
          <div className="text-[12px] text-[var(--color-text-secondary)]">
            1 hors périmètre · 1 galerie
          </div>
        </div>

        <div className="neria-card p-4 sm:p-5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--color-text-secondary)]">
            <span>Jalon prioritaire</span>
            {priorityMilestone?.status === 'validated' ? (
              <span className="neria-pill neria-pill-verified">Validé</span>
            ) : priorityMilestone?.status === 'contested' ? (
              <span className="neria-pill neria-pill-danger">Contesté</span>
            ) : (
              <span className="neria-pill neria-pill-neutral">En cours</span>
            )}
          </div>
          <div className="font-[var(--font-display)] text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] pt-0.5">
            Dalle R+1
          </div>
          <div className="text-[12px] text-[var(--color-text-secondary)]">
            Poids 20 % · Échéance 18 déc.
          </div>
        </div>
      </div>

      {/* Grille asymétrique 8 / 4 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 flex flex-col gap-5">
          {/* Cadence d'avancement */}
          <div className="neria-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-[14.5px] font-semibold m-0">Cadence d&apos;avancement</h2>
                <div className="text-[12px] text-[var(--color-text-secondary)]">
                  Progression cumulée sur les 8 dernières semaines
                </div>
              </div>
              <span className="text-[12px] text-[var(--color-text-secondary)] tabular-nums">
                Semaine active : <strong className="text-[var(--color-text-primary)]">S8</strong>
              </span>
            </div>

            <div className="grid grid-cols-8 gap-2 sm:gap-3 items-end h-[148px] pt-3">
              {WEEKLY_CADENCE.map((bar) => (
                <div key={bar.week} className="flex flex-col items-center justify-end gap-2 h-full">
                  <span className="text-[11px] font-medium text-[var(--color-text-tertiary)] tabular-nums">
                    {bar.pct}
                  </span>
                  <div
                    className="w-full max-w-[34px] rounded-t-[7px] rounded-b-[4px] bg-[#E5E7EB]"
                    style={{ height: `${bar.height}%` }}
                  />
                  <span className="text-[11.5px] text-[var(--color-text-secondary)]">{bar.week}</span>
                </div>
              ))}
              <div className="flex flex-col items-center justify-end gap-2 h-full">
                <span className="text-[11px] font-semibold text-[var(--color-brand-accent)] tabular-nums">
                  {pctFormatted}%
                </span>
                <div
                  className="w-full max-w-[34px] rounded-t-[7px] rounded-b-[4px] bg-[var(--color-brand-accent)] transition-all duration-300"
                  style={{ height: `${Math.max(40, Math.min(98, weightedProgress + 28))}%` }}
                />
                <span className="text-[11.5px] font-semibold text-[var(--color-text-primary)]">S8</span>
              </div>
            </div>
          </div>

          {/* Jalons pondérés + Validation / Contestation 1 clic RG-06 */}
          <div className="neria-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-[14.5px] font-semibold m-0">Jalons du chantier</h2>
                <div className="text-[12px] text-[var(--color-text-secondary)]">
                  Validation propriétaire requise par étape (RG-06)
                </div>
              </div>
              <span className="text-[12px] text-[var(--color-text-secondary)] tabular-nums">
                Total poids : 100 %
              </span>
            </div>

            <div className="divide-y divide-[var(--color-border-default)]">
              {milestones.map((m) => {
                const canAct = m.status === 'contested' || m.status === 'in_progress';
                const pillClass =
                  m.status === 'validated'
                    ? 'neria-pill-verified'
                    : m.status === 'contested'
                      ? 'neria-pill-danger'
                      : m.status === 'in_progress'
                        ? 'neria-pill-warning'
                        : 'neria-pill-neutral';
                const pillLabel =
                  m.status === 'validated'
                    ? 'Validé'
                    : m.status === 'contested'
                      ? 'Contesté'
                      : m.status === 'in_progress'
                        ? 'En cours'
                        : 'À venir';
                const barColor =
                  m.status === 'validated'
                    ? 'bg-[var(--color-status-verified)]'
                    : m.status === 'contested'
                      ? 'bg-[var(--color-status-danger)]'
                      : m.status === 'in_progress'
                        ? 'bg-[var(--color-brand-accent)]'
                        : 'bg-[var(--color-brand-primary)]';

                return (
                  <div key={m.id} className="py-3.5 first:pt-1 last:pb-1 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-[13.5px] font-semibold text-[var(--color-text-primary)]">
                          {m.name}
                        </span>
                        <span className="text-[12px] text-[var(--color-text-tertiary)] tabular-nums">
                          Poids {m.weight} %
                        </span>
                        <span className={`neria-pill ${pillClass}`}>{pillLabel}</span>
                      </div>
                      {canAct && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onValidateMilestone(m.id)}
                            className="h-[30px] px-2.5 rounded-[8px] neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] text-[12px] font-medium cursor-pointer"
                          >
                            Valider
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenContestModal(m)}
                            className="h-[30px] px-2.5 rounded-[8px] hover:bg-[var(--color-surface-hover)] text-[12px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                          >
                            Contester
                          </button>
                        </div>
                      )}
                    </div>

                    {m.status === 'contested' && m.reason && (
                      <div className="text-[12px] text-[var(--color-status-danger)]">
                        Motif : {m.reason}
                      </div>
                    )}

                    <div className="flex items-center gap-3">
                      <div className="neria-progress-track">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                          style={{ width: `${m.progress}%` }}
                        />
                      </div>
                      <span className="text-[12px] font-semibold text-[var(--color-text-secondary)] w-9 text-right tabular-nums">
                        {m.progress}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Coffre-fort documents terrain KYC chiffré AES-256 */}
          <div className="neria-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
              <div>
                <h2 className="text-[14.5px] font-semibold m-0 flex items-center gap-2">
                  <ShieldIcon />
                  Coffre-fort Documents Terrain (KYC / Foncier)
                </h2>
                <div className="text-[12px] text-[var(--color-text-secondary)] mt-0.5">
                  Chiffrement AES-256 · Scan antivirus ClamAV · Filigrane dynamique &amp; URL 5 min
                </div>
              </div>
              <button
                type="button"
                onClick={() => setKycOpen((v) => !v)}
                className="h-[32px] px-3 rounded-[8px] neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] text-[12px] font-medium cursor-pointer"
              >
                {kycOpen ? 'Fermer' : '+ Déposer une pièce'}
              </button>
            </div>

            {kycOpen && (
              <form
                onSubmit={handleKycSubmit}
                className="mb-4 p-4 rounded-[12px] bg-[var(--color-surface-subtle)] neria-border flex flex-col gap-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11.5px] font-medium text-[var(--color-text-secondary)] mb-1">
                      Type de justificatif foncier / KYC
                    </label>
                    <select
                      value={docType}
                      onChange={(e) => setDocType(e.target.value)}
                      className="w-full h-[38px] px-3 rounded-[9px] neria-border bg-[var(--color-surface-card)] text-[12.5px]"
                    >
                      <option>Titre Foncier / Extrait Topographique</option>
                      <option>ACD · Arrêté de Concession Définitive</option>
                      <option>Permis de Construire</option>
                      <option>CNI / Passeport Propriétaire</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[var(--color-text-secondary)] mb-1">
                      Nom du fichier PDF / JPG sécurisé
                    </label>
                    <input
                      value={filename}
                      onChange={(e) => setFilename(e.target.value)}
                      className="w-full h-[38px] px-3 rounded-[9px] neria-border bg-[var(--color-surface-card)] text-[12.5px]"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11.5px] text-[var(--color-text-secondary)]">
                    Conformité Loi 2013-450 (ARTCI) · Accès restreint &amp; audité
                  </span>
                  <button
                    type="submit"
                    className="h-[34px] px-4 rounded-[8px] bg-[var(--color-brand-primary)] text-white text-[12px] font-medium cursor-pointer"
                  >
                    Chiffrer &amp; déposer
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-[var(--color-border-default)]">
              {kycDocs.map((doc) => (
                <div key={doc.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--color-text-primary)]">
                      {doc.docType}
                    </div>
                    <div className="text-[11.5px] text-[var(--color-text-secondary)]">
                      <span className="font-mono-tabular">{doc.filename}</span> · {doc.uploadedAt} ·{' '}
                      {doc.encryption}
                    </div>
                  </div>
                  <span
                    className={`neria-pill ${
                      doc.status === 'verified' ? 'neria-pill-verified' : 'neria-pill-warning'
                    }`}
                  >
                    {doc.status === 'verified' ? 'Vérifié KYC' : 'En vérification'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Colonne latérale droite (4/12) */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Dernières preuves GPS + Inspecteur SHA-256 */}
          <div className="neria-card p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-[14.5px] font-semibold m-0">Dernières preuves</h2>
              <button
                type="button"
                onClick={onGoMap}
                className="text-[12.5px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
              >
                Voir carte
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {photos.slice(0, 4).map((photo) => {
                const pillCls =
                  photo.geoStatus === 'verified_on_site'
                    ? 'neria-pill-verified'
                    : photo.geoStatus === 'outside_geofence'
                      ? 'neria-pill-danger'
                      : 'neria-pill-neutral';
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => onOpenShaModal(photo)}
                    className="w-full text-left flex items-center gap-3 p-2.5 rounded-[12px] neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] transition cursor-pointer"
                  >
                    <div className="w-[56px] h-[56px] rounded-[9px] overflow-hidden shrink-0 neria-border bg-[#F3F4F6]">
                      <PhotoThumbnail type={photo.svgType} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-[var(--color-text-primary)] truncate">
                        {photo.title}
                      </div>
                      <div className="text-[11.5px] text-[var(--color-text-secondary)] mt-0.5 mb-1.5">
                        {photo.id} · {photo.date}
                      </div>
                      <span className={`neria-pill ${pillCls}`}>{photo.badgeText}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Budget FCFA par poste */}
          <div className="neria-card p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-[14.5px] font-semibold m-0">Budget par poste</h2>
                <div className="text-[12px] text-[var(--color-text-secondary)]">
                  Suivi déclaratif · RG-31
                </div>
              </div>
              <span className="neria-pill neria-pill-warning">Seuil 90 %</span>
            </div>

            <div className="flex flex-col gap-3.5">
              {BUDGET_ITEMS.map((item) => (
                <div key={item.name}>
                  <div className="flex items-center justify-between text-[12.5px] mb-1.5">
                    <span className="font-medium text-[var(--color-text-primary)]">{item.name}</span>
                    <span className="text-[var(--color-text-secondary)] tabular-nums">
                      {item.amount} ·{' '}
                      <strong className={item.accent ? 'text-[var(--color-text-primary)]' : 'font-medium'}>
                        {item.pct} %
                      </strong>
                    </span>
                  </div>
                  <div className="neria-progress-track">
                    <div
                      className={`h-full rounded-full ${
                        item.accent ? 'bg-[var(--color-brand-accent)]' : 'bg-[var(--color-brand-primary)]'
                      }`}
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
