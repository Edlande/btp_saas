import type { NotificationChannel } from '../schemas.js';

export const ABIDJAN_TIMEZONE = 'Africa/Abidjan';
export const DEFAULT_DIGEST_HOUR_ABIDJAN = 18;
export const DEFAULT_QUIET_START_HOUR = 21;
export const DEFAULT_QUIET_END_HOUR = 7;
export const CHAT_OFFLINE_ESCALATION_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

export interface QuietHoursConfig {
  quiet_start_hour: number;
  quiet_end_hour: number;
}

/**
 * Retourne l'heure entière (0..23) dans le fuseau horaire d'Abidjan (`Africa/Abidjan`, UTC+0).
 */
export function getAbidjanHour(date: Date): number {
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: ABIDJAN_TIMEZONE,
    hour: '2-digit',
    hour12: false,
  }).format(date);
  const hour = Number.parseInt(formatted, 10);
  return hour === 24 ? 0 : hour;
}

/**
 * RG-21 : Détermine si l'horodatage tombe dans la plage des heures calmes (par défaut 21h–7h Abidjan).
 */
export function isQuietHoursAbidjan(date: Date, config: QuietHoursConfig): boolean {
  const hour = getAbidjanHour(date);
  const start = config.quiet_start_hour;
  const end = config.quiet_end_hour;

  if (start === end) {
    return false;
  }

  // Plage chevauchant minuit (ex: 21h -> 7h)
  if (start > end) {
    return hour >= start || hour < end;
  }

  // Plage dans la même journée (ex: 13h -> 15h)
  return hour >= start && hour < end;
}

/**
 * Calcule le prochain horodatage ISO UTC correspondant à `targetHourAbidjan`:00 à Abidjan.
 * Comme `Africa/Abidjan` est UTC+0 toute l'année, l'heure UTC coïncide exactement.
 */
export function computeNextAbidjanHour(now: Date, targetHourAbidjan: number): Date {
  const candidate = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      targetHourAbidjan,
      0,
      0,
      0
    )
  );
  if (candidate.getTime() <= now.getTime()) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
  return candidate;
}

/**
 * RG-22 : Chaîne de bascule automatique WhatsApp -> SMS -> Email.
 */
export function resolveNextFallbackChannel(
  failedChannel: NotificationChannel,
  contact: { phone_e164: string | null; email: string | null }
): NotificationChannel | null {
  if (failedChannel === 'whatsapp') {
    if (contact.phone_e164) {
      return 'sms';
    }
    if (contact.email) {
      return 'email';
    }
    return null;
  }

  if (failedChannel === 'sms') {
    return contact.email ? 'email' : null;
  }

  return null;
}

/**
 * RG-20 : Événements déclenchant un envoi immédiat (vs digest quotidien 18h Abidjan).
 */
export function isImmediateEvent(eventType: string, severity: string): boolean {
  if (severity === 'critical' || severity === 'important') {
    return true;
  }

  switch (eventType) {
    case 'MilestoneCompleted':
    case 'MilestoneValidated':
    case 'MilestoneContested':
    case 'IncidentReported':
    case 'ReportShared':
    case 'MemberInvited':
    case 'KycDocumentReviewed':
    case 'ChatMessagePosted':
      return true;
    default:
      return false;
  }
}

/**
 * Escalade Chat : vérifie si un utilisateur est hors ligne depuis plus de 5 minutes.
 */
export function isUserOfflineBeyondThreshold(
  lastSeenAt: string | null | undefined,
  eventOccurredAt: Date,
  thresholdMs = CHAT_OFFLINE_ESCALATION_THRESHOLD_MS
): boolean {
  if (!lastSeenAt) {
    return true;
  }
  const lastSeenMs = Date.parse(lastSeenAt);
  if (Number.isNaN(lastSeenMs)) {
    return true;
  }
  return eventOccurredAt.getTime() - lastSeenMs > thresholdMs;
}
