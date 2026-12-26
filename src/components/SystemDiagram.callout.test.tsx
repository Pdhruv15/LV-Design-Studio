// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { sampleProject } from '../data/sampleProject';
import type { Feeder, Project } from '../types';
import SystemDiagram from './SystemDiagram';

const noop = () => {};
const way = (id: string, boardId: string, x: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 5, demandFactor: 1, powerFactor: 0.9, lengthM: 30, cableCsaMm2: 16, cores: 4, breakerRatingA: 80, breakerIcuKa: 25, breakerType: 'MCCB', ...x
});
const project: Project = {
  ...sampleProject, ties: [], busRisers: [], earthingPlan: {}, components: [],
  boards: [{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ratedCurrentA: 1600 }, { id: 'SMDB-A', name: 'SMDB-A', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 100 }],
  feeders: [way('F1', 'MDB-1'), way('F2', 'MDB-1'), way('FA', 'MDB-1', { feedsBoardId: 'SMDB-A' }), way('A1', 'SMDB-A'), way('A2', 'SMDB-A')]
};
/** The diagram with an arrow on MDB-1, and where the arrow ends: the tip is the head's first point. */
const draw = (dir: 'nw' | 'ne') => {
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(<SystemDiagram project={project} calcProject={project} wholeProject={project} results={[]} arrows={[{ target: 'MDB-1', text: 'NOTE', dir }]} hideLegend
    selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} />);
  const [x, y] = container.querySelector('.callout-head')!.getAttribute('points')!.split(' ')[0].split(',').map(Number);
  return { container, x, y };
};
/** MDB-1's busbar as drawn (the top one), and every upright line. */
const busOf = (c: HTMLElement) => {
  const at = (l: Element, k: string) => +l.getAttribute(k)!;
  const bus = [...c.querySelectorAll('line.bus')].sort((a, b) => at(a, 'y1') - at(b, 'y1'))[0], y = at(bus, 'y1');
  const upright = [...c.querySelectorAll('line')].filter((l) => at(l, 'x1') === at(l, 'x2')).map((l) => ({ x: at(l, 'x1'), y1: at(l, 'y1'), y2: at(l, 'y2') }));
  return { y, x2: at(bus, 'x2'), upright };
};

describe('callout arrow on a board drawn in full', () => {
  it('ends on the incoming line from the left', () => {
    const { container, x, y } = draw('nw'), bus = busOf(container);
    expect(y < bus.y && bus.upright.some((l) => l.x === x && l.y1 <= y && y <= l.y2)).toBe(true);
  });

  it('ends on the busbar from the right, clear of the text beside the line', () => {
    const { container, x, y } = draw('ne'), bus = busOf(container);
    expect(bus.y - y).toBe(3);
    expect(x).toBeGreaterThan(draw('nw').x);
    expect(x).toBeLessThanOrEqual(bus.x2);
  });
});
