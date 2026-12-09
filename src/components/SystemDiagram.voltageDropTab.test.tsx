// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { evaluateProject } from '../calc/electrical';
import { voltageDropFigures, vdRow } from '../calc/voltageDrop';
import { voltageDropDrawing } from '../model/shortCircuitMode';
import { fmtFixed } from '../util/format';
import { DEFAULT_LAYERS } from '../diagram/annotations';
import type { Project } from '../types';

const noop = () => {};

/** The Voltage drop tab as the app draws it: the drawing of the project, the figures of the whole project. */
function tab(p: Project, over: { du?: boolean; worst?: boolean; marks?: boolean } = {}) {
  const fig = voltageDropFigures(p);
  const drawn = voltageDropDrawing(p, fig);
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <SystemDiagram project={drawn} calcProject={p} results={evaluateProject(p)} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop}
      study="voltageDrop" voltageDrop={{ fig, du: over.du ?? true, worst: over.worst ?? true }} layers={{ ...DEFAULT_LAYERS, fault: false, vd: false, current: false }} />
  );
  return { host, fig, text: [...host.querySelectorAll('text')].map((t) => t.textContent ?? '').join('\n') };
}

describe('Voltage drop tab drawing', () => {
  const p = sampleProject;

  it('draws no switchgear: no breaker ratings, busbar ratings, incomer devices or fault marks', () => {
    const marked: Project = { ...p, faultPoints: [{ id: 'F1', boardId: 'MDB-1' }] };
    const { host, text } = tab(marked);
    expect(text).not.toMatch(/^\d+ kA$/m);
    expect(text).not.toMatch(/\d+A TPN MC/);
    expect(text).not.toMatch(/BUSBAR/);
    expect([...host.querySelectorAll('g.acc title')].filter((t) => /^Incomer:|isolator|kWh|Earth leakage/.test(t.textContent ?? ''))).toHaveLength(0);
    expect(host.querySelectorAll('g.fault-mark')).toHaveLength(0);
    for (const b of p.boards) expect(text).toContain(b.id);
  });

  it('each cable to a board reads "<id> · <size> · <length> m" and "Ib A · own %" from the voltage drop calculation', () => {
    const { text, host } = tab(p);
    const inc = p.feeders.find((f) => f.id === 'INC-GF')!;
    const r = vdRow(p, inc);
    expect(text).toContain(`INC-GF · 2 × 4C × 150 mm² · ${inc.lengthM} m`);
    expect(text).toContain(`Ib ${fmtFixed(r.ib, 0)} A · ${fmtFixed(r.vdPct, 2)} %`);
    expect(host.querySelectorAll('g.fd').length).toBeGreaterThan(0);
  });

  it('each board shows its drop from the transformer terminals; the main board is 0.00 %', () => {
    const { text, fig } = tab(p);
    expect(text).toContain('ΔU 0.00 %');
    expect(text).toContain(`ΔU ${fmtFixed(fig.boardPct['SMDB-GF'], 2)} %`);
    expect(text).toContain(`ΔU ${fmtFixed(fig.boardPct['DB-GF1'], 2)} %`);
  });

  it('the worst final circuit hangs under its board, with the total against the limit when it is over', () => {
    const { text, fig, host } = tab(p);
    const w = fig.worst['DB-GF1'];
    expect(text).toContain(`${w.feeder.id} worst final · ${w.feeder.cableCsaMm2} mm² · ${w.feeder.lengthM} m · ${fmtFixed(w.ib, 0)} A · ${fmtFixed(w.vdPct, 2)} %`);
    expect(host.querySelector('g.vd-board line[stroke-dasharray]')).not.toBeNull();
    expect(text).not.toMatch(/Total [\d.]+ % > /);
    expect(text).toContain(`Total ${fmtFixed(w.totalPct, 2)} %`);
    const tight = tab({ ...p, vdLimitPct: 0.3 });
    expect(tight.text).toMatch(/Total [\d.]+ % > 0\.3 % ✕/);
    expect(tight.host.querySelector('g.vd-board text.bad')).not.toBeNull();
  });

  it('the two layers switch off the labels and the stubs', () => {
    const noDu = tab(p, { du: false });
    expect(noDu.text).not.toMatch(/ΔU /);
    expect(noDu.text).not.toMatch(/Ib \d+ A · /);
    expect(noDu.text).toMatch(/worst final/);
    const noWorst = tab(p, { worst: false });
    expect(noWorst.text).not.toMatch(/worst final/);
    expect(noWorst.text).toMatch(/ΔU /);
  });

  it('a PV, battery or wind circuit carries the small "rise case" note under its name, on this tab only', () => {
    expect(p.feeders.some((f) => f.generation)).toBe(true);
    expect(tab(p).text).toContain('inverter · rise case');
    const wind = tab({ ...p, feeders: p.feeders.map((f) => (f.generation ? { ...f, genKind: 'wind' as const } : f)) });
    expect(wind.text).toContain('turbine · rise case');
    expect(tab({ ...p, feeders: p.feeders.filter((f) => !f.generation) }).text).not.toContain('rise case');
  });

  it('the data of the project is not changed by drawing it', () => {
    const copy = structuredClone(p);
    tab(p);
    expect(p).toEqual(copy);
  });
});
