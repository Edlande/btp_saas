import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalJWKSet, jwtVerify, type JSONWebKeySet } from 'jose';
import { v7 as uuidv7 } from 'uuid';
import { PROBLEM_CONTENT_TYPE } from '@neria/btp-shared';
import { buildIdentityApp } from './app.js';

describe('identity-service', () => {
  it('expose /health et /v1/.well-known/jwks.json permettant de vérifier un JWT RS256', async () => {
    const { app } = await buildIdentityApp({ otpGenerator: () => '123456' });

    const healthRes = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(healthRes.statusCode, 200);
    assert.equal(healthRes.json().service, 'identity-service');

    const jwksRes = await app.inject({ method: 'GET', url: '/v1/.well-known/jwks.json' });
    assert.equal(jwksRes.statusCode, 200);
    const jwks = jwksRes.json() as JSONWebKeySet;
    assert.equal(jwks.keys.length, 1);
    assert.equal(jwks.keys[0]?.alg, 'RS256');

    // Demande + vérification OTP
    const reqRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { target: '+2250701020304', channel: 'whatsapp' },
    });
    assert.equal(reqRes.statusCode, 202);

    const verRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { target: '+2250701020304', code: '123456', full_name: 'Kouamé Yao' },
    });
    assert.equal(verRes.statusCode, 200);
    const tokens = verRes.json();
    assert.equal(tokens.token_type, 'Bearer');
    assert.equal(tokens.expires_in_seconds, 900);

    // Vérification cryptographique via le JWKS public exposé
    const localJwks = createLocalJWKSet(jwks);
    const { payload } = await jwtVerify(tokens.access_token, localJwks, {
      algorithms: ['RS256'],
      audience: 'neria-platform',
    });
    assert.equal(payload['phone_e164'], '+2250701020304');
    assert.equal(payload['global_role'], 'owner');

    // Rotation refresh token + déconnexion
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refresh_token: tokens.refresh_token },
    });
    assert.equal(refreshRes.statusCode, 200);
    const rotated = refreshRes.json();
    assert.notEqual(rotated.refresh_token, tokens.refresh_token);

    // L'ancien refresh token ne doit plus fonctionner
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refresh_token: tokens.refresh_token },
    });
    assert.equal(reuseRes.statusCode, 401);

    // Logout révoque le nouveau refresh token
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: { authorization: `Bearer ${rotated.access_token}` },
      payload: { refresh_token: rotated.refresh_token },
    });
    assert.equal(logoutRes.statusCode, 204);

    const afterLogoutRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refresh_token: rotated.refresh_token },
    });
    assert.equal(afterLogoutRes.statusCode, 401);

    await app.close();
  });

  it('applique la limite de débit OTP de 5 demandes/heure/numéro (429 problem+json)', async () => {
    const { app } = await buildIdentityApp({ otpGenerator: () => '654321' });
    const phone = '+2250709080706';

    for (let i = 0; i < 5; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/otp/request',
        payload: { target: phone, channel: 'sms' },
      });
      assert.equal(res.statusCode, 202, `Demande #${i + 1} doit passer`);
    }

    const sixth = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { target: phone, channel: 'sms' },
    });
    assert.equal(sixth.statusCode, 429);
    assert.ok(sixth.headers['content-type']?.includes(PROBLEM_CONTENT_TYPE));
    assert.equal(sixth.json().status, 429);

    await app.close();
  });

  it('enregistre le consentement CGU Intermédiaire pur + Outbox LegalConsentAccepted + idempotence', async () => {
    const { app, repository } = await buildIdentityApp({ otpGenerator: () => '111222' });

    await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { target: '+2250501020304', channel: 'whatsapp' },
    });
    const verRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { target: '+2250501020304', code: '111222', full_name: 'Awa Koné' },
    });
    const { access_token } = verRes.json();

    // Refus si accepted !== true
    const invalidRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/consents',
      headers: {
        authorization: `Bearer ${access_token}`,
        'idempotency-key': uuidv7(),
      },
      payload: {
        document_type: 'cgu_intermediary',
        document_version: '2026.11-v1',
        accepted: false,
      },
    });
    assert.equal(invalidRes.statusCode, 422);
    assert.ok(invalidRes.headers['content-type']?.includes(PROBLEM_CONTENT_TYPE));

    // Acceptation valide avec Idempotency-Key
    const idemKey = uuidv7();
    const consentRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/consents',
      headers: {
        authorization: `Bearer ${access_token}`,
        'idempotency-key': idemKey,
        'user-agent': 'NeriaPWA/1.0',
      },
      payload: {
        document_type: 'cgu_intermediary',
        document_version: '2026.11-v1',
        accepted: true,
      },
    });
    assert.equal(consentRes.statusCode, 201);
    const consentBody = consentRes.json();
    assert.equal(consentBody.document_type, 'cgu_intermediary');
    assert.equal(consentBody.document_version, '2026.11-v1');

    // Rejeu idempotent -> même ID retourné sans dupliquer l'événement Outbox
    const replayRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/consents',
      headers: {
        authorization: `Bearer ${access_token}`,
        'idempotency-key': idemKey,
      },
      payload: {
        document_type: 'cgu_intermediary',
        document_version: '2026.11-v1',
        accepted: true,
      },
    });
    assert.equal(replayRes.statusCode, 201);
    assert.equal(replayRes.json().id, consentBody.id);

    const consentEvents = repository.outboxEvents.filter(
      (e) => e.event_type === 'LegalConsentAccepted'
    );
    assert.equal(consentEvents.length, 1);
    assert.equal(consentEvents[0]?.routing_key, 'identity.LegalConsentAccepted.v1');

    // Vérifier /v1/me et abonnement pilote gratuit RG-42
    const meRes = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${access_token}` },
    });
    assert.equal(meRes.statusCode, 200);
    assert.ok(meRes.json().consent_accepted_at);

    const subRes = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/current',
      headers: { authorization: `Bearer ${access_token}` },
    });
    assert.equal(subRes.statusCode, 200);
    assert.equal(subRes.json().plan_code, 'pilot_free');
    assert.equal(subRes.json().max_active_projects, 1);
    assert.equal(subRes.json().status, 'active');

    // Passage en mode lecture seule 30j sur impayé (RG-42)
    repository.markSubscriptionPastDue(subRes.json().organization_id);
    const subReadonlyRes = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/current',
      headers: { authorization: `Bearer ${access_token}` },
    });
    assert.equal(subReadonlyRes.json().status, 'past_due_readonly');
    assert.ok(subReadonlyRes.json().readonly_since);

    await app.close();
  });

  it('protège les routes Super-Admin et accepte les leads publics waitlist', async () => {
    const { app, repository, jwtManager } = await buildIdentityApp({ otpGenerator: () => '999888' });

    // Public waitlist sans authentification
    const waitlistRes = await app.inject({
      method: 'POST',
      url: '/v1/public/waitlist',
      payload: {
        full_name: 'Jean-Marc Kouassi',
        email: 'jm.kouassi@diaspora.fr',
        profile_type: 'diaspora_owner',
        city: 'Paris',
        message: 'Projet villa R+1 à Songon',
      },
    });
    assert.equal(waitlistRes.statusCode, 201);
    assert.equal(waitlistRes.json().source, 'landing_web');

    // Utilisateur standard (owner) -> 403 sur /v1/admin/*
    const ownerUser = repository.createUser({
      fullName: 'Client Standard',
      phoneE164: '+2250700000001',
      globalRole: 'owner',
    });
    const { token: ownerToken } = await jwtManager.signAccessToken({
      userId: ownerUser.id,
      organizationId: null,
      globalRole: 'owner',
      phoneE164: ownerUser.phone_e164,
    });

    const forbiddenRes = await app.inject({
      method: 'GET',
      url: '/v1/admin/overview',
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(forbiddenRes.statusCode, 403);
    assert.ok(forbiddenRes.headers['content-type']?.includes(PROBLEM_CONTENT_TYPE));

    // Utilisateur super_admin -> 200 sur overview, users et audit-logs
    const adminUser = repository.createUser({
      fullName: 'Fondateur Neria',
      phoneE164: '+2250700000099',
      globalRole: 'super_admin',
    });
    const { token: adminToken } = await jwtManager.signAccessToken({
      userId: adminUser.id,
      organizationId: null,
      globalRole: 'super_admin',
      phoneE164: adminUser.phone_e164,
      mfaVerified: true,
    });

    const overviewRes = await app.inject({
      method: 'GET',
      url: '/v1/admin/overview',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(overviewRes.statusCode, 200);
    assert.equal(overviewRes.json().total_users, 2);
    assert.equal(overviewRes.json().waitlist_leads_count, 1);

    const usersRes = await app.inject({
      method: 'GET',
      url: '/v1/admin/users?limit=10',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(usersRes.statusCode, 200);
    assert.equal(usersRes.json().data.length, 2);

    const auditRes = await app.inject({
      method: 'GET',
      url: '/v1/admin/audit-logs?limit=10',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(auditRes.statusCode, 200);
    assert.ok(Array.isArray(auditRes.json().data));

    await app.close();
  });

  it('inscrit un propriétaire (owner) et un prestataire (professional) via POST /v1/auth/register + CGU + OTP e-mail', async () => {
    const { app, repository } = await buildIdentityApp({
      otpGenerator: () => '482910',
      enableDevOtpPreview: true,
    });

    // 1. Refus si cgu_accepted !== true
    const noCguRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        profile_type: 'owner',
        full_name: 'Moussa Diallo',
        email: 'moussa.diallo@diaspora.fr',
        phone_e164: '+33611223344',
        country_code: 'FR',
        cgu_accepted: false,
      },
    });
    assert.equal(noCguRes.statusCode, 422);

    // 2. Inscription complète Propriétaire (owner) avec mot de passe optionnel
    const ownerRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        profile_type: 'owner',
        full_name: 'Moussa Diallo',
        email: 'moussa.diallo@diaspora.fr',
        phone_e164: '+33611223344',
        country_code: 'FR',
        password: 'MonMotDePasseSuperSur2026!',
        cgu_accepted: true,
      },
    });
    assert.equal(ownerRes.statusCode, 201);
    const ownerBody = ownerRes.json();
    assert.equal(ownerBody.user.global_role, 'owner');
    assert.equal(ownerBody.user.email, 'moussa.diallo@diaspora.fr');
    assert.equal(ownerBody.user.password_hash, undefined);
    assert.ok(ownerBody.user.consent_accepted_at);
    assert.equal(ownerBody.organization.type, 'individual');
    assert.equal(ownerBody.otp.channel, 'email');
    assert.equal(ownerBody.dev_otp_code, '482910');

    // Vérifier que le mot de passe est bien haché en scrypt en base
    const storedOwner = repository.findUserByEmail('moussa.diallo@diaspora.fr');
    assert.ok(storedOwner?.password_hash?.startsWith('scrypt$'));

    // Vérifier l'événement Outbox LegalConsentAccepted
    const consentEvents = repository.outboxEvents.filter(
      (e) =>
        e.event_type === 'LegalConsentAccepted' &&
        e.payload.payload['user_id'] === ownerBody.user.id
    );
    assert.equal(consentEvents.length, 1);

    // Doublon email -> 409 Conflict
    const dupRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        profile_type: 'owner',
        full_name: 'Doublon',
        email: 'moussa.diallo@diaspora.fr',
        cgu_accepted: true,
      },
    });
    assert.equal(dupRes.statusCode, 409);

    // 3. Profil professionnel sans company_name / specialty -> 422
    const invalidProRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        profile_type: 'professional',
        full_name: 'Nadia Bamba',
        email: 'nadia@atelier-bamba.ci',
        phone_e164: '+2250701112233',
        country_code: 'CI',
        cgu_accepted: true,
      },
    });
    assert.equal(invalidProRes.statusCode, 422);

    // 4. Inscription complète Prestataire (professional)
    const proRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        profile_type: 'professional',
        full_name: 'Nadia Bamba',
        email: 'nadia@atelier-bamba.ci',
        phone_e164: '+2250701112233',
        country_code: 'CI',
        company_name: 'Atelier Bamba Architecture',
        specialty: 'architect',
        city: 'Abidjan',
        cgu_accepted: true,
      },
    });
    assert.equal(proRes.statusCode, 201);
    const proBody = proRes.json();
    assert.equal(proBody.user.global_role, 'professional');
    assert.equal(proBody.user.company_name, 'Atelier Bamba Architecture');
    assert.equal(proBody.user.specialty, 'architect');
    assert.equal(proBody.user.city, 'Abidjan');
    assert.equal(proBody.organization.type, 'architect_firm');
    assert.equal(proBody.organization.name, 'Atelier Bamba Architecture');
    assert.equal(proBody.dev_otp_code, '482910');

    // 5. Validation de l'OTP e-mail reçu à l'inscription
    const verifyProRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: {
        email: 'nadia@atelier-bamba.ci',
        code: '482910',
      },
    });
    assert.equal(verifyProRes.statusCode, 200);
    const verifyProBody = verifyProRes.json();
    assert.equal(verifyProBody.token_type, 'Bearer');
    assert.equal(verifyProBody.user.email_verified, true);
    assert.equal(verifyProBody.user.global_role, 'professional');

    await app.close();
  });

  it('utilise OTP par e-mail par défaut et gère dev_otp_code selon le mode preview', async () => {
    const { app: devApp } = await buildIdentityApp({
      otpGenerator: () => '777888',
      enableDevOtpPreview: true,
    });

    // Demande avec champ email uniquement -> channel par défaut = 'email' + dev_otp_code exposé
    const reqDev = await devApp.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { email: 'client.test@neria.ci' },
    });
    assert.equal(reqDev.statusCode, 202);
    const reqDevBody = reqDev.json();
    assert.equal(reqDevBody.channel, 'email');
    assert.equal(reqDevBody.target, 'client.test@neria.ci');
    assert.equal(reqDevBody.dev_otp_code, '777888');

    const verDev = await devApp.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { email: 'client.test@neria.ci', code: '777888' },
    });
    assert.equal(verDev.statusCode, 200);
    assert.ok(verDev.json().access_token);
    await devApp.close();

    // En mode production (enableDevOtpPreview: false), dev_otp_code ne doit PAS être retourné
    const { app: prodApp } = await buildIdentityApp({
      otpGenerator: () => '123987',
      enableDevOtpPreview: false,
    });
    const reqProd = await prodApp.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { email: 'prod.user@neria.ci' },
    });
    assert.equal(reqProd.statusCode, 202);
    assert.equal(reqProd.json().dev_otp_code, undefined);
    await prodApp.close();
  });

  it('authentifie et inscrit via Google (POST /v1/auth/google) en émettant un vrai JWT RS256', async () => {
    const { app } = await buildIdentityApp();

    const jwksRes = await app.inject({ method: 'GET', url: '/v1/.well-known/jwks.json' });
    const localJwks = createLocalJWKSet(jwksRes.json() as JSONWebKeySet);

    // 1. Mode démo local (demo:email:Full Name) -> crée le compte + organisation + consentement CGU
    const firstGoogle = await app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      payload: {
        id_token: 'demo:aminata.toure@gmail.com:Aminata Touré',
        profile_type: 'professional',
        company_name: 'Touré BTP Construction',
        specialty: 'contractor',
        cgu_accepted: true,
      },
    });
    assert.equal(firstGoogle.statusCode, 200);
    const firstBody = firstGoogle.json();
    assert.equal(firstBody.is_new_user, true);
    assert.equal(firstBody.token_type, 'Bearer');
    assert.equal(firstBody.expires_in_seconds, 900);
    assert.equal(firstBody.user.email, 'aminata.toure@gmail.com');
    assert.equal(firstBody.user.global_role, 'professional');
    assert.ok(firstBody.user.consent_accepted_at);

    // Vérification cryptographique RS256 du JWT émis
    const { payload } = await jwtVerify(firstBody.access_token, localJwks, {
      algorithms: ['RS256'],
      audience: 'neria-platform',
    });
    assert.equal(payload['global_role'], 'professional');
    assert.ok(payload['organization_id']);

    // 2. Deuxième connexion Google avec le même email -> réutilise le compte (is_new_user: false)
    const secondGoogle = await app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      payload: {
        id_token: 'demo:aminata.toure@gmail.com:Aminata Touré',
      },
    });
    assert.equal(secondGoogle.statusCode, 200);
    assert.equal(secondGoogle.json().is_new_user, false);
    assert.equal(secondGoogle.json().user.id, firstBody.user.id);

    // 3. Jeton Google invalide -> 401
    const badGoogle = await app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      payload: { id_token: 'invalid-token-not-json' },
    });
    assert.equal(badGoogle.statusCode, 401);

    await app.close();
  });

  it('authentifie par e-mail + mot de passe (POST /v1/auth/login) avec verrouillage anti brute-force après 5 échecs', async () => {
    const { app } = await buildIdentityApp({ otpGenerator: () => '333444' });

    // Inscription préalable avec mot de passe
    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        profile_type: 'owner',
        full_name: 'Koffi Serge',
        email: 'koffi.serge@neria.ci',
        phone_e164: '+2250705556677',
        password: 'PasswordRobuste#2026',
        cgu_accepted: true,
      },
    });
    assert.equal(regRes.statusCode, 201);

    // Connexion réussie
    const okLogin = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      remoteAddress: '10.0.0.10',
      payload: {
        email: 'koffi.serge@neria.ci',
        password: 'PasswordRobuste#2026',
      },
    });
    assert.equal(okLogin.statusCode, 200);
    const loginBody = okLogin.json();
    assert.equal(loginBody.token_type, 'Bearer');
    assert.equal(loginBody.expires_in_seconds, 900);
    assert.ok(loginBody.refresh_token);
    assert.equal(loginBody.user.password_hash, undefined);

    // 4 échecs -> 401, 5e échec -> verrouillage IP 15 min (429 + retry-after)
    const attackerIp = '10.0.0.99';
    for (let i = 1; i <= 4; i++) {
      const failRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        remoteAddress: attackerIp,
        payload: {
          email: 'koffi.serge@neria.ci',
          password: 'MauvaisMotDePasse',
        },
      });
      assert.equal(failRes.statusCode, 401, `Échec #${i} doit retourner 401`);
    }

    const fifthFail = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      remoteAddress: attackerIp,
      payload: {
        email: 'koffi.serge@neria.ci',
        password: 'MauvaisMotDePasse',
      },
    });
    assert.equal(fifthFail.statusCode, 429);
    assert.ok(fifthFail.headers['content-type']?.includes(PROBLEM_CONTENT_TYPE));
    assert.equal(fifthFail.headers['retry-after'], '900');

    // Même avec le bon mot de passe, l'IP verrouillée reste bloquée en 429
    const blockedValid = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      remoteAddress: attackerIp,
      payload: {
        email: 'koffi.serge@neria.ci',
        password: 'PasswordRobuste#2026',
      },
    });
    assert.equal(blockedValid.statusCode, 429);

    await app.close();
  });
});
