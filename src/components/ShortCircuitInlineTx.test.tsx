// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FeederForm from './FeederForm';
import SystemDiagram from './SystemDiagram';
import { evaluateProject } from '../calc/electrical';
import { faultPointResults } from '../calc/faultPoints';
import { buildAnnotations, DEFAULT_LAYERS } from '../diagram/annotations';
import { scReferenceSample } from '../model/scReferenceSample';
import { setLevelVoltage } from '../calc/scFromSld';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });
const sample = scReferenceSample();
const noop = () => {};

describe('short circuit study: the in-line transformer on the drawing', () => {
  const draw = () => {
    const run = evaluateProject(sample), el = document.createElement('div');
    el.innerHTML = renderToStaticMarkup(
      <SystemDiagram project={sample} calcProject={sample} results={run} annotations={buildAnnotations(sample, run)} layers={{ ...DEFAULT_LAYERS, fault: true }}
        selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />
    );
    return el;
  };
  it('draws the library transformer symbol on each circuit with its data, and the marks with their kA', () => {
    const host = draw();
    const groups = [...host.querySelectorAll('g.inltx')];
    expect(groups.map((g) => g.getAttribute('data-lv-id'))).toEqual(['feeder:INC-MCC-1', 'feeder:INC-DB-IT']);
    expect(groups[0].textContent).toContain('250 kVA · 4% Z');
    expect(groups[0].textContent).toContain('Dyn11 · 0.415 / 0.69 kV');
    expect(groups[1].textContent).toContain('0.415 / 0.208 kV');
    for (const r of faultPointResults(sample)) {
      expect(host.querySelector(`g.fault-mark[data-lv-id="fault:${r.point.id}"] text.res.r-fault`)!.textContent).toBe(`Ik″ ${r.ikKa.toFixed(1)} kA`);
    }
    expect([...host.querySelectorAll('text.res')].map((t) => t.textContent)).toContain('Ik″ 3.9 kA');
  });
});

describe('short circuit study: the circuit form', () => {
  const text = () => host.textContent ?? '';
  const open = (id: string, onSave = vi.fn()) => {
    const initial = sample.feeders.find((f) => f.id === id)!;
    act(() => root.render(<FeederForm key={id} project={sample} boardId={initial.boardId} initial={initial} onSave={onSave} onClose={noop} />));
    act(() => (host.querySelectorAll('[role=tab]')[1] as HTMLElement).click());
    return onSave;
  };
  it('holds the transformer in line on the Cable tab: the board fields, the secondary voltage of the board below', () => {
    open('INC-MCC-1');
    for (const w of ['Transformer in line', 'Transformer (kVA)', 'Impedance Z (%)', 'X/R ratio', 'Vector group', 'Primary voltage (kV)', 'Secondary voltage (V)', 'Tap']) expect(text()).toContain(w);
    const boxes = [...host.querySelectorAll('input[type=number]')] as HTMLInputElement[];
    expect(boxes.some((i) => i.value === '690')).toBe(true);
  });
  it('saving passes the board voltage; unticking the transformer removes it and resets the voltage', () => {
    const save = open('INC-MCC-1');
    act(() => (host.querySelector('form') as HTMLFormElement).requestSubmit());
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].inlineTx).toEqual({ sourceKva: 250, sourceImpedancePct: 4, vectorGroup: 'Dyn11' });
    expect(save.mock.calls[0][1]).toEqual({ boardId: 'MCC-1', voltageV: 690 });
    const box = [...host.querySelectorAll('input[type=checkbox]')].find((c) => c.parentElement?.textContent?.includes('Transformer in line')) as HTMLInputElement;
    act(() => box.click());
    act(() => (host.querySelector('form') as HTMLFormElement).requestSubmit());
    expect(save.mock.calls[1][0].inlineTx).toBeUndefined();
    expect(save.mock.calls[1][1]).toEqual({ boardId: 'MCC-1', voltageV: undefined });
  });
  it('a circuit without one saves as before; a full project offers it too (step 7b); a feeder to no board shows nothing of it', () => {
    const save = open('INC-SMDB-1');
    expect(text()).toContain('Transformer in line'); // offered on a circuit to a board
    act(() => (host.querySelector('form') as HTMLFormElement).requestSubmit());
    expect(save.mock.calls[0]).toHaveLength(1);
    const full = { ...sample, purpose: undefined };
    act(() => root.render(<FeederForm key="full" project={full} boardId="MDB-1" initial={sample.feeders.find((f) => f.id === 'INC-SMDB-1')} onSave={noop} onClose={noop} />));
    act(() => (host.querySelectorAll('[role=tab]')[1] as HTMLElement).click());
    expect(text()).toContain('Transformer in line');
    expect(setLevelVoltage(sample, 'SMDB-1', undefined).boards.find((b) => b.id === 'SMDB-1')).toEqual(sample.boards.find((b) => b.id === 'SMDB-1'));
  });
});
