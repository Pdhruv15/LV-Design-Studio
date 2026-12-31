// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BoardPanel, { type BoardTab } from './BoardPanel';
import BoardEditForm from './BoardEditForm';
import { sampleProject } from '../data/sampleProject';
import { addG10RiserMockup } from '../model/riserMockup';
import { evaluateProject } from '../calc/electrical';
import type { Board, Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const first = (more: Partial<Board> = {}): Board => ({ id: 'MDB-A', name: 'MDB-A', kind: 'MDB', ratedCurrentA: 200, ...more });
const sub: Board = { id: 'DB-A1', name: 'DB-A1', kind: 'DB', upstreamId: 'MDB-A', ratedCurrentA: 63 };
const projectOf = (b: Board): Project => ({ ...sampleProject, voltageV: 415, designReference: undefined, boards: [b, sub], feeders: [], rmus: undefined });
function panel(p: Project, board: Board, tab: BoardTab, main?: Board) {
  act(() => root.render(<BoardPanel project={p} board={board} results={evaluateProject(p)} onChange={() => {}} onSelectFeeder={() => {}} tab={tab} main={main} />));
}
const dd = (label: string) => [...document.querySelectorAll('dt')].find((d) => d.textContent === label)!.nextElementSibling!.textContent;

describe('BoardPanel: supply of a first board', () => {
  const cases: [string, Board, string][] = [
    ['transformer', first({ sourceKva: 800 }), 'Transformer'],
    ['source', first({ supply: { fedFrom: 'Grid' } }), 'Grid supply'],
    ['board', first({ supply: { fedFrom: 'SMDB-3F', fedBy: 'board' } }), 'SMDB-3F (not in this project)'],
    ['unset', first(), 'Not set']
  ];
  for (const [name, b, text] of cases) {
    it(`Supplied from, ${name}`, () => {
      panel(projectOf(b), b, 'electrical');
      expect(dd('Supplied from')).toBe(text);
    });
  }

  it('names a single-phase supply by its phase voltage', () => {
    const inc = (cores: 2 | 4) => ({ ...sampleProject.feeders[0], id: 'INC', boardId: 'MDB-A', feedsBoardId: 'DB-A1', cores });
    const p = projectOf(first({ sourceKva: 800 }));
    panel({ ...p, feeders: [inc(2)] }, sub, 'electrical');
    expect(dd('System voltage')).toBe('240 V, 1-phase');
    panel({ ...p, feeders: [inc(4)] }, sub, 'electrical');
    expect(dd('System voltage')).toBe('415 V, 3-phase');
  });

  it('a downstream board shows the board above', () => {
    const b = first({ sourceKva: 800 });
    panel(projectOf(b), sub, 'electrical', b);
    expect(dd('Supplied from')).toBe('MDB-A');
  });

  it('the Supply tab of a first board starts with Fed from; the chain names the source', () => {
    const b = first({ supply: { fedFrom: 'Grid', incomer: { cableCsaMm2: 120, lengthM: 30 } } });
    panel(projectOf(b), b, 'supply');
    expect(document.querySelector('legend')!.textContent).toBe('Fed from');
    expect(document.querySelector('.supply-chain span')!.textContent).toBe('Grid supply');
    expect(dd('Incoming feeder')).toBe('120 mm² × 30 m');
    expect(dd('Fault level Ik″')).toContain('(assumed source)');
  });

  it('the incoming feeder of a source without a cable is a dash; of a transformer, the secondary', () => {
    const s = first({ supply: {} });
    panel(projectOf(s), s, 'supply');
    expect(dd('Incoming feeder')).toBe('—');
    const t = first({ sourceKva: 800, sourceImpedancePct: 5 });
    panel(projectOf(t), t, 'supply');
    expect(dd('Incoming feeder')).toBe('Transformer secondary');
    expect(dd('Fault level Ik″')).not.toContain('assumed');
    expect(document.querySelector('.supply-chain span')!.textContent).toBe('Transformer · 800 kVA');
  });

  it('a downstream board under an LV-supplied head shows the read-only line', () => {
    const h = first({ supply: { fedFrom: 'SMDB-3F', fedBy: 'board' } });
    panel(projectOf(h), sub, 'supply', h);
    expect(document.querySelector('legend')).toBeNull();
    expect(host.textContent).toContain('Supply (of MDB-A)');
    expect(host.textContent).toContain('MDB-A is fed from SMDB-3F (not in this project). Select MDB-A to change its supply.');
    expect(document.querySelector('.supply-chain span')!.textContent).toBe('From SMDB-3F');
  });

  it('a downstream board under a head with no supply or an unnamed outside board reads as a sentence', () => {
    const u = first();
    panel(projectOf(u), sub, 'supply', u);
    expect(host.textContent).toContain('The supply of MDB-A is not set. Select MDB-A to set it.');
    const h = first({ supply: { fedBy: 'board' } });
    panel(projectOf(h), sub, 'supply', h);
    expect(host.textContent).toContain('MDB-A is fed from a board not in this project. Select MDB-A to change its supply.');
  });

  it('clearing the head rating on a downstream board keeps the transformer section', () => {
    const Wrap = () => {
      const [h, setH] = useState(first({ sourceKva: 800, sourceImpedancePct: 5 }));
      const p = projectOf(h);
      return <BoardPanel project={p} board={sub} results={evaluateProject(p)} onChange={(b) => setH(b)} onSelectFeeder={() => {}} tab="supply" main={h} />;
    };
    act(() => root.render(<Wrap />));
    const kva = [...document.querySelectorAll('label')].find((l) => l.textContent?.startsWith('Transformer (kVA)'))!.querySelector('select')!;
    act(() => {
      kva.value = '';
      kva.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.textContent).toContain('Transformer (supplies MDB-A)');
    expect(host.textContent).toContain('No transformer rating yet');
  });

  it('a downstream board under a transformer is unchanged', () => {
    const h = first({ sourceKva: 800 });
    panel(projectOf(h), sub, 'supply', h);
    expect(host.textContent).toContain('Transformer (supplies MDB-A)');
    expect(host.textContent).toContain('Changes here apply to every board MDB-A supplies.');
    expect(document.querySelector('legend')).toBeNull();
  });

  it('Related equipment says what feeds a first board', () => {
    const b = first({ supply: { fedFrom: 'Grid' } });
    panel(projectOf(b), b, 'supply');
    const related = [...document.querySelectorAll('.pn')].find((x) => x.querySelector('h3')?.textContent === 'Related equipment')!;
    expect(related.querySelector('dd')!.textContent).toBe('Grid supply');
    const t = first({ sourceKva: 800 });
    panel(projectOf(t), t, 'supply');
    expect([...document.querySelectorAll('.pn')].find((x) => x.querySelector('h3')?.textContent === 'Related equipment')!.querySelector('dd')!.textContent).toBe('800 kVA transformer');
  });
});

describe('BoardEditForm: the Supply tab', () => {
  let n = 0;
  const open = (b: Board, onSave = vi.fn()) => { act(() => root.render(<BoardEditForm key={++n} project={projectOf(b)} board={b} onSave={onSave} onClose={() => {}} />)); return onSave; };
  const tab = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((t) => t.textContent === name)!;
  const typeIn = (el: HTMLInputElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

  it('is named Supply, and Save returns the edited supply', () => {
    const onSave = open(first({ supply: { fedFrom: 'Grid' } }));
    expect(tab('Transformer')).toBeUndefined();
    act(() => tab('Supply').click());
    typeIn(document.querySelector<HTMLInputElement>('input[aria-label="Fault level Ik″ (kA)"]')!, '25');
    act(() => document.querySelector<HTMLButtonElement>('button[type=submit]')!.click());
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].supply).toEqual({ fedFrom: 'Grid', faultKa: 25 });
  });

  it('the line under the title follows the supply', () => {
    open(first({ sourceKva: 800 }));
    expect(host.textContent).toContain('Main board, supplied by the transformer.');
    open(first({ supply: { fedFrom: 'Grid' } }));
    expect(host.textContent).toContain('First board, fed from Grid supply.');
    open(first());
    expect(host.textContent).toContain('First board, supply not set.');
    open(sub);
    expect(host.textContent).toContain('Supplied from MDB-A.');
    expect(tab('Supply')).toBeUndefined();
  });
});

describe('BoardPanel: board on a busbar riser tap-off (B2)', () => {
  it('shows the tap-off line, cable text and length warning against tapOffCableWarnM', () => {
    const r = addG10RiserMockup(sampleProject, 'MDB-1');
    const l10Id = r.panelIds[r.panelIds.length - 1];
    const l10 = r.project.boards.find((b) => b.id === l10Id)!;
    const mdb = r.project.boards.find((b) => b.id === 'MDB-1')!;
    panel(r.project, l10, 'supply', mdb);
    expect(host.textContent).toContain('Fed from MDB-1 through G+10 Main Busbar Riser, tap-off at Level 10');
    expect(dd('Tap-off cable')).toContain('4C 70 mm² · 8 m');
    expect(host.querySelector('.warn')).toBeNull();

    // Long tap-off cable triggers warning above default 15 m; custom tapOffCableWarnM raises or lowers threshold.
    const inc = r.project.feeders.find((f) => f.feedsBoardId === l10Id)!;
    const pLong: Project = { ...r.project, feeders: r.project.feeders.map((f) => (f.id === inc.id ? { ...f, lengthM: 20 } : f)) };
    panel(pLong, l10, 'supply', mdb);
    expect(host.textContent).toContain('Tap-off cable 20 m (above 15 m)');
    expect(dd('Tap-off cable')).toContain('4C 70 mm² · 20 m');

    panel({ ...pLong, tapOffCableWarnM: 25 }, l10, 'supply', mdb);
    expect(host.textContent).not.toContain('Tap-off cable 20 m');

    panel({ ...r.project, tapOffCableWarnM: 5 }, l10, 'supply', mdb);
    expect(host.textContent).toContain('Tap-off cable 8 m (above 5 m)');
  });
});
