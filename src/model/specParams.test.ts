import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { lineText, slotText, specFields, specView, type SpecDoc } from './specDoc';
import { addParam, fieldClauses, paramNameError, removeParam, usedParamIds, nextParamId, withParam, PARAM_NAMES, PROJECT_PARAMS } from './specParams';
import { changeRows, changedSinceIssue, issueRevision, specChanges } from './specRevisions';

/** Adds a parameter under a known id, so the wording of a test can name it. */
const add = (d: SpecDoc, id: string, name: string, unit?: string): SpecDoc => { const next = addParam(d, name, unit), ps = next.params!; return { ...next, params: [...ps.slice(0, -1), { ...ps[ps.length - 1], id }] }; };

const emptyDoc: SpecDoc = {
  title: 'Electrical specification',
  sections: [
    { id: 'S1', title: 'General', included: true, clauses: [
      { id: 'C1', kind: 'heading', text: 'Site conditions' },
      { id: 'C2', kind: 'clause', text: 'Equipment shall suit site conditions.' }
    ] }
  ]
};
const base: SpecDoc = {
  ...emptyDoc,
  sections: [{ ...emptyDoc.sections[0], clauses: [emptyDoc.sections[0].clauses[0], { id: 'C2', kind: 'clause', text: 'Equipment shall suit {{param.P1}}.' }] }]
};

describe('design parameters — model', () => {
  it('joins value and unit with one space, treats a blank value as unset even with a unit, and places the group right after Project', () => {
    let d = add(emptyDoc, 'P1', 'Maximum outdoor temperature', '°C');
    d = withParam(d, 'P1', { value: '50' });
    d = add(d, 'P2', 'Altitude above sea level', 'm'); // blank value with unit
    d = add(d, 'P3', 'Seismic zone');
    d = withParam(d, 'P3', { value: '2A' });

    const fields = specFields(sampleProject, d);
    expect(fields.find((f) => f.key === 'param.P1')).toEqual({ key: 'param.P1', label: 'Maximum outdoor temperature', group: 'Design parameters', value: '50 °C' });
    expect(fields.find((f) => f.key === 'param.P2')).toEqual({ key: 'param.P2', label: 'Altitude above sea level', group: 'Design parameters', value: undefined });
    expect(fields.find((f) => f.key === 'param.P3')).toEqual({ key: 'param.P3', label: 'Seismic zone', group: 'Design parameters', value: '2A' });

    const freqIdx = fields.findIndex((f) => f.key === 'project.frequency');
    const p1Idx = fields.findIndex((f) => f.key === 'param.P1');
    const mainIdx = fields.findIndex((f) => f.key === 'main.id');
    expect(p1Idx).toBe(freqIdx + 1);
    expect(p1Idx).toBeLessThan(mainIdx);
  });

  it('a document without parameters gives the exact same fields as before', () => {
    expect(specFields(sampleProject, base)).toEqual(specFields(sampleProject, { ...base, params: [] }));
    expect(specFields(sampleProject, base).some((f) => f.group === 'Design parameters')).toBe(false);
    expect(PROJECT_PARAMS).toEqual(['project.voltage', 'project.frequency', 'project.ambient', 'project.ground', 'project.soil', 'project.vdLimit', 'mv.voltage']);
    expect(PARAM_NAMES).toHaveLength(8);
  });

  it('names default to New parameter, New parameter 2, …; validates blank and duplicate names; drops params when empty', () => {
    let d = addParam(emptyDoc);
    d = addParam(d);
    d = addParam(d);
    expect(d.params!.map((p) => p.name)).toEqual(['New parameter', 'New parameter 2', 'New parameter 3']);

    const one = d.params![0].id;
    expect(paramNameError(d, one, '   ')).toBe('Give the parameter a name.');
    expect(paramNameError(d, one, '  new PARAMETER 2 ')).toBe('There is already a parameter of that name.');
    expect(paramNameError(d, one, 'New parameter')).toBeUndefined();
    expect(paramNameError(d, one, 'Maximum outdoor temperature')).toBeUndefined();

    const cleaned = d.params!.reduce((x, p) => removeParam(x, p.id), d);
    expect('params' in cleaned).toBe(false);
  });

  it('never reuses an id still referenced in a clause, heading, table cell, header/footer slot, or issued revision', () => {
    // P1 is referenced in C2 (clause)
    expect([...usedParamIds(base)]).toEqual(['P1']);

    // Heading and table cell
    const withHeadingAndCell: SpecDoc = {
      title: 'Spec',
      sections: [{ id: 'S1', title: 'G', included: true, clauses: [
        { id: 'C1', kind: 'heading', text: 'At {{param.P1}}' },
        { id: 'C2', kind: 'table', text: 'Ratings', table: { rows: [['Max', '{{param.P2}}']] } }
      ] }]
    };
    expect([...usedParamIds(withHeadingAndCell)]).toEqual(['P1', 'P2']);

    // Header and footer slots
    const withHeader: SpecDoc = {
      title: 'Spec',
      setup: { header: ['{{param.P1}}', '', ''], footer: ['', '{{param.P2}}', ''] },
      sections: [{ id: 'S1', title: 'G', included: true, clauses: [] }]
    };
    expect([...usedParamIds(withHeader)]).toEqual(['P1', 'P2']);

    // Issued revision: values keys and line texts
    let d = add({ title: 'Spec', sections: [{ id: 'S1', title: 'G', included: true, clauses: [] }] }, 'P1', 'Outdoor', '°C');
    d = withParam(d, 'P1', { value: '50' });
    d = add(d, 'P2', 'Humidity', '%');
    d = { ...d, sections: [{ id: 'S1', title: 'G', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'At {{param.P1}} and {{param.P2}}.' }] }] };
    const issued = issueRevision(d, { id: 'A', description: 'Issued' }, new Date('2026-11-01'), sampleProject);
    // Remove both parameters and clear the live clause — revision A still keeps P1 in values and P1, P2 in line text
    const cleared: SpecDoc = { ...removeParam(removeParam(issued, 'P1'), 'P2'), sections: [{ id: 'S1', title: 'G', included: true, clauses: [] }] };
    expect([...usedParamIds(cleared)].sort()).toEqual(['P1', 'P2']);
    // Revision with only values key (even if line text no longer mentions it)
    const onlyValues: SpecDoc = {
      title: 'Spec',
      sections: [{ id: 'S1', title: 'G', included: true, clauses: [] }],
      revisions: [{ id: 'A', date: '2026-11-01', description: 'Issued', title: 'Spec', sections: [], values: { 'param.P1': '50 °C' } }]
    };
    expect([...usedParamIds(onlyValues)]).toEqual(['P1']);
    // An id already used is drawn again; ids differ between projects, so a pasted clause never meets another parameter
    const draws = [0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5];
    expect(nextParamId(new Set(['P00000']), () => draws.shift()!)).toBe('Piiiii');
    expect(addParam(emptyDoc, 'Outdoor').params![0].id).not.toBe(addParam(emptyDoc, 'Humidity').params![0].id);
  });

  it('counts how many clauses use a field at least once', () => {
    const d: SpecDoc = {
      title: 'Spec',
      sections: [
        { id: 'S1', title: 'A', included: true, clauses: [
          { id: 'C1', kind: 'clause', text: 'Both {{param.P1}} and {{param.P1}}.' },
          { id: 'C2', kind: 'clause', text: 'None here.' }
        ] },
        { id: 'S2', title: 'B', included: false, clauses: [
          { id: 'C3', kind: 'clause', text: 'Also {{param.P1}}.' }
        ] }
      ]
    };
    expect(fieldClauses(d, 'param.P1')).toBe(2);
    expect(fieldClauses(d, 'param.P2')).toBe(0);
  });

  it('shows a removed parameter as DATA REQUIRED: design parameter, never the raw key', () => {
    const v = specView(base, sampleProject);
    expect(lineText(v.blocks[0].lines[1])).toBe('Equipment shall suit DATA REQUIRED: design parameter.');
    expect(slotText('Site: {{param.P1}}', base, sampleProject)).toBe('Site: DATA REQUIRED: design parameter');
  });

  it('a changed parameter value after an issued revision shows as Value changed', () => {
    let d = addParam({ title: 'Spec', sections: [{ id: 'S1', title: 'G', included: true, clauses: [] }] }, 'Maximum outdoor temperature', '°C');
    const id = d.params![0].id;
    d = withParam(d, id, { value: '45' });
    d = { ...d, sections: [{ id: 'S1', title: 'G', included: true, clauses: [{ id: 'C1', kind: 'clause', text: `Ambient {{param.${id}}}.` }] }] };
    const issued = issueRevision(d, { id: 'A', description: 'Issued' }, new Date('2026-11-01'), sampleProject);
    const updated = withParam(issued, id, { value: '50' });
    expect(changedSinceIssue(updated, sampleProject)).toBe(true);
    const ch = specChanges(updated, sampleProject);
    expect([...ch.lines]).toEqual([['C1', 'value']]);
    const rows = changeRows(updated, specView(updated, sampleProject), ch, sampleProject);
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual(['1.1 | Value changed | Maximum outdoor temperature: 45 °C → 50 °C']);
  });
});
