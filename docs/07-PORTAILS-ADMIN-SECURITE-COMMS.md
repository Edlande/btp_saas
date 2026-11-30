# 07 — Architecture des 3 Portails, Sécurité Intermédiaire & Pré-Lancement (Neria / Dreamer)

> **Marque (nom provisoire)** : **Neria** *(alternative : **Dreamer**)* — Projet personnel indépendant.  
> **Positionnement** : Plateforme SaaS **d'intermédiation technologique** pour le suivi transparent de projets immobiliers et chantiers BTP (Côte d'Ivoire & Diaspora).

---

## 1. Les 3 Portails de la Plateforme

| Portail | Dossier cible | Public | Rôle principal |
| :--- | :--- | :--- | :--- |
| **1. Portail Grand Public (Vitrine & Acquisition)** | `apps/web/` (maquette : `design/mockups/landing.html`) | Tout public, Diaspora, Propriétaires, Prestataires BTP | Présenter le service, rassurer sur la transparence GPS/documents, expliquer le rôle d'intermédiaire, capter la **liste d'attente / prise de contact** et rediriger vers l'espace personnel (**Se connecter / Créer un compte**). |
| **2. Espace Personnel (App SaaS & PWA)** | `apps/pwa/` (maquette : `design/mockups/index.html`) | Propriétaires de terrain, Chefs de chantier, Entrepreneurs, Architectes, Prestataires immobiliers | Gestion des projets, jalons, journal hors connexion, preuves GPS/Geofencing, Chat temps réel, dépôt sécurisé des documents terrain/projet, budget déclaratif, rapports PDF. |
| **3. Cockpit Super-Admin (Fondateur)** | `apps/admin/` (maquette : `design/mockups/admin.html`) | **Fondateur uniquement** (accès MFA/OTP + IP/rôle `super_admin`) | Vue globale temps réel : tous les utilisateurs, tous les projets, **contrôle des dossiers documentaires d'entrée**, santé des **7 microservices & conteneurs Docker** (PostgreSQL, RabbitMQ/DLQ, Redis, MinIO, Traefik, Gotenberg), abonnements, modération et journal d'audit complet. |

---

## 2. Statut d'Intermédiaire & Cadre de Responsabilité

1. **Intermédiaire technologique pur** : Neria / Dreamer met à disposition un outil de suivi, d'horodatage, de géolocalisation et d'échange. La plateforme **ne réalise pas les travaux**, **ne garantit pas la solvabilité des parties**, **ne certifie pas la propriété foncière** et **n'assume aucune responsabilité contractuelle** dans la relation entre propriétaire et prestataire.
2. **Consentement explicite & traçable** :
   - Acceptation obligatoire des **CGU & Clause de non-engagement (intermédiaire)** à l'inscription et à la création de chaque projet.
   - Enregistrement immuable dans `legal_consents` (`user_id`, `document_version`, `accepted_at`, `ip_address`, `user_agent`).
3. **Mentions visibles** : Rappel discret mais clair sur la landing page, les rapports PDF et les fiches budgétaires (*« Données déclaratives horodatées — Neria agit exclusivement comme tiers technologique de suivi »*).

---

## 3. Sécurité Renforcée des Documents Terrain & Dossiers d'Entrée

Lorsqu'un utilisateur (propriétaire de terrain ou prestataire) soumet un dossier de contact ou crée un projet, il peut être amené à déposer des documents hautement sensibles (**ACD, Titre Foncier, Attestation villageoise, Permis de construire, Pièce d'identité CNI/Passeport, RCCM/Agrément**).

### Mesures de sécurité obligatoires
1. **Stockage isolé et chiffré** : Bucket S3/MinIO privé dédié (`btp-documents`), chiffrement serveur AES-256 (SSE-S3 / SSE-KMS), aucune URL publique permanente.
2. **Analyse antivirus systématique** : Scan automatique (ClamAV conteneurisé) avant passage du document au statut `available` ; rejet et quarantaine immédiate en cas de fichier suspect.
3. **Filigrane dynamique (Watermark)** : À chaque consultation/prévisualisation d'un document sensible (ACD, titre foncier, CNI), apposition à la volée d'un filigrane : `CONFIDENTIEL NERIA · Consulté par [Nom] · [Date UTC]` pour décourager toute réutilisation frauduleuse.
4. **Accès minimal (Zero-Trust)** :
   - URLs présignées à durée très courte (**5 minutes** pour documents fonciers/identité, 15 min pour médias chantier).
   - Contrôle strict `organization_id` + `local_project_members` + catégorie `confidential_kyc` (visible uniquement par le propriétaire du document et le Super-Admin lors de la vérification).
5. **Traçabilité totale** : Chaque consultation, téléchargement, validation ou refus par le Super-Admin est inscrit dans `document_access_audit` (auteur, IP, horodatage, `correlation_id`).
6. **Protection des données (Loi ivoirienne n°2013-450 / ARTCI)** : Collecte minimale, droit d'export et de suppression sur demande, purge automatique des pièces refusées après 30 jours.

---

## 4. Stratégie de Communication Pré-Lancement (Sans attendre la fin du SaaS)

La communication démarre **dès maintenant** en parallèle du développement technique, pilotée par le sous-agent **`growth-comms`** (`marketing/`) :
1. **Landing Page live** avec promesse claire (« Suivez votre chantier en Côte d'Ivoire à distance, preuves GPS à l'appui ») + formulaire **Liste d'attente / Accès Pilote gratuit**.
2. **Acquisition Diaspora & Propriétaires** (Facebook, LinkedIn, WhatsApp, TikTok/Reels courts) : storytelling autour de la confiance, des photos géolocalisées non falsifiables et du suivi clair en FCFA.
3. **Acquisition Professionnels (Architectes, Entrepreneurs, Promoteurs)** : argumentaire « Valorisez votre sérieux auprès de vos clients diaspora avec un espace client pro et des rapports PDF en 2 minutes ».
4. **Validation terrain (15 entretiens)** : scripts d'interview prêts à l'emploi + formulaire de pré-engagement (objectif 5 clients pilotes ou 10 lettres d'intention).
