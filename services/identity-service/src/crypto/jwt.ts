import { createHash, randomBytes } from 'node:crypto';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  importPKCS8,
  importSPKI,
  jwtVerify,
  SignJWT,
  type JSONWebKeySet,
  type JWK,
  type JWTPayload,
  type CryptoKey as JoseCryptoKey,
} from 'jose';

export type GlobalRole = 'owner' | 'professional' | 'admin' | 'super_admin';

export interface AccessTokenClaims extends JWTPayload {
  sub: string;
  organization_id: string | null;
  global_role: GlobalRole;
  phone_e164: string;
  mfa_verified: boolean;
}

export interface JwtKeyManager {
  kid: string;
  issuer: string;
  audience: string;
  getJwks(): JSONWebKeySet;
  signAccessToken(claims: {
    userId: string;
    organizationId: string | null;
    globalRole: GlobalRole;
    phoneE164: string;
    mfaVerified?: boolean;
  }): Promise<{ token: string; expiresInSeconds: number }>;
  verifyAccessToken(token: string): Promise<AccessTokenClaims>;
}

export const ACCESS_TOKEN_TTL_SECONDS = 900; // 15 minutes
export const REFRESH_TOKEN_TTL_DAYS = 30; // 30 jours

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function generateSixDigitOtp(): string {
  const num = randomBytes(4).readUInt32BE(0) % 1_000_000;
  return num.toString().padStart(6, '0');
}

export async function createJwtKeyManager(options?: {
  privateKeyPem?: string;
  publicKeyPem?: string;
  kid?: string;
  issuer?: string;
  audience?: string;
}): Promise<JwtKeyManager> {
  const alg = 'RS256';
  const kid = options?.kid ?? process.env['JWT_KID'] ?? 'neria-rs256-v1';
  const issuer = options?.issuer ?? process.env['JWT_ISSUER'] ?? 'https://api.neria.ci/identity';
  const audience = options?.audience ?? process.env['JWT_AUDIENCE'] ?? 'neria-platform';

  const privatePem = options?.privateKeyPem ?? process.env['JWT_PRIVATE_KEY_PEM'];
  const publicPem = options?.publicKeyPem ?? process.env['JWT_PUBLIC_KEY_PEM'];

  let privateKey: JoseCryptoKey;
  let publicKey: JoseCryptoKey;

  if (privatePem && publicPem) {
    privateKey = await importPKCS8(privatePem, alg, { extractable: true });
    publicKey = await importSPKI(publicPem, alg, { extractable: true });
  } else {
    const generated = await generateKeyPair(alg, { extractable: true });
    privateKey = generated.privateKey;
    publicKey = generated.publicKey;
  }

  const exportedPublicJwk: JWK = {
    ...(await exportJWK(publicKey)),
    kid,
    alg,
    use: 'sig',
  };

  const jwks: JSONWebKeySet = {
    keys: [exportedPublicJwk],
  };

  const localJwks = createLocalJWKSet(jwks);

  return {
    kid,
    issuer,
    audience,
    getJwks(): JSONWebKeySet {
      return jwks;
    },
    async signAccessToken(claims) {
      const token = await new SignJWT({
        organization_id: claims.organizationId,
        global_role: claims.globalRole,
        phone_e164: claims.phoneE164,
        mfa_verified: claims.mfaVerified ?? true,
      })
        .setProtectedHeader({ alg, kid })
        .setSubject(claims.userId)
        .setIssuedAt()
        .setIssuer(issuer)
        .setAudience(audience)
        .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
        .sign(privateKey);

      return {
        token,
        expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
      };
    },
    async verifyAccessToken(token: string): Promise<AccessTokenClaims> {
      const { payload } = await jwtVerify(token, localJwks, {
        issuer,
        audience,
        algorithms: [alg],
      });

      if (!payload.sub || typeof payload['global_role'] !== 'string') {
        throw new Error('Jeton JWT invalide : claims obligatoires manquants.');
      }

      return payload as AccessTokenClaims;
    },
  };
}
