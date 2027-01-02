// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { evaluateProject } from '../calc/electrical';
import { applyDrop, removeTie, TIE_OPERATION, tieRatings, updateTie } from '../model/sldEdit';
import type { Project } from '../types';
import { textWidth } from '../diagram/panelLabels';

const noop = () => {};
const tied = (): Project => {
  let p = applyDrop(sampleProject, { kind: 'transformer' }, { type: 'canvas' }).project;
  p = applyDrop(p, { kind: 'tie' }, { type: 'bus', boardId: 'MDB-1' }).project;
  return p;
};
/** The same with an outgoing way on MDB-2, so both are drawn as panels. */
const tiedPanels = (): Project => {
  const p = tied(), f = p.feeders.find((x) => x.boardId === 'MDB-1' && !x.feedsBoardId) ?? p.feeders[0];
  return { ...p, feeders: [...p.feeders, { ...f, id: 'M2-F1', boardId: 'MDB-2', feedsBoardId: undefined }] };
};
const coupler = (p: Project) => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <SystemDiagram project={p} calcProject={p} results={evaluateProject(p)} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />
  );
  const g = host.querySelector('.sysdiag > svg g.tie')!;
  return { title: g.querySelector('title')!.textContent!, label: [...g.querySelectorAll('text')].map((t) => t.textContent).join(' | '), lines: g.querySelectorAll('line.ln').length, closedClass: g.classList.contains('closed'), g };
};

describe('bus coupler: normally open or closed', () => {
  const n = (el: Element, a: string) => Number(el.getAttribute(a));
  it('to a main board with no outgoing ways: stands past the left panel\'s frame, its label clear of that panel\'s busbar rating', () => {
    const { g } = coupler(tied());
    const host = g.closest('.sysdiag')!;
    const sym = g.querySelector('rect.sym')!, label = g.querySelector('text.b')!;
    const left = [...host.querySelectorAll('.panel-frame .frame-ln')].filter((f) => n(f, 'x') < n(sym, 'x')).sort((a, b) => n(b, 'x') - n(a, 'x'))[0];
    expect(n(left, 'x') + n(left, 'width')).toBeLessThan(n(sym, 'x'));
    const rating = [...host.querySelectorAll('.bd[data-lv-id="board:MDB-1"] .bus-t')];
    expect(rating.length).toBeGreaterThan(0);
    for (const t of rating) expect(n(t, 'x')).toBeLessThan(n(label, 'x') - textWidth(label.textContent!, 12, true) / 2);
  });

  it('is a section of its own between its two main boards, in one panel frame, the earth pits under it', () => {
    const p = tiedPanels();
    p.boards = p.boards.map((b) => (b.id === 'MDB-1' ? { ...b, earthing: { ...b.earthing, pits: 2 } } : b.id === 'MDB-2' ? { ...b, earthing: { ...b.earthing, pits: 3 } } : b));
    const { g } = coupler(p);
    const host = g.closest('.sysdiag')!;
    const joint = host.querySelector('.panel-joint')!, frame = joint.querySelector('rect')!;
    expect(joint.getAttribute('data-boards')).toBe('MDB-1 MDB-2');
    for (const id of ['MDB-1', 'MDB-2']) expect(host.querySelector(`.bd[data-lv-id="board:${id}"] .panel-frame rect.frame-ln`)).toBeNull();
    const top = n(frame, 'y'), foot = top + n(frame, 'height'), x1 = n(frame, 'x');
    const lines = [...joint.querySelectorAll('line')];
    expect(lines).toHaveLength(2);
    for (const l of lines) expect([n(l, 'y1'), n(l, 'y2')]).toEqual([top, foot]);
    const [a, b] = lines.map((l) => n(l, 'x1'));
    // The coupler in the middle of its section, its label over it, its state under it.
    const sym = g.querySelector('rect.sym')!;
    expect(n(sym, 'x') + 9).toBeCloseTo((a + b) / 2, 5);
    for (const t of g.querySelectorAll('text')) {
      const half = textWidth(t.textContent!, 12, true) / 2;
      expect(n(t, 'x') - half).toBeGreaterThan(a);
      expect(n(t, 'x') + half).toBeLessThan(b);
      expect(n(t, 'y')).toBeLessThan(foot);
    }
    for (const [id, left] of [['MDB-1', x1], ['MDB-2', b]] as const) {
      const pits = host.querySelector(`.earth-pit[data-board-id="${id}"]`)!, met = pits.querySelector('.met-bar')!;
      // The MET inside its own section, its pits and their notes under the frame, left of the board's first way.
      expect(n(met, 'x1')).toBeGreaterThan(left);
      expect(n(met, 'y1')).toBeLessThan(foot);
      for (const e of pits.querySelectorAll('.earth-electrode rect, .test-link')) expect(n(e, 'y')).toBeGreaterThan(foot);
      const head = [...pits.querySelectorAll('text')].find((t) => t.textContent!.startsWith('LV EARTH PITS'))!;
      expect(n(head, 'y')).toBeGreaterThan(foot);
      expect(n(head, 'x') - textWidth(head.textContent!, 8, true)).toBeGreaterThan(id === 'MDB-1' ? 0 : a);
      expect(n(head, 'x')).toBeLessThan(Math.min(...[...pits.querySelectorAll('.earth-electrode rect')].map((e) => n(e, 'x'))));
    }
    expect([...host.querySelectorAll('.test-link-label')].map((t) => t.textContent)).toEqual(['TL1', 'TL2', 'TL3', 'TL4', 'TL5']);
  });

  it('leaves boards without a coupler, or not side by side, in a frame each', () => {
    const p = tiedPanels();
    const draw = (q: Project) => { const h = document.createElement('div'); h.innerHTML = renderToStaticMarkup(<SystemDiagram project={q} calcProject={q} results={[]} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />); return h; };
    const none = draw({ ...p, ties: [] });
    expect(none.querySelector('.panel-joint')).toBeNull();
    expect(none.querySelector('.bd[data-lv-id="board:MDB-1"] .panel-frame rect.frame-ln')).not.toBeNull();
    const three = applyDrop(p, { kind: 'transformer' }, { type: 'canvas' }).project;
    const far = draw({ ...three, ties: [{ ...p.ties![0], b: 'MDB-3' }] });
    expect(far.querySelector('g.tie')).not.toBeNull();
    expect(far.querySelector('.panel-joint')).toBeNull();
  });

  it('updateTie sets the operation and rating; open drops the flag', () => {
    const p = tied();
    const closed = updateTie(p, 'BC-1', { closed: true, ratingA: 2000 });
    expect(closed.ties).toEqual([{ id: 'BC-1', a: 'MDB-1', b: 'MDB-2', ratingA: 2000, closed: true }]);
    expect(updateTie(closed, 'BC-1', { closed: false }).ties).toEqual([{ id: 'BC-1', a: 'MDB-1', b: 'MDB-2', ratingA: 2000 }]);
    expect(updateTie(closed, 'BC-1', { ratingA: 2500 }).ties![0]).toMatchObject({ ratingA: 2500, closed: true }); // operation kept
    expect(updateTie(p, 'BC-9', { closed: true })).toEqual({ ...p, ties: p.ties }); // unknown id: nothing changes
    expect(removeTie(closed, 'BC-1').ties).toEqual([]);
  });

  it('dialog choices: three operations; standard ratings from 400 A with the present one', () => {
    expect(Object.values(TIE_OPERATION)).toHaveLength(3);
    expect(tieRatings(1600)).toEqual(['400 A', '500 A', '630 A', '800 A', '1000 A', '1250 A', '1600 A', '2000 A', '2500 A', '3200 A', '4000 A']);
    expect(tieRatings(1500)).toContain('1500 A');
  });

  it('SLD: N/O with an open breaker, or N/C with a closed one; the click edits instead of removing', () => {
    const open = coupler(tied());
    expect(open.label).toBe('BC-1 · 1600 A 4P | N/O | INTERLOCK A: | 2 OF 3 CLOSED');
    expect(open.title).toBe('BC-1: bus coupler 1600 A, normally open — click to change or remove');
    const closed = coupler(updateTie(tied(), 'BC-1', { closed: true }));
    expect(closed.label).toBe('BC-1 · 1600 A 4P | N/C');
    expect(closed.title).toMatch(/normally closed — transformers in parallel/);
    // Closed breaker: the straight line across the symbol, as the outage scenario draws it.
    const bar = closed.g.querySelector('line.ln')!;
    expect(bar.getAttribute('y1')).toBe(bar.getAttribute('y2'));
    expect(open.g.querySelector('line.ln')!.getAttribute('y1')).not.toBe(open.g.querySelector('line.ln')!.getAttribute('y2'));
    expect(closed.closedClass).toBe(false); // the green "running" look stays for the outage scenario
  });

  it('SLD: the transformer incomers have the poles of their coupler and name its interlock', () => {
    const incomer = (q: Project) => { const h = document.createElement('div'); h.innerHTML = renderToStaticMarkup(<SystemDiagram project={q} calcProject={q} results={[]} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />); return h.querySelector('.bd[data-lv-id="board:MDB-1"]')!.textContent!; };
    const p = { ...tiedPanels() }; p.boards = p.boards.map((b) => (b.id === 'MDB-1' ? { ...b, incomerDevice: 'ACB' as const } : b));
    expect(incomer(p)).toMatch(/A 4P ACB\s*INTERLOCK A/);
    const three = incomer(updateTie(p, 'BC-1', { poles: 3, interlock: false }));
    expect(three).toMatch(/A TP ACB/);
    expect(three).not.toContain('INTERLOCK');
  });
});
