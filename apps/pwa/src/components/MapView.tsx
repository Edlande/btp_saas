import { useState } from 'react';
import { MULTI_SITES, type SitePhoto } from '../data/mockData';
import { PhotoThumbnail } from './Icons';

interface MapViewProps {
  photos: SitePhoto[];
  onOpenShaModal: (photo: SitePhoto) => void;
  onOpenThread: (threadId: string) => void;
}

export function MapView({ photos, onOpenShaModal, onOpenThread }: MapViewProps) {
  const [mode, setMode] = useState<'single' | 'multi'>('single');
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [selectedSiteIdx, setSelectedSiteIdx] = useState(0);

  const selectedPhoto = photos[selectedPhotoIdx] ?? photos[0];
  const selectedSite = MULTI_SITES[selectedSiteIdx] ?? MULTI_SITES[0];

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap mb-6">
        <div>
          <h1 className="text-[21px] font-semibold tracking-[-0.02em] m-0">Carte &amp; Géorepérage</h1>
          <p className="text-[13px] text-[var(--color-text-secondary)] mt-1 mb-0">
            Vérification Haversine · Périmètre autorisé de 200 m autour du chantier
          </p>
        </div>

        <div className="inline-flex bg-[var(--color-surface-canvas)] neria-border rounded-[8px] p-0.5 gap-0.5">
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`px-3 py-1.5 rounded-[6px] text-[12px] cursor-pointer transition ${
              mode === 'single'
                ? 'bg-[var(--color-surface-card)] text-[var(--color-text-primary)] font-semibold shadow-xs'
                : 'text-[var(--color-text-secondary)]'
            }`}
          >
            Chantier actif
          </button>
          <button
            type="button"
            onClick={() => setMode('multi')}
            className={`px-3 py-1.5 rounded-[6px] text-[12px] cursor-pointer transition ${
              mode === 'multi'
                ? 'bg-[var(--color-surface-card)] text-[var(--color-text-primary)] font-semibold shadow-xs'
                : 'text-[var(--color-text-secondary)]'
            }`}
          >
            Multi-chantiers (3)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 neria-card overflow-hidden relative min-h-[360px] lg:min-h-[460px] flex flex-col">
          {mode === 'single' ? (
            <svg
              className="w-full h-full min-h-[360px] lg:min-h-[460px] block bg-[#F3F4F6]"
              viewBox="0 0 760 480"
              xmlns="http://www.w3.org/2000/svg"
              aria-label="Carte Positron Light Cocody Riviera 4 avec cercle geofence 200m"
            >
              <rect width="760" height="480" fill="#F3F4F6" />
              <path
                d="M 0 385 Q 190 360 360 395 T 760 365 L 760 480 L 0 480 Z"
                fill="#DFE9F2"
              />
              <path d="M 520 40 L 690 55 L 670 155 L 510 130 Z" fill="#EAF2EC" />
              <rect x="48" y="42" width="130" height="82" rx="6" fill="#EAECEF" />
              <rect x="202" y="42" width="145" height="82" rx="6" fill="#EAECEF" />
              <rect x="370" y="42" width="120" height="82" rx="6" fill="#EAECEF" />
              <rect x="48" y="148" width="130" height="104" rx="6" fill="#EAECEF" />
              <rect x="202" y="148" width="145" height="104" rx="6" fill="#EAECEF" />
              <rect x="370" y="148" width="120" height="104" rx="6" fill="#EAECEF" />
              <rect x="515" y="175" width="175" height="90" rx="6" fill="#EAECEF" />
              <rect x="70" y="275" width="180" height="72" rx="6" fill="#EAECEF" />
              <rect x="280" y="275" width="210" height="72" rx="6" fill="#EAECEF" />

              <line x1="0" y1="136" x2="760" y2="136" stroke="#FFFFFF" strokeWidth="6" />
              <line x1="0" y1="264" x2="760" y2="264" stroke="#FFFFFF" strokeWidth="8" />
              <line x1="190" y1="0" x2="190" y2="380" stroke="#FFFFFF" strokeWidth="6" />
              <line x1="358" y1="0" x2="358" y2="392" stroke="#FFFFFF" strokeWidth="7" />
              <line x1="502" y1="0" x2="502" y2="380" stroke="#FFFFFF" strokeWidth="5" />
              <path d="M 0 264 Q 360 260 760 235" fill="none" stroke="#E2E5EA" strokeWidth="1.5" />

              <text x="58" y="254" fontFamily="Inter, sans-serif" fontSize="10.5" fill="#9CA3AF" fontWeight="500" letterSpacing="0.06em">
                BD FRANÇOIS MITTERRAND
              </text>
              <text x="530" y="102" fontFamily="Inter, sans-serif" fontSize="10" fill="#8EA396" fontWeight="500">
                GOLF RIVIERA
              </text>
              <text x="480" y="435" fontFamily="Inter, sans-serif" fontSize="11" fill="#7D97B0" fontWeight="500" letterSpacing="0.12em">
                LAGUNE ÉBRIÉ
              </text>
              <text x="214" y="66" fontFamily="Inter, sans-serif" fontSize="10.5" fill="#9CA3AF" fontWeight="600">
                COCODY · RIVIERA 4
              </text>

              {/* Cercle Geofence 200 m */}
              <circle
                cx="330"
                cy="204"
                r="96"
                fill="rgba(217, 119, 6, 0.05)"
                stroke="#D97706"
                strokeWidth="1.4"
                strokeDasharray="5 5"
              />
              <text x="330" y="99" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize="10" fill="#B45309">
                Périmètre 200 m
              </text>

              {/* Centre chantier */}
              <g>
                <circle cx="330" cy="204" r="10" fill="#18181B" />
                <circle cx="330" cy="204" r="3.5" fill="#FFFFFF" />
              </g>

              {/* Marqueurs photos cliquables */}
              {photos.slice(0, 3).map((p, idx) => {
                const isSelected = idx === selectedPhotoIdx;
                const isVerified = p.geoStatus === 'verified_on_site';
                const strokeColor = isVerified ? '#047857' : '#B91C1C';
                const dotColor = isVerified ? '#10B981' : '#EF4444';
                return (
                  <g
                    key={p.id}
                    onClick={() => setSelectedPhotoIdx(idx)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={p.mapX}
                      cy={p.mapY}
                      r={isSelected ? 14 : 11}
                      fill="#FFFFFF"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 2.5 : 1.6}
                    />
                    <circle cx={p.mapX} cy={p.mapY} r="4.5" fill={dotColor} />
                  </g>
                );
              })}
            </svg>
          ) : (
            <svg
              className="w-full h-full min-h-[360px] lg:min-h-[460px] block bg-[#F3F4F6]"
              viewBox="0 0 760 480"
              xmlns="http://www.w3.org/2000/svg"
              aria-label="Vue Multi-chantiers Grand Abidjan"
            >
              <rect width="760" height="480" fill="#F3F4F6" />
              <path d="M 0 320 Q 210 290 420 340 T 760 330 L 760 480 L 0 480 Z" fill="#DFE9F2" />
              <path d="M 0 210 Q 340 190 760 225" fill="none" stroke="#FFFFFF" strokeWidth="7" />
              <path d="M 240 0 L 280 320" fill="none" stroke="#FFFFFF" strokeWidth="6" />
              <path d="M 520 0 L 500 340" fill="none" stroke="#FFFFFF" strokeWidth="5" />

              <text x="115" y="130" fontFamily="Inter, sans-serif" fontSize="11" fill="#9CA3AF" fontWeight="600">
                ABIDJAN · COCODY
              </text>
              <text x="395" y="150" fontFamily="Inter, sans-serif" fontSize="11" fill="#9CA3AF" fontWeight="600">
                BINGERVILLE
              </text>
              <text x="605" y="295" fontFamily="Inter, sans-serif" fontSize="11" fill="#9CA3AF" fontWeight="600">
                ASSINIE
              </text>

              {MULTI_SITES.map((site, idx) => {
                const isSelected = idx === selectedSiteIdx;
                const fillMain =
                  site.status === 'warning'
                    ? '#18181B'
                    : site.status === 'verified'
                      ? '#047857'
                      : '#6B7280';
                return (
                  <g
                    key={site.id}
                    onClick={() => setSelectedSiteIdx(idx)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={site.mapX}
                      cy={site.mapY}
                      r={isSelected ? 26 : 19}
                      fill="rgba(217, 119, 6, 0.08)"
                      stroke={isSelected ? '#D97706' : fillMain}
                      strokeWidth={isSelected ? 1.8 : 1.2}
                      strokeDasharray={idx === 0 ? '4 4' : undefined}
                    />
                    <circle cx={site.mapX} cy={site.mapY} r="8.5" fill={fillMain} />
                    <circle cx={site.mapX} cy={site.mapY} r="3" fill="#FFFFFF" />
                    <text
                      x={site.mapX}
                      y={site.mapY + 38}
                      textAnchor="middle"
                      fontFamily="Inter, sans-serif"
                      fontSize="11.5"
                      fill="#111827"
                      fontWeight="600"
                    >
                      {site.name.replace('Villa ', '').replace('Résidence ', '')} · {site.progress}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}

          {/* Légende flottante */}
          <div className="absolute bottom-3.5 left-3.5 bg-white/95 neria-border rounded-[10px] px-3 py-1.5 flex items-center gap-3.5 text-[11.5px] text-[var(--color-text-secondary)] backdrop-blur-xs">
            <span className="flex items-center gap-1.5">
              <span className="w-[7px] h-[7px] rounded-full bg-[#10B981]" />
              Vérifiée
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-[7px] h-[7px] rounded-full bg-[#EF4444]" />
              Hors périmètre
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-[7px] h-[7px] rounded-full bg-[#18181B]" />
              Centre chantier
            </span>
          </div>
        </div>

        {/* Panneau détail photo ou chantier */}
        <div className="lg:col-span-4 neria-card p-5 flex flex-col justify-between">
          {mode === 'single' && selectedPhoto ? (
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="text-[14.5px] font-semibold m-0">Preuve sélectionnée</h2>
                <span
                  className={`neria-pill ${
                    selectedPhoto.geoStatus === 'verified_on_site'
                      ? 'neria-pill-verified'
                      : 'neria-pill-danger'
                  }`}
                >
                  {selectedPhoto.badgeText}
                </span>
              </div>

              <div className="w-full h-[140px] rounded-[12px] overflow-hidden neria-border mb-4 bg-[#F3F4F6]">
                <PhotoThumbnail type={selectedPhoto.svgType} />
              </div>

              <div className="text-[14px] font-semibold text-[var(--color-text-primary)]">
                {selectedPhoto.title}
              </div>
              <div className="text-[12px] text-[var(--color-text-secondary)] mt-0.5 mb-4">
                {selectedPhoto.id} · {selectedPhoto.date}
              </div>

              <div className="divide-y divide-[var(--color-border-default)] text-[12.5px]">
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-[var(--color-text-secondary)]">WGS84</span>
                  <span className="font-mono-tabular font-medium">{selectedPhoto.coords}</span>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-[var(--color-text-secondary)]">Distance</span>
                  <span className="tabular-nums font-medium">{selectedPhoto.distance}</span>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-[var(--color-text-secondary)]">SHA-256</span>
                  <span className="font-mono-tabular text-[11px] font-medium">
                    {selectedPhoto.sha256.slice(0, 16)}…
                  </span>
                </div>
              </div>

              <div className="flex gap-2 mt-5">
                <button
                  type="button"
                  onClick={() => onOpenShaModal(selectedPhoto)}
                  className="flex-1 h-[36px] rounded-[9px] neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] text-[12.5px] font-medium cursor-pointer"
                >
                  Inspecteur SHA-256
                </button>
                <button
                  type="button"
                  onClick={() => onOpenThread(selectedPhoto.threadId)}
                  className="flex-1 h-[36px] rounded-[9px] bg-[var(--color-brand-primary)] text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Ouvrir le fil
                </button>
              </div>
            </div>
          ) : selectedSite ? (
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="text-[14.5px] font-semibold m-0">Chantier sélectionné</h2>
                <span
                  className={`neria-pill ${
                    selectedSite.status === 'verified'
                      ? 'neria-pill-verified'
                      : selectedSite.status === 'warning'
                        ? 'neria-pill-warning'
                        : 'neria-pill-neutral'
                  }`}
                >
                  {selectedSite.statusLabel}
                </span>
              </div>

              <div className="text-[16px] font-semibold text-[var(--color-text-primary)]">
                {selectedSite.name}
              </div>
              <div className="text-[12.5px] text-[var(--color-text-secondary)] mt-0.5 mb-5">
                {selectedSite.city}
              </div>

              <div className="divide-y divide-[var(--color-border-default)] text-[12.5px]">
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-[var(--color-text-secondary)]">Avancement pondéré</span>
                  <span className="tabular-nums font-semibold">{selectedSite.progress}</span>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-[var(--color-text-secondary)]">Budget engagé</span>
                  <span className="tabular-nums font-medium">{selectedSite.budget}</span>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-[var(--color-text-secondary)]">Périmètre geofence</span>
                  <span className="font-mono-tabular font-medium">200 m (Haversine)</span>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
