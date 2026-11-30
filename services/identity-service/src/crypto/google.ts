import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface VerifiedGoogleIdentity {
  email: string;
  name?: string;
  sub: string;
  email_verified: boolean;
}

export type GoogleTokenVerifier = (idToken: string) => Promise<VerifiedGoogleIdentity>;

const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let cachedGoogleJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getGoogleJwks() {
  if (!cachedGoogleJwks) {
    cachedGoogleJwks = createRemoteJWKSet(GOOGLE_JWKS_URL);
  }
  return cachedGoogleJwks;
}

/**
 * Vérifie un Google ID Token en mode production (GOOGLE_CLIENT_ID configuré)
 * via le JWKS officiel Google (`https://www.googleapis.com/oauth2/v3/certs`).
 */
export async function verifyGoogleIdTokenReal(
  idToken: string,
  clientId: string
): Promise<VerifiedGoogleIdentity> {
  const jwks = getGoogleJwks();
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: GOOGLE_ISSUERS,
    audience: clientId,
  });

  const email = typeof payload['email'] === 'string' ? payload['email'].trim().toLowerCase() : '';
  const sub = typeof payload.sub === 'string' ? payload.sub : '';
  const name = typeof payload['name'] === 'string' ? payload['name'].trim() : undefined;
  const emailVerified = payload['email_verified'] === true;

  if (!email || !EMAIL_REGEX.test(email) || !sub) {
    throw new Error('Jeton Google ID invalide : email ou sub manquant.');
  }

  return {
    email,
    name,
    sub,
    email_verified: emailVerified,
  };
}

/**
 * Mode démo/local sécurisé utilisé uniquement si GOOGLE_CLIENT_ID n'est pas configuré.
 * Formats supportés :
 *  - `demo:<email>` ou `demo:<email>:<Nom Complet>` (ou préfixe `dev:`)
 *  - JWT non-vérifié local (header.payload.signature) dont le payload contient `{ email, name?, sub? }`
 *  - JSON encodé en base64url `{ email, name?, sub? }`
 */
export async function verifyGoogleIdTokenDev(idToken: string): Promise<VerifiedGoogleIdentity> {
  const trimmed = idToken.trim();
  if (!trimmed) {
    throw new Error('Jeton Google manquant.');
  }

  // Format 1 : demo:email@domain.com[:Full Name] ou dev:email@domain.com[:Full Name]
  if (trimmed.startsWith('demo:') || trimmed.startsWith('dev:')) {
    const rest = trimmed.slice(trimmed.indexOf(':') + 1);
    const [rawEmail, ...nameParts] = rest.split(':');
    const email = (rawEmail ?? '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      throw new Error('Adresse e-mail invalide dans le jeton Google démo.');
    }
    const name = nameParts.join(':').trim() || undefined;
    return {
      email,
      name,
      sub: `google-demo:${email}`,
      email_verified: true,
    };
  }

  // Format 2 : JWT (header.payload.sig) ou JSON base64url
  let jsonPayload: Record<string, unknown> | null = null;
  const parts = trimmed.split('.');
  const candidateB64 = parts.length === 3 ? parts[1] : trimmed;

  if (candidateB64) {
    try {
      const decoded = Buffer.from(candidateB64, 'base64url').toString('utf8');
      const parsed: unknown = JSON.parse(decoded);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        jsonPayload = parsed as Record<string, unknown>;
      }
    } catch {
      jsonPayload = null;
    }
  }

  if (!jsonPayload) {
    throw new Error('Jeton Google ID invalide ou illisible.');
  }

  const email =
    typeof jsonPayload['email'] === 'string' ? jsonPayload['email'].trim().toLowerCase() : '';
  if (!EMAIL_REGEX.test(email)) {
    throw new Error('Jeton Google ID invalide : adresse e-mail manquante.');
  }

  const name =
    typeof jsonPayload['name'] === 'string' && jsonPayload['name'].trim().length > 0
      ? jsonPayload['name'].trim()
      : undefined;
  const sub =
    typeof jsonPayload['sub'] === 'string' && jsonPayload['sub'].trim().length > 0
      ? jsonPayload['sub'].trim()
      : `google-dev:${email}`;

  return {
    email,
    name,
    sub,
    email_verified: jsonPayload['email_verified'] !== false,
  };
}

export function createGoogleTokenVerifier(googleClientId?: string): GoogleTokenVerifier {
  const resolvedClientId = (googleClientId ?? process.env['GOOGLE_CLIENT_ID'] ?? '').trim();
  if (resolvedClientId.length > 0) {
    return (idToken: string) => verifyGoogleIdTokenReal(idToken, resolvedClientId);
  }
  return verifyGoogleIdTokenDev;
}
