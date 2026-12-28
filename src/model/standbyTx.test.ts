import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { applyDrop, canDrop, tiePartner } from './sldEdit';
import { addStandby, keepStandbys, removeStandby, standbyFor, updateStandby, withStandbyUnits } from './standbyTx';
import { removeDanglingReferences } from './integrity';
import { renamePanels } from './renamePanels';
import { rmuUsed } from './substations';
import { transformerOutage } from '../calc/scenario';
import { sizeTransformers } from '../calc/txGen';
import { projectForCase } from '../calc/runningCases';
import { boardDemandKva } from '../calc/sizing';
import { buildBom } from '../calc/bom';
import { fingerprint } from '../calc/runs';
import { txSchedule } from '../docs/mvSchedules';
import { sheetHash } from './drawingSet';
import type { Project } from '../types';

const two = (): Project => {
  const p = applyDrop(sampleProject, { kind: 'transformer' }, { type: 'canvas' }).project;
  return { ...p, boards: p.boards.map((b) => (!b.upstreamId && b.sourceKva ? { ...b, substation: 'SS-1', rmu: 'RMU-1' } : b)), rmus: [{ name: 'RMU-1', config: 'RRTTT' }] };
};
const mains = (p: Project) => p.boards.filter((b) => !b.upstreamId && b.sourceKva).map((b) => b.id);

describe('standby transformer', () => {
  it('is added on the panel of its substation: as large as the largest, no board of its own, the coupler gone', () => {
    const p = two(), [a, b] = mains(p);
    const tied: Project = { ...p, ties: [{ id: 'BC-1', a, b, ratingA: 1600 }] };
    expect(canDrop(tied, { kind: 'standbyTx' }, { type: 'bus', boardId: a })).toBe(true);
    const r = applyDrop(tied, { kind: 'standbyTx' }, { type: 'bus', boardId: b });
    const s = r.project.standbyTxs![0];
    expect(s).toMatchObject({ id: 'TX-1S', boards: [a, b], sourceKva: Math.max(...p.boards.map((x) => x.sourceKva ?? 0)), rmu: 'RMU-1', substation: 'SS-1' });
    expect(r.project.boards).toEqual(tied.boards);
    expect(r.project.ties).toEqual([]);
    expect(r.message).toContain('BC-1 removed');
    // One standby to a panel, and no coupler beside it.
    expect(canDrop(r.project, { kind: 'standbyTx' }, { type: 'bus', boardId: a })).toBe(false);
    expect(tiePartner(r.project, a)).toBeUndefined();
    expect(rmuUsed(r.project, 'RMU-1')).toBe(3);
  });

  it('takes over the board whose transformer is out, alone; the others keep theirs', () => {
    const p = addStandby(two(), mains(two())).project, [a, b] = mains(p);
    const o = transformerOutage(p, a);
    expect(o.energized.size).toBe(p.boards.length);
    expect(o.outage.tie).toBeUndefined();
    expect(o.outage.standby).toMatchObject({ id: 'TX-1S', kva: p.standbyTxs![0].sourceKva });
    expect(o.outage.standby!.demandKva).toBeCloseTo(boardDemandKva(p, a), 6);
    expect(o.outage.standby!.currentA).toBeCloseTo((boardDemandKva(p, a) * 1000) / (Math.sqrt(3) * p.voltageV), 3);
    expect(o.outage.transformers.map((t) => t.boardId)).toEqual([b]);
    // Never in parallel: a closed coupler to the failed board opens.
    const c = transformerOutage({ ...p, ties: [{ id: 'BC-1', a, b, ratingA: 1600, closed: true }] }, a);
    expect(c.project.ties![0].closed).toBeUndefined();
  });

  it('is not a source of the short circuit cases', () => {
    const p = addStandby(two(), mains(two())).project, [a, b] = mains(p);
    const q = projectForCase(p, { id: 'c', name: 'c', sources: [`${b}:supply`] });
    expect(q.boards.some((x) => x.id === a)).toBe(false);
  });

  it('is checked in the transformer sizing and counted in the BOQ, normal results untouched', () => {
    const plain = two(), p = addStandby(plain, mains(plain)).project;
    const row = sizeTransformers(p)[0];
    expect(row.standby).toMatchObject({ id: 'TX-1S', ok: true });
    expect({ ...row, standby: undefined }).toEqual({ ...sizeTransformers(plain)[0], standby: undefined });
    expect(fingerprint(p, 'fault')).toBe(fingerprint(plain, 'fault'));
    const count = (q: Project, re: RegExp) => buildBom(q).filter((i) => re.test(i.description)).reduce((n, i) => n + i.qty, 0);
    expect(count(p, /^Distribution transformer/)).toBe(count(plain, /^Distribution transformer/) + 1);
    expect(count(p, /^Standby transformer incomer/)).toBe(2);
    expect(count(p, /ring main unit/)).toBe(count(plain, /ring main unit/));
  });

  it('follows renamed and deleted boards', () => {
    const p = addStandby(two(), mains(two())).project, [a, b] = mains(p);
    expect(renamePanels(p, [{ from: a, to: 'MDB-1A' }]).standbyTxs![0].boards).toEqual(['MDB-1A', b]);
    const without = { ...p, boards: p.boards.filter((x) => x.id !== b) };
    expect(removeDanglingReferences(without).standbyTxs![0].boards).toEqual([a]);
    expect(keepStandbys(p.standbyTxs!, () => false)).toEqual([]);
  });

  it('edits and goes; a project without one is unchanged on the MV side', () => {
    const p = addStandby(two(), mains(two())).project;
    expect(updateStandby(p, 'TX-1S', { ratingA: 2500 }).standbyTxs![0].ratingA).toBe(2500);
    expect(removeStandby(p, 'TX-1S')).not.toHaveProperty('standbyTxs');
    expect(standbyFor(removeStandby(p, 'TX-1S'), 'MDB-1')).toBeUndefined();
    const plain = two();
    expect(withStandbyUnits(plain)).toBe(plain);
  });

  it('has a row in the transformer schedule, and changes the sheets that draw it', () => {
    const plain = two(), p = addStandby(plain, mains(plain)).project;
    const rows = txSchedule(p)!.rows;
    expect(rows.map((r) => r[0])).toEqual(['TX-1', 'TX-1S', 'TX-2']);
    expect(rows[1][7]).toBe(`standby: ${mains(p).join(', ')}`);
    const sheet = { id: 's', number: 'E-01', title: 'SLD', kind: 'system', boards: mains(p) } as never, set = { sheets: [sheet] } as never;
    expect(sheetHash(p, set, sheet)).not.toBe(sheetHash(plain, set, sheet));
  });
});
