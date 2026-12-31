// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { sampleProject } from '../../data/sampleProject';
import type { Board, Project } from '../../types';
import { SourcesTable } from './SourcesTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const board = (id: string, more: Partial<Board>): Board => ({ id, name: id, kind: 'EMDB', upstreamId: 'MDB-1', ratedCurrentA: 400, ...more });
const start: Project = {
  ...sampleProject, voltageV: 400, ties: [], busRisers: [], feeders: [],
  boards: [{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 1500, sourceImpedancePct: 6, ratedCurrentA: 2500 }, board('EMDB', { standby: { kva: 400 } }), board('FDB', {})]
};

let host: HTMLDivElement, root: Root, now: Project;
function Page() {
  const [p, set] = useState(start);
  now = p;
  return <SourcesTable project={p} onChange={set} />;
}
beforeEach(() => { host = document.createElement('div'); document.body.append(host); act(() => { root = createRoot(host); root.render(<Page />); }); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const by = (id: string) => now.boards.find((b) => b.id === id)!;
const field = <T extends HTMLElement>(label: string) => host.querySelector<T>(`[aria-label="${label}"]`)!;
const type = (label: string, v: string) => act(() => { const e = field<HTMLInputElement>(label); e.focus(); e.value = v; e.blur(); });
const pick = (label: string, v: string) => act(() => { const e = field<HTMLSelectElement>(label); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); });

describe('Sources and their connections', () => {
  it('keeps a typed length on the source, and a blank one takes it away', () => {
    type('GEN-1 length', '25');
    type('TX-1 length', '9');
    expect([by('EMDB').standby!.link, by('MDB-1').sourceLink]).toEqual([{ lengthM: 25 }, { lengthM: 9 }]);
    expect(host.textContent).not.toContain('Type a length');
    type('GEN-1 length', '-3');
    expect(by('EMDB').standby!.link).toEqual({ lengthM: 25 });
    type('TX-1 length', '');
    expect(by('MDB-1')).not.toHaveProperty('sourceLink');
  });
  it('changes the link from trunking to cable and lists its sizes', () => {
    expect(field('TX-1 trunking rating')).toBeTruthy();
    pick('TX-1 link', 'cable');
    expect(by('MDB-1').sourceLink).toEqual({ type: 'cable' });
    expect(field<HTMLSelectElement>('TX-1 cable size').options.length).toBeGreaterThan(1);
  });
  it('puts a second board on the generator and takes it off again', () => {
    const tick = () => act(() => { host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click(); });
    tick();
    expect(by('FDB').standby).toMatchObject({ kva: 400, sharedWith: 'EMDB' });
    tick();
    expect(by('FDB').standby?.sharedWith).toBeUndefined();
  });
});
