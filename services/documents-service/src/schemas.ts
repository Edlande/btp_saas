import { z } from 'zod';
import {
  CursorPaginationQuerySchema,
  KycDocumentKindSchema,
  UuidV7Schema,
} from '@neria/btp-shared';

export const DocumentCategorySchema = z.enum(['plan', 'permit', 'contract', 'invoice', 'other']);
export type DocumentCategory = z.infer<typeof DocumentCategorySchema>;

export const DocumentVisibilitySchema = z.enum(['all_members', 'professionals_only']);
export type DocumentVisibility = z.infer<typeof DocumentVisibilitySchema>;

export const Sha256HexSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/i, 'Empreinte SHA-256 invalide (64 caractères hexadécimaux attendus).');

export const UploadProjectDocumentBodySchema = z.object({
  category: DocumentCategorySchema,
  title: z.string().trim().min(2).max(180),
  media_id: UuidV7Schema,
  checksum_sha256: Sha256HexSchema,
  visibility: DocumentVisibilitySchema.default('all_members'),
});

export type UploadProjectDocumentBody = z.infer<typeof UploadProjectDocumentBodySchema>;

export const SubmitKycDocumentBodySchema = z.object({
  project_id: z.uuid().nullable().optional(),
  document_kind: KycDocumentKindSchema,
  title: z.string().trim().min(2).max(180),
  mime_type: z.enum(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  size_bytes: z.number().int().min(1).max(15_728_640, 'Taille maximale autorisée : 15 Mo.'),
  expected_sha256: Sha256HexSchema,
  /** Contenu optionnel ou marqueur de test permettant la simulation ClamAV */
  sample_payload: z.string().max(10_000).optional(),
});

export type SubmitKycDocumentBody = z.infer<typeof SubmitKycDocumentBodySchema>;

export const ReviewKycDocumentBodySchema = z
  .object({
    decision: z.enum(['approved', 'needs_complement', 'rejected']),
    reason: z.string().trim().max(1000).nullable().optional(),
  })
  .refine(
    (data) =>
      data.decision === 'approved' ||
      (typeof data.reason === 'string' && data.reason.trim().length >= 3),
    {
      message: 'Un motif explicite est obligatoire en cas de refus ou demande de complément.',
      path: ['reason'],
    }
  );

export type ReviewKycDocumentBody = z.infer<typeof ReviewKycDocumentBodySchema>;

export const ListAdminKycQuerySchema = CursorPaginationQuerySchema.extend({
  verification_status: z
    .enum([
      'pending_scan',
      'pending_review',
      'approved',
      'needs_complement',
      'rejected',
      'quarantined',
    ])
    .optional(),
});

export const GenerateProjectReportBodySchema = z
  .object({
    period_start: z.iso.date(),
    period_end: z.iso.date(),
    signed_by_architect_id: z.uuid().nullable().optional(),
  })
  .refine((d) => d.period_start <= d.period_end, {
    message: 'period_start doit être antérieure ou égale à period_end.',
    path: ['period_end'],
  });

export type GenerateProjectReportBody = z.infer<typeof GenerateProjectReportBodySchema>;

export const ListDocumentsQuerySchema = CursorPaginationQuerySchema;
