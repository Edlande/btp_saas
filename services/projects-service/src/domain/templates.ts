export interface MilestoneTemplateItem {
  title: string;
  weight_pct: number;
  order: number;
}

export interface SystemMilestoneTemplate {
  id: string;
  code: 'villa' | 'immeuble' | 'renovation';
  name: string;
  items: MilestoneTemplateItem[];
}

/**
 * Gabarits officiels Neria (Côte d'Ivoire BTP) — la somme des poids de chaque modèle vaut exactement 100 %.
 */
export const SYSTEM_MILESTONE_TEMPLATES: readonly SystemMilestoneTemplate[] = [
  {
    id: '019372a1-8c3e-7000-8000-000000000001',
    code: 'villa',
    name: 'Construction Villa (RDC / R+1)',
    items: [
      { title: 'Terrassement & Implantation', weight_pct: 8, order: 1 },
      { title: 'Fondations & Soubassement', weight_pct: 15, order: 2 },
      { title: 'Élévation Murs & Poteaux', weight_pct: 22, order: 3 },
      { title: 'Dalle & Charpente / Toiture', weight_pct: 18, order: 4 },
      { title: 'Électricité, Plomberie & Assainissement', weight_pct: 15, order: 5 },
      { title: 'Menuiserie, Carrelage & Finitions', weight_pct: 17, order: 6 },
      { title: 'Réception & Remise des clés', weight_pct: 5, order: 7 },
    ],
  },
  {
    id: '019372a1-8c3e-7000-8000-000000000002',
    code: 'immeuble',
    name: 'Immeuble Résidentiel (R+2 à R+5)',
    items: [
      { title: 'Études géotechniques & Terrassement', weight_pct: 7, order: 1 },
      { title: 'Fondations spéciales & Radier', weight_pct: 15, order: 2 },
      { title: 'Gros œuvre — Structure béton armé', weight_pct: 30, order: 3 },
      { title: 'Maçonnerie & Cloisonnement', weight_pct: 13, order: 4 },
      { title: 'Lots techniques (CFO/CFA, Plomberie, CVC)', weight_pct: 15, order: 5 },
      { title: 'Second œuvre, Façades & Finitions', weight_pct: 15, order: 6 },
      { title: 'Essais, Conformité & Livraison', weight_pct: 5, order: 7 },
    ],
  },
  {
    id: '019372a1-8c3e-7000-8000-000000000003',
    code: 'renovation',
    name: 'Rénovation & Réhabilitation',
    items: [
      { title: 'Diagnostic, Curage & Démolition', weight_pct: 15, order: 1 },
      { title: 'Reprise structure & Étanchéité', weight_pct: 20, order: 2 },
      { title: 'Mise aux normes Électricité & Plomberie', weight_pct: 25, order: 3 },
      { title: 'Revêtements, Peinture & Menuiserie', weight_pct: 30, order: 4 },
      { title: 'Nettoyage & Réception finale', weight_pct: 10, order: 5 },
    ],
  },
] as const;

export function getMilestoneTemplateByCode(code: string): SystemMilestoneTemplate | undefined {
  return SYSTEM_MILESTONE_TEMPLATES.find((t) => t.code === code);
}

/**
 * Vérifie que la somme des poids des jalons vaut exactement 100 % (tolérance 0.01).
 */
export function validateMilestoneWeightsSum(items: ReadonlyArray<{ weight_pct: number }>): boolean {
  const sum = items.reduce((acc, item) => acc + item.weight_pct, 0);
  return Math.abs(sum - 100) <= 0.01;
}

/**
 * RG-02 : Calcule l'avancement global pondéré d'un projet à partir de ses jalons.
 */
export function computeWeightedProgress(
  milestones: ReadonlyArray<{ progress_pct: number; weight_pct: number }>
): number {
  if (milestones.length === 0) {
    return 0;
  }
  const weighted = milestones.reduce(
    (sum, m) => sum + (m.progress_pct * m.weight_pct) / 100,
    0
  );
  return Math.round(weighted * 100) / 100;
}

export interface BudgetThresholdEvaluation {
  ratioPct: number;
  triggeredThresholds: Array<90 | 100>;
  nextAlert90Sent: boolean;
  nextAlert100Sent: boolean;
}

/**
 * RG-30 : Évalue le franchissement des seuils budgétaires 90 % et 100 % (une alerte unique par seuil).
 */
export function evaluateBudgetThresholds(
  plannedFcfa: number,
  spentFcfa: number,
  alert90Sent: boolean,
  alert100Sent: boolean
): BudgetThresholdEvaluation {
  if (plannedFcfa <= 0) {
    return {
      ratioPct: 0,
      triggeredThresholds: [],
      nextAlert90Sent: alert90Sent,
      nextAlert100Sent: alert100Sent,
    };
  }

  const ratioPct = Math.round((spentFcfa / plannedFcfa) * 10_000) / 100;
  const triggeredThresholds: Array<90 | 100> = [];
  let nextAlert90Sent = alert90Sent;
  let nextAlert100Sent = alert100Sent;

  if (ratioPct >= 90 && !alert90Sent) {
    triggeredThresholds.push(90);
    nextAlert90Sent = true;
  }
  if (ratioPct >= 100 && !alert100Sent) {
    triggeredThresholds.push(100);
    nextAlert100Sent = true;
  }

  return {
    ratioPct,
    triggeredThresholds,
    nextAlert90Sent,
    nextAlert100Sent,
  };
}
