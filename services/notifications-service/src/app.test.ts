import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { v7 as uuidv7 } from 'uuid';
import { createEventEnvelope } from '@neria/btp-shared';
import { buildNotificationsApp } from './app.js';
import type { AuthContext } from './auth.js';

function createMockVerifier(users: Record<string, AuthContext>) {
  return async (token: string): Promise<AuthContext> => {
    const found = users[token];
    if (!found) throw new Error('Token inconnu');
    return found;
  };
}

describe('notifications-service', () => {
  it('applique RG-21 : diffère les notifications en heures calmes (21h–7h Abidjan) SAUF incident critique', async () => {
    const orgId = uuidv7();
    const projectId = uuidv7();
    const ownerId = uuidv7();

    const { app, repository } = await buildNotificationsApp({
      jwtVerifier: createMockVerifier({
        owner: { userId: ownerId, organizationId: orgId, globalRole: 'owner', isSuperAdmin: false },
      }),
    });

    repository.upsertContact({
      user_id: ownerId,
      organization_id: orgId,
      full_name: 'Awa Koné',
      phone_e164: '+2250701020304',
      email: 'awa@neria.ci',
      last_seen_at: null,
    });
    repository.upsertProjectMember({
      project_id: projectId,
      user_id: ownerId,
      organization_id: orgId,
      project_role: 'owner',
      revoked_at: null,
    });

    // 22h30 Abidjan (UTC+0) -> dans les heures calmes 21h–7h
    const quietNight = new Date('2026-11-28T22:30:00.000Z');

    // 1. Jalon terminé (non critique) pendant les heures calmes -> deferred_quiet_hours reporté à 07h00
    const deferred = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'MilestoneCompleted',
        producer: 'projects-service',
        correlationId: uuidv7(),
        organizationId: orgId,
        projectId,
        occurredAt: quietNight,
        payload: { title: 'Élévation murs', severity: 'normal' },
      }),
      quietNight
    );
    assert.equal(deferred.createdLogs.length, 1);
    assert.equal(deferred.createdLogs[0]?.status, 'deferred_quiet_hours');
    assert.equal(deferred.createdLogs[0]?.scheduled_for, '2026-11-29T07:00:00.000Z');

    // 2. Incident critique pendant les heures calmes -> envoi immédiat (exception RG-21)
    const critical = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'IncidentReported',
        producer: 'journal-service',
        correlationId: uuidv7(),
        organizationId: orgId,
        projectId,
        occurredAt: quietNight,
        payload: { severity: 'critical', body: 'Effondrement échafaudage secteur B' },
      }),
      quietNight
    );
    assert.equal(critical.createdLogs.length, 1);
    assert.equal(critical.createdLogs[0]?.status, 'sent');
    assert.equal(critical.createdLogs[0]?.channel, 'whatsapp');

    await app.close();
  });

  it('applique RG-22 : fallback automatique WhatsApp -> SMS -> Email sur webhooks failed', async () => {
    const orgId = uuidv7();
    const projectId = uuidv7();
    const ownerId = uuidv7();

    const { app, repository } = await buildNotificationsApp({
      jwtVerifier: createMockVerifier({
        owner: { userId: ownerId, organizationId: orgId, globalRole: 'owner', isSuperAdmin: false },
      }),
    });

    repository.upsertContact({
      user_id: ownerId,
      organization_id: orgId,
      full_name: 'Kouassi Konan',
      phone_e164: '+2250709080706',
      email: 'kouassi@neria.ci',
      last_seen_at: null,
    });
    repository.upsertProjectMember({
      project_id: projectId,
      user_id: ownerId,
      organization_id: orgId,
      project_role: 'owner',
      revoked_at: null,
    });

    const daytime = new Date('2026-11-28T14:00:00.000Z');
    const dispatched = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'ReportShared',
        producer: 'documents-service',
        correlationId: uuidv7(),
        organizationId: orgId,
        projectId,
        occurredAt: daytime,
        payload: { share_url: 'https://app.neria.ci/reports/shared/123' },
      }),
      daytime
    );
    const waLog = dispatched.createdLogs[0]!;
    assert.equal(waLog.channel, 'whatsapp');
    assert.ok(waLog.provider_message_id);

    // Webhook WhatsApp failed -> bascule automatique vers SMS
    const waWebhook = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/whatsapp',
      payload: {
        provider_message_id: waLog.provider_message_id,
        status: 'failed',
        error_detail: 'Numéro non enregistré sur WhatsApp',
      },
    });
    assert.equal(waWebhook.statusCode, 200);
    assert.equal(waWebhook.json().fallback_channel, 'sms');

    const smsLogId = waWebhook.json().fallback_log_id as string;
    const smsLog = repository.logs.get(smsLogId)!;
    assert.equal(smsLog.channel, 'sms');
    assert.ok(smsLog.provider_message_id);

    // Webhook SMS failed -> bascule automatique vers Email
    const smsWebhook = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/sms',
      payload: {
        provider_message_id: smsLog.provider_message_id,
        status: 'failed',
        error_detail: 'Opérateur indisponible',
      },
    });
    assert.equal(smsWebhook.statusCode, 200);
    assert.equal(smsWebhook.json().fallback_channel, 'email');

    await app.close();
  });

  it('garantit RG-23 (zéro doublon par event_id, recipient_user_id, channel) et escalade ChatMessagePosted si hors ligne > 5 min', async () => {
    const orgId = uuidv7();
    const projectId = uuidv7();
    const senderId = uuidv7();
    const offlineUserId = uuidv7();
    const onlineUserId = uuidv7();

    const { app, repository } = await buildNotificationsApp({
      jwtVerifier: createMockVerifier({
        offlineUser: {
          userId: offlineUserId,
          organizationId: orgId,
          globalRole: 'owner',
          isSuperAdmin: false,
        },
      }),
    });

    const eventTime = new Date('2026-11-28T15:00:00.000Z');
    repository.upsertContact({
      user_id: offlineUserId,
      organization_id: orgId,
      full_name: 'Propriétaire Diaspora',
      phone_e164: '+33601020304',
      email: 'diaspora@neria.ci',
      last_seen_at: new Date(eventTime.getTime() - 10 * 60 * 1000).toISOString(), // hors ligne depuis 10 min (> 5 min)
    });
    repository.upsertContact({
      user_id: onlineUserId,
      organization_id: orgId,
      full_name: 'Architecte Connecté',
      phone_e164: '+2250700112233',
      email: 'archi@neria.ci',
      last_seen_at: new Date(eventTime.getTime() - 2 * 60 * 1000).toISOString(), // actif il y a 2 min (<= 5 min)
    });

    const chatEnvelope = createEventEnvelope({
      eventType: 'ChatMessagePosted',
      producer: 'chat-service',
      correlationId: uuidv7(),
      organizationId: orgId,
      projectId,
      occurredAt: eventTime,
      payload: {
        sender_user_id: senderId,
        body_excerpt: 'Besoin de validation pour la commande de ciment',
        mentions: [offlineUserId, onlineUserId],
      },
    });

    // Premier passage : seul l'utilisateur hors ligne > 5 min reçoit une notification
    const first = repository.handleDomainEvent(chatEnvelope, eventTime);
    assert.equal(first.createdLogs.length, 1);
    assert.equal(first.createdLogs[0]?.recipient_user_id, offlineUserId);
    assert.equal(first.skippedOnlineRecipients, 1);

    // Rejeu strict du même event_id -> zéro doublon (RG-23)
    const second = repository.handleDomainEvent(chatEnvelope, eventTime);
    assert.equal(second.createdLogs.length, 0);
    assert.equal(second.skippedDuplicates, 1);

    // Vérification via GET /v1/notifications & PUT /v1/me/notification-preferences
    const listRes = await app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: { authorization: 'Bearer offlineUser' },
    });
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.json().data.length, 1);

    const putRes = await app.inject({
      method: 'PUT',
      url: '/v1/me/notification-preferences',
      headers: { authorization: 'Bearer offlineUser' },
      payload: {
        preferred_channel: 'whatsapp',
        digest_enabled: true,
        digest_hour_abidjan: 18,
        quiet_start_hour: 21,
        quiet_end_hour: 7,
        chat_offline_escalation: true,
      },
    });
    assert.equal(putRes.statusCode, 200);
    assert.equal(putRes.json().digest_hour_abidjan, 18);

    await app.close();
  });
});
