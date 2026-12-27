import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { addClause, addSection, lineText, missingText, moveClause, removeClause, removeSection, specView, withSectionIncluded, type SpecDoc } from './specDoc';
import { DEAD_REF, refIds, refKey, refTarget, refUses, usedIds } from './specRefs';
import { issueRevision } from './specRevisions';
import { applyMatch } from './specScope';
import { applyTemplate, templateOf } from './specTemplates';

const PIC = { src: 'data:image/png;base64,AAAA', w: 100, h: 50 };

describe('specRefs helpers', () => {
  it('parses and builds reference keys and extracts referenced ids', () => {
    expect(refTarget('ref.C93')).toEqual({ id: 'C93', noOnly: false });
    expect(refTarget('ref.C93.no')).toEqual({ id: 'C93', noOnly: true });
    expect(refTarget('ref.none')).toEqual({ id: DEAD_REF, noOnly: false });
    expect(refTarget('ref.none.no')).toEqual({ id: DEAD_REF, noOnly: true });
    expect(refTarget('main.rated')).toBeUndefined();
    expect(refTarget('ref.')).toBeUndefined();
    expect(refTarget('ref.C1.extra')).toBeUndefined();
    expect(refKey('C93')).toBe('ref.C93');
    expect(refKey('C93', true)).toBe('ref.C93.no');
    expect(refIds('See {{ref.C1}}, {{ ref.S2.no }} and {{main.rated}}.')).toEqual(['C1', 'S2']);
  });

  it('refUses counts external references to a set of ids and excludes self-references', () => {
    const doc: SpecDoc = { title: 'Spec', sections: [
      { id: 'S1', title: 'One', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Self {{ref.C1}} and {{ref.C2}}.' },
        { id: 'C2', kind: 'clause', text: 'Target.' }
      ] },
      { id: 'S2', title: 'Two', included: true, clauses: [
        { id: 'C3', kind: 'clause', text: 'Ref {{ref.S1}} and {{ref.C2}} and {{ref.C2.no}}.' }
      ] }
    ] };
    expect(refUses(doc, new Set(['C1']))).toBe(0);
    expect(refUses(doc, new Set(['C2']))).toBe(3);
    expect(refUses(doc, new Set(['S1', 'C1', 'C2']))).toBe(3);
  });
});

describe('specView — live clause references', () => {
  const fullDoc: SpecDoc = { title: 'Spec', sections: [
    { id: 'S1', title: 'General', included: true, clauses: [
      { id: 'C1', kind: 'heading', text: 'Scope' },
      { id: 'C2', kind: 'clause', text: 'Forward: {{ref.C10}} ({{ref.C10.no}}), {{ref.C11}} ({{ref.C11.no}}), {{ref.T1}} ({{ref.T1.no}}), {{ref.P1}} ({{ref.P1.no}}), {{ref.S2}} ({{ref.S2.no}}), {{ref.S3}} ({{ref.S3.no}}).' },
      { id: 'C3', kind: 'clause', text: 'Item a', level: 1 },
      { id: 'C4', kind: 'clause', text: 'Sub-item i', level: 2 },
      { id: 'C5', kind: 'note', text: 'A note.' },
      { id: 'C6', kind: 'clause', text: 'A bullet.', bullet: true },
      { id: 'T0', kind: 'table', text: 'Empty table' },
      { id: 'P0', kind: 'image', text: 'Empty pic' }
    ] },
    { id: 'S2', title: 'Switchboards', included: true, clauses: [
      { id: 'C10', kind: 'heading', text: 'Ratings' },
      { id: 'C11', kind: 'clause', text: 'Back: {{ref.C1}} ({{ref.C1.no}}), {{ref.C3}} ({{ref.C3.no}}), {{ref.C4}} ({{ref.C4.no}}).' },
      { id: 'T1', kind: 'table', text: 'Boards', table: { rows: [['A', 'B']] } },
      { id: 'P1', kind: 'image', text: 'Diagram', image: PIC }
    ] },
    { id: 'S3', title: 'Schedules', included: true, appendix: true, clauses: [
      { id: 'A1', kind: 'clause', text: 'See {{ref.S1}} and {{ref.C2}}.' }
    ] },
    { id: 'S4', title: 'Excluded', included: false, clauses: [
      { id: 'X1', kind: 'clause', text: 'In excluded section.' }
    ] }
  ] };

  it('resolves every target kind (full text and number-only), forward and backward, including appendices and items', () => {
    const v = specView(fullDoc, sampleProject);
    expect(v.broken).toEqual([]);
    expect(v.missing).toEqual([]);
    expect(lineText(v.blocks[0].lines[1])).toBe(
      'Forward: clause 2.1 (2.1), clause 2.1.1 (2.1.1), Table 1 (1), Figure 1 (1), section 2 (2), Appendix A (A).'
    );
    expect(lineText(v.blocks[1].lines[1])).toBe(
      'Back: clause 1.1 (1.1), clause 1.1.1 a) (1.1.1 a)), clause 1.1.1 a) i) (1.1.1 a) i)).'
    );
    expect(lineText(v.blocks[2].lines[0])).toBe('See section 1 and clause 1.1.1.');
    const run = v.blocks[2].lines[0].runs.find((r) => 'field' in r)!;
    expect(run).toEqual({ field: 'ref.S1', ref: true, label: 'section 1', value: 'section 1' });
  });

  it('notes, bullets, empty tables/pictures, deleted, unticked and dead targets have no value and land in broken, not missing', () => {
    const d: SpecDoc = { title: 'Spec', sections: [
      ...fullDoc.sections,
      { id: 'S5', title: 'Bad refs', included: true, clauses: [
        { id: 'B1', kind: 'clause', text: '{{ref.C5}} {{ref.C6}} {{ref.T0}} {{ref.P0}} {{ref.X1}} {{ref.S4}} {{ref.GONE}} {{ref.none}} {{doc.number}}' }
      ] }
    ] };
    const v = specView(d, sampleProject);
    const line = v.blocks.find((b) => b.id === 'S5')!.lines[0];
    expect(lineText(line)).toBe(
      'REFERENCE REQUIRED REFERENCE REQUIRED REFERENCE REQUIRED REFERENCE REQUIRED REFERENCE REQUIRED REFERENCE REQUIRED REFERENCE REQUIRED REFERENCE REQUIRED DATA REQUIRED: Document number'
    );
    expect(v.broken).toHaveLength(8);
    expect(v.broken[0]).toEqual({ sectionNo: '3', clauseNo: '3.1', sectionId: 'S5', clauseId: 'B1' });
    expect(v.missing).toEqual([{ sectionNo: '3', clauseNo: '3.1', key: 'doc.number', label: 'Document number' }]);
    const brokenRun = line.runs[0];
    expect(brokenRun).toEqual({ field: 'ref.C5', ref: true, label: 'Reference' });
    expect(missingText(brokenRun as { label: string; ref?: true })).toBe('REFERENCE REQUIRED');
    expect(missingText({ label: 'Document number' })).toBe('DATA REQUIRED: Document number');
  });

  it('renumbers references after insert, move and delete, and breaks on untick or delete', () => {
    let d: SpecDoc = { title: 'Spec', sections: [
      { id: 'S1', title: 'One', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'First.' },
        { id: 'C2', kind: 'clause', text: 'Target.' },
        { id: 'C3', kind: 'clause', text: 'See {{ref.C2}} and {{ref.C2.no}}.' }
      ] }
    ] };
    expect(lineText(specView(d, sampleProject).blocks[0].lines[2])).toBe('See clause 1.2 and 1.2.');
    // Insert before target -> 1.2 becomes 1.3
    d = addClause(d, 'S1', 'clause', 'Inserted.', 'C1');
    expect(lineText(specView(d, sampleProject).blocks[0].lines[3])).toBe('See clause 1.3 and 1.3.');
    // Move target up -> 1.3 becomes 1.2
    d = moveClause(d, 'S1', 'C2', -1);
    expect(lineText(specView(d, sampleProject).blocks[0].lines[3])).toBe('See clause 1.2 and 1.2.');
    // Delete clause before target -> 1.2 becomes 1.1
    d = removeClause(d, 'S1', 'C1');
    expect(lineText(specView(d, sampleProject).blocks[0].lines[2])).toBe('See clause 1.1 and 1.1.');
    // Delete target -> REFERENCE REQUIRED
    const deleted = removeClause(d, 'S1', 'C2');
    const vd = specView(deleted, sampleProject);
    expect(lineText(vd.blocks[0].lines[1])).toBe('See REFERENCE REQUIRED and REFERENCE REQUIRED.');
    expect(vd.broken).toHaveLength(2);
    // Untick section holding target -> REFERENCE REQUIRED
    const multi: SpecDoc = { title: 'Spec', sections: [
      { id: 'S1', title: 'One', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'See {{ref.C2}}.' }] },
      { id: 'S2', title: 'Two', included: true, clauses: [{ id: 'C2', kind: 'clause', text: 'Target.' }] }
    ] };
    expect(lineText(specView(multi, sampleProject).blocks[0].lines[0])).toBe('See clause 2.1.');
    expect(lineText(specView(withSectionIncluded(multi, 'S2', false), sampleProject).blocks[0].lines[0])).toBe('See REFERENCE REQUIRED.');
  });

  it('a lone excluded section view with the third argument resolves ONLY from that map', () => {
    const doc: SpecDoc = { title: 'Spec', sections: [
      { id: 'S1', title: 'Included', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'Included clause.' }] },
      { id: 'S2', title: 'Excluded', included: false, clauses: [
        { id: 'C2', kind: 'clause', text: 'Own target.' },
        { id: 'C3', kind: 'clause', text: 'Included: {{ref.C1}}; own: {{ref.C2}}.' }
      ] }
    ] };
    const full = specView(doc, sampleProject);
    const lone = specView({ ...doc, sections: [{ ...doc.sections[1], included: true }] }, sampleProject, full.refs);
    expect(lineText(lone.blocks[0].lines[1])).toBe('Included: clause 1.1; own: REFERENCE REQUIRED.');
    expect(lone.broken).toHaveLength(1);
    expect(lone.refs.has('C2')).toBe(false);
  });

  it('preserves inline marks around and on a reference run', () => {
    const doc: SpecDoc = { title: 'Spec', sections: [
      { id: 'S1', title: 'One', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Target.' },
        { id: 'C2', kind: 'clause', text: 'See {{ref.C1}} now.', marks: [{ start: 4, end: 18, b: true }, { start: 15, end: 18, i: true }] }
      ] }
    ] };
    const line = specView(doc, sampleProject).blocks[0].lines[1];
    expect(line.runs).toEqual([
      { text: 'See ' },
      { field: 'ref.C1', ref: true, label: 'clause 1.1', value: 'clause 1.1', b: true },
      { text: ' ', b: true },
      { text: 'now', b: true, i: true },
      { text: '.' }
    ]);
  });

  it('never reuses a deleted id that is still referenced (addClause, addSection, applyTemplate, applyMatch, and issued revisions)', () => {
    const base: SpecDoc = { title: 'Spec', sections: [
      { id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Ref {{ref.C3}} and {{ref.S2}}.' },
        { id: 'C2', kind: 'clause', text: 'Keep.' },
        { id: 'C3', kind: 'clause', text: 'Delete me.' }
      ] },
      { id: 'S2', title: 'Delete section', included: true, clauses: [] }
    ] };
    const afterDel = removeSection(removeClause(base, 'S1', 'C3'), 'S2');
    expect(usedIds(afterDel).has('C3')).toBe(true);
    expect(usedIds(afterDel).has('S2')).toBe(true);

    // addClause and addSection must not reuse C3 or S2
    const addedCl = addClause(afterDel, 'S1', 'clause', 'New');
    expect(addedCl.sections[0].clauses.map((c) => c.id)).not.toContain('C3');
    const addedSec = addSection(afterDel, 'New sec');
    expect(addedSec.sections.map((s) => s.id)).not.toContain('S2');

    // applyTemplate must not reuse C3 or S2
    const tpl = templateOf(base, 'clauses', 'One', { sectionId: 'S1', clauseId: 'C2' })!;
    const applied = applyTemplate(afterDel, tpl, { sectionId: 'S1' });
    expect(applied.added).not.toContain('C3');

    // applyMatch must not reuse C3 or S2
    const matched = applyMatch(afterDel, sampleProject, ['transformers']);
    const allIds = matched.doc.sections.flatMap((s) => [s.id, ...s.clauses.map((c) => c.id)]);
    expect(allIds).not.toContain('C3');
    expect(allIds).not.toContain('S2');

    // Issued revision whose line text references a deleted id also reserves that id even after current wording drops the ref
    const issued = issueRevision(base, { id: 'A', description: 'Issued' }, new Date('2026-10-01'));
    const cleaned: SpecDoc = { ...issued, sections: [{ id: 'S1', title: 'General', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'No ref now.' }] }] };
    expect(usedIds(cleaned).has('C3')).toBe(true);
    expect(usedIds(cleaned).has('S2')).toBe(true);
    expect(addClause(cleaned, 'S1', 'clause', 'Fresh').sections[0].clauses.map((c) => c.id)).not.toContain('C3');
    expect(addSection(cleaned, 'Fresh sec').sections.map((s) => s.id)).not.toContain('S2');
  });
});
