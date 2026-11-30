import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { v7 as uuidv7 } from 'uuid';
import { buildDocumentsApp } from './app.js';
import type { AuthContext } from './auth.js';
import { KYC_PREVIEW_TTL_SECONDS, LEGAL_INTERMEDIARY_DISCLAIMER } from './domain/security.js';

function createMockVerifier(users: Record<string, AuthContext>) {
  return async (token: string): Promise<AuthContext> => {
    const found = users[token];
    if (!found) throw new Error('Token inconnu');
    return found;
  };
}

const VALID_SHA256 = 'a'.repeat(64);

describe('documents-service', () => {
  it('gère le dépôt KYC chiffré AES-256 + ClamAV, URL présignée 5 min avec filigrane dynamique et audit obligatoire', async () => {
    const orgId = uuidv7();
    const ownerId = uuidv7();
    const otherUserId = uuidv7();
    const adminId = uuidv7();

    const { app, repository } = await buildDocumentsApp({
      jwtVerifier: createMockVerifier({
        owner: {
          userId: ownerId,
          organizationId: orgId,
          globalRole: 'owner',
          isSuperAdmin: false,
          fullName: 'Awa Koné',
        },
        other: {
          userId: otherUserId,
          organizationId: orgId,
          globalRole: 'professional',
          isSuperAdmin: false,
          fullName: 'Autre Membre',
        },
        admin: {
          userId: adminId,
          organizationId: orgId,
          globalRole: 'super_admin',
          isSuperAdmin: true,
          fullName: 'Fondateur Neria',
        },
      }),
    });

    // 1. Dépôt d'un ACD propre
    const submitRes = await app.inject({
      method: 'POST',
      url: '/v1/kyc-documents',
      headers: { authorization: 'Bearer owner' },
      payload: {
        document_kind: 'acd',
        title: 'ACD Parcelle 42 Cocody',
        mime_type: 'application/pdf',
        size_bytes: 256_000,
        expected_sha256: VALID_SHA256,
      },
    });
    assert.equal(submitRes.statusCode, 201);
    const submitted = submitRes.json();
    assert.equal(submitted.document.antivirus_status, 'clean');
    assert.equal(submitted.document.verification_status, 'pending_review');
    assert.equal(submitted.document.encryption_algorithm, 'AES-256-GCM');
    assert.ok(repository.outboxEvents.some((e) => e.event_type === 'KycDocumentSubmitted'));

    // 2. Prévisualisation par le propriétaire -> URL 5 min + filigrane + audit
    const previewRes = await app.inject({
      method: 'GET',
      url: `/v1/kyc-documents/${submitted.document.id}/preview-url`,
      headers: { authorization: 'Bearer owner' },
    });
    assert.equal(previewRes.statusCode, 200);
    const preview = previewRes.json();
    assert.equal(preview.ttl_seconds, KYC_PREVIEW_TTL_SECONDS);
    assert.match(preview.watermark_text, /^CONFIDENTIEL NERIA · Consulté par Awa Koné · /);
    assert.ok(preview.audit_id);

    const previewAudits = repository.accessAuditLogs.filter(
      (a) => a.kyc_document_id === submitted.document.id && a.action === 'preview_url_generated'
    );
    assert.equal(previewAudits.length, 1);
    assert.equal(previewAudits[0]?.watermark_text, preview.watermark_text);

    // 3. Un autre membre de la même org ne peut pas voir le KYC confidentiel -> 403
    const otherPreview = await app.inject({
      method: 'GET',
      url: `/v1/kyc-documents/${submitted.document.id}/preview-url`,
      headers: { authorization: 'Bearer other' },
    });
    assert.equal(otherPreview.statusCode, 403);

    // 4. Dépôt d'un fichier infecté EICAR -> quarantaine immédiate + prévisualisation 409
    const infectedRes = await app.inject({
      method: 'POST',
      url: '/v1/kyc-documents',
      headers: { authorization: 'Bearer owner' },
      payload: {
        document_kind: 'national_id',
        title: 'infected_cni.pdf',
        mime_type: 'application/pdf',
        size_bytes: 12_000,
        expected_sha256: VALID_SHA256,
      },
    });
    assert.equal(infectedRes.statusCode, 201);
    assert.equal(infectedRes.json().document.verification_status, 'quarantined');

    const quarantinedPreview = await app.inject({
      method: 'GET',
      url: `/v1/kyc-documents/${infectedRes.json().document.id}/preview-url`,
      headers: { authorization: 'Bearer admin' },
    });
    assert.equal(quarantinedPreview.statusCode, 409);

    await app.close();
  });

  it('restreint la revue KYC au Super-Admin (403 pour non-admin, 200 pour super_admin + KycDocumentReviewed)', async () => {
    const orgId = uuidv7();
    const ownerId = uuidv7();
    const adminId = uuidv7();

    const { app, repository } = await buildDocumentsApp({
      jwtVerifier: createMockVerifier({
        owner: { userId: ownerId, organizationId: orgId, globalRole: 'owner', isSuperAdmin: false },
        admin: {
          userId: adminId,
          organizationId: orgId,
          globalRole: 'super_admin',
          isSuperAdmin: true,
          fullName: 'Fondateur Neria',
        },
      }),
    });

    const submitRes = await app.inject({
      method: 'POST',
      url: '/v1/kyc-documents',
      headers: { authorization: 'Bearer owner' },
      payload: {
        document_kind: 'land_title',
        title: 'Titre Foncier 889',
        mime_type: 'application/pdf',
        size_bytes: 512_000,
        expected_sha256: VALID_SHA256,
      },
    });
    const kycId = submitRes.json().document.id;

    // Non-admin -> 403 sur GET et POST review
    const forbiddenList = await app.inject({
      method: 'GET',
      url: '/v1/admin/kyc-documents',
      headers: { authorization: 'Bearer owner' },
    });
    assert.equal(forbiddenList.statusCode, 403);

    const forbiddenReview = await app.inject({
      method: 'POST',
      url: `/v1/admin/kyc-documents/${kycId}/review`,
      headers: { authorization: 'Bearer owner' },
      payload: { decision: 'approved' },
    });
    assert.equal(forbiddenReview.statusCode, 403);

    // Super-Admin -> 200 + Outbox KycDocumentReviewed
    const okList = await app.inject({
      method: 'GET',
      url: '/v1/admin/kyc-documents?verification_status=pending_review',
      headers: { authorization: 'Bearer admin' },
    });
    assert.equal(okList.statusCode, 200);
    assert.equal(okList.json().data.length, 1);

    const okReview = await app.inject({
      method: 'POST',
      url: `/v1/admin/kyc-documents/${kycId}/review`,
      headers: { authorization: 'Bearer admin' },
      payload: { decision: 'approved' },
    });
    assert.equal(okReview.statusCode, 200);
    assert.equal(okReview.json().verification_status, 'approved');
    assert.equal(okReview.json().reviewed_by_admin_id, adminId);
    assert.ok(repository.outboxEvents.some((e) => e.event_type === 'KycDocumentReviewed'));

    await app.close();
  });

  it('génère des rapports mensuels PDF sur instantané figé immuable (RG-50, RG-51, mention Intermédiaire technologique pur)', async () => {
    const orgId = uuidv7();
    const projectId = uuidv7();
    const ownerId = uuidv7();
    const milestoneId = uuidv7();

    const { app, repository } = await buildDocumentsApp({
      jwtVerifier: createMockVerifier({
        owner: { userId: ownerId, organizationId: orgId, globalRole: 'owner', isSuperAdmin: false },
      }),
    });

    repository.upsertLocalMember({
      project_id: projectId,
      user_id: ownerId,
      organization_id: orgId,
      full_name: 'Kouassi Konan',
      project_role: 'owner',
      revoked_at: null,
    });
    repository.upsertLocalMilestone({
      milestone_id: milestoneId,
      organization_id: orgId,
      project_id: projectId,
      title: 'Fondations',
      weight_pct: 50,
      progress_pct: 100,
      status: 'validated',
    });
    repository.upsertLocalBudget({
      project_id: projectId,
      organization_id: orgId,
      planned_budget_fcfa: 45_000_000,
      spent_fcfa: 15_000_000,
    });

    const genRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${projectId}/reports`,
      headers: { authorization: 'Bearer owner' },
      payload: {
        period_start: '2026-11-01',
        period_end: '2026-11-30',
      },
    });
    assert.equal(genRes.statusCode, 202);
    const report = genRes.json();
    assert.equal(report.legal_disclaimer, LEGAL_INTERMEDIARY_DISCLAIMER);
    assert.match(report.legal_disclaimer, /Intermédiaire technologique pur/);
    assert.equal(report.snapshot_json.budget_summary.spent_fcfa, 15_000_000);

    // RG-50 : une modification ultérieure des données locales ne doit PAS altérer le snapshot figé
    repository.upsertLocalBudget({
      project_id: projectId,
      organization_id: orgId,
      planned_budget_fcfa: 45_000_000,
      spent_fcfa: 30_000_000,
    });

    const getRes = await app.inject({
      method: 'GET',
      url: `/v1/reports/${report.id}`,
      headers: { authorization: 'Bearer owner' },
    });
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.json().report.snapshot_json.budget_summary.spent_fcfa, 15_000_000);
    assert.ok(getRes.json().pdf_url);

    // RG-51 : partage immuable + Outbox ReportShared
    const shareRes = await app.inject({
      method: 'POST',
      url: `/v1/reports/${report.id}/share`,
      headers: { authorization: 'Bearer owner' },
    });
    assert.equal(shareRes.statusCode, 201);
    assert.equal(shareRes.json().immutable, true);
    assert.ok(shareRes.json().share_url.includes(report.id));
    assert.ok(repository.outboxEvents.some((e) => e.event_type === 'ReportShared'));

    await app.close();
  });
});
