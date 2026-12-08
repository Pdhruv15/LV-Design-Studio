import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { upstreamVoltageDropPct } from './electrical';
import { boardVdPanel, editVdCable, suggestCableSizes, vdCandidates, vdRow, vdTableRows, voltageDropFigures, worstFinalCircuits } from './voltageDrop';
import type { Project } from '../types';

const p = sampleProject;

describe('voltage drop tab: figures', () => {
  const fig = voltageDropFigures(p);

  it('every cable that is not a final circuit has its row, as vdRow gives it; generation carries none', () => {
    const expected = vdCandidates(p).filter((f) => !f.generation).map((f) => f.id);
    expect(Object.keys(fig.rows).sort()).toEqual(expected.sort());
    expect(fig.rows['DB-PV']).toBeUndefined();
    for (const id of expected) {
      const r = vdRow(p, p.feeders.find((f) => f.id === id)!);
      expect(fig.rows[id].vdPct).toBeCloseTo(r.vdPct, 9);
      expect(fig.rows[id].totalPct).toBeCloseTo(r.totalPct, 9);
    }
  });

  it('the drop at each busbar is the one the app has today, from the transformer LV terminals', () => {
    for (const b of p.boards) expect(fig.boardPct[b.id]).toBeCloseTo(upstreamVoltageDropPct(p, b.id), 9);
    const inc = p.feeders.find((f) => f.feedsBoardId === 'DB-GF1')!;
    expect(fig.boardPct['DB-GF1']).toBeCloseTo(vdRow(p, inc).totalPct, 9);
    expect(fig.boardPct['MDB-1']).toBeCloseTo(0, 9);
  });

  it('keeps the worst final circuit of each DB, and the table lists the worst path first', () => {
    expect(Object.values(fig.worst).map((r) => r.feeder.id).sort()).toEqual(worstFinalCircuits(p).map((r) => r.feeder.id).sort());
    expect(fig.worst['DB-GF1'].finalCircuit).toBe(true);
    const rows = vdTableRows(fig);
    expect(rows.length).toBe(Object.keys(fig.rows).length + Object.keys(fig.worst).length);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].totalPct).toBeGreaterThanOrEqual(rows[i].totalPct);
    expect(rows[0].totalPct).toBe(Math.max(...rows.map((r) => r.totalPct)));
  });

  it('the panel of a board: path from the transformer, drop at the busbar, worst final circuit, room left = limit − total', () => {
    const panel = boardVdPanel(p, fig, 'DB-GF1')!;
    expect(panel.path.map((r) => r.feeder.id)).toEqual(['INC-GF', 'INC-DBGF1'].filter((id) => panel.path.some((r) => r.feeder.id === id)));
    expect(panel.path[panel.path.length - 1].feeder.feedsBoardId).toBe('DB-GF1');
    expect(panel.atBusbarPct).toBeCloseTo(panel.path.reduce((s, r) => s + r.vdPct, 0), 6);
    expect(panel.worst?.feeder.id).toBe(fig.worst['DB-GF1'].feeder.id);
    expect(panel.roomLeftPct).toBeCloseTo(p.vdLimitPct - panel.atBusbarPct, 9);
    const root = boardVdPanel(p, fig, 'MDB-1')!;
    expect(root.path).toEqual([]);
    expect(root.roomLeftPct).toBeCloseTo(p.vdLimitPct, 9);
    expect(boardVdPanel(p, fig, 'NOPE')).toBeUndefined();
  });
});

describe('Suggest cable sizes', () => {
  const tight: Project = { ...p, vdLimitPct: 1.5 };
  const over = (q: Project) => vdTableRows(voltageDropFigures(q)).filter((r) => r.totalPct > r.limitPct).map((r) => r.feeder.id);

  it('gives each cable over the limit the smallest size that meets it, marked suggested, and changes nothing else', () => {
    const before = over(tight);
    expect(before.length).toBeGreaterThan(0);
    const r = suggestCableSizes(tight);
    expect(r.changed.length).toBeGreaterThan(0);
    for (const c of r.changed) {
      const f = r.project.feeders.find((x) => x.id === c.id)!;
      expect(f.cableSuggested).toBe(true);
      expect(f.cableCsaMm2).toBe(c.toMm2);
      expect(c.toMm2).toBeGreaterThan(c.fromMm2);
      expect(c.totalPct).toBeLessThanOrEqual(1.5);
      // The size just below it (when it is a table size above the old one) would not have met the limit.
      expect(vdRow(r.project, f).totalPct).toBeLessThanOrEqual(1.5 + 1e-9);
    }
    const changedIds = new Set(r.changed.map((c) => c.id));
    for (const f of r.project.feeders) if (!changedIds.has(f.id)) expect(f).toEqual(tight.feeders.find((x) => x.id === f.id));
    expect(r.project.boards).toEqual(tight.boards);
    expect(over(r.project).filter((id) => !r.typed.includes(id) && !r.none.includes(id))).toEqual([]);
  });

  it('never overwrites a size set by hand, and says it was left', () => {
    const typedId = over(tight)[0];
    const locked: Project = { ...tight, feeders: tight.feeders.map((f) => (f.id === typedId ? { ...f, manualSize: true } : f)) };
    const r = suggestCableSizes(locked);
    expect(r.typed).toContain(typedId);
    expect(r.project.feeders.find((f) => f.id === typedId)!.cableCsaMm2).toBe(locked.feeders.find((f) => f.id === typedId)!.cableCsaMm2);
    expect(r.changed.map((c) => c.id)).not.toContain(typedId);
  });

  it('with every cable within the limit, the project comes back as it was', () => {
    const easy: Project = { ...p, vdLimitPct: 50 };
    const r = suggestCableSizes(easy);
    expect(r.changed).toEqual([]);
    expect(r.project).toBe(easy);
  });

  it('editing the size clears the marker; editing something else keeps it', () => {
    const r = suggestCableSizes(tight);
    const id = r.changed[0].id;
    expect(editVdCable(r.project, id, { lengthM: 10 }).feeders.find((f) => f.id === id)!.cableSuggested).toBe(true);
    const typed = editVdCable(r.project, id, { cableCsaMm2: r.changed[0].toMm2 + 1 });
    expect(typed.feeders.find((f) => f.id === id)!.cableSuggested).toBeUndefined();
  });
});
