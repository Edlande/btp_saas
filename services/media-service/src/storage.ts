import { createHash, createHmac } from 'node:crypto';

export interface PresignedUrlResult {
  url: string;
  expires_at: string;
  ttl_seconds: number;
}

export interface ObjectStorageAdapter {
  createPresignedUploadUrl(params: {
    key: string;
    mimeType: string;
    ttlSeconds: number;
  }): PresignedUrlResult;

  createPresignedDownloadUrl(params: {
    key: string;
    ttlSeconds: number;
  }): PresignedUrlResult;

  getObjectSha256(key: string): string | null;
  putObject(key: string, content: Buffer | string): string;
}

/**
 * Adaptateur S3/MinIO léger avec signature HMAC-SHA256 déterministe et calcul réel d'empreinte SHA-256.
 */
export class InMemoryS3Storage implements ObjectStorageAdapter {
  private readonly objects = new Map<string, { sha256: string; sizeBytes: number }>();
  private readonly endpoint: string;
  private readonly bucket: string;
  private readonly signingSecret: string;

  constructor(options?: { endpoint?: string; bucket?: string; signingSecret?: string }) {
    this.endpoint = options?.endpoint ?? process.env['S3_PUBLIC_ENDPOINT'] ?? 'https://s3.neria.ci';
    this.bucket = options?.bucket ?? process.env['S3_BUCKET'] ?? 'neria-media';
    this.signingSecret =
      options?.signingSecret ?? process.env['S3_SIGNING_SECRET'] ?? 'neria-dev-s3-signing-key';
  }

  private sign(method: 'PUT' | 'GET', key: string, expiresEpoch: number): string {
    return createHmac('sha256', this.signingSecret)
      .update(`${method}:${this.bucket}/${key}:${expiresEpoch}`)
      .digest('hex');
  }

  public createPresignedUploadUrl(params: {
    key: string;
    mimeType: string;
    ttlSeconds: number;
  }): PresignedUrlResult {
    const expiresAtDate = new Date(Date.now() + params.ttlSeconds * 1000);
    const expiresEpoch = Math.floor(expiresAtDate.getTime() / 1000);
    const sig = this.sign('PUT', params.key, expiresEpoch);
    const encodedKey = params.key.split('/').map(encodeURIComponent).join('/');
    const url = `${this.endpoint}/${this.bucket}/${encodedKey}?X-Neria-Expires=${expiresEpoch}&X-Neria-Content-Type=${encodeURIComponent(params.mimeType)}&X-Neria-Signature=${sig}`;

    return {
      url,
      expires_at: expiresAtDate.toISOString(),
      ttl_seconds: params.ttlSeconds,
    };
  }

  public createPresignedDownloadUrl(params: {
    key: string;
    ttlSeconds: number;
  }): PresignedUrlResult {
    const expiresAtDate = new Date(Date.now() + params.ttlSeconds * 1000);
    const expiresEpoch = Math.floor(expiresAtDate.getTime() / 1000);
    const sig = this.sign('GET', params.key, expiresEpoch);
    const encodedKey = params.key.split('/').map(encodeURIComponent).join('/');
    const url = `${this.endpoint}/${this.bucket}/${encodedKey}?X-Neria-Expires=${expiresEpoch}&X-Neria-Signature=${sig}`;

    return {
      url,
      expires_at: expiresAtDate.toISOString(),
      ttl_seconds: params.ttlSeconds,
    };
  }

  public putObject(key: string, content: Buffer | string): string {
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const sha256 = createHash('sha256').update(buf).digest('hex');
    this.objects.set(key, { sha256, sizeBytes: buf.length });
    return sha256;
  }

  public getObjectSha256(key: string): string | null {
    return this.objects.get(key)?.sha256 ?? null;
  }
}
