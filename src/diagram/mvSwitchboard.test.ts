// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { evaluateProject } from '../calc/electrical';
import SystemDiagram, { sldLayout } from '../components/SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { newProject, type Board, type GridSource, type MvSource, type Project } from '../types';
import { printableSvg } from './exportSvg';
import { MV_DY, MV_ROWS, RING_Y, mvGeometry, mvLeads, mvPlan, mvSheetKey } from './mvArrangement';
import { MV_SWB_DY, SWB_ROWS, mvSourceRatingText, mvStepUpLines } from './mvSwitchboardLayout';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({
  id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, sourcePrimaryKv: 11, ...extra
});

function makeProject(mvSources?: MvSource[], gridPatch: Partial<GridSource> = {}, extra: Partial<Project> = {}): Project {
  const grid: GridSource = { id: 'GRID-1', name: 'Source 1', operator: 'Utility', kv: 11, faultMva: 350, xr: 10, ...gridPatch };
  return {
    ...newProject('MV SWB'),
    voltageV: 400,
    gridSources: [grid],
    rmus: [{ name: 'RMU-1', config: 'RRTT', sourceId: grid.id }],
    boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' })],
    feeders: [],
    ...(mvSources !== undefined ? { mvSources } : {}),
    ...extra
  };
}

const syncGen: MvSource = { id: 'DG-1', name: 'Sync Panel G1-G3', kind: 'generator', section: 'A', kva: 2000, units: 3, nPlusOne: true, xdPct: 14 };
const pvSrc: MvSource = { id: 'PV-1', name: 'PV Plant', kind: 'pv', section: 'B', kva: 5000, stepUp: { kva: 5500, zPct: 6, lvKv: 0.69 } };
const bessSrc: MvSource = { id: 'BESS-1', name: 'BESS', kind: 'battery', section: 'B', kva: 2000, stepUp: { kva: 2500, zPct: 6, lvKv: 0.69 } };
const windSrc: MvSource = { id: 'WIND-1', name: 'Wind Plant', kind: 'wind', section: 'B', kva: 1600, stepUp: { kva: 2000, zPct: 6, lvKv: 0.69 } };
const otherSrc: MvSource = { id: 'OTH-1', name: 'CHP Unit', kind: 'other', section: 'A', kva: 1200 };

const opts = { earth: false };
const noop = () => {};

function renderSld(project: Project): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    createElement(SystemDiagram, {
      project,
      results: evaluateProject(project),
      hideLegend: true,
      selectedFeederId: null,
      selectedBoardId: null,
      onSelectFeeder: noop,
      onSelectBoard: noop
    })
  );
  return host;
}

describe('MV switchboard geometry', () => {
  it('draws no switchboard and keeps identical geometry when mvSources is absent or empty', () => {
    const plain = makeProject();
    const empty = makeProject([]);
    const pPlan = mvPlan(plain), ePlan = mvPlan(empty);
    const gPlain = mvGeometry(plain, pPlan, new Map([['MDB-1', 400]]), opts);
    const gEmpty = mvGeometry(empty, ePlan, new Map([['MDB-1', 400]]), opts);

    expect(gPlain.swbDy).toBe(0);
    expect(gPlain.switchboards).toEqual([]);
    expect(gPlain.runs[0].switchboard).toBeUndefined();
    expect(gPlain.frameBottom).toBe(MV_DY + 138);
    expect(gEmpty).toEqual(gPlain);
    expect(mvLeads(empty, ePlan, [{ id: 'MDB-1', x: 102 }], opts)).toEqual(mvLeads(plain, pPlan, [{ id: 'MDB-1', x: 102 }], opts));
    expect(mvSheetKey(empty, empty.boards)).toEqual(mvSheetKey(plain, plain.boards));
  });

  it('draws one bus (Section A only, no coupler) when all MV sources are in section A', () => {
    const p = makeProject([syncGen, otherSrc]);
    const g = mvGeometry(p, mvPlan(p), new Map([['MDB-1', 400]]), opts);

    expect(g.swbDy).toBe(MV_SWB_DY);
    expect(g.switchboards).toHaveLength(1);
    const swb = g.switchboards[0];
    expect(swb.busA).toBeDefined();
    expect(swb.busB).toBeUndefined();
    expect(swb.coupler).toBeUndefined();
    expect(swb.sources.map((s) => [s.source.id, s.section])).toEqual([['DG-1', 'A'], ['OTH-1', 'A']]);
    expect(swb.sources[0].ratingText).toBe('3 × 2000 kVA, N+1');
    expect(swb.sources[1].ratingText).toBe('1200 kVA');
    expect(swb.busA.faultText).toMatch(/^Ik″ \d+\.\d \/ \d+\.\d kA$/);
  });

  it('draws two buses and a coupler when any MV source is in section B', () => {
    const p = makeProject([syncGen, pvSrc, bessSrc, windSrc]);
    const g = mvGeometry(p, mvPlan(p), new Map([['MDB-1', 400]]), opts);
    const swb = g.switchboards[0];

    expect(swb.busA).toBeDefined();
    expect(swb.busB).toBeDefined();
    expect(swb.coupler).toBeDefined();
    expect(swb.coupler!.open).toBe(false);
    expect(swb.coupler!.x1).toBe(swb.busA.x2);
    expect(swb.coupler!.x2).toBe(swb.busB!.x1);
    expect(swb.busB!.x1).toBeGreaterThan(swb.busA.x2);
    expect(swb.busA.faultText).toBe(swb.busB!.faultText);
    // Non-overlapping vertical bands and clear gap above substation frame
    expect(SWB_ROWS.srcY - 19).toBeGreaterThanOrEqual(28);
    expect(SWB_ROWS.boxBottom).toBeLessThan(MV_ROWS.frameTop + MV_SWB_DY);
    // Bus A label sits right of ring feeder breaker and inside Bus A
    expect(swb.busA.labelX).toBeGreaterThan(swb.ringFeedX + 16);
    expect(swb.busA.x2).toBeGreaterThan(swb.busA.labelX + 40);
    // Columns ordered left to right without overlapping
    const xs = [swb.grid.x, ...swb.sources.map((c) => c.x)];
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1] + 50);
  });

  it('passes couplerOpen and grid off flags to geometry and updates bus fault levels', () => {
    const closed = makeProject([syncGen, pvSrc]);
    const open = makeProject([syncGen, pvSrc], { couplerOpen: true });
    const island = makeProject([syncGen, pvSrc], { off: true });
    const srcOff = makeProject([syncGen, { ...pvSrc, off: true }]);

    const swbOf = (q: Project) => mvGeometry(q, mvPlan(q), new Map([['MDB-1', 400]]), opts).switchboards[0];
    const swbClosed = swbOf(closed);
    const swbOpen = swbOf(open);
    const swbIsland = swbOf(island);
    const swbSrcOff = swbOf(srcOff);

    expect(swbOpen.coupler!.open).toBe(true);
    expect(swbOpen.busA.faultText).not.toBe(swbOpen.busB!.faultText);
    expect(swbIsland.grid.off).toBe(true);
    expect(swbIsland.busA.faultText).not.toBe(swbClosed.busA.faultText);
    expect(swbSrcOff.sources.find((s) => s.source.id === 'PV-1')!.off).toBe(true);
  });

  it('shifts the ring and everything below it down by MV_SWB_DY only when a switchboard is drawn', () => {
    const plain = makeProject();
    const withSwb = makeProject([syncGen, pvSrc]);

    const layPlain = sldLayout(plain, false);
    const laySwb = sldLayout(withSwb, false);

    expect(layPlain.swbDy).toBe(0);
    expect(laySwb.swbDy).toBe(MV_SWB_DY);
    expect(laySwb.mvRing!.swbDy).toBe(MV_SWB_DY);
    expect(laySwb.mvRing!.switchboards[0].ringY).toBe(RING_Y + MV_SWB_DY);
    expect(laySwb.mvRing!.frameBottom - layPlain.mvRing!.frameBottom).toBe(MV_SWB_DY);
    expect(laySwb.layout.roots[0].busY - layPlain.layout.roots[0].busY).toBe(MV_SWB_DY);
  });

  it('changes mvSheetKey when mvSources, grid off, or couplerOpen change', () => {
    const base = makeProject();
    const withSrc = makeProject([syncGen]);
    const edited = makeProject([{ ...syncGen, kva: 2500 }]);
    const srcOff = makeProject([{ ...syncGen, off: true }]);
    const gridOff = makeProject([syncGen], { off: true });
    const split = makeProject([syncGen, pvSrc], { couplerOpen: true });
    const joined = makeProject([syncGen, pvSrc], { couplerOpen: false });

    const key = (q: Project) => JSON.stringify(mvSheetKey(q, q.boards));
    expect(key(withSrc)).not.toBe(key(base));
    expect(key(edited)).not.toBe(key(withSrc));
    expect(key(srcOff)).not.toBe(key(withSrc));
    expect(key(gridOff)).not.toBe(key(withSrc));
    expect(key(split)).not.toBe(key(joined));
    // Formatting helpers
    expect(mvSourceRatingText({ kva: 1000 })).toBe('1000 kVA');
    expect(mvSourceRatingText({ kva: 2000, units: 3, nPlusOne: true })).toBe('3 × 2000 kVA, N+1');
    expect(mvStepUpLines(pvSrc, 11)).toEqual(['5500 kVA · 6 %', '0.69 / 11 kV']);
  });
});

describe('MV switchboard SLD render and print', () => {
  vi.stubGlobal('SVGTextElement', class {});

  it('renders every MV source name, ratings, step-up, plain S for other, bus labels, and OFF marks', () => {
    const p = makeProject([syncGen, otherSrc, { ...pvSrc, gridForming: true }, { ...bessSrc, off: true }, windSrc], { off: true, couplerOpen: true });
    const h = renderSld(p);
    const text = [...h.querySelectorAll('text')].map((t) => t.textContent ?? '');

    for (const name of ['Sync Panel G1-G3', 'CHP Unit', 'PV Plant', 'BESS', 'Wind Plant']) {
      expect(text).toContain(name);
    }
    expect(text).toContain('3 × 2000 kVA, N+1');
    expect(text).toContain('5500 kVA · 6 %');
    expect(text).toContain('S');
    expect(text).toContain('BUS A');
    expect(text).toContain('BUS B');
    expect(text).toContain('OPEN');
    expect(text.filter((t) => t === 'OFF')).toHaveLength(2); // grid off + BESS off
    expect(h.querySelector('[data-off="grid"]')).not.toBeNull();
    expect(h.querySelector('[data-off="BESS-1"]')).not.toBeNull();
    expect(h.querySelector('[data-bus-fault="A"]')?.textContent).toMatch(/^Ik″ \d+\.\d \/ \d+\.\d kA$/);
    expect(h.querySelector('[data-bus-fault="B"]')?.textContent).toMatch(/^Ik″ \d+\.\d/);

    // Ring line and transformer symbol both shifted down by MV_SWB_DY
    const ringLine = h.querySelector('.mvRing-run > line.ln.mv')!;
    expect(Number(ringLine.getAttribute('y1'))).toBe(RING_Y + MV_SWB_DY);
    const txSym = h.querySelector('g.tx [data-sym="tx"]')!;
    expect(Number(txSym.getAttribute('data-sym-y'))).toBe(102 + MV_DY + MV_SWB_DY);
  });

  it('draws no switchboard when a project has no MV sources, and also supports MV sources without RMUs', () => {
    const plain = renderSld(makeProject());
    expect(plain.querySelector('.mvSwb')).toBeNull();
    expect(Number(plain.querySelector('g.tx [data-sym="tx"]')!.getAttribute('data-sym-y'))).toBe(102 + MV_DY);

    const noRmu: Project = {
      ...sampleProject,
      gridSources: [{ id: 'G1', name: 'Grid 11 kV', kv: 11, faultMva: 250 }],
      mvSources: [syncGen]
    };
    const h = renderSld(noRmu);
    expect(h.querySelector('.mvSwb')).not.toBeNull();
    expect([...h.querySelectorAll('.mvSwb text')].map((t) => t.textContent)).toContain('Sync Panel G1-G3');
    expect(Number(h.querySelector('g.tx [data-sym="tx"]')!.getAttribute('data-sym-y'))).toBe(102 + MV_SWB_DY);
  });

  it('prints the MV switchboard strictly black-and-white with no colour fills', () => {
    const style = document.createElement('style');
    style.textContent = `
      :root {
        --tx: rgb(230, 237, 243); --mut: rgb(139, 148, 158); --line: rgb(48, 54, 61);
        --bus: rgb(230, 237, 243); --acc: rgb(245, 179, 1); --p2: rgb(35, 39, 46);
        --panel: rgb(29, 32, 36); --bg: rgb(17, 19, 23);
        --ok: rgb(46, 204, 113); --warn: rgb(255, 180, 0); --bad: rgb(255, 93, 108);
      }
      svg text { fill: var(--tx); }
      svg .m { fill: var(--mut); }
      svg .b { font-weight: 600; }
      .ln { stroke: var(--mut); fill: none; }
      .ln.mv { stroke: var(--acc); opacity: 0.7; }
      .sym { fill: var(--panel); stroke: var(--mut); }
      .bus { stroke: var(--bus); stroke-width: 4; fill: none; }
      .frame-ln { fill: none; stroke: var(--mut); }
      .iec .sym-open { fill: none; stroke: var(--tx); }
      .iec .sym-fill { fill: var(--tx); stroke: none; }
    `;
    document.head.appendChild(style);
    try {
      const p = makeProject([syncGen, pvSrc, { ...bessSrc, off: true }], { off: true, couplerOpen: true });
      const host = renderSld(p);
      document.body.appendChild(host);
      const svg = host.querySelector('.mvSwb')!.closest('svg') as SVGSVGElement;
      const printed = printableSvg(svg, 1400, 900);
      const doc = new DOMParser().parseFromString(printed, 'text/html');
      const swb = doc.querySelector('.mvSwb')!;
      expect(swb).not.toBeNull();

      const monochrome = new Set(['none', '#000000', '#444444', '#ffffff', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)', 'rgba(0, 0, 0, 0)']);
      const badFills: string[] = [];
      const badStrokes: string[] = [];
      for (const el of [swb, ...swb.querySelectorAll('*')]) {
        const s = el.getAttribute('style') ?? '';
        const fill = s.match(/(?:^|;)fill:([^;]+)/)?.[1]?.trim();
        const stroke = s.match(/(?:^|;)stroke:([^;]+)/)?.[1]?.trim();
        if (fill && !monochrome.has(fill)) badFills.push(`${el.tagName}.${el.getAttribute('class')}:${fill}`);
        if (stroke && !monochrome.has(stroke)) badStrokes.push(`${el.tagName}.${el.getAttribute('class')}:${stroke}`);
      }
      expect(badFills).toEqual([]);
      expect(badStrokes).toEqual([]);
      host.remove();
    } finally {
      style.remove();
    }
  });
});
