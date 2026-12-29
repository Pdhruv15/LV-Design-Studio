// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { PageRibbon } from './pageRibbon';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('tells the page its height, so what sticks below it stays clear', () => {
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class { constructor(private fire: () => void) {} observe() { this.fire(); } disconnect = disconnect; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(150);
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(<PageRibbon label="Tools" tab="a" onTab={() => {}} tabs={[{ id: 'a', name: 'A' }]}>x</PageRibbon>));
  expect(host.style.getPropertyValue('--prb-h')).toBe('150px');
  act(() => root.unmount());
  expect(disconnect).toHaveBeenCalled();
});
