// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { LIBRARY_KEYS } from '../database/librarySync';
import { sampleProject } from '../data/sampleProject';
import { lineText, specView, type SpecDoc } from './specDoc';
import { starterSpec } from './specStarter';
import {
  applyTemplate, clauseGroup, isSpecDoc, loadTemplates, removeTemplate, saveTemplates, specFileText, specFromFileText, templateNameError, templateOf, templateSummary, withTemplate,
  SPEC_TEMPLATES_KEY
} from './specTemplates';

const doc: SpecDoc = {
  title: 'Electrical specification', info: { number: 'E-001', client: 'Client Co', details: [{ id: 'D1', name: 'Plot number', value: '373' }, { id: 'D2', name: 'Authority', value: 'DEWA' }] },
  setup: { watermark: 'DRAFT' },
  sections: [
    { id: 'S1', title: 'General', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'For plot {{detail.D1}}.' }] },
    { id: 'S2', title: 'Switchgear', included: true, clauses: [
      { id: 'C2', kind: 'heading', text: 'MCCBs' }, { id: 'C3', kind: 'clause', text: 'Rated for {{main.rated}}; approved by {{detail.D2}}.' },
      { id: 'C4', kind: 'heading', text: 'Frames', level: 1 }, { id: 'C5', kind: 'clause', text: 'Frame sizes as scheduled.' },
      { id: 'C6', kind: 'heading', text: 'ACBs' }, { id: 'C7', kind: 'clause', text: 'Draw-out.' }] }
  ]
};
const when = new Date('2026-11-17T08:00:00Z');

describe('specification templates — making one', () => {
  it('a heading is saved with everything under it up to the next heading of its level; another line alone', () => {
    expect(clauseGroup(doc.sections[1], 'C2').map((c) => c.id)).toEqual(['C2', 'C3', 'C4', 'C5']);
    expect(clauseGroup(doc.sections[1], 'C4').map((c) => c.id)).toEqual(['C4', 'C5']);
    expect(clauseGroup(doc.sections[1], 'C7').map((c) => c.id)).toEqual(['C7']);
    expect(clauseGroup(doc.sections[1], 'nope')).toEqual([]);
  });

  it('keeps the fields as fields and names the details the wording uses', () => {
    const t = templateOf(doc, 'clauses', ' MCCB ', { sectionId: 'S2', clauseId: 'C2' }, when)!;
    expect(t).toMatchObject({ name: 'MCCB', kind: 'clauses', updatedAt: '2026-11-17', details: [{ id: 'D2', name: 'Authority' }] });
    expect(t.sections[0].clauses[1].text).toBe('Rated for {{main.rated}}; approved by {{detail.D2}}.');
    expect(templateSummary(t)).toBe('4 lines');
    expect(JSON.stringify(t)).not.toContain('DEWA'); // a detail's value stays with its document
  });

  it('a section, and a whole specification with its title and page setup but not its number or parties', () => {
    expect(templateOf(doc, 'section', 'Switchgear', { sectionId: 'S2' }, when)!.sections.map((s) => s.title)).toEqual(['Switchgear']);
    const all = templateOf(doc, 'spec', 'Office standard', {}, when)!;
    expect(all).toMatchObject({ title: 'Electrical specification', setup: { watermark: 'DRAFT' } });
    expect(templateSummary(all)).toBe('2 sections, 7 lines');
    expect(JSON.stringify(all)).not.toContain('Client Co');
    expect(JSON.stringify(all)).not.toContain('E-001');
  });

  it('there is nothing to save without the section or the clause', () => {
    expect(templateOf(doc, 'section', 'x', { sectionId: 'nope' })).toBeUndefined();
    expect(templateOf(doc, 'clauses', 'x', { sectionId: 'S2' })).toBeUndefined();
  });

  it('a name is needed, and a template of the same name and kind is replaced', () => {
    expect(templateNameError('  ')).toBe('Give the template a name.');
    expect(templateNameError('x'.repeat(81))).toBe('Keep the name to 80 characters.');
    expect(templateNameError('MCCB')).toBeUndefined();
    const a = templateOf(doc, 'clauses', 'MCCB', { sectionId: 'S2', clauseId: 'C2' }, when)!;
    const b = templateOf(doc, 'clauses', 'mccb', { sectionId: 'S2', clauseId: 'C6' }, when)!;
    const c = templateOf(doc, 'section', 'MCCB', { sectionId: 'S2' }, when)!;
    const one = withTemplate([], a), two = withTemplate(one.list, b), three = withTemplate(two.list, c);
    expect([one.updated, two.updated, three.updated]).toEqual([false, true, false]);
    expect(two.list.map((t) => [t.id, t.sections[0].clauses.length])).toEqual([[a.id, 2]]);
    expect(removeTemplate(three.list, a.id).map((t) => t.kind)).toEqual(['section']);
  });
});

describe('specification templates — using one in another document', () => {
  const other: SpecDoc = { title: 'ELV specification', info: { number: 'X-9', details: [{ id: 'D1', name: 'authority', value: 'RTA' }] }, sections: [
    { id: 'S1', title: 'First', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'One.' }, { id: 'C2', kind: 'clause', text: 'Two.' }] }, { id: 'S2', title: 'Second', included: true, clauses: [] }] };

  it('clauses go in after the chosen clause with ids of their own; a detail is matched by its name', () => {
    const t = templateOf(doc, 'clauses', 'MCCB', { sectionId: 'S2', clauseId: 'C2' }, when)!;
    const r = applyTemplate(other, t, { sectionId: 'S1', clauseId: 'C1' });
    const c = r.doc.sections[0].clauses;
    expect(c.map((x) => x.text)).toEqual(['One.', 'MCCBs', 'Rated for {{main.rated}}; approved by {{detail.D1}}.', 'Frames', 'Frame sizes as scheduled.', 'Two.']);
    expect(new Set(r.doc.sections.flatMap((s) => [s.id, ...s.clauses.map((x) => x.id)])).size).toBe(8);
    expect(r.added).toEqual(c.slice(1, 5).map((x) => x.id));
    expect(lineText(specView(r.doc, sampleProject).blocks[0].lines[2])).toContain('approved by RTA');
    expect(r.doc.info!.details).toEqual(other.info!.details);
    // no clause chosen: at the end of the section
    expect(applyTemplate(other, t, { sectionId: 'S2' }).doc.sections[1].clauses.length).toBe(4);
  });

  it('a detail the document does not have is added with no value, so it shows as DATA REQUIRED until filled', () => {
    const t = templateOf(doc, 'section', 'General', { sectionId: 'S1' }, when)!;
    const r = applyTemplate(other, t, { sectionId: 'S1' });
    expect(r.doc.sections.map((s) => s.title)).toEqual(['First', 'General', 'Second']);
    expect(r.doc.info!.details).toEqual([{ id: 'D1', name: 'authority', value: 'RTA' }, { id: 'D2', name: 'Plot number', value: '' }]);
    expect(r.doc.sections[1].clauses[0].text).toBe('For plot {{detail.D2}}.');
    expect(specView(r.doc, sampleProject).missing.map((m) => m.label)).toEqual(['Plot number']);
  });

  it('a whole specification replaces the sections, title and page setup, and keeps the document\'s own information', () => {
    const t = templateOf(doc, 'spec', 'Office standard', {}, when)!;
    const r = applyTemplate({ ...other, setup: { paper: 'A3' } }, t);
    expect(r.doc.title).toBe('Electrical specification');
    expect(r.doc.setup).toEqual({ watermark: 'DRAFT' });
    expect(r.doc.sections.map((s) => s.title)).toEqual(['General', 'Switchgear']);
    expect(r.doc.info!.number).toBe('X-9');
    expect(r.doc.info!.details!.map((d) => d.name)).toEqual(['authority', 'Plot number']);
    expect(r.doc.sections[1].clauses[1].text).toContain('{{detail.D1}}'); // Authority → the document's own "authority"
  });

  it('a whole specification template carries the document style', () => {
    const styledDoc: SpecDoc = { ...doc, setup: { ...doc.setup, style: { font: 'Cambria', textPt: 11, title: 'capitals-line', tableHead: 'grey' } } };
    const t = templateOf(styledDoc, 'spec', 'Styled office', {}, when)!;
    expect(t.setup?.style).toEqual({ font: 'Cambria', textPt: 11, title: 'capitals-line', tableHead: 'grey' });
    saveTemplates([t]);
    expect(loadTemplates()[0].setup?.style).toEqual({ font: 'Cambria', textPt: 11, title: 'capitals-line', tableHead: 'grey' });
    const applied = applyTemplate(other, t).doc;
    expect(applied.setup?.style).toEqual({ font: 'Cambria', textPt: 11, title: 'capitals-line', tableHead: 'grey' });
  });
});

describe('specification templates — the library and the file', () => {
  beforeEach(() => localStorage.clear());

  it('is one of the synced libraries, and reads back what it saved; anything else in storage is ignored', () => {
    expect(LIBRARY_KEYS).toContain(SPEC_TEMPLATES_KEY);
    const t = templateOf(doc, 'section', 'Switchgear', { sectionId: 'S2' }, when)!;
    expect(saveTemplates([t])).toBe(true);
    expect(loadTemplates()).toEqual([t]);
    localStorage.setItem(SPEC_TEMPLATES_KEY, JSON.stringify([t, { id: 'x', name: 'bad', kind: 'section', sections: [{ id: 'S', title: 't', clauses: [{ id: 'C', kind: 'nonsense', text: '' }] }] }, 7]));
    expect(loadTemplates()).toEqual([t]);
    localStorage.setItem(SPEC_TEMPLATES_KEY, '{not json');
    expect(loadTemplates()).toEqual([]);
  });

  it('a specification saved as a file opens again the same; other files are refused', () => {
    expect(specFromFileText(specFileText(doc))).toEqual(doc);
    expect(specFromFileText(specFileText(starterSpec()))).toEqual(starterSpec());
    expect(specFromFileText('{"format":"lvds-specification","spec":{"title":"x","sections":[]}}')).toBeUndefined();
    expect(specFromFileText(JSON.stringify({ spec: doc }))).toBeUndefined();
    expect(specFromFileText('hello')).toBeUndefined();
    expect(isSpecDoc({ title: 'x', sections: [{ id: 'S1', title: 'a', clauses: [{ id: 'C1', kind: 'table', text: '' }] }] })).toBe(false); // a table with no rows
    for (const params of ['x', [null], [{ id: 'P1', name: 'Outdoor', value: 50 }]]) expect(isSpecDoc({ title: 'x', sections: [{ id: 'S1', title: 'a', clauses: [] }], params })).toBe(false);
    expect(isSpecDoc({ title: 'x', sections: [{ id: 'S1', title: 'a', clauses: [] }], params: [{ id: 'P1', name: 'Outdoor', value: '50', unit: '°C' }] })).toBe(true);
  });
});

describe('specification templates — live schedules', () => {
  const live: SpecDoc = { title: 'S', sections: [{ id: 'S1', title: 'Boards', included: true, clauses: [
    { id: 'C1', kind: 'table', text: 'Boards', schedule: { kind: 'boards', boardIds: ['MDB-1'] } }, { id: 'C2', kind: 'table', text: 'Finishes', schedule: { kind: 'sheet', sheetId: 'SH1', sheetName: 'Finishes' } }] }] };

  it('a template keeps the kind and the sheet’s name, not the project’s boards or sheet id', () => {
    for (const kind of ['section', 'spec'] as const) {
      expect(templateOf(live, kind, 'T', { sectionId: 'S1' }, when)!.sections[0].clauses.map((c) => c.schedule)).toEqual([{ kind: 'boards' }, { kind: 'sheet', sheetName: 'Finishes' }]);
    }
    const t = templateOf(live, 'section', 'T', { sectionId: 'S1' }, when)!;
    saveTemplates([t]);
    expect(loadTemplates()).toHaveLength(1);
    expect(applyTemplate(doc, t, { sectionId: 'S1' }).doc.sections[1].clauses[0].schedule).toEqual({ kind: 'boards' });
  });

  it('a file keeps the chosen boards, and a sheet by its name only; a schedule of no known kind is refused', () => {
    expect(specFromFileText(specFileText(live))!.sections[0].clauses.map((c) => c.schedule)).toEqual([{ kind: 'boards', boardIds: ['MDB-1'] }, { kind: 'sheet', sheetName: 'Finishes' }]);
    expect(isSpecDoc({ ...live, sections: [{ ...live.sections[0], clauses: [{ id: 'C1', kind: 'table', text: '', schedule: { kind: 'other' } }] }] })).toBe(false);
  });
});

describe('specification templates — formatting and bullets', () => {
  const formatted: SpecDoc = {
    title: 'Formatted', info: { details: [{ id: 'D1', name: 'Site', value: 'Plot 1' }] },
    sections: [{ id: 'S1', title: 'General', included: true, clauses: [
      { id: 'C1', kind: 'clause', text: 'For {{detail.D1}} copper.', bullet: true, align: 'justify', marks: [{ start: 18, end: 24, b: true, u: true }] }
    ] }]
  };

  it('a template and a specification file keep bullet, align and marks, and validate them', () => {
    const t = templateOf(formatted, 'section', 'Fmt', { sectionId: 'S1' }, when)!;
    expect(t.sections[0].clauses[0]).toMatchObject({ bullet: true, align: 'justify', marks: [{ start: 18, end: 24, b: true, u: true }] });
    saveTemplates([t]);
    expect(loadTemplates()).toEqual([t]);
    // Applying to a doc with 9 details remaps D1 -> D10 (1 char longer) and shifts marks accordingly
    const dest: SpecDoc = { title: 'Other', info: { details: Array.from({ length: 9 }, (_, i) => ({ id: `D${i + 1}`, name: `X${i + 1}`, value: 'v' })) }, sections: [{ id: 'S1', title: 'A', included: true, clauses: [] }] };
    const applied = applyTemplate(dest, t, { sectionId: 'S1' }).doc.sections[1].clauses[0];
    expect(applied.text).toBe('For {{detail.D10}} copper.');
    expect(applied.bullet).toBe(true);
    expect(applied.align).toBe('justify');
    expect(applied.marks).toEqual([{ start: 19, end: 25, b: true, u: true }]);
    // File round-trip and validation
    expect(specFromFileText(specFileText(formatted))).toEqual(formatted);
    expect(isSpecDoc({ ...formatted, sections: [{ ...formatted.sections[0], clauses: [{ id: 'C1', kind: 'clause', text: 'x', align: 'center' }] }] })).toBe(false);
    expect(isSpecDoc({ ...formatted, sections: [{ ...formatted.sections[0], clauses: [{ id: 'C1', kind: 'clause', text: 'x', bullet: 'yes' }] }] })).toBe(false);
    expect(isSpecDoc({ ...formatted, sections: [{ ...formatted.sections[0], clauses: [{ id: 'C1', kind: 'clause', text: 'x', marks: [{ start: 5, end: 2, b: true }] }] }] })).toBe(false);
  });
});

describe('specification templates — live clause references', () => {
  const withRefs: SpecDoc = {
    title: 'With refs',
    sections: [
      { id: 'S1', title: 'General', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'Outside clause.' }] },
      { id: 'S2', title: 'Boards', included: true, clauses: [
        { id: 'C2', kind: 'heading', text: 'MCCBs' },
        { id: 'C3', kind: 'clause', text: 'See {{ref.C4}}, {{ref.S2}}, {{ref.C1}} and {{ref.C1.no}} copper.', marks: [{ start: 57, end: 63, b: true }] },
        { id: 'C4', kind: 'clause', text: 'Back to {{ref.C2.no}}.' }
      ] }
    ]
  };

  it('templateOf rewrites outside references to ref.none (keeping .no) for clauses and section, preserving marks', () => {
    const clTpl = templateOf(withRefs, 'clauses', 'MCCB', { sectionId: 'S2', clauseId: 'C2' }, when)!;
    // For clauses: C4 is inside, S2 and C1 are outside
    expect(clTpl.sections[0].clauses[1].text).toBe('See {{ref.C4}}, {{ref.none}}, {{ref.none}} and {{ref.none.no}} copper.');
    const c3Text = clTpl.sections[0].clauses[1].text;
    const m = clTpl.sections[0].clauses[1].marks![0];
    expect(c3Text.slice(m.start, m.end)).toBe('copper');

    const secTpl = templateOf(withRefs, 'section', 'Boards', { sectionId: 'S2' }, when)!;
    // For section: C4 and S2 are inside, C1 is outside
    expect(secTpl.sections[0].clauses[1].text).toBe('See {{ref.C4}}, {{ref.S2}}, {{ref.none}} and {{ref.none.no}} copper.');

    const specTpl = templateOf(withRefs, 'spec', 'All', {}, when)!;
    expect(specTpl.sections[1].clauses[1].text).toBe(withRefs.sections[1].clauses[1].text);
  });

  it('applyTemplate remaps forward and backward internal refs to new ids, turns others to ref.none, and keeps marks on their words', () => {
    const secTpl = templateOf(withRefs, 'section', 'Boards', { sectionId: 'S2' }, when)!;
    const dest: SpecDoc = {
      title: 'Dest',
      sections: [{ id: 'S1', title: 'First', included: true, clauses: Array.from({ length: 8 }, (_, i) => ({ id: `C${i + 1}`, kind: 'clause' as const, text: `Line ${i + 1}.` })) }]
    };
    const r = applyTemplate(dest, secTpl, { sectionId: 'S1' });
    const sec = r.doc.sections[1];
    const [h, c3, c4] = sec.clauses;
    expect(c3.text).toBe(`See {{ref.${c4.id}}}, {{ref.${sec.id}}}, {{ref.none}} and {{ref.none.no}} copper.`);
    expect(c4.text).toBe(`Back to {{ref.${h.id}.no}}.`);
    const mark = c3.marks![0];
    expect(c3.text.slice(mark.start, mark.end)).toBe('copper');
    const v = specView(r.doc, sampleProject);
    expect(lineText(v.blocks[1].lines[1])).toBe('See clause 2.1.2, section 2, REFERENCE REQUIRED and REFERENCE REQUIRED copper.');
    expect(lineText(v.blocks[1].lines[2])).toBe('Back to 2.1.');

    // Whole spec template also remaps cross-section refs
    const specTpl = templateOf(withRefs, 'spec', 'All', {}, when)!;
    const appliedSpec = applyTemplate(dest, specTpl);
    const sv = specView(appliedSpec.doc, sampleProject);
    expect(lineText(sv.blocks[1].lines[1])).toBe('See clause 2.1.2, section 2, clause 1.1 and 1.1 copper.');
  });
});

describe('specification templates — design parameters', () => {
  const src: SpecDoc = {
    title: 'Design spec',
    params: [
      { id: 'P1', name: 'Maximum outdoor temperature', value: '50', unit: '°C' },
      { id: 'P2', name: 'Altitude above sea level', value: '200', unit: 'm' },
      { id: 'P3', name: 'Unused parameter', value: '99', unit: '%' }
    ],
    setup: { header: ['Site {{param.P2}}', '', '{{param.P9}}'], footer: ['{{param.P1}}', '', ''] },
    sections: [
      { id: 'S1', title: 'Site', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Rated for {{param.P1}} at {{param.P2}} and {{param.P9}} copper.', marks: [{ start: 10, end: 22, b: true }, { start: 56, end: 62, i: true }] }
      ] }
    ]
  };

  it('saves parameter names and units without values, skips unused ones, and rewrites unknown keys to param.none preserving marks', () => {
    const t = templateOf(src, 'section', 'Site', { sectionId: 'S1' }, when)!;
    expect(t.params).toEqual([
      { id: 'P1', name: 'Maximum outdoor temperature', unit: '°C' },
      { id: 'P2', name: 'Altitude above sea level', unit: 'm' }
    ]);
    expect(JSON.stringify(t)).not.toContain('"50"');
    expect(JSON.stringify(t)).not.toContain('Unused parameter');
    const c = t.sections[0].clauses[0];
    expect(c.text).toBe('Rated for {{param.P1}} at {{param.P2}} and {{param.none}} copper.');
    expect(c.text.slice(c.marks![0].start, c.marks![0].end)).toBe('{{param.P1}}');
    expect(c.text.slice(c.marks![1].start, c.marks![1].end)).toBe('copper');
  });

  it('matches by name across projects whose P1 differ, allocates free ids, remaps header/footer slots, and keeps marks on their words', () => {
    const specTpl = templateOf(src, 'spec', 'Full', {}, when)!;
    expect(specTpl.setup!.header).toEqual(['Site {{param.P2}}', '', '{{param.none}}']);

    // Destination project: P1 is Altitude (different from src's P1!), and P2 is already used in a revision so must not be reused
    const dest: SpecDoc = {
      title: 'Other project',
      params: [{ id: 'P1', name: 'altitude above sea level', value: '500', unit: 'm' }],
      revisions: [{ id: 'A', date: '2026-10-01', description: 'Issued', title: 'Other', sections: [], values: { 'param.P2': '80 %' } }],
      sections: [{ id: 'S1', title: 'Old', included: true, clauses: [] }]
    };
    const r = applyTemplate(dest, specTpl), id = r.doc.params![1].id;
    expect(['P1', 'P2']).not.toContain(id);
    // Altitude matched to P1; Max outdoor added under a new id with unit °C and empty value
    expect(r.doc.params).toEqual([
      { id: 'P1', name: 'altitude above sea level', value: '500', unit: 'm' },
      { id, name: 'Maximum outdoor temperature', value: '', unit: '°C' }
    ]);
    const c = r.doc.sections[0].clauses[0];
    expect(c.text).toBe(`Rated for {{param.${id}}} at {{param.P1}} and {{param.none}} copper.`);
    expect(c.text.slice(c.marks![0].start, c.marks![0].end)).toBe(`{{param.${id}}}`);
    expect(c.text.slice(c.marks![1].start, c.marks![1].end)).toBe('copper');
    expect(r.doc.setup!.header).toEqual(['Site {{param.P1}}', '', '{{param.none}}']);
    expect(r.doc.setup!.footer).toEqual([`{{param.${id}}}`, '', '']);

    // Shifting id length (P1 to six characters) keeps marks around and after the field aligned
    const many: SpecDoc = {
      title: 'Many',
      params: Array.from({ length: 9 }, (_, i) => ({ id: `P${i + 1}`, name: `Param ${i + 1}`, value: '1' })),
      sections: [{ id: 'S1', title: 'First', included: true, clauses: [] }]
    };
    const secTpl = templateOf(src, 'section', 'Site', { sectionId: 'S1' }, when)!;
    const appliedDoc = applyTemplate(many, secTpl, { sectionId: 'S1' }).doc, [a, z] = appliedDoc.params!.slice(-2).map((x) => x.id), applied = appliedDoc.sections[1].clauses[0];
    expect(applied.text).toBe(`Rated for {{param.${a}}} at {{param.${z}}} and {{param.none}} copper.`);
    expect(applied.text.slice(applied.marks![0].start, applied.marks![0].end)).toBe(`{{param.${a}}}`);
    expect(applied.text.slice(applied.marks![1].start, applied.marks![1].end)).toBe('copper');
  });
});

describe('specification templates and files — rich tables', () => {
  it('keeps widths, merges, cells, note and landscape across templates and .lvspec files, and ignores malformed optional parts on open', () => {
    const rich: SpecDoc = {
      title: 'Rich',
      sections: [{
        id: 'S1', title: 'Schedules', included: true,
        clauses: [{
          id: 'C1', kind: 'table', text: 'Boards', landscape: true,
          table: {
            rows: [['Board', 'Rating', 'IP'], ['MDB-1', '1600 A', ''], ['SMDB', '400 A', 'IP54']],
            widths: [30, 40, 30], merges: [[1, 1, 1, 2]], cells: { '1,1': { align: 'right', b: true } }, note: 'At 50 °C.'
          }
        }]
      }]
    };
    const fromFile = specFromFileText(specFileText(rich))!;
    expect(fromFile.sections[0].clauses[0]).toEqual(rich.sections[0].clauses[0]);

    const tpl = templateOf(rich, 'clauses', 'Boards', { sectionId: 'S1', clauseId: 'C1' }, when)!;
    const applied = applyTemplate({ title: 'Dest', sections: [{ id: 'S1', title: 'S', included: true, clauses: [] }] }, tpl, { sectionId: 'S1' });
    expect(applied.doc.sections[0].clauses[0]).toMatchObject({
      kind: 'table', landscape: true,
      table: rich.sections[0].clauses[0].table
    });

    // Malformed optional parts in a file open cleanly and bad parts are ignored
    const corrupt = JSON.stringify({
      format: 'lvds-specification', version: 1,
      spec: {
        title: 'Corrupt',
        sections: [{
          id: 'S1', title: 'S', included: true,
          clauses: [{
            id: 'C1', kind: 'table', text: 'T', landscape: 'yes',
            table: {
              rows: [['A', 'B'], ['1', '2']],
              widths: ['bad', -1],
              merges: [[0, 0, 2, 1], [9, 9, 2, 2]],
              cells: { '9,9': { align: 'right' }, '1,0': { align: 'right' } },
              note: 999
            }
          }]
        }]
      }
    });
    const opened = specFromFileText(corrupt)!;
    expect(opened).toBeDefined();
    expect(opened.sections[0].clauses[0].landscape).toBeUndefined();
    expect(opened.sections[0].clauses[0].table).toEqual({ rows: [['A', 'B'], ['1', '2']], cells: { '1,0': { align: 'right' } } });
  });
});
