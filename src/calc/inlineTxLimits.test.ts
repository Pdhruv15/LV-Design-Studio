import { describe, expect, it } from 'vitest';
import type { Feeder, Project } from '../types';
import { checkLimits, limitRule, limitsApply, minBreakerA, cableLimitsOf, DEWA_TABLE3, rowFor } from './authorityLimits';
import { evaluateFeeder } from './electrical';
import { recommend } from './sizing';

// A feeder through an in-line transformer has its breaker on the primary and its cable on the secondary: the authority table does not cover it.
const project = (feeders: Feeder[]): Project => ({
  name: 'T', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '',
  boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'DB1', name: 'DB1', upstreamId: 'MDB' }],
  feeders,
  designReference: { id: 'builtin-dewa', name: 'DEWA (Dubai)', version: 1, appliedAt: '', values: {} }
});
const inlineTx = { sourceKva: 500, sourceImpedancePct: 6, vectorGroup: 'Dyn11' } as const;
const feeder = (o: Partial<Feeder>): Feeder => ({
  id: 'INC', boardId: 'MDB', name: 'To DB1', feedsBoardId: 'DB1', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 20,
  cableCsaMm2: 95, cores: 4, breakerRatingA: 400, breakerIcuKa: 50, ...o
});
const load = (kw: number): Feeder => feeder({ id: 'L', boardId: 'DB1', feedsBoardId: undefined, loadKw: kw, cableCsaMm2: 16, breakerRatingA: 100 });

describe('authority limits on in-line transformer feeders', () => {
  it('limitsApply is false only with an in-line transformer feeding a board', () => {
    expect(limitsApply(feeder({}))).toBe(true);
    expect(limitsApply(feeder({ inlineTx }))).toBe(false);
    expect(limitsApply(feeder({ inlineTx, feedsBoardId: undefined }))).toBe(true);
  });

  it('checkLimits skips the feeder that would otherwise be bad', () => {
    const plain = feeder({}), tx = feeder({ inlineTx });
    const p = project([plain, load(100)]);
    const max = rowFor(DEWA_TABLE3, 95)!.maxBreakerA;
    expect(max).toBeLessThan(400);
    expect(checkLimits(p, plain, 150, 1)).toMatchObject({ status: 'bad' });
    expect(checkLimits(p, tx, 150, 1)).toBeUndefined();
    expect(limitRule(p, plain, 400, 150)).toBeDefined();
    expect(limitRule(p, tx, 400, 150)).toBeUndefined();
    expect(minBreakerA(cableLimitsOf(p), tx)).toBeGreaterThan(0); // the helper itself is per limits; recommend gates it
  });

  it('the feeder result has no limits entry', () => {
    const tx = feeder({ inlineTx }), p = project([tx, load(100)]);
    expect(evaluateFeeder(p, tx).limits).toBeUndefined();
    const plain = feeder({}), q = project([plain, load(100)]);
    expect(evaluateFeeder(q, plain).limits).toMatchObject({ status: 'bad' });
  });

  it('sizing ignores the table: no minimum DB breaker, no size-up, old limit remark cleared, own remark kept', () => {
    const old = 'DEWA Table 3: 35 mm² for 100 A (25 mm² max 80 A)';
    const small = feeder({ inlineTx, breakerRatingA: 20, cableCsaMm2: 4, cores: 4 });
    const p = project([small, load(5)]);
    const r = recommend(p, small, 'optimise');
    expect(r.breakerRatingA).toBeLessThan(40); // DB feeder minimum (40 A) not forced
    expect(r.cableCsaMm2).toBeLessThan(10);
    expect(r.remarks).toBeUndefined();
    const plain = feeder({ breakerRatingA: 20, cableCsaMm2: 4 });
    expect(recommend(project([plain, load(5)]), plain, 'optimise').breakerRatingA).toBe(40);

    const busy = feeder({ inlineTx, breakerRatingA: 100, cableCsaMm2: 16, remarks: old });
    const rb = recommend(project([busy, load(40)]), busy, 'optimise');
    expect(rb.remarks).toBeUndefined();
    const own = feeder({ inlineTx, breakerRatingA: 100, cableCsaMm2: 16, remarks: 'Spare way' });
    expect(recommend(project([own, load(40)]), own, 'optimise').remarks).toBe('Spare way');
  });

  it('the calculation size is used, not a table size-up', () => {
    const tx = feeder({ inlineTx, breakerRatingA: 100, cableCsaMm2: 16 });
    const plain = feeder({ breakerRatingA: 100, cableCsaMm2: 16 });
    const load40 = load(40);
    const a = recommend(project([tx, load40]), tx, 'optimise');
    const b = recommend(project([plain, load40]), plain, 'optimise');
    expect(a.cableCsaMm2).toBeLessThanOrEqual(b.cableCsaMm2!);
    expect(a.remarks).toBeUndefined();
  });
});
