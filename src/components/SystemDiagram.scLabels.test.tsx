// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { buildAnnotations, DEFAULT_LAYERS, SHEET_LAYERS, type ResultLayers } from '../diagram/annotations';
import { evaluateProject } from '../calc/electrical';
import { faultPointResults } from '../calc/faultPoints';
import { puFaultAt } from '../calc/perUnit';
import type { Project } from '../types';

const noop = () => {};
const main = sampleProject.boards.find((b) => !b.upstreamId)!;
const incomer = sampleProject.feeders.find((f) => f.boardId === main.id && f.feedsBoardId)!;
const marked: Project = { ...sampleProject, faultPoints: [{ id: 'F1', boardId: main.id }, { id: 'F2', feederId: incomer.id, distanceM: incomer.lengthM / 2 }] };
const study = (p: Project): Project => ({ ...p, purpose: 'shortCircuit', motorContribution: false });
const draw = (project: Project, layers: ResultLayers, selectedFaultId?: string) => {
  const run = evaluateProject(project);
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <SystemDiagram project={project} calcProject={project} results={run} annotations={buildAnnotations(project, run)} layers={layers} selectedFaultId={selectedFaultId}
      selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />
  );
  return host;
};
const texts = (h: Element) => [...h.querySelectorAll('text.res')].map((t) => t.textContent ?? '');
const FAULT = { ...DEFAULT_LAYERS, fault: true };

describe('short circuit study: Ik″ and ip on the drawing', () => {
  it('a board shows Ik″ and ip, the mark shows its Ik″ in kA beside the flag', () => {
    const p = study(marked), host = draw(p, FAULT), b = puFaultAt(p, main);
    const t = texts(host);
    expect(t).toContain(`Ik″ ${b.ikKa.toFixed(1)} kA`);
    expect(t).toContain(`ip ${b.ipKa.toFixed(1)} kA`);
    for (const r of faultPointResults(p)) {
      const g = host.querySelector(`g.fault-mark[data-lv-id="fault:${r.point.id}"]`)!;
      expect(g.querySelector('text.res.r-fault')!.textContent).toBe(`Ik″ ${r.ikKa.toFixed(1)} kA`);
    }
    // Printed in the sheet's own fault layer too (the SLD sheet and the study report draw the same way).
    expect(draw(p, SHEET_LAYERS).querySelector('g.fault-mark text.res')).not.toBeNull();
  });
  it('without the fault layer there is no label; a full project has none whatever the layer', () => {
    expect(draw(study(marked), DEFAULT_LAYERS).querySelector('g.fault-mark text.res')).toBeNull();
    const full = draw(marked, FAULT);
    expect(full.querySelector('g.fault-mark')).not.toBeNull();
    expect(full.querySelector('g.fault-mark text.res')).toBeNull();
    expect(texts(full).some((x) => x.startsWith('ip '))).toBe(false);
    expect(texts(full).some((x) => x.startsWith('Ik″ '))).toBe(true); // the existing board label is unchanged
  });
  it('the picked mark has a selection ring, the others do not', () => {
    const host = draw(study(marked), FAULT, 'F2');
    expect(host.querySelector('g.fault-mark[data-lv-id="fault:F2"] .sel-ring')).not.toBeNull();
    expect(host.querySelector('g.fault-mark[data-lv-id="fault:F1"] .sel-ring')).toBeNull();
  });
  it('the board annotation carries ip only in a study', () => {
    const run = evaluateProject(marked);
    expect(buildAnnotations(marked, run).boards[main.id].ipKA).toBeUndefined();
    expect(buildAnnotations(study(marked), run).boards[main.id].ipKA).toBeCloseTo(puFaultAt(marked, main).ipKa, 6);
  });
});
