import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { columnClass, Figure, fig } from './report';
import { tableHtml, type Table } from './studyReport';
import { printDoc } from './printDoc';
import { PRINT_BASE_CSS } from './printStyles';
import { worksheetHtml } from './sheetPdf';
import { buildFormWorkbook } from './formWorkbook';

const cls = (header: string, ...cells: unknown[]) => columnClass(header, cells.map((c) => [c]), 0);

describe('how a printed column is set', () => {
  it('numbers right: figures, signed and percent text, and a number with a note after it', () => {
    expect(cls('Ib (A)', fig.current(350), fig.current(43.7))).toBe('n');
    expect(cls('X/R', '5.0', '0.6')).toBe('n');
    expect(cls('Terminal rise (%)', '+0.55', '−2.45')).toBe('n');
    expect(cls('Disconnection', '< 0.1 s')).toBe('n');
    expect(cls('Ref', '28', '6', '8 *')).toBe('n');
    expect(cls('Max Zs (Ω)', fig.ratio(0.05), '> 500 (RCD)', '—')).toBe('n');
  });
  it('short codes centred, by their heading; a long text under it stays left', () => {
    expect(cls('Phase', 'R', 'Y')).toBe('c');
    expect(cls('Result', { v: 'PASS', s: 'ok' }, { v: 'WARNING', s: 'warn' })).toBe('c');
    expect(cls('Section', '3', '10')).toBe('c');
    expect(cls('Result', '9 pass · 0 warning · 0 fail')).toBe('');
  });
  it('references and cable sizes left and unbroken, names free to wrap', () => {
    expect(cls('From', 'SMDB-GF', 'MDB-1')).toBe('nw');
    expect(cls('Cores × size', '2 × 4C × 150 mm²', '4C × 6 mm²')).toBe('nw');
    expect(cls('To', 'SMDB-GF', 'VRF outdoor unit (3-phase)')).toBe('');
    expect(cls('Remarks', '', '—')).toBe('');
  });
  it('a very long reference may still wrap, so it cannot push a table off the page', () => {
    expect(cls('Ref', 'DB-GROUND-FLOOR-EAST-WING-01')).toBe('');
  });
  it('one setting for the whole column of a study table', () => {
    const t = { title: '', headers: ['Circuit', 'Max Zs (Ω)'], rows: [['C-1', fig.ratio(0.05)], ['C-2', '> 500 (RCD)']] } as unknown as Table;
    expect(t.rows[0][1]).toBeInstanceOf(Figure);
    const html = tableHtml(t);
    expect(html.match(/<td class="n">/g)).toHaveLength(2);
    expect(html.match(/<td class="nw">/g)).toHaveLength(2);
  });
});

describe('table styles shared by the PDF reports', () => {
  it('centres headings and sets every cell in the middle of its row', () => {
    const doc = printDoc(sampleProject, { title: 'T', headRight: 'H', footer: 'F', body: '' });
    for (const css of [PRINT_BASE_CSS, doc]) expect(css).toMatch(/thead th, thead th\.n \{ text-align: center !important; vertical-align: middle/);
    expect(PRINT_BASE_CSS).not.toMatch(/th, td \{[^}]*vertical-align: top/);
    expect(doc).not.toMatch(/(\.grid td|table\.b td) \{[^}]*vertical-align: top/);
  });
  it('repeats the heading rows of an authority form on every page and never splits a word', () => {
    const ws = buildFormWorkbook(sampleProject).worksheets[1];
    const html = worksheetHtml(ws);
    const head = html.slice(html.indexOf('<thead>'), html.indexOf('</thead>'));
    expect(head).toContain('REMARKS');
    expect(html.match(/<tr>/g)!.length).toBe(ws.rowCount);
  });
  it('gives a row of rotated headings the height set in the sheet', () => {
    const ws = buildFormWorkbook(sampleProject).worksheets.find((w) => /EX\.FAN/.test(worksheetHtml(w)))!;
    expect(worksheetHtml(ws)).toMatch(/<tr style="height:50pt">(?:(?!<\/tr>).)*class="v"[^>]*>EX\.FAN/);
  });
});

describe('lines of a form in the PDF', () => {
  const ws = buildFormWorkbook(sampleProject, { boardIds: ['DB-GF1'], forms: ['db'] }).worksheets[0];
  const rows = worksheetHtml(ws).match(/<tr[\s\S]*?<\/tr>/g)!;
  it('an empty cell of the PROJECT row has only the outer frame line above it', () => {
    const empty = rows[0].match(/<td[^>]*><\/td>/g)!;
    expect(empty.length).toBeGreaterThan(5);
    for (const td of empty) {
      expect(td).toContain('border-right:none;border-bottom:none;border-left:none;');
      expect(td).not.toContain('border-top:none');
    }
  });
  it('a merged cell keeps its frame line on the right, and the column headings keep all four lines', () => {
    const location = rows[0].match(/<td[^>]*>LOCATION OF DB/)![0];
    expect(location).not.toContain('border-right:none');
    expect(location).toContain('border-left:none');
    for (const td of rows[3].match(/<td[^>]*>/g)!) expect(td).not.toContain('none');
  });
});
