import { z } from 'zod';
import {
  CursorPaginationQuerySchema,
  GeoStatusSchema,
  GpsCoordinatesSchema,
  IsoDateTimeUtcSchema,
  UuidV7Schema,
} from '@neria/btp-shared';

export const JournalEntryTypeSchema = z.enum([
  'update',
  'incident',
  'delivery',
  'inspection',
]);

export const EntrySeveritySchema = z.enum(['normal', 'important', 'critical']);

export const CaptureSourceSchema = z.enum(['camera_capture', 'gallery_import']);

export const CreateJournalEntryBodySchema = z.object({
  client_entry_id: UuidV7Schema,
  milestone_id: z.uuid().nullable().optional(),
  entry_type: JournalEntryTypeSchema,
  severity: EntrySeveritySchema.default('normal'),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  body: z.string().trim().min(1, 'Le contenu de l’entrée est requis.').max(10_000),
  captured_at: IsoDateTimeUtcSchema,
  source: CaptureSourceSchema.default('camera_capture'),
  gps: GpsCoordinatesSchema.nullable().optional(),
  media_ids: z.array(UuidV7Schema).max(20).default([]),
});

export type CreateJournalEntryBody = z.infer<typeof CreateJournalEntryBodySchema>;

export const SyncJournalEntriesBodySchema = z.object({
  entries: z
    .array(CreateJournalEntryBodySchema)
    .min(1, 'Au moins une entrée est requise pour la synchronisation.')
    .max(100, 'Un lot de synchronisation ne peut pas dépasser 100 entrées.'),
});

export type SyncJournalEntriesBody = z.infer<typeof SyncJournalEntriesBodySchema>;

export const EditJournalEntryBodySchema = z.object({
  body: z.string().trim().min(1, 'Le contenu mis à jour est requis.').max(10_000),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
});

export type EditJournalEntryBody = z.infer<typeof EditJournalEntryBodySchema>;

export const ListJournalQuerySchema = CursorPaginationQuerySchema.extend({
  type: JournalEntryTypeSchema.optional(),
  milestone_id: z.uuid().optional(),
  geo_status: GeoStatusSchema.optional(),
});

export type ListJournalQuery = z.infer<typeof ListJournalQuerySchema>;
