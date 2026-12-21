import { describe, expect, it } from 'vitest';
import { newProject, type Project } from '../types';
import { mvGradingChains } from './mvGrading';
import { applyMvProposals, pickupStepA, suggestMvSettings } from './mvGradingSuggest';

function proj(patch: Partial<Project> = {}): Project {
  return {
    ...newProject('MV Suggest'),
    voltageV: 415,
    gridSources: [{
      id: 'GRID-1', name: 'GRID-1', kv: 11, faultMva: 250, earthFaultA: 400,
      incomerRelay: { ctRatio: '400/5', curve: 'SI', pickupA: 400, tms: 0.05, earthPickupA: 100, earthTms: 0.05 },
      upstreamRelay: { curve: 'SI', pickupA: 600, tms: 0.5, earthPickupA: 100, earthTms: 0.5 }
    }],
    rmus: [{
      name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'vcb',
      relay: { ctRatio: '100/5', curve: 'SI', pickupA: 70, tms: 0.05, earthPickupA: 120, earthTms: 0.05 }
    }],
    boards: [{
      id: 'MDB-1', name: 'MDB-1', kind: 'MDB', rmu: 'RMU-1', sourceKva: 1000, sourceImpedancePct: 5,
      vectorGroup: 'Dyn11', ratedCurrentA: 1600, incomerDevice: 'ACB',
      incomerBreaker: { icuKa: 50, isdMultiple: 6, tsdS: 0.1, iiMultiple: 'off' }
    }],
    feeders: [],
    ...patch
  };
}
const chain = (p: Project) => mvGradingChains(p)[0];
const statuses = (p: Project) => chain(p).checks.map((k) => `${k.label}:${k.status}`);
const bad = (p: Project) => chain(p).checks.filter((k) => k.status === 'bad').map((k) => k.label);

describe('suggestMvSettings', () => {
  it('a failing chain gets proposals that, applied, pass G1–G5 and G7', () => {
    const p = proj();
    expect(bad(p).length).toBeGreaterThan(0);
    const s = suggestMvSettings(p, chain(p));
    expect(s.proposals.length).toBeGreaterThan(0);
    const after = applyMvProposals(p, s.proposals);
    expect(bad(after), JSON.stringify({ s, st: statuses(after) })).toEqual([]);
    expect(statuses(after).some((x) => x.startsWith('G7'))).toBe(true);
    expect(statuses(after).some((x) => x.startsWith('G3'))).toBe(true);
    expect(statuses(after).some((x) => x.startsWith('G4'))).toBe(true);
    // Suggesting again changes nothing.
    expect(suggestMvSettings(after, chain(after)).proposals).toEqual([]);
  });

  it('an already-passing chain gets no proposals, and nothing but the upstream relay is graded against', () => {
    const p = applyMvProposals(proj(), suggestMvSettings(proj(), chain(proj())).proposals);
    const s = suggestMvSettings(p, chain(p));
    expect(s.proposals).toEqual([]);
    expect(s.unmet).toEqual([]);
  });

  it('never changes the upstream relay or a fuse', () => {
    const p = proj();
    const s = suggestMvSettings(p, chain(p));
    const after = applyMvProposals(p, s.proposals);
    expect(after.gridSources![0].upstreamRelay).toEqual(p.gridSources![0].upstreamRelay);
    const fuse = proj({ rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'fuse', fuseA: 20 }] });
    const sf = suggestMvSettings(fuse, chain(fuse));
    expect(sf.proposals.every((x) => 'gridId' in x.target)).toBe(true);
    expect(applyMvProposals(fuse, sf.proposals).rmus).toEqual(fuse.rmus);
  });

  it('puts an impossible case in unmet: a fast upstream relay cannot be graded below', () => {
    const p = proj();
    p.gridSources![0].upstreamRelay = { curve: 'SI', pickupA: 600, tms: 0.025 };
    const s = suggestMvSettings(p, chain(p));
    expect(s.unmet.some((u) => /upstream/i.test(u))).toBe(true);
  });

  it('rounds the pick-up up to 5 % of the CT primary, else to 5 A, and flags a minimum fault that is too low', () => {
    expect(pickupStepA({ ctRatio: '100/5' })).toBe(5);
    expect(pickupStepA({ ctRatio: '400/5' })).toBe(20);
    expect(pickupStepA({})).toBe(5);
    const p = proj();
    p.rmus![0].relay = { ...p.rmus![0].relay, pickupA: 20, ctRatio: '400/5' };
    const s = suggestMvSettings(p, chain(p));
    const pu = s.proposals.find((x) => x.field === 'pickupA' && 'rmu' in x.target)!;
    expect(pu.to % 20).toBe(0);
    expect(pu.to).toBeGreaterThanOrEqual(1.2 * chain(p).tx.flcMvA);
    expect(pu.to - 20).toBeLessThan(1.2 * chain(p).tx.flcMvA);
  });

  it('handles definite time: times in 0.01 s steps that pass the checks', () => {
    const p = proj();
    p.rmus![0].relay = { curve: 'DT', pickupA: 70, tms: 0.02 };
    p.gridSources![0].incomerRelay = { curve: 'DT', pickupA: 400, tms: 0.03 };
    p.gridSources![0].upstreamRelay = { curve: 'DT', pickupA: 600, tms: 1.5 };
    p.gridSources![0].earthFaultA = undefined;
    const s = suggestMvSettings(p, chain(p));
    const t = s.proposals.filter((x) => x.field === 'tms');
    expect(t.length).toBeGreaterThan(0);
    for (const x of t) expect(Math.abs(x.to * 100 - Math.round(x.to * 100))).toBeLessThan(1e-9);
    expect(bad(applyMvProposals(p, s.proposals))).toEqual([]);
  });

  it('lowers an earth pick-up above 30 % of the earth fault current to a 5 A step', () => {
    const p = proj();
    p.rmus![0].relay = { ...p.rmus![0].relay, earthPickupA: 200 };
    const s = suggestMvSettings(p, chain(p));
    const e = s.proposals.find((x) => x.field === 'earthPickupA' && 'rmu' in x.target)!;
    expect(e).toMatchObject({ from: 200, to: 120 });
  });
});
