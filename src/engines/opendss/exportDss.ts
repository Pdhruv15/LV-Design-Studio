import { normalKw } from '../../calc/circuitDuty';
import { boardDiversity } from '../../calc/network';
import { riserShare } from '../../calc/riserShare';
import { busductPerKm } from '../../calc/busduct';
import { feederFamily, familyKey, isDefaultFamily } from '../../calc/cableFamily';
import { DEFAULT_TRANSFORMER_XR, GENERATOR_XR, boardDemandKw, lengthMissing, resistanceFactor, rOperatingOhmPerKm, runsOf, supplySourceLevel, validPowerFactor } from '../../calc/electrical';
import { boardVoltageV, feederVoltageV } from '../../calc/boardVoltage';
import { cablesSource } from '../../calc/cableTable';
import { getCable } from '../../calc/cableTable';
import { supplyIncomerFeeder, supplyXr, type Feeder, type Project } from '../../types';

/** Nominal MV voltage the transformer primary is modelled at. The upstream
 * network is a stiff (effectively infinite) source, matching the built-in
 * engine's assumption, so this value doesn't affect LV results. */
const MV_KV = 11;
const STIFF_SOURCE_MVA = 100000;

export interface DssExport {
  script: string;
  warnings: string[];
}

/** OpenDSS element/bus names can't contain spaces or dots (dots separate
 * node numbers), so anything outside [A-Za-z0-9_-] becomes '_'. */
export function dssName(s: string): string {
  return s.replace(/[^A-Za-z0-9_-]/g, '_');
}

/** Stable, case-insensitively unique OpenDSS names for project identifiers. */
export function uniqueDssNames(ids: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const id of ids) {
    if (out.has(id)) continue;
    const base = dssName(id) || '_';
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}_${n}`;
    used.add(name.toLowerCase());
    out.set(id, name);
  }
  return out;
}

/** Keeps imported/user text on one OpenDSS comment line. */
export function dssComment(s: string): string {
  return s.replace(/[\r\n\u2028\u2029]+/g, ' ');
}

const fmt = (n: number, digits = 6) => Number(n.toFixed(digits)).toString();
const busbar = (boardName: string) => `bb_${boardName}`;
const loadBus = (feederName: string) => `ld_${feederName}`;
const isSinglePhase = (f: Feeder) => f.cores === 2;
const usable = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n) && n > 0;

/** R (at the voltage-drop temperature) and X of a feeder's own cable type or busduct, Ω/km of one run, and the runs in parallel. */
export function feederPerKm(project: Project, f: Feeder): { r: number; x: number; runs: number } {
  const b = busductPerKm(f, 'op');
  if (b) return { ...b, runs: 1 };
  const family = feederFamily(project, f);
  return { r: rOperatingOhmPerKm(f.cableCsaMm2, project.vdTempC, family), x: getCable(f.cableCsaMm2, family).xOhmPerKm, runs: runsOf(f) };
}
/** One line code per cable type, size, phases and runs; a busduct has its own (R and X are typed on the feeder). */
const lineCodeName = (project: Project, name: string, f: Feeder) => {
  const ph = isSinglePhase(f) ? '1ph' : '3ph', runs = runsOf(f), family = feederFamily(project, f);
  if (f.busduct) return `busduct_${name}_${ph}`;
  return `${isDefaultFamily(family) ? 'cu' : `${familyKey(family)}-`}${String(f.cableCsaMm2).replace('.', 'p')}_${ph}${runs > 1 ? `_x${runs}` : ''}`;
};

/** What the script cannot show, for the .dss export and the engine comparison. */
export function diversityWarning(project: Project): string | undefined {
  const ids = project.boards.filter((b) => boardDiversity(project, b) !== 1 || project.busRisers?.some((r) => r.sourceBoardId === b.id && r.floors.some((x) => riserShare(project, { boardId: b.id, feedsBoardId: x.boardId }) !== 1))).map((b) => b.id);
  return ids.length ? `Diversity of ${ids.join(', ')} is not applied: the loads are at full demand, so the current and voltage drop of the incomers are higher than in the app.` : undefined;
}
/** The names the script gives to boards and feeders. */
export const dssNames = (project: Project) => ({ boards: uniqueDssNames(project.boards.map((b) => b.id)), feeders: uniqueDssNames(project.feeders.map((f) => f.id)) });

/** Why a feeder cannot be written, or undefined. */
function missingData(project: Project, f: Feeder): string | undefined {
  if (lengthMissing(f)) return 'no valid cable length';
  if (!usable(feederVoltageV(project, f))) return 'no valid voltage';
  if (f.feedsBoardId) return undefined;
  if (f.kvar) return Number.isFinite(f.kvar) ? undefined : 'no valid kvar';
  const kw = normalKw(f);
  return !Number.isFinite(kw) ? 'no valid load' : kw !== 0 && Number.isNaN(validPowerFactor(f.powerFactor)) ? 'no valid power factor' : undefined;
}
/** The Line of a cable between two buses (a feeder, or the incoming cable of a first board on an LV supply). */
const lineText = (project: Project, name: string, f: Feeder, bus1: string, bus2: string, nodes = '') =>
  `New Line.${name} phases=${isSinglePhase(f) ? 1 : 3} bus1=${bus1}${nodes} bus2=${bus2}${nodes} ` +
  `linecode=${lineCodeName(project, name, f)} length=${fmt(f.lengthM, 3)} units=m`;
const sourceBus = (boardName: string) => `src_${boardName}`;
const txBus = (feederName: string) => `tx_${feederName}`;
/** A transformer's R and X as % of its rating: from the load loss Pk when it is below Z, else Z split by X/R. */
function txPercent(kva: number, zPct: number, xrIn: number | undefined, pkKw: number | undefined): { rPct: number; xPct: number } {
  const xr = xrIn ?? DEFAULT_TRANSFORMER_XR;
  const pkPct = pkKw && pkKw > 0 ? (pkKw / kva) * 100 : 0; // load loss at 75 °C as % of the rating
  const byPk = pkPct > 0 && pkPct < zPct;
  const rPct = byPk ? pkPct : zPct / Math.sqrt(1 + xr * xr);
  return { rPct, xPct: byPk ? Math.sqrt(zPct ** 2 - pkPct ** 2) : rPct * xr };
}

/** Converts a project into a self-contained OpenDSS script (.dss) that
 * builds the same network — transformer, board busbars, feeder cables,
 * loads and PV — and runs a load flow plus a fault study. It can be opened
 * directly in OpenDSS (or loaded through DSS C-API) to cross-check the
 * built-in engine's results. */
export const MESH_NOT_COVERED = 'The MV mesh (links between RMUs) is not covered: each supply is taken as a source on its own, without the links.';

export function exportDss(project: Project): DssExport {
  const warnings: string[] = [];
  if (project.mvLinks?.length) warnings.push(MESH_NOT_COVERED);
  const kvLL = project.voltageV / 1000;
  const kvOf = (boardId: string) => boardVoltageV(project, boardId) / 1000; // a board's own level, else the project's
  const out: string[] = [];
  const { boards: boardNames, feeders: feederNames } = dssNames(project);
  const diversity = diversityWarning(project);
  if (diversity) warnings.push(diversity);
  const hz = usable(project.frequencyHz) ? project.frequencyHz : 50;
  if (hz !== project.frequencyHz) warnings.push('The project has no valid frequency: 50 Hz was written.');
  const boardName = (id: string) => boardNames.get(id) ?? dssName(id);
  const feederName = (id: string) => feederNames.get(id) ?? dssName(id);

  out.push(
    `! LV Design Studio — OpenDSS export`,
    `! Project: ${dssComment(project.name)}`,
    `! Exported: ${new Date().toISOString()}`,
    `!`,
    `! Modelling assumptions (same as the built-in engine):`,
    `!  - Stiff upstream MV network (${STIFF_SOURCE_MVA} MVA) at a nominal ${MV_KV} kV.`,
    `!  - Transformer %Z split into R/X by the board's X/R ratio (default ${DEFAULT_TRANSFORMER_XR}).`,
    `!  - A main board with no transformer but a stated supply fault level gets a Vsource on its own busbar (MVAsc = sqrt(3) x U x Ik, X/R as given, else ${DEFAULT_TRANSFORMER_XR}).`,
    `!    A source calculated from a generator or inverter rating is the same kind of equivalent: for the fault study only, not for the load flow.`,
    `!  - Cable R at operating temperature = ${resistanceFactor(project.vdTempC).toFixed(3)} x R20 (${project.vdTempC === undefined ? 'standard factor 1.2' : `copper at ${project.vdTempC} °C`}); cable data: ${cablesSource()}; capacitance ignored.`,
    `!  - Zero-sequence cable data is a placeholder (R0/X0 = R1/X1). Replace it`,
    `!    before relying on single-phase / earth-fault results.`,
    `!  - 2-core circuits are single-phase: phase + neutral loop modelled as one`,
    `!    conductor with 2x impedance.`,
    `!  - Loads are constant kW/kvar (model=1) at connected kW x demand factor.`,
    ...(diversity ? [`!    ${dssComment(diversity)}`] : []),
    `!  - Generation feeders are Generator elements that inject power, whereas the`,
    `!    built-in engine treats them like a load of the same current.`,
    `!  - Capacitor banks are Capacitor elements at their full rated kvar.`,
    ``,
    `Clear`,
    `Set DefaultBaseFrequency=${hz}`,
    `New Circuit.${dssName(project.name) || 'lvds'} basekv=${MV_KV} pu=1.0 phases=3 bus1=sourcebus MVAsc3=${STIFF_SOURCE_MVA} MVAsc1=${STIFF_SOURCE_MVA}`,
    ``
  );

  // --- Transformers: one per main (root) board that has source data ---
  out.push(`! ---- Transformers ----`);
  for (const b of project.boards.filter((b) => !b.upstreamId)) {
    if (!usable(kvOf(b.id))) {
      const w = `Main board ${b.id} has no valid voltage and was left unconnected.`;
      warnings.push(w);
      out.push(`! WARNING: ${dssComment(w)}`);
      continue;
    }
    if (!usable(b.sourceKva) || !usable(b.sourceImpedancePct)) {
      const level = supplySourceLevel(project, b), ka = level.basis === 'assumed' ? undefined : level.ka;
      if (ka) {
        // LV supply with a stated fault level: a source equivalent on the board's own busbar, at -30 deg
        // like the LV side of the delta-wye transformers, so a closed tie to one of them carries no circulating current.
        // With an incoming cable the source sits on its own bus (the supply point) and the cable joins it to the busbar.
        // A calculated source: a machine keeps its X/R (generator default 10); an inverter is resistive (0.1 keeps the export valid).
        const xr = level.basis === 'calculated' ? (level.z.x > 0 ? supplyXr(b) ?? GENERATOR_XR : 0.1) : supplyXr(b) ?? DEFAULT_TRANSFORMER_XR;
        const kvB = kvOf(b.id);
        const mva = fmt(Math.sqrt(3) * kvB * ka, 4);
        if (level.basis === 'calculated') {
          const w = `source equivalent of ${b.id} is for the fault study only: load-flow voltages are not valid`;
          warnings.push(w);
          out.push(`! WARNING: ${dssComment(w)}`);
        }
        out.push(
          `New Vsource.SRC_${boardName(b.id)} bus1=${supplyIncomerFeeder(b) ? sourceBus(boardName(b.id)) : busbar(boardName(b.id))} basekv=${fmt(kvB, 4)} pu=1.0 phases=3 angle=-30 ` +
            `MVAsc3=${mva} MVAsc1=${mva} x1r1=${fmt(xr)} x0r0=${fmt(xr)}`
        );
        continue;
      }
      warnings.push(`Main board ${b.id} has no transformer data (kVA / %Z) and was left unconnected.`);
      out.push(`! WARNING: ${dssComment(b.id)} has no transformer data — not connected to a source.`);
      continue;
    }
    const { rPct, xPct } = txPercent(b.sourceKva, b.sourceImpedancePct, b.sourceXr, b.sourcePkKw);
    out.push(
      `New Transformer.TX_${boardName(b.id)} phases=3 windings=2 buses=[sourcebus ${busbar(boardName(b.id))}] conns=[delta wye] ` +
        `kVs=[${MV_KV} ${fmt(kvOf(b.id))}] kVAs=[${b.sourceKva} ${b.sourceKva}] XHL=${fmt(xPct, 4)} %loadloss=${fmt(rPct, 4)} %noloadloss=0 %imag=0`
    );
  }
  // Closed bus couplers join the main busbars: the transformers run in parallel.
  const roots = new Set(project.boards.filter((b) => !b.upstreamId).map((b) => b.id));
  for (const t of (project.ties ?? []).filter((t) => t.closed && roots.has(t.a) && roots.has(t.b))) {
    out.push(`New Line.TIE_${dssName(t.id)} phases=3 bus1=${busbar(boardName(t.a))} bus2=${busbar(boardName(t.b))} switch=yes`);
  }
  out.push(``);

  // --- Line codes for every cable size in use ---
  out.push(`! ---- Cable line codes (ohm/km) ----`);
  const codes = new Map<string, string>();
  const incomers = project.boards.flatMap((b) => { const f = supplyIncomerFeeder(b); return f && supplySourceLevel(project, b).basis !== 'assumed' ? [{ board: b, feeder: f }] : []; });
  const skipped = new Map(project.feeders.flatMap((f) => { const why = missingData(project, f); return why ? [[f, why] as const] : []; }));
  for (const [f, id] of [...project.feeders.map((f) => [f, feederName(f.id)] as const), ...incomers.map((i) => [i.feeder, `SUPPLY_${boardName(i.board.id)}`] as const)]) {
    if (skipped.has(f)) continue;
    const single = isSinglePhase(f);
    const name = lineCodeName(project, id, f);
    if (codes.has(name)) continue;
    const k = single ? 2 : 1; // single-phase: go + return conductor
    const one = feederPerKm(project, f);
    const r = (one.r * k) / one.runs; // parallel runs
    const x = (one.x * k) / one.runs;
    codes.set(
      name,
      `New LineCode.${name} nphases=${single ? 1 : 3} r1=${fmt(r)} x1=${fmt(x)} r0=${fmt(r)} x0=${fmt(x)} c1=0 c0=0 units=km`
    );
  }
  out.push(...codes.values(), ``);

  // --- Incoming cables: from the supply point (source bus) to the busbar of a first board on an LV supply ---
  if (incomers.length) out.push(`! ---- Supply incomers ----`);
  for (const { board, feeder } of incomers) out.push(lineText(project, `SUPPLY_${boardName(board.id)}`, feeder, sourceBus(boardName(board.id)), busbar(boardName(board.id))));
  if (incomers.length) out.push(``);

  // --- Feeders: cable + load / generator, or cable to a downstream board ---
  out.push(`! ---- Feeders ----`);
  const boardIds = new Set(project.boards.map((b) => b.id));
  for (const f of project.feeders) {
    if (!boardIds.has(f.boardId)) {
      warnings.push(`Feeder ${f.id} is on unknown board ${f.boardId} and was skipped.`);
      continue;
    }
    const why = skipped.get(f);
    if (why) {
      const w = `Feeder ${f.id} has ${why} and was left out${f.feedsBoardId ? `, so board ${f.feedsBoardId} is not connected` : ''}.`;
      warnings.push(w);
      out.push(`! WARNING: ${dssComment(w)}`);
      continue;
    }
    const single = isSinglePhase(f);
    const phases = single ? 1 : 3;
    const nodes = single ? '.1' : '';
    const toBus = f.feedsBoardId ? busbar(boardName(f.feedsBoardId)) : loadBus(feederName(f.id));
    const name = feederName(f.id);

    out.push(`! ${dssComment(f.id)} — ${dssComment(f.name)}`);
    const t = f.inlineTx;
    if (t && f.feedsBoardId && t.sourceKva && t.sourceImpedancePct) {
      // An in-line transformer: from the busbar above to its own bus, then the cable (on the secondary side) to the board below.
      const { rPct, xPct } = txPercent(t.sourceKva, t.sourceImpedancePct, t.sourceXr, t.sourcePkKw);
      const conns = /^y/i.test(t.vectorGroup ?? '') ? 'wye wye' : 'delta wye';
      out.push(
        `New Transformer.TXI_${name} phases=3 windings=2 buses=[${busbar(boardName(f.boardId))} ${txBus(name)}] conns=[${conns}] ` +
          `kVs=[${fmt(kvOf(f.boardId))} ${fmt(kvOf(f.feedsBoardId))}] kVAs=[${t.sourceKva} ${t.sourceKva}] XHL=${fmt(xPct, 4)} %loadloss=${fmt(rPct, 4)} %noloadloss=0 %imag=0`
      );
      out.push(lineText(project, name, f, txBus(name), toBus, nodes));
    } else {
      if (f.inlineTx && f.feedsBoardId) warnings.push(`In-line transformer on ${f.id} has no kVA / %Z and was written as a cable only.`);
      out.push(lineText(project, name, f, busbar(boardName(f.boardId)), toBus, nodes));
    }

    if (f.feedsBoardId) {
      if (single) warnings.push(`Incomer ${f.id} is single-phase; downstream board ${f.feedsBoardId} will only be energised on phase 1.`);
      continue;
    }

    const kvF = feederVoltageV(project, f) / 1000;
    const kv = single ? kvF / Math.sqrt(3) : kvF;
    if (f.kvar) {
      out.push(`New Capacitor.${name} bus1=${loadBus(name)}${nodes} phases=${phases} kv=${fmt(kv, 4)} kvar=${fmt(f.kvar, 3)}`);
      continue;
    }
    const kw = normalKw(f);
    const element = f.generation ? 'Generator' : 'Load';
    out.push(
      `New ${element}.${name} bus1=${loadBus(name)}${nodes} phases=${phases} kv=${fmt(kv, 4)} kW=${fmt(kw, 3)} pf=${fmt(kw === 0 && Number.isNaN(validPowerFactor(f.powerFactor)) ? 1 : f.powerFactor, 3)} model=1`
    );
  }
  out.push(``);

  // --- Solve ---
  const mainKw = project.boards.filter((b) => !b.upstreamId).reduce((s, b) => s + boardDemandKw(project, b.id), 0);
  out.push(
    `! ---- Studies ----`,
    `! Total demand at main board(s): ${Number.isFinite(mainKw) ? `${fmt(mainKw, 1)} kW` : 'not available (missing load data)'}`,
    `Set voltagebases=[${[MV_KV, ...new Set((project.boards.length ? project.boards.map((b) => kvOf(b.id)) : [kvLL]).filter(usable).sort((a, b) => a - b).map((v) => fmt(v)))].join(' ')}]`,
    `Calcvoltagebases`,
    ``,
    `! Load flow`,
    `Solve`,
    `Show Voltages LN Nodes`,
    `Show Currents Elements`,
    ``,
    `! Fault study (3-phase, 1-phase and L-L faults at every bus)`,
    `Solve mode=faultstudy`,
    `Show Faults`,
    ``
  );

  return { script: out.join('\n'), warnings };
}
