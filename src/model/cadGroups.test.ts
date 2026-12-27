import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Project, SketchItem } from '../types';
import {
  expandPickable,
  expandSelection,
  groupItems,
  groupOfItem,
  groupsForCopies,
  groupsOf,
  groupsOut,
  nextGroupName,
  parsePickStyleInput,
  pickStylePrompt,
  pruneGroups,
  restoreGroupMemberships,
  toggleGroupSelection,
  ungroupItems,
  withCopiedGroups
} from './cadGroups';
import { removeSketch, withSketchItems } from './cadSketch';

const FILE = 'Plan-GF.dxf';
const line = (id: string, x = 0, layer = 'LV-SKETCH'): SketchItem => ({
  id,
  kind: 'line',
  layer,
  pts: [[x, 0], [x + 1000, 0]]
});

const withItems = (...items: SketchItem[]): Project => ({
  ...sampleProject,
  cadSketch: [{ file: FILE, items }],
  cadGroups: undefined
});

describe('cadGroups', () => {
  it('creates automatic group names (*A1, *A2, …) and requires at least two drawn objects', () => {
    const p0 = withItems(line('S1'), line('S2'), line('S3'), line('S4'));
    expect(groupItems(p0, FILE, ['S1']).error).toBeDefined();
    expect(groupItems(p0, FILE, ['S1', 'S1']).error).toBeDefined();
    expect(groupItems(p0, FILE, ['S1', 'MISSING']).error).toBeDefined();

    const r1 = groupItems(p0, FILE, ['S1', 'S2']);
    expect(r1.group).toEqual({ name: '*A1', members: ['S1', 'S2'] });
    expect(groupsOf(r1.project, 'plan-gf.dxf')).toEqual([{ name: '*A1', members: ['S1', 'S2'] }]);

    const r2 = groupItems(r1.project, FILE, ['S3', 'S4']);
    expect(r2.group).toEqual({ name: '*A2', members: ['S3', 'S4'] });
    expect(nextGroupName(groupsOf(r2.project, FILE))).toBe('*A3');
  });

  it('enforces exclusive membership and drops older groups left with fewer than two members', () => {
    const p0 = withItems(line('S1'), line('S2'), line('S3'), line('S4'));
    // Group A has 3 members; moving S3 to a new group leaves A with 2 members (survives).
    const g1 = groupItems(p0, FILE, ['S1', 'S2', 'S3']).project;
    const g2 = groupItems(g1, FILE, ['S3', 'S4']);
    expect(groupsOf(g2.project, FILE)).toEqual([
      { name: '*A1', members: ['S1', 'S2'] },
      { name: '*A2', members: ['S3', 'S4'] }
    ]);

    // Moving S2 out of *A1 leaves *A1 with 1 member, so *A1 is removed.
    const g3 = groupItems(g2.project, FILE, ['S2', 'S4']);
    expect(groupsOf(g3.project, FILE)).toEqual([
      { name: '*A1', members: ['S2', 'S4'] }
    ]);
  });

  it('dissolves every group touched by ungroupItems', () => {
    const p0 = withItems(line('S1'), line('S2'), line('S3'), line('S4'), line('S5'), line('S6'));
    let p = groupItems(p0, FILE, ['S1', 'S2']).project;
    p = groupItems(p, FILE, ['S3', 'S4']).project;
    p = groupItems(p, FILE, ['S5', 'S6']).project;

    const u = ungroupItems(p, FILE, ['S1', 'S4']);
    expect(u.removed).toEqual(['*A1', '*A2']);
    expect(groupsOf(u.project, FILE)).toEqual([{ name: '*A3', members: ['S5', 'S6'] }]);
    expect(ungroupItems(u.project, FILE, ['S1']).removed).toEqual([]);
  });

  it('expands selection when enabled, respects PICKSTYLE off, and expands within pickable objects only', () => {
    const s1 = line('S1', 0, 'L1');
    const s3 = line('S3', 200, 'L1');
    const groups = [{ name: '*A1', members: ['S1', 'S2', 'S3'] }];

    expect(expandSelection(['S1'], groups, true)).toEqual(['S1', 'S2', 'S3']);
    expect(expandSelection(['S1'], groups, false)).toEqual(['S1']);
    expect(groupOfItem(groups, 'S2')?.name).toBe('*A1');

    // S2 is on a locked/hidden layer so not in pickable: expansion includes S1 and S3 only.
    const pickable = [s1, s3];
    expect(expandPickable([s1], pickable, groups, true).map((x) => x.id)).toEqual(['S1', 'S3']);
    expect(expandPickable([s1], pickable, groups, false).map((x) => x.id)).toEqual(['S1']);

    // Shift-toggle adds whole pickable group, then removes whole pickable group.
    const added = toggleGroupSelection([], s1, pickable, groups, true);
    expect(added.map((x) => x.id)).toEqual(['S1', 'S3']);
    const removed = toggleGroupSelection(added, s3, pickable, groups, true);
    expect(removed).toEqual([]);
  });

  it('prunes groups automatically via withSketchItems / removeSketch when members are erased', () => {
    const p0 = withItems(line('S1'), line('S2'), line('S3'));
    const p1 = groupItems(p0, FILE, ['S1', 'S2', 'S3']).project;

    // Removing one of 3 leaves 2 grouped.
    const p2 = removeSketch(p1, FILE, 'S3');
    expect(groupsOf(p2, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2'] }]);

    // Removing one of 2 drops the group completely.
    const p3 = removeSketch(p2, FILE, 'S2');
    expect(groupsOf(p3, FILE)).toEqual([]);
    expect(p3.cadGroups).toBeUndefined();
  });

  it('creates new groups when copying whole groups (COPY / ARRAY) and skips partial copies', () => {
    const p0 = withItems(line('S1'), line('S2'), line('S3'), line('S4'), line('S5'), line('S6'));
    const p1 = groupItems(p0, FILE, ['S1', 'S2']).project;
    expect(groupsForCopies(['S1'], ['S5'], groupsOf(p1, FILE))).toEqual([]);
    expect(groupsForCopies(['S1', 'S2'], ['S5', 'S6'], groupsOf(p1, FILE))).toEqual([
      { name: '*A2', members: ['S5', 'S6'] }
    ]);

    const p2 = withCopiedGroups(p1, FILE, [
      { sourceIds: ['S1', 'S2'], copiedIds: ['S3', 'S4'] },
      { sourceIds: ['S1', 'S2'], copiedIds: ['S5', 'S6'] }
    ]);
    expect(groupsOf(p2, FILE)).toEqual([
      { name: '*A1', members: ['S1', 'S2'] },
      { name: '*A2', members: ['S3', 'S4'] },
      { name: '*A3', members: ['S5', 'S6'] }
    ]);
  });

  it('restores group membership on OOPS for partial and full erases without stealing re-grouped items', () => {
    const p0 = withItems(line('S1'), line('S2'), line('S3'));
    const p1 = groupItems(p0, FILE, ['S1', 'S2', 'S3']).project;
    const saved = groupsOf(p1, FILE);

    // Partial erase of S3, then restore S3 back into *A1.
    const afterPartial = removeSketch(p1, FILE, 'S3');
    const backPartial = withSketchItems(afterPartial, FILE, [line('S1'), line('S2'), line('S3')]);
    const restoredPartial = restoreGroupMemberships(backPartial, FILE, saved, new Map([['S3', 'S3']]));
    expect(groupsOf(restoredPartial, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2', 'S3'] }]);

    // Full erase removes *A1; restore recreates *A1.
    const afterFull = withSketchItems(p1, FILE, []);
    expect(groupsOf(afterFull, FILE)).toEqual([]);
    const backFull = withSketchItems(afterFull, FILE, [line('S1'), line('S2'), line('S3')]);
    const restoredFull = restoreGroupMemberships(backFull, FILE, saved, new Map([['S1', 'S1'], ['S2', 'S2'], ['S3', 'S3']]));
    expect(groupsOf(restoredFull, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2', 'S3'] }]);
  });

  it('formats DXF/DWG export pseudo-shapes and parses PICKSTYLE inputs', () => {
    expect(groupsOut([{ name: '*A1', members: ['S1', 'S2'] }, { name: '*A2', members: ['S3'] }])).toEqual([
      { layer: '0', kind: 'group', pts: [], name: '*A1', srcs: ['S1', 'S2'] }
    ]);
    expect(pruneGroups([{ name: '*A1', members: ['S1', 'S2', 'S2'] }, { name: '*A2', members: ['S2', 'S3'] }], new Set(['S1', 'S2', 'S3']))).toEqual([
      { name: '*A1', members: ['S1', 'S2'] }
    ]);
    expect(pickStylePrompt(true)).toBe('PICKSTYLE  Group selection [0 (off)/1 (on)] <1>:');
    expect(pickStylePrompt(false)).toBe('PICKSTYLE  Group selection [0 (off)/1 (on)] <0>:');
    expect(parsePickStyleInput('1')).toBe(true);
    expect(parsePickStyleInput('on')).toBe(true);
    expect(parsePickStyleInput('0')).toBe(false);
    expect(parsePickStyleInput('off')).toBe(false);
    expect(parsePickStyleInput('2')).toBeUndefined();
  });
});
