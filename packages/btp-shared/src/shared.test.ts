import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  haversineDistanceMeters,
  classifyGeofence,
  ProblemPresets,
  PROBLEM_CONTENT_TYPE,
  buildOutboxRecord,
  buildRoutingKey,
  applyOrganizationScopeToArgs,
  assertTenantAccess,
  FcfaAmountSchema,
  EventEnvelopeSchema,
  LegalConsentRequestSchema,
} from './index.js';

describe('@neria/btp-shared — Haversine & Geofencing', () => {
  const siteAbidjan = {
    latitude: 5.359952,
    longitude: -4.008256,
    geofence_radius_m: 200,
  };

  it('calcule une distance proche de 0 m pour le même point', () => {
    const dist = haversineDistanceMeters(
      siteAbidjan.latitude,
      siteAbidjan.longitude,
      siteAbidjan.latitude,
      siteAbidjan.longitude
    );
    assert.equal(dist, 0);
  });

  it('classe une prise de vue dans le rayon comme verified_on_site', () => {
    const result = classifyGeofence({
      site: siteAbidjan,
      capture: { latitude: 5.3605, longitude: -4.0082, accuracy_m: 12 },
      source: 'camera_capture',
    });
    assert.equal(result.geo_status, 'verified_on_site');
    assert.equal(result.flagged, false);
    assert.ok(result.distance_from_site_m !== null && result.distance_from_site_m < 200);
  });

  it('classe une prise de vue éloignée comme outside_geofence et flagged', () => {
    const result = classifyGeofence({
      site: siteAbidjan,
      capture: { latitude: 5.37, longitude: -4.02, accuracy_m: 15 },
      source: 'camera_capture',
    });
    assert.equal(result.geo_status, 'outside_geofence');
    assert.equal(result.flagged, true);
    assert.ok(result.distance_from_site_m !== null && result.distance_from_site_m > 200);
  });

  it('classe une image galerie comme gallery_import même avec GPS', () => {
    const result = classifyGeofence({
      site: siteAbidjan,
      capture: { latitude: 5.359952, longitude: -4.008256 },
      source: 'gallery_import',
    });
    assert.equal(result.geo_status, 'gallery_import');
    assert.equal(result.flagged, true);
  });
});

describe('@neria/btp-shared — RFC 9457 Problem JSON', () => {
  it('produit une erreur de validation RFC 9457 en français', () => {
    const problem = ProblemPresets.validationError(
      'La somme des poids des jalons doit être égale à 100 %.',
      '019372a1-8c3e-7f00-9c12-4a2b1c9d0001',
      { milestones: ['La somme actuelle est de 95 %.'] }
    );
    assert.equal(PROBLEM_CONTENT_TYPE, 'application/problem+json');
    assert.equal(problem.status, 422);
    assert.equal(problem.title, 'Données invalides');
    assert.equal(problem.errors?.['milestones']?.[0], 'La somme actuelle est de 95 %.');
  });
});

describe('@neria/btp-shared — Outbox & Event Envelope', () => {
  it('génère un enregistrement outbox valide avec UUID v7 et clé de routage normalisée', () => {
    const record = buildOutboxRecord({
      domain: 'journal',
      eventType: 'GeoVerificationFlagged',
      producer: 'journal-service',
      correlationId: '019372a1-8c3e-7f00-9c12-4a2b1c9d0001',
      organizationId: '01937000-0000-7000-8000-000000000010',
      projectId: '01937100-0000-7000-8000-000000000042',
      payload: { geo_status: 'outside_geofence', distance_from_site_m: 450 },
    });

    assert.equal(record.routing_key, buildRoutingKey('journal', 'GeoVerificationFlagged', 1));
    assert.equal(record.published_at, null);
    const parsed = EventEnvelopeSchema.safeParse(record.payload);
    assert.equal(parsed.success, true);
  });
});

describe('@neria/btp-shared — Multi-Tenant Scope & Zod Schemas', () => {
  it('injecte organization_id sur findMany et create', () => {
    const orgId = '01937000-0000-7000-8000-000000000010';
    const findArgs = applyOrganizationScopeToArgs('findMany', { where: { status: 'active' } }, orgId);
    assert.deepEqual(findArgs['where'], { status: 'active', organization_id: orgId });

    const createArgs = applyOrganizationScopeToArgs('create', { data: { name: 'Villa Cocody' } }, orgId);
    assert.deepEqual(createArgs['data'], { name: 'Villa Cocody', organization_id: orgId });
  });

  it('bloque un accès inter-tenant sauf pour super_admin', () => {
    assert.throws(() =>
      assertTenantAccess(
        { organizationId: 'org-a', userId: 'user-1', isSuperAdmin: false },
        'org-b'
      )
    );
    assert.doesNotThrow(() =>
      assertTenantAccess(
        { organizationId: 'org-a', userId: 'admin-1', isSuperAdmin: true },
        'org-b'
      )
    );
  });

  it('valide les montants FCFA entiers et les consentements CGU', () => {
    assert.equal(FcfaAmountSchema.safeParse(1500000).success, true);
    assert.equal(FcfaAmountSchema.safeParse(1500.5).success, false);
    assert.equal(
      LegalConsentRequestSchema.safeParse({
        document_type: 'cgu_intermediary',
        document_version: '2026.11-v1',
        accepted: true,
      }).success,
      true
    );
  });
});
