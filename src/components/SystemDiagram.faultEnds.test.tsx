// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { evaluateProject } from '../calc/electrical';
import { sampleProject } from '../data/sampleProject';
import { islandSample } from '../model/islandSample';
import { demandLines, textWidth } from '../diagram/panelLabels';
import { LEAF_W } from '../diagram/layout';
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

describe('fault marks and labels at end boards', () => {
  const island = islandSample('A');
  const host = draw(island);
  const marks = [...host.querySelectorAll('g.fault-mark')].map((g) => g.getAttribute('data-lv-id'));

  it('keeps the TCL / MDL label of each end board within its column', () => {
    const slot = LEAF_W - 6;
    expect(demandLines('25.30', '22.77', slot)).toEqual(['TCL 25.30 kW', 'MDL 22.77 kW']);
    expect(demandLines('1', '1', 200)).toEqual(['TCL 1 · MDL 1 kW']); // one line only where it fits
    const long = demandLines('12,345.67', '11,111.11', slot);
    expect(long).toHaveLength(2);
    expect(long.every((t) => textWidth(t, 11) <= slot)).toBe(true);
    for (const feeder of ['C4A', 'C4B', 'C4C', 'C4D']) {
      const g = host.querySelector(`[data-lv-id="feeder:${feeder}"]`)!;
      const t = texts(g);
      expect(t.some((s) => /^TCL [\d,]+\.\d\d kW$/.test(s))).toBe(true);
      expect(t.some((s) => /^MDL [\d,]+\.\d\d kW$/.test(s))).toBe(true);
      expect(t.some((s) => /TCL.*MDL/.test(s))).toBe(false);
    }
  });
});
