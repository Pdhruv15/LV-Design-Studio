import { describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import * as specDocMod from './specDoc';
import { addClause, removeClause, specFields, specRevisionRows, specStamp, specView, withSectionIncluded, type SpecDoc, type SpecSection } from './specDoc';
import { addParam, withParam } from './specParams';
import { setStyle } from './specStyle';
import { changeRows, changedSinceIssue, issueRevision, marksOf, nextRevisionId, revisionIdError, snapshot, specChanges, withdrawLast, withMarks, SPEC_MARKS } from './specRevisions';

const sec = (clauses: SpecSection['clauses']): SpecSection => ({ id: 'S1', title: 'Boards', included: true, clauses });
const base: SpecDoc = { title: 'Spec', sections: [
  sec([{ id: 'C1', kind: 'heading', text: 'Construction' }, { id: 'C2', kind: 'clause', text: 'Free-standing.' }, { id: 'C3', kind: 'clause', text: 'Copper busbars rated {{main.rated}}.' }, { id: 'C4', kind: 'clause', text: 'To be deleted.' },
    { id: 'C5', kind: 'table', text: 'Boards', table: { rows: [['MDB', '1600']] } }]),
  { id: 'S2', title: 'Cables', included: true, clauses: [{ id: 'K1', kind: 'clause', text: 'Copper.' }] },
  { id: 'S3', title: 'Draft notes', included: false, clauses: [{ id: 'N1', kind: 'clause', text: 'Not in the document.' }] }
] };
const d1 = new Date('2026-10-01T10:00:00Z'), d2 = new Date('2026-11-17T10:00:00Z');
const a = issueRevision(base, { id: ' A ', description: ' Issued for tender ', by: 'PS' }, d1);
const edit = (d: SpecDoc): SpecDoc => ({ ...d, sections: [
  { ...d.sections[0], clauses: [d.sections[0].clauses[1], d.sections[0].clauses[0], { ...d.sections[0].clauses[2], text: 'Tinned copper busbars rated {{main.rated}}.' },
    { ...d.sections[0].clauses[4], table: { rows: [['MDB', '2000']] } }, { id: 'C9', kind: 'clause', text: 'New clause.' }] },
  { id: 'S4', title: 'Earthing', included: true, clauses: [{ id: 'E1', kind: 'clause', text: 'TN-S.' }] }, d.sections[2]] });
const edited = edit(a);

describe('specification revisions — issuing', () => {
  it('keeps the included wording as issued, with the id, date, description and who', () => {
    expect(a.revisions).toEqual([{ id: 'A', date: '2026-10-01', description: 'Issued for tender', by: 'PS', title: 'Spec', sections: snapshot(base) }]);
    expect(a.revisions![0].sections.map((s) => s.id)).toEqual(['S1', 'S2']);
    expect(a.revisions![0].sections[0].lines[4]).toMatchObject({ id: 'C5', kind: 'table', text: 'Boards' });
    expect(JSON.stringify(a.revisions)).not.toContain('"rows"'); // a table is kept as a short mark, not in full
  });

  it('suggests the next id after letters, numbers and a prefix', () => {
    expect(nextRevisionId()).toBe('A');
    const ids = (id: string) => nextRevisionId([{ id, date: '', description: '', title: '', sections: [] }]);
    expect([ids('A'), ids('b'), ids('0'), ids('9'), ids('P1'), ids('T09'), ids('Z'), ids('Final')]).toEqual(['B', 'c', '1', '10', 'P2', 'T10', 'Z1', 'Final1']);
  });

  it('refuses an empty, long or repeated id', () => {
    expect(revisionIdError(a, ' ')).toContain('Give the revision an id');
    expect(revisionIdError(a, 'a')).toBe('Revision a is already issued.');
    expect(revisionIdError(a, '123456789')).toContain('8 characters');
    expect(revisionIdError(a, 'B')).toBeUndefined();
  });

  it('knows whether the wording has moved on since the issue; an excluded section does not count', () => {
    expect(changedSinceIssue(base)).toBe(true);
    expect(changedSinceIssue(a)).toBe(false);
    expect(changedSinceIssue({ ...a, sections: [a.sections[0], a.sections[1], { ...a.sections[2], clauses: [] }] })).toBe(false);
    expect(changedSinceIssue(edited)).toBe(true);
    expect(changedSinceIssue({ ...a, title: 'Other' })).toBe(true);
  });

  it('withdraws the last revision and leaves the wording', () => {
    const b = issueRevision(edited, { id: 'B', description: 'Revised' }, d2);
    expect(withdrawLast(b).revisions!.map((r) => r.id)).toEqual(['A']);
    expect(withdrawLast(b).sections).toBe(b.sections);
  });

  it('the document\'s stamp, its "Revision and date" field and the cover table follow its own revisions once it has one', () => {
    expect(specStamp(base, sampleProject)).not.toContain('REV A · ');
    expect(specStamp(a, sampleProject)).toMatch(/^REV A · /);
    expect(specFields(sampleProject, a).find((f) => f.key === 'project.issue')!.value).toMatch(/^REV A · /);
    expect(specRevisionRows(sampleProject, a)).toEqual([{ id: 'A', date: '2026-10-01', description: 'Issued for tender', by: 'PS' }]);
    expect(specRevisionRows({ ...sampleProject, revisions: undefined }, base)).toEqual([]);
  });
});

describe('specification revisions — what changed', () => {
  it('there is nothing to compare before the first issue, or at the first issue', () => {
    expect(specChanges(base)).toMatchObject({ rev: 'A', issued: false, count: 0 });
    expect(specChanges(a)).toMatchObject({ rev: 'A', issued: true, count: 0 });
    expect([specChanges(base).base, specChanges(a).base]).toEqual([undefined, undefined]);
  });

  it('after an issue, edits are the draft of the next revision against it', () => {
    const ch = specChanges(edited);
    expect(ch).toMatchObject({ rev: 'B', issued: false, base: 'A' });
    expect([...ch.lines]).toEqual([['C2', 'moved'], ['C3', 'changed'], ['C5', 'changed'], ['C9', 'new'], ['E1', 'new']]);
    expect([...ch.moved]).toEqual([['C2', 'S1']]);
    expect([...ch.newSections]).toEqual(['S4']);
    expect(ch.deleted).toEqual([{ sectionId: 'S1', sectionTitle: 'Boards', after: 'C3', line: { id: 'C4', kind: 'clause', text: 'To be deleted.' } }]);
    expect(ch.removedSections).toEqual(['Cables']);
  });

  it('once issued, the marks are those of that issue against the one before; then of the next draft', () => {
    const b = issueRevision(edited, { id: 'B', description: 'Revised' }, d2);
    expect(specChanges(b)).toMatchObject({ rev: 'B', issued: true, base: 'A' });
    expect([...specChanges(b).lines.keys()]).toEqual(['C2', 'C3', 'C5', 'C9', 'E1']);
    const more: SpecDoc = { ...b, sections: b.sections.map((s) => (s.id === 'S4' ? { ...s, title: 'Earthing and bonding' } : s)) };
    const ch = specChanges(more);
    expect(ch).toMatchObject({ rev: 'C', issued: false, base: 'B' });
    expect([ch.lines.size, [...ch.titles], ch.deleted.length]).toEqual([0, ['S4'], 0]);
  });

  it('can be compared with a chosen revision instead', () => {
    const b = issueRevision(edited, { id: 'B', description: 'Revised' }, d2);
    const c = { ...b, sections: b.sections.map((s) => (s.id === 'S4' ? { ...s, clauses: [...s.clauses, { id: 'E2', kind: 'clause' as const, text: 'Bonded.' }] } : s)) };
    expect([...specChanges(c).lines.keys()]).toEqual(['E2']);
    expect([...specChanges(withMarks(c, { against: 'A' })).lines.keys()]).toEqual(['C2', 'C3', 'C5', 'C9', 'E1', 'E2']);
    expect(specChanges(withMarks(c, { against: 'nope' })).base).toBe('B');
    // an issued revision is not compared with itself; and issuing returns to "the one before"
    expect(specChanges(withMarks(b, { against: 'B' })).base).toBe('A');
    expect(issueRevision(withMarks(c, { against: 'A', cloud: true }), { id: 'C', description: 'x' }, d2).marks).toEqual({ cloud: true });
  });

  it('lists the changes in document order by clause number', () => {
    const rows = changeRows(edited, specView(edited, sampleProject));
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual([
      '1.1 | Moved | moved from 1.1.1',
      `1.2.1 | Changed | Tinned copper busbars rated ${specFields(sampleProject).find((f) => f.key === 'main.rated')!.value}.`,
      'after 1.2.1 | Deleted | To be deleted.',
      'Table 1 | Changed | Table 1 — Boards',
      '1.2.2 | New | New clause.',
      '2 | Section added | Earthing',
      '— | Section removed | Cables'
    ]);
    expect(changeRows(a, specView(a, sampleProject))).toEqual([]);
  });

  it('a clause moved to another section shows as Moved with its old number', () => {
    const moved: SpecDoc = { ...a, sections: [
      { ...a.sections[0], clauses: a.sections[0].clauses.filter((c) => c.id !== 'C2') },
      { ...a.sections[1], clauses: [...a.sections[1].clauses, a.sections[0].clauses[1]] },
      a.sections[2]
    ] };
    const ch = specChanges(moved);
    expect([...ch.lines]).toEqual([['C2', 'moved']]);
    expect(ch.moved.get('C2')).toBe('S1');
    expect(ch.count).toBe(1);
    const rows = changeRows(moved, specView(moved, sampleProject), ch, sampleProject);
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual(['2.2 | Moved | moved from 1.1.1']);
  });

  it('a clause dragged down within its section past two others is one move', () => {
    const [c1, c2, c3, c4, c5] = a.sections[0].clauses;
    const dragged: SpecDoc = { ...a, sections: [{ ...a.sections[0], clauses: [c1, c3, c4, c2, c5] }, a.sections[1], a.sections[2]] };
    const ch = specChanges(dragged);
    expect([...ch.lines]).toEqual([['C2', 'moved']]);
    expect([...ch.moved]).toEqual([['C2', 'S1']]);
    expect(ch.count).toBe(1);
  });

  it('inserting a clause and deleting another in the same section does not mark any line as moved', () => {
    const [c1, c2, , c4, c5] = a.sections[0].clauses;
    const insDel: SpecDoc = { ...a, sections: [
      { ...a.sections[0], clauses: [c1, { id: 'C9', kind: 'clause', text: 'Inserted.' }, c2, c4, c5] },
      a.sections[1], a.sections[2]
    ] };
    const ch = specChanges(insDel);
    expect(ch.moved.size).toBe(0);
    expect([...ch.lines]).toEqual([['C9', 'new']]);
  });

  it('a clause that is both moved and reworded stays Changed and notes where it moved from', () => {
    const movedReworded: SpecDoc = { ...a, sections: [
      { ...a.sections[0], clauses: a.sections[0].clauses.filter((c) => c.id !== 'C2') },
      { ...a.sections[1], clauses: [...a.sections[1].clauses, { ...a.sections[0].clauses[1], text: 'Wall-mounted.' }] },
      a.sections[2]
    ] };
    const ch = specChanges(movedReworded);
    expect([...ch.lines]).toEqual([['C2', 'changed']]);
    expect(ch.moved.get('C2')).toBe('S1');
    const rows = changeRows(movedReworded, specView(movedReworded, sampleProject), ch, sampleProject);
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual(['2.2 | Changed | Wall-mounted. (moved from 1.1.1)']);
  });

  it('a moved table falls back to the base section number', () => {
    const movedTable: SpecDoc = { ...a, sections: [
      { ...a.sections[0], clauses: a.sections[0].clauses.filter((c) => c.id !== 'C5') },
      { ...a.sections[1], clauses: [...a.sections[1].clauses, a.sections[0].clauses[4]] },
      a.sections[2]
    ] };
    const ch = specChanges(movedTable);
    expect([...ch.lines]).toEqual([['C5', 'moved']]);
    const rows = changeRows(movedTable, specView(movedTable, sampleProject), ch, sampleProject);
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual(['Table 1 | Moved | moved from section 1']);
  });

  it('reordering sections with no clause changes produces no changes or rows', () => {
    const reordered: SpecDoc = { ...a, sections: [a.sections[1], a.sections[0], a.sections[2]] };
    const ch = specChanges(reordered);
    expect(ch.count).toBe(0);
    expect(ch.moved.size).toBe(0);
    expect(changeRows(reordered, specView(reordered, sampleProject), ch, sampleProject)).toEqual([]);
  });

  it('a clause moved into a newly added section lists Section added and its Moved row', () => {
    const movedToNew: SpecDoc = { ...a, sections: [
      { ...a.sections[0], clauses: a.sections[0].clauses.filter((c) => c.id !== 'C2') },
      a.sections[1],
      { id: 'S4', title: 'Earthing', included: true, clauses: [a.sections[0].clauses[1], { id: 'E1', kind: 'clause', text: 'TN-S.' }] },
      a.sections[2]
    ] };
    const ch = specChanges(movedToNew);
    expect(ch.newSections.has('S4')).toBe(true);
    expect(ch.lines.get('C2')).toBe('moved');
    const rows = changeRows(movedToNew, specView(movedToNew, sampleProject), ch, sampleProject);
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual([
      '3 | Section added | Earthing',
      '3.1 | Moved | moved from 1.1.1'
    ]);
  });

  it('how changes show: highlight and revision mark unless set otherwise', () => {
    expect(marksOf(base)).toEqual(SPEC_MARKS);
    expect(marksOf(withMarks(base, { cloud: true, highlight: false, against: 'A' }))).toEqual({ ...SPEC_MARKS, cloud: true, highlight: false });
  });

  it('issueRevision with a project stores values for the fields the clauses use, and nothing for a field with no value', () => {
    const withMissing: SpecDoc = { ...base, sections: [
      sec([...base.sections[0].clauses, { id: 'C6', kind: 'clause', text: 'Document ref {{doc.number}}.' }]),
      base.sections[1], base.sections[2]
    ] };
    const issued = issueRevision(withMissing, { id: 'A', description: 'Issued' }, d1, sampleProject);
    expect(issued.revisions![0].values).toEqual({ 'main.rated': '1,600 A' });
    expect('doc.number' in issued.revisions![0].values!).toBe(false);
  });

  it('detects a project value change and lists it as Value changed with old and new values', () => {
    const issued = issueRevision(base, { id: 'A', description: 'Issued' }, d1, sampleProject);
    const p2 = { ...sampleProject, boards: sampleProject.boards.map((b, i) => (i === 0 ? { ...b, ratedCurrentA: 2000 } : b)) };
    expect(changedSinceIssue(issued, p2)).toBe(true);
    expect(changedSinceIssue(issued)).toBe(false);
    const ch = specChanges(issued, p2);
    expect([...ch.lines]).toEqual([['C3', 'value']]);
    expect(ch.count).toBe(1);
    const rows = changeRows(issued, specView(issued, p2), ch, p2);
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual(['1.1.2 | Value changed | Rated current: 1,600 A → 2,000 A']);
  });

  it('a value that became empty shows → DATA REQUIRED', () => {
    const issued = issueRevision(base, { id: 'A', description: 'Issued' }, d1, sampleProject);
    const pEmpty = { ...sampleProject, boards: sampleProject.boards.map((b, i) => (i === 0 ? { ...b, ratedCurrentA: 0 } : b)) };
    const ch = specChanges(issued, pEmpty);
    const rows = changeRows(issued, specView(issued, pEmpty), ch, pEmpty);
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual(['1.1.2 | Value changed | Rated current: 1,600 A → DATA REQUIRED']);
  });

  it('a reworded line whose value also changed stays Changed with no Value changed row', () => {
    const issued = issueRevision(base, { id: 'A', description: 'Issued' }, d1, sampleProject);
    const reworded: SpecDoc = { ...issued, sections: [
      { ...issued.sections[0], clauses: issued.sections[0].clauses.map((c) => (c.id === 'C3' ? { ...c, text: 'Tinned copper busbars rated {{main.rated}}.' } : c)) },
      issued.sections[1], issued.sections[2]
    ] };
    const p2 = { ...sampleProject, boards: sampleProject.boards.map((b, i) => (i === 0 ? { ...b, ratedCurrentA: 2000 } : b)) };
    const ch = specChanges(reworded, p2);
    expect([...ch.lines]).toEqual([['C3', 'changed']]);
    expect(ch.values.size).toBe(0);
    const rows = changeRows(reworded, specView(reworded, p2), ch, p2);
    expect(rows.map((r) => r.what)).toEqual(['Changed']);
  });

  it('a revision with no values gives no value changes', () => {
    const p2 = { ...sampleProject, boards: sampleProject.boards.map((b, i) => (i === 0 ? { ...b, ratedCurrentA: 2000 } : b)) };
    expect(changedSinceIssue(a, p2)).toBe(false);
    const ch = specChanges(a, p2);
    expect(ch.count).toBe(0);
    expect(ch.values.size).toBe(0);
    expect(changeRows(a, specView(a, p2), ch, p2)).toEqual([]);
  });

  it('a moved line whose value changed appends the value change to its Moved row', () => {
    const issued = issueRevision(base, { id: 'A', description: 'Issued' }, d1, sampleProject);
    const moved: SpecDoc = { ...issued, sections: [
      { ...issued.sections[0], clauses: issued.sections[0].clauses.filter((c) => c.id !== 'C3') },
      { ...issued.sections[1], clauses: [...issued.sections[1].clauses, issued.sections[0].clauses[2]] },
      issued.sections[2]
    ] };
    const p2 = { ...sampleProject, boards: sampleProject.boards.map((b, i) => (i === 0 ? { ...b, ratedCurrentA: 2000 } : b)) };
    const ch = specChanges(moved, p2);
    expect([...ch.lines]).toEqual([['C3', 'moved']]);
    expect(ch.count).toBe(1);
    const rows = changeRows(moved, specView(moved, p2), ch, p2);
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual(['2.2 | Moved | moved from 1.1.2; Rated current: 1,600 A → 2,000 A']);
  });
});

describe('specification revisions — live schedules', () => {
  const live: SpecDoc = { title: 'Spec', sections: [sec([{ id: 'T1', kind: 'table', text: 'Boards', schedule: { kind: 'boards' } }])] };
  const p = { ...sampleProject, spec: undefined };
  const issued = issueRevision(live, { id: 'A', description: '' }, d1, p);
  const rows = (d: SpecDoc, q: typeof p) => changeRows(d, specView(d, q), undefined, q).map((r) => [r.ref, r.what, r.text]);

  it('the project changing its rows is a changed value; the design as issued is no change', () => {
    expect(changedSinceIssue(issued, p)).toBe(false);
    const rated = { ...p, boards: p.boards.map((b, i) => (i ? b : { ...b, ratedCurrentA: 2000 })) };
    expect(changedSinceIssue(issued, rated)).toBe(true);
    expect(rows(issued, rated)).toEqual([['Table 1', 'Value changed', 'Board schedule: the data in its rows']]);
    const fewer = { ...p, boards: p.boards.filter((b) => b.id !== 'MCC-1'), feeders: p.feeders.filter((f) => f.boardId !== 'MCC-1' && f.feedsBoardId !== 'MCC-1') };
    expect(rows(issued, fewer)).toEqual([['Table 1', 'Value changed', 'Board schedule: 5 rows → 4 rows']]);
  });

  it('choosing other boards is a change of the wording', () => {
    const chosen = { ...issued, sections: [sec([{ id: 'T1', kind: 'table', text: 'Boards', schedule: { kind: 'boards', boardIds: ['MDB-1'] } }])] };
    expect(rows(chosen, p)[0].slice(0, 2)).toEqual(['Table 1', 'Changed']);
  });

  it('a revision issued before live schedules keeps its change list, and one without marks shows no change for them', () => {
    expect(issueRevision(base, { id: 'A', description: '' }, d1, p).revisions![0]).not.toHaveProperty('scheduleSigs');
    const { scheduleSigs: _s, ...old } = issued.revisions![0];
    const before = { ...issued, revisions: [old] };
    const rated = { ...p, boards: p.boards.map((b, i) => (i ? b : { ...b, ratedCurrentA: 2000 })) };
    expect(changedSinceIssue(before, rated)).toBe(false);
  });
});

describe('specification revisions — formatting and bullets', () => {
  it('an unformatted clause keeps its exact snapshot, and an old revision without bullet/fmt compares as before', () => {
    const snap = snapshot(base);
    expect(snap[0].lines[1]).toEqual({ id: 'C2', kind: 'clause', text: 'Free-standing.' });
    expect('bullet' in snap[0].lines[1]).toBe(false);
    expect('fmt' in snap[0].lines[1]).toBe(false);
    expect(specChanges(a).count).toBe(0);
  });

  it('detects format-only changes and marks them "(format only)" in the change list', () => {
    const styled: SpecDoc = { ...a, sections: [
      { ...a.sections[0], clauses: a.sections[0].clauses.map((c) => (c.id === 'C2' ? { ...c, align: 'justify', marks: [{ start: 0, end: 4, b: true }] } : c)) },
      a.sections[1], a.sections[2]
    ] };
    expect(changedSinceIssue(styled)).toBe(true);
    const ch = specChanges(styled);
    expect([...ch.lines]).toEqual([['C2', 'changed']]);
    const rows = changeRows(styled, specView(styled, sampleProject), ch, sampleProject);
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual(['1.1.1 | Changed | Free-standing. (format only)']);
  });

  it('baseRefs knows bullets so a moved clause after a bullet keeps its true old number', () => {
    const withBullets: SpecDoc = { title: 'Spec', sections: [
      sec([
        { id: 'C1', kind: 'heading', text: 'Scope' },
        { id: 'C2', kind: 'clause', text: 'Includes:' },
        { id: 'C3', kind: 'clause', text: 'bullet one', bullet: true },
        { id: 'C4', kind: 'clause', text: 'Second clause.' }
      ]),
      { id: 'S2', title: 'Cables', included: true, clauses: [{ id: 'K1', kind: 'clause', text: 'Copper.' }] }
    ] };
    const issued = issueRevision(withBullets, { id: 'A', description: 'Issued' }, d1);
    expect(issued.revisions![0].sections[0].lines[2].bullet).toBe(true);
    const moved: SpecDoc = { ...issued, sections: [
      { ...issued.sections[0], clauses: issued.sections[0].clauses.filter((c) => c.id !== 'C4') },
      { ...issued.sections[1], clauses: [...issued.sections[1].clauses, issued.sections[0].clauses[3]] }
    ] };
    const rows = changeRows(moved, specView(moved, sampleProject));
    expect(rows.map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual(['2.2 | Moved | moved from 1.1.2']);
  });
});

describe('specification revisions — live clause references', () => {
  const refDoc: SpecDoc = { title: 'Spec', sections: [
    sec([
      { id: 'C1', kind: 'clause', text: 'First.' },
      { id: 'C2', kind: 'clause', text: 'See {{ref.C3}} and {{ref.C3.no}}.' },
      { id: 'C3', kind: 'clause', text: 'Target.' }
    ]),
    { id: 'S2', title: 'Extra', included: false, clauses: [{ id: 'K1', kind: 'clause', text: 'Off.' }] }
  ] };

  it('keeps resolved reference values on issue, omits broken ones, and flags renumbered/broken references as Value changed', () => {
    const withBroken: SpecDoc = { ...refDoc, sections: [
      sec([...refDoc.sections[0].clauses, { id: 'C4', kind: 'clause', text: 'Off {{ref.K1}}.' }]),
      refDoc.sections[1]
    ] };
    const issued = issueRevision(withBroken, { id: 'A', description: 'Issued' }, d1, sampleProject);
    expect(issued.revisions![0].values).toEqual({ 'ref.C3': 'clause 1.3', 'ref.C3.no': '1.3' });
    expect('ref.K1' in issued.revisions![0].values!).toBe(false);

    // Inserting a clause before C3 renumbers C3 from 1.3 to 1.4 -> C2 is Value changed
    const inserted = addClause(issued, 'S1', 'clause', 'Before target.', 'C2');
    const ch = specChanges(inserted, sampleProject);
    expect(ch.lines.get('C2')).toBe('value');
    expect(ch.values.get('C2')).toEqual([
      { key: 'ref.C3', label: 'Reference', was: 'clause 1.3', now: 'clause 1.4' },
      { key: 'ref.C3.no', label: 'Reference', was: '1.3', now: '1.4' }
    ]);
    const rows = changeRows(inserted, specView(inserted, sampleProject), ch, sampleProject);
    expect(rows.find((r) => r.what === 'Value changed')).toMatchObject({
      ref: '1.2', text: 'Reference: clause 1.3 → clause 1.4; Reference: 1.3 → 1.4'
    });

    // Deleting C3 breaks the reference -> shows REFERENCE REQUIRED, not DATA REQUIRED
    const broken = removeClause(issued, 'S1', 'C3');
    const chBroken = specChanges(broken, sampleProject);
    const brokenRows = changeRows(broken, specView(broken, sampleProject), chBroken, sampleProject);
    expect(brokenRows.find((r) => r.what === 'Value changed')!.text).toBe('Reference: clause 1.3 → REFERENCE REQUIRED; Reference: 1.3 → REFERENCE REQUIRED');

    // Ticking S2 heals ref.K1 -> REFERENCE REQUIRED → clause 2.1
    const healed = withSectionIncluded(issued, 'S2', true);
    const chHealed = specChanges(healed, sampleProject);
    const healedRows = changeRows(healed, specView(healed, sampleProject), chHealed, sampleProject);
    expect(healedRows.find((r) => r.what === 'Value changed')!.text).toBe('Reference: REFERENCE REQUIRED → clause 2.1');
  });

  it('shows [reference] in brief() for deleted clauses, and computes specView at most once (never without references)', () => {
    const issued = issueRevision(refDoc, { id: 'A', description: 'Issued' }, d1, sampleProject);
    const dropped = removeClause(issued, 'S1', 'C2');
    const delRow = changeRows(dropped, specView(dropped, sampleProject), undefined, sampleProject).find((r) => r.what === 'Deleted')!;
    expect(delRow.text).toBe('See [reference] and [reference].');

    const spy = vi.spyOn(specDocMod, 'specView');
    try {
      // Document without references: values have no ref keys and specView is never called
      const plainIssued = issueRevision(base, { id: 'A', description: 'Issued' }, d1, sampleProject);
      expect(Object.keys(plainIssued.revisions![0].values!).some((k) => k.startsWith('ref.'))).toBe(false);
      changedSinceIssue(plainIssued, sampleProject);
      specChanges(plainIssued, sampleProject);
      expect(spy).not.toHaveBeenCalled();

      // Document with references: specChanges computes specView at most once per call
      spy.mockClear();
      specChanges(issued, sampleProject);
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockClear();
      specChanges(addClause(issued, 'S1', 'clause', 'More.', 'C2'), sampleProject);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('detects a changed design parameter value as Value changed after an issued revision', () => {
    let d = addParam({ title: 'Spec', sections: [sec([])] }, 'Maximum outdoor temperature', '°C');
    const id = d.params![0].id;
    d = withParam(d, id, { value: '45' });
    d = { ...d, sections: [sec([{ id: 'C1', kind: 'clause', text: `Outdoor equipment shall suit {{param.${id}}}.` }])] };
    const issued = issueRevision(d, { id: 'A', description: 'Issued' }, d1, sampleProject);
    const next = withParam(issued, id, { value: '50' });
    expect(changedSinceIssue(next, sampleProject)).toBe(true);
    const ch = specChanges(next, sampleProject);
    expect([...ch.lines]).toEqual([['C1', 'value']]);
    expect(changeRows(next, specView(next, sampleProject), ch, sampleProject).map((r) => `${r.ref} | ${r.what} | ${r.text}`)).toEqual([
      '1.1 | Value changed | Maximum outdoor temperature: 45 °C → 50 °C'
    ]);
    const empty = withParam(issued, id, { value: '' });
    expect(changeRows(empty, specView(empty, sampleProject), specChanges(empty, sampleProject), sampleProject).map((r) => r.text)).toEqual([
      'Maximum outdoor temperature: 45 °C → DATA REQUIRED'
    ]);
    // a deleted clause is listed by words, not by the parameter's id
    const gone = { ...issued, sections: [sec([])] };
    expect(changeRows(gone, specView(gone, sampleProject), specChanges(gone, sampleProject), sampleProject).map((r) => r.text)).toEqual(['Outdoor equipment shall suit [design parameter].']);
  });

  it('a document style change after an issued revision gives no change', () => {
    const styled = setStyle(a, { font: 'Cambria', textPt: 11, line: 1.4, title: 'capitals-line', headPt: 12, noMm: 16, tableHead: 'grey' });
    expect(changedSinceIssue(styled, sampleProject)).toBe(false);
    expect(specChanges(styled, sampleProject).count).toBe(0);
    expect(changeRows(styled, specView(styled, sampleProject), undefined, sampleProject)).toEqual([]);
  });

  it('table note counts as a change while widths, merges, alignment, bold and landscape alone do not, and plain table signatures are unchanged', () => {
    const oldSig = a.revisions![0].sections[0].lines[4].sig;
    // Formatting-only edits on the table keep the exact same signature and produce zero changes
    const formatted: SpecDoc = {
      ...a,
      sections: a.sections.map((s, i) => (i ? s : {
        ...s,
        clauses: s.clauses.map((c) => (c.id === 'C5'
          ? { ...c, landscape: true as const, table: { ...c.table!, widths: [40, 60], merges: [[0, 0, 1, 2]] as [number, number, number, number][], cells: { '0,0': { align: 'left' as const } } } }
          : c))
      }))
    };
    expect(snapshot(formatted)[0].lines[4].sig).toBe(oldSig);
    expect(changedSinceIssue(formatted)).toBe(false);
    expect(specChanges(formatted).count).toBe(0);

    // Adding a non-blank note changes the signature and marks C5 changed
    const noted: SpecDoc = {
      ...formatted,
      sections: formatted.sections.map((s, i) => (i ? s : {
        ...s,
        clauses: s.clauses.map((c) => (c.id === 'C5' ? { ...c, table: { ...c.table!, note: 'All ratings at 50 °C.' } } : c))
      }))
    };
    expect(snapshot(noted)[0].lines[4].sig).not.toBe(oldSig);
    expect(changedSinceIssue(noted)).toBe(true);
    expect([...specChanges(noted).lines]).toEqual([['C5', 'changed']]);
  });
});
