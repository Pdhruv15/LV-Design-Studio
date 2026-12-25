import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { readFileSync } from 'node:fs';
import { PLAIN_CSS, REPORT_CSS } from './report';
import { REPORT_DOC_CSS } from './reportFrame';
import { printDoc } from './printDoc';
import { PRINT_BASE_CSS, statusSpan } from './printStyles';
import { printDocs } from '../../tests/fixtures/printDocs';

const colours = (html: string) => [...new Set(html.match(/#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/gi) ?? [])];
const grey = (h: string) => {
  const x = h.length === 4 ? h.slice(1).split('').map((c) => c + c) : [h.slice(1, 3), h.slice(3, 5), h.slice(5, 7)];
  return x.every((c) => c.toLowerCase() === x[0].toLowerCase());
};

describe('shared print styles', () => {
  it('are black and white, with every token filled in', () => {
    for (const css of [PRINT_BASE_CSS, REPORT_CSS, REPORT_DOC_CSS, PLAIN_CSS]) {
      expect(colours(css).filter((c) => !grey(c))).toEqual([]);
      expect(css).not.toContain('${');
    }
  });

  it('boxes a FAIL round the word, not the whole cell, and provides right-aligned tabular-nums', () => {
    expect(statusSpan('FAIL')).toBe('<span class="st">FAIL</span>');
    expect(PRINT_BASE_CSS).toMatch(/\.bad > \.st \{ border:/);
    expect(PRINT_BASE_CSS).toContain('font-variant-numeric: tabular-nums');
  });

  it('draws full-width table edges inside the printable area', () => {
    // A hairline kept free on the right, not a shadow: a shadow also boxed the empty foot of a page a table breaks over.
    const doc = printDoc(sampleProject, { title: 'T', headRight: 'H', footer: 'F', body: '<table class="b"></table>' });
    for (const css of [PRINT_BASE_CSS, doc]) {
      expect(css).toMatch(/body \{[^}]*margin: 0 0\.6pt 0 0/);
      expect(css).not.toContain('box-shadow');
    }
  });
});

describe('every PDF document is black and white', () => {
  const docs = printDocs();
  for (const [name, html] of Object.entries(docs)) {
    it(`${name}: no colour and no unfilled tokens`, () => {
      expect(colours(html).filter((c) => !grey(c))).toEqual([]);
      expect(html).not.toContain('${');
    });
  }

  it('prints the running header / footer in the report font with company left, project · title right and doc · rev · date / Page X of Y', () => {
    const html = printDoc(sampleProject, { title: 'T', headRight: 'H', docNo: 'E-001', date: '2026-10-15', body: '' });
    expect(html).toMatch(/@top-left \{ content: "Demo Engineering Consultants";/);
    expect(html).toMatch(/@top-right \{ content: "Demonstration Project — Not for Construction {3}· {3}H";[^}]*font: 7\.5pt Arial/);
    expect(html).toMatch(/@bottom-left \{ content: "E-001 · 15 Oct 2026";/);
    expect(html).toMatch(/@bottom-right \{ content: "Page " counter\(page\) " of " counter\(pages\);/);
  });

  it('standard reports carry unified running header/footer, break hygiene and no internal clutter', () => {
    const framed = ['calculation-report', 'technical-review', 'clarification', 'project-summary', 'pfc-calculation',
      'containment', 'ups', 'solar-pv', 'cable-tray', 'cable-schedule', 'issue-package-cover', 'drawing-register', 'drawing-transmittal'];
    for (const name of framed) {
      const html = docs[name];
      expect(html, `${name}: page counter`).toContain('"Page " counter(page) " of " counter(pages)');
      expect(html, `${name}: top-right header`).toMatch(/@top-right \{ content: "[^"]*Demonstration Project/);
      expect(html, `${name}: repeating thead`).toContain('table-header-group');
      expect(html, `${name}: row break hygiene`).toContain('break-inside: avoid');
    }
    const clutter = [
      /Project ID/i, /file format version/i, /LV Design Studio/i, /built-in calculation engine/i,
      /\(Project → Brief\)/, /\(Reports → Study reports → Output\)/, /\(Revisions → Issue revision\)/,
      /\(BOM \/ Cost → Revisions\)/, /\(Design → Load assessment\)/, /\(1 Concept →/,
      /\(Rules\.xlsx\)/, /Cables\.xlsx/, /PVsyst/, /Nothing in scope\./, /No comments recorded\./
    ];
    for (const [name, html] of Object.entries(docs)) {
      const text = html.replace(/<style[\s\S]*?<\/style>/g, '');
      for (const re of clutter) expect(text, `${name} should not match ${re}`).not.toMatch(re);
    }
  });

  // Builders the fixture does not construct: their print styles, read from the source.
  it.each([['buildingSummary.ts', 'src/docs/buildingSummary.ts'], ['EnclosureSizing.tsx (PDF style)', 'src/components/EnclosureSizing.tsx']])('%s', (_, file) => {
    const src = readFileSync(file, 'utf-8');
    const css = file.endsWith('.tsx') ? src.slice(src.indexOf('async function exportSheet()'), src.indexOf('</style>', src.indexOf('async function exportSheet()'))) : src;
    expect(colours(css).filter((c) => !grey(c))).toEqual([]);
  });
});
