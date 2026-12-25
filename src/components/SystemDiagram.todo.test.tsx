// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SystemDiagram from './SystemDiagram';
import { evaluateProject } from '../calc/electrical';
import { scReferenceSample } from '../model/scReferenceSample';
import { removeInlineTx } from '../calc/scFromSld';
import { applyTurnIntoFull } from '../model/turnIntoFull';
import type { Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const noop = () => {};
const study = removeInlineTx(removeInlineTx(scReferenceSample(), 'INC-MCC-1'), 'INC-DB-IT');
function draw(project: Project, tab?: 'shortCircuit', onSelectFeeder: (id: string) => void = noop) {
  act(() => root.render(<SystemDiagram project={project} calcProject={project} results={evaluateProject(project)} selectedFeederId={null} selectedBoardId={null}
    onSelectFeeder={onSelectFeeder} onSelectBoard={noop} onDrawing={noop} onPatchFeeder={noop} study={tab} />));
}
const marks = () => [...host.querySelectorAll('g.todo-device')];

describe('SLD marks for devices still to be chosen', () => {
  it('an ordinary design with a fault mark and no Icm typed keeps its breaker symbols and gets no mark', () => {
    draw({ ...applyTurnIntoFull(study, false), feeders: study.feeders, boards: study.boards });
    expect(marks()).toHaveLength(0);
    expect(host.querySelector('[data-lv-id="feeder:INC-SMDB-1"] [data-sym="cb"]')).not.toBeNull();
  });

  it('a file saved with simple icons or without panel frames draws IEC symbols with the frames', () => {
    draw({ ...applyTurnIntoFull(study, false), drawing: { symbols: 'simple', sldStyle: 'standard' } as Project['drawing'] });
    expect(host.querySelector('[data-lv-id="feeder:INC-SMDB-1"] [data-sym="cb"]')).not.toBeNull();
    expect(host.querySelector('.panel-frame')).not.toBeNull();
    expect([...host.querySelectorAll('[data-doc-id="sld-display-tools"] button')].map((b) => b.textContent)).not.toEqual(expect.arrayContaining(['DEWA']));
  });

  it('a blank board feeder in a full project keeps its symbol, with a small ? beside it and the duty as its title', () => {
    draw(applyTurnIntoFull(study, false));
    const m = host.querySelector('g.todo-device[data-todo-device="o:INC-SMDB-1"]')!;
    expect(m.querySelector('text')!.textContent).toBe('?');
    expect(m.querySelector('title')!.textContent).toMatch(/^INC-SMDB-1 outgoing: MCCB · Icu ≥ \d+\.\d kA · Icm ≥ \d+\.\d kA$/);
    // MDB-1 has a changeover (no switch symbol) and MCC-1 / DB-IT are boxed on their cable: only SMDB-1 draws an incomer device.
    expect(host.querySelector('g.todo-device[data-todo-device="i:SMDB-1"] title')!.textContent).toMatch(/^SMDB-1 incomer: Isolator · Icw ≥ /);
  });

  it('clicking it selects the circuit, as the circuit does today', () => {
    const sel = vi.fn();
    draw(applyTurnIntoFull(study, false), undefined, sel);
    act(() => { host.querySelector('g.todo-device[data-todo-device="o:INC-SMDB-1"] rect')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(sel).toHaveBeenCalled();
  });

  it('a typed breaker has no placeholder', () => {
    const p = applyTurnIntoFull(study, false);
    draw({ ...p, feeders: p.feeders.map((f) => (f.id === 'INC-SMDB-1' ? { ...f, breakerIcmKa: 90 } : f)) });
    expect(host.querySelector('g.todo-device[data-todo-device="o:INC-SMDB-1"]')).toBeNull();
    expect(marks().length).toBeGreaterThan(0);
  });

  it('the Short circuit tab draws none', () => {
    draw(applyTurnIntoFull(study, false), 'shortCircuit');
    expect(marks()).toHaveLength(0);
    draw(study);
    expect(marks()).toHaveLength(0);
  });
});
