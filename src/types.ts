import { CURRENT_SCHEMA, newProjectId } from './model/projectMigrate';
import { withUids } from './model/stableIds';
import type { AppliedReference } from './model/designReference';
import type { DesignRule } from './model/designRules';
export type FeederStatus = 'ok' | 'warn' | 'bad';

export type LoadType = 'general' | 'lighting' | 'sockets' | 'hvac' | 'motor' | 'fire-pump' | 'ev' | 'it' | 'pv' | 'capacitor';

export const LOAD_TYPES: { value: LoadType; label: string }[] = [
  { value: 'general', label: 'General' },
  { value: 'lighting', label: 'Lighting' },
  { value: 'sockets', label: 'Small power / sockets' },
  { value: 'hvac', label: 'HVAC' },
  { value: 'motor', label: 'Motor' },
  { value: 'fire-pump', label: 'Fire pump' },
  { value: 'ev', label: 'EV charging' },
  { value: 'it', label: 'IT / data' },
  { value: 'pv', label: 'Solar PV' },
  { value: 'capacitor', label: 'Capacitor bank' }
];

/** What feeds a first board's supply point; sets the symbol drawn on the SLD. */
export type SourceKind = 'utility' | 'generator' | 'pv' | 'wind' | 'battery' | 'other';
export const SOURCE_KINDS: { value: SourceKind; label: string }[] = [
  { value: 'utility', label: 'Utility supply' },
  { value: 'generator', label: 'Diesel generator' },
  { value: 'pv', label: 'Solar PV' },
  { value: 'wind', label: 'Wind' },
  { value: 'battery', label: 'Battery storage' },
  { value: 'other', label: 'Other' }
];

export type BreakerType = 'B' | 'C' | 'D' | 'MCCB' | 'ACB';

export const BREAKER_TYPES: { value: BreakerType; label: string }[] = [
  { value: 'B', label: 'MCB type B (Im 3–5 In)' },
  { value: 'C', label: 'MCB type C (Im 5–10 In)' },
  { value: 'D', label: 'MCB type D (Im 10–20 In)' },
  { value: 'MCCB', label: 'MCCB (adjustable Im)' },
  { value: 'ACB', label: 'ACB (adjustable Im)' }
];

export type BoardKind = 'MC' | 'LV-ACB' | 'MDB' | 'LV-MDB' | 'SMDB' | 'ESMDB' | 'DB' | 'EDB' | 'MCC' | 'EMCC' | 'EMDB' | 'LV-EMDB' | 'FP' | 'UPS';

export const BOARD_KINDS: { value: BoardKind; label: string }[] = [
  { value: 'MC', label: 'Meter cabinet (authority supply)' },
  { value: 'LV-ACB', label: 'LV ACB at the substation (main board remote)' },
  { value: 'MDB', label: 'Main distribution board' },
  { value: 'LV-MDB', label: 'LV main distribution board' },
  { value: 'SMDB', label: 'Sub-main distribution board' },
  { value: 'ESMDB', label: 'Emergency sub-main distribution board' },
  { value: 'DB', label: 'Distribution board' },
  { value: 'EDB', label: 'Emergency distribution board' },
  { value: 'MCC', label: 'Motor control centre (package panel)' },
  { value: 'EMCC', label: 'Emergency motor control centre (package panel)' },
  { value: 'EMDB', label: 'Emergency main distribution board' },
  { value: 'LV-EMDB', label: 'LV emergency main distribution board' },
  { value: 'FP', label: 'Fire pump panel' },
  { value: 'UPS', label: 'UPS output board' }
];

/** Panel sections drawn as labelled strips beside the busbar on the board sheet. */
export type PanelSection = 'fireAlarm' | 'control' | 'bms' | 'metering';
export const PANEL_SECTIONS: { value: PanelSection; label: string }[] = [
  { value: 'fireAlarm', label: 'Fire alarm interface' },
  { value: 'control', label: 'Control section' },
  { value: 'bms', label: 'BMS section' },
  { value: 'metering', label: 'Metering section' }
];

/** Point types from the DEWA load distribution schedule, in form order. */
export type PointType =
  | 'ltg' | 'cfan' | 'exfan' | 'shaver' | 's13' | 'wh' | 'hd' | 'cooker' | 's15' | 'wac' | 'sac' | 'pump' | 'spare1' | 'spare2'
  | 's13t' | 'fcu' | 'spur' | 'isol';

export const POINT_TYPES: { value: PointType; label: string; title: string }[] = [
  { value: 'ltg', label: 'LTG', title: 'Lighting point' },
  { value: 'cfan', label: 'C.FAN', title: 'Ceiling fan' },
  { value: 'exfan', label: 'EX.FAN', title: 'Exhaust fan' },
  { value: 'shaver', label: 'SH.S/O', title: 'Shaver socket-outlet' },
  { value: 's13', label: '13A S/O', title: '13 A socket-outlet' },
  { value: 'wh', label: 'W/H', title: 'Water heater' },
  { value: 'hd', label: 'H/D', title: 'Hand dryer' },
  { value: 'cooker', label: 'COOKER', title: 'Cooker' },
  { value: 's15', label: '15A S/O', title: '15 A socket-outlet' },
  { value: 'wac', label: "'W' A/C", title: 'Window type A/C' },
  { value: 'sac', label: "'S' A/C", title: 'Split type A/C' },
  { value: 'pump', label: 'WAT.PUMP', title: 'Water pump' },
  { value: 'spare1', label: 'OTHER 1', title: 'Other load (spare column)' },
  { value: 'spare2', label: 'OTHER 2', title: 'Other load (spare column)' },
  { value: 's13t', label: '13A T.S/O', title: '13 A twin socket-outlet' },
  { value: 'fcu', label: 'FCU', title: 'Fan coil unit' },
  { value: 'spur', label: 'SPUR O/L', title: 'Fused spur outlet' },
  { value: 'isol', label: 'ISOL', title: 'Isolator (equipment connection)' }
];

/** Point columns of a load schedule form, in order, with the form's own
 * headings. Point types used on a DB but not in its template are still
 * shown (after these), so nothing entered is ever hidden. */
export interface PointTemplate {
  id: string;
  name: string;
  columns: PointType[];
  labels?: Partial<Record<PointType, string>>;
}

export const POINT_TEMPLATES: PointTemplate[] = [
  {
    id: 'dewa-villa',
    name: 'Villa (LTG, EX.FAN … FCU, SPUR, ISOL, OTH)',
    columns: ['ltg', 'exfan', 'shaver', 's13', 's13t', 'wh', 'fcu', 'spur', 'isol', 'cooker', 'sac', 'pump', 'spare1'],
    labels: { s13: '13A S.S/O', sac: 'S A/C', spare1: 'OTH' }
  },
  {
    id: 'dewa-standard',
    name: 'Standard (LTG, C.FAN … W A/C, S A/C, OTHER 1–2)',
    columns: ['ltg', 'cfan', 'exfan', 'shaver', 's13', 'wh', 'hd', 'cooker', 's15', 'wac', 'sac', 'pump', 'spare1', 'spare2']
  }
];

/** Template for projects that don't name one (older projects). */
export const DEFAULT_POINT_TEMPLATE = 'dewa-standard';
/** Template for new projects: the DEWA villa submission form. */
export const NEW_PROJECT_POINT_TEMPLATE = 'dewa-villa';

export const pointTemplateOf = (p: Pick<Project, 'pointTemplate'>): PointTemplate =>
  POINT_TEMPLATES.find((t) => t.id === p.pointTemplate) ?? POINT_TEMPLATES.find((t) => t.id === DEFAULT_POINT_TEMPLATE)!;

/** Watts per point are user input (the schedule's WATT/UNIT row, per DB);
 * nothing is assumed, so a new DB starts at 0 W for every point type. */
export const DEFAULT_POINT_WATTS: Record<PointType, number> = {
  ltg: 0, cfan: 0, exfan: 0, shaver: 0, s13: 0, wh: 0, hd: 0, cooker: 0,
  s15: 0, wac: 0, sac: 0, pump: 0, spare1: 0, spare2: 0, s13t: 0, fcu: 0, spur: 0, isol: 0
};

/** One kind of equipment on a final circuit, e.g. 6 × L1 at 10 W. A circuit
 * with mixed fittings lists each kind; its point count for that type is the
 * sum of the quantities and its load is Σ quantity × unit watts (exact),
 * instead of count × the DB's single WATT / UNIT value. */
export interface CircuitLoadItem {
  /** Library reference (Loads.xlsx 'Reference', e.g. L1). Matched case-insensitively. */
  reference?: string;
  /** Library item name, or a description typed on the circuit. Older library rows without a reference link by name. */
  name: string;
  pointType: PointType;
  quantity: number;
  unitWatts: number;
}

/** Point types that make a circuit a lighting circuit (if it has only these). */
export const LIGHTING_POINTS: PointType[] = ['ltg', 'cfan', 'exfan'];

/** Motor starter: direct on line, star-delta, soft starter, VFD. */
export type StarterType = 'DOL' | 'SD' | 'SS' | 'VFD';

/** Surge protection device class: Type 1 (lightning current, at the origin),
 * Type 2 (distribution boards), or a combined Type 1+2. */
/** `show` false: not drawn on this board. The rest are what the panel has: ammeters, voltmeter with selector switch,
 * R-Y-B lamps, OC / SC / EF trip functions, check meter. */
export interface IncomerShows { show?: false; amps?: boolean; volts?: boolean; lamps?: boolean; trips?: boolean; meter?: boolean }
export type RelayType = 'ELR' | 'EFR' | 'UVR' | 'OVR';
export const RELAY_TYPES: { value: RelayType; label: string }[] = [
  { value: 'ELR', label: 'Earth leakage relay (ELR)' },
  { value: 'EFR', label: 'Earth fault relay (EFR)' },
  { value: 'UVR', label: 'Under-voltage relay (UVR)' },
  { value: 'OVR', label: 'Over-voltage relay (OVR)' }
];
export type SpdType = 'T1' | 'T2' | 'T1+2';
export const SPD_TYPES: { value: SpdType; label: string }[] = [
  { value: 'T1', label: 'Type 1 (lightning current)' },
  { value: 'T2', label: 'Type 2 (overvoltage)' },
  { value: 'T1+2', label: 'Type 1+2 (combined)' }
];
/** Earth leakage sensitivities (mA). */
export const RCD_MA = [10, 30, 100, 300, 500];
/** RCD types by the residual currents they detect: AC (sine only), A (+ pulsating DC), F (+ mixed frequencies, 1-phase
 * drives), B (+ smooth DC: EV chargers, 3-phase drives, PV inverters). Each covers the ones before it. */
export type RcdType = 'AC' | 'A' | 'F' | 'B';
export const RCD_TYPES: { value: RcdType; label: string }[] = [
  { value: 'AC', label: 'Type AC (plain AC loads only)' },
  { value: 'A', label: 'Type A (general circuits)' },
  { value: 'F', label: 'Type F (1-phase drives, inverter units)' },
  { value: 'B', label: 'Type B (EV chargers, 3-phase drives, PV)' }
];

/** Switching device column of the connected load / MD form. */
export type IncomerDevice = 'MCCB' | 'MCCB-NA' | 'ISOL' | 'ACB' | 'NONE';
export const INCOMER_DEVICES: { value: IncomerDevice; label: string }[] = [
  { value: 'MCCB', label: 'Breaker (automatic)' },
  { value: 'MCCB-NA', label: 'Non-automatic breaker (isolating, no trip)' },
  { value: 'ISOL', label: 'Isolator (switch-disconnector)' },
  { value: 'ACB', label: 'ACB (withdrawable)' },
  { value: 'NONE', label: 'Not shown' }
];

/** The incomer device drawn on a board: its own setting, else an isolator for a DB (DEWA form) and a
 * non-automatic breaker for larger boards (UAE practice); boards fed straight from the authority supply
 * show that supply's device instead. */
export const incomerDeviceOf = (b: Board): Exclude<IncomerDevice, 'NONE'> | undefined => {
  const d = b.incomerDevice ?? (b.supply ? 'NONE' : b.kind === 'DB' || b.kind === 'EDB' || !b.kind ? 'ISOL' : 'MCCB-NA');
  return d === 'NONE' ? undefined : d;
};

/** A first board on an LV supply: no transformer of its own, a supply block instead (stated fault level, rating). */
export const lvSupplied = (b: Board) => !b.upstreamId && !b.sourceKva && !!b.supply;
/** The incoming cable from a supply point to a first board: the Feeder fields the calculations read. */
export interface SupplyIncomer {
  cableCsaMm2: number;
  lengthM: number;
  parallel?: number; // cable runs in parallel (default 1)
  cores?: 3 | 4; // default 4
  cpcMm2?: number; // protective conductor; default per IEC 60364-5-54 Table 54.2
  installMethod?: import('./calc/cableTable').InstallMethod; // blank = E
}
const positive = (n: number | undefined): n is number => typeof n === 'number' && n > 0;
/** The incoming cable of an LV-supplied first board as a Feeder carrying the board's demand (feedsBoardId), for the
 * cable calculations; undefined without a usable cable. Its boardId is empty: the supply point is not a board. */
export const supplyIncomerFeeder = (b: Board): Feeder | undefined => {
  const c = b.supply?.incomer;
  if (!lvSupplied(b) || !c || !positive(c.cableCsaMm2) || !positive(c.lengthM)) return undefined;
  return {
    id: `${b.id}:supply`, boardId: '', name: 'Incoming cable', loadKw: 0, demandFactor: 1, powerFactor: 1,
    lengthM: c.lengthM, cableCsaMm2: c.cableCsaMm2, parallel: c.parallel, cores: c.cores ?? 4, breakerRatingA: b.supply?.ratingA ?? 0, breakerIcuKa: 0,
    feedsBoardId: b.id, cpcMm2: c.cpcMm2, installMethod: c.installMethod
  };
};
/** The given X/R of the supply fault level of an LV-supplied first board (above zero), else undefined. */
export const supplyXr = (b: Board): number | undefined => (lvSupplied(b) && positive(b.supply?.xr) ? b.supply.xr : undefined);
/** Whether any value given from upstream (beyond the stated fault level, device and rating) is set. */
export const supplyGiven = (b: Board): boolean => lvSupplied(b) && !!b.supply && ['fedBy', 'ref', 'xr', 'ratedKva', 'xdPct', 'raPct', 'xdTransientPct', 'sustainedMultiple', 'faultMultiple', 'faultKaMin', 'vdUsedPct', 'zeOhm', 'allowedA', 'incomer'].some((k) => (b.supply as Record<string, unknown>)[k] !== undefined);
/** The supply's stated fault level (kA), when there is a usable one (above zero). */
export const supplyFaultKa = (b: Board): number | undefined => (b.supply?.faultKa && b.supply.faultKa > 0 ? b.supply.faultKa : undefined);

export type SwitchDevice = 'ACB' | 'MCCB' | 'ISOL';
export const SWITCH_DEVICES: SwitchDevice[] = ['ACB', 'MCCB', 'ISOL'];

/** kWh meter types of the form: (1) 1-phase up to 60 A, (2) 3-phase up to
 * 125 A, (3) LV / HV CT metering. */
export type MeterType = '1-PH' | '3-PH' | 'CT';
export const METER_TYPES: MeterType[] = ['1-PH', '3-PH', 'CT'];

export const DEFAULT_CABLE_TYPE = 'XLPE/PVC/SWA';
/** Cable constructions (see model/cableTypes.ts for codes and fire rating). */
export const CABLE_TYPES = ['XLPE/PVC/SWA', 'XLPE/SWA/PVC', 'XLPE/SWA/LSZH', 'XLPE/LSF/SWA', 'XLPE/PVC', 'XLPE 1C', 'PVC/PVC', 'FR BS 8491', 'FR BS 6387 CWZ', 'FR IEC 60331', 'MICC', 'H1Z2Z2-K'];

/** Supply phase of a final circuit; 'RYB' is a 3-phase circuit using all
 * three phases of its way. */
export type Phase = 'R' | 'Y' | 'B' | 'RYB';

export interface Feeder {
  id: string;
  /** Permanent ID: kept through rename, move and undo; a copy gets a new one (model/stableIds). */
  uid?: string;
  boardId: string;
  name: string;
  loadKw: number;
  demandFactor: number; // 0-1
  powerFactor: number; // 0-1
  lengthM: number;
  cableCsaMm2: number; // conductor cross section, must exist in the cable data
  parallel?: number; // cable runs in parallel (default 1), e.g. 2 × 4C × 240 mm²
  /** A busduct as the conductor instead of a cable: R and X per metre (mΩ/m, R at 20 °C as the manufacturer gives it), the PE's R when separate
   * (default: the phase R) and the rating (Iz). Its impedance is the length × these; parallel runs and the cable size do not apply. */
  busduct?: { rMohmPerM: number; xMohmPerM: number; peMohmPerM?: number; ratingA?: number };
  cores: 2 | 3 | 4;
  breakerRatingA: number;
  breakerIcuKa: number; // breaking capacity
  /** Making capacity Icm (kA peak), IEC 60947-2; checked against the peak current ip at the breaker when typed. */
  breakerIcmKa?: number;
  /** Icu and Icm were filled in by Turn into full project (Suggest breakers) and are not accepted yet. */
  breakerSuggested?: boolean;
  /** Still to be chosen after Turn into full project: the breaker as the study left it (rating / Icu). Another rating, Icu or an Icm means it was chosen. */
  breakerToChoose?: string;
  /** The cable size was filled in by Suggest cable sizes (Voltage drop tab) and is not accepted yet: editing the size clears it. */
  cableSuggested?: boolean;
  generation?: boolean; // true for PV / generator feeders
  /** Generation feeder, short circuit: the inverter's rating (kVA); blank = the connected kW ÷ PF. */
  inverterKva?: number;
  /** Generation feeder: fault current as a multiple of the inverter's rated current (IEC 60909-0:2016 converter unit; blank = 1.2, usual 1.0 to 1.5). */
  faultMultiple?: number;
  /** Generation feeder: what it is (blank = from the load type: PV). */
  genKind?: 'pv' | 'battery' | 'wind';
  /** Battery: fault current of the island case as a multiple of the rated current (surge) and how long it lasts (s). Used when the battery is grid-forming. */
  surgeMultiple?: number;
  surgeS?: number;
  /** Battery: forms the grid on its own, so in an island it gives its surge current. */
  gridForming?: boolean;
  /** Wind: X″d (%) of a machine-coupled turbine (type 1 to 3); blank = full converter, a current source. */
  xdPct?: number;
  /** Already installed (an extension / retrofit): its breaker and cable are checked against the new load,
   * drawn dashed and tagged EXISTING, and left out of the BOQ. Under a board with a recorded maximum
   * demand its load is part of that reading, so it is not added again. */
  existing?: boolean;
  loadType?: LoadType; // drives the diagram icon; defaults to 'general' ('pv' when generation)
  breakerType?: BreakerType; // default: MCB type C up to 63 A, MCCB above
  breakerImMultiple?: number; // MCCB/ACB instantaneous setting as a multiple of In (default 10)
  /** Device clearing time (s) at the maximum fault, from the device data: the time of the phase conductor adiabatic check, and of
   * the CPC check when the device trips instantaneously (blank: no phase check, the CPC at 0.1 s). */
  breakerClearingS?: number;
  /** Let-through energy I²t (A²s) at the maximum fault, from the device data: the phase conductor passes when k²S² ≥ I²t. */
  breakerI2tA2s?: number;
  cpcMm2?: number; // protective (earth) conductor size; default per IEC 60364-5-54 Table 54.2
  /** IEC 60364-5-52 reference installation method; blank = E (free air / on a tray). */
  installMethod?: import('./calc/cableTable').InstallMethod;
  /** Other loaded cables touching this circuit's cable, for the grouping factor (blank = none; a cable tray route has its own count). */
  touchingCables?: number;
  componentId?: string; // made from a user component (edits to the component update it)
  componentValues?: Record<string, number>; // this copy's values of the component's inputs
  /** The spare unit of a duty / standby set (e.g. a standby pump): not in the normal demand (calc/circuitDuty). */
  standbyUnit?: boolean;
  /** Runs only in a fire: not in the normal demand, in full on the generator (calc/circuitDuty). */
  fireOnly?: boolean;
  /** Made by Building → Generate DBs (room or unit key); regenerating replaces it. */
  fromRoom?: string;
  essential?: boolean; // supplied by the standby generator (fire pump defaults to essential)
  // DB load schedule fields (final circuits entered from the load schedule)
  phase?: Phase; // R / Y / B single-phase circuit, or RYB 3-phase
  way?: number; // DB way number: circuit reference = phase + way, e.g. R3
  room?: string;
  points?: Partial<Record<PointType, number>>; // number of points of each type
  /** What is actually connected, when a point type mixes wattages (e.g. 6 × L1 10 W + 4 × L2 20 W).
   * Point types listed here take their count and watts from these items; others use the DB's WATT / UNIT. */
  loadItems?: CircuitLoadItem[];
  remarks?: string;
  manualSize?: boolean; // MCB / wire / ECC set by hand — don't auto-size on load changes
  starter?: StarterType; // motors: default direct on line
  /** The starter was filled in by Suggest starters (Motor starting tab) and is not accepted yet: editing the starter clears it. */
  starterSuggested?: boolean;
  /** Motors: the starting current as a multiple of the rated current (absent: the starter's own multiple). */
  startMultiple?: number;
  /** Motors: the power factor while starting (absent: 0.3). */
  startPf?: number;
  kvar?: number; // capacitor bank rating (loadType 'capacitor'); its current comes from this, not loadKw
  // Connected load & maximum demand form (authority submission)
  device?: SwitchDevice; // ACB / MCCB / ISOL column; default from the breaker type
  cableType?: string; // e.g. "XLPE/PVC/SWA" (default)
  kwhMeter?: MeterType; // kWh meter on this feeder: 1-PH / 3-PH direct, or CT-operated
  /** What the final circuit supplies, for the earth-fault disconnection time: socket-outlets (any), or
   * fixed equipment only. Unset: socket-outlet points on the circuit say 'sockets'; otherwise unknown,
   * treated as sockets (the stricter case). The load type alone never makes it 'fixed'. */
  circuitPurpose?: 'sockets' | 'fixed';
  rcdMa?: number; // earth leakage protection (RCD / ELCB / RCBO) on this feeder, IΔn in mA
  rcbo?: boolean; // DB circuit: the breaker is an RCBO instead of an MCB; it leaves the ELCB of its ways (IΔn = rcdMa, else Auto); 2P on a 1-phase circuit, 4P on a 3-phase one
  rcdType?: RcdType; // DB circuit with an earth leakage device of its own (RCBO, AFDD + RCBO, add-on block): its RCD type; unset = the board's, else Auto
  rcboKind?: 'afdd' | 'addon'; // with rcbo: 'afdd' = AFDD + RCBO (arc fault detection, IEC 62606; 1-phase), 'addon' = the MCB kept with an RCD add-on block; unset = an RCBO
  noRcd?: string; // DB circuit: no earth leakage device on purpose, and why (fire alarm panel, life safety); it leaves the ELCB of its ways
  localIsolator?: boolean; // isolator at the equipment end (e.g. AC unit, pump)
  capSteps?: number; // capacitor bank: number of steps
  detunedPct?: number; // capacitor bank: detuning reactor, % (e.g. 7)
  trayRoute?: string; // cable tray routes the cable runs on, in order, e.g. "A-B-C"
  /** Vertical allowance for this run when the CAD route is measured (a riser or plant room); default the project's. */
  cadVerticalM?: number;
  /** The board was moved to another source: the route changed, so the length needs checking. */
  lengthToCheck?: boolean;
  /** Made as a placeholder (e.g. by Build hierarchy): cable and breaker not sized yet. */
  sizingPending?: boolean;
  /** The accepted ELV load this circuit feeds (program:file#load ID, src/calc/elvPlacement.ts). */
  elvLoad?: string;
  feedsBoardId?: string; // if set, this feeder is the incomer to a downstream board —
  // its loadKw/demandFactor are ignored and its current is derived from that
  // board's total demand instead
  /** Short circuit study only: a transformer in line on this incomer feeder, between the board it leaves and the board it
   * feeds (the second board's `voltageV` is its secondary). Same field names as a main board's transformer. */
  inlineTx?: InlineTransformer;
}

/** The transformer data of an in-line transformer: the main board's own transformer fields, so nothing is entered twice.
 * `sourcePrimaryKv` absent = the voltage of the board it leaves; the secondary is the fed board's `voltageV`. */
export type InlineTransformer = Pick<Board, 'sourceKva' | 'sourceImpedancePct' | 'sourceXr' | 'sourcePkKw' | 'vectorGroup' | 'sourcePrimaryKv' | 'sourceTapPct'>;

/** A spare or a space on a board. On a DB / EDB it takes a slot of the load schedule (phase + way);
 * on an MDB / SMDB / MCC it is listed after the outgoing feeders (phase RYB = TP, R/Y/B = SP). */
export interface SpareWay {
  id: string; // unique within the board, e.g. "sp1"
  kind: 'spare' | 'space';
  phase: Phase;
  way?: number; // DB load schedule way; unset on feeder panels
  /** Spare: the breaker fitted. Space: the breaker the way is kept for (enclosure sizing only, not printed). */
  ratingA: number;
  device?: SwitchDevice; // feeder panels: ACB / MCCB / ISOL (default from the rating)
  icuKa?: number; // spare breaker's breaking capacity
  remarks?: string;
}

/** An existing board (or transformer, on a main board) and its recorded maximum demand. */
export interface ExistingInfo {
  /** Recorded maximum demand, kVA; or as a current (A) when only that was read. */
  recordedKva?: number;
  recordedA?: number;
  /** Power factor of the recorded demand (default 0.9). */
  powerFactor?: number;
  /** Margin added to the recorded demand, % (default 0). */
  marginPct?: number;
  /** When and how it was recorded, e.g. "2026-08-12", "DEWA reading" / "logger, 7 days". */
  recordedOn?: string;
  source?: string;
  /** Spare ways available on the board at the survey (for the spare-ways check). */
  spareWays?: number;
  /** Other buildings supplied from this board (a shared substation, or a neighbour's main board feeding
   * the new building): the load kept for each counts as existing load. */
  others?: OtherBuilding[];
}

/** A fault point marked on the SLD: on a board's busbar (`boardId`), or on a circuit's cable (`feederId`) at
 * `distanceM` from the board it leaves (absent = the far end, 0 = the start). `id` is the mark's number, F1, F2… */
/** One running case of a short circuit study: `sources` are the ticked sources, as keys of `runningSources` (`<board>:supply`, `<board>:gen`, `<board>:inv`, `motors`). */
export interface RunningCase {
  id: string;
  name: string;
  sources: string[];
}

export interface FaultPoint {
  id: string;
  name?: string;
  boardId?: string;
  feederId?: string;
  distanceM?: number;
  /** On an RMU's busbar (its name, as main boards carry it in `Board.rmu`): the MV fault level. */
  rmuName?: string;
  /** On the primary (MV side) of this main board's transformer. */
  txBoardId?: string;
}

/** IEC 60255-151 IDMT or definite-time overcurrent / earth-fault relay characteristic. */
export type RelayCurve = 'SI' | 'VI' | 'EI' | 'LTI' | 'DT';

/** MV overcurrent and earth-fault protection relay settings (DT: `tms` / `earthTms` is definite time in s). */
export interface MvRelay {
  ctRatio?: string;
  curve?: RelayCurve;
  pickupA?: number;
  tms?: number;
  highSetA?: number;
  highSetDelayS?: number;
  earthPickupA?: number;
  earthCurve?: RelayCurve;
  earthTms?: number;
}

/** Authority MV supply (an 11 / 22 / 33 kV infeed from a primary substation) feeding the project's RMUs
 * and transformers. Its fault level gives the network impedance in series with each transformer
 * (IEC 60909-0 §6.2); without one the MV network is taken as infinite. */
export interface GridSource {
  id: string;
  name: string;
  /** Network operator, free text (blank = not named). */
  operator?: string;
  primarySubstation?: string;
  /** Feeder / circuit reference at the primary substation. */
  feederRef?: string;
  /** Nominal voltage (kV), e.g. 11. */
  kv: number;
  /** Short-circuit power S″kQ (MVA); when absent, from `faultKa`. */
  faultMva?: number;
  /** Initial short-circuit current Ik″ (kA) at `kv`; used when `faultMva` is absent. */
  faultKa?: number;
  /** Minimum short-circuit power S″kQ min (MVA), for the minimum fault currents; when absent, from `faultKaMin`.
   * Neither given: the minimum cases take the maximum level. */
  faultMvaMin?: number;
  /** Minimum initial short-circuit current Ik″ min (kA) at `kv`; used when `faultMvaMin` is absent. */
  faultKaMin?: number;
  /** Duration of the declared fault level (s), for the RMU short-time rating check. */
  faultDurationS?: number;
  /** X/R of the network (default 10, RQ = 0.1 XQ per IEC 60909-0). */
  xr?: number;
  /** Grid out of service: the island case (no grid infeed; MV sources supply the MV bus). */
  off?: boolean;
  /** MV switchboard coupler between section A (grid incomer and RMU ring) and section B; default closed. */
  couplerOpen?: boolean;
  /** Agreed export limit to the grid (kVA). */
  exportLimitKva?: number;
  /** MV switchboard rated short-time withstand current (kA). */
  mvSwbKa?: number;
  /** MV switchboard short-time withstand duration (s; default 1 when mvSwbKa is given). */
  mvSwbS?: number;
  /** MV switchboard rated making / peak withstand current (kA; default 2.5 × mvSwbKa). */
  mvSwbPeakKa?: number;
  /** Transformer between the declared fault level and this source's MV bus (an HV/MV intake, or an MV/MV
   * step-down): the fault level fields are then at the transformer's HV side, `intakeTx.hvKv`. */
  intakeTx?: GridIntakeTx;
  /** Network operator's upstream MV feeder relay setting. */
  upstreamRelay?: MvRelay;
  /** MV switchboard incomer relay setting (only meaningful when MV sources exist). */
  incomerRelay?: MvRelay;
  /** Prospective MV earth-fault current (A). */
  earthFaultA?: number;
  /** MV neutral earthing arrangement. */
  mvNeutral?: 'solid' | 'resistance' | 'isolated';
}

/** An HV/MV or MV/MV transformer feeding a grid source's MV bus (`GridSource.kv` is its MV side). */
export interface GridIntakeTx {
  role: 'hv-mv' | 'mv-mv';
  /** HV side nominal voltage (kV), where the declared fault level applies. */
  hvKv: number;
  /** Rating of one transformer (kVA). */
  kva: number;
  /** Short-circuit impedance uk (%). */
  zPct: number;
  /** Identical transformers in parallel (default 1). */
  units?: number;
  /** X/R of the transformer (default DEFAULT_INTAKE_TX_XR). */
  xr?: number;
}

/** Kinds of generation or storage on an MV switchboard. */
export type MvSourceKind = 'generator' | 'pv' | 'wind' | 'battery' | 'other';

/** A generation or storage source on an MV switchboard (generator sets on a sync panel, solar PV, battery, wind).
 * Section A carries the grid incomer and the RMU ring; section B separates when `GridSource.couplerOpen` is true. */
export interface MvSource {
  id: string;
  name: string;
  kind: MvSourceKind;
  /** Grid source whose MV bus this source joins (default the project's first). */
  gridSourceId?: string;
  /** MV bus section: 'A' (grid incomer and RMU ring, default) or 'B'. */
  section?: 'A' | 'B';
  /** Rated power per unit / set (kVA). */
  kva: number;
  /** Sets on a synchronising panel (default 1). */
  units?: number;
  /** One set is standby: excluded from N−1 firm capacity, but all sets run for the maximum fault. */
  nPlusOne?: boolean;
  /** Sub-transient reactance X″d (%), for rotating machines. */
  xdPct?: number;
  /** Transient reactance X′d (%), for rotating machines. */
  xdTransientPct?: number;
  /** Armature resistance ra (% on rating), for rotating machines. */
  raPct?: number;
  /** X/R ratio of a rotating machine. */
  xr?: number;
  /** Fault current multiple (× In) for inverter sources. */
  faultMultiple?: number;
  /** PV or wind with grid-forming inverters: can hold the island alone, like a battery. Unticked PV and wind follow a grid, genset or battery. */
  gridForming?: boolean;
  /** Step-up transformer to the MV bus; absent = connected directly at MV. */
  stepUp?: { kva: number; zPct: number; xr?: number; lvKv: number };
  /** Battery usable energy capacity (kWh), for battery sources. */
  kwh?: number;
  /** Genset minimum load in an island (%, default 30), for generator sources. */
  minLoadPct?: number;
  /** Rated power factor of a genset (default 0.8), for generator sources. */
  ratedPf?: number;
  /** Out of service: excluded from capacity and fault calculations. */
  off?: boolean;
}

/** Cubicle types in an MV generator synchronising switchboard. */
export type MvSyncCubicleType = 'generator' | 'outgoing' | 'bus-vt' | 'bus-section' | 'spare';

/** One cubicle (panel) of an MV synchronising switchboard; an absent rating uses the app's suggested value. */
export interface MvSyncCubicle {
  id: string;
  type: MvSyncCubicleType;
  section: 'A' | 'B';
  name?: string;
  sourceId?: string;
  /** 1-based set number within the source. */
  setNo?: number;
  /** Outgoing feeder target: that section of the MV switchboard. */
  toSection?: 'A' | 'B' | 'both';
  /** Outgoing feeder target: any other load outside the MV switchboard. */
  toName?: string;
  /** Rating of the other outgoing load (kVA). */
  toKva?: number;
  /** Demand of the other outgoing load (kVA). */
  toDemandKva?: number;
  /** Power factor of the other outgoing load (default 0.9). */
  toPf?: number;
  breakerA?: number;
  breakerKa?: number;
  ctPrimaryA?: number;
  ctSecondaryA?: 1 | 5;
  vt?: boolean;
  cableMm2?: number;
  cableMetal?: 'cu' | 'al';
  cableRatedA?: number;
  lengthM?: number;
  relays?: string[];
  syncCheck?: 'auto-dead-or-step' | 'auto-in-step' | 'manual' | 'none';
  interlock?: string;
  remarks?: string;
}

/** An MV generator synchronising panel serving one grid source's generator sets.
 * Without `cubicles`, the panel is the app's suggestion worked out afresh; the first edit writes it down. */
export interface MvSyncPanel {
  id: string;
  name: string;
  gridSourceId: string;
  sections?: 1 | 2;
  /** Bus section breaker normally open (default closed). */
  busSectionOpen?: boolean;
  busbarA?: number;
  withstandKa?: number;
  /** Short-time withstand duration (s, default 3). */
  withstandS?: number;
  ratedKv?: number;
  /** Operating mode (default 'short-parallel'). */
  operation?: 'island' | 'short-parallel' | 'continuous';
  /** Fault clearing time for cable withstand checks (s, default 0.5). */
  clearingS?: number;
  /** Load threshold to start the next set (%, default 90). */
  startNextPct?: number;
  /** Delay before starting the next set (s, default 10). */
  startNextS?: number;
  /** Load threshold below which a running set can stop (%, default 75). */
  stopSetPct?: number;
  /** Preferred start order as set keys ("<sourceId>#<n>"). */
  startOrder?: string[];
  /** Control supply (schedule note; default shown "110 V DC"). */
  controlSupply?: string;
  /** Load sharing arrangement (schedule note; default shown "Equal % of kW and kvar"). */
  sharing?: string;
  /** Neutral earthing arrangement (schedule note; no default). */
  neutralEarthing?: string;
  /** Synchronising window (schedule note; default shown "Voltage 5 %, frequency 0.1 Hz, angle 10°"). */
  syncWindow?: string;
  cubicles?: MvSyncCubicle[];
}

/** What feeds an MV loop / ring: utility grid, shared MV switchboard bus, dedicated MV source (solar/DG/BESS), or a transformer. */
export type MvLoopFeedKind = 'grid' | 'mv-switchboard' | 'mv-source' | 'transformer';

/** An MV ring / loop fed from a grid source, MV switchboard section, dedicated MV source (solar PV, generator, BESS)
 * or transformer, carrying a set of RMUs / substations with its own normally open point and ring cable rating. */
export interface MvLoop {
  id: string;
  name: string;
  /** Feed arrangement for this loop (default 'grid'). */
  feedKind?: MvLoopFeedKind;
  /** Network type: a radial feeder (one supply, no normally open point) or a closed ring (every switch closed); absent =
   * open ring, with one normally open point. */
  networkType?: 'radial' | 'closed-ring';
  /** Grid source feeding this loop (for 'grid' or 'mv-switchboard'; default the project's first). */
  sourceId?: string;
  /** Dedicated MV source feeding this loop (for 'mv-source', e.g. Solar PV, DG sync panel, BESS). */
  mvSourceId?: string;
  /** Interconnecting / step-up transformer board feeding this loop (for 'transformer'). */
  txBoardId?: string;
  /** MV bus section feeding this loop ('A' or 'B', default 'A'). */
  section?: 'A' | 'B';
  /** Nominal loop voltage (kV), when fed by a dedicated source/transformer without a grid source (default 11). */
  kv?: number;
  /** Rated ring cable / loop current (A), e.g. 400 or 630 A, for loop loading checks. */
  ratedA?: number;
  /** Ring cable description / size (e.g. "3C × 240 mm² XLPE Cu 11 kV"). */
  cable?: string;
  /** Total ring cable length (m), optional. */
  lengthM?: number;
  /** Cable between two neighbouring points of the loop, where typed (src/calc/mvRing.ts). */
  sections?: MvLoopSection[];
  /** Radial feeder whose cable runs the substations the other way (it arrives from the far end); absent = substation order. */
  reverse?: boolean;
}

/** One cable section of an MV loop, found by its two ends: an RMU name, `tx:<board id>` for a transformer with no RMU,
 * or '' for the supply. A blank field takes its default: an equal share of the loop's length, the loop's cable and rating,
 * R and X of the size. */
export interface MvLoopSection {
  from: string;
  to: string;
  lengthM?: number;
  csaMm2?: number;
  metal?: 'cu' | 'al';
  ratedA?: number;
  /** Typed over the size's values, ohm/km (R at 20 °C). */
  rOhmPerKm?: number;
  xOhmPerKm?: number;
}

/** One cable link of an MV mesh (src/calc/mvMesh.ts). `from` and `to` are an RMU name, or `grid:<id>` for an intake
 * (`grid:<id>:B` for its bus section B). A link is closed with breakers and line differential protection at both ends
 * unless it says otherwise. */
export interface MvLink {
  name: string;
  from: string;
  to: string;
  lengthM?: number;
  csaMm2?: number;
  metal?: 'cu' | 'al';
  ratedA?: number;
  /** Typed over the size's values, ohm/km (R at 20 °C). */
  rOhmPerKm?: number;
  xOhmPerKm?: number;
  ends?: 'directional' | 'switches';
  /** The end kept normally open; absent = closed. */
  openEnd?: 'from' | 'to';
}

/** RMU switching ways: R ring load-break switch, V breaker cable way, T transformer tee-off. */
export const RMU_CONFIGS = ['RRT', 'RRTT', 'RRRT', 'RT', 'RRTTT', 'VVT', 'VVVT', 'VVVVT'];
/** Ring main unit details, by the name main boards carry in `Board.rmu`. */
export interface Rmu {
  name: string;
  /** Ways in order, e.g. "RRT" (default). */
  config?: string;
  /** Grid source feeding the ring (default the project's first). */
  sourceId?: string;
  /** MV loop / ring this RMU belongs to (`MvLoop.id`); absent = the grid source's default ring. */
  loopId?: string;
  ratedKv?: number; // 12, 24 or 36
  ratedA?: number; // ring busbar / switch rating, typically 630
  /** Rated short-time withstand current (kA) for `ikDurationS`. */
  ikKa?: number;
  ikDurationS?: 1 | 3;
  insulation?: 'SF6' | 'solid' | 'air' | 'eco-gas';
  /** Tee-off protection: switch-fuse (MV fuse rating A) or circuit breaker with relay. */
  tOff?: 'fuse' | 'vcb';
  fuseA?: number;
  /** Manufacturer MV fuse time-current points (used when `tOff === 'fuse'`). */
  fusePoints?: { a: number; s: number }[];
  /** Tee-off overcurrent / earth-fault relay (used when `tOff === 'vcb'`; applies to each T way). */
  relay?: MvRelay;
  owner?: 'authority' | 'consumer';
  /** Substation of an RMU that feeds no transformer yet (Panels → Transformers → Substations); one that feeds a
   * transformer is in its first transformer's substation. */
  substation?: string;
  /** Primary selective: the second radial feeder (`MvLoop.id`) this RMU can be changed over to; `loopId` is the normal one.
   * The two incoming switches are interlocked, so the alternate's is the open one (never stored in `normallyOpen`). */
  altLoopId?: string;
  /** The ring switch kept open (the ring's normally open point): R1 where the ring comes in, R2 where it goes on. */
  normallyOpen?: 'R1' | 'R2';
}

/** Another building on a shared supply: its DEWA-approved / allocated load and its recorded demand.
 * The higher of the two is kept for it. */
export interface OtherBuilding {
  name: string;
  allocatedKva?: number;
  recordedKva?: number;
  /** e.g. the DEWA load letter / NOC reference. */
  ref?: string;
}

/** The connection of a source to its board: a generator's breaker and cable, a transformer's link. Every size left out is
 * calculated (calc/sourceLinks.ts). It is drawn and measured once its length is given. */
export interface SourceConnection {
  lengthM?: number;
  /** Absent = busbar trunking for a transformer, fire-rated cable for a generator. */
  type?: 'busway' | 'cable' | 'fire-cable';
  /** Breaker at the generator, A (a transformer's is the incomer of its main board). */
  breakerA?: number;
  /** Own cable size and runs in parallel. */
  cable?: { csaMm2: number; runs: number };
  /** Own busbar trunking rating, A. */
  buswayA?: number;
}

export interface Board {
  id: string;
  /** Permanent ID: kept through rename, move and undo; a copy gets a new one (model/stableIds). */
  uid?: string;
  name: string;
  upstreamId?: string; // parent board id, or undefined for the main board
  /** Running case only (never saved): the supply of this first board is not running, so the inverters under it are the only source (an island). */
  supplyOff?: boolean;
  /** System voltage of this board, V (short circuit study with an in-line transformer; absent = the voltage of the board above, else the project's). */
  voltageV?: number;
  sourceKva?: number; // only set on the main board (transformer rating)
  sourceImpedancePct?: number; // transformer impedance %, only on main board
  sourceXr?: number; // transformer X/R ratio, only on main board (default 5)
  /** The Source's voltage-rise limit (D9), %: the most a PV, battery or wind circuit at full export may raise the voltage (Voltage drop tab). Read on a first board only; a free figure, no default (absent = no limit set). */
  riseLimitPct?: number;
  sourcePkKw?: number; // rated load loss Pk of the transformer at 75 °C, kW: gives R (R20 for maximum faults, R75 for minimum); absent = from the X/R
  vectorGroup?: string; // transformer vector group, e.g. "Dyn11" (default)
  sourcePrimaryKv?: number; // transformer primary voltage, kV; absent = the grid source's voltage, else 11
  sourceLink?: SourceConnection; // the transformer's connection to this main board
  sourceTapPct?: number; // off-circuit tap on the primary winding, % (-5 to +5, absent = 0); a minus tap raises the secondary voltage
  // Descriptive / equipment data (all optional, shown in the properties panel)
  kind?: BoardKind;
  ratedCurrentA?: number; // busbar / main device rating, used for board loading
  busbarMaterial?: 'copper' | 'aluminium';
  /** Busbar rated short-time withstand current Icw for 1 s (kA, IEC 61439-1), from the panel builder. Checked against the board's fault level. */
  busbarIcwKa?: number;
  /** Separate sections drawn beside the busbar on the board sheet, e.g. a fire alarm interface. */
  sections?: PanelSection[];
  ipRating?: string;
  location?: string; // room / place, e.g. "Elec. room 3.01" (the level is `level`)
  level?: import('./model/levels').LevelRef; // the floor, from Building information
  /** Where the board's symbol sits on its CAD floor plan, in metres (from Board locations from CAD). */
  planPoint?: { x: number; y: number };
  /** Recorded mounting height on the plan (m); metadata only, no effect on cable lengths. */
  mountingHeightM?: number;
  earthRiser?: string; // earth riser (EarthRiserDef id) its floor earth bar is on; default the first riser serving its level
  manufacturer?: string;
  model?: string;
  /** Standby generator feeding this board through an ATS: everything on
   * and below the board is then essential load for generator sizing. */
  standby?: {
    kva: number;
    /** Fed by the generator of this other board: one set, several changeovers. Its rating and reactances are that set's. */
    sharedWith?: string;
    /** The generator's breaker and cable (kept on the board that has the set). */
    link?: SourceConnection;
    /** The set runs in parallel with the supply (synchronised): it adds to the maximum fault level at this board. */
    parallel?: boolean;
    /** Sub-transient reactance X″d of the set, % on its rating (absent = 15): its fault current in parallel, in the scenario and for the changeover's breaking capacity. */
    xdPct?: number;
    /** Armature resistance ra of a generator, % on its rating (absent = from the X/R). */
    raPct?: number;
    /** Transient reactance X′d of the set, % on its rating (absent = 25); kept for its minimum fault current. */
    xdTransientPct?: number;
    /** ACB: mains and generator incomers, each with its own breaker, electro-mechanically interlocked. */
    changeover?: 'ATS' | 'ACB';
    /** ATS rating (A); default the board's rating. The ATS is always 4P, switched neutral. */
    atsRatingA?: number;
    /** ATS transfer: open (break before make, the default) or closed (make before break). */
    transition?: 'open' | 'closed';
    /** IEC 60947-6-1 utilisation category; default AC-33B (mixed loads with motors). */
    category?: 'AC-31B' | 'AC-33B';
  };
  /** Incomer protection and metering drawn on the SLD: CT ratio, long-time
   * setting and protection relays (earth leakage, earth fault, under / over voltage). */
  /** Incomer switching device drawn above the board name box: auto breaker, non-auto breaker (isolating; the default), isolator or ACB. */
  incomerDevice?: IncomerDevice;
  /** Incomer breaker data (automatic breaker or ACB): breaking and making capacity and the short-time / instantaneous
   * settings, as multiples of Ir (In × the Ir setting). Ii 'off': no instantaneous release. Blank: no check. */
  incomerBreaker?: {
    icuKa?: number; icmKa?: number; isdMultiple?: number; tsdS?: number; iiMultiple?: number | 'off';
    /** Isolator incomer: short-time withstand current Icw for 1 s (kA), and the conditional short-circuit rating with its upstream breaker (kA). Never checked on Icu. */
    icwKa?: number; conditionalKa?: number;
    /** Icu / Icm were filled in by Turn into full project (Suggest breakers) and are not accepted yet. */
    suggested?: boolean;
  };
  /** The incomer is still to be chosen after Turn into full project: the device as the study left it (device / rating). */
  incomerToChoose?: string;
  protection?: { ctRatio?: string; irSetting?: number; relays?: RelayType[]; apfc?: boolean };
  /** Ammeter and voltmeter with selector switches and R-Y-B indicating lamps (default: on for main boards). */
  instruments?: boolean;
  /** What the incomer has and shows beside its breaker, item by item (blank = the default, src/model/incomerItems.ts). */
  incomerShows?: IncomerShows;
  /** Main earthing detail on the SLD (default: on for main boards): pits and earth conductor. */
  earthing?: { show?: boolean; pits?: number; conductorMm2?: number; electrodeM?: number; spacingM?: number };
  /** RMU (11 kV ring main unit) feeding this main board's transformer. */
  rmu?: string;
  /** UPS rating for a UPS output board (kind 'UPS'). */
  upsKva?: number;
  /** Surge protection device on the busbar (on each incomer of a mains / generator changeover). */
  spd?: SpdType;
  /** Power meter (PMU) on the incomer, connected to the BMS (on each incomer of a changeover). */
  pmu?: boolean;
  /** Already installed (an extension / retrofit): drawn dashed and tagged EXISTING, left out of the BOQ.
   * Its recorded maximum demand covers all existing load at and below it; new load is added on top. */
  existing?: ExistingInfo;
  /** Incoming supply of a board fed by the authority (meter cabinet / MDB
   * with no upstream board): the INCOMER row of the connected load form. */
  supply?: {
    fedFrom?: string; // e.g. "DEWA"
    device?: SwitchDevice;
    ratingA?: number;
    faultKa?: number;
    cable?: string; // e.g. "BY DEWA"
    ecc?: string; // e.g. "2X1CX35"
    meter?: MeterType;
    irSetting?: number; // main breaker long-time setting, × In (e.g. 0.85)
    ctRatio?: string; // main meter CT, e.g. "2400/5A" (else from the setting)
    // Values given from upstream. They apply at the busbar of the feeding board (the supply point); the
    // incoming cable from there to this board is calculated here. Used only by a first board without a
    // transformer (lvSupplied); each one left out is "not given".
    fedBy?: 'source' | 'board'; // 'board' = a board outside this project feeds it; absent = 'source'
    kind?: SourceKind; // sets the drawn symbol (blank draws as utility) and which of the source values below are read
    ref?: string; // drawing or letter reference of the given values
    xr?: number; // X/R of the supply fault level (absent = the default of supplyImpedance)
    ratedKva?: number; // rating of the source, kVA (a generator set, or the inverters together): gives a calculated fault level
    xdPct?: number; // sub-transient reactance X″d of a generator, % on its rating (absent = 15)
    raPct?: number; // armature resistance ra of a generator, % on its rating (absent = from the X/R)
    xdTransientPct?: number; // transient reactance X′d of a generator, % on its rating (absent = 25): its minimum fault current
    sustainedMultiple?: number; // sustained fault current of a generator, × rated current (excitation support, e.g. 3): the minimum fault current in place of X′d
    faultMultiple?: number; // fault current of an inverter source as a multiple of its rated current (absent = 1.2)
    faultKaMin?: number; // minimum fault level, kA: the Ze estimate when no Ze is typed
    vdUsedPct?: number; // voltage drop already used upstream of the supply point, % of nominal
    zeOhm?: number; // earth fault loop impedance at the supply point, Ω
    allowedA?: number; // load the supply can give, A
    incomer?: SupplyIncomer; // the incoming cable from the supply point to this board
  };
  /** Made by Building → Generate DBs: building / floor / unit key; 'la:mdb' for an MDB made by Load assessment → Create MDB + feeders, 'la:lv:<reference>' for a board of its LV panels tab. */
  generated?: string;
  /** Enclosure chosen in Design → Enclosure sizing: a frozen copy with the catalogue revision used. */
  enclosure?: import('./calc/enclosure').EnclosureSelection;
  /** MDB / SMDB enclosure from the Form-4 worksheet (Design → Enclosure sizing): a frozen copy with the worksheet revision. */
  form4?: import('./calc/form4').Form4Selection;
  /** Substation this main board's transformer is in (transformer summary form). */
  substation?: string;
  /** Demand factor of this transformer on the summary form (else the project's). */
  mdDemandFactor?: number;
  /** Diversity between the units and services on a main board made from the load assessment: aggregate MD = MD × this.
   * The demand it passes to its incomer and transformer is the aggregate MD (see boardDiversity). */
  aggregateFactor?: number;
  /** An LV panel of the load assessment that is in detailed design: the assessment no longer changes it (src/model/laLink.ts). */
  laDetailed?: true;
  /** DBs of one villa or flat type made from the load assessment (same `generated`): the typical DB, and those that
   * take its circuits and settings. Absent: a DB of its own. */
  typical?: 'lead' | 'linked';
  /** Transformer reference on the summary form, e.g. "SS1-LV-MDB-01" (else the board id). */
  txRef?: string;
  /** Typed on the summary form while nothing is drawn below this board. */
  summaryLoad?: { R: number; Y: number; B: number };
  summaryMeters?: Partial<Record<MeterType, number>>;
  // DB load schedule settings
  pointWatts?: Partial<Record<PointType, number>>; // WATT/UNIT row overrides for this DB
  pointItems?: Partial<Record<PointType, string>>; // library item chosen per column (kept in sync with Loads.xlsx)
  spareNames?: { spare1?: string; spare2?: string }; // headings of the two spare columns
  /** Spare ways (breaker fitted, nothing connected) and spaces (empty way for a future breaker).
   * Not feeders: no load, cable or study; shown on the schedules, SLD, BOQ and enclosure counts. */
  spareWays?: SpareWay[];
  elcbGroupSize?: 0 | 3 | 6 | 9 | 12; // "New ELCBs": circuits per ELCB on ways with no ELCB of their own (3 = one per way … 12 = one per four ways), 0 = none
  elcbRatingA?: number; // override; default from the group's load
  elcbSensitivityMa?: number; // override; default by circuit type (lighting 100 mA, power 30 mA)
  rcdType?: RcdType; // RCD type of the board's ELCBs and RCBOs that have none of their own; unset = Auto (from their circuits)
  /** ELCBs of their own over whole ways (placed, resized or edited by the user); the "New ELCBs" size covers the ways between them. */
  elcbs?: BoardElcb[];
  /** Ways with no ELCB of their own are also cut where lighting and power circuits meet, so a new ELCB never mixes them.
   * Set when the DB's ELCBs are first changed (nothing on the schedule moves then) and by Re-group all ELCBs. */
  elcbKeepApart?: boolean;
  /** "RCBO on every circuit" (Re-group): circuits added later get an RCBO too. Cleared by another Re-group or New ELCBs size. */
  rcboEveryCircuit?: boolean;
}

/** An ELCB (RCCB) placed by hand over whole ways of a DB (R, Y and B of each way). With `incomer` it is the one ELCB at
 * the DB's incomer: it covers every way (ways added later too) and the RCBOs below it; `sType` makes it time-delayed
 * (S-type), unset = Auto (S-type when RCBOs of a lower IΔn sit below it). */
export interface BoardElcb { id: string; fromWay: number; toWay: number; poles?: 3 | 4; ratingA?: number; sensitivityMa?: number; rcdType?: RcdType; incomer?: true; sType?: boolean }

/** One CAD block name → the library item (Loads.xlsx reference) it is, and how many it counts as (twin socket: 2). */
export interface CadBlockMap { block: string; reference: string; per?: number }

export type CadLayerRole = 'room' | 'room-name' | 'wall' | 'tray' | 'route' | 'fixture' | 'board' | 'ignore';
export interface CadLayerMap { layer: string; role: CadLayerRole }
/** What a DTAG text shows of its device: the circuit, its load, the device type, its room, or all of them. */
export type DtagShow = 'circuit' | 'load' | 'type' | 'room' | 'all';
/** An object drawn in the CAD view, in drawing units: a line (or connected lines), polyline, circle (centre, r), arc
 * (centre, r, a0 → a1 anticlockwise, radians), text (insertion, height, rotation), note (mtext: a paragraph text in a
 * box), multileader (mleader: leaders to one note), dimension (p1, p2, a point on the dimension line), point (pts[0],
 * shown with the drawing's point style) or insert (one of the drawing's own blocks at pts[0], turned by rot and scaled
 * by sc; src/model/cadBlocks.ts) or attribute definition (attdef: a tag whose value is asked when its block is
 * inserted, drawn as text; its default in `text`). */
export interface SketchItem {
  id: string;
  kind: 'line' | 'pline' | 'circle' | 'arc' | 'text' | 'dim' | 'ellipse' | 'mtext' | 'mleader' | 'point' | 'insert' | 'attdef';
  layer: string;
  pts: [number, number][];
  /** A line whose first point is its base and second point defines its direction: infinite both ways (XLINE) or from
   * its base forwards (RAY). Left out for an ordinary finite line. */
  infinite?: 'xline' | 'ray';
  closed?: boolean;
  r?: number;
  a0?: number;
  a1?: number;
  text?: string;
  h?: number;
  rot?: number;
  /** A text: where its anchor (pts[0]) sits on its box (src/model/cadText.ts); left out: the left end of its baseline. */
  just?: import('./model/cadText').TextJust;
  /** A text or note: the name of its text style (left out: Standard). */
  textStyle?: string;
  /** A note (mtext, a paragraph text in a box): its paragraphs of plain, bold and underlined runs, its box's width
   * (drawing units; none: as wide as its longest line) and its line spacing (1: lines 5/3 of the height apart). Its
   * anchor (pts[0]) sits at `just` on the box, TL when left out (src/model/cadMtext.ts). */
  note?: import('./model/cadMtext').NotePara[];
  w?: number;
  lsp?: number;
  /** An insert: the name of the block it places, its scale (1 when left out), and the values of its block's attributes by tag. */
  block?: string;
  sc?: number;
  attrs?: Record<string, string>;
  /** An insert: where an attribute sits on this insert when it was moved from its definition, by tag: its place (`at`) and
   * rotation in the block's own coordinates (before the insert's scale, turn and insertion point), and its height,
   * justification or invisible flag when they differ. A field left out is the definition's. */
  attrAt?: Record<string, { at: [number, number]; h?: number; rot?: number; just?: import('./model/cadText').TextJust; invisible?: boolean }>;
  /** An attribute definition: its tag and the prompt asked on insert; its modes (invisible: not drawn; constant: never
   * asked, the default always; verify; preset: not asked, the default taken; lock: its place fixed; mlines). */
  tag?: string;
  prompt?: string;
  att?: { invisible?: true; constant?: true; verify?: true; preset?: true; lock?: true; mlines?: true };
  /** A text's frame (a circle, box or hexagon round it) and mask (paper-colour fill under it) (src/model/cadText.ts). A
   * closed polyline with `mask` is a Mask (MASK, WIPEOUT): filled with the paper colour over what is under it. */
  frame?: import('./model/cadText').TextFrame;
  mask?: boolean;
  /** A keynote: its number on the bubble, or on a line of the legend (n 0: the legend's title). */
  kn?: { n: number; legend?: true };
  /** A device tag (DTAG): the placed device the text follows (its key: `lv:`, `board:`, `acc:` or an ELV device's) and what it shows (src/model/cadDeviceTags.ts). */
  dtag?: { key: string; show: DtagShow };
  /** A switch control line (SWLINK): the switch (a device's key) and the lights it controls, in the order the dashed path visits them; the path follows them when they move (src/model/cadCleanup.ts). */
  swlink?: { sw: string; lights: string[] };
  /** A project-data CAD table (TABLE / DTABLE / TABLEUPDATE; src/model/cadTable.ts): every line and text of one table
   * shares this id so TABLEUPDATE can refresh its rows from the latest project data at its anchor. */
  dtable?: { id: string; kind: import('./model/cadTable').TableSource; at: [number, number]; h: number; scope?: 'level' | 'all'; heading?: string };
  /** A cable tray run (a polyline along its centreline): its width, what it carries, and the tray route it is on, once
   * assigned. */
  tray?: { widthMm: number; service?: string; route?: string };
  /** A cable route (a polyline on E-CABLE): the feeder whose cable runs along it. */
  cable?: { feederId: string };
  /** Its own colour (screen), linetype, lineweight (mm), transparency (0–90 %, blank = ByLayer) and linetype scale
   * (positive factor, blank = 1); see src/model/cadLayerStyle.ts. */
  color?: string;
  lt?: import('./model/cadLayerStyle').LinetypeId;
  lw?: number;
  transparency?: number;
  ltScale?: number;
  /** The drawing's own linetype name of an object taken over from an opened drawing, written back on save. */
  ltName?: string;
  /** A polyline's arc segments: the bulge of the segment after each point (tan of a quarter of its angle; positive:
   * anticlockwise); none or 0: straight. A closed polyline's last entry is the closing segment. Only on a `pline`, never a cloud. */
  bulges?: number[];
  /** A hatch: the closed outline is filled with this pattern (src/model/cadAnnotate.ts). */
  hatch?: import('./model/cadAnnotate').HatchSpec;
  /** A hatch's islands (inner loops, kept clear; a loop inside an island is hatched again). */
  holes?: [number, number][][];
  /** An associative hatch: the ids of the drawn objects it was made from, [outer, ...islands] (src/model/cadHatchAssoc.ts). */
  assoc?: string[];
  /** A leader: an arrow at the first point. */
  leader?: boolean;
  /** A multileader (kind 'mleader'): pts[0] is the start of its landing, where its leaders meet; pts[1..] are their
   * arrowheads (each leader is straight, from its arrowhead to pts[0]). Its words are `note` (with `h` and `w`, as a
   * note's); none: a leader without words. `ml`: the style it was drawn with and its look in drawing units. */
  ml?: { style: string; arrow: import('./model/cadSketch').DimArrow; size: number; land: number; gap: number; frame?: true };
  /** A dimension drawn with a dimension style: its arrows, gap and extension (src/model/cadStyles.ts). */
  look?: import('./model/cadSketch').DimLook;
  /** A linear dimension: the angle of its dimension line (radians; 0 horizontal, π/2 vertical). It measures the points'
   * distance along that line. Left out: aligned with its two points. */
  dir?: number;
  /** A dimension's form: the radius or diameter of an arc or circle (pts: the centre, a point on it, the text's place),
   * or the angle between two lines (pts: the vertex, a point on each line, the arc's place). Also:
   * `arclen` (pts: the centre, the arc's start, its end, where the dimension arc goes; the arc runs anticlockwise from
   * start to end), `jogged` (pts: the centre, a point on the arc or circle, the text's place, the centre override) and
   * `ordinate` (pts: the feature point, the leader's end, the datum; `dir` is the leader's direction: π/2 up or down
   * measures x, 0 across measures y). Left out: the distance between two points, aligned or linear (src/model/cadSketch.ts). */
  dimKind?: 'radius' | 'diameter' | 'angular' | 'arclen' | 'jogged' | 'ordinate';
  /** A dimension: the name of the dimension style it was drawn with, or last given (left out: Standard). */
  dimStyle?: string;
  /** A linear or aligned dimension: the gaps in its lines where other lines cross them (Break, DIMBREAK): which line (0
   * its dimension line, 1 and 2 its extension lines) and how far along it from its start (drawing units). Its text moved
   * off its place (Text position, DIMTEDIT) is a fourth point, pts[3] (the text's middle); and a dimension's `rot` is the
   * angle its text is turned to (radians), left out as drawn. */
  brk?: [0 | 1 | 2, number][];
  /** An ellipse (centre in pts[0]): its major axis from the centre, and the minor axis as a fraction of it (0–1). */
  ax?: [number, number];
  ratio?: number;
  /** A revision cloud: a closed polyline drawn as arcs bulging out of it (inward when `cloudRev` is true), each about this long (drawing units). */
  cloud?: number;
  cloudRev?: boolean;
}
export interface CadSketch { file: string; items: SketchItem[] }
/** A level's plan in Design CAD: the drawing file (name only) that shows the level, and the units it says it is in
 * (INSUNITS, as last opened), for lengths from it while another plan is open. */
export interface CadPlan {
  building: string; level: string; file: string; units?: number;
  /** Base point: the same grid point picked on every level, in this plan's drawing units (lines the levels up). */
  base?: { x: number; y: number };
}

/** Floor plan links by entity handle: curve → feeder id (cable route) or tray route name; board id → block or point. */
export interface CadPlanLinks {
  file: string;
  routes?: Record<string, string>;
  trays?: Record<string, string>;
  places?: Record<string, { handle?: string; x: number; y: number }>;
}

/** Length = (measured route + vertical + terminations) × (1 + waste %), rounded up to a whole metre. */
export interface CadLengthSettings {
  units?: 'mm' | 'cm' | 'm'; // drawing units when the drawing does not say (INSUNITS 0); default mm
  verticalM?: number; // rises and drops per run (tray down to the board at each end); default 6
  terminationM?: number; // both ends together; default 3
  wastePct?: number; // default 5
  dropM?: number; // circuit wiring: drop to each device; default 1.5 (src/model/cadWiring.ts)
  allowancePct?: number; // circuit wiring allowance; default 10
}

export interface Project {
  /** Stable identity: survives renaming, copying elsewhere and moving files (set on first open / creation). */
  id?: string;
  /** File format version (src/model/projectMigrate.ts). Files from a newer app open read-only. */
  schemaVersion?: number;
  createdAt?: string;
  /** Set when the project is archived (kept, hidden from the active list; cleared to restore). */
  archivedAt?: string;
  /** Free labels for finding projects (e.g. "villa", "DEWA", "2026"). */
  tags?: string[];
  /** Notes about the project as a whole (not a design value). */
  notes?: string;
  /** Proposed, reviewed and applied design modifications (Reports → Changes). */
  modifications?: import('./model/designChanges').ModificationRecord[];
  /** Packages from other programs (rooms, luminaires, ELV loads): decisions log and accepted packages (src/exchange). */
  exchange?: import('./exchange/inbox').ExchangeState;
  /** ELV estimate: changes to the default rules and device data (src/elv). */
  elv?: import('./elv/estimate').ElvSettings;
  /** ELV devices placed on the floor plans (src/elv/placed.ts), and the highest device number given out. */
  elvDevices?: import('./elv/placed').ElvDevice[];
  /** Approved ELV system cable routes, kept in metres on their level plan (src/elv/routes.ts). */
  elvRoutes?: import('./elv/routes').ElvRoute[];
  /** The project folder: a copy of its folder template and the project's own changes (src/model/folderTemplates.ts). */
  folder?: import('./model/folderTemplates').ProjectFolder;
  elvDeviceSeq?: number;
  /** Highest ELV route number issued, so deleting a route never reuses its identity. */
  elvRouteSeq?: number;
  /** Remarks typed on the ELV schedules, by schedule and row (src/elv/outputs.ts). */
  elvRemarks?: Record<string, string>;
  /** ELV quantities the engineer added to the project BOQ (section P), for the systems chosen; absent: none. A copy
   * made when added or updated, so the BOQ does not change by itself (src/elv/outputs.ts). */
  elvBoq?: { systems: string[]; lines: { key: string; system: string; description: string; unit: string; qty: number }[]; addedAt: string };
  /** Design review comments (Reports → Review). */
  reviewComments?: import('./model/reviewComments').ReviewComment[];
  /** Saved setup of the design review report (sections, names, recorded reviewer decision). */
  reviewReport?: import('./docs/reviewReport').ReviewReportSetup;
  /** Issued BOQ revisions (Rev 0, 1, 2…), numbered separately from the design revisions (BOM / Cost → Revisions). */
  boqRevisions?: import('./model/boqRevisions').BoqRevision[];
  /** Variations to the contract scope, VO-001… (BOM / Cost → Variations). */
  variations?: import('./model/variations').Variation[];
  /** Documents sent out and their responses (Reports → Submissions). */
  submissions?: import('./model/submissions').Submission[];
  /** Default response time in days by recipient group (Client, Consultant, Authority…). */
  submissionDays?: Record<string, number>;
  /** Documents received from others (Reports → Received documents). */
  receivedDocs?: import('./model/receivedDocs').ReceivedDoc[];
  /** The issued revision this working draft is measured against (Revisions → Use as baseline). */
  baseline?: import('./model/designBaseline').DesignBaseline;
  /** Who it is for and by whom, what it covers and what is to be delivered (New project wizard). */
  brief?: import('./model/brief').ProjectBrief;
  /** Where this project was copied from (Save as / Duplicate). */
  origin?: { copiedFromId?: string; copiedFromName?: string; copiedAt: string; kind: 'save-as' | 'duplicate' };
  name: string;
  voltageV: number; // phase-phase, e.g. 415
  frequencyHz: number;
  ambientC: number;
  vdLimitPct: number;
  /** Project / authority rule stricter than IEC 60364-4-41: every final circuit up to 63 A disconnects
   * in 0.4 s, fixed equipment too. Shown as an override wherever the required time is shown. */
  strictFinalDisconnection?: boolean;
  /** Off (default): a board's `mdDemandFactor` sets its MD form only. On: it also reduces the demand the board
   * passes up - its incomer's design current and the totals of the boards above (see boardDiversity). */
  panelDiversityInIb?: boolean;
  /** Earth fault trip check: instantaneous tripping needs If ≥ this × Ia (blank or 1: no margin; 1.2 is usual). */
  sensitivityMargin?: number;
  /** Final design: every cable size must have manufacturer data in Cables.xlsx (reference, user-entered
   * and fallback values become failures in the to-do list instead of notes). */
  strictCableData?: boolean;
  /** Running motors add to the maximum fault levels (off: neglected, as before). */
  motorContribution?: boolean;
  /** Running case only (never saved): the boards whose PV / battery / wind circuits are off and add no fault current. Absent: they count. */
  invertersOff?: string[];
  /** Views of calc/circuitDuty only (never saved): the fire-only loads run (true), as cables and breakers are sized ('cables'). */
  fireMode?: true | 'cables';
  /** A quick study (short circuit, voltage drop or motor starting): the board, source and feeder forms and the to-do list leave out ratings and devices, and only the study's pages show. Absent: a full project. */
  purpose?: 'shortCircuit' | 'voltageDrop' | 'motorStarting';
  /** Light load of the PV rise case on the Voltage drop tab, % of full load (absent = 10; 0 = no load). */
  vdRiseLightLoadPct?: number;
  /** Motor starting: the largest dip at a motor's terminals while it starts, % (absent: 15). */
  motorStartTerminalLimitPct?: number;
  /** Motor starting: the largest dip at a busbar, what the other loads see while a motor starts, % (absent: 10). */
  motorStartBusbarLimitPct?: number;
  /** Fault points placed on the SLD (F1, F2…), listed in the short circuit report. */
  faultPoints?: FaultPoint[];
  /** Short circuit study: the running cases (which sources run). Absent: the two automatic cases, all sources and the weakest supply alone. */
  runningCases?: RunningCase[];
  /** Base power of the per-unit tables in the short circuit report, MVA (absent = 100). */
  baseMva?: number;
  /** Cable data by type: each cable is calculated with the R, X, rating, temperature limits and k of its own
   * family (conductor, insulation, single-core or multicore; src/calc/cableFamily.ts). Off (older projects):
   * every cable is calculated as copper / XLPE / multicore. On for new projects. */
  cableDataByType?: boolean;
  /** The project's own cable rows (R, X and ratings per size and family): used before the database's
   * Cables.xlsx, so the project gives the same results on any machine. Absent = the database rows. */
  cableRows?: import('./calc/cableTable').CableSpec[];
  /** Panel naming table: prefix per panel role (default the role itself, e.g. EDB). */
  panelPrefixes?: Partial<Record<import('./model/emergency').PanelRole, string>>;
  vdTempC?: number; // conductor temperature for voltage drop (°C); blank = R20 × 1.2
  /** Buried cables (methods D1 / D2): ground temperature (°C) and soil thermal resistivity (K·m/W); blank = the IEC reference 20 °C / 2.5 K·m/W, flagged when used. */
  groundTempC?: number;
  soilResistivityKmW?: number;
  vdFinalCircuits?: boolean; // voltage drop page: include each DB's worst final circuit // allowable voltage drop, e.g. 4.0 per DEWA/IEC
  vdSelection?: string[]; // feeder ids chosen for the voltage drop calculation
  pointTemplate?: string; // load schedule point columns (POINT_TEMPLATES id)
  /** Details printed on the MV design report. */
  mvReport?: MvReportDetails;
  info?: ProjectInfo; // header data of the authority submission forms
  revisions?: Revision[]; // issued revisions, oldest first (A, B, C…)
  drawing?: DrawingInfo; // SLD drawing title block
  ties?: BusTie[]; // bus couplers between main boards (normally open unless closed)
  standbyTxs?: StandbyTx[]; // standby transformers on main LV panels, off until a transformer is out
  /** Authority MV supplies feeding the RMUs (Panels → Transformers → MV supply and RMUs). */
  gridSources?: GridSource[];
  /** MV generation and storage sources on the MV switchboards. */
  mvSources?: MvSource[];
  /** MV generator synchronising panels (cubicle schedules and load sharing). */
  mvSyncPanels?: MvSyncPanel[];
  /** Named MV rings / loops (e.g. Loop 1, Loop 2) grouping substations and RMUs. */
  mvLoops?: MvLoop[];
  /** RMU details by name (main boards name their RMU in `Board.rmu`). */
  rmus?: Rmu[];
  /** MV mesh: cable links between RMUs and intakes, apart from the loops. */
  mvLinks?: MvLink[];
  /** The network operator has confirmed that the intakes of the mesh may run in parallel. */
  mvLinksParallel?: boolean;
  earthingPlan?: EarthingPlan; // earthing schematic: pits per equipment, links, measured values
  earthPitIds?: Record<string, string[]>; // persistent pit IDs; retired slots stay reserved
  spacePlan?: SpacePlan; // areas → panels → transformers → RMUs (power density planning)
  upsSystems?: import('./calc/ups').UpsSystem[]; // UPS and battery sizing
  feederPresets?: import('./model/presets').FeederPreset[]; // copy of the user's feeder presets, so they travel with the project
  pv?: import('./calc/solar').PvSystem; // solar PV array and inverter sizing
  spec?: import('./model/specDoc').SpecDoc; // the project specification (Specification page)
  sheets?: import('./model/sheets').SheetBook; // the engineer's own sheets (Sheets page)
  /** The schedule format each panel category (DB, SMDB, MDB, MCC) uses in Sheets: a copy of one of My formats, kept with the project. None: the app's own load schedule only. */
  scheduleFormats?: Partial<Record<'db' | 'smdb' | 'mdb' | 'mcc', { id: string; name: string; version?: number; sheet: import('./model/sheets').Sheet; appliedAt: string }>>;
  lightning?: import('./calc/lightningProtection').LpsInputs; // lightning protection study (concept): the engineer's own class values
  trays?: TrayPlan; // cable tray routes (A, B, C…) with the cables on each and the tray size
  /** CAD floor plan: block names that stand for a library item (blocks named like a library reference need no row). */
  cadBlocks?: CadBlockMap[];
  /** Cable lengths from the CAD floor plan: drawing units and allowances added to each measured route. */
  cadLength?: CadLengthSettings;
  /** Units chosen for CAD plans, by drawing file name (lower case): over what the drawing says (src/model/cadUnits.ts). */
  cadPlanUnits?: Record<string, 'mm' | 'cm' | 'm' | 'in' | 'ft'>;
  /** CAD floor plans: layer name (or part of it) of the room outlines; default any layer with ROOM, SPACE or AREA. */
  cadRoomLayer?: string;
  /** What each layer of the project's CAD floor plans means (room outline, room name, tray…). */
  cadLayers?: CadLayerMap[];
  /** Room names on CAD floor plans → the room type chosen for them (remembered between pulls). */
  cadRoomTypes?: { name: string; type: string }[];
  /** What the engineer drew in the CAD view over each drawing (src/model/cadSketch.ts). */
  cadSketch?: CadSketch[];
  /** Design CAD layer manager: each drawing's layer styles by file (lower case) and layer name. */
  /** Design CAD annotation: text height on paper (mm) and the scale the plans are annotated for. */
  cadAnno?: import('./model/cadAnnotate').AnnoSettings;
  /** Design CAD hatch patterns imported from .pat files, offered with the built-in ones (src/model/cadHatch.ts). */
  cadPatterns?: import('./model/cadHatch').CustomPattern[];
  /** Design CAD linetypes loaded from .lin files, offered after the built-in ones (src/model/cadLinetypes.ts). */
  cadLinetypes?: import('./model/cadLinetypes').CustomLinetype[];
  /** Design CAD text and dimension styles, and the current one of each (absent: one "Standard", as before). */
  cadTextStyles?: import('./model/cadStyles').CadStyles<import('./model/cadStyles').CadTextStyle>;
  cadDimStyles?: import('./model/cadStyles').CadStyles<import('./model/cadStyles').CadDimStyle>;
  cadMleaderStyles?: import('./model/cadStyles').CadStyles<import('./model/cadStyles').CadMleaderStyle>;
  /** The drawing's own blocks (BLOCK), per drawing file: each a name and the drawn objects it is made of (src/model/cadBlocks.ts). */
  cadBlockDefs?: import('./model/cadBlocks').CadBlockTable[];
  /** Object groups (GROUP / UNGROUP), per drawing file: named collections of drawn object ids (src/model/cadGroups.ts). */
  cadGroups?: import('./model/cadGroups').CadGroupTable[];
  /** How drawn points are shown (PTYPE): their shape and size (src/model/cadPoints.ts); left out: a dot, 5 % of the view. */
  cadPointStyle?: import('./model/cadPoints').PointStyle;
  cadLayerStyle?: Record<string, Record<string, import('./model/cadLayerStyle').LayerStyle>>;
  /** Design CAD layer palette per drawing file: current layer, empty layers added, layer states (src/model/cadLayerState.ts). */
  cadLayerFile?: Record<string, import('./model/cadLayerState').CadLayerFile>;
  /** How sheets print: pen tables and the set's default page setup (src/model/plotSetup.ts). */
  plot?: import('./model/plotSetup').ProjectPlot;
  /** Which drawing file is each level's plan in Design CAD (src/model/cadPlans.ts). */
  cadPlans?: CadPlan[];
  /** Layouts made in Design CAD on each drawing file (lower case): paper and viewports (src/model/drawingLayouts.ts). */
  cadLayouts?: Record<string, import('./model/drawingLayouts').DrawingLayout[]>;
  /** Design CAD references (Xref): other drawings shown under each plan file (lower case) (src/model/cadRefs.ts). */
  cadRefs?: Record<string, import('./model/cadRefs').CadRef[]>;
  /** Objects of each plan file (lower case) erased in Design CAD, by handle: a block cut with CROP, replaced by its kept
   * pieces. The drawing file is never changed; the view, picking, rooms, Loads from CAD and SAVE leave them out
   * (src/model/cadErased.ts). */
  cadErased?: Record<string, string[]>;
  /** A block being edited in place (REFEDIT): the drawing, the insert taken out while its objects are edited there, where
   * it stood in the draw order, and the drawn objects that are not part of it (src/model/cadRefEdit.ts). */
  cadRefEdit?: import('./model/cadRefEdit').RefEditSession;
  /** LV points (lights, sockets…) placed on plans in the CAD view, on circuits (src/model/cadDevices.ts). */
  lvPoints?: import('./model/cadDevices').LvPoint[];
  /** Circuits wired on the CAD plans (Design CAD → Plan → Wiring), with the device order the engineer saved. */
  cadWiring?: import('./model/cadWiring').CadWiring[];
  /** Switches, boxes and other no-load items placed on plans in the CAD view (src/model/cadDevices.ts). */
  cadAccessories?: import('./model/cadDevices').CadAccessory[];
  /** Highest accessory number given out, so a deleted accessory's ID is never reused. */
  cadAccessorySeq?: number;
  /** Highest LV point number given out, so a deleted point's ID is never reused. */
  lvPointSeq?: number;
  /** Links made on floor plans in the Floor plan window, per drawing file (the drawing is never changed). */
  cadPlanLinks?: CadPlanLinks[];
  substations?: DmSubstationRoom[]; // DM-D-013 minimum substation / LV room areas
  /** The state of the plan / SLD against which the user kept the substations as they are: no notice until it changes. */
  substationsKept?: string;
  /** The standard room sizes changed for this project, by substation type and number of transformers; absent: the guide sizes. */
  roomStandards?: Partial<Record<import('./calc/dmSubstation').DmSubstationType, Record<number, Partial<Record<DmRoomKey, RoomSize>>>>>;
  studyReport?: StudyReportSetup; // the study report being prepared (Reports → Study reports)
  calcReportDocNo?: string; // document number on page 1 of the calculation report
  vdReportDocNo?: string; // document number on page 1 of the voltage drop report
  studyReportPresets?: StudyReportPreset[]; // saved scopes / study sets for repeat submissions
  calc?: { autoRun?: boolean }; // run the network studies on every change (default: on Run / F5 only)
  studySettings?: StudySettings;
  /** The design reference applied (Standards → Design references): which one, its version and the values written. */
  designReference?: AppliedReference;
  /** Design rule rows (min wire, ELCB …) by circuit type and load; rows from the applied reference carry `from`. */
  designRules?: DesignRule[];
  /** Project standards and specifications listed in the design report (Codes and standards). Never assumed when empty. */
  standards?: string[];
  /** People, dates and your own values used as {Name} in title blocks, notes and labels. */
  params?: ProjectParams;
  /** Title block templates (the SLD sheet uses drawing.titleTemplateId). */
  titleTemplates?: import('./model/titleBlock').TitleTemplate[];
  /** The SLD as a set of drawing sheets (Reports → Drawing set). */
  drawingSet?: import('./model/drawingSet').DrawingSet;
  cableRefs?: import('./model/cableRefs').CableRef[]; // the project's own cable reference numbers (after the standard list)
  /** Your own equipment, with parameters and formulas (palette → My components). */
  components?: import('./model/components').UserComponent[];
  building?: BuildingInfo; // architectural information: buildings, levels, rooms, room types
  /** Early-stage load assessment from the building type and services (Building → Load assessment). */
  loadAssessment?: import('./calc/loadAssessment').LoadAssessment;
  boq?: import('./model/priceList').BoqCustom; // manual BOQ lines, your sections, quantity changes, wastage
  priceList?: import('./model/priceList').PriceList;
  pfcCalc?: import('./calc/pfcCalc').PfcCalcInput;
  containmentCalc?: import('./calc/containment').ContainmentInput; // custom tray / trunking / conduit / buried calculation // standalone power factor calculator (existing installation) // rates used for this project's BOQ (a copy)
  busRisers?: import('./calc/busbar').BusRiser[]; // busbar trunking risers (high-rise)
  busbarData?: import('./calc/busbar').BusbarData; // manufacturer busway data (typical when absent)
  /** Tap-off cable length (m) above which Board properties and Busbar riser warn that the busway is counted separately. Default 15 m. */
  tapOffCableWarnM?: number;
  /** Largest current (A) of a board on a single-phase supply before a warning suggests three phases. Default 40 A. */
  singlePhaseLimitA?: number;
  /** Earth riser cable length allowance (m) per floor earth bar in the BOQ. Default 0.5 m. */
  earthRiserAllowanceM?: number;
  txGen?: Partial<import('./calc/txGen').TxGenPlan>; // transformer & generator sizing choices
  pfc?: Partial<import('./calc/pfc').PfcPlan>; // power factor correction: strategy, boards, bank design
  status?: ProjectStatus; // where the job is (projects dashboard)
  /** Design stage: Concept → Schematic → Detailed design → (Tender) → IFC, with the gates passed. Absent = detailed design (older projects). */
  stage?: import('./model/designStage').ProjectStage;
  createdBy?: string;
  updatedBy?: string; // who saved it last (the user profile's name)
  boards: Board[];
  feeders: Feeder[];
  updatedAt: string;
}

export type ProjectStatus = 'design' | 'review' | 'submitted' | 'comments' | 'approved' | 'ifc' | 'hold' | 'completed';
export const PROJECT_STATUSES: { value: ProjectStatus; label: string }[] = [
  { value: 'design', label: 'Design' },
  { value: 'review', label: 'Internal review' },
  { value: 'submitted', label: 'Submitted (authority / municipality)' },
  { value: 'comments', label: 'Comments to address' },
  { value: 'approved', label: 'Approved' },
  { value: 'ifc', label: 'Issued for construction' },
  { value: 'hold', label: 'On hold' },
  { value: 'completed', label: 'Completed' }
];

/** Architectural information, entered once and used by the calculations:
 * buildings with their levels (typical floors repeated), the rooms on each
 * level with their type and area, and the DB that serves them. */
export type LevelKind = 'basement' | 'ground' | 'podium' | 'typical' | 'roof' | 'other';

export interface BuildingLevel {
  id: string;
  name: string; // e.g. "L1–L20 (typical)"
  kind: LevelKind;
  heightM: number; // floor to floor
  grossM2?: number; // gross floor area of one floor
  count?: number; // identical floors (typical), default 1
  /** Flats / tenants on each of these floors: unit type and how many per floor. */
  units?: { unitTypeId: string; count: number }[];
  typeId?: string; // building type of this level in a mixed-use building; absent: the building's
  use?: string; // the label of that type, e.g. "Office"
}

export type BuildingPart = 'units' | 'riser' | 'equipment';

export interface ProjectBuilding {
  id: string;
  name: string; // e.g. "Tower A"
  count?: number; // identical buildings (e.g. 12 same villas), default 1
  typeId?: string; // building type id; absent = older project, no type chosen
  parts?: Partial<Record<BuildingPart, boolean>>; // parts the user turned on or off, over the type's own
  use?: string; // e.g. "Residential tower"
  levelTypes?: boolean; // the Type column of the levels is shown; always when a level has its own type
  plotAreaM2?: number;
  buaM2?: number; // built-up area (DEWA forms); the GFA when absent
  gfaM2?: number; // typed in; else the sum of the levels
  levels: BuildingLevel[]; // bottom to top
  /** Riser: where the DBs are fed from and the cable route, for the incomer lengths. */
  riser?: { fromBoardId?: string; horizontalM?: number; perDbM?: number };
}

export interface RoomType {
  id: string;
  label: string;
  wPerM2: number; // connected load density
  demandFactor: number;
  lux?: number;
  /** How the load schedule is generated for rooms of this type. */
  rules?: RoomRules;
  /** Lighting power density limit (W/m²), e.g. ASHRAE 90.1 — flagged when exceeded. */
  lpdMax?: number;
  /** Typical total W/m² (density check benchmark). */
  benchWPerM2?: number;
  /** The load assessment space this room type counts as (a space id, or 'carpark'); absent: by the same id or name. */
  laSpace?: string;
}

/** Generation rules of a room type: points from the area, fixed points per room. */
export interface RoomRules {
  ltgM2PerPoint?: number; // one lighting point per … m²
  s13M2PerPoint?: number; // one 13 A socket per … m²
  acM2PerUnit?: number; // one split A/C per … m² (0 = none)
  acKwPerUnit?: number; // electrical kW of each A/C unit
  wh?: number; // water heaters per room
  cooker?: number;
  exfan?: number; // exhaust fans per room
}

/** A flat / tenant layout, placed on levels as many times as needed. */
export interface UnitType {
  id: string;
  name: string; // e.g. "2BR apartment"
  rooms: { name: string; type: string; areaM2: number }[];
  meter?: MeterType; // kWh meter on the unit's incomer (default by size)
}

/** Where a room came from, so a later revision of the same drawing (or model) updates the room instead of adding one. */
export interface RoomSource {
  app: 'cad' | 'ifc';
  file?: string; // drawing / model file name
  sourceId?: string; // CAD entity handle of the room outline, or IFC GlobalId
  revision?: string;
}

export interface BuildingRoom {
  id: string; // permanent: never reused for another room
  buildingId: string;
  levelId: string;
  name: string;
  type: string; // RoomType id
  areaM2: number;
  count?: number; // identical rooms on the level (e.g. 8 × 2BR apartments)
  equipmentKw?: number; // connected kW of its equipment (machines, chargers), on top of area × W/m²; each of the identical rooms
  equipmentDemand?: number; // demand factor of that equipment, 0 to 1; absent: 1
  boardId?: string; // the DB that serves it
  source?: RoomSource; // absent: entered by hand or from a table
  outline?: [number, number][]; // metres on the level's floor plan, from the CAD outline (arcs as short chords)
}

export interface BuildingInfo {
  buildings: ProjectBuilding[];
  rooms: BuildingRoom[];
  roomTypes?: RoomType[]; // the project's copy; defaults when absent
  unitTypes?: UnitType[];
}

export interface ProjectParams {
  designedBy?: string;
  drawnBy?: string;
  checkedBy?: string;
  approvedBy?: string;
  submissionDate?: string;
  authorityRef?: string; // e.g. DEWA reference
  discipline?: string;
  custom?: { name: string; value: string }[];
}

/** Space planning (power density): areas are fed from panels, panels
 * from transformers (or a parent panel), transformers from RMUs. */
export interface SpaceUse {
  id: string;
  label: string;
  wPerM2: number;
  demandFactor: number;
}

export interface SpaceArea {
  id: string;
  building: string;
  floor?: string;
  level?: import('./model/levels').LevelRef; // linked to Building information (floor/building follow it)
  name: string;
  use: string; // SpaceUse id
  areaM2?: number;
  wPerM2?: number; // overrides the use's W/m²
  kw?: number; // specific load (chiller, lift…) instead of area × W/m²
  demandFactor?: number; // overrides the use's
  panel?: string; // PlanPanel id
  /** 'la': a load row taken from the load assessment (replaced the next time it is taken). */
  from?: 'la';
  /** Of a row taken from the load assessment: its load category (ltg, pwr, hvac … life, custom:<id>). */
  laKey?: string;
  /** Share of the row's load on the standby generator (0 to 1); absent: none. */
  genShare?: number;
}

export interface PlanPanel {
  id: string;
  building: string;
  kind: 'MDB' | 'SMDB';
  location?: string;
  transformer?: string; // MDB: PlanTransformer id
  parent?: string; // SMDB: panel id
}

export interface PlanTransformer {
  id: string;
  kva: number;
  rmu?: string;
  substation?: string;
  /** Carries no load in normal running. */
  standby?: boolean;
  /** Made with the boards of the load assessment's LV panels. */
  from?: 'la';
}

export interface SpacePlanSettings {
  /** Transformer size: one of the size list, or 0 = the one giving fewer units. */
  transformerKva: number;
  /** The list the sizes come from; absent: 1,000 / 1,500 kVA. */
  sizeList?: 'dewa' | 'market' | 'catalogue';
  /** The largest size used from the market or catalogue list; absent: 1,500 kVA. */
  maxTransformerKva?: number;
  /** Coincidence between the load categories, applied to every demand kVA; absent: 1. */
  coincidence?: number;
  maxLoadingPct: number;
  maxTransformersPerRmu: number;
  powerFactor: number;
  growthPct: number;
}

export interface SpacePlan {
  areas: SpaceArea[];
  panels: PlanPanel[];
  transformers: PlanTransformer[];
  settings: SpacePlanSettings;
  /** Use types with W/m² and demand factor; defaults when absent. */
  uses?: SpaceUse[];
  /** The state of the load assessment against which the user kept the plan's own figures: no notice until it changes. */
  kept?: string;
}

/** A substation sized to Dubai Municipality form DM-D-013. */
export type DmRoomKey = 'substation' | 'transformer' | 'rmu' | 'lv';
export interface RoomSize { lengthM: number; widthM: number }

export interface DmSubstationRoom {
  id: string;
  name: string; // e.g. "SS-1" or the RMU name
  type: import('./calc/dmSubstation').DmSubstationType;
  transformers: number;
  kva?: number; // transformer rating, for reference
  building?: string;
  remarks?: string; // consultant / contractor remarks on the form
  /** Room sizes typed for this substation, and the type and number of transformers they were typed for (src/calc/roomSizes.ts). */
  sizes?: Partial<Record<DmRoomKey, RoomSize & { madeFor?: string }>>;
}

/** A submission report for chosen studies on chosen boards. */
export type StudyReportKind = 'load' | 'dist' | 'sc' | 'lf' | 'cable' | 'earth' | 'disc' | 'phase' | 'sizing' | 'pfc' | 'busbar' | 'schedules';

export interface StudyReportSetup {
  boards: string[]; // selected boards
  /** Whole installation, or only the selected boards (none ticked = nothing,
   * never a silent switch to everything). Older reports: all when no boards. */
  mode?: 'all' | 'selected';
  downstream: boolean; // include everything below the selected boards
  studies: StudyReportKind[];
  sld: boolean; // an SLD of the scope with each study's results
  separate: boolean; // one PDF per study
  /** The drawing set (register + every sheet, from the same run) in the issue package (default on). */
  packageDrawings?: boolean;
  title?: string;
  docNo?: string;
  projectNo?: string;
  preparedBy?: string;
  checkedBy?: string;
  approvedBy?: string;
  issueStatus?: ReportIssueStatus;
  /** Executive summary and design basis sections before the studies (default on). */
  designBasis?: boolean;
  /** Results and compliance summaries after the studies (default on). */
  resultsSummary?: boolean;
  /** The report type last chosen (docs/reportTypes.ts); the setup may since have been customised. */
  reportType?: import('./docs/reportTypes').ReportType;
}

/** Issue status printed on the design report cover and document control. */
export type ReportIssueStatus = 'For information' | 'For review' | 'For approval' | 'For construction' | 'As built';

export interface StudyReportPreset extends StudyReportSetup {
  id: string;
  name: string;
}

/** Cable tray sizing. Each route (A, B, C…) carries cables from one or
 * more panels; the tray width comes from the cables' outer diameters,
 * spacing (or fill %) and spare capacity. Blank route settings use the
 * plan defaults. */
export type TrayMethod = 'spacing' | 'fill';
/** Clearance between cables: touching, a fraction / multiple of the
 * larger cable's diameter, or a fixed distance in mm. */
export type TraySpacing = 'touching' | 'quarter' | 'half' | 'one' | 'two' | 'mm';

export interface TrayCable {
  id: string;
  /** A cable of the SLD: size, from and to follow the design, and the
   * feeder's trayRoute says which routes it is on — this entry only holds
   * overrides (qty, OD) for this route. */
  feederId?: string;
  // Manual cable (not on the SLD), or overrides of a feeder's text:
  from?: string;
  to?: string;
  cores?: number; // 1–4
  csaMm2?: number;
  qty?: number; // number of cables (feeders: parallel runs)
  odMm?: number; // outer diameter override
  kgPerM?: number; // weight override
}

export interface TrayRoute {
  id: string;
  name: string; // "A", "B"…
  from?: string; // where the route starts, e.g. "Substation"
  to?: string; // where it ends, e.g. "Block A riser"
  lengthM?: number;
  cables: TrayCable[];
  // Blank = the plan default
  method?: TrayMethod;
  spacing?: TraySpacing;
  spacingMm?: number;
  sparePct?: number;
  fillPct?: number;
  depthMm?: number;
  /** Chosen tray, instead of the automatic one. */
  widthMm?: number;
  tiers?: number;
  /** Fittings on the route (per tier), for the tray BOQ. */
  fittings?: { bends?: number; tees?: number; reducers?: number; risers?: number };
}

export interface TraySettings {
  method: TrayMethod;
  spacing: TraySpacing;
  spacingMm: number;
  sparePct: number;
  fillPct: number; // fill method: cable area / tray area limit
  depthMm: number; // side height
  widths: number[]; // standard widths, mm
  maxWidthMm: number; // wider than this → more tiers
  includeEcc: boolean; // separate 1C earth cable with each feeder
  trayType: string; // e.g. "Perforated tray", "Cable ladder"
  /** Construction, for the grouping factors (IEC 60364-5-52 Table B.52.20). */
  kind?: 'perforated' | 'ladder';
  /** Derate the cables on each route for grouping (default on). */
  applyGrouping?: boolean;
  supportSpacingM?: number; // tray supports, default 1.5 m
  lengthM?: number; // standard tray length (joints / coupler sets), default 3 m
  covers?: boolean; // tray covers on every route
}

/** Cable outer diameter and weight by cores × size. */
export interface CableOd {
  cores: number;
  csaMm2: number;
  odMm: number;
  kgPerM: number;
  bendMm?: number; // minimum bending radius, when the brand gives it
}

export interface TrayPlan {
  routes: TrayRoute[];
  settings: TraySettings;
  /** Cable brand for the diameters (default DUCAB). */
  brand?: string;
  /** Your own edited cable data; the brand's when absent. */
  ods?: CableOd[];
}

/** Earthing schematic settings. The layout itself is worked out from the transformers, RMUs and main boards. */
/** One earth riser of a building: floor earth bars from level `from` to level `to` (floor keys; absent = lowest / top). */
export interface EarthRiserDef { id: string; buildingId: string; name: string; from?: string; to?: string }

export interface EarthingPlan {
  /** Earthing system the schematic is drawn to (EARTHING_SYSTEMS); 'shared-hv-body' when absent. */
  system?: string;
  /** Pits per equipment key (rmu:…, txn:…, txb:…, lv:…), where the user changed the default. */
  pits?: Record<string, number>;
  /** Equipment whose pits are NOT linked to the others of the same kind. */
  unlinked?: string[];
  /** Measured resistance per pit (Ω), from site tests. */
  measured?: Record<string, number>;
  /** Site test record per pit: when it was tested and by whom (with measured). */
  tests?: Record<string, { date?: string; by?: string }>;
  electrodeM?: number; // electrode length (m), default 3
  conductorMm2?: number; // pit link / earth conductor (mm² Cu), default 70
  /** Protective conductor from a transformer / generator star point to the MET of its board (mm² Cu); absent = calculated. */
  txPeMm2?: number;
  genPeMm2?: number;
  /** Metal parts bonded to each main earth bar (shown on the schematic); default room earth bar, containment, pipework, ductwork. */
  bonding?: string[];
  /** Earth riser conductor up each building's riser shaft, bar to bar (earth riser sheet); default 1C 95 mm² G/Y PVC earth cable. */
  riserTape?: string;
  /** LV room earth bar to the riser's floor earth bar; default 1C 150 mm² G/Y PVC earth cable. */
  lvRoomCable?: string;
  /** Riser name in the floor earth bar tags (EB-EL-A-L03); default EL-A. */
  riserName?: string;
  /** Tall buildings: 'sheets' = every level drawn, split over sheets (default); 'typical' = one sheet, typical floors grouped. */
  riserStyle?: 'sheets' | 'typical';
  /** Earth risers per building, bottom to top of the levels each serves; a building without any has one
   * riser (riserName, default EL-A) on every level. */
  risers?: EarthRiserDef[];
}

/** Bus coupler (tie breaker) between two main boards. Normally open: closed
 * when one of their transformers is out, so the other carries both. Closed:
 * the transformers run in parallel on the joined busbar. */
export interface BusTie {
  id: string;
  a: string; // board ids
  b: string;
  ratingA: number;
  closed?: boolean; // normally closed: transformers in parallel (default normally open)
  poles?: 3; // default 4: the neutral is switched
  /** false: no interlock with the incomers, so it can be closed with both transformers in (src/model/interlocks.ts). */
  interlock?: false;
}

/** Standby transformer on a main LV panel: no board of its own, and no load in normal running. It has a normally open
 * breaker to each busbar section it can feed (`boards`: main boards with a transformer), interlocked with that section's
 * incomer: it takes over one section whose transformer is out, never in parallel and never two sections at once. */
export interface StandbyTx {
  id: string; // its name on the SLD, e.g. TX-1S
  boards: string[]; // main board ids, one per busbar section
  sourceKva: number;
  sourceImpedancePct?: number;
  vectorGroup?: string;
  sourcePrimaryKv?: number;
  ratingA: number; // each of its breakers
  rmu?: string;
  substation?: string;
  /** Made from the load assessment's LV panels: brought up to date with them. */
  generated?: 'la';
}

/** Title block of the SLD drawing. */
export interface DrawingInfo {
  company?: string;
  title?: string; // default "SINGLE LINE DIAGRAM"
  number?: string; // drawing no.
  drawnBy?: string;
  checkedBy?: string;
  approvedBy?: string;
  sheet?: 'A4' | 'A3' | 'A3 portrait' | 'A2' | 'A1';
  cableLabels?: 'auto' | 'ref' | 'full'; // SLD cable text: auto = reference numbers when the sheet is crowded
  legend?: boolean; // symbol legend on the drawing sheets and SLD exports, not the design canvas (default on)
  logo?: string; // company logo (data: URL) in the title block and on report covers
  titleTemplateId?: string; // a custom title block (else the standard one)
  titleTemplateByKind?: Partial<Record<import('./model/titleBlock').TemplateKind, string>>; // a different block for a kind of sheet (STANDARD_BLOCK = the standard one; blank = titleTemplateId)
  borderByPaper?: Partial<Record<import('./model/titleBlock').Paper, string>>; // a drawn template that is the whole border of this paper's sheets (src/model/titleBlock.ts Border)
  notes?: string[]; // text notes on the SLD sheet; {Parameters} are filled in
  abbreviations?: boolean; // abbreviations table on the sheets (default on)
  openDbs?: string[]; // groups of equal villa / flat DBs drawn one by one on the SLD (src/diagram/dbGroups.ts keys); the others are one symbol
  incomerDetails?: boolean; // meters, lamps, protection, PMU and SPD at the incomers of the SLD (default on)
}

/** An issued revision: a frozen copy of the design (without the revision
 * history), with when, what and who. */
export interface Revision {
  id: string; // "A", "B", …
  date: string; // YYYY-MM-DD
  description: string;
  by?: string;
  snapshot: Omit<Project, 'revisions'>;
}

export interface MvReportDetails {
  docNo?: string;
  revision?: string;
  issueStatus?: ReportIssueStatus;
  dropLimitPct?: number;
  notes?: string;
}

/** Header / footer fields of the DEWA submission forms. All optional. */
export interface ProjectInfo {
  owner?: string;
  consultant?: string;
  contractor?: string; // consultant / contractor line of the form footer
  tel?: string;
  fax?: string;
  plotNo?: string;
  /** The job's own number (for example P2611), used in folder names and as the reports' project number. */
  projectNo?: string;
  area?: string; // e.g. "VILLA, UAE"
  plannedCompletion?: string;
  builtUpAreaM2?: number;
  /** Demand factor for maximum demand on the connected load / MD forms. */
  mdDemandFactor?: number;
}

/** Design targets for the sizing studies. All optional; see STUDY_DEFAULTS. */
export interface StudySettings {
  pfTarget?: number; // power factor correction target
  futureGrowthPct?: number; // spare capacity added before sizing the transformer
  transformerMaxLoadingPct?: number; // design loading limit for the transformer
  generatorMaxLoadingPct?: number; // design loading limit for the generator
  gradingMarginRelayS?: number; // MV protection grading margin between relays (s)
  gradingMarginFuseS?: number; // MV protection grading margin with a fuse or LV breaker (s)
  inrushMultiple?: number; // transformer magnetising inrush multiple of MV FLC
  inrushTimeS?: number; // transformer inrush withstand time (s)
  // DB load schedule defaults, by circuit type
  minWireLightingMm2?: number;
  minWirePowerMm2?: number;
  elcbLightingMa?: number;
  elcbPowerMa?: number;
}

export const STUDY_DEFAULTS: Required<StudySettings> = {
  pfTarget: 0.95,
  futureGrowthPct: 20,
  transformerMaxLoadingPct: 80,
  generatorMaxLoadingPct: 80,
  gradingMarginRelayS: 0.3,
  gradingMarginFuseS: 0.4,
  inrushMultiple: 12,
  inrushTimeS: 0.1,
  minWireLightingMm2: 2.5,
  minWirePowerMm2: 4,
  elcbLightingMa: 100,
  elcbPowerMa: 30
};

export const settingsOf = (p: Project): Required<StudySettings> => ({ ...STUDY_DEFAULTS, ...p.studySettings });

export function newProject(name: string): Project {
  const now = new Date().toISOString();
  return withUids({
    id: newProjectId(),
    schemaVersion: CURRENT_SCHEMA,
    createdAt: now,
    name,
    voltageV: 415,
    frequencyHz: 50,
    ambientC: 45,
    vdLimitPct: 4,
    cableDataByType: true,
    sensitivityMargin: 1.2, // earth fault trip check: If ≥ 1.2 × Ia (projects saved without it keep no margin)
    pointTemplate: NEW_PROJECT_POINT_TEMPLATE,
    info: { mdDemandFactor: 0.8 },
    stage: { current: 'concept' },
    boards: [{ id: 'MDB-1', name: 'Main Distribution Board', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5, ratedCurrentA: 1600 }],
    feeders: [],
    updatedAt: new Date().toISOString()
  });
}
