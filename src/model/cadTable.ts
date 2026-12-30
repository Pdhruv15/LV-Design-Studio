import { buildingInfoOf } from '../calc/building';
import { trayPlanOf } from '../calc/cableTray';
import type { Project, SketchItem } from '../types';
import { drawnTable } from './cadLengthTools';
import { floorLabel, floorList, type LevelRef } from './levels';
import { luminaireSchedule } from './luminaireSchedule';
import { sketchOf, withSketchItems } from './cadSketch';

/** Design CAD → Annotate → Tables (TABLE, TB, DTABLE, TABLEUPDATE): blank tables typed by hand, and live project-data
 * tables (Luminaire schedule, DB load summary, Cable schedule, Tray schedule, Room schedule) drawn as lines and texts
 * on LV-ANNO so they print and save to DXF / DWG natively. Every line and text of a project-data table carries
 * `SketchItem.dtable` so TABLEUPDATE refreshes it in place in one undo step. */

type Pt = [number, number];
type Item = Omit<SketchItem, 'id'>;

export type DataTableKind = 'luminaires' | 'boards' | 'cables' | 'trays' | 'rooms';
export type TableSource = 'blank' | DataTableKind;
export type TableScope = 'all' | 'level';

export const DATA_TABLE_KINDS: readonly { id: DataTableKind; label: string; heading: string }[] = [
  { id: 'luminaires', label: 'Luminaire schedule', heading: 'Luminaire schedule' },
  { id: 'boards', label: 'DB load summary', heading: 'DB load summary' },
  { id: 'cables', label: 'Cable schedule', heading: 'Cable schedule' },
  { id: 'trays', label: 'Tray schedule', heading: 'Tray schedule' },
  { id: 'rooms', label: 'Room schedule', heading: 'Room schedule' }
];

export interface TableSpec {
  source?: TableSource;
  scope?: TableScope;
  rows: number;
  cols: number;
  heading: string;
}

export const TABLE_DEFAULT: TableSpec = { source: 'blank', scope: 'all', rows: 3, cols: 3, heading: 'Table' };
export const TABLE_MAX = { rows: 100, cols: 20 } as const;
/** A cell's place-holder text, until it is edited. */
export const TABLE_BLANK = '-';

/** The dialog's rows and columns as typed: whole numbers from 1 up to TABLE_MAX, or undefined. */
export function tableCount(raw: string, max: number): number | undefined {
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= 1 && n <= max ? n : undefined;
}

/** The table's lines and texts, its top left corner at `at`, text `h` high; each column at least 10 × h wide. */
export function typedTable(spec: TableSpec, at: Pt, h: number, layer: string): Item[] {
  const head = Array.from({ length: spec.cols }, (_, i) => `Column ${i + 1}`);
  const rows = Array.from({ length: spec.rows }, () => head.map(() => TABLE_BLANK));
  return drawnTable(spec.heading.trim(), head, rows, at, h, layer, 10 * h);
}

const fmt1 = (n: number) => (Number.isFinite(n) ? (Math.round(n * 10) / 10).toFixed(1) : '-');
const fmt0 = (n: number) => (Number.isFinite(n) ? String(Math.round(n)) : '-');

/** Builds the heading, header row and body rows for a project-data CAD table. */
export function dataTableContent(
  p: Project,
  kind: DataTableKind,
  scope: TableScope = 'all',
  level?: LevelRef,
  headingOverride?: string
): { heading: string; head: string[]; rows: string[][] } {
  const meta = DATA_TABLE_KINDS.find((k) => k.id === kind)!;
  const info = buildingInfoOf(p);
  const floors = floorList(info);
  const levelLabelOf = (bId?: string, lId?: string) => {
    if (!lId) return '-';
    const f = floors.find((x) => (!bId || x.ref.building === bId) && x.ref.level === lId);
    return f ? floorLabel(info, f) : lId;
  };
  const levelName = level ? levelLabelOf(level.building, level.level) : undefined;
  const baseHeading = headingOverride?.trim() || (scope === 'level' && levelName ? `${meta.heading} — ${levelName}` : meta.heading);

  if (kind === 'luminaires') {
    const list = luminaireSchedule(p).filter((t) => scope !== 'level' || !levelName || t.levels.includes(levelName));
    const head = ['Code', 'Description', 'W', 'lm', 'Qty', 'Levels'];
    const rows = list.map((t) => [
      t.code,
      t.description.length > 48 ? `${t.description.slice(0, 45)}...` : t.description,
      t.watts !== undefined ? fmt0(t.watts) : '-',
      t.lumens !== undefined ? fmt0(t.lumens) : '-',
      String(t.count),
      t.levels.join(', ') || '-'
    ]);
    return { heading: baseHeading, head, rows: rows.length ? rows : [['-', 'No luminaires placed', '-', '-', '0', '-']] };
  }

  if (kind === 'boards') {
    const boards = p.boards.filter((b) => scope !== 'level' || !level || (b.level?.building === level.building && b.level?.level === level.level));
    const head = ['Board', 'Kind', 'Level', 'Circuits', 'TCL (kW)', 'MD (kW)', 'Rating (A)'];
    const rows = boards.map((b) => {
      const fds = p.feeders.filter((f) => f.boardId === b.id && !f.existing);
      const tcl = fds.reduce((s, f) => s + (f.loadKw || 0), 0);
      const md = fds.reduce((s, f) => s + (f.loadKw || 0) * (f.demandFactor ?? 1), 0);
      return [
        b.name || b.id,
        b.kind ?? 'DB',
        b.level ? levelLabelOf(b.level.building, b.level.level) : '-',
        String(fds.length),
        fmt1(tcl),
        fmt1(md),
        b.ratedCurrentA ? fmt0(b.ratedCurrentA) : '-'
      ];
    });
    return { heading: baseHeading, head, rows: rows.length ? rows : [['-', 'No boards', '-', '0', '0.0', '0.0', '-']] };
  }

  if (kind === 'cables') {
    const boardMap = new Map(p.boards.map((b) => [b.id, b]));
    const fds = p.feeders.filter((f) => {
      if (f.existing) return false;
      if (scope !== 'level' || !level) return true;
      const b = boardMap.get(f.boardId);
      return !!b && b.level?.building === level.building && b.level?.level === level.level;
    });
    const head = ['Circuit', 'Board', 'Cable', 'Breaker', 'Length (m)', 'Load (kW)'];
    const rows = fds.map((f) => {
      const b = boardMap.get(f.boardId);
      const par = f.parallel && f.parallel > 1 ? `${f.parallel}x` : '';
      const cable = f.busduct ? 'Busduct' : `${par}${f.cores}C x ${f.cableCsaMm2} mm2`;
      return [
        f.name || f.id,
        b?.name || f.boardId,
        cable,
        f.breakerRatingA ? `${f.breakerRatingA} A` : '-',
        fmt1(f.lengthM),
        fmt1(f.loadKw)
      ];
    });
    return { heading: baseHeading, head, rows: rows.length ? rows : [['-', 'No circuits', '-', '-', '0.0', '0.0']] };
  }

  if (kind === 'trays') {
    const plan = trayPlanOf(p);
    const head = ['Route', 'From / To', 'Width (mm)', 'Length (m)', 'Bends', 'Tees'];
    const rows = plan.routes.map((r) => [
      r.name || r.id,
      [r.from, r.to].filter(Boolean).join(' -> ') || '-',
      r.widthMm ? fmt0(r.widthMm) : '-',
      fmt1(r.lengthM ?? 0),
      String(r.fittings?.bends ?? 0),
      String(r.fittings?.tees ?? 0)
    ]);
    return { heading: baseHeading, head, rows: rows.length ? rows : [['-', 'No tray routes', '-', '0.0', '0', '0']] };
  }

  // rooms
  const rooms = info.rooms.filter((r) => scope !== 'level' || !level || (r.buildingId === level.building && r.levelId === level.level));
  const typeLabel = (id: string) => info.roomTypes?.find((t) => t.id === id)?.label ?? id;
  const head = ['Room', 'Type', 'Area (m2)', 'Level'];
  const rows = rooms.map((r) => [
    r.name || r.id,
    typeLabel(r.type),
    fmt1(r.areaM2),
    levelLabelOf(r.buildingId, r.levelId)
  ]);
  return { heading: baseHeading, head, rows: rows.length ? rows : [['-', 'No rooms', '0.0', '-']] };
}

/** Next unique data-table id on this drawing (DT1, DT2…). */
export function nextDataTableId(items: readonly SketchItem[]): string {
  const max = items.reduce((m, it) => Math.max(m, Number(/^DT(\d+)$/.exec(it.dtable?.id ?? '')?.[1] ?? 0)), 0);
  return `DT${max + 1}`;
}

/** Builds the drawn lines and texts for a live project-data table, tagged with `dtable` for TABLEUPDATE. */
export function dataTableItems(
  p: Project,
  kind: DataTableKind,
  at: Pt,
  h: number,
  layer: string,
  opts: { id: string; scope?: TableScope; level?: LevelRef; heading?: string }
): { items: Item[]; rows: number; cols: number } {
  const scope = opts.scope ?? 'all';
  const content = dataTableContent(p, kind, scope, opts.level, opts.heading);
  const tag: NonNullable<SketchItem['dtable']> = {
    id: opts.id,
    kind,
    at: [at[0], at[1]],
    h,
    scope,
    ...(opts.heading?.trim() ? { heading: opts.heading.trim() } : {})
  };
  const raw = drawnTable(content.heading, content.head, content.rows, at, h, layer, 6 * h);
  return { items: raw.map((it) => ({ ...it, dtable: tag })), rows: content.rows.length, cols: content.head.length };
}

/** TABLEUPDATE: regenerates every project-data table on `file` from the latest project data in one undo step. */
export function refreshDataTables(p: Project, file: string, level?: LevelRef): { project: Project; tables: number } {
  const before = sketchOf(p, file);
  const groups = new Map<string, { meta: NonNullable<SketchItem['dtable']>; layer: string }>();
  for (const it of before) {
    if (it.dtable && it.dtable.kind !== 'blank' && !groups.has(it.dtable.id)) groups.set(it.dtable.id, { meta: it.dtable, layer: it.layer });
  }
  if (!groups.size) return { project: p, tables: 0 };

  let nextNum = (p.cadSketch ?? []).flatMap((s) => s.items).reduce((m, it) => Math.max(m, Number(/^S(\d+)$/.exec(it.id)?.[1] ?? 0)), 0);
  const kept = before.filter((it) => !it.dtable || it.dtable.kind === 'blank');
  const added: SketchItem[] = [];
  for (const [, { meta, layer }] of groups) {
    const built = dataTableItems(p, meta.kind as DataTableKind, meta.at, meta.h, layer, { id: meta.id, scope: meta.scope, level, heading: meta.heading });
    for (const it of built.items) added.push({ ...it, id: `S${++nextNum}` } as SketchItem);
  }
  return { project: withSketchItems(p, file, [...kept, ...added]), tables: groups.size };
}

/** Parses the DTABLE command-line category choice. */
export function parseDataTableKind(raw: string): DataTableKind | undefined {
  const t = raw.trim().toLowerCase();
  if (!t || t === 'l' || t === 'lum' || t === 'luminaires' || t === 'luminaire') return 'luminaires';
  if (t === 'b' || t === 'db' || t === 'board' || t === 'boards') return 'boards';
  if (t === 'c' || t === 'cab' || t === 'cable' || t === 'cables') return 'cables';
  if (t === 't' || t === 'tray' || t === 'trays') return 'trays';
  if (t === 'r' || t === 'room' || t === 'rooms') return 'rooms';
  return undefined;
}
