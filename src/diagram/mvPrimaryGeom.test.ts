import { describe, expect, it } from 'vitest';
import { newProject, type Project } from '../types';
import { sldLayout } from '../components/SystemDiagram';
import { rmuChecks } from '../calc/mvChecks';
import { setLoopNormallyOpen } from '../model/mvLoops';
import { rmuNormallyOpen } from '../model/substations';
import { primaryProject } from '../model/mvPrimary.fixture';
import { textWidth } from './panelLabels';
import { MV_ROWS, mvGeometry, mvPlan, type MvGeom } from './mvArrangement';
import { psFrameTop, PS_SPACING } from './mvPrimaryGeom';

const draw = (p: Project, ids = p.boards.map((b) => b.id)) => {
  const plan = mvPlan(p);
  return mvGeometry(p, plan, new Map(plan.order.filter((id) => ids.includes(id)).map((id, i) => [id, 400 + i * 250])), { earth: false });
};
const arcs = (d: string) => (d.match(/A/g) ?? []).length;

describe('feeders with a changeover, drawn', () => {
  it('has one busbar with a breaker per feeder, two switches and an interlock, and N/O at the alternate', () => {
    const g = draw(primaryProject());
    const [ps] = g.ps;
    expect([ps.supplies.length, ps.bars.length, ps.breakers.length]).toEqual([1, 1, 2]);
    expect(ps.labels.map((l) => l.text)).toEqual(['Feeder A', 'Feeder B']);
    expect(g.runs).toEqual([]);
    expect(g.rmus.filter((m) => m.ps?.interlock).map((m) => m.item.name)).toEqual(['RMU-01', 'RMU-02', 'RMU-03', 'RMU-04']);
    // N/O: right of the box where Feeder B is the alternate, left where Feeder A is.
    expect(g.rmus.map((m) => m.nop?.anchor)).toEqual(['start', 'start', 'end', 'end', undefined]);
    expect(g.frames.map((f) => f.foot)).toEqual(['SS-01 · RMU-01 RRT', 'SS-02 · RMU-02 RRT', 'SS-03 · RMU-03 RRT', 'SS-04 · RMU-04 RRT', 'SS-05 · RMU-05 RT']);
    expect(ps.cables.reduce((n, c) => n + arcs(c.d), 0)).toBeGreaterThan(0);
  });

  it('gives different supplies their own source', () => {
    const p = primaryProject();
    p.gridSources = [p.gridSources![0], { id: 'G2', name: 'Intake 2', kv: 11, faultKa: 16 }];
    p.mvLoops![1].sourceId = 'G2';
    const [ps] = draw(p).ps;
    expect([ps.supplies.length, ps.bars.length]).toEqual([2, 0]);
    expect(ps.labels[1].text).toBe('Feeder B · Intake 2 · 11 kV · 16 kA');
  });

  it('shows stubs to what is drawn elsewhere', () => {
    const [ps] = draw(primaryProject(), ['MDB-01']).ps;
    expect(ps.stubs.map((s) => s.text)).toContain('to RMU-02 · SS-02');
  });

  it('leaves a network without an alternate as it was', () => {
    const g = draw(primaryProject({ alternates: false }));
    expect(g.ps).toEqual([]);
    expect(g.runs).toHaveLength(2);
    expect(g.rmus.every((m) => !m.ps)).toBe(true);
  });
});

/** One RMU per substation: its normal feeder, its alternate ('' none) and how many transformers it feeds. */
type Row = [string, string, number];
const network = (rows: Row[], feeders: [string, string?, boolean?][] = [['A'], ['B', 'G1', true]]): Project => ({
  ...newProject('PS'), voltageV: 400,
  gridSources: ['G1', 'G2'].map((id, i) => ({ id, name: `Intake ${i + 1}`, kv: 11, faultKa: 20 })),
  substations: rows.map((_, i) => ({ id: `S${i}`, name: `SS-${i}` })) as Project['substations'],
  mvLoops: feeders.map(([id, sourceId = 'G1', reverse]) => ({ id, name: `Feeder ${id}`, networkType: 'radial', sourceId, ...(reverse ? { reverse } : {}) })),
  rmus: rows.map(([loopId, altLoopId, tx], i) => ({ name: `R${i}`, config: tx > 1 ? 'RRTT' : 'RRT', loopId, substation: `SS-${i}`, ...(altLoopId ? { altLoopId } : {}) })),
  boards: rows.flatMap(([, , tx], i) => Array.from({ length: tx }, (_, k) => ({ id: `M${i}${k}`, name: `M${i}${k}`, kind: 'MDB' as const, substation: `SS-${i}`, rmu: `R${i}`, sourceKva: 1000, sourceImpedancePct: 6 })))
});
/** The straight pieces of a path: the arcs (jumpers) left out, with where each arc starts and ends. */
function parse(d: string) {
  const segs: [number[], number[]][] = [], arcSpans: { y: number; x1: number; x2: number }[] = [];
  let at = [0, 0];
  for (const t of d.match(/[MLA][^MLA]*/g)!) {
    const v = t.slice(1).trim().split(/\s+/).map(Number), end = v.slice(-2);
    if (t[0] === 'L') segs.push([at, end]);
    if (t[0] === 'A') arcSpans.push({ y: Math.max(at[1], end[1]), x1: Math.min(at[0], end[0]), x2: Math.max(at[0], end[0]) });
    at = end;
  }
  // A jumper is two quarter arcs, with a short straight top where crossings merged.
  const hops = arcSpans.flatMap((a, i) => (i % 2 ? [] : [{ y: a.y, x1: a.x1, x2: arcSpans[i + 1].x2 > a.x2 ? arcSpans[i + 1].x2 : a.x2, left: Math.min(a.x1, arcSpans[i + 1].x1) }]));
  return { segs, hops: hops.map((h) => ({ y: h.y, x1: h.left, x2: h.x2 })) };
}

const laid = (p: Project) => sldLayout(p, false);
const overlaps = (spans: { x1: number; x2: number }[]) => [...spans].sort((a, b) => a.x1 - b.x1).filter((v, i, all) => i && v.x1 < all[i - 1].x2 - 0.1).length;
const clear = (g: MvGeom) => expect([overlaps(g.rmus), overlaps(g.frames)]).toEqual([0, 0]);

describe('feeders with a changeover, awkward networks', () => {
  it.each<[string, Row[]]>([
    ['in the middle', [['A', 'B', 1], ['A', 'B', 0], ['B', 'A', 1], ['B', 'A', 1]]],
    ['last', [['A', 'B', 1], ['B', 'A', 1], ['B', 'A', 0]]],
    ['first', [['A', 'B', 0], ['A', 'B', 1], ['B', 'A', 1]]],
    ['two together', [['A', 'B', 1], ['A', 'B', 0], ['B', 'A', 0], ['B', 'A', 1]]]
  ])('takes an RMU without a transformer %s', (_, rows) => {
    const p = network(rows);
    const plain = { ...p, rmus: p.rmus!.map(({ altLoopId: _a, ...r }) => r) };
    const r = laid(p);
    clear(r.mvRing!);
    expect(r.layout.width).toBeLessThan(laid(plain).layout.width * 1.15);
  });

  it('lays a group that follows another ring, led by an RMU without a transformer', () => {
    const p = network([['A', '', 2], ['C', 'B', 0], ['B', 'C', 1], ['A', '', 2], ['B', 'C', 1], ['C', 'B', 1]], [['A'], ['B'], ['C', 'G1', true]]);
    const r = laid(p);
    clear(r.mvRing!);
    expect(r.layout.width).toBeLessThan(4000);
  });

  it('keeps each busbar clear of another supply’s feeder', () => {
    const p = network([['A', 'B', 1], ['B', 'C', 1], ['C', 'A', 1]], [['A', 'G1'], ['B', 'G2'], ['C', 'G1']]);
    const [ps] = laid(p).mvRing!.ps;
    expect(ps.supplies).toHaveLength(2);
    const [bar] = ps.bars;
    const inside = ps.breakers.filter((b) => b.y > bar.y1 && b.y < bar.y2);
    expect(inside.map((b) => ps.breakers.indexOf(b)).sort()).toEqual([0, 2]);
    clear(laid(p).mvRing!);
  });

  it('keeps a substation’s title clear of the transformers’ lines', () => {
    const r = laid(primaryProject()).mvRing!;
    const lines = r.rmus.flatMap((m) => [...m.txX.values()]);
    for (const f of r.frames) {
      const half = textWidth(f.foot!, 12, true) / 2;
      expect(lines.filter((x) => Math.abs(x - f.footX!) <= half)).toEqual([]);
    }
  });

  it('names an alternate that an MV switchboard keeps out of the row', () => {
    const p = network([['A', 'B', 1], ['B', '', 1]], [['A', 'G1'], ['B', 'G2']]);
    p.mvSources = [{ id: 'DG', name: 'Genset', kind: 'generator', kva: 2000, gridSourceId: 'G1' }];
    const r = laid(p).mvRing!;
    expect(r.ps).toEqual([]);
    expect(r.rmus.find((m) => m.item.name === 'R0')!.nop?.text).toBe('alternate: Feeder B, N/O');
    clear(r);
  });

  it('keeps the normally open switch of an RMU whose alternate is not counted', () => {
    const p = primaryProject();
    p.mvLoops![1].networkType = undefined;
    const open = setLoopNormallyOpen(p, 'A', 'RMU-02', 'R2');
    expect(open.rmus![1].normallyOpen).toBe('R2');
    expect(mvPlan(open).rings.flatMap((r) => r.items).find((i) => i.kind === 'rmu' && i.name === 'RMU-02')).toMatchObject({ normallyOpen: 'R2' });
    expect(rmuNormallyOpen(p, 'RMU-02', 'R2').project.rmus![1].normallyOpen).toBe('R2');
    const counted = primaryProject();
    expect(rmuNormallyOpen(counted, 'RMU-02', 'R2').project).toBe(counted);
  });

  it('says when an alternate has no normal feeder', () => {
    const p = primaryProject();
    p.rmus![0].loopId = undefined;
    expect(rmuChecks(p)[0].checks).toContainEqual({ label: 'Alternate feeder', status: 'warn', text: 'no normal feeder: alternate not counted' });
  });
});

/** Random radial feeders with changeovers, some reversed, some on a second supply, some drawn in part. */
function randomNetwork(seed: number): { p: Project; ids?: string[] } {
  let state = seed;
  const rnd = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const n = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const feeders: [string, string, boolean][] = Array.from({ length: n(2, 4) }, (_, i) => [`F${i}`, rnd() < 0.6 ? 'G1' : 'G2', rnd() < 0.3]);
  const rows: Row[] = Array.from({ length: n(1, 7) }, () => {
    const own = n(0, feeders.length - 1), alt = rnd() < 0.75 ? n(0, feeders.length - 1) : own;
    return [`F${own}`, alt === own ? '' : `F${alt}`, [0, 1, 1, 2][n(0, 3)]];
  });
  const p = network(rows, feeders);
  p.rmus!.forEach((r) => { if (rnd() < 0.2) r.config = rnd() < 0.5 ? 'RT' : 'RR'; });
  const ids = rnd() < 0.3 ? p.boards.filter(() => rnd() < 0.6).map((b) => b.id) : undefined;
  return { p, ids: ids?.length ? ids : undefined };
}

describe('feeders with a changeover, spacing', () => {
  it('keeps the lines off the RMUs and apart, over random networks', () => {
    const bad: string[] = [];
    let groups = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { p, ids } = randomNetwork(seed);
      if (!p.boards.length) continue;
      const drawn = ids ? { ...p, boards: p.boards.filter((b) => ids.includes(b.id)) } : p;
      const g = sldLayout(drawn, false, false, 0, undefined, false, p).mvRing;
      if (!g?.ps.length) continue;
      const dy = g.swbDy, boxTop = MV_ROWS.boxTop + dy;
      for (const ps of g.ps) {
        groups++;
        const cables = ps.cables.map((c) => ({ ...parse(c.d), feeder: c.loopId }));
        const all = cables.flatMap((c) => c.segs.map(([a, b]) => ({ a, b, feeder: c.feeder })));
        for (const { a, b } of all) {
          // Lines stand clear of the frame and the box; only the slope in to a terminal is below, under the frame line.
          if (a[1] === b[1] && a[1] < boxTop && a[1] > boxTop - PS_SPACING.lineAboveBox) bad.push(`${seed}: a line at ${a[1] - dy}`);
          if (a[0] !== b[0] && a[1] !== b[1] && Math.min(a[1], b[1]) <= psFrameTop() + dy) bad.push(`${seed}: a slope on the frame`);
          if (a[0] !== b[0] && a[1] !== b[1] && Math.abs(Math.abs(a[0] - b[0]) - PS_SPACING.inOut / 2) > 0.01) bad.push(`${seed}: a slope ${Math.abs(a[0] - b[0])} wide`);
        }
        const levels = [...new Set(all.filter((s) => s.a[1] === s.b[1] && s.a[1] < boxTop).map((s) => s.a[1]))].sort((x, y) => x - y);
        levels.slice(1).forEach((y, i) => { if (y - levels[i] < PS_SPACING.levelGap) bad.push(`${seed}: lines ${y - levels[i]} apart`); });
        // Jumpers: 10 of straight line between two, and no arc on a corner or a slope.
        const hops = cables.flatMap((c) => c.hops).sort((a, b) => a.y - b.y || a.x1 - b.x1);
        hops.forEach((h, i) => {
          const prev = hops[i - 1];
          if (prev && prev.y === h.y && h.x1 - prev.x2 < 10 && h.x1 !== prev.x1) bad.push(`${seed}: jumpers ${h.x1 - prev.x2} apart`);
          for (const s of all) for (const [x, y] of [s.a, s.b]) if (Math.abs(y - h.y) < 0.1 && x > h.x1 + 0.1 && x < h.x2 - 0.1) bad.push(`${seed}: a jumper on a corner`);
        });
        // The cables of the two switches of an RMU.
        for (const m of g.rmus) if (m.ps?.interlock) {
          const { x1, x2 } = m.ps.interlock;
          if (x2 - x1 < PS_SPACING.switchGap - 0.1) bad.push(`${seed}: switches ${x2 - x1} apart`);
          for (const s of all) if (s.a[0] === s.b[0] && Math.max(s.a[1], s.b[1]) === boxTop - PS_SPACING.slope && s.a[0] > x1 + 12.1 && s.a[0] < x2 - 12.1) bad.push(`${seed}: a cable between the switches`);
        }
        expect(ps.cables.length).toBeGreaterThan(0);
      }
      clear(g);
    }
    expect(groups).toBeGreaterThan(150);
    expect([...new Set(bad)]).toEqual([]);
  });

  it('gives the middle RMU of a row its stated clearances', () => {
    const g = draw(primaryProject());
    const boxTop = MV_ROWS.boxTop + g.swbDy;
    const heights = g.ps[0].cables.flatMap((c) => parse(c.d).segs).filter(([a, b]) => a[1] === b[1] && a[1] < boxTop).map(([a]) => boxTop - a[1]);
    expect([...new Set(heights)].sort((a, b) => a - b)).toEqual([36, 66, 96]);
    expect(boxTop - (psFrameTop() + g.swbDy)).toBe(18);
    const m = g.rmus[1];
    expect(m.ps!.interlock!.x2 - m.ps!.interlock!.x1).toBeGreaterThanOrEqual(48);
  });
});

describe('feeders with a changeover, drawn in part', () => {
  type Box = { x1: number; x2: number; y1: number; y2: number; what: string };
  const box = (x: number, y: number, text: string, anchor: string, size: number, bold: boolean): Box => {
    const w = textWidth(text, size, bold), x1 = anchor === 'end' ? x - w : x;
    return { x1, x2: x1 + w, y1: y - size * 0.8, y2: y + size * 0.2, what: text };
  };
  const meet = (a: Box, b: Box, gap = 0) => a.x1 < b.x2 + gap && b.x1 < a.x2 + gap && a.y1 < b.y2 && b.y1 < a.y2;

  it('keeps every name and stub text clear of the cables and of each other', () => {
    const bad: string[] = [];
    let stubs = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const { p, ids: some } = randomNetwork(seed);
      // Every other network with boards to leave out, whether or not the draw took a part.
      const ids = some ?? p.boards.filter((_, i) => (i + seed) % 2 === 0).map((b) => b.id);
      if (!ids.length || ids.length === p.boards.length) continue;
      const g = sldLayout({ ...p, boards: p.boards.filter((b) => ids.includes(b.id)) }, false, false, 0, undefined, false, p).mvRing;
      for (const ps of g?.ps ?? []) {
        stubs += ps.stubs.length;
        const texts = [...ps.stubs.map((t) => box(t.x, t.y, t.text, t.anchor, 11, false)), ...ps.labels.map((l) => box(l.x, l.y, l.text, 'start', 12, true))];
        const segs = ps.cables.flatMap((c) => parse(c.d).segs);
        texts.forEach((a, i) => {
          for (const b of texts.slice(i + 1)) if (meet(a, b, 8)) bad.push(`${seed}: "${a.what}" on "${b.what}"`);
          for (const [u, v] of segs) if (meet(a, { x1: Math.min(u[0], v[0]), x2: Math.max(u[0], v[0]) + 0.01, y1: Math.min(u[1], v[1]), y2: Math.max(u[1], v[1]) + 0.01, what: '' })) bad.push(`${seed}: a cable through "${a.what}"`);
        });
      }
    }
    expect(stubs).toBeGreaterThan(500);
    expect([bad.length, ...bad.slice(0, 8)]).toEqual([0]);
  });
});
