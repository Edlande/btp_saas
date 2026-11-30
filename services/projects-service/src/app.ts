import { createHash } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { v7 as uuidv7 } from 'uuid';
import {
  PROBLEM_CONTENT_TYPE,
  ProblemPresets,
  type ProblemDetails,
  type TenantContext,
} from '@neria/btp-shared';
import { createRemoteJwtVerifier, type AuthContext, type JwtVerifier } from './auth.js';
import {
  CreateBudgetLineBodySchema,
  CreateExpenseBodySchema,
  CreateProjectBodySchema,
  InviteProjectMemberBodySchema,
  ListProjectsQuerySchema,
  UpdateMilestoneBodySchema,
  UpdateProjectLocationBodySchema,
  ValidateMilestoneBodySchema,
} from './schemas.js';
import { InMemoryProjectsRepository } from './store/memory-repository.js';

declare module 'fastify' {
  interface FastifyRequest {
    correlationId: string;
    auth?: AuthContext;
  }
}

export interface ProjectsAppOptions {
  repository?: InMemoryProjectsRepository;
  jwtVerifier?: JwtVerifier;
  logger?: boolean;
}

function sendProblem(reply: FastifyReply, problem: ProblemDetails) {
  return reply
    .code(problem.status)
    .header('content-type', PROBLEM_CONTENT_TYPE)
    .send(problem);
}

function formatZodErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>
): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : '_root';
    const existing = errors[key] ?? [];
    existing.push(issue.message);
    errors[key] = existing;
  }
  return errors;
}

function parseIfMatchVersion(headerVal: string | string[] | undefined): number | null {
  if (typeof headerVal !== 'string') {
    return null;
  }
  const cleaned = headerVal.trim().replace(/^W\//i, '').replace(/^"(.*)"$/, '$1');
  if (!/^\d+$/.test(cleaned)) {
    return null;
  }
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
}

function paginateByCursor<T extends { id: string }>(
  items: T[],
  cursor: string | undefined,
  limit: number
): { data: T[]; meta: { limit: number; has_more: boolean; next_cursor: string | null } } {
  let startIndex = 0;
  if (cursor) {
    const idx = items.findIndex((item) => item.id === cursor);
    startIndex = idx >= 0 ? idx + 1 : items.length;
  }
  const slice = items.slice(startIndex, startIndex + limit + 1);
  const hasMore = slice.length > limit;
  const page = hasMore ? slice.slice(0, limit) : slice;
  const lastItem = page[page.length - 1];

  return {
    data: page,
    meta: {
      limit,
      has_more: hasMore,
      next_cursor: hasMore && lastItem ? lastItem.id : null,
    },
  };
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function isTenantViolationError(err: unknown): boolean {
  return err instanceof Error && err.message.includes('Violation de cloisonnement multi-tenant');
}

export async function buildProjectsApp(options: ProjectsAppOptions = {}): Promise<{
  app: FastifyInstance;
  repository: InMemoryProjectsRepository;
}> {
  const repository = options.repository ?? new InMemoryProjectsRepository();
  const jwtVerifier = options.jwtVerifier ?? createRemoteJwtVerifier();

  const app = Fastify({
    logger: options.logger ?? false,
  });

  app.addHook('onRequest', async (request, reply) => {
    const headerVal = request.headers['x-correlation-id'];
    const correlationId =
      typeof headerVal === 'string' && headerVal.trim().length > 0 ? headerVal.trim() : uuidv7();
    request.correlationId = correlationId;
    reply.header('x-correlation-id', correlationId);
  });

  app.setErrorHandler((error, request, reply) => {
    if (isTenantViolationError(error)) {
      return sendProblem(
        reply,
        ProblemPresets.forbidden(
          request.correlationId ?? uuidv7(),
          'Accès refusé : cette ressource appartient à une autre organisation.'
        )
      );
    }

    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
    const message = error instanceof Error ? error.message : 'Erreur interne du serveur.';
    return sendProblem(reply, {
      type: 'https://api.neria.ci/problems/internal-error',
      title: statusCode >= 500 ? 'Erreur interne du serveur' : 'Erreur de requête',
      status: statusCode,
      detail: message,
      correlation_id: request.correlationId ?? uuidv7(),
    });
  });

  async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<TenantContext | null> {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      sendProblem(reply, ProblemPresets.unauthorized(request.correlationId));
      return null;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    try {
      const auth = await jwtVerifier(token);
      request.auth = auth;
      return {
        organizationId: auth.organizationId,
        userId: auth.userId,
        isSuperAdmin: auth.isSuperAdmin,
      };
    } catch {
      sendProblem(
        reply,
        ProblemPresets.unauthorized(request.correlationId, 'Jeton d’accès invalide ou expiré.')
      );
      return null;
    }
  }

  function checkIdempotency(
    request: FastifyRequest,
    reply: FastifyReply,
    routeKey: string
  ): { hit: true } | { hit: false; key: string | null; requestHash: string } {
    const rawKey = request.headers['idempotency-key'];
    const key = typeof rawKey === 'string' && rawKey.trim().length > 0 ? rawKey.trim() : null;
    const requestHash = sha256Hex(JSON.stringify({ routeKey, body: request.body ?? null }));

    if (!key) {
      return { hit: false, key: null, requestHash };
    }

    const compositeKey = `${routeKey}:${key}`;
    const existing = repository.idempotencyKeys.get(compositeKey);
    if (existing && existing.expires_at.getTime() > Date.now()) {
      reply.code(existing.response_status).send(existing.response_body);
      return { hit: true };
    }
    return { hit: false, key: compositeKey, requestHash };
  }

  function saveIdempotency(
    key: string | null,
    requestHash: string,
    status: number,
    body: unknown
  ): void {
    if (!key) return;
    repository.idempotencyKeys.set(key, {
      key,
      request_hash: requestHash,
      response_status: status,
      response_body: body,
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
  }

  // ==========================================================================
  // HEALTH & MILESTONE TEMPLATES
  // ==========================================================================
  app.get('/health', async () => ({
    status: 'ok',
    service: 'projects-service',
    timestamp: new Date().toISOString(),
  }));

  app.get('/v1/milestone-templates', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    return reply.code(200).send({
      data: repository.listMilestoneTemplates(),
    });
  });

  // ==========================================================================
  // PROJECTS CRUD & LOCATION / GEOFENCE
  // ==========================================================================
  app.post('/v1/projects', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const idem = checkIdempotency(request, reply, `POST:/v1/projects:${tenant.organizationId}`);
    if (idem.hit) return;

    const parsed = CreateProjectBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Données de création de projet invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const { project, milestones } = repository.createProject({
      tenant,
      name: parsed.data.name,
      constructionType: parsed.data.construction_type,
      addressText: parsed.data.address_text,
      city: parsed.data.city,
      commune: parsed.data.commune,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      geofenceRadiusM: parsed.data.geofence_radius_m,
      milestoneTemplateCode: parsed.data.milestone_template_code,
      plannedBudgetFcfa: parsed.data.planned_budget_fcfa,
      correlationId: request.correlationId,
    });

    const responseBody = {
      ...project,
      milestones,
    };

    saveIdempotency(idem.key, idem.requestHash, 201, responseBody);
    return reply.code(201).header('etag', `"${project.version}"`).send(responseBody);
  });

  app.get('/v1/projects', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const parsed = ListProjectsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Paramètres de pagination invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const list = repository.listProjectsForTenant(tenant);
    return reply.code(200).send(paginateByCursor(list, parsed.data.cursor, parsed.data.limit));
  });

  app.get<{ Params: { id: string } }>('/v1/projects/:id', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const project = repository.getProjectOrThrow(tenant, request.params.id);
    if (!project) {
      return sendProblem(reply, ProblemPresets.notFound(request.correlationId, 'Projet introuvable.'));
    }

    const milestones = repository.getProjectMilestones(project.id);
    const members = repository.getProjectMembers(project.id);
    const budgetLines = repository.getProjectBudgetLines(project.id);
    const totalSpentFcfa = budgetLines.reduce((acc, l) => acc + l.spent_amount_fcfa, 0);

    return reply
      .code(200)
      .header('etag', `"${project.version}"`)
      .send({
        ...project,
        milestones,
        members,
        budget_summary: {
          planned_budget_fcfa: project.planned_budget_fcfa,
          total_spent_fcfa: totalSpentFcfa,
          budget_lines_count: budgetLines.length,
        },
      });
  });

  app.patch<{ Params: { id: string } }>('/v1/projects/:id/location', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const expectedVersion = parseIfMatchVersion(request.headers['if-match']);
    if (expectedVersion === null) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'L’en-tête If-Match avec la version courante est obligatoire.',
          request.correlationId
        )
      );
    }

    const parsed = UpdateProjectLocationBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Coordonnées GPS ou rayon geofence invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const result = repository.updateProjectLocation({
      tenant,
      projectId: request.params.id,
      expectedVersion,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      geofenceRadiusM: parsed.data.geofence_radius_m,
      correlationId: request.correlationId,
    });

    if (result.status === 'not_found') {
      return sendProblem(reply, ProblemPresets.notFound(request.correlationId, 'Projet introuvable.'));
    }
    if (result.status === 'conflict') {
      return sendProblem(
        reply,
        ProblemPresets.conflict(
          request.correlationId,
          `Conflit de version sur le projet : version attendue ${expectedVersion}, version actuelle ${result.currentVersion}.`
        )
      );
    }

    return reply
      .code(200)
      .header('etag', `"${result.project.version}"`)
      .send(result.project);
  });

  // ==========================================================================
  // INVITATIONS & MEMBERS (RG-41)
  // ==========================================================================
  app.post<{ Params: { id: string } }>('/v1/projects/:id/invitations', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const idem = checkIdempotency(
      request,
      reply,
      `POST:/v1/projects/${request.params.id}/invitations:${tenant.organizationId}`
    );
    if (idem.hit) return;

    const parsed = InviteProjectMemberBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Données d’invitation invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const invited = repository.inviteMember({
      tenant,
      projectId: request.params.id,
      phoneE164: parsed.data.phone_e164,
      email: parsed.data.email,
      userId: parsed.data.user_id,
      projectRole: parsed.data.project_role,
      channel: parsed.data.channel,
      correlationId: request.correlationId,
    });

    if (!invited) {
      return sendProblem(reply, ProblemPresets.notFound(request.correlationId, 'Projet introuvable.'));
    }

    saveIdempotency(idem.key, idem.requestHash, 201, invited);
    return reply.code(201).send(invited);
  });

  app.delete<{ Params: { id: string; userId: string } }>(
    '/v1/projects/:id/members/:userId',
    async (request, reply) => {
      const tenant = await requireAuth(request, reply);
      if (!tenant) return;

      const revoked = repository.revokeMember({
        tenant,
        projectId: request.params.id,
        userId: request.params.userId,
        correlationId: request.correlationId,
      });

      if (!revoked) {
        return sendProblem(
          reply,
          ProblemPresets.notFound(request.correlationId, 'Projet ou participant actif introuvable.')
        );
      }

      return reply.code(204).send();
    }
  );

  // ==========================================================================
  // MILESTONES (If-Match 409, RG-02 pondéré, RG-06 validation/contestation)
  // ==========================================================================
  app.patch<{ Params: { id: string; mid: string } }>(
    '/v1/projects/:id/milestones/:mid',
    async (request, reply) => {
      const tenant = await requireAuth(request, reply);
      if (!tenant) return;

      const expectedVersion = parseIfMatchVersion(request.headers['if-match']);
      if (expectedVersion === null) {
        return sendProblem(
          reply,
          ProblemPresets.validationError(
            'L’en-tête If-Match avec la version courante du jalon est obligatoire.',
            request.correlationId
          )
        );
      }

      const parsed = UpdateMilestoneBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return sendProblem(
          reply,
          ProblemPresets.validationError(
            'Mise à jour de jalon invalide.',
            request.correlationId,
            formatZodErrors(parsed.error.issues)
          )
        );
      }

      const result = repository.updateMilestone({
        tenant,
        projectId: request.params.id,
        milestoneId: request.params.mid,
        expectedVersion,
        progressPct: parsed.data.progress_pct,
        status: parsed.data.status,
        correlationId: request.correlationId,
      });

      if (result.status === 'not_found') {
        return sendProblem(
          reply,
          ProblemPresets.notFound(request.correlationId, 'Projet ou jalon introuvable.')
        );
      }
      if (result.status === 'conflict') {
        return sendProblem(
          reply,
          ProblemPresets.conflict(
            request.correlationId,
            `Conflit de version sur le jalon : version attendue ${expectedVersion}, version actuelle ${result.currentVersion}.`
          )
        );
      }

      return reply
        .code(200)
        .header('etag', `"${result.milestone.version}"`)
        .send({
          ...result.milestone,
          project_global_progress_pct: result.globalProgressPct,
        });
    }
  );

  app.post<{ Params: { id: string; mid: string } }>(
    '/v1/projects/:id/milestones/:mid/validation',
    async (request, reply) => {
      const tenant = await requireAuth(request, reply);
      if (!tenant) return;

      const idem = checkIdempotency(
        request,
        reply,
        `POST:/v1/projects/${request.params.id}/milestones/${request.params.mid}/validation:${tenant.organizationId}`
      );
      if (idem.hit) return;

      const parsed = ValidateMilestoneBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return sendProblem(
          reply,
          ProblemPresets.validationError(
            'Décision de validation invalide.',
            request.correlationId,
            formatZodErrors(parsed.error.issues)
          )
        );
      }

      const result = repository.validateOrContestMilestone({
        tenant,
        projectId: request.params.id,
        milestoneId: request.params.mid,
        decision: parsed.data.decision,
        comment: parsed.data.comment,
        correlationId: request.correlationId,
      });

      if (!result) {
        return sendProblem(
          reply,
          ProblemPresets.notFound(request.correlationId, 'Projet ou jalon introuvable.')
        );
      }

      saveIdempotency(idem.key, idem.requestHash, 201, result);
      return reply.code(201).send(result);
    }
  );

  // ==========================================================================
  // BUDGET LINES & EXPENSES (FCFA RG-31 + Alertes 90%/100% RG-30)
  // ==========================================================================
  app.get<{ Params: { id: string } }>('/v1/projects/:id/budget-lines', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const project = repository.getProjectOrThrow(tenant, request.params.id);
    if (!project) {
      return sendProblem(reply, ProblemPresets.notFound(request.correlationId, 'Projet introuvable.'));
    }

    return reply.code(200).send({
      data: repository.getProjectBudgetLines(project.id),
    });
  });

  app.post<{ Params: { id: string } }>('/v1/projects/:id/budget-lines', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const idem = checkIdempotency(
      request,
      reply,
      `POST:/v1/projects/${request.params.id}/budget-lines:${tenant.organizationId}`
    );
    if (idem.hit) return;

    const parsed = CreateBudgetLineBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Poste budgétaire invalide (montant FCFA entier requis).',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const line = repository.createBudgetLine({
      tenant,
      projectId: request.params.id,
      label: parsed.data.label,
      plannedAmountFcfa: parsed.data.planned_amount_fcfa,
    });

    if (!line) {
      return sendProblem(reply, ProblemPresets.notFound(request.correlationId, 'Projet introuvable.'));
    }

    saveIdempotency(idem.key, idem.requestHash, 201, line);
    return reply.code(201).send(line);
  });

  app.post<{ Params: { id: string } }>('/v1/projects/:id/expenses', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const idem = checkIdempotency(
      request,
      reply,
      `POST:/v1/projects/${request.params.id}/expenses:${tenant.organizationId}`
    );
    if (idem.hit) return;

    const parsed = CreateExpenseBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Dépense invalide (montant entier en FCFA requis, RG-31).',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const result = repository.recordExpense({
      tenant,
      projectId: request.params.id,
      budgetLineId: parsed.data.budget_line_id,
      amountFcfa: parsed.data.amount_fcfa,
      expenseDate: parsed.data.expense_date,
      description: parsed.data.description,
      attachmentMediaId: parsed.data.attachment_media_id ?? null,
      correlationId: request.correlationId,
    });

    if (result.status === 'not_found') {
      return sendProblem(
        reply,
        ProblemPresets.notFound(request.correlationId, 'Projet ou poste budgétaire introuvable.')
      );
    }

    const responseBody = {
      expense: result.expense,
      budget_line: result.budgetLine,
      triggered_thresholds_pct: result.triggeredThresholds,
    };

    saveIdempotency(idem.key, idem.requestHash, 201, responseBody);
    return reply.code(201).send(responseBody);
  });

  return { app, repository };
}
