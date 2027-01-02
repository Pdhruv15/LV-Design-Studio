import { describe, expect, it } from 'vitest';
import { newProject, type DmSubstationRoom, type Project } from '../types';
import { buildDmFormHtml } from '../docs/dmForm';
import { dmSubstationAreas } from './dmSubstation';
import { DEFAULT_TYPES, newAssessment, withGroups } from './loadAssessment';
import { confirmSizes, keepEntries, roomChecks, standardRooms, substationRooms, substationsFromAssessment, withRoomSize, withStandardSize } from './roomSizes';

const ss = (more: Partial<DmSubstationRoom> = {}): DmSubstationRoom => ({ id: 'a', name: 'SS-1', type: 'conventional', transformers: 2, ...more });
const p = newProject('Rooms');

describe('room sizes of a substation', () => {
  it('are the guide sizes until something is typed', () => {
    const r = substationRooms(p, ss()), guide = dmSubstationAreas('conventional', 2);
    expect(r.totalAreaM2).toBe(guide.totalAreaM2);
    expect(r.from).toBe('guide');
    expect(r.rooms.map((x) => [x.areaM2, x.from, x.small])).toEqual([[53.98, 'guide', false], [40.71, 'guide', false]]);
    expect(roomChecks('SS-1', r)).toEqual([]);
  });

  it('a typed length keeps the width, and a smaller one is flagged but kept', () => {
    const s = withRoomSize(p, withRoomSize(p, ss(), 'substation', { lengthM: 9.5 }), 'lv', { lengthM: 8 }), r = substationRooms(p, s);
    expect(r.rooms.map((x) => [x.lengthM, x.widthM, x.areaM2, x.small])).toEqual([[9.5, 6.1, 57.95, false], [8, 4.6, 36.8, true]]);
    expect(r.totalAreaM2).toBe(94.75);
    expect(r.from).toBe('project');
    expect(roomChecks('SS-1', r)).toEqual(['SS-1: smaller than the standard size, to be agreed with the electricity authority (LV electrical room)']);
  });

  it('reset, or typing the standard size again, leaves no own size behind', () => {
    const s = withRoomSize(p, ss(), 'lv', { lengthM: 8 });
    expect(withRoomSize(p, s, 'lv', undefined)).toEqual(ss());
    expect(withRoomSize(p, s, 'lv', { lengthM: 8.85 })).toEqual(ss());
  });

  it('asks for a check when the transformers change after the size was typed', () => {
    const s = { ...withRoomSize(p, ss(), 'lv', { lengthM: 20 }), transformers: 3 }, r = substationRooms(p, s);
    expect(r.rooms[1]).toMatchObject({ lengthM: 20, stale: true, small: false });
    expect(roomChecks('SS-1', r)[0]).toContain('to be checked');
    expect(substationRooms(p, confirmSizes(s)).rooms[1].stale).toBe(false);
  });

  it('a type that does not allow the transformers still gives its error', () => {
    expect(substationRooms(p, ss({ type: 'pocket', transformers: 3 }))).toMatchObject({ rooms: [], totalAreaM2: 0, error: expect.stringContaining('more than two') });
  });
});

describe('the project standard table', () => {
  const own = withStandardSize(p, 'conventional', 3, 'lv', { widthM: 5 });

  it('changes every substation of that type and number, except one with its own size', () => {
    expect(substationRooms(own, ss({ transformers: 3 })).rooms[1]).toMatchObject({ widthM: 5, areaM2: 63.9, from: 'standard' });
    expect(substationRooms(own, ss()).from).toBe('guide');
    const typed = withRoomSize(own, ss({ transformers: 3 }), 'lv', { widthM: 4.8 });
    expect(substationRooms(own, typed).rooms[1]).toMatchObject({ widthM: 4.8, from: 'project', small: true });
  });

  it('a row, or the last change typed back, returns to the guide with nothing saved', () => {
    expect(standardRooms(own, 'conventional', 3).changed).toEqual(['lv']);
    expect(withStandardSize(own, 'conventional', 3)).not.toHaveProperty('roomStandards');
    expect(withStandardSize(own, 'conventional', 3, 'lv', { widthM: 4.6 })).not.toHaveProperty('roomStandards');
    const two = withStandardSize(own, 'pocket', 1, 'transformer', { lengthM: 4 });
    expect(Object.keys(withStandardSize(two, 'conventional', 3).roomStandards!)).toEqual(['pocket']);
  });

  it('the authority form keeps the guide sizes', () => {
    const s = withRoomSize(own, ss({ transformers: 3 }), 'lv', { widthM: 7.77 }), html = buildDmFormHtml(own, [s]);
    expect(html).toContain('4.60');
    expect(html).not.toMatch(/7\.77|63\.90/);
  });
});

describe('filling the page', () => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 30000, floors: 5 }));
  const project: Project = { ...p, loadAssessment: { ...a, ssStage: { count: 2, names: ['', 'North'] } } };

  it('takes the substations and all their transformers from the load assessment', () => {
    const list = substationsFromAssessment(project);
    expect(list.map((s) => s.name)).toEqual(['SS-1', 'North']);
    for (const s of list) { expect(s.transformers).toBeGreaterThan(0); expect(s.kva).toBeGreaterThan(0); }
    expect(substationsFromAssessment(p)).toEqual([]);
  });

  it('a substation of the same name keeps its type, remarks and sizes', () => {
    const before = withRoomSize(p, ss({ type: 'pocket', transformers: 1, remarks: 'Agreed' }), 'transformer', { lengthM: 5 });
    const [kept, fresh] = keepEntries([before], [ss({ id: 'n', transformers: 2, kva: 1000 }), ss({ id: 'm', name: 'SS-2' })]);
    expect(kept).toMatchObject({ id: 'a', type: 'pocket', transformers: 2, kva: 1000, remarks: 'Agreed', sizes: { transformer: { lengthM: 5 } } });
    expect(fresh.id).toBe('m');
    expect(keepEntries([before], [ss({ transformers: 3 })])[0].type).toBe('conventional');
  });
});
