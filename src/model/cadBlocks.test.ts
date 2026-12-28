import { describe, expect, it } from 'vitest';
import { attributePlacements, blockable, blockDefOf, blockDefsOf, blockNameError, defineBlock, expandAll, expandInsert, explodeInsert, insertedNames, placed, saveBlockAs, syncBlockAttributes, syncInsertAttributes, withBlockDef, type CadBlockDef } from './cadBlocks';
import { shapesOut } from './cadSketch';
import { sampleProject } from '../data/sampleProject';
import type { Project, SketchItem } from '../types';

/** Block definitions and inserts (BLOCK, S9 of the Design CAD 2D gap plan). */

const rect: SketchItem = { id: 'S1', kind: 'pline', layer: '0', closed: true, pts: [[1000, 1000], [1400, 1000], [1400, 1300], [1000, 1300]] };
const txt: SketchItem = { id: 'S2', kind: 'text', layer: 'LV-ANNO', pts: [[1050, 1100]], text: 'DB', h: 100, color: '#ff0000' };
const circ: SketchItem = { id: 'S3', kind: 'circle', layer: '0', pts: [[1200, 1150]], r: 50 };
const tray: SketchItem = { id: 'S4', kind: 'pline', layer: 'E-TRAY', pts: [[0, 0], [1, 0]], tray: { widthMm: 300 } };
const def = defineBlock('DB-A', [rect, txt, circ, tray], [1000, 1000], { units: 4, description: 'Board symbol' });
const rnd = (p: [number, number]) => p.map((v) => Math.round(v * 1000) / 1000);

describe('BLOCK', () => {
  it('defines a block from the objects relative to its base point, trays and cable routes left out', () => {
    expect(def.name).toBe('DB-A');
    expect(def.items.map((x) => x.id)).toEqual(['S1', 'S2', 'S3']);
    expect(def.items[0].pts).toEqual([[0, 0], [400, 0], [400, 300], [0, 300]]);
    expect(def.items[1].pts).toEqual([[50, 100]]);
    expect(def).toMatchObject({ units: 4, description: 'Board symbol', explodable: true });
    expect(blockable(tray)).toBe(false);
  });

  it('refuses blank names, forbidden characters and the architect\'s block names', () => {
    expect(blockNameError('')).toBe('Type a name for the block.');
    expect(blockNameError('DB/A')).toMatch(/cannot contain/);
    expect(blockNameError('DB A')).toBeUndefined();
    expect(blockNameError('chair', ['CHAIR'])).toMatch(/already has a block "chair" of its own/);
    expect(blockNameError('x'.repeat(256))).toMatch(/255/);
  });

  it('keeps blocks per drawing and redefines by name, case aside', () => {
    const p1 = withBlockDef(sampleProject as Project, 'gf.dwg', def);
    expect(blockDefsOf(p1, 'GF.DWG').map((d) => d.name)).toEqual(['DB-A']);
    const p2 = withBlockDef(p1, 'gf.dwg', { ...def, name: 'db-a', description: 'new' });
    expect(blockDefsOf(p2, 'gf.dwg').map((d) => [d.name, d.description])).toEqual([['db-a', 'new']]);
    expect(blockDefsOf(withBlockDef(p2, 'ff.dwg', { name: 'B2', items: [] }), 'gf.dwg')).toHaveLength(1);
  });

  it('an insert shows the block scaled, turned and moved, layer 0 and unset colours taking the insert\'s', () => {
    const ins: SketchItem = { id: 'S9', kind: 'insert', layer: 'E-POWER', pts: [[5000, 2000]], block: 'DB-A', sc: 2, rot: Math.PI / 2, color: '#00ff00' };
    const shown = expandInsert(ins, [def]);
    expect(shown.map((x) => [x.id, x.kind, x.layer, x.color])).toEqual([['S9:S1', 'pline', 'E-POWER', '#00ff00'], ['S9:S2', 'text', 'LV-ANNO', '#ff0000'], ['S9:S3', 'circle', 'E-POWER', '#00ff00']]);
    // The rectangle's corner (400, 0) scaled to (800, 0), turned to (0, 800), at (5000, 2800).
    expect(shown[0].pts.map(rnd)).toEqual([[5000, 2000], [5000, 2800], [4400, 2800], [4400, 2000]]);
    expect([shown[1].h, shown[1].rot]).toEqual([200, Math.PI / 2]);
    expect(shown[2].r).toBe(100);
    expect(rnd(shown[2].pts[0])).toEqual([4700, 2400]);
    // A block the drawing does not have shows nothing; the others pass through expandAll as they are.
    expect(expandInsert({ ...ins, block: 'NOPE' }, [def])).toEqual([]);
    expect(expandAll([txt, ins], [def]).map((x) => x.id)).toEqual(['S2', 'S9:S1', 'S9:S2', 'S9:S3']);
    expect(expandAll([txt, ins], [])).toEqual([txt, ins]);
    expect(insertedNames([txt, ins, { ...ins, id: 'S10' }])).toEqual(['DB-A']);
  });

  it('a block in a block expands in turn; EXPLODE gives the objects without ids', () => {
    const inner: CadBlockDef = { name: 'DOT', items: [{ id: 'c', kind: 'circle', layer: '0', pts: [[0, 0]], r: 10 }] };
    const outer: CadBlockDef = { name: 'PAIR', items: [{ id: 'i1', kind: 'insert', layer: '0', pts: [[-50, 0]], block: 'DOT' }, { id: 'i2', kind: 'insert', layer: '0', pts: [[50, 0]], block: 'DOT' }] };
    const ins: SketchItem = { id: 'S5', kind: 'insert', layer: 'LV-SKETCH', pts: [[1000, 1000]], block: 'PAIR', sc: 2 };
    const shown = expandInsert(ins, [inner, outer]);
    expect(shown.map((x) => [x.id, x.layer, x.r, ...x.pts[0]])).toEqual([['S5:i1:c', 'LV-SKETCH', 20, 900, 1000], ['S5:i2:c', 'LV-SKETCH', 20, 1100, 1000]]);
    const loop: CadBlockDef = { name: 'LOOP', items: [{ id: 'l', kind: 'insert', layer: '0', pts: [[0, 0]], block: 'LOOP' }] };
    expect(expandInsert({ ...ins, block: 'LOOP' }, [loop])).toEqual([]);
    expect(explodeInsert(ins, [inner, outer]).every((x) => !('id' in x))).toBe(true);
  });
});

describe('an insert\'s own attribute placement (attrAt)', () => {
  const def: CadBlockDef = { name: 'TAG', items: [
    { id: 'c', kind: 'circle', layer: '0', pts: [[0, 0]], r: 10 },
    { id: 'a1', kind: 'attdef', layer: '0', pts: [[20, 0]], tag: 'NAME', prompt: 'Name', text: 'X', h: 5 }
  ] };
  const ins: SketchItem = { id: 'S1', kind: 'insert', layer: 'E', pts: [[100, 100]], block: 'TAG', attrs: { NAME: 'RM-1' }, attrAt: { NAME: { at: [30, 10], h: 8, rot: 0.5, just: 'C' } } };
  const text = (i: SketchItem) => expandInsert(i, [def]).find((x) => x.kind === 'text')!;

  it('shows and writes the attribute where the insert moved it', () => {
    expect(text(ins)).toMatchObject({ text: 'RM-1', pts: [[130, 110]], h: 8, rot: 0.5, just: 'C' });
    const [p] = attributePlacements(ins, [def]);
    expect(p).toMatchObject({ value: 'RM-1', at: { pts: [[130, 110]], h: 8, rot: 0.5, just: 'C' } });
    expect(attributePlacements({ ...ins, attrAt: undefined }, [def])[0].at.pts).toEqual([[120, 100]]);
  });
  it('a hidden override is not drawn but still written', () => {
    const hid = { ...ins, attrAt: { NAME: { at: [30, 10] as [number, number], invisible: true } } };
    expect(expandInsert(hid, [def]).some((x) => x.kind === 'text')).toBe(false);
    expect(attributePlacements(hid, [def])[0].at.att?.invisible).toBe(true);
  });
  it('keeps its place relative to the block when the insert is moved, turned and scaled; explode keeps it too', () => {
    const turned = placed(ins, 2, Math.PI / 2, [10, 20]);
    expect(turned.attrAt).toEqual(ins.attrAt);
    const t = text(turned);
    // the insert lands at (-190, 220); block point (30, 10) x 2, turned 90 degrees, is (-20, 60) from it
    expect(t.pts[0][0]).toBeCloseTo(-210, 6);
    expect(t.pts[0][1]).toBeCloseTo(280, 6);
    expect(t.h).toBe(16);
    const [x] = explodeInsert(turned, [def]).filter((q) => q.kind === 'text');
    expect(x.pts).toEqual(t.pts);
    expect(x.text).toBe('RM-1');
  });
  it('is saved as the insert\'s ATTRIB entity, at the moved place', () => {
    const [out] = shapesOut([ins], 1, [def]);
    expect(out.atts![0]).toMatchObject({ kind: 'attdef', tag: 'NAME', text: 'RM-1', pts: [[130, 110]], h: 8, rot: 0.5, just: 'C' });
  });
});

describe('ATTSYNC (syncInsertAttributes, syncBlockAttributes)', () => {
  const updatedDef: CadBlockDef = {
    name: 'LT',
    items: [
      { id: 'c', kind: 'circle', layer: '0', pts: [[0, 0]], r: 100 },
      { id: 'a1', kind: 'attdef', layer: '0', pts: [[120, 40]], tag: 'CIRCUIT', prompt: 'Circuit', text: 'L1', h: 60, rot: 0.25, just: 'MC' },
      { id: 'a2', kind: 'attdef', layer: '0', pts: [[120, -40]], tag: 'WATTS', prompt: 'Watts', text: '36', h: 45 },
      { id: 'a3', kind: 'attdef', layer: '0', pts: [[0, 140]], tag: 'TYPE', text: 'LED', h: 40, att: { constant: true } }
    ]
  };
  const otherDef: CadBlockDef = {
    name: 'OTHER',
    items: [{ id: 'a1', kind: 'attdef', layer: '0', pts: [[0, 0]], tag: 'X', text: '1', h: 40 }]
  };

  it('adds new attributes with defaults, drops removed ones, keeps typed values, and takes position/height/rotation from the definition', () => {
    const ins1: SketchItem = {
      id: 'S1', kind: 'insert', layer: 'E-LTG', pts: [[1000, 2000]], block: 'LT',
      attrs: { CIRCUIT: 'DB1/L3', OLD_TAG: 'drop-me', TYPE: 'stale-const' },
      attrAt: { CIRCUIT: { at: [999, 888], h: 200, rot: 1.5, just: 'R', invisible: true } }
    };
    const ins2: SketchItem = {
      id: 'S2', kind: 'insert', layer: 'E-LTG', pts: [[3000, 2000]], block: 'lt',
      attrs: { circuit: '' } // explicitly cleared typed value, lower-case key
    };
    const untouched: SketchItem = {
      id: 'S3', kind: 'insert', layer: 'E-LTG', pts: [[5000, 2000]], block: 'OTHER',
      attrs: { STALE: 'keep' }, attrAt: { X: { at: [50, 50] } }
    };
    const line: SketchItem = { id: 'S4', kind: 'line', layer: '0', pts: [[0, 0], [10, 0]] };

    const r = syncBlockAttributes([ins1, ins2, untouched, line], [updatedDef, otherDef], 'lt');
    expect(r.changed).toBe(true);
    expect(r.matched).toBe(2);
    expect(r.updated).toBe(2);
    expect(r.message).toBe('ATTSYNC  "LT": 2 inserts updated');

    const [s1, s2, s3, s4] = r.items;
    expect(s1.attrs).toEqual({ CIRCUIT: 'DB1/L3', WATTS: '36' });
    expect(s1.attrAt).toBeUndefined();
    expect(s2.attrs).toEqual({ CIRCUIT: '', WATTS: '36' });
    expect(s2.attrAt).toBeUndefined();
    expect(s3).toBe(untouched);
    expect(s4).toBe(line);

    // Expanded texts now take position, height, rotation, justification and visibility from the definition.
    const texts = expandInsert(s1, [updatedDef]).filter((x) => x.kind === 'text');
    expect(texts.find((t) => t.text === 'DB1/L3')).toMatchObject({ pts: [[1120, 2040]], h: 60, rot: 0.25, just: 'MC' });
    expect(texts.find((t) => t.text === '36')).toMatchObject({ pts: [[1120, 1960]], h: 45 });
    expect(texts.find((t) => t.text === 'LED')).toMatchObject({ pts: [[1000, 2140]], h: 40 });

    // Running again is a no-op.
    const r2 = syncBlockAttributes(r.items, [updatedDef, otherDef], 'LT');
    expect(r2.changed).toBe(false);
    expect(r2.updated).toBe(0);
    expect(r2.message).toBe('ATTSYNC  2 inserts of "LT" already in sync.');
  });

  it('drops attrs and attrAt when all attribute definitions have been removed, and reports missing block or no inserts', () => {
    const emptyDef: CadBlockDef = { name: 'PLAIN', items: [{ id: 'c', kind: 'circle', layer: '0', pts: [[0, 0]], r: 10 }] };
    const ins: SketchItem = { id: 'S1', kind: 'insert', layer: '0', pts: [[0, 0]], block: 'PLAIN', attrs: { OLD: 'v' }, attrAt: { OLD: { at: [1, 2] } } };
    const one = syncInsertAttributes(ins, emptyDef);
    expect(one.changed).toBe(true);
    expect(one.item.attrs).toBeUndefined();
    expect(one.item.attrAt).toBeUndefined();

    expect(syncBlockAttributes([one.item], [emptyDef], 'PLAIN')).toMatchObject({ changed: false, message: 'ATTSYNC  "PLAIN" has no attributes.' });
    expect(syncBlockAttributes([], [updatedDef], 'LT')).toMatchObject({ changed: false, matched: 0, message: 'ATTSYNC  No placed inserts of "LT" in this drawing.' });
    expect(syncBlockAttributes([ins], [updatedDef], 'NOPE')).toMatchObject({ changed: false, matched: 0, message: 'ATTSYNC  No block "NOPE" in this drawing.' });
  });
});

describe('BSAVEAS (saveBlockAs)', () => {
  const HOST = 'plan.dwg';
  const ED = 'Block LAMP = plan.dwg.dxf';
  const origLine: SketchItem = { id: 'b1', kind: 'line', layer: '0', pts: [[0, 0], [100, 0]] };
  const addedLine: SketchItem = { id: 'S2', kind: 'line', layer: '0', pts: [[0, 50], [100, 50]] };
  const lampDef: CadBlockDef = { name: 'LAMP', units: 4, description: 'Ceiling lamp', explodable: true, items: [origLine] };
  const tagDef: CadBlockDef = { name: 'TAG', items: [{ id: 'b1', kind: 'circle', layer: '0', pts: [[0, 0]], r: 20 }] };
  const proj: Project = {
    ...sampleProject,
    cadBlockDefs: [
      { file: HOST, defs: [lampDef, tagDef] },
      { file: ED, defs: [tagDef, { name: 'EXTRA', items: [{ id: 'b1', kind: 'circle', layer: '0', pts: [[0, 0]], r: 5 }] }] }
    ]
  };

  it('saves edited objects under a new name, leaves the original unchanged, and carries back new nested blocks', () => {
    const r = saveBlockAs(proj, HOST, ED, 'LAMP', 'LAMP-NEW', [origLine, addedLine, tray]);
    expect(r.saved).toBe(true);
    expect(r.def?.name).toBe('LAMP-NEW');
    expect(r.def).toMatchObject({ units: 4, description: 'Ceiling lamp', explodable: true });
    expect(r.def?.items.map((x) => [x.id, x.kind])).toEqual([['b1', 'line'], ['b2', 'line']]); // tray left out

    // Original definition is untouched; new block and nested EXTRA block exist in host.
    expect(blockDefOf(blockDefsOf(r.project, HOST), 'LAMP')).toEqual(lampDef);
    expect(blockDefOf(blockDefsOf(r.project, HOST), 'LAMP-NEW')?.items).toHaveLength(2);
    expect(blockDefOf(blockDefsOf(r.project, HOST), 'EXTRA')).toBeDefined();
    expect(r.message).toContain('"LAMP-NEW" saved in plan.dwg: 2 objects ("LAMP" unchanged)');
  });

  it('refuses names already used (case-insensitive), architect block names, invalid names, and self-inserts', () => {
    expect(saveBlockAs(proj, HOST, ED, 'LAMP', 'lamp', [origLine]).saved).toBe(false);
    expect(saveBlockAs(proj, HOST, ED, 'LAMP', 'tag', [origLine]).message).toMatch(/already exists/);
    expect(saveBlockAs(proj, HOST, ED, 'LAMP', 'EXTRA', [origLine]).message).toMatch(/already exists/);
    expect(saveBlockAs(proj, HOST, ED, 'LAMP', 'CHAIR', [origLine], ['chair']).message).toMatch(/already has a block/);
    expect(saveBlockAs(proj, HOST, ED, 'LAMP', 'BAD/NAME', [origLine]).message).toMatch(/cannot contain/);
    expect(saveBlockAs(proj, HOST, ED, 'LAMP', '   ', [origLine]).message).toMatch(/Type a name/);
    const selfIns: SketchItem = { id: 'S9', kind: 'insert', layer: '0', pts: [[0, 0]], block: 'NEW-B' };
    expect(saveBlockAs(proj, HOST, ED, 'LAMP', 'NEW-B', [origLine, selfIns]).message).toMatch(/cannot hold an insert of itself/);
  });
});
