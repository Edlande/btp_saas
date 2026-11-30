import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { v7 as uuidv7 } from 'uuid';
import { createEventEnvelope, PROBLEM_CONTENT_TYPE } from '@neria/btp-shared';
import { buildMediaApp } from './app.js';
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

function seedMember(
  repository: Awaited<ReturnType<typeof buildMediaApp>>['repository'],
  params: { orgId: string; projectId: string; userId: string }
) {
  return repository.handleDomainEvent(
    createEventEnvelope({
      eventType: 'MemberGranted',
      producer: 'projects-service',
      correlationId: uuidv7(),
      organizationId: params.orgId,
      projectId: params.projectId,
      payload: {
        project_id: params.projectId,
        user_id: params.userId,
        project_role: 'owner',
      },
    })
  );
}

describe('media-service', () => {
  it('répond sur GET /health', async () => {
    const { jwtVerifier } = createTestContext();
    const { app } = await buildMediaApp({ jwtVerifier });

    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().service, 'media-service');

    await app.close();
  });

  it('valide une session d’upload + SHA-256 conforme (RG-12), génère thumb/medium et émet MediaProcessed', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildMediaApp({ jwtVerifier });
    seedMember(repository, { orgId: orgA, projectId: projectA, userId: userA });

    const photoBytes = Buffer.from('binary-jpeg-preuve-chantier-cocody-2026');
    const expectedSha256 = createHash('sha256').update(photoBytes).digest('hex');

    const initRes = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: {
        authorization: 'Bearer token-org-a',
        'idempotency-key': uuidv7(),
      },
      payload: {
        project_id: projectA,
        context_type: 'journal',
        context_id: uuidv7(),
        media_type: 'photo',
        source: 'camera_capture',
        mime_type: 'image/jpeg',
        size_bytes: photoBytes.length,
        expected_sha256: expectedSha256,
        captured_at: '2026-11-28T10:15:00Z',
        gps: { latitude: 5.3915, longitude: -3.9688, accuracy_m: 10 },
      },
    });

    assert.equal(initRes.statusCode, 201);
    const session = initRes.json();
    assert.ok(session.upload_url.startsWith('https://'));
    assert.equal(session.compression_recommended, false);

    // Simule l'upload S3 du fichier original intact
    repository.storage.putObject(session.s3_key, photoBytes);

    const completeRes = await app.inject({
      method: 'POST',
      url: `/v1/media/uploads/${session.upload_session_id}/complete`,
      headers: { authorization: 'Bearer token-org-a' },
      payload: {},
    });

    assert.equal(completeRes.statusCode, 202);
    const completed = completeRes.json();
    assert.equal(completed.status, 'processed');
    assert.equal(completed.sha256_verified, true);
    assert.equal(completed.variants.length, 2);
    assert.deepEqual(
      completed.variants.map((v: { variant_name: string }) => v.variant_name),
      ['thumb', 'medium']
    );

    const processedEvt = repository.outboxEvents.find((e) => e.event_type === 'MediaProcessed');
    assert.ok(processedEvt);
    assert.equal(processedEvt.payload.payload['media_id'], session.media_id);

    // Récupération URL signée valide 15 min (900 s)
    const urlRes = await app.inject({
      method: 'GET',
      url: `/v1/media/${session.media_id}/url?variant=thumb`,
      headers: { authorization: 'Bearer token-org-a' },
    });
    assert.equal(urlRes.statusCode, 200);
    const signed = urlRes.json();
    assert.equal(signed.ttl_seconds, 900);
    assert.equal(signed.variant, 'thumb');
    assert.ok(signed.url.includes('/thumbs/'));

    await app.close();
  });

  it('rejette un média falsifié avec SHA-256 non conforme (422 + MediaRejected, RG-12)', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildMediaApp({ jwtVerifier });
    seedMember(repository, { orgId: orgA, projectId: projectA, userId: userA });

    const originalBytes = Buffer.from('photo-originale-sur-chantier');
    const tamperedBytes = Buffer.from('photo-alteree-en-transit');
    const expectedSha256 = createHash('sha256').update(originalBytes).digest('hex');

    const initRes = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: 'Bearer token-org-a' },
      payload: {
        project_id: projectA,
        context_type: 'journal',
        context_id: uuidv7(),
        media_type: 'photo',
        source: 'camera_capture',
        mime_type: 'image/jpeg',
        size_bytes: originalBytes.length,
        expected_sha256: expectedSha256,
      },
    });
    assert.equal(initRes.statusCode, 201);
    const session = initRes.json();

    // Un attaquant ou une corruption uploade un contenu différent
    repository.storage.putObject(session.s3_key, tamperedBytes);

    const completeRes = await app.inject({
      method: 'POST',
      url: `/v1/media/uploads/${session.upload_session_id}/complete`,
      headers: { authorization: 'Bearer token-org-a' },
      payload: {},
    });

    assert.equal(completeRes.statusCode, 422);
    assert.ok(String(completeRes.headers['content-type']).includes(PROBLEM_CONTENT_TYPE));
    assert.equal(repository.assets.get(session.media_id)?.status, 'rejected');

    const rejectedEvt = repository.outboxEvents.find((e) => e.event_type === 'MediaRejected');
    assert.ok(rejectedEvt);
    assert.equal(rejectedEvt.payload.payload['reason'], 'sha256_mismatch');

    await app.close();
  });

  it('rejette les vidéos de plus de 60 secondes (RG-11) et les types MIME non autorisés', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildMediaApp({ jwtVerifier });
    seedMember(repository, { orgId: orgA, projectId: projectA, userId: userA });

    const dummyHash = 'a'.repeat(64);

    // Vidéo de 75 secondes -> 422
    const longVideoRes = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: 'Bearer token-org-a' },
      payload: {
        project_id: projectA,
        context_type: 'journal',
        context_id: uuidv7(),
        media_type: 'video',
        source: 'camera_capture',
        mime_type: 'video/mp4',
        size_bytes: 5_000_000,
        duration_seconds: 75,
        expected_sha256: dummyHash,
      },
    });
    assert.equal(longVideoRes.statusCode, 422);

    // MIME non autorisé (application/x-msdownload) -> 422
    const badMimeRes = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: 'Bearer token-org-a' },
      payload: {
        project_id: projectA,
        context_type: 'journal',
        context_id: uuidv7(),
        media_type: 'photo',
        source: 'gallery_import',
        mime_type: 'application/x-msdownload',
        size_bytes: 1024,
        expected_sha256: dummyHash,
      },
    });
    assert.equal(badMimeRes.statusCode, 422);

    await app.close();
  });

  it('refuse l’URL signée 15 min après MemberRevoked et en inter-tenant', async () => {
    const { orgA, userA, projectA, jwtVerifier } = createTestContext();
    const { app, repository } = await buildMediaApp({ jwtVerifier });
    seedMember(repository, { orgId: orgA, projectId: projectA, userId: userA });

    const bytes = Buffer.from('photo-chantier-acces-controle');
    const sha = createHash('sha256').update(bytes).digest('hex');

    const initRes = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: 'Bearer token-org-a' },
      payload: {
        project_id: projectA,
        context_type: 'journal',
        context_id: uuidv7(),
        media_type: 'photo',
        source: 'camera_capture',
        mime_type: 'image/webp',
        size_bytes: bytes.length,
        expected_sha256: sha,
      },
    });
    const session = initRes.json();
    repository.storage.putObject(session.s3_key, bytes);

    await app.inject({
      method: 'POST',
      url: `/v1/media/uploads/${session.upload_session_id}/complete`,
      headers: { authorization: 'Bearer token-org-a' },
      payload: {},
    });

    // Inter-tenant (Org B) -> 403 Forbidden
    const crossTenantRes = await app.inject({
      method: 'GET',
      url: `/v1/media/${session.media_id}/url?variant=original`,
      headers: { authorization: 'Bearer token-org-b' },
    });
    assert.equal(crossTenantRes.statusCode, 403);

    // Révocation immédiate via MemberRevoked -> 403 Forbidden
    const revokeEvt = createEventEnvelope({
      eventType: 'MemberRevoked',
      producer: 'projects-service',
      correlationId: uuidv7(),
      organizationId: orgA,
      projectId: projectA,
      payload: { project_id: projectA, user_id: userA },
    });
    const r1 = repository.handleDomainEvent(revokeEvt);
    assert.equal(r1.processed, true);
    const r2 = repository.handleDomainEvent(revokeEvt);
    assert.equal(r2.duplicate, true);

    const revokedRes = await app.inject({
      method: 'GET',
      url: `/v1/media/${session.media_id}/url?variant=medium`,
      headers: { authorization: 'Bearer token-org-a' },
    });
    assert.equal(revokedRes.statusCode, 403);

    await app.close();
  });
});
