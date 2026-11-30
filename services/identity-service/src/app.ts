import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { v7 as uuidv7 } from 'uuid';
import {
  PROBLEM_CONTENT_TYPE,
  ProblemPresets,
  type ProblemDetails,
} from '@neria/btp-shared';
import {
  createJwtKeyManager,
  generateOpaqueToken,
  generateSixDigitOtp,
  REFRESH_TOKEN_TTL_DAYS,
  sha256Hex,
  type AccessTokenClaims,
  type JwtKeyManager,
} from './crypto/jwt.js';
import { hashPassword, verifyPassword } from './crypto/password.js';
import { createGoogleTokenVerifier, type GoogleTokenVerifier } from './crypto/google.js';
import {
  AddOrganizationMemberBodySchema,
  AdminAuditLogsQuerySchema,
  AdminUsersQuerySchema,
  CreateOrganizationBodySchema,
  GoogleAuthBodySchema,
  LoginBodySchema,
  LogoutBodySchema,
  PublicWaitlistBodySchema,
  RecordConsentBodySchema,
  RefreshTokenBodySchema,
  RegisterBodySchema,
  RequestOtpBodySchema,
  VerifyOtpBodySchema,
} from './schemas.js';
import {
  InMemoryIdentityRepository,
  OTP_RATE_LIMIT_MAX_PER_HOUR,
  OTP_TTL_SECONDS,
  toPublicUser,
  type OrganizationType,
  type ProfessionalSpecialty,
} from './store/memory-repository.js';

declare module 'fastify' {
  interface FastifyRequest {
    correlationId: string;
    auth?: AccessTokenClaims;
  }
}

export interface IdentityAppOptions {
  repository?: InMemoryIdentityRepository;
  jwtManager?: JwtKeyManager;
  logger?: boolean;
  /** En dev/test uniquement : permet d'injecter un générateur OTP déterministe */
  otpGenerator?: () => string;
  /** Permet de forcer l'exposition de dev_otp_code en test */
  enableDevOtpPreview?: boolean;
  /** Client ID Google OAuth2 (si renseigné, active la vérification réelle via JWKS Google) */
  googleClientId?: string;
  /** Permet d'injecter un vérificateur Google ID Token en test */
  googleTokenVerifier?: GoogleTokenVerifier;
}

function mapSpecialtyToOrgType(
  profileType: 'owner' | 'professional',
  specialty?: ProfessionalSpecialty
): OrganizationType {
  if (profileType !== 'professional') {
    return 'individual';
  }
  switch (specialty) {
    case 'architect':
      return 'architect_firm';
    case 'developer':
      return 'developer';
    case 'contractor':
    case 'site_manager':
    case 'engineer':
    default:
      return 'contractor';
  }
}

function shouldExposeDevOtp(options: IdentityAppOptions, forRegister = false): boolean {
  if (typeof options.enableDevOtpPreview === 'boolean') {
    return options.enableDevOtpPreview;
  }
  const envFlag = process.env['ENABLE_DEV_OTP_PREVIEW'];
  if (envFlag === 'true') {
    return true;
  }
  if (envFlag === 'false') {
    return false;
  }
  if (process.env['NODE_ENV'] !== 'production') {
    return true;
  }
  if (forRegister && !process.env['SMTP_HOST']) {
    return true;
  }
  return false;
}

function generatePlaceholderPhone(): string {
  const randomDigits = Math.floor(10_000_000 + Math.random() * 89_999_999).toString();
  return `+22500${randomDigits}`;
}

function sendProblem(reply: FastifyReply, problem: ProblemDetails) {
  return reply
    .code(problem.status)
    .header('content-type', PROBLEM_CONTENT_TYPE)
    .send(problem);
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

function formatZodErrors(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : '_root';
    const existing = errors[key] ?? [];
    existing.push(issue.message);
    errors[key] = existing;
  }
  return errors;
}

export async function buildIdentityApp(options: IdentityAppOptions = {}): Promise<{
  app: FastifyInstance;
  repository: InMemoryIdentityRepository;
  jwtManager: JwtKeyManager;
}> {
  const repository = options.repository ?? new InMemoryIdentityRepository();
  const jwtManager = options.jwtManager ?? (await createJwtKeyManager());
  const otpGenerator = options.otpGenerator ?? generateSixDigitOtp;
  const googleTokenVerifier =
    options.googleTokenVerifier ?? createGoogleTokenVerifier(options.googleClientId);

  const app = Fastify({
    logger: options.logger ?? false,
  });

  // Correlation ID hook
  app.addHook('onRequest', async (request, reply) => {
    const headerVal = request.headers['x-correlation-id'];
    const correlationId =
      typeof headerVal === 'string' && headerVal.trim().length > 0 ? headerVal.trim() : uuidv7();
    request.correlationId = correlationId;
    reply.header('x-correlation-id', correlationId);
  });

  // Global RFC 9457 error handler
  app.setErrorHandler((error, request, reply) => {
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

  // Auth helper
  async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<boolean> {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      sendProblem(reply, ProblemPresets.unauthorized(request.correlationId));
      return false;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    try {
      request.auth = await jwtManager.verifyAccessToken(token);
      return true;
    } catch {
      sendProblem(
        reply,
        ProblemPresets.unauthorized(request.correlationId, 'Jeton d’accès invalide ou expiré.')
      );
      return false;
    }
  }

  async function requireSuperAdmin(request: FastifyRequest, reply: FastifyReply): Promise<boolean> {
    const ok = await requireAuth(request, reply);
    if (!ok) {
      return false;
    }
    if (request.auth?.global_role !== 'super_admin' || !request.auth.mfa_verified) {
      sendProblem(
        reply,
        ProblemPresets.forbidden(
          request.correlationId,
          'Accès réservé exclusivement au rôle super_admin avec vérification MFA/OTP active.'
        )
      );
      return false;
    }
    return true;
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
    if (!key) {
      return;
    }
    repository.idempotencyKeys.set(key, {
      key,
      request_hash: requestHash,
      response_status: status,
      response_body: body,
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
  }

  // ==========================================================================
  // HEALTH & JWKS
  // ==========================================================================
  app.get('/health', async () => ({
    status: 'ok',
    service: 'identity-service',
    timestamp: new Date().toISOString(),
  }));

  app.get('/v1/.well-known/jwks.json', async () => {
    return jwtManager.getJwks();
  });

  // ==========================================================================
  // AUTH : INSCRIPTION COMPLÈTE (OWNER + PRO), OTP EMAIL, GOOGLE & LOGIN
  // ==========================================================================
  app.post('/v1/auth/register', async (request, reply) => {
    const idem = checkIdempotency(request, reply, 'POST:/v1/auth/register');
    if (idem.hit) return;

    const parsed = RegisterBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Données d’inscription invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const data = parsed.data;
    const normalizedEmail = data.email.trim().toLowerCase();

    if (repository.findUserByEmail(normalizedEmail)) {
      return sendProblem(
        reply,
        ProblemPresets.conflict(
          request.correlationId,
          'Un compte Neria existe déjà avec cette adresse e-mail.'
        )
      );
    }

    if (data.phone_e164 && repository.findUserByPhone(data.phone_e164)) {
      return sendProblem(
        reply,
        ProblemPresets.conflict(
          request.correlationId,
          'Un compte Neria existe déjà avec ce numéro de téléphone.'
        )
      );
    }

    const recentOtpCount = repository.countRecentOtpRequests(normalizedEmail);
    if (recentOtpCount >= OTP_RATE_LIMIT_MAX_PER_HOUR) {
      return sendProblem(
        reply,
        ProblemPresets.tooManyRequests(
          request.correlationId,
          `Limite atteinte : maximum ${OTP_RATE_LIMIT_MAX_PER_HOUR} demandes OTP par heure pour cette adresse e-mail.`
        )
      );
    }

    const passwordHash = data.password ? hashPassword(data.password) : null;
    const isPro = data.profile_type === 'professional';
    const user = repository.createUser({
      fullName: data.full_name,
      phoneE164: data.phone_e164 ?? generatePlaceholderPhone(),
      email: normalizedEmail,
      passwordHash,
      emailVerified: false,
      globalRole: isPro ? 'professional' : 'owner',
      companyName: isPro ? (data.company_name ?? null) : null,
      specialty: isPro ? (data.specialty ?? null) : null,
      city: data.city ?? null,
      countryCode: data.country_code,
    });

    const orgType = mapSpecialtyToOrgType(data.profile_type, data.specialty);
    const orgName = isPro && data.company_name ? data.company_name : `Espace ${user.full_name}`;
    const { organization } = repository.createOrganizationWithPilotSubscription({
      ownerUserId: user.id,
      name: orgName,
      type: orgType,
      countryCode: data.country_code,
      correlationId: request.correlationId,
    });

    // Enregistrement du consentement CGU Intermédiaire pur + Outbox LegalConsentAccepted
    repository.recordLegalConsent({
      organizationId: organization.id,
      userId: user.id,
      documentType: 'cgu_intermediary',
      documentVersion: data.cgu_version,
      ipAddress: request.ip,
      userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
      correlationId: request.correlationId,
    });

    // Génération et envoi du code OTP à 6 chiffres par e-mail
    const plainCode = otpGenerator();
    const otpRecord = repository.createOtpCode({
      target: normalizedEmail,
      channel: 'email',
      codeHash: sha256Hex(plainCode),
      plainCodeForDev: plainCode,
    });

    repository.recordAuditLog({
      organizationId: organization.id,
      actorUserId: user.id,
      action: 'auth.register',
      resourceType: 'user',
      resourceId: user.id,
      ipAddress: request.ip,
      userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
      correlationId: request.correlationId,
    });

    const exposeDevOtp = shouldExposeDevOtp(options, true);
    const responseBody = {
      user: toPublicUser(user),
      organization: {
        id: organization.id,
        name: organization.name,
        type: organization.type,
        country_code: organization.country_code,
        status: organization.status,
      },
      otp: {
        request_id: otpRecord.id,
        target: normalizedEmail,
        channel: 'email' as const,
        expires_in_seconds: OTP_TTL_SECONDS,
        ...(exposeDevOtp ? { dev_otp_code: plainCode } : {}),
      },
      ...(exposeDevOtp ? { dev_otp_code: plainCode } : {}),
    };

    saveIdempotency(idem.key, idem.requestHash, 201, responseBody);
    return reply.code(201).send(responseBody);
  });

  app.post('/v1/auth/otp/request', async (request, reply) => {
    const parsed = RequestOtpBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Requête OTP invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const { target, channel } = parsed.data;
    const recentCount = repository.countRecentOtpRequests(target);
    if (recentCount >= OTP_RATE_LIMIT_MAX_PER_HOUR) {
      return sendProblem(
        reply,
        ProblemPresets.tooManyRequests(
          request.correlationId,
          `Limite atteinte : maximum ${OTP_RATE_LIMIT_MAX_PER_HOUR} demandes OTP par heure pour ce destinataire.`
        )
      );
    }

    const plainCode = otpGenerator();
    const otpRecord = repository.createOtpCode({
      target,
      channel,
      codeHash: sha256Hex(plainCode),
      plainCodeForDev: plainCode,
    });

    const exposeDevOtp = shouldExposeDevOtp(options, false);
    return reply.code(202).send({
      request_id: otpRecord.id,
      target,
      channel,
      expires_in_seconds: OTP_TTL_SECONDS,
      ...(exposeDevOtp ? { dev_otp_code: plainCode } : {}),
    });
  });

  app.post('/v1/auth/otp/verify', async (request, reply) => {
    const parsed = VerifyOtpBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Format de vérification OTP invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const { target, code, device_info, full_name } = parsed.data;
    const activeOtp = repository.findLatestActiveOtp(target);
    if (!activeOtp) {
      return sendProblem(
        reply,
        ProblemPresets.unauthorized(request.correlationId, 'Code OTP expiré ou introuvable.')
      );
    }

    activeOtp.attempts += 1;
    if (activeOtp.attempts > 5 || activeOtp.code_hash !== sha256Hex(code)) {
      return sendProblem(
        reply,
        ProblemPresets.unauthorized(request.correlationId, 'Code OTP incorrect.')
      );
    }

    activeOtp.consumed_at = new Date();

    const isEmail = target.includes('@');
    let user = repository.findUserByTarget(target);
    if (!user) {
      user = repository.createUser({
        fullName: full_name ?? 'Utilisateur Neria',
        phoneE164: isEmail ? generatePlaceholderPhone() : target,
        email: isEmail ? target : null,
        emailVerified: isEmail,
      });
      // Créer automatiquement une organisation personnelle + plan pilote gratuit (RG-42)
      repository.createOrganizationWithPilotSubscription({
        ownerUserId: user.id,
        name: `Espace ${user.full_name}`,
        type: 'individual',
        correlationId: request.correlationId,
      });
    } else {
      user.last_login_at = new Date().toISOString();
      if (isEmail) {
        user.email_verified = true;
      }
    }

    const userOrgs = repository.getUserOrganizations(user.id);
    const primaryOrgId = userOrgs[0]?.id ?? null;

    const { token: accessToken, expiresInSeconds } = await jwtManager.signAccessToken({
      userId: user.id,
      organizationId: primaryOrgId,
      globalRole: user.global_role,
      phoneE164: user.phone_e164,
      mfaVerified: true,
    });

    const plainRefresh = generateOpaqueToken(32);
    repository.createRefreshToken({
      userId: user.id,
      tokenHash: sha256Hex(plainRefresh),
      deviceInfo: device_info ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
    });

    repository.recordAuditLog({
      organizationId: primaryOrgId,
      actorUserId: user.id,
      action: 'auth.otp.verified',
      resourceType: 'user',
      resourceId: user.id,
      ipAddress: request.ip,
      userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
      correlationId: request.correlationId,
    });

    return reply.code(200).send({
      access_token: accessToken,
      refresh_token: plainRefresh,
      token_type: 'Bearer',
      expires_in_seconds: expiresInSeconds,
      user: toPublicUser(user),
    });
  });

  app.post('/v1/auth/google', async (request, reply) => {
    const parsed = GoogleAuthBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Requête d’authentification Google invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const data = parsed.data;
    let googleIdentity;
    try {
      googleIdentity = await googleTokenVerifier(data.id_token);
    } catch {
      return sendProblem(
        reply,
        ProblemPresets.unauthorized(
          request.correlationId,
          'Jeton Google ID invalide ou expiré.'
        )
      );
    }

    let user =
      repository.findUserByGoogleSub(googleIdentity.sub) ??
      repository.findUserByEmail(googleIdentity.email);
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const profileType = data.profile_type ?? 'owner';
      const isPro = profileType === 'professional';
      const fallbackName = googleIdentity.email.split('@')[0] || 'Utilisateur Neria';

      user = repository.createUser({
        fullName: googleIdentity.name ?? fallbackName,
        phoneE164: generatePlaceholderPhone(),
        email: googleIdentity.email,
        googleSub: googleIdentity.sub,
        emailVerified: googleIdentity.email_verified,
        globalRole: isPro ? 'professional' : 'owner',
        companyName: isPro ? (data.company_name ?? null) : null,
        specialty: isPro ? (data.specialty ?? null) : null,
        city: data.city ?? null,
        countryCode: data.country_code,
      });

      const orgType = mapSpecialtyToOrgType(profileType, data.specialty);
      const orgName = isPro && data.company_name ? data.company_name : `Espace ${user.full_name}`;
      const { organization } = repository.createOrganizationWithPilotSubscription({
        ownerUserId: user.id,
        name: orgName,
        type: orgType,
        countryCode: data.country_code,
        correlationId: request.correlationId,
      });

      if (data.cgu_accepted === true) {
        repository.recordLegalConsent({
          organizationId: organization.id,
          userId: user.id,
          documentType: 'cgu_intermediary',
          documentVersion: data.cgu_version,
          ipAddress: request.ip,
          userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
          correlationId: request.correlationId,
        });
      }
    } else {
      user.last_login_at = new Date().toISOString();
      if (!user.google_sub) {
        user.google_sub = googleIdentity.sub;
      }
      if (googleIdentity.email_verified) {
        user.email_verified = true;
      }
      if (data.cgu_accepted === true && !user.consent_accepted_at) {
        const primaryOrgId = repository.getUserOrganizations(user.id)[0]?.id ?? uuidv7();
        repository.recordLegalConsent({
          organizationId: primaryOrgId,
          userId: user.id,
          documentType: 'cgu_intermediary',
          documentVersion: data.cgu_version,
          ipAddress: request.ip,
          userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
          correlationId: request.correlationId,
        });
      }
    }

    const userOrgs = repository.getUserOrganizations(user.id);
    const primaryOrgId = userOrgs[0]?.id ?? null;

    const { token: accessToken, expiresInSeconds } = await jwtManager.signAccessToken({
      userId: user.id,
      organizationId: primaryOrgId,
      globalRole: user.global_role,
      phoneE164: user.phone_e164,
      mfaVerified: true,
    });

    const plainRefresh = generateOpaqueToken(32);
    repository.createRefreshToken({
      userId: user.id,
      tokenHash: sha256Hex(plainRefresh),
      deviceInfo: data.device_info ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
    });

    repository.recordAuditLog({
      organizationId: primaryOrgId,
      actorUserId: user.id,
      action: isNewUser ? 'auth.google.register' : 'auth.google.login',
      resourceType: 'user',
      resourceId: user.id,
      ipAddress: request.ip,
      userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
      correlationId: request.correlationId,
    });

    return reply.code(200).send({
      access_token: accessToken,
      refresh_token: plainRefresh,
      token_type: 'Bearer',
      expires_in_seconds: expiresInSeconds,
      is_new_user: isNewUser,
      user: toPublicUser(user),
    });
  });

  app.post('/v1/auth/login', async (request, reply) => {
    const clientIp = request.ip || 'unknown';
    const lockout = repository.getIpLoginLockout(clientIp);
    if (lockout.locked) {
      reply.header('retry-after', String(lockout.retryAfterSeconds));
      return sendProblem(
        reply,
        ProblemPresets.tooManyRequests(
          request.correlationId,
          `Trop de tentatives de connexion échouées. Réessayez dans ${Math.ceil(lockout.retryAfterSeconds / 60)} minute(s).`
        )
      );
    }

    const parsed = LoginBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Format de connexion invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const { email, password, device_info } = parsed.data;
    const user = repository.findUserByEmail(email);

    if (!user || !verifyPassword(password, user.password_hash)) {
      const attempt = repository.recordFailedLoginAttempt(clientIp);
      if (user) {
        const primaryOrgId = repository.getUserOrganizations(user.id)[0]?.id ?? null;
        repository.recordAuditLog({
          organizationId: primaryOrgId,
          actorUserId: user.id,
          action: 'auth.login.failed',
          resourceType: 'user',
          resourceId: user.id,
          ipAddress: clientIp,
          userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
          correlationId: request.correlationId,
        });
      }

      if (attempt.locked) {
        reply.header('retry-after', String(attempt.retryAfterSeconds));
        return sendProblem(
          reply,
          ProblemPresets.tooManyRequests(
            request.correlationId,
            'Trop de tentatives de connexion échouées. Compte temporairement verrouillé pendant 15 minutes.'
          )
        );
      }

      return sendProblem(
        reply,
        ProblemPresets.unauthorized(
          request.correlationId,
          'Adresse e-mail ou mot de passe incorrect.'
        )
      );
    }

    repository.resetFailedLoginAttempts(clientIp);
    user.last_login_at = new Date().toISOString();

    const userOrgs = repository.getUserOrganizations(user.id);
    const primaryOrgId = userOrgs[0]?.id ?? null;

    const { token: accessToken, expiresInSeconds } = await jwtManager.signAccessToken({
      userId: user.id,
      organizationId: primaryOrgId,
      globalRole: user.global_role,
      phoneE164: user.phone_e164,
      mfaVerified: user.email_verified,
    });

    const plainRefresh = generateOpaqueToken(32);
    repository.createRefreshToken({
      userId: user.id,
      tokenHash: sha256Hex(plainRefresh),
      deviceInfo: device_info ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
    });

    repository.recordAuditLog({
      organizationId: primaryOrgId,
      actorUserId: user.id,
      action: 'auth.login.succeeded',
      resourceType: 'user',
      resourceId: user.id,
      ipAddress: clientIp,
      userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
      correlationId: request.correlationId,
    });

    return reply.code(200).send({
      access_token: accessToken,
      refresh_token: plainRefresh,
      token_type: 'Bearer',
      expires_in_seconds: expiresInSeconds,
      user: toPublicUser(user),
    });
  });

  app.post('/v1/auth/refresh', async (request, reply) => {
    const parsed = RefreshTokenBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Refresh token invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const tokenHash = sha256Hex(parsed.data.refresh_token);
    const stored = repository.refreshTokens.get(tokenHash);
    if (!stored || stored.revoked_at !== null || stored.expires_at.getTime() <= Date.now()) {
      return sendProblem(
        reply,
        ProblemPresets.unauthorized(request.correlationId, 'Refresh token révoqué ou expiré.')
      );
    }

    const user = repository.users.get(stored.user_id);
    if (!user) {
      return sendProblem(
        reply,
        ProblemPresets.unauthorized(request.correlationId, 'Utilisateur introuvable.')
      );
    }

    // Rotation stricte du refresh token
    stored.revoked_at = new Date();
    const nextRefresh = generateOpaqueToken(32);
    repository.createRefreshToken({
      userId: user.id,
      tokenHash: sha256Hex(nextRefresh),
      deviceInfo: stored.device_info,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
    });

    const userOrgs = repository.getUserOrganizations(user.id);
    const primaryOrgId = userOrgs[0]?.id ?? null;

    const { token: accessToken, expiresInSeconds } = await jwtManager.signAccessToken({
      userId: user.id,
      organizationId: primaryOrgId,
      globalRole: user.global_role,
      phoneE164: user.phone_e164,
      mfaVerified: true,
    });

    return reply.code(200).send({
      access_token: accessToken,
      refresh_token: nextRefresh,
      token_type: 'Bearer',
      expires_in_seconds: expiresInSeconds,
    });
  });

  app.post('/v1/auth/logout', async (request, reply) => {
    const authed = await requireAuth(request, reply);
    if (!authed) return;

    const parsed = LogoutBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Refresh token requis pour la déconnexion.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const tokenHash = sha256Hex(parsed.data.refresh_token);
    const stored = repository.refreshTokens.get(tokenHash);
    if (stored && stored.user_id === request.auth?.sub) {
      stored.revoked_at = new Date();
    }

    if (request.auth) {
      repository.recordAuditLog({
        organizationId: request.auth.organization_id,
        actorUserId: request.auth.sub,
        action: 'auth.logout',
        resourceType: 'session',
        ipAddress: request.ip,
        userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
        correlationId: request.correlationId,
      });
    }

    return reply.code(204).send();
  });

  // ==========================================================================
  // LEGAL CONSENTS (CGU INTERMÉDIAIRE PUR + OUTBOX LegalConsentAccepted)
  // ==========================================================================
  app.post('/v1/auth/consents', async (request, reply) => {
    const authed = await requireAuth(request, reply);
    if (!authed || !request.auth) return;

    const idem = checkIdempotency(request, reply, 'POST:/v1/auth/consents');
    if (idem.hit) return;

    const parsed = RecordConsentBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Consentement légal invalide : le champ accepted doit être explicitement true.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const orgId =
      request.auth.organization_id ??
      repository.getUserOrganizations(request.auth.sub)[0]?.id ??
      uuidv7();

    const consent = repository.recordLegalConsent({
      organizationId: orgId,
      userId: request.auth.sub,
      documentType: parsed.data.document_type,
      documentVersion: parsed.data.document_version,
      projectId: parsed.data.project_id ?? null,
      ipAddress: request.ip,
      userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
      correlationId: request.correlationId,
    });

    repository.recordAuditLog({
      organizationId: orgId,
      actorUserId: request.auth.sub,
      action: 'legal.consent.accepted',
      resourceType: 'legal_consent',
      resourceId: consent.id,
      ipAddress: request.ip,
      userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
      correlationId: request.correlationId,
    });

    const responseBody = {
      id: consent.id,
      user_id: consent.user_id,
      document_type: consent.document_type,
      document_version: consent.document_version,
      project_id: consent.project_id,
      accepted_at: consent.accepted_at,
    };

    saveIdempotency(idem.key, idem.requestHash, 201, responseBody);
    return reply.code(201).send(responseBody);
  });

  // ==========================================================================
  // PROFILE, ORGANIZATIONS & SUBSCRIPTIONS (RG-42)
  // ==========================================================================
  app.get('/v1/me', async (request, reply) => {
    const authed = await requireAuth(request, reply);
    if (!authed || !request.auth) return;

    const user = repository.users.get(request.auth.sub);
    if (!user) {
      return sendProblem(reply, ProblemPresets.notFound(request.correlationId, 'Profil utilisateur introuvable.'));
    }

    const organizations = repository.getUserOrganizations(user.id);
    return reply.code(200).send({
      ...toPublicUser(user),
      organizations,
    });
  });

  app.post('/v1/organizations', async (request, reply) => {
    const authed = await requireAuth(request, reply);
    if (!authed || !request.auth) return;

    const idem = checkIdempotency(request, reply, 'POST:/v1/organizations');
    if (idem.hit) return;

    const parsed = CreateOrganizationBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Données d’organisation invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const { organization } = repository.createOrganizationWithPilotSubscription({
      ownerUserId: request.auth.sub,
      name: parsed.data.name,
      type: parsed.data.type,
      countryCode: parsed.data.country_code,
      correlationId: request.correlationId,
    });

    const responseBody = {
      id: organization.id,
      name: organization.name,
      type: organization.type,
      country_code: organization.country_code,
      status: organization.status,
    };

    saveIdempotency(idem.key, idem.requestHash, 201, responseBody);
    return reply.code(201).send(responseBody);
  });

  app.post<{ Params: { id: string } }>('/v1/organizations/:id/members', async (request, reply) => {
    const authed = await requireAuth(request, reply);
    if (!authed || !request.auth) return;

    const org = repository.organizations.get(request.params.id);
    if (!org) {
      return sendProblem(reply, ProblemPresets.notFound(request.correlationId, 'Organisation introuvable.'));
    }

    const callerMembership = repository.organizationMembers.find(
      (m) => m.organization_id === org.id && m.user_id === request.auth?.sub
    );
    if (
      request.auth.global_role !== 'super_admin' &&
      (!callerMembership || (callerMembership.role !== 'owner' && callerMembership.role !== 'admin'))
    ) {
      return sendProblem(
        reply,
        ProblemPresets.forbidden(
          request.correlationId,
          'Seuls les propriétaires ou administrateurs peuvent ajouter un membre.'
        )
      );
    }

    const parsed = AddOrganizationMemberBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Données membre invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const member = repository.addOrganizationMember({
      organizationId: org.id,
      userId: parsed.data.user_id,
      role: parsed.data.role,
    });

    return reply.code(201).send(member);
  });

  app.get('/v1/subscriptions/current', async (request, reply) => {
    const authed = await requireAuth(request, reply);
    if (!authed || !request.auth) return;

    const orgId =
      request.auth.organization_id ?? repository.getUserOrganizations(request.auth.sub)[0]?.id;
    if (!orgId) {
      return sendProblem(
        reply,
        ProblemPresets.notFound(request.correlationId, 'Aucune organisation active pour cet utilisateur.')
      );
    }

    const sub = repository.getOrEnsureSubscription(orgId);
    return reply.code(200).send(sub);
  });

  // ==========================================================================
  // PUBLIC WAITLIST (LANDING PAGE apps/web)
  // ==========================================================================
  app.post('/v1/public/waitlist', async (request, reply) => {
    const parsed = PublicWaitlistBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Inscription liste d’attente invalide.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const lead = repository.recordWaitlistLead({
      fullName: parsed.data.full_name,
      email: parsed.data.email ?? null,
      phoneE164: parsed.data.phone_e164 ?? null,
      profileType: parsed.data.profile_type,
      city: parsed.data.city ?? null,
      message: parsed.data.message ?? null,
      source: parsed.data.source,
    });

    return reply.code(201).send(lead);
  });

  // ==========================================================================
  // SUPER-ADMIN COCKPIT (FONDATEUR UNIQUEMENT)
  // ==========================================================================
  app.get('/v1/admin/overview', async (request, reply) => {
    const isAdmin = await requireSuperAdmin(request, reply);
    if (!isAdmin) return;

    return reply.code(200).send({
      total_users: repository.users.size,
      total_organizations: repository.organizations.size,
      active_projects: 0,
      pending_kyc_documents: 0,
      dlq_messages_count: 0,
      waitlist_leads_count: repository.waitlistLeads.length,
      generated_at: new Date().toISOString(),
    });
  });

  app.get('/v1/admin/users', async (request, reply) => {
    const isAdmin = await requireSuperAdmin(request, reply);
    if (!isAdmin) return;

    const parsed = AdminUsersQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Paramètres de filtrage utilisateurs invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const { cursor, limit, global_role, query } = parsed.data;
    let list = Array.from(repository.users.values());
    if (global_role) {
      list = list.filter((u) => u.global_role === global_role);
    }
    if (query) {
      const q = query.toLowerCase();
      list = list.filter(
        (u) =>
          u.full_name.toLowerCase().includes(q) ||
          u.phone_e164.toLowerCase().includes(q) ||
          (u.email && u.email.toLowerCase().includes(q))
      );
    }

    return reply.code(200).send(
      paginateByCursor(
        list.map((u) => toPublicUser(u)),
        cursor,
        limit
      )
    );
  });

  app.get('/v1/admin/audit-logs', async (request, reply) => {
    const isAdmin = await requireSuperAdmin(request, reply);
    if (!isAdmin) return;

    const parsed = AdminAuditLogsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendProblem(
        reply,
        ProblemPresets.validationError(
          'Paramètres de filtrage audit-logs invalides.',
          request.correlationId,
          formatZodErrors(parsed.error.issues)
        )
      );
    }

    const { cursor, limit, actor_user_id, action } = parsed.data;
    let list = [...repository.auditLogs];
    if (actor_user_id) {
      list = list.filter((l) => l.actor_user_id === actor_user_id);
    }
    if (action) {
      list = list.filter((l) => l.action === action);
    }

    return reply.code(200).send(paginateByCursor(list, cursor, limit));
  });

  return { app, repository, jwtManager };
}
