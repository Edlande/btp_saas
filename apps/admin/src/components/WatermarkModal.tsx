import { useEffect, useState } from 'react';
import type { KycDocumentItem, KycStatus } from '../data/adminData';

interface WatermarkModalProps {
  doc: KycDocumentItem | null;
  onClose: () => void;
  onDecide: (id: string, decision: Exclude<KycStatus, 'pending'>) => void;
}

export function WatermarkModal({ doc, onClose, onDecide }: WatermarkModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(300);

  useEffect(() => {
    if (!doc) return;
    setSecondsLeft(300);
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [doc]);

  useEffect(() => {
    if (!doc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [doc, onClose]);

  if (!doc) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const nowUtc = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const watermarkText = `CONFIDENTIEL NERIA · URL 5 min · ${nowUtc}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#121210]/40 grid place-items-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="docModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[620px] bg-[var(--color-surface)] border border-[var(--color-hairline)] rounded-[6px] overflow-hidden shadow-[0_16px_40px_rgba(18,18,16,0.14)]">
        {/* Header */}
        <div className="h-[52px] px-5 border-b border-[var(--color-hairline)] flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2
              id="docModalTitle"
              className="text-[14px] font-semibold text-[var(--color-ink)] m-0 truncate"
            >
              Inspection document
            </h2>
            <span className="font-mono-tabular text-[11.5px] text-[var(--color-taupe)] shrink-0">
              {doc.id}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-7 h-7 grid place-items-center rounded-[5px] text-[var(--color-taupe)] hover:text-[var(--color-ink)] hover:bg-[var(--color-hover)] transition-colors cursor-pointer"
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
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        {/* Barre méta */}
        <div className="px-5 py-2.5 border-b border-[var(--color-hairline)] bg-[var(--color-sidebar)] flex items-center justify-between gap-3 flex-wrap text-[12px]">
          <div className="flex items-center gap-3 text-[var(--color-taupe)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--color-ink)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-dot-ok)]" />
              ClamAV sain
            </span>
            <span className="text-[var(--color-hairline-strong)]">·</span>
            <span className="font-mono-tabular">AES-256</span>
          </div>
          <div className="font-mono-tabular text-[11.5px] text-[var(--color-taupe)]">
            CONFIDENTIEL NERIA · URL 5 min ·{' '}
            <span className="text-[var(--color-ink)] font-medium">
              {mins}:{secs}
            </span>
          </div>
        </div>

        {/* Corps document filigrané */}
        <div className="p-5">
          <div className="relative bg-[var(--color-hover)] border border-[var(--color-hairline)] rounded-[4px] p-6 min-h-[250px] overflow-hidden select-none">
            <div
              className="absolute -inset-10 grid grid-cols-2 gap-10 content-center justify-items-center -rotate-24 pointer-events-none opacity-[0.09] font-mono-tabular text-[11.5px] font-medium text-[var(--color-ink)] tracking-[0.08em] text-center"
              aria-hidden="true"
            >
              {Array.from({ length: 6 }).map((_, i) => (
                <span key={i}>{watermarkText}</span>
              ))}
            </div>

            <div className="relative z-10">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--color-hairline)]">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.06em] text-[var(--color-taupe)]">
                    Pièce justificative
                  </div>
                  <div className="text-[15px] font-semibold text-[var(--color-ink)] mt-1">
                    {doc.docType}
                  </div>
                </div>
                <span className="font-mono-tabular text-[11.5px] text-[var(--color-taupe)] shrink-0">
                  {doc.submittedAt}
                </span>
              </div>

              <div className="py-5 space-y-2.5">
                <div className="h-[7px] bg-[var(--color-hairline)] rounded-[2px] w-[86%]" />
                <div className="h-[7px] bg-[var(--color-hairline)] rounded-[2px] w-[72%]" />
                <div className="h-[7px] bg-[var(--color-hairline)] rounded-[2px] w-[90%]" />
                <div className="h-[7px] bg-[var(--color-hairline)] rounded-[2px] w-[58%]" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[var(--color-hairline)] text-[12px]">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.05em] text-[var(--color-taupe)]">
                    Déposant
                  </div>
                  <div className="text-[var(--color-ink)] font-medium mt-0.5">{doc.owner}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-[0.05em] text-[var(--color-taupe)]">
                    Chantier
                  </div>
                  <div className="text-[var(--color-ink)] font-medium mt-0.5">{doc.project}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-[0.05em] text-[var(--color-taupe)]">
                    SHA-256
                  </div>
                  <div className="font-mono-tabular text-[11.5px] text-[var(--color-ink)] mt-0.5">
                    {doc.hash}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-[var(--color-hairline)] bg-[var(--color-surface)] flex items-center justify-between gap-3 flex-wrap">
          <span className="font-mono-tabular text-[11px] text-[var(--color-taupe)]">
            audit: document_access_audit
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDecide(doc.id, 'complement')}
              className="h-[34px] px-3.5 rounded-[5px] border border-[var(--color-hairline)] bg-[var(--color-surface)] hover:bg-[var(--color-hover)] text-[var(--color-ink)] text-[12.5px] font-medium transition-colors cursor-pointer"
            >
              Demander complément
            </button>
            <button
              type="button"
              onClick={() => onDecide(doc.id, 'approved')}
              className="h-[34px] px-3.5 rounded-[5px] bg-[var(--color-ink)] hover:bg-[var(--color-ink-hover)] text-white text-[12.5px] font-medium transition-colors cursor-pointer"
            >
              Valider
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
