import { z } from 'zod';
import {
  GpsCoordinatesSchema,
  IsoDateTimeUtcSchema,
  UuidV7Schema,
} from '@neria/btp-shared';

export const ALLOWED_MIME_TYPES = {
  photo: new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  video: new Set(['video/mp4', 'video/webm', 'video/quicktime']),
  file: new Set(['application/pdf', 'image/jpeg', 'image/png']),
} as const;

export const MEDIA_LIMITS = {
  PHOTO_TARGET_BYTES: 1_572_864, // 1,5 Mo cible
  PHOTO_MAX_BYTES: 10_485_760, // 10 Mo max
  VIDEO_MAX_BYTES: 52_428_800, // 50 Mo max
  VIDEO_MAX_DURATION_SECONDS: 60, // RG-11 : 60 s maximum
  FILE_MAX_BYTES: 26_214_400, // 25 Mo max
  UPLOAD_URL_TTL_SECONDS: 3_600, // 1 heure pour upload reprenable
  DOWNLOAD_URL_TTL_SECONDS: 900, // 15 minutes pour URL signée de lecture
} as const;

export const MediaContextTypeSchema = z.enum(['journal', 'chat', 'document', 'expense']);
export const MediaTypeSchema = z.enum(['photo', 'video', 'file']);
export const CaptureSourceSchema = z.enum(['camera_capture', 'gallery_import']);
export const MediaVariantQuerySchema = z.enum(['thumb', 'medium', 'original']);

export const InitMediaUploadBodySchema = z.object({
  project_id: UuidV7Schema,
  context_type: MediaContextTypeSchema,
  context_id: UuidV7Schema,
  media_type: MediaTypeSchema,
  source: CaptureSourceSchema,
  mime_type: z.string().trim().min(3).max(120),
  size_bytes: z.number().int().min(1, 'La taille du fichier doit être supérieure à 0 octet.'),
  expected_sha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/i, 'L’empreinte SHA-256 attendue doit contenir 64 caractères hexadécimaux.'),
  duration_seconds: z.number().positive().nullable().optional(),
  captured_at: IsoDateTimeUtcSchema.optional(),
  gps: GpsCoordinatesSchema.nullable().optional(),
});

export type InitMediaUploadBody = z.infer<typeof InitMediaUploadBodySchema>;

export const CompleteMediaUploadBodySchema = z
  .object({
    actual_sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i, 'L’empreinte SHA-256 calculée est invalide.')
      .optional(),
    uploaded_bytes: z.number().int().min(1).optional(),
  })
  .optional();

export type CompleteMediaUploadBody = z.infer<typeof CompleteMediaUploadBodySchema>;

export const GetMediaUrlQuerySchema = z.object({
  variant: MediaVariantQuerySchema.default('medium'),
});

export type GetMediaUrlQuery = z.infer<typeof GetMediaUrlQuerySchema>;
