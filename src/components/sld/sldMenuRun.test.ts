import { describe, expect, it, vi } from 'vitest';
import { evaluateProject } from '../../calc/electrical';
import { sampleProject } from '../../data/sampleProject';
import { SLD_MENU_ACTIONS, SLD_VIEW_ACTIONS, type SldTarget } from '../../model/sldMenu';
import { withUids } from '../../model/stableIds';
import type { Project } from '../../types';
import { runSldMenu, type SldMenuCtx } from './sldMenuRun';

const project: Project = withUids(structuredClone(sampleProject));
/** A page that records every call it is asked to make. */
function mock(more: Partial<SldMenuCtx> = {}) {
  const calls: [string, ...unknown[]][] = [];
  const ctx = new Proxy({ project, calcProject: project, copiedBoard: 'SMDB-GF', ...more } as SldMenuCtx, {
    get: (o, k: string) => (k in o ? (o as unknown as Record<string, unknown>)[k] : (...a: unknown[]) => { calls.push([k, ...a]); })
  });
  return { ctx, calls };
}
const board: SldTarget = { kind: 'board', id: 'SMDB-FF' }, load: SldTarget = { kind: 'feeder', id: 'FF-LAB' };
const run = (t: SldTarget, action: string, value?: string, more: Partial<SldMenuCtx> = {}) => { const m = mock(more); runSldMenu(m.ctx, t, action, value); return m.calls; };

describe('the SLD menu runner', () => {
  const target = (action: string): [SldTarget, string | undefined] => {
    switch (action) {
      case 'edit': case 'addupstream': case 'schedule': case 'diagram': case 'copy': case 'paste': case 'duplicate': case 'repeat': case 'lengthchecked': case 'delete': case 'plan': case 'zoom': case 'properties': return [board, undefined];
      case 'add': return [board, 'load'];
      case 'faultadd': return [board, undefined];
      case 'faultmv': return [{ kind: 'rmu', name: 'RMU-1' }, undefined];
      case 'faultremove': return [board, 'F1'];
      case 'faultat': return [load, 'F1:0.5'];
      case 'together': return [{ kind: 'several', items: [load, { kind: 'feeder', id: 'FF-IT' }] }, undefined];
      case 'order': return [load, 'left'];
      case 'rename': return [board, 'SMDB-FF-X'];
      case 'cabletype': return [board, 'auto'];
      case 'change': return [load, 'essential'];
      case 'quickfix': return [load, '0'];
      case 'addsupply': return [{ kind: 'supply', boardId: 'MDB-1' }, 'generator'];
      case 'scenario': return [{ kind: 'canvas' }, 'generator'];
      case 'values': return [{ kind: 'canvas' }, 'fault'];
      case 'colour': return [{ kind: 'canvas' }, 'vd'];
      case 'tieop': return [{ kind: 'tie', id: 'BC-1' }, 'closed'];
      case 'tierating': return [{ kind: 'tie', id: 'BC-1' }, '1600'];
      case 'tieremove': return [{ kind: 'tie', id: 'BC-1' }, undefined];
      case 'part': return [{ kind: 'substation', name: 'SS-1' }, 'ss:SS-1'];
      case 'txsubstation': return [{ kind: 'supply', boardId: 'MDB-1' }, 'SS-1'];
      case 'txrmu': return [{ kind: 'supply', boardId: 'MDB-1' }, '+'];
      case 'rmuconfig': return [{ kind: 'rmu', name: 'RMU-1' }, 'RRTT'];
      case 'rmunop': return [{ kind: 'rmu', name: 'RMU-1' }, 'R2'];
      case 'rmuloop': return [{ kind: 'rmu', name: 'RMU-1' }, ''];
      case 'inltxremove': return [{ kind: 'inlinetx', feederId: 'FF-LAB' }, undefined];
      case 'addtx': case 'rmuremove': return [{ kind: 'rmu', name: 'RMU-1' }, undefined];
      case 'mvadd': return [{ kind: 'grid' }, 'generator'];
      case 'mvcoupler': case 'mvgridoff': return [{ kind: 'mvswb', gridId: 'GRID-1' }, undefined];
      case 'mvsets': return [{ kind: 'mvsource', id: 'MVS-1' }, '4'];
      case 'mvnplus1': case 'mvoff': case 'mvremove': return [{ kind: 'mvsource', id: 'MVS-1' }, undefined];
      default: return [{ kind: 'canvas' }, undefined];
    }
  };
  it.each(SLD_MENU_ACTIONS.filter((a) => !SLD_VIEW_ACTIONS.includes(a)))('%s reaches the page', (action) => {
    const [t, v] = target(action);
    // A failing circuit, so Quick fix has something to run; an MV source, so mv* source actions have one to act on.
    const failing: Project = {
      ...project,
      gridSources: [{ id: 'GRID-1', name: 'Source 1', kv: 11, faultMva: 250 }],
      mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 }],
      feeders: project.feeders.map((f) => (f.id === 'FF-LAB' ? { ...f, cableCsaMm2: 4 } : f))
    };
    const calls = run(t, action, v, { project: failing, calcProject: failing });
    expect(calls.length, action).toBeGreaterThan(0);
  });
  it('Add transformer and main board goes to the page with the RMU; Add ▸ RMU adds a record in one step', () => {
    expect(run({ kind: 'rmu', name: 'RMU-1' }, 'addtx')).toEqual([['addTxOnRmu', 'RMU-1']]);
    expect(run({ kind: 'canvas' }, 'addtx')).toEqual([]);
    const calls = run({ kind: 'canvas' }, 'addsupply', 'rmu');
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('apply');
    const r = calls[0][1] as { project: Project; message: string };
    expect(r.project.rmus!.some((x) => x.config === 'RRT' && !project.rmus?.some((y) => y.name === x.name))).toBe(true);
    expect(r.message).toContain('no transformer yet');
    // Not from a transformer's Add list.
    expect(run({ kind: 'supply', boardId: 'MDB-1' }, 'addsupply', 'rmu')).toEqual([]);
  });
  it('Remove RMU-x removes a record that feeds nothing in one undo step, and says no to one a board names', () => {
    const spare: Project = { ...project, rmus: [...(project.rmus ?? []), { name: 'RMU-77', config: 'RRT' }] };
    const calls = run({ kind: 'rmu', name: 'RMU-77' }, 'rmuremove', undefined, { project: spare, calcProject: spare });
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('apply');
    const r = calls[0][1] as { project: Project; message: string };
    expect(r.project.rmus?.some((x) => x.name === 'RMU-77')).toBeFalsy();
    expect(r.message).toBe('Removed RMU-77 (undo with ⌘Z)');
    const named: Project = { ...spare, boards: spare.boards.map((b, i) => (i === 0 ? { ...b, rmu: 'RMU-77' } : b)) };
    expect(run({ kind: 'rmu', name: 'RMU-77' }, 'rmuremove', undefined, { project: named, calcProject: named }).map((c) => c[0])).toEqual(['status']);
    expect(run({ kind: 'canvas' }, 'rmuremove')).toEqual([]);
  });
  it('leaves the view actions to the drawing, and an unknown action alone', () => {
    // Connect to… opens the drawing's list; only the chosen board (its value) reaches the page.
    for (const a of SLD_VIEW_ACTIONS) expect(run(board, a, a === 'connectto' ? undefined : 'x')).toEqual([]);
    expect(run(board, 'nonsense', 'x')).toEqual([]);
    expect(SLD_VIEW_ACTIONS.every((a) => SLD_MENU_ACTIONS.includes(a))).toBe(true);
  });
  it('Add upstream board… and Connect to… reach the page with the board and the chosen parent', () => {
    expect(run(board, 'addupstream')).toEqual([['addUpstream', 'SMDB-FF']]);
    expect(run(board, 'connectto', 'MDB-1')).toEqual([['connectTo', 'SMDB-FF', 'MDB-1']]);
    expect(run(load, 'addupstream')).toEqual([]);
  });
  it('Edit selects a board first, a load goes to its form, a transformer to its board', () => {
    expect(run(board, 'edit')).toEqual([['selectBoard', 'SMDB-FF'], ['editBoard', 'SMDB-FF']]);
    expect(run(load, 'edit')).toEqual([['editFeeder', 'FF-LAB']]);
    expect(run({ kind: 'supply', boardId: 'MDB-1' }, 'edit')).toEqual([['selectBoard', 'MDB-1'], ['editBoard', 'MDB-1']]);
  });
  it('Add uses the ribbon presets', () => {
    expect(run(board, 'add', 'motor')).toEqual([['addLoad', 'SMDB-FF', { loadType: 'motor', powerFactor: 0.86, demandFactor: 1 }]]);
    expect(run(board, 'add', 'pv')[0][2]).toMatchObject({ loadType: 'pv', generation: true });
    expect(run(board, 'add', 'board')).toEqual([['addBoard', 'SMDB-FF']]);
  });
  it('Paste opens the board dialog, or pastes the copied load at once', () => {
    expect(run(board, 'paste')).toEqual([['pasteBoard', 'SMDB-FF']]);
    const calls = run(board, 'paste', undefined, { copiedBoard: undefined, copiedLoads: ['GF-HVAC'] });
    expect(calls[0][0]).toBe('apply');
    expect((calls[0][1] as { message: string }).message).toContain('copy of GF-HVAC');
    expect(run(load, 'paste')).toEqual([]);
  });
  it('Order moves through the drag path, or says it is already there', () => {
    const calls = run({ kind: 'feeder', id: 'FF-IT' }, 'order', 'left');
    expect(calls).toEqual([['moveItem', { kind: 'feeder', id: 'FF-IT' }, { type: 'feeder', feederId: 'FF-OFF' }]]);
    expect(run({ kind: 'feeder', id: 'FF-OFF' }, 'order', 'left')).toEqual([['status', 'FF-OFF is already first on its busbar']]);
  });
  it('Rename checks the name first', () => {
    expect(run(board, 'rename', 'SMDB-GF')[0][0]).toBe('status');
    expect(run(board, 'rename', ' ')).toEqual([]);
    expect(run(board, 'rename', 'SMDB-FF')).toEqual([]);
    const ok = run(board, 'rename', 'SMDB-L1');
    expect(ok[0][0]).toBe('apply');
    const r = ok[0][1] as { project: Project; select: unknown; message: string };
    expect(r.project.boards.some((b) => b.id === 'SMDB-L1')).toBe(true);
    expect(r.project.feeders.find((f) => f.id === 'INC-FF')?.feedsBoardId).toBe('SMDB-L1');
    expect(r.select).toEqual({ type: 'board', id: 'SMDB-L1' });
    expect(r.message).toBe('Renamed SMDB-FF to SMDB-L1 (undo with ⌘Z)');
  });
  it('Change splits the field from its value, and asks undo to be mentioned', () => {
    const calls = run(load, 'change', 'rcdMa|30');
    const r = calls[0][1] as { project: Project; message: string };
    expect(r.project.feeders.find((f) => f.id === 'FF-LAB')?.rcdMa).toBe(30);
    expect(r.message).toBe('FF-LAB: earth leakage 30 mA (undo with ⌘Z)');
    const cleared = run(load, 'change', 'rcdMa|')[0][1] as { project: Project };
    expect(cleared.project.feeders.find((f) => f.id === 'FF-LAB')?.rcdMa).toBeUndefined();
  });
  it('Quick fix applies the chosen fix of the calculated project', () => {
    const failing: Project = { ...project, feeders: project.feeders.map((f) => (f.id === 'FF-LAB' ? { ...f, cableCsaMm2: 4 } : f)) };
    expect(evaluateProject(failing).find((r) => r.feeder.id === 'FF-LAB')?.status).not.toBe('ok');
    const calls = run(load, 'quickfix', '0', { project: failing, calcProject: failing });
    expect(calls[0].slice(0, 2)).toEqual(['fixFeeder', 'FF-LAB']);
    expect(run(load, 'quickfix', '9', { project: failing, calcProject: failing })).toEqual([]);
  });
  it('Show on plan and Zoom name what was clicked', () => {
    expect(run(load, 'plan')).toEqual([['showOnPlan', { feeder: 'FF-LAB' }]]);
    expect(run(board, 'plan')).toEqual([['showOnPlan', { board: 'SMDB-FF' }]]);
    expect(run({ kind: 'supply', boardId: 'MDB-1' }, 'zoom')).toEqual([['zoomTo', 'board', 'MDB-1']]);
    expect(run(load, 'properties')).toEqual([['properties', 'feeder', 'FF-LAB']]);
  });
  it('the transformer and the empty drawing drop their items', () => {
    expect(run({ kind: 'supply', boardId: 'MDB-1' }, 'addsupply', 'generator-acb')).toEqual([['dropItem', { kind: 'generator', changeover: 'ACB' }, { type: 'bus', boardId: 'MDB-1' }]]);
    expect(run({ kind: 'canvas' }, 'addsupply', 'mc')).toEqual([['dropItem', { kind: 'board', board: 'MC' }, { type: 'canvas' }]]);
  });
  it('a bus coupler row sets the operation or the rating', () => {
    expect(run({ kind: 'tie', id: 'BC-1' }, 'tieop', 'open')).toEqual([['setTie', 'BC-1', { closed: false }]]);
    expect(run({ kind: 'tie', id: 'BC-1' }, 'tierating', '1600')).toEqual([['setTie', 'BC-1', { ratingA: 1600 }]]);
  });
  it('the arrangement rows: one undo step naming undo, only a message when nothing changes; New substation… asks first', async () => {
    const sup: SldTarget = { kind: 'supply', boardId: 'MDB-1' };
    const result = (calls: [string, ...unknown[]][]) => calls[0][1] as { project: Project; message: string };
    const ss = run(sup, 'txsubstation', 'SS-4');
    expect(ss[0][0]).toBe('apply');
    expect(result(ss).project.boards.find((b) => b.id === 'MDB-1')?.substation).toBe('SS-4');
    expect(result(ss).message).toBe('TX-1 is now in SS-4 (undo with ⌘Z)');
    expect(run(sup, 'txsubstation', '')).toEqual([['status', 'TX-1 is in no substation']]);
    const rmu = result(run(sup, 'txrmu', '+'));
    expect(rmu.message).toBe('TX-1 now on a new RMU, RMU-1 (RRT) (undo with ⌘Z)');
    expect(rmu.project.rmus).toEqual([{ name: 'RMU-1', config: 'RRT' }]);
    expect(rmu.project.boards.find((b) => b.id === 'MDB-1')?.rmu).toBe('RMU-1');
    const cfg = result(run({ kind: 'rmu', name: 'RMU-1' }, 'rmuconfig', 'RRTT'));
    expect([cfg.project.rmus, cfg.message]).toEqual([[{ name: 'RMU-1', config: 'RRTT' }], 'RMU-1 is now RRTT (undo with ⌘Z)']);
    const nop = result(run({ kind: 'rmu', name: 'RMU-1' }, 'rmunop', 'R2'));
    expect([nop.project.rmus, nop.message]).toEqual([[{ name: 'RMU-1', normallyOpen: 'R2' }], 'RMU-1: R2 normally open (undo with ⌘Z)']);
    // New substation…: asks with the next free name offered; a cancel changes nothing.
    const asked: string[] = [];
    const m = mock({ askName: (title, initial) => { asked.push(`${title}: ${initial}`); return Promise.resolve('SS-7'); } });
    runSldMenu(m.ctx, sup, 'txsubstation', '+');
    await vi.waitFor(() => expect(m.calls).toHaveLength(1));
    expect(asked).toEqual(['New substation: SS-1']);
    expect(result(m.calls).project.boards.find((b) => b.id === 'MDB-1')?.substation).toBe('SS-7');
    const c = mock({ askName: () => Promise.resolve(null) });
    runSldMenu(c.ctx, sup, 'txsubstation', '+');
    await Promise.resolve();
    expect(c.calls).toEqual([]);
  });
  describe('several picked', () => {
    const two: SldTarget = { kind: 'several', items: [{ kind: 'feeder', id: 'FF-OFF' }, { kind: 'feeder', id: 'FF-IT' }] };
    const mixed: SldTarget = { kind: 'several', items: [{ kind: 'feeder', id: 'FF-OFF' }, { kind: 'board', id: 'SMDB-GF' }] };
    it('Edit together opens the dialog with the load ids only', () => {
      expect(run(two, 'together')).toEqual([['openTogether', ['FF-OFF', 'FF-IT']]]);
      expect(run(mixed, 'together')).toEqual([['openTogether', ['FF-OFF']]]);
    });
    it('Change is one result for all of them, naming undo', () => {
      const calls = run(two, 'change', 'rcdMa|30');
      expect(calls).toHaveLength(1);
      const r = calls[0][1] as { project: Project; message: string };
      expect(['FF-OFF', 'FF-IT'].map((id) => r.project.feeders.find((f) => f.id === id)?.rcdMa)).toEqual([30, 30]);
      expect(r.message).toBe('2 loads: earth leakage 30 mA (undo with ⌘Z)');
    });
    it('Copy takes loads only; Duplicate and Move to board are one result each', () => {
      expect(run(two, 'copy')).toEqual([['copyLoads', ['FF-OFF', 'FF-IT']]]);
      expect(run(mixed, 'copy')).toEqual([]);
      const dup = run(two, 'duplicate');
      expect(dup).toHaveLength(1);
      expect((dup[0][1] as { message: string }).message).toBe('Duplicated 2 loads (undo with ⌘Z)');
      const mv = run(two, 'moveto', 'MCC-1');
      expect(mv).toHaveLength(1);
      expect((mv[0][1] as { project: Project }).project.feeders.filter((f) => f.boardId === 'MCC-1').map((f) => f.id)).toEqual(expect.arrayContaining(['FF-OFF', 'FF-IT']));
      expect(run(two, 'moveto')).toEqual([]);
    });
    it('Delete asks the page once with everything picked', () => {
      expect(run(mixed, 'delete')).toEqual([['deleteMany', (mixed as { items: unknown }).items]]);
    });
    it('Paste puts every copied load in one result', () => {
      const calls = run(board, 'paste', undefined, { copiedBoard: undefined, copiedLoads: ['GF-HVAC', 'GF-LTG'] });
      expect(calls).toHaveLength(1);
      expect((calls[0][1] as { message: string }).message).toBe('Pasted 2 loads at the end of SMDB-FF');
    });
  });

  describe('MV switchboard, source block and grid source actions', () => {
    const baseMv: Project = {
      ...project,
      gridSources: [{ id: 'GRID-1', name: 'Source 1', kv: 11, faultMva: 250 }],
      mvSources: [
        { id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 },
        { id: 'MVS-2', name: 'PV 1', kind: 'pv', section: 'B', kva: 1000 }
      ]
    };
    const result = (calls: [string, ...unknown[]][]) => calls[0][1] as { project: Project; message: string };

    it('adds MV sources from grid head or switchboard (generator sets default to 3 sets N+1 on a sync panel)', () => {
      const fromGrid = run({ kind: 'grid' }, 'mvadd', 'generator');
      expect(fromGrid).toHaveLength(1);
      expect(fromGrid[0][0]).toBe('apply');
      expect(result(fromGrid).project.mvSources).toEqual([
        { id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 }
      ]);
      expect(result(fromGrid).message).toContain('(undo with ⌘Z)');

      const pv = result(run({ kind: 'mvswb', gridId: 'GRID-1' }, 'mvadd', 'pv', { project: baseMv, calcProject: baseMv }));
      expect(pv.project.mvSources!.slice(-1)[0]).toEqual({ id: 'MVS-3', name: 'PV 2', kind: 'pv', kva: 1000 });

      const twoGrids: Project = { ...baseMv, gridSources: [...baseMv.gridSources!, { id: 'GRID-2', name: 'Source 2', kv: 11 }] };
      const onSecond = result(run({ kind: 'grid', gridId: 'GRID-2' }, 'mvadd', 'battery', { project: twoGrids, calcProject: twoGrids }));
      expect(onSecond.project.mvSources!.slice(-1)[0]).toEqual({ id: 'MVS-3', name: 'BESS 1', kind: 'battery', kva: 1000, gridSourceId: 'GRID-2' });
    });

    it('toggles coupler open/closed and grid off/in service in one undo step (creating implicit grid source when absent)', () => {
      const opened = result(run({ kind: 'mvswb', gridId: 'GRID-1' }, 'mvcoupler', undefined, { project: baseMv, calcProject: baseMv }));
      expect(opened.project.gridSources![0].couplerOpen).toBe(true);
      expect(opened.message).toBe('MV switchboard coupler opened (undo with ⌘Z)');
      const closed = result(run({ kind: 'mvswb', gridId: 'GRID-1' }, 'mvcoupler', undefined, { project: opened.project, calcProject: opened.project }));
      expect(closed.project.gridSources![0].couplerOpen).toBeUndefined();

      const gridOff = result(run({ kind: 'mvswb', gridId: 'GRID-1' }, 'mvgridoff', undefined, { project: baseMv, calcProject: baseMv }));
      expect(gridOff.project.gridSources![0].off).toBe(true);
      expect(gridOff.message).toBe('Grid source off (island) (undo with ⌘Z)');
      // Short-circuit results update via the existing calc when toggling grid off
      const ikOn = evaluateProject(baseMv).find((r) => r.feeder.id === 'INC-GF')!.breakerFaultKA;
      const ikIsland = evaluateProject(gridOff.project).find((r) => r.feeder.id === 'INC-GF')!.breakerFaultKA;
      expect(ikIsland).toBeLessThan(ikOn);

      const gridOn = result(run({ kind: 'mvswb', gridId: 'GRID-1' }, 'mvgridoff', undefined, { project: gridOff.project, calcProject: gridOff.project }));
      expect(gridOn.project.gridSources![0].off).toBeUndefined();

      // Implicit grid (no gridSources record yet): creates GRID-1 and sets off in one step
      const implicit: Project = { ...project, gridSources: undefined, mvSources: baseMv.mvSources };
      const impOff = result(run({ kind: 'mvswb' }, 'mvgridoff', undefined, { project: implicit, calcProject: implicit }));
      expect(impOff.project.gridSources).toEqual([{ id: 'GRID-1', name: 'GRID-1', kv: 11, off: true }]);
    });

    it('edits, changes generator sets / N+1, toggles Off, and removes a source block', () => {
      expect(run({ kind: 'mvsource', id: 'MVS-1' }, 'edit', undefined, { project: baseMv, calcProject: baseMv })).toEqual([['hvSupply', 'MVS-1']]);
      expect(run({ kind: 'mvswb', gridId: 'GRID-1' }, 'hv', undefined, { project: baseMv, calcProject: baseMv })).toEqual([['hvSupply']]);

      const five = result(run({ kind: 'mvsource', id: 'MVS-1' }, 'mvsets', '5', { project: baseMv, calcProject: baseMv }));
      expect(five.project.mvSources!.find((s) => s.id === 'MVS-1')?.units).toBe(5);
      expect(five.message).toBe('Genset 1: 5 sets (undo with ⌘Z)');
      // Rejects out-of-range or non-generator
      expect(run({ kind: 'mvsource', id: 'MVS-1' }, 'mvsets', '9', { project: baseMv, calcProject: baseMv })).toEqual([]);
      expect(run({ kind: 'mvsource', id: 'MVS-2' }, 'mvsets', '3', { project: baseMv, calcProject: baseMv })).toEqual([]);

      const noN1 = result(run({ kind: 'mvsource', id: 'MVS-1' }, 'mvnplus1', undefined, { project: baseMv, calcProject: baseMv }));
      expect(noN1.project.mvSources!.find((s) => s.id === 'MVS-1')?.nPlusOne).toBeUndefined();
      expect(run({ kind: 'mvsource', id: 'MVS-2' }, 'mvnplus1', undefined, { project: baseMv, calcProject: baseMv })).toEqual([]);

      const srcOff = result(run({ kind: 'mvsource', id: 'MVS-2' }, 'mvoff', undefined, { project: baseMv, calcProject: baseMv }));
      expect(srcOff.project.mvSources!.find((s) => s.id === 'MVS-2')?.off).toBe(true);
      const srcOn = result(run({ kind: 'mvsource', id: 'MVS-2' }, 'mvoff', undefined, { project: srcOff.project, calcProject: srcOff.project }));
      expect(srcOn.project.mvSources!.find((s) => s.id === 'MVS-2')?.off).toBeUndefined();

      const rem1 = result(run({ kind: 'mvsource', id: 'MVS-2' }, 'mvremove', undefined, { project: baseMv, calcProject: baseMv }));
      expect(rem1.project.mvSources!.map((s) => s.id)).toEqual(['MVS-1']);
      const remAll = result(run({ kind: 'mvsource', id: 'MVS-1' }, 'mvremove', undefined, { project: rem1.project, calcProject: rem1.project }));
      expect(remAll.project.mvSources).toBeUndefined();
    });
  });
});
