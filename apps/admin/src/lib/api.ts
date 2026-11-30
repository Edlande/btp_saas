import type { KycStatus } from '../data/adminData';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

async function adminRequest<T>(path: string, init: RequestInit, fallback: T): Promise<T> {
  if (!API_BASE) return fallback;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    window.clearTimeout(timer);
    return fallback;
  }
}

export const adminApi = {
  async decideKyc(docId: string, decision: Exclude<KycStatus, 'pending'>) {
    return adminRequest(
      `/v1/admin/kyc/${docId}/decision`,
      { method: 'POST', body: JSON.stringify({ decision }) },
      { id: docId, status: decision, audited_at: new Date().toISOString() }
    );
  },

  async requestPresignedWatermarkUrl(docId: string) {
    return adminRequest(
      `/v1/admin/kyc/${docId}/preview-url`,
      { method: 'POST' },
      { id: docId, ttl_seconds: 300, watermark: 'CONFIDENTIEL NERIA' }
    );
  },
};
