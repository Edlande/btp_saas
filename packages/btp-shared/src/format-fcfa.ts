const SEP = '\u202f';

/** Formate un montant entier FCFA : "1 234 567 FCFA" (séparateur U+202F). */
export function formatFcfa(montant: number): string {
  if (typeof montant !== 'number' || !Number.isFinite(montant)) {
    throw new RangeError(`Montant FCFA invalide : ${String(montant)}`);
  }
  if (!Number.isSafeInteger(montant)) {
    throw new RangeError(`Montant FCFA doit être un entier sûr : ${String(montant)}`);
  }
  const abs = Math.abs(montant).toString();
  const grouped = abs.replace(/\B(?=(\d{3})+$)/g, SEP);
  return `${montant < 0 ? '-' : ''}${grouped} FCFA`;
}
