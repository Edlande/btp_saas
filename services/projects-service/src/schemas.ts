import { z } from 'zod';
import {
  CursorPaginationQuerySchema,
  FcfaAmountSchema,
  UuidV7Schema,
} from '@neria/btp-shared';

export const ConstructionTypeSchema = z.enum(['villa', 'immeuble', 'renovation', 'autre']);

export const CreateProjectBodySchema = z.object({
  name: z.string().trim().min(2).max(180),
  construction_type: ConstructionTypeSchema,
  address_text: z.string().trim().max(300).optional(),
  city: z.string().trim().min(2).max(120),
  commune: z.string().trim().max(120).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  geofence_radius_m: z.number().int().min(50).max(2000).default(200),
  milestone_template_code: z.enum(['villa', 'immeuble', 'renovation']).optional(),
  planned_budget_fcfa: FcfaAmountSchema,
});

export const UpdateProjectLocationBodySchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  geofence_radius_m: z.number().int().min(50).max(2000).default(200),
});

export const InviteProjectMemberBodySchema = z
  .object({
    phone_e164: z.string().trim().min(8).max(32).optional(),
    email: z.email().optional(),
    user_id: UuidV7Schema.optional(),
    project_role: z.enum(['owner', 'contractor', 'architect', 'inspector']),
    channel: z.enum(['whatsapp', 'sms', 'email']),
  })
  .refine((data) => Boolean(data.phone_e164 || data.email || data.user_id), {
    message: 'Un numéro de téléphone, un email ou un user_id est requis pour inviter un participant.',
  });

export const UpdateMilestoneBodySchema = z
  .object({
    progress_pct: z.number().int().min(0).max(100).optional(),
    status: z.enum(['upcoming', 'in_progress', 'completed', 'delayed']).optional(),
  })
  .refine((data) => data.progress_pct !== undefined || data.status !== undefined, {
    message: 'Au moins progress_pct ou status doit être fourni.',
  });

/**
 * RG-06 : Validation ou contestation d'un jalon (motif obligatoire si contested).
 */
export const ValidateMilestoneBodySchema = z
  .object({
    decision: z.enum(['approved', 'contested']),
    comment: z.string().trim().max(2000).optional(),
  })
  .refine(
    (data) => data.decision !== 'contested' || (typeof data.comment === 'string' && data.comment.length >= 3),
    {
      path: ['comment'],
      message: 'Un motif explicatif est obligatoire en cas de contestation de jalon (RG-06).',
    }
  );

export const CreateBudgetLineBodySchema = z.object({
  label: z.string().trim().min(2).max(180),
  planned_amount_fcfa: FcfaAmountSchema,
});

export const CreateExpenseBodySchema = z.object({
  budget_line_id: UuidV7Schema,
  amount_fcfa: FcfaAmountSchema,
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format de date attendu : YYYY-MM-DD.'),
  description: z.string().trim().min(2).max(1000),
  attachment_media_id: UuidV7Schema.nullable().optional(),
});

export const UpdatePaymentScheduleBodySchema = z.object({
  status: z.enum(['planned', 'declared_paid', 'confirmed']),
  paid_amount_fcfa: FcfaAmountSchema.optional(),
});

export const ListProjectsQuerySchema = CursorPaginationQuerySchema;
