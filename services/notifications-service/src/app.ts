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
  ListNotificationsQuerySchema,
  NotificationPreferencesBodySchema,
  ProviderWebhookBodySchema,
} from './schemas.js';
import { InMemoryNotificationsRepository } from './store/memory-repository.js';

declare module 'fastify' {
  interface FastifyRequest {
    correlationId: string;
    auth?: AuthContext;
  }
}

export interface NotificationsAppOptions {
  repository?: InMemoryNotificationsRepository;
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

export async function buildNotificationsApp(options: NotificationsAppOptions = {}): Promise<{
  app: FastifyInstance;
  repository: InMemoryNotificationsRepository;
}> {
  const repository = options.repository ?? new InMemoryNotificationsRepository();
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
    app.log.error(error);
    return sendProblem(reply, {
      type: 'https://api.neria.ci/problems/internal-error',
      title: 'Erreur interne',
      status: 500,
      detail: 'Une erreur inattendue est survenue dans notifications-service.',
      correlation_id: request.correlationId,
    });
  });

  async function requireAuth(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<TenantContext | null> {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      sendProblem(reply, ProblemPresets.unauthorized(request.correlationId));
      return null;
    }

    try {
      const auth = await jwtVerifier(authHeader.slice('Bearer '.length).trim());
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

  // Healthcheck
  app.get('/health', async () => ({
    status: 'ok',
    service: 'notifications-service',
    timestamp: new Date().toISOString(),
  }));

  // GET /v1/me/notification-preferences
  app.get('/v1/me/notification-preferences', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const prefs = repository.getOrCreatePreferences(tenant);
    return reply.code(200).send(prefs);
  });

  // PUT /v1/me/notification-preferences
  app.put('/v1/me/notification-preferences', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const parsed = NotificationPreferencesBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Les préférences de notification sont invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const updated = repository.updatePreferences(tenant, parsed.data);
    return reply.code(200).send(updated);
  });

  // GET /v1/notifications
  app.get('/v1/notifications', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const parsedQuery = ListNotificationsQuerySchema.safeParse(request.query);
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

    const items = repository.listUserNotifications(tenant);
    const page = paginateByCursor(items, parsedQuery.data.cursor, parsedQuery.data.limit);
    return reply.code(200).send(page);
  });

  // POST /v1/webhooks/whatsapp (RG-22 : bascule automatique SMS -> Email sur échec)
  app.post('/v1/webhooks/whatsapp', async (request, reply) => {
    const parsed = ProviderWebhookBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Payload webhook WhatsApp invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const result = repository.handleProviderWebhook({
      channel: 'whatsapp',
      providerMessageId: parsed.data.provider_message_id,
      status: parsed.data.status,
      errorDetail: parsed.data.error_detail ?? null,
      correlationId: request.correlationId,
    });

    return reply.code(200).send({
      acknowledged: true,
      matched: result.matched,
      fallback_channel: result.fallbackLog?.channel ?? null,
      fallback_log_id: result.fallbackLog?.id ?? null,
    });
  });

  // POST /v1/webhooks/sms (RG-22 : bascule automatique Email sur échec SMS)
  app.post('/v1/webhooks/sms', async (request, reply) => {
    const parsed = ProviderWebhookBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Payload webhook SMS invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const result = repository.handleProviderWebhook({
      channel: 'sms',
      providerMessageId: parsed.data.provider_message_id,
      status: parsed.data.status,
      errorDetail: parsed.data.error_detail ?? null,
      correlationId: request.correlationId,
    });

    return reply.code(200).send({
      acknowledged: true,
      matched: result.matched,
      fallback_channel: result.fallbackLog?.channel ?? null,
      fallback_log_id: result.fallbackLog?.id ?? null,
    });
  });

  return { app, repository };
}
