import { describe, expect, it } from 'vitest';
import {
  rotateClick, rotatePreviewAngle, rotatePrompt, rotateTyped,
  scaleClick, scalePreviewFactor, scalePrompt, scaleTyped, transformRubberLine
} from './cadTransformOpts';

const deg = (r: number) => +((r * 180) / Math.PI).toFixed(6) + 0;

describe('ROTATE [Copy/Reference] state machine and preview', () => {
  it('offers [Copy/Reference] at the angle prompt and supports Copy with typed angle or click', () => {
    expect(rotatePrompt()).toBe('ROTATE  Specify rotation angle (degrees) or [Copy/Reference]:');
    expect(rotatePrompt(null, true)).toBe('ROTATE  About the grip. Specify rotation angle (degrees) or [Copy/Reference]:');
    const c = rotateTyped('C', [0, 0], null, null);
    expect(c.kind).toBe('stay');
    if (c.kind !== 'stay') return;
    expect(c.opt.copy).toBe(true);
    expect(rotatePrompt(c.opt)).toBe('ROTATE  Copy — specify rotation angle (degrees) or [Reference]:');
    const a1 = rotateTyped('-45', [0, 0], null, c.opt);
    expect(a1).toMatchObject({ kind: 'apply', copy: true });
    if (a1.kind === 'apply') expect(deg(a1.angle)).toBe(-45);
    const a2 = rotateClick([10, 10], [10, 20], c.opt);
    expect(a2).toMatchObject({ kind: 'apply', copy: true });
    if (a2.kind === 'apply') expect(deg(a2.angle)).toBe(90);
  });

  it('Reference with typed reference angle (or Enter default 0) and typed or clicked new angle', () => {
    const r0 = rotateTyped('R', [0, 0], null, null);
    expect(r0.kind).toBe('stay');
    if (r0.kind !== 'stay') return;
    expect(r0.messages[0]).toBe('ROTATE  Specify reference angle <0>:');
    const r1 = rotateTyped('30', [0, 0], null, r0.opt);
    expect(r1.kind).toBe('stay');
    if (r1.kind !== 'stay') return;
    expect(r1.messages[0]).toBe('ROTATE  Specify new angle (degrees) or [Points]:');
    const a = rotateTyped('75', [0, 0], null, r1.opt);
    expect(a.kind).toBe('apply');
    if (a.kind === 'apply') { expect(deg(a.angle)).toBe(45); expect(a.copy).toBe(false); }
    // Preview tracks cursor minus reference angle, or typed number minus reference angle.
    expect(deg(rotatePreviewAngle([0, 0], [0, 10], '', r1.opt)!)).toBe(60);
    expect(deg(rotatePreviewAngle([0, 0], [0, 10], '120', r1.opt)!)).toBe(90);
    // Enter at reference angle uses default 0°.
    const rDef = rotateTyped('', [0, 0], null, r0.opt);
    expect(rDef.kind).toBe('stay');
    if (rDef.kind === 'stay') {
      const aDef = rotateTyped('45', [0, 0], null, rDef.opt);
      if (aDef.kind === 'apply') expect(deg(aDef.angle)).toBe(45);
    }
  });

  it('Reference with two points (and Copy combined), plus Points for the new angle', () => {
    const c = rotateTyped('COPY', [0, 0], null, null);
    if (c.kind !== 'stay') throw new Error('expected stay');
    const r0 = rotateTyped('REFERENCE', [0, 0], null, c.opt);
    if (r0.kind !== 'stay') throw new Error('expected stay');
    expect(rotatePreviewAngle([0, 0], [5, 5], '', r0.opt)).toBeNull();
    // First reference point at (1, 1), second at (4, 5) => atan2(4, 3) ≈ 53.130102°.
    const p1 = rotateClick([0, 0], [1, 1], r0.opt);
    if (p1.kind !== 'stay') throw new Error('expected stay');
    expect(transformRubberLine([4, 5], p1.opt, null)).toEqual([[1, 1], [4, 5]]);
    // Same second point rejected.
    const dup = rotateClick([0, 0], [1, 1], p1.opt);
    expect(dup.kind).toBe('stay');
    if (dup.kind === 'stay') expect(dup.messages[0]).toContain('same');
    const p2 = rotateClick([0, 0], [4, 5], p1.opt);
    if (p2.kind !== 'stay') throw new Error('expected stay');
    // New angle clicked at (10, 0) from base (0, 0) => 0° - 53.130102°.
    const done = rotateClick([0, 0], [10, 0], p2.opt);
    expect(done.kind).toBe('apply');
    if (done.kind === 'apply') {
      expect(done.copy).toBe(true);
      expect(deg(done.angle)).toBeCloseTo(-53.130102, 5);
    }
    // New angle via Points (P): two points along +Y (90°).
    const np = rotateTyped('P', [0, 0], null, p2.opt);
    if (np.kind !== 'stay') throw new Error('expected stay');
    const np1 = rotateTyped('10,10', [0, 0], null, np.opt);
    if (np1.kind !== 'stay') throw new Error('expected stay');
    expect(deg(rotatePreviewAngle([0, 0], [10, 20], '', np1.opt)!)).toBeCloseTo(90 - 53.130102, 5);
    const np2 = rotateTyped('@0,5', [0, 0], null, np1.opt);
    expect(np2.kind).toBe('apply');
    if (np2.kind === 'apply') {
      expect(np2.copy).toBe(true);
      expect(deg(np2.angle)).toBeCloseTo(90 - 53.130102, 5);
    }
  });
});

describe('SCALE [Copy/Reference] state machine and preview', () => {
  it('offers [Copy/Reference] at the factor prompt and supports Copy with factor or Enter', () => {
    expect(scalePrompt('2')).toBe('SCALE  Specify scale factor or [Copy/Reference] <2>:');
    const c = scaleTyped('C', [0, 0], null, '2', null);
    expect(c.kind).toBe('stay');
    if (c.kind !== 'stay') return;
    expect(c.opt.copy).toBe(true);
    expect(scalePrompt('2', c.opt)).toBe('SCALE  Copy — specify scale factor or [Reference] <2>:');
    expect(scaleTyped('', [0, 0], null, '2', c.opt)).toEqual({ kind: 'apply', factor: 2, saveFactor: '2', copy: true });
    expect(scaleTyped('0.5', [0, 0], null, '2', c.opt)).toEqual({ kind: 'apply', factor: 0.5, saveFactor: '0.5', copy: true });
    expect(scaleClick([0, 0], [5, 0], '2', c.opt)).toEqual({ kind: 'apply', factor: 2, saveFactor: '2', copy: true });
    // Non-positive factor rejected.
    const bad = scaleTyped('0', [0, 0], null, '2', c.opt);
    expect(bad.kind).toBe('stay');
  });

  it('Reference with typed reference length and typed or clicked new length', () => {
    const r0 = scaleTyped('R', [0, 0], null, '2', null);
    if (r0.kind !== 'stay') throw new Error('expected stay');
    expect(r0.messages[0]).toBe('SCALE  Specify reference length <1>:');
    expect(scalePreviewFactor([0, 0], [10, 0], [''], '2', r0.opt)).toBeNull();
    const r1 = scaleTyped('4', [0, 0], null, '2', r0.opt);
    if (r1.kind !== 'stay') throw new Error('expected stay');
    expect(r1.messages[0]).toBe('SCALE  Specify new length or [Points]:');
    expect(scalePreviewFactor([0, 0], [10, 0], [''], '2', r1.opt)).toBeCloseTo(2.5, 9);
    expect(scalePreviewFactor([0, 0], [10, 0], ['12'], '2', r1.opt)).toBeCloseTo(3, 9);
    const done = scaleTyped('6', [0, 0], null, '2', r1.opt);
    expect(done).toEqual({ kind: 'apply', factor: 1.5, copy: false });
  });

  it('Reference with two points (and Copy combined), plus Points for the new length', () => {
    const c = scaleTyped('COPY', [0, 0], null, '2', null);
    if (c.kind !== 'stay') throw new Error('expected stay');
    const r0 = scaleTyped('REFERENCE', [0, 0], null, '2', c.opt);
    if (r0.kind !== 'stay') throw new Error('expected stay');
    const p1 = scaleTyped('0,0', [0, 0], null, '2', r0.opt);
    if (p1.kind !== 'stay') throw new Error('expected stay');
    expect(transformRubberLine([3, 4], null, p1.opt)).toEqual([[0, 0], [3, 4]]);
    const p2 = scaleTyped('@3,4', [0, 0], null, '2', p1.opt); // refLen = 5
    if (p2.kind !== 'stay') throw new Error('expected stay');
    // Click at (10, 0) from base (0, 0) => factor = 10 / 5 = 2.
    const byClick = scaleClick([0, 0], [10, 0], '2', p2.opt);
    expect(byClick).toEqual({ kind: 'apply', factor: 2, copy: true });
    // Points (P) for new length: (2, 0) to (2, 15) => 15 / 5 = 3.
    const np = scaleTyped('P', [0, 0], null, '2', p2.opt);
    if (np.kind !== 'stay') throw new Error('expected stay');
    const np1 = scaleClick([0, 0], [2, 0], '2', np.opt);
    if (np1.kind !== 'stay') throw new Error('expected stay');
    expect(scalePreviewFactor([0, 0], [2, 15], [''], '2', np1.opt)).toBeCloseTo(3, 9);
    const np2 = scaleClick([0, 0], [2, 15], '2', np1.opt);
    expect(np2).toEqual({ kind: 'apply', factor: 3, copy: true });
  });
});
