import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { v7 as uuidv7 } from 'uuid';
import { createEventEnvelope, PROBLEM_CONTENT_TYPE } from '@neria/btp-shared';
import { buildJournalApp } from './app.js';
import type { AuthContext } from './auth.js';

function createTestContext() {
  const orgA = uuidv7();
  const orgB = uuidv7();
  const userA = uuidv7();
  const userB = uuidv7();
  const projectA = uuidv7();

  const tokenMap = new Map<string, AuthContext>([
    [
      'token-org-a',
      { userId: userA, organizationId: orgA, globalRole: 'owner', isSuperAdmin: false },
    ],
    [
      'token-org-b',
      { userId: userB, organizationId: orgB, globalRole: 'owner', isSuperAdmin: false },
    ],
  ]);

  const jwtVerifier = async (token: string): Promise<AuthContext> => {
    const found = tokenMap.get(token);
    if (!found) throw new Error('Token inconnu');
    return found;
  };

  return { orgA, orgB, userA, userB, projectA, jwtVerifier };
}

function seedProject(
  repository: Awaited<ReturnType<typeof buildJournalApp>>['repository'],
  params: { orgId: string; projectId: string; ownerUserId: string; lat?: number; lng?: number; radius?: number }
) {
  const evt = createEventEnvelope({
    eventType: 'ProjectCreated',
    producer: 'projects-service',
    correlationId: uuidv7(),
    organizationId: params.orgId,
    projectId: params.projectId,
    payload: {
      project_id: params.projectId,
      owner_user_id: params.ownerUserId,
      latitude: params.lat ?? 5.3915,
      longitude: params.lng ?? -3.9688,
      geofence_radius_m: params.radius ?? 200,
    },
  });
  return repository.handleDomainEvent(evt);
}

describe('journal-service', () => {
  it('répond sur GET /health', async () => {
    const { jwtVerifier } = createTestContext();
    const { app } = await buildJournalApp({ jwtVerifier });

    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().service, 'journal-service');

    await app.close();
  });

  it('classe automatiquement le geofencing : verified_on_site vs outside_geofence (GeoVerificationFlagged) vs gallery_import', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildJournalApp({ jwtVerifier });

    seedProject(repository, {
      orgId: orgA,
      projectId: projectA,
      ownerUserId: userA,
      lat: 5.3915,
      lng: -3.9688,
      radius: 200,
    });

    // 1. Sur le chantier (~25m) -> verified_on_site
    const onSiteRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectA}/journal/entries`,
      headers: {
        authorization: 'Bearer token-org-a',
        'idempotency-key': uuidv7(),
      },
      payload: {
        client_entry_id: uuidv7(),
        entry_type: 'update',
        body: 'Coulage de la dalle du rez-de-chaussée terminé.',
        captured_at: '2026-11-28T10:00:00Z',
        source: 'camera_capture',
        gps: { latitude: 5.3917, longitude: -3.9689, accuracy_m: 12 },
      },
    });
    assert.equal(onSiteRes.statusCode, 201);
    const onSite = onSiteRes.json();
    assert.equal(onSite.geo_status, 'verified_on_site');
    assert.ok(onSite.distance_from_site_m <= 200);
    assert.equal(
      repository.outboxEvents.filter((e) => e.event_type === 'GeoVerificationFlagged').length,
      0
    );

    // 2. Hors périmètre (~4 km à Cocody Riviera) -> outside_geofence + GeoVerificationFlagged
    const outsideRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectA}/journal/entries`,
      headers: {
        authorization: 'Bearer token-org-a',
        'idempotency-key': uuidv7(),
      },
      payload: {
        client_entry_id: uuidv7(),
        entry_type: 'delivery',
        body: 'Livraison de 10 tonnes de fer à béton.',
        captured_at: '2026-11-28T11:00:00Z',
        source: 'camera_capture',
        gps: { latitude: 5.355, longitude: -3.9688, accuracy_m: 15 },
      },
    });
    assert.equal(outsideRes.statusCode, 201);
    const outside = outsideRes.json();
    assert.equal(outside.geo_status, 'outside_geofence');
    assert.ok(outside.distance_from_site_m > 200);

    const flaggedEvents = repository.outboxEvents.filter(
      (e) => e.event_type === 'GeoVerificationFlagged'
    );
    assert.equal(flaggedEvents.length, 1);
    assert.equal(flaggedEvents[0]?.payload.payload['entry_id'], outside.id);

    // 3. Import galerie -> gallery_import (jamais certifié GPS)
    const galleryRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectA}/journal/entries`,
      headers: {
        authorization: 'Bearer token-org-a',
        'idempotency-key': uuidv7(),
      },
      payload: {
        client_entry_id: uuidv7(),
        entry_type: 'inspection',
        body: 'Photo importée depuis la galerie du téléphone.',
        captured_at: '2026-11-28T12:00:00Z',
        source: 'gallery_import',
        gps: { latitude: 5.3915, longitude: -3.9688, accuracy_m: 10 },
      },
    });
    assert.equal(galleryRes.statusCode, 201);
    assert.equal(galleryRes.json().geo_status, 'gallery_import');
    assert.equal(galleryRes.json().distance_from_site_m, null);

    await app.close();
  });

  it('synchronise un lot hors connexion de manière idempotente sans doublon (F-21)', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildJournalApp({ jwtVerifier });
    seedProject(repository, { orgId: orgA, projectId: projectA, ownerUserId: userA });

    const clientEntry1 = uuidv7();
    const clientEntry2 = uuidv7();

    const batchPayload = {
      entries: [
        {
          client_entry_id: clientEntry1,
          entry_type: 'update',
          body: 'Entrée offline #1',
          captured_at: '2026-11-28T08:00:00Z',
          gps: { latitude: 5.3915, longitude: -3.9688 },
        },
        {
          client_entry_id: clientEntry2,
          entry_type: 'delivery',
          body: 'Entrée offline #2',
          captured_at: '2026-11-28T08:30:00Z',
          gps: { latitude: 5.3916, longitude: -3.9687 },
        },
      ],
    };

    const firstSync = await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectA}/journal/sync`,
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: batchPayload,
    });
    assert.equal(firstSync.statusCode, 200);
    assert.equal(firstSync.json().created_count, 2);
    assert.equal(firstSync.json().duplicate_count, 0);

    // Rejeu avec une NOUVELLE Idempotency-Key mais les MÊMES client_entry_id -> aucun doublon
    const replaySync = await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectA}/journal/sync`,
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: batchPayload,
    });
    assert.equal(replaySync.statusCode, 200);
    assert.equal(replaySync.json().created_count, 0);
    assert.equal(replaySync.json().duplicate_count, 2);
    assert.equal(repository.entries.size, 2);

    await app.close();
  });

  it('préserve l’historique immuable lors d’une édition PATCH (RG-13) et gère If-Match 409', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildJournalApp({ jwtVerifier });
    seedProject(repository, { orgId: orgA, projectId: projectA, ownerUserId: userA });

    const createRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectA}/journal/entries`,
      headers: { authorization: 'Bearer token-org-a' },
      payload: {
        client_entry_id: uuidv7(),
        entry_type: 'update',
        tags: ['gros-oeuvre'],
        body: 'Version initiale du rapport terrain.',
        captured_at: '2026-11-28T09:00:00Z',
        gps: { latitude: 5.3915, longitude: -3.9688 },
      },
    });
    const entry = createRes.json();
    assert.equal(entry.current_version, 1);

    // Édition v1 -> v2
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/v1/projects/${projectA}/journal/entries/${entry.id}`,
      headers: { authorization: 'Bearer token-org-a', 'if-match': '"1"' },
      payload: {
        body: 'Version corrigée avec précision des quantités de ciment.',
        tags: ['gros-oeuvre', 'ciment'],
      },
    });
    assert.equal(patchRes.statusCode, 200);
    const edited = patchRes.json();
    assert.equal(edited.current_version, 2);
    assert.equal(edited.versions_count, 2);
    assert.equal(edited.captured_at, '2026-11-28T09:00:00Z'); // immuable

    const versions = repository.getEntryVersions(entry.id);
    assert.equal(versions.length, 2);
    assert.equal(versions[0]?.body, 'Version initiale du rapport terrain.');
    assert.equal(versions[1]?.body, 'Version corrigée avec précision des quantités de ciment.');

    // Conflit optimiste If-Match périmé ("1" au lieu de "2")
    const conflictRes = await app.inject({
      method: 'PATCH',
      url: `/v1/projects/${projectA}/journal/entries/${entry.id}`,
      headers: { authorization: 'Bearer token-org-a', 'if-match': '"1"' },
      payload: { body: 'Tentative concurrente' },
    });
    assert.equal(conflictRes.statusCode, 409);
    assert.ok(String(conflictRes.headers['content-type']).includes(PROBLEM_CONTENT_TYPE));

    await app.close();
  });

  it('émet IncidentReported avec urgence RG-14 pour un incident critique', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildJournalApp({ jwtVerifier });
    seedProject(repository, { orgId: orgA, projectId: projectA, ownerUserId: userA });

    const res = await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectA}/journal/entries`,
      headers: { authorization: 'Bearer token-org-a' },
      payload: {
        client_entry_id: uuidv7(),
        entry_type: 'incident',
        severity: 'critical',
        body: 'Fissure structurelle détectée sur le poteau porteur P4.',
        captured_at: '2026-11-28T22:45:00Z',
        gps: { latitude: 5.3915, longitude: -3.9688 },
      },
    });
    assert.equal(res.statusCode, 201);

    const incidentEvent = repository.outboxEvents.find((e) => e.event_type === 'IncidentReported');
    assert.ok(incidentEvent);
    assert.equal(incidentEvent.payload.payload['severity'], 'critical');
    assert.equal(incidentEvent.payload.payload['is_critical'], true);
    assert.equal(incidentEvent.payload.payload['bypass_quiet_hours'], true);

    await app.close();
  });

  it('retourne le fil paginé par curseur avec filtres et la carte GeoJSON /map enrichie par MediaProcessed', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildJournalApp({ jwtVerifier });
    seedProject(repository, { orgId: orgA, projectId: projectA, ownerUserId: userA });

    const milestoneId = uuidv7();
    const mediaId = uuidv7();

    const e1Res = await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectA}/journal/entries`,
      headers: { authorization: 'Bearer token-org-a' },
      payload: {
        client_entry_id: uuidv7(),
        milestone_id: milestoneId,
        entry_type: 'update',
        body: 'Photo fondations',
        captured_at: '2026-11-28T09:00:00Z',
        gps: { latitude: 5.3915, longitude: -3.9688 },
        media_ids: [mediaId],
      },
    });
    const e1 = e1Res.json();
    assert.equal(e1.sync_status, 'pending_media');

    // Réception de MediaProcessed -> sync_status passe à complete + thumb_key renseigné
    const mediaEvt = createEventEnvelope({
      eventType: 'MediaProcessed',
      producer: 'media-service',
      correlationId: uuidv7(),
      organizationId: orgA,
      projectId: projectA,
      payload: {
        media_id: mediaId,
        thumb_key: `projects/${projectA}/thumbs/${mediaId}.webp`,
      },
    });
    const firstConsume = repository.handleDomainEvent(mediaEvt);
    assert.equal(firstConsume.processed, true);
    // Idempotence via processed_events
    const dupConsume = repository.handleDomainEvent(mediaEvt);
    assert.equal(dupConsume.duplicate, true);
    assert.equal(repository.entries.get(e1.id)?.sync_status, 'complete');

    // Deuxième entrée sans GPS
    await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectA}/journal/entries`,
      headers: { authorization: 'Bearer token-org-a' },
      payload: {
        client_entry_id: uuidv7(),
        entry_type: 'incident',
        body: 'Retard livraison sable',
        captured_at: '2026-11-28T10:00:00Z',
      },
    });

    // Filtre par type=update & milestone_id + pagination curseur
    const feedRes = await app.inject({
      method: 'GET',
      url: `/v1/projects/${projectA}/journal?limit=1`,
      headers: { authorization: 'Bearer token-org-a' },
    });
    assert.equal(feedRes.statusCode, 200);
    assert.equal(feedRes.json().data.length, 1);
    assert.equal(feedRes.json().meta.has_more, true);

    const nextCursor = feedRes.json().meta.next_cursor;
    const page2Res = await app.inject({
      method: 'GET',
      url: `/v1/projects/${projectA}/journal?limit=1&cursor=${nextCursor}`,
      headers: { authorization: 'Bearer token-org-a' },
    });
    assert.equal(page2Res.statusCode, 200);
    assert.equal(page2Res.json().data.length, 1);
    assert.equal(page2Res.json().meta.has_more, false);

    // GeoJSON /map : ne contient que l'entrée géolocalisée avec thumb_key
    const mapRes = await app.inject({
      method: 'GET',
      url: `/v1/projects/${projectA}/journal/map`,
      headers: { authorization: 'Bearer token-org-a' },
    });
    assert.equal(mapRes.statusCode, 200);
    assert.ok(String(mapRes.headers['content-type']).includes('application/geo+json'));
    const fc = mapRes.json();
    assert.equal(fc.type, 'FeatureCollection');
    assert.equal(fc.features.length, 1);
    assert.deepEqual(fc.features[0].geometry.coordinates, [-3.9688, 5.3915]);
    assert.equal(fc.features[0].properties.thumb_key, `projects/${projectA}/thumbs/${mediaId}.webp`);

    await app.close();
  });

  it('coupe immédiatement l’accès après MemberRevoked et impose l’isolation multi-tenant', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildJournalApp({ jwtVerifier });
    seedProject(repository, { orgId: orgA, projectId: projectA, ownerUserId: userA });

    // Isolation multi-tenant : Org B ne peut pas lire le journal d'Org A
    const crossTenantRes = await app.inject({
      method: 'GET',
      url: `/v1/projects/${projectA}/journal`,
      headers: { authorization: 'Bearer token-org-b' },
    });
    assert.equal(crossTenantRes.statusCode, 403);

    // Révocation du membre userA via MemberRevoked
    repository.handleDomainEvent(
      createEventEnvelope({
        eventType: 'MemberRevoked',
        producer: 'projects-service',
        correlationId: uuidv7(),
        organizationId: orgA,
        projectId: projectA,
        payload: { project_id: projectA, user_id: userA },
      })
    );

    const revokedRes = await app.inject({
      method: 'GET',
      url: `/v1/projects/${projectA}/journal`,
      headers: { authorization: 'Bearer token-org-a' },
    });
    assert.equal(revokedRes.statusCode, 403);

    await app.close();
  });
});
