import { z } from 'zod';
import { CursorPaginationQuerySchema } from '@neria/btp-shared';

export const NotificationChannelSchema = z.enum(['whatsapp', 'sms', 'email']);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

export const NotificationStatusSchema = z.enum([
  'queued',
  'deferred_quiet_hours',
  'sent',
  'delivered',
  'failed',
  'fallback_triggered',
]);
export type NotificationStatus = z.infer<typeof NotificationStatusSchema>;

export const NotificationPreferencesBodySchema = z.object({
  preferred_channel: NotificationChannelSchema,
  digest_enabled: z.boolean(),
  digest_hour_abidjan: z.number().int().min(0).max(23),
  quiet_start_hour: z.number().int().min(0).max(23),
  quiet_end_hour: z.number().int().min(0).max(23),
  chat_offline_escalation: z.boolean(),
});

export type NotificationPreferencesBody = z.infer<typeof NotificationPreferencesBodySchema>;

export const ProviderWebhookBodySchema = z.object({
  provider_message_id: z.string().min(1),
  status: z.enum(['sent', 'delivered', 'read', 'failed']),
  error_detail: z.string().max(500).nullable().optional(),
});

export type ProviderWebhookBody = z.infer<typeof ProviderWebhookBodySchema>;

export const ListNotificationsQuerySchema = CursorPaginationQuerySchema;
