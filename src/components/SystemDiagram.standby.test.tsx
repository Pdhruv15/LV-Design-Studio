// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { applyDrop } from '../model/sldEdit';
import { addStandby } from '../model/standbyTx';
import { transformerOutage } from '../calc/scenario';
import type { Project } from '../types';

const noop = () => {};
const n = (el: Element, a: string) => Number(el.getAttribute(a));
/** Two main boards with outgoing ways, and a standby transformer for `count` of them. */
const project = (ring: boolean, count = 2): Project => {
  let p = applyDrop(sampleProject, { kind: 'transformer' }, { type: 'canvas' }).project;
  const f = p.feeders.find((x) => x.boardId === 'MDB-1' && !x.feedsBoardId) ?? p.feeders[0];
  p = { ...p, feeders: [...p.feeders, ...['M2-F1', 'M2-F2'].map((id) => ({ ...f, id, boardId: 'MDB-2', feedsBoardId: undefined }))] };
  if (ring) p = { ...p, boards: p.boards.map((b) => (b.upstreamId ? b : { ...b, substation: 'SS-1', rmu: 'RMU-1' })), rmus: [{ name: 'RMU-1', config: 'RRTTT' }] };
  return addStandby(p, ['MDB-1', 'MDB-2'].slice(0, count)).project;
};
const draw = (p: Project, more: Partial<Parameters<typeof SystemDiagram>[0]> = {}) => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<SystemDiagram project={p} calcProject={p} results={[]} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} {...more} />);
  return host;
};

describe('standby transformer on the SLD', () => {
  it.each([['on the ring', true], ['on one 11 kV line', false]])('%s: in a section between its two sections, one panel frame, a breaker to each', (_, ring) => {
    const host = draw(project(ring)), g = host.querySelector('g.standby-tx')!;
    const joint = host.querySelector('.panel-joint')!;
    expect(joint.getAttribute('data-boards')).toBe('MDB-1 MDB-2');
    const [a, b] = [...joint.querySelectorAll('line')].map((l) => n(l, 'x1'));
    const syms = [...g.querySelectorAll('rect.sym')];
    expect(syms).toHaveLength(2);
    for (const s of syms) { expect(n(s, 'x')).toBeGreaterThan(a); expect(n(s, 'x') + 18).toBeLessThan(b); }
    expect([...g.querySelectorAll('[data-standby-to]')].map((x) => x.getAttribute('data-standby-to'))).toEqual(['MDB-1', 'MDB-2']);
    expect(g.textContent).toContain('N/O, interlocked');
    expect(host.querySelector('.bd[data-lv-id="board:TX-1S"]')).toBeNull();
    // Its MV line: from the RMU's tee-off on the ring, else from the 11 kV line.
    expect(g.querySelectorAll('line.mv')).toHaveLength(ring ? 0 : 1);
  });

  it('with one section to feed: one breaker, in a section at the end of the panel', () => {
    const host = draw(project(true, 1)), joint = host.querySelector('.panel-joint')!, frame = joint.querySelector('rect')!;
    expect(joint.getAttribute('data-boards')).toBe('MDB-1');
    const sym = host.querySelectorAll('g.standby-tx rect.sym');
    expect(sym).toHaveLength(1);
    expect(n(sym[0], 'x')).toBeGreaterThan(n(joint.querySelector('line')!, 'x1'));
    expect(n(sym[0], 'x') + 18).toBeLessThan(n(frame, 'x') + n(frame, 'width'));
  });

  it('a transformer out: its breaker to that section closes, the other stays open', () => {
    const p = project(true), host = draw(p, { scenario: transformerOutage(p, 'MDB-2') });
    const blade = (id: string) => host.querySelector(`[data-standby-to="${id}"] line.ln`)!;
    expect(n(blade('MDB-2'), 'x1')).toBe(n(blade('MDB-2'), 'x2'));
    expect(n(blade('MDB-1'), 'x1')).not.toBe(n(blade('MDB-1'), 'x2'));
    expect(host.textContent).toContain('Transformer of MDB-2 failed — TX-1S feeds MDB-2');
    expect(host.querySelector('g.standby-tx')!.textContent).toMatch(/CLOSED · \d+ A/);
  });

  it('the LV tab names its feed with the others on the RMU', () => {
    const host = draw(project(true), { lvSide: true } as never);
    expect(host.querySelectorAll('.mv-from')).toHaveLength(1);
    expect(host.querySelectorAll('.mv-way')).toHaveLength(3);
  });
});
