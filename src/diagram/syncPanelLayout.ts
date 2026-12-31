import type { Project } from '../types';
import { syncSets, type SyncCubicleRow, type SyncPanelResult, type SyncSet } from '../calc/mvSyncPanel';
import { mvSourcesOf, stepUpOf } from '../calc/mvSources';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { textWidth } from './panelLabels';

/** Rows of the sync panel single line (px): incomers and bus VTs above the busbar, outgoing feeders and spares below. */
export const SYNC_ROWS = { gen: 64, tx: 136, upCb: 235, name: 294, bus: 316, downCb: 381, downEnd: 486, to: 518, key: 538, height: 574 } as const;

/** Room between a bus section or riser cubicle's texts and its outline. */
export const SYNC_FRAME = 10;
const GAP = 26;
const BETWEEN = 10;
const EDGE = 30;

/** One cubicle's column: its line at `x`, with room for its texts from x − left to x + right. */
export interface SyncColumn {
  row: SyncCubicleRow;
  x: number;
  left: number;
  right: number;
  up: boolean;
  rating: string;
  /** Current and CT ratio (with the VT ratio on an outgoing feeder). */
  meter: string;
  cable: string;
  gen?: { label: string; rating: string; ratio?: string; off: boolean };
  /** Outgoing feeder: what it goes to, drawn as a transformer when the load is named as one. */
  to?: { text: string; sub?: string; transformer: boolean };
  interlock?: { text: string; width: number };
}

export interface SyncBus {
  section: 'A' | 'B';
  x1: number;
  x2: number;
  label: string;
  labelX: number;
  labelY: number;
}

export interface SyncCoupler {
  breaker?: { row: SyncCubicleRow; x: number; rating: string; ct: string; position: string; half: number };
  riser?: { row: SyncCubicleRow; x: number; half: number };
  x1: number;
  x2: number;
}

export interface SyncPanelGeom {
  title: string;
  width: number;
  columns: SyncColumn[];
  buses: SyncBus[];
  coupler?: SyncCoupler;
}

const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');
const ratingOf = (r: SyncCubicleRow) => join(r.breakerA !== undefined && `${fmtUpTo(r.breakerA, 0)} A`, r.breakerKa !== undefined && `${fmtUpTo(r.breakerKa, 1)} kA`);
const ctOf = (r: SyncCubicleRow) => (r.ctPrimaryA !== undefined ? `CT ${fmtUpTo(r.ctPrimaryA, 0)}/${r.ctSecondaryA ?? 1}` : '');
const cableOf = (r: SyncCubicleRow) => (r.cableMm2 === undefined ? '' : join(
  `3C × ${fmtUpTo(r.cableMm2, 1)} mm² ${r.cableMetal === 'al' ? 'Al' : 'Cu'}`,
  r.cubicle.lengthM !== undefined && `${fmtUpTo(r.cubicle.lengthM, 1)} m`
));

/** Where every cubicle of a sync panel stands on its single line, worked out from the rows of the schedule. */
export function syncPanelGeom(project: Pick<Project, 'gridSources' | 'mvSources'>, result: SyncPanelResult): SyncPanelGeom {
  const kv = result.kv !== undefined ? fmtUpTo(result.kv, 2) : undefined;
  const vtText = `VT ${kv ?? '11'}/0.11`;
  const sets = new Map(syncSets(project, result.panel.gridSourceId).map((s) => [s.key, s]));

  const genOf = (set: SyncSet | undefined): SyncColumn['gen'] => {
    if (!set) return undefined;
    const source = mvSourcesOf(project).find((s) => s.id === set.sourceId);
    const step = source && stepUpOf(source);
    const lv = step ? fmtUpTo(step.lvKv, 3) : undefined;
    const volts = lv ?? kv;
    return {
      label: join(set.label, set.off ? 'Out of service' : set.standby && 'Standby set'),
      rating: join(`${fmt(set.kva, 0)} kVA`, volts !== undefined && `${volts} kV`),
      ratio: lv && `${lv} / ${kv ?? '—'} kV`,
      off: set.off
    };
  };

  const measure = (row: SyncCubicleRow): SyncColumn => {
    const c = row.cubicle;
    const rating = ratingOf(row);
    const cable = cableOf(row);
    const current = row.currentA !== undefined && `${fmt(row.currentA, 1)} A`;
    const base = { row, x: 0, rating, cable, meter: join(current, ctOf(row)) };
    if (c.type === 'generator') {
      const gen = c.sourceId !== undefined ? genOf(sets.get(`${c.sourceId}#${c.setNo ?? 1}`)) : undefined;
      return {
        ...base, up: true, gen,
        left: 18 + Math.max(textWidth(rating, 11), textWidth(row.no, 12.5, true)),
        right: Math.max(
          32 + textWidth(gen?.label ?? 'No set chosen', 13, true), 32 + textWidth(gen?.rating ?? '', 11.5),
          18 + textWidth(row.name, 11.5), 18 + textWidth(base.meter, 11), 14 + textWidth(cable, 11)
        )
      };
    }
    if (c.type === 'bus-vt') {
      const relays = join(row.relays.join(', '), row.syncCheck === 'none' && 'Bus reference');
      return {
        ...base, up: true, rating: vtText, meter: relays, left: 14,
        right: 20 + Math.max(textWidth(`${row.no} · ${row.name}`, 12.5, true), textWidth(vtText, 11.5), textWidth(relays, 11))
      };
    }
    if (c.type === 'spare') {
      const half = textWidth(row.name, 12) / 2;
      return { ...base, up: false, meter: '', cable: '', left: Math.max(14, half), right: Math.max(half, 18 + Math.max(textWidth(rating, 11), textWidth(row.no, 12.5, true))) };
    }
    const meter = join(base.meter, row.vt && vtText);
    const other = !c.toSection && !!c.toName?.trim();
    const demand = row.demandKva !== undefined ? `${fmt(row.demandKva, 0)} kVA` : '';
    const transformer = other && /\b(tx|tr|transformer)\b/i.test(c.toName ?? '');
    const to = {
      transformer,
      text: other ? join(c.toName?.trim(), row.ratedKva !== undefined && `${fmt(row.ratedKva, 0)} kVA`) : join(c.toSection && `MV switchboard ${c.toSection === 'both' ? 'A + B' : c.toSection}`, demand),
      ...(other && demand ? { sub: `Demand ${demand}` } : {})
    };
    const wide = Math.max(textWidth(to.text, 12.5, true), textWidth(to.sub ?? '', 11));
    const lock = c.interlock?.trim().replace(/^with\s+/i, '');
    const interlock = lock ? { text: lock, width: textWidth(lock, 11.5) + 24 } : undefined;
    return {
      ...base, up: false, meter, to, interlock,
      left: Math.max(transformer ? 14 : wide / 2, interlock ? 112 + interlock.width : 14),
      right: Math.max(
        transformer ? 24 + wide : wide / 2,
        20 + textWidth(`${row.no} · ${row.name}`, 12.5, true), 20 + textWidth(join(rating, meter), 11), 16 + textWidth(cable, 11)
      )
    };
  };

  const columns: SyncColumn[] = [];
  const buses: SyncBus[] = [];
  const lay = (section: 'A' | 'B', x1: number): number => {
    const mine = result.rows
      .filter((r) => r.cubicle.type !== 'bus-section' && r.cubicle.type !== 'bus-riser' && (result.sectionsCount === 1 || r.cubicle.section === section))
      .map(measure);
    let end = x1;
    const run = (list: SyncColumn[], avoid: SyncColumn[]) => {
      let at = x1 + EDGE;
      for (const col of list) {
        col.x = at + col.left;
        // A feeder never stands in line with an incomer: the two would read as one line through the busbar.
        while (avoid.some((o) => Math.abs(o.x - col.x) < 24)) col.x += 24;
        at = col.x + col.right + GAP;
        end = Math.max(end, at);
      }
    };
    const ups = mine.filter((c) => c.up), downs = mine.filter((c) => !c.up);
    run(ups, []);
    run(downs, ups);
    columns.push(...mine);

    const label = join(result.sectionsCount === 2 ? `SECTION ${section}` : 'BUSBAR', `${fmtUpTo(result.busbarA, 0)} A`, `${fmtUpTo(result.withstandKa, 1)} kA ${fmtUpTo(result.withstandS, 1)} s`);
    const need = textWidth(label, 12, true) + 20;
    // Above the busbar between two lines, else below it, else past the last line.
    const space = (list: SyncColumn[]) => {
      const xs = [...list.map((c) => c.x), end];
      const i = xs.findIndex((x, n) => n > 0 && x - xs[n - 1] >= need);
      return i > 0 ? (xs[i - 1] + xs[i]) / 2 : undefined;
    };
    const above = ups.length ? space(ups) : undefined;
    const below = above === undefined && downs.length ? space(downs) : undefined;
    let labelX = above ?? below;
    if (labelX === undefined) {
      const last = Math.max(x1, ...ups.map((c) => c.x));
      labelX = last + need / 2;
      end = Math.max(end, last + need);
    }
    buses.push({ section, x1, x2: end, label, labelX, labelY: below !== undefined ? SYNC_ROWS.bus + 24 : SYNC_ROWS.name });
    return end;
  };

  let end = lay('A', 40);
  let coupler: SyncCoupler | undefined;
  if (result.sectionsCount === 2) {
    const cb = result.rows.find((r) => r.cubicle.type === 'bus-section');
    const riser = result.rows.find((r) => r.cubicle.type === 'bus-riser');
    const x1 = end;
    let at = x1;
    coupler = { x1, x2: x1 };
    if (cb) {
      const rating = ratingOf(cb), ct = ctOf(cb);
      const position = result.normal === 'open' ? 'Normally open' : 'Normally closed';
      const half = Math.max(50, textWidth(`${cb.no} · ${cb.name}`, 12.5, true) / 2, textWidth(join(rating, ct), 11) / 2, textWidth(position, 11) / 2);
      coupler.breaker = { row: cb, x: at + BETWEEN + SYNC_FRAME + half, rating, ct, position, half };
      at += BETWEEN + 2 * (SYNC_FRAME + half);
    }
    if (riser) {
      const half = Math.max(40, textWidth(`${riser.no} · ${riser.name}`, 12.5, true) / 2);
      coupler.riser = { row: riser, x: at + BETWEEN + SYNC_FRAME + half, half };
      at += BETWEEN + 2 * (SYNC_FRAME + half);
    }
    coupler.x2 = at + BETWEEN;
    end = lay('B', Math.max(coupler.x2, x1 + 60));
    coupler.x2 = buses[1].x1;
  }
  return { title: join(result.panel.name, kv && `${kv} kV`), width: Math.max(Math.ceil(end) + 40, 640), columns, buses, coupler };
}
