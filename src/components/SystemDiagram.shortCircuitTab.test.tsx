// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { evaluateProject } from '../calc/electrical';
import { shortCircuitDrawing } from '../model/shortCircuitMode';
import { buildAnnotations } from '../diagram/annotations';

const noop = () => {};
const ALL = { current: true, voltage: true, vd: true, fault: true, pf: true, loading: true, location: true };
const textOf = (study?: 'shortCircuit', withLayers = false) => {
  const p = study ? shortCircuitDrawing(sampleProject) : sampleProject;
  const results = evaluateProject(p);
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <SystemDiagram project={p} calcProject={p} results={results} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} study={study}
      {...(withLayers ? { layers: ALL, annotations: buildAnnotations(p, results) } : {})} />
  );
  return { host, text: [...host.querySelectorAll('text')].map((t) => t.textContent ?? '').join('\n') };
};

describe('Short circuit tab drawing', () => {
  it('hides breaker ratings, busbar ratings and incomer devices, and keeps names and cables', () => {
    const full = textOf();
    expect(full.text).toMatch(/^\d+ kA$/m);
    expect(full.text).toMatch(/\d+A TPN MC/);
    expect(full.text).toMatch(/BUSBAR/);
    expect([...full.host.querySelectorAll('g.acc title')].some((t) => /^Incomer:/.test(t.textContent ?? ''))).toBe(true);
    const sc = textOf('shortCircuit');
    expect(sc.text).not.toMatch(/^\d+ kA$/m);
    expect(sc.text).not.toMatch(/\d+A TPN MC/);
    expect(sc.text).not.toMatch(/BUSBAR/);
    expect([...sc.host.querySelectorAll('g.acc title')].filter((t) => /^Incomer:|isolator|kWh|Earth leakage/.test(t.textContent ?? ''))).toHaveLength(0);
    for (const b of sampleProject.boards) expect(sc.text).toContain(b.id);
    expect(sc.text).toMatch(/mm²/);
  });
  it('draws no load, voltage, ΔV, loading or earthing details, whatever layers are on, and keeps Ik″', () => {
    const full = textOf(undefined, true);
    for (const re of [/TCL/, /\bMD\b/, /LOC :/, /ΔV \d/, /\d+ A$/m, /% loaded/, /PF \d/]) expect(full.text, String(re)).toMatch(re);
    expect(full.host.querySelectorAll('.status-dot').length).toBeGreaterThan(0);
    const sc = textOf('shortCircuit', true);
    for (const re of [/TCL/, /\bMD\b/, /LOC :/, /ΔV \d/, /\d+ A$/m, /% loaded/, /% of In/, /PF \d/, /\d V · \d/]) expect(sc.text, String(re)).not.toMatch(re);
    expect(sc.host.querySelectorAll('.status-dot')).toHaveLength(0);
    expect(sc.text).toMatch(/Ik″ \d+\.\d kA/);
    expect(sc.text).toMatch(/Isc = \d/);
  });
  it('draws no earth pits, and leaves the earthing in the project', () => {
    const pits = (h: HTMLElement) => [...h.querySelectorAll('text')].filter((t) => /EARTH PIT/i.test(t.textContent ?? '')).length;
    expect(pits(textOf().host)).toBeGreaterThan(0);
    expect(pits(textOf('shortCircuit').host)).toBe(0);
    const legend = (h: HTMLElement) => [...h.querySelectorAll('.legend-t')].map((t) => t.textContent ?? '').join('\n');
    expect(legend(textOf().host)).toMatch(/Circuit breaker|Ammeter/);
    expect(legend(textOf('shortCircuit').host)).not.toMatch(/Circuit breaker|breaker|Ammeter|lamps|isolator/i);
    expect(legend(textOf('shortCircuit').host)).toMatch(/Transformer/);
    const p = shortCircuitDrawing(sampleProject);
    expect(p.boards.map((b) => b.earthing)).toEqual(sampleProject.boards.map((b) => b.earthing));
  });
});
