import { v7 as uuidv7 } from 'uuid';
import { buildOutboxRecord, type OutboxRecord } from '@neria/btp-shared';
import type { GlobalRole } from '../crypto/jwt.js';

export type OtpChannel = 'whatsapp' | 'sms' | 'email';
export type OrganizationType = 'individual' | 'architect_firm' | 'contractor' | 'developer';
export type OrganizationMemberRole = 'owner' | 'admin' | 'member';
export type SubscriptionPlanCode = 'pilot_free' | 'diaspora_15k' | 'pro_40k' | 'enterprise';
export type SubscriptionStatus = 'active' | 'past_due_readonly' | 'cancelled';
export type LegalConsentDocumentType = 'cgu_intermediary' | 'privacy_policy_artci' | 'project_disclaimer';
export type ProfessionalSpecialty =
  | 'contractor'
  | 'architect'
  | 'developer'
  | 'site_manager'
  | 'engineer';

export interface UserRecord {
  id: string;
  full_name: string;
  phone_e164: string;
  email: string | null;
  password_hash: string | null;
  google_sub: string | null;
  email_verified: boolean;
  global_role: GlobalRole;
  company_name: string | null;
  specialty: ProfessionalSpecialty | null;
  city: string | null;
  country_code: string;
  locale: string;
  consent_accepted_at: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface PublicUserView {
  id: string;
  full_name: string;
  phone_e164: string;
  email: string | null;
  email_verified: boolean;
  global_role: GlobalRole;
  company_name: string | null;
  specialty: ProfessionalSpecialty | null;
  city: string | null;
  country_code: string;
  locale: string;
  consent_accepted_at: string | null;
  last_login_at: string | null;
  created_at: string;
}

export function toPublicUser(user: UserRecord): PublicUserView {
  return {
    id: user.id,
    full_name: user.full_name,
    phone_e164: user.phone_e164,
    email: user.email,
    email_verified: user.email_verified,
    global_role: user.global_role,
    company_name: user.company_name,
    specialty: user.specialty,
    city: user.city,
    country_code: user.country_code,
    locale: user.locale,
    consent_accepted_at: user.consent_accepted_at,
    last_login_at: user.last_login_at,
    created_at: user.created_at,
  };
}

export interface OtpCodeRecord {
  id: string;
  target: string;
  channel: OtpChannel;
  code_hash: string;
  plain_code_for_dev?: string;
  attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
  created_at: Date;
}

export interface RefreshTokenRecord {
  id: string;
  user_id: string;
  token_hash: string;
  device_info: string | null;
  expires_at: Date;
  revoked_at: Date | null;
  created_at: Date;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  type: OrganizationType;
  country_code: string;
  status: 'active' | 'suspended';
  created_at: string;
}

export interface OrganizationMemberRecord {
  id: string;
  organization_id: string;
  user_id: string;
  role: OrganizationMemberRole;
  created_at: string;
}

export interface SubscriptionRecord {
  id: string;
  organization_id: string;
  plan_code: SubscriptionPlanCode;
  max_active_projects: number;
  status: SubscriptionStatus;
  readonly_since: string | null;
  current_period_end: string | null;
}

export interface LegalConsentRecord {
  id: string;
  organization_id: string;
  user_id: string;
  document_type: LegalConsentDocumentType;
  document_version: string;
  project_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  accepted_at: string;
}

export interface AuditLogRecord {
  id: string;
  organization_id: string | null;
  actor_user_id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  correlation_id: string;
  created_at: string;
}

export interface WaitlistLeadRecord {
  id: string;
  full_name: string;
  email: string | null;
  phone_e164: string | null;
  profile_type: string;
  city: string | null;
  message: string | null;
  source: string;
  created_at: string;
}

export interface IdempotencyRecord {
  key: string;
  request_hash: string;
  response_status: number;
  response_body: unknown;
  expires_at: Date;
}

export interface LoginAttemptState {
  failed_count: number;
  locked_until: Date | null;
  last_failed_at: Date;
}

export const OTP_RATE_LIMIT_MAX_PER_HOUR = 5;
export const OTP_TTL_SECONDS = 300;
export const READONLY_GRACE_DAYS = 30;
export const LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_SECONDS = 15 * 60; // 15 minutes

export class InMemoryIdentityRepository {
  readonly users = new Map<string, UserRecord>();
  readonly otpCodes: OtpCodeRecord[] = [];
  readonly refreshTokens = new Map<string, RefreshTokenRecord>();
  readonly organizations = new Map<string, OrganizationRecord>();
  readonly organizationMembers: OrganizationMemberRecord[] = [];
  readonly subscriptions = new Map<string, SubscriptionRecord>(); // keyed by organization_id
  readonly legalConsents: LegalConsentRecord[] = [];
  readonly auditLogs: AuditLogRecord[] = [];
  readonly waitlistLeads: WaitlistLeadRecord[] = [];
  readonly outboxEvents: OutboxRecord[] = [];
  readonly idempotencyKeys = new Map<string, IdempotencyRecord>();
  readonly loginAttemptsByIp = new Map<string, LoginAttemptState>();

  getIpLoginLockout(ip: string, now = new Date()): { locked: boolean; retryAfterSeconds: number } {
    const key = ip.trim() || 'unknown';
    const state = this.loginAttemptsByIp.get(key);
    if (!state || !state.locked_until) {
      return { locked: false, retryAfterSeconds: 0 };
    }
    const diffMs = state.locked_until.getTime() - now.getTime();
    if (diffMs <= 0) {
      this.loginAttemptsByIp.delete(key);
      return { locked: false, retryAfterSeconds: 0 };
    }
    return {
      locked: true,
      retryAfterSeconds: Math.ceil(diffMs / 1000),
    };
  }

  recordFailedLoginAttempt(
    ip: string,
    now = new Date()
  ): { locked: boolean; failedCount: number; retryAfterSeconds: number } {
    const key = ip.trim() || 'unknown';
    const existing = this.loginAttemptsByIp.get(key);

    // Réinitialise la fenêtre si le dernier échec date de plus de 15 minutes
    const expired =
      existing &&
      (!existing.locked_until || existing.locked_until.getTime() <= now.getTime()) &&
      now.getTime() - existing.last_failed_at.getTime() > LOGIN_LOCKOUT_SECONDS * 1000;

    const nextCount = expired || !existing ? 1 : existing.failed_count + 1;
    const lockedUntil =
      nextCount >= LOGIN_MAX_FAILED_ATTEMPTS
        ? new Date(now.getTime() + LOGIN_LOCKOUT_SECONDS * 1000)
        : null;

    this.loginAttemptsByIp.set(key, {
      failed_count: nextCount,
      locked_until: lockedUntil,
      last_failed_at: now,
    });

    return {
      locked: lockedUntil !== null,
      failedCount: nextCount,
      retryAfterSeconds: lockedUntil ? LOGIN_LOCKOUT_SECONDS : 0,
    };
  }

  resetFailedLoginAttempts(ip: string): void {
    const key = ip.trim() || 'unknown';
    this.loginAttemptsByIp.delete(key);
  }

  countRecentOtpRequests(target: string, now = new Date()): number {
    const oneHourAgo = now.getTime() - 60 * 60 * 1000;
    const normalized = target.trim().toLowerCase();
    return this.otpCodes.filter(
      (otp) => otp.target.toLowerCase() === normalized && otp.created_at.getTime() >= oneHourAgo
    ).length;
  }

  createOtpCode(input: {
    target: string;
    channel: OtpChannel;
    codeHash: string;
    plainCodeForDev?: string;
    now?: Date;
  }): OtpCodeRecord {
    const now = input.now ?? new Date();
    const record: OtpCodeRecord = {
      id: uuidv7(),
      target: input.target.trim(),
      channel: input.channel,
      code_hash: input.codeHash,
      plain_code_for_dev: input.plainCodeForDev,
      attempts: 0,
      expires_at: new Date(now.getTime() + OTP_TTL_SECONDS * 1000),
      consumed_at: null,
      created_at: now,
    };
    this.otpCodes.push(record);
    return record;
  }

  findLatestActiveOtp(target: string, now = new Date()): OtpCodeRecord | undefined {
    const normalized = target.trim().toLowerCase();
    for (let i = this.otpCodes.length - 1; i >= 0; i--) {
      const otp = this.otpCodes[i];
      if (
        otp &&
        otp.target.toLowerCase() === normalized &&
        otp.consumed_at === null &&
        otp.expires_at.getTime() > now.getTime()
      ) {
        return otp;
      }
    }
    return undefined;
  }

  findUserByTarget(target: string): UserRecord | undefined {
    const normalized = target.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (
        user.phone_e164.toLowerCase() === normalized ||
        (user.email && user.email.toLowerCase() === normalized)
      ) {
        return user;
      }
    }
    return undefined;
  }

  findUserByEmail(email: string): UserRecord | undefined {
    const normalized = email.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email && user.email.toLowerCase() === normalized) {
        return user;
      }
    }
    return undefined;
  }

  findUserByPhone(phoneE164: string): UserRecord | undefined {
    const normalized = phoneE164.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.phone_e164.toLowerCase() === normalized) {
        return user;
      }
    }
    return undefined;
  }

  findUserByGoogleSub(googleSub: string): UserRecord | undefined {
    const normalized = googleSub.trim();
    for (const user of this.users.values()) {
      if (user.google_sub && user.google_sub === normalized) {
        return user;
      }
    }
    return undefined;
  }

  createUser(input: {
    fullName: string;
    phoneE164: string;
    email?: string | null;
    passwordHash?: string | null;
    googleSub?: string | null;
    emailVerified?: boolean;
    globalRole?: GlobalRole;
    companyName?: string | null;
    specialty?: ProfessionalSpecialty | null;
    city?: string | null;
    countryCode?: string;
    locale?: string;
    now?: Date;
  }): UserRecord {
    const now = (input.now ?? new Date()).toISOString();
    const user: UserRecord = {
      id: uuidv7(),
      full_name: input.fullName,
      phone_e164: input.phoneE164,
      email: input.email ? input.email.trim().toLowerCase() : null,
      password_hash: input.passwordHash ?? null,
      google_sub: input.googleSub ?? null,
      email_verified: input.emailVerified ?? false,
      global_role: input.globalRole ?? 'owner',
      company_name: input.companyName ?? null,
      specialty: input.specialty ?? null,
      city: input.city ?? null,
      country_code: input.countryCode ?? 'CI',
      locale: input.locale ?? 'fr_CI',
      consent_accepted_at: null,
      last_login_at: now,
      created_at: now,
    };
    this.users.set(user.id, user);
    return user;
  }

  createOrganizationWithPilotSubscription(input: {
    ownerUserId: string;
    name: string;
    type: OrganizationType;
    countryCode?: string;
    correlationId: string;
    now?: Date;
  }): {
    organization: OrganizationRecord;
    membership: OrganizationMemberRecord;
    subscription: SubscriptionRecord;
  } {
    const now = input.now ?? new Date();
    const iso = now.toISOString();
    const organization: OrganizationRecord = {
      id: uuidv7(),
      name: input.name,
      type: input.type,
      country_code: input.countryCode ?? 'CI',
      status: 'active',
      created_at: iso,
    };
    this.organizations.set(organization.id, organization);

    const membership: OrganizationMemberRecord = {
      id: uuidv7(),
      organization_id: organization.id,
      user_id: input.ownerUserId,
      role: 'owner',
      created_at: iso,
    };
    this.organizationMembers.push(membership);

    // RG-42 : 1er projet gratuit pilote par défaut
    const subscription: SubscriptionRecord = {
      id: uuidv7(),
      organization_id: organization.id,
      plan_code: 'pilot_free',
      max_active_projects: 1,
      status: 'active',
      readonly_since: null,
      current_period_end: null,
    };
    this.subscriptions.set(organization.id, subscription);

    this.recordOutbox({
      eventType: 'OrganizationCreated',
      organizationId: organization.id,
      correlationId: input.correlationId,
      payload: {
        organization_id: organization.id,
        owner_user_id: input.ownerUserId,
        name: organization.name,
        type: organization.type,
        plan_code: subscription.plan_code,
        max_active_projects: subscription.max_active_projects,
      },
      now,
    });

    return { organization, membership, subscription };
  }

  getUserOrganizations(userId: string): Array<OrganizationRecord & { role: OrganizationMemberRole }> {
    const result: Array<OrganizationRecord & { role: OrganizationMemberRole }> = [];
    for (const m of this.organizationMembers) {
      if (m.user_id === userId) {
        const org = this.organizations.get(m.organization_id);
        if (org) {
          result.push({ ...org, role: m.role });
        }
      }
    }
    return result;
  }

  addOrganizationMember(input: {
    organizationId: string;
    userId: string;
    role: OrganizationMemberRole;
  }): OrganizationMemberRecord {
    const existing = this.organizationMembers.find(
      (m) => m.organization_id === input.organizationId && m.user_id === input.userId
    );
    if (existing) {
      existing.role = input.role;
      return existing;
    }

    const record: OrganizationMemberRecord = {
      id: uuidv7(),
      organization_id: input.organizationId,
      user_id: input.userId,
      role: input.role,
      created_at: new Date().toISOString(),
    };
    this.organizationMembers.push(record);
    return record;
  }

  getOrEnsureSubscription(organizationId: string): SubscriptionRecord {
    const existing = this.subscriptions.get(organizationId);
    if (existing) {
      return existing;
    }
    const created: SubscriptionRecord = {
      id: uuidv7(),
      organization_id: organizationId,
      plan_code: 'pilot_free',
      max_active_projects: 1,
      status: 'active',
      readonly_since: null,
      current_period_end: null,
    };
    this.subscriptions.set(organizationId, created);
    return created;
  }

  /**
   * RG-42 : Bascule un abonnement en mode lecture seule (30 jours de grâce sur impayé).
   */
  markSubscriptionPastDue(organizationId: string, now = new Date()): SubscriptionRecord {
    const sub = this.getOrEnsureSubscription(organizationId);
    sub.status = 'past_due_readonly';
    sub.readonly_since = now.toISOString();
    sub.current_period_end = new Date(
      now.getTime() + READONLY_GRACE_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    return sub;
  }

  createRefreshToken(input: {
    userId: string;
    tokenHash: string;
    deviceInfo?: string | null;
    expiresAt: Date;
  }): RefreshTokenRecord {
    const record: RefreshTokenRecord = {
      id: uuidv7(),
      user_id: input.userId,
      token_hash: input.tokenHash,
      device_info: input.deviceInfo ?? null,
      expires_at: input.expiresAt,
      revoked_at: null,
      created_at: new Date(),
    };
    this.refreshTokens.set(record.token_hash, record);
    return record;
  }

  recordLegalConsent(input: {
    organizationId: string;
    userId: string;
    documentType: LegalConsentDocumentType;
    documentVersion: string;
    projectId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    correlationId: string;
    now?: Date;
  }): LegalConsentRecord {
    const now = input.now ?? new Date();
    const record: LegalConsentRecord = {
      id: uuidv7(),
      organization_id: input.organizationId,
      user_id: input.userId,
      document_type: input.documentType,
      document_version: input.documentVersion,
      project_id: input.projectId ?? null,
      ip_address: input.ipAddress ?? null,
      user_agent: input.userAgent ?? null,
      accepted_at: now.toISOString(),
    };
    this.legalConsents.push(record);

    const user = this.users.get(input.userId);
    if (user && input.documentType === 'cgu_intermediary') {
      user.consent_accepted_at = record.accepted_at;
    }

    this.recordOutbox({
      eventType: 'LegalConsentAccepted',
      organizationId: input.organizationId,
      projectId: input.projectId ?? null,
      correlationId: input.correlationId,
      payload: {
        consent_id: record.id,
        user_id: record.user_id,
        document_type: record.document_type,
        document_version: record.document_version,
        project_id: record.project_id,
        ip_address: record.ip_address,
        accepted_at: record.accepted_at,
      },
      now,
    });

    return record;
  }

  recordAuditLog(input: {
    organizationId?: string | null;
    actorUserId: string;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    correlationId: string;
    now?: Date;
  }): AuditLogRecord {
    const record: AuditLogRecord = {
      id: uuidv7(),
      organization_id: input.organizationId ?? null,
      actor_user_id: input.actorUserId,
      action: input.action,
      resource_type: input.resourceType,
      resource_id: input.resourceId ?? null,
      ip_address: input.ipAddress ?? null,
      user_agent: input.userAgent ?? null,
      correlation_id: input.correlationId,
      created_at: (input.now ?? new Date()).toISOString(),
    };
    this.auditLogs.push(record);
    return record;
  }

  recordWaitlistLead(input: {
    fullName: string;
    email?: string | null;
    phoneE164?: string | null;
    profileType: string;
    city?: string | null;
    message?: string | null;
    source: string;
  }): WaitlistLeadRecord {
    const record: WaitlistLeadRecord = {
      id: uuidv7(),
      full_name: input.fullName,
      email: input.email ?? null,
      phone_e164: input.phoneE164 ?? null,
      profile_type: input.profileType,
      city: input.city ?? null,
      message: input.message ?? null,
      source: input.source,
      created_at: new Date().toISOString(),
    };
    this.waitlistLeads.push(record);
    return record;
  }

  recordOutbox<TPayload extends Record<string, unknown>>(input: {
    eventType: string;
    organizationId: string;
    projectId?: string | null;
    correlationId: string;
    payload: TPayload;
    now?: Date;
  }): OutboxRecord<TPayload> {
    const record = buildOutboxRecord({
      domain: 'identity',
      eventType: input.eventType,
      producer: 'identity-service',
      correlationId: input.correlationId,
      organizationId: input.organizationId,
      projectId: input.projectId ?? null,
      payload: input.payload,
      now: input.now,
    });
    this.outboxEvents.push(record);
    return record;
  }
}
