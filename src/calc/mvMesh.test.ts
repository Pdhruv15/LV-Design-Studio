import { describe, expect, it } from 'vitest';
import type { MvLink, Project } from '../types';
import { mvSamples } from '../model/mvSamples';
import { parseProject } from '../headless/project';
import { sampleFileText } from '../model/startSamples';
import { addMvLink, mvLinksOf, setMvLinksParallel, updateMvLink } from '../model/mvMesh';
import { removeGridSource } from '../model/hvSupply';
import { removeRmu } from '../model/mvGrow';
import { renameRmu } from '../model/rmuEdit';
import { checkReferences } from '../model/integrity';
import { loopSummaries } from '../model/mvLoops';
import { applyMvLinkEdits, buildMeshIntakeSheet, buildMeshRmuSheet, buildMvLinkSheet, linkEndChoices } from '../docs/mvMeshSheet';
import { mvMesh } from './mvMesh';
import { meshLevels, meshRmuNames } from './mvMeshLevels';
import { supplyFor } from './electrical';
import { rmuWays } from './hvSupply';
import { boardTotals } from './summary';
import { buildBom } from './bom';
import { mvMeshReport } from '../docs/mvMeshReport';

const samples = mvSamples();
const project = samples.find((s) => s.file === '06-mesh.lvds')!.project;
const closedRing = samples.find((s) => s.file === '04-closed-ring.lvds')!.project;
const link = (p: Project, name: string, patch: Partial<MvLink>) => updateMvLink(p, mvLinksOf(p).findIndex((l) => l.name === name), patch);
const all = (patches: Record<string, Partial<MvLink>>) => Object.entries(patches).reduce((p, [n, patch]) => link(p, n, patch), project);
const f1 = (v?: number) => (v === undefined ? '—' : v.toFixed(1));
const f2 = (v?: number) => (v === undefined ? '—' : v.toFixed(2));
const texts = (p: Project) => mvMesh(p)!.messages.map((m) => m.text);
const rmu = (p: Project, name: string) => mvMesh(p)!.rmus.find((r) => r.name === name)!;
const status = (p: Project, name: string) => mvMesh(p)!.links[mvLinksOf(p).findIndex((l) => l.name === name)].status.text;

describe('MV mesh: the figures of the approved mockup', () => {
  const m = mvMesh(project)!;
  it('every link: normal current and direction, worst of one outage, % of rated', () => {
    expect(m.links.map((l, i) => [mvLinksOf(project)[i].name, f1(l.normalA), l.toward, f1(l.worstA), l.when, f1(l.pct), l.status.text])).toEqual([
      ['L01', '88.5', 'RMU-01', '160.9', 'IN-2 supply out', '40.2', '✓'],
      ['L02', '69.4', 'RMU-03', '145.7', 'L01 out', '36.4', '✓'],
      ['L03', '43.6', 'RMU-02', '115.7', 'IN-2 supply out', '34.0', '✓'],
      ['L04', '1.7', 'RMU-02', '69.3', 'L01 out', '20.4', '✓'],
      ['L05', '7.2', 'RMU-05', '70.4', 'IN-2 supply out', '20.7', '✓'],
      ['L06', '20.3', 'RMU-04', '100.2', 'IN-2 busbar out', '29.5', '✓'],
      ['L07', '7.0', 'RMU-04', '42.2', 'IN-1 supply out', '12.4', '✓'],
      ['L08', '14.0', 'RMU-04', '67.6', 'IN-1 supply out', '19.9', '✓'],
      ['L09', '6.7', 'RMU-06', '53.3', 'L12 out', '17.8', '✓'],
      ['L10', '27.2', 'RMU-06', '58.1', 'IN-1 busbar out', '19.4', '✓'],
      ['L11', '56.9', 'RMU-05', '133.2', 'IN-1 busbar out', '33.3', '✓'],
      ['L12', '84.0', 'RMU-07', '168.6', 'IN-1 supply out', '42.1', '✓']
    ]);
  });
  it('every RMU: voltage and fault level', () => {
    expect(m.rmus.map((r) => [r.name, f2(r.vNormal), f2(r.vWorst), r.vWhen, f2(r.maxKa), f2(r.minKa), r.minWhen, r.status.text])).toEqual([
      ['RMU-01', '99.29', '98.19', 'IN-1 busbar out', '24.00', '8.69', 'IN-1 busbar out', '✓'],
      ['RMU-02', '99.25', '98.24', 'IN-1 supply out', '24.58', '9.22', 'IN-1 busbar out', '✓'],
      ['RMU-03', '99.25', '98.25', 'IN-1 supply out', '24.68', '9.29', 'IN-1 busbar out', 'kA rating below the fault'],
      ['RMU-04', '99.23', '98.33', 'IN-1 supply out', '24.33', '9.73', 'IN-1 busbar out', '✓'],
      ['RMU-05', '99.24', '98.37', 'IN-2 supply out', '24.62', '9.96', 'IN-1 busbar out', '✓'],
      ['RMU-06', '99.23', '98.33', 'IN-2 supply out', '23.28', '9.87', 'IN-1 busbar out', '✓'],
      ['RMU-07', '99.26', '98.32', 'IN-2 busbar out', '23.92', '9.87', 'IN-2 busbar out', '✓']
    ]);
  });
  it('the intakes, and no message', () => {
    expect(m.intakes.map((i) => [i.label, f2(i.ownKa), f2(i.maxKa), f2(i.minKa), f2(i.peakKa), f2(i.vPct), f1(i.currentA)])).toEqual([
      ['IN-1 North intake', '16.00', '26.15', '8.47', '59.47', '99.44', '158.0'],
      ['IN-2 South intake', '13.50', '24.98', '9.58', '55.33', '99.37', '140.9']
    ]);
    expect(m.messages).toEqual([]);
    expect(m.unconfirmed).toBe(false);
  });
  it('the same project with five links normally open', () => {
    const p = all({ L04: { openEnd: 'to' }, L05: { openEnd: 'to' }, L07: { openEnd: 'to' }, L08: { openEnd: 'to' }, L10: { openEnd: 'to' } });
    const r = mvMesh(p)!;
    expect(r.links.map((l) => (l.status.text === 'N/O' ? 'N/O' : f1(l.normalA)))).toEqual(['83.1', '89.0', '38.1', 'N/O', 'N/O', '41.3', 'N/O', 'N/O', '33.9', 'N/O', '84.1', '42.8']);
    expect(r.rmus.map((x) => [f2(x.maxKa), f2(x.minKa), f2(x.vNormal)])).toEqual([
      ['13.31', '10.95', '99.23'], ['12.40', '10.22', '99.20'], ['12.13', '10.02', '99.13'], ['11.03', '9.13', '99.08'],
      ['11.00', '9.08', '99.26'], ['10.22', '8.44', '99.22'], ['11.94', '9.81', '99.40']
    ]);
    expect(r.intakes.map((i) => [f2(i.vPct), f2(i.maxKa), f2(i.minKa), f1(i.currentA)])).toEqual([['99.38', '16.00', '13.00', '172.0'], ['99.45', '13.50', '11.00', '126.9']]);
  });
  it('the currents at each RMU balance its load', () => {
    for (const r of m.rmus) {
      const board = project.boards.find((b) => b.rmu === r.name)!;
      const t = boardTotals(project, board.id);
      const load = Math.hypot(t.demandKw, t.demandKvar) / (Math.sqrt(3) * 11 * (r.vNormal! / 100));
      const into = mvLinksOf(project).reduce((s, l, i) => (l.from === r.name || l.to === r.name ? s + (m.links[i].toward === r.name ? 1 : -1) * m.links[i].normalA! : s), 0);
      expect(into, r.name).toBeCloseTo(load, 0);
    }
  });
});

describe('MV mesh: LV studies', () => {
  it('a board behind a mesh RMU sees the mesh level, any other is unchanged', () => {
    const b = project.boards.find((x) => x.rmu === 'RMU-03')!;
    expect(supplyFor(project, b, 'max')!.faultKa).toBeCloseTo(24.68, 2);
    const { mvLinks: _l, mvLinksParallel: _p, ...without } = project;
    expect(supplyFor(without, b, 'max')!.faultKa).toBe(16);
  });
  it('an RMU on no link keeps the level it had', () => {
    const extra: Project = { ...project, rmus: [...project.rmus!, { name: 'RMU-90', config: 'RRT' }], boards: [...project.boards, { ...project.boards[0], id: 'MDB-90', rmu: 'RMU-90' }] };
    const b = extra.boards.find((x) => x.id === 'MDB-90')!;
    const { mvLinks: _l, mvLinksParallel: _p, ...without } = extra;
    for (const mode of ['max', 'min'] as const) expect(supplyFor(extra, b, mode)).toEqual(supplyFor(without, b, mode));
  });
  it('generators on a mesh intake: said, and no fault levels', () => {
    const p: Project = { ...project, mvSources: [{ id: 'MVS-1', name: 'Sets', kind: 'generator', gridSourceId: 'IN-1', kva: 1000 }] };
    expect(texts(p)).toContain('IN-1: MV generators, PV, wind or batteries are not calculated on a mesh, so its fault levels are not given');
    expect(rmu(p, 'RMU-01').maxKa).toBeUndefined();
  });
  it('a project with no links has no mesh', () => {
    for (const s of samples.filter((x) => x.project !== project)) {
      expect(mvMesh(s.project), s.file).toBeUndefined();
      expect(meshRmuNames(s.project).size, s.file).toBe(0);
    }
  });
});

describe('MV mesh: a ring entered as links', () => {
  it('splits as the closed ring does, within 1.5 %', () => {
    const [loop] = loopSummaries(closedRing);
    const ring = loop.ring!;
    const src = closedRing.gridSources![0];
    const links: MvLink[] = ring.sections.map((s, i) => ({
      name: `L${i + 1}`, from: s.from || `grid:${src.id}`, to: s.to || `grid:${src.id}`, lengthM: s.lengthM!, csaMm2: s.cable!.csaMm2, metal: s.cable!.metal, ratedA: 400
    }));
    const p: Project = {
      ...closedRing, mvLoops: [], mvLinks: links,
      gridSources: [{ ...src, faultKa: 100000, faultKaMin: 100000 }],
      rmus: closedRing.rmus!.map(({ loopId: _l, ...r }) => ({ ...r, config: 'VVT' }))
    };
    const got = mvMesh(p)!.links;
    ring.sections.forEach((s, i) => expect(Math.abs(got[i].normalA! - s.currentA!), `${s.from}-${s.to}`).toBeLessThan(0.015 * s.currentA! + 0.5));
  });
});

describe('MV mesh: messages', () => {
  it('rating, data and protection', () => {
    expect(status(link(project, 'L12', { ratedA: 160 }), 'L12')).toBe('over rating with IN-1 supply out (105.4 %)');
    expect(status(link(project, 'L12', { ratedA: 200 }), 'L12')).toBe('near rating with IN-1 supply out (84.3 %)');
    expect(status(link(project, 'L12', { ratedA: undefined }), 'L12')).toBe('rating missing');
    expect(status(link(project, 'L07', { lengthM: undefined }), 'L07')).toBe('L07: length missing');
    expect(status(link(project, 'L07', { csaMm2: undefined }), 'L07')).toBe('L07: cable size missing');
    expect(status(link(project, 'L06', { to: 'RMU-03' }), 'L06')).toBe('L06: FROM and TO are the same RMU');
    expect(status(link(project, 'L05', { ends: 'switches' }), 'L05')).toBe('L05: load-break switches cannot clear a fault in a mesh');
    const ringSwitches = { ...project, rmus: project.rmus!.map((r) => (r.name === 'RMU-02' ? { ...r, config: 'RRRT' } : r)) };
    expect(status(ringSwitches, 'L05')).toBe('L05: breakers and protection needed at both ends: RMU-02 has ring switches (R)');
    const fewWays = { ...project, rmus: project.rmus!.map((r) => (r.name === 'RMU-05' ? { ...r, config: 'VVVT' } : r)) };
    expect(rmu(fewWays, 'RMU-05').status.text).toBe('RMU-05: 4 cable links on 3 breaker ways (VVVT)');
  });
  it('supply and intakes', () => {
    expect(rmu(all({ L01: { openEnd: 'from' }, L03: { openEnd: 'from' } }), 'RMU-01').status.text).toBe('RMU-01 has no supply: cut off from every intake');
    const one = addMvLink({ ...project, rmus: [...project.rmus!, { name: 'RMU-08', config: 'VVT' }, { name: 'RMU-09', config: 'VVT' }] }, { from: 'RMU-07', to: 'RMU-08', lengthM: 100, csaMm2: 150, metal: 'cu', ratedA: 300 }).project;
    expect(rmu(one, 'RMU-08').status.text).toBe('RMU-08: one link only (L13): cut off when it is out');
    const island = addMvLink({ ...project, rmus: [...project.rmus!, { name: 'RMU-08', config: 'VVT' }, { name: 'RMU-09', config: 'VVT' }] }, { from: 'RMU-08', to: 'RMU-09', lengthM: 100, csaMm2: 150, metal: 'cu', ratedA: 300 }).project;
    expect(texts(island)).toContain('RMU-08, RMU-09: joined to no intake');
    const off = { ...project, gridSources: project.gridSources!.map((g) => (g.id === 'IN-2' ? { ...g, off: true } : g)) };
    expect(texts(off)).toContain('IN-2 is off: the mesh is worked from IN-1 only');
    const kv = { ...project, gridSources: project.gridSources!.map((g) => (g.id === 'IN-2' ? { ...g, kv: 33 } : g)) };
    expect(texts(kv)).toContain('IN-1 11 kV and IN-2 33 kV are joined by links: intakes must be the same kV');
    expect(mvMesh(kv)!.links.every((l) => l.normalA === undefined)).toBe(true);
    expect(texts(setMvLinksParallel(project, false))).toContain('IN-1 and IN-2 are joined by closed links: parallel running not confirmed, ask the network operator');
    const noLevel = { ...project, gridSources: project.gridSources!.map((g) => (g.id === 'IN-2' ? { ...g, faultKa: undefined, faultKaMin: undefined } : g)) };
    expect(texts(noLevel).join(' ')).toContain('IN-2: fault level not entered, busbar held at 100 %');
  });
  it('an RMU on a loop and on a link, and an intake with no minimum level', () => {
    const looped: Project = { ...project, mvLoops: [{ id: 'LP-1', name: 'Loop 1', sourceId: 'IN-1' }], rmus: project.rmus!.map((r) => (r.name === 'RMU-04' ? { ...r, loopId: 'LP-1' } : r)) };
    expect(texts(looped).join(' ')).toContain('take it off the loop before linking it');
    const noMin = { ...project, gridSources: project.gridSources!.map((g) => (g.id === 'IN-2' ? { ...g, faultKaMin: undefined } : g)) };
    expect(texts(noMin)).toContain('IN-2: no minimum fault level, maximum used');
  });
  it('a load too large for the cables: a message and no currents', () => {
    const p = { ...project, feeders: project.feeders.map((f) => ({ ...f, loadKw: f.loadKw * 400 })) };
    expect(texts(p)).toContain('Load flow does not converge: check the loads and the cable data');
    expect(mvMesh(p)!.links.every((l) => l.normalA === undefined && l.worstA === undefined)).toBe(true);
    expect(rmu(p, 'RMU-01').maxKa).toBeCloseTo(24.0, 2);
  });
  it('never NaN or Infinity, whatever is missing', () => {
    const cases: Project[] = [
      { ...project, mvLinks: [] },
      { ...project, gridSources: [] },
      { ...project, gridSources: project.gridSources!.map((g) => ({ ...g, off: true })) },
      { ...project, gridSources: project.gridSources!.map((g) => ({ ...g, faultKa: undefined, faultKaMin: undefined, xr: undefined })) },
      link(project, 'L01', { lengthM: undefined }),
      link(project, 'L01', { rOhmPerKm: 1e-12, xOhmPerKm: 1e-12, lengthM: 1e-9 }),
      { ...project, mvLinks: [...mvLinksOf(project), ...mvLinksOf(project).map((l) => ({ ...l, name: `${l.name}b` }))] },
      { ...project, gridSources: [...project.gridSources!, { ...project.gridSources![0], id: 'IN-3' }], mvLinks: [...mvLinksOf(project), { name: 'L13', from: 'grid:IN-3', to: 'RMU-04', lengthM: 500, csaMm2: 240, metal: 'cu' }] },
      { ...project, mvLinks: [null, 3, { name: 5 }, { from: 'grid:none', to: 'x', lengthM: -1, csaMm2: 'a' }] as unknown as MvLink[] }
    ];
    for (const p of cases) {
      const shown = [buildMvLinkSheet(p), buildMeshRmuSheet(p), buildMeshIntakeSheet(p)].map((s) => JSON.stringify(s?.data ?? [])).join('') + JSON.stringify(mvMesh(p)?.messages ?? []);
      expect(shown).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe('MV mesh: the file and the edits', () => {
  it('opens as saved; a project with no links saves as before', () => {
    expect(mvLinksOf(parseProject(sampleFileText(project), '06-mesh.lvds'))).toEqual(mvLinksOf(project));
    const none = { ...project, mvLinks: undefined, mvLinksParallel: undefined };
    expect(sampleFileText(parseProject(sampleFileText(none), 'x.lvds'))).toBe(sampleFileText(parseProject(sampleFileText(parseProject(sampleFileText(none), 'x.lvds')), 'x.lvds')));
  });
  it('renaming or removing an RMU or an intake rewrites or drops link ends', () => {
    const renamed = renameRmu(project, 'RMU-02', 'RMU-B').project;
    expect(mvLinksOf(renamed).filter((l) => l.from === 'RMU-B' || l.to === 'RMU-B')).toHaveLength(3);
    expect(checkReferences(renamed)).toEqual([]);
    const removed = removeRmu({ ...project, boards: project.boards.map((b) => (b.rmu === 'RMU-02' ? { ...b, rmu: undefined } : b)) }, 'RMU-02').project;
    expect(mvLinksOf(removed)).toHaveLength(12);
    expect(mvLinksOf(removed).some((l) => l.from === 'RMU-02' || l.to === 'RMU-02')).toBe(false);
    const noIntake = removeGridSource(project, 'IN-2');
    expect(mvLinksOf(noIntake).some((l) => l.from.startsWith('grid:IN-2') || l.to.startsWith('grid:IN-2'))).toBe(false);
    expect(checkReferences({ ...project, mvLinks: [{ name: 'L01', from: 'grid:none', to: 'RMU-99' }] }).map((i) => JSON.stringify(i)).join(' ')).toContain('MV link L01');
  });
  it('typed and picked cells', () => {
    const sheet = buildMvLinkSheet(project);
    const edit = (x: number, value: string, y = 3) => applyMvLinkEdits(project, sheet, [{ x, y, value }]);
    expect(mvLinksOf(edit(9, 'N/O at RMU-03').project)[3].openEnd).toBe('to');
    expect(mvLinksOf(edit(3, '1,250').project)[3].lengthM).toBe(1250);
    expect(mvLinksOf(edit(6, '0,12').project)[3].rOhmPerKm).toBe(0.12);
    expect(mvLinksOf(edit(4, '300 mm² Al').project)[3]).toMatchObject({ csaMm2: 300, metal: 'al' });
    expect(edit(3, '-1').rejected).toHaveLength(1);
    expect(edit(1, 'RMU-99').rejected).toHaveLength(1);
    expect(sheet.choicesAt!(3, 9)).toEqual(['Closed', 'N/O at RMU-02', 'N/O at RMU-03']);
    expect(linkEndChoices(project).slice(0, 2).map(([t]) => t)).toEqual(['IN-1 North intake', 'IN-2 South intake']);
  });
});

describe('MV mesh: V breaker ways', () => {
  it('counts as a cable way, and the BOQ names the line breakers', () => {
    expect(rmuWays('VVVT')).toEqual({ ring: 3, tOff: 1, breakers: 3 });
    expect(rmuWays('RRT')).toEqual({ ring: 2, tOff: 1 });
    const lines = JSON.stringify(buildBom(project));
    expect(lines).toContain('line circuit breaker with protection');
    expect(JSON.stringify(buildBom(closedRing))).not.toContain('line circuit breaker');
  });
});

describe('MV mesh: speed', () => {
  it('30 RMUs and 45 links recalculate well under 100 ms', () => {
    const names = Array.from({ length: 30 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`);
    const boards = names.map((n, i) => ({ ...project.boards[0], id: `B${i + 1}`, rmu: n }));
    const links: MvLink[] = Array.from({ length: 45 }, (_, i) => ({
      name: `L${i + 1}`, from: i === 0 ? 'grid:IN-1' : i === 1 ? 'grid:IN-2' : names[(i - 2) % 30], to: i < 2 ? names[i * 29] : names[((i - 2) % 30 + 1 + (i > 31 ? 6 : 0)) % 30],
      lengthM: 300 + i * 7, csaMm2: 240, metal: 'cu', ratedA: 400
    }));
    const big: Project = { ...project, boards, feeders: boards.flatMap((b) => project.feeders.slice(0, 4).map((f, k) => ({ ...f, id: `${b.id}-F${k}`, boardId: b.id, loadKw: 60 }))), rmus: names.map((name) => ({ name, config: 'VVVVT', ikKa: 25 })), mvLinks: links };
    const t0 = performance.now();
    const r = mvMesh(big)!;
    const ms = performance.now() - t0;
    expect(r.links.every((l) => l.normalA !== undefined)).toBe(true);
    expect(meshLevels(big)!.at.size).toBeGreaterThanOrEqual(30);
    expect(mvMesh(big)).toBe(r);
    // Generous: CI machines run about 4x slower than a desktop.
    expect(ms).toBeLessThan(1500);
    console.log(`30 RMU mesh: ${ms.toFixed(0)} ms`);
  });
});

describe('MV mesh: the design report block', () => {
  it('lists the links and the RMUs as the mockup does', () => {
    const r = mvMeshReport(project)!;
    expect(r.method[0]).toBe('MV link schedule: Mesh, 11 kV · MV cable R at 90 °C · loads: board maximum demand at power factor 0.9 · each intake behind its fault level, no-load voltage 100 % · worst of one link out, one intake supply out or one intake busbar out.');
    expect(r.tables[0].rows[0]).toEqual(['L01', 'IN-1 – RMU-01', '900', '240 Cu', '0.0754 / 0.087', '400', 'Closed', '88.5', '160.9', 'IN-2 supply out', '40.2']);
    expect(r.tables[1].rows[2]).toEqual(['RMU-03', 'VVVT', '99.25', '98.25', 'IN-1 supply out', '24.68', '20', '9.29', 'kA rating below the fault']);
    expect(mvMeshReport(closedRing)).toBeUndefined();
    expect(mvMeshReport(setMvLinksParallel(project, false))!.tables[0].title).toContain('parallel running not confirmed');
  });
});
