import { randomBytes } from 'node:crypto';
import { v7 as uuidv7 } from 'uuid';
import {
  assertTenantAccess,
  buildOutboxRecord,
  type EventEnvelope,
  type KycDocumentKind,
  type OutboxRecord,
  type TenantContext,
} from '@neria/btp-shared';
import type { DocumentCategory, DocumentVisibility } from '../schemas.js';
import {
  buildSignedStorageUrl,
  buildWatermarkText,
  defaultClamAvScanner,
  encryptAes256Gcm,
  KYC_PREVIEW_TTL_SECONDS,
  LEGAL_INTERMEDIARY_DISCLAIMER,
  REJECTED_KYC_PURGE_DAYS,
  REPORT_URL_TTL_SECONDS,
  sha256Hex,
  type AntivirusScanner,
} from '../domain/security.js';

export type KycStatus =
  | 'pending_scan'
  | 'pending_review'
  | 'approved'
  | 'needs_complement'
  | 'rejected'
  | 'quarantined';

export interface DocumentVersionRecord {
  id: string;
  organization_id: string;
  document_id: string;
  version_number: number;
  media_id: string;
  uploaded_by_user_id: string;
  checksum_sha256: string;
  created_at: string;
}

export interface ProjectDocumentRecord {
  id: string;
  organization_id: string;
  project_id: string;
  category: DocumentCategory;
  title: string;
  current_version: number;
  visibility: DocumentVisibility;
  created_at: string;
  updated_at: string;
  versions: DocumentVersionRecord[];
}

export interface KycDocumentRecord {
  id: string;
  organization_id: string;
  project_id: string | null;
  uploader_user_id: string;
  document_kind: KycDocumentKind;
  title: string;
  mime_type: string;
  size_bytes: number;
  checksum_sha256: string;
  storage_bucket: string;
  encrypted_s3_key: string;
  encryption_algorithm: 'AES-256-GCM';
  antivirus_status: 'pending' | 'clean' | 'infected';
  verification_status: KycStatus;
  reviewed_by_admin_id: string | null;
  review_reason: string | null;
  reviewed_at: string | null;
  purge_scheduled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentAccessAuditRecord {
  id: string;
  organization_id: string | null;
  kyc_document_id: string;
  actor_user_id: string;
  actor_role: string;
  action: 'preview_url_generated' | 'kyc_reviewed' | 'kyc_submitted';
  watermark_text: string | null;
  ip_address: string | null;
  correlation_id: string;
  created_at: string;
}

export interface LocalMilestoneSummary {
  milestone_id: string;
  organization_id: string;
  project_id: string;
  title: string;
  weight_pct: number;
  progress_pct: number;
  status: string;
}

export interface LocalJournalEntry {
  entry_id: string;
  organization_id: string;
  project_id: string;
  entry_type: string;
  severity: string;
  body: string;
  geo_status: string;
  captured_at: string;
}

export interface LocalBudgetSummary {
  project_id: string;
  organization_id: string;
  planned_budget_fcfa: number;
  spent_fcfa: number;
}

export interface LocalProjectMember {
  project_id: string;
  user_id: string;
  organization_id: string;
  full_name: string;
  project_role: string;
  revoked_at: string | null;
}

export interface ReportSnapshot {
  captured_at: string;
  project_id: string;
  organization_id: string;
  period_start: string;
  period_end: string;
  global_progress_pct: number;
  milestones: ReadonlyArray<Readonly<LocalMilestoneSummary>>;
  journal_entries: ReadonlyArray<Readonly<LocalJournalEntry>>;
  budget_summary: Readonly<LocalBudgetSummary> | null;
  legal_disclaimer: string;
  gotenberg_template: string;
}

export interface ReportRecord {
  id: string;
  organization_id: string;
  project_id: string;
  version_number: number;
  period_start: string;
  period_end: string;
  status: 'generating' | 'ready' | 'shared';
  pdf_s3_key: string;
  snapshot_json: Readonly<ReportSnapshot>;
  legal_disclaimer: string;
  signed_by_architect_id: string | null;
  shared_token_hash: string | null;
  shared_at: string | null;
  created_at: string;
}

export interface IdempotencyRecord {
  key: string;
  request_hash: string;
  response_code: number;
  response_body: unknown;
  expires_at: Date;
}

export class DocumentsDomainError extends Error {
  constructor(
    public readonly statusCode: 403 | 404 | 409,
    message: string
  ) {
    super(message);
    this.name = 'DocumentsDomainError';
  }
}

function deepFreeze<T>(obj: T): Readonly<T> {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        deepFreeze(value);
      }
    }
  }
  return obj;
}

export class InMemoryDocumentsRepository {
  readonly documents = new Map<string, ProjectDocumentRecord>();
  readonly kycDocuments = new Map<string, KycDocumentRecord>();
  readonly accessAuditLogs: DocumentAccessAuditRecord[] = [];
  readonly reports = new Map<string, ReportRecord>();
  readonly localMembers = new Map<string, LocalProjectMember>();
  readonly localMilestones = new Map<string, LocalMilestoneSummary>();
  readonly localJournalEntries = new Map<string, LocalJournalEntry>();
  readonly localBudgets = new Map<string, LocalBudgetSummary>();
  readonly outboxEvents: OutboxRecord[] = [];
  readonly processedEvents = new Set<string>();
  readonly idempotencyKeys = new Map<string, IdempotencyRecord>();

  constructor(private readonly scanner: AntivirusScanner = defaultClamAvScanner) {}

  upsertLocalMember(member: LocalProjectMember): void {
    this.localMembers.set(`${member.project_id}:${member.user_id}`, member);
  }

  upsertLocalMilestone(milestone: LocalMilestoneSummary): void {
    this.localMilestones.set(milestone.milestone_id, { ...milestone });
  }

  upsertLocalJournalEntry(entry: LocalJournalEntry): void {
    this.localJournalEntries.set(entry.entry_id, { ...entry });
  }

  upsertLocalBudget(budget: LocalBudgetSummary): void {
    this.localBudgets.set(budget.project_id, { ...budget });
  }

  assertProjectAccess(tenant: TenantContext, projectId: string): LocalProjectMember | null {
    if (tenant.isSuperAdmin) {
      return null;
    }

    const member = this.localMembers.get(`${projectId}:${tenant.userId}`);
    if (!member) {
      throw new DocumentsDomainError(
        403,
        'Accès refusé : vous ne faites pas partie des membres actifs de ce projet.'
      );
    }

    assertTenantAccess(tenant, member.organization_id);

    if (member.revoked_at !== null) {
      throw new DocumentsDomainError(403, 'Votre accès à ce projet a été révoqué.');
    }

    return member;
  }

  // ---------------------------------------------------------------------------
  // F-50 : Documents projet versionnés
  // ---------------------------------------------------------------------------
  listProjectDocuments(tenant: TenantContext, projectId: string): ProjectDocumentRecord[] {
    const member = this.assertProjectAccess(tenant, projectId);
    const isOwnerOnly = member?.project_role === 'owner';

    const list: ProjectDocumentRecord[] = [];
    for (const doc of this.documents.values()) {
      if (doc.project_id !== projectId) continue;
      if (!tenant.isSuperAdmin && doc.organization_id !== tenant.organizationId) continue;
      if (isOwnerOnly && doc.visibility === 'professionals_only') continue;
      list.push(doc);
    }

    return list.sort((a, b) => a.id.localeCompare(b.id));
  }

  uploadProjectDocument(
    tenant: TenantContext,
    input: {
      projectId: string;
      category: DocumentCategory;
      title: string;
      mediaId: string;
      checksumSha256: string;
      visibility: DocumentVisibility;
      now?: Date;
    }
  ): ProjectDocumentRecord {
    this.assertProjectAccess(tenant, input.projectId);
    const nowIso = (input.now ?? new Date()).toISOString();

    // Si un document avec le même titre et la même catégorie existe déjà sur le projet, on incrémente sa version (F-50)
    const existing = [...this.documents.values()].find(
      (d) =>
        d.project_id === input.projectId &&
        d.organization_id === tenant.organizationId &&
        d.category === input.category &&
        d.title.toLowerCase() === input.title.toLowerCase()
    );

    if (existing) {
      const nextVersion = existing.current_version + 1;
      const versionRecord: DocumentVersionRecord = {
        id: uuidv7(),
        organization_id: existing.organization_id,
        document_id: existing.id,
        version_number: nextVersion,
        media_id: input.mediaId,
        uploaded_by_user_id: tenant.userId,
        checksum_sha256: input.checksumSha256,
        created_at: nowIso,
      };
      existing.current_version = nextVersion;
      existing.visibility = input.visibility;
      existing.updated_at = nowIso;
      existing.versions.push(versionRecord);
      return existing;
    }

    const docId = uuidv7();
    const versionRecord: DocumentVersionRecord = {
      id: uuidv7(),
      organization_id: tenant.organizationId,
      document_id: docId,
      version_number: 1,
      media_id: input.mediaId,
      uploaded_by_user_id: tenant.userId,
      checksum_sha256: input.checksumSha256,
      created_at: nowIso,
    };

    const record: ProjectDocumentRecord = {
      id: docId,
      organization_id: tenant.organizationId,
      project_id: input.projectId,
      category: input.category,
      title: input.title,
      current_version: 1,
      visibility: input.visibility,
      created_at: nowIso,
      updated_at: nowIso,
      versions: [versionRecord],
    };

    this.documents.set(docId, record);
    return record;
  }

  // ---------------------------------------------------------------------------
  // Documents terrain / KYC sécurisés (docs/07)
  // ---------------------------------------------------------------------------
  submitKycDocument(
    tenant: TenantContext,
    input: {
      projectId?: string | null;
      documentKind: KycDocumentKind;
      title: string;
      mimeType: string;
      sizeBytes: number;
      expectedSha256: string;
      samplePayload?: string;
      actorRole: string;
      ipAddress?: string | null;
      correlationId: string;
      now?: Date;
    }
  ): {
    document: KycDocumentRecord;
    upload_url: string;
    expires_at: string;
  } {
    const now = input.now ?? new Date();
    const nowIso = now.toISOString();
    const docId = uuidv7();
    const rawS3Key = `kyc/${tenant.organizationId}/${docId}/${input.documentKind}`;
    const encryptedS3Key = encryptAes256Gcm(rawS3Key);

    // Scan antivirus ClamAV (simulable)
    const scan = this.scanner({
      title: input.title,
      checksumSha256: input.expectedSha256,
      samplePayload: input.samplePayload,
    });

    const isInfected = scan.status === 'infected';
    const record: KycDocumentRecord = {
      id: docId,
      organization_id: tenant.organizationId,
      project_id: input.projectId ?? null,
      uploader_user_id: tenant.userId,
      document_kind: input.documentKind,
      title: input.title,
      mime_type: input.mimeType,
      size_bytes: input.sizeBytes,
      checksum_sha256: input.expectedSha256,
      storage_bucket: 'btp-documents',
      encrypted_s3_key: encryptedS3Key,
      encryption_algorithm: 'AES-256-GCM',
      antivirus_status: scan.status,
      verification_status: isInfected ? 'quarantined' : 'pending_review',
      reviewed_by_admin_id: null,
      review_reason: isInfected ? `Quarantaine antivirus (${scan.signature ?? 'ClamAV'})` : null,
      reviewed_at: null,
      purge_scheduled_at: isInfected
        ? new Date(now.getTime() + REJECTED_KYC_PURGE_DAYS * 86_400_000).toISOString()
        : null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    this.kycDocuments.set(docId, record);

    this.accessAuditLogs.push({
      id: uuidv7(),
      organization_id: tenant.organizationId,
      kyc_document_id: docId,
      actor_user_id: tenant.userId,
      actor_role: input.actorRole,
      action: 'kyc_submitted',
      watermark_text: null,
      ip_address: input.ipAddress ?? null,
      correlation_id: input.correlationId,
      created_at: nowIso,
    });

    // Outbox KycDocumentSubmitted
    this.outboxEvents.push(
      buildOutboxRecord({
        domain: 'documents',
        eventType: 'KycDocumentSubmitted',
        producer: 'documents-service',
        correlationId: input.correlationId,
        organizationId: tenant.organizationId,
        projectId: record.project_id,
        now,
        payload: {
          kyc_document_id: record.id,
          uploader_user_id: record.uploader_user_id,
          document_kind: record.document_kind,
          antivirus_status: record.antivirus_status,
          verification_status: record.verification_status,
          encryption_algorithm: record.encryption_algorithm,
        },
      })
    );

    const signedUpload = buildSignedStorageUrl({
      bucket: 'btp-documents',
      objectKey: rawS3Key,
      ttlSeconds: KYC_PREVIEW_TTL_SECONDS,
      now,
    });

    return {
      document: record,
      upload_url: signedUpload.url,
      expires_at: signedUpload.expiresAt,
    };
  }

  generateKycPreviewUrl(
    tenant: TenantContext,
    input: {
      kycDocumentId: string;
      viewerName: string;
      actorRole: string;
      ipAddress?: string | null;
      correlationId: string;
      now?: Date;
    }
  ): {
    preview_url: string;
    watermark_text: string;
    ttl_seconds: number;
    expires_at: string;
    audit_id: string;
  } {
    const doc = this.kycDocuments.get(input.kycDocumentId);
    if (!doc) {
      throw new DocumentsDomainError(404, 'Document KYC introuvable.');
    }

    // Visibilité strictement restreinte au déposant (même organisation) ou au Super-Admin
    if (!tenant.isSuperAdmin) {
      assertTenantAccess(tenant, doc.organization_id);
      if (doc.uploader_user_id !== tenant.userId) {
        throw new DocumentsDomainError(
          403,
          'Accès refusé : ce document confidentiel KYC est réservé à son propriétaire et au Super-Admin.'
        );
      }
    }

    if (doc.verification_status === 'quarantined' || doc.verification_status === 'pending_scan') {
      throw new DocumentsDomainError(
        409,
        'Prévisualisation impossible : document en quarantaine antivirus ou analyse non terminée.'
      );
    }

    const now = input.now ?? new Date();
    const watermarkText = buildWatermarkText(input.viewerName, now);
    const signed = buildSignedStorageUrl({
      bucket: doc.storage_bucket,
      objectKey: `watermarked/${doc.id}`,
      ttlSeconds: KYC_PREVIEW_TTL_SECONDS,
      now,
      watermarkText,
    });

    const auditId = uuidv7();
    this.accessAuditLogs.push({
      id: auditId,
      organization_id: doc.organization_id,
      kyc_document_id: doc.id,
      actor_user_id: tenant.userId,
      actor_role: input.actorRole,
      action: 'preview_url_generated',
      watermark_text: watermarkText,
      ip_address: input.ipAddress ?? null,
      correlation_id: input.correlationId,
      created_at: now.toISOString(),
    });

    return {
      preview_url: signed.url,
      watermark_text: watermarkText,
      ttl_seconds: KYC_PREVIEW_TTL_SECONDS,
      expires_at: signed.expiresAt,
      audit_id: auditId,
    };
  }

  listAdminKycDocuments(statusFilter?: KycStatus): KycDocumentRecord[] {
    const results: KycDocumentRecord[] = [];
    for (const doc of this.kycDocuments.values()) {
      if (statusFilter && doc.verification_status !== statusFilter) continue;
      results.push(doc);
    }
    return results.sort((a, b) => a.id.localeCompare(b.id));
  }

  reviewKycDocument(
    adminTenant: TenantContext,
    input: {
      kycDocumentId: string;
      decision: 'approved' | 'needs_complement' | 'rejected';
      reason?: string | null;
      ipAddress?: string | null;
      correlationId: string;
      now?: Date;
    }
  ): KycDocumentRecord {
    if (!adminTenant.isSuperAdmin) {
      throw new DocumentsDomainError(
        403,
        'Accès réservé exclusivement au Cockpit Super-Admin Fondateur.'
      );
    }

    const doc = this.kycDocuments.get(input.kycDocumentId);
    if (!doc) {
      throw new DocumentsDomainError(404, 'Document KYC introuvable.');
    }

    if (doc.verification_status === 'quarantined') {
      throw new DocumentsDomainError(
        409,
        'Un document en quarantaine antivirus ne peut pas être validé.'
      );
    }

    const now = input.now ?? new Date();
    const nowIso = now.toISOString();
    doc.verification_status = input.decision;
    doc.reviewed_by_admin_id = adminTenant.userId;
    doc.review_reason = input.reason ?? null;
    doc.reviewed_at = nowIso;
    doc.updated_at = nowIso;
    doc.purge_scheduled_at =
      input.decision === 'rejected'
        ? new Date(now.getTime() + REJECTED_KYC_PURGE_DAYS * 86_400_000).toISOString()
        : null;

    this.accessAuditLogs.push({
      id: uuidv7(),
      organization_id: doc.organization_id,
      kyc_document_id: doc.id,
      actor_user_id: adminTenant.userId,
      actor_role: 'super_admin',
      action: 'kyc_reviewed',
      watermark_text: null,
      ip_address: input.ipAddress ?? null,
      correlation_id: input.correlationId,
      created_at: nowIso,
    });

    // Outbox KycDocumentReviewed
    this.outboxEvents.push(
      buildOutboxRecord({
        domain: 'documents',
        eventType: 'KycDocumentReviewed',
        producer: 'documents-service',
        correlationId: input.correlationId,
        organizationId: doc.organization_id,
        projectId: doc.project_id,
        now,
        payload: {
          kyc_document_id: doc.id,
          uploader_user_id: doc.uploader_user_id,
          document_kind: doc.document_kind,
          decision: input.decision,
          reason: doc.review_reason,
          reviewed_by_admin_id: adminTenant.userId,
          purge_scheduled_at: doc.purge_scheduled_at,
        },
      })
    );

    return doc;
  }

  // ---------------------------------------------------------------------------
  // Rapports mensuels PDF immuables (F-51, RG-50, RG-51)
  // ---------------------------------------------------------------------------
  generateProjectReport(
    tenant: TenantContext,
    input: {
      projectId: string;
      periodStart: string;
      periodEnd: string;
      signedByArchitectId?: string | null;
      correlationId: string;
      now?: Date;
    }
  ): ReportRecord {
    this.assertProjectAccess(tenant, input.projectId);
    const now = input.now ?? new Date();
    const nowIso = now.toISOString();

    // Zéro appel synchrone inter-services : lecture exclusive des copies locales
    const milestones = [...this.localMilestones.values()]
      .filter((m) => m.project_id === input.projectId && m.organization_id === tenant.organizationId)
      .map((m) => ({ ...m }));

    const journalEntries = [...this.localJournalEntries.values()]
      .filter(
        (e) =>
          e.project_id === input.projectId &&
          e.organization_id === tenant.organizationId &&
          e.captured_at.slice(0, 10) >= input.periodStart &&
          e.captured_at.slice(0, 10) <= input.periodEnd
      )
      .map((e) => ({ ...e }));

    const budget = this.localBudgets.get(input.projectId);
    const budgetCopy =
      budget && budget.organization_id === tenant.organizationId ? { ...budget } : null;

    const totalWeight = milestones.reduce((acc, m) => acc + m.weight_pct, 0);
    const globalProgressPct =
      totalWeight > 0
        ? Math.round(
            (milestones.reduce((acc, m) => acc + m.weight_pct * m.progress_pct, 0) / totalWeight) *
              100
          ) / 100
        : 0;

    const existingCount = [...this.reports.values()].filter(
      (r) => r.project_id === input.projectId && r.organization_id === tenant.organizationId
    ).length;

    const reportId = uuidv7();
    const snapshot: Readonly<ReportSnapshot> = deepFreeze({
      captured_at: nowIso,
      project_id: input.projectId,
      organization_id: tenant.organizationId,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      global_progress_pct: globalProgressPct,
      milestones,
      journal_entries: journalEntries,
      budget_summary: budgetCopy,
      legal_disclaimer: LEGAL_INTERMEDIARY_DISCLAIMER,
      gotenberg_template: 'neria-monthly-report-v1',
    });

    const record: ReportRecord = {
      id: reportId,
      organization_id: tenant.organizationId,
      project_id: input.projectId,
      version_number: existingCount + 1,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      status: 'ready',
      pdf_s3_key: `reports/${tenant.organizationId}/${input.projectId}/${reportId}.pdf`,
      snapshot_json: snapshot,
      legal_disclaimer: LEGAL_INTERMEDIARY_DISCLAIMER,
      signed_by_architect_id: input.signedByArchitectId ?? null,
      shared_token_hash: null,
      shared_at: null,
      created_at: nowIso,
    };

    this.reports.set(reportId, record);

    this.outboxEvents.push(
      buildOutboxRecord({
        domain: 'documents',
        eventType: 'ReportGenerated',
        producer: 'documents-service',
        correlationId: input.correlationId,
        organizationId: tenant.organizationId,
        projectId: input.projectId,
        now,
        payload: {
          report_id: record.id,
          version_number: record.version_number,
          period_start: record.period_start,
          period_end: record.period_end,
          global_progress_pct: globalProgressPct,
        },
      })
    );

    return record;
  }

  getReport(
    tenant: TenantContext,
    reportId: string,
    now = new Date()
  ): {
    report: ReportRecord;
    pdf_url: string;
    pdf_url_expires_at: string;
  } {
    const report = this.reports.get(reportId);
    if (!report) {
      throw new DocumentsDomainError(404, 'Rapport introuvable.');
    }

    assertTenantAccess(tenant, report.organization_id);
    this.assertProjectAccess(tenant, report.project_id);

    const signed = buildSignedStorageUrl({
      bucket: 'btp-documents',
      objectKey: report.pdf_s3_key,
      ttlSeconds: REPORT_URL_TTL_SECONDS,
      now,
    });

    return {
      report,
      pdf_url: signed.url,
      pdf_url_expires_at: signed.expiresAt,
    };
  }

  shareReport(
    tenant: TenantContext,
    input: {
      reportId: string;
      correlationId: string;
      now?: Date;
    }
  ): {
    report_id: string;
    share_url: string;
    shared_token_hash: string;
    shared_at: string;
    immutable: true;
  } {
    const report = this.reports.get(input.reportId);
    if (!report) {
      throw new DocumentsDomainError(404, 'Rapport introuvable.');
    }

    assertTenantAccess(tenant, report.organization_id);
    this.assertProjectAccess(tenant, report.project_id);

    const now = input.now ?? new Date();
    const nowIso = now.toISOString();
    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = sha256Hex(rawToken);

    report.status = 'shared';
    report.shared_token_hash = tokenHash;
    report.shared_at = nowIso;

    const shareBase = (process.env['PUBLIC_APP_BASE_URL'] ?? 'https://app.neria.ci').replace(
      /\/+$/,
      ''
    );
    const shareUrl = `${shareBase}/reports/shared/${report.id}?token=${rawToken}`;

    this.outboxEvents.push(
      buildOutboxRecord({
        domain: 'documents',
        eventType: 'ReportShared',
        producer: 'documents-service',
        correlationId: input.correlationId,
        organizationId: report.organization_id,
        projectId: report.project_id,
        now,
        payload: {
          report_id: report.id,
          project_id: report.project_id,
          version_number: report.version_number,
          share_url: shareUrl,
          shared_at: nowIso,
          legal_disclaimer: report.legal_disclaimer,
        },
      })
    );

    return {
      report_id: report.id,
      share_url: shareUrl,
      shared_token_hash: tokenHash,
      shared_at: nowIso,
      immutable: true,
    };
  }

  /**
   * Synchronisation asynchrone des copies locales depuis les événements RabbitMQ.
   */
  handleDomainEvent(envelope: EventEnvelope): { processed: boolean; duplicate: boolean } {
    if (this.processedEvents.has(envelope.event_id)) {
      return { processed: false, duplicate: true };
    }
    this.processedEvents.add(envelope.event_id);

    const projectId = envelope.project_id ?? (envelope.payload['project_id'] as string | undefined);
    if (!projectId) {
      return { processed: true, duplicate: false };
    }

    switch (envelope.event_type) {
      case 'ProjectCreated': {
        const ownerUserId = envelope.payload['owner_user_id'];
        if (typeof ownerUserId === 'string') {
          this.upsertLocalMember({
            project_id: projectId,
            user_id: ownerUserId,
            organization_id: envelope.organization_id,
            full_name:
              typeof envelope.payload['owner_full_name'] === 'string'
                ? envelope.payload['owner_full_name']
                : 'Propriétaire',
            project_role: 'owner',
            revoked_at: null,
          });
        }
        const plannedBudget = Number(envelope.payload['planned_budget_fcfa'] ?? 0);
        this.upsertLocalBudget({
          project_id: projectId,
          organization_id: envelope.organization_id,
          planned_budget_fcfa: Number.isFinite(plannedBudget) ? plannedBudget : 0,
          spent_fcfa: 0,
        });
        break;
      }

      case 'MemberGranted': {
        const userId = envelope.payload['user_id'];
        if (typeof userId === 'string') {
          this.upsertLocalMember({
            project_id: projectId,
            user_id: userId,
            organization_id: envelope.organization_id,
            full_name:
              typeof envelope.payload['full_name'] === 'string'
                ? envelope.payload['full_name']
                : 'Participant',
            project_role:
              typeof envelope.payload['project_role'] === 'string'
                ? envelope.payload['project_role']
                : 'contractor',
            revoked_at: null,
          });
        }
        break;
      }

      case 'MemberRevoked': {
        const userId = envelope.payload['user_id'];
        if (typeof userId === 'string') {
          const existing = this.localMembers.get(`${projectId}:${userId}`);
          if (existing) {
            existing.revoked_at = envelope.occurred_at;
          }
        }
        break;
      }

      case 'MilestoneProgressUpdated':
      case 'MilestoneCompleted':
      case 'MilestoneValidated': {
        const milestoneId = envelope.payload['milestone_id'];
        if (typeof milestoneId === 'string') {
          this.upsertLocalMilestone({
            milestone_id: milestoneId,
            organization_id: envelope.organization_id,
            project_id: projectId,
            title:
              typeof envelope.payload['title'] === 'string'
                ? envelope.payload['title']
                : 'Jalon',
            weight_pct: Number(envelope.payload['weight_pct'] ?? 10),
            progress_pct: Number(envelope.payload['progress_pct'] ?? 100),
            status:
              typeof envelope.payload['status'] === 'string'
                ? envelope.payload['status']
                : 'completed',
          });
        }
        break;
      }

      case 'JournalEntryAdded':
      case 'JournalEntryCreated':
      case 'IncidentReported': {
        const entryId = envelope.payload['entry_id'];
        if (typeof entryId === 'string') {
          this.upsertLocalJournalEntry({
            entry_id: entryId,
            organization_id: envelope.organization_id,
            project_id: projectId,
            entry_type:
              typeof envelope.payload['entry_type'] === 'string'
                ? envelope.payload['entry_type']
                : 'update',
            severity:
              typeof envelope.payload['severity'] === 'string'
                ? envelope.payload['severity']
                : 'normal',
            body: typeof envelope.payload['body'] === 'string' ? envelope.payload['body'] : '',
            geo_status:
              typeof envelope.payload['geo_status'] === 'string'
                ? envelope.payload['geo_status']
                : 'no_gps',
            captured_at:
              typeof envelope.payload['captured_at'] === 'string'
                ? envelope.payload['captured_at']
                : envelope.occurred_at,
          });
        }
        break;
      }

      default:
        break;
    }

    return { processed: true, duplicate: false };
  }
}
