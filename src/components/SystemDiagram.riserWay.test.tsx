// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { evaluateProject } from '../calc/electrical';
import { DEWA_EXTRA_Y, layoutSystem } from '../diagram/layout';
import { boardSheetSvg } from '../diagram/boardSheet';
import { addG10RiserMockup } from '../model/riserMockup';
import { legendEntries } from '../diagram/IecSymbols';
import type { DrawnProject } from '../diagram/separateBoards';
import SystemDiagram from './SystemDiagram';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const noop = () => {};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const renderSld = (project: typeof sampleProject, onSelectFeeder = vi.fn(), onSelectBoard = vi.fn()) => {
  const results = evaluateProject(project);
  act(() => {
    root.render(
      <SystemDiagram
        project={project}
        calcProject={project}
        results={results}
        selectedFeederId={null}
        selectedBoardId={null}
        onSelectFeeder={onSelectFeeder}
        onSelectBoard={onSelectBoard}
        hideLegend
      />
    );
  });
  return { onSelectFeeder, onSelectBoard, results };
};

describe('SystemDiagram busbar riser outgoing way', () => {
  it('feeds the busway at its left end (first tap-off), closes board frame above it, omits "1 WAY", and places busway data under its title', () => {
    const g10 = addG10RiserMockup({ ...sampleProject, boards: [], feeders: [], busRisers: [], building: undefined });
    const layout = layoutSystem(g10.project, DEWA_EXTRA_Y, { frames: true });

    expect(layout.risers).toHaveLength(1);
    const rn = layout.risers[0];
    expect(rn.boardId).toBe(g10.sourceBoardId);
    expect(rn.taps).toHaveLength(11);
    // 1. Feed point drops at the LEFT end (lowest floor = first tap-off), not mid-span.
    expect(rn.x).toBe(rn.taps[0].x);
    expect(rn.x - rn.buswayX1).toBe(24);
    expect(rn.x).toBeLessThan((rn.buswayX1 + rn.buswayX2) / 2);

    // Zero direct cable feeders on the source board (all 11 belong to the riser).
    expect(layout.feeders.filter((f) => f.feeder.boardId === g10.sourceBoardId)).toHaveLength(0);
    // Source board busbar stays on canvas and does not clip negative.
    const srcNode = layout.boards.find((b) => b.board.id === g10.sourceBoardId)!;
    expect(srcNode.busX1).toBeGreaterThan(0);

    const { onSelectFeeder, onSelectBoard } = renderSld(g10.project);

    const breakers = host.querySelectorAll('[data-riser-breaker]');
    const busways = host.querySelectorAll('[data-riser-busway]');
    const taps = host.querySelectorAll('[data-tap-off]');
    expect(breakers).toHaveLength(1);
    expect(busways).toHaveLength(1);
    expect(taps).toHaveLength(11);

    expect(breakers[0].textContent).toContain('800 A TP ACB');
    expect(breakers[0].textContent).toContain('50 kA');
    expect(busways[0].textContent).toContain('G+10 Main Busbar Riser');
    expect(busways[0].textContent).toContain('1000 A Cu Busway · 52.9 m');
    expect(busways[0].textContent).toContain('11 tap-offs');

    // 2. Do not label the source busbar "1 WAY" (and no fake "other ways" stub).
    const srcBoardGroup = host.querySelector(`g.bd[data-lv-id="board:${g10.sourceBoardId}"]`)!;
    expect(srcBoardGroup.textContent).toContain('2500 A TPN+E COPPER BUSBAR');
    expect(srcBoardGroup.textContent).not.toContain('1 WAY');
    expect(srcBoardGroup.textContent?.toLowerCase()).not.toContain('other ways');

    // 3 & 4. Source board frame closes above busway; info box does not overlap busbar or incomer.
    const frameRect = srcBoardGroup.querySelector('.panel-frame rect.frame-ln')!;
    const sumBox = srcBoardGroup.querySelector('.panel-frame rect.sum-box')!;
    const busLine = srcBoardGroup.querySelector('line.bus')!;
    const buswayRect = busways[0].querySelector('rect.bus-hit')!;
    const frameBottom = Number(frameRect.getAttribute('y')) + Number(frameRect.getAttribute('height'));
    const buswayTop = Number(buswayRect.getAttribute('y'));
    expect(frameBottom).toBeLessThan(buswayTop - 40);

    const sumBottom = Number(sumBox.getAttribute('y')) + Number(sumBox.getAttribute('height'));
    const sumRight = Number(sumBox.getAttribute('x')) + Number(sumBox.getAttribute('width'));
    const busY = Number(busLine.getAttribute('y1'));
    const incomerX = Number(srcBoardGroup.querySelector('line.ln')!.getAttribute('x1'));
    expect(Number(busLine.getAttribute('x1'))).toBeGreaterThan(0);
    expect(sumBottom).toBeLessThan(busY);
    expect(sumRight).toBeLessThan(incomerX);

    // The trunking, its flange and end cap, and each tap-off unit with its breaker come from the symbol library.
    expect(busways[0].querySelectorAll('[data-lib="busduct"]')).toHaveLength(1);
    expect([...busways[0].querySelectorAll('[data-sym]')].map((s) => s.getAttribute('data-sym'))).toEqual(['flange', 'endcap']);
    for (const t of taps) expect([...t.querySelectorAll('[data-sym]')].slice(0, 2).map((s) => s.getAttribute('data-sym'))).toEqual(['tapoff', 'cb']);

    // 7. Busway data sits directly under the busway title near the left end, not at the far right.
    const titleEl = busways[0].querySelector('text.dev')!;
    const dataEl = busways[0].querySelector('[data-busway-data]')!;
    const buswayLeft = Number(buswayRect.getAttribute('x'));
    const buswayWidth = Number(buswayRect.getAttribute('width'));
    expect(Number(dataEl.getAttribute('x'))).toBe(Number(titleEl.getAttribute('x')));
    expect(dataEl.getAttribute('text-anchor')).toBe('start');
    expect(Number(dataEl.getAttribute('x'))).toBeLessThan(buswayLeft + buswayWidth / 2);
    expect(Number(dataEl.getAttribute('y'))).toBeGreaterThan(Number(titleEl.getAttribute('y')));
    expect(Number(dataEl.getAttribute('y'))).toBeLessThan(buswayTop);

    // Clicking a tap-off selects its incoming feeder; clicking the busway selects the source board.
    act(() => { (taps[0] as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onSelectFeeder).toHaveBeenCalledWith(rn.taps[0].feeder.id);

    act(() => { (busways[0] as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onSelectBoard).toHaveBeenCalledWith(g10.sourceBoardId);
  });

  it('labels tap-off cables once per run with one TYP. after the repeated label and re-labels any different cable', () => {
    const g10 = addG10RiserMockup({ ...sampleProject, boards: [], feeders: [], busRisers: [], building: undefined });
    renderSld(g10.project);

    // G+10: tap 0 (G) = 120 mm², taps 1..10 (L01..L10) = 70 mm².
    const taps = Array.from(host.querySelectorAll('[data-tap-off]'));
    expect(taps).toHaveLength(11);
    expect(taps[0].querySelector('[data-tap-cable]')?.textContent).toContain('120mm²');
    expect(taps[0].textContent).not.toContain('TYP.');
    expect(taps[1].querySelector('[data-tap-cable]')?.textContent).toContain('70mm²');
    expect(taps[1].querySelector('[data-tap-cable-sub]')?.textContent).toContain('TYP.');
    for (let i = 2; i < taps.length; i++) {
      expect(taps[i].querySelector('[data-tap-cable]')).toBeNull();
      expect(taps[i].querySelector('[data-tap-cable-sub]')).toBeNull();
      expect(taps[i].textContent).not.toContain('TYP.');
    }
    expect((host.textContent?.match(/TYP\./g) ?? [])).toHaveLength(1);

    // Give tap 5 (L05) a different cable (95 mm²): it gets its own label, and L06 re-labels 70 mm² + TYP.
    const l05BoardId = g10.panelIds[5];
    const varied = {
      ...g10.project,
      feeders: g10.project.feeders.map((f) => (f.feedsBoardId === l05BoardId ? { ...f, cableCsaMm2: 95 } : f))
    };
    renderSld(varied);
    const vTaps = Array.from(host.querySelectorAll('[data-tap-off]'));
    expect(vTaps[5].querySelector('[data-tap-cable]')?.textContent).toContain('95mm²');
    expect(vTaps[5].textContent).not.toContain('TYP.');
    expect(vTaps[6].querySelector('[data-tap-cable]')?.textContent).toContain('70mm²');
    expect(vTaps[6].querySelector('[data-tap-cable-sub]')?.textContent).toContain('TYP.');
    for (let i = 7; i < vTaps.length; i++) {
      expect(vTaps[i].querySelector('[data-tap-cable]')).toBeNull();
    }
  });

  it('omits floor boards downstream DB stubs on this view while each SMDB keeps its own drawing', () => {
    const g10 = addG10RiserMockup({ ...sampleProject, boards: [], feeders: [], busRisers: [], building: undefined });
    const smdbG = g10.panelIds[0];
    const smdbL01 = g10.panelIds[1];
    const withDbs = {
      ...g10.project,
      boards: [
        ...g10.project.boards,
        { id: 'DB-G-1', name: 'Ground lighting DB', kind: 'DB' as const, upstreamId: smdbG, ratedCurrentA: 100 },
        { id: 'DB-L01-1', name: 'L01 apartment DB', kind: 'DB' as const, upstreamId: smdbL01, ratedCurrentA: 100 }
      ],
      feeders: [
        ...g10.project.feeders,
        { id: 'F-DB-G-1', boardId: smdbG, feedsBoardId: 'DB-G-1', name: 'To DB-G-1', loadKw: 20, demandFactor: 0.8, powerFactor: 0.9, lengthM: 12, cableCsaMm2: 16, cores: 4 as const, breakerRatingA: 63, breakerIcuKa: 10, breakerType: 'MCCB' as const },
        { id: 'F-DB-L01-1', boardId: smdbL01, feedsBoardId: 'DB-L01-1', name: 'To DB-L01-1', loadKw: 18, demandFactor: 0.8, powerFactor: 0.9, lengthM: 12, cableCsaMm2: 16, cores: 4 as const, breakerRatingA: 63, breakerIcuKa: 10, breakerType: 'MCCB' as const }
      ]
    };

    const layout = layoutSystem(withDbs, DEWA_EXTRA_Y, { frames: true });
    // All 11 floor SMDBs sit as boxed panels under their tap-offs; none of their outgoing ways or downstream DBs are drawn here.
    for (const id of g10.panelIds) {
      const node = layout.boards.find((b) => b.board.id === id);
      expect(node?.boxed).toBe(true);
      expect(layout.feeders.some((f) => f.feeder.boardId === id)).toBe(false);
    }
    expect(layout.boards.some((b) => b.board.id === 'DB-G-1' || b.board.id === 'DB-L01-1')).toBe(false);

    const { results } = renderSld(withDbs);
    expect(host.querySelector('[data-lv-id="board:DB-G-1"]')).toBeNull();
    expect(host.querySelector('[data-lv-id="board:DB-L01-1"]')).toBeNull();
    expect(host.textContent).not.toContain('DB-G-1');
    expect(host.textContent).not.toContain('DB-L01-1');

    // Each SMDB still keeps its own drawing with its downstream DBs.
    const smdbBoard = withDbs.boards.find((b) => b.id === smdbG)!;
    const sheet = boardSheetSvg(withDbs, smdbBoard, results);
    expect(sheet.svg).toContain('DB-G-1');
  });

  it('keeps non-riser ways beside the busbar riser on a mixed source board', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    const baseFeeders = sampleProject.feeders.filter((f) => f.boardId === 'MDB-1');
    const layout = layoutSystem(m.project, DEWA_EXTRA_Y, { frames: true });
    expect(layout.risers).toHaveLength(1);
    expect(layout.risers[0].taps).toHaveLength(11);
    expect(layout.risers[0].x).toBe(layout.risers[0].taps[0].x);
    expect(layout.feeders.filter((f) => f.feeder.boardId === 'MDB-1')).toHaveLength(baseFeeders.length);

    renderSld(m.project);
    // All original outgoing ways on MDB-1 are rendered beside the riser way.
    for (const f of baseFeeders) {
      expect(host.querySelector(`[data-lv-id="feeder:${f.id}"]`)).not.toBeNull();
    }
    const mdbGroup = host.querySelector('g.bd[data-lv-id="board:MDB-1"]')!;
    expect(mdbGroup.textContent).not.toContain('1 WAY');
  });

  it('renders sampleProject with no busbar risers identically', () => {
    const plain = layoutSystem(sampleProject);
    const noRisers = layoutSystem({ ...sampleProject, busRisers: [] });
    expect(plain.risers).toEqual([]);
    expect(plain).toEqual(noRisers);

    const results = evaluateProject(sampleProject);
    const a = renderToStaticMarkup(
      <SystemDiagram project={sampleProject} calcProject={sampleProject} results={results} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} hideLegend />
    );
    const b = renderToStaticMarkup(
      <SystemDiagram project={{ ...sampleProject, busRisers: [] }} calcProject={sampleProject} results={results} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} hideLegend />
    );
    expect(a).toBe(b);
    expect(a).not.toContain('data-riser-busway');
    expect(a).not.toContain('data-tap-off');
  });

  it('lists the trunking and the tap-off once in a legend, on a joined SLD and on a set that also has the riser sheet', () => {
    const { project: p, sourceBoardId: src } = addG10RiserMockup(sampleProject);
    for (const q of [p, { ...p, riserUp: src, pitsToo: [] } as unknown as DrawnProject]) {
      const keys = legendEntries(q).map((e) => e.key);
      for (const k of ['busduct', 'tapoff']) expect(keys.filter((x) => x === k), k).toHaveLength(1);
    }
    expect(legendEntries({ ...p, busRisers: [] }).map((e) => e.key)).not.toContain('busduct');
  });
});
