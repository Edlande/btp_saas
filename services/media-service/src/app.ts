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
  CompleteMediaUploadBodySchema,
  GetMediaUrlQuerySchema,
  InitMediaUploadBodySchema,
} from './schemas.js';
import { DomainError, InMemoryMediaRepository } from './store/memory-repository.js';

declare module 'fastify' {
  interface FastifyRequest {
    correlationId: string;
    auth?: AuthContext;
  }
}

export interface MediaAppOptions {
  repository?: InMemoryMediaRepository;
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

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function isTenantViolationError(err: unknown): boolean {
  return err instanceof Error && err.message.includes('Violation de cloisonnement multi-tenant');
}

export async function buildMediaApp(options: MediaAppOptions = {}): Promise<{
  app: FastifyInstance;
  repository: InMemoryMediaRepository;
}> {
  const repository = options.repository ?? new InMemoryMediaRepository();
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
          'Accès interdit : ce média appartient à une autre organisation.'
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
      return sendProblem(
        reply,
        ProblemPresets.validationError(error.message, correlationId, error.errors)
      );
    }

    request.log.error(error);
    return sendProblem(reply, {
      type: 'https://api.neria.ci/problems/internal-error',
      title: 'Erreur interne',
      status: 500,
      detail: 'Une erreur inattendue est survenue dans media-service.',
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
    service: 'media-service',
    timestamp: new Date().toISOString(),
  }));

  // --------------------------------------------------------------------------
  // POST /v1/media/uploads
  // --------------------------------------------------------------------------
  app.post('/v1/media/uploads', async (request, reply) => {
    const ctx = await requireAuth(request, reply);
    if (!ctx) return;

    const parsed = InitMediaUploadBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Les métadonnées de session d’upload sont invalides.',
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
        userId: ctx.userId,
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

    const result = repository.initUpload(ctx, parsed.data);

    if (idempotencyKey) {
      repository.saveIdempotency({
        key: idempotencyKey,
        request_hash: requestHash,
        response_status: 201,
        response_body: result,
      });
    }

    return reply.code(201).send(result);
  });

  // --------------------------------------------------------------------------
  // POST /v1/media/uploads/:id/complete (RG-12 vérification SHA-256)
  // --------------------------------------------------------------------------
  app.post<{ Params: { id: string } }>('/v1/media/uploads/:id/complete', async (request, reply) => {
    const ctx = await requireAuth(request, reply);
    if (!ctx) return;

    const parsed = CompleteMediaUploadBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Le corps de finalisation d’upload est invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const result = repository.completeUpload(
      ctx,
      request.params.id,
      request.correlationId,
      parsed.data
    );

    return reply.code(202).send(result);
  });

  // --------------------------------------------------------------------------
  // GET /v1/media/:id/url?variant=thumb|medium|original (URL signée 15 min)
  // --------------------------------------------------------------------------
  app.get<{ Params: { id: string } }>('/v1/media/:id/url', async (request, reply) => {
    const ctx = await requireAuth(request, reply);
    if (!ctx) return;

    const parsed = GetMediaUrlQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Le paramètre variant est invalide (valeurs attendues : thumb, medium, original).',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const signed = repository.getSignedMediaUrl(ctx, request.params.id, parsed.data.variant);
    return reply.code(200).send(signed);
  });

  return { app, repository };
}
