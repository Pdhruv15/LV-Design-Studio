// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from '../components/SystemDiagram';
import { runCalculations } from '../calc/runs';
import { mvSamples } from '../model/mvSamples';
import type { MvLink, Project } from '../types';
import { textWidth } from './panelLabels';

const sample = mvSamples().find((s) => s.file === '06-mesh.lvds')!.project;

/** A small seeded generator, so a failing network can be made again. */
const random = (seed: number) => {
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  // The first values of a small seed are small.
  for (let i = 0; i < 4; i++) next();
  return next;
};

/** 3 to 9 RMUs in a chain between two intakes, more links at random (some normally open), and sometimes a third intake. */
function network(seed: number): Project {
  const next = random(seed), pick = (n: number) => Math.floor(next() * n);
  const n = 3 + pick(7);
  const names = sample.rmus!.map((r) => r.name).concat('RMU-08', 'RMU-09').slice(0, n);
  const ends: [string, string][] = [['grid:IN-1', names[0]], [names[n - 1], 'grid:IN-2'], ...names.slice(1).map((b, i): [string, string] => [names[i], b])];
  for (let k = 1 + pick(5); k > 0; k--) {
    const a = names[pick(n)], b = names[pick(n)];
    if (a !== b) ends.push([a, b]);
  }
  const third = next() < 0.3;
  if (third) ends.push(['grid:IN-3', names[pick(n)]]);
  const links: MvLink[] = ends.map(([from, to], i) => ({ name: `L${i + 1}`, from, to, lengthM: 300, csaMm2: 240, metal: 'cu', ratedA: 400, ...(next() < 0.2 && i > 1 ? { openEnd: 'to' as const } : {}) }));
  const ways = (name: string) => links.filter((l) => l.from === name || l.to === name).length;
  return {
    ...sample,
    boards: sample.boards.filter((b) => names.includes(b.rmu!)),
    feeders: sample.feeders.filter((f) => sample.boards.some((b) => b.id === f.boardId && names.includes(b.rmu!))),
    rmus: names.map((name) => ({ name, config: `${'V'.repeat(Math.max(2, ways(name)))}T`, ikKa: pick(2) ? 25 : 16 })),
    substations: sample.substations?.filter((s) => names.includes(s.name.replace('SS', 'RMU'))),
    gridSources: third ? [...sample.gridSources!, { ...sample.gridSources![0], id: 'IN-3', name: 'East intake' }] : sample.gridSources,
    mvLinks: links
  };
}

type Seg = { link: string; x1: number; y1: number; x2: number; y2: number };

function drawing(p: Project) {
  const none = () => {};
  const html = renderToStaticMarkup(createElement(SystemDiagram, { project: p, results: runCalculations(p).results, hideLegend: true, selectedFeederId: null, selectedBoardId: null, onSelectFeeder: none, onSelectBoard: none }));
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const segs: Seg[] = [], hops: { link: string; x: number; y: number }[] = [];
  for (const g of doc.querySelectorAll('.mvRing-mesh [data-link]')) {
    const link = g.getAttribute('data-link')!, d = g.querySelector('path')!.getAttribute('d')!;
    let at: [number, number] = [0, 0];
    for (const [, cmd, args] of d.matchAll(/([MLA])([^MLA]+)/g)) {
      const v = args.trim().split(/\s+/).map(Number), to: [number, number] = [v[v.length - 2], v[v.length - 1]];
      if (cmd === 'L') segs.push({ link, x1: Math.min(at[0], to[0]), y1: Math.min(at[1], to[1]), x2: Math.max(at[0], to[0]), y2: Math.max(at[1], to[1]) });
      // The first of the two arcs of a hop ends at its top, over the crossed line.
      if (cmd === 'A' && to[1] < at[1]) hops.push({ link, x: to[0], y: at[1] });
      at = to;
    }
  }
  const dots = [...doc.querySelectorAll('.mvRing-mesh circle.dot')].map((c) => [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))]);
  const labels = [...doc.querySelectorAll('.mvRing-mesh text.r-cur')].map((t) => {
    const w = textWidth(t.textContent!, 10.5, true), x = Number(t.getAttribute('x')), y = Number(t.getAttribute('y'));
    return { text: t.textContent!, x1: x - w / 2, x2: x + w / 2, y1: y - 9, y2: y + 2 };
  });
  const frames = [...doc.querySelectorAll('.ss-frame rect')].map((r) => { const x = Number(r.getAttribute('x')); return { x1: x, x2: x + Number(r.getAttribute('width')) }; });
  // What an intake takes up across the drawing: its circle and its lines of text.
  const intakes = [...doc.querySelectorAll('.mvRing-mesh circle.sym')].map((c) => {
    const cx = Number(c.getAttribute('cx'));
    const widths = [...c.parentElement!.querySelectorAll('text')].map((t) => textWidth(t.textContent!, t.getAttribute('class') === 'b' ? 12 : 11, t.getAttribute('class') === 'b' || /bad/.test(t.getAttribute('class')!)));
    const half = Math.max(12, ...widths.map((w) => w / 2));
    return { x1: cx - half, x2: cx + half };
  });
  const rmuDots = doc.querySelectorAll('circle.rmu-dot').length;
  return { segs, hops, dots, labels, frames, intakes, rmuDots };
}

describe('MV mesh drawing', () => {
  it('an intake stands clear of every substation frame, its text included; joint dots on the RMU busbars', () => {
    for (const [name, p] of [['the sample', sample], ...Array.from({ length: 40 }, (_, i): [string, Project] => [`network ${i + 1}`, network(i + 1)])] as [string, Project][]) {
      const { frames, intakes, rmuDots } = drawing(p);
      expect(intakes.length, name).toBeGreaterThan(1);
      expect(frames.length, name).toBeGreaterThan(0);
      expect(rmuDots, name).toBeGreaterThan(0);
      for (const i of intakes) for (const f of frames) expect(Math.max(f.x1 - i.x2, i.x1 - f.x2), name).toBeGreaterThanOrEqual(24 - 0.5);
    }
  }, 120000);
  const nets: [string, Project][] = [['the sample', sample], ...Array.from({ length: 40 }, (_, i): [string, Project] => [`network ${i + 1}`, network(i + 1)])];
  it('runs stand 30 apart, hop every line they cross, never hop at a joint, and carry no text on a line', () => {
    let jumpers = 0, labelled = 0;
    for (const [name, p] of nets) {
      const { segs, hops, dots, labels } = drawing(p);
      jumpers += hops.length; labelled += labels.length;
      expect(segs.length, name).toBeGreaterThan(0);
      const flat = segs.filter((s) => s.y1 === s.y2 && s.x2 > s.x1), upright = segs.filter((s) => s.x1 === s.x2 && s.y2 > s.y1);
      const levels = [...new Set(flat.filter((s) => s.x2 - s.x1 > 12).map((s) => s.y1))].sort((a, b) => a - b);
      // A hop's short top (merged crossings) is not a level.
      levels.filter((y) => !hops.some((h) => h.y - 5 === y)).forEach((y, i, all) => { if (i) expect(y - all[i - 1], `${name}: level spacing`).toBeGreaterThanOrEqual(30); });
      for (const h of flat) for (const o of flat) if (h.link < o.link && h.y1 === o.y1) expect(Math.min(h.x2, o.x2) - Math.max(h.x1, o.x1), `${name}: ${h.link} on ${o.link}`).toBeLessThanOrEqual(0);
      for (const v of upright) for (const o of upright) if (v.x1 < o.x1 && v.link !== o.link && Math.min(v.y2, o.y2) > Math.max(v.y1, o.y1)) expect(o.x1 - v.x1, `${name}: ${v.link} beside ${o.link}`).toBeGreaterThanOrEqual(20);
      for (const h of flat) for (const v of upright) if (h.link !== v.link) expect(v.x1 > h.x1 + 0.5 && v.x1 < h.x2 - 0.5 && h.y1 > v.y1 + 0.5 && h.y1 < v.y2 - 0.5, `${name}: ${h.link} crosses ${v.link} with no jumper`).toBe(false);
      for (const hop of hops) expect(dots.some(([x, y]) => Math.abs(x - hop.x) < 6 && Math.abs(y - hop.y) < 1), `${name}: jumper at a joint`).toBe(false);
      for (const t of labels) {
        for (const s of segs) expect(s.x2 > t.x1 + 1 && s.x1 < t.x2 - 1 && s.y2 > t.y1 + 1 && s.y1 < t.y2 - 1, `${name}: ${t.text} on ${s.link}`).toBe(false);
        for (const o of labels) if (o !== t) expect(o.x2 > t.x1 && o.x1 < t.x2 && o.y2 > t.y1 && o.y1 < t.y2, `${name}: ${t.text} on ${o.text}`).toBe(false);
      }
    }
    // The checks above had something to look at.
    expect(jumpers).toBeGreaterThan(15);
    expect(labelled).toBeGreaterThan(200);
  }, 120000);
  it('has the levels of the approved mockup', () => {
    const { segs } = drawing(sample);
    const run = new Map<string, number>();
    for (const s of segs) if (s.y1 === s.y2 && s.x2 - s.x1 > 60) run.set(s.link, Math.min(run.get(s.link) ?? s.y1, s.y1));
    const low = Math.max(...run.values());
    expect(Object.fromEntries([...run].map(([k, y]) => [k, (low - y) / 30 + 1]).sort())).toEqual({ L01: 1, L02: 2, L03: 1, L04: 1, L05: 3, L06: 1, L07: 1, L08: 2, L09: 1, L10: 1, L11: 3, L12: 1 });
  });
});
