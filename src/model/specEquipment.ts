import { gridFaultKa, rmuRecord, txKv, txRatio } from '../calc/hvSupply';
import { generatorBoards } from './generatorSets';
import { boardVoltageV } from '../calc/boardVoltage';
import { peText, starPointPe } from '../calc/protectiveConductor';
import { sizeUps } from '../calc/ups';
import { mvPlan } from '../diagram/mvArrangement';
import { incomerDeviceOf, lvSupplied, type Board, type IncomerDevice, type InlineTransformer, type Project } from '../types';
import { cableTypeOf } from './cableTypes';
import { atsOf, changeoverBreakers, isInterlocked } from './changeover';
import { DEFAULT_RISER_TAPE } from './earthRiser';
import { EARTH_CONDUCTOR_MM2, txUnits } from './earthingPlan';
import type { SpecField } from './specDoc';
import { mainBoards } from './transformers';
import { standbyAsBoard } from './standbyTx';

/** The specification's fields on the project's equipment: transformers, MV, generators, UPS, capacitor banks, cables
 * and earthing. Each reads what the drawings and the BOQ read, a value they take as standard included (vector group
 * Dyn11, ATS open transition), so the specification agrees with them. Where one item of a kind has no value the field
 * has none: a list that leaves an item out would read as complete. */

export const num = (v: number | undefined, unit: string) => (v !== undefined && Number.isFinite(v) && v > 0 ? `${v.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${unit}`.trim() : undefined);
export const txt = (v: string | undefined) => (v?.trim() ? v.trim() : undefined);
const count = (n: number) => (n > 0 ? String(n) : undefined);

type Value = string | undefined;
/** The different values of a list, each once: "Dyn11, Dyn5". None when the list is empty or one has no value. */
const each = (list: Value[]): Value => (list.length && list.every((x) => x !== undefined) ? [...new Set(list)].join(', ') : undefined);
/** Ratings with how many of each, largest first: "2 × 1,500 kVA, 1 × 1,000 kVA"; one alone is "1,000 kVA". */
function ratings(list: { rating?: number; units?: number }[], unit: string): Value {
  if (!list.length || list.some((x) => !num(x.rating, unit))) return undefined;
  const by = new Map<number, number>();
  for (const x of list) by.set(x.rating!, (by.get(x.rating!) ?? 0) + (x.units ?? 1));
  const rows = [...by].sort((a, b) => b[0] - a[0]);
  return rows.length === 1 && rows[0][1] === 1 ? num(rows[0][0], unit) : rows.map(([r, k]) => `${k} × ${num(r, unit)}`).join(', ');
}

const DEVICE: Record<Exclude<IncomerDevice, 'NONE'>, string> = { ACB: 'ACB', MCCB: 'MCCB', 'MCCB-NA': 'non-automatic MCCB', ISOL: 'isolator' };
const SPD = { T1: 'Type 1', T2: 'Type 2', 'T1+2': 'Type 1+2' };
const NEUTRAL = { solid: 'solidly earthed', resistance: 'earthed through a resistance', isolated: 'isolated from earth' };

/** The incomer as the SLD draws it: the ATS or the mains breaker of a board with a standby set, else its own device, else the supply's. */
function incomerOf(p: Project, b: Board): Value {
  if (b.standby) return isInterlocked(b) ? changeoverBreakers(p, b)?.mains.device : 'ATS';
  const own = incomerDeviceOf(b), supply = b.supply?.device;
  return own ? DEVICE[own] : supply && DEVICE[supply];
}

/** The project's transformers: on the main boards (two or more where the sizing gives them), and in line on a feeder.
 * `boardId`: the board each supplies. */
export function transformersOf(p: Project): { tx: Board | InlineTransformer; units: number; ratio: Value; boardId?: string; inLine?: boolean }[] {
  const units = txUnits(p);
  return [
    ...mainBoards(p).filter((b) => b.sourceKva).map((b) => ({ tx: b, units: units.get(b.id) ?? 1, ratio: txRatio(p, b) as Value, boardId: b.id })),
    ...(p.standbyTxs ?? []).map(standbyAsBoard).map((b) => ({ tx: b, units: 1, ratio: txRatio(p, b) as Value })),
    ...p.feeders.flatMap((f) => (f.inlineTx?.sourceKva ? [{ tx: f.inlineTx, to: f.feedsBoardId }] : []))
      .map(({ tx, to }) => ({ tx, units: 1, ratio: tx.sourcePrimaryKv && to ? `${tx.sourcePrimaryKv} / ${(boardVoltageV(p, to) / 1000).toFixed(3)} kV` : undefined, ...(to ? { boardId: to } : {}), inLine: true }))
  ];
}

/** The project's UPS units: each output board and each sized system (deduplicated when a system is on a rated board). */
export function upsOf(p: Project): { label: string; rating?: number }[] {
  const upsBoards = p.boards.filter((b) => b.kind === 'UPS' || b.upsKva);
  const rated = new Set(upsBoards.filter((b) => b.upsKva).map((b) => b.id));
  const systems = (p.upsSystems ?? []).filter((s) => !(s.boardId && rated.has(s.boardId)));
  const sized = new Set(systems.map((s) => s.boardId));
  return [
    ...upsBoards.filter((b) => !sized.has(b.id)).map((b) => ({ label: b.id, rating: b.upsKva })),
    ...systems.map((s) => ({ label: s.name?.trim() || s.boardId || s.id, rating: sizeUps(p, s).upsKva }))
  ];
}

/** The project's generators: standby sets, generators as the LV supply, and MV generators. */
export function generatorsOf(p: Project): { label: string; rating?: number; units: number; kind: 'standby' | 'supply' | 'mv' }[] {
  const mains = mainBoards(p);
  return [
    ...generatorBoards(p).map((b) => ({ label: b.id, rating: b.standby!.kva, units: 1, kind: 'standby' as const })),
    ...mains.filter((b) => lvSupplied(b) && b.supply?.kind === 'generator').map((b) => ({ label: b.id, rating: b.supply?.ratedKva, units: 1, kind: 'supply' as const })),
    ...(p.mvSources ?? []).filter((s) => s.kind === 'generator').map((s) => ({ label: s.name?.trim() || s.id, rating: s.kva, units: s.units ?? 1, kind: 'mv' as const }))
  ];
}

/** The MV voltages the project's MV voltage field is made from (kV). */
export function mvVoltagesOf(p: Project): number[] {
  const grids = p.gridSources ?? [];
  const raw = grids.length ? grids.map((g) => g.kv) : mainBoards(p).filter((b) => b.sourceKva).map((b) => Number(txKv(p, b)));
  return raw.filter((v): v is number => v !== undefined && Number.isFinite(v) && v > 0);
}

export function equipmentFields(p: Project): SpecField[] {
  const mains = mainBoards(p), main = mains[0];
  const txs = transformersOf(p), onBoards = mains.filter((b) => b.sourceKva);
  const grids = p.gridSources ?? [];
  const rmus = mvPlan(p).rings.flatMap((r) => r.items).flatMap((it) => (it.kind === 'rmu' ? [{ it, rec: rmuRecord(p, it.name) }] : []));
  const standby = p.boards.filter((b) => b.standby), ats = standby.flatMap((b) => atsOf(p, b) ?? []);
  const gens = generatorsOf(p);
  const ups = upsOf(p);
  const banks = p.feeders.filter((f) => f.loadType === 'capacitor' && f.kvar);
  const cables = p.feeders.filter((f) => !f.busduct).map((f) => cableTypeOf(p, f).label.replace(/ \(.*\)$/, '').replace(/^Fire-rated, /, 'fire-rated '));
  const tray = p.trays?.settings, earth = p.earthingPlan;
  const earthMm2 = earth?.conductorMm2 ?? EARTH_CONDUCTOR_MM2;
  const pe = (list: Board[], source: 'tx' | 'gen') => (earth ? each(list.map((b) => { const c = starPointPe(p, b, source, earthMm2); return c && peText(c); })) : undefined);
  const info = p.info;

  const group = (name: string, rows: [key: string, label: string, value: Value][]): SpecField[] => rows.map(([key, label, value]) => ({ key, label, group: name, value }));
  return [
    ...group('Project', [
      ['project.number', 'Project number', txt(info?.projectNo)],
      ['project.plot', 'Plot number', txt(info?.plotNo)],
      ['project.area', 'Area', txt(info?.area)],
      ['project.builtUp', 'Built-up area', num(info?.builtUpAreaM2, 'm²')],
      ['project.completion', 'Planned completion', txt(info?.plannedCompletion)],
      ['project.ambient', 'Ambient temperature', num(p.ambientC, '°C')],
      ['project.ground', 'Ground temperature', num(p.groundTempC, '°C')],
      ['project.soil', 'Soil thermal resistivity', num(p.soilResistivityKmW, 'K·m/W')],
      ['project.vdLimit', 'Voltage drop limit', num(p.vdLimitPct, '%')],
      ['project.standards', 'Project standards', each((p.standards ?? []).flatMap((s) => txt(s) ?? []))]
    ]),
    ...group('Main switchboard', [
      ['main.incomer', 'Incomer device', main && incomerOf(p, main)],
      ['main.icu', 'Incomer breaking capacity', num(main?.standby ? changeoverBreakers(p, main)?.mains.icuKa : main?.incomerBreaker?.icuKa, 'kA')],
      ['main.spd', 'Surge protection', main?.spd && SPD[main.spd]],
      ['main.ct', 'CT ratio', txt(main?.supply?.ctRatio) ?? txt(main?.protection?.ctRatio)],
      ['main.couplers', 'Bus couplers', ratings((p.ties ?? []).map((x) => ({ rating: x.ratingA })), 'A')]
    ]),
    ...group('Transformers', [
      ['tx.count', 'Number of transformers', count(txs.reduce((k, x) => k + x.units, 0))],
      ['tx.ratings', 'Transformer ratings', ratings(txs.map((x) => ({ rating: x.tx.sourceKva, units: x.units })), 'kVA')],
      ['tx.total', 'Total transformer capacity', num(txs.reduce((k, x) => k + x.units * x.tx.sourceKva!, 0), 'kVA')],
      ['tx.ratio', 'Transformer ratio', each(txs.map((x) => x.ratio))],
      ['tx.impedance', 'Transformer impedance', each(txs.map((x) => num(x.tx.sourceImpedancePct, '%')))],
      ['tx.vector', 'Transformer vector group', each(txs.map((x) => txt(x.tx.vectorGroup) ?? 'Dyn11'))] // Dyn11: as the SLD and the transformer schedule
    ]),
    ...group('MV network', [
      ['mv.voltage', 'MV voltage', each(grids.length ? grids.map((g) => num(g.kv, 'kV')) : onBoards.map((b) => `${txKv(p, b)} kV`))],
      ['mv.fault', 'MV fault current', each(grids.map((g) => num(gridFaultKa(g), 'kA')))],
      ['mv.withstand', 'MV switchboard withstand', each(grids.map((g) => (num(g.mvSwbKa, 'kA') ? `${num(g.mvSwbKa, 'kA')} for ${g.mvSwbS ?? 1} s` : undefined)))],
      ['mv.neutral', 'MV neutral', each(grids.map((g) => g.mvNeutral && NEUTRAL[g.mvNeutral]))],
      ['rmu.count', 'Number of RMUs', count(rmus.length)],
      ['rmu.type', 'RMU arrangement', each(rmus.map((x) => txt(x.it.config)))],
      ['rmu.rating', 'RMU rating', each(rmus.map(({ rec }) => (num(rec?.ratedKv, 'kV') && num(rec?.ratedA, 'A') ? `${num(rec!.ratedKv, 'kV')} ${num(rec!.ratedA, 'A')}` : undefined)))],
      ['rmu.withstand', 'RMU short-time withstand', each(rmus.map(({ rec }) => (num(rec?.ikKa, 'kA') ? `${num(rec!.ikKa, 'kA')} for ${rec!.ikDurationS ?? 1} s` : undefined)))],
      ['rmu.teeOff', 'RMU tee-off protection', each(rmus.map(({ it }) => (it.tOff === 'vcb' ? 'circuit breaker with relay' : it.tOff === 'fuse' ? 'switch-fuse' : undefined)))]
    ]),
    ...group('Generators', [
      ['gen.count', 'Number of standby generators', count(standby.length)],
      ['gen.ratings', 'Standby generator ratings', ratings(generatorBoards(p).map((b) => ({ rating: b.standby!.kva })), 'kVA')],
      ['gen.changeover', 'Changeover', each(standby.map((b) => (isInterlocked(b) ? 'interlocked mains and generator breakers' : 'automatic transfer switch (ATS)')))],
      ['gen.ats', 'ATS ratings', ratings(ats.map((a) => ({ rating: a.ratingA })), 'A')],
      ['gen.transition', 'ATS transition', each(ats.map((a) => `${a.transition} transition`))],
      ['gen.category', 'ATS utilisation category', each(ats.map((a) => a.category))],
      ['gen.supply', 'Generators as the supply', ratings(gens.filter((g) => g.kind === 'supply'), 'kVA')],
      ['gen.mv', 'MV generators', ratings(gens.filter((g) => g.kind === 'mv'), 'kVA')]
    ]),
    ...group('UPS', [
      ['ups.count', 'Number of UPS', count(ups.length)],
      ['ups.ratings', 'UPS ratings', ratings(ups, 'kVA')]
    ]),
    ...group('Power factor correction', [
      ['pfc.total', 'Capacitor banks, total', num(banks.reduce((k, f) => k + f.kvar!, 0), 'kvar')],
      ['pfc.steps', 'Capacitor bank steps', each(banks.map((f) => (f.capSteps ? `${f.capSteps} step${f.capSteps === 1 ? '' : 's'}` : undefined)))],
      ['pfc.detuning', 'Detuning reactor', each(banks.map((f) => num(f.detunedPct, '%')))]
    ]),
    ...group('Cables and containment', [
      ['cable.types', 'Cable types', each(cables)],
      ['tray.type', 'Cable tray type', txt(tray?.trayType)],
      ['tray.spare', 'Tray spare capacity', num(tray?.sparePct, '%')],
      ['tray.support', 'Tray support spacing', tray && num(tray.supportSpacingM ?? 1.5, 'm')] // 1.5: as the BOQ counts the supports
    ]),
    ...group('Earthing', [
      ['earthing.electrode', 'Earth electrode length', earth && num(earth.electrodeM ?? 3, 'm')], // 3: the schematic's own default
      ['earthing.txPe', 'Transformer star point conductor', pe(onBoards, 'tx')],
      ['earthing.genPe', 'Generator star point conductor', pe(standby, 'gen')],
      ['earthing.riser', 'Earth riser conductor', earth && (txt(earth.riserTape) ?? DEFAULT_RISER_TAPE)] // the riser sheet's own default
    ])
  ];
}
