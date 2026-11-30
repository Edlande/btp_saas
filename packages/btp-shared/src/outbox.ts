import { v7 as uuidv7 } from 'uuid';
import type { EventEnvelope, ServiceProducer } from './schemas/common.js';

export const OUTBOX_EXCHANGE = 'btp.events';
export const OUTBOX_DLQ = 'btp.events.dlq';
export const OUTBOX_MAX_ATTEMPTS = 3;
export const OUTBOX_RETRY_DELAYS_MS = [5_000, 30_000, 300_000] as const;

export interface OutboxRecord<TPayload extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  event_type: string;
  event_version: number;
  routing_key: string;
  project_id: string | null;
  organization_id: string;
  correlation_id: string;
  payload: EventEnvelope<TPayload>;
  published_at: Date | null;
  created_at: Date;
}

/**
 * Construit une clé de routage RabbitMQ normalisée : `{domain}.{event_type}.v{version}`.
 */
export function buildRoutingKey(domain: string, eventType: string, version = 1): string {
  const normalizedDomain = domain.trim().toLowerCase();
  return `${normalizedDomain}.${eventType}.v${version}`;
}

/**
 * Crée une enveloppe d'événement immuable avec UUID v7 et horodatage ISO 8601 UTC.
 */
export function createEventEnvelope<TPayload extends Record<string, unknown>>(input: {
  eventType: string;
  eventVersion?: number;
  producer: ServiceProducer;
  correlationId: string;
  organizationId: string;
  projectId?: string | null;
  payload: TPayload;
  occurredAt?: Date;
}): EventEnvelope<TPayload> {
  const occurred = input.occurredAt ?? new Date();
  return {
    event_id: uuidv7(),
    event_type: input.eventType,
    event_version: input.eventVersion ?? 1,
    occurred_at: occurred.toISOString(),
    producer: input.producer,
    correlation_id: input.correlationId,
    organization_id: input.organizationId,
    project_id: input.projectId ?? null,
    payload: input.payload,
  };
}

/**
 * Prépare un enregistrement prêt à être inséré dans la table `outbox_events` dans la même transaction PostgreSQL.
 */
export function buildOutboxRecord<TPayload extends Record<string, unknown>>(input: {
  domain: string;
  eventType: string;
  eventVersion?: number;
  producer: ServiceProducer;
  correlationId: string;
  organizationId: string;
  projectId?: string | null;
  payload: TPayload;
  now?: Date;
}): OutboxRecord<TPayload> {
  const now = input.now ?? new Date();
  const version = input.eventVersion ?? 1;
  const envelope = createEventEnvelope({
    eventType: input.eventType,
    eventVersion: version,
    producer: input.producer,
    correlationId: input.correlationId,
    organizationId: input.organizationId,
    projectId: input.projectId ?? null,
    payload: input.payload,
    occurredAt: now,
  });

  return {
    id: envelope.event_id,
    event_type: envelope.event_type,
    event_version: version,
    routing_key: buildRoutingKey(input.domain, envelope.event_type, version),
    project_id: envelope.project_id ?? null,
    organization_id: envelope.organization_id,
    correlation_id: envelope.correlation_id,
    payload: envelope,
    published_at: null,
    created_at: now,
  };
}
