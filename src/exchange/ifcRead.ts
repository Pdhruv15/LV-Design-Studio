import { buildingInfoOf } from '../calc/building';
import type { BuildingLevel, LevelKind, Project, ProjectBuilding } from '../types';
import { EXCHANGE_SCHEMA, EXCHANGE_VERSION, hashedText, type RoomItem, type RoomsPackage } from './contracts';

/** Rooms and levels from an IFC model (IFC2x3 / IFC4 STEP text, ISO 10303-21), without a 3D engine: buildings, storeys
 * with their elevations, and spaces with their floor areas (base quantities, else an area property). The spaces become
 * an `lvds.exchange` rooms package for the inbox (GlobalId as sourceId, so a later model revision updates the rooms). */

type Value = string | number | boolean | null | Ref | Typed | Value[];
interface Ref { ref: number }
interface Typed { type: string; args: Value[] }
interface Entity { type: string; args: Value[] }

export interface IfcStorey { id: number; name: string; elevationM: number }
export interface IfcBuilding { name: string; storeys: IfcStorey[] }
export interface IfcSpace { globalId: string; building: string; level: string; name: string; number?: string; areaM2?: number }
export interface IfcModel { schema: string; timeStamp?: string; buildings: IfcBuilding[]; spaces: IfcSpace[]; warnings: string[] }

/** Entities read; everything else (geometry, materials…) is skipped without parsing its attributes. */
const WANTED = new Set(['IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCSPACE', 'IFCRELAGGREGATES', 'IFCRELDEFINESBYPROPERTIES', 'IFCELEMENTQUANTITY',
  'IFCQUANTITYAREA', 'IFCPROPERTYSET', 'IFCPROPERTYSINGLEVALUE', 'IFCUNITASSIGNMENT', 'IFCSIUNIT', 'IFCCONVERSIONBASEDUNIT', 'IFCMEASUREWITHUNIT']);
const AREA_NAMES = ['netfloorarea', 'grossfloorarea', 'area', 'netarea', 'grossarea'];

const isRef = (v: Value): v is Ref => !!v && typeof v === 'object' && !Array.isArray(v) && 'ref' in v;
const isTyped = (v: Value): v is Typed => !!v && typeof v === 'object' && !Array.isArray(v) && 'type' in v;
const str = (v: Value | undefined): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : isTyped(v as Value) ? str((v as Typed).args[0]) : undefined);
const num = (v: Value | undefined): number | undefined => (typeof v === 'number' ? v : isTyped(v as Value) ? num((v as Typed).args[0]) : undefined);
const refs = (v: Value | undefined): number[] => (Array.isArray(v) ? v.filter(isRef).map((r) => r.ref) : isRef(v as Value) ? [(v as Ref).ref] : []);

/** Decodes the STEP string escapes: \X2\…\X0\ (UTF-16), \X4\…\X0\ (UTF-32), \X\hh (Latin-1), \S\c (upper half). */
export function decodeStepString(s: string): string {
  return s
    .replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi, (_, h: string) => String.fromCharCode(...h.match(/.{4}/g)!.map((x) => parseInt(x, 16))))
    .replace(/\\X4\\((?:[0-9A-F]{8})+)\\X0\\/gi, (_, h: string) => String.fromCodePoint(...h.match(/.{8}/g)!.map((x) => parseInt(x, 16))))
    .replace(/\\X\\([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\S\\(.)/g, (_, c: string) => String.fromCharCode(c.charCodeAt(0) + 128))
    .replace(/\\\\/g, '\\');
}

class Reader {
  i = 0;
  constructor(readonly s: string) {}
  ws() { while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++; }
  /** Moves past the end of the current statement (the next `;` outside a string). */
  skipStatement() {
    const s = this.s;
    while (this.i < s.length) {
      const c = s[this.i++];
      if (c === "'") { while (this.i < s.length) { if (s[this.i++] === "'") { if (s[this.i] === "'") this.i++; else break; } } }
      else if (c === ';') return;
    }
  }
  value(): Value {
    this.ws();
    const s = this.s, c = s[this.i];
    if (c === "'") {
      let out = '';
      this.i++;
      while (this.i < s.length) {
        const ch = s[this.i++];
        if (ch === "'") { if (s[this.i] === "'") { out += "'"; this.i++; } else break; } else out += ch;
      }
      return decodeStepString(out);
    }
    if (c === '(') return this.list();
    if (c === '$' || c === '*') { this.i++; return null; }
    if (c === '#') { const m = /^#(\d+)/.exec(s.slice(this.i, this.i + 24))!; this.i += m[0].length; return { ref: Number(m[1]) }; }
    if (c === '.') { const end = s.indexOf('.', this.i + 1); const e = s.slice(this.i + 1, end); this.i = end + 1; return e === 'T' ? true : e === 'F' ? false : e; }
    const m = /^[-+0-9.Ee]+/.exec(s.slice(this.i, this.i + 40));
    if (m) { this.i += m[0].length; return Number(m[0]); }
    const t = /^[A-Za-z0-9_]+/.exec(s.slice(this.i, this.i + 80));
    if (!t) throw new Error(`Unexpected "${c}" at character ${this.i}.`);
    this.i += t[0].length;
    this.ws();
    return { type: t[0].toUpperCase(), args: this.list() };
  }
  list(): Value[] {
    this.ws();
    if (this.s[this.i] !== '(') throw new Error(`Expected "(" at character ${this.i}.`);
    this.i++;
    const out: Value[] = [];
    for (;;) {
      this.ws();
      if (this.s[this.i] === ')') { this.i++; return out; }
      out.push(this.value());
      this.ws();
      if (this.s[this.i] === ',') this.i++;
      else if (this.s[this.i] !== ')') throw new Error(`Expected "," or ")" at character ${this.i}.`);
    }
  }
}

/** The wanted entities of the DATA section, by instance number. */
function readEntities(text: string): { header: string; entities: Map<number, Entity> } {
  const start = text.search(/\bDATA\s*;/);
  if (!/^\s*ISO-10303-21\s*;/.test(text) || start < 0) throw new Error('Not an IFC file (ISO-10303-21 STEP text with a DATA section).');
  const r = new Reader(text);
  r.i = text.indexOf(';', start) + 1;
  const entities = new Map<number, Entity>();
  const head = /#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*/y;
  for (;;) {
    r.ws();
    if (r.i >= text.length || text.startsWith('ENDSEC', r.i)) break;
    head.lastIndex = r.i;
    const m = head.exec(text);
    if (!m) { r.skipStatement(); continue; }
    const type = m[2].toUpperCase();
    r.i = head.lastIndex;
    if (!WANTED.has(type)) { r.skipStatement(); continue; }
    try { entities.set(Number(m[1]), { type, args: r.list() }); } catch { /* a malformed entity is left out */ }
    r.skipStatement();
  }
  return { header: text.slice(0, start), entities };
}

const SI_PREFIX: Record<string, number> = { MILLI: 1e-3, CENTI: 1e-2, DECI: 1e-1, KILO: 1e3 };

/** Metres per length unit and m² per area unit of the model (IfcUnitAssignment), SI metres when not given. */
function unitScales(entities: Map<number, Entity>): { length: number; area: number } {
  const out = { length: 1, area: 1 };
  const assignment = [...entities.values()].find((e) => e.type === 'IFCUNITASSIGNMENT');
  for (const id of refs(assignment?.args[0])) {
    const u = entities.get(id);
    if (!u) continue;
    const kind = u.args[1];
    let scale: number | undefined;
    if (u.type === 'IFCSIUNIT') {
      const p = typeof u.args[2] === 'string' ? SI_PREFIX[u.args[2]] ?? 1 : 1;
      scale = kind === 'AREAUNIT' ? p * p : p;
    } else if (u.type === 'IFCCONVERSIONBASEDUNIT') {
      const m = entities.get(refs(u.args[3])[0] ?? -1);
      const f = num(m?.args[0]);
      const base = entities.get(refs(m?.args[1])[0] ?? -1);
      const p = base?.type === 'IFCSIUNIT' && typeof base.args[2] === 'string' ? SI_PREFIX[base.args[2]] ?? 1 : 1;
      if (f) scale = f * (kind === 'AREAUNIT' ? p * p : p);
    }
    if (scale && kind === 'LENGTHUNIT') out.length = scale;
    if (scale && kind === 'AREAUNIT') out.area = scale;
  }
  return out;
}

/** Reads buildings, storeys and spaces from IFC STEP text. Throws when the text is not IFC. */
export function readIfcModel(text: string): IfcModel {
  const { header, entities } = readEntities(text);
  const schema = /FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(header)?.[1] ?? 'IFC';
  const timeStamp = /FILE_NAME\s*\(\s*'(?:[^']|'')*'\s*,\s*'([^']*)'/i.exec(header)?.[1];
  const units = unitScales(entities);
  const warnings: string[] = [];

  const parent = new Map<number, number>();
  const props = new Map<number, number[]>();
  for (const e of entities.values()) {
    if (e.type === 'IFCRELAGGREGATES') { const p = refs(e.args[4])[0]; for (const c of refs(e.args[5])) parent.set(c, p); }
    else if (e.type === 'IFCRELDEFINESBYPROPERTIES') { const d = refs(e.args[5])[0]; for (const o of refs(e.args[4])) props.set(o, [...(props.get(o) ?? []), d]); }
  }
  const up = (id: number, type: string): number | undefined => {
    for (let p = parent.get(id), n = 0; p !== undefined && n < 50; p = parent.get(p), n++) if (entities.get(p)?.type === type) return p;
    return undefined;
  };
  /** Floor area from base quantities (NetFloorArea first), else from a property named like an area. */
  const areaOf = (id: number): number | undefined => {
    const found: { rank: number; v: number }[] = [];
    for (const d of props.get(id) ?? []) {
      const def = entities.get(d);
      if (def?.type === 'IFCELEMENTQUANTITY') for (const q of refs(def.args[5])) {
        const e = entities.get(q), name = str(e?.args[0])?.toLowerCase().replace(/[^a-z]/g, ''), v = num(e?.args[3]);
        if (e?.type === 'IFCQUANTITYAREA' && name && v && v > 0 && AREA_NAMES.includes(name)) found.push({ rank: AREA_NAMES.indexOf(name), v });
      } else if (def?.type === 'IFCPROPERTYSET') for (const q of refs(def.args[4])) {
        const e = entities.get(q), name = str(e?.args[0])?.toLowerCase().replace(/[^a-z]/g, ''), val = e?.args[2], v = num(val);
        if (e?.type === 'IFCPROPERTYSINGLEVALUE' && name && v && v > 0 && AREA_NAMES.includes(name) && (!isTyped(val as Value) || /AREA/.test((val as Typed).type))) found.push({ rank: AREA_NAMES.indexOf(name) + 10, v });
      }
    }
    found.sort((a, b) => a.rank - b.rank);
    return found.length ? Math.round(found[0].v * units.area * 100) / 100 : undefined;
  };

  const buildingName = (id: number | undefined) => {
    const b = id === undefined ? undefined : entities.get(id);
    return (b && (str(b.args[2]) ?? str(b.args[7]))) || 'Building';
  };
  const byName = new Map<string, IfcBuilding>();
  const building = (name: string) => byName.get(name) ?? (byName.set(name, { name, storeys: [] }), byName.get(name)!);
  const storeyName = new Map<number, string>();
  for (const [id, e] of entities) {
    if (e.type === 'IFCBUILDING') building(buildingName(id));
    if (e.type !== 'IFCBUILDINGSTOREY') continue;
    const name = str(e.args[2]) ?? str(e.args[7]) ?? `Storey #${id}`;
    storeyName.set(id, name);
    building(buildingName(up(id, 'IFCBUILDING'))).storeys.push({ id, name, elevationM: Math.round((num(e.args[9]) ?? 0) * units.length * 1000) / 1000 });
  }
  for (const b of byName.values()) b.storeys.sort((x, y) => x.elevationM - y.elevationM);

  const spaces: IfcSpace[] = [];
  for (const [id, e] of entities) {
    if (e.type !== 'IFCSPACE') continue;
    const globalId = str(e.args[0]), storey = up(id, 'IFCBUILDINGSTOREY');
    const number = str(e.args[2]), long = str(e.args[7]);
    const label = long ?? number ?? `Space #${id}`;
    if (!globalId) { warnings.push(`${label}: no GlobalId; left out.`); continue; }
    if (storey === undefined) { warnings.push(`${label}: not on a storey; left out.`); continue; }
    const areaM2 = areaOf(id);
    if (!areaM2) warnings.push(`${label}: no floor area in the model (export base quantities); left out of the rooms.`);
    spaces.push({ globalId, building: buildingName(up(storey, 'IFCBUILDING')), level: storeyName.get(storey)!, name: label, ...(long && number ? { number } : {}), ...(areaM2 ? { areaM2 } : {}) });
  }
  return { schema, ...(timeStamp ? { timeStamp } : {}), buildings: [...byName.values()], spaces, warnings };
}

/** An IFC header time stamp as an ISO date-time with an offset (UTC when it has none); `fallback` when unreadable. */
const isoStamp = (t: string | undefined, fallback: string) => {
  if (!t || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?/.test(t)) return fallback;
  const base = t.replace(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?!:)/, '$1:00');
  return /([+-]\d{2}:?\d{2}|Z)$/.test(base) ? base.replace(/([+-]\d{2})(\d{2})$/, '$1:$2') : `${base}Z`;
};

/** The model's spaces with an area as a rooms package (source app "ifc"). exportedAt is the IFC file's own time stamp,
 * so the same file always gives the same package hash. Throws when no space has an area. */
export function ifcRoomsPackage(model: IfcModel, o: { file: string; sha256: (text: string) => string; fallbackTime?: string }): RoomsPackage {
  const items: RoomItem[] = model.spaces.filter((s) => s.areaM2).map((s) => ({
    sourceId: s.globalId, building: s.building, level: s.level, name: s.name.slice(0, 200), ...(s.number ? { number: s.number.slice(0, 40) } : {}), netAreaM2: s.areaM2!
  }));
  if (!items.length) throw new Error(model.spaces.length ? 'The IFC spaces have no floor areas: export the model with base quantities.' : 'The IFC model has no spaces (rooms).');
  const pkg: RoomsPackage = {
    schema: EXCHANGE_SCHEMA, version: EXCHANGE_VERSION, kind: 'rooms',
    source: { app: 'ifc', file: o.file.slice(0, 260), tool: `LV Design Studio IFC reader (${model.schema})`.slice(0, 120) },
    exportedAt: isoStamp(model.timeStamp, o.fallbackTime ?? '1970-01-01T00:00:00Z'), items
  };
  return { ...pkg, sha256: o.sha256(hashedText(pkg)) };
}

export interface MissingLevel { building: string; level: string; elevationM: number; heightM: number; kind: LevelKind }

const lower = (s: string) => s.trim().toLowerCase();

/** The model's storeys that the project does not have yet (by building and level name), with a floor-to-floor
 * height from the next storey's elevation (the storey below's height for the top one, else 3 m). */
export function missingIfcLevels(project: Project, model: IfcModel): MissingLevel[] {
  const info = buildingInfoOf(project);
  const out: MissingLevel[] = [];
  for (const b of model.buildings) {
    const have = info.buildings.find((x) => lower(x.name) === lower(b.name) || lower(x.id) === lower(b.name));
    let ground = false;
    b.storeys.forEach((s, i) => {
      const next = b.storeys[i + 1], prev = b.storeys[i - 1];
      const raw = next ? next.elevationM - s.elevationM : prev ? s.elevationM - prev.elevationM : 3;
      const heightM = Math.round(Math.min(20, Math.max(2, raw || 3)) * 100) / 100;
      const kind: LevelKind = /roof/i.test(s.name) ? 'roof' : s.elevationM < -0.5 || /basement|cellar/i.test(s.name) ? 'basement' : !ground ? 'ground' : 'typical';
      if (kind === 'ground') ground = true;
      if (!have?.levels.some((l) => lower(l.name) === lower(s.name) || lower(l.id) === lower(s.name))) out.push({ building: b.name, level: s.name, elevationM: s.elevationM, heightM, kind });
    });
  }
  return out;
}

/** The project with the missing buildings and levels added (levels of a new building bottom to top; levels of an
 * existing building after its own). Room import can then place every room. */
export function addIfcLevels(project: Project, levels: MissingLevel[]): Project {
  if (!levels.length) return project;
  const info = buildingInfoOf(project);
  const buildings: ProjectBuilding[] = info.buildings.map((b) => ({ ...b, levels: [...b.levels] }));
  const ids = new Set([...buildings.map((b) => b.id), ...buildings.flatMap((b) => b.levels.map((l) => l.id))]);
  const fresh = (base: string) => { const stem = base.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'L'; let id = stem; for (let n = 2; ids.has(id); n++) id = `${stem}-${n}`; ids.add(id); return id; };
  for (const m of levels) {
    let b = buildings.find((x) => lower(x.name) === lower(m.building) || lower(x.id) === lower(m.building));
    if (!b) { b = { id: fresh(m.building), name: m.building, levels: [] }; buildings.push(b); }
    const level: BuildingLevel = { id: fresh(`${b.id}-${m.level}`), name: m.level, kind: m.kind, heightM: m.heightM };
    b.levels.push(level);
  }
  return { ...project, building: { ...info, buildings } };
}
