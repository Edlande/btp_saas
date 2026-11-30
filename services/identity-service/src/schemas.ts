import { z } from 'zod';
import {
  CursorPaginationQuerySchema,
  LegalConsentRequestSchema,
  UuidV7Schema,
} from '@neria/btp-shared';

export const OtpChannelSchema = z.enum(['whatsapp', 'sms', 'email']);

export const ProfileTypeSchema = z.enum(['owner', 'professional']);

export const ProfessionalSpecialtySchema = z.enum([
  'contractor',
  'architect',
  'developer',
  'site_manager',
  'engineer',
]);

export const RequestOtpBodySchema = z
  .object({
    target: z.string().trim().min(5).max(255).optional(),
    email: z.email('Adresse e-mail invalide.').optional(),
    phone_e164: z.string().trim().min(8).max(32).optional(),
    channel: OtpChannelSchema.default('email'),
  })
  .refine((data) => Boolean(data.target || data.email || data.phone_e164), {
    message: 'Une adresse e-mail, un numéro de téléphone ou un destinataire est requis.',
    path: ['email'],
  })
  .transform((data) => {
    const resolvedTarget = (data.email ?? data.phone_e164 ?? data.target ?? '').trim();
    const resolvedChannel =
      data.channel ?? (resolvedTarget.includes('@') ? 'email' : 'whatsapp');
    return {
      target: resolvedTarget,
      channel: resolvedChannel,
    };
  });

export const VerifyOtpBodySchema = z
  .object({
    target: z.string().trim().min(5).max(255).optional(),
    email: z.email('Adresse e-mail invalide.').optional(),
    phone_e164: z.string().trim().min(8).max(32).optional(),
    code: z.string().regex(/^[0-9]{6}$/, 'Le code OTP doit contenir exactement 6 chiffres.'),
    device_info: z.string().max(255).optional(),
    full_name: z.string().min(2).max(160).optional(),
  })
  .refine((data) => Boolean(data.target || data.email || data.phone_e164), {
    message: 'Une adresse e-mail, un numéro de téléphone ou un destinataire est requis.',
    path: ['email'],
  })
  .transform((data) => ({
    target: (data.email ?? data.phone_e164 ?? data.target ?? '').trim(),
    code: data.code,
    device_info: data.device_info,
    full_name: data.full_name,
  }));

export const RegisterBodySchema = z
  .object({
    profile_type: ProfileTypeSchema.default('owner'),
    full_name: z.string().trim().min(2, 'Le nom complet doit contenir au moins 2 caractères.').max(160),
    email: z.email('Adresse e-mail invalide.'),
    phone_e164: z.string().trim().min(8, 'Numéro de téléphone invalide.').max(32).optional(),
    country_code: z.string().trim().min(2).max(8).default('CI'),
    password: z
      .string()
      .min(8, 'Le mot de passe doit contenir au moins 8 caractères.')
      .max(128)
      .optional(),
    cgu_accepted: z.literal(true, {
      error: 'L’acceptation des CGU Intermédiaire pur Neria est obligatoire.',
    }),
    cgu_version: z.string().trim().min(1).max(40).default('2026.11-v1'),
    company_name: z.string().trim().min(2).max(160).optional(),
    specialty: ProfessionalSpecialtySchema.optional(),
    city: z.string().trim().min(2).max(120).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.profile_type === 'professional') {
      if (!data.company_name || data.company_name.trim().length < 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['company_name'],
          message: 'Le nom de l’entreprise ou du cabinet est requis pour un profil professionnel.',
        });
      }
      if (!data.specialty) {
        ctx.addIssue({
          code: 'custom',
          path: ['specialty'],
          message: 'La spécialité métier est requise pour un profil professionnel.',
        });
      }
    }
  });

export const GoogleAuthBodySchema = z.object({
  id_token: z.string().trim().min(5, 'Le jeton Google ID est requis.'),
  profile_type: ProfileTypeSchema.optional(),
  company_name: z.string().trim().min(2).max(160).optional(),
  specialty: ProfessionalSpecialtySchema.optional(),
  city: z.string().trim().min(2).max(120).optional(),
  country_code: z.string().trim().min(2).max(8).default('CI'),
  cgu_accepted: z.boolean().optional(),
  cgu_version: z.string().trim().min(1).max(40).default('2026.11-v1'),
  device_info: z.string().max(255).optional(),
});

export const LoginBodySchema = z.object({
  email: z.email('Adresse e-mail invalide.'),
  password: z.string().min(1, 'Le mot de passe est requis.').max(128),
  device_info: z.string().max(255).optional(),
});

export const RefreshTokenBodySchema = z.object({
  refresh_token: z.string().min(16),
});

export const LogoutBodySchema = z.object({
  refresh_token: z.string().min(16),
});

export const RecordConsentBodySchema = LegalConsentRequestSchema;

export const CreateOrganizationBodySchema = z.object({
  name: z.string().trim().min(2).max(160),
  type: z.enum(['individual', 'architect_firm', 'contractor', 'developer']),
  country_code: z.string().trim().min(2).max(8).default('CI'),
});

export const AddOrganizationMemberBodySchema = z.object({
  user_id: UuidV7Schema,
  role: z.enum(['owner', 'admin', 'member']),
});

export const PublicWaitlistBodySchema = z
  .object({
    full_name: z.string().trim().min(2).max(160),
    email: z.email().optional(),
    phone_e164: z.string().trim().min(8).max(32).optional(),
    profile_type: z
      .enum(['diaspora_owner', 'local_owner', 'contractor', 'architect', 'developer', 'other'])
      .default('diaspora_owner'),
    city: z.string().trim().max(120).optional(),
    message: z.string().trim().max(1000).optional(),
    source: z.string().trim().max(64).default('landing_web'),
  })
  .refine((data) => Boolean(data.email || data.phone_e164), {
    message: 'Un email ou un numéro de téléphone est requis pour rejoindre la liste d’attente.',
  });

export const AdminUsersQuerySchema = CursorPaginationQuerySchema.extend({
  global_role: z.enum(['owner', 'professional', 'admin', 'super_admin']).optional(),
  query: z.string().trim().min(1).max(160).optional(),
});

export const AdminAuditLogsQuerySchema = CursorPaginationQuerySchema.extend({
  actor_user_id: UuidV7Schema.optional(),
  action: z.string().trim().min(1).max(120).optional(),
});
