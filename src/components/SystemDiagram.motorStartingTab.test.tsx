// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { evaluateProject } from '../calc/electrical';
import { motorStartFigures, type StartOn } from '../calc/motorStarting';
import { motorStartingDrawing } from '../model/shortCircuitMode';
import { fmtFixed } from '../util/format';
import { DEFAULT_LAYERS } from '../diagram/annotations';
import type { Project } from '../types';

const noop = () => {};

/** The Motor starting tab as the app draws it: the drawing of the project, the figures of the whole project. */
function tab(p: Project, over: { on?: StartOn; dip?: boolean; marks?: boolean } = {}) {
  const fig = motorStartFigures(p);
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <SystemDiagram project={motorStartingDrawing(p)} calcProject={p} results={evaluateProject(p)} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop}
      study="motorStarting" motorStarting={{ fig, on: over.on ?? 'grid', dip: over.dip ?? true }} layers={{ ...DEFAULT_LAYERS, fault: false, vd: false }} />
  );
  return { host, fig, text: [...host.querySelectorAll('text')].map((t) => t.textContent ?? '').join('\n') };
}

const withGen: Project = { ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, standby: { kva: 500, parallel: false } } : b)) };

describe('Motor starting tab drawing', () => {
  const p = sampleProject;

  it('draws no switchgear: no breaker ratings, busbar ratings, incomer devices or fault marks, even with fault points marked', () => {
    const marked: Project = { ...p, faultPoints: [{ id: 'F1', boardId: 'MDB-1' }] };
    const { host, text } = tab(marked);
    expect(text).not.toMatch(/^\d+ kA$/m);
    expect(text).not.toMatch(/\d+A TPN MC/);
    expect(text).not.toMatch(/BUSBAR/);
    expect([...host.querySelectorAll('g.acc title')].filter((t) => /^Incomer:|isolator|kWh|Earth leakage/.test(t.textContent ?? ''))).toHaveLength(0);
    expect(host.querySelectorAll('g.fault-mark')).toHaveLength(0);
    for (const b of p.boards) expect(text).toContain(b.id);
  });

  it('each motor shows its start current and the dip at its terminals against the limit', () => {
    const { text, fig } = tab(p);
    const r = fig.rows.find((x) => x.feeder.id === 'MCC-WP' && x.on === 'grid')!;
    expect(text).toContain(`Ist ${fmtFixed(r.startA, 0)} A · 6 × Ir`);
    expect(text).toContain(`Dip ${fmtFixed(r.terminalDipPct, 1)} % ≤ 15 % ✓`);
    expect(text).toContain('MCC-WP');
  });

  it('each busbar shows the largest dip while a motor starts, the motor that causes it and the limit', () => {
    const { text, fig } = tab(p);
    const at = fig.busbar.grid['MCC-1'];
    expect(text).toContain(`Dip ${fmtFixed(at.dipPct, 1)} % when ${at.motorId} starts`);
    expect(text).toContain('≤ 10 % ✓');
    // The board above sees less of it.
    expect(fig.busbar.grid['MDB-1'].dipPct).toBeLessThan(at.dipPct);
  });

  it('a dip over a limit reads > and a cross', () => {
    const tight: Project = { ...p, motorStartTerminalLimitPct: 1, motorStartBusbarLimitPct: 1 };
    const { text, host } = tab(tight);
    expect(text).toMatch(/Dip [\d.]+ % > 1 % ✕/);
    expect(text).toMatch(/> 1 % ✕/);
    expect(host.querySelector('text.res.bad')).not.toBeNull();
  });

  it('Start on Generator only shows the generator figures, and only where a generator backs the board', () => {
    const grid = tab(withGen, { on: 'grid' });
    const gen = tab(withGen, { on: 'generator' });
    const g = gen.fig.rows.find((r) => r.feeder.id === 'MCC-WP' && r.on === 'generator')!;
    expect(gen.text).toContain(`Dip ${fmtFixed(g.terminalDipPct, 1)} %`);
    expect(gen.text).not.toBe(grid.text);
    expect(gen.text).toMatch(/Dip [\d.]+ % > 15 % ✕/);
    // The generator is on MDB-1 and backs the whole network here, so the same motors have a row on it.
    expect(Object.keys(gen.fig.busbar.generator)).toContain('MCC-1');
  });

  it('the dip layer switches the dip labels off; the start current stays', () => {
    const off = tab(p, { dip: false });
    expect(off.text).not.toMatch(/Dip [\d.]+ %/);
    expect(off.text).toMatch(/Ist \d+ A/);
  });

  it('the data of the project is not changed by drawing it', () => {
    const copy = structuredClone(p);
    tab(p);
    expect(p).toEqual(copy);
  });
});
