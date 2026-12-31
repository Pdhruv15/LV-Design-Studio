import { boardVoltageV } from '../calc/boardVoltage';
import { cableSizeText } from '../calc/electrical';
import { boardPhaseKw, circuitRef, circuitWatts, isRcbo, pointWattsFor, scheduleCircuits } from '../calc/loadSchedule';
import { boardTotals } from '../calc/summary';
import { elvExportFields } from '../components/elv/elvCadProps';
import type { DeviceOut } from '../engines/cad/cadEngine';
import { SYMBOL_R_MM } from './cadAnnotate';
import { circuitLabel, circuitTag, placeBoard, syncLvCircuit, type CadAccessory, type EmergencyKind, type LvPoint, type PaletteItem, type PlacedItem } from './cadDevices';
import type { LevelRef } from './levels';
import { planSymbolShapes, PLAN_SYMBOLS } from './planSymbols';
import type { Board, BoardKind, IncomerDevice, PointType, Project } from '../types';
import { normalizeDeg } from '../util/angle';

export { elvDeviceInfo, updateElvDevices } from '../components/elv/elvCadProps';
export { normalizeDeg };

/** Design CAD → Properties palette helpers for placed LV points, accessories, distribution boards and ELV devices.
 * Every edit returns a new Project (one undo step) and writes directly to the single source of truth:
 * - LV point wattage edits sync `Feeder.loadItems` via `updateCircuit` (recalculating kW, breaker, cable and VD).
 * - Mounting height is recorded metadata only and never alters cable or wiring lengths.
 * - ELV device power is read-only from the project's ELV catalogue. */

/** Shared value across a list: `{ v }` when every entry matches (within `1e-4` for numbers), else `'varies'`. */
export function sharedVal<T>(vals: readonly T[]): { v: T } | 'varies' {
  if (!vals.length) return 'varies';
  const first = vals[0];
  for (let i = 1; i < vals.length; i += 1) {
    const x = vals[i];
    if (typeof first === 'number' && typeof x === 'number') {
      if (Math.abs(first - x) > 1e-4) return 'varies';
    } else if (x !== first) {
      return 'varies';
    }
  }
  return { v: first };
}

/** Layer name a placed device belongs to on the drawing and in DXF/DWG export. */
export function deviceLayerOf(it: Pick<PlacedItem, 'what'>): string {
  return it.what === 'lv' || it.what === 'acc' ? 'E-LV-POINTS' : it.what === 'elv' ? 'E-ELV-DEVICES' : 'E-BOARDS';
}

/** Kind dropdown options for a set of selected devices: All devices (N) plus each label with its count. */
export function deviceKindChoices(items: readonly PlacedItem[]): { id: string; label: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const it of items) counts.set(it.label, (counts.get(it.label) ?? 0) + 1);
  if (counts.size <= 1) return items.length ? [{ id: '', label: items[0].label, n: items.length }] : [];
  return [{ id: '', label: 'All devices', n: items.length }, ...[...counts].map(([label, n]) => ({ id: label, label, n }))];
}

/** Effective wattage (W) of a placed LV point and where it comes from. */
export function lvPointWatts(p: Project, d: LvPoint): { watts: number; source: 'luminaire' | 'override' | 'board' } {
  if (d.luminaire) return { watts: d.luminaire.watts, source: 'luminaire' };
  if (d.wattsOverride !== undefined) return { watts: d.wattsOverride, source: 'override' };
  const f = p.feeders.find((x) => x.id === d.feederId);
  const board = f ? p.boards.find((b) => b.id === f.boardId) : undefined;
  return { watts: pointWattsFor(board)[d.type] ?? 0, source: 'board' };
}

export interface LvCircuitInfo {
  feederId: string;
  boardId: string;
  ref: string;
  label: string;
  voltageText: string;
  phaseText: string;
  breakerText: string;
  cableText: string;
  loadKw: number;
  pointsCount: number;
}

/** Read-only circuit-level electrical data for a placed LV point. Never copied onto LvPoint. */
export function lvCircuitInfo(p: Project, feederId: string): LvCircuitInfo | undefined {
  const f = p.feeders.find((x) => x.id === feederId);
  if (!f) return undefined;
  const lineV = boardVoltageV(p, f.boardId);
  const threePh = f.phase === 'RYB' || (!f.phase && f.cores >= 3);
  const v = threePh ? Math.round(lineV) : Math.round(lineV / Math.sqrt(3));
  const ref = circuitRef(f) ?? f.id;
  const breakerKind = isRcbo(f) ? `RCBO${f.rcdMa ? ` · ${f.rcdMa} mA` : ''}` : `MCB ${f.breakerType ?? 'C'}`;
  const board = p.boards.find((b) => b.id === f.boardId);
  const loadKw = circuitWatts(f, board) / 1000 || f.loadKw;
  const pointsCount = Object.values(f.points ?? {}).reduce((s, n) => s + (n ?? 0), 0);
  return {
    feederId: f.id,
    boardId: f.boardId,
    ref,
    label: circuitLabel(p, f),
    voltageText: `${v} V (${threePh ? '3-ph' : '1-ph'})`,
    phaseText: f.phase ?? (threePh ? '3-ph' : '1-ph'),
    breakerText: `${f.breakerRatingA} A ${breakerKind}`,
    cableText: cableSizeText(f),
    loadKw,
    pointsCount
  };
}

export interface BoardSummaryInfo {
  voltageV: number;
  voltageOwn: boolean;
  upstream: string;
  circuitsCount: number;
  connectedKw: number;
  demandKw: number;
  phaseR: number;
  phaseY: number;
  phaseB: number;
}

/** Live read-only load summary for a distribution board. */
export function boardSummaryInfo(p: Project, b: Board): BoardSummaryInfo {
  const totals = boardTotals(p, b.id);
  const ph = boardPhaseKw(p, b.id);
  const cs = scheduleCircuits(p, b.id);
  return {
    voltageV: boardVoltageV(p, b.id),
    voltageOwn: b.voltageV !== undefined && Number.isFinite(b.voltageV) && b.voltageV > 0,
    upstream: b.upstreamId ?? 'Main supply',
    circuitsCount: cs.length,
    connectedKw: totals.connectedKw,
    demandKw: totals.demandKw,
    phaseR: ph.R,
    phaseY: ph.Y,
    phaseB: ph.B
  };
}

export interface LvPointPatch {
  x?: number;
  y?: number;
  rot?: number;
  scale?: number;
  tag?: string;
  mountingHeightM?: number | null;
  emergency?: EmergencyKind | null;
  /** Watts (W) for this point (updates `luminaire.watts` if luminaire, else `wattsOverride`; `null` clears override). */
  watts?: number | null;
}

/** Updates one or several placed LV points in one project step. Wattage changes sync `Feeder.loadItems` via `updateCircuit`. */
export function updateLvPoints(p: Project, ids: readonly string[], patch: LvPointPatch): Project {
  const idSet = new Set(ids);
  const touched = new Map<string, { feederId: string; type: PointType; remove: LvPoint[]; add: LvPoint[] }>();
  const nextPoints = (p.lvPoints ?? []).map((d): LvPoint => {
    if (!idSet.has(d.id)) return d;
    let out: LvPoint = { ...d };
    if (patch.x !== undefined && Number.isFinite(patch.x)) out.x = patch.x;
    if (patch.y !== undefined && Number.isFinite(patch.y)) out.y = patch.y;
    if (patch.rot !== undefined && Number.isFinite(patch.rot)) {
      const r = normalizeDeg(patch.rot);
      if (r) out.rot = r; else delete out.rot;
    }
    if (patch.scale !== undefined && Number.isFinite(patch.scale) && patch.scale > 0) {
      if (Math.abs(patch.scale - 1) < 1e-6) delete out.scale; else out.scale = patch.scale;
    }
    if (patch.tag !== undefined) {
      const t = patch.tag.trim();
      if (t) out.tag = t; else delete out.tag;
    }
    if (patch.mountingHeightM !== undefined) {
      if (patch.mountingHeightM === null || !Number.isFinite(patch.mountingHeightM) || patch.mountingHeightM < 0) delete out.mountingHeightM;
      else out.mountingHeightM = Math.round(patch.mountingHeightM * 1000) / 1000;
    }
    if (patch.emergency !== undefined) {
      if (patch.emergency === null) delete out.emergency;
      else out.emergency = patch.emergency;
    }
    if (patch.watts !== undefined) {
      if (patch.watts === null) {
        delete out.wattsOverride;
      } else if (Number.isFinite(patch.watts) && patch.watts >= 0) {
        const w = Math.round(patch.watts * 100) / 100;
        if (out.luminaire) out = { ...out, luminaire: { ...out.luminaire, watts: w } };
        else out.wattsOverride = w;
      }
      if (out.wattsOverride !== d.wattsOverride || out.luminaire?.watts !== d.luminaire?.watts) {
        const key = `${out.feederId}|${out.type}`;
        const t = touched.get(key) ?? { feederId: out.feederId, type: out.type, remove: [], add: [] };
        t.remove.push(d);
        t.add.push(out);
        touched.set(key, t);
      }
    }
    return out;
  });
  let next: Project = { ...p, lvPoints: nextPoints };
  for (const { feederId, type, remove, add } of touched.values()) {
    next = syncLvCircuit(next, feederId, type, { remove, add });
  }
  return next;
}

export interface AccessoryPatch {
  x?: number;
  y?: number;
  rot?: number;
  tag?: string;
  mountingHeightM?: number | null;
  feederId?: string | null;
  type?: string;
}

/** Updates one or several placed accessories in one project step. */
export function updateAccessories(p: Project, ids: readonly string[], patch: AccessoryPatch): Project {
  const idSet = new Set(ids);
  return {
    ...p,
    cadAccessories: (p.cadAccessories ?? []).map((d): CadAccessory => {
      if (!idSet.has(d.id)) return d;
      const out: CadAccessory = { ...d };
      if (patch.x !== undefined && Number.isFinite(patch.x)) out.x = patch.x;
      if (patch.y !== undefined && Number.isFinite(patch.y)) out.y = patch.y;
      if (patch.rot !== undefined && Number.isFinite(patch.rot)) {
        const r = normalizeDeg(patch.rot);
        if (r) out.rot = r; else delete out.rot;
      }
      if (patch.tag !== undefined) {
        const t = patch.tag.trim();
        if (t) out.tag = t; else delete out.tag;
      }
      if (patch.mountingHeightM !== undefined) {
        if (patch.mountingHeightM === null || !Number.isFinite(patch.mountingHeightM) || patch.mountingHeightM < 0) delete out.mountingHeightM;
        else out.mountingHeightM = Math.round(patch.mountingHeightM * 1000) / 1000;
      }
      if (patch.feederId !== undefined) {
        if (patch.feederId && p.feeders.some((f) => f.id === patch.feederId)) out.feederId = patch.feederId;
        else delete out.feederId;
      }
      if (patch.type !== undefined && PLAN_SYMBOLS[patch.type]) out.type = patch.type;
      return out;
    })
  };
}

export interface BoardPatch {
  name?: string;
  kind?: BoardKind;
  x?: number;
  y?: number;
  mountingHeightM?: number | null;
  ratedCurrentA?: number | null;
  voltageV?: number | null;
  ipRating?: string;
  incomerDevice?: IncomerDevice;
}

/** Updates one or several distribution boards in one project step. */
export function updateBoards(p: Project, ids: readonly string[], level: LevelRef | undefined, patch: BoardPatch): Project {
  const idSet = new Set(ids);
  let next: Project = {
    ...p,
    boards: p.boards.map((b): Board => {
      if (!idSet.has(b.id)) return b;
      const out: Board = { ...b };
      if (patch.name !== undefined && patch.name.trim()) out.name = patch.name.trim();
      if (patch.kind !== undefined) out.kind = patch.kind;
      if (patch.mountingHeightM !== undefined) {
        if (patch.mountingHeightM === null || !Number.isFinite(patch.mountingHeightM) || patch.mountingHeightM < 0) delete out.mountingHeightM;
        else out.mountingHeightM = Math.round(patch.mountingHeightM * 1000) / 1000;
      }
      if (patch.ratedCurrentA !== undefined) {
        if (patch.ratedCurrentA === null || !Number.isFinite(patch.ratedCurrentA) || patch.ratedCurrentA <= 0) delete out.ratedCurrentA;
        else out.ratedCurrentA = patch.ratedCurrentA;
      }
      if (patch.voltageV !== undefined) {
        if (patch.voltageV === null || !Number.isFinite(patch.voltageV) || patch.voltageV <= 0) delete out.voltageV;
        else out.voltageV = patch.voltageV;
      }
      if (patch.ipRating !== undefined) {
        const ip = patch.ipRating.trim();
        if (ip) out.ipRating = ip; else delete out.ipRating;
      }
      if (patch.incomerDevice !== undefined) out.incomerDevice = patch.incomerDevice;
      return out;
    })
  };
  if ((patch.x !== undefined || patch.y !== undefined) && level) {
    for (const id of ids) {
      const b = next.boards.find((q) => q.id === id);
      if (!b?.planPoint) continue;
      const nx = patch.x !== undefined && Number.isFinite(patch.x) ? patch.x : b.planPoint.x;
      const ny = patch.y !== undefined && Number.isFinite(patch.y) ? patch.y : b.planPoint.y;
      next = placeBoard(next, id, level, nx, ny);
    }
  }
  return next;
}

const cleanBlockSlug = (s: string) => s.toUpperCase().replace(/[^A-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'DEV';

/** Builds `DeviceOut[]` payloads for DXF/DWG export: every placed device becomes a BLOCK + INSERT + ATTRIB
 * (TAG, CCT, WATTS, MOUNT_H, SYSTEM) in `engines/cad-reader/src/doc.rs`. */
export function devicesExportOut(p: Project, list: readonly PlacedItem[], unitsFactor: number, rUnits: number): DeviceOut[] {
  const k = rUnits / SYMBOL_R_MM;
  const out: DeviceOut[] = [];
  for (const d of list) {
    const layer = deviceLayerOf(d);
    const x = d.x / unitsFactor;
    const y = d.y / unitsFactor;
    const sym = d.symbol as PaletteItem['symbol'];
    let block = `LVDS-${cleanBlockSlug(d.label)}`;
    let rotDeg = d.rot ?? 0;
    let sc = 1;
    let tag = '';
    let cct = '';
    let watts = '';
    let mountH = '';
    let system = 'LV';

    if (d.what === 'lv') {
      const pt = (p.lvPoints ?? []).find((q) => q.id === d.id);
      const f = pt ? p.feeders.find((q) => q.id === pt.feederId) : undefined;
      block = `LVDS-LV-${cleanBlockSlug(pt?.emergency ?? sym.plan ?? pt?.type ?? d.label)}`;
      rotDeg = pt?.rot ?? 0;
      sc = pt?.scale ?? 1;
      tag = pt?.tag ?? '';
      cct = f ? circuitTag(f) : d.detail.split(' · ')[0];
      if (pt) {
        const w = lvPointWatts(p, pt).watts;
        if (w > 0) watts = String(w);
        if (pt.mountingHeightM !== undefined) mountH = pt.mountingHeightM.toFixed(2);
      }
      system = pt?.emergency ? 'EMERGENCY' : 'LV';
    } else if (d.what === 'acc') {
      const acc = (p.cadAccessories ?? []).find((q) => q.id === d.id);
      const f = acc?.feederId ? p.feeders.find((q) => q.id === acc.feederId) : undefined;
      block = `LVDS-ACC-${cleanBlockSlug(acc?.type ?? d.label)}`;
      rotDeg = acc?.rot ?? 0;
      tag = acc?.tag ?? '';
      cct = f ? circuitTag(f) : '';
      if (acc?.mountingHeightM !== undefined) mountH = acc.mountingHeightM.toFixed(2);
      system = 'LV';
    } else if (d.what === 'board') {
      const b = p.boards.find((q) => q.id === d.id);
      block = `LVDS-BOARD-${cleanBlockSlug(sym.plan ?? b?.kind ?? 'DB')}`;
      tag = b?.id ?? d.id;
      cct = b?.upstreamId ?? '';
      if (b) {
        const totals = boardTotals(p, b.id);
        if (totals.connectedKw > 0) watts = String(Math.round(totals.connectedKw * 1000));
        if (b.mountingHeightM !== undefined) mountH = b.mountingHeightM.toFixed(2);
      }
      system = 'BOARD';
    } else if (d.what === 'elv') {
      const e = elvExportFields(p, d.id);
      block = `LVDS-ELV-${cleanBlockSlug(e.type ?? d.label)}`;
      ({ rotDeg, tag, cct, watts, mountH, system } = e);
    }

    const items = sym.plan ? planSymbolShapes(sym.plan, '0', 0, 0, k, sym.tag, 0) : undefined;
    const label = d.what === 'lv' ? cct : d.what === 'board' ? tag : tag || d.label;
    out.push({
      layer,
      x,
      y,
      r: rUnits * (d.what === 'board' && !sym.plan ? 2 : 1),
      text: d.symbol.text,
      label,
      block,
      rot: (rotDeg * Math.PI) / 180,
      sc,
      tag,
      cct,
      watts,
      mount_h: mountH,
      system,
      ...(items?.length ? { items } : {})
    });
  }
  return out;
}
