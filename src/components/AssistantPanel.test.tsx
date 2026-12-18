// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AssistantPanel, { type AssistantPanelProps } from './AssistantPanel';
import { runCalculations } from '../calc/runs';
import { sampleProject } from '../data/sampleProject';
import { newProject, type Project } from '../types';
import type { Command } from './CommandPalette';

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

function emptyProject(): Project {
  return { ...newProject('Empty'), boards: [], feeders: [] };
}

function makeProps(overrides: Partial<AssistantPanelProps> = {}): AssistantPanelProps {
  const project = overrides.project ?? emptyProject();
  return {
    project,
    run: overrides.run ?? runCalculations(project),
    resultsStale: false,
    commands: [],
    onApply: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onOpenBoard: vi.fn(),
    onGo: vi.fn(),
    onEditBoard: vi.fn(),
    onOpenBuildHierarchy: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
}

function renderPanel(props: AssistantPanelProps) {
  act(() => {
    root.render(<AssistantPanel {...props} />);
  });
}

function getInput(): HTMLInputElement {
  return host.querySelector('input.asst-input') as HTMLInputElement;
}

function setInputValue(value: string) {
  const input = getInput();
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function submitText(value: string) {
  setInputValue(value);
  const form = host.querySelector('form.asst-foot') as HTMLFormElement;
  act(() => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}

function buttonWithText(text: string): HTMLButtonElement | undefined {
  return [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
}

async function findByText(needle: string | RegExp): Promise<HTMLElement> {
  return vi.waitFor(() => {
    const match = [...host.querySelectorAll('*')].find((el) => {
      const txt = el.textContent?.trim() ?? '';
      return typeof needle === 'string' ? txt.includes(needle) : needle.test(txt);
    });
    if (!match) throw new Error(`Text not found: ${String(needle)}`);
    return match as HTMLElement;
  });
}

describe('AssistantPanel', () => {
  it('plans and creates 5 boards with DB-01 under SMDB-02 from the mockup sentence', async () => {
    const onApply = vi.fn();
    const onOpenBoard = vi.fn();
    const onUndo = vi.fn();
    const baseProps = makeProps({ onApply, onOpenBoard, onUndo });
    renderPanel(baseProps);

    submitText('1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02');

    await findByText('Ready to create 5 boards');
    expect(host.textContent).toContain('Main distribution board');
    expect(host.textContent).toContain('Sub-main board');
    expect(host.textContent).toContain('Distribution board');
    expect(host.textContent).toContain('Cable and breaker sizes stay as placeholders.');

    const createBtn = buttonWithText('Create 5 boards');
    expect(createBtn).toBeDefined();
    act(() => createBtn!.click());

    expect(onApply).toHaveBeenCalledTimes(1);
    const [next, message, addedIds] = onApply.mock.calls[0] as [Project, string, string[]];
    expect(next.boards).toHaveLength(5);
    expect(addedIds).toHaveLength(5);
    expect(message).toBe(
      'Created 5 panels and 4 incomers by the assistant — loads and sizing pending. One Undo removes this batch.',
    );
    const db = next.boards.find((b) => b.kind === 'DB');
    expect(db?.id).toBe('DB-01');
    expect(db?.upstreamId).toBe('SMDB-02');

    // The app stores its own copy of an applied project (it adds ids), so pass a new object back.
    renderPanel({ ...baseProps, project: { ...next } });
    await findByText('Created 5 boards');
    expect(host.textContent).toContain('Next, by you');
    expect(host.textContent).toContain('Set the supply on');
    expect(buttonWithText('Undo')).toBeDefined();

    const openBtn = buttonWithText(`Open ${next.boards[0].id}`);
    expect(openBtn).toBeDefined();
    act(() => openBtn!.click());
    expect(onOpenBoard).toHaveBeenCalledWith(next.boards[0].id);

    act(() => buttonWithText('Undo')!.click());
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('shows board tag chips on an ambiguous ask and re-submits under the chosen board', async () => {
    const twoMains: Project = {
      ...emptyProject(),
      boards: [
        { id: 'MDB-01', name: 'Main 1', kind: 'MDB' },
        { id: 'MDB-02', name: 'Main 2', kind: 'MDB' },
      ],
    };
    renderPanel(makeProps({ project: twoMains }));

    submitText('2 SMDBs');

    await findByText('Which main board: MDB-01 or MDB-02?');
    expect(host.textContent).toContain("Or type the board's name.");

    const chip = buttonWithText('MDB-02');
    expect(chip).toBeDefined();
    act(() => chip!.click());

    await findByText('Ready to create 2 boards');
    expect(host.textContent).toContain('2 SMDBs under MDB-02');
  });

  it('shows properties button when an edit refusal names an existing board', async () => {
    const onEditBoard = vi.fn();
    const proj: Project = {
      ...emptyProject(),
      boards: [{ id: 'SMDB-02', name: 'Sub-main 2', kind: 'SMDB' }],
    };
    renderPanel(makeProps({ project: proj, onEditBoard }));

    submitText('Change SMDB-02 to 400 A');

    await findByText('Open SMDB-02 properties');
    act(() => buttonWithText('Open SMDB-02 properties')!.click());
    expect(onEditBoard).toHaveBeenCalledWith('SMDB-02');
  });

  it('answers "what feeds DB-GF1" on sampleProject with 3 rows and navigates on click', async () => {
    const onGo = vi.fn();
    const run = runCalculations(sampleProject);
    renderPanel(makeProps({ project: sampleProject, run, onGo }));

    submitText('what feeds DB-GF1');

    await findByText('Supply chain for DB-GF1');
    const rows = [...host.querySelectorAll('button.asst-row-btn')] as HTMLButtonElement[];
    expect(rows).toHaveLength(3);

    act(() => rows[0].click());
    expect(onGo).toHaveBeenCalledWith({ panel: 'DB-GF1' });
  });

  it('shows the stale note when resultsStale is true', async () => {
    const run = runCalculations(sampleProject);
    renderPanel(makeProps({ project: sampleProject, run, resultsStale: true }));

    submitText('what feeds DB-GF1');

    await findByText('Results are older than the last change. Press Run (F5) for current figures.');
  });

  it('runs the picked command on goto and reports it opened', async () => {
    const runCmd = vi.fn();
    const commands: Command[] = [
      { id: 'p:boq', group: 'Pages', label: 'Bill of quantities (BOQ)', run: runCmd },
      { id: 'p:cad', group: 'Pages', label: 'Design CAD', run: vi.fn() },
    ];
    renderPanel(makeProps({ project: sampleProject, commands }));

    submitText('open boq');

    await findByText('Opened Bill of quantities (BOQ)');
    expect(runCmd).toHaveBeenCalledTimes(1);
  });

  it('fills the input without submitting when an example button is clicked', async () => {
    renderPanel(makeProps());

    await findByText('Also at setup');
    const exampleBtn = buttonWithText('1 MDB feeding 3 SMDBs');
    expect(exampleBtn).toBeDefined();
    act(() => exampleBtn!.click());

    expect(getInput().value).toBe('1 MDB feeding 3 SMDBs');
    expect(host.querySelectorAll('.asst-turn')).toHaveLength(0);
  });

  it('submits initialText once on open', async () => {
    const run = runCalculations(sampleProject);
    renderPanel(makeProps({ project: sampleProject, run, initialText: 'what feeds DB-GF1' }));

    await findByText('Supply chain for DB-GF1');
    expect(host.querySelectorAll('.asst-turn')).toHaveLength(1);
  });

  it('updates the preview instead of applying when the project changed before Create', async () => {
    const onApply = vi.fn();
    const baseProps = makeProps({ onApply });
    renderPanel(baseProps);

    submitText('1 MDB feeding 3 SMDBs');
    await findByText('Ready to create 4 boards');

    const changedProject: Project = {
      ...baseProps.project,
      boards: [{ id: 'SMDB-01', name: 'Existing SMDB', kind: 'SMDB' }],
    };
    renderPanel({ ...baseProps, project: changedProject });

    act(() => buttonWithText('Create 4 boards')!.click());

    expect(onApply).not.toHaveBeenCalled();
    await findByText('The project changed, so the preview was updated. Check it and press Create again.');
    expect(host.textContent).toContain('SMDB-04');
  });

  it('closes on Escape inside the panel but ignores Escape fired on document.body', () => {
    const onClose = vi.fn();
    renderPanel(makeProps({ onClose }));

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      getInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides the Undo button once the project prop changes to a different object', async () => {
    const onApply = vi.fn();
    const baseProps = makeProps({ onApply });
    renderPanel(baseProps);

    submitText('1 MDB feeding 2 SMDBs');
    await findByText('Ready to create 3 boards');
    act(() => buttonWithText('Create 3 boards')!.click());

    const applied = onApply.mock.calls[0][0] as Project;
    renderPanel({ ...baseProps, project: applied });
    await findByText('Created 3 boards');
    expect(buttonWithText('Undo')).toBeDefined();

    renderPanel({ ...baseProps, project: { ...applied } });
    expect(buttonWithText('Undo')).toBeUndefined();
  });

  it('calls onPreview with 5 boards + 4 incomers on pending board setup and clears on Create', async () => {
    const onPreview = vi.fn();
    const baseProps = makeProps({ onPreview });
    renderPanel(baseProps);

    submitText('1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02');
    await findByText('Ready to create 5 boards');

    expect(onPreview).toHaveBeenCalledTimes(1);
    const preview = onPreview.mock.calls[0][0] as { project: Project; ids: string[] };
    expect(preview.project.boards).toHaveLength(baseProps.project.boards.length + 5);
    expect(preview.ids).toHaveLength(9);
    const boardIds = preview.project.boards.map((b) => b.id);
    const feederIds = preview.project.feeders.map((f) => f.id);
    expect(boardIds).toHaveLength(5);
    expect(feederIds).toHaveLength(4);
    expect(preview.ids).toEqual([...boardIds, ...feederIds]);

    act(() => buttonWithText('Create 5 boards')!.click());
    expect(onPreview).toHaveBeenLastCalledWith(undefined);
  });

  it('clears onPreview on Cancel, on unmount, and on a non-board reply', async () => {
    const onPreview = vi.fn();
    const run = runCalculations(sampleProject);
    renderPanel(makeProps({ project: sampleProject, run, onPreview }));

    submitText('1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02');
    await findByText('Ready to create 5 boards');
    expect(onPreview.mock.calls[onPreview.mock.calls.length - 1]?.[0]).toBeDefined();

    act(() => buttonWithText('Cancel')!.click());
    expect(onPreview).toHaveBeenLastCalledWith(undefined);

    submitText('1 MDB feeding 2 SMDBs');
    await findByText('Ready to create 3 boards');
    expect(onPreview.mock.calls[onPreview.mock.calls.length - 1]?.[0]).toBeDefined();

    submitText('what feeds DB-GF1');
    await findByText('Supply chain for DB-GF1');
    expect(onPreview).toHaveBeenLastCalledWith(undefined);

    submitText('1 MDB feeding 2 SMDBs');
    await findByText('Ready to create 3 boards');
    expect(onPreview.mock.calls[onPreview.mock.calls.length - 1]?.[0]).toBeDefined();

    act(() => root.unmount());
    expect(onPreview).toHaveBeenLastCalledWith(undefined);
    root = createRoot(host);
  });

  it('renders rename preview card in two steps, applies once with Undo, and calls onPreview(undefined)', async () => {
    const onApply = vi.fn();
    const onUndo = vi.fn();
    const onPreview = vi.fn();
    const proj: Project = {
      ...emptyProject(),
      boards: [
        { id: 'MDB-01', name: 'MDB-01', kind: 'MDB' },
        { id: 'SMDB-01', name: 'SMDB-01', kind: 'SMDB', upstreamId: 'MDB-01' },
        { id: 'SMDB-02', name: 'SMDB-02', kind: 'SMDB', upstreamId: 'MDB-01' },
      ],
    };
    const baseProps = makeProps({ project: proj, onApply, onUndo, onPreview });
    renderPanel(baseProps);

    submitText('renumber SMDBs from 5');

    await findByText('Ready to rename 2 panels');
    expect(host.textContent).toContain('Step 1 of 2');
    expect(host.textContent).toContain('SMDB-01 → SMDB-05');
    expect(host.textContent).toContain('SMDB-02 → SMDB-06');
    expect(onPreview).not.toHaveBeenCalledWith(expect.anything());

    const continueBtn = buttonWithText('Continue');
    expect(continueBtn).toBeDefined();
    expect(continueBtn!.disabled).toBe(false);
    act(() => continueBtn!.click());
    expect(onApply).not.toHaveBeenCalled();

    await findByText('Step 2 of 2');
    expect(host.textContent).toContain('Rename 2 panels? This can be undone.');
    const renameBtn = buttonWithText('Rename 2 panels');
    expect(renameBtn).toBeDefined();
    expect(renameBtn!.disabled).toBe(false);
    act(() => renameBtn!.click());

    expect(onApply).toHaveBeenCalledTimes(1);
    const [next, message, addedIds] = onApply.mock.calls[0] as [Project, string, string[] | undefined];
    expect(message).toBe('Renamed 2 panels by the assistant');
    expect(addedIds).toBeUndefined();
    expect(next.boards.map((b) => b.id)).toEqual(['MDB-01', 'SMDB-05', 'SMDB-06']);

    renderPanel({ ...baseProps, project: { ...next } });
    await findByText('Renamed 2 panels');
    const undoBtn = buttonWithText('Undo');
    expect(undoBtn).toBeDefined();
    act(() => undoBtn!.click());
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('disables the Continue button when rename problems exist', async () => {
    const onApply = vi.fn();
    const proj: Project = {
      ...emptyProject(),
      boards: [
        { id: 'DB-01', name: 'DB-01', kind: 'DB' },
        { id: 'DB-03', name: 'DB-03', kind: 'DB' },
      ],
    };
    renderPanel(makeProps({ project: proj, onApply }));

    submitText('rename DB-03 to DB-01');

    await findByText('Ready to rename 1 panel');
    expect(host.textContent).toContain('DB-01 already exists');
    const continueBtn = buttonWithText('Continue');
    expect(continueBtn).toBeDefined();
    expect(continueBtn!.disabled).toBe(true);
    act(() => continueBtn!.click());
    expect(onApply).not.toHaveBeenCalled();
  });

  it('cancels rename at step 1 or step 2 without applying and keeps the sentence in the input', async () => {
    const onApply = vi.fn();
    const proj: Project = {
      ...emptyProject(),
      boards: [
        { id: 'MDB-01', name: 'MDB-01', kind: 'MDB' },
        { id: 'SMDB-01', name: 'SMDB-01', kind: 'SMDB', upstreamId: 'MDB-01' },
      ],
    };
    renderPanel(makeProps({ project: proj, onApply }));

    submitText('renumber SMDBs from 5');
    await findByText('Step 1 of 2');
    act(() => buttonWithText('Cancel')!.click());
    expect(onApply).not.toHaveBeenCalled();
    expect(getInput().value).toBe('renumber SMDBs from 5');

    submitText('renumber SMDBs from 5');
    await findByText('Step 1 of 2');
    act(() => buttonWithText('Continue')!.click());
    await findByText('Step 2 of 2');
    act(() => buttonWithText('Cancel')!.click());
    expect(onApply).not.toHaveBeenCalled();
    expect(getInput().value).toBe('renumber SMDBs from 5');
  });

  it('keeps creation commands at one confirmation without Step 1 of 2', async () => {
    const onApply = vi.fn();
    renderPanel(makeProps({ onApply }));

    submitText('Building A with ground and roof');
    await findByText('Building A');
    expect(host.textContent).not.toContain('Step 1 of 2');
    expect(buttonWithText('Continue')).toBeUndefined();

    const createBtn = buttonWithText('Create');
    expect(createBtn).toBeDefined();
    act(() => createBtn!.click());
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('tracks undo in order across two actions and supports redo while project matches', async () => {
    const onApply = vi.fn();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const p0 = emptyProject();
    const baseProps = makeProps({ project: p0, onApply, onUndo, onRedo });
    renderPanel(baseProps);

    // Action 1: create boards
    submitText('1 MDB feeding 2 SMDBs');
    await findByText('Ready to create 3 boards');
    act(() => buttonWithText('Create 3 boards')!.click());
    const p1: Project = { ...(onApply.mock.calls[0][0] as Project) };
    renderPanel({ ...baseProps, project: p1 });
    await findByText('Created 3 boards');
    expect(buttonWithText('Undo')).toBeDefined();

    // Action 2: add building
    submitText('Building A with ground and roof');
    await findByText('Building A');
    act(() => buttonWithText('Create')!.click());
    const p2: Project = { ...(onApply.mock.calls[1][0] as Project) };
    renderPanel({ ...baseProps, project: p2 });

    // Only Action 2 has Undo; Action 1 explains why Undo is unavailable
    const undoButtons = [...host.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Undo');
    expect(undoButtons).toHaveLength(1);
    expect(host.textContent).toContain('Undo the newer step first');

    // Undo Action 2 -> restores p1; Action 2 shows Undone + Redo, Action 1 becomes undoable again
    act(() => undoButtons[0].click());
    expect(onUndo).toHaveBeenCalledTimes(1);
    renderPanel({ ...baseProps, project: p1 });

    await findByText(/Undone:/);
    expect(buttonWithText('Redo')).toBeDefined();
    expect(buttonWithText('Undo')).toBeDefined();

    // Redo Action 2 -> restores p2
    act(() => buttonWithText('Redo')!.click());
    expect(onRedo).toHaveBeenCalledTimes(1);
    renderPanel({ ...baseProps, project: p2 });

    expect(buttonWithText('Redo')).toBeUndefined();
    expect(buttonWithText('Undo')).toBeDefined();

    // Undo Action 2 again, then change project elsewhere -> Redo disappears
    act(() => buttonWithText('Undo')!.click());
    renderPanel({ ...baseProps, project: p1 });
    expect(buttonWithText('Redo')).toBeDefined();

    renderPanel({ ...baseProps, project: { ...p1 } });
    expect(buttonWithText('Redo')).toBeUndefined();
    expect(buttonWithText('Undo')).toBeUndefined();
  });

  it('handles typed "undo that" to undo the latest action and says "Nothing to undo." otherwise', async () => {
    const onApply = vi.fn();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const p0 = emptyProject();
    const baseProps = makeProps({ project: p0, onApply, onUndo, onRedo });
    renderPanel(baseProps);

    submitText('undo that');
    await findByText('Nothing to undo.');
    expect(onUndo).not.toHaveBeenCalled();

    submitText('1 MDB feeding 2 SMDBs');
    await findByText('Ready to create 3 boards');
    act(() => buttonWithText('Create 3 boards')!.click());
    const p1: Project = { ...(onApply.mock.calls[0][0] as Project) };
    renderPanel({ ...baseProps, project: p1 });
    await findByText('Created 3 boards');

    submitText('undo that');
    expect(onUndo).toHaveBeenCalledTimes(1);
    renderPanel({ ...baseProps, project: p0 });
    await findByText(/Undone:/);
    expect(buttonWithText('Redo')).toBeDefined();

    submitText('undo last');
    expect(onUndo).toHaveBeenCalledTimes(1);
    const turns = [...host.querySelectorAll('.asst-turn')];
    expect(turns[turns.length - 1].textContent).toContain('Nothing to undo.');
  });
});
