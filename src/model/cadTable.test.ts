import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Project } from '../types';
import { addSketch, sketchOf } from './cadSketch';
import {
  DATA_TABLE_KINDS,
  TABLE_BLANK,
  TABLE_DEFAULT,
  TABLE_MAX,
  dataTableContent,
  dataTableItems,
  nextDataTableId,
  parseDataTableKind,
  refreshDataTables,
  tableCount,
  typedTable
} from './cadTable';

const FILE = 'plan-gf.dxf';

describe('cadTable', () => {
  it('validates whole-number rows and columns within TABLE_MAX', () => {
    expect(tableCount('3', TABLE_MAX.rows)).toBe(3);
    expect(tableCount('0', TABLE_MAX.rows)).toBeUndefined();
    expect(tableCount('101', TABLE_MAX.rows)).toBeUndefined();
    expect(tableCount('2.5', TABLE_MAX.cols)).toBeUndefined();
  });

  it('draws a manual blank table with heading, column headers and placeholder cells', () => {
    const items = typedTable(TABLE_DEFAULT, [0, 0], 0.25, 'LV-ANNO');
    const texts = items.filter((it) => it.kind === 'text').map((it) => it.text);
    expect(texts).toEqual(['Table', 'Column 1', 'Column 2', 'Column 3', ...Array(9).fill(TABLE_BLANK)]);
  });

  it('builds project-data table rows for all five data sources', () => {
    const p: Project = structuredClone(sampleProject);
    for (const k of DATA_TABLE_KINDS) {
      const c = dataTableContent(p, k.id);
      expect(c.heading).toBe(k.heading);
      expect(c.head.length).toBeGreaterThanOrEqual(4);
      expect(c.rows.length).toBeGreaterThanOrEqual(1);
    }
    const boards = dataTableContent(p, 'boards');
    expect(boards.rows.some((r) => r[0] === p.boards[0].name)).toBe(true);
    const cables = dataTableContent(p, 'cables');
    expect(cables.rows.length).toBeGreaterThan(0);
  });

  it('tags project-data table items with dtable and refreshes them in place via refreshDataTables', () => {
    let p: Project = structuredClone(sampleProject);
    const id = nextDataTableId(sketchOf(p, FILE));
    expect(id).toBe('DT1');
    const built = dataTableItems(p, 'boards', [10, 20], 0.25, 'LV-ANNO', { id });
    for (const it of built.items) p = addSketch(p, FILE, it).project;

    const beforeTexts = sketchOf(p, FILE).filter((it) => it.kind === 'text').map((it) => it.text);
    expect(beforeTexts).toContain(p.boards[0].name);

    // Rename the first board and refresh the data table on the drawing.
    const renamed: Project = {
      ...p,
      boards: p.boards.map((b, i) => (i === 0 ? { ...b, name: 'MDB-UPDATED' } : b))
    };
    const r = refreshDataTables(renamed, FILE);
    expect(r.tables).toBe(1);
    const afterTexts = sketchOf(r.project, FILE).filter((it) => it.kind === 'text').map((it) => it.text);
    expect(afterTexts).toContain('MDB-UPDATED');
    expect(afterTexts).not.toContain(p.boards[0].name);
  });

  it('leaves a table typed by hand as it is on refresh, beside a project-data table', () => {
    let p: Project = structuredClone(sampleProject);
    const cell = { kind: 'text' as const, layer: 'LV-ANNO', pts: [[0, 0] as [number, number]], text: 'typed', h: 0.25, dtable: { id: 'DT1', kind: 'blank' as const, at: [0, 0] as [number, number], h: 0.25 } };
    p = addSketch(p, FILE, cell).project;
    expect(refreshDataTables(p, FILE).tables).toBe(0);
    for (const it of dataTableItems(p, 'boards', [10, 20], 0.25, 'LV-ANNO', { id: nextDataTableId(sketchOf(p, FILE)) }).items) p = addSketch(p, FILE, it).project;
    const r = refreshDataTables(p, FILE);
    expect(r.tables).toBe(1);
    expect(sketchOf(r.project, FILE).filter((it) => it.text === 'typed')).toHaveLength(1);
  });

  it('parses DTABLE command-line category names', () => {
    expect(parseDataTableKind('')).toBe('luminaires');
    expect(parseDataTableKind('B')).toBe('boards');
    expect(parseDataTableKind('Cables')).toBe('cables');
    expect(parseDataTableKind('T')).toBe('trays');
    expect(parseDataTableKind('Rooms')).toBe('rooms');
    expect(parseDataTableKind('nope')).toBeUndefined();
  });
});
