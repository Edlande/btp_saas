import { v7 as uuidv7 } from 'uuid';
import {
  assertTenantAccess,
  buildOutboxRecord,
  type EventEnvelope,
  type GpsCoordinates,
  type OutboxRecord,
  type TenantContext,
} from '@neria/btp-shared';
import type { ChatChannelType, ChatMessageType } from '../schemas.js';
import { WebSocketHub, type RevocationResult } from '../realtime/ws-hub.js';

export interface ChatChannelRecord {
  id: string;
  organization_id: string;
  project_id: string;
  channel_type: ChatChannelType;
  context_id: string | null;
  title: string;
  is_archived: boolean;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageRecord {
  id: string;
  organization_id: string;
  project_id: string;
  channel_id: string;
  sender_user_id: string;
  client_message_id: string;
  message_type: ChatMessageType;
  body: string | null;
  media_id: string | null;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy_m: number | null;
  reply_to_message_id: string | null;
  mentions: string[];
  created_at: string;
  edited_at: string | null;
}

export interface ChatReadCursorRecord {
  channel_id: string;
  user_id: string;
  organization_id: string;
  last_read_message_id: string;
  last_read_at: string;
}

export interface LocalProjectMemberRecord {
  project_id: string;
  user_id: string;
  organization_id: string;
  full_name: string;
  project_role: string;
  revoked_at: string | null;
}

export interface IdempotencyRecord {
  key: string;
  request_hash: string;
  response_code: number;
  response_body: unknown;
  expires_at: Date;
}

export interface DomainEventHandlingResult {
  processed: boolean;
  duplicate: boolean;
  createdChannelId?: string;
  createdMessageId?: string;
  revocation?: RevocationResult;
}

export class ChatAccessError extends Error {
  constructor(
    public readonly statusCode: 403 | 404 | 409,
    message: string
  ) {
    super(message);
    this.name = 'ChatAccessError';
  }
}

export class InMemoryChatRepository {
  readonly channels = new Map<string, ChatChannelRecord>();
  readonly messages = new Map<string, ChatMessageRecord>();
  readonly readCursors = new Map<string, ChatReadCursorRecord>();
  readonly localMembers = new Map<string, LocalProjectMemberRecord>();
  readonly outboxEvents: OutboxRecord[] = [];
  readonly processedEvents = new Set<string>();
  readonly idempotencyKeys = new Map<string, IdempotencyRecord>();

  private readonly messageIdByClientKey = new Map<string, string>();
  private readonly channelIdByContextKey = new Map<string, string>();

  constructor(public readonly wsHub: WebSocketHub = new WebSocketHub()) {}

  upsertLocalMember(input: {
    projectId: string;
    userId: string;
    organizationId: string;
    fullName: string;
    projectRole: string;
    revokedAt?: string | null;
  }): LocalProjectMemberRecord {
    const key = this.memberKey(input.projectId, input.userId);
    const record: LocalProjectMemberRecord = {
      project_id: input.projectId,
      user_id: input.userId,
      organization_id: input.organizationId,
      full_name: input.fullName,
      project_role: input.projectRole,
      revoked_at: input.revokedAt ?? null,
    };
    this.localMembers.set(key, record);
    return record;
  }

  assertActiveProjectMember(tenant: TenantContext, projectId: string): LocalProjectMemberRecord | null {
    if (tenant.isSuperAdmin) {
      return null;
    }

    const member = this.localMembers.get(this.memberKey(projectId, tenant.userId));
    if (!member) {
      // Vérifie si le projet appartient à une autre organisation
      const otherOrgChannel = [...this.channels.values()].find((c) => c.project_id === projectId);
      if (otherOrgChannel && otherOrgChannel.organization_id !== tenant.organizationId) {
        assertTenantAccess(tenant, otherOrgChannel.organization_id);
      }
      throw new ChatAccessError(403, 'Vous ne faites pas partie des membres actifs de ce projet.');
    }

    assertTenantAccess(tenant, member.organization_id);

    if (member.revoked_at !== null) {
      throw new ChatAccessError(403, 'Votre accès à ce projet a été révoqué.');
    }

    return member;
  }

  listProjectChannels(tenant: TenantContext, projectId: string): ChatChannelRecord[] {
    this.assertActiveProjectMember(tenant, projectId);

    const results: ChatChannelRecord[] = [];
    for (const channel of this.channels.values()) {
      if (channel.project_id !== projectId) {
        continue;
      }
      if (!tenant.isSuperAdmin && channel.organization_id !== tenant.organizationId) {
        continue;
      }
      results.push(channel);
    }

    return results.sort((a, b) => {
      if (a.channel_type === 'project_general' && b.channel_type !== 'project_general') return -1;
      if (b.channel_type === 'project_general' && a.channel_type !== 'project_general') return 1;
      return a.created_at.localeCompare(b.created_at);
    });
  }

  createChannel(
    tenant: TenantContext,
    input: {
      projectId: string;
      channelType: ChatChannelType;
      contextId?: string | null;
      title: string;
      now?: Date;
    }
  ): { channel: ChatChannelRecord; created: boolean } {
    this.assertActiveProjectMember(tenant, input.projectId);
    return this.createChannelInternal({
      organizationId: tenant.organizationId,
      projectId: input.projectId,
      channelType: input.channelType,
      contextId: input.contextId ?? null,
      title: input.title,
      now: input.now,
    });
  }

  getChannelForTenant(tenant: TenantContext, channelId: string): ChatChannelRecord {
    const channel = this.channels.get(channelId);
    if (!channel) {
      throw new ChatAccessError(404, 'Canal de discussion introuvable.');
    }

    assertTenantAccess(tenant, channel.organization_id);
    this.assertActiveProjectMember(tenant, channel.project_id);
    return channel;
  }

  listChannelMessages(tenant: TenantContext, channelId: string): ChatMessageRecord[] {
    this.getChannelForTenant(tenant, channelId);

    const result: ChatMessageRecord[] = [];
    for (const msg of this.messages.values()) {
      if (msg.channel_id === channelId) {
        result.push(msg);
      }
    }

    return result.sort((a, b) => a.id.localeCompare(b.id));
  }

  postMessage(
    tenant: TenantContext,
    input: {
      channelId: string;
      clientMessageId: string;
      messageType: 'text' | 'media' | 'location';
      body?: string | null;
      mediaId?: string | null;
      gps?: GpsCoordinates | null;
      replyToMessageId?: string | null;
      mentions?: string[];
      correlationId: string;
      now?: Date;
    }
  ): { message: ChatMessageRecord; duplicate: boolean } {
    const channel = this.getChannelForTenant(tenant, input.channelId);
    const dedupKey = this.clientMessageKey(channel.project_id, input.clientMessageId);
    const existingId = this.messageIdByClientKey.get(dedupKey);
    if (existingId) {
      const existing = this.messages.get(existingId);
      if (existing) {
        return { message: existing, duplicate: true };
      }
    }

    const now = input.now ?? new Date();
    const message: ChatMessageRecord = {
      id: uuidv7(),
      organization_id: channel.organization_id,
      project_id: channel.project_id,
      channel_id: channel.id,
      sender_user_id: tenant.userId,
      client_message_id: input.clientMessageId,
      message_type: input.messageType,
      body: input.body ?? null,
      media_id: input.mediaId ?? null,
      latitude: input.gps?.latitude ?? null,
      longitude: input.gps?.longitude ?? null,
      gps_accuracy_m: input.gps?.accuracy_m ?? null,
      reply_to_message_id: input.replyToMessageId ?? null,
      mentions: [...new Set(input.mentions ?? [])],
      created_at: now.toISOString(),
      edited_at: null,
    };

    this.messages.set(message.id, message);
    this.messageIdByClientKey.set(dedupKey, message.id);
    channel.last_message_at = message.created_at;
    channel.updated_at = message.created_at;

    // Diffusion temps réel WebSocket
    this.wsHub.broadcastToProject(channel.project_id, {
      type: 'chat.message.created',
      project_id: channel.project_id,
      channel_id: channel.id,
      occurred_at: message.created_at,
      payload: {
        message,
      },
    });

    // Outbox ChatMessagePosted (pour escalade WhatsApp/SMS si destinataire hors ligne > 5 min)
    const outbox = buildOutboxRecord({
      domain: 'chat',
      eventType: 'ChatMessagePosted',
      producer: 'chat-service',
      correlationId: input.correlationId,
      organizationId: channel.organization_id,
      projectId: channel.project_id,
      now,
      payload: {
        message_id: message.id,
        channel_id: channel.id,
        channel_type: channel.channel_type,
        sender_user_id: message.sender_user_id,
        message_type: message.message_type,
        body_excerpt: message.body ? message.body.slice(0, 160) : null,
        mentions: message.mentions,
        has_media: Boolean(message.media_id),
        has_gps: message.latitude !== null && message.longitude !== null,
      },
    });
    this.outboxEvents.push(outbox);

    return { message, duplicate: false };
  }

  syncMessagesBatch(
    tenant: TenantContext,
    input: {
      channelId: string;
      messages: Array<{
        client_message_id: string;
        message_type: 'text' | 'media' | 'location';
        body?: string | null;
        media_id?: string | null;
        gps?: GpsCoordinates | null;
        reply_to_message_id?: string | null;
        mentions?: string[];
      }>;
      correlationId: string;
      now?: Date;
    }
  ): {
    synced_count: number;
    duplicate_count: number;
    messages: ChatMessageRecord[];
  } {
    this.getChannelForTenant(tenant, input.channelId);

    let syncedCount = 0;
    let duplicateCount = 0;
    const resultMessages: ChatMessageRecord[] = [];

    for (const item of input.messages) {
      const { message, duplicate } = this.postMessage(tenant, {
        channelId: input.channelId,
        clientMessageId: item.client_message_id,
        messageType: item.message_type,
        body: item.body,
        mediaId: item.media_id,
        gps: item.gps,
        replyToMessageId: item.reply_to_message_id,
        mentions: item.mentions,
        correlationId: input.correlationId,
        now: input.now,
      });

      if (duplicate) {
        duplicateCount += 1;
      } else {
        syncedCount += 1;
      }
      resultMessages.push(message);
    }

    return {
      synced_count: syncedCount,
      duplicate_count: duplicateCount,
      messages: resultMessages,
    };
  }

  markChannelRead(
    tenant: TenantContext,
    input: {
      channelId: string;
      lastReadMessageId: string;
      now?: Date;
    }
  ): ChatReadCursorRecord {
    const channel = this.getChannelForTenant(tenant, input.channelId);
    const now = (input.now ?? new Date()).toISOString();
    const record: ChatReadCursorRecord = {
      channel_id: channel.id,
      user_id: tenant.userId,
      organization_id: channel.organization_id,
      last_read_message_id: input.lastReadMessageId,
      last_read_at: now,
    };

    this.readCursors.set(`${channel.id}:${tenant.userId}`, record);

    this.wsHub.broadcastToProject(channel.project_id, {
      type: 'chat.read.updated',
      project_id: channel.project_id,
      channel_id: channel.id,
      occurred_at: now,
      payload: {
        user_id: tenant.userId,
        last_read_message_id: input.lastReadMessageId,
      },
    });

    return record;
  }

  /**
   * Consommateur idempotent d'événements de domaine RabbitMQ (`btp.events`).
   * - `ProjectCreated` -> crée automatiquement `#general`
   * - `MilestoneContested` -> ouvre automatiquement un fil `milestone_thread` + message système
   * - `IncidentReported` -> ouvre automatiquement un fil `incident_thread` + message système
   * - `MilestoneCompleted` / `MilestoneValidated` / `ReportShared` -> message système dans `#general`
   * - `MemberRevoked` -> marque `revoked_at` et déconnecte immédiatement (< 10 s) toute session WS active
   */
  handleDomainEvent(envelope: EventEnvelope): DomainEventHandlingResult {
    if (this.processedEvents.has(envelope.event_id)) {
      return { processed: false, duplicate: true };
    }

    this.processedEvents.add(envelope.event_id);
    const now = new Date(envelope.occurred_at);
    const projectId = envelope.project_id ?? (envelope.payload['project_id'] as string | undefined);

    if (!projectId) {
      return { processed: true, duplicate: false };
    }

    switch (envelope.event_type) {
      case 'ProjectCreated': {
        const ownerUserId = envelope.payload['owner_user_id'];
        if (typeof ownerUserId === 'string' && ownerUserId.length > 0) {
          this.upsertLocalMember({
            projectId,
            userId: ownerUserId,
            organizationId: envelope.organization_id,
            fullName:
              typeof envelope.payload['owner_full_name'] === 'string'
                ? envelope.payload['owner_full_name']
                : 'Propriétaire',
            projectRole: 'owner',
          });
        }

        const { channel } = this.createChannelInternal({
          organizationId: envelope.organization_id,
          projectId,
          channelType: 'project_general',
          contextId: null,
          title: '#general',
          now,
        });

        const projectName =
          typeof envelope.payload['name'] === 'string' ? envelope.payload['name'] : 'Chantier';
        const sysMsg = this.createSystemMessage({
          channel,
          body: `Canal #general créé automatiquement pour le projet « ${projectName} ».`,
          now,
        });

        return {
          processed: true,
          duplicate: false,
          createdChannelId: channel.id,
          createdMessageId: sysMsg.id,
        };
      }

      case 'MemberGranted':
      case 'MemberAdded':
      case 'MemberInvited': {
        const userId = envelope.payload['user_id'];
        if (typeof userId === 'string' && userId.length > 0) {
          this.upsertLocalMember({
            projectId,
            userId,
            organizationId: envelope.organization_id,
            fullName:
              typeof envelope.payload['full_name'] === 'string'
                ? envelope.payload['full_name']
                : 'Participant',
            projectRole:
              typeof envelope.payload['project_role'] === 'string'
                ? envelope.payload['project_role']
                : 'contractor',
            revokedAt: null,
          });
        }
        return { processed: true, duplicate: false };
      }

      case 'MemberRevoked': {
        const userId = envelope.payload['user_id'];
        if (typeof userId !== 'string' || userId.length === 0) {
          return { processed: true, duplicate: false };
        }

        const existing = this.localMembers.get(this.memberKey(projectId, userId));
        if (existing) {
          existing.revoked_at = envelope.occurred_at;
        } else {
          this.upsertLocalMember({
            projectId,
            userId,
            organizationId: envelope.organization_id,
            fullName: 'Membre révoqué',
            projectRole: 'contractor',
            revokedAt: envelope.occurred_at,
          });
        }

        const revocation = this.wsHub.forceDisconnectMember(
          projectId,
          userId,
          'Accès révoqué par le propriétaire (MemberRevoked)'
        );

        return {
          processed: true,
          duplicate: false,
          revocation,
        };
      }

      case 'MilestoneContested': {
        const milestoneId =
          typeof envelope.payload['milestone_id'] === 'string'
            ? envelope.payload['milestone_id']
            : uuidv7();
        const milestoneTitle =
          typeof envelope.payload['milestone_title'] === 'string'
            ? envelope.payload['milestone_title']
            : 'Jalon contesté';
        const reason =
          typeof envelope.payload['comment'] === 'string'
            ? envelope.payload['comment']
            : 'Contestation enregistrée';

        const { channel } = this.createChannelInternal({
          organizationId: envelope.organization_id,
          projectId,
          channelType: 'milestone_thread',
          contextId: milestoneId,
          title: `Contestation · ${milestoneTitle}`,
          now,
        });

        const sysMsg = this.createSystemMessage({
          channel,
          body: `Fil ouvert suite à la contestation du jalon « ${milestoneTitle} » : ${reason}`,
          now,
        });

        return {
          processed: true,
          duplicate: false,
          createdChannelId: channel.id,
          createdMessageId: sysMsg.id,
        };
      }

      case 'IncidentReported': {
        const entryId =
          typeof envelope.payload['entry_id'] === 'string'
            ? envelope.payload['entry_id']
            : uuidv7();
        const severity =
          typeof envelope.payload['severity'] === 'string'
            ? envelope.payload['severity']
            : 'important';
        const summary =
          typeof envelope.payload['body'] === 'string'
            ? envelope.payload['body'].slice(0, 140)
            : 'Incident chantier déclaré';

        const { channel } = this.createChannelInternal({
          organizationId: envelope.organization_id,
          projectId,
          channelType: 'incident_thread',
          contextId: entryId,
          title: `Incident (${severity}) · ${summary.slice(0, 60)}`,
          now,
        });

        const sysMsg = this.createSystemMessage({
          channel,
          body: `Fil incident (${severity}) ouvert automatiquement : ${summary}`,
          now,
        });

        return {
          processed: true,
          duplicate: false,
          createdChannelId: channel.id,
          createdMessageId: sysMsg.id,
        };
      }

      case 'MilestoneCompleted':
      case 'MilestoneValidated':
      case 'ReportShared': {
        const generalId = this.channelIdByContextKey.get(
          this.contextKey(projectId, 'project_general', null)
        );
        const general = generalId ? this.channels.get(generalId) : undefined;
        if (!general) {
          return { processed: true, duplicate: false };
        }
        const label =
          envelope.event_type === 'MilestoneCompleted'
            ? 'Jalon terminé'
            : envelope.event_type === 'MilestoneValidated'
              ? 'Jalon validé'
              : 'Rapport mensuel partagé';
        const sysMsg = this.createSystemMessage({
          channel: general,
          body: `[Système] ${label}`,
          now,
        });
        return {
          processed: true,
          duplicate: false,
          createdMessageId: sysMsg.id,
        };
      }

      default:
        return { processed: true, duplicate: false };
    }
  }

  private createChannelInternal(input: {
    organizationId: string;
    projectId: string;
    channelType: ChatChannelType;
    contextId: string | null;
    title: string;
    now?: Date;
  }): { channel: ChatChannelRecord; created: boolean } {
    const key = this.contextKey(input.projectId, input.channelType, input.contextId);
    const existingId = this.channelIdByContextKey.get(key);
    if (existingId) {
      const existing = this.channels.get(existingId);
      if (existing) {
        return { channel: existing, created: false };
      }
    }

    const nowIso = (input.now ?? new Date()).toISOString();
    const channel: ChatChannelRecord = {
      id: uuidv7(),
      organization_id: input.organizationId,
      project_id: input.projectId,
      channel_type: input.channelType,
      context_id: input.contextId,
      title: input.title,
      is_archived: false,
      last_message_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    this.channels.set(channel.id, channel);
    this.channelIdByContextKey.set(key, channel.id);

    this.wsHub.broadcastToProject(channel.project_id, {
      type: 'chat.channel.created',
      project_id: channel.project_id,
      channel_id: channel.id,
      occurred_at: nowIso,
      payload: { channel },
    });

    return { channel, created: true };
  }

  private createSystemMessage(input: {
    channel: ChatChannelRecord;
    body: string;
    now: Date;
  }): ChatMessageRecord {
    const nowIso = input.now.toISOString();
    const message: ChatMessageRecord = {
      id: uuidv7(),
      organization_id: input.channel.organization_id,
      project_id: input.channel.project_id,
      channel_id: input.channel.id,
      sender_user_id: '00000000-0000-7000-8000-000000000000',
      client_message_id: uuidv7(),
      message_type: 'system_event',
      body: input.body,
      media_id: null,
      latitude: null,
      longitude: null,
      gps_accuracy_m: null,
      reply_to_message_id: null,
      mentions: [],
      created_at: nowIso,
      edited_at: null,
    };

    this.messages.set(message.id, message);
    input.channel.last_message_at = nowIso;
    input.channel.updated_at = nowIso;

    this.wsHub.broadcastToProject(input.channel.project_id, {
      type: 'chat.message.created',
      project_id: input.channel.project_id,
      channel_id: input.channel.id,
      occurred_at: nowIso,
      payload: { message },
    });

    return message;
  }

  private memberKey(projectId: string, userId: string): string {
    return `${projectId}:${userId}`;
  }

  private clientMessageKey(projectId: string, clientMessageId: string): string {
    return `${projectId}:${clientMessageId}`;
  }

  private contextKey(projectId: string, type: ChatChannelType, contextId: string | null): string {
    return `${projectId}:${type}:${contextId ?? 'root'}`;
  }
}
