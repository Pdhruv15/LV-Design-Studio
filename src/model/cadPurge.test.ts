import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Project, SketchItem } from '../types';
import { withBlockDef, type CadBlockDef } from './cadBlocks';
import { withCurrentLayer, withLayerFile, withNewLayer, withSavedState } from './cadLayerState';
import { withLayerStyle } from './cadLayerStyle';
import { withLevelPlan } from './cadPlans';
import { withSketchItems } from './cadSketch';
import { STANDARD_MLEADER, STANDARD_TEXT, dimStylesOf } from './cadStyles';
import { filterPurgeNames, findUnused, parsePurgeKind, purgeAll, purgeSelected, purgeSummary } from './cadPurge';

const FILE = 'plan-gf.dxf';
const OTHER = 'plan-ff.dxf';

const line = (id: string, layer = 'LV-SKETCH'): SketchItem => ({ id, kind: 'line', layer, pts: [[0, 0], [1, 0]] });
const ins = (id: string, block: string, layer = 'LV-SKETCH'): SketchItem => ({ id, kind: 'insert', layer, pts: [[0, 0]], block });
const def = (name: string, items: SketchItem[] = [line('B1', '0')]): CadBlockDef => ({ name, items });

function base(): Project {
  return structuredClone(sampleProject);
}

describe('cadPurge', () => {
  it('finds and purges unused blocks while keeping inserted and protected blocks', () => {
    let p = base();
    p = withBlockDef(p, FILE, def('USED_BLK'));
    p = withBlockDef(p, FILE, def('UNUSED_BLK'));
    p = withBlockDef(p, FILE, def('EDITING_BLK'));
    p = withSketchItems(p, FILE, [ins('S1', 'USED_BLK')]);

    const u = findUnused(p, FILE, { protectedBlocks: ['EDITING_BLK'] });
    expect(u.blocks).toEqual(['UNUSED_BLK']);

    const r = purgeAll(p, FILE, { protectedBlocks: ['EDITING_BLK'] });
    expect(r.counts.blocks).toBe(1);
    expect(r.removed.blocks).toEqual(['UNUSED_BLK']);
    expect(r.project.cadBlockDefs?.find((t) => t.file === FILE)?.defs.map((d) => d.name)).toEqual(['USED_BLK', 'EDITING_BLK']);
  });

  it('handles nested blocks: keeps child referenced by unused parent unless nested is on', () => {
    let p = base();
    p = withBlockDef(p, FILE, def('CHILD_ONLY_IN_UNUSED'));
    p = withBlockDef(p, FILE, def('PARENT_UNUSED', [ins('B1', 'CHILD_ONLY_IN_UNUSED')]));
    p = withBlockDef(p, FILE, def('CHILD_IN_USED'));
    p = withBlockDef(p, FILE, def('PARENT_USED', [ins('B2', 'CHILD_IN_USED')]));
    p = withSketchItems(p, FILE, [ins('S1', 'PARENT_USED')]);

    // Single pass: only PARENT_UNUSED is directly unreferenced.
    expect(findUnused(p, FILE, { nested: false }).blocks).toEqual(['PARENT_UNUSED']);

    // Nested pass: both PARENT_UNUSED and CHILD_ONLY_IN_UNUSED become purgeable; used chain stays.
    expect(findUnused(p, FILE, { nested: true }).blocks).toEqual(['PARENT_UNUSED', 'CHILD_ONLY_IN_UNUSED']);

    const r = purgeAll(p, FILE, { nested: true });
    expect(r.counts.blocks).toBe(2);
    expect(r.project.cadBlockDefs?.find((t) => t.file === FILE)?.defs.map((d) => d.name)).toEqual(['CHILD_IN_USED', 'PARENT_USED']);
  });

  it('nested purge also cleans layers and dim styles used only inside purged blocks', () => {
    let p = base();
    const dimInUnused: SketchItem = { id: 'D1', kind: 'dim', layer: 'TEMP-BLOCK-LAYER', pts: [[0, 0], [1, 0], [0, 0.5]], dimStyle: 'OLD_DIM' };
    p = withNewLayer(p, FILE, 'TEMP-BLOCK-LAYER');
    p = withBlockDef(p, FILE, def('UNUSED_WITH_DIM', [dimInUnused]));
    const stdDim = dimStylesOf(p).styles[0];
    p = { ...p, cadDimStyles: { current: 'Standard', styles: [{ ...stdDim, name: 'OLD_DIM' }] } };

    // Without nested, TEMP-BLOCK-LAYER and OLD_DIM are still referenced by UNUSED_WITH_DIM.
    const u1 = findUnused(p, FILE, { nested: false });
    expect(u1.blocks).toEqual(['UNUSED_WITH_DIM']);
    expect(u1.layers).toEqual([]);
    expect(u1.dimStyles).toEqual([]);

    // With nested, purging UNUSED_WITH_DIM frees TEMP-BLOCK-LAYER and OLD_DIM in the second pass.
    const u2 = findUnused(p, FILE, { nested: true });
    expect(u2.blocks).toEqual(['UNUSED_WITH_DIM']);
    expect(u2.layers).toEqual(['TEMP-BLOCK-LAYER']);
    expect(u2.dimStyles).toEqual(['OLD_DIM']);

    const r = purgeAll(p, FILE, { nested: true });
    expect(r.counts).toMatchObject({ blocks: 1, layers: 1, dimStyles: 1 });
    expect(r.total).toBe(3);
  });

  it('protects layer 0, current layer, app layers, architect layers, used layers, layer states, dim/ml layers and viewport freezes', () => {
    let p = base();
    p = withLevelPlan(p, FILE, { building: 'B1', level: 'L1' });
    p = withNewLayer(p, FILE, '0');
    p = withNewLayer(p, FILE, 'CURRENT-L');
    p = withCurrentLayer(p, FILE, 'CURRENT-L');
    p = withNewLayer(p, FILE, 'USED-OBJ');
    p = withNewLayer(p, FILE, 'IN-STATE');
    p = withNewLayer(p, FILE, 'IN-DIMLAYER');
    p = withNewLayer(p, FILE, 'IN-MLLAYER');
    p = withNewLayer(p, FILE, 'IN-VP-FREEZE');
    p = withNewLayer(p, FILE, 'E-TRAY');
    p = withNewLayer(p, FILE, 'E-CABLE');
    p = withNewLayer(p, FILE, 'LV-SKETCH');
    p = withNewLayer(p, FILE, 'UNUSED-1');
    p = withLayerStyle(p, FILE, 'ARCH-WALL', { color: '#999999' });
    p = withLayerStyle(p, FILE, 'UNUSED-STYLED', { color: '#ff0000' });
    p = withSketchItems(p, FILE, [line('S1', 'USED-OBJ')]);
    p = withSavedState(p, FILE, 'Saved', [{ name: 'IN-STATE', group: 'drawn', on: true }]);
    p = withLayerFile(p, FILE, { dimLayer: 'IN-DIMLAYER', mlLayer: 'IN-MLLAYER' });
    p = {
      ...p,
      drawingSet: {
        prefix: 'E-',
        sheets: [{
          id: 'SH1', number: 'E-101', title: 'GF', kind: 'plan', boards: [], size: 'A1', buildingId: 'B1', levelId: 'L1',
          viewports: [{ id: 'V1', box: [0, 0, 100, 100], at: [0, 0], scale: 100, frozen: ['IN-VP-FREEZE'] }]
        }]
      }
    };

    const u = findUnused(p, FILE, { archLayers: ['ARCH-WALL'] });
    expect(u.layers).toEqual(['UNUSED-1', 'UNUSED-STYLED']);

    const r = purgeAll(p, FILE, { archLayers: ['ARCH-WALL'] });
    expect(r.removed.layers).toEqual(['UNUSED-1', 'UNUSED-STYLED']);
    expect(r.project.cadLayerFile?.[FILE]?.layers).not.toContain('UNUSED-1');
    expect(r.project.cadLayerStyle?.[FILE]?.['UNUSED-STYLED']).toBeUndefined();
    expect(r.project.cadLayerStyle?.[FILE]?.['ARCH-WALL']).toBeDefined();
  });

  it('protects Standard, current styles, and styles in use on other drawings', () => {
    let p = base();
    const stdDim = dimStylesOf(p).styles[0];
    p = {
      ...p,
      cadTextStyles: { current: 'CUR_TXT', styles: [{ ...STANDARD_TEXT, name: 'CUR_TXT' }, { ...STANDARD_TEXT, name: 'OLD_TXT' }] },
      cadDimStyles: { current: 'CUR_DIM', styles: [{ ...stdDim, name: 'CUR_DIM' }, { ...stdDim, name: 'USED_OTHER_DIM' }, { ...stdDim, name: 'OLD_DIM' }] },
      cadMleaderStyles: { current: 'CUR_ML', styles: [{ ...STANDARD_MLEADER, name: 'CUR_ML' }, { ...STANDARD_MLEADER, name: 'USED_ML' }, { ...STANDARD_MLEADER, name: 'OLD_ML' }] }
    };
    const dimOnOther: SketchItem = { id: 'D1', kind: 'dim', layer: 'LV-ANNO', pts: [[0, 0], [2, 0], [0, 1]], dimStyle: 'USED_OTHER_DIM' };
    const mlOnHere: SketchItem = { id: 'M1', kind: 'mleader', layer: 'LV-ANNO', pts: [[1, 1], [0, 0]], ml: { style: 'USED_ML', arrow: 'filled', size: 0.3, land: 0.25, gap: 0.1 } };
    p = withSketchItems(p, OTHER, [dimOnOther]);
    p = withSketchItems(p, FILE, [mlOnHere]);

    const u = findUnused(p, FILE);
    expect(u.textStyles).toEqual(['OLD_TXT']);
    expect(u.dimStyles).toEqual(['OLD_DIM']);
    expect(u.mleaderStyles).toEqual(['OLD_ML']);

    const r = purgeAll(p, FILE);
    expect(r.counts).toMatchObject({ textStyles: 1, dimStyles: 1, mleaderStyles: 1 });
    expect(r.project.cadTextStyles?.styles.map((s) => s.name)).toEqual(['CUR_TXT']);
    expect(r.project.cadDimStyles?.styles.map((s) => s.name)).toEqual(['CUR_DIM', 'USED_OTHER_DIM']);
    expect(r.project.cadMleaderStyles?.styles.map((s) => s.name)).toEqual(['CUR_ML', 'USED_ML']);
  });

  it('purgeSelected only removes checked items and ignores protected names', () => {
    let p = base();
    p = withBlockDef(p, FILE, def('A'));
    p = withBlockDef(p, FILE, def('B'));
    p = withNewLayer(p, FILE, 'L1');
    p = withNewLayer(p, FILE, 'L2');

    const r = purgeSelected(p, FILE, { blocks: ['A'], layers: ['L1', 'LV-SKETCH'] });
    expect(r.removed.blocks).toEqual(['A']);
    expect(r.removed.layers).toEqual(['L1']);
    expect(purgeSummary(r.counts)).toBe('1 block, 1 layer removed');
  });

  it('formats summary, wildcard filter, and -PURGE category parser', () => {
    expect(purgeSummary({ blocks: 3, layers: 2, textStyles: 0, dimStyles: 0, mleaderStyles: 0, linetypes: 0 })).toBe('3 blocks, 2 layers removed');
    expect(purgeSummary({ blocks: 0, layers: 0, textStyles: 0, dimStyles: 0, mleaderStyles: 0, linetypes: 0 })).toBe('Nothing to purge.');
    expect(filterPurgeNames(['TMP_1', 'TMP_2', 'KEEP'], 'TMP*')).toEqual(['TMP_1', 'TMP_2']);
    expect(filterPurgeNames(['A', 'B'], '')).toEqual(['A', 'B']);
    expect(parsePurgeKind('')).toBe('all');
    expect(parsePurgeKind('B')).toBe('blocks');
    expect(parsePurgeKind('LA')).toBe('layers');
    expect(parsePurgeKind('ST')).toBe('textStyles');
    expect(parsePurgeKind('D')).toBe('dimStyles');
    expect(parsePurgeKind('ML')).toBe('mleaderStyles');
    expect(parsePurgeKind('LT')).toBe('linetypes');
    expect(parsePurgeKind('nope')).toBeUndefined();
  });

  it('purges unused loaded linetypes (including nested via unused blocks/layers) while protecting used ones and built-ins', () => {
    let p: Project = {
      ...base(),
      cadLinetypes: [
        { name: 'USED_OBJ', pattern: [8, -2] },
        { name: 'USED_LAYER', pattern: [5, -2] },
        { name: 'USED_NEW_PROP', pattern: [4, -1] },
        { name: 'ONLY_IN_UNUSED_BLK', pattern: [6, -3] },
        { name: 'UNUSED_LT', pattern: [10, -4] }
      ],
      cadLayerFile: { [FILE]: { props: { lt: 'USED_NEW_PROP' } } }
    };
    p = withSketchItems(p, FILE, [{ ...line('S1'), lt: 'USED_OBJ' }]);
    p = withLayerStyle(p, FILE, 'LV-SKETCH', { lt: 'USED_LAYER' });
    p = withBlockDef(p, FILE, { name: 'UNUSED_BLK', items: [{ id: 'b1', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [5, 0]], lt: 'ONLY_IN_UNUSED_BLK' }] });

    expect(findUnused(p, FILE, { nested: false }).linetypes).toEqual(['UNUSED_LT']);
    expect(findUnused(p, FILE, { nested: true }).linetypes).toEqual(['UNUSED_LT', 'ONLY_IN_UNUSED_BLK']);

    const r = purgeAll(p, FILE, { nested: true });
    expect(r.counts.linetypes).toBe(2);
    expect(r.project.cadLinetypes?.map((l) => l.name)).toEqual(['USED_OBJ', 'USED_LAYER', 'USED_NEW_PROP']);

    // Purging all loaded linetypes removes cadLinetypes cleanly.
    const onlyUnused: Project = { ...base(), cadLinetypes: [{ name: 'DROP_ME', pattern: [5, -2] }] };
    const r2 = purgeSelected(onlyUnused, FILE, { linetypes: ['DROP_ME'] });
    expect(r2.counts.linetypes).toBe(1);
    expect(r2.project.cadLinetypes).toBeUndefined();
  });
});
