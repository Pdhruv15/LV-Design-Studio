// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../../data/sampleProject';
import { addG10RiserMockup } from '../../model/riserMockup';
import MdSheetView from './MdSheetView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('MdSheetView busbar riser way', () => {
  it('starts collapsed and expands/collapses 11 read-only tap-off sub-rows without changing totals', () => {
    const g10 = addG10RiserMockup({ ...sampleProject, boards: [], feeders: [], busRisers: [], building: undefined });

    act(() => {
      root.render(
        <MdSheetView
          project={g10.project}
          boardId={g10.sourceBoardId}
          onChange={vi.fn()}
          onStatus={vi.fn()}
          onSettings={vi.fn()}
        />
      );
    });

    // Starts collapsed: button shows "▸ 11 tap-offs" and no tap-off sub-rows are rendered.
    const toggle = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('11 tap-offs'))!;
    expect(toggle).toBeTruthy();
    expect(toggle.textContent?.trim()).toBe('▸ 11 tap-offs');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    const rowsCollapsed = Array.from(host.querySelectorAll('tbody tr'));
    // INCOMER, OUT GOING, 1 riser row, trailing blank spare row = 4 rows
    expect(rowsCollapsed).toHaveLength(4);
    expect(rowsCollapsed[2].textContent).toContain('G+10 Main Busbar Riser');
    expect(rowsCollapsed[2].textContent).toContain('800');
    expect(rowsCollapsed[2].textContent).toContain('1000 A TPN+E Cu BUSWAY');
    expect(rowsCollapsed[2].textContent).toContain('625.00');
    expect(rowsCollapsed[2].textContent).toContain('500.00');
    expect(rowsCollapsed[2].textContent).toContain('Ib 772.9 A');
    expect(host.querySelector('tbody')?.textContent).not.toContain('BLD-G10-SMDB-L01');

    const footBefore = Array.from(host.querySelectorAll('tfoot td')).map((td) => td.textContent);
    expect(footBefore).toContain('625.00');
    expect(footBefore).toContain('500.00');

    // Click to expand: shows all 11 read-only indented sub-rows.
    act(() => { toggle.click(); });
    expect(toggle.textContent?.trim()).toBe('▾ 11 tap-offs');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const rowsExpanded = Array.from(host.querySelectorAll('tbody tr'));
    expect(rowsExpanded).toHaveLength(4 + 11);

    const subRows = rowsExpanded.slice(3, 14);
    expect(subRows).toHaveLength(11);
    expect(subRows[0].textContent).toContain('├─');
    expect(subRows[0].textContent).toContain('BLD-G10-SMDB-G');
    expect(subRows[0].textContent).toContain('125 A tap-off');
    expect(subRows[0].textContent).toContain('4C');
    expect(subRows[0].textContent).toContain('120');
    expect(subRows[0].textContent).toContain('75.00');
    expect(subRows[0].textContent).toContain('60.00');
    expect(subRows[0].textContent).toContain('Ib 92.7 A');

    expect(subRows[10].textContent).toContain('└─');
    expect(subRows[10].textContent).toContain('BLD-G10-SMDB-L10');
    expect(subRows[10].textContent).toContain('100 A tap-off');
    expect(subRows[10].textContent).toContain('55.00');
    expect(subRows[10].textContent).toContain('44.00');

    // Sub-rows and riser row are strictly read-only (no inputs/selects inside them).
    expect(rowsExpanded[2].querySelectorAll('input, select')).toHaveLength(0);
    for (const tr of subRows) expect(tr.querySelectorAll('input, select')).toHaveLength(0);

    // Totals never double-count when expanded.
    const footAfter = Array.from(host.querySelectorAll('tfoot td')).map((td) => td.textContent);
    expect(footAfter).toEqual(footBefore);

    // Click again to collapse back.
    act(() => { toggle.click(); });
    expect(toggle.textContent?.trim()).toBe('▸ 11 tap-offs');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(4);
  });

  it('renders sampleProject MDB-1 with no busbar risers identically with no riser toggle', () => {
    act(() => {
      root.render(
        <MdSheetView
          project={sampleProject}
          boardId="MDB-1"
          onChange={vi.fn()}
          onStatus={vi.fn()}
          onSettings={vi.fn()}
        />
      );
    });
    const toggles = Array.from(host.querySelectorAll('button')).filter((b) => b.textContent?.includes('tap-off'));
    expect(toggles).toHaveLength(0);
    expect(host.querySelector('tbody')?.textContent).toContain('SMDB-GF');
  });
});
