import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

export type GlobalRole = 'owner' | 'professional' | 'admin' | 'super_admin';

export interface AuthContext {
  userId: string;
  organizationId: string;
  globalRole: GlobalRole;
  isSuperAdmin: boolean;
  fullName?: string;
}

export type JwtVerifier = (token: string) => Promise<AuthContext>;

export function createRemoteJwtVerifier(options?: {
  jwksUrl?: string;
  issuer?: string;
  audience?: string;
}): JwtVerifier {
  const jwksUrl =
    options?.jwksUrl ??
    process.env['IDENTITY_JWKS_URL'] ??
    'http://identity-service:3001/v1/.well-known/jwks.json';
  const issuer = options?.issuer ?? process.env['JWT_ISSUER'] ?? 'https://api.neria.ci/identity';
  const audience = options?.audience ?? process.env['JWT_AUDIENCE'] ?? 'neria-platform';

  const jwks = createRemoteJWKSet(new URL(jwksUrl));

  return async (token: string): Promise<AuthContext> => {
    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      audience,
      algorithms: ['RS256'],
    });
    return claimsToAuthContext(payload);
  };
}

export function claimsToAuthContext(payload: JWTPayload): AuthContext {
  const userId = payload.sub;
  const organizationId = payload['organization_id'];
  const globalRole = (payload['global_role'] as GlobalRole | undefined) ?? 'owner';
  const fullName = typeof payload['full_name'] === 'string' ? payload['full_name'] : undefined;

  if (!userId || typeof organizationId !== 'string' || organizationId.length === 0) {
    throw new Error('Jeton JWT invalide : sub et organization_id sont requis.');
  }

  return {
    userId,
    organizationId,
    globalRole,
    isSuperAdmin: globalRole === 'super_admin',
    fullName,
  };
}
