// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { evaluateProject } from '../calc/electrical';
import { sampleProject } from '../data/sampleProject';
import { printableSvg } from '../diagram/exportSvg';
import { registerHtml } from '../docs/drawingRegister';
import { sheetTitleBlock } from '../docs/sldSheet';
import type { Project } from '../types';
import SingleLineDiagram from './SingleLineDiagram';
import SystemDiagram from './SystemDiagram';

/** Faults seen on printed sheets: white labels, cut sheet numbers, screen signs and a second revision. */
const noop = () => {};
vi.stubGlobal('SVGTextElement', class {}); // not in jsdom
const host = (html: string) => { document.body.innerHTML = html; return document.body; };
const system = (project: Project) => host(renderToStaticMarkup(
  <SystemDiagram project={project} calcProject={project} results={evaluateProject(project)} hideLegend
    selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} />));
const board = (project: Project, id: string) => host(renderToStaticMarkup(
  <SingleLineDiagram board={project.boards.find((b) => b.id === id)!} project={project} selected={null} onSelect={noop}
    results={evaluateProject(project).filter((r) => r.feeder.boardId === id)} />));
const printed = (el: Element) => new DOMParser().parseFromString(printableSvg(el.querySelector('svg')!, 100, 50), 'image/svg+xml');

describe('printed sheets', () => {
  it('keep the white edge of a label behind its letters', () => {
    const el = host('<svg xmlns="http://www.w3.org/2000/svg"><text class="res" style="paint-order: stroke; stroke: rgb(255, 255, 255); stroke-width: 3px; stroke-linejoin: round">12 A</text><text class="plain">x</text></svg>');
    const style = printed(el).querySelector('.res')!.getAttribute('style')!;
    // jsdom does not know paint-order in every version; the property must at least be read and written when it is there.
    expect(style).toContain('stroke-width:3px');
    const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({ color: '', getPropertyValue: (p: string) => (p === 'paint-order' ? 'stroke' : '') }) as unknown as CSSStyleDeclaration);
    try { expect(printed(el).querySelector('.res')!.getAttribute('style')).toContain('paint-order:stroke'); } finally { spy.mockRestore(); }
  });

  it('give small text on a frame a white edge', () => {
    const el = host('<svg xmlns="http://www.w3.org/2000/svg"><text data-print-halo="" style="font-size: 7px">N EARTH</text></svg>');
    expect(printed(el).querySelector('text')!.getAttribute('style')).toMatch(/paint-order:stroke;stroke-linejoin:round;stroke:#ffffff;stroke-width:3px/);
  });

  it('show the whole number of the sheet a way goes to', () => {
    const f = sampleProject.feeders.find((x) => !x.feedsBoardId && x.boardId === 'SMDB-FF')!;
    const p = { ...sampleProject, feeders: sampleProject.feeders.map((x) => (x.id === f.id ? { ...x, name: 'To MCC-15 — sheet E-SLD-012' } : x)) };
    const texts = [...system(p).querySelectorAll('text')].map((t) => t.textContent);
    expect(texts).toContain('To MCC-15');
    expect(texts).toContain('sheet E-SLD-012');
  });

  it('print a way\'s name of up to 26 letters whole, squeezed into its slot', () => {
    const f = sampleProject.feeders.find((x) => !x.feedsBoardId && x.boardId === 'SMDB-FF')!;
    const p = { ...sampleProject, feeders: sampleProject.feeders.map((x) => (x.id === f.id ? { ...x, name: 'Meeting room fan coil unit' } : x)) };
    const t = [...system(p).querySelectorAll('text')].find((x) => x.textContent === 'Meeting room fan coil unit')!;
    expect(Number(t.getAttribute('data-fit-width'))).toBeGreaterThan(100);
  });

  it('leave the loading bar and the check dot of a board diagram on the screen', () => {
    const el = board(sampleProject, 'SMDB-FF');
    expect(el.querySelectorAll('.status-dot, .screen-bar').length).toBeGreaterThan(2);
    expect(printed(el).querySelectorAll('.status-dot, .screen-bar')).toHaveLength(0);
  });

  it('draw an RCBO on the board diagram where the circuit has one', () => {
    const f = sampleProject.feeders.find((x) => x.boardId === 'DB-GF1')!;
    const p = { ...sampleProject, feeders: sampleProject.feeders.map((x) => (x.id === f.id ? { ...x, breakerRatingA: 32, breakerType: 'C' as const, rcdMa: 30, rcbo: true } : x)) };
    const way = board(p, 'DB-GF1').querySelector(`[data-way="${f.id}"]`)!;
    expect(way.textContent).toMatch(/32 A \w+ RCBO/);
    expect(way.querySelector('[data-sym="rcbo"]')).not.toBeNull();
  });

  it('name one revision on the title block and in the revision table', () => {
    const t = sheetTitleBlock({ ...sampleProject, revisions: undefined }, { no: 'E-1', title: 'T', count: 1, index: 1, rev: 'A' });
    expect(t.revision).toBe('A');
    expect(t.history.map((h) => [h.id, h.description])).toEqual([['A', 'Not issued']]);
  });

  it('title the register for every kind of drawing', () => {
    expect(registerHtml(sampleProject, [], 'A', '2026-01-01')).not.toMatch(/single line diagrams/i);
  });
});
