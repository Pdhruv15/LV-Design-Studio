// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TurnIntoFullDialog from './TurnIntoFullDialog';
import { scReferenceSample } from '../model/scReferenceSample';
import { removeInlineTx } from '../calc/scFromSld';
import { isShortCircuit } from '../model/shortCircuitMode';
import type { Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const study = (): Project => removeInlineTx(removeInlineTx(scReferenceSample(), 'INC-MCC-1'), 'INC-DB-IT');
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)!;
const box = (label: string) => [...document.querySelectorAll('label')].find((l) => l.textContent?.includes(label))!.querySelector('input')!;

let root: Root;
beforeEach(() => { root = createRoot(document.body.appendChild(document.createElement('div'))); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

describe('Turn into full project dialog', () => {
  it('shows the three columns, the options and the fault-duty table', () => {
    act(() => root.render(<TurnIntoFullDialog project={study()} onConfirm={vi.fn()} onStay={vi.fn()} />));
    const text = document.body.textContent ?? '';
    expect(text).toContain('Turn into full project — ');
    for (const h of ['Kept as drawn', 'Comes back', 'Left as to-do (not invented)']) expect(text).toContain(h);
    expect(text).toContain('Load schedule · Design CAD · Sheets');
    expect(text).toContain('3 outgoing breakers · 4 board incomers');
    expect(box('Suggest breakers from the fault level').checked).toBe(false);
    for (const h of ['Item', 'Where', 'Kind', 'Icu ≥ (kA)', 'Icm ≥ (kA)', 'Icw 1 s ≥ (kA)']) expect(text).toContain(h);
    expect(text).toContain('MDB-1 incomer');
    expect(text).toContain('INC-SMDB-1 outgoing');
    expect(text).toContain('Undo (Ctrl+Z) turns it back while the project is open.');
    expect(document.body.textContent).not.toContain('Keep a copy as the short circuit study'); // no way to save a copy given
  });

  it('Turn into full project clears the purpose as one change', () => {
    const onConfirm = vi.fn(), p = study();
    act(() => root.render(<TurnIntoFullDialog project={p} onConfirm={onConfirm} onStay={vi.fn()} />));
    act(() => button('Turn into full project').click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const next = onConfirm.mock.calls[0][0] as Project;
    expect(isShortCircuit(next)).toBe(false);
    expect(next.feeders.map(({ breakerToChoose: _t, ...f }) => f)).toEqual(p.feeders); // nothing suggested, only marked as still to be chosen
  });

  it('with Suggest breakers ticked the blank breakers are filled and marked', () => {
    const onConfirm = vi.fn();
    act(() => root.render(<TurnIntoFullDialog project={study()} onConfirm={onConfirm} onStay={vi.fn()} />));
    act(() => box('Suggest breakers from the fault level').click());
    act(() => button('Turn into full project').click());
    const next = onConfirm.mock.calls[0][0] as Project;
    expect(next.feeders.find((f) => f.id === 'INC-SMDB-1')!.breakerSuggested).toBe(true);
  });

  it('Stay a short circuit study changes nothing', () => {
    const onConfirm = vi.fn(), onStay = vi.fn();
    act(() => root.render(<TurnIntoFullDialog project={study()} onConfirm={onConfirm} onStay={onStay} />));
    act(() => button('Stay a short circuit study').click());
    expect(onStay).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Keep a copy saves the study first; a failed save stops the change', async () => {
    const onConfirm = vi.fn(), p = study();
    const keep = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);
    act(() => root.render(<TurnIntoFullDialog project={p} onConfirm={onConfirm} onStay={vi.fn()} onKeepCopy={keep} />));
    expect(box('Keep a copy as the short circuit study').checked).toBe(false);
    act(() => box('Keep a copy as the short circuit study').click());
    await act(async () => { button('Turn into full project').click(); });
    expect(keep).toHaveBeenCalledWith(p);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('disk full');
    await act(async () => { button('Turn into full project').click(); });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
