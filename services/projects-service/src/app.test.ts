import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { v7 as uuidv7 } from 'uuid';
import { PROBLEM_CONTENT_TYPE } from '@neria/btp-shared';
import { buildProjectsApp } from './app.js';
import type { AuthContext } from './auth.js';
import {
  computeWeightedProgress,
  SYSTEM_MILESTONE_TEMPLATES,
  validateMilestoneWeightsSum,
} from './domain/templates.js';

function createTestTokens() {
  const orgA = uuidv7();
  const orgB = uuidv7();
  const userA = uuidv7();
  const userB = uuidv7();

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

  return { orgA, orgB, userA, userB, jwtVerifier };
}

describe('projects-service', () => {
  it('garantit que tous les gabarits (villa, immeuble, renovation) ont une somme des poids = 100 %', async () => {
    const { jwtVerifier } = createTestTokens();
    const { app } = await buildProjectsApp({ jwtVerifier });

    for (const tpl of SYSTEM_MILESTONE_TEMPLATES) {
      assert.equal(
        validateMilestoneWeightsSum(tpl.items),
        true,
        `Le modèle ${tpl.code} doit totaliser 100 %`
      );
    }

    const res = await app.inject({
      method: 'GET',
      url: '/v1/milestone-templates',
      headers: { authorization: 'Bearer token-org-a' },
    });
    assert.equal(res.statusCode, 200);
    const codes = res.json().data.map((t: { code: string }) => t.code);
    assert.deepEqual(codes, ['villa', 'immeuble', 'renovation']);

    // Vérification directe du calcul pondéré RG-02
    assert.equal(
      computeWeightedProgress([
        { weight_pct: 40, progress_pct: 100 },
        { weight_pct: 60, progress_pct: 50 },
      ]),
      70
    );

    await app.close();
  });

  it('gère la création de projet, le calcul pondéré RG-02, et les conflits If-Match 409', async () => {
    const { jwtVerifier } = createTestTokens();
    const { app, repository } = await buildProjectsApp({ jwtVerifier });

    const createRes = await app.inject({
      method: 'POST',
      url: '/v1/projects',
      headers: {
        authorization: 'Bearer token-org-a',
        'idempotency-key': uuidv7(),
      },
      payload: {
        name: 'Villa Cocody Angré',
        construction_type: 'villa',
        city: 'Abidjan',
        commune: 'Cocody',
        latitude: 5.3915,
        longitude: -3.9688,
        geofence_radius_m: 200,
        planned_budget_fcfa: 45000000,
      },
    });
    assert.equal(createRes.statusCode, 201);
    const created = createRes.json();
    assert.equal(created.global_progress_pct, 0);
    assert.equal(created.milestones.length, 7);

    // Vérifier événement Outbox ProjectCreated
    assert.ok(repository.outboxEvents.some((e) => e.event_type === 'ProjectCreated'));

    const firstMilestone = created.milestones[0]; // weight_pct = 8
    const secondMilestone = created.milestones[1]; // weight_pct = 15

    // Mise à jour jalon #1 à 100% avec If-Match = "1"
    const m1Res = await app.inject({
      method: 'PATCH',
      url: `/v1/projects/${created.id}/milestones/${firstMilestone.id}`,
      headers: {
        authorization: 'Bearer token-org-a',
        'if-match': '"1"',
      },
      payload: { progress_pct: 100, status: 'completed' },
    });
    assert.equal(m1Res.statusCode, 200);
    assert.equal(m1Res.json().version, 2);
    assert.equal(m1Res.json().project_global_progress_pct, 8);

    // Conflit optimiste If-Match périmé ("1" au lieu de "2") -> 409 Conflict
    const conflictRes = await app.inject({
      method: 'PATCH',
      url: `/v1/projects/${created.id}/milestones/${firstMilestone.id}`,
      headers: {
        authorization: 'Bearer token-org-a',
        'if-match': '"1"',
      },
      payload: { progress_pct: 50 },
    });
    assert.equal(conflictRes.statusCode, 409);
    assert.ok(conflictRes.headers['content-type']?.includes(PROBLEM_CONTENT_TYPE));

    // Mise à jour jalon #2 (weight 15) à 50% -> avancement global = 8 + 7.5 = 15.5%
    const m2Res = await app.inject({
      method: 'PATCH',
      url: `/v1/projects/${created.id}/milestones/${secondMilestone.id}`,
      headers: {
        authorization: 'Bearer token-org-a',
        'if-match': '1',
      },
      payload: { progress_pct: 50, status: 'in_progress' },
    });
    assert.equal(m2Res.statusCode, 200);
    assert.equal(m2Res.json().project_global_progress_pct, 15.5);

    // Mise à jour localisation + ProjectLocationUpdated
    const locRes = await app.inject({
      method: 'PATCH',
      url: `/v1/projects/${created.id}/location`,
      headers: {
        authorization: 'Bearer token-org-a',
        'if-match': '"1"',
      },
      payload: { latitude: 5.392, longitude: -3.969, geofence_radius_m: 250 },
    });
    assert.equal(locRes.statusCode, 200);
    assert.equal(locRes.json().version, 2);
    assert.ok(repository.outboxEvents.some((e) => e.event_type === 'ProjectLocationUpdated'));

    await app.close();
  });

  it('impose un motif obligatoire sur contestation de jalon (RG-06) et émet MemberRevoked (RG-41)', async () => {
    const { jwtVerifier } = createTestTokens();
    const { app, repository } = await buildProjectsApp({ jwtVerifier });

    const createRes = await app.inject({
      method: 'POST',
      url: '/v1/projects',
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: {
        name: 'Rénovation Plateau',
        construction_type: 'renovation',
        city: 'Abidjan',
        latitude: 5.32,
        longitude: -4.02,
        planned_budget_fcfa: 12000000,
      },
    });
    const project = createRes.json();
    const milestoneId = project.milestones[0].id;

    // Contestation sans motif -> 422
    const badContest = await app.inject({
      method: 'POST',
      url: `/v1/projects/${project.id}/milestones/${milestoneId}/validation`,
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: { decision: 'contested' },
    });
    assert.equal(badContest.statusCode, 422);
    assert.ok(badContest.headers['content-type']?.includes(PROBLEM_CONTENT_TYPE));

    // Contestation avec motif -> 201 + Outbox MilestoneContested
    const okContest = await app.inject({
      method: 'POST',
      url: `/v1/projects/${project.id}/milestones/${milestoneId}/validation`,
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: {
        decision: 'contested',
        comment: 'Fissures visibles sur le mur porteur est — reprise exigée.',
      },
    });
    assert.equal(okContest.statusCode, 201);
    assert.equal(okContest.json().milestone.status, 'contested');
    assert.ok(repository.outboxEvents.some((e) => e.event_type === 'MilestoneContested'));

    // Invitation + révocation membre (RG-41)
    const contractorId = uuidv7();
    const invRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${project.id}/invitations`,
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: {
        user_id: contractorId,
        phone_e164: '+2250701112233',
        project_role: 'contractor',
        channel: 'whatsapp',
      },
    });
    assert.equal(invRes.statusCode, 201);

    const revokeRes = await app.inject({
      method: 'DELETE',
      url: `/v1/projects/${project.id}/members/${contractorId}`,
      headers: { authorization: 'Bearer token-org-a' },
    });
    assert.equal(revokeRes.statusCode, 204);
    assert.ok(repository.outboxEvents.some((e) => e.event_type === 'MemberRevoked'));

    await app.close();
  });

  it('applique les montants FCFA entiers (RG-31) et émet BudgetThresholdExceeded à 90 % et 100 % (RG-30)', async () => {
    const { jwtVerifier } = createTestTokens();
    const { app, repository } = await buildProjectsApp({ jwtVerifier });

    const createRes = await app.inject({
      method: 'POST',
      url: '/v1/projects',
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: {
        name: 'Immeuble Marcory',
        construction_type: 'immeuble',
        city: 'Abidjan',
        latitude: 5.302,
        longitude: -3.998,
        planned_budget_fcfa: 120000000,
      },
    });
    const project = createRes.json();

    // Création poste budgétaire 10 000 000 FCFA
    const lineRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${project.id}/budget-lines`,
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: { label: 'Gros œuvre béton', planned_amount_fcfa: 10000000 },
    });
    assert.equal(lineRes.statusCode, 201);
    const line = lineRes.json();

    // Montant décimal interdit en FCFA (RG-31) -> 422
    const decimalRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${project.id}/expenses`,
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: {
        budget_line_id: line.id,
        amount_fcfa: 1500.5,
        expense_date: '2026-11-28',
        description: 'Ciment décimal interdit',
      },
    });
    assert.equal(decimalRes.statusCode, 422);

    // Dépense à 90 % (9 000 000 FCFA) -> déclenche alerte 90%
    const exp90 = await app.inject({
      method: 'POST',
      url: `/v1/projects/${project.id}/expenses`,
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: {
        budget_line_id: line.id,
        amount_fcfa: 9000000,
        expense_date: '2026-11-28',
        description: 'Achat béton prêt à l’emploi',
      },
    });
    assert.equal(exp90.statusCode, 201);
    assert.deepEqual(exp90.json().triggered_thresholds_pct, [90]);

    // Dépense supplémentaire à 105 % (+1 500 000 FCFA) -> déclenche uniquement alerte 100% (pas de doublon 90%)
    const exp100 = await app.inject({
      method: 'POST',
      url: `/v1/projects/${project.id}/expenses`,
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: {
        budget_line_id: line.id,
        amount_fcfa: 1500000,
        expense_date: '2026-11-29',
        description: 'Acier ferraillage complémentaire',
      },
    });
    assert.equal(exp100.statusCode, 201);
    assert.deepEqual(exp100.json().triggered_thresholds_pct, [100]);

    const thresholdEvents = repository.outboxEvents.filter(
      (e) => e.event_type === 'BudgetThresholdExceeded'
    );
    assert.equal(thresholdEvents.length, 2);
    assert.equal(thresholdEvents[0]?.payload.payload['threshold_pct'], 90);
    assert.equal(thresholdEvents[1]?.payload.payload['threshold_pct'], 100);

    await app.close();
  });

  it('garantit le cloisonnement multi-tenant strict par organization_id', async () => {
    const { jwtVerifier } = createTestTokens();
    const { app } = await buildProjectsApp({ jwtVerifier });

    const createRes = await app.inject({
      method: 'POST',
      url: '/v1/projects',
      headers: { authorization: 'Bearer token-org-a', 'idempotency-key': uuidv7() },
      payload: {
        name: 'Chantier Confidentiel Org A',
        construction_type: 'villa',
        city: 'Yamoussoukro',
        latitude: 6.8276,
        longitude: -5.2893,
        planned_budget_fcfa: 35000000,
      },
    });
    assert.equal(createRes.statusCode, 201);
    const projectA = createRes.json();

    // Org B ne voit pas le projet d'Org A dans GET /v1/projects
    const listB = await app.inject({
      method: 'GET',
      url: '/v1/projects',
      headers: { authorization: 'Bearer token-org-b' },
    });
    assert.equal(listB.statusCode, 200);
    assert.equal(listB.json().data.length, 0);

    // Org B tente d'accéder directement au projet d'Org A -> 403 Forbidden
    const getB = await app.inject({
      method: 'GET',
      url: `/v1/projects/${projectA.id}`,
      headers: { authorization: 'Bearer token-org-b' },
    });
    assert.equal(getB.statusCode, 403);
    assert.ok(getB.headers['content-type']?.includes(PROBLEM_CONTENT_TYPE));

    await app.close();
  });
});
