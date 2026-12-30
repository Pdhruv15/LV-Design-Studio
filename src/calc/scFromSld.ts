import { addZ, C_MV, cableImpedance, circuitNeutralZ, OPEN_SUPPLY_Z, mvNetworkImpedance, supplyFor, C_MV_MIN, DEFAULT_TRANSFORMER_XR, GENERATOR_XD_SUBTRANSIENT_PCT, GENERATOR_XR, INVERTER_FAULT_MULTIPLE, MV_INVERTER_FAULT_MULTIPLE, feedsFault, inIsland, inverterContribution, inverterOnlyIsland, invertersOn, motorsRun, gridAtMvBus, gridFaultMva, gridFaultMvaMin, parallelGroup, runsOf, standbyXdPct, supplySourceLevel, supplyArrangement, supplyArrangementsCapped, parallelZ, transformerZ, type Impedance, type LevelSource } from './electrical';
import { calcGridSources, calcMvSources } from './importedSupply';
import { meshCutsAll, meshGridOf, meshGroupMinZ } from './mvMeshLevels';
import { mvRatedKva, mvSourceFormsIsland, mvSourceIsMachine, stepUpOf } from './mvSources';
import { boardVoltageV } from './boardVoltage';
import { DEFAULT_FAMILY, feederFamily } from './cableFamily';
import { isMotor, runningKva, starterOf } from './motor';
import { minCableImpedance, supplyMinZ } from './minFault';
import { busductZ } from './busduct';
import { BUSWAY_R_DATA_TO_20C, buswayTapOf } from './busway';
import { baseMvaOf, peakFactor } from './perUnit';
import { solveSketch, SC_MOTOR_PF, type ScBus, type ScFaultPoint, type ScResult, type ScSketch, type ScSolution } from './scSketch';
import { transformerPrimaryKv } from './transformerVoltage';
import { alternateOf, asNormallyFed, feederGrid } from './mvAlternate';
import { supplyIncomerFeeder, type Board, type Feeder, type FaultPoint, type GridSource, type Project } from '../types';
import type { FaultPointResult } from './faultPoints';
import { typicalImpedancePct } from './sizeLists';

// The short circuit study on the SLD with several voltage levels. A short circuit project with an in-line transformer
// (a transformer on a feeder between two boards, `Feeder.inlineTx`; the board below it has its own `Board.voltageV`) cannot
// be read board by board with the one project voltage, so its SLD network is turned into an `ScSketch` (src/calc/scSketch.ts,
// per unit, nodal) and solved there. With one voltage level the board-by-board study stays as it is: this file is not used.
// Only the short circuit purpose reads it; a full project never does.

const positive = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
/** The minimum level of a grid source as the board study takes it: from MVA or from kA, never above the maximum. */
const gridMin = (g: GridSource | undefined): number | undefined => g && gridFaultMvaMin(g);

/** A network with no MV level given is an infinite source: a fault level so large its impedance is nil. */
const INFINITE_MVA = 1e12;
/** X/R of a source that is all reactance (the placeholder source): large, not infinite. */
const XR_REACTIVE = 1e6;
const m = (v: number): string => String(+v.toFixed(1));

/** Whether any circuit has an in-line transformer. */
export const hasInlineTx = (p: Pick<Project, 'feeders'>): boolean => p.feeders.some((f) => !!f.inlineTx);

/** True for a short circuit study that the sketch solver reads: an in-line transformer, active MV sources, an off/split grid source, or multiple board voltages. */
export function scNeedsSolver(p: Project): boolean {
  if (p.purpose !== 'shortCircuit') return false;
  if (hasInlineTx(p)) return true;
  if (calcMvSources(p).some((s) => !s.off)) return true;
  if (calcGridSources(p).some((g) => g.off || g.couplerOpen)) return true;
  return new Set([p.voltageV, ...p.boards.map((b) => b.voltageV).filter(positive)]).size > 1;
}

export { boardVoltageV };

/** What the study says under its fault figures when it could not try every arrangement of the changeover supplies. */
export const scArrangementNote = (p: Project): string | undefined =>
  (scNeedsSolver(p) && supplyArrangementsCapped(p) ? 'Too many supply arrangements: maximum may be low' : undefined);

/** The boards below a board through plain cables (an in-line transformer further down starts its own level), the board first. */
function levelBoards(project: Project, boardId: string): string[] {
  const out = [boardId];
  for (let i = 0; i < out.length; i++) {
    for (const f of project.feeders) {
      if (f.boardId !== out[i] || !f.feedsBoardId || f.inlineTx || out.includes(f.feedsBoardId)) continue;
      if (project.boards.find((b) => b.id === f.feedsBoardId)?.upstreamId === out[i]) out.push(f.feedsBoardId);
    }
  }
  return out;
}

/** Sets the voltage of the board below an in-line transformer and of every board below it on the same level; undefined clears it. */
export function setLevelVoltage(project: Project, boardId: string, voltageV: number | undefined): Project {
  const ids = new Set(levelBoards(project, boardId));
  return { ...project, boards: project.boards.map((b) => {
    if (!ids.has(b.id)) return b;
    const { voltageV: _old, ...rest } = b;
    return voltageV !== undefined ? { ...rest, voltageV } : rest;
  }) };
}

/** Standard secondary voltage a new in-line transformer starts with: 400 V, or 415 V on a 400 V board. */
export const inlineDefaultSecondaryV = (primaryV: number): number => (Math.abs(primaryV - 400) < 1 ? 415 : 400);

/** A new in-line transformer's data. */
export const newInlineTx = (): NonNullable<Feeder['inlineTx']> => ({ sourceKva: 250, sourceImpedancePct: typicalImpedancePct(250) });

/** Puts an in-line transformer on the incoming cable of a board (its secondary becomes the board's voltage); undefined when the feeder feeds no board. */
export function addInlineTx(project: Project, feederId: string): Project | undefined {
  const f = project.feeders.find((x) => x.id === feederId);
  if (!f?.feedsBoardId || !project.boards.some((b) => b.id === f.feedsBoardId)) return undefined;
  const next = { ...project, feeders: project.feeders.map((x) => (x.id === feederId ? { ...x, inlineTx: f.inlineTx ?? newInlineTx() } : x)) };
  return f.inlineTx ? next : setLevelVoltage(next, f.feedsBoardId, inlineDefaultSecondaryV(boardVoltageV(project, f.boardId)));
}

/** Takes the in-line transformer off a circuit; the boards below return to the voltage of the board above. */
export function removeInlineTx(project: Project, feederId: string): Project {
  const f = project.feeders.find((x) => x.id === feederId);
  if (!f?.inlineTx) return project;
  const next = { ...project, feeders: project.feeders.map((x) => { if (x.id !== feederId) return x; const { inlineTx: _tx, ...rest } = x; return rest; }) };
  return f.feedsBoardId ? setLevelVoltage(next, f.feedsBoardId, undefined) : next;
}

// ---- The SLD network as a sketch ----

interface Built { sketch: ScSketch; problems: Map<string, string> }

/** The ids of main boards joined to this one by closed couplers share one bus. */
function busOf(project: Project, boardId: string): string {
  const group = parallelGroup(project, boardId);
  return group.length > 1 ? group.map((b) => b.id).sort()[0] : boardId;
}

/** The network as a sketch. Transformers that can change over stand on the supplies of the arrangement that gives the
 * highest (`max`) or the lowest (`min`) fault on their coupled busbar, as the boards' own calculation takes it. */
function sketchOf(project: Project, mode: 'max' | 'min' = 'max'): Built {
  const buses: ScBus[] = [], ids = new Set<string>(), problems = new Map<string, string>();
  const sketch: ScSketch = { id: 'sld', name: project.name, baseMva: baseMvaOf(project), buses, sources: [], transformers: [], cables: [], generators: [], motors: [], inverters: [], faultPoints: [] };
  const bus = (id: string, name = id): string => { if (!ids.has(id)) { ids.add(id); buses.push({ id, name }); } return id; };
  const boardBus = (b: Board): string => bus(busOf(project, b.id), b.id);
  const kvOf = (b: Board): number => boardVoltageV(project, b.id) / 1000;

  const arranged = new Map<string, (b: Board) => GridSource | undefined>(); // by coupled busbar
  // The lowest fault of coupled transformers on several mesh RMUs: one source behind them, with the impedance that gives
  // the level worked on the RMUs together.
  const together = new Map<string, GridSource | null>(); // by coupled busbar
  const meshTogether = (b: Board): GridSource | undefined => {
    const key = busOf(project, b.id);
    let hit = together.get(key);
    if (hit === undefined) {
      const mesh = parallelGroup(project, b.id).filter((x) => { const g = meshGridOf(project, x.rmu); return x.sourceKva && x.sourceImpedancePct && g && !g.dead && !g.noMin; });
      hit = null;
      const group = parallelGroup(project, b.id), onMesh = group.filter((x) => meshGridOf(project, x.rmu));
      // With a board on an ordinary supply that runs and an outage that cuts off every mesh board, the mesh gives nothing.
      const runs = group.some((x) => !onMesh.includes(x) && !x.supplyOff && mvNetworkImpedance(project, supplyFor(project, x, 'min'), boardVoltageV(project, x.id), 'min') !== OPEN_SUPPLY_Z);
      if (runs && meshCutsAll(project, onMesh.map((x) => x.rmu!))) {
        hit = { id: `mesh:cut:${key}`, name: 'MV mesh', kv: meshGridOf(project, onMesh[0].rmu)!.kv, noMin: 'cut off by one outage' } as LevelSource;
      } else if (new Set(mesh.map((x) => x.rmu!.trim())).size > 1) {
        const v = boardVoltageV(project, b.id);
        const zt = mesh.map((x) => ({ rmu: x.rmu, z: transformerZ(x.sourceKva!, x.sourceImpedancePct!, v, x.sourceXr, x.sourcePkKw, 'min') }));
        const total = meshGroupMinZ(project, zt, v);
        const own = parallelZ(zt.map((x) => x.z)), kv = meshGridOf(project, mesh[0].rmu)!.kv, k = ((kv * 1000) / v) ** 2;
        if (total) {
          // Never under what the transformers leave of it: a higher resistance only lowers the current.
          const r = Math.max(0, total.r - own.r) * k, x = Math.max(0, total.x - own.x) * k, z = Math.hypot(r, x);
          if (z > 0) hit = { id: `mesh:together:${key}`, name: 'MV mesh', kv, faultKaMin: (C_MV_MIN * kv) / (Math.sqrt(3) * z), xrMin: r > 0 ? x / r : XR_REACTIVE } as LevelSource;
        }
      }
      together.set(key, hit);
    }
    const g = hit ? meshGridOf(project, b.rmu) : undefined;
    return g && !g.dead && (!g.noMin || hit!.id.startsWith('mesh:cut:')) ? hit! : undefined;
  };
  const supplyOfBoard = (b: Board): GridSource | undefined => {
    if (mode === 'min') { const hit = meshTogether(b); if (hit) return hit; }
    const key = busOf(project, b.id);
    let pick = arranged.get(key);
    if (!pick) {
      const group = parallelGroup(project, b.id);
      pick = supplyArrangement(project, group.length ? group : [b], mode, boardVoltageV(project, b.id));
      arranged.set(key, pick);
    }
    return pick(b);
  };
  for (const b of project.boards) {
    const here = boardBus(b);
    if (!b.upstreamId && !b.supplyOff) {
      if (b.sourceKva && b.sourceImpedancePct) {
        // Grid source (its fault level, else an infinite MV network; omitted when off), then the transformer to the main board.
        const g = supplyOfBoard(b), mva = g ? gridFaultMva(g) : undefined;
        const gid = g?.id ?? `none:${b.id}`;
        const mv = bus(`MV:${gid}`, g?.name || 'MV supply');
        if (!g?.off && !sketch.sources.some((s) => s.id === gid)) {
          const kv = g?.kv ?? transformerPrimaryKv(project, b);
          const level = g?.id.startsWith('mesh:') ? (g as LevelSource) : undefined;
          if (level) sketch.sources.push({ id: gid, busId: mv, kv, faultMva: mva ?? INFINITE_MVA, ...(level.noMin ? { noMin: true } : { faultKaMin: level.faultKaMin, xrMin: level.xrMin }), ...(mva ? { xr: level.xr } : {}) });
          else sketch.sources.push({ id: gid, busId: mv, kv, faultMva: mva ?? INFINITE_MVA, ...(mva || gridMin(g) ? { faultMvaMin: gridMin(g), xr: gridAtMvBus(g!).xr } : {}) });
        }
        sketch.transformers.push({ id: `T:${b.id}`, name: `Transformer at ${b.id}`, fromBusId: mv, toBusId: here, kva: b.sourceKva, primaryKv: transformerPrimaryKv(project, b), secondaryKv: kvOf(b), zPct: b.sourceImpedancePct, xr: b.sourceXr, pkKw: b.sourcePkKw, vectorGroup: b.vectorGroup, tapPct: b.sourceTapPct });
      } else {
        // A supply with a stated, calculated or assumed level, and its incoming cable: the level's own impedance gives its fault MVA.
        const z = supplySourceLevel(project, b).z, zAbs = Math.hypot(z.r, z.x), v = boardVoltageV(project, b.id);
        const cable = supplyIncomerFeeder(b), from = cable ? bus(`SRC:${b.id}`, `Source of ${b.id}`) : here;
        sketch.sources.push({ id: `S:${b.id}`, busId: from, kv: v / 1000, faultMva: (C_MV * v * v) / zAbs / 1e6, xr: z.r > 0 ? z.x / z.r : XR_REACTIVE, zMinOhm: supplyMinZ(project, b) });
        if (cable) sketch.cables.push({ id: `${b.id}:supply`, fromBusId: from, toBusId: here, csaMm2: cable.cableCsaMm2, family: DEFAULT_FAMILY, lengthM: cable.lengthM, runs: runsOf(cable) });
      }
    }
    if (b.standby?.parallel && positive(b.standby.kva)) {
      sketch.generators.push({ id: `G:${b.id}`, name: `Generator at ${b.id}`, busId: here, kva: b.standby.kva, xdSubPct: standbyXdPct(b), ...(positive(b.standby.xdTransientPct) ? { xdTransPct: b.standby.xdTransientPct } : {}), ...(positive(b.standby.raPct) ? { raPct: b.standby.raPct } : {}), xr: GENERATOR_XR, minOff: true });
    }
  }

  // MV sources on the MV switchboards (section A = MV:<gid>, section B = MV:<gid>:B when couplerOpen, else section A).
  const activeMv = calcMvSources(project).filter((s) => !s.off && positive(mvRatedKva(s)));
  const busFormed = (g: GridSource, onB: boolean): boolean => {
    if (!onB && !g.off) return true;
    return activeMv.some((s) => {
      const sg = s.gridSourceId ? calcGridSources(project).find((x) => x.id === s.gridSourceId) : project.gridSources?.[0];
      return sg?.id === g.id && (s.section === 'B' && !!g.couplerOpen) === onB && mvSourceFormsIsland(s);
    });
  };
  for (const s of activeMv) {
    const kva = mvRatedKva(s);
    const g = s.gridSourceId ? calcGridSources(project).find((x) => x.id === s.gridSourceId) : project.gridSources?.[0];
    if (!g || !positive(g.kv)) continue;
    const onB = s.section === 'B' && !!g.couplerOpen;
    if (!busFormed(g, onB)) continue;
    const mvBus = onB ? bus(`MV:${g.id}:B`, `${g.name || g.id} (section B)`) : bus(`MV:${g.id}`, g.name || 'MV supply');
    let srcBus = mvBus, srcKv = g.kv;
    const step = stepUpOf(s);
    if (step) {
      srcBus = bus(`MVS:${s.id}`, `${s.name || s.id} LV`);
      srcKv = step.lvKv;
      sketch.transformers.push({ id: `T:MVS:${s.id}`, name: `Step-up ${s.name || s.id}`, fromBusId: mvBus, toBusId: srcBus, kva: step.kva, primaryKv: g.kv, secondaryKv: step.lvKv, zPct: step.zPct, xr: positive(step.xr) ? step.xr : DEFAULT_TRANSFORMER_XR });
    }
    const island = !!g.off || onB;
    if (mvSourceIsMachine(s)) {
      sketch.generators.push({
        id: `MVG:${s.id}`, name: s.name || s.id, busId: srcBus, kva, kv: srcKv,
        xdSubPct: positive(s.xdPct) ? s.xdPct : GENERATOR_XD_SUBTRANSIENT_PCT,
        ...(positive(s.xdTransientPct) ? { xdTransPct: s.xdTransientPct } : {}),
        ...(positive(s.raPct) ? { raPct: s.raPct } : {}),
        xr: positive(s.xr) ? s.xr : GENERATOR_XR,
        ...(island ? {} : { minOff: true })
      });
    } else {
      const k = positive(s.faultMultiple) ? s.faultMultiple : (s.kind === 'pv' || s.kind === 'wind' || s.kind === 'battery' ? MV_INVERTER_FAULT_MULTIPLE[s.kind] : INVERTER_FAULT_MULTIPLE);
      sketch.inverters!.push({ id: `MVI:${s.id}`, name: s.name || s.id, busId: srcBus, kva, k, kv: srcKv, ...(island ? { minOn: true } : {}) });
    }
  }

  const marked = new Set((project.faultPoints ?? []).map((p) => p.feederId).filter((x): x is string => !!x));
  for (const f of project.feeders) {
    const from = project.boards.find((b) => b.id === f.boardId);
    if (!from) continue;
    const cable = (to: string, fromBus: string) => sketch.cables.push({ id: f.id, fromBusId: fromBus, toBusId: to, csaMm2: f.cableCsaMm2, family: feederFamily(project, f), lengthM: f.lengthM, runs: runsOf(f), busduct: f.busduct });
    const child = f.feedsBoardId ? project.boards.find((b) => b.id === f.feedsBoardId && b.upstreamId === f.boardId) : undefined;
    if (child) {
      let a = boardBus(from);
      const b = boardBus(child), tap = buswayTapOf(project, child.id);
      if (tap) { // a board on a busbar riser: the busway up to its tap-off, then the feeder
        const off = bus(`TAP:${f.id}`, `Tap-off of ${child.id}`);
        sketch.cables.push({ id: `BW:${f.id}`, fromBusId: a, toBusId: off, csaMm2: tap.type.csaMm2, family: DEFAULT_FAMILY, lengthM: tap.lengthM, busduct: { rMohmPerM: tap.type.rMohmPerM / BUSWAY_R_DATA_TO_20C, xMohmPerM: tap.type.xMohmPerM } });
        a = off;
      }
      if (f.inlineTx?.sourceKva && f.inlineTx.sourceImpedancePct) {
        // The transformer next to the board it leaves, the cable on its secondary side.
        const t = f.inlineTx, secKv = kvOf(child), tx = f.lengthM > 0 ? bus(`TX:${f.id}`, `Transformer on ${f.id}`) : b;
        sketch.transformers.push({ id: `T:${f.id}`, name: `Transformer on ${f.id}`, fromBusId: a, toBusId: tx, kva: t.sourceKva!, primaryKv: positive(t.sourcePrimaryKv) ? t.sourcePrimaryKv : kvOf(from), secondaryKv: secKv, zPct: t.sourceImpedancePct!, xr: t.sourceXr ?? DEFAULT_TRANSFORMER_XR, pkKw: t.sourcePkKw, vectorGroup: t.vectorGroup, tapPct: t.sourceTapPct });
        if (f.lengthM > 0) cable(b, tx);
      } else cable(b, a);
    } else if (!f.feedsBoardId && (marked.has(f.id) || (motorsRun(project) && isMotor(f) && starterOf(f) !== 'VFD' && f.loadKw > 0) || (feedsFault(f) && invertersOn(project, f.boardId)))) {
      // A load circuit: a dead end for a fault point on its cable, and a motor's contribution when it runs.
      const end = bus(`END:${f.id}`, f.id);
      cable(end, boardBus(from));
      if (motorsRun(project) && isMotor(f) && starterOf(f) !== 'VFD' && f.loadKw > 0) sketch.motors.push({ id: `M:${f.id}`, busId: end, kw: runningKva(f) * SC_MOTOR_PF });
      const island = inIsland(project, from), inv = invertersOn(project, from.id) ? inverterContribution(project, f, island) : undefined;
      if (inv) sketch.inverters!.push({ id: `I:${f.id}`, name: `${inv.kind === 'pv' ? 'PV' : inv.kind === 'battery' ? 'Battery' : 'Wind'} ${f.id}`, busId: end, kva: inv.kva, k: inv.k, kv: boardVoltageV(project, from.id) / 1000, ...(inv.machine ? { xdPct: f.xdPct } : {}), ...(island ? { minOn: true } : {}) });
    }
  }

  // Fault points on a board or a circuit (the MV ones, on an RMU or a primary, are the grid source's own: faultPoints.ts).
  for (const p of project.faultPoints ?? []) {
    if (p.rmuName || p.txBoardId) continue;
    const f = p.feederId ? project.feeders.find((x) => x.id === p.feederId) : undefined;
    const board = project.boards.find((x) => x.id === (f ? f.boardId : p.boardId));
    if (p.feederId && !f) { problems.set(p.id, `circuit ${p.feederId} is not in the project`); continue; }
    if (!board) { problems.set(p.id, p.boardId ? `board ${p.boardId} is not in the project` : 'the mark is on no board or circuit'); continue; }
    const fp: ScFaultPoint = { id: p.id, name: p.id };
    if (f) {
      const d = p.distanceM ?? f.lengthM;
      if (d < 0 || d > f.lengthM) { problems.set(p.id, `${m(d)} m is not on the ${m(f.lengthM)} m cable of ${f.id}`); continue; }
      if (sketch.cables.some((c) => c.id === f.id)) {
        fp.cableId = f.id; fp.distanceM = d;
        if (f.cores < 3) { // back through this cable's neutral and those of the incomers above it
          const share = f.lengthM > 0 ? d / f.lengthM : 0;
          const back = (own: Impedance, mode: 'max' | 'min'): Impedance => addZ(circuitNeutralZ(project, f, mode), { r: own.r * share, x: own.x * share });
          fp.neutralOhm = { max: back(busductZ(f, 'max') ?? cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), feederFamily(project, f)), 'max'), min: back(minCableImpedance(project, f), 'min') };
        }
      }
      else if (f.feedsBoardId && project.boards.some((b) => b.id === f.feedsBoardId)) fp.busId = busOf(project, f.feedsBoardId);
      else { problems.set(p.id, `circuit ${f.id} has no cable in the network`); continue; }
    } else fp.busId = busOf(project, board.id);
    sketch.faultPoints.push(fp);
  }
  return { sketch, problems };
}

/** The sketch of the SLD network (exported for the tests). */
export const scSketchOfProject = (project: Project): ScSketch => sketchOf(project).sketch;

export interface ScStudy { sketch: ScSketch; solution: ScSolution; problems: Map<string, string> }
const cache = new WeakMap<Project, ScStudy>();

/** The short circuit study of the SLD network, solved once per project object. */
export function scStudyOf(project: Project): ScStudy {
  const hit = cache.get(project);
  if (hit) return hit;
  const { sketch, problems } = sketchOf(project);
  let solution = solveSketch(sketch);
  // With a changeover the lowest fault can come from another arrangement of the supplies: solved on its own.
  if (project.rmus?.some((r) => r.altLoopId) || project.mvLinks?.length) {
    const low = sketchOf(project, 'min').sketch;
    if (JSON.stringify(low) !== JSON.stringify(sketch)) solution = withMinimum(solution, solveSketch(low));
  }
  const study = { sketch, solution, problems };
  cache.set(project, study);
  return study;
}

/** A solution with the minimum currents of another. */
function withMinimum(solution: ScSolution, low: ScSolution): ScSolution {
  const merge = (rows: ScResult[], from: ScResult[]) => {
    const min = new Map(from.map((r) => [r.id, r.ikMinKa]));
    return rows.map((r) => (min.has(r.id) ? { ...r, ikMinKa: min.get(r.id)! } : r));
  };
  return { ...solution, buses: merge(solution.buses, low.buses), faultPoints: merge(solution.faultPoints, low.faultPoints) };
}

/** The study of a grid source's MV busbar as normally fed (no changeover). A supply that is only an alternate feeds no
 * board then, so the study has no source for it; its grid is added here, with the sources already on its busbar. */
export function scMvBusStudy(project: Project, grid: GridSource): ScStudy {
  const study = scStudyOf(asNormallyFed(project));
  const mva = gridFaultMva(grid), busId = `MV:${grid.id}`;
  if (grid.off || !mva || study.sketch.sources.some((s) => s.id === grid.id) || !study.sketch.buses.some((b) => b.id === busId)) return study;
  if (!(project.rmus ?? []).some((r) => { const a = alternateOf(project, r.name); return a && feederGrid(project, a.alt)?.id === grid.id; })) return study;
  const sketch = { ...study.sketch, sources: [...study.sketch.sources, { id: grid.id, busId, kv: grid.kv, faultMva: mva, faultMvaMin: gridMin(grid), xr: gridAtMvBus(grid).xr }] };
  return { ...study, sketch, solution: solveSketch(sketch) };
}

/** The fault at a board's busbar from the sketch solver (Ik″, peak, kV), or undefined when no source reaches it. */
export function scBoardFault(project: Project, boardId: string): ScResult | undefined {
  return scStudyOf(project).solution.buses.find((r) => r.id === busOf(project, boardId));
}

const NONE = { kv: NaN, pu: { r: NaN, x: NaN, z: NaN }, xr: NaN, ikKa: NaN, kappa: NaN, ipKa: NaN };

/** The result of a mark on a board or a circuit in the same shape as the board-by-board study's (faultPoints.ts); the line-to-earth
 * current and the breaking capacity are left out: the earth loop and the devices are not part of this study. */
export function scFaultPointResult(project: Project, point: FaultPoint): FaultPointResult {
  const study = scStudyOf(project);
  const f = point.feederId ? project.feeders.find((x) => x.id === point.feederId) : undefined;
  const boardId = f ? f.boardId : point.boardId;
  let place = f ? `circuit ${f.id}` : boardId ? `${boardId} busbar` : 'not placed';
  const problem = study.problems.get(point.id);
  if (problem) return { point, place, problem, ...NONE };
  if (f) {
    const d = point.distanceM ?? f.lengthM;
    place = d <= 0 ? `${f.id} cable, at ${boardId}` : d >= f.lengthM ? `${f.id} cable, far end (${m(f.lengthM)} m)` : `${f.id} cable, ${m(d)} m from ${boardId}`;
  }
  const board = boardId ? project.boards.find((b) => b.id === boardId) : undefined;
  const r = study.solution.faultPoints.find((x) => x.id === point.id);
  if (!r) return { point, place, problem: 'no source reaches it (check the supply and the voltages)', ...NONE };
  const kappa = peakFactor(r.rPu, r.xPu);
  return { point, place, kv: r.kv, pu: { r: r.rPu, x: r.xPu, z: r.zPu }, xr: r.xr, ikKa: r.ikMaxKa, kappa, ipKa: r.ipKa, ...(Number.isFinite(r.ikMinKa) ? { ikMinKa: r.ikMinKa } : {}), ...(board && inverterOnlyIsland(project, board) ? { inverterOnly: true } : {}) };
}
