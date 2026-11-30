import { useState } from 'react';
import type { ChatChannel, ChatMessage } from '../data/mockData';

interface ChatViewProps {
  online: boolean;
  channels: ChatChannel[];
  activeChannel: string;
  messagesByChannel: Record<string, ChatMessage[]>;
  onSelectChannel: (channelId: string) => void;
  onSendMessage: (channelId: string, text: string, withGps?: boolean) => void;
}

function renderTextWithMentions(text: string) {
  const parts = text.split(/(@(?:proprietaire|architecte|chef))/g);
  return parts.map((part, idx) =>
    part.startsWith('@') ? (
      <span
        key={idx}
        className="inline-block bg-[var(--color-brand-primary-soft)] text-[var(--color-brand-primary)] px-1.5 py-0.5 rounded-[5px] text-[12.5px] font-medium"
      >
        {part}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function ChatView({
  online,
  channels,
  activeChannel,
  messagesByChannel,
  onSelectChannel,
  onSendMessage,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');

  const currentChannel = channels.find((c) => c.id === activeChannel) ?? channels[0];
  const messages = messagesByChannel[activeChannel] ?? [];

  const handleSend = () => {
    const clean = draft.trim();
    if (!clean) return;
    onSendMessage(activeChannel, clean, false);
    setDraft('');
  };

  const handleShareGps = () => {
    onSendMessage(activeChannel, 'Position terrain partagée depuis Cocody Riviera 4.', true);
  };

  const insertMention = (mention: string) => {
    setDraft((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${mention} `);
  };

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap mb-4">
        <div>
          <h1 className="text-[21px] font-semibold tracking-[-0.02em] m-0">
            Échanges &amp; Fils contextuels
          </h1>
          <p className="text-[13px] text-[var(--color-text-secondary)] mt-1 mb-0">
            WebSocket chiffré · Traçabilité par jalon, incident et preuve photo
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="neria-pill neria-pill-verified">3 membres en ligne</span>
          <span className={`neria-pill ${online ? 'neria-pill-neutral' : 'neria-pill-warning'}`}>
            {online ? 'Relais WhatsApp prêt' : 'Relais WhatsApp/SMS actif'}
          </span>
        </div>
      </div>

      <div className="neria-card overflow-hidden grid grid-cols-1 lg:grid-cols-[240px_1fr] min-h-[560px]">
        {/* Liste des canaux */}
        <div className="neria-border-b lg:border-b-0 lg:neria-border-r p-3 flex lg:flex-col gap-1.5 overflow-x-auto bg-[var(--color-surface-card)]">
          {channels.map((ch) => {
            const active = ch.id === activeChannel;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => onSelectChannel(ch.id)}
                className={`shrink-0 lg:w-full text-left px-3 py-2 rounded-[9px] text-[13px] transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--color-brand-primary-soft)] text-[var(--color-text-primary)] font-semibold'
                    : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {ch.name}
              </button>
            );
          })}
        </div>

        {/* Zone flux de messages */}
        <div className="flex flex-col min-w-0">
          <div className="px-5 py-3.5 neria-border-b flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="text-[14.5px] font-semibold text-[var(--color-text-primary)]">
                {currentChannel?.name ?? '# general'}
              </div>
              <div className="text-[12px] text-[var(--color-text-secondary)]">
                {currentChannel?.sub}
              </div>
            </div>
            <span className="font-mono-tabular text-[11px] text-[var(--color-text-tertiary)]">
              {online ? 'JWT RS256 · WS actif' : 'Mode hors ligne · Brouillons IndexedDB'}
            </span>
          </div>

          <div className="flex-1 p-5 flex flex-col gap-4 overflow-y-auto max-h-[400px]">
            {messages.map((msg) =>
              msg.system ? (
                <div
                  key={msg.id}
                  className="bg-[var(--color-surface-subtle)] border-l-2 border-[var(--color-brand-accent)] px-3.5 py-2.5 rounded-r-[8px] text-[12.5px] text-[var(--color-text-secondary)]"
                >
                  {msg.text}
                </div>
              ) : (
                <div key={msg.id} className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-full bg-[var(--color-brand-primary-soft)] neria-border text-[11px] font-semibold grid place-items-center shrink-0">
                    {msg.initials ?? 'AK'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap mb-0.5">
                      <span className="text-[13.5px] font-semibold text-[var(--color-text-primary)]">
                        {msg.author}
                      </span>
                      <span className="text-[11.5px] text-[var(--color-text-tertiary)]">
                        {msg.role}
                      </span>
                      {msg.pendingOffline && (
                        <span className="neria-pill neria-pill-warning">En attente sync</span>
                      )}
                      <span className="text-[11.5px] text-[var(--color-text-tertiary)] ml-auto tabular-nums">
                        {msg.time}
                      </span>
                    </div>
                    <div className="text-[13.5px] text-[var(--color-text-primary)] leading-[1.55]">
                      {renderTextWithMentions(msg.text)}
                    </div>
                    {msg.gpsCard && (
                      <div className="mt-2 inline-flex items-center gap-2.5 px-3 py-2 rounded-[10px] neria-border bg-[var(--color-surface-subtle)] text-[12px]">
                        <span className="neria-pill neria-pill-verified">GPS vérifié</span>
                        <span className="font-mono-tabular text-[var(--color-text-primary)]">
                          {msg.gpsCard.coords}
                        </span>
                        <span className="text-[var(--color-text-secondary)]">{msg.gpsCard.label}</span>
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
          </div>

          {/* Composer */}
          <div className="neria-border-t p-3.5 sm:px-5 flex flex-col gap-2.5 bg-[var(--color-surface-card)]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {['@proprietaire', '@architecte', '@chef'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => insertMention(m)}
                    className="px-2.5 py-1 rounded-full neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] text-[11.5px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                  >
                    {m}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleShareGps}
                className="px-2.5 py-1 rounded-full neria-border bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-subtle)] text-[11.5px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
              >
                Partager position GPS
              </button>
            </div>

            <div className="flex gap-2">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSend();
                }}
                placeholder={
                  online
                    ? 'Écrire un message dans ce fil…'
                    : 'Hors ligne : votre message sera mis en file + relais WhatsApp…'
                }
                className="flex-1 h-[40px] px-3 rounded-[10px] neria-border bg-[var(--color-surface-card)] text-[13.5px] outline-none focus:border-[var(--color-brand-primary)]"
              />
              <button
                type="button"
                onClick={handleSend}
                className="h-[40px] px-4 rounded-[10px] bg-[var(--color-brand-primary)] hover:bg-[var(--color-brand-primary-hover)] text-white text-[13px] font-medium cursor-pointer"
              >
                Envoyer
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
