// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../../data/sampleProject';
import { resultsBlocked, runCalculations } from '../../calc/runs';
import type { StudyReportKind } from '../../types';
import { PALETTE_PAGES } from '../../views';
import { CATALOGUE } from './exportCatalogue';
import { CableScheduleView, EquipmentScheduleView } from './Documents';
import StudyExport from './StudyExport';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const savePdf = vi.hoisted(() => vi.fn(async (_name: string, _html: string) => 'Saved'));
vi.mock('../../util/files', async (original) => ({ ...await original<typeof import('../../util/files')>(), savePdf }));
vi.mock('../ConfirmDialog', () => ({ ask: async () => true }));

const run = runCalculations(sampleProject);
let host: HTMLDivElement;
let root: Root;
beforeEach(() => { savePdf.mockClear(); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!;

describe('export bar of a calculation page', () => {
  it.each<[StudyReportKind, string]>([['earth', 'Earth fault loop'], ['disc', 'Protection discrimination'], ['cable', 'Cable and breaker sizing'], ['lf', 'Load flow and voltage drop']])('saves the %s study on its own in one click', async (study, title) => {
    const onStatus = vi.fn();
    act(() => root.render(<StudyExport study={study} project={sampleProject} run={run} stale={[]} onStatus={onStatus} />));
    await act(async () => button('Export PDF').click());
    expect(savePdf).toHaveBeenCalledTimes(1);
    const [name, html] = savePdf.mock.calls[0];
    expect(name.replace(/-/g, ' ')).toContain(title);
    expect(html.toLowerCase()).toContain(title.toLowerCase());
    expect(onStatus).toHaveBeenCalledWith('Saved');
  });

  it('exports only the board in focus and those below it', async () => {
    const board = sampleProject.boards.find((b) => b.upstreamId)!.id, main = sampleProject.boards.find((b) => !b.upstreamId)!.id;
    const other = sampleProject.feeders.find((f) => f.boardId === main && f.feedsBoardId !== board)!.id;
    act(() => root.render(<StudyExport study="earth" project={sampleProject} run={run} stale={[]} focus={board} onStatus={() => {}} />));
    expect(host.textContent).toContain(`${board} and the boards below it`);
    await act(async () => button('Export PDF').click());
    const [name, html] = savePdf.mock.calls[0];
    expect(name).toContain(board);
    expect(html).not.toContain(`>${other}<`);
  });

  it('says in words why it cannot export', () => {
    act(() => root.render(<StudyExport study="earth" project={sampleProject} stale={[]} onStatus={() => {}} />));
    expect(host.textContent).toContain('Run the calculations first (F5)');
    expect(button('Export PDF').disabled).toBe(true);
    act(() => root.render(<StudyExport study="earth" project={sampleProject} run={run} stale={['Earthing']} onStatus={() => {}} />));
    expect(host.textContent).toContain('Results out of date');
    expect(button('Export PDF').disabled && button('Excel').disabled).toBe(true);
  });
});

it('schedules are not exported from out-of-date results', () => {
  const blocked = resultsBlocked(run, ['Load flow']);
  for (const View of [CableScheduleView, EquipmentScheduleView]) {
    const html = renderToStaticMarkup(<View project={sampleProject} onStatus={() => {}} blocked={blocked} />);
    expect(html).toContain(blocked);
    expect(html.match(/<button[^>]*disabled=""/g)).toHaveLength(2);
    expect(renderToStaticMarkup(<View project={sampleProject} onStatus={() => {}} />)).not.toContain('disabled');
  }
});

it('search finds the Export centre, and its text names menus that exist', () => {
  expect(PALETTE_PAGES).toContainEqual(['export-centre', 'Export centre']);
  for (const e of CATALOGUE) expect(e.description).not.toMatch(/Reports →|Calculate →/);
});
