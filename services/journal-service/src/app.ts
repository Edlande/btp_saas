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
  CreateJournalEntryBodySchema,
  EditJournalEntryBodySchema,
  ListJournalQuerySchema,
  SyncJournalEntriesBodySchema,
} from './schemas.js';
import { DomainError, InMemoryJournalRepository } from './store/memory-repository.js';

declare module 'fastify' {
  interface FastifyRequest {
    correlationId: string;
    auth?: AuthContext;
  }
}

export interface JournalAppOptions {
  repository?: InMemoryJournalRepository;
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

export async function buildJournalApp(options: JournalAppOptions = {}): Promise<{
  app: FastifyInstance;
  repository: InMemoryJournalRepository;
}> {
  const repository = options.repository ?? new InMemoryJournalRepository();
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
    const correlationId = request.correlationId ?? uuidv7();

    if (isTenantViolationError(error)) {
      return sendProblem(
        reply,
        ProblemPresets.forbidden(
          correlationId,
          'Accès interdit : cette ressource appartient à une autre organisation.'
        )
      );
    }

    if (error instanceof DomainError) {
      if (error.code === 'NOT_FOUND') {
        return sendProblem(reply, ProblemPresets.notFound(correlationId, error.message));
      }
      if (error.code === 'FORBIDDEN') {
        return sendProblem(reply, ProblemPresets.forbidden(correlationId, error.message));
      }
      if (error.code === 'CONFLICT') {
        return sendProblem(reply, ProblemPresets.conflict(correlationId, error.message));
      }
      return sendProblem(reply, ProblemPresets.validationError(error.message, correlationId));
    }

    request.log.error(error);
    return sendProblem(reply, {
      type: 'https://api.neria.ci/problems/internal-error',
      title: 'Erreur interne',
      status: 500,
      detail: 'Une erreur inattendue est survenue dans journal-service.',
      correlation_id: correlationId,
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
      sendProblem(reply, ProblemPresets.unauthorized(request.correlationId));
      return null;
    }
  }

  // --------------------------------------------------------------------------
  // GET /health
  // --------------------------------------------------------------------------
  app.get('/health', async () => ({
    status: 'ok',
    service: 'journal-service',
    timestamp: new Date().toISOString(),
  }));

  // --------------------------------------------------------------------------
  // POST /v1/projects/:id/journal/entries
  // --------------------------------------------------------------------------
  app.post<{ Params: { id: string } }>(
    '/v1/projects/:id/journal/entries',
    async (request, reply) => {
      const ctx = await requireAuth(request, reply);
      if (!ctx) return;

      const parsed = CreateJournalEntryBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return sendProblem(
          reply,
          ProblemPresets.validationError(
            'Le contenu de l’entrée de journal est invalide.',
            request.correlationId,
            formatZodErrors(parsed.error.issues)
          )
        );
      }

      const idempotencyKeyHeader = request.headers['idempotency-key'];
      const idempotencyKey =
        typeof idempotencyKeyHeader === 'string' && idempotencyKeyHeader.trim().length > 0
          ? idempotencyKeyHeader.trim()
          : null;

      const requestHash = sha256Hex(
        JSON.stringify({
          org: ctx.organizationId,
          projectId: request.params.id,
          body: parsed.data,
        })
      );

      if (idempotencyKey) {
        const cached = repository.getIdempotency(idempotencyKey);
        if (cached) {
          if (cached.request_hash !== requestHash) {
            return sendProblem(
              reply,
              ProblemPresets.conflict(
                request.correlationId,
                'Cette clé Idempotency-Key a déjà été utilisée avec une requête différente.'
              )
            );
          }
          return reply.code(cached.response_status).send(cached.response_body);
        }
      }

      const { entry, created } = repository.createEntry(
        ctx,
        request.params.id,
        parsed.data,
        request.correlationId
      );

      const statusCode = created ? 201 : 200;
      if (idempotencyKey) {
        repository.saveIdempotency({
          key: idempotencyKey,
          request_hash: requestHash,
          response_status: statusCode,
          response_body: entry,
        });
      }

      return reply
        .code(statusCode)
        .header('etag', `"${entry.current_version}"`)
        .send(entry);
    }
  );

  // --------------------------------------------------------------------------
  // POST /v1/projects/:id/journal/sync (lot offline jusqu'à 100 entrées, F-21)
  // --------------------------------------------------------------------------
  app.post<{ Params: { id: string } }>(
    '/v1/projects/:id/journal/sync',
    async (request, reply) => {
      const ctx = await requireAuth(request, reply);
      if (!ctx) return;

      const parsed = SyncJournalEntriesBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return sendProblem(
          reply,
          ProblemPresets.validationError(
            'Le lot de synchronisation journal est invalide.',
            request.correlationId,
            formatZodErrors(parsed.error.issues)
          )
        );
      }

      const idempotencyKeyHeader = request.headers['idempotency-key'];
      const idempotencyKey =
        typeof idempotencyKeyHeader === 'string' && idempotencyKeyHeader.trim().length > 0
          ? idempotencyKeyHeader.trim()
          : null;

      const requestHash = sha256Hex(
        JSON.stringify({
          org: ctx.organizationId,
          projectId: request.params.id,
          entries: parsed.data.entries,
        })
      );

      if (idempotencyKey) {
        const cached = repository.getIdempotency(idempotencyKey);
        if (cached) {
          if (cached.request_hash !== requestHash) {
            return sendProblem(
              reply,
              ProblemPresets.conflict(
                request.correlationId,
                'Cette clé Idempotency-Key a déjà été utilisée avec un lot différent.'
              )
            );
          }
          return reply.code(cached.response_status).send(cached.response_body);
        }
      }

      const summary = repository.syncEntries(
        ctx,
        request.params.id,
        parsed.data.entries,
        request.correlationId
      );

      if (idempotencyKey) {
        repository.saveIdempotency({
          key: idempotencyKey,
          request_hash: requestHash,
          response_status: 200,
          response_body: summary,
        });
      }

      return reply.code(200).send(summary);
    }
  );

  // --------------------------------------------------------------------------
  // PATCH /v1/projects/:id/journal/entries/:eid (RG-13 versionning immuable)
  // --------------------------------------------------------------------------
  app.patch<{ Params: { id: string; eid: string } }>(
    '/v1/projects/:id/journal/entries/:eid',
    async (request, reply) => {
      const ctx = await requireAuth(request, reply);
      if (!ctx) return;

      const expectedVersion = parseIfMatchVersion(request.headers['if-match']);
      if (expectedVersion === null) {
        return sendProblem(
          reply,
          ProblemPresets.validationError(
            'L’en-tête If-Match contenant la version actuelle est obligatoire (ex: "1").',
            request.correlationId,
            { 'if-match': ['En-tête If-Match manquant ou invalide.'] }
          )
        );
      }

      const parsed = EditJournalEntryBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return sendProblem(
          reply,
          ProblemPresets.validationError(
            'Les modifications de l’entrée sont invalides.',
            request.correlationId,
            formatZodErrors(parsed.error.issues)
          )
        );
      }

      const { entry, versions } = repository.editEntry(
        ctx,
        request.params.id,
        request.params.eid,
        expectedVersion,
        parsed.data
      );

      return reply
        .code(200)
        .header('etag', `"${entry.current_version}"`)
        .send({
          ...entry,
          versions_count: versions.length,
        });
    }
  );

  // --------------------------------------------------------------------------
  // GET /v1/projects/:id/journal (fil chronologique paginé par curseur)
  // --------------------------------------------------------------------------
  app.get<{ Params: { id: string } }>('/v1/projects/:id/journal', async (request, reply) => {
    const ctx = await requireAuth(request, reply);
    if (!ctx) return;

    const parsed = ListJournalQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Les paramètres de filtre ou pagination sont invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const entries = repository.listEntries(ctx, request.params.id, {
      type: parsed.data.type,
      milestone_id: parsed.data.milestone_id,
      geo_status: parsed.data.geo_status,
    });

    const page = paginateByCursor(entries, parsed.data.cursor, parsed.data.limit);
    return reply.code(200).send(page);
  });

  // --------------------------------------------------------------------------
  // GET /v1/projects/:id/journal/map (GeoJSON FeatureCollection léger)
  // --------------------------------------------------------------------------
  app.get<{ Params: { id: string } }>('/v1/projects/:id/journal/map', async (request, reply) => {
    const ctx = await requireAuth(request, reply);
    if (!ctx) return;

    const geoJson = repository.getGeoJsonMap(ctx, request.params.id);
    return reply
      .code(200)
      .header('content-type', 'application/geo+json; charset=utf-8')
      .send(geoJson);
  });

  return { app, repository };
}
