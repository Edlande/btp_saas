# Cahier des charges – Plateforme SaaS de suivi de chantiers BTP

Préparé pour Nick, Kaspy Corporation · 28 novembre 2026 · Version 1.1 (brouillon à valider avec des utilisateurs réels)

## 1. Contexte et objectifs

### 1.1 Contexte

Le secteur du BTP pèse entre 6 et 7 % du PIB ivoirien selon la Primature, et le contrôle public des chantiers monte en puissance. En parallèle, de nombreux propriétaires, en particulier dans la diaspora, font construire sans visibilité fiable sur l’avancement ni sur l’usage de leur budget. L’État déploie déjà ses propres outils (plateforme collaborative de contrôle des constructions, guichet unique du permis de construire, plateforme d’interopérabilité de l’administration). Il n’existe pas, à notre connaissance, de SaaS léger de suivi de chantier pensé pour les professionnels ivoiriens et leurs clients. La concurrence existe toutefois (par exemple Wizodia pour la diaspora), avec un modèle plus lourd en services sur place.

Ce cahier des charges découle de l’étude d’opportunité (fichier Excel associé). Ses conclusions : commencer par les professionnels (architectes, maîtres d’œuvre, entrepreneurs, promoteurs) et leurs clients particuliers, puis ouvrir au ministère et aux collectivités dans un second temps.

### 1.2 Objectifs du produit

- Permettre à un professionnel de documenter un chantier en quelques gestes (photos datées et géolocalisées, avancement par jalon).
- Donner au propriétaire une vue claire et rassurante de son chantier, depuis son téléphone, en Côte d’Ivoire ou à l’étranger.
- Produire automatiquement un rapport d’avancement partageable.
- Préparer, pour plus tard, l’agrégation de données destinée aux institutions publiques.

### 1.3 Objectifs mesurables à 12 semaines

- 15 entretiens réalisés avant le développement.
- 3 à 5 chantiers réels suivis pendant le pilote.
- Au moins 5 clients payants ou prêts à payer, ou 10 lettres d’intention.

## 2. Périmètre

### 2.1 Inclus dans le MVP

- Gestion de comptes et de rôles.
- Création de projets et de jalons.
- Journal de chantier avec photos et vidéos, y compris hors connexion.
- Espace client avec notifications WhatsApp et SMS.
- Suivi déclaratif du budget et des paiements.
- Dépôt de documents.
- Rapports PDF automatiques.

### 2.2 Prévu dans les versions suivantes

- V2 : paiement mobile par jalon, validation indépendante par un ingénieur ou contrôleur, check-lists de conformité liées au permis, tableau de bord multi-chantiers pour promoteurs.
- V3 : tableau de bord institutionnel, interconnexion avec les systèmes de l’État, détection d’écarts par IA, marketplace de prestataires et de matériaux.

### 2.3 Hors périmètre

- Gestion comptable et paie des entreprises.
- Logiciel de métré ou de calcul de structure.
- Remplacement du guichet unique du permis de construire ou de la plateforme de contrôle de l’État.
- Séquestre ou garantie financière des paiements (à étudier en V2 avec un partenaire agréé).

## 3. Utilisateurs et rôles

- **Propriétaire (particulier ou diaspora)** : consulte l’avancement, le budget, les documents et les rapports ; reçoit des alertes ; valide ou conteste un jalon.
- **Entrepreneur ou chef de chantier** : renseigne le journal de chantier, met à jour les jalons, dépose des documents ; utilisateur principal du MVP, souvent sur un téléphone d’entrée de gamme et avec une connexion limitée.
- **Architecte ou maître d’œuvre** : crée le projet, définit les jalons, relit le journal, signe les rapports.
- **Contrôleur ou ingénieur indépendant (V2)** : réalise des visites et émet un rapport vérifié.
- **Administrateur de la plateforme** : gère les comptes, les abonnements, le support et la modération.
- **Institution publique (V3)** : accès en lecture à des indicateurs agrégés ou à des projets partagés avec son accord.

## 4. Exigences fonctionnelles

Chaque exigence porte un identifiant, une priorité (MVP, V2 ou V3) et un critère de validation.

### 4.1 Comptes et accès

- **F-01 – Inscription et connexion** (MVP). Par numéro de téléphone avec code SMS ou WhatsApp, et par e-mail. Validation : un utilisateur crée un compte et se connecte en moins de 2 minutes.
- **F-02 – Rôles et droits par projet** (MVP). Un même utilisateur peut avoir des rôles différents selon les projets. Validation : un propriétaire ne peut pas modifier un jalon, un entrepreneur ne voit pas les projets des autres.
- **F-03 – Invitation** (MVP). Le créateur du projet invite propriétaire et intervenants par lien WhatsApp ou SMS.

### 4.2 Projets et jalons

- **F-10 – Création de projet** (MVP). Nom, adresse ou localisation sur carte, type de construction, date de début prévue, budget prévisionnel, numéro de permis si disponible.
- **F-11 – Modèles de jalons** (MVP). Gabarits préremplis (villa, immeuble, rénovation) : fondations, élévation, dalle, toiture, second œuvre, finitions, réception. Personnalisables.
- **F-12 – Avancement par jalon** (MVP). Pourcentage, statut (à venir, en cours, terminé, en retard) et date réelle. Calcul automatique de l’avancement global.
- **F-13 – Validation par le propriétaire** (MVP). Le propriétaire peut valider ou contester un jalon avec un commentaire.

### 4.3 Journal de chantier

- **F-20 – Prise de photos et vidéos** (MVP). Capture depuis l’application avec date, heure et position GPS enregistrées automatiquement. Validation : les métadonnées ne sont pas modifiables par l’utilisateur.
- **F-21 – Mode hors connexion** (MVP). Les saisies sont conservées sur l’appareil et synchronisées au retour du réseau, avec compression des images. Validation : une journée de saisie hors connexion se synchronise sans perte.
- **F-22 – Notes et incidents** (MVP). Entrées de texte rapides, étiquettes (retard, intempérie, matériaux, sécurité), possibilité de joindre une photo.
- **F-23 – Fil chronologique** (MVP). Affichage des entrées par date, filtrable par type et par jalon.

### 4.4 Espace client

- **F-30 – Tableau de bord propriétaire** (MVP). Avancement global, dernières photos, prochain jalon, budget consommé.
- **F-31 – Notifications** (MVP). Alertes WhatsApp et SMS à chaque nouvelle entrée importante, jalon terminé ou retard ; fréquence réglable.
- **F-32 – Messagerie contextuelle** (V2). Échanges rattachés à un jalon ou à une photo.

### 4.5 Budget et paiements

- **F-40 – Budget par poste** (MVP). Saisie déclarative du budget prévu, des dépenses et des paiements effectués.
- **F-41 – Échéancier de paiement par jalon** (MVP). Paiements prévus liés aux jalons, avec suivi des montants versés.
- **F-42 – Paiement mobile** (V2). Orange Money, MTN MoMo, Wave, avec reçu automatique.

### 4.6 Documents et rapports

- **F-50 – Dépôt de documents** (MVP). Plans, permis, contrats, factures, avec versions et droits de lecture.
- **F-51 – Rapport mensuel PDF** (MVP). Généré automatiquement : avancement, photos choisies, budget, incidents. Partageable par lien ou par WhatsApp.
- **F-52 – Rapport vérifié** (V2). Rapport signé par un contrôleur indépendant après visite.

### 4.7 Vue multi-chantiers et institutionnelle

- **F-60 – Tableau de bord multi-chantiers** (V2). Pour un promoteur ou une entreprise : liste des chantiers, alertes, retards.
- **F-61 – Conformité et permis** (V2). Check-lists réglementaires, numéro de permis, échéances.
- **F-70 – Tableau de bord institutionnel** (V3). Carte et indicateurs agrégés sur les projets partagés.
- **F-71 – Interconnexion avec l’État** (V3). Échange de données avec les plateformes publiques, sous réserve d’accords et du cadre technique d’interopérabilité.
- **F-72 – Détection d’écarts par IA** (V3). Comparaison entre photos et avancement déclaré, avec signalement des écarts à vérifier.
- **F-73 – Marketplace** (V3). Mise en relation avec des prestataires et des fournisseurs de matériaux.

### 4.8 Administration

- **F-80 – Gestion des abonnements** (MVP). Plans, essais gratuits, facturation mensuelle, relances.
- **F-81 – Tableau de bord d’administration** (MVP). Utilisateurs, projets actifs, volume de stockage, journal d’audit.

### 4.9 Règles de gestion détaillées

Ces règles précisent le comportement attendu ; les valeurs chiffrées sont des propositions à confirmer avec les premiers utilisateurs.

**Projets et jalons**

- **RG-01.** Un projet a au moins un propriétaire et au moins un responsable de chantier (entrepreneur ou architecte). Un utilisateur peut tenir plusieurs rôles dans des projets différents.
- **RG-02.** Chaque jalon a un poids ; la somme des poids d’un projet fait 100 %. L’avancement global est la somme des (poids × avancement du jalon).
- **RG-03.** Un jalon est « à venir » tant qu’aucune entrée n’y est rattachée, « en cours » dès la première entrée, « terminé » quand le responsable le déclare, « validé » quand le propriétaire l’accepte, « contesté » s’il le refuse avec un motif.
- **RG-04.** Un jalon est « en retard » quand sa date prévue est dépassée et que son avancement est inférieur à 100 %. Le statut se recalcule chaque nuit.
- **RG-05.** Un jalon terminé est validé automatiquement si le propriétaire ne répond pas sous 7 jours, avec une relance au 3e jour. Cette validation tacite doit être confirmée avec les utilisateurs, car elle a une portée de confiance.
- **RG-06.** Un jalon contesté reste ouvert jusqu’à ce que le responsable ajoute une réponse (texte ou photos) ; le propriétaire peut ensuite valider ou contester de nouveau. Chaque échange est conservé.

**Journal de chantier**

- **RG-10.** Une entrée contient au moins un texte ou un média. Elle est rattachée à un projet et, si possible, à un jalon.
- **RG-11.** Une photo est compressée côté appareil avant l’envoi (objectif : moins de 1,5 Mo) ; une vidéo dure 60 secondes au plus au MVP.
- **RG-12.** La date, l’heure et la position sont lues par l’application au moment de la prise de vue, pas saisies. Une photo importée depuis la galerie est marquée « importée » et ne compte pas comme preuve horodatée.
- **RG-13.** Une entrée n’est jamais supprimée définitivement. Une correction crée une version ; l’historique reste visible des responsables et des architectes.
- **RG-14.** Un incident signalé « grave » envoie une alerte immédiate au propriétaire et à l’architecte, quelle que soit leur préférence de regroupement.

**Notifications**

- **RG-20.** Par défaut, un résumé quotidien est envoyé à 18 h (heure d’Abidjan). Sont toujours immédiats : jalon terminé, incident grave, rapport prêt, invitation.
- **RG-21.** Aucun message hors du créneau de 7 h à 21 h, sauf incident grave ; les messages différés partent à 7 h.
- **RG-22.** WhatsApp est le canal par défaut ; en cas d’échec ou de refus du destinataire, le SMS prend le relais, puis l’e-mail.
- **RG-23.** Chaque message est unique pour un événement et un destinataire : aucun doublon, même en cas de rejeu.

**Budget et paiements**

- **RG-30.** Chaque poste a un budget prévu ; l’écart est la somme des dépenses moins le budget prévu. Une alerte part quand la dépense dépasse 90 % du poste, puis 100 %.
- **RG-31.** Une dépense a un montant entier en francs CFA, une date, un poste et, idéalement, une pièce jointe. Elle est déclarative : la plateforme ne certifie pas le paiement avant la V2.
- **RG-32.** Un paiement par jalon est prévu dans l’échéancier ; il passe de « prévu » à « versé » sur déclaration du propriétaire, avec confirmation du responsable.

**Droits, abonnements et conservation**

- **RG-40.** Le propriétaire lit tout et valide les jalons ; le responsable de chantier écrit dans le journal et met à jour les jalons ; l’architecte supervise, relit et signe les rapports ; seul l’administrateur de la plateforme supprime un compte.
- **RG-41.** Retirer un participant révoque aussitôt son accès aux photos et documents, mais ses contributions restent attribuées à son nom.
- **RG-42.** Le premier projet est gratuit pendant la période de pilote ; ensuite, un impayé passe le compte en lecture seule pendant 30 jours, sans suppression de données.
- **RG-43.** Les données d’un projet restent disponibles tant que le compte est actif ; la durée de conservation après fermeture est à fixer avec un juriste.

**Rapports**

- **RG-50.** Un rapport couvre une période, contient avancement, photos retenues, jalons, incidents et budget, et fige un instantané des données.
- **RG-51.** Un rapport partagé n’est plus modifiable ; une correction crée une nouvelle version portant un numéro, et l’ancienne reste consultable.

## 5. Exigences non fonctionnelles

- **Mobile d’abord** : interface conçue pour smartphone, lisible en plein soleil, utilisable d’une main.
- **Faible connectivité** : fonctionnement hors connexion pour la saisie, compression des images avant envoi, reprise automatique des transferts interrompus.
- **Langue** : français ; vocabulaire simple adapté au terrain ; autres langues à étudier plus tard.
- **Performance** : chargement du tableau de bord propriétaire en moins de 3 secondes sur une connexion mobile moyenne ; objectif à confirmer par des tests réels.
- **Disponibilité** : objectif de 99 % en phase pilote, sauvegardes quotidiennes, restauration testée.
- **Sécurité** : chiffrement des échanges, mots de passe hachés, contrôle d’accès par projet, journal d’audit, sauvegardes chiffrées.
- **Intégrité des preuves** : horodatage et position des photos non modifiables, conservation de l’original.
- **Données personnelles** : consentement explicite, politique de confidentialité, droit d’accès et de suppression ; conformité à la réglementation ivoirienne de protection des données à confirmer avec un juriste, y compris les formalités auprès de l’autorité compétente.
- **Évolutivité** : séparation des données par client (multi-tenant), API documentée pour permettre plus tard des intégrations.
- **Accessibilité** : contrastes suffisants, tailles de texte réglables, parcours courts.

## 6. Architecture en microservices

Le produit est découpé en sept éléments déployables au MVP : une passerelle d’API et six services métier, chacun propriétaire de ses données. Ce choix répond à la demande de bâtir dès le départ une plateforme qui pourra grandir domaine par domaine, sans réécriture.

### 6.1 Principes et décisions d’architecture

- **Un service = un domaine métier = ses propres données.** Aucune base de données partagée entre services ; un service n’en lit jamais directement un autre. Chaque service dispose de sa base et de ses identifiants de connexion.
- **Peu de services au départ, mais des frontières nettes.** Six services métier au MVP, pas vingt. Le risque principal d’un projet de cette taille est le « monolithe distribué » : des services qui s’appellent les uns les autres en permanence et ne peuvent plus évoluer séparément.
- **Asynchrone par défaut entre services.** Les faits métier (jalon validé, photo ajoutée) circulent sous forme d’événements. Les appels synchrones sont limités aux lectures indispensables et passent toujours par la passerelle côté client.
- **Un dépôt unique (monorepo) pour l’équipe réduite.** Un dossier par service, un dossier de contrats partagés (schémas d’événements, spécifications d’API) ; chaque service garde son propre cycle de test et de déploiement.
- **Technologie homogène.** Services en Laravel (PHP) pour réutiliser la pile maîtrisée ; un service peut changer de technologie plus tard si un besoin le justifie (par exemple le traitement d’images).
- **Contrats d’abord.** Toute API et tout événement est décrit (OpenAPI, schémas d’événements) avant d’être codé ; des tests de contrat protègent les consommateurs.
- **Automatisation obligatoire.** Pas de déploiement manuel : intégration continue, conteneurs et surveillance font partie du MVP, pas d’une phase ultérieure.

**Coût à assumer.** Le découpage ajoute un surcoût par rapport à une application unique : passerelle, courtier de messages, déploiement de plusieurs conteneurs, tests d’intégration entre services. Estimation de travail : environ 35 à 45 jours en plus des 65 jours estimés pour les fonctionnalités du MVP (voir sections 10 et 11). Cette estimation reste à confirmer lors du premier sprint.

**Garde-fous contre le monolithe distribué :**

- pas plus d’un appel synchrone entre deux services pour répondre à une requête utilisateur ;
- une règle de propriété des données écrite pour chaque entité (section 7) ;
- un service qui ne peut plus se déployer sans un autre est revu lors de la revue d’architecture mensuelle.

### 6.2 Vue d’ensemble

&#91;embedded content: architecture MVP · 1 passerelle, 6 services, 1 courtier de messages\]

Le client ne parle qu’à la passerelle ; les services se préviennent entre eux par événements et ne lisent jamais la base d’un autre.

### 6.3 Catalogue des services

Chaque service est décrit par sa responsabilité, les données dont il est seul propriétaire, ses API principales (préfixe `/v1`, toutes derrière la passerelle) et ses événements. Les noms d’API sont des propositions à figer dans les spécifications OpenAPI.

**Passerelle d’API** (Kong ou Traefik, à arbitrer au premier sprint)

- Rôle : point d’entrée unique, vérification de la signature du jeton, limitation de débit par utilisateur et par adresse, routage, ajout d’un identifiant de corrélation à chaque requête.
- Ne contient aucune règle métier.

**1. Service Identité**

- Responsabilité : inscription et connexion par code à usage unique (SMS ou WhatsApp), émission et renouvellement des jetons, organisations (cabinets, entreprises, promoteurs), rôles globaux, plans d’abonnement et leur statut.
- Données propriétaires : utilisateurs, codes à usage unique, organisations, membres d’organisation, abonnements, journal des connexions.
- API : `POST /v1/auth/otp/request`, `POST /v1/auth/otp/verify`, `POST /v1/auth/refresh`, `GET /v1/me`, `POST /v1/organizations`, `POST /v1/organizations/{id}/members`, `GET /v1/subscriptions/current`.
- Publie : `UserRegistered`, `OrganizationCreated`, `SubscriptionChanged`. Consomme : rien au MVP.
- Points d’attention : clés de signature publiées par un point d’accès JWKS ; au plus 5 demandes de code par heure et par numéro.

**2. Service Projets**

- Responsabilité : projets, jalons et modèles de jalons, participants et droits par projet, invitations, budget par poste, échéancier de paiement, dépenses, calcul de l’avancement global. Le budget est un module interne au MVP ; il devient un service Finance en V2 (section 6.8).
- Données propriétaires : projets, jalons, modèles de jalons, participants, invitations, postes budgétaires, échéancier, dépenses.
- API : `POST /v1/projects`, `GET /v1/projects/{id}`, `POST /v1/projects/{id}/invitations`, `PATCH /v1/projects/{id}/milestones/{mid}`, `POST /v1/projects/{id}/milestones/{mid}/validation`, `GET` et `POST /v1/projects/{id}/budget-lines`, `POST /v1/projects/{id}/expenses`.
- Publie : `ProjectCreated`, `MemberGranted`, `MemberRevoked`, `MilestoneCompleted`, `MilestoneValidated`, `MilestoneContested`, `BudgetThresholdExceeded`. Consomme : `UserRegistered` (rattache les invitations en attente), `SubscriptionChanged` (limite du nombre de projets).
- Points d’attention : source de vérité des droits par projet ; chaque changement de participant est publié pour que les autres services en gardent une copie locale.

**3. Service Journal de chantier**

- Responsabilité : entrées de journal, incidents, fil chronologique, réception des lots envoyés après une période hors connexion.
- Données propriétaires : entrées (identifiant client unique, projet, jalon, auteur, type, texte, date de prise de vue, position, statut de synchronisation), références de médias, copie locale des participants.
- API : `POST /v1/projects/{id}/journal/entries` (idempotente grâce à l’identifiant client), `POST /v1/projects/{id}/journal/sync` (lot), `GET /v1/projects/{id}/journal?cursor=`.
- Publie : `JournalEntryAdded`, `IncidentReported`. Consomme : `MemberGranted`, `MemberRevoked`, `MediaProcessed`.
- Points d’attention : une entrée n’est jamais écrasée ; une correction crée une nouvelle version et conserve la trace de l’ancienne.

**4. Service Médias**

- Responsabilité : création de sessions de dépôt avec adresse signée, reprise des envois interrompus, vérification de l’empreinte du fichier, compression et miniatures, conservation de l’original, adresses de lecture signées et limitées dans le temps.
- Données propriétaires : médias (projet, entrée, type, empreinte, taille, date, position, statut, variantes), sessions de dépôt.
- API : `POST /v1/media/uploads`, `POST /v1/media/uploads/{id}/complete`, `GET /v1/media/{id}/url?variant=thumb`.
- Publie : `MediaUploaded`, `MediaProcessed`, `MediaRejected`. Consomme : `MemberRevoked`.
- Points d’attention : traitement d’image asynchrone ; premier candidat à une file dédiée ou à une autre technologie si le volume grossit.

**5. Service Documents et rapports**

- Responsabilité : documents versionnés (plans, permis, contrats), génération des rapports PDF, partage par lien signé.
- Données propriétaires : documents, versions, rapports, instantanés de rapport, copies locales des jalons, entrées et photos retenues.
- API : `POST` et `GET /v1/projects/{id}/documents`, `POST /v1/projects/{id}/reports`, `GET /v1/reports/{id}`, `POST /v1/reports/{id}/share`.
- Publie : `DocumentAdded`, `ReportGenerated`, `ReportShared`. Consomme : `MilestoneValidated`, `JournalEntryAdded`, `MediaProcessed`, `BudgetThresholdExceeded`, `MemberGranted`, `MemberRevoked`.
- Points d’attention : le rapport fige un instantané des données ; il reste identique même si le projet évolue ensuite. Il se construit à partir de copies locales, sans appeler les autres services.

**6. Service Notifications**

- Responsabilité : décider quoi envoyer, à qui et quand ; envoyer par WhatsApp, SMS ou e-mail ; respecter préférences, heures calmes et quotas ; journaliser chaque envoi.
- Données propriétaires : préférences, gabarits de messages, messages en attente, journal d’envoi, quotas par canal.
- API : `GET` et `PUT /v1/me/notification-preferences`, `GET /v1/notifications`, points d’accueil de rappels d’état des fournisseurs (`/v1/webhooks/whatsapp`, `/v1/webhooks/sms`).
- Publie : `NotificationSent`, `NotificationFailed`. Consomme : `MilestoneCompleted`, `MilestoneValidated`, `IncidentReported`, `ReportGenerated`, `BudgetThresholdExceeded`, `UserRegistered`.
- Points d’attention : bascule vers le SMS si WhatsApp échoue ; regroupement en résumé quotidien par défaut (règles en section 4.9).

### 6.4 Communication, événements et cohérence des données

Les services échangent des événements immuables par le courtier de messages ; la cohérence entre services est « à terme » : quelques secondes d’écart sont acceptables, une perte d’événement ne l’est pas.

- **Enveloppe commune.** Chaque événement porte un identifiant unique, un type, un numéro de version, une date UTC, le service émetteur, l’identifiant de corrélation de la requête d’origine, l’identifiant de l’organisation et sa charge utile. Les schémas vivent dans le dossier de contrats ; une évolution ajoute des champs, une rupture crée une nouvelle version du type.
- **Boîte d’envoi transactionnelle (outbox).** Le service écrit l’événement dans sa propre base dans la même transaction que le changement métier ; un processus séparé le publie ensuite. Aucun événement perdu, aucun événement pour un changement annulé.
- **Traitement idempotent.** La livraison est « au moins une fois » : chaque consommateur note les identifiants déjà traités et ignore les doublons.
- **Ordre.** Garanti seulement au sein d’un projet (clé de routage = identifiant du projet), pas entre projets.
- **Échecs.** Trois nouvelles tentatives avec attente croissante, puis la file des échecs avec une alerte ; un outil d’administration permet de rejouer les messages après correction.
- **Copies locales.** Les services qui ont besoin de données d’un autre (participants, résumé des jalons) les reconstruisent depuis les événements, au lieu de l’interroger. Objectif à mesurer : un accès révoqué est effectif partout en moins de 10 secondes.
- **Pas de transaction entre services.** Un processus qui touche plusieurs services est une suite d’étapes avec compensation. Exemple : la création d’un projet avec invitation enregistre d’abord le projet, puis l’événement déclenche l’invitation ; si l’envoi échoue, il est repris et le statut « invitation en attente » reste visible.
- **Appels synchrones entre services.** Réservés aux lectures sans copie locale : délai maximal de 2 secondes, disjoncteur et valeur de repli.

**Événements du MVP**

| Événement | Publié par | Consommé par | Effet |
| --- | --- | --- | --- |
| `UserRegistered` | Identité | Projets, Notifications | Rattache les invitations en attente, message de bienvenue |
| `MemberGranted`, `MemberRevoked` | Projets | Journal, Médias, Documents | Met à jour les droits locaux |
| `MilestoneCompleted` | Projets | Notifications | Alerte le propriétaire |
| `MilestoneValidated` | Projets | Notifications, Documents | Notification ; retenu dans le rapport |
| `IncidentReported` | Journal | Notifications | Alerte immédiate |
| `JournalEntryAdded` | Journal | Documents | Alimente le rapport |
| `MediaProcessed` | Médias | Journal, Documents | Entrée complète, photo disponible |
| `BudgetThresholdExceeded` | Projets | Notifications, Documents | Alerte budget |
| `ReportGenerated` | Documents | Notifications | Envoie le lien du rapport |

### 6.5 Conventions d’API et contrats

Toutes les API suivent les mêmes règles, pour que l’équipe et les outils d’IA produisent du code homogène d’un service à l’autre.

- **Format.** REST en JSON, préfixe de version `/v1`, noms de ressources au pluriel et en anglais, champs en `snake_case`.
- **Identifiants.** UUID (version 7, triables par date) générés par le service, ou par le client pour les créations hors connexion.
- **Dates et montants.** Dates en ISO 8601 UTC ; affichage en heure d’Abidjan côté client. Montants en francs CFA, entiers, sans décimales.
- **Pagination.** Par curseur (`?cursor=…&limit=50`), jamais par numéro de page, car les listes changent pendant la consultation.
- **Erreurs.** Format normalisé `application/problem+json` : type, titre, statut, détail, identifiant de corrélation, liste des champs invalides. Messages destinés à l’utilisateur en français.
- **Idempotence.** Toute création accepte l’en-tête `Idempotency-Key` ; une même clé renvoie le même résultat pendant 24 heures.
- **Concurrence.** Les modifications utilisent `If-Match` avec un numéro de version ; un conflit renvoie 409 avec l’état actuel.
- **Compatibilité.** On peut ajouter des champs sans changer de version ; supprimer ou changer le sens d’un champ impose `/v2` et une période de cohabitation d’au moins 90 jours.
- **Documentation.** Une spécification OpenAPI par service, versionnée dans le dépôt, vérifiée par des tests de contrat à chaque modification.

**Synchronisation hors connexion**

1. L’application génère localement l’identifiant de chaque entrée, photo et vidéo, et les range dans une file sur l’appareil.
2. Au retour du réseau, elle envoie les entrées par lots (`/journal/sync`) ; chaque entrée est traitée une seule fois grâce à son identifiant client.
3. Pour chaque média, elle demande une session de dépôt, envoie le fichier par morceaux reprenables, puis confirme la fin de l’envoi.
4. Le service Journal rattache le média à l’entrée dès réception de l’événement de fin de traitement ; l’entrée passe de « en attente » à « complète ».
5. En cas de conflit sur un jalon modifié par deux personnes, la version la plus récente de chaque champ est conservée et l’autre modification est signalée à son auteur ; les entrées de journal ne se mélangent jamais, car elles s’ajoutent sans écraser.

### 6.6 Sécurité, identité et cloisonnement des clients

La sécurité repose sur trois couches : l’identité vérifiée à la passerelle, les droits résolus par projet dans chaque service, et le cloisonnement des données par organisation.

- **Jetons.** Jeton d’accès signé (RS256) valable 15 minutes, jeton de renouvellement valable 30 jours et révocable. La passerelle vérifie la signature grâce aux clés publiques du service Identité ; les services re-vérifient les informations utiles (utilisateur, organisation, rôle global).
- **Droits.** Le rôle global (propriétaire, professionnel, administrateur) ne suffit jamais : chaque service vérifie l’appartenance de l’utilisateur au projet dans sa copie locale des participants, puis le droit demandé (lecture, écriture, validation).
- **Cloisonnement.** Chaque ligne porte l’identifiant de l’organisation ; toute requête filtre dessus automatiquement (filtre global du framework) et des tests vérifient qu’un utilisateur ne voit jamais les données d’une autre organisation.
- **Communication entre services.** Chiffrée, avec authentification mutuelle des services ; les secrets sont stockés dans un coffre de secrets, jamais dans le dépôt.
- **Médias.** Aucun fichier public : dépôt et lecture par adresses signées de courte durée (15 minutes), contrôle du type réel du fichier, analyse antivirus des documents déposés.
- **Preuves.** L’horodatage et la position d’une photo sont fixés à l’envoi et ne sont pas modifiables ; l’empreinte du fichier est conservée pour détecter une altération.
- **Journal d’audit.** Connexions, changements de droits, validations, partages et suppressions sont journalisés avec l’auteur, la date et l’identifiant de corrélation.
- **Protection contre les abus.** Limitation de débit à la passerelle, blocage temporaire après des codes erronés répétés, taille maximale des fichiers.
- **Données personnelles.** Collecte minimale (nom, téléphone, e-mail), consentement explicite, export et suppression sur demande, durée de conservation fixée avec un juriste ; localisation de l’hébergement à arbitrer selon la réglementation ivoirienne et les exigences des futurs clients institutionnels.
- **Sauvegardes.** Sauvegarde quotidienne de chaque base et du stockage d’objets, chiffrée, avec un test de restauration chaque trimestre.

### 6.7 Déploiement, observabilité et tests

Tout service se déploie seul, automatiquement et sans arrêt visible ; sans cette discipline, le découpage en services coûte plus qu’il ne rapporte.

**Déploiement**

- **Environnements.** Local (Docker Compose), préproduction, production, avec les mêmes images de conteneurs.
- **Exécution.** MVP et pilote : Docker Compose derrière la passerelle sur un ou deux serveurs cloud. Passage à un orchestrateur léger (par exemple k3s) quand au moins l’un de ces seuils est atteint : plus de dix conteneurs métier, besoin de montée en charge automatique, ou exigence de disponibilité supérieure à 99,5 %.
- **Données.** PostgreSQL : une instance avec une base et des identifiants distincts par service au MVP ; une instance séparée pour les services volumineux ou sensibles ensuite. Redis pour le cache et la limitation de débit. Stockage objet compatible S3 pour médias et documents.
- **Intégration et livraison continues.** À chaque proposition de modification : contrôle de style, tests unitaires, tests de contrat, construction de l’image. À la fusion : déploiement automatique en préproduction. Production : déclenchement manuel avec validation. Seuls les services modifiés sont redéployés.
- **Migrations de base.** Toujours compatibles avec la version précédente du code (ajouter, migrer, puis supprimer), pour pouvoir revenir en arrière.
- **Configuration.** Variables d’environnement et coffre de secrets ; un fichier d’exemple documente chaque variable.

**Observabilité**

- **Journaux.** Format JSON, centralisés, chacun portant l’identifiant de corrélation créé à la passerelle ; aucun mot de passe, jeton ni numéro complet dans les journaux.
- **Métriques.** Latence, taux d’erreur, taille des files de messages, durée de traitement des médias, taux de réussite des envois WhatsApp et SMS.
- **Traces.** Suivi d’une requête de la passerelle jusqu’aux services (OpenTelemetry).
- **Erreurs applicatives.** Remontée automatique vers un outil de suivi des erreurs.
- **Alertes.** File des échecs non vide, taux d’erreur supérieur à 2 % pendant 5 minutes, espace disque faible, sauvegarde échouée, certificat proche de l’expiration.
- **Objectifs de service (à valider au pilote).** Disponibilité de 99 % en pilote ; 95 % des lectures du tableau de bord en moins de 800 ms.

**Stratégie de tests**

- **Unitaires** dans chaque service, sur les règles de gestion de la section 4.9.
- **Contrat** : chaque consommateur vérifie les API et événements dont il dépend ; un échec bloque la fusion.
- **Intégration** avec une vraie base et un vrai courtier lancés dans des conteneurs de test.
- **Bout en bout** sur les parcours critiques : création d’un projet et invitation, saisie hors connexion puis synchronisation, validation d’un jalon et notification, génération d’un rapport.
- **Charge** avant le pilote, avec un outil comme k6, pour confirmer les objectifs de performance.
- **Définition de « terminé ».** Code relu, tests verts, spécification d’API à jour, métriques et alertes ajoutées, documentation mise à jour.

### 6.8 Phasage de l’architecture

L’architecture grandit par ajout de services à chaque version, sans remise à plat des précédents.

| Version | Services déployés | Ce qui change |
| --- | --- | --- |
| MVP | Passerelle, Identité, Projets, Journal, Médias, Documents et rapports, Notifications | Budget et échéancier restent un module de Projets ; les abonnements sont gérés dans Identité avec facturation manuelle |
| V2 | + Finance, Paiements, Facturation, Inspection | Finance sort de Projets ; Paiements (Orange Money, MTN MoMo, Wave) ; Facturation (factures et relances) ; Inspection (visites de contrôleurs, rapports vérifiés) |
| V3 | + Analytique, Intégration institutionnelle, IA | Analytique : données agrégées en lecture seule pour les tableaux de bord institutionnels ; Intégration : connecteurs vers les plateformes publiques ; IA : détection d’écarts entre photos et avancement |

**Quand scinder un module en service.** La scission se décide sur preuve, pas par principe. Elle est justifiée si au moins deux de ces critères sont réunis :

- deux personnes se gênent régulièrement dans les déploiements du même module ;
- le module a un profil de charge très différent (traitement d’images, génération de PDF) ;
- il demande une sécurité ou une conformité distincte (paiements, données institutionnelles) ;
- son rythme de livraison est nettement plus rapide ou plus lent que le reste ;
- il doit être ouvert séparément à des partenaires par une API.

À l’inverse, deux parties qui échangent plus de données qu’elles n’en gardent restent dans le même service.

## 7. Modèle de données (entités principales)

Chaque entité appartient à un seul service, qui en est la source de vérité ; les autres n’en gardent qu’une copie locale, alimentée par les événements.

| Service | Entités propriétaires | Copies locales reçues |
| --- | --- | --- |
| Identité | Utilisateur, code à usage unique, organisation, membre d’organisation, abonnement, journal des connexions | Aucune |
| Projets | Projet, jalon, modèle de jalons, participant, invitation, poste budgétaire, échéancier, dépense | Nom et téléphone des utilisateurs, limites d’abonnement |
| Journal | Entrée de journal, version d’entrée, incident, référence de média | Participants du projet |
| Médias | Média, variante (miniature), session de dépôt | Participants du projet |
| Documents et rapports | Document, version, rapport, instantané de rapport | Participants, résumé des jalons, entrées et photos retenues |
| Notifications | Préférence, gabarit, message, journal d’envoi, quota | Coordonnées des destinataires, participants |

**Conventions communes**

- Chaque table porte l’identifiant de l’organisation, une date de création et une date de modification ; les identifiants sont des UUID.
- Suppression logique par défaut ; suppression réelle uniquement pour les données personnelles supprimées sur demande.
- Les clés étrangères n’existent qu’à l’intérieur d’un service ; entre services, on stocke l’identifiant de l’autre entité sans contrainte de base de données.
- Les positions géographiques sont stockées en latitude et longitude avec leur précision.

## 8. Parcours clés

1. **Lancement d’un projet** : l’architecte crée le projet à partir d’un modèle, ajuste les jalons et invite le propriétaire et l’entrepreneur par WhatsApp.
2. **Journée de chantier** : le chef de chantier ouvre l’application, prend des photos, note un incident, la synchronisation se fait quand le réseau revient.
3. **Suivi à distance** : le propriétaire reçoit une alerte, consulte les photos et l’avancement, valide ou conteste un jalon.
4. **Fin de mois** : le rapport PDF est généré, relu par l’architecte puis partagé avec le propriétaire.
5. **Paiement par jalon (V2)** : le jalon est validé, le paiement mobile est déclenché, un reçu est enregistré.

## 9. Modèle économique (hypothèses à valider)

Les montants ci-dessous sont des hypothèses de travail reprises du modèle Excel, pas des prix confirmés par le marché.

- **Particuliers et diaspora** : forfait d’environ 15 000 FCFA par mois et par projet, sur environ 10 mois, avec option de suivi vérifié par un ingénieur.
- **Entreprises, promoteurs, architectes** : abonnement d’environ 40 000 FCFA par mois, selon le nombre de chantiers inclus.
- **Institutions (B2G)** : contrat annuel de licence et maintenance, à négocier ; aucun revenu public n’est compté avant l’année 2 dans le plan prudent.
- **Essai** : un premier chantier gratuit pendant le pilote, puis passage à l’abonnement.

## 10. Planning prévisionnel

- **Semaines 1 à 2** : 15 entretiens (5 architectes ou maîtres d’œuvre, 5 entrepreneurs ou promoteurs, 5 particuliers dont 3 de la diaspora) et page de présentation avec formulaire d’intérêt.
- **Semaines 3 à 4** : maquette cliquable de l’espace client et du journal de chantier ; recherche de 3 pré-ventes ou lettres d’intention.
- **Semaines 5 à 8** : développement du MVP (environ 65 jours de fonctionnalités et 35 à 45 jours de plateforme microservices, estimations à confirmer au premier sprint).
- **Semaines 9 à 10** : pilote sur 3 à 5 chantiers réels.
- **Semaines 11 à 12** : première facturation et bilan, décision d’aller plus loin, de pivoter ou d’arrêter.
- **Ensuite** : V2 (environ 42 jours estimés), puis V3 (environ 90 jours estimés) selon les résultats.

Les durées dépendent de la taille de l’équipe : environ 100 à 110 jours de travail pour le MVP représentent 5 à 6 semaines pour 4 personnes à plein temps, mais environ 10 semaines pour 2 personnes. Avec deux personnes, le développement s’étend donc des semaines 5 à 14 et le pilote glisse aux semaines 15 et 16. Ajuster le calendrier selon les ressources réelles.

## 11. Budget indicatif

- Développement des fonctionnalités du MVP : environ 65 jours, soit environ 1,3 million de FCFA au coût journalier de 20 000 FCFA retenu en hypothèse.
- Plateforme microservices (passerelle, déploiement automatique, courtier de messages, observabilité, contrats, tests d’intégration) : environ 35 à 45 jours, soit environ 0,7 à 0,9 million de FCFA.
- Total développement du MVP : environ 100 à 110 jours, soit environ 2,0 à 2,2 millions de FCFA.
- Budget MVP global : le fichier Excel retient 6 millions de FCFA dans le scénario réaliste, avec une marge pour design, tests, volet juridique, lancement et imprévus ; avec le surcoût des microservices, ce budget est à relever à environ 7 millions de FCFA. Le fichier Excel n’est pas encore mis à jour.
- Charges récurrentes : hébergement de plusieurs conteneurs, courtier de messages, observabilité, API WhatsApp et SMS, stockage ; estimées à environ 3 à 4 millions de FCFA la première année, contre 2 millions pour une application unique.

Voir le fichier Excel pour le détail et les trois scénarios.

## 12. Indicateurs de succès

- Nombre de chantiers actifs et d’entrées de journal par semaine.
- Part des chantiers avec au moins une mise à jour par semaine.
- Taux d’ouverture des notifications côté propriétaire.
- Nombre de rapports générés et partagés.
- Clients payants, taux de conversion de l’essai et taux de résiliation mensuel.
- Satisfaction (note sur 10) des propriétaires et des professionnels.

## 13. Risques principaux

- **Adoption terrain** : prévoir une application très simple, des photos en deux gestes, une valeur immédiate (rapport prêt à envoyer).
- **Fiabilité des données** : horodatage, position, conservation de l’original, validation indépendante en option.
- **Dépendance à l’État** : ne pas fonder le modèle économique sur le public au début.
- **Chevauchement avec les outils publics** : se positionner en complément et préparer l’interconnexion.
- **Connectivité** : mode hors connexion et compression dès le MVP.
- **Équipe réduite** : documenter le code, limiter le périmètre, recruter un second profil tôt.

## 14. Critères d’acceptation du MVP

- Un professionnel crée un projet à partir d’un modèle et invite un propriétaire en moins de 10 minutes.
- Une journée de saisie hors connexion se synchronise sans perte de données.
- Chaque photo conserve date, heure et position non modifiables.
- Le propriétaire reçoit une notification WhatsApp ou SMS à chaque jalon terminé.
- Un rapport PDF mensuel est généré et partagé en moins de 2 minutes.
- Les droits d’accès par rôle sont vérifiés par des tests : aucun accès aux projets des autres.
- Le pilote se déroule sur au moins 3 chantiers réels sans incident bloquant.

## 15. Points à valider avant de figer le cahier des charges

- Les prix réellement acceptés par les propriétaires et par les professionnels.
- Le choix entre PWA et application native selon les téléphones utilisés sur les chantiers.
- Les conditions d’usage de l’API WhatsApp Business et des passerelles SMS locales, et leurs coûts.
- Les obligations légales de protection des données et d’hébergement pour les projets liés à des institutions.
- L’intérêt réel du ministère ou d’une commune pour un pilote sur des édifices publics.
- Le nom du produit, sa marque et son nom de domaine.

* Le choix de la passerelle (Kong ou Traefik) et du courtier de messages (RabbitMQ proposé), après un essai de deux jours.
* La validation tacite d’un jalon au bout de 7 jours (RG-05) : acceptée ou non par les propriétaires et les professionnels.
* Le surcoût réel de la plateforme microservices, à mesurer pendant le premier sprint, et la taille de l’équipe disponible.

## Annexe – Glossaire

- **BTP** : bâtiment et travaux publics.
- **GUPC** : guichet unique du permis de construire.
- **PCCC** : plateforme collaborative de contrôle des constructions.
- **MVP** : version minimale du produit, suffisante pour être testée par de vrais utilisateurs.
- **PWA** : application web installable sur le téléphone et utilisable hors connexion.
- **B2G** : vente aux institutions publiques.
