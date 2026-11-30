import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { v7 as uuidv7 } from 'uuid';
import {
  PROBLEM_CONTENT_TYPE,
  ProblemPresets,
  type ProblemDetails,
  type TenantContext,
} from '@neria/btp-shared';
import { createRemoteJwtVerifier, type AuthContext, type JwtVerifier } from './auth.js';
import { sha256Hex, type AntivirusScanner } from './domain/security.js';
import {
  GenerateProjectReportBodySchema,
  ListAdminKycQuerySchema,
  ListDocumentsQuerySchema,
  ReviewKycDocumentBodySchema,
  SubmitKycDocumentBodySchema,
  UploadProjectDocumentBodySchema,
} from './schemas.js';
import { DocumentsDomainError, InMemoryDocumentsRepository } from './store/memory-repository.js';

declare module 'fastify' {
  interface FastifyRequest {
    correlationId: string;
    auth?: AuthContext;
  }
}

export interface DocumentsAppOptions {
  repository?: InMemoryDocumentsRepository;
  scanner?: AntivirusScanner;
  jwtVerifier?: JwtVerifier;
  logger?: boolean;
}

function sendProblem(reply: FastifyReply, problem: ProblemDetails) {
  return reply.code(problem.status).header('content-type', PROBLEM_CONTENT_TYPE).send(problem);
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

function isTenantViolationError(err: unknown): boolean {
  return err instanceof Error && err.message.includes('Violation de cloisonnement multi-tenant');
}

export async function buildDocumentsApp(options: DocumentsAppOptions = {}): Promise<{
  app: FastifyInstance;
  repository: InMemoryDocumentsRepository;
}> {
  const repository = options.repository ?? new InMemoryDocumentsRepository(options.scanner);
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
    if (error instanceof DocumentsDomainError) {
      if (error.statusCode === 404) {
        return sendProblem(reply, ProblemPresets.notFound(request.correlationId, error.message));
      }
      if (error.statusCode === 409) {
        return sendProblem(reply, ProblemPresets.conflict(request.correlationId, error.message));
      }
      return sendProblem(reply, ProblemPresets.forbidden(request.correlationId, error.message));
    }

    if (isTenantViolationError(error)) {
      return sendProblem(
        reply,
        ProblemPresets.forbidden(
          request.correlationId,
          'Accès interdit : cette ressource appartient à une autre organisation.'
        )
      );
    }

    app.log.error(error);
    return sendProblem(reply, {
      type: 'https://api.neria.ci/problems/internal-error',
      title: 'Erreur interne',
      status: 500,
      detail: 'Une erreur inattendue est survenue dans documents-service.',
      correlation_id: request.correlationId,
    });
  });

  async function requireAuth(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<{ tenant: TenantContext; auth: AuthContext } | null> {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      sendProblem(reply, ProblemPresets.unauthorized(request.correlationId));
      return null;
    }

    try {
      const auth = await jwtVerifier(authHeader.slice('Bearer '.length).trim());
      request.auth = auth;
      return {
        auth,
        tenant: {
          organizationId: auth.organizationId,
          userId: auth.userId,
          isSuperAdmin: auth.isSuperAdmin,
        },
      };
    } catch {
      sendProblem(reply, ProblemPresets.unauthorized(request.correlationId));
      return null;
    }
  }

  function checkIdempotency(
    request: FastifyRequest,
    reply: FastifyReply,
    routeTag: string
  ): { key: string; requestHash: string } | 'replayed' | 'conflict' | null {
    const rawKey = request.headers['idempotency-key'];
    if (typeof rawKey !== 'string' || rawKey.trim().length === 0) {
      return null;
    }
    const scopedKey = `${routeTag}:${rawKey.trim()}`;
    const requestHash = sha256Hex(JSON.stringify(request.body ?? {}));
    const existing = repository.idempotencyKeys.get(scopedKey);
    if (existing && existing.expires_at > new Date()) {
      if (existing.request_hash !== requestHash) {
        sendProblem(
          reply,
          ProblemPresets.conflict(
            request.correlationId,
            'Clé Idempotency-Key déjà utilisée avec une charge utile différente.'
          )
        );
        return 'conflict';
      }
      reply.code(existing.response_code).send(existing.response_body);
      return 'replayed';
    }
    return { key: scopedKey, requestHash };
  }

  function saveIdempotency(
    meta: { key: string; requestHash: string } | null,
    statusCode: number,
    body: unknown
  ) {
    if (!meta) return;
    repository.idempotencyKeys.set(meta.key, {
      key: meta.key,
      request_hash: meta.requestHash,
      response_code: statusCode,
      response_body: body,
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
  }

  // Healthcheck
  app.get('/health', async () => ({
    status: 'ok',
    service: 'documents-service',
    timestamp: new Date().toISOString(),
  }));

  // ---------------------------------------------------------------------------
  // F-50 : Documents projet versionnés
  // ---------------------------------------------------------------------------
  app.get<{ Params: { id: string } }>('/v1/projects/:id/documents', async (request, reply) => {
    const session = await requireAuth(request, reply);
    if (!session) return;

    const parsedQuery = ListDocumentsQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Paramètres de pagination invalides.',
          request.correlationId,
          formatZodErrors(parsedQuery.error.issues)
        )
      );
    }

    const docs = repository.listProjectDocuments(session.tenant, request.params.id);
    const page = paginateByCursor(docs, parsedQuery.data.cursor, parsedQuery.data.limit);
    return reply.code(200).send(page);
  });

  app.post<{ Params: { id: string } }>('/v1/projects/:id/documents', async (request, reply) => {
    const session = await requireAuth(request, reply);
    if (!session) return;

    const idem = checkIdempotency(
      request,
      reply,
      `POST:/v1/projects/${request.params.id}/documents`
    );
    if (idem === 'replayed' || idem === 'conflict') return;

    const parsed = UploadProjectDocumentBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Les données du document projet sont invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const doc = repository.uploadProjectDocument(session.tenant, {
      projectId: request.params.id,
      category: parsed.data.category,
      title: parsed.data.title,
      mediaId: parsed.data.media_id,
      checksumSha256: parsed.data.checksum_sha256,
      visibility: parsed.data.visibility,
    });

    saveIdempotency(idem, 201, doc);
    return reply.code(201).send(doc);
  });

  // ---------------------------------------------------------------------------
  // Documents terrain / KYC sécurisés (docs/07)
  // ---------------------------------------------------------------------------
  app.post('/v1/kyc-documents', async (request, reply) => {
    const session = await requireAuth(request, reply);
    if (!session) return;

    const idem = checkIdempotency(request, reply, 'POST:/v1/kyc-documents');
    if (idem === 'replayed' || idem === 'conflict') return;

    const parsed = SubmitKycDocumentBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Les métadonnées du document KYC sont invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const result = repository.submitKycDocument(session.tenant, {
      projectId: parsed.data.project_id ?? null,
      documentKind: parsed.data.document_kind,
      title: parsed.data.title,
      mimeType: parsed.data.mime_type,
      sizeBytes: parsed.data.size_bytes,
      expectedSha256: parsed.data.expected_sha256,
      samplePayload: parsed.data.sample_payload,
      actorRole: session.auth.globalRole,
      ipAddress: request.ip,
      correlationId: request.correlationId,
    });

    saveIdempotency(idem, 201, result);
    return reply.code(201).send(result);
  });

  app.get<{ Params: { id: string } }>('/v1/kyc-documents/:id/preview-url', async (request, reply) => {
    const session = await requireAuth(request, reply);
    if (!session) return;

    const viewerName = session.auth.fullName ?? session.auth.userId;
    const preview = repository.generateKycPreviewUrl(session.tenant, {
      kycDocumentId: request.params.id,
      viewerName,
      actorRole: session.auth.globalRole,
      ipAddress: request.ip,
      correlationId: request.correlationId,
    });

    return reply.code(200).send(preview);
  });

  // ---------------------------------------------------------------------------
  // Super-Admin KYC Review
  // ---------------------------------------------------------------------------
  app.get('/v1/admin/kyc-documents', async (request, reply) => {
    const session = await requireAuth(request, reply);
    if (!session) return;

    if (!session.auth.isSuperAdmin) {
      return sendProblem(
        reply,
        ProblemPresets.forbidden(
          request.correlationId,
          'Accès refusé : cette route est réservée au Cockpit Super-Admin Fondateur.'
        )
      );
    }

    const parsedQuery = ListAdminKycQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Paramètres de filtrage KYC invalides.',
          request.correlationId,
          formatZodErrors(parsedQuery.error.issues)
        )
      );
    }

    const list = repository.listAdminKycDocuments(parsedQuery.data.verification_status);
    const page = paginateByCursor(list, parsedQuery.data.cursor, parsedQuery.data.limit);
    return reply.code(200).send(page);
  });

  app.post<{ Params: { id: string } }>(
    '/v1/admin/kyc-documents/:id/review',
    async (request, reply) => {
      const session = await requireAuth(request, reply);
      if (!session) return;

      if (!session.auth.isSuperAdmin) {
        return sendProblem(
          reply,
          ProblemPresets.forbidden(
            request.correlationId,
            'Accès refusé : seul un Super-Admin peut statuer sur un document KYC.'
          )
        );
      }

      const parsed = ReviewKycDocumentBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return sendProblem(
          reply,
          ProblemPresets.validationError(
            'Décision de contrôle KYC invalide.',
            request.correlationId,
            formatZodErrors(parsed.error.issues)
          )
        );
      }

      const updated = repository.reviewKycDocument(session.tenant, {
        kycDocumentId: request.params.id,
        decision: parsed.data.decision,
        reason: parsed.data.reason ?? null,
        ipAddress: request.ip,
        correlationId: request.correlationId,
      });

      return reply.code(200).send(updated);
    }
  );

  // ---------------------------------------------------------------------------
  // Rapports mensuels PDF immuables (F-51, RG-50, RG-51)
  // ---------------------------------------------------------------------------
  app.post<{ Params: { id: string } }>('/v1/projects/:id/reports', async (request, reply) => {
    const session = await requireAuth(request, reply);
    if (!session) return;

    const idem = checkIdempotency(
      request,
      reply,
      `POST:/v1/projects/${request.params.id}/reports`
    );
    if (idem === 'replayed' || idem === 'conflict') return;

    const parsed = GenerateProjectReportBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Période du rapport mensuel invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const report = repository.generateProjectReport(session.tenant, {
      projectId: request.params.id,
      periodStart: parsed.data.period_start,
      periodEnd: parsed.data.period_end,
      signedByArchitectId: parsed.data.signed_by_architect_id ?? null,
      correlationId: request.correlationId,
    });

    saveIdempotency(idem, 202, report);
    return reply.code(202).send(report);
  });

  app.get<{ Params: { id: string } }>('/v1/reports/:id', async (request, reply) => {
    const session = await requireAuth(request, reply);
    if (!session) return;

    const result = repository.getReport(session.tenant, request.params.id);
    return reply.code(200).send(result);
  });

  app.post<{ Params: { id: string } }>('/v1/reports/:id/share', async (request, reply) => {
    const session = await requireAuth(request, reply);
    if (!session) return;

    const idem = checkIdempotency(request, reply, `POST:/v1/reports/${request.params.id}/share`);
    if (idem === 'replayed' || idem === 'conflict') return;

    const shared = repository.shareReport(session.tenant, {
      reportId: request.params.id,
      correlationId: request.correlationId,
    });

    saveIdempotency(idem, 201, shared);
    return reply.code(201).send(shared);
  });

  return { app, repository };
}
