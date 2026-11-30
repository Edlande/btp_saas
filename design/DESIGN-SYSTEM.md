# Design System — Neria (V2 · Édition Minimaliste Architecturale)

> **Version** : 2.1.0 — Refonte Ultra-Épurée 3 Portails (Inspiration Pinterest : *Chapter 24 SaaS*, *Donezo*, *Linear*, *Carto Positron*)  
> **Marque** : **Neria** *(nom alternatif : Dreamer — Projet personnel indépendant)*  
> **Standards de référence** : W3C WCAG 2.2 (AA/AAA), Material Design 3 (48 dp), Apple HIG (Thumb Zone), Tailwind CSS v4 (`@theme`).

---

## 1. Philosophie Visuelle — L'Épure au Service de la Confiance

La V2 adopte une esthétique **architecturale, calme et ultra-lisible**, pensée aussi bien pour le propriétaire de la diaspora qui pilote son budget en FCFA depuis un écran 14" que pour le chef de chantier sous le soleil d'Abidjan :

1. **35 à 40 % d'espace blanc (air visuel)** : chaque carte respire (`padding: 20px–24px`, `gap: 16px–20px`). Zéro bloc sombre massif, zéro surcharge décorative.
2. **Design Border-First** : les surfaces `#FFFFFF` reposent sur un canvas `#F7F8FA` ultra-doux, délimitées par des filets fins `1px solid #EAECF0` et une ombre presque imperceptible (`0 1px 2px rgba(15, 23, 42, 0.03)`).
3. **Monochrome Encre + 1 Seul Accent** : l'interface parle par la **typographie** (taille, graisse, alignement) plutôt que par une multiplication de couleurs. L'encre anthracite `#18181B` porte les actions principales ; un unique accent **Ambre / Terracotta `#D97706`** signale la barre active, la progression ou le bouton photo terrain.
4. **Mode Plein Soleil natif (WCAG 2.2 AAA)** : bascule discrète `data-theme="sunlight"` qui passe le canvas en blanc pur `#FFFFFF`, les textes en noir `#000000` et les bordures en `#18181B` (`1.5px`) sans casser l'épure.

---

## 2. Palette de Couleurs (Normal & Plein Soleil)

### 2.1 Surfaces, Encre & Accent Unique

| Rôle | Token CSS (`@theme`) | Hex (Normal) | Hex (Plein Soleil) | Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Canvas Principal** | `--color-surface-canvas` | `#F7F8FA` | `#FFFFFF` | Arrière-plan général de l'application |
| **Surface Carte / Sidebar** | `--color-surface-card` | `#FFFFFF` | `#FFFFFF` | Cartes, barre latérale claire `220px`, modales |
| **Surface Subtile** | `--color-surface-subtle` | `#F9FAFB` | `#F3F4F6` | Cartes système chat, en-têtes discrets |
| **Bordure Signature** | `--color-border-default` | `#EAECF0` | `#18181B` | Filets `1px` (`1.5px` en Plein Soleil) |
| **Primaire (Encre Anthracite)** | `--color-brand-primary` | `#18181B` | `#000000` | Boutons primaires, états actifs forts |
| **Primaire Hover** | `--color-brand-primary-hover` | `#27272A` | `#18181B` | Survol des boutons primaires |
| **Pilule Active Sidebar** | `--color-brand-primary-soft` | `#F3F4F6` | `#E5E7EB` | Item actif de navigation + texte `#111827` |
| **Accent Unique (Ambre sobre)** | `--color-brand-accent` | `#D97706` | `#92400E` | Barre active graphique, progression, CTA photo terrain |
| **Texte Principal** | `--color-text-primary` | `#111827` | `#000000` | Titres, KPIs, corps principal |
| **Texte Secondaire** | `--color-text-secondary` | `#6B7280` | `#1F2937` | Labels `12px`, descriptions |
| **Texte Tertiaire** | `--color-text-tertiary` | `#9CA3AF` | `#374151` | Horodatages, placeholders |

### 2.2 Badges Pilules Discrets (GPS, Jalons & Budget)

Tous les badges suivent une grammaire uniforme : **fond teinté à ~10% d'opacité + micro-point `6px` + texte sobre**, sans bordure épaisse.

| Statut Métier | Valeur API | Fond | Texte | Point `6px` | Libellé UI |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Vérifiée sur chantier** / Validé | `verified_on_site` / `validated` | `#ECFDF5` | `#047857` | `#10B981` | `Vérifiée · ±8 m` |
| **Hors périmètre** / Contesté / Critique | `outside_geofence` / `contested` | `#FEF2F2` | `#B91C1C` | `#EF4444` | `Hors périmètre` |
| **GPS indisponible** / Budget ≥ 90% | `no_gps` / `budget_warning` | `#FFFBEB` | `#B45309` | `#D97706` | `Seuil 92 %` |
| **Importée galerie** / À venir / Neutre | `gallery_import` / `upcoming` | `#F3F4F6` | `#4B5563` | `#9CA3AF` | `Galerie` |

---

## 3. Typographie & Hiérarchie

- **Titres & Chiffres KPI (`--font-display`)** : `'Plus Jakarta Sans', 'Inter', system-ui, sans-serif`
- **Interface & Corps (`--font-sans`)** : `'Inter', system-ui, sans-serif`
- **Données Techniques (`--font-mono`)** : `'JetBrains Mono', ui-monospace, monospace` (WGS84, SHA-256, OTP)

### Règles Typographiques Strictes
1. **`font-variant-numeric: tabular-nums`** obligatoire sur tous les montants en **FCFA**, pourcentages, coordonnées GPS et horodatages.
2. **Hiérarchie par taille & graisse** :
   - **KPI Principal** : `26px–30px`, `font-weight: 600`, `letter-spacing: -0.025em`, `#111827`.
   - **Titre d'écran** : `20px`, `font-weight: 600`, `letter-spacing: -0.02em`.
   - **Titre de carte** : `14px–15px`, `font-weight: 600`.
   - **Corps** : `14px` desktop / `15px` mobile (`line-height: 1.5`).
   - **Label discret** : `12px`, `font-weight: 500`, `#6B7280`.

---

## 4. Géométrie, Espacements & Navigation

- **Sidebar Desktop** : largeur `220px`, fond `#FFFFFF` pur, bordure droite `1px solid #EAECF0`, icônes filaires `18px` (`stroke-width="1.5"`), item actif en pilule `#F3F4F6` + texte `#111827`.
- **Barre de contrôle maquette** : `44px` de hauteur, fond `#FFFFFF`, 3 segmented controls discrets (`Desktop / Mobile`, `Normal / Plein Soleil`, `En ligne / Hors ligne`).
- **Padding & Gaps** : `20px–24px` à l'intérieur des cartes, `16px–20px` entre cartes.
- **Rayons** : `14px` (cartes), `10px` (boutons & champs), `9999px` (badges, avatars, barres fines).
- **Barres de progression** : hauteur fine `5px`, fond `#F3F4F6`, bouts arrondis.
- **Cibles tactiles mobile** : `≥ 48px` pour les actions standard, `56px` pour le CTA photo terrain (WCAG 2.2 SC 2.5.5 / MD3).

---

## 5. Intégration Tailwind CSS v4 (`@theme`)

À copier dans `apps/pwa/src/styles/theme.css` :

```css
@import "tailwindcss";

@theme {
  /* Surfaces & Bordures */
  --color-surface-canvas: #F7F8FA;
  --color-surface-card: #FFFFFF;
  --color-surface-subtle: #F9FAFB;
  --color-border-default: #EAECF0;

  /* Encre & Accent Unique */
  --color-brand-primary: #18181B;
  --color-brand-primary-hover: #27272A;
  --color-brand-primary-soft: #F3F4F6;
  --color-brand-accent: #D97706;
  --color-brand-accent-hover: #B45309;

  /* Textes */
  --color-text-primary: #111827;
  --color-text-secondary: #6B7280;
  --color-text-tertiary: #9CA3AF;

  /* Sémantique Pilules */
  --color-status-verified: #047857;
  --color-status-verified-bg: #ECFDF5;
  --color-status-danger: #B91C1C;
  --color-status-danger-bg: #FEF2F2;
  --color-status-warning: #B45309;
  --color-status-warning-bg: #FFFBEB;
  --color-status-neutral: #4B5563;
  --color-status-neutral-bg: #F3F4F6;

  /* Typographie */
  --font-display: "Plus Jakarta Sans", "Inter", system-ui, sans-serif;
  --font-sans: "Inter", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;

  /* Rayons & Ombres */
  --radius-card: 14px;
  --radius-control: 10px;
  --shadow-subtle: 0 1px 2px rgba(15, 23, 42, 0.03);
}

[data-theme="sunlight"] {
  --color-surface-canvas: #FFFFFF;
  --color-border-default: #18181B;
  --color-brand-primary: #000000;
  --color-brand-accent: #92400E;
  --color-text-primary: #000000;
  --color-text-secondary: #1F2937;
  --color-text-tertiary: #374151;
  --shadow-subtle: none;
}
```

---

## 6. Composants Clés & Règles Métier

1. **KPIs Épurés (1 ligne, 4 cartes)** : chiffre `28px` SemiBold, label `12px` gris, micro-tendance ou badge pilule discret. Avancement global pondéré conforme **RG-02** (`Σ poids × avancement`).
2. **Graphique d'Avancement Monochrome** : barres gris clair `#E5E7EB` avec une seule barre active en ambre `#D97706` pour le jalon ou la semaine en cours.
3. **Validation / Contestation Jalon (RG-06)** : actions textuelles/boutons sobres en 1 clic sur la ligne du jalon ; la contestation ouvre une modale minimaliste exigeant un motif et créant automatiquement un fil contextuel.
4. **Badge GPS & Inspecteur SHA-256 (RG-12)** : pilule discrète sous ou sur chaque photo ; clic → fiche de certification affichant WGS84 verrouillé, précision `±8 m`, horodatage UTC/Abidjan et empreinte `SHA-256`.
5. **Mode Terrain Une Main & File Hors Connexion (F-21)** : verrou GPS discret non modifiable, CTA photo 2 gestes en accent ambre `#D97706`, déclaration d'incident grave, file locale IndexedDB visible avec synchronisation par lot.
6. **Carte Geofencing (Style Carto Positron / Mapbox Light)** : fond ivoire/gris pâle, lagune bleu-gris doux, cercle `200 m` fin, marqueurs cliquables reliés à un panneau latéral propre, bascule *Chantier actif* ↔ *Multi-chantiers*.
7. **Chat Temps Réel (Style Linear / Slack épuré)** : `#general` + fils contextuels, avatars `28px`, messages aérés sans bulles criardes, mentions `@`, partage GPS, indicateur discret de relais WhatsApp/SMS hors ligne.
