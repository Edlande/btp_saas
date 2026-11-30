import { z } from 'zod';
import {
  CursorPaginationQuerySchema,
  GpsCoordinatesSchema,
  UuidV7Schema,
} from '@neria/btp-shared';

export const ChatChannelTypeSchema = z.enum([
  'project_general',
  'milestone_thread',
  'incident_thread',
  'media_thread',
  'direct',
]);

export type ChatChannelType = z.infer<typeof ChatChannelTypeSchema>;

export const ChatMessageTypeSchema = z.enum(['text', 'media', 'location', 'system_event']);

export type ChatMessageType = z.infer<typeof ChatMessageTypeSchema>;

export const CreateChannelBodySchema = z
  .object({
    channel_type: ChatChannelTypeSchema,
    context_id: z.uuid().nullable().optional(),
    title: z.string().trim().min(1, 'Le titre du canal est requis.').max(180),
  })
  .refine(
    (data) => data.channel_type === 'project_general' || Boolean(data.context_id),
    {
      message: 'context_id est requis pour un fil contextuel.',
      path: ['context_id'],
    }
  );

export type CreateChannelBody = z.infer<typeof CreateChannelBodySchema>;

export const CreateChatMessageBodySchema = z
  .object({
    client_message_id: UuidV7Schema,
    message_type: z.enum(['text', 'media', 'location']),
    body: z.string().trim().max(4000).nullable().optional(),
    media_id: z.uuid().nullable().optional(),
    gps: GpsCoordinatesSchema.nullable().optional(),
    reply_to_message_id: z.uuid().nullable().optional(),
    mentions: z.array(z.uuid()).max(50).default([]),
  })
  .refine(
    (data) => {
      if (data.message_type === 'text') {
        return typeof data.body === 'string' && data.body.length > 0;
      }
      if (data.message_type === 'media') {
        return Boolean(data.media_id);
      }
      if (data.message_type === 'location') {
        return Boolean(data.gps);
      }
      return true;
    },
    {
      message:
        'Contenu incohérent avec message_type (body requis pour text, media_id pour media, gps pour location).',
    }
  );

export type CreateChatMessageBody = z.infer<typeof CreateChatMessageBodySchema>;

export const SyncChannelMessagesBodySchema = z.object({
  messages: z
    .array(CreateChatMessageBodySchema)
    .min(1, 'Le lot doit contenir au moins un message.')
    .max(100, 'Maximum 100 messages par lot de synchronisation.'),
});

export type SyncChannelMessagesBody = z.infer<typeof SyncChannelMessagesBodySchema>;

export const MarkChannelReadBodySchema = z.object({
  last_read_message_id: z.uuid(),
});

export type MarkChannelReadBody = z.infer<typeof MarkChannelReadBodySchema>;

export const ListChannelMessagesQuerySchema = CursorPaginationQuerySchema;
