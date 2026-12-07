// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FaultMark } from './FaultMark';

const draw = (el: JSX.Element): Element => {
  const host = document.createElement('div');
  host.innerHTML = `<svg>${renderToStaticMarkup(el)}</svg>`;
  return host.querySelector('g.fault-mark')!;
};
const xs = (g: Element) => [...g.querySelectorAll('text')].map((t) => Number(t.getAttribute('x')));

describe('fault point mark: a bolt with the number and Ik″ on one line', () => {
  it('the bolt is a filled path whose tip is the fault place, 12 × 18, with no box', () => {
    const g = draw(<FaultMark point={{ id: 'F2', boardId: 'MDB-1' }} x={100} y={200} ik={35.94} />);
    const d = g.querySelector('path')!.getAttribute('d')!;
    expect(d.startsWith('M100 200')).toBe(true);
    const pts = [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(Math.max(...pts.map((p) => p[0])) - 100).toBe(12);
    expect(200 - Math.min(...pts.map((p) => p[1]))).toBe(18);
    expect(g.querySelector('path')!.getAttribute('style')).toContain('fill:var(--tx)');
    expect(g.querySelector('rect')).toBeNull();
  });
  it('reads "F2 35.9 kA" left to right on a busbar, number first', () => {
    const g = draw(<FaultMark point={{ id: 'F2', boardId: 'MDB-1' }} x={100} y={200} ik={35.94} />);
    expect([...g.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['F2', '35.9 kA']);
    const [idX, ikX] = xs(g);
    expect(idX).toBe(116);
    expect(ikX).toBeGreaterThan(idX);
    expect(g.querySelector('text.res.r-fault')).not.toBeNull();
  });
  it('on a cable it leans left and still reads "F2 35.9 kA", the Ik″ ending next to the bolt', () => {
    const g = draw(<FaultMark point={{ id: 'F2', feederId: 'C1' }} x={100} y={200} left ik={35.94} />);
    expect(g.querySelector('path')!.getAttribute('d')!).toContain('L88 182');
    const [idX, ikX] = xs(g);
    expect(ikX).toBe(84);
    expect(idX).toBeLessThan(ikX);
    expect([...g.querySelectorAll('text')].every((t) => t.getAttribute('text-anchor') === 'end')).toBe(true);
  });
  it('with no result it shows the number only; ikBelow puts the Ik″ under it', () => {
    expect(draw(<FaultMark point={{ id: 'F1', boardId: 'DB-1' }} x={0} y={0} />).querySelectorAll('text')).toHaveLength(1);
    const g = draw(<FaultMark point={{ id: 'F1', boardId: 'DB-1' }} x={0} y={0} ik={8.6} ikBelow />);
    const [a, b] = [...g.querySelectorAll('text')];
    expect(a.getAttribute('x')).toBe(b.getAttribute('x'));
    expect(Number(b.getAttribute('y'))).toBeGreaterThan(Number(a.getAttribute('y')));
  });
});
