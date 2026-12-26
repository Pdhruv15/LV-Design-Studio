import { describe, expect, it } from 'vitest';
import { groupOf, specGroups } from './specGroups';
import { addSection, specView, withAppendix, withSectionTitle } from './specDoc';
import { starterSpec } from './specStarter';
import { sampleProject } from '../data/sampleProject';

const of = (title: string, group?: string) => groupOf({ title, group });

describe('specification section groups', () => {
  it('puts every section of the starter wording in a group, in the order of the document', () => {
    const g = specGroups(starterSpec(sampleProject));
    expect(g.map((x) => [x.name, x.sections.map((s) => s.title), x.included])).toEqual([
      ['General', ['General requirements'], 1],
      ['Supply and MV', ['MV switchgear and RMUs', 'Distribution transformers', 'Standby generators and changeover', 'UPS systems', 'Solar PV', 'Power factor correction'], 2],
      ['LV distribution', ['LV switchboards', 'Distribution boards', 'Motor control centres', 'Busbar trunking'], 3],
      ['Cables and containment', ['Cables and wiring', 'Cable containment'], 2],
      ['Earthing and lightning', ['Earthing and lightning protection'], 1],
      ['Lighting', ['Lighting and emergency lighting'], 1],
      ['ELV systems', ['Fire alarm', 'CCTV and access control', 'Structured cabling'], 0],
      ['Testing and handover', ['Testing, commissioning and handover'], 1]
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
    const doc = withSectionTitle(starterSpec(), 'S8', 'Main assemblies');
    expect(groupOf(doc.sections[7])).toBe('lv');
    expect(groupOf(withSectionTitle(doc, 'S8', 'UPS systems').sections[7])).toBe('supply');
  });

  it('an appendix is listed with the appendices, and goes back when it is one no more', () => {
    const doc = withAppendix(starterSpec(), 'S8', true);
    expect(groupOf(doc.sections[7])).toBe('appendices');
    expect(groupOf(withAppendix(doc, 'S8', false).sections[7])).toBe('lv');
  });

  it('the group changes no order and no number', () => {
    const plain = addSection(starterSpec(), 'Special items'), grouped = addSection(starterSpec(), 'Special items', 'general');
    expect(groupOf(grouped.sections[19])).toBe('general');
    expect(specView(grouped, sampleProject)).toEqual(specView(plain, sampleProject));
  });
});
