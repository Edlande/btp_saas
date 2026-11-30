import { v7 as uuidv7 } from 'uuid';
import {
  assertTenantAccess,
  buildOutboxRecord,
  type EventEnvelope,
  type OutboxRecord,
  type TenantContext,
} from '@neria/btp-shared';
import {
  ALLOWED_MIME_TYPES,
  MEDIA_LIMITS,
  type InitMediaUploadBody,
} from '../schemas.js';
import {
  InMemoryS3Storage,
  type ObjectStorageAdapter,
  type PresignedUrlResult,
} from '../storage.js';

export type ProjectRole = 'owner' | 'contractor' | 'architect' | 'inspector';

export interface MediaAssetRecord {
  id: string;
  organization_id: string;
  project_id: string;
  uploader_user_id: string;
  context_type: 'journal' | 'chat' | 'document' | 'expense';
  context_id: string;
  media_type: 'photo' | 'video' | 'file';
  source: 'camera_capture' | 'gallery_import';
  mime_type: string;
  size_bytes: number;
  duration_seconds: number | null;
  sha256_hash: string;
  original_s3_key: string;
  captured_at: string | null;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy_m: number | null;
  status: 'uploading' | 'processing' | 'processed' | 'rejected';
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface MediaVariantRecord {
  id: string;
  media_asset_id: string;
  variant_name: 'thumb' | 'medium' | 'compressed';
  s3_key: string;
  width: number | null;
  height: number | null;
  size_bytes: number;
  created_at: string;
}

export interface UploadSessionRecord {
  id: string;
  organization_id: string;
  media_asset_id: string;
  s3_upload_id: string;
  expected_sha256: string;
  total_size_bytes: number;
  uploaded_bytes: number;
  expires_at: string;
  completed_at: string | null;
  created_at: string;
}

export interface LocalProjectMemberRecord {
  project_id: string;
  user_id: string;
  organization_id: string;
  project_role: ProjectRole;
  revoked_at: string | null;
  synced_at: string;
}

export interface ProcessedEventRecord {
  event_id: string;
  consumer_name: string;
  processed_at: string;
}

export interface IdempotencyRecord {
  key: string;
  request_hash: string;
  response_status: number;
  response_body: unknown;
  expires_at: number;
}

export class DomainError extends Error {
  constructor(
    public readonly code: 'NOT_FOUND' | 'FORBIDDEN' | 'CONFLICT' | 'VALIDATION',
    message: string,
    public readonly errors?: Record<string, string[]>
  ) {
    super(message);
  }
}

export class InMemoryMediaRepository {
  public readonly assets = new Map<string, MediaAssetRecord>();
  public readonly variants = new Map<string, MediaVariantRecord[]>();
  public readonly uploadSessions = new Map<string, UploadSessionRecord>();
  public readonly localMembers = new Map<string, LocalProjectMemberRecord>();
  public readonly outboxEvents: OutboxRecord[] = [];
  public readonly processedEvents = new Map<string, ProcessedEventRecord>();
  public readonly idempotencyKeys = new Map<string, IdempotencyRecord>();
  public readonly storage: ObjectStorageAdapter;

  constructor(storage?: ObjectStorageAdapter) {
    this.storage = storage ?? new InMemoryS3Storage();
  }

  private memberKey(projectId: string, userId: string): string {
    return `${projectId}:${userId}`;
  }

  public getIdempotency(key: string): IdempotencyRecord | undefined {
    const rec = this.idempotencyKeys.get(key);
    if (!rec) return undefined;
    if (rec.expires_at < Date.now()) {
      this.idempotencyKeys.delete(key);
      return undefined;
    }
    return rec;
  }

  public saveIdempotency(record: Omit<IdempotencyRecord, 'expires_at'>, ttlMs = 86_400_000): void {
    this.idempotencyKeys.set(record.key, {
      ...record,
      expires_at: Date.now() + ttlMs,
    });
  }

  public assertProjectAccess(ctx: TenantContext, projectId: string): void {
    if (ctx.isSuperAdmin) {
      return;
    }

    const member = this.localMembers.get(this.memberKey(projectId, ctx.userId));
    if (!member) {
      throw new DomainError(
        'FORBIDDEN',
        'Accès refusé : vous n’êtes pas participant actif sur ce projet.'
      );
    }

    assertTenantAccess(ctx, member.organization_id);

    if (member.revoked_at !== null) {
      throw new DomainError(
        'FORBIDDEN',
        'Votre accès à ce projet a été révoqué.'
      );
    }
  }

  public initUpload(
    ctx: TenantContext,
    input: InitMediaUploadBody
  ): {
    upload_session_id: string;
    media_id: string;
    s3_key: string;
    upload_url: string;
    expires_at: string;
    compression_recommended: boolean;
    status: MediaAssetRecord['status'];
  } {
    this.assertProjectAccess(ctx, input.project_id);

    // 1. Validation MIME autorisés
    const normalizedMime = input.mime_type.toLowerCase();
    const allowedSet = ALLOWED_MIME_TYPES[input.media_type] as ReadonlySet<string>;
    if (!allowedSet.has(normalizedMime)) {
      throw new DomainError(
        'VALIDATION',
        `Type MIME '${input.mime_type}' non autorisé pour le type de média '${input.media_type}'.`,
        { mime_type: [`Type MIME non autorisé pour ${input.media_type}.`] }
      );
    }

    // 2. Validation taille & durée vidéo <= 60 s (RG-11)
    if (input.media_type === 'photo' && input.size_bytes > MEDIA_LIMITS.PHOTO_MAX_BYTES) {
      throw new DomainError(
        'VALIDATION',
        'La taille maximale autorisée pour une photo est de 10 Mo (cible < 1,5 Mo).',
        { size_bytes: ['Photo supérieure à 10 Mo.'] }
      );
    }

    if (input.media_type === 'video') {
      if (input.size_bytes > MEDIA_LIMITS.VIDEO_MAX_BYTES) {
        throw new DomainError(
          'VALIDATION',
          'La taille maximale autorisée pour une vidéo est de 50 Mo.',
          { size_bytes: ['Vidéo supérieure à 50 Mo.'] }
        );
      }
      if (
        input.duration_seconds !== undefined &&
        input.duration_seconds !== null &&
        input.duration_seconds > MEDIA_LIMITS.VIDEO_MAX_DURATION_SECONDS
      ) {
        throw new DomainError(
          'VALIDATION',
          'RG-11 : la durée d’une vidéo ne peut pas dépasser 60 secondes.',
          { duration_seconds: ['Durée maximale autorisée : 60 secondes.'] }
        );
      }
    }

    if (input.media_type === 'file' && input.size_bytes > MEDIA_LIMITS.FILE_MAX_BYTES) {
      throw new DomainError(
        'VALIDATION',
        'La taille maximale autorisée pour un fichier est de 25 Mo.',
        { size_bytes: ['Fichier supérieur à 25 Mo.'] }
      );
    }

    const nowIso = new Date().toISOString();
    const mediaId = uuidv7();
    const sessionId = uuidv7();
    const extension = normalizedMime.split('/')[1]?.replace('quicktime', 'mov') ?? 'bin';
    const originalS3Key = `orgs/${ctx.organizationId}/projects/${input.project_id}/originals/${mediaId}.${extension}`;

    const presigned = this.storage.createPresignedUploadUrl({
      key: originalS3Key,
      mimeType: normalizedMime,
      ttlSeconds: MEDIA_LIMITS.UPLOAD_URL_TTL_SECONDS,
    });

    const asset: MediaAssetRecord = {
      id: mediaId,
      organization_id: ctx.organizationId,
      project_id: input.project_id,
      uploader_user_id: ctx.userId,
      context_type: input.context_type,
      context_id: input.context_id,
      media_type: input.media_type,
      source: input.source,
      mime_type: normalizedMime,
      size_bytes: input.size_bytes,
      duration_seconds: input.duration_seconds ?? null,
      sha256_hash: input.expected_sha256.toLowerCase(),
      original_s3_key: originalS3Key,
      captured_at: input.captured_at ?? null,
      latitude: input.gps?.latitude ?? null,
      longitude: input.gps?.longitude ?? null,
      gps_accuracy_m: input.gps?.accuracy_m ?? null,
      status: 'uploading',
      rejection_reason: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const session: UploadSessionRecord = {
      id: sessionId,
      organization_id: ctx.organizationId,
      media_asset_id: mediaId,
      s3_upload_id: `s3up_${sessionId}`,
      expected_sha256: input.expected_sha256.toLowerCase(),
      total_size_bytes: input.size_bytes,
      uploaded_bytes: 0,
      expires_at: presigned.expires_at,
      completed_at: null,
      created_at: nowIso,
    };

    this.assets.set(mediaId, asset);
    this.uploadSessions.set(sessionId, session);

    return {
      upload_session_id: sessionId,
      media_id: mediaId,
      s3_key: originalS3Key,
      upload_url: presigned.url,
      expires_at: presigned.expires_at,
      compression_recommended:
        input.media_type === 'photo' && input.size_bytes > MEDIA_LIMITS.PHOTO_TARGET_BYTES,
      status: asset.status,
    };
  }

  /**
   * Finalise l'upload avec vérification stricte SHA-256 anti-altération (RG-12).
   */
  public completeUpload(
    ctx: TenantContext,
    uploadSessionId: string,
    correlationId: string,
    options?: { actual_sha256?: string; uploaded_bytes?: number }
  ): {
    media_id: string;
    status: MediaAssetRecord['status'];
    sha256_verified: boolean;
    variants: Array<{ variant_name: MediaVariantRecord['variant_name']; s3_key: string }>;
  } {
    const session = this.uploadSessions.get(uploadSessionId);
    if (!session) {
      throw new DomainError('NOT_FOUND', 'Session d’upload introuvable.');
    }

    assertTenantAccess(ctx, session.organization_id);

    const asset = this.assets.get(session.media_asset_id);
    if (!asset) {
      throw new DomainError('NOT_FOUND', 'Actif média introuvable.');
    }

    this.assertProjectAccess(ctx, asset.project_id);

    if (session.completed_at !== null && asset.status === 'processed') {
      const existingVariants = this.variants.get(asset.id) ?? [];
      return {
        media_id: asset.id,
        status: asset.status,
        sha256_verified: true,
        variants: existingVariants.map((v) => ({ variant_name: v.variant_name, s3_key: v.s3_key })),
      };
    }

    const nowIso = new Date().toISOString();
    const storedSha256 = this.storage.getObjectSha256(asset.original_s3_key);
    const actualSha256 = (storedSha256 ?? options?.actual_sha256 ?? '').toLowerCase();

    // RG-12 : vérification stricte de l'empreinte SHA-256
    if (!actualSha256 || actualSha256 !== session.expected_sha256.toLowerCase()) {
      const rejectedAsset: MediaAssetRecord = {
        ...asset,
        status: 'rejected',
        rejection_reason: 'sha256_mismatch',
        updated_at: nowIso,
      };
      this.assets.set(asset.id, rejectedAsset);

      this.outboxEvents.push(
        buildOutboxRecord({
          domain: 'media',
          eventType: 'MediaRejected',
          producer: 'media-service',
          correlationId,
          organizationId: asset.organization_id,
          projectId: asset.project_id,
          payload: {
            media_id: asset.id,
            upload_session_id: session.id,
            context_type: asset.context_type,
            context_id: asset.context_id,
            reason: 'sha256_mismatch',
            expected_sha256: session.expected_sha256,
            actual_sha256: actualSha256 || null,
          },
        })
      );

      throw new DomainError(
        'VALIDATION',
        'RG-12 : empreinte SHA-256 non conforme — le média a été rejeté pour altération potentielle.',
        { sha256: ['L’empreinte SHA-256 du fichier uploadé ne correspond pas à celle attendue.'] }
      );
    }

    // Empreinte conforme -> génération des variantes thumb & medium
    const thumbKey = `orgs/${asset.organization_id}/projects/${asset.project_id}/thumbs/${asset.id}.webp`;
    const mediumKey = `orgs/${asset.organization_id}/projects/${asset.project_id}/medium/${asset.id}.webp`;

    const generatedVariants: MediaVariantRecord[] = [
      {
        id: uuidv7(),
        media_asset_id: asset.id,
        variant_name: 'thumb',
        s3_key: thumbKey,
        width: 320,
        height: 240,
        size_bytes: Math.max(8_192, Math.round(asset.size_bytes * 0.05)),
        created_at: nowIso,
      },
      {
        id: uuidv7(),
        media_asset_id: asset.id,
        variant_name: 'medium',
        s3_key: mediumKey,
        width: 1280,
        height: 960,
        size_bytes: Math.max(32_768, Math.round(asset.size_bytes * 0.25)),
        created_at: nowIso,
      },
    ];

    this.variants.set(asset.id, generatedVariants);
    this.uploadSessions.set(session.id, {
      ...session,
      uploaded_bytes: options?.uploaded_bytes ?? session.total_size_bytes,
      completed_at: nowIso,
    });
    this.assets.set(asset.id, {
      ...asset,
      status: 'processed',
      updated_at: nowIso,
    });

    this.outboxEvents.push(
      buildOutboxRecord({
        domain: 'media',
        eventType: 'MediaUploaded',
        producer: 'media-service',
        correlationId,
        organizationId: asset.organization_id,
        projectId: asset.project_id,
        payload: {
          media_id: asset.id,
          project_id: asset.project_id,
          context_type: asset.context_type,
          context_id: asset.context_id,
          sha256_hash: asset.sha256_hash,
        },
      }),
      buildOutboxRecord({
        domain: 'media',
        eventType: 'MediaProcessed',
        producer: 'media-service',
        correlationId,
        organizationId: asset.organization_id,
        projectId: asset.project_id,
        payload: {
          media_id: asset.id,
          project_id: asset.project_id,
          context_type: asset.context_type,
          context_id: asset.context_id,
          media_type: asset.media_type,
          sha256_hash: asset.sha256_hash,
          thumb_key: thumbKey,
          medium_key: mediumKey,
          original_s3_key: asset.original_s3_key,
        },
      })
    );

    return {
      media_id: asset.id,
      status: 'processed',
      sha256_verified: true,
      variants: generatedVariants.map((v) => ({ variant_name: v.variant_name, s3_key: v.s3_key })),
    };
  }

  /**
   * Génère une URL présignée valide 15 minutes (900 s) après vérification multi-tenant + local_project_members.
   */
  public getSignedMediaUrl(
    ctx: TenantContext,
    mediaId: string,
    variant: 'thumb' | 'medium' | 'original'
  ): PresignedUrlResult & { variant: 'thumb' | 'medium' | 'original' } {
    const asset = this.assets.get(mediaId);
    if (!asset) {
      throw new DomainError('NOT_FOUND', 'Média introuvable.');
    }

    assertTenantAccess(ctx, asset.organization_id);
    this.assertProjectAccess(ctx, asset.project_id);

    if (asset.status !== 'processed') {
      throw new DomainError(
        'CONFLICT',
        `Le média n’est pas encore disponible (statut actuel : ${asset.status}).`
      );
    }

    let targetKey = asset.original_s3_key;
    if (variant !== 'original') {
      const assetVariants = this.variants.get(asset.id) ?? [];
      const found = assetVariants.find((v) => v.variant_name === variant);
      if (found) {
        targetKey = found.s3_key;
      }
    }

    const signed = this.storage.createPresignedDownloadUrl({
      key: targetKey,
      ttlSeconds: MEDIA_LIMITS.DOWNLOAD_URL_TTL_SECONDS,
    });

    return {
      ...signed,
      variant,
    };
  }

  /**
   * Consommateur idempotent d'événements RabbitMQ (`processed_events`).
   */
  public handleDomainEvent(
    envelope: EventEnvelope<Record<string, unknown>>
  ): { processed: boolean; duplicate: boolean } {
    if (this.processedEvents.has(envelope.event_id)) {
      return { processed: false, duplicate: true };
    }

    const nowIso = new Date().toISOString();
    const p = envelope.payload;

    switch (envelope.event_type) {
      case 'ProjectCreated': {
        const projectId = (p['project_id'] as string | undefined) ?? envelope.project_id;
        const ownerUserId = p['owner_user_id'];
        if (typeof projectId === 'string' && typeof ownerUserId === 'string') {
          this.localMembers.set(this.memberKey(projectId, ownerUserId), {
            project_id: projectId,
            user_id: ownerUserId,
            organization_id: envelope.organization_id,
            project_role: 'owner',
            revoked_at: null,
            synced_at: nowIso,
          });
        }
        break;
      }

      case 'MemberGranted': {
        const projectId = (p['project_id'] as string | undefined) ?? envelope.project_id;
        const userId = p['user_id'];
        const role = (p['project_role'] as ProjectRole | undefined) ?? 'contractor';
        if (typeof projectId === 'string' && typeof userId === 'string') {
          this.localMembers.set(this.memberKey(projectId, userId), {
            project_id: projectId,
            user_id: userId,
            organization_id: envelope.organization_id,
            project_role: role,
            revoked_at: null,
            synced_at: nowIso,
          });
        }
        break;
      }

      case 'MemberRevoked': {
        const projectId = (p['project_id'] as string | undefined) ?? envelope.project_id;
        const userId = p['user_id'];
        if (typeof projectId === 'string' && typeof userId === 'string') {
          const key = this.memberKey(projectId, userId);
          const existing = this.localMembers.get(key);
          this.localMembers.set(key, {
            project_id: projectId,
            user_id: userId,
            organization_id: envelope.organization_id,
            project_role: existing?.project_role ?? 'contractor',
            revoked_at: envelope.occurred_at ?? nowIso,
            synced_at: nowIso,
          });
        }
        break;
      }

      default:
        break;
    }

    this.processedEvents.set(envelope.event_id, {
      event_id: envelope.event_id,
      consumer_name: 'media-service',
      processed_at: nowIso,
    });

    return { processed: true, duplicate: false };
  }
}
