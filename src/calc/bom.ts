import { panelItems } from '../model/incomerItems';
import { isLocked, joinsTx, mainIncomerPoles, tiePoles } from '../model/interlocks';
import { generatorLead } from '../model/generatorSets';
import { linkGiven, sourceItems } from './sourceLinks';
import type { Board, Feeder, PointType, Project, Rmu } from '../types';
import { form4SizeText } from './form4';
import { BOARD_KINDS, incomerDeviceOf, POINT_TYPES } from '../types';
import { PLAN_SYMBOLS } from '../model/planSymbols';
import { cableTypeOf } from '../model/cableTypes';
import { breakerTypeOf, cpcOf, rcdOf } from './earthing';
import { lightningBoqLines } from './lightningProtection';
import { spareBreaker, spareWaysOf } from '../model/spareWays';
import { runsOf } from './electrical';
import { gridKv, rmuRecord, rmuWays, txKv, txRatio } from './hvSupply';
import { riserFixingLevels, riserIncomerBreakerType, runsBothWays, sizeRiser } from './busbar';
import { busRiserOfBoard } from './busway';
import { starterInfo } from './motor';
import { sldDevices } from '../diagram/sldDevices';
import { STANDARD_ICU_KA } from './sizing';
import { earthPitsByDefault } from '../diagram/supplyPoint';
import { spareRmus } from '../diagram/mvArrangement';
import { earthConductorOf, earthingLayout, kindInfo, txUnits } from '../model/earthingPlan';
import { earthRiserLayout, earthRiserQuantities } from '../model/earthRiser';
import { parseEarthCable } from './earthRiserCheck';
import { fmtUpTo } from '../util/format';
import { BRAND_DEVICES } from '../data/brandDevices';
import { matchDevice, type DeviceKind } from '../model/enclosureLibrary';
import { scheduleGroupOf } from '../model/scheduleGroups';
import { mainBoards, txTag } from '../model/transformers';
import { sizeRoute, trayPlanOf, trayQuantities } from './cableTray';
import { elcbGroups, isRcbo, isScheduleCircuit, normalizeLoadItems, pointLabel, rcbosOf, scheduleCircuits } from './loadSchedule';
import { atsOf, changeoverBreakers, incomersOf } from '../model/changeover';
import { luminaireSchedule } from '../model/luminaireSchedule';
import { sizePv } from './solar';
import { loadTypeOf } from './summary';
import { standbyAsBoard, withStandbyUnits } from '../model/standbyTx';

/** Bill of materials: every item the design already knows about, rolled up
 * into tender BOQ sections. Each item has a stable key, so a price list
 * entered once prices it on every project. */

/** Design sections A–I, optional schedule points J; custom sections follow them. */
export type BomSection = string;
export const BOM_SECTIONS: Record<string, string> = {
  A: 'Panels and switchboards',
  B: 'Switchgear and protection',
  C: 'Metering and instruments',
  D: 'Power equipment',
  E: 'Cables',
  F: 'Cable accessories',
  G: 'Busbar trunking',
  H: 'Cable containment',
  I: 'Earthing',
  J: 'Schedule points and equipment'
};

export interface BomItem {
  key: string; // stable, e.g. "cable:XLPE/PVC/SWA:4C:95"
  section: BomSection;
  description: string;
  unit: string; // no, m, set, lot, LS
  qty: number;
  where: string[]; // boards / routes / risers it comes from
  quantitySource?: string;
  supplyBy?: 'contractor' | 'client' | 'others';
  /** Who installs it, when the design knows (e.g. DEWA's RMU: others). */
  installBy?: 'contractor' | 'client' | 'others';
}

const kindOf = (b: Board) => b.kind ?? (b.upstreamId ? 'DB' : 'MDB');
const kindLabel = (k: string) => BOARD_KINDS.find((x) => x.value === k)?.label ?? k;
const isFinal = (f: Feeder) => !!f.phase;
/** An RMU's insulation as its BOQ line writes it (none entered: "SF6 / solid insulated"). */
const RMU_INSULATION: Record<NonNullable<Rmu['insulation']>, string> = { SF6: 'SF6 insulated', solid: 'solid insulated', air: 'air insulated', 'eco-gas': 'eco-gas insulated' };

/** Poles of a feeder's devices. */
export function polesOf(f: Feeder): string {
  if (f.phase && f.phase !== 'RYB') return 'SP';
  return f.cores === 2 ? 'SP+N' : f.cores === 3 ? 'TP' : 'TP+N';
}

const POLE_COUNT: Record<string, number> = { SP: 1, 'SP+N': 2, TP: 3, 'TP+N': 4 };
/** Manufacturer reference from the built-in device data, written "ref. … or approved equal" (never part of the key). */
export function brandRef(kind: DeviceKind, poles: string | number, ratingA: number): string {
  const d = matchDevice(BRAND_DEVICES, kind, typeof poles === 'number' ? poles : POLE_COUNT[poles] ?? 0, ratingA);
  return d ? ` — ref. ${d.manufacturer} ${d.model.replace(/\s+\S+$/, '')} or approved equal` : '';
}

export function breakerItem(f: Feeder): Pick<BomItem, 'key' | 'description'> {
  const t = f.device === 'ACB' || f.device === 'MCCB' ? f.device : breakerTypeOf(f);
  const p = polesOf(f);
  if (f.device === 'ISOL') return { key: `switch-isol:${f.breakerRatingA}:${p}`, description: `Feeder isolator ${f.breakerRatingA} A ${p}` };
  if (t === 'ACB') return { key: `acb:${f.breakerRatingA}:${p}:${f.breakerIcuKa}`, description: `ACB ${f.breakerRatingA} A ${p}, ${f.breakerIcuKa} kA, withdrawable, electronic trip unit${brandRef('ACB', p, f.breakerRatingA)}` };
  if (t === 'MCCB') return { key: `mccb:${f.breakerRatingA}:${p}:${f.breakerIcuKa}`, description: `MCCB ${f.breakerRatingA} A ${p}, ${f.breakerIcuKa} kA, adjustable thermal-magnetic${brandRef('MCCB', p, f.breakerRatingA)}` };
  return { key: `mcb:${t}:${f.breakerRatingA}:${p}:${f.breakerIcuKa}`, description: `MCB ${f.breakerRatingA} A ${p}, type ${t}, ${f.breakerIcuKa} kA${brandRef('MCB', p, f.breakerRatingA)}` };
}

/** Cable gland size by overall cable size (approximate, CW type for SWA). */
const glandSize = (csa: number, cores: number) => {
  const s = csa * cores;
  return s <= 10 ? '20S' : s <= 30 ? '20' : s <= 70 ? '25' : s <= 150 ? '32' : s <= 300 ? '40' : s <= 500 ? '50S' : s <= 750 ? '50' : s <= 1000 ? '63' : '75';
};

export function buildBom(project: Pick<Project, 'boards' | 'feeders'> & Partial<Project>): BomItem[] {
  const p = project as Project;
  let units: Map<string, number> | undefined; // transformers per main board, as the sizing shows them (2 × … when split or N+1)
  const m = new Map<string, BomItem>();
  const groupedRcdCircuits = new Set<string>();
  // Items of the emergency system (EMDB and everything below it) are listed on their own lines.
  const emergency = new Set(p.boards.filter((b) => scheduleGroupOf(p, b) === 'emg').map((b) => b.id));
  const add = (section: BomSection, key0: string, description0: string, unit: BomItem['unit'], qty: number, where: string,
    basis: Pick<BomItem, 'quantitySource' | 'supplyBy' | 'installBy'> = {}) => {
    if (!(qty > 0)) return;
    const emg = emergency.has(where);
    const key = emg ? `${key0}:emg` : key0;
    const description = emg ? `Emergency system — ${description0}` : description0;
    const it = m.get(key) ?? { key, section, description, unit, qty: 0, where: [], quantitySource: 'Design model', supplyBy: 'contractor', ...basis };
    it.qty += qty;
    if (where && !it.where.includes(where)) it.where.push(where);
    m.set(key, it);
  };

  // Panels, incomers and board-mounted equipment (an existing board and its transformer are already installed)
  for (const b of p.boards) {
    if (b.existing) continue;
    const k = kindOf(b);
    const rating = b.ratedCurrentA ?? (!b.upstreamId ? b.supply?.ratingA : undefined) ?? p.feeders.find((f) => f.feedsBoardId === b.id)?.breakerRatingA;
    const bus = b.busbarMaterial === 'aluminium' ? 'Al' : 'Cu';
    const enc = b.enclosure;
    const f4 = b.form4;
    const encText = enc ? `, enclosure ${enc.supplier} ${enc.range} ${enc.config.ref}${enc.mounting ? `, ${enc.mounting} mounted` : ''}, rev. ${enc.revision}${enc.dims ? ` (H${enc.dims.h} × W${enc.dims.w} × D${enc.dims.d} mm)` : ''}`
      : f4 ? `, Form-4 enclosure ${form4SizeText(f4.dims)} (worksheet rev. ${f4.revision}, bottom entry)` : '';
    const encKey = enc ? `:${enc.catalogueId}:${enc.config.id}:${enc.mounting ?? '-'}:${enc.dims ? `${enc.dims.h}x${enc.dims.w}x${enc.dims.d}` : '-'}:${encodeURIComponent(enc.revision)}`
      : f4 ? `:form4:${f4.dims.h}+${f4.dims.plinth}x${f4.dims.w}x${f4.dims.d}:${encodeURIComponent(f4.revision)}` : '';
    const make = [b.manufacturer, b.model].filter(Boolean).join(' ');
    const makeKey = [b.manufacturer, b.model].map((s) => encodeURIComponent(s?.trim() || '-')).join(':');
    const inc = p.feeders.find((f) => f.feedsBoardId === b.id);
    const single = inc?.cores === 2; // a 2-core supply: a single-phase board, on its own line
    add('A', `panel:${k}:${rating ?? '-'}:${b.ipRating ?? '-'}:${bus}:${makeKey}${encKey}${single ? ':1ph' : ''}`,
      `${kindLabel(k)} (${k})${rating ? `, ${rating} A` : ''}${single ? ', single-phase' : ''}, ${bus} busbar${make ? `, ${make}` : ''}${b.ipRating ? `, ${b.ipRating}` : ''}${encText}, form of separation to spec.`, 'no', 1, b.id);
    // Extra the supplier's chart adds for the enclosure case (e.g. an 800 mm busbar).
    if (enc?.extra) add('A', `enc-extra:${enc.extra}`, enc.extra.replace(/ to add in the estimate$/, '').replace(/^./, (c) => c.toUpperCase()) + ' for the distribution board (supplier chart allowance)', 'no', 1, b.id);
    // Incomer device of a board fed from a transformer or the authority
    const incomerRating = b.supply?.ratingA ?? rating;
    if (!b.upstreamId && incomerRating) {
      const dev = b.supply?.device ?? (incomerRating > 630 ? 'ACB' : 'MCCB');
      const poles = b.sourceKva ? mainIncomerPoles(p, b.id) : '4P';
      add('B', `incomer:${dev}:${incomerRating}${poles === 'TP' ? ':TP' : ''}`, `Incomer ${dev} ${incomerRating} A ${poles}${dev === 'ACB' ? ', withdrawable, electronic trip unit' : ''}`, 'no', 1, b.id);
    }
    // Incomer device of a board fed from another board, as the diagram draws it (a changeover board has its changeover line).
    const incDev = b.upstreamId && !b.standby ? incomerDeviceOf(b) : undefined, incA = inc?.breakerRatingA ?? b.ratedCurrentA;
    if (incDev && incA) {
      const poles = inc ? polesOf(inc) : 'TP+N';
      const ka = incDev === 'ACB' || incDev === 'MCCB' ? b.incomerBreaker?.icuKa ?? inc?.breakerIcuKa : undefined;
      const text = { ISOL: 'switch-disconnector (isolator)', 'MCCB-NA': 'non-automatic MCCB (no trip unit)', MCCB: 'MCCB', ACB: 'ACB, electronic trip unit' }[incDev];
      add('B', `board-inc:${incDev}:${incA}:${poles}${ka ? `:${ka}` : ''}`, `Board incomer ${incA} A ${poles}${ka ? `, ${ka} kA` : ''}, ${text}`, 'no', 1, b.id);
    }
    if (!b.upstreamId && b.supply?.meter) {
      const meter = b.supply.meter;
      add('C', `kwh:${meter}`, meter === 'CT' ? 'kWh meter, CT operated, with CTs and test block' : `kWh meter, direct ${meter === '1-PH' ? '1-phase' : '3-phase'}`, 'no', 1, b.id);
    }
    const circuits = scheduleCircuits(p, b.id);
    const threePhase = !!inc && inc.cores >= 3 || circuits.some((c) => c.cores !== 2 || c.phase === 'RYB') || new Set(circuits.map((c) => c.phase)).size > 1;
    for (const group of elcbGroups(p, b)) {
      const poles = group.byHand?.poles === 3 ? 'TP' : threePhase ? 'TP+N' : 'SP+N';
      const t = group.rcdType === 'A' ? '' : group.rcdType; // Type A, the usual one, keeps the line as before
      const s = group.sType ? ':S' : '';
      add('B', `rccb:${group.sensitivityMa}:${poles}:${group.ratingA}${t ? `:${t}` : ''}${s}`, `RCCB / ELCB ${group.sensitivityMa} mA, ${poles}, ${group.ratingA} A${t ? `, Type ${t}` : ''}${s ? ', S-type (time-delayed)' : ''}${brandRef('RCCB', poles, group.ratingA)}`, 'no', 1, b.id,
        { quantitySource: 'Load schedule ELCB groups' });
      group.circuits.forEach((c) => groupedRcdCircuits.add(c.id));
    }
    rcbosOf(p, b).forEach((r) => groupedRcdCircuits.add(r.circuit.id));
    // Instruments, PMU and SPD are counted per incomer: two on a mains / generator changeover.
    const incomers = incomersOf(b);
    if (b.spd) add('B', `spd:${b.spd}`, `Surge protection device, Type ${b.spd === 'T1+2' ? '1+2' : b.spd.slice(1)}, 4P, with backup fuse / MCB`, 'no', incomers, b.id);
    if (b.pmu) add('C', 'pmu', 'Power meter (PMU) with CTs, RS485 / Modbus to BMS', 'no', incomers, b.id);
    const prot = b.protection;
    const ct = prot?.ctRatio ?? b.supply?.ctRatio;
    if (ct) add('C', `ct:${ct}`, `Current transformers ${ct}, class 1 / 5P (set of 3)`, 'set', 1, b.id);
    for (const r of prot?.relays ?? []) add('B', `relay:${r}`, { ELR: 'Earth leakage relay with core balance CT', EFR: 'Earth fault relay', UVR: 'Under-voltage relay', OVR: 'Over-voltage relay' }[r], 'no', 1, b.id);
    // A capacitor bank with steps on this board brings its own power factor relay.
    const bankRelay = p.feeders.some((f) => f.boardId === b.id && f.kvar && f.capSteps);
    if (prot?.apfc && !bankRelay) add('C', 'pfr', 'Power factor relay (APFC controller) with CT', 'no', 1, b.id);
    if (b.standby) {
      const co = changeoverBreakers(p, b);
      const ats = atsOf(p, b);
      if (co) {
        const brk = (k: typeof co.mains, who: string) => `${who} ${k.device} ${k.ratingA ?? ''} A 4P${k.drawOut ? ' draw-out' : ''}${k.icuKa ? ` ${k.icuKa} kA` : ''}`;
        add('B', `acb-il:${co.mains.ratingA ?? '-'}:${co.generator.ratingA ?? '-'}:${co.mains.icuKa ?? '-'}`,
          `Mains / generator changeover: ${brk(co.mains, 'mains')} + ${brk(co.generator, 'generator')}, with electro-mechanical interlock (one closed at a time)`, 'set', 1, b.id);
      } else if (ats) {
        add('B', `ats:${ats.ratingA ?? '-'}:${ats.transition}:${ats.category}`,
          `Automatic transfer switch ${ats.ratingA ?? ''} A 4P, switched neutral, ${ats.transition} transition, ${ats.category} (IEC 60947-6-1)`, 'no', 1, b.id);
      }
      if (generatorLead(p, b) === b) add('D', `gen:${b.standby.kva}`, `Standby diesel generator ${b.standby.kva} kVA, 400/230 V, with AMF panel, fuel tank and canopy`, 'no', 1, b.id);
    }
    if (p.feeders.some((f) => f.boardId === b.id)) {
      const has = panelItems(b);
      if (has.amps) add('C', 'ammeter-ss', 'Ammeter with selector switch and CTs, 96 × 96 mm', 'no', incomers, b.id);
      if (has.volts) add('C', 'voltmeter-ss', 'Voltmeter with selector switch and protection fuses, 96 × 96 mm', 'no', incomers, b.id);
      if (has.lamps) add('C', 'lamps-ryb', 'Indicating lamps R-Y-B, LED, with fuses', 'set', incomers, b.id);
    }
    if (b.earthing?.show ?? earthPitsByDefault(b)) {
      const el = b.earthing?.electrodeM ?? p.earthingPlan?.electrodeM ?? 3;
      // With an earthing schematic, its pits are counted below instead.
      if (!p.earthingPlan) add('I', `earth-pit:${el}`, `Earth pit: ${el} m copper-bonded earth electrode with inspection pit and cover, tested`, 'no', b.earthing?.pits ?? 2, b.id);
      const mm = earthConductorOf(p, b);
      add('I', `met:${mm}`, `Main earth terminal bar with test link; earth conductor 1C × ${mm} mm² Cu/PVC to the pits (length to site)`, 'set', 1, b.id);
    }
    if (b.sourceKva) {
      const kv = txKv(p, b); // an 11 kV transformer keeps its key, and so its BOQ item number
      add('D', `tx:${b.sourceKva}:${b.sourceImpedancePct ?? '-'}${kv === '11' ? '' : `:${kv}kV`}`, `Distribution transformer ${b.sourceKva} kVA, ${txRatio(p, b, '/')}, ${b.vectorGroup ?? 'Dyn11'}${b.sourceImpedancePct ? `, Z ${b.sourceImpedancePct} %` : ''}`, 'no', (units ??= txUnits(p)).get(b.id) ?? 1, b.id);
    }
    if (k === 'UPS' && b.upsKva) add('D', `ups:${b.upsKva}`, `UPS ${b.upsKva} kVA online double conversion, with batteries`, 'no', 1, b.id);
  }

  // Earth pits from the earthing schematic (RMU, transformer neutral / body, LV)
  if (p.earthingPlan) {
    const L = earthingLayout(p);
    for (const pit of L.pits) {
      if (pit.kind === 'lp') continue; // lightning protection pits: counted with the study's own BOQ lines, when chosen
      const it = L.items.find((i) => i.key === pit.itemKey)!;
      add('I', `earth-pit:${L.electrodeM}:${pit.kind}`, `Earth pit (${kindInfo(pit.kind).label}): ${L.electrodeM} m copper-bonded earth electrode with inspection pit and cover, tested`, 'no', 1, it.equipment);
    }
    const bodies = L.items.filter((i) => i.sharesPitsOf && i.pits === 0).length;
    if (bodies) add('I', `earth-body:${L.conductorMm2}`, `Earth conductor 1C × ${L.conductorMm2} mm² Cu/PVC G/Y, transformer tank / body earth bar to the RMU earth bar (length to site)`, 'no', bodies, 'Earthing schematic');
    // The equipment's own earth bars and a conductor from each bar to each of its pits (main boards: the "met" line has both).
    const metBoards = new Set(p.boards.filter((b) => !b.existing && (b.earthing?.show ?? earthPitsByDefault(b))).map((b) => b.id));
    for (const it of L.items) {
      if (it.kind === 'lp' || it.kind === 'lv') continue;
      if (it.kind !== 'sub') {
        if (it.pits > 0) add('I', 'earth-bar', 'Equipment earth bar with a test link to each pit (RMU, transformer, generator)', 'no', 1, it.equipment, { quantitySource: 'Earthing schematic' });
        else if (it.sharesPitsOf) add('I', 'earth-bar-body', 'Transformer tank / body earth bar', 'no', 1, it.equipment, { quantitySource: 'Earthing schematic' });
      } else if (metBoards.has(it.equipment)) continue;
      add('I', `earth-to-pit:${L.conductorMm2}`, `Earth conductor 1C × ${L.conductorMm2} mm² Cu/PVC G/Y, equipment earth bar to its earth pit (length to site)`, 'no', it.pits, it.equipment, { quantitySource: 'Earthing schematic' });
    }
    if (L.links.length) add('I', `earth-link:${L.conductorMm2}`, `Earth pit interconnection 1C × ${L.conductorMm2} mm² Cu (length to site)`, 'no', L.links.length, 'Earthing schematic');
  }

  // Building earth risers: floor earth bars, riser cable (vertical + allowance per bar), LV room cable and panel earth conductors.
  const riserBuildings = p.building?.buildings ?? [];
  if (riserBuildings.length) {
    const EL = earthingLayout(p);
    for (const bld of riserBuildings) {
      const RL = earthRiserLayout(p, bld.id, EL);
      if (RL.empty) continue;
      const q = earthRiserQuantities(p, RL);
      const where = RL.buildingName;
      if (q.bars > 0) add('I', 'earth-feb', 'Floor earth bar with two test links', 'no', q.bars, where, { quantitySource: 'Earth riser' });
      if (q.riserCableM > 0) {
        const mm2 = parseEarthCable(RL.tape).mm2;
        add('I', `earth-riser-cable:${mm2 ?? '-'}:${encodeURIComponent(RL.tape)}`, `Earth riser cable — ${RL.tape}`, 'm', q.riserCableM, where, {
          quantitySource: `Earth riser: ${fmtUpTo(q.verticalM, 2)} m vertical + ${q.riserBars} × ${fmtUpTo(q.allowanceM, 2)} m allowance = ${fmtUpTo(q.riserCableM, 2)} m (rounded up after aggregation)`
        });
      }
      if (q.lvRoomRuns > 0) {
        add('I', `earth-lv-cable:${encodeURIComponent(RL.lvRoomCable)}`, `Earth cable, LV room earth bar to riser — ${RL.lvRoomCable} (length to site)`, 'no', q.lvRoomRuns, where, { quantitySource: 'Earth riser' });
      }
      for (const pc of q.panelConductors) {
        add('I', `earth-panel-cpc${pc.fireRated ? '-fr' : ''}:${pc.mm2}`, `Panel earth conductor 1C × ${pc.mm2} mm² Cu${pc.fireRated ? ', fire-rated,' : '/PVC'} G/Y, panel earth bar to floor earth bar (length to site)`, 'no', pc.count, where, { quantitySource: 'Earth riser' });
      }
    }
  }

  // Connections of the generators and transformers, once their length is given (Transformer & generator sizing → Sources)
  for (const s of sourceItems(p)) {
    if (s.board.existing || !linkGiven(s)) continue;
    const len = s.given.lengthM! * s.units, basis = { quantitySource: 'Source connections' }, to = s.kind === 'gen' ? 'generator to boards' : 'transformer to main board';
    if (s.kind === 'gen' && s.breakerA) {
      const dev = s.breakerA >= 630 ? 'ACB' : 'MCCB';
      add('B', `gen-brk:${dev}:${s.breakerA}`, `Generator breaker ${dev} ${s.breakerA} A 4P, with enclosure${brandRef(dev, 4, s.breakerA)}`, 'no', 1, s.board.id, basis);
    }
    if (s.type === 'busway' && s.buswayA) {
      add('G', `src-busway:${s.kind}:${s.buswayA}`, `Busbar trunking ${s.buswayA} A Cu, ${to}`, 'm', len, s.board.id, basis);
      add('G', `src-busway-end:${s.buswayA}`, `Busbar trunking ${s.buswayA} A Cu, flanged end / flexible connection, source connections`, 'no', 2 * s.units, s.board.id, basis);
    } else if (s.cable) {
      const { csaMm2, runs } = s.cable, fr = s.type === 'fire-cable', n = 2 * runs * s.units;
      add('E', `src-cable:${s.kind}:${s.type}:${csaMm2}`, `4C × ${csaMm2} mm² Cu ${fr ? 'fire-rated cable' : 'XLPE/SWA/PVC'}, ${to}`, 'm', len * runs, s.board.id, basis);
      add('F', `gland:${glandSize(csaMm2, 4)}:CW`, `Cable gland size ${glandSize(csaMm2, 4)}, CW (armoured) with shroud`, 'no', n, s.board.id);
      add('F', `lug:${csaMm2}`, `Crimp lug ${csaMm2} mm² Cu`, 'no', n * 4, s.board.id);
    }
  }

  // RMUs feeding the transformers (one line per RMU with a new transformer; normally DEWA supply). Its ways, tee-off
  // device and insulation follow its record (Panels → Transformers); with no configuration entered, the SLD's: two
  // ring switches and a tee-off per main board on it. The standard unit keeps the key rmu:<kV>kV, and its item number.
  const rmus = new Map<string, { txs: string[]; tees: number; kv: string; named: boolean }>();
  const onMv = withStandbyUnits(p), tagOf = (b: Board) => txTag(p, b.id) ?? b.id; // a standby transformer goes by its own name
  for (const b of mainBoards(onMv).filter((x) => x.sourceKva || (x.rmu?.trim() && !x.supply))) {
    const name = b.rmu?.trim() || `RMU (${tagOf(b)})`;
    const key = `${b.substation?.trim() || ''}|${name}`;
    const r = rmus.get(key) ?? { txs: [], tees: 0, kv: gridKv(p, b), named: !!b.rmu?.trim() };
    rmus.set(key, { ...r, txs: b.sourceKva && !b.existing ? [...r.txs, tagOf(b)] : r.txs, tees: r.tees + 1 });
  }
  const addRmu = (kv: string, rec: Rmu | undefined, tees: number, who: string) => {
    const config = rec?.config?.trim();
    const ways = config ? rmuWays(config) : undefined;
    const ring = ways ? Math.max(1, ways.ring) : 2;
    const tOff = Math.max(ways?.tOff ?? 0, tees, 1);
    const breakers = ways?.breakers ?? 0, switches = ring - breakers;
    const code = 'R'.repeat(switches) + 'V'.repeat(breakers) + 'T'.repeat(tOff);
    const vcb = rec?.tOff === 'vcb';
    const ins = rec?.insulation && RMU_INSULATION[rec.insulation] ? rec.insulation : undefined;
    add('D', `rmu:${kv}kV${code === 'RRT' ? '' : `:${code}`}${vcb ? ':vcb' : ''}${ins ? `:${ins}` : ''}`,
      `${kv} kV ring main unit (RMU): ${[switches ? `${switches} × ring load-break switch` : '', breakers ? `${breakers} × line circuit breaker with protection` : ''].filter(Boolean).join(' + ')} + ${tOff} × T-off ${vcb ? 'circuit breaker with protection relay' : 'switch-fuse'}, ${ins ? RMU_INSULATION[ins] : 'SF6 / solid insulated'}, with earthing switches`,
      'no', 1, who, { supplyBy: 'others', installBy: 'others' });
  };
  for (const [key, { txs, tees, kv, named }] of rmus) {
    if (!txs.length) continue;
    const name = key.split('|')[1];
    addRmu(kv, named ? rmuRecord(p, name) : undefined, tees, named ? `${name} (${txs.join(', ')})` : name);
  }
  // An RMU record no main board names feeds nothing yet, but is still bought: priced like a used one, no transformer.
  for (const r of spareRmus(p)) addRmu(txKv(p, { rmu: r.name } as Board), r, 0, r.name);
  // Bus couplers between main boards (normally open, or closed for transformers in parallel)
  for (const t of p.ties ?? []) {
    const dev = t.ratingA > 630 ? 'ACB' : 'MCCB';
    const free = !t.closed && joinsTx(p, t) && !isLocked(p, t), poles = tiePoles(t);
    add('B', `tie:${dev}:${t.ratingA}${t.closed ? ':nc' : ''}${free ? ':free' : ''}${poles === 'TP' ? ':TP' : ''}`, `Bus coupler ${dev} ${t.ratingA} A ${poles}, ${t.closed ? 'normally closed, transformers in parallel' : `normally open${free ? '' : ', interlocked with the incomers'}`}${brandRef(dev, 3, t.ratingA)}`, 'no', 1, `${t.a} – ${t.b}`);
  }

  // Standby transformers, each with its normally open breakers on the panel
  for (const s of p.standbyTxs ?? []) {
    const asBoard = standbyAsBoard(s), kv = txKv(p, asBoard), dev = s.ratingA > 630 ? 'ACB' : 'MCCB';
    add('D', `tx:${s.sourceKva}:${s.sourceImpedancePct ?? '-'}${kv === '11' ? '' : `:${kv}kV`}`, `Distribution transformer ${s.sourceKva} kVA, ${txRatio(p, asBoard, '/')}, ${s.vectorGroup ?? 'Dyn11'}${s.sourceImpedancePct ? `, Z ${s.sourceImpedancePct} %` : ''}`, 'no', 1, s.id);
    add('B', `tie:${dev}:${s.ratingA}:standby`, `Standby transformer incomer ${dev} ${s.ratingA} A 4P, normally open, interlocked with the section incomers${brandRef(dev, 3, s.ratingA)}`, 'no', s.boards.length, `${s.id} – ${s.boards.join(', ')}`);
  }

  // Spare ways: their breakers (a space has no device); an existing board's spares are already there
  for (const b of p.boards) {
    if (b.existing) continue;
    for (const s of spareWaysOf(b)) {
      if (s.kind !== 'spare') continue;
      const bi = breakerItem(spareBreaker(b, s));
      add('B', bi.key, bi.description, 'no', 1, b.id);
    }
  }

  // Outgoing ways: breakers, earth leakage, meters, isolators, equipment (existing ways are already installed)
  const ownRcd = new Map(p.boards.flatMap((b) => rcbosOf(p, b).map((r) => [r.circuit.id, r] as const)));
  for (const f of p.feeders) {
    if (f.existing) continue;
    const poles = polesOf(f);
    // A busbar riser's floor breaker is in the tap-off unit (counted with the busbar trunking), not in the source board.
    const fed = f.feedsBoardId ? p.boards.find((b) => b.id === f.feedsBoardId) : undefined;
    const inTapOff = !!fed && busRiserOfBoard(p, fed)?.sourceBoardId === f.boardId;
    if (inTapOff) { /* no breaker line here */ } else if (isScheduleCircuit(f) && isRcbo(f)) {
      // An RCBO is the circuit's breaker and its earth leakage protection in one: no MCB, no RCCB share. An AFDD + RCBO adds
      // arc fault detection; an RCD add-on block keeps the MCB and clips the earth leakage protection to it.
      const ma = rcdOf(p, f);
      const rp = f.phase === 'RYB' ? 'TP+N' : 'SP+N';
      const A = f.breakerRatingA;
      const own = ownRcd.get(f.id);
      const t = !own || own.rcdType === 'A' ? '' : own.rcdType;
      const tk = t ? `:${t}` : '', td = t ? `, Type ${t}` : '';
      if (f.rcboKind === 'addon') {
        const bi = breakerItem(f);
        add('B', bi.key, bi.description, 'no', 1, f.boardId);
        add('B', `rcdaddon:${ma}:${rp}:${A}${tk}`, `RCD add-on block ${ma} mA, ${rp}${td}, for a ${A} A MCB${brandRef('RCD add-on', rp, A)}`, 'no', 1, f.boardId);
      } else if (f.rcboKind === 'afdd') add('B', `afdd:${ma}:${rp}:${A}${tk}`, `AFDD + RCBO ${A} A, ${ma} mA, ${rp}${td}, arc fault detection (IEC 62606)${brandRef('AFDD+RCBO', rp, A)}`, 'no', 1, f.boardId);
      else add('B', `rcbo:${ma}:${rp}:${A}${tk}`, `RCBO ${A} A, ${ma} mA, ${rp}${td}${brandRef('RCBO', rp, A)}`, 'no', 1, f.boardId);
    } else {
      const bi = breakerItem(f);
      add('B', bi.key, bi.description, 'no', 1, f.boardId);
    }
    if (f.rcdMa && !groupedRcdCircuits.has(f.id)) add('B', `rcd:${f.rcdMa}:${poles}:${f.breakerRatingA}`, `Earth leakage protection ${f.rcdMa} mA, ${poles}, ${f.breakerRatingA} A`, 'no', 1, f.boardId);
    if (f.kwhMeter) add('C', `kwh:${f.kwhMeter}`, f.kwhMeter === 'CT' ? 'kWh meter, CT operated, with CTs and test block' : `kWh meter, direct ${f.kwhMeter === '1-PH' ? '1-phase' : '3-phase'}`, 'no', 1, f.boardId);
    if (f.localIsolator) add('B', `iso:${f.breakerRatingA}:${poles}`, `Local isolator ${f.breakerRatingA} A ${poles}, weatherproof enclosure`, 'no', 1, f.boardId);
    // Motor starter, as the diagram draws it.
    const starter = f.feedsBoardId || f.kvar ? undefined : sldDevices(f).starterType;
    if (starter && f.loadKw > 0) {
      const kw = Math.round(f.loadKw * 10) / 10, one = poles.startsWith('SP');
      add('B', `starter:${starter}:${kw}${one ? ':1ph' : ''}`, `Motor starter, ${starterInfo(starter).label.toLowerCase()}, ${kw} kW ${one ? 'single-phase' : 'three-phase'}, with overload protection`, 'no', 1, f.boardId,
        { quantitySource: 'Motor circuits (starter of each circuit)' });
    }
    if (f.kvar) add('D', `cap:${f.kvar}:${f.capSteps ?? 1}:${f.detunedPct ?? 0}`, `${f.capSteps ? 'Capacitor bank' : 'Fixed capacitor'} ${f.kvar} kvar${f.capSteps && f.capSteps > 1 ? `, ${f.capSteps} steps` : ''}${f.detunedPct ? `, ${f.detunedPct} % detuned` : ''}${f.capSteps ? ', with APFC relay' : ''}`, 'no', 1, f.boardId);

    if (f.busduct) continue; // a busduct is not a cable: no cable, gland or lug lines
    // Cable and its earth conductor
    const runs = runsOf(f);
    const len = f.lengthM * runs;
    const t = cableTypeOf(p, f);
    if (isFinal(f)) {
      // Procurement metres of each conductor, not metres of a complete circuit.
      // Distinct keys prevent legacy circuit-route rates from silently transferring.
      const basis = { quantitySource: 'Conductor metres: circuit route length × parallel runs × conductor count; rounded up after aggregation' };
      add('E', `wire-conductor:${f.cableCsaMm2}`, `Single-core live / neutral wiring ${f.cableCsaMm2} mm² Cu/PVC (conductor metres; conduit measured separately)`, 'm', len * f.cores, f.boardId, basis);
      add('I', `cpc${t.fireRated ? '-fr' : ''}:${cpcOf(f)}`, `Circuit protective conductor 1C × ${cpcOf(f)} mm² Cu${t.fireRated ? ', fire-rated as the circuit' : '/PVC'}, green/yellow (conductor metres)`, 'm', len, f.boardId,
        { quantitySource: 'CPC conductor metres: circuit route length × parallel runs; rounded up after aggregation' });
      continue;
    }
    add('E', `cable:${t.value}:${f.cores}C:${f.cableCsaMm2}`, `${f.cores}C × ${f.cableCsaMm2} mm² Cu ${t.label.replace(/ \(.*\)$/, '')}`, 'm', len, f.boardId);
    const cpc = cpcOf(f);
    if (t.armoured) add('I', `ecc${t.fireRated ? '-fr' : ''}:${cpc}`, `Earth continuity conductor 1C × ${cpc} mm² Cu${t.fireRated ? `, fire-rated as the cable (${t.value})` : '/PVC'}, green/yellow`, 'm', len, f.boardId);
    // Two ends per run: glands and lugs
    const g = glandSize(f.cableCsaMm2, f.cores);
    add('F', `gland:${g}:${!t.armoured ? 'A2' : 'CW'}`, `Cable gland size ${g}, ${!t.armoured ? 'A2 (unarmoured)' : 'CW (armoured)'} with shroud`, 'no', 2 * runs, f.boardId);
    add('F', `lug:${f.cableCsaMm2}`, `Crimp lug ${f.cableCsaMm2} mm² Cu`, 'no', 2 * runs * f.cores, f.boardId);
    if (t.armoured) add('F', `lug:${cpc}`, `Crimp lug ${cpc} mm² Cu`, 'no', 2 * runs, f.boardId);
  }

  // EV chargers: the charger itself (its breaker, RCD and cable are the circuit's lines above).
  for (const f of p.feeders) {
    if (f.existing || f.feedsBoardId || loadTypeOf(f) !== 'ev' || !(f.loadKw > 0)) continue;
    const ph = f.phase && f.phase !== 'RYB' ? '1P' : '3P';
    const charger = (kw0: number, qty: number, quantitySource: string) => {
      const kw = Math.round(kw0 * 10) / 10;
      add('D', `ev-charger:${kw}:${ph}`, `EV charger ${kw} kW ${ph === '1P' ? 'single-phase' : 'three-phase'}, Mode 3, Type 2 socket, with 6 mA DC fault detection (IEC 61851-1)`,
        'no', qty, f.boardId, { quantitySource });
    };
    // Chargers listed as the circuit's load items (number × watts each); else the circuit is one charger.
    const items = normalizeLoadItems(f.loadItems).filter((it) => it.unitWatts >= 1000);
    if (items.length) for (const it of items) charger(it.unitWatts / 1000, it.quantity, 'EV chargers on the circuit (load items)');
    else charger(f.loadKw, 1, 'EV charger circuits (load type EV)');
  }

  // Solar PV system from the PV sizing; the AC breaker is the PV way on the SLD when one is drawn.
  if (p.pv) {
    let r: ReturnType<typeof sizePv> | undefined;
    try { r = sizePv(p.pv, p.voltageV); } catch { /* incomplete PV data */ }
    if (r && r.panels > 0) {
      const { panel, inverter } = p.pv;
      const where = p.pv.boardId ?? 'Solar PV';
      const basis = { quantitySource: 'Solar PV sizing' };
      const pvLine = (key: string, description: string, unit: BomItem['unit'], qty: number, src = basis) => add('D', key, `Solar PV — ${description}`, unit, qty, where, src);
      pvLine(`pv-module:${panel.pmaxW}:${encodeURIComponent(panel.name.trim() || '-')}`, `PV module ${panel.name}, ${panel.pmaxW} Wp`, 'no', r.panels);
      pvLine('pv-mount', 'mounting structure per module (rails, clamps and roof fixings to the roof type)', 'no', r.panels);
      pvLine(`pv-inverter:${inverter.acKw}:${inverter.phases}:${inverter.mppts}`,
        `grid-tie string inverter ${inverter.name}, ${inverter.acKw} kW ${inverter.phases === 3 ? 'three-phase' : 'single-phase'}, ${inverter.mppts} MPPT, ${inverter.maxDcV} V DC max.`, 'no', r.inverters);
      pvLine('pv-dc-cable', `DC solar cable H1Z2Z2-K 1C, positive and negative per string (${r.strings} strings of ${r.perString} modules; length to site)`, 'set', r.strings);
      pvLine('pv-connector', 'PV connector pair (male + female), matched to the module connectors', 'set', 2 * r.strings);
      pvLine(`pv-dc-isol:${inverter.maxDcV}`, `DC switch-disconnector ${inverter.maxDcV} V DC per MPPT input in use (IEC 60364-7-712)`, 'no', Math.min(r.strings, r.inverters * inverter.mppts));
      pvLine(`pv-dc-spd:${inverter.maxDcV}`, `DC surge protection device Type 2, ${inverter.maxDcV} V DC, per inverter`, 'no', r.inverters);
      const drawn = p.feeders.some((f) => !f.existing && loadTypeOf(f) === 'pv');
      if (!drawn && r.acBreakerA) {
        const poles = inverter.phases === 3 ? 'TP+N' : 'SP+N';
        pvLine(`pv-ac-isol:${r.acBreakerA}:${poles}`, `AC isolator ${r.acBreakerA} A ${poles} at the inverters (no PV way drawn on the SLD)`, 'no', 1);
      }
    }
  }

  // Luminaires and emergency fittings placed on the plans, by type (the luminaire schedule); the lighting point
  // itself (wiring, switch) stays a load schedule point.
  for (const t of luminaireSchedule(p)) {
    for (const [board, n] of Object.entries(t.byBoard)) add('J', t.key, `Luminaire type ${t.code}: ${t.description} — supply and fix, counted on the plans`, 'no', n, board,
      { quantitySource: 'Luminaires placed on the CAD plans (luminaire schedule)' });
  }

  // Switches, boxes and breaker boxes placed on the plans: no load, counted here by type.
  const accCount = new Map<string, number>();
  for (const d of p.cadAccessories ?? []) accCount.set(d.type, (accCount.get(d.type) ?? 0) + 1);
  for (const [t, n] of accCount) add('J', `acc:${t}`, `${PLAN_SYMBOLS[t]?.label ?? t} — supply and fix, counted on the plans`, 'no', n, '',
    { quantitySource: 'Accessories placed on the CAD plans' });

  // Point counts are opt-in: a design load does not establish who supplies the equipment.
  if (p.boq?.includeSchedulePoints) {
    const electricalPoints = new Set<PointType>(['ltg', 'shaver', 's13', 's15', 's13t', 'spur', 'isol']);
    for (const b of p.boards) for (const f of scheduleCircuits(p, b.id)) {
      if (f.existing) continue;
      // Mixed items are listed as themselves (e.g. L1 and L2 separately); their type's count is covered by them.
      const items = normalizeLoadItems(f.loadItems);
      for (const it of items) {
        const point = POINT_TYPES.find((x) => x.value === it.pointType)!;
        const spec = it.reference && it.reference !== it.name ? `${it.reference} ${it.name}` : it.name;
        add('J', `point:${it.pointType}:${encodeURIComponent(it.name)}`, `${spec} — load schedule point count`, 'no', it.quantity, b.id,
          { quantitySource: 'Load schedule circuit load items', supplyBy: electricalPoints.has(point.value) ? 'contractor' : 'client' });
      }
      const itemized = new Set(items.map((it) => it.pointType));
      for (const point of POINT_TYPES) {
        if (itemized.has(point.value)) continue;
        const count = f.points?.[point.value] ?? 0;
        const selected = b.pointItems?.[point.value]?.trim();
        const label = pointLabel(b, point.value, p);
        const spec = selected || (point.value === 'spare1' || point.value === 'spare2' ? label : point.title);
        const key = `point:${point.value}:${encodeURIComponent(spec)}`;
        add('J', key, `${spec} — load schedule point count${selected ? '' : '; product / scope to confirm'}`, 'no', count, b.id,
          { quantitySource: 'Load schedule point counts', supplyBy: electricalPoints.has(point.value) ? 'contractor' : 'client' });
      }
    }
  }

  // Busbar trunking risers
  for (const r of p.busRisers ?? []) {
    const s = sizeRiser(p, r);
    const mat = r.material === 'al' ? 'Al' : 'Cu';
    const rating = s.type?.ratingA;
    const tag = `${rating ?? '—'} A ${mat}`;
    // The breaker that feeds the riser, in its source board (unless a circuit of that board already stands for it).
    const src = p.boards.find((b) => b.id === r.sourceBoardId);
    if (src && !src.existing && s.feederBreakerA && s.demandKva > 0 && !p.feeders.some((f) => f.boardId === src.id && (f.id === r.id || f.feedsBoardId === r.id))) {
      const icu = STANDARD_ICU_KA.find((x) => x >= (s.faultKa ?? s.type?.icwKa ?? 0) - 1e-6) ?? STANDARD_ICU_KA[STANDARD_ICU_KA.length - 1];
      const bi = breakerItem({ device: riserIncomerBreakerType(p, r), breakerRatingA: s.feederBreakerA, breakerIcuKa: icu, cores: 4 } as Feeder);
      add('B', bi.key, bi.description, 'no', 1, src.id);
    }
    add('G', `busway:${r.material}:${rating ?? '-'}`, `Busbar trunking ${tag}, straight lengths`, 'm', s.lengthM, r.name);
    add('G', `busway-el:${r.material}:${rating ?? '-'}`, `Busbar trunking ${tag}, elbow`, 'no', r.elbows, r.name);
    add('G', `busway-feed:${r.material}:${rating ?? '-'}`, `Busbar trunking ${tag}, feed unit / flanged end`, 'no', 1, r.name);
    const bothWays = runsBothWays(s);
    add('G', `busway-end:${r.material}:${rating ?? '-'}`, `Busbar trunking ${tag}, end cap`, 'no', bothWays ? 2 : 1, r.name); // one at each end
    if (bothWays) add('G', `busway-tee:${r.material}:${rating ?? '-'}`, `Busbar trunking ${tag}, tee unit`, 'no', 1, r.name);
    add('G', `busway-tap:${r.material}`, `Tap-off unit with MCCB (rating to schedule), ${mat} busway`, 'no', s.tapOffs, r.name);
    add('G', 'busway-fix', 'Busbar trunking fixing / spring hangers per floor', 'no', riserFixingLevels(p, r), r.name);
  }

  // Cable trays
  if (p.trays?.routes.length) {
    const plan = trayPlanOf(p);
    const q = trayQuantities(plan.routes.map((r) => sizeRoute(p, plan, r)), plan.settings);
    const kind = plan.settings.trayType || (plan.settings.kind === 'ladder' ? 'Cable ladder' : 'Perforated cable tray');
    for (const t of q) {
      const w = t.routes.join(', ');
      add('H', `tray:${plan.settings.kind}:${t.size}`, `${kind} ${t.size} mm, HDG`, 'm', t.lengthM, w);
      add('H', `tray-bend:${t.size}`, `${kind} bend 90°, ${t.size} mm`, 'no', t.bends, w);
      add('H', `tray-tee:${t.size}`, `${kind} tee, ${t.size} mm`, 'no', t.tees, w);
      add('H', `tray-red:${t.size}`, `${kind} reducer, ${t.size} mm`, 'no', t.reducers, w);
      add('H', `tray-riser:${t.size}`, `${kind} riser (inside / outside), ${t.size} mm`, 'no', t.risers, w);
      add('H', `tray-sup:${t.widthMm}`, `Tray support / cantilever arm, ${t.widthMm} mm`, 'no', t.supports, w);
      add('H', `tray-cpl:${t.size}`, `Coupler set (splice plates, bolts), ${t.size} mm`, 'set', t.couplers, w);
      add('H', `tray-cover:${t.widthMm}`, `Tray cover ${t.widthMm} mm`, 'm', t.coverM, w);
    }
  }

  // Lightning protection quantities, when the engineer put the study in the BOQ (not by default). With the earthing items.
  if (p.lightning?.inBoq) for (const l of lightningBoqLines(p.lightning)) add('I', l.key, l.description, l.unit, l.qty, '', { quantitySource: 'Lightning protection study' });

  // ELV systems the engineer added to the project BOQ (none by default): section P, Optional ELV systems.
  for (const l of p.elvBoq?.lines ?? []) add('P', `elv:${l.key}`, l.description, l.unit, l.qty, '', { quantitySource: 'ELV design' });

  return [...m.values()]
    .filter((x) => x.qty > 0)
    .map((x) => ({ ...x, qty: x.unit === 'm' ? Math.ceil(x.qty) : x.qty }))
    .sort((a, b) => a.section.localeCompare(b.section) || a.description.localeCompare(b.description, undefined, { numeric: true }));
}
