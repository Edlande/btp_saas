import { z } from 'zod';

/**
 * Identifiant UUID v7 (RFC 9562) triable chronologiquement.
 */
export const UuidV7Schema = z
  .uuid()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    'Identifiant UUID v7 invalide.'
  );

/**
 * Date/heure ISO 8601 UTC obligatoire (ex: 2026-11-28T18:00:00Z).
 */
export const IsoDateTimeUtcSchema = z.iso.datetime({ offset: false });

/**
 * Montant entier en Francs CFA (XOF), sans décimales.
 */
export const FcfaAmountSchema = z
  .number()
  .int('Le montant en FCFA doit être un entier sans décimales.')
  .nonnegative('Le montant en FCFA ne peut pas être négatif.');

/**
 * Statut géospatial d'une preuve terrain.
 */
export const GeoStatusSchema = z.enum([
  'verified_on_site',
  'outside_geofence',
  'no_gps',
  'gallery_import',
]);

export type GeoStatus = z.infer<typeof GeoStatusSchema>;

/**
 * Coordonnées GPS capturées sur le terrain.
 */
export const GpsCoordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy_m: z.number().nonnegative().nullable().optional(),
});

export type GpsCoordinates = z.infer<typeof GpsCoordinatesSchema>;

/**
 * Paramètres de pagination par curseur (jamais de ?page=).
 */
export const CursorPaginationQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type CursorPaginationQuery = z.infer<typeof CursorPaginationQuerySchema>;

export const PaginationMetaSchema = z.object({
  limit: z.number().int().min(1).max(100),
  has_more: z.boolean(),
  next_cursor: z.string().nullable(),
});

export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

/**
 * Producteurs officiels des 7 microservices Neria.
 */
export const ServiceProducerSchema = z.enum([
  'identity-service',
  'projects-service',
  'journal-service',
  'media-service',
  'chat-service',
  'documents-service',
  'notifications-service',
]);

export type ServiceProducer = z.infer<typeof ServiceProducerSchema>;

/**
 * Enveloppe commune d'événement RabbitMQ (btp.events).
 */
export const EventEnvelopeSchema = z.object({
  event_id: UuidV7Schema,
  event_type: z.string().min(3).max(120),
  event_version: z.number().int().min(1),
  occurred_at: IsoDateTimeUtcSchema,
  producer: ServiceProducerSchema,
  correlation_id: z.uuid(),
  organization_id: z.uuid(),
  project_id: z.uuid().nullable().optional(),
  payload: z.record(z.string(), z.unknown()),
});

export type EventEnvelope<TPayload extends Record<string, unknown> = Record<string, unknown>> =
  Omit<z.infer<typeof EventEnvelopeSchema>, 'payload'> & {
    payload: TPayload;
  };

/**
 * Consentements légaux CGU & Statut d'Intermédiaire technologique.
 */
export const LegalConsentDocumentTypeSchema = z.enum([
  'cgu_intermediary',
  'privacy_policy_artci',
  'project_disclaimer',
]);

export const LegalConsentRequestSchema = z.object({
  document_type: LegalConsentDocumentTypeSchema,
  document_version: z.string().min(2).max(40),
  accepted: z.literal(true),
  project_id: z.uuid().nullable().optional(),
});

export type LegalConsentRequest = z.infer<typeof LegalConsentRequestSchema>;

/**
 * Types de documents terrain / identité sensibles (coffre-fort sécurisé).
 */
export const KycDocumentKindSchema = z.enum([
  'acd',
  'land_title',
  'village_attestation',
  'building_permit',
  'national_id',
  'passport',
  'rccm_license',
]);

export type KycDocumentKind = z.infer<typeof KycDocumentKindSchema>;

export const KycVerificationStatusSchema = z.enum([
  'pending_scan',
  'pending_review',
  'approved',
  'rejected',
  'quarantined',
]);

export type KycVerificationStatus = z.infer<typeof KycVerificationStatusSchema>;
