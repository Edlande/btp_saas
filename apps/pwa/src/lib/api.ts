import { generateUuidV7, type OfflineQueueItem } from './offline-db';

// Même origine ('') par défaut derrière Traefik (ZERO CORS) sauf si VITE_API_URL est explicitement fourni
const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

export const SESSION_STORAGE_KEY = 'neria_session';

export type OtpChannel = 'email' | 'whatsapp' | 'sms';
export type AccountType = 'owner' | 'pro';
export type ProfessionalSpecialty =
  | 'contractor'
  | 'architect'
  | 'developer'
  | 'site_manager'
  | 'engineer';

export interface PublicUser {
  id: string;
  full_name: string;
  email: string | null;
  phone_e164: string;
  global_role: 'owner' | 'professional' | 'admin' | 'super_admin';
  company_name?: string | null;
  specialty?: ProfessionalSpecialty | null;
  city?: string | null;
  country_code?: string;
  email_verified?: boolean;
}

export interface StoredSession {
  access_token: string;
  refresh_token?: string;
  user: PublicUser;
}

export interface AuthApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

export interface ApiResult<T> {
  ok: boolean;
  mode: 'live' | 'demo';
  data: T;
  error?: string;
}

interface ProblemDetailsPayload {
  title?: string;
  detail?: string;
  status?: number;
  errors?: Record<string, string[]>;
}

export function saveSession(session: StoredSession): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.access_token || !parsed?.user?.full_name) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Requête d'authentification 100 % LIVE contre /v1/auth/*.
 * NE JAMAIS avaler les erreurs HTTP (401, 409, 422, 429) dans un fallback silencieux !
 */
async function fetchAuthJson<T>(path: string, options: RequestInit): Promise<AuthApiResult<T>> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Idempotency-Key': generateUuidV7(),
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });
    window.clearTimeout(timeout);

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      const problem = (parsed ?? {}) as ProblemDetailsPayload;
      const firstFieldError = problem.errors
        ? Object.values(problem.errors).flat()[0]
        : undefined;
      const message =
        problem.detail ||
        firstFieldError ||
        problem.title ||
        `Erreur serveur (${res.status}). Veuillez réessayer.`;

      return {
        ok: false,
        status: res.status,
        error: message,
        fieldErrors: problem.errors,
      };
    }

    return {
      ok: true,
      status: res.status,
      data: parsed as T,
    };
  } catch (err) {
    window.clearTimeout(timeout);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      error: isAbort
        ? 'Le serveur Neria met trop de temps à répondre. Veuillez réessayer.'
        : 'Impossible de joindre le serveur d’authentification Neria (/v1/auth). Vérifiez que la passerelle locale est démarrée.',
    };
  }
}

/**
 * Requête métier (dashboard / terrain) avec fallback hors-ligne gracieux.
 */
async function fetchJsonWithFallback<T>(
  path: string,
  options: RequestInit,
  fallbackData: T
): Promise<ApiResult<T>> {
  const session = loadSession();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': generateUuidV7(),
        ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });
    window.clearTimeout(timeout);

    if (!res.ok) {
      return { ok: true, mode: 'demo', data: fallbackData };
    }

    const data = (await res.json()) as T;
    return { ok: true, mode: 'live', data };
  } catch {
    window.clearTimeout(timeout);
    return { ok: true, mode: 'demo', data: fallbackData };
  }
}

export const neriaApi = {
  async registerAccount(payload: {
    accountType: AccountType;
    full_name: string;
    email: string;
    phone_e164?: string;
    country_code?: string;
    password: string;
    company_name?: string;
    specialty?: ProfessionalSpecialty;
    city?: string;
    cgu_accepted: true;
  }) {
    const body = {
      profile_type: payload.accountType === 'pro' ? 'professional' : 'owner',
      full_name: payload.full_name,
      email: payload.email,
      ...(payload.phone_e164 ? { phone_e164: payload.phone_e164 } : {}),
      country_code: payload.country_code || 'CI',
      password: payload.password,
      cgu_accepted: true as const,
      cgu_version: '2026.11-v1',
      ...(payload.accountType === 'pro' && payload.company_name
        ? { company_name: payload.company_name }
        : {}),
      ...(payload.accountType === 'pro' && payload.specialty
        ? { specialty: payload.specialty }
        : {}),
      ...(payload.city ? { city: payload.city } : {}),
    };

    return fetchAuthJson<{
      user: PublicUser;
      organization?: { id: string; name: string; type: string };
      otp?: {
        request_id: string;
        target: string;
        channel: OtpChannel;
        expires_in_seconds: number;
        dev_otp_code?: string;
      };
      dev_otp_code?: string;
    }>('/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  async requestOtp(target: string, channel: OtpChannel = 'email') {
    return fetchAuthJson<{
      request_id: string;
      target: string;
      channel: OtpChannel;
      expires_in_seconds: number;
      dev_otp_code?: string;
    }>('/v1/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ target, channel }),
    });
  },

  async verifyOtp(payload: { target: string; code: string; full_name?: string }) {
    return fetchAuthJson<{
      access_token: string;
      refresh_token: string;
      token_type: string;
      expires_in_seconds: number;
      user: PublicUser;
    }>('/v1/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({
        target: payload.target,
        code: payload.code,
        ...(payload.full_name ? { full_name: payload.full_name } : {}),
      }),
    });
  },

  async loginWithPassword(payload: { email: string; password: string }) {
    return fetchAuthJson<{
      access_token: string;
      refresh_token: string;
      token_type: string;
      expires_in_seconds: number;
      user: PublicUser;
    }>('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: payload.email,
        password: payload.password,
      }),
    });
  },

  async googleAuth(payload: {
    email: string;
    name: string;
    accountType?: AccountType;
    company_name?: string;
    specialty?: ProfessionalSpecialty;
    city?: string;
  }) {
    const cleanEmail = payload.email.trim().toLowerCase();
    const cleanName = payload.name.trim() || cleanEmail.split('@')[0] || 'Utilisateur Neria';
    const body = {
      id_token: `demo:${cleanEmail}:${cleanName}`,
      profile_type: payload.accountType === 'pro' ? 'professional' : 'owner',
      ...(payload.accountType === 'pro' && payload.company_name
        ? { company_name: payload.company_name }
        : {}),
      ...(payload.accountType === 'pro' && payload.specialty
        ? { specialty: payload.specialty }
        : {}),
      ...(payload.city ? { city: payload.city } : {}),
      cgu_accepted: true,
      cgu_version: '2026.11-v1',
    };

    return fetchAuthJson<{
      access_token: string;
      refresh_token: string;
      token_type: string;
      expires_in_seconds: number;
      is_new_user: boolean;
      user: PublicUser;
    }>('/v1/auth/google', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  async logout(refreshToken?: string) {
    if (!refreshToken) return { ok: true, status: 204 };
    return fetchAuthJson<void>('/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  },

  async validateMilestone(projectId: string, milestoneId: number) {
    return fetchJsonWithFallback(
      `/v1/projects/${projectId}/milestones/${milestoneId}/validate`,
      { method: 'POST', body: JSON.stringify({ validated_at: new Date().toISOString() }) },
      { milestone_id: milestoneId, status: 'validated' }
    );
  },

  async contestMilestone(projectId: string, milestoneId: number, reason: string) {
    return fetchJsonWithFallback(
      `/v1/projects/${projectId}/milestones/${milestoneId}/contest`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      { milestone_id: milestoneId, status: 'contested', reason }
    );
  },

  async syncOfflineBatch(projectId: string, items: OfflineQueueItem[]) {
    return fetchJsonWithFallback(
      `/v1/projects/${projectId}/journal/sync-batch`,
      { method: 'POST', body: JSON.stringify({ items }) },
      { synced_count: items.length, synced_at: new Date().toISOString() }
    );
  },

  async uploadKycDocument(projectId: string, payload: { doc_type: string; filename: string }) {
    return fetchJsonWithFallback(
      `/v1/projects/${projectId}/documents/kyc`,
      { method: 'POST', body: JSON.stringify(payload) },
      {
        id: `KYC-2026-${Math.floor(100 + Math.random() * 899)}`,
        encryption: 'SSE-AES-256',
        antivirus: 'clamav_clean',
        status: 'pending_verification',
      }
    );
  },
};
