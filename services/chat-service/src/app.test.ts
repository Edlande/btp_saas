import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { v7 as uuidv7 } from 'uuid';
import { createEventEnvelope } from '@neria/btp-shared';
import { buildChatApp } from './app.js';
import type { AuthContext } from './auth.js';

function createMockVerifier(users: Record<string, AuthContext>) {
  return async (token: string): Promise<AuthContext> => {
    const found = users[token];
    if (!found) {
      throw new Error('Token inconnu');
    }
    return found;
  };
}

describe('chat-service', () => {
  it('crée automatiquement #general sur ProjectCreated et les fils contextuels sur MilestoneContested & IncidentReported', async () => {
    const orgId = uuidv7();
    const projectId = uuidv7();
    const ownerId = uuidv7();

    const { app, repository } = await buildChatApp({
      jwtVerifier: createMockVerifier({
        owner: { userId: ownerId, organizationId: orgId, globalRole: 'owner', isSuperAdmin: false },
      }),
    });

    // 1. ProjectCreated -> crée #general
    const resProject = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'ProjectCreated',
        producer: 'projects-service',
        correlationId: uuidv7(),
        organizationId: orgId,
        projectId,
        payload: {
          name: 'Villa Cocody Riviera',
          owner_user_id: ownerId,
          owner_full_name: 'Kouassi Konan',
        },
      })
    );
    assert.equal(resProject.processed, true);
    assert.ok(resProject.createdChannelId);

    // 2. MilestoneContested -> crée milestone_thread
    const milestoneId = uuidv7();
    const resContest = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'MilestoneContested',
        producer: 'projects-service',
        correlationId: uuidv7(),
        organizationId: orgId,
        projectId,
        payload: {
          milestone_id: milestoneId,
          milestone_title: 'Gros œuvre RDC',
          comment: 'Fissure constatée sur le poteau nord',
        },
      })
    );
    assert.equal(resContest.processed, true);
    assert.ok(resContest.createdChannelId);

    // 3. IncidentReported -> crée incident_thread
    const entryId = uuidv7();
    const resIncident = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'IncidentReported',
        producer: 'journal-service',
        correlationId: uuidv7(),
        organizationId: orgId,
        projectId,
        payload: {
          entry_id: entryId,
          severity: 'critical',
          body: 'Arrêt chantier suite à rupture de ferraillage',
        },
      })
    );
    assert.equal(resIncident.processed, true);
    assert.ok(resIncident.createdChannelId);

    // Vérification via GET /v1/projects/:id/channels
    const listRes = await app.inject({
      method: 'GET',
      url: `/v1/projects/${projectId}/channels`,
      headers: { authorization: 'Bearer owner' },
    });
    assert.equal(listRes.statusCode, 200);
    const body = listRes.json();
    assert.equal(body.data.length, 3);
    assert.equal(body.data[0].channel_type, 'project_general');
    assert.equal(body.data[0].title, '#general');
    assert.ok(body.data.some((c: { channel_type: string }) => c.channel_type === 'milestone_thread'));
    assert.ok(body.data.some((c: { channel_type: string }) => c.channel_type === 'incident_thread'));

    await app.close();
  });

  it('assure la synchronisation offline par lot idempotente (zéro doublon) et émet ChatMessagePosted', async () => {
    const orgId = uuidv7();
    const projectId = uuidv7();
    const contractorId = uuidv7();
    const ownerId = uuidv7();

    const { app, repository } = await buildChatApp({
      jwtVerifier: createMockVerifier({
        contractor: {
          userId: contractorId,
          organizationId: orgId,
          globalRole: 'professional',
          isSuperAdmin: false,
        },
      }),
    });

    repository.upsertLocalMember({
      projectId,
      userId: contractorId,
      organizationId: orgId,
      fullName: 'Chef Yao',
      projectRole: 'contractor',
    });

    const created = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'ProjectCreated',
        producer: 'projects-service',
        correlationId: uuidv7(),
        organizationId: orgId,
        projectId,
        payload: { name: 'Immeuble Marcory' },
      })
    );
    const channelId = created.createdChannelId!;

    const msgId1 = uuidv7();
    const msgId2 = uuidv7();
    const payload = {
      messages: [
        {
          client_message_id: msgId1,
          message_type: 'text',
          body: 'Coulage dalle terminé @proprietaire',
          mentions: [ownerId],
        },
        {
          client_message_id: msgId2,
          message_type: 'location',
          gps: { latitude: 5.3484, longitude: -3.9896, accuracy_m: 12 },
        },
      ],
    };

    const firstSync = await app.inject({
      method: 'POST',
      url: `/v1/channels/${channelId}/messages/sync`,
      headers: { authorization: 'Bearer contractor' },
      payload,
    });
    assert.equal(firstSync.statusCode, 200);
    assert.equal(firstSync.json().synced_count, 2);
    assert.equal(firstSync.json().duplicate_count, 0);

    // Rejeu du même lot offline (idempotence par client_message_id)
    const secondSync = await app.inject({
      method: 'POST',
      url: `/v1/channels/${channelId}/messages/sync`,
      headers: { authorization: 'Bearer contractor' },
      payload,
    });
    assert.equal(secondSync.statusCode, 200);
    assert.equal(secondSync.json().synced_count, 0);
    assert.equal(secondSync.json().duplicate_count, 2);

    // 2 événements Outbox ChatMessagePosted (pas 4)
    const chatEvents = repository.outboxEvents.filter((e) => e.event_type === 'ChatMessagePosted');
    assert.equal(chatEvents.length, 2);

    // Curseur de lecture
    const readRes = await app.inject({
      method: 'POST',
      url: `/v1/channels/${channelId}/read`,
      headers: { authorization: 'Bearer contractor' },
      payload: { last_read_message_id: firstSync.json().messages[1].id },
    });
    assert.equal(readRes.statusCode, 204);

    await app.close();
  });

  it('déconnecte immédiatement (< 10 s) toute session WebSocket active sur MemberRevoked et bloque les accès', async () => {
    const orgId = uuidv7();
    const projectId = uuidv7();
    const contractorId = uuidv7();

    const { app, repository, wsHub } = await buildChatApp({
      jwtVerifier: createMockVerifier({
        contractor: {
          userId: contractorId,
          organizationId: orgId,
          globalRole: 'professional',
          isSuperAdmin: false,
        },
      }),
    });

    repository.upsertLocalMember({
      projectId,
      userId: contractorId,
      organizationId: orgId,
      fullName: 'Chef Yao',
      projectRole: 'contractor',
    });

    const created = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'ProjectCreated',
        producer: 'projects-service',
        correlationId: uuidv7(),
        organizationId: orgId,
        projectId,
        payload: { name: 'Villa Assinie' },
      })
    );
    const channelId = created.createdChannelId!;

    const sentFrames: string[] = [];
    let closedCode: number | undefined;
    wsHub.registerSession({
      sessionId: uuidv7(),
      projectId,
      userId: contractorId,
      organizationId: orgId,
      socket: {
        send: (data) => sentFrames.push(data),
        close: (code) => {
          closedCode = code;
        },
      },
    });
    assert.equal(wsHub.isUserOnline(projectId, contractorId), true);

    // Révocation du membre
    const revocationResult = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'MemberRevoked',
        producer: 'projects-service',
        correlationId: uuidv7(),
        organizationId: orgId,
        projectId,
        payload: { user_id: contractorId },
      })
    );

    assert.equal(revocationResult.processed, true);
    assert.equal(revocationResult.revocation?.disconnectedSessions, 1);
    assert.ok((revocationResult.revocation?.elapsedMs ?? 9999) < 10_000);
    assert.equal(closedCode, 4003);
    assert.equal(wsHub.isUserOnline(projectId, contractorId), false);
    assert.ok(sentFrames.some((f) => f.includes('chat.member.revoked')));

    // L'accès REST est désormais refusé (403)
    const denied = await app.inject({
      method: 'GET',
      url: `/v1/channels/${channelId}/messages`,
      headers: { authorization: 'Bearer contractor' },
    });
    assert.equal(denied.statusCode, 403);

    await app.close();
  });

  it('impose le cloisonnement multi-tenant strict par organization_id', async () => {
    const orgA = uuidv7();
    const orgB = uuidv7();
    const projectA = uuidv7();
    const userA = uuidv7();
    const userB = uuidv7();

    const { app, repository } = await buildChatApp({
      jwtVerifier: createMockVerifier({
        userA: { userId: userA, organizationId: orgA, globalRole: 'owner', isSuperAdmin: false },
        userB: { userId: userB, organizationId: orgB, globalRole: 'owner', isSuperAdmin: false },
      }),
    });

    const created = repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'ProjectCreated',
        producer: 'projects-service',
        correlationId: uuidv7(),
        organizationId: orgA,
        projectId: projectA,
        payload: { name: 'Chantier A', owner_user_id: userA },
      })
    );
    const channelA = created.createdChannelId!;

    const forbiddenChannels = await app.inject({
      method: 'GET',
      url: `/v1/projects/${projectA}/channels`,
      headers: { authorization: 'Bearer userB' },
    });
    assert.equal(forbiddenChannels.statusCode, 403);

    const forbiddenMessages = await app.inject({
      method: 'GET',
      url: `/v1/channels/${channelA}/messages`,
      headers: { authorization: 'Bearer userB' },
    });
    assert.equal(forbiddenMessages.statusCode, 403);

    await app.close();
  });
});
