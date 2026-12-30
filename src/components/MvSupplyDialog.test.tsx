// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildMvSupply } from '../exchange/mvBridge';
import { mvSamples } from '../model/mvSamples';
import MvSupplyDialog from './MvSupplyDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const project = mvSamples()[1].project;
const pkg = buildMvSupply(project, '2026-12-30T10:15:00Z');
const use = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Use in calculations')!;

describe('MvSupplyDialog', () => {
  it('lists each transformer before anything changes and uses the file when asked', () => {
    const onUse = vi.fn();
    act(() => root.render(<MvSupplyDialog project={project} pkg={pkg} onUse={onUse} onClose={() => {}} />));
    expect(document.querySelectorAll('tbody tr')).toHaveLength(pkg.transformers.length);
    expect(onUse).not.toHaveBeenCalled();
    act(() => use().click());
    expect(onUse).toHaveBeenCalledOnce();
  });

  it('refuses a file that matches no board', () => {
    const other = { ...pkg, transformers: pkg.transformers.map((t) => ({ ...t, boardId: `x-${t.boardId}` })) };
    act(() => root.render(<MvSupplyDialog project={project} pkg={other} onUse={() => {}} onClose={() => {}} />));
    expect(use().disabled).toBe(true);
    expect(document.querySelector('[role=alert]')!.textContent).toContain('No main board');
  });
});
