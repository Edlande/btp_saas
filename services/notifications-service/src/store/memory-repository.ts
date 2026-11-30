import { v7 as uuidv7 } from 'uuid';
import {
  buildOutboxRecord,
  type EventEnvelope,
  type OutboxRecord,
  type TenantContext,
} from '@neria/btp-shared';
import type {
  NotificationChannel,
  NotificationPreferencesBody,
  NotificationStatus,
} from '../schemas.js';
import {
  computeNextAbidjanHour,
  DEFAULT_DIGEST_HOUR_ABIDJAN,
  DEFAULT_QUIET_END_HOUR,
  DEFAULT_QUIET_START_HOUR,
  isImmediateEvent,
  isQuietHoursAbidjan,
  isUserOfflineBeyondThreshold,
  resolveNextFallbackChannel,
} from '../domain/routing-engine.js';

export interface NotificationPreferenceRecord {
  user_id: string;
  organization_id: string;
  preferred_channel: NotificationChannel;
  digest_enabled: boolean;
  digest_hour_abidjan: number;
  quiet_start_hour: number;
  quiet_end_hour: number;
  chat_offline_escalation: boolean;
  updated_at: string;
}

export interface NotificationLogRecord {
  id: string;
  organization_id: string;
  event_id: string;
  event_type: string;
  recipient_user_id: string;
  channel: NotificationChannel;
  status: NotificationStatus;
  severity: string;
  message_body: string;
  provider_message_id: string | null;
  error_detail: string | null;
  scheduled_for: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface LocalContactRecord {
  user_id: string;
  organization_id: string;
  full_name: string;
  phone_e164: string | null;
  email: string | null;
  last_seen_at: string | null;
}

export interface LocalProjectMemberRecord {
  project_id: string;
  user_id: string;
  organization_id: string;
  project_role: string;
  revoked_at: string | null;
}

export interface DispatchResult {
  createdLogs: NotificationLogRecord[];
  skippedDuplicates: number;
  skippedOnlineRecipients: number;
}

export interface WebhookHandlingResult {
  matched: boolean;
  updatedLogId?: string;
  fallbackLog?: NotificationLogRecord;
}

export class InMemoryNotificationsRepository {
  readonly preferences = new Map<string, NotificationPreferenceRecord>();
  readonly logs = new Map<string, NotificationLogRecord>();
  readonly contacts = new Map<string, LocalContactRecord>();
  readonly localMembers = new Map<string, LocalProjectMemberRecord>();
  readonly outboxEvents: OutboxRecord[] = [];
  readonly processedEvents = new Set<string>();

  /** Index RG-23 : contrainte UNIQUE (event_id, recipient_user_id, channel) */
  private readonly dedupIndex = new Map<string, string>();
  private readonly logIdByProviderMessageId = new Map<string, string>();

  upsertContact(contact: LocalContactRecord): void {
    this.contacts.set(contact.user_id, { ...contact });
  }

  upsertProjectMember(member: LocalProjectMemberRecord): void {
    this.localMembers.set(`${member.project_id}:${member.user_id}`, { ...member });
  }

  getOrCreatePreferences(tenant: TenantContext): NotificationPreferenceRecord {
    const existing = this.preferences.get(tenant.userId);
    if (existing) {
      return existing;
    }

    const created: NotificationPreferenceRecord = {
      user_id: tenant.userId,
      organization_id: tenant.organizationId,
      preferred_channel: 'whatsapp',
      digest_enabled: true,
      digest_hour_abidjan: DEFAULT_DIGEST_HOUR_ABIDJAN,
      quiet_start_hour: DEFAULT_QUIET_START_HOUR,
      quiet_end_hour: DEFAULT_QUIET_END_HOUR,
      chat_offline_escalation: true,
      updated_at: new Date().toISOString(),
    };
    this.preferences.set(tenant.userId, created);
    return created;
  }

  updatePreferences(
    tenant: TenantContext,
    input: NotificationPreferencesBody
  ): NotificationPreferenceRecord {
    const updated: NotificationPreferenceRecord = {
      user_id: tenant.userId,
      organization_id: tenant.organizationId,
      preferred_channel: input.preferred_channel,
      digest_enabled: input.digest_enabled,
      digest_hour_abidjan: input.digest_hour_abidjan,
      quiet_start_hour: input.quiet_start_hour,
      quiet_end_hour: input.quiet_end_hour,
      chat_offline_escalation: input.chat_offline_escalation,
      updated_at: new Date().toISOString(),
    };
    this.preferences.set(tenant.userId, updated);
    return updated;
  }

  listUserNotifications(tenant: TenantContext): NotificationLogRecord[] {
    const result: NotificationLogRecord[] = [];
    for (const log of this.logs.values()) {
      if (log.recipient_user_id !== tenant.userId) continue;
      if (!tenant.isSuperAdmin && log.organization_id !== tenant.organizationId) continue;
      result.push(log);
    }
    return result.sort((a, b) => a.id.localeCompare(b.id));
  }

  /**
   * Moteur de routage complet RG-20 / RG-21 / RG-22 / RG-23 + Escalade Chat > 5 min.
   */
  handleDomainEvent(envelope: EventEnvelope, nowOverride?: Date): DispatchResult {
    const now = nowOverride ?? new Date(envelope.occurred_at);
    const projectId =
      envelope.project_id ??
      (typeof envelope.payload['project_id'] === 'string' ? envelope.payload['project_id'] : null);

    // Synchronisation des copies locales de membres (AUD-01)
    if (envelope.event_type === 'MemberGranted' && projectId) {
      const userId = envelope.payload['user_id'];
      if (typeof userId === 'string') {
        this.upsertProjectMember({
          project_id: projectId,
          user_id: userId,
          organization_id: envelope.organization_id,
          project_role:
            typeof envelope.payload['project_role'] === 'string'
              ? envelope.payload['project_role']
              : 'contractor',
          revoked_at: null,
        });
      }
      this.processedEvents.add(envelope.event_id);
      return { createdLogs: [], skippedDuplicates: 0, skippedOnlineRecipients: 0 };
    }

    if (envelope.event_type === 'MemberRevoked' && projectId) {
      const userId = envelope.payload['user_id'];
      if (typeof userId === 'string') {
        const existing = this.localMembers.get(`${projectId}:${userId}`);
        if (existing) {
          existing.revoked_at = envelope.occurred_at;
        }
      }
      this.processedEvents.add(envelope.event_id);
      return { createdLogs: [], skippedDuplicates: 0, skippedOnlineRecipients: 0 };
    }

    const severity =
      typeof envelope.payload['severity'] === 'string' ? envelope.payload['severity'] : 'normal';

    const recipients = this.resolveRecipients(envelope);
    const createdLogs: NotificationLogRecord[] = [];
    let skippedDuplicates = 0;
    let skippedOnlineRecipients = 0;

    for (const recipientUserId of recipients) {
      const prefs = this.getOrCreatePreferences({
        userId: recipientUserId,
        organizationId: envelope.organization_id,
      });

      // Escalade ChatMessagePosted : uniquement si chat_offline_escalation activé ET hors ligne > 5 min
      if (envelope.event_type === 'ChatMessagePosted') {
        if (!prefs.chat_offline_escalation) {
          continue;
        }
        const contact = this.contacts.get(recipientUserId);
        if (!isUserOfflineBeyondThreshold(contact?.last_seen_at, now)) {
          skippedOnlineRecipients += 1;
          continue;
        }
      }

      const contact = this.contacts.get(recipientUserId) ?? {
        user_id: recipientUserId,
        organization_id: envelope.organization_id,
        full_name: 'Utilisateur Neria',
        phone_e164: '+2250700000000',
        email: null,
        last_seen_at: null,
      };

      const channel = this.pickInitialChannel(prefs.preferred_channel, contact);
      const dedupKey = this.dedupKey(envelope.event_id, recipientUserId, channel);

      // RG-23 : déduplication stricte (event_id, recipient_user_id, channel)
      if (this.dedupIndex.has(dedupKey)) {
        skippedDuplicates += 1;
        continue;
      }

      const immediate = isImmediateEvent(envelope.event_type, severity);
      const isCritical = severity === 'critical';
      const inQuietHours = isQuietHoursAbidjan(now, prefs);

      let status: NotificationStatus;
      let scheduledFor: string | null = null;
      let sentAt: string | null = null;
      let providerMessageId: string | null = null;

      if (!immediate && prefs.digest_enabled) {
        // RG-20 : digest quotidien à 18h Abidjan (ou heure configurée)
        status = 'queued';
        scheduledFor = computeNextAbidjanHour(now, prefs.digest_hour_abidjan).toISOString();
      } else if (inQuietHours && !isCritical) {
        // RG-21 : heures calmes 21h–7h Abidjan -> report à 7h, SAUF incident critique
        status = 'deferred_quiet_hours';
        scheduledFor = computeNextAbidjanHour(now, prefs.quiet_end_hour).toISOString();
      } else {
        // Envoi immédiat (y compris incident critique pendant les heures calmes)
        status = 'sent';
        sentAt = now.toISOString();
        providerMessageId = `${channel}_${uuidv7()}`;
      }

      const log: NotificationLogRecord = {
        id: uuidv7(),
        organization_id: envelope.organization_id,
        event_id: envelope.event_id,
        event_type: envelope.event_type,
        recipient_user_id: recipientUserId,
        channel,
        status,
        severity,
        message_body: this.renderMessageBody(envelope),
        provider_message_id: providerMessageId,
        error_detail: null,
        scheduled_for: scheduledFor,
        sent_at: sentAt,
        created_at: now.toISOString(),
      };

      this.storeLog(log);
      createdLogs.push(log);
    }

    this.processedEvents.add(envelope.event_id);
    return { createdLogs, skippedDuplicates, skippedOnlineRecipients };
  }

  /**
   * RG-22 : Traitement webhook WhatsApp / SMS avec fallback automatique WhatsApp -> SMS -> Email.
   */
  handleProviderWebhook(input: {
    channel: 'whatsapp' | 'sms';
    providerMessageId: string;
    status: 'sent' | 'delivered' | 'read' | 'failed';
    errorDetail?: string | null;
    correlationId: string;
    now?: Date;
  }): WebhookHandlingResult {
    const logId = this.logIdByProviderMessageId.get(input.providerMessageId);
    if (!logId) {
      return { matched: false };
    }

    const original = this.logs.get(logId);
    if (!original || original.channel !== input.channel) {
      return { matched: false };
    }

    const now = input.now ?? new Date();

    if (input.status === 'delivered' || input.status === 'read') {
      original.status = 'delivered';
      return { matched: true, updatedLogId: original.id };
    }

    if (input.status === 'sent') {
      original.status = 'sent';
      return { matched: true, updatedLogId: original.id };
    }

    // status === 'failed' -> RG-22 Fallback automatique
    original.error_detail = input.errorDetail ?? 'Échec de livraison fournisseur';

    const contact = this.contacts.get(original.recipient_user_id) ?? {
      user_id: original.recipient_user_id,
      organization_id: original.organization_id,
      full_name: 'Utilisateur Neria',
      phone_e164: '+2250700000000',
      email: 'fallback@neria.ci',
      last_seen_at: null,
    };

    const nextChannel = resolveNextFallbackChannel(original.channel, contact);
    if (!nextChannel) {
      original.status = 'failed';
      return { matched: true, updatedLogId: original.id };
    }

    const dedupKey = this.dedupKey(original.event_id, original.recipient_user_id, nextChannel);
    if (this.dedupIndex.has(dedupKey)) {
      original.status = 'fallback_triggered';
      return { matched: true, updatedLogId: original.id };
    }

    original.status = 'fallback_triggered';

    const fallbackLog: NotificationLogRecord = {
      id: uuidv7(),
      organization_id: original.organization_id,
      event_id: original.event_id,
      event_type: original.event_type,
      recipient_user_id: original.recipient_user_id,
      channel: nextChannel,
      status: 'sent',
      severity: original.severity,
      message_body: original.message_body,
      provider_message_id: `${nextChannel}_${uuidv7()}`,
      error_detail: null,
      scheduled_for: null,
      sent_at: now.toISOString(),
      created_at: now.toISOString(),
    };

    this.storeLog(fallbackLog);

    this.outboxEvents.push(
      buildOutboxRecord({
        domain: 'notifications',
        eventType: 'NotificationFallbackTriggered',
        producer: 'notifications-service',
        correlationId: input.correlationId,
        organizationId: original.organization_id,
        projectId: null,
        now,
        payload: {
          event_id: original.event_id,
          recipient_user_id: original.recipient_user_id,
          from_channel: original.channel,
          to_channel: nextChannel,
          fallback_log_id: fallbackLog.id,
        },
      })
    );

    return {
      matched: true,
      updatedLogId: original.id,
      fallbackLog,
    };
  }

  private resolveRecipients(envelope: EventEnvelope): string[] {
    // 1. Destinataires explicites dans le payload
    const explicit = envelope.payload['recipient_user_id'];
    if (typeof explicit === 'string' && explicit.length > 0) {
      return [explicit];
    }

    if (envelope.event_type === 'ChatMessagePosted') {
      const mentions = envelope.payload['mentions'];
      const senderId = envelope.payload['sender_user_id'];
      if (Array.isArray(mentions) && mentions.length > 0) {
        return mentions.filter(
          (id): id is string => typeof id === 'string' && id !== senderId
        );
      }
      return [];
    }

    if (envelope.event_type === 'KycDocumentReviewed') {
      const uploaderId = envelope.payload['uploader_user_id'];
      return typeof uploaderId === 'string' ? [uploaderId] : [];
    }

    // 2. Tous les membres actifs du projet
    const projectId = envelope.project_id ?? (envelope.payload['project_id'] as string | undefined);
    if (!projectId) {
      return [];
    }

    const members: string[] = [];
    for (const member of this.localMembers.values()) {
      if (
        member.project_id === projectId &&
        member.organization_id === envelope.organization_id &&
        member.revoked_at === null
      ) {
        members.push(member.user_id);
      }
    }
    return members;
  }

  private pickInitialChannel(
    preferred: NotificationChannel,
    contact: { phone_e164: string | null; email: string | null }
  ): NotificationChannel {
    if ((preferred === 'whatsapp' || preferred === 'sms') && !contact.phone_e164 && contact.email) {
      return 'email';
    }
    if (preferred === 'email' && !contact.email && contact.phone_e164) {
      return 'whatsapp';
    }
    return preferred;
  }

  private renderMessageBody(envelope: EventEnvelope): string {
    switch (envelope.event_type) {
      case 'IncidentReported': {
        const severity = String(envelope.payload['severity'] ?? 'important');
        const body = String(envelope.payload['body'] ?? 'Incident chantier déclaré');
        return `[NERIA · Incident ${severity}] ${body}`;
      }
      case 'MilestoneCompleted':
        return `[NERIA] Jalon terminé : ${String(envelope.payload['title'] ?? 'Jalon')} — validation attendue.`;
      case 'ReportShared':
        return `[NERIA] Rapport mensuel disponible : ${String(envelope.payload['share_url'] ?? '')}`;
      case 'ChatMessagePosted':
        return `[NERIA · Chat] Nouvelle mention : ${String(envelope.payload['body_excerpt'] ?? 'Nouveau message')}`;
      case 'MemberInvited':
        return `[NERIA] Vous avez été invité à rejoindre un chantier.`;
      case 'KycDocumentReviewed':
        return `[NERIA · KYC] Statut de votre document : ${String(envelope.payload['decision'] ?? '')}`;
      default:
        return `[NERIA] Mise à jour chantier (${envelope.event_type}).`;
    }
  }

  private storeLog(log: NotificationLogRecord): void {
    this.logs.set(log.id, log);
    this.dedupIndex.set(this.dedupKey(log.event_id, log.recipient_user_id, log.channel), log.id);
    if (log.provider_message_id) {
      this.logIdByProviderMessageId.set(log.provider_message_id, log.id);
    }
  }

  private dedupKey(eventId: string, recipientUserId: string, channel: NotificationChannel): string {
    return `${eventId}:${recipientUserId}:${channel}`;
  }
}
