// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { evaluateProject } from '../calc/electrical';
import { sampleProject } from '../data/sampleProject';
import { txName } from '../model/transformers';
import type { Project } from '../types';
import SystemDiagram from './SystemDiagram';

const noop = () => {};
const draw = (project: Project): HTMLDivElement => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <SystemDiagram project={project} calcProject={project} results={evaluateProject(project)} hideLegend
      selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} />
  );
  return host;
};
const texts = (el: Element) => [...el.querySelectorAll('text')].map((t) => t.textContent ?? '');

describe('transformer name on the SLD', () => {
  it('shows the typed txRef, and keeps TX-n when it is blank', () => {
    const main = sampleProject.boards.find((b) => !b.upstreamId && b.sourceKva)!;
    expect(txName(sampleProject, main.id)).toMatch(/^TX-\d+$/);
    const named: Project = { ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === main.id ? { ...b, txRef: 'T-NORTH' } : b)) };
    expect(txName(named, main.id)).toBe('T-NORTH');
    expect(txName({ ...named, boards: named.boards.map((b) => (b.id === main.id ? { ...b, txRef: '  ' } : b)) }, main.id)).toMatch(/^TX-\d+$/);
    expect(texts(draw(named).querySelector(`g.tx[data-lv-id="board:${main.id}"]`)!)).toContain('T-NORTH');
    expect(texts(draw(sampleProject).querySelector(`g.tx[data-lv-id="board:${main.id}"]`)!).some((t) => /^TX-\d+$/.test(t))).toBe(true);
  });
});
