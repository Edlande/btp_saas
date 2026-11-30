import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatFcfa, FcfaAmountSchema } from './index.js';

// Séparateur figé : espace insécable fine U+202F (un seul point de changement).
const SEP = '\u202f';
const g = (s: string): string => s.replaceAll('_', SEP);

describe('formatFcfa', () => {
  describe('nominaux', () => {
    const cases: Array<[number, string]> = [
      [0, '0 FCFA'],
      [5, '5 FCFA'],
      [999, '999 FCFA'],
      [1000, g('1_000 FCFA')],
      [12345, g('12_345 FCFA')],
      [999999, g('999_999 FCFA')],
      [1234567, g('1_234_567 FCFA')],
      [1000000, g('1_000_000 FCFA')],
      [1e3, g('1_000 FCFA')],
      [5.0, '5 FCFA'],
    ];
    for (const [input, expected] of cases) {
      it(`formate ${input}`, () => {
        assert.equal(formatFcfa(input), expected);
      });
    }
    it('est exporté depuis index', () => {
      assert.equal(typeof formatFcfa, 'function');
      assert.equal(typeof FcfaAmountSchema, 'object');
    });
  });

  describe('négatifs', () => {
    const cases: Array<[number, string]> = [
      [-5, '-5 FCFA'],
      [-999, '-999 FCFA'],
      [-1000, g('-1_000 FCFA')],
      [-1500, g('-1_500 FCFA')],
      [-1234567, g('-1_234_567 FCFA')],
    ];
    for (const [input, expected] of cases) {
      it(`formate ${input}`, () => {
        assert.equal(formatFcfa(input), expected);
      });
    }
    it('propriété de signe', () => {
      for (const n of [1, 10, 999, 1000, 123456, 9007199254740991]) {
        assert.equal(formatFcfa(-n), '-' + formatFcfa(n));
      }
    });
  });

  describe('limites', () => {
    it('-0 donne 0 FCFA', () => {
      assert.equal(formatFcfa(-0), '0 FCFA');
    });
    it('MAX_SAFE_INTEGER', () => {
      assert.equal(formatFcfa(Number.MAX_SAFE_INTEGER), g('9_007_199_254_740_991 FCFA'));
    });
    it('MIN_SAFE_INTEGER', () => {
      assert.equal(formatFcfa(Number.MIN_SAFE_INTEGER), g('-9_007_199_254_740_991 FCFA'));
    });
    it('hors plage sûre : RangeError (jamais de notation exponentielle)', () => {
      assert.throws(() => formatFcfa(1e21), RangeError);
      assert.throws(() => formatFcfa(2 ** 53), RangeError);
      assert.throws(() => formatFcfa(-(2 ** 53)), RangeError);
    });
    it('suffixe exact, sans espace de fin', () => {
      const out = formatFcfa(1234);
      assert.ok(out.endsWith(' FCFA'));
      assert.equal(out.endsWith('  FCFA'), false);
      assert.equal(out, out.trim());
    });
  });

  describe('erreurs RangeError', () => {
    const bad = [1.5, 0.1, -2.5, 999.999, Number.EPSILON, NaN, Infinity, -Infinity];
    for (const x of bad) {
      it(`rejette ${x}`, () => {
        assert.throws(
          () => formatFcfa(x),
          (err: unknown) =>
            err instanceof RangeError && typeof err.message === 'string' && err.message.length > 0,
        );
      });
    }
    it('rejette les types non numériques (exception quelconque)', () => {
      const vals: unknown[] = ['1000', null, undefined, {}, [], true, 1000n];
      for (const v of vals) {
        assert.throws(() => formatFcfa(v as number));
      }
    });
  });

  describe('pureté et robustesse', () => {
    it('déterministe', () => {
      assert.equal(formatFcfa(1234567), formatFcfa(1234567));
    });
    it('séparateur strictement U+202F ou U+0020, sans , ni .', () => {
      const out = formatFcfa(-9876543210);
      assert.match(out, /^-?\d{1,3}([\u0020\u202f]\d{3})* FCFA$/);
      assert.doesNotMatch(out, /[,.]/);
      assert.match(out, /^[0-9 \-FCA\u202f]+$/);
    });
    it('aller-retour sur 10000 entiers aléatoires', () => {
      const t0 = Date.now();
      for (let i = 0; i < 10000; i++) {
        const n = Math.trunc((Math.random() * 2 - 1) * Number.MAX_SAFE_INTEGER);
        const out = formatFcfa(n);
        assert.equal(typeof out, 'string');
        assert.match(out, /^-?\d{1,3}([\u0020\u202f]\d{3})* FCFA$/);
        assert.equal((out.match(/-/g) ?? []).length, n < 0 ? 1 : 0);
        const back = Number(out.replace(' FCFA', '').replace(/[\u0020\u202f]/g, ''));
        assert.equal(back, n === 0 ? 0 : n);
      }
      assert.ok(Date.now() - t0 < 2000);
    });
  });
});
