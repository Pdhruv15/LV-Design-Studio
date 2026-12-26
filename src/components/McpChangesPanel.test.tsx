// @vitest-environment jsdom
import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import McpChangesPanel, { useLiveChanges } from './McpChangesPanel';
import { useHistory } from '../model/history';
import { beforeAutoName, gateOf, modeOf, withMode, type LiveMode } from '../model/liveChanges';
import type { LiveChangeAsk, LiveChangeResult } from '../model/liveLink';
import { newProject, type Board, type Project } from '../types';

/** Changes from an AI program in the open project (MCP plan step 6): both modes, the delete question, both undo buttons
 * and the copy saved before Auto, as the engineer sees them in the panel. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const start: Project = newProject('Villa');
const db = (id: string): Board => ({ id, name: id, kind: 'DB', ratedCurrentA: 63, supply: { fedBy: 'board', faultKa: 12 } } as Board);
const withBoard = (p: Project, id: string): Project => ({ ...p, boards: [...p.boards, db(id)] });
const without = (p: Project, id: string): Project => ({ ...p, boards: p.boards.filter((b) => b.id !== id) });

let api: ReturnType<typeof useLiveChanges>['act'];
let now: { project: Project; rev: number; mode: LiveMode };
const saveCopy = vi.fn(async (_p: Project) => {});

function Harness() {
  const h = useHistory<Project>(start);
  const [mode, setMode] = useState<LiveMode>('ask');
  const rev = useRef({ p: h.value, n: 0 });
  if (rev.current.p !== h.value) rev.current = { p: h.value, n: rev.current.n + 1 };
  const lc = useLiveChanges({ project: h.value, rev: rev.current.n, mode, setMode, apply: (next, label) => h.set(next, { step: true, label }), undo: h.undo, undoLabel: h.undoLabel, saveCopy, onStatus: () => {} });
  api = lc.act;
  now = { project: h.value, rev: rev.current.n, mode };
  return <McpChangesPanel {...lc.panel} mode={mode} />;
}

let root: Root;
beforeEach(() => { saveCopy.mockClear(); root = createRoot(document.body.appendChild(document.createElement('div'))); act(() => root.render(<Harness />)); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text);
const press = async (text: string) => { const b = button(text); expect(b, text).toBeTruthy(); await act(async () => { b!.click(); }); };
const ask = (kind: LiveChangeAsk['kind'], next: Project, summary: string): LiveChangeAsk =>
  ({ tool: 'test', kind, summary, warnings: [], check: false, base: now.rev, project: JSON.parse(JSON.stringify(next)) });
/** Sends one change; the answer is wrapped so awaiting send() does not also wait for the press. */
const send = async (a: LiveChangeAsk) => { let r!: Promise<LiveChangeResult>; await act(async () => { r = api.change(a, 1); }); return { answer: r }; };
const ids = () => now.project.boards.map((b) => b.id);
const auto = async () => { await press('AI changes: Ask each time'); await press('Auto'); };

describe('the rules', () => {
  it('Ask each time: create one press, change two; Auto: none; a delete always asks', () => {
    expect([gateOf('ask', 'create'), gateOf('ask', 'change'), gateOf('ask', 'delete')]).toEqual(['one', 'two', 'delete']);
    expect([gateOf('auto', 'create'), gateOf('auto', 'change'), gateOf('auto', 'delete')]).toEqual(['apply', 'apply', 'delete']);
  });
  it('Auto is kept per project on this computer, Ask each time is the default', () => {
    const a = newProject('A'), b = newProject('B');
    const list = withMode(undefined, a, 'auto');
    expect([modeOf(list, a), modeOf(list, b)]).toEqual(['auto', 'ask']);
    expect(withMode(list, a, 'ask')).toBeUndefined();
    expect(beforeAutoName(a, new Date(2026, 11, 26, 17, 5))).toBe('A (before AI Auto 2026-12-26 17.05)');
  });
});

describe('Ask each time', () => {
  it('a new panel waits for Create, then is one step in the history', async () => {
    const r = await send(ask('create', withBoard(start, 'DB-1'), 'Create 1 panel'));
    expect(ids()).not.toContain('DB-1');
    expect(document.body.textContent).toContain('Create 1 panel');
    await press('Create');
    expect(await r.answer).toMatchObject({ applied: true });
    expect(ids()).toContain('DB-1');
    expect(document.body.textContent).toContain('Done');
  });

  it('a change to what is there takes two presses, and Decline changes nothing', async () => {
    const r = await send(ask('change', withBoard(start, 'DB-R'), 'Rename 2 panels'));
    expect(document.body.textContent).toContain('Step 1 of 2');
    await press('Continue');
    expect(document.body.textContent).toContain('Step 2 of 2');
    await press('Apply');
    expect(await r.answer).toMatchObject({ applied: true });
    const no = await send(ask('create', withBoard(now.project, 'DB-NO'), 'Create DB-NO'));
    await press('Decline');
    expect(await no.answer).toMatchObject({ applied: false });
    expect(ids()).not.toContain('DB-NO');
    expect(document.body.textContent).toContain('Declined');
  });

  it('a change made on an older copy is refused', async () => {
    const stale = ask('create', withBoard(start, 'DB-OLD'), 'Create DB-OLD');
    const first = await send(ask('create', withBoard(start, 'DB-1'), 'Create 1 panel'));
    await press('Create');
    await first.answer;
    expect(await api.change(stale, 2)).toMatchObject({ applied: false });
    expect(ids()).not.toContain('DB-OLD');
  });

  it('the card is taken down when the AI program stops waiting', async () => {
    const r = await send(ask('create', withBoard(start, 'DB-1'), 'Create 1 panel'));
    act(() => api.cancel(1));
    expect(await r.answer).toMatchObject({ applied: false });
    expect(button('Create')).toBeUndefined();
  });
});

describe('Auto', () => {
  it('saves a copy of the project first, then applies without asking', async () => {
    await auto();
    expect(saveCopy).toHaveBeenCalledWith(start);
    expect(now.mode).toBe('auto');
    expect(await (await send(ask('create', withBoard(now.project, 'DB-A'), 'Create DB-A'))).answer).toMatchObject({ applied: true });
    expect(ids()).toContain('DB-A');
  });

  it('stays in Ask each time when the copy cannot be saved', async () => {
    saveCopy.mockRejectedValueOnce(new Error('disk full'));
    await auto();
    expect(now.mode).toBe('ask');
  });

  it('still asks before a delete: Keep it keeps the panel, Delete deletes it', async () => {
    await auto();
    await (await send(ask('create', withBoard(now.project, 'DB-X'), 'Create DB-X'))).answer;
    const keep = await send(ask('delete', without(now.project, 'DB-X'), 'Delete spare panel DB-X'));
    await press('Keep it');
    expect(await keep.answer).toMatchObject({ applied: false });
    expect(ids()).toContain('DB-X');
    expect(document.body.textContent).toContain('Kept');
    const del = await send(ask('delete', without(now.project, 'DB-X'), 'Delete spare panel DB-X'));
    await press('Delete');
    expect(await del.answer).toMatchObject({ applied: true });
    expect(ids()).not.toContain('DB-X');
  });

  it('Undo last step takes back one step at a time; Undo all goes back to before Auto', async () => {
    await auto();
    await (await send(ask('create', withBoard(now.project, 'DB-1'), 'Create DB-1'))).answer;
    await (await send(ask('create', withBoard(now.project, 'DB-2'), 'Create DB-2'))).answer;
    expect(ids()).toEqual(expect.arrayContaining(['DB-1', 'DB-2']));
    await press('Undo last step');
    expect(ids()).toContain('DB-1');
    expect(ids()).not.toContain('DB-2');
    await press('Undo last step');
    expect(ids()).not.toContain('DB-1');
    expect(button('Undo last step')!.disabled).toBe(true);
    await (await send(ask('create', withBoard(now.project, 'DB-3'), 'Create DB-3'))).answer;
    await (await send(ask('create', withBoard(now.project, 'DB-4'), 'Create DB-4'))).answer;
    await press('Undo all');
    expect(now.project.boards.map((b) => b.id)).toEqual(start.boards.map((b) => b.id));
    expect(document.body.textContent).toContain('Undone');
  });

  it('the AI program\'s undo_last takes back its last step, in Auto without a press', async () => {
    await auto();
    await (await send(ask('create', withBoard(now.project, 'DB-U'), 'Create DB-U'))).answer;
    let r!: Promise<LiveChangeResult>;
    await act(async () => { r = api.undoLast(3); });
    expect(await r.answer).toMatchObject({ applied: true });
    expect(ids()).not.toContain('DB-U');
  });
});
