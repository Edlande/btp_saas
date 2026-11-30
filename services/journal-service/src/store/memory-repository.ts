import { v7 as uuidv7 } from 'uuid';
import {
  assertTenantAccess,
  buildOutboxRecord,
  classifyGeofence,
  type EventEnvelope,
  type GeoStatus,
  type OutboxRecord,
  type TenantContext,
} from '@neria/btp-shared';
import type {
  CreateJournalEntryBody,
  EditJournalEntryBody,
} from '../schemas.js';

export type ProjectRole = 'owner' | 'contractor' | 'architect' | 'inspector';

export interface JournalEntryRecord {
  id: string;
  organization_id: string;
  project_id: string;
  milestone_id: string | null;
  author_user_id: string;
  client_entry_id: string;
  entry_type: 'update' | 'incident' | 'delivery' | 'inspection';
  severity: 'normal' | 'important' | 'critical';
  tags: string[];
  body: string;
  captured_at: string;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy_m: number | null;
  distance_from_site_m: number | null;
  geo_status: GeoStatus;
  sync_status: 'pending_media' | 'complete';
  current_version: number;
  created_at: string;
  updated_at: string;
}

export interface JournalEntryVersionRecord {
  id: string;
  organization_id: string;
  journal_entry_id: string;
  version_number: number;
  body: string;
  tags: string[];
  edited_by_user_id: string;
  created_at: string;
}

export interface JournalMediaRefRecord {
  id: string;
  organization_id: string;
  journal_entry_id: string;
  media_id: string;
  media_type: 'photo' | 'video';
  source: 'camera_capture' | 'gallery_import';
  status: 'pending' | 'processed' | 'rejected';
  thumb_key: string | null;
  captured_at: string;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  updated_at: string;
}

export interface LocalProjectMemberRecord {
  project_id: string;
  user_id: string;
  organization_id: string;
  project_role: ProjectRole;
  revoked_at: string | null;
  synced_at: string;
}

export interface LocalProjectGeofenceRecord {
  project_id: string;
  organization_id: string;
  latitude: number;
  longitude: number;
  geofence_radius_m: number;
  updated_at: string;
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

export interface GeoJsonFeature {
  type: 'Feature';
  id: string;
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
  properties: {
    entry_id: string;
    entry_type: JournalEntryRecord['entry_type'];
    severity: JournalEntryRecord['severity'];
    geo_status: GeoStatus;
    distance_from_site_m: number | null;
    captured_at: string;
    milestone_id: string | null;
    media_count: number;
    thumb_key: string | null;
  };
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export class DomainError extends Error {
  constructor(
    public readonly code: 'NOT_FOUND' | 'FORBIDDEN' | 'CONFLICT' | 'VALIDATION',
    message: string
  ) {
    super(message);
  }
}

export class InMemoryJournalRepository {
  public readonly entries = new Map<string, JournalEntryRecord>();
  public readonly entriesByClientKey = new Map<string, string>();
  public readonly entryVersions = new Map<string, JournalEntryVersionRecord[]>();
  public readonly mediaRefs = new Map<string, JournalMediaRefRecord>();
  public readonly localMembers = new Map<string, LocalProjectMemberRecord>();
  public readonly localGeofences = new Map<string, LocalProjectGeofenceRecord>();
  public readonly outboxEvents: OutboxRecord[] = [];
  public readonly processedEvents = new Map<string, ProcessedEventRecord>();
  public readonly idempotencyKeys = new Map<string, IdempotencyRecord>();

  private memberKey(projectId: string, userId: string): string {
    return `${projectId}:${userId}`;
  }

  private clientEntryKey(projectId: string, clientEntryId: string): string {
    return `${projectId}:${clientEntryId}`;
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

  /**
   * Contrôle multi-tenant + appartenance active au projet (`local_project_members`).
   */
  public assertProjectAccess(ctx: TenantContext, projectId: string): LocalProjectGeofenceRecord | null {
    const geofence = this.localGeofences.get(projectId) ?? null;

    if (geofence) {
      assertTenantAccess(ctx, geofence.organization_id);
    }

    if (ctx.isSuperAdmin) {
      return geofence;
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

    return geofence;
  }

  public createEntry(
    ctx: TenantContext,
    projectId: string,
    input: CreateJournalEntryBody,
    correlationId: string
  ): { entry: JournalEntryRecord; created: boolean } {
    const geofence = this.assertProjectAccess(ctx, projectId);

    const existingId = this.entriesByClientKey.get(
      this.clientEntryKey(projectId, input.client_entry_id)
    );
    if (existingId) {
      const existing = this.entries.get(existingId);
      if (existing) {
        assertTenantAccess(ctx, existing.organization_id);
        return { entry: existing, created: false };
      }
    }

    const nowIso = new Date().toISOString();
    let geoStatus: GeoStatus;
    let distanceFromSiteM: number | null = null;

    if (geofence) {
      const classification = classifyGeofence({
        site: {
          latitude: geofence.latitude,
          longitude: geofence.longitude,
          geofence_radius_m: geofence.geofence_radius_m,
        },
        capture: input.gps ?? null,
        source: input.source,
      });
      geoStatus = classification.geo_status;
      distanceFromSiteM = classification.distance_from_site_m;
    } else if (input.source === 'gallery_import') {
      geoStatus = 'gallery_import';
    } else {
      geoStatus = 'no_gps';
    }

    const entryId = uuidv7();
    const hasMedia = input.media_ids.length > 0;

    const entry: JournalEntryRecord = {
      id: entryId,
      organization_id: ctx.organizationId,
      project_id: projectId,
      milestone_id: input.milestone_id ?? null,
      author_user_id: ctx.userId,
      client_entry_id: input.client_entry_id,
      entry_type: input.entry_type,
      severity: input.severity,
      tags: [...input.tags],
      body: input.body,
      captured_at: input.captured_at,
      latitude: input.gps?.latitude ?? null,
      longitude: input.gps?.longitude ?? null,
      gps_accuracy_m: input.gps?.accuracy_m ?? null,
      distance_from_site_m: distanceFromSiteM,
      geo_status: geoStatus,
      sync_status: hasMedia ? 'pending_media' : 'complete',
      current_version: 1,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const initialVersion: JournalEntryVersionRecord = {
      id: uuidv7(),
      organization_id: ctx.organizationId,
      journal_entry_id: entryId,
      version_number: 1,
      body: entry.body,
      tags: [...entry.tags],
      edited_by_user_id: ctx.userId,
      created_at: nowIso,
    };

    this.entries.set(entryId, entry);
    this.entriesByClientKey.set(this.clientEntryKey(projectId, input.client_entry_id), entryId);
    this.entryVersions.set(entryId, [initialVersion]);

    for (const mediaId of input.media_ids) {
      const refId = uuidv7();
      this.mediaRefs.set(refId, {
        id: refId,
        organization_id: ctx.organizationId,
        journal_entry_id: entryId,
        media_id: mediaId,
        media_type: 'photo',
        source: input.source,
        status: 'pending',
        thumb_key: null,
        captured_at: input.captured_at,
        latitude: input.gps?.latitude ?? null,
        longitude: input.gps?.longitude ?? null,
        created_at: nowIso,
        updated_at: nowIso,
      });
    }

    this.outboxEvents.push(
      buildOutboxRecord({
        domain: 'journal',
        eventType: 'JournalEntryAdded',
        producer: 'journal-service',
        correlationId,
        organizationId: ctx.organizationId,
        projectId,
        payload: {
          entry_id: entry.id,
          project_id: projectId,
          milestone_id: entry.milestone_id,
          author_user_id: entry.author_user_id,
          entry_type: entry.entry_type,
          severity: entry.severity,
          geo_status: entry.geo_status,
          distance_from_site_m: entry.distance_from_site_m,
          captured_at: entry.captured_at,
        },
      })
    );

    if (entry.entry_type === 'incident') {
      const isCritical = entry.severity === 'critical';
      this.outboxEvents.push(
        buildOutboxRecord({
          domain: 'journal',
          eventType: 'IncidentReported',
          producer: 'journal-service',
          correlationId,
          organizationId: ctx.organizationId,
          projectId,
          payload: {
            entry_id: entry.id,
            project_id: projectId,
            milestone_id: entry.milestone_id,
            author_user_id: entry.author_user_id,
            severity: entry.severity,
            is_critical: isCritical,
            bypass_quiet_hours: isCritical,
            body_excerpt: entry.body.slice(0, 240),
            captured_at: entry.captured_at,
          },
        })
      );
    }

    if (entry.geo_status === 'outside_geofence') {
      this.outboxEvents.push(
        buildOutboxRecord({
          domain: 'journal',
          eventType: 'GeoVerificationFlagged',
          producer: 'journal-service',
          correlationId,
          organizationId: ctx.organizationId,
          projectId,
          payload: {
            entry_id: entry.id,
            project_id: projectId,
            author_user_id: entry.author_user_id,
            distance_from_site_m: entry.distance_from_site_m,
            geofence_radius_m: geofence?.geofence_radius_m ?? null,
            latitude: entry.latitude,
            longitude: entry.longitude,
            captured_at: entry.captured_at,
          },
        })
      );
    }

    return { entry, created: true };
  }

  public syncEntries(
    ctx: TenantContext,
    projectId: string,
    entriesInput: CreateJournalEntryBody[],
    correlationId: string
  ): {
    synced_count: number;
    created_count: number;
    duplicate_count: number;
    results: Array<{
      client_entry_id: string;
      entry_id: string;
      status: 'created' | 'already_synced';
      geo_status: GeoStatus;
    }>;
  } {
    this.assertProjectAccess(ctx, projectId);

    let createdCount = 0;
    let duplicateCount = 0;
    const results: Array<{
      client_entry_id: string;
      entry_id: string;
      status: 'created' | 'already_synced';
      geo_status: GeoStatus;
    }> = [];

    for (const item of entriesInput) {
      const { entry, created } = this.createEntry(ctx, projectId, item, correlationId);
      if (created) {
        createdCount += 1;
      } else {
        duplicateCount += 1;
      }
      results.push({
        client_entry_id: item.client_entry_id,
        entry_id: entry.id,
        status: created ? 'created' : 'already_synced',
        geo_status: entry.geo_status,
      });
    }

    return {
      synced_count: results.length,
      created_count: createdCount,
      duplicate_count: duplicateCount,
      results,
    };
  }

  /**
   * RG-13 : jamais d'écrasement ni suppression définitive — crée une nouvelle version immuable.
   */
  public editEntry(
    ctx: TenantContext,
    projectId: string,
    entryId: string,
    expectedVersion: number,
    input: EditJournalEntryBody
  ): { entry: JournalEntryRecord; versions: JournalEntryVersionRecord[] } {
    this.assertProjectAccess(ctx, projectId);

    const entry = this.entries.get(entryId);
    if (!entry || entry.project_id !== projectId) {
      throw new DomainError('NOT_FOUND', 'Entrée de journal introuvable.');
    }

    assertTenantAccess(ctx, entry.organization_id);

    if (entry.current_version !== expectedVersion) {
      throw new DomainError(
        'CONFLICT',
        `Conflit de version : version attendue ${expectedVersion}, version actuelle ${entry.current_version}.`
      );
    }

    const nowIso = new Date().toISOString();
    const nextVersionNumber = entry.current_version + 1;
    const nextTags = input.tags !== undefined ? [...input.tags] : [...entry.tags];

    const newVersion: JournalEntryVersionRecord = {
      id: uuidv7(),
      organization_id: entry.organization_id,
      journal_entry_id: entry.id,
      version_number: nextVersionNumber,
      body: input.body,
      tags: nextTags,
      edited_by_user_id: ctx.userId,
      created_at: nowIso,
    };

    const existingVersions = this.entryVersions.get(entry.id) ?? [];
    existingVersions.push(newVersion);
    this.entryVersions.set(entry.id, existingVersions);

    const updated: JournalEntryRecord = {
      ...entry,
      body: input.body,
      tags: nextTags,
      current_version: nextVersionNumber,
      updated_at: nowIso,
    };

    this.entries.set(entry.id, updated);

    return { entry: updated, versions: [...existingVersions] };
  }

  public getEntryVersions(entryId: string): JournalEntryVersionRecord[] {
    return [...(this.entryVersions.get(entryId) ?? [])];
  }

  public listEntries(
    ctx: TenantContext,
    projectId: string,
    filters: {
      type?: JournalEntryRecord['entry_type'];
      milestone_id?: string;
      geo_status?: GeoStatus;
    }
  ): JournalEntryRecord[] {
    this.assertProjectAccess(ctx, projectId);

    const results: JournalEntryRecord[] = [];
    for (const entry of this.entries.values()) {
      if (entry.project_id !== projectId) continue;
      if (!ctx.isSuperAdmin && entry.organization_id !== ctx.organizationId) continue;
      if (filters.type && entry.entry_type !== filters.type) continue;
      if (filters.milestone_id && entry.milestone_id !== filters.milestone_id) continue;
      if (filters.geo_status && entry.geo_status !== filters.geo_status) continue;
      results.push(entry);
    }

    // Fil chronologique le plus récent d'abord
    return results.sort((a, b) => {
      const cmp = b.captured_at.localeCompare(a.captured_at);
      return cmp !== 0 ? cmp : b.id.localeCompare(a.id);
    });
  }

  public getGeoJsonMap(ctx: TenantContext, projectId: string): GeoJsonFeatureCollection {
    this.assertProjectAccess(ctx, projectId);

    const features: GeoJsonFeature[] = [];
    for (const entry of this.entries.values()) {
      if (entry.project_id !== projectId) continue;
      if (!ctx.isSuperAdmin && entry.organization_id !== ctx.organizationId) continue;
      if (entry.latitude === null || entry.longitude === null) continue;

      const refs = Array.from(this.mediaRefs.values()).filter(
        (r) => r.journal_entry_id === entry.id
      );
      const processedRef = refs.find((r) => r.thumb_key !== null);

      features.push({
        type: 'Feature',
        id: entry.id,
        geometry: {
          type: 'Point',
          coordinates: [entry.longitude, entry.latitude],
        },
        properties: {
          entry_id: entry.id,
          entry_type: entry.entry_type,
          severity: entry.severity,
          geo_status: entry.geo_status,
          distance_from_site_m: entry.distance_from_site_m,
          captured_at: entry.captured_at,
          milestone_id: entry.milestone_id,
          media_count: refs.length,
          thumb_key: processedRef?.thumb_key ?? null,
        },
      });
    }

    return {
      type: 'FeatureCollection',
      features,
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
        const latitude = p['latitude'];
        const longitude = p['longitude'];
        const radius = p['geofence_radius_m'];

        if (
          typeof projectId === 'string' &&
          typeof latitude === 'number' &&
          typeof longitude === 'number'
        ) {
          this.localGeofences.set(projectId, {
            project_id: projectId,
            organization_id: envelope.organization_id,
            latitude,
            longitude,
            geofence_radius_m: typeof radius === 'number' ? radius : 200,
            updated_at: nowIso,
          });
        }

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

      case 'ProjectLocationUpdated': {
        const projectId = (p['project_id'] as string | undefined) ?? envelope.project_id;
        const latitude = p['latitude'];
        const longitude = p['longitude'];
        const radius = p['geofence_radius_m'];

        if (
          typeof projectId === 'string' &&
          typeof latitude === 'number' &&
          typeof longitude === 'number'
        ) {
          const existing = this.localGeofences.get(projectId);
          this.localGeofences.set(projectId, {
            project_id: projectId,
            organization_id: envelope.organization_id,
            latitude,
            longitude,
            geofence_radius_m:
              typeof radius === 'number' ? radius : (existing?.geofence_radius_m ?? 200),
            updated_at: nowIso,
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
          if (existing) {
            this.localMembers.set(key, {
              ...existing,
              revoked_at: envelope.occurred_at ?? nowIso,
              synced_at: nowIso,
            });
          } else {
            this.localMembers.set(key, {
              project_id: projectId,
              user_id: userId,
              organization_id: envelope.organization_id,
              project_role: 'contractor',
              revoked_at: envelope.occurred_at ?? nowIso,
              synced_at: nowIso,
            });
          }
        }
        break;
      }

      case 'MediaProcessed': {
        const mediaId = p['media_id'];
        const thumbKey = typeof p['thumb_key'] === 'string' ? p['thumb_key'] : null;

        if (typeof mediaId === 'string') {
          const touchedEntryIds = new Set<string>();
          for (const [refId, ref] of this.mediaRefs.entries()) {
            if (ref.media_id === mediaId && ref.organization_id === envelope.organization_id) {
              this.mediaRefs.set(refId, {
                ...ref,
                status: 'processed',
                thumb_key: thumbKey,
                updated_at: nowIso,
              });
              touchedEntryIds.add(ref.journal_entry_id);
            }
          }

          for (const entryId of touchedEntryIds) {
            const entry = this.entries.get(entryId);
            if (!entry) continue;
            const entryRefs = Array.from(this.mediaRefs.values()).filter(
              (r) => r.journal_entry_id === entryId
            );
            const allProcessed = entryRefs.every((r) => r.status === 'processed');
            if (allProcessed) {
              this.entries.set(entryId, {
                ...entry,
                sync_status: 'complete',
                updated_at: nowIso,
              });
            }
          }
        }
        break;
      }

      default:
        break;
    }

    this.processedEvents.set(envelope.event_id, {
      event_id: envelope.event_id,
      consumer_name: 'journal-service',
      processed_at: nowIso,
    });

    return { processed: true, duplicate: false };
  }
}
