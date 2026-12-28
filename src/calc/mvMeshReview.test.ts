import { describe, expect, it } from 'vitest';
import type { Project } from '../types';
import { mvSamples } from '../model/mvSamples';
import { parseProject } from '../headless/project';
import { mvLinksOf, setMvLinksParallel, updateMvLink, MAX_LINKS } from '../model/mvMesh';
import { copyNetwork } from '../model/quickStudy';
import { exportDss } from '../engines/opendss/exportDss';
import { buildMeshIntakeSheet, buildMeshRmuSheet, buildMvLinkSheet } from '../docs/mvMeshSheet';
import { mvMeshFaultReport } from '../docs/mvMeshReport';
import { faultWithUnits, impedanceToBoard, supplyFor } from './electrical';
import { minFaultAtBoardKa, minImpedanceToBoard } from './minFault';
import { evaluateEarthingAll } from './earthing';
import { faultPointResults } from './faultPoints';
import { scStudyOf } from './scFromSld';
import { mvMesh } from './mvMesh';
import { meshCoupledNote, meshLevelNote, meshLevels } from './mvMeshLevels';
import { mvMeshReport } from '../docs/mvMeshReport';
import type { MvLink } from '../types';
import { gridKv, mvMinNetworkText, rmuLabel } from './hvSupply';
import { mvSourceChecks, rmuChecks } from './mvChecks';
import { mvGradingChains } from './mvGrading';
import { fingerprint } from './runs';

const project = mvSamples().find((s) => s.file === '06-mesh.lvds')!.project;
const blank = { faultKa: undefined, faultMva: undefined, faultKaMin: undefined, faultMvaMin: undefined };
const grids = (p: Project, patch: (i: number) => object): Project => ({ ...p, gridSources: p.gridSources!.map((g, i) => ({ ...g, ...patch(i) })) });
const link = (p: Project, name: string, patch: object) => updateMvLink(p, mvLinksOf(p).findIndex((l) => l.name === name), patch);
const maxKa = (p: Project, id: string) => faultWithUnits(p, id, impedanceToBoard(p, id)).ikKa;
const scBus = (p: Project, id: string) => scStudyOf(p).solution.buses.find((b) => b.id === id);
const tied = (p: Project): Project => ({ ...p, ties: [{ id: 'BC', a: 'MDB-01', b: 'MDB-05', closed: true, ratingA: 1600 }] });
const zOf = (z: { r: number; x: number }) => Math.hypot(z.r, z.x);

describe('M1: a board behind a mesh RMU with no live intake is a supply that is off', () => {
  const off = grids(project, () => ({ off: true }));
  const cut = link(link(project, 'L01', { openEnd: 'from' }), 'L03', { openEnd: 'to' });
  const loose = { ...project, gridSources: project.gridSources };
  it.each([['intakes off', off], ['RMU cut off', link(cut, 'L04', { openEnd: 'from' })]])('%s', (_name, p) => {
    const dead = mvMesh(p)!.rmus[0].name;
    expect(maxKa(p, 'MDB-01')).toBeCloseTo(0, 6);
    expect(minFaultAtBoardKa(p, 'MDB-01')).toBeUndefined();
    expect(minImpedanceToBoard(p, 'MDB-01').missing).toContain('no MV supply is running');
    expect(faultPointResults({ ...p, faultPoints: [{ id: 'F1', rmuName: dead }] })[0].problem).toContain('no MV supply is running');
    expect(faultPointResults({ ...p, faultPoints: [{ id: 'F1', boardId: 'MDB-01' }] })[0].ikKa || 0).toBeCloseTo(0, 6);
    expect(scBus(p, 'MDB-01')).toBeUndefined();
  });
  it('links joined to no intake', () => {
    let p: Project = { ...loose, mvLinks: project.mvLinks!.filter((l) => !/^grid:/.test(l.from) && !/^grid:/.test(l.to)) };
    expect(maxKa(p, 'MDB-01')).toBeCloseTo(0, 6);
    p = { ...p, faultPoints: [{ id: 'F1', rmuName: 'RMU-01' }] };
    expect(faultPointResults(p)[0].problem).toContain('no MV supply is running');
  });
});

describe('M2: a mesh level not given', () => {
  it('a blank intake: the maximum on an infinite network and said, the minimum with that intake out', () => {
    const p = grids(project, (i) => (i ? {} : blank));
    expect(maxKa(p, 'MDB-01')).toBeCloseTo(24.35, 2);
    expect(meshLevelNote(p)).toContain('MV network taken as infinite');
    const min = minFaultAtBoardKa(p, 'MDB-01')!;
    expect(min).toBeLessThan(minFaultAtBoardKa(project, 'MDB-01')!);
    expect(scBus(p, 'MDB-01')!.ikMinKa).toBeCloseTo(min, 2);
  });
  it.each([['no level anywhere', grids(project, () => blank)], ['a length missing', link(project, 'L01', { lengthM: undefined })], ['a size missing', link(project, 'L01', { csaMm2: undefined })], ['intakes of two voltages', grids(project, (i) => (i ? { kv: 33 } : {}))]])('%s: no minimum, never a pass', (_name, p) => {
    expect(minFaultAtBoardKa(p, 'MDB-01')).toBeUndefined();
    expect(minImpedanceToBoard(p, 'MDB-01').missing).toContain('no minimum MV fault level');
    expect(meshLevelNote(p)).toContain('not checked');
    const earth = evaluateEarthingAll(p).filter((r) => r.feeder.boardId === 'MDB-01');
    expect(earth.length).toBeGreaterThan(0);
    for (const r of earth) { expect(r.sourceMissing).toContain('no minimum MV fault level'); expect(r.disconnection).not.toBe('ok'); }
    expect(scBus(p, 'MDB-01')!.ikMaxKa).toBeGreaterThan(0);
    expect(Number.isFinite(scBus(p, 'MDB-01')!.ikMinKa)).toBe(false);
    expect(mvMinNetworkText(p)).not.toContain('MV network on its minimum fault level (');
  });
  it('the report sentence names the level at the RMU', () => {
    expect(mvMinNetworkText(project)).toContain('the level at the RMU, the lowest of one outage');
  });
});

describe('M3, M4', () => {
  it('a changed link marks the studies out of date', () => {
    for (const study of ['fault', 'sizing'] as const) {
      const was = fingerprint(project, study);
      expect(fingerprint(link(project, 'L01', { lengthM: 999 }), study)).not.toBe(was);
      expect(fingerprint(setMvLinksParallel(project, false), study)).not.toBe(was);
    }
  });
  it('the short circuit study takes the mesh minimum with its own X/R', () => {
    for (const id of ['MDB-01', 'MDB-04']) expect(scBus(project, id)!.ikMinKa).toBeCloseTo(minFaultAtBoardKa(project, id)!, 3);
  });
});

describe('M5: transformers coupled on their LV side and fed from two mesh RMUs', () => {
  const p = tied(project);
  const each = (id: string) => zOf(minImpedanceToBoard(project, id).z);
  it('the minimum is that of the mesh between the two RMUs, below the two taken apart', () => {
    const z = zOf(minImpedanceToBoard(p, 'MDB-01').z);
    expect(z).toBeGreaterThan(1.02 * 1 / (1 / each('MDB-01') + 1 / each('MDB-05')));
    expect(minFaultAtBoardKa(p, 'MDB-01')).toBeCloseTo(37.3, 1);
    expect(scBus(p, 'MDB-01')!.ikMinKa).toBeCloseTo(37.3, 1);
    expect(maxKa(p, 'MDB-01')).toBeCloseTo(46.84, 1);
  });
  it('two spurs from intakes of their own: with one link out the other transformer feeds the bar alone', () => {
    const own = (q: Project): Project => ({ ...q, mvLinks: q.mvLinks!.filter((l) => l.name === 'L01' || l.name === 'L12') });
    const other = own(project).boards.find((b) => b.rmu === 'RMU-07')!.id;
    const pair: Project = { ...own(project), ties: [{ id: 'BC', a: 'MDB-01', b: other, closed: true, ratingA: 1600 }] };
    const one = (id: string) => zOf(minImpedanceToBoard(own(project), id).z);
    expect(zOf(minImpedanceToBoard(pair, 'MDB-01').z)).toBeCloseTo(Math.max(one('MDB-01'), one(other)), 8);
  });
});

describe('S and minor items', () => {
  it('S1: an RMU named like an intake keeps its own level', () => {
    const p = JSON.parse(JSON.stringify(project).split('"RMU-01"').join('"IN-1"')) as Project;
    const m = mvMesh(p)!;
    expect(m.rmus.find((r) => r.name === 'IN-1')!.maxKa).toBeCloseTo(24, 1);
    expect(m.intakes.find((i) => i.name === 'IN-1')!.maxKa).toBeCloseTo(mvMesh(project)!.intakes[0].maxKa!, 6);
  });
  it('S2: no tick where nothing was worked', () => {
    const p = link(project, 'L01', { lengthM: undefined }), m = mvMesh(p)!;
    for (const r of m.rmus) expect(r.status.text, r.name).not.toBe('✓');
    for (const l of m.links) expect(l.status.text).not.toBe('✓');
    expect(m.rmus[1].status.text).toMatch(/^— |not checked/);
    expect(rmuChecks(p).find((c) => c.rmu === 'RMU-03')!.checks.map((c) => c.label)).toContain('Short-time rating not checked');
  });
  it('S3, S4: the failed intake switchboard is in the checks and in the reports', () => {
    const checks = mvSourceChecks(project).find((c) => c.gridId === 'IN-2')!.checks;
    expect(checks).toEqual([expect.objectContaining({ label: 'MV switchgear', status: 'bad' })]);
    const report = mvMeshFaultReport(project)!;
    expect(report.tables.map((t) => t.title!.split(' —')[0])).toEqual(['MESH RMUs: FAULT LEVEL', 'MV INTAKE SWITCHBOARDS']);
    expect(JSON.stringify(report.tables[1].rows[1])).toContain('FAIL');
    expect(report.statuses).toContain('bad');
    expect(mvSourceChecks({ ...project, mvLinks: undefined })).toEqual([]);
  });
  it('S5: incomer and upstream pairs are not graded on a mesh', () => {
    const relay = { pickupA: 400, curve: 'SI' as const, tms: 0.2 };
    const p = grids(project, () => ({ incomerRelay: relay, upstreamRelay: relay }));
    const rows = mvGradingChains({ ...p, rmus: p.rmus!.map((r) => ({ ...r, tOff: 'vcb' as const, relay: { pickupA: 80, curve: 'SI' as const, tms: 0.1 } })) })[0].checks;
    expect(rows.filter((c) => c.label.startsWith('G4 Grading')).map((c) => [c.value, c.status])).toEqual([['not graded on a mesh', 'warn'], ['not graded on a mesh', 'warn']]);
  });
  it('S6: a 33 kV mesh with an 11 kV grid first in the list', () => {
    const k33 = grids(project, () => ({ kv: 33 }));
    const p: Project = { ...k33, gridSources: [{ id: 'G0', name: 'Other', kv: 11, faultKa: 20 }, ...k33.gridSources!] };
    const board = p.boards.find((b) => b.id === 'MDB-01')!;
    expect(gridKv(p, board)).toBe('33');
    expect(rmuLabel(p, 'RMU-01')).toContain('33 kV');
    expect(buildMeshRmuSheet(p)!.groups![1].title).toContain('VOLTAGE % of 33 kV');
    expect(supplyFor(p, board, 'max')!.kv).toBe(33);
  });
  it('S7, S8: a copied network keeps its links; the external engine says it leaves them out', () => {
    const copy = copyNetwork({ ...project, mvLinks: undefined }, project);
    expect([copy.mvLinks, copy.mvLinksParallel]).toEqual([project.mvLinks, project.mvLinksParallel]);
    expect(exportDss(project).warnings[0]).toContain('MV mesh');
    expect(exportDss({ ...project, mvLinks: undefined }).warnings.join()).not.toContain('MV mesh');
  });
  it('S10: a blank end is asked for', () => {
    const p = link(project, 'L11', { to: '' });
    expect(mvMesh(p)!.links[10].status.text).toBe('L11: pick TO');
    expect(buildMvLinkSheet(p)!.data[10].slice(-1)[0]).toBe('L11: pick TO');
    expect(mvMesh(link(project, 'L11', { from: '', to: '' }))!.links[10].status.text).toBe('L11: pick FROM and TO');
  });
  it('an intake linked to itself, and one message for an RMU on a loop', () => {
    expect(mvMesh(link(project, 'L01', { to: project.mvLinks![0].from }))!.links[0].status.text).toBe('L01: FROM and TO are the same intake');
    const p: Project = { ...project, mvLoops: [{ id: 'R', name: 'Ring', sourceId: 'IN-1' }], rmus: project.rmus!.map((r) => (r.name === 'RMU-04' ? { ...r, loopId: 'R' } : r)) };
    const texts = meshLevels(p)!.messages.map((m) => m.text);
    expect(texts.length).toBe(new Set(texts).size);
    expect(texts.filter((t) => t.includes('RMU-04'))).toHaveLength(1);
  });
  it('an outage that does not converge is named and only it left out', () => {
    for (let scale = 2; scale < 60; scale += 1) {
      const p: Project = { ...project, mvLinks: project.mvLinks!.map((l) => ({ ...l, lengthM: l.lengthM! * scale })) };
      const m = mvMesh(p)!, said = m.messages.find((x) => x.text.startsWith('Load flow does not converge with'));
      if (!said) continue;
      expect(said.text).toContain('left out of the worst figures');
      expect(m.links[0].normalA).toBeGreaterThan(0);
      return;
    }
    throw new Error('no case with a single outage that does not converge');
  });
  it('a file with too many links is read up to the limit, and said', () => {
    const p: Project = { ...project, mvLinks: Array.from({ length: MAX_LINKS + 5 }, (_, i) => ({ ...project.mvLinks![0], name: `X${i}` })) };
    const read = parseProject(JSON.stringify(p), 'mesh.lvds');
    expect(mvLinksOf(read)).toHaveLength(MAX_LINKS);
    expect(meshLevels(read)!.messages[0].text).toContain(`Only the first ${MAX_LINKS} links`);
  });
  it('links under 3 m settle', () => {
    for (const lengthM of [2.9, 1, 0.1]) {
      const p = link(project, 'L01', { lengthM }), m = mvMesh(p)!;
      expect(m.messages.filter((x) => x.level === 'error' && x.text.includes('converge'))).toEqual([]);
      expect(m.links[0].normalA).toBeGreaterThan(0);
    }
  });
  it('the intake table of the sheet gives a reason where nothing was checked', () => {
    expect(buildMeshIntakeSheet(link(project, 'L01', { lengthM: undefined }))!.data[1].slice(-1)[0]).toMatch(/^— not checked: L01/);
  });
});

/** The sample with a 33 kV mesh of its own listed first: one new intake and RMU, its link before or after the others. */
const with33 = (first: boolean, p: Project = project): Project => {
  const extra: MvLink = { ...p.mvLinks![0], name: 'H1', from: 'grid:H', to: 'RMU-H' };
  return { ...p, gridSources: [{ ...p.gridSources![0], id: 'H', name: 'High intake', kv: 33 }, ...p.gridSources!], rmus: [...p.rmus!, { name: 'RMU-H', config: 'VT' }], mvLinks: first ? [extra, ...p.mvLinks!] : [...p.mvLinks!, extra] };
};

describe('round 2', () => {
  it.each([true, false])('a coupled group is referred from its own mesh, 33 kV link first: %s', (first) => {
    const p = tied(with33(first));
    expect(minFaultAtBoardKa(p, 'MDB-01')).toBeCloseTo(37.3, 1);
    expect(scBus(p, 'MDB-01')!.ikMinKa).toBeCloseTo(37.3, 1);
    // And a pair on the 33 kV mesh is referred from 33 kV.
    const high = (q: Project): Project => ({ ...q, gridSources: q.gridSources!.map((g) => ({ ...g, kv: 33 })) });
    const other = { ...high(project), gridSources: [{ id: 'L', name: 'Low intake', kv: 11, faultKa: 20 }, ...high(project).gridSources!], rmus: [...project.rmus!, { name: 'RMU-L', config: 'VT' }] };
    const low: MvLink = { ...project.mvLinks![0], name: 'N1', from: 'grid:L', to: 'RMU-L' };
    const both = tied({ ...other, mvLinks: first ? [low, ...project.mvLinks!] : [...project.mvLinks!, low] });
    expect(minFaultAtBoardKa(both, 'MDB-01')).toBeCloseTo(minFaultAtBoardKa(tied(high(project)), 'MDB-01')!, 6);
  });
  it.each(['one', 'two'])('a mesh board tied to an ordinary one, %s cut off by one outage: the ordinary transformer alone', (count) => {
    // RMU-01 and RMU-03 hang on the North intake; RMU-02 is on the South grid with no link.
    const links = count === 'one' ? ['L01'] : ['L01', 'L02'];
    const p: Project = { ...project, mvLinks: project.mvLinks!.filter((l) => links.includes(l.name)), rmus: project.rmus!.map((r) => (r.name === 'RMU-02' ? { ...r, sourceId: 'IN-2' } : r)) };
    const mine = count === 'one' ? ['MDB-01'] : ['MDB-01', 'MDB-03'];
    const pair: Project = { ...p, ties: mine.map((b) => ({ id: `BC-${b}`, a: 'MDB-02', b, closed: true, ratingA: 1600 })) };
    const alone = minFaultAtBoardKa(p, 'MDB-02')!;
    expect(minFaultAtBoardKa(pair, 'MDB-02')).toBeCloseTo(alone, 6);
    // Against the study's own figure for that transformer alone (a plain grid's minimum is read a little differently there).
    expect(scBus(pair, 'MDB-01')!.ikMinKa).toBeCloseTo(scBus(p, 'MDB-02')!.ikMinKa, 3);
    expect(scBus(pair, 'MDB-01')!.ikMaxKa).toBeGreaterThan(1.5 * alone);
  });
  it('a mesh board on one link tied to an ordinary one whose supply is off keeps its own minimum', () => {
    const p: Project = { ...project, mvLinks: project.mvLinks!.filter((l) => l.name === 'L01'), rmus: project.rmus!.map((r) => (r.name === 'RMU-02' ? { ...r, sourceId: 'IN-2' } : r)) };
    const pair: Project = { ...p, ties: [{ id: 'BC', a: 'MDB-02', b: 'MDB-01', closed: true, ratingA: 1600 }] };
    const alone = minFaultAtBoardKa(p, 'MDB-01')!;
    expect(alone).toBeGreaterThan(15);
    const off = grids(pair, (i) => (i ? { off: true } : {}));
    expect(minFaultAtBoardKa(off, 'MDB-01')).toBeCloseTo(alone, 3);
    expect(scBus(off, 'MDB-01')!.ikMinKa).toBeCloseTo(alone, 1);
    // The ordinary board itself not running: the study keeps the mesh minimum too.
    const stopped: Project = { ...pair, boards: pair.boards.map((b) => (b.id === 'MDB-02' ? { ...b, supplyOff: true } : b)) };
    expect(scBus(stopped, 'MDB-01')!.ikMinKa).toBeCloseTo(alone, 1);
  });
  it('two meshes of different kV: the voltage heading names no one of them', () => {
    expect(buildMeshRmuSheet(with33(true))!.groups![1].title).toContain('VOLTAGE % of nominal');
    expect(buildMeshRmuSheet(project)!.groups![1].title).toContain('VOLTAGE % of 11 kV');
  });
  it('the report wording', () => {
    expect(mvMinNetworkText(project)).not.toMatch(/\.$/);
    const lf = mvMeshReport(project)!;
    expect(lf.method[0]).toContain('MV cable R at 90 °C');
    expect(JSON.stringify([lf.tables, mvMeshFaultReport(project)!.tables])).not.toContain('"OK"');
    expect(JSON.stringify(mvMeshFaultReport(project)!.tables)).toContain('"PASS"');
    expect(meshCoupledNote(tied(project))).toContain('one transformer alone');
    expect(meshCoupledNote(project)).toBeUndefined();
  });
  it('a fault point on a mesh RMU gives its minimum, and says which level is missing', () => {
    const at = (p: Project) => faultPointResults({ ...p, faultPoints: [{ id: 'F1', rmuName: 'RMU-01' }] })[0];
    expect(at(project).ikMinKa).toBeCloseTo(8.69, 2);
    const blanked = at(grids(project, (i) => (i ? blank : {})));
    expect(blanked.problem).toContain('IN-2: fault level not entered');
    expect(blanked.problem).not.toContain('no MV supply fault level is entered');
  });
});
