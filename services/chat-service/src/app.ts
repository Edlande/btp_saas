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
  CreateChannelBodySchema,
  CreateChatMessageBodySchema,
  ListChannelMessagesQuerySchema,
  MarkChannelReadBodySchema,
  SyncChannelMessagesBodySchema,
} from './schemas.js';
import { ChatAccessError, InMemoryChatRepository } from './store/memory-repository.js';
import { WebSocketHub } from './realtime/ws-hub.js';

declare module 'fastify' {
  interface FastifyRequest {
    correlationId: string;
    auth?: AuthContext;
  }
}

export interface ChatAppOptions {
  repository?: InMemoryChatRepository;
  wsHub?: WebSocketHub;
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

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function isTenantViolationError(err: unknown): boolean {
  return err instanceof Error && err.message.includes('Violation de cloisonnement multi-tenant');
}

export async function buildChatApp(options: ChatAppOptions = {}): Promise<{
  app: FastifyInstance;
  repository: InMemoryChatRepository;
  wsHub: WebSocketHub;
}> {
  const wsHub = options.wsHub ?? options.repository?.wsHub ?? new WebSocketHub();
  const repository = options.repository ?? new InMemoryChatRepository(wsHub);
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
    if (error instanceof ChatAccessError) {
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
      detail: 'Une erreur inattendue est survenue dans chat-service.',
      correlation_id: request.correlationId,
    });
  });

  async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<TenantContext | null> {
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
    service: 'chat-service',
    active_ws_sessions: wsHub.getActiveSessionCount(),
    timestamp: new Date().toISOString(),
  }));

  // GET /v1/projects/:id/channels
  app.get<{ Params: { id: string } }>('/v1/projects/:id/channels', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const channels = repository.listProjectChannels(tenant, request.params.id);
    return reply.code(200).send({
      data: channels,
      presence: {
        online_users: wsHub.getOnlineUserIds(request.params.id),
      },
    });
  });

  // POST /v1/projects/:id/channels
  app.post<{ Params: { id: string } }>('/v1/projects/:id/channels', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const idem = checkIdempotency(request, reply, `POST:/v1/projects/${request.params.id}/channels`);
    if (idem === 'replayed' || idem === 'conflict') return;

    const parsed = CreateChannelBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Les paramètres de création du canal sont invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const { channel } = repository.createChannel(tenant, {
      projectId: request.params.id,
      channelType: parsed.data.channel_type,
      contextId: parsed.data.context_id ?? null,
      title: parsed.data.title,
    });

    saveIdempotency(idem, 201, channel);
    return reply.code(201).send(channel);
  });

  // GET /v1/channels/:cid/messages
  app.get<{ Params: { cid: string } }>('/v1/channels/:cid/messages', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const parsedQuery = ListChannelMessagesQuerySchema.safeParse(request.query);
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

    const allMessages = repository.listChannelMessages(tenant, request.params.cid);
    const page = paginateByCursor(allMessages, parsedQuery.data.cursor, parsedQuery.data.limit);
    return reply.code(200).send(page);
  });

  // POST /v1/channels/:cid/messages
  app.post<{ Params: { cid: string } }>('/v1/channels/:cid/messages', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const idem = checkIdempotency(request, reply, `POST:/v1/channels/${request.params.cid}/messages`);
    if (idem === 'replayed' || idem === 'conflict') return;

    const parsed = CreateChatMessageBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Le contenu du message est invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const { message } = repository.postMessage(tenant, {
      channelId: request.params.cid,
      clientMessageId: parsed.data.client_message_id,
      messageType: parsed.data.message_type,
      body: parsed.data.body ?? null,
      mediaId: parsed.data.media_id ?? null,
      gps: parsed.data.gps ?? null,
      replyToMessageId: parsed.data.reply_to_message_id ?? null,
      mentions: parsed.data.mentions,
      correlationId: request.correlationId,
    });

    saveIdempotency(idem, 201, message);
    return reply.code(201).send(message);
  });

  // POST /v1/channels/:cid/messages/sync (lot offline idempotent)
  app.post<{ Params: { cid: string } }>('/v1/channels/:cid/messages/sync', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const idem = checkIdempotency(
      request,
      reply,
      `POST:/v1/channels/${request.params.cid}/messages/sync`
    );
    if (idem === 'replayed' || idem === 'conflict') return;

    const parsed = SyncChannelMessagesBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Le lot de synchronisation offline est invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const result = repository.syncMessagesBatch(tenant, {
      channelId: request.params.cid,
      messages: parsed.data.messages,
      correlationId: request.correlationId,
    });

    saveIdempotency(idem, 200, result);
    return reply.code(200).send(result);
  });

  // POST /v1/channels/:cid/read
  app.post<{ Params: { cid: string } }>('/v1/channels/:cid/read', async (request, reply) => {
    const tenant = await requireAuth(request, reply);
    if (!tenant) return;

    const parsed = MarkChannelReadBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'last_read_message_id invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    repository.markChannelRead(tenant, {
      channelId: request.params.cid,
      lastReadMessageId: parsed.data.last_read_message_id,
    });

    return reply.code(204).send();
  });

  return { app, repository, wsHub };
}
