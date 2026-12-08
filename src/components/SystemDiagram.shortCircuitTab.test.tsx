// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { evaluateProject } from '../calc/electrical';
import { shortCircuitDrawing } from '../model/shortCircuitMode';

const noop = () => {};
const textOf = (study?: 'shortCircuit') => {
  const p = study ? shortCircuitDrawing(sampleProject) : sampleProject;
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <SystemDiagram project={p} calcProject={p} results={evaluateProject(p)} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} study={study} />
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
});
