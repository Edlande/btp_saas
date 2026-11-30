# Parcours Utilisateurs (UX Flows) — Neria

> **Références** : Cahier des charges v1.1 (Sections 3, 4, 8), `docs/04-CHAT-ET-GEOLOCALISATION.md`.  
> **Objectif** : Parcours courts, zéro friction terrain, confiance maximale à distance.

---

## 1. Parcours d'Entrée — Connexion OTP (< 2 minutes, F-01 & F-02)

```
[Écran d'accueil / Lien d'invitation WhatsApp]
        │
        ▼ (1) Choix du canal : WhatsApp (défaut) ou SMS
        │     Saisie numéro (+225 07 XX XX XX XX ou +33 6 XX XX XX XX)
        ▼ (2) Réception code OTP 6 chiffres (auto-remplissage SMS WebOTP)
        ▼ (3) Sélecteur de chantier & Rôle actif (F-02)
              ├── Villa Cocody Riviera 4 — [Propriétaire (Diaspora)]
              ├── Immeuble R+3 Marcory — [Architecte]
              └── Duplex Bingerville — [Chef de chantier]
        │
        ▼ Redirection automatique vers l'écran principal du rôle :
          • Propriétaire / Architecte → Tableau de bord (Écran 2)
          • Chef de chantier → Mode Terrain (Écran 3)
```

**Critères UX** :
- Indicatif `+225` (Côte d'Ivoire) et `+33` (France / Diaspora) accessibles en 1 tap.
- Limite RG sécurité : maximum 5 demandes OTP / heure affichée clairement en cas de blocage.
- Zéro mot de passe à retenir.

---

## 2. Parcours Terrain — Chef de Chantier en 2 Gestes (F-20, F-21, F-22, RG-12)

**Contexte** : Koffi Kouamé (Chef de chantier), 13h30 à Cocody Riviera, soleil fort, mains poussiéreuses, réseau 3G instable.

### A. Capture Photo Certifiée GPS (2 gestes)
1. **Geste 1** : Tap sur le bouton géant orange **« Prendre une photo GPS »** (56px, zone du pouce).
   - L'appareil photo s'ouvre immédiatement.
   - En arrière-plan, `navigator.geolocation.getCurrentPosition({ enableHighAccuracy: true })` verrouille `lat`, `lng`, `accuracy_m` et `captured_at`.
   - Aucun champ GPS/date n'est éditable (RG-12).
2. **Geste 2** : Choix rapide du jalon (pré-sélectionné sur le jalon *En cours*, ex. *Jalon #3 — Dalle R+1*) + note vocale/texte optionnelle + Tap **« Enregistrer »**.
   - **Si en ligne** : compression locale (< 1,5 Mo, RG-11) → upload S3 + SHA-256 → affichage instantané du badge `✓ Vérifiée sur chantier (±8m)`.
   - **Si hors connexion (F-21)** : enregistrement dans **IndexedDB** avec `client_entry_id` (UUID v7), incrémentation du compteur dans le bandeau orange/gris `Mode hors connexion — X éléments en attente`. Au retour du réseau, synchronisation par lot (`POST /v1/projects/{id}/journal/sync`) sans aucune perte.

### B. Déclaration d'Incident Grave (RG-14)
1. Tap sur **« Signaler un incident »** (bouton secondaire rouge/alerte sur l'écran Terrain).
2. Sélection rapide de l'étiquette (`Sécurité`, `Matériaux`, `Retard`, `Intempérie`) + sévérité (`Mineur`, `Important`, `Grave / Critique`).
3. Si **Grave** : affichage explicite *« Alerte immédiate envoyée au propriétaire et à l'architecte (même hors heures calmes) + ouverture d'un fil de discussion dédié »*.

---

## 3. Parcours Propriétaire / Diaspora — Confiance & Décision (F-13, F-30, F-40, F-51)

**Contexte** : Jean-Marc Konan (Propriétaire résidant à Paris), consulte le chantier de sa villa à Cocody Riviera depuis son iPhone ou son ordinateur.

1. **Vue d'ensemble (< 3 s)** :
   - **Jauge pondérée globale (RG-02)** : `64 %` avec répartition visuelle par jalon.
   - **Budget FCFA (RG-30 / RG-31)** : `48 500 000 / 65 000 000 FCFA` + alerte visuelle sur le poste *Gros œuvre (92 % — Seuil 90 % dépassé)*.
   - **Dernières photos certifiées** : vignettes avec badge GPS coloré (`Vérifiée sur chantier`, `Hors périmètre`, `Importée galerie`).
2. **Validation ou Contestation d'un jalon (F-13 / RG-05 / RG-06)** :
   - Carte mise en avant pour tout jalon en statut `Terminé (en attente de validation — 4 jours restants avant validation tacite RG-05)`.
   - **Valider (1 clic)** → statut passe à `Validé`, carte système publiée dans `#general`, notification envoyée à l'entrepreneur.
   - **Contester** → ouverture d'une modale exigeant un **motif obligatoire (RG-06)** → statut passe à `Contesté` + **ouverture automatique d'un fil contextuel** (`milestone_thread`) dans le Chat.
3. **Rapport Mensuel PDF (F-51 / RG-50)** :
   - Bouton **« Générer / Partager le rapport PDF »** → aperçu de l'instantané figé (avancement, photos sélectionnées, budget, incidents) + partage 1 clic sur WhatsApp.

---

## 4. Parcours Géolocalisation & Geofencing (Écran 4)

1. **Fiche Carte Chantier** :
   - Affiche la position du chantier (*Villa Riviera 4 — Cocody*) et son **cercle de geofence (200 m)**.
   - Chaque photo/incident du journal apparaît comme un marqueur coloré selon `geo_status`.
   - Clic sur un marqueur rouge (`Hors périmètre — 2,4 km`) → ouvre la fiche détaillée (distance Haversine, horodatage, auteur) + bouton direct **« Demander une explication dans le chat »** (ouvre `media_thread`).
2. **Vue Multi-Chantiers (Architecte / Promoteur)** :
   - Bascule en 1 tap vers la carte d'Abidjan affichant tous les chantiers de l'organisation avec code couleur d'état (`Vert` = à jour, `Orange` = en retard, `Rouge` = incident grave).

---

## 5. Parcours Zone d'Échange Chat Temps Réel (Écran 5)

1. **Navigation par contexte** :
   - Canal `#general` (chronologie unifiée + cartes système automatiques).
   - Fils contextuels dédiés : `Jalon #3 Dalle (Contesté)`, `Incident #04 Fissure`, `Photo #14`.
2. **Saisie terrain & mentions `@`** :
   - Tap sur `@` propose `@proprietaire`, `@architecte`, `@chef`.
   - Bouton épingle GPS : partage instantané de la position vérifiée (*« Je suis sur le chantier — 5.3599, -4.0082 »*).
   - **Escalade WhatsApp/SMS** : si un destinataire mentionné est hors ligne depuis > 5 min, un indicateur discret confirme *« Relais WhatsApp/SMS activé (heures calmes 7h–21h Abidjan) »*.
   - **Hors connexion** : les messages envoyés hors ligne s'affichent immédiatement avec l'icône `⏱ En attente d'envoi` et se synchronisent au retour du réseau.

---

## 6. Parcours Architecte / Maître d'Œuvre

- Bascule rapide entre ses chantiers depuis le sélecteur d'en-tête ou la **Vue Multi-Chantiers**.
- Relit le journal, tranche les contestations dans les fils de jalons (`milestone_thread`), et signe/partage le rapport mensuel PDF (RG-40, RG-51).
