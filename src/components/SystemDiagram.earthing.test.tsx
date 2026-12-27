// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram, { mvFeedLines } from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { newProject, type Board, type Project } from '../types';
import { textWidth } from '../diagram/panelLabels';

const noop = () => {};

const draw = (project: Project) => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <SystemDiagram project={project} calcProject={project} results={[]}
      selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />
  );
  return host;
};

const root = (id: string): Board => ({
  id,
  name: id,
  kind: 'MDB',
  sourceKva: 1000,
  sourceImpedancePct: 6,
  ratedCurrentA: 1600
});

describe('SLD main earth-pit arrangement', () => {
  it('stands the pits side by side outside the panel frame, each on its own conductor and test link from the MET', () => {
    const host = draw(sampleProject);
    const earth = host.querySelector<SVGGElement>('.earth-pit[data-board-id="MDB-1"]')!;
    const met = earth.querySelector<SVGLineElement>('.met-bar')!;
    // MDB-1's own frame and name box: the nearest ones left of its MET.
    const nearest = (sel: string) => [...host.querySelectorAll<SVGRectElement>(sel)]
      .filter((r) => Number(r.getAttribute('x')) < Number(met.getAttribute('x1')))
      .sort((a, b) => Number(b.getAttribute('x')) - Number(a.getAttribute('x')))[0];
    const frameX = Number(nearest('.panel-frame .frame-ln').getAttribute('x'));
    const summary = nearest('.panel-frame .sum-box');
    const pits = [...earth.querySelectorAll<SVGRectElement>('.earth-electrode rect')];
    const links = [...earth.querySelectorAll<SVGRectElement>('.test-link')];
    const routes = [...earth.querySelectorAll<SVGPathElement>('.earth-to-met')];
    const n = (el: Element, a: string) => Number(el.getAttribute(a));

    expect(pits).toHaveLength(2);
    expect(links).toHaveLength(2);
    expect([...earth.querySelectorAll('.test-link-label')].map((t) => t.textContent)).toEqual(['TL1', 'TL2']);
    // Vertical MET inside the frame, under the name box.
    expect(n(met, 'x1')).toBe(n(met, 'x2'));
    expect(n(met, 'x1')).toBeGreaterThan(frameX);
    expect(n(met, 'y1')).toBeGreaterThan(n(summary, 'y') + n(summary, 'height'));
    // Pits and test links outside the frame; pits on one line, so the spacing reads horizontally.
    for (const el of [...pits, ...links]) expect(n(el, 'x') + n(el, 'width')).toBeLessThan(frameX);
    expect(new Set(pits.map((p) => p.getAttribute('y'))).size).toBe(1);
    // One straight conductor per pit, evenly spaced along the MET.
    const ys = routes.map((r) => Number(/^M[\d.]+ ([\d.]+) H[\d.]+$/.exec(r.getAttribute('d')!)![1]));
    const [top, bot] = [n(met, 'y1'), n(met, 'y2')];
    expect(ys[0] - top).toBeCloseTo(ys[1] - ys[0], 5);
    expect(bot - ys[1]).toBeCloseTo(ys[1] - ys[0], 5);
  });

  it('keeps the transformer earth labels off the panel frame when a protection unit and a second location row lift it', () => {
    const at = (location: string) => {
      const host = draw({ ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, location, protection: { ctRatio: '1600/5' } } : b)) });
      const labels = [...host.querySelectorAll<SVGTextElement>('.earth-pit[data-board-id="MDB-1"] .tx-earth text')];
      const summaryX = Number(host.querySelector('.earth-pit[data-board-id="MDB-1"] .met-bar')!.getAttribute('x1'));
      const frame = [...host.querySelectorAll<SVGRectElement>('.panel-frame .frame-ln')].filter((r) => Number(r.getAttribute('x')) < summaryX)
        .sort((a, b) => Number(b.getAttribute('x')) - Number(a.getAttribute('x')))[0];
      return { labels, top: Number(frame.getAttribute('y')) };
    };
    const short = at('LV room'), long = at('Low voltage room beside the ramp');
    expect(long.top).toBe(short.top - 11);
    for (const { labels, top } of [short, long]) {
      expect(labels.map((t) => t.textContent!.replace(/ ·.*/, ''))).toEqual(['N EARTH', 'BODY EARTH']);
      for (const t of labels) expect(Number(t.getAttribute('y')) + 1.5).toBeLessThan(top);
    }
    // One row: under the symbols, as before. Two rows: beside them, away from the incomer.
    expect(short.labels.map((t) => t.getAttribute('text-anchor'))).toEqual(['middle', 'middle']);
    expect(long.labels.map((t) => t.getAttribute('text-anchor'))).toEqual(['end', 'start']);
  });

  it('marks the unframed earth pit location with a dashed frame, its spacing clear of the earth symbols', () => {
    for (const project of [newProject('New')]) {
      const host = draw(project);
      const id = project.boards.find((b) => !b.upstreamId)!.id;
      const earth = host.querySelector<SVGGElement>(`.earth-pit[data-board-id="${id}"]`)!;
      const zone = earth.querySelector<SVGRectElement>('rect.earth-pit-zone')!;
      expect(zone.getAttribute('class')).toContain('interlock');
      const n = (el: Element, a: string) => Number(el.getAttribute(a));
      const zx = n(zone, 'x'), zy = n(zone, 'y'), zr = zx + n(zone, 'width'), zb = zy + n(zone, 'height');
      // Every electrode and earth symbol inside the frame.
      for (const el of earth.querySelectorAll('.earth-electrode rect, .earth-electrode line')) {
        const x1 = n(el, el.tagName === 'rect' ? 'x' : 'x1'), y1 = n(el, el.tagName === 'rect' ? 'y' : 'y1');
        const x2 = el.tagName === 'rect' ? x1 + n(el, 'width') : n(el, 'x2'), y2 = el.tagName === 'rect' ? y1 + n(el, 'height') : n(el, 'y2');
        expect(Math.min(x1, x2)).toBeGreaterThan(zx);
        expect(Math.max(x1, x2)).toBeLessThan(zr);
        expect(Math.min(y1, y2)).toBeGreaterThan(zy);
        expect(Math.max(y1, y2)).toBeLessThan(zb);
      }
      // The spacing label reads below the lowest earth symbol, inside the frame.
      const label = [...earth.querySelectorAll<SVGTextElement>('text')].find((t) => / m \(MIN\)$/.test(t.textContent ?? ''))!;
      const lowest = Math.max(...[...earth.querySelectorAll('.earth-electrode line')].map((l) => n(l, 'y2')));
      expect(n(label, 'y') - 7).toBeGreaterThan(lowest);
      expect(n(label, 'y')).toBeLessThan(zb);
      const w = textWidth(label.textContent!, 7);
      expect(n(label, 'x') - w / 2).toBeGreaterThan(zx);
      expect(n(label, 'x') + w / 2).toBeLessThan(zr);
      // The MET and its label stay outside the frame, in the board.
      const met = earth.querySelector('.met-bar')!;
      const metText = [...earth.querySelectorAll('text')].find((t) => t.textContent === 'MET')!;
      expect(n(met, 'x1')).toBeGreaterThan(zr);
      expect(n(metText, 'x') - textWidth('MET', 8, true)).toBeGreaterThan(zr);
    }
    // A framed DEWA main board keeps its pits outside the panel frame, with no extra frame.
    expect(draw(sampleProject).querySelector('.earth-pit[data-board-id="MDB-1"] .earth-pit-zone')).toBeNull();
  });

  it('keeps the unframed pits clear of the board\'s dashed frame, and the MET bar clear of the incomer', () => {
    for (const pits of [1, 2, 3]) {
      const host = draw({ ...newProject('New'), boards: [{ ...root('MDB-1'), earthing: { pits } } as Board], feeders: [], ties: [] });
      const n = (el: Element, a: string) => Number(el.getAttribute(a));
      const earth = host.querySelector('.earth-pit')!, frame = host.querySelector('.board-frame .frame-ln')!;
      const zone = earth.querySelector('.earth-pit-zone')!, met = earth.querySelector('.met-bar')!;
      expect(earth.querySelectorAll('.earth-electrode')).toHaveLength(pits);
      expect(n(frame, 'x') - n(zone, 'x') - n(zone, 'width')).toBeGreaterThanOrEqual(12);
      const incomerX = n(host.querySelector('.board-sym g.iec')!, 'data-sym-x');
      expect(incomerX - n(met, 'x2')).toBeGreaterThanOrEqual(30);
      const label = [...earth.querySelectorAll('text')].find((t) => t.textContent === 'MET')!;
      expect(n(label, 'x') - textWidth('MET', 8, true)).toBeGreaterThan(n(frame, 'x'));
    }
  });

  it('shares one RMU tag between its transformers on the LV tab, with a cable of its own to each', () => {
    const p: Project = { ...newProject('New'), boards: ['MDB-1', 'MDB-2', 'MDB-3'].map((id, i) => ({ ...root(id), rmu: i < 2 ? 'RMU-1' : 'RMU-2', substation: 'SS-1' })), feeders: [], ties: [] };
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(<SystemDiagram project={p} calcProject={p} results={[]} lvSide selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />);
    expect([...host.querySelectorAll('.mv-from text')].map((t) => t.textContent)).toEqual(['From RMU-1 · SS-1', 'From RMU-2 · SS-1']);
    const drops = [...host.querySelectorAll('g.tx > line.mv')].map((l) => [Number(l.getAttribute('x1')), Number(l.getAttribute('y1'))]);
    expect(host.querySelectorAll('.mv-way')).toHaveLength(2);
    // Only the transformer with a tag of its own has the single line.
    expect(drops).toHaveLength(1);
    expect(drops[0][1]).toBe(50);
  });

  it('runs each transformer\'s cable from its own point on the RMU tag, none touching another', () => {
    for (const xs of [[100, 500], [100, 300, 500], [100, 420, 900], [100, 700, 900], [100, 300, 500, 900], [100, 200, 300, 400, 500]]) {
      const cx = (xs[0] + xs[xs.length - 1]) / 2;
      const segs = mvFeedLines(xs, cx, 130, 102).map((d) => {
        const m = /^M([\d.]+) 50(?: V([\d.]+) H([\d.]+))? V102$/.exec(d)!, a = Number(m[1]);
        if (!m[2]) return [[a, 50, a, 102]];
        const y = Number(m[2]), b = Number(m[3]);
        return [[a, 50, a, y], [Math.min(a, b), y, Math.max(a, b), y], [b, y, b, 102]];
      });
      expect(segs.map((s) => s[s.length - 1][0])).toEqual(xs);
      expect(new Set(segs.map((s) => s[0][0])).size).toBe(xs.length);
      segs.forEach((s, i) => segs.slice(i + 1).forEach((t) => {
        for (const p of s) for (const q of t) expect(p[0] <= q[2] && q[0] <= p[2] && p[1] <= q[3] && q[1] <= p[3], `${xs}`).toBe(false);
      }));
    }
  });

  it('LV tab: three transformers on one RMU have its tag over the middle one, whose cable drops straight', () => {
    const boards = ['MDB-1', 'MDB-2', 'MDB-3'].map((id) => ({ ...root(id), rmu: 'RMU-3', substation: 'SS-3' }));
    const project: Project = { ...newProject('S'), boards, feeders: [] };
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(<SystemDiagram project={project} calcProject={project} results={[]} lvSide selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />);
    const ways = [...host.querySelectorAll('.mv-way')].map((w) => w.getAttribute('d')!);
    expect(ways).toHaveLength(3);
    // The outer cables drop well clear of the tag before they turn.
    for (const i of [0, 2]) expect(Number(/ V([\d.]+) H/.exec(ways[i])![1])).toBeGreaterThanOrEqual(66);
    expect(ways[1]).toMatch(/^M[\d.]+ 50 V102$/);
    expect(`M${host.querySelector('.mv-from text')!.getAttribute('x')} 50 V102`).toBe(ways[1]);
  });

  it('keeps the heading of a framed board\'s single earth pit left of the frame', () => {
    const f = sampleProject.feeders[0];
    const project: Project = { ...newProject('S'), boards: [{ ...root('MDB-1'), earthing: { pits: 1 } }], feeders: [1, 2, 3].map((i) => ({ ...f, id: `F${i}`, boardId: 'MDB-1', feedsBoardId: undefined })) };
    const host = draw(project);
    const head = [...host.querySelectorAll('.earth-pit text')].find((t) => t.textContent === 'LV EARTH PITS (1 NO.)')!;
    const frame = host.querySelector('.bd[data-lv-id="board:MDB-1"] .panel-frame rect.frame-ln')!;
    expect(Number(head.getAttribute('x')) + textWidth(head.textContent!, 8, true)).toBeLessThan(Number(frame.getAttribute('x')));
  });

  it('gives a new project\'s lone DEWA main board its earth detail in a band clear of the incomer', () => {
    const project = newProject('New');
    const host = draw(project);
    const id = project.boards.find((b) => !b.upstreamId)!.id;
    const earth = host.querySelector<SVGGElement>(`.earth-pit[data-board-id="${id}"]`)!;
    const panel = host.querySelector<SVGGElement>(`g.bd[data-lv-id="board:${id}"] .board-sym g.iec`)!;
    // No outgoing ways: the board is drawn as a board symbol centred on the incomer line, its lead-in starting at its top.
    const incomerX = Number(panel.getAttribute('data-sym-x')), panelY = Number(panel.getAttribute('data-sym-y')) - 16 * Number(panel.getAttribute('data-sym-s'));
    const isMet = (el: Element) => el.classList.contains('met-bar') || el.textContent === 'MET';
    const parts = [...earth.querySelectorAll<SVGGraphicsElement>('rect, text, line')].filter((el) => !el.closest('.tx-earth'));
    const ys = parts.map((el) => Number(el.getAttribute('y') ?? el.getAttribute('y1'))).filter(Number.isFinite);
    // Below the transformer band; all but the MET above the incomer device (34 above the panel).
    expect(Math.min(...ys)).toBeGreaterThan(150);
    expect(Math.max(...parts.filter((el) => !isMet(el)).map((el) => Number(el.getAttribute('y') ?? el.getAttribute('y1'))))).toBeLessThanOrEqual(panelY - 34);
    // The MET bar clears the incomer's voltage label (DEWA draws it higher, where the MET was).
    const volt = [...host.querySelectorAll<SVGTextElement>('g.tx text.m')].find((t) => / V$/.test(t.textContent ?? ''))!;
    const metY = Number(earth.querySelector('.met-bar')!.getAttribute('y1'));
    expect(metY - Number(volt.getAttribute('y'))).toBeGreaterThanOrEqual(8);
    expect(metY).toBeLessThan(panelY);
    // Pits, test link and MET all left of the incomer line; MET outside the panel box.
    for (const el of earth.querySelectorAll<SVGRectElement>('.earth-electrode rect, .test-link')) {
      expect(Number(el.getAttribute('x')) + Number(el.getAttribute('width'))).toBeLessThan(incomerX);
    }
    // Every note ends left of the incomer line too.
    for (const t of earth.querySelectorAll<SVGTextElement>('text')) {
      if (t.closest('.tx-earth') || t.getAttribute('text-anchor')) continue;
      const px = t.classList.contains('b') ? 8 : Number.parseFloat((t.getAttribute('style') ?? '').replace(/.*font-size:\s*/, '')) || 8;
      expect(Number(t.getAttribute('x')) + textWidth(t.textContent ?? '', px, t.classList.contains('b'))).toBeLessThan(incomerX);
    }
    const met = earth.querySelector<SVGLineElement>('.met-bar')!;
    expect(Number(met.getAttribute('x2'))).toBeLessThan(incomerX);
    expect(earth.querySelector('.earth-to-met')!.getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+ V[\d.]+$/);
    // The test link drops left of the voltage label, onto the MET.
    const drop = Number(/^M([\d.]+)/.exec(earth.querySelector('.earth-to-met')!.getAttribute('d')!)![1]);
    expect(drop).toBeLessThan(Number(volt.getAttribute('x')) - textWidth(volt.textContent!, 11));
    expect(drop).toBeGreaterThan(Number(met.getAttribute('x1')));
    // The electrode note is on two lines, keeping the detail narrow.
    const notes = [...earth.querySelectorAll('text')].map((t) => t.textContent);
    expect(notes).toContain('MIN. 3 m ELECTRODE WITH');
    expect(notes).toContain('INSPECTION PIT AND COVER');
  });

  it('draws the planned LV earth pit for each of two adjacent transformer-fed panels', () => {
    const project: Project = {
      ...sampleProject,
      boards: [root('MDB-1'), root('MDB-2')],
      feeders: [],
      ties: [],
      earthingPlan: {},
      earthPitIds: undefined
    };
    const host = draw(project);
    const earth = [...host.querySelectorAll<SVGGElement>('.earth-pit')];

    expect(earth.map((g) => g.dataset.boardId)).toEqual(['MDB-1', 'MDB-2']);
    expect(earth.map((g) => g.querySelectorAll('.earth-electrode').length)).toEqual([1, 1]);
    expect(earth.map((g) => g.querySelectorAll('.test-link').length)).toEqual([1, 1]);
    // Each board's pits stay clear of the board on its left.
    const met2 = earth[1].querySelector<SVGLineElement>('.met-bar')!;
    const pit2 = earth[1].querySelector<SVGRectElement>('.earth-electrode rect')!;
    expect(Number(pit2.getAttribute('x'))).toBeGreaterThan(Number(earth[0].querySelector('.met-bar')!.getAttribute('x1')));
    expect(Number(pit2.getAttribute('x'))).toBeLessThan(Number(met2.getAttribute('x2')));
  });
});
