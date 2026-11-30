import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

export const KYC_PREVIEW_TTL_SECONDS = 300; // 5 minutes strictes (docs/07)
export const REPORT_URL_TTL_SECONDS = 900; // 15 minutes
export const REJECTED_KYC_PURGE_DAYS = 30; // Purge automatique ARTCI après 30 jours

export const LEGAL_INTERMEDIARY_DISCLAIMER =
  'Données déclaratives horodatées — Neria agit exclusivement comme tiers technologique de suivi (Intermédiaire technologique pur). La plateforme ne réalise pas les travaux, ne garantit pas la solvabilité des parties et ne certifie pas la propriété foncière.';

export interface AntivirusScanInput {
  title: string;
  checksumSha256: string;
  samplePayload?: string;
}

export interface AntivirusScanResult {
  status: 'clean' | 'infected';
  engine: string;
  signature?: string;
}

export type AntivirusScanner = (input: AntivirusScanInput) => AntivirusScanResult;

const EICAR_MARKER = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE';

/**
 * Scanner antivirus simulable compatible ClamAV.
 * Détecte les signatures EICAR ou les préfixes `infected_` pour les tests automatisés.
 */
export const defaultClamAvScanner: AntivirusScanner = (input) => {
  const haystack = `${input.title} ${input.samplePayload ?? ''}`;
  if (
    haystack.includes(EICAR_MARKER) ||
    input.title.toLowerCase().startsWith('infected_') ||
    input.checksumSha256.toLowerCase().startsWith('deadbeef')
  ) {
    return {
      status: 'infected',
      engine: 'ClamAV-1.4-sim',
      signature: 'Eicar-Signature',
    };
  }

  return {
    status: 'clean',
    engine: 'ClamAV-1.4-sim',
  };
};

function deriveAes256Key(secret: string): Buffer {
  return createHash('sha256').update(secret).digest();
}

export function encryptAes256Gcm(plaintext: string, masterSecret?: string): string {
  const key = deriveAes256Key(
    masterSecret ?? process.env['DOCUMENTS_AES_SECRET'] ?? 'neria-dev-aes256-vault-secret'
  );
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptAes256Gcm(ciphertext: string, masterSecret?: string): string {
  const [ivHex, tagHex, dataHex] = ciphertext.split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Format de chiffrement AES-256-GCM invalide.');
  }
  const key = deriveAes256Key(
    masterSecret ?? process.env['DOCUMENTS_AES_SECRET'] ?? 'neria-dev-aes256-vault-secret'
  );
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function buildWatermarkText(viewerName: string, viewedAt: Date): string {
  const cleanName = viewerName.trim().length > 0 ? viewerName.trim() : 'Utilisateur';
  return `CONFIDENTIEL NERIA · Consulté par ${cleanName} · ${viewedAt.toISOString()}`;
}

export function buildSignedStorageUrl(input: {
  bucket: string;
  objectKey: string;
  ttlSeconds: number;
  now?: Date;
  watermarkText?: string;
  signingSecret?: string;
}): { url: string; expiresAt: string } {
  const now = input.now ?? new Date();
  const expiresAtDate = new Date(now.getTime() + input.ttlSeconds * 1000);
  const expUnix = Math.floor(expiresAtDate.getTime() / 1000);
  const secret =
    input.signingSecret ?? process.env['STORAGE_SIGNING_SECRET'] ?? 'neria-dev-storage-hmac';

  const baseUrl = (process.env['STORAGE_PUBLIC_BASE_URL'] ?? 'https://storage.neria.ci').replace(
    /\/+$/,
    ''
  );
  const payload = `${input.bucket}/${input.objectKey}:${expUnix}:${input.watermarkText ?? ''}`;
  const sig = createHmac('sha256', secret).update(payload).digest('hex').slice(0, 32);

  const params = new URLSearchParams({
    exp: String(expUnix),
    sig,
  });
  if (input.watermarkText) {
    params.set('wm', createHash('sha256').update(input.watermarkText).digest('hex').slice(0, 16));
  }

  return {
    url: `${baseUrl}/${input.bucket}/${encodeURIComponent(input.objectKey)}?${params.toString()}`,
    expiresAt: expiresAtDate.toISOString(),
  };
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
