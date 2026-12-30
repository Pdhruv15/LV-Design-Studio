import { z } from 'zod';
import type { GridSource, MvLoop, MvSource, Project, Rmu } from '../types';
import { changeoverSources } from '../calc/mvAlternate';
import { meshGridOf, meshGap } from '../calc/mvMeshLevels';
import { mvSourceIsMachine } from '../calc/mvSources';
import { C_MV, C_MV_MIN, gridSourceOf, mvBusSources, mvNetworkImpedance, OPEN_SUPPLY_Z, type Impedance, type LevelSource } from '../calc/electrical';
import { levelSource } from '../calc/importedSupply';
import { boardTotals } from '../calc/summary';
import { mainBoards, txTags } from '../model/transformers';
import { EXCHANGE_SCHEMA, EXCHANGE_VERSION } from './contracts';

/** The bridge between LV Design Studio and MV Design Studio, part of exchange contract version 1. LV sends the demand on
 * each transformer ('lv-demand'); MV sends what supplies each transformer ('mv-supply'), as equivalent sources at its MV
 * terminals, so LV needs no knowledge of the network behind them. */

const text = z.string().trim().min(1).max(200);
const positive = z.number().positive().max(1e9);

const header = {
  schema: z.literal(EXCHANGE_SCHEMA),
  version: z.literal(EXCHANGE_VERSION),
  projectName: z.string().max(200),
  exportedAt: z.iso.datetime({ offset: true })
};

export const demandTransformer = z.object({
  boardId: text.describe('Main board fed by the transformer: the key the two apps share'),
  tag: text.optional(),
  name: z.string().max(200),
  substation: text.optional(),
  rmu: text.optional(),
  kva: positive,
  impedancePct: positive.optional(),
  demandKw: z.number().min(0),
  demandKvar: z.number()
}).strict();

const level = z.object({ mva: positive, xr: z.number().min(0).max(1e6) }).strict();

export const mvSupply = z.object({
  id: text,
  name: z.string().max(200),
  kv: positive,
  max: level.optional().describe('Highest fault level, grid with rotating MV sources; absent: infinite'),
  min: level.optional().describe('Lowest fault level; absent: as the highest'),
  dead: z.boolean().optional().describe('No running supply'),
  noMin: z.string().max(500).optional().describe('Why there is no lowest level'),
  inverters: z.array(z.object({ id: text, name: z.string().max(200), kind: z.enum(['generator', 'pv', 'wind', 'battery', 'other']), kva: positive, units: positive.optional(), faultMultiple: positive.optional() }).strict())
}).strict();

export const supplyTransformer = z.object({
  boardId: text,
  supplyId: text,
  alternateSupplyId: text.optional().describe('Primary selective changeover to another supply')
}).strict();

export const lvDemandPackage = z.object({ ...header, kind: z.literal('lv-demand'), transformers: z.array(demandTransformer).max(10000) }).strict();
export const mvSupplyPackage = z.object({
  ...header, kind: z.literal('mv-supply'),
  supplies: z.array(mvSupply).max(10000),
  transformers: z.array(supplyTransformer).max(10000),
  notCovered: z.array(z.string()).describe('What this package cannot carry; LV results may differ there')
}).strict();

export type LvDemandPackage = z.infer<typeof lvDemandPackage>;
export type MvSupplyPackage = z.infer<typeof mvSupplyPackage>;
type Supply = z.infer<typeof mvSupply>;

/** The main boards that have a transformer. */
const transformerBoards = (project: Project) => mainBoards(project).filter((b) => b.sourceKva);

export function buildLvDemand(project: Project, exportedAt = new Date().toISOString()): LvDemandPackage {
  const tags = txTags(project);
  return {
    schema: EXCHANGE_SCHEMA, version: EXCHANGE_VERSION, kind: 'lv-demand', projectName: project.name, exportedAt,
    transformers: transformerBoards(project).map((b) => {
      const t = boardTotals(project, b.id);
      return {
        boardId: b.id, ...(tags.get(b.id) ? { tag: tags.get(b.id) } : {}), name: b.name,
        ...(b.substation?.trim() ? { substation: b.substation.trim() } : {}), ...(b.rmu?.trim() ? { rmu: b.rmu.trim() } : {}),
        kva: b.sourceKva!, ...(b.sourceImpedancePct ? { impedancePct: b.sourceImpedancePct } : {}), demandKw: t.demandKw, demandKvar: t.demandKvar
      };
    })
  };
}

/** A level as fault power and X/R, from the impedance at 1 kV it gives with the voltage factor `c`. */
const asLevel = (zAt1kv: Impedance, c: number) => ({ mva: c / Math.hypot(zAt1kv.r, zAt1kv.x), xr: zAt1kv.r > 0 ? zAt1kv.x / zAt1kv.r : 1e6 });

function supplyOf(project: Project, g: GridSource, id: string): Supply {
  const maxZ = mvNetworkImpedance(project, g, 1000, 'max'), minZ = mvNetworkImpedance(project, g, 1000, 'min');
  const dead = maxZ === OPEN_SUPPLY_Z;
  const noMin = (g as LevelSource).noMin ?? meshGap(g, 'min');
  const same = maxZ && minZ && maxZ.r === minZ.r && maxZ.x === minZ.x;
  return {
    id, name: g.name || g.id, kv: g.kv,
    ...(maxZ && !dead ? { max: asLevel(maxZ, C_MV) } : {}),
    ...(minZ && minZ !== OPEN_SUPPLY_Z && !same ? { min: asLevel(minZ, C_MV_MIN) } : {}),
    ...(dead ? { dead: true } : {}),
    ...(noMin ? { noMin } : {}),
    inverters: mvBusSources(project, g).filter((s) => !mvSourceIsMachine(s)).map((s) => ({
      id: s.id, name: s.name, kind: s.kind, kva: s.kva, ...(s.units ? { units: s.units } : {}), ...(s.faultMultiple ? { faultMultiple: s.faultMultiple } : {})
    }))
  };
}

export function buildMvSupply(project: Project, exportedAt = new Date().toISOString()): MvSupplyPackage {
  const supplies = new Map<string, Supply>();
  const add = (g: GridSource) => {
    if (!supplies.has(g.id)) supplies.set(g.id, supplyOf(project, g, g.id));
    return g.id;
  };
  // A transformer with no RMU is fed by the project's first source, so that one leads the list.
  const first = project.gridSources?.[0];
  if (first) add(first);
  const notCovered: string[] = [];
  const transformers = transformerBoards(project).flatMap((b) => {
    const mesh = meshGridOf(project, b.rmu), both = mesh ? undefined : changeoverSources(project, b);
    const normal = mesh ?? both?.normal ?? gridSourceOf(project, b);
    if (!normal) return [];
    return [{ boardId: b.id, supplyId: add(normal), ...(both && both.other.id !== both.normal.id ? { alternateSupplyId: add(both.other) } : {}) }];
  });
  if ((project.gridSources ?? []).some((g) => g.off)) notCovered.push('Island running (grid off): minimum fault currents from MV inverters.');
  if (project.mvLinks?.length) notCovered.push('MV mesh: minimum fault level of coupled transformers on different RMUs.');
  return { schema: EXCHANGE_SCHEMA, version: EXCHANGE_VERSION, kind: 'mv-supply', projectName: project.name, exportedAt, supplies: [...supplies.values()], transformers, notCovered };
}

/** The project as LV sees it with a supply package: the MV network replaced by the package's equivalent sources. The
 * result is for calculation; it is not meant to be saved yet. */
export function applyMvSupply(project: Project, pkg: MvSupplyPackage): Project {
  const gridSources = pkg.supplies.map((s) => levelSource(s, C_MV_MIN / C_MV));
  const mvSources: MvSource[] = pkg.supplies.flatMap((s) => s.inverters.map((i) => ({ ...i, gridSourceId: s.id, faultMultiple: i.faultMultiple })));
  const rmus = new Map<string, Rmu>();
  const loops = new Map<string, MvLoop>();
  const loopOf = (supplyId: string) => {
    const id = `supply:${supplyId}`;
    loops.set(id, { id, name: id, sourceId: supplyId, networkType: 'radial' });
    return id;
  };
  const boards = project.boards.map((b) => {
    const t = pkg.transformers.find((x) => x.boardId === b.id);
    if (!t) return b;
    // A transformer with no RMU keeps none, unless its supply is not the first: then it needs one to name it.
    const rmu = b.rmu?.trim() || (t.supplyId === pkg.supplies[0]?.id ? undefined : `bridge:${b.id}`);
    if (rmu) {
      rmus.set(rmu, {
        name: rmu, config: 'RRT', sourceId: t.supplyId,
        ...(t.alternateSupplyId ? { loopId: loopOf(t.supplyId), altLoopId: loopOf(t.alternateSupplyId) } : {})
      });
    }
    return rmu === b.rmu ? b : { ...b, rmu };
  });
  const { mvLinks: _links, mvLinksParallel: _parallel, ...rest } = project;
  return { ...rest, boards, gridSources, mvSources, rmus: [...rmus.values()], mvLoops: [...loops.values()] };
}

/** An 'mv-supply' package read from a file's text; throws with a message for the user. */
export function readMvSupply(text: string): MvSupplyPackage {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('This is not a JSON file.'); }
  const parsed = mvSupplyPackage.safeParse(raw);
  if (parsed.success) return parsed.data;
  const demand = (raw as { kind?: unknown } | null)?.kind === 'lv-demand';
  throw new Error(demand ? 'This is an LV demand file. Choose the MV supply file exported from MV Design Studio.' : 'This is not an MV supply file from MV Design Studio.');
}
