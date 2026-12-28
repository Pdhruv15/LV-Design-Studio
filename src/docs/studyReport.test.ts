import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { islandSample } from '../model/islandSample';
import { runCalculations } from '../calc/runs';
import { boardSummary } from '../calc/summary';
import { buildSection, buildStudyReportHtml, drawingProject, scopeOf, scopeText, STUDIES, type CalcData } from './studyReport';
import { buildStudyWorkbook } from './studyWorkbook';
import { buildReportHtml, calcReportSections } from './calcReport';
import { fig } from './report';

const run = runCalculations(sampleProject);
const data: CalcData = { project: run.project, results: run.results, earthing: run.earthing, selectivity: run.selectivity };
const sub = sampleProject.boards.find((b) => b.upstreamId && sampleProject.boards.some((c) => c.upstreamId === b.id))!; // a board with sub-boards

describe('study reports for part of the network', () => {
  it('scope: nothing ticked = whole installation; a board with or without what is below it', () => {
    expect(scopeOf(sampleProject, { boards: [], downstream: true }).all).toBe(true);
    const down = scopeOf(sampleProject, { boards: [sub.id], downstream: true });
    const below = sampleProject.boards.filter((b) => b.upstreamId === sub.id).map((b) => b.id);
    expect([...down.ids].sort()).toEqual([sub.id, ...below].sort());
    expect(down.roots.map((b) => b.id)).toEqual([sub.id]);
    expect(down.incomers.map((f) => f.feedsBoardId)).toEqual([sub.id]);
    const only = scopeOf(sampleProject, { boards: [sub.id], downstream: false });
    expect([...only.ids]).toEqual([sub.id]);
    expect(scopeText(sampleProject, down)).toContain(`${sub.id} and downstream`);
    expect(only.feeders.every((f) => f.boardId === sub.id && !f.phase)).toBe(true);
  });

  it('results come from the whole network: a sub-board keeps its real fault level and voltage', () => {
    const scope = scopeOf(sampleProject, { boards: [sub.id], downstream: false });
    const sc = buildSection('sc', data, scope);
    const busbars = sc.tables[0];
    expect(busbars.rows.map((r) => r[0])).toEqual([sub.id]);
    expect(busbars.rows[0][busbars.headers.indexOf('Ik″ max (kA)')]).toEqual(fig.fault(boardSummary(sampleProject, sub).faultKA));
    // Breakers: the incomer and the board's own circuits.
    const breakers = sc.tables.find((t) => t.title === 'Breaker breaking capacity')!.rows.map((r) => String(r[0]));
    expect(breakers[0]).toContain('(incomer)');
    expect(breakers.length).toBe(1 + scope.feeders.length);
    const lf = buildSection('lf', data, scope);
    expect(lf.tables[0].rows[0][lf.tables[0].headers.indexOf('% of nominal')]).toEqual(fig.pct(boardSummary(sampleProject, sub).voltagePct));
  });

  it('every study builds for any scope', () => {
    for (const boards of [[], [sub.id]]) {
      const scope = scopeOf(sampleProject, { boards, downstream: true });
      for (const s of STUDIES) {
        const sec = buildSection(s.key, data, scope);
        expect(sec.title).toBe(s.title);
        expect(sec.tables.length).toBeGreaterThan(0);
      }
    }
    const whole = buildSection('earth', data, scopeOf(sampleProject, { boards: [], downstream: true }));
    const earthDetailRows = whole.tables.filter((t) => !t.summaryOnly).reduce((a, t) => a + t.rows.length, 0);
    expect(earthDetailRows).toBe(run.earthing.length); // distribution + final circuits included
  });

  it('reports the calculated CPC factors for mixed cable families and honours the report scope', () => {
    const pvc = sampleProject.feeders.find((f) => f.boardId === sub.id && f.feedsBoardId)!;
    const project = { ...sampleProject, cableDataByType: true, feeders: sampleProject.feeders.map((f) => ({
      ...f, cableType: f.boardId === sub.id || f.feedsBoardId === sub.id ? 'PVC/SWA/PVC' : 'XLPE/SWA/PVC'
    })) };
    const r = runCalculations(project);
    const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
    const scoped = buildSection('earth', d, scopeOf(project, { boards: [sub.id], downstream: false }));
    expect(scoped.criteria).toContainEqual(['Protective conductor', 'Adiabatic, k = 115']);
    expect(scoped.method.join(' ')).toContain('S ≥ I·√t ÷ 115');
    expect(scoped.method.join(' ')).not.toContain('143');

    const whole = calcReportSections(project).find((s) => s.key === 'earth')!;
    expect(whole.criteria).toContainEqual(['Protective conductor', 'Adiabatic, k by cable family']);
    expect(whole.method[1]).toContain('S ≥ I·√t ÷ k');
    const detailTables = whole.tables.filter((t) => !t.summaryOnly);
    const allRows = detailTables.flatMap((t) => { const cpc = t.headers.indexOf('CPC min, each (mm²)'); return t.rows.map((row) => ({ id: row[0], cell: row[cpc] })); });
    expect(allRows.find((row) => row.id === pvc.id)?.cell).toMatchObject({ v: expect.stringContaining('k = 115') });
    expect(allRows.map((row) => row.cell)).toContainEqual(expect.objectContaining({ v: expect.stringContaining('k = 143') }));
  });

  it('reports the legacy factor when cable data by type is off', () => {
    const project = { ...sampleProject, cableDataByType: false, feeders: sampleProject.feeders.map((f) => ({ ...f, cableType: 'PVC/SWA/PVC' })) };
    const earth = calcReportSections(project).find((s) => s.key === 'earth')!;
    expect(earth.criteria).toContainEqual(['Protective conductor', 'Adiabatic, k = 143']);
    expect(earth.method[1]).toContain('S ≥ I·√t ÷ 143');
  });

  it('the drawing holds only the scope; its top board still names its supply', () => {
    const scope = scopeOf(sampleProject, { boards: [sub.id], downstream: true });
    const d = drawingProject(sampleProject, scope);
    expect(d.boards.map((b) => b.id).sort()).toEqual([...scope.ids].sort());
    expect(d.feeders.every((f) => scope.ids.has(f.boardId))).toBe(true);
    expect(d.boards.find((b) => b.id === sub.id)!.upstreamId).toBe(sub.upstreamId);
  });

  it('PDF: cover, a section per study, an A3 SLD page when drawn; Excel: a sheet per study', () => {
    const scope = scopeOf(sampleProject, { boards: [sub.id], downstream: true });
    const sections = [buildSection('sc', data, scope), buildSection('lf', data, scope)];
    const html = buildStudyReportHtml(sampleProject, scope, sections, { title: 'Short circuit and load flow', docNo: 'E-CALC-003' }, { sc: '<svg id="x"></svg>' });
    expect(html).toContain('Short circuit and load flow');
    expect(html).toContain('E-CALC-003');
    expect(html).toContain('1. Short circuit study');
    expect(html).toContain('2. Load flow and voltage drop study');
    expect(html.match(/class="sld"/g)).toHaveLength(1);
    expect(html).toContain('@page sld { size: A3 landscape');
    const wb = buildStudyWorkbook(sampleProject, scope, sections, { title: 'x' });
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Cover', 'Short circuit', 'Load flow & voltage drop']);
  });

  it('Excel study workbook sets landscape fit-to-width, printArea, printTitlesRow, wrapped cells and sized columns (A3 only when very wide)', () => {
    const scope = scopeOf(sampleProject, { boards: [], downstream: true });
    const single = buildSection('load', data, scope); // 1 table
    const multi = buildSection('sc', data, scope); // multiple tables
    const wide = {
      key: 'busbar' as const,
      title: 'Wide study',
      method: [],
      summary: [],
      statuses: [],
      tables: [{
        title: 'Wide table',
        headers: Array.from({ length: 15 }, (_, i) => `Column heading number ${i + 1}`),
        rows: [Array.from({ length: 15 }, (_, i) => `Long descriptive value ${i + 1}`)]
      }]
    };
    const wb = buildStudyWorkbook(sampleProject, scope, [single, multi, wide], { title: 'Study report' });
    const cover = wb.getWorksheet('Cover')!;
    expect(cover.pageSetup).toMatchObject({ paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printArea: `A1:B${cover.rowCount}` });
    expect(cover.getRow(3).getCell(2).alignment?.wrapText).toBe(true);

    const wsSingle = wb.getWorksheet('Load assessment')!;
    expect(wsSingle.pageSetup).toMatchObject({ paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 });
    expect(wsSingle.pageSetup.printArea).toMatch(/^A1:[A-Z]+\d+$/);
    const headIdx = Number(wsSingle.pageSetup.printTitlesRow?.split(':')[0]);
    expect(wsSingle.pageSetup.printTitlesRow).toBe(`${headIdx}:${headIdx}`);
    expect(wsSingle.getRow(headIdx).getCell(1).value).toBe(single.tables[0].headers[0]);
    expect(wsSingle.getRow(headIdx).getCell(1).alignment?.wrapText).toBe(true);
    expect(wsSingle.getRow(headIdx + 1).getCell(1).alignment?.wrapText).toBe(true);
    // Column widths vary with content rather than a uniform 16-char width.
    const widths = Array.from({ length: single.tables[0].headers.length }, (_, i) => wsSingle.getColumn(i + 1).width);
    expect(new Set(widths).size).toBeGreaterThan(2);

    const wsMulti = wb.getWorksheet('Short circuit')!;
    expect(wsMulti.pageSetup).toMatchObject({ paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:2' });
    expect(wsMulti.pageSetup.printArea).toMatch(/^A1:[A-Z]+\d+$/);

    const wsWide = wb.getWorksheet('Busbar risers')!;
    expect(wsWide.pageSetup).toMatchObject({ paperSize: 8, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 });
  });
});

describe('report scope is explicit', () => {
  it('selected boards with none ticked is empty, not the whole installation', () => {
    expect(scopeOf(sampleProject, { boards: [], downstream: true, mode: 'selected' }).boards).toHaveLength(0);
    expect(scopeOf(sampleProject, { boards: [], downstream: true }).all).toBe(true); // older reports
    expect(scopeOf(sampleProject, { boards: ['GONE'], downstream: true, mode: 'selected' }).boards).toHaveLength(0);
  });
  it('lists boards a saved set refers to that no longer exist', async () => {
    const { missingBoards } = await import('./studyReport');
    expect(missingBoards(sampleProject, ['MDB-1', 'GONE'])).toEqual(['GONE']);
  });
});

describe('short circuit report in per unit', () => {
  const sc = buildSection('sc', data, scopeOf(sampleProject, { boards: [], downstream: true }));
  it('names the base power as a plain number in the table title and the method line', () => {
    expect(sc.tables.map((t) => t.title)).toContain('Impedance data in per unit — base 100 MVA');
    expect(sc.tables.map((t) => t.title)).toContain('Fault at the busbars in per unit');
    expect(sc.method.some((m) => m.startsWith(`Per-unit tables: base 100 MVA; at ${sampleProject.voltageV} V the base current is `))).toBe(true);
  });
  it('gives every board the Ik″ of the busbar table', () => {
    const pu = sc.tables.find((t) => t.title === 'Fault at the busbars in per unit')!, ohm = sc.tables.find((t) => t.title === 'Fault levels at the busbars')!;
    const ikCol = ohm.headers.indexOf('Ik″ max (kA)');
    expect(pu.rows.map((r) => [r[0], r[6]])).toEqual(ohm.rows.map((r) => [r[0], r[ikCol]]));
  });
  it('has no Fault points table when no mark is placed', () => {
    expect(sc.tables.map((t) => t.title)).not.toContain('Fault points');
  });
});

describe('short circuit report: fault points', () => {
  it('lists the marks on boards and circuits in scope, with the busbar mark equal to the busbar table', () => {
    const f = sampleProject.feeders.find((x) => x.feedsBoardId === sub.id)!;
    const marked = { ...sampleProject, faultPoints: [{ id: 'F1', boardId: sub.id }, { id: 'F2', feederId: f.id, name: 'Riser' }, { id: 'F3', boardId: 'GONE' }] };
    const r = runCalculations(marked);
    const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
    const sc = buildSection('sc', d, scopeOf(marked, { boards: [], downstream: true }));
    const points = sc.tables.find((t) => t.title === 'Fault points')!;
    expect(points.headers).toEqual(['Point', 'Place', 'kV', 'R (p.u.)', 'X (p.u.)', 'Z (p.u.)', 'X/R', 'Ik″ (kA)', 'Ik min (kA)', 'Peak ip (kA)', 'Line-earth, minimum (kA)', 'Breaker Icu (kA)']);
    expect(points.rows.map((row) => row[0])).toEqual(['F1', 'F2']); // F3's board is gone: left off
    expect(points.rows[0][1]).toBe(`${sub.id} busbar`);
    expect(String(points.rows[1][1])).toMatch(/^Riser: /);
    const busbars = sc.tables.find((t) => t.title === 'Fault at the busbars in per unit')!;
    const row = busbars.rows.find((x) => x[0] === sub.id)!;
    expect(points.rows[0][7]).toEqual(row[6]); // Ik″
    expect(points.rows[0][9]).toEqual(row[8]); // ip
    const levels = sc.tables.find((t) => t.title === 'Fault levels at the busbars')!;
    const minCol = levels.headers.indexOf('Ik min (kA)');
    expect(levels.headers).toContain('Ik″ max (kA)');
    expect(minCol).toBeGreaterThan(0);
    expect(points.rows[0][8]).toEqual(levels.rows.find((x) => x[0] === sub.id)![minCol]); // Ik min: busbar mark = busbar table
    expect(Number(points.rows[0][8])).toBeLessThan(Number(points.rows[0][7]));
  });
});

describe('short circuit report in a short circuit study project (print)', () => {
  const study = { ...sampleProject, purpose: 'shortCircuit' as const, faultPoints: [{ id: 'F1', boardId: sub.id }, { id: 'F2', txBoardId: sampleProject.boards.find((b) => !b.upstreamId)!.id }] };
  const r = runCalculations(study);
  const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
  it('prints the marks with their Ik″ and the SLD of the study carries the fault layer, black and white', () => {
    const scope = scopeOf(study, { boards: [], downstream: true });
    const points = buildSection('sc', d, scope).tables.find((t) => t.title === 'Fault points')!;
    expect(points.rows.map((row) => row[0])).toEqual(['F1', 'F2']);
    expect(points.rows[0][7]).not.toBe('—');
    expect(STUDIES.find((s) => s.key === 'sc')!.sld!.layers.fault).toBe(true);
    // The drawing printed with the report keeps the study purpose and its marks, so the labels are drawn.
    const drawn = drawingProject(study, scope);
    expect(drawn.purpose).toBe('shortCircuit');
    expect(drawn.faultPoints).toEqual(study.faultPoints);
    const html = buildStudyReportHtml(study, scope, [buildSection('sc', d, scope)], { title: 'Short circuit', docNo: 'E-CALC-003' }, { sc: '<svg id="x"></svg>' });
    expect(html).toContain('Fault points');
    expect(html).toContain('<svg id="x">');
  });
});

describe('MV generation in the study report', () => {
  const mvBase = {
    ...sampleProject,
    gridSources: [{ id: 'GRID-1', name: '11 kV Grid', kv: 11, faultMva: 250 }],
    rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1' }],
    boards: sampleProject.boards.map((b) => (!b.upstreamId ? { ...b, rmu: 'RMU-1', sourcePrimaryKv: 11 } : b))
  };

  it('omits MV tables when the project has no MV sources', () => {
    const scope = scopeOf(sampleProject, { boards: [], downstream: true });
    expect(buildSection('sizing', data, scope).tables.map((t) => t.title)).not.toContain('MV sources');
    expect(buildSection('sizing', data, scope).tables.map((t) => t.title)).not.toContain('MV generation checks');
    expect(buildSection('sc', data, scope).tables.map((t) => t.title)).not.toContain('Fault levels at the MV switchboard');
  });

  it('lists the cases with the coupler closed when it is open, where the switchboard rating fails', () => {
    const at = (mvSwbKa?: number) => {
      const p = {
        ...mvBase,
        gridSources: [{ ...mvBase.gridSources[0], faultMva: undefined, faultKa: 20, couplerOpen: true, mvSwbKa }],
        mvSources: (['A', 'B'] as const).map((section) => ({ id: `DG-${section}`, name: `Gensets ${section}`, kind: 'generator' as const, kva: 10000, xdPct: 15, section }))
      };
      const r = runCalculations(p);
      const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
      return buildSection('sc', d, scopeOf(p, { boards: [], downstream: true })).tables.find((t) => t.title === 'Fault levels at the MV switchboard')!;
    };
    const t = at(25), result = t.headers.indexOf('Result');
    const closed = t.rows.filter((row) => String(row[2]).startsWith('Coupler closed'));
    expect(closed.map((row) => [row[1], row[2]])).toEqual([['A + B', 'Coupler closed, grid on'], ['A + B', 'Coupler closed, island (grid off)']]);
    expect(t.rows.filter((row) => (row[result] as { s: string }).s === 'bad')).toEqual([closed[0]]);
    expect(at().rows.some((row) => String(row[2]).startsWith('Coupler closed'))).toBe(false); // no rating, no extra rows
  });

  it('genset-only project drops unused A1 columns and includes an island row in A3', () => {
    const p = {
      ...mvBase,
      mvSources: [{ id: 'DG-1', name: 'Sync Panel', kind: 'generator' as const, kva: 2000, units: 3, nPlusOne: true, xdPct: 15 }]
    };
    const r = runCalculations(p);
    const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
    const scope = scopeOf(p, { boards: [], downstream: true });

    const sizing = buildSection('sizing', d, scope);
    const a1 = sizing.tables.find((t) => t.title === 'MV sources')!;
    expect(a1.headers).toEqual(['Grid source', 'Source', 'Kind', 'Sets × kVA', 'Rated (kVA)', 'Firm N−1 (kVA)', 'X″d (%)', 'In service']);
    expect(a1.headers).not.toContain('Bus');
    expect(a1.headers).not.toContain('kWh');
    expect(a1.headers).not.toContain('Min load (%)');
    expect(a1.headers).not.toContain('Step-up transformer');
    expect(a1.rows[0][2]).toBe('Genset');

    const a2 = sizing.tables.find((t) => t.title === 'MV generation checks')!;
    expect(a2.rows.map((row) => row[1])).not.toContain('Generation share');
    expect(a2.rows.map((row) => row[1])).toContain('Genset minimum load');

    const sc = buildSection('sc', d, scope);
    const busIdx = sc.tables.findIndex((t) => t.title === 'Fault levels at the busbars');
    const a3 = sc.tables[busIdx + 1];
    expect(a3.title).toBe('Fault levels at the MV switchboard');
    expect(a3.headers).toEqual(['Grid source', 'Bus', 'Case', 'Sources in', 'Ik″ max (kA)', 'Ik min (kA)', 'Peak ip (kA)']);
    expect(a3.rows.some((row) => String(row[2]).includes('Island'))).toBe(true);
    expect(a3.rows.some((row) => String(row[2]).includes('Normal'))).toBe(true);
  });

  it('mixed MV project shows applicable A1 columns, counts A2 warns/fails in sizing statuses, and shows switchgear columns in A3', () => {
    const p = {
      ...mvBase,
      gridSources: [{ id: 'GRID-1', name: '11 kV Grid', kv: 11, faultMva: 250, exportLimitKva: 500, mvSwbKa: 25 }],
      mvSources: [
        { id: 'DG-1', name: 'Sync Panel', kind: 'generator' as const, kva: 2000, units: 3, nPlusOne: true, xdPct: 15, minLoadPct: 35, section: 'B' as const },
        { id: 'PV-1', name: 'Solar PV', kind: 'pv' as const, kva: 5000, stepUp: { kva: 5000, zPct: 6, lvKv: 0.69 } },
        { id: 'B-1', name: 'BESS', kind: 'battery' as const, kva: 1000, kwh: 2000 }
      ]
    };
    const r = runCalculations(p);
    const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
    const scope = scopeOf(p, { boards: [], downstream: true });

    const sizing = buildSection('sizing', d, scope);
    const a1 = sizing.tables.find((t) => t.title === 'MV sources')!;
    expect(a1.headers).toEqual(['Grid source', 'Source', 'Kind', 'Bus', 'Sets × kVA', 'Rated (kVA)', 'Firm N−1 (kVA)', 'kWh', 'Min load (%)', 'Step-up transformer', 'X″d / × In', 'In service']);
    const pvRow = a1.rows.find((row) => row[1] === 'Solar PV')!;
    expect(pvRow[2]).toBe('Solar PV');
    expect(pvRow[6]).toBe('—'); // grid-following PV has no firm capacity
    expect(pvRow[9]).toBe('5,000 kVA · 6 % · 0.69/11 kV');

    // A2 has bad reverse power (export > 500 kVA) and warn genset min load — both counted in sizing.statuses
    expect(sizing.statuses).toContain('bad');
    expect(sizing.statuses).toContain('warn');

    const sc = buildSection('sc', d, scope);
    const a3 = sc.tables.find((t) => t.title === 'Fault levels at the MV switchboard')!;
    expect(a3.headers.slice(-2)).toEqual(['Switchgear (kA)', 'Result']);
    expect(a3.rows.some((row) => row[1] === 'B')).toBe(true);

    // Scope with only a sub-board (not on MV side): MV tables omitted
    const subScope = scopeOf(p, { boards: [sub.id], downstream: false });
    expect(buildSection('sizing', d, subScope).tables.map((t) => t.title)).not.toContain('MV sources');
    expect(buildSection('sc', d, subScope).tables.map((t) => t.title)).not.toContain('Fault levels at the MV switchboard');
  });
});

describe('load flow and voltage drop defect fixes (VD1, VD2, VD3, VD5, VD15)', () => {
  it('VD1: missing cable length prints — (never NaN) and shows DATA REQUIRED in lf Feeders and Verification', () => {
    const p = { ...sampleProject, feeders: sampleProject.feeders.map((f) => (f.id === 'DB-EV' ? { ...f, lengthM: NaN } : f)) };
    const r = runCalculations(p);
    const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
    const scope = scopeOf(p, { boards: [], downstream: true });
    const lf = buildSection('lf', d, scope);
    const feeders = lf.tables.find((t) => t.title === 'Feeders')!;
    const ev = feeders.rows.find((row) => row[0] === 'DB-EV')!;
    expect(ev[feeders.headers.indexOf('Length (m)')]).toBe('—');
    expect(ev[feeders.headers.indexOf('Result')]).toEqual({ v: 'DATA REQUIRED', s: 'data' });
    const verRow = lf.verification!.rows.find((row) => row[0] === 'MDB-1')!;
    expect(verRow[1]).toBe('DB-EV');
    expect(verRow[5]).toEqual({ v: 'DATA REQUIRED', s: 'data' });
    expect(lf.statuses).toContain('bad');
    expect(buildStudyReportHtml(p, scope, [lf], { title: 'LF' })).not.toContain('NaN');
    expect(buildReportHtml(p)).not.toContain('NaN');
  });

  it('VD2: lf includes DB final circuits in Feeders, Verification, Circuits checked, and Overall status', () => {
    // DB-only scope has only final circuits (no outgoing feeders)
    const dbScope = scopeOf(sampleProject, { boards: ['DB-GF1'], downstream: false });
    const lfDb = buildSection('lf', data, dbScope);
    const checked = lfDb.summary.find((k) => k.label === 'Circuits checked')!;
    expect(checked.value).not.toMatch(/^0 pass · 0 warning · 0 fail$/);
    expect(lfDb.verification!.rows.map((r) => r[0])).toContain('DB-GF1');

    // A failing final circuit on a DB fails lf overall status and appears in Verification
    const p = {
      ...sampleProject,
      feeders: sampleProject.feeders.map((f) => (f.id === 'DB-GF1-R3' ? { ...f, lengthM: 200 } : f))
    };
    const r = runCalculations(p);
    const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
    const lf = buildSection('lf', d, scopeOf(p, { boards: [], downstream: true }));
    expect(lf.statuses).toContain('bad');
    const dbRow = lf.verification!.rows.find((row) => row[0] === 'DB-GF1')!;
    expect(dbRow[1]).toBe('DB-GF1-R3');
    expect(dbRow[5]).toEqual({ v: 'FAIL', s: 'bad' });
  });

  it('VD3: lf excludes generation circuits from Feeders and Verification and adds voltage rise tables', () => {
    const scope = scopeOf(sampleProject, { boards: [], downstream: true });
    const lf = buildSection('lf', data, scope);
    const feeders = lf.tables.find((t) => t.title === 'Feeders')!;
    expect(feeders.rows.some((row) => row[0] === 'DB-PV')).toBe(false);
    const rise = lf.tables.find((t) => t.title === 'Voltage rise — generation')!;
    expect(rise).toBeDefined();
    expect(rise.rows.some((row) => row[0] === 'Rise')).toBe(true);
    const genCircuits = lf.tables.find((t) => t.title === 'Generation circuits — voltage rise')!;
    expect(genCircuits.rows.some((row) => row[0] === 'DB-PV')).toBe(true);
  });

  it('VD5: lf Feeders shows busduct and in-line transformer specs and includes tx regulation in ΔV', () => {
    const p = islandSample('A');
    const r = runCalculations(p);
    const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
    const lf = buildSection('lf', d, scopeOf(p, { boards: [], downstream: true }));
    const feeders = lf.tables.find((t) => t.title === 'Feeders')!;
    const col = (h: string) => feeders.headers.indexOf(h);
    const w0 = feeders.rows.find((row) => row[0] === 'W0')!;
    const tu1 = feeders.rows.find((row) => row[0] === 'TU1')!;
    const t1 = feeders.rows.find((row) => row[0] === 'T1')!;
    expect(w0[col('Cable')]).toBe('Busduct 5000 A');
    expect(tu1[col('Cable')]).toBe('Tx 3150 kVA, 6% Z');
    expect(tu1[col('Length (m)')]).toBe('—');
    expect(Number(String(tu1[col('ΔV cable (%)')]))).toBeGreaterThan(0);
    expect(t1[col('Cable')]).toBe('Tx 1000 kVA, 6% Z');
    expect(Number(String(t1[col('ΔV cable (%)')]))).toBeGreaterThan(0);
    // Island sample final circuits fail VD and must fail lf overall status (VD2)
    expect(lf.verification!.rows.some((row) => row[0] === 'SDB-D')).toBe(true);
  });

  it('VD15: lf criteria and method always state conductor temperature (1.2 × R20 when unset), inline-tx regulation, and multi-voltage system', () => {
    const scope = scopeOf(sampleProject, { boards: [], downstream: true });
    const lf = buildSection('lf', data, scope);
    expect(lf.criteria).toContainEqual(['Conductor temperature', 'Operating temperature (1.2 × R20, IEC 60228)']);
    expect(lf.method.join(' ')).toContain('1.2 × R20');

    const island = islandSample('A');
    const r = runCalculations(island);
    const d: CalcData = { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
    const iScope = scopeOf(island, { boards: [], downstream: true });
    const iLf = buildSection('lf', d, iScope);
    expect(iLf.inputs).toContainEqual(['System', '11 kV / 400 V, 50 Hz']);
    expect(iLf.method.join(' ')).toContain('in-line transformer regulation');
    expect(buildStudyReportHtml(island, iScope, [iLf], { title: 'LF' })).toContain('11 kV / 400 V, 3-phase + N, 50 Hz, TN-S');
    expect(buildReportHtml(island)).toContain('11 kV / 400 V, 3-phase + N, 50 Hz, TN-S');
  });
});


describe('MV grading in the discrimination study', () => {
  const gradeBase = {
    ...sampleProject,
    gridSources: [{ id: 'GRID-1', name: '11 kV Grid', kv: 11, faultMva: 250, upstreamRelay: { curve: 'SI' as const, pickupA: 400, tms: 0.1 } }],
    rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'vcb' as const, relay: { ctRatio: '100/5', curve: 'SI' as const, pickupA: 70, tms: 0.2, highSetA: 1300, highSetDelayS: 0.05 } }],
    boards: sampleProject.boards.map((b) => (!b.upstreamId ? { ...b, rmu: 'RMU-1', sourcePrimaryKv: 11 } : b))
  };
  const dataOf = (p: typeof sampleProject): CalcData => {
    const r = runCalculations(p);
    return { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity };
  };

  it('adds no MV tables when no MV protection is entered', () => {
    const disc = buildSection('disc', data, scopeOf(sampleProject, { boards: [], downstream: true }));
    expect(disc.tables.map((t) => t.title)).toEqual(['Distribution breaker pairs', 'Final board summary', 'Selectivity — final circuits']);
    expect(disc.summary.map((s) => s.label)).not.toContain('MV grading checks');
    expect(disc.figures ?? []).toEqual([]);
  });

  it('prints MV protection settings and one checks table per chain, relay columns only', () => {
    const d = dataOf(gradeBase);
    const disc = buildSection('disc', d, scopeOf(gradeBase, { boards: [], downstream: true }));
    const settings = disc.tables.find((t) => t.title === 'MV protection settings')!;
    expect(settings.headers).toEqual(['Device', 'Feeds', 'CT ratio', 'Curve', 'I> (A)', 'TMS', 'I>> (A)', 'I>> delay (s)']);
    expect(settings.rows.map((r) => r[0])).toEqual(['RMU-1 tee-off relay', '11 kV Grid upstream']);
    const checks = disc.tables.filter((t) => (t.title ?? '').startsWith('MV grading checks — RMU-1 →'));
    expect(checks.length).toBeGreaterThan(0);
    expect(checks[0].headers).toEqual(['Check', 'Device', 'At', 'Value', 'Limit', 'Result']);
    expect(checks[0].rows.some((r) => String(r[0]).startsWith('G4'))).toBe(true);
    expect(disc.summary.map((s) => s.label)).toContain('MV grading checks');
    expect(disc.method.some((m) => m.includes('IEC 60255-151'))).toBe(true);
    expect(disc.figures?.map((g) => g.title)).toEqual(['MV grading curves — RMU-1 → 1,000 kVA Dyn11 → ' + checks[0].title!.split('→ ').pop()]);
    expect(disc.figures![0].svg).toContain('<svg');
  });

  it('shows only the fuse column for a fuse tee-off', () => {
    const p = { ...gradeBase, gridSources: [{ id: 'GRID-1', name: '11 kV Grid', kv: 11, faultMva: 250 }], rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'fuse' as const, fuseA: 100 }] };
    const disc = buildSection('disc', dataOf(p), scopeOf(p, { boards: [], downstream: true }));
    const settings = disc.tables.find((t) => t.title === 'MV protection settings')!;
    expect(settings.headers).toEqual(['Device', 'Feeds', 'Fuse (A)']);
    expect(settings.rows[0]).toEqual(['RMU-1 tee-off fuse', expect.stringMatching(/kVA → /), '100']);
  });
});
