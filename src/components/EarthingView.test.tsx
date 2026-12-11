// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EarthingView from './EarthingView';
import { sampleProject } from '../data/sampleProject';
import { addG10RiserMockup } from '../model/riserMockup';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

describe('EarthingView settings drawer: earthRiserAllowanceM (C4)', () => {
  it('edits earthRiserAllowanceM in the settings drawer and clears back to undefined', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    const onChange = vi.fn();
    act(() => root.render(<EarthingView project={m.project} onChange={onChange} />));

    // Open the settings drawer.
    const settingsBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Settings'))!;
    act(() => { settingsBtn.click(); });

    const label = [...host.querySelectorAll('label')].find((l) => l.textContent?.includes('Riser allowance'))!;
    const input = label.querySelector('input')!;
    expect(input.placeholder).toBe('0.5');

    act(() => {
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '0.8');
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].earthRiserAllowanceM).toBe(0.8);

    // Re-render with 0.8 and clear back to default (undefined).
    act(() => root.render(<EarthingView project={{ ...m.project, earthRiserAllowanceM: 0.8 }} onChange={onChange} />));
    const input2 = [...host.querySelectorAll('label')].find((l) => l.textContent?.includes('Riser allowance'))!.querySelector('input')!;
    expect(input2.value).toBe('0.8');
    act(() => {
      input2.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input2, '');
      input2.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange.mock.calls[1][0].earthRiserAllowanceM).toBeUndefined();
  });
});
