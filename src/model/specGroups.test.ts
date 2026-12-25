import { describe, expect, it } from 'vitest';
import { groupOf, specGroups } from './specGroups';
import { addSection, specView, starterSpec, withAppendix, withSectionTitle } from './specDoc';
import { sampleProject } from '../data/sampleProject';

const of = (title: string, group?: string) => groupOf({ title, group });

describe('specification section groups', () => {
  it('puts every section of the starter wording in a group, in the order of the document', () => {
    const g = specGroups(starterSpec());
    expect(g.map((x) => [x.name, x.sections.map((s) => s.title), x.included])).toEqual([
      ['General', ['General requirements'], 1],
      ['LV distribution', ['LV switchboards', 'Distribution boards'], 2],
      ['Cables and containment', ['Cables and wiring', 'Cable containment'], 2],
      ['Earthing and lightning', ['Earthing and lightning protection'], 1],
      ['Lighting', ['Lighting and emergency lighting'], 1],
      ['ELV systems', ['Fire alarm', 'CCTV and access control', 'Structured cabling'], 0]
    ]);
  });

  it('a title with words of two groups goes to the more particular one', () => {
    expect(of('Busbar trunking')).toBe('lv');
    expect(of('Structured cabling')).toBe('elv');
    expect(of('General lighting')).toBe('lighting');
    expect(of('Fire alarm testing')).toBe('elv');
    expect(of('MV switchgear and RMUs')).toBe('supply');
    expect(of('Distribution transformers')).toBe('supply');
    expect(of('Motor control centres')).toBe('lv');
    expect(of('SMDBs and MDBs')).toBe('lv');
    expect(of('Testing, commissioning and handover')).toBe('testing');
  });

  it('the sections of the villa sample all find a group', () => {
    for (const t of ['Standards, approvals and submissions', 'Supply and design basis', 'Protective devices', 'Conduit, trays and supports', 'Outlets and fixed equipment', 'Solar PV system', 'Lighting levels by room']) expect(of(t), t).not.toBe('other');
  });

  it('a title that says nothing stays in the group it was added in; an unknown group is Other', () => {
    expect(of('Special items', 'supply')).toBe('supply');
    expect(of('Special items')).toBe('other');
    expect(of('Special items', 'nonsense')).toBe('other');
    expect(of('Fire alarm', 'supply')).toBe('elv');
  });

  it('a renamed section keeps its group when the new title says nothing', () => {
    const doc = withSectionTitle(starterSpec(), 'S2', 'Main assemblies');
    expect(groupOf(doc.sections[1])).toBe('lv');
    expect(groupOf(withSectionTitle(doc, 'S2', 'UPS systems').sections[1])).toBe('supply');
  });

  it('an appendix is listed with the appendices, and goes back when it is one no more', () => {
    const doc = withAppendix(starterSpec(), 'S2', true);
    expect(groupOf(doc.sections[1])).toBe('appendices');
    expect(groupOf(withAppendix(doc, 'S2', false).sections[1])).toBe('lv');
  });

  it('the group changes no order and no number', () => {
    const plain = addSection(starterSpec(), 'Special items'), grouped = addSection(starterSpec(), 'Special items', 'general');
    expect(groupOf(grouped.sections[10])).toBe('general');
    expect(specView(grouped, sampleProject)).toEqual(specView(plain, sampleProject));
  });
});
