import { describe, expect, it } from 'vitest';
import { angUndoState, isCommandUndo, pushItemsUndo, pushLineUndo, stepCommandUndo, type CommandUndoState } from './cadCommandUndo';

const base = (overrides: Partial<CommandUndoState>): CommandUndoState => ({
  tool: 'line',
  points: [],
  steps: [],
  startPrompt: 'LINE  Specify first point:',
  ...overrides
});

describe('cadCommandUndo', () => {
  it('recognises U and UNDO only', () => {
    expect(isCommandUndo('U')).toBe(true);
    expect(isCommandUndo('UNDO')).toBe(true);
    expect(isCommandUndo('')).toBe(false);
    expect(isCommandUndo('C')).toBe(false);
    expect(isCommandUndo('UNDER')).toBe(false);
    expect(isCommandUndo('u')).toBe(false);
  });

  it('LINE steps back drawn segments restoring previous endpoints, then first point, then stops', () => {
    let steps = pushLineUndo([], 's1', [0, 0]);
    steps = pushLineUndo(steps, 's2', [1000, 0]);

    const r1 = stepCommandUndo(base({ tool: 'line', points: [[1000, 1000]], steps }));
    expect(r1.undone).toBe(true);
    expect(r1.patch.removeIds).toEqual(['s2']);
    expect(r1.patch.points).toEqual([[1000, 0]]);
    expect(r1.patch.steps).toEqual([{ kind: 'line', id: 's1', from: [0, 0] }]);

    const r2 = stepCommandUndo(base({ tool: 'line', points: r1.patch.points!, steps: r1.patch.steps! }));
    expect(r2.undone).toBe(true);
    expect(r2.patch.removeIds).toEqual(['s1']);
    expect(r2.patch.points).toEqual([[0, 0]]);
    expect(r2.patch.steps).toEqual([]);

    const r3 = stepCommandUndo(base({ tool: 'line', points: r2.patch.points!, steps: r2.patch.steps! }));
    expect(r3.undone).toBe(true);
    expect(r3.patch.removeIds).toBeUndefined();
    expect(r3.patch.points).toEqual([]);

    const r4 = stepCommandUndo(base({ tool: 'line', points: [], steps: [] }));
    expect(r4.undone).toBe(false);
    expect(r4.message).toBe('LINE  Nothing to undo in this command.');
  });

  it('XLINE and RAY undo drawn infinite lines while keeping the base point, then undo the base point', () => {
    const steps = pushItemsUndo(pushItemsUndo([], ['x1']), ['x2']);
    const r1 = stepCommandUndo(base({ tool: 'ray', points: [[10, 20]], steps, startPrompt: 'RAY  Specify start point:' }));
    expect(r1.undone).toBe(true);
    expect(r1.patch.removeIds).toEqual(['x2']);
    expect(r1.patch.points).toBeUndefined();

    const r2 = stepCommandUndo(base({ tool: 'ray', points: [[10, 20]], steps: [], startPrompt: 'RAY  Specify start point:' }));
    expect(r2.undone).toBe(true);
    expect(r2.patch.points).toEqual([]);

    const r3 = stepCommandUndo(base({ tool: 'ray', points: [], steps: [], startPrompt: 'RAY  Specify start point:' }));
    expect(r3.undone).toBe(false);
    expect(r3.message).toBe('RAY  Nothing to undo in this command.');
  });

  it('PLINE steps back one vertex at a time without ending the command', () => {
    const r1 = stepCommandUndo(base({ tool: 'pline', points: [[0, 0], [10, 0], [10, 10]], startPrompt: 'PLINE  Specify start point:' }));
    expect(r1.undone).toBe(true);
    expect(r1.patch.points).toEqual([[0, 0], [10, 0]]);
    expect(r1.message).toContain('[Close]');

    const r2 = stepCommandUndo(base({ tool: 'pline', points: [[0, 0]], startPrompt: 'PLINE  Specify start point:' }));
    expect(r2.undone).toBe(true);
    expect(r2.patch.points).toEqual([]);
    expect(r2.message).toContain('Specify start point:');

    const r3 = stepCommandUndo(base({ tool: 'pline', points: [], startPrompt: 'PLINE  Specify start point:' }));
    expect(r3.undone).toBe(false);
    expect(r3.message).toBe('PLINE  Nothing to undo in this command.');
  });

  it('AREA and TRACE step back corners and AREA objectMode', () => {
    const rObj = stepCommandUndo(base({ tool: 'area', objectMode: true, startPrompt: 'AREA  Specify first corner point or [Object]:' }));
    expect(rObj.undone).toBe(true);
    expect(rObj.patch.objectMode).toBe(false);

    const r1 = stepCommandUndo(base({ tool: 'trace', points: [[0, 0], [5, 0], [5, 5]], startPrompt: 'TRACE  Specify first corner of the room:' }));
    expect(r1.undone).toBe(true);
    expect(r1.patch.points).toEqual([[0, 0], [5, 0]]);

    const rEmpty = stepCommandUndo(base({ tool: 'trace', points: [], startPrompt: 'TRACE  Specify first corner of the room:' }));
    expect(rEmpty.undone).toBe(false);
    expect(rEmpty.message).toBe('TRACE  Nothing to undo in this command.');
  });

  it('polygonal and rectangular REVCLOUD and MASK step back points cleanly', () => {
    const rp1 = stepCommandUndo(base({ tool: 'revcloud', cloudPoly: true, points: [[0, 0], [10, 0], [10, 10], [0, 10]], startPrompt: 'REVCLOUD  Specify first corner:' }));
    expect(rp1.undone).toBe(true);
    expect(rp1.patch.points).toEqual([[0, 0], [10, 0], [10, 10]]);
    expect(rp1.message).toContain('Enter or C to close');

    const rp2 = stepCommandUndo(base({ tool: 'revcloud', cloudPoly: true, points: [[0, 0]], startPrompt: 'REVCLOUD  Specify first corner:' }));
    expect(rp2.undone).toBe(true);
    expect(rp2.patch.points).toEqual([]);
    expect(rp2.message).toBe('REVCLOUD  First point undone. Specify first point:');

    const rArc = stepCommandUndo(base({ tool: 'revcloud', cloudAskStep: 'arc', startPrompt: 'REVCLOUD  Specify first corner:' }));
    expect(rArc.undone).toBe(true);
    expect(rArc.patch.clearCloudAsk).toBe(true);

    const mp = stepCommandUndo(base({ tool: 'wipeout', cloudPoly: true, points: [[0, 0], [10, 0], [10, 10]], startPrompt: 'MASK  Specify first corner or [Polygonal] <Rectangular>:' }));
    expect(mp.undone).toBe(true);
    expect(mp.patch.points).toEqual([[0, 0], [10, 0]]);
    expect(mp.message).toBe('MASK  Last point undone. Specify next point:');

    const mr = stepCommandUndo(base({ tool: 'wipeout', cloudPoly: false, points: [[0, 0]], startPrompt: 'MASK  Specify first corner or [Polygonal] <Rectangular>:' }));
    expect(mr.undone).toBe(true);
    expect(mr.patch.points).toEqual([]);
  });

  it('DIST steps back first point and stays running when nothing is picked', () => {
    const r1 = stepCommandUndo(base({ tool: 'dist', points: [[100, 200]], startPrompt: 'DI  Specify first point:' }));
    expect(r1.undone).toBe(true);
    expect(r1.patch.points).toEqual([]);
    expect(r1.message).toBe('DI  First point undone. Specify first point:');

    const r2 = stepCommandUndo(base({ tool: 'dist', points: [], startPrompt: 'DI  Specify first point:' }));
    expect(r2.undone).toBe(false);
    expect(r2.message).toBe('DI  Nothing to undo in this command.');
  });

  it('DIMCONTINUE and DIMBASELINE undo only dimensions added in the running command', () => {
    const steps = pushItemsUndo(pushItemsUndo([], ['d1']), ['d2']);
    const r1 = stepCommandUndo(base({ tool: 'dimcont', steps, startPrompt: 'DIMCONTINUE  Specify second extension line origin (from the last dimension):' }));
    expect(r1.undone).toBe(true);
    expect(r1.patch.removeIds).toEqual(['d2']);
    expect(r1.patch.steps).toEqual([{ kind: 'items', ids: ['d1'] }]);

    const rEmpty = stepCommandUndo(base({ tool: 'dimbase', steps: [], startPrompt: 'DIMBASELINE  Specify second extension line origin (from the last dimension):' }));
    expect(rEmpty.undone).toBe(false);
    expect(rEmpty.patch.removeIds).toBeUndefined();
    expect(rEmpty.message).toBe('DIMBASELINE  Nothing to undo in this command.');
  });

  it('steps back multi-step dimension, geometry, modify and measure commands', () => {
    const dim2 = stepCommandUndo(base({ tool: 'dimlin', points: [[0, 0], [10, 0]], startPrompt: 'DIMLINEAR  Specify first extension line origin:' }));
    expect(dim2.undone).toBe(true);
    expect(dim2.patch.points).toEqual([[0, 0]]);

    expect(angUndoState({ vertex: true, v: [0, 0], p1: [1, 0], p2: [0, 1] })).toBe('vp1p2');
    const ang = stepCommandUndo(base({ tool: 'dimang', angState: 'vp1p2', startPrompt: 'DIMANGULAR  Select arc, circle, line or <specify vertex>:' }));
    expect(ang.undone).toBe(true);
    expect(ang.patch.angBack).toBe('p2');

    const jog = stepCommandUndo(base({ tool: 'dimjog', jogPick: true, jogHasOverride: true, startPrompt: 'DIMJOGGED  Select arc or circle:' }));
    expect(jog.undone).toBe(true);
    expect(jog.patch.jogBack).toBe('override');

    const donutOut = stepCommandUndo(base({ tool: 'donut', donutStep: 'outside', donutInside: 50, donutOutside: 150, startPrompt: 'DONUT  Specify inside diameter of donut <0>:' }));
    expect(donutOut.undone).toBe(true);
    expect(donutOut.patch.donutStep).toBe('inside');

    const rotRef = stepCommandUndo(base({ tool: 'rotate', points: [[0, 0]], rotOpt: { copy: false, ref: { step: 'p2', p1: [1, 0] } }, startPrompt: 'ROTATE  Select object, then specify base point:' }));
    expect(rotRef.undone).toBe(true);
    expect(rotRef.patch.rotOpt).toEqual({ copy: false, ref: { step: 'ang' } });

    const mg = stepCommandUndo(base({ tool: 'measuregeom', mgState: 'angleSecond', startPrompt: 'MEASUREGEOM  [Distance/Radius/Angle/Area]:' }));
    expect(mg.undone).toBe(true);
    expect(mg.patch.mgBack).toBe('first');

    const trimIdle = stepCommandUndo(base({ tool: 'trim', startPrompt: 'TRIM  Select the part to cut away (Shift-click extends):' }));
    expect(trimIdle.undone).toBe(false);
    expect(trimIdle.message).toBe('TRIM  Nothing to undo in this command.');
  });
});
