/**
 * Suite de tests E2E inter-services — Plateforme SaaS BTP Neria / Dreamer (Phase 5)
 *
 * Relie les 7 microservices compilés (`dist/app.js`) autour d'un même JWKS RS256
 * (émis par `identity-service` et vérifié via `jose`) et d'un bus Outbox temps réel
 * propageant les événements métier entre `identity`, `projects`, `journal`, `media`,
 * `chat`, `documents` et `notifications`.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { v7 as uuidv7 } from 'uuid';

import { buildIdentityApp } from '../../services/identity-service/dist/app.js';
import { buildProjectsApp } from '../../services/projects-service/dist/app.js';
import { buildJournalApp } from '../../services/journal-service/dist/app.js';
import { buildMediaApp } from '../../services/media-service/dist/app.js';
import { buildChatApp } from '../../services/chat-service/dist/app.js';
import { buildDocumentsApp } from '../../services/documents-service/dist/app.js';
import { buildNotificationsApp } from '../../services/notifications-service/dist/app.js';

const JWT_ISSUER = 'https://api.neria.ci/identity';
const JWT_AUDIENCE = 'neria-platform';

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

function bearer(token) {
  return { authorization: `Bearer ${token}` };
}

/**
 * Relais Outbox inter-services reproduisant la diffusion RabbitMQ (`btp.events`)
 * vers les consommateurs idempotents (`handleDomainEvent`) de chaque service.
 */
class OutboxRelay {
  constructor(producers, consumers) {
    this.producers = producers;
    this.consumers = consumers;
    this.relayedEventIds = new Set();
    this.history = [];
  }

  /**
   * Draine tous les nouveaux événements Outbox non encore publiés et les distribue
   * à tous les microservices consommateurs.
   */
  drainAll(nowOverride) {
    const dispatched = [];
    for (const { name, repo } of this.producers) {
      for (const record of repo.outboxEvents) {
        if (this.relayedEventIds.has(record.id)) continue;
        this.relayedEventIds.add(record.id);
        record.published_at = new Date();
        const envelope = record.payload;
        dispatched.push({ producer: name, record, envelope });
        this.history.push(envelope);

        for (const consumer of this.consumers) {
          if (consumer.name === 'notifications' && nowOverride) {
            consumer.repo.handleDomainEvent(envelope, nowOverride);
          } else {
            consumer.repo.handleDomainEvent(envelope);
          }
        }
      }
    }
    return dispatched;
  }

  findEvents(eventType) {
    return this.history.filter((e) => e.event_type === eventType);
  }
}

describe('Neria E2E Inter-Services — 7 Microservices & 7 Parcours Critiques', () => {
  let identity;
  let projects;
  let journal;
  let media;
  let chat;
  let documents;
  let notifications;
  let relay;

  // Acteurs du scénario E2E
  const actors = {
    owner: {
      phone: '+2250701020304',
      fullName: 'Kouadio Jean-Marc (Diaspora)',
      userId: '',
      organizationId: '',
      accessToken: '',
      refreshToken: '',
    },
    contractor: {
      phone: '+2250705060708',
      fullName: 'Koné Moussa (Entrepreneur BTP)',
      userId: '',
      organizationId: '',
      accessToken: '',
    },
    superAdmin: {
      phone: '+2250709999999',
      fullName: 'Fondateur Neria (Super-Admin)',
      userId: '',
      organizationId: '',
      accessToken: '',
    },
    tenantB: {
      phone: '+2250708887776',
      fullName: 'Touré Awa (Tenant Concurrent B)',
      userId: '',
      organizationId: '',
      accessToken: '',
    },
  };

  // Ressources partagées entre parcours
  const state = {
    projectId: '',
    projectVersion: 1,
    milestone1Id: '',
    milestone2Id: '',
    budgetLineId: '',
    mediaId: '',
    generalChannelId: '',
    contestThreadId: '',
    kycDocId: '',
    reportId: '',
    contractorSocket: null,
    criticalNotifProviderMsgId: '',
    criticalIncidentEnvelope: null,
  };

  before(async () => {
    // 1. Démarrer identity-service avec générateur OTP déterministe pour les tests
    identity = await buildIdentityApp({
      otpGenerator: () => '482916',
    });

    // 2. Récupérer le JWKS RS256 réel exposé par identity-service
    const jwksRes = await identity.app.inject({
      method: 'GET',
      url: '/v1/.well-known/jwks.json',
    });
    assert.equal(jwksRes.statusCode, 200);
    const jwksPayload = jwksRes.json();
    const localJwks = createLocalJWKSet(jwksPayload);

    // Vérificateur RS256 partagé par les 6 autres microservices (basé sur le vrai JWKS)
    const sharedJwtVerifier = async (token) => {
      const { payload } = await jwtVerify(token, localJwks, {
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        algorithms: ['RS256'],
      });
      const userId = payload.sub;
      const organizationId = payload.organization_id;
      const globalRole = payload.global_role ?? 'owner';
      if (!userId || typeof organizationId !== 'string' || organizationId.length === 0) {
        throw new Error('JWT invalide : sub et organization_id requis.');
      }
      return {
        userId,
        organizationId,
        globalRole,
        isSuperAdmin: globalRole === 'super_admin',
        fullName: identity.repository.users.get(userId)?.full_name,
      };
    };

    // 3. Instancier les 6 autres microservices avec le vérificateur JWKS RS256 réel
    projects = await buildProjectsApp({ jwtVerifier: sharedJwtVerifier });
    journal = await buildJournalApp({ jwtVerifier: sharedJwtVerifier });
    media = await buildMediaApp({ jwtVerifier: sharedJwtVerifier });
    chat = await buildChatApp({ jwtVerifier: sharedJwtVerifier });
    documents = await buildDocumentsApp({ jwtVerifier: sharedJwtVerifier });
    notifications = await buildNotificationsApp({ jwtVerifier: sharedJwtVerifier });

    // 4. Relier le bus Outbox inter-services
    relay = new OutboxRelay(
      [
        { name: 'identity', repo: identity.repository },
        { name: 'projects', repo: projects.repository },
        { name: 'journal', repo: journal.repository },
        { name: 'media', repo: media.repository },
        { name: 'chat', repo: chat.repository },
        { name: 'documents', repo: documents.repository },
      ],
      [
        { name: 'journal', repo: journal.repository },
        { name: 'media', repo: media.repository },
        { name: 'chat', repo: chat.repository },
        { name: 'documents', repo: documents.repository },
        { name: 'notifications', repo: notifications.repository },
      ]
    );
  });

  after(async () => {
    await Promise.all([
      identity?.app.close(),
      projects?.app.close(),
      journal?.app.close(),
      media?.app.close(),
      chat?.app.close(),
      documents?.app.close(),
      notifications?.app.close(),
    ]);
  });

  /**
   * Helper d'authentification OTP complète sur identity-service
   */
  async function authenticateByOtp(phone, fullName) {
    const reqOtp = await identity.app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { target: phone, channel: 'whatsapp' },
    });
    assert.equal(reqOtp.statusCode, 202);

    const verifyOtp = await identity.app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: {
        target: phone,
        code: '482916',
        full_name: fullName,
        device_info: 'Neria-PWA-E2E',
      },
    });
    assert.equal(verifyOtp.statusCode, 200);
    const tokens = verifyOtp.json();

    const meRes = await identity.app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: bearer(tokens.access_token),
    });
    assert.equal(meRes.statusCode, 200);
    const me = meRes.json();

    return {
      userId: me.id,
      organizationId: me.organizations[0].id,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
    };
  }

  // ==========================================================================
  // PARCOURS 1 — Auth OTP + JWKS RS256 + CGU Intermédiaire Pur + Waitlist
  // ==========================================================================
  it('Parcours 1 : Auth OTP -> JWT RS256 -> JWKS -> Consentement CGU Intermédiaire -> Waitlist publique', async () => {
    // 1.1 Lead public sur la Landing Page (/v1/public/waitlist) sans authentification
    const waitlistRes = await identity.app.inject({
      method: 'POST',
      url: '/v1/public/waitlist',
      payload: {
        full_name: 'Bamba Serge',
        email: 'serge.bamba@diaspora.fr',
        phone_e164: '+33612345678',
        profile_type: 'diaspora_owner',
        city: 'Paris',
        message: 'Projet villa R+1 à Cocody Angré',
        source: 'landing_web',
      },
    });
    assert.equal(waitlistRes.statusCode, 201);
    const lead = waitlistRes.json();
    assert.ok(lead.id);
    assert.equal(lead.profile_type, 'diaspora_owner');

    // 1.2 Auth OTP du propriétaire diaspora
    const ownerAuth = await authenticateByOtp(actors.owner.phone, actors.owner.fullName);
    Object.assign(actors.owner, ownerAuth);

    // 1.3 Vérification cryptographique du JWT RS256 via GET /v1/.well-known/jwks.json
    const jwksRes = await identity.app.inject({
      method: 'GET',
      url: '/v1/.well-known/jwks.json',
    });
    assert.equal(jwksRes.statusCode, 200);
    const jwks = jwksRes.json();
    assert.ok(Array.isArray(jwks.keys) && jwks.keys.length >= 1);
    assert.equal(jwks.keys[0].alg, 'RS256');
    assert.equal(jwks.keys[0].kty, 'RSA');

    const verified = await jwtVerify(actors.owner.accessToken, createLocalJWKSet(jwks), {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ['RS256'],
    });
    assert.equal(verified.payload.sub, actors.owner.userId);
    assert.equal(verified.payload.organization_id, actors.owner.organizationId);
    assert.equal(verified.payload.mfa_verified, true);

    // 1.4 Consentement explicite CGU Intermédiaire technologique pur -> LegalConsentAccepted
    const consentRes = await identity.app.inject({
      method: 'POST',
      url: '/v1/auth/consents',
      headers: {
        ...bearer(actors.owner.accessToken),
        'idempotency-key': `consent-owner-${uuidv7()}`,
      },
      payload: {
        document_type: 'cgu_intermediary',
        document_version: '1.1',
        accepted: true,
      },
    });
    assert.equal(consentRes.statusCode, 201);
    const consentBody = consentRes.json();
    assert.equal(consentBody.document_type, 'cgu_intermediary');
    assert.equal(consentBody.document_version, '1.1');

    relay.drainAll();
    const consentEvents = relay.findEvents('LegalConsentAccepted');
    assert.equal(consentEvents.length, 1);
    assert.equal(consentEvents[0].payload.user_id, actors.owner.userId);
    assert.equal(consentEvents[0].payload.document_type, 'cgu_intermediary');

    // 1.5 Création des autres acteurs : Prestataire (membre de l'org Owner), Super-Admin, Tenant B
    const contractorAuth = await authenticateByOtp(actors.contractor.phone, actors.contractor.fullName);
    actors.contractor.userId = contractorAuth.userId;
    // Le prestataire opère dans le contexte de l'organisation du projet (invitation)
    const addOrgMember = await identity.app.inject({
      method: 'POST',
      url: `/v1/organizations/${actors.owner.organizationId}/members`,
      headers: bearer(actors.owner.accessToken),
      payload: { user_id: actors.contractor.userId, role: 'member' },
    });
    assert.equal(addOrgMember.statusCode, 201);
    actors.contractor.organizationId = actors.owner.organizationId;
    const contractorTokenObj = await identity.jwtManager.signAccessToken({
      userId: actors.contractor.userId,
      organizationId: actors.owner.organizationId,
      globalRole: 'professional',
      phoneE164: actors.contractor.phone,
      mfaVerified: true,
    });
    actors.contractor.accessToken = contractorTokenObj.token;

    // Super-Admin Fondateur (avec MFA/OTP actif)
    const adminAuth = await authenticateByOtp(actors.superAdmin.phone, actors.superAdmin.fullName);
    actors.superAdmin.userId = adminAuth.userId;
    actors.superAdmin.organizationId = adminAuth.organizationId;
    const adminUser = identity.repository.users.get(adminAuth.userId);
    adminUser.global_role = 'super_admin';
    const adminTokenObj = await identity.jwtManager.signAccessToken({
      userId: actors.superAdmin.userId,
      organizationId: actors.superAdmin.organizationId,
      globalRole: 'super_admin',
      phoneE164: actors.superAdmin.phone,
      mfaVerified: true,
    });
    actors.superAdmin.accessToken = adminTokenObj.token;

    // Tenant B (organisation concurrente isolée)
    const tenantBAuth = await authenticateByOtp(actors.tenantB.phone, actors.tenantB.fullName);
    Object.assign(actors.tenantB, tenantBAuth);
    assert.notEqual(actors.tenantB.organizationId, actors.owner.organizationId);
  });

  // ==========================================================================
  // PARCOURS 2 — Projet Cocody Riviera 4 + Propagation + RG-02 / RG-06 / RG-30
  // ==========================================================================
  it('Parcours 2 : Projet géolocalisé Cocody Riviera 4 -> Propagation Outbox -> Jalons RG-02/RG-06 -> Budget RG-30', async () => {
    // 2.1 Création projet Villa Cocody Riviera 4 (lat 5.35995, lng -3.97210, rayon 200 m)
    const createRes = await projects.app.inject({
      method: 'POST',
      url: '/v1/projects',
      headers: {
        ...bearer(actors.owner.accessToken),
        'idempotency-key': `create-project-${uuidv7()}`,
      },
      payload: {
        name: 'Villa Duplex Cocody Riviera 4',
        construction_type: 'villa',
        address_text: 'Rue des Jardins, Riviera 4, Cocody',
        city: 'Abidjan',
        commune: 'Cocody',
        latitude: 5.35995,
        longitude: -3.9721,
        geofence_radius_m: 200,
        milestone_template_code: 'villa',
        planned_budget_fcfa: 60_000_000,
      },
    });
    assert.equal(createRes.statusCode, 201);
    const createdProject = createRes.json();
    state.projectId = createdProject.id;
    state.projectVersion = createdProject.version;
    assert.ok(createdProject.milestones.length >= 2);
    state.milestone1Id = createdProject.milestones[0].id;
    state.milestone2Id = createdProject.milestones[1].id;

    // 2.2 Invitation du prestataire sur le projet -> émet MemberGranted
    const inviteRes = await projects.app.inject({
      method: 'POST',
      url: `/v1/projects/${state.projectId}/invitations`,
      headers: {
        ...bearer(actors.owner.accessToken),
        'idempotency-key': `invite-contractor-${uuidv7()}`,
      },
      payload: {
        user_id: actors.contractor.userId,
        phone_e164: actors.contractor.phone,
        project_role: 'contractor',
        channel: 'whatsapp',
      },
    });
    assert.equal(inviteRes.statusCode, 201);

    // 2.3 Propagation Outbox ProjectCreated + MemberGranted vers journal, media, chat, documents, notifications
    relay.drainAll();

    // Synchroniser les contacts dans notifications-service pour le routage Parcours 6
    notifications.repository.upsertContact({
      user_id: actors.owner.userId,
      organization_id: actors.owner.organizationId,
      full_name: actors.owner.fullName,
      phone_e164: actors.owner.phone,
      email: 'jeanmarc.kouadio@diaspora.fr',
      last_seen_at: null,
    });
    notifications.repository.upsertProjectMember({
      project_id: state.projectId,
      user_id: actors.owner.userId,
      organization_id: actors.owner.organizationId,
      project_role: 'owner',
      revoked_at: null,
    });

    // Vérifier que journal-service a bien reçu le geofence Cocody Riviera 4
    const localGeofence = journal.repository.localGeofences.get(state.projectId);
    assert.ok(localGeofence, 'journal-service doit avoir synchronisé le geofence projet');
    assert.equal(localGeofence.geofence_radius_m, 200);

    // Vérifier que chat-service a créé automatiquement le canal #general
    const channelsRes = await chat.app.inject({
      method: 'GET',
      url: `/v1/projects/${state.projectId}/channels`,
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(channelsRes.statusCode, 200);
    const channels = channelsRes.json().data;
    const generalChannel = channels.find((c) => c.channel_type === 'project_general');
    assert.ok(generalChannel, 'chat-service doit créer automatiquement #general sur ProjectCreated');
    state.generalChannelId = generalChannel.id;

    // 2.4 Mise à jour jalon 1 avec If-Match + calcul avancement pondéré RG-02
    const milestone1Weight = createdProject.milestones[0].weight_pct;
    const patchMilestoneRes = await projects.app.inject({
      method: 'PATCH',
      url: `/v1/projects/${state.projectId}/milestones/${state.milestone1Id}`,
      headers: {
        ...bearer(actors.owner.accessToken),
        'if-match': '"1"',
      },
      payload: { progress_pct: 100, status: 'completed' },
    });
    assert.equal(patchMilestoneRes.statusCode, 200);
    const updatedMilestone = patchMilestoneRes.json();
    assert.equal(updatedMilestone.status, 'completed');
    assert.equal(updatedMilestone.project_global_progress_pct, milestone1Weight);

    // Vérification concurrence optimiste If-Match -> 409 Conflict si version obsolète
    const stalePatchRes = await projects.app.inject({
      method: 'PATCH',
      url: `/v1/projects/${state.projectId}/milestones/${state.milestone1Id}`,
      headers: {
        ...bearer(actors.owner.accessToken),
        'if-match': '"1"',
      },
      payload: { progress_pct: 80 },
    });
    assert.equal(stalePatchRes.statusCode, 409);

    // 2.5 RG-06 : Contestation sans motif -> 422, puis contestation avec motif -> 201 + fil Chat auto
    const badContestRes = await projects.app.inject({
      method: 'POST',
      url: `/v1/projects/${state.projectId}/milestones/${state.milestone2Id}/validation`,
      headers: bearer(actors.owner.accessToken),
      payload: { decision: 'contested' },
    });
    assert.equal(badContestRes.statusCode, 422);

    const contestRes = await projects.app.inject({
      method: 'POST',
      url: `/v1/projects/${state.projectId}/milestones/${state.milestone2Id}/validation`,
      headers: {
        ...bearer(actors.owner.accessToken),
        'idempotency-key': `contest-m2-${uuidv7()}`,
      },
      payload: {
        decision: 'contested',
        comment: 'Ferraillage des poteaux non conforme au plan béton armé.',
      },
    });
    assert.equal(contestRes.statusCode, 201);
    assert.equal(contestRes.json().milestone.status, 'contested');

    // Propagation MilestoneContested -> chat-service ouvre automatiquement un fil milestone_thread
    relay.drainAll();
    const channelsAfterContest = await chat.app.inject({
      method: 'GET',
      url: `/v1/projects/${state.projectId}/channels`,
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(channelsAfterContest.statusCode, 200);
    const contestThread = channelsAfterContest
      .json()
      .data.find(
        (c) => c.channel_type === 'milestone_thread' && c.context_id === state.milestone2Id
      );
    assert.ok(contestThread, 'MilestoneContested doit ouvrir automatiquement un fil milestone_thread');
    state.contestThreadId = contestThread.id;

    // 2.6 RG-30 : Poste budgétaire en FCFA + dépassement 90 % -> BudgetThresholdExceeded
    const budgetLineRes = await projects.app.inject({
      method: 'POST',
      url: `/v1/projects/${state.projectId}/budget-lines`,
      headers: {
        ...bearer(actors.owner.accessToken),
        'idempotency-key': `budget-line-${uuidv7()}`,
      },
      payload: {
        label: 'Gros Œuvre & Béton',
        planned_amount_fcfa: 10_000_000,
      },
    });
    assert.equal(budgetLineRes.statusCode, 201);
    state.budgetLineId = budgetLineRes.json().id;

    const expenseRes = await projects.app.inject({
      method: 'POST',
      url: `/v1/projects/${state.projectId}/expenses`,
      headers: {
        ...bearer(actors.owner.accessToken),
        'idempotency-key': `expense-95pct-${uuidv7()}`,
      },
      payload: {
        budget_line_id: state.budgetLineId,
        amount_fcfa: 9_500_000,
        expense_date: '2026-11-28',
        description: 'Livraison béton prêt à l’emploi et aciers HA12',
      },
    });
    assert.equal(expenseRes.statusCode, 201);
    const expenseBody = expenseRes.json();
    assert.ok(expenseBody.triggered_thresholds_pct.includes(90));

    relay.drainAll();
    const budgetAlerts = relay.findEvents('BudgetThresholdExceeded');
    assert.equal(budgetAlerts.length, 1);
    assert.equal(budgetAlerts[0].payload.threshold_pct, 90);
  });

  // ==========================================================================
  // PARCOURS 3 — Preuve Terrain Offline + SHA-256 RG-12 + Geofencing + GeoJSON
  // ==========================================================================
  it('Parcours 3 : Upload média SHA-256 RG-12 -> MediaProcessed -> Sync offline geofencing -> GeoJSON /journal/map', async () => {
    const photoHash = sha256Hex('neria-proof-photo-cocody-riviera4-v1');
    const wrongHash = sha256Hex('corrupted-photo-payload');
    const entryContextId = uuidv7();

    // 3.1 Initiation upload média par le prestataire
    const initUploadRes = await media.app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: {
        ...bearer(actors.contractor.accessToken),
        'idempotency-key': `upload-proof-${uuidv7()}`,
      },
      payload: {
        project_id: state.projectId,
        context_type: 'journal',
        context_id: entryContextId,
        media_type: 'photo',
        source: 'camera_capture',
        mime_type: 'image/jpeg',
        size_bytes: 850_000,
        expected_sha256: photoHash,
        captured_at: '2026-11-28T10:15:00.000Z',
        gps: { latitude: 5.3601, longitude: -3.972, accuracy_m: 8 },
      },
    });
    assert.equal(initUploadRes.statusCode, 201);
    const uploadSession = initUploadRes.json();
    state.mediaId = uploadSession.media_id;

    // 3.2 RG-12 : SHA-256 divergent -> 422 Unprocessable Entity
    const badCompleteRes = await media.app.inject({
      method: 'POST',
      url: `/v1/media/uploads/${uploadSession.upload_session_id}/complete`,
      headers: bearer(actors.contractor.accessToken),
      payload: { actual_sha256: wrongHash, uploaded_bytes: 850_000 },
    });
    assert.equal(badCompleteRes.statusCode, 422);

    // 3.3 Complétion valide -> 202 + MediaProcessed
    const completeRes = await media.app.inject({
      method: 'POST',
      url: `/v1/media/uploads/${uploadSession.upload_session_id}/complete`,
      headers: bearer(actors.contractor.accessToken),
      payload: { actual_sha256: photoHash, uploaded_bytes: 850_000 },
    });
    assert.equal(completeRes.statusCode, 202);
    assert.equal(completeRes.json().sha256_verified, true);

    relay.drainAll();
    assert.equal(relay.findEvents('MediaProcessed').length, 1);

    // Vérifier URL signée 15 min (900 s) accessible au prestataire actif
    const mediaUrlRes = await media.app.inject({
      method: 'GET',
      url: `/v1/media/${state.mediaId}/url?variant=medium`,
      headers: bearer(actors.contractor.accessToken),
    });
    assert.equal(mediaUrlRes.statusCode, 200);
    assert.equal(mediaUrlRes.json().ttl_seconds, 900);

    // 3.4 Sync offline par lot (/v1/projects/:id/journal/sync) : 3 preuves terrain
    const clientEntryOnSite = uuidv7();
    const clientEntryOutside = uuidv7();
    const clientEntryGallery = uuidv7();

    const syncBatchPayload = {
      entries: [
        {
          client_entry_id: clientEntryOnSite,
          milestone_id: state.milestone1Id,
          entry_type: 'update',
          severity: 'normal',
          tags: ['fondations', 'beton'],
          body: 'Coulage des semelles isolées terminé sur site.',
          captured_at: '2026-11-28T10:20:00.000Z',
          source: 'camera_capture',
          gps: { latitude: 5.3601, longitude: -3.972, accuracy_m: 10 }, // ~20 m du chantier -> verified_on_site
          media_ids: [state.mediaId],
        },
        {
          client_entry_id: clientEntryOutside,
          milestone_id: state.milestone2Id,
          entry_type: 'incident',
          severity: 'important',
          tags: ['anomalie'],
          body: 'Photo prise depuis le dépôt matériaux à 2,4 km.',
          captured_at: '2026-11-28T10:35:00.000Z',
          source: 'camera_capture',
          gps: { latitude: 5.3815, longitude: -3.9721, accuracy_m: 12 }, // ~2,4 km -> outside_geofence
          media_ids: [],
        },
        {
          client_entry_id: clientEntryGallery,
          milestone_id: null,
          entry_type: 'delivery',
          severity: 'normal',
          tags: ['bon-livraison'],
          body: 'Import galerie du bon de livraison ciment.',
          captured_at: '2026-11-28T10:45:00.000Z',
          source: 'gallery_import',
          gps: { latitude: 5.36, longitude: -3.9721, accuracy_m: 15 },
          media_ids: [],
        },
      ],
    };

    const syncRes = await journal.app.inject({
      method: 'POST',
      url: `/v1/projects/${state.projectId}/journal/sync`,
      headers: {
        ...bearer(actors.contractor.accessToken),
        'idempotency-key': `sync-offline-${uuidv7()}`,
      },
      payload: syncBatchPayload,
    });
    assert.equal(syncRes.statusCode, 200);
    const syncBody = syncRes.json();
    assert.equal(syncBody.synced_count, 3);
    assert.equal(syncBody.created_count, 3);
    assert.equal(syncBody.duplicate_count, 0);

    const byClientId = new Map(syncBody.results.map((r) => [r.client_entry_id, r]));
    assert.equal(byClientId.get(clientEntryOnSite).geo_status, 'verified_on_site');
    assert.equal(byClientId.get(clientEntryOutside).geo_status, 'outside_geofence');
    assert.equal(byClientId.get(clientEntryGallery).geo_status, 'gallery_import');

    // Vérifier déduplication offline si le même lot est renvoyé sans la même Idempotency-Key
    const replaySyncRes = await journal.app.inject({
      method: 'POST',
      url: `/v1/projects/${state.projectId}/journal/sync`,
      headers: bearer(actors.contractor.accessToken),
      payload: syncBatchPayload,
    });
    assert.equal(replaySyncRes.statusCode, 200);
    assert.equal(replaySyncRes.json().created_count, 0);
    assert.equal(replaySyncRes.json().duplicate_count, 3);

    // Vérifier événement GeoVerificationFlagged émis pour la photo hors périmètre
    relay.drainAll();
    const geoFlags = relay.findEvents('GeoVerificationFlagged');
    assert.equal(geoFlags.length, 1);
    assert.equal(geoFlags[0].payload.entry_id, byClientId.get(clientEntryOutside).entry_id);
    assert.equal(geoFlags[0].payload.geofence_radius_m, 200);
    assert.ok(geoFlags[0].payload.distance_from_site_m > 2000);

    // 3.5 Vérification /v1/projects/:id/journal/map -> GeoJSON FeatureCollection
    const mapRes = await journal.app.inject({
      method: 'GET',
      url: `/v1/projects/${state.projectId}/journal/map`,
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(mapRes.statusCode, 200);
    assert.ok(mapRes.headers['content-type'].includes('application/geo+json'));
    const geoJson = mapRes.json();
    assert.equal(geoJson.type, 'FeatureCollection');
    assert.ok(geoJson.features.length >= 2);
    const statuses = new Set(geoJson.features.map((f) => f.properties.geo_status));
    assert.ok(statuses.has('verified_on_site'));
    assert.ok(statuses.has('outside_geofence'));
  });

  // ==========================================================================
  // PARCOURS 4 — Chat Temps Réel + Révocation < 10 s (MemberRevoked -> 4003)
  // ==========================================================================
  it('Parcours 4 : Chat #general + fil contestation -> MemberRevoked -> déconnexion WS 4003 < 10 s + refus média/journal', async () => {
    // 4.1 Connexion WS simulée du prestataire dans chat-service
    const receivedFrames = [];
    let closedEvent = null;
    state.contractorSocket = {
      send(data) {
        receivedFrames.push(JSON.parse(data));
      },
      close(code, reason) {
        closedEvent = { code, reason, closedAt: Date.now() };
      },
    };

    chat.wsHub.registerSession({
      sessionId: `ws-contractor-${uuidv7()}`,
      projectId: state.projectId,
      userId: actors.contractor.userId,
      organizationId: actors.contractor.organizationId,
      socket: state.contractorSocket,
    });
    assert.equal(chat.wsHub.isUserOnline(state.projectId, actors.contractor.userId), true);

    // 4.2 Envoi d'un message temps réel dans #general par le propriétaire
    const msgRes = await chat.app.inject({
      method: 'POST',
      url: `/v1/channels/${state.generalChannelId}/messages`,
      headers: {
        ...bearer(actors.owner.accessToken),
        'idempotency-key': `chat-msg-${uuidv7()}`,
      },
      payload: {
        client_message_id: uuidv7(),
        message_type: 'text',
        body: 'Bonjour Moussa, merci pour les photos de fondation.',
        mentions: [actors.contractor.userId],
      },
    });
    assert.equal(msgRes.statusCode, 201);
    assert.ok(
      receivedFrames.some((f) => f.type === 'chat.message.created'),
      'Le prestataire connecté en WS doit recevoir le broadcast chat.message.created'
    );

    // 4.3 Sync offline d'un message dans le fil de contestation par le prestataire
    const syncChatRes = await chat.app.inject({
      method: 'POST',
      url: `/v1/channels/${state.contestThreadId}/messages/sync`,
      headers: bearer(actors.contractor.accessToken),
      payload: {
        messages: [
          {
            client_message_id: uuidv7(),
            message_type: 'text',
            body: 'Reprise du ferraillage programmée demain matin 8h.',
          },
        ],
      },
    });
    assert.equal(syncChatRes.statusCode, 200);
    assert.equal(syncChatRes.json().synced_count, 1);

    // 4.4 Révocation du prestataire par le propriétaire -> DELETE /v1/projects/:id/members/:userId
    const revokeStartedAt = Date.now();
    const revokeRes = await projects.app.inject({
      method: 'DELETE',
      url: `/v1/projects/${state.projectId}/members/${actors.contractor.userId}`,
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(revokeRes.statusCode, 204);

    // Propagation MemberRevoked vers chat, media, journal, documents
    relay.drainAll();
    const elapsedMs = Date.now() - revokeStartedAt;

    // Vérifier déconnexion forcée WS < 10 s avec code 4003
    assert.ok(closedEvent, 'La session WebSocket du membre révoqué doit être fermée');
    assert.equal(closedEvent.code, 4003);
    assert.ok(elapsedMs < 10_000, `Révocation WS doit être < 10 s (mesuré : ${elapsedMs} ms)`);
    assert.equal(chat.wsHub.isUserOnline(state.projectId, actors.contractor.userId), false);

    // Vérifier refus 403 dans chat-service
    const chatAfterRevoke = await chat.app.inject({
      method: 'POST',
      url: `/v1/channels/${state.generalChannelId}/messages`,
      headers: bearer(actors.contractor.accessToken),
      payload: {
        client_message_id: uuidv7(),
        message_type: 'text',
        body: 'Message non autorisé après révocation',
      },
    });
    assert.equal(chatAfterRevoke.statusCode, 403);

    // Vérifier refus 403 sur URL signée média 15 min dans media-service
    const mediaAfterRevoke = await media.app.inject({
      method: 'GET',
      url: `/v1/media/${state.mediaId}/url?variant=medium`,
      headers: bearer(actors.contractor.accessToken),
    });
    assert.equal(mediaAfterRevoke.statusCode, 403);

    // Vérifier refus 403 dans journal-service
    const journalAfterRevoke = await journal.app.inject({
      method: 'GET',
      url: `/v1/projects/${state.projectId}/journal`,
      headers: bearer(actors.contractor.accessToken),
    });
    assert.equal(journalAfterRevoke.statusCode, 403);
  });

  // ==========================================================================
  // PARCOURS 5 — Coffre-fort KYC Filigrané + Super-Admin + Rapport PDF RG-50/51
  // ==========================================================================
  it('Parcours 5 : Coffre-fort KYC (AES-256 + ClamAV + Filigrane 5 min) + Review Super-Admin + Rapport PDF RG-50/51', async () => {
    // 5.1 Dépôt fichier infecté EICAR -> quarantaine ClamAV + preview refusée (409)
    const infectedRes = await documents.app.inject({
      method: 'POST',
      url: '/v1/kyc-documents',
      headers: bearer(actors.owner.accessToken),
      payload: {
        project_id: state.projectId,
        document_kind: 'acd',
        title: 'ACD Suspect Test',
        mime_type: 'application/pdf',
        size_bytes: 120_000,
        expected_sha256: sha256Hex('eicar-file'),
        sample_payload: 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
      },
    });
    assert.equal(infectedRes.statusCode, 201);
    const infectedDoc = infectedRes.json().document;
    assert.equal(infectedDoc.antivirus_status, 'infected');
    assert.equal(infectedDoc.verification_status, 'quarantined');

    const infectedPreviewRes = await documents.app.inject({
      method: 'GET',
      url: `/v1/kyc-documents/${infectedDoc.id}/preview-url`,
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(infectedPreviewRes.statusCode, 409);

    // 5.2 Dépôt ACD sain -> AES-256-GCM + ClamAV clean + pending_review
    const acdRes = await documents.app.inject({
      method: 'POST',
      url: '/v1/kyc-documents',
      headers: {
        ...bearer(actors.owner.accessToken),
        'idempotency-key': `kyc-acd-${uuidv7()}`,
      },
      payload: {
        project_id: state.projectId,
        document_kind: 'acd',
        title: 'Arrêté de Concession Définitive — Lot 42 Cocody',
        mime_type: 'application/pdf',
        size_bytes: 2_450_000,
        expected_sha256: sha256Hex('acd-lot-42-cocody-clean-pdf'),
      },
    });
    assert.equal(acdRes.statusCode, 201);
    const acdDoc = acdRes.json().document;
    state.kycDocId = acdDoc.id;
    assert.equal(acdDoc.encryption_algorithm, 'AES-256-GCM');
    assert.equal(acdDoc.antivirus_status, 'clean');
    assert.equal(acdDoc.verification_status, 'pending_review');

    // 5.3 Preview URL signée 5 min (300 s) + filigrane CONFIDENTIEL NERIA + audit
    const previewRes = await documents.app.inject({
      method: 'GET',
      url: `/v1/kyc-documents/${state.kycDocId}/preview-url`,
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(previewRes.statusCode, 200);
    const preview = previewRes.json();
    assert.equal(preview.ttl_seconds, 300);
    assert.ok(preview.watermark_text.includes('CONFIDENTIEL NERIA'));
    assert.ok(preview.audit_id);

    // 5.4 Review Super-Admin : 403 pour un utilisateur normal vs 200 pour super_admin
    const forbiddenAdminList = await documents.app.inject({
      method: 'GET',
      url: '/v1/admin/kyc-documents',
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(forbiddenAdminList.statusCode, 403);

    const forbiddenAdminReview = await documents.app.inject({
      method: 'POST',
      url: `/v1/admin/kyc-documents/${state.kycDocId}/review`,
      headers: bearer(actors.owner.accessToken),
      payload: { decision: 'approved' },
    });
    assert.equal(forbiddenAdminReview.statusCode, 403);

    const adminReviewRes = await documents.app.inject({
      method: 'POST',
      url: `/v1/admin/kyc-documents/${state.kycDocId}/review`,
      headers: bearer(actors.superAdmin.accessToken),
      payload: { decision: 'approved' },
    });
    assert.equal(adminReviewRes.statusCode, 200);
    assert.equal(adminReviewRes.json().verification_status, 'approved');

    // Vérifier aussi que /v1/admin/overview sur identity-service bloque le user normal (403) et autorise super_admin (200)
    const forbiddenOverview = await identity.app.inject({
      method: 'GET',
      url: '/v1/admin/overview',
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(forbiddenOverview.statusCode, 403);

    const allowedOverview = await identity.app.inject({
      method: 'GET',
      url: '/v1/admin/overview',
      headers: bearer(actors.superAdmin.accessToken),
    });
    assert.equal(allowedOverview.statusCode, 200);
    assert.ok(allowedOverview.json().waitlist_leads_count >= 1);

    // 5.5 Génération Rapport PDF mensuel figé (RG-50 / RG-51) avec mention Intermédiaire technologique pur
    const reportRes = await documents.app.inject({
      method: 'POST',
      url: `/v1/projects/${state.projectId}/reports`,
      headers: {
        ...bearer(actors.owner.accessToken),
        'idempotency-key': `report-nov-2026-${uuidv7()}`,
      },
      payload: {
        period_start: '2026-11-01',
        period_end: '2026-11-30',
      },
    });
    assert.equal(reportRes.statusCode, 202);
    const report = reportRes.json();
    state.reportId = report.id;
    assert.equal(report.status, 'ready');
    assert.match(report.legal_disclaimer, /intermédiaire technologique pur/i);
    assert.match(report.snapshot_json.legal_disclaimer, /intermédiaire technologique pur/i);

    // Vérifier l'immuabilité du snapshot en mémoire (RG-50)
    const storedReport = documents.repository.reports.get(state.reportId);
    assert.equal(Object.isFrozen(storedReport.snapshot_json), true);

    // Récupération URL PDF + partage immuable
    const getReportRes = await documents.app.inject({
      method: 'GET',
      url: `/v1/reports/${state.reportId}`,
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(getReportRes.statusCode, 200);
    assert.ok(getReportRes.json().pdf_url.includes('.pdf'));

    const shareReportRes = await documents.app.inject({
      method: 'POST',
      url: `/v1/reports/${state.reportId}/share`,
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(shareReportRes.statusCode, 201);
    assert.equal(shareReportRes.json().immutable, true);
  });

  // ==========================================================================
  // PARCOURS 6 — Notifications RG-21 (Heures calmes) + RG-22 (Fallback) + RG-23
  // ==========================================================================
  it('Parcours 6 : Notifications RG-21 (heures calmes 21h–7h vs incident critique) + RG-22 (WhatsApp -> SMS) + RG-23 (zéro doublon)', async () => {
    // 6.1 Configuration des préférences du propriétaire (WhatsApp, heures calmes 21h–7h)
    const prefRes = await notifications.app.inject({
      method: 'PUT',
      url: '/v1/me/notification-preferences',
      headers: bearer(actors.owner.accessToken),
      payload: {
        preferred_channel: 'whatsapp',
        digest_enabled: false,
        digest_hour_abidjan: 18,
        quiet_start_hour: 21,
        quiet_end_hour: 7,
        chat_offline_escalation: true,
      },
    });
    assert.equal(prefRes.statusCode, 200);

    // Horodatage dans les heures calmes Abidjan (UTC+0) : 23h30
    const quietNightDate = new Date('2026-11-28T23:30:00.000Z');

    // 6.2 RG-21 : Événement non critique (MilestoneCompleted) à 23h30 -> deferred_quiet_hours
    const normalEvent = {
      event_id: uuidv7(),
      event_type: 'MilestoneCompleted',
      event_version: 1,
      occurred_at: quietNightDate.toISOString(),
      producer: 'projects-service',
      correlation_id: uuidv7(),
      organization_id: actors.owner.organizationId,
      project_id: state.projectId,
      payload: {
        project_id: state.projectId,
        milestone_id: state.milestone1Id,
        title: 'Fondations',
        severity: 'normal',
      },
    };
    const normalDispatch = notifications.repository.handleDomainEvent(normalEvent, quietNightDate);
    assert.equal(normalDispatch.createdLogs.length, 1);
    assert.equal(normalDispatch.createdLogs[0].status, 'deferred_quiet_hours');

    // 6.3 RG-21 : Incident critique à 23h30 -> envoi IMMÉDIAT (sent) malgré heures calmes
    const criticalEvent = {
      event_id: uuidv7(),
      event_type: 'IncidentReported',
      event_version: 1,
      occurred_at: quietNightDate.toISOString(),
      producer: 'journal-service',
      correlation_id: uuidv7(),
      organization_id: actors.owner.organizationId,
      project_id: state.projectId,
      payload: {
        project_id: state.projectId,
        entry_id: uuidv7(),
        severity: 'critical',
        body: 'Affaissement coffrage dalle haute détecté sur chantier.',
      },
    };
    state.criticalIncidentEnvelope = criticalEvent;

    const criticalDispatch = notifications.repository.handleDomainEvent(
      criticalEvent,
      quietNightDate
    );
    assert.equal(criticalDispatch.createdLogs.length, 1);
    const critLog = criticalDispatch.createdLogs[0];
    assert.equal(critLog.status, 'sent');
    assert.equal(critLog.channel, 'whatsapp');
    assert.ok(critLog.provider_message_id);
    state.criticalNotifProviderMsgId = critLog.provider_message_id;

    // 6.4 RG-22 : Échec webhook WhatsApp -> bascule automatique vers SMS
    const webhookRes = await notifications.app.inject({
      method: 'POST',
      url: '/v1/webhooks/whatsapp',
      payload: {
        provider_message_id: state.criticalNotifProviderMsgId,
        status: 'failed',
        error_detail: 'Recipient WhatsApp unreachable',
      },
    });
    assert.equal(webhookRes.statusCode, 200);
    const webhookBody = webhookRes.json();
    assert.equal(webhookBody.matched, true);
    assert.equal(webhookBody.fallback_channel, 'sms');
    assert.ok(webhookBody.fallback_log_id);

    // 6.5 RG-23 : Déduplication stricte (zéro doublon sur replay du même event_id)
    const duplicateDispatch = notifications.repository.handleDomainEvent(
      state.criticalIncidentEnvelope,
      quietNightDate
    );
    assert.equal(duplicateDispatch.createdLogs.length, 0);
    assert.equal(duplicateDispatch.skippedDuplicates, 1);

    // Vérification via GET /v1/notifications
    const notifListRes = await notifications.app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: bearer(actors.owner.accessToken),
    });
    assert.equal(notifListRes.statusCode, 200);
    const notifLogs = notifListRes.json().data;
    assert.ok(notifLogs.some((n) => n.channel === 'sms' && n.event_id === criticalEvent.event_id));
  });

  // ==========================================================================
  // PARCOURS 7 — Isolation Stricte Multi-Tenant (organization_id) sur les 7 Services
  // ==========================================================================
  it('Parcours 7 : Sécurité Multi-Tenant — zéro fuite cross-tenant organization_id sur tous les services', async () => {
    const tenantBHeaders = bearer(actors.tenantB.accessToken);

    // 7.1 projects-service : accès direct refusé (403) + liste isolée (0 projet de Tenant A)
    const projGet = await projects.app.inject({
      method: 'GET',
      url: `/v1/projects/${state.projectId}`,
      headers: tenantBHeaders,
    });
    assert.equal(projGet.statusCode, 403);

    const projList = await projects.app.inject({
      method: 'GET',
      url: '/v1/projects',
      headers: tenantBHeaders,
    });
    assert.equal(projList.statusCode, 200);
    assert.equal(projList.json().data.length, 0);

    // 7.2 journal-service : lecture journal & carte GeoJSON refusées (403)
    const journalGet = await journal.app.inject({
      method: 'GET',
      url: `/v1/projects/${state.projectId}/journal`,
      headers: tenantBHeaders,
    });
    assert.equal(journalGet.statusCode, 403);

    const journalMapGet = await journal.app.inject({
      method: 'GET',
      url: `/v1/projects/${state.projectId}/journal/map`,
      headers: tenantBHeaders,
    });
    assert.equal(journalMapGet.statusCode, 403);

    // 7.3 media-service : URL signée média d'un autre tenant refusée (403)
    const mediaGet = await media.app.inject({
      method: 'GET',
      url: `/v1/media/${state.mediaId}/url?variant=medium`,
      headers: tenantBHeaders,
    });
    assert.equal(mediaGet.statusCode, 403);

    // 7.4 chat-service : canaux et messages d'un autre tenant refusés (403)
    const chatChannelsGet = await chat.app.inject({
      method: 'GET',
      url: `/v1/projects/${state.projectId}/channels`,
      headers: tenantBHeaders,
    });
    assert.equal(chatChannelsGet.statusCode, 403);

    const chatMessagesGet = await chat.app.inject({
      method: 'GET',
      url: `/v1/channels/${state.generalChannelId}/messages`,
      headers: tenantBHeaders,
    });
    assert.equal(chatMessagesGet.statusCode, 403);

    // 7.5 documents-service : preview KYC et rapport PDF d'un autre tenant refusés (403)
    const kycPreviewGet = await documents.app.inject({
      method: 'GET',
      url: `/v1/kyc-documents/${state.kycDocId}/preview-url`,
      headers: tenantBHeaders,
    });
    assert.equal(kycPreviewGet.statusCode, 403);

    const reportGet = await documents.app.inject({
      method: 'GET',
      url: `/v1/reports/${state.reportId}`,
      headers: tenantBHeaders,
    });
    assert.equal(reportGet.statusCode, 403);

    // 7.6 notifications-service : aucune notification de Tenant A visible par Tenant B
    const notifGet = await notifications.app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: tenantBHeaders,
    });
    assert.equal(notifGet.statusCode, 200);
    const tenantBNotifs = notifGet.json().data;
    assert.equal(
      tenantBNotifs.filter((n) => n.organization_id === actors.owner.organizationId).length,
      0
    );

    // 7.7 identity-service : ajout membre sur organisation d'un autre tenant refusé (403)
    const orgMemberAttempt = await identity.app.inject({
      method: 'POST',
      url: `/v1/organizations/${actors.owner.organizationId}/members`,
      headers: tenantBHeaders,
      payload: { user_id: actors.tenantB.userId, role: 'admin' },
    });
    assert.equal(orgMemberAttempt.statusCode, 403);
  });
});
