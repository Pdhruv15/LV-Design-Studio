import { describe, expect, it } from 'vitest';
import type { SpecDoc } from './specDoc';
import { findInSpec, replaceHits } from './specSearch';

const doc: SpecDoc = {
  title: 'Spec',
  sections: [
    {
      id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'heading', text: 'Copper Scope' },
        { id: 'C2', kind: 'clause', text: 'Use copper and copper for {{copper.busbar}} and coppered bars.', marks: [{ start: 15, end: 21, b: true }] },
        { id: 'C3', kind: 'note', text: 'See (note) with $& and aaa.' },
        { id: 'C4', kind: 'table', text: 'Copper schedule', table: { rows: [['Item', 'Material'], ['Busbar', 'Copper']] } },
        { id: 'C5', kind: 'table', text: 'Live copper boards', schedule: { kind: 'boards' } },
        { id: 'C6', kind: 'image', text: 'Copper riser', image: { src: 'data:image/png;base64,AA', w: 10, h: 10 } }
      ]
    },
    {
      id: 'S2', title: 'Cables', included: false, clauses: [
        { id: 'K1', kind: 'clause', text: 'Copper conductors.' }
      ]
    }
  ]
};

describe('specification search — findInSpec', () => {
  it('finds hits in section order across headings, clauses, notes, captions and typed table cells, skipping fields and live schedules', () => {
    const hits = findInSpec(doc, 'copper', { matchCase: false, wholeWord: true });
    expect(hits).toEqual([
      { sectionId: 'S1', clauseId: 'C1', start: 0, end: 6 },
      { sectionId: 'S1', clauseId: 'C2', start: 4, end: 10 },
      { sectionId: 'S1', clauseId: 'C2', start: 15, end: 21 },
      { sectionId: 'S1', clauseId: 'C4', start: 0, end: 6 },
      { sectionId: 'S1', clauseId: 'C4', start: 0, end: 6, cell: [1, 1] },
      { sectionId: 'S1', clauseId: 'C5', start: 5, end: 11 },
      { sectionId: 'S1', clauseId: 'C6', start: 0, end: 6 },
      { sectionId: 'S2', clauseId: 'K1', start: 0, end: 6 }
    ]);
  });

  it('respects matchCase, wholeWord, sectionId, empty query, non-overlap and field boundaries', () => {
    expect(findInSpec(doc, '', { matchCase: false, wholeWord: false })).toEqual([]);
    expect(findInSpec(doc, 'Copper', { matchCase: true, wholeWord: true, sectionId: 'S1' })).toEqual([
      { sectionId: 'S1', clauseId: 'C1', start: 0, end: 6 },
      { sectionId: 'S1', clauseId: 'C4', start: 0, end: 6 },
      { sectionId: 'S1', clauseId: 'C4', start: 0, end: 6, cell: [1, 1] },
      { sectionId: 'S1', clauseId: 'C6', start: 0, end: 6 }
    ]);
    // wholeWord off finds "coppered" too, still skips {{copper.busbar}}
    expect(findInSpec(doc, 'copper', { matchCase: false, wholeWord: false, sectionId: 'S1' }).filter((h) => h.clauseId === 'C2')).toEqual([
      { sectionId: 'S1', clauseId: 'C2', start: 4, end: 10 },
      { sectionId: 'S1', clauseId: 'C2', start: 15, end: 21 },
      { sectionId: 'S1', clauseId: 'C2', start: 48, end: 54 }
    ]);
    // Never matches across a {{field}}
    const across: SpecDoc = { title: 't', sections: [{ id: 'S1', title: 's', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'foo{{x}}bar' }] }] };
    expect(findInSpec(across, 'foobar', { wholeWord: false })).toEqual([]);
    expect(findInSpec(across, 'foo{{x}}bar', { wholeWord: false })).toEqual([]);
    expect(findInSpec(across, 'x', { wholeWord: false })).toEqual([]);
    // Non-overlapping hits
    expect(findInSpec(doc, 'aa', { wholeWord: false })).toEqual([{ sectionId: 'S1', clauseId: 'C3', start: 23, end: 25 }]);
  });

  it('treats regex and replacement characters like "$&" and "(" as plain text', () => {
    expect(findInSpec(doc, '(', { wholeWord: false })).toEqual([{ sectionId: 'S1', clauseId: 'C3', start: 4, end: 5 }]);
    expect(findInSpec(doc, '$&', { wholeWord: false })).toEqual([{ sectionId: 'S1', clauseId: 'C3', start: 16, end: 18 }]);
  });
});

describe('specification search — replaceHits', () => {
  it('returns the same doc when there are no hits', () => {
    expect(replaceHits(doc, [], 'x')).toBe(doc);
  });

  it('replaces exact hits last-to-first, preserves marks on two equal words, and keeps replacement literal', () => {
    // Replace only the first "copper" in C2 — mark on the second "copper" moves cleanly
    const c2Hits = findInSpec(doc, 'copper', { matchCase: false, wholeWord: true, sectionId: 'S1' }).filter((h) => h.clauseId === 'C2');
    const one = replaceHits(doc, [c2Hits[0]], 'tinned copper');
    expect(one.sections[0].clauses[1].text).toBe('Use tinned copper and copper for {{copper.busbar}} and coppered bars.');
    expect(one.sections[0].clauses[1].marks).toEqual([{ start: 22, end: 28, b: true }]);

    // Replace both occurrences of "copper" in C2 and the table cell with literal "$1 ($&)"
    const cellHit = findInSpec(doc, 'copper', { matchCase: false, wholeWord: true, sectionId: 'S1' }).find((h) => h.cell)!;
    const many = replaceHits(doc, [...c2Hits, cellHit], '$1 ($&)');
    expect(many.sections[0].clauses[1].text).toBe('Use $1 ($&) and $1 ($&) for {{copper.busbar}} and coppered bars.');
    expect(many.sections[0].clauses[1].marks).toEqual([{ start: 16, end: 23, b: true }]);
    expect(many.sections[0].clauses[3].table!.rows[1][1]).toBe('$1 ($&)');
  });
});

describe('letters that grow in lower case', () => {
  it('leave the found places right', () => {
    const d: SpecDoc = { title: '', sections: [{ id: 'S1', title: '', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'İİ Copper bar' }] }] };
    expect(replaceHits(d, findInSpec(d, 'copper'), 'tinned').sections[0].clauses[0].text).toBe('İİ tinned bar');
  });
});

describe('specification search — table note row', () => {
  it('finds and replaces matches in the table note using cell: [rows.length, 0]', () => {
    const d: SpecDoc = {
      title: 'Spec',
      sections: [{
        id: 'S1', title: 'General', included: true,
        clauses: [{ id: 'C1', kind: 'table', text: 'Ratings', table: { rows: [['Item', 'Value'], ['Copper', '100']], note: 'Copper note and copper again.' } }]
      }]
    };
    const hits = findInSpec(d, 'copper', { matchCase: false, wholeWord: true });
    expect(hits).toEqual([
      { sectionId: 'S1', clauseId: 'C1', start: 0, end: 6, cell: [1, 0] },
      { sectionId: 'S1', clauseId: 'C1', start: 0, end: 6, cell: [2, 0] },
      { sectionId: 'S1', clauseId: 'C1', start: 16, end: 22, cell: [2, 0] }
    ]);
    const replaced = replaceHits(d, hits, 'tinned');
    expect(replaced.sections[0].clauses[0].table).toEqual({
      rows: [['Item', 'Value'], ['tinned', '100']],
      note: 'tinned note and tinned again.'
    });
  });

  it('a note that is not text is passed over', () => {
    const d = { title: 'T', sections: [{ id: 'S1', title: 'G', included: true, clauses: [{ id: 'C1', kind: 'table', text: '', table: { rows: [['a']], note: 5 } }] }] } as unknown as SpecDoc;
    expect(findInSpec(d, '5')).toEqual([]);
  });
});
