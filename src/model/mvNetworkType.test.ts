import { describe, expect, it } from 'vitest';
import type { MvLoop, Project, Rmu } from '../types';
import { buildMvLoopSheet, applyMvLoopEdits } from '../docs/mvLoopSheet';
import { buildMvRmuSheet } from '../docs/mvRmuSheet';
import { applyMvSubstationEdits, buildMvSubstationSheet } from '../docs/mvSubstationSheet';
import { mvGeometry, mvPlan } from '../diagram/mvArrangement';
import { loopSummaries } from './mvLoops';
import { radialOpening } from './mvRadial';
import { mvSamples } from './mvSamples';
import { mvTree } from './mvTree';
import { substationRows } from './substations';

/** The radial sample: Feeder 1 is RMU-01 to RMU-05, Feeder 2 RMU-06 to RMU-10, one substation each, the last unit RT. */
const [radial, ring] = mvSamples().map((s) => s.project);
const typed = (p: Project, id: string, networkType: MvLoop['networkType']): Project => ({
  ...p, mvLoops: p.mvLoops!.map((l) => (l.id === id ? { ...l, networkType } : l))
});
const rmu = (p: Project, name: string, patch: Partial<Rmu>): Project => ({ ...p, rmus: p.rmus!.map((r) => (r.name === name ? { ...r, ...patch } : r)) });
const open = (p: Project, name: string, way: 'R1' | 'R2') => rmu(p, name, { normallyOpen: way });
const sum = (p: Project, id: string) => loopSummaries(p).find((s) => s.loopId === id)!;
/** A loop's row on the loop table: TYPE, BOTH LEGS, ONE LEG OUT, N/O AT, STATUS and its severity. */
const row = (p: Project, id: string) => {
  const s = buildMvLoopSheet(p);
  const y = s.rows.findIndex((r) => r.type === 'loop' && r.loop.loopId === id);
  const r = s.rows[y];
  return [s.data[y][1], s.data[y][12], s.data[y][13], s.data[y][14], s.data[y][15], r.type === 'loop' ? r.loop.severity : undefined];
};
const rmuRow = (p: Project, name: string) => {
  const s = buildMvRmuSheet(p);
  const l = s.data[s.rows.findIndex((r) => r.type === 'rmu' && r.rmu.name === name)];
  return { out: l[8], amps: l[17], status: l[18] };
};
const ssStatus = (p: Project, name: string) => {
  const s = buildMvSubstationSheet(p);
  return s.data[s.rows.findIndex((r) => r.type === 'tx' && r.sub.name === name)][17];
};

describe('open ring (the default)', () => {
  it('is as before: two legs, one leg out and a tick, with no type stored', () => {
    expect(ring.mvLoops!.every((l) => !('networkType' in l))).toBe(true);
    expect(row(ring, 'RING-1')).toEqual(['Open ring', '157.9 / 159.6', '317.6', 'RMU-04 R2', '✓', 'ok']);
  });
  it('still warns with no N/O and fails with two', () => {
    expect(row(rmu(ring, 'RMU-04', { normallyOpen: undefined }), 'RING-1')).toEqual(['Open ring', '—', '317.6', '—', 'no N/O', 'warn']);
    expect(row(open(ring, 'RMU-02', 'R2'), 'RING-1').slice(4)).toEqual(['more than one N/O', 'bad']);
    expect(rmuRow(rmu(ring, 'RMU-04', { normallyOpen: undefined }), 'RMU-08').status).toBe('no N/O in Ring 1');
  });
});

describe('radial feeder', () => {
  it('has one feeder current, no back-feed and a tick', () => {
    expect(row(radial, 'FEEDER-1')).toEqual(['Radial', '171.4', 'no back-feed', '—', '✓', 'ok']);
    expect(sum(radial, 'FEEDER-1').leg1CurrentA).toBeUndefined();
    expect(rmuRow(radial, 'RMU-05')).toEqual({ out: '—', amps: 'no back-feed / 400', status: '✓' });
  });

  it('counts what R1 and R2 cut off, and only the live part as current', () => {
    const r2 = open(radial, 'RMU-08', 'R2');
    expect(row(r2, 'FEEDER-2')).toEqual(['Radial', '104.2', 'no back-feed', 'RMU-08 R2', 'N/O cuts off 2 RMUs', 'bad']);
    expect(row(open(radial, 'RMU-08', 'R1'), 'FEEDER-2')[4]).toBe('N/O cuts off 3 RMUs');
    expect(row(open(radial, 'RMU-09', 'R2'), 'FEEDER-2')[4]).toBe('N/O cuts off 1 RMU');
    expect(row(open(radial, 'RMU-06', 'R1'), 'FEEDER-2').slice(1, 5)).toEqual(['0.0', 'no back-feed', 'RMU-06 R1', 'N/O cuts off 5 RMUs']);
    // With several, the first in feeder order decides.
    expect(row(open(r2, 'RMU-07', 'R2'), 'FEEDER-2')[4]).toBe('N/O cuts off 3 RMUs');
  });

  it('has no error with R2 open on the last RMU', () => {
    const p = rmu(radial, 'RMU-10', { config: 'RRT', normallyOpen: 'R2' });
    expect(row(p, 'FEEDER-2')).toEqual(['Radial', '171.4', 'no back-feed', 'RMU-10 R2', '✓', 'ok']);
  });

  it('does not count a transformer with no RMU after the opening as live', () => {
    const items = mvPlan(open(radial, 'RMU-08', 'R2')).rings[1].items;
    expect(radialOpening([...items, { kind: 'tap', boardId: 'X' }], new Map([['X', 2]]))).toEqual({ fed: 3, cut: 2, tx: 4, at: 'RMU-08' });
  });

  it('is an error when only a transformer with no RMU is cut off', () => {
    const last = rmu(radial, 'RMU-10', { config: 'RRT', normallyOpen: 'R2' });
    const tap = { ...last.boards.find((b) => b.id === 'MDB-10')!, id: 'MDB-X', name: 'Extra', rmu: undefined };
    const p: Project = { ...last, boards: [...last.boards, tap] };
    expect(row(p, 'FEEDER-2')).toEqual(['Radial', '171.4', 'no back-feed', 'RMU-10 R2', 'N/O cuts off 1 transformer', 'bad']);
    expect(rmuRow(p, 'RMU-10').status).toBe('N/O cuts off 1 transformer');
    expect(substationRows(p).find((r) => r.name === 'SS-10')!.checks).toContainEqual({ status: 'bad', text: 'N/O cuts off 1 transformer', code: 'radial-cut' });
    expect(ssStatus(p, 'SS-10')).toBe('N/O cuts off 1 transformer');
    const two: Project = { ...p, boards: [...p.boards, { ...tap, id: 'MDB-Y' }] };
    expect(row(two, 'FEEDER-2')[4]).toBe('N/O cuts off 2 transformers');
  });

  it('says feeder, not ring, when a substation cannot move', () => {
    const refused = (p: Project) => {
      const s = buildMvSubstationSheet(p);
      const y = s.rows.findIndex((r) => r.type === 'tx' && r.sub.name === 'SS-01');
      // A substation on another loop, listed in this section, cannot be moved past.
      const sheet = { ...s, sections: s.sections.map((c) => (c.loopId === 'FEEDER-1' ? { ...c, names: [...c.names, 'SS-06'] } : c)) };
      return applyMvSubstationEdits(p, sheet, [{ y, x: 1, value: '6' }]).rejected[0];
    };
    expect(refused(radial)).toBe('SS-01 is on another feeder than SS-06: it cannot move there');
    expect(refused(typed(radial, 'FEEDER-1', undefined))).toBe('SS-01 is on another ring than SS-06: it cannot move there');
  });

  it('checks the live current against the cable', () => {
    const rated = (p: Project, ratedA: number) => ({ ...p, mvLoops: p.mvLoops!.map((l) => ({ ...l, ratedA })) });
    expect(row(rated(radial, 200), 'FEEDER-1').slice(4)).toEqual(['section 1 near rating', 'warn']);
    expect(row(rated(radial, 150), 'FEEDER-1').slice(4)).toEqual(['section 1 over rating', 'bad']);
    expect(rmuRow(rated(radial, 150), 'RMU-05').status).toBe('section 1 over rating');
    expect(sum(rated(open(radial, 'RMU-08', 'R2'), 150), 'FEEDER-2').loadingPct).toBeCloseTo(69.46, 1);
  });

  it('shows "end of feeder" after a last unit with two ring switches, on the RMUs table and the diagram', () => {
    const p = rmu(radial, 'RMU-05', { config: 'RRT' });
    expect(rmuRow(p, 'RMU-05').out).toBe('end of feeder');
    expect(rmuRow(typed(p, 'FEEDER-1', undefined), 'RMU-05').out).toBe('Primary substation (11 kV)');
    const tails = (q: Project) => { const plan = mvPlan(q); return mvGeometry(q, plan, new Map(plan.order.map((id, i) => [id, i * 1000])), { earth: false }).runs.map((r) => r.tail?.text); };
    expect(tails(p)).toContain('end of feeder');
    expect(tails(typed(p, 'FEEDER-1', undefined))).toContain('ring continues');
  });

  it('shows the cut-off error on the RMUs and Substations tables and the tree', () => {
    const p = open(radial, 'RMU-08', 'R2');
    expect(rmuRow(p, 'RMU-10').status).toBe('N/O cuts off 2 RMUs');
    expect(substationRows(p).find((r) => r.name === 'SS-08')!.checks).toContainEqual({ status: 'bad', text: 'N/O cuts off 2 RMUs', code: 'radial-cut' });
    expect(ssStatus(p, 'SS-08')).toBe('N/O cuts off 2 RMUs');
    expect(ssStatus(p, 'SS-07')).not.toMatch(/N\/O/);
    const loop = mvTree(p)[0].children.find((n) => n.id === 'loop:FEEDER-2')!;
    expect(loop.detail).toBe('feeder');
    expect(loop.children.find((n) => n.label === 'SS-08')!.status).toBe('bad');
    expect(mvTree(ring)[0].children[0].detail).toBe('ring');
  });
});

describe('closed ring', () => {
  const closed = typed(rmu(ring, 'RMU-04', { normallyOpen: undefined }), 'RING-1', 'closed-ring');

  it('splits the current by the section cables, and says what it needs', () => {
    expect(row(closed, 'RING-1')).toEqual(['Closed ring', '158.9 / 158.7', '317.6', '—', 'needs ring breakers and protection', 'note']);
    const noLength = { ...closed, mvLoops: closed.mvLoops!.map((l) => ({ ...l, lengthM: undefined })) };
    expect(row(noLength, 'RING-1')).toEqual(['Closed ring', 'not calculated', '317.6', '—', 'needs ring breakers and protection', 'note']);
    expect(rmuRow(closed, 'RMU-08').status).toBe('✓');
  });
  it('warns with one N/O and fails with two', () => {
    expect(row(open(closed, 'RMU-04', 'R2'), 'RING-1').slice(1)).toEqual(['not calculated', '317.6', 'RMU-04 R2', 'N/O set on closed ring', 'warn']);
    expect(row(open(open(closed, 'RMU-04', 'R2'), 'RMU-02', 'R2'), 'RING-1').slice(4)).toEqual(['more than one N/O', 'bad']);
  });
  it('checks the whole ring from one end against the cable', () => {
    const p = { ...closed, mvLoops: closed.mvLoops!.map((l) => ({ ...l, ratedA: 300 })) };
    expect(row(p, 'RING-1').slice(4)).toEqual(['section 1 over rating', 'bad']);
    // The worst current needs no lengths, so the sections are still checked; with no clear cable they cannot be, and the loop's check stays.
    const patched = (patch: Partial<MvLoop>) => row({ ...p, mvLoops: p.mvLoops!.map((l) => ({ ...l, ...patch })) }, 'RING-1').slice(4);
    expect(patched({ lengthM: undefined })).toEqual(['section 1 over rating', 'bad']);
    expect(patched({ cable: 'XLPE' })).toEqual(['one leg out over cable', 'bad']);
  });
});

describe('a radial or closed loop with no RMUs', () => {
  it('has nothing to check', () => {
    for (const t of ['radial', 'closed-ring'] as const) {
      const p: Project = { ...radial, mvLoops: [...radial.mvLoops!, { id: 'L3', name: 'Spare', ratedA: 400, networkType: t, feedKind: 'mv-source' }] };
      expect(sum(p, 'L3').checks).toEqual([]);
      expect(row(p, 'L3').slice(1)).toEqual(['—', '—', '—', '—', 'none']);
    }
  });
});

describe('editing TYPE on the loop table', () => {
  const edit = (p: Project, value: string) => applyMvLoopEdits(p, buildMvLoopSheet(p), [{ y: 0, x: 1, value }]);
  it('stores the type, and takes it away again for Open ring or a cleared cell', () => {
    const a = edit(ring, 'Radial').project;
    expect(a.mvLoops![0].networkType).toBe('radial');
    expect(edit(a, 'closed ring').project.mvLoops![0].networkType).toBe('closed-ring');
    for (const v of ['Open ring', '']) expect(JSON.stringify(edit(a, v).project)).toBe(JSON.stringify(ring));
    expect(edit(a, 'Mesh').rejected).toEqual(['Ring 1: type is Open ring, Radial, Closed ring']);
    for (const v of ['Open ring', '', '—']) {
      const r = edit(ring, v);
      expect(r.project).toBe(ring);
      expect(r.messages).toEqual([]);
    }
  });
});

describe('a type this version does not know', () => {
  it('is an open ring', () => {
    const p = typed(ring, 'RING-1', 'mesh' as never);
    expect(row(p, 'RING-1')).toEqual(row(ring, 'RING-1'));
    expect(sum(p, 'RING-1').networkType).toBeUndefined();
    expect(sum(p, 'RING-1').checks).toEqual(sum(ring, 'RING-1').checks);
    expect(mvTree(p)[0].children[0].detail).toBe('ring');
  });
});

describe('the samples', () => {
  it('raise no loop warnings', () => {
    for (const { project } of mvSamples()) for (const s of loopSummaries(project)) expect(s.checks.filter((c) => c.status === 'bad' || c.status === 'warn'), s.name).toEqual([]);
  });
});
