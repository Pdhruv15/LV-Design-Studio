import { drawnIncomers, panelItems } from '../model/incomerItems';
import type { Feeder, LoadType, Project, StarterType } from '../types';
import { isMotor } from '../calc/motor';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { cableTypeDef, cableTypeOf, labelCode } from '../model/cableTypes';
import { DEFAULT_CABLE_TYPE, incomerDeviceOf } from '../types';
import { PANEL_SYMBOL_IDS, Sym, SYM_SCALE, SYMBOLS, SymStretch, type SymbolId } from './symbolLibrary';
import { elcbUnitOf, feederSwitchOf, rcdInSwitch, sldDevices, switchKindOf, type SwitchKind, type SwitchSymbol } from './sldDevices';
import { earthPitsByDefault } from './supplyPoint';
import { elsewhereOf, type DrawnProject } from './separateBoards';
import { groupBoardWays } from '../model/boardRiserWays';
import { boardSymbolOf, hiddenBoardIds, symbolBoardIds } from './panelBox';

/** IEC 60617 symbols for the single line diagram, drawn with the diagram's
 * own classes (.ln lines, .sym filled shapes) so they follow the theme and
 * print in black. Each symbol is placed by its connection points. */

export { elcbUnitOf, feederSwitchOf, rcdInSwitch, switchKindOf, type SwitchKind, type SwitchSymbol };

/** Switching device in a vertical slot from (x, y) to (x, y + 32 s), drawn
 * from the symbol library: circuit breaker (07-13-05), withdrawable ACB (with
 * the drawout marks), non-automatic breaker (isolating bar above the ×),
 * switch-disconnector (07-13-06 bar on the fixed contact). The slot height
 * follows the scale: 16 units at device scale, 24 at switch scale. */
export function SwitchSym({ x, y, kind, s = SYM_SCALE.device }: { x: number; y: number; kind: SwitchKind; s?: number }) {
  return <Sym id={kind === 'breaker' ? 'cb' : kind} x={x} y={y + 16 * s} s={s} />;
}

/** A feeder's switching device in the slot from (x, y) to (x, y + 32 s): 16 units at device scale, 24 at switch scale. */
export function FeederSwitchSym({ x, y, f, s = SYM_SCALE.device }: { x: number; y: number; f: Feeder; s?: number }) {
  return <Sym id={feederSwitchOf(f)} x={x} y={y + 16 * s} s={s} />;
}

const STARTER_SYM: Record<StarterType, SymbolId> = { DOL: 'dol', SD: 'sd', SS: 'ss', VFD: 'vfd' };

/** Library symbol for a motor starter. */
export const starterSymbolOf = (s: StarterType): SymbolId => STARTER_SYM[s];
/** Scale of a symbol beside a way or in the legend: a starter's code box draws at its own, larger scale. */
export const besideScaleOf = (id: SymbolId, scale: number) => (id === 'dol' || id === 'sd' ? SYM_SCALE.starter : scale);

const EQUIP_SYM: Partial<Record<LoadType, SymbolId>> = { lighting: 'lighting', sockets: 'socket', capacitor: 'capacitor', pv: 'pv', hvac: 'eq-ac', ev: 'eq-ev', it: 'eq-it' };

/** Library symbol for a load. */
export const loadSymbolOf = (type: LoadType, motor?: boolean, fireFighting?: boolean): SymbolId =>
  motor || type === 'motor' || type === 'fire-pump' ? (fireFighting ? 'motor-fp' : 'motor') : EQUIP_SYM[type] ?? 'eq-l';

/** Load symbol centred on (x, y), 28 units tall. */
export function LoadSym({ x, y, type, motor, fireFighting, s = SYM_SCALE.load }: { x: number; y: number; type: LoadType; motor?: boolean; fireFighting?: boolean; s?: number }) {
  return <Sym id={loadSymbolOf(type, motor, fireFighting)} x={x} y={y} s={s} />;
}

// ---- Legend ----------------------------------------------------------------

export interface LegendEntry { key: string; label: string; draw: (x: number, y: number) => JSX.Element; }

/** The symbols the drawing uses, for its legend. */
export function legendEntries(whole: Project): LegendEntry[] {
  const project = drawnIncomers(whole); // incomer details switched off are not in the legend either
  const hidden = hiddenBoardIds(project);
  const riser = (project as DrawnProject).riserUp;
  // On its own sheet a busbar riser going up has one panel drawn in full: the others are symbols, with nothing of theirs shown.
  const rows = (project as DrawnProject).busRows, rowsLink = !!rows || !!(project as DrawnProject).rowsToo;
  const only = riser && (project as DrawnProject).pitsToo === undefined ? riser : rows;
  const drawn = project.feeders.filter((f) => !isScheduleCircuit(f) && !hidden.has(f.boardId) && (!only || f.boardId === only));
  const shown = project.boards.filter((b) => !hidden.has(b.id) && (!only || b.id === only));
  const symbolIds = symbolBoardIds(project);
  // A way to a board drawn elsewhere (another sheet, or below on this one) ends in that board's symbol, not a load's.
  const away = elsewhereOf(project) ?? {};
  const loads = drawn.filter((f) => !f.feedsBoardId && !away[f.id]);
  const types = new Set<string>(loads.map((f) => (isMotor(f) ? 'motor' : f.loadType ?? (f.generation ? 'pv' : 'general'))));
  const has = (k: SwitchKind) => drawn.some((f) => switchKindOf(f) === k);
  const out: LegendEntry[] = [];
  const add = (key: string, label: string, draw: LegendEntry['draw']) => out.push({ key, label, draw });
  if (shown.some((b) => b.sourceKva)) add('tx', 'Transformer', (x, y) => <Sym id="tx" x={x} y={y} s={SYM_SCALE.legend} />);
  if (!only && shown.some((b) => !b.upstreamId && !!b.rmu?.trim())) add('rmu', SYMBOLS.rmu.label, (x, y) => <Sym id="rmu" x={x} y={y} s={SYM_SCALE.legend} />);
  if (shown.some((b) => b.standby && !b.standby.sharedWith)) add('gen', 'Standby generator', (x, y) => <Sym id="gen" x={x} y={y} s={SYM_SCALE.legend} />);
  if (shown.some((b) => b.standby && b.standby.changeover !== 'ACB')) add('ats', 'Automatic transfer switch (ATS), 4P switched neutral', (x, y) => <Sym id="ats" x={x - 5} y={y} s={SYM_SCALE.legend} />);
  if (riser) {
    const own = (key: SymbolId, s: number = SYM_SCALE.legend) => add(key, SYMBOLS[key].label, (x, y) => <Sym id={key} x={x} y={y} s={s} />);
    own('busduct', 0.7);
    add('tapoff', SYMBOLS.tapoff.label, (x, y) => (
      <g><Sym id="tapoff" x={x + 3} y={y + 2} s={0.9} /><g transform={`rotate(90 ${x + 3} ${y + 2})`}><Sym id="cb" x={x + 3} y={y + 2} s={0.33} flip /></g></g>
    ));
    add('firebarrier', SYMBOLS.firebarrier.label, (x, y) => (
      <g><Sym id="busduct" x={x} y={y} s={0.7} /><Sym id="firebarrier" x={x} y={y} s={0.8} />{[-14, 5].map((d) => <g key={d}><line x1={x + d} y1={y - 2} x2={x + d + 9} y2={y - 2} className="ln" /><line x1={x + d} y1={y + 2} x2={x + d + 9} y2={y + 2} className="ln" /></g>)}</g>
    ));
    add('riserlink', 'Riser goes on in the next column: the same busway, no added length', (x, y) => (
      <g><line x1={x - 13} y1={y} x2={x + 13} y2={y} className="ln" style={{ strokeDasharray: '6 4' }} /><path d={`M${x + 5} ${y}l-8 -3.2v6.4z`} className="sym-fill" /></g>
    ));
  }
  // A riser drawn level on the joined SLD, with its tap-offs under it.
  if (!riser && !only && shown.some((b) => project.busRisers?.some((r) => r.sourceBoardId === b.id) && groupBoardWays(project, b.id).risers.length)) {
    add('busduct', SYMBOLS.busduct.label, (x, y) => <SymStretch id="busduct" x={x - 12} y1={y} y2={y + 24} level />);
    add('tapoff', SYMBOLS.tapoff.label, (x, y) => (
      <g transform={`rotate(90 ${x} ${y})`}><Sym id="tapoff" x={x} y={y} s={0.75} flip /><g transform={`rotate(-90 ${x} ${y})`}><Sym id="cb" x={x} y={y} s={0.33} /></g></g>
    ));
  }
  if (rowsLink) add('buslink', 'Busbar goes on in the next row: one busbar', (x, y) => (
    <g><line x1={x - 13} y1={y} x2={x + 13} y2={y} className="ln" style={{ strokeDasharray: '6 4' }} /><path d={`M${x + 5} ${y}l-8 -3.2v6.4z`} className="sym-fill" /></g>
  ));
  add('bus', 'Busbar', (x, y) => <line x1={x - 12} y1={y} x2={x + 12} y2={y} className="bus" />);
  const ends = project.boards.filter((b) => symbolIds.has(b.id));
  // Boards tapped off a busbar riser are drawn as their symbol, whatever they feed.
  const tapped = new Set([...new Set((project.busRisers ?? []).flatMap((r) => r.sourceBoardId ?? []))].flatMap((id) => groupBoardWays(project, id).risers.flatMap((g) => g.tapOffs.map((t) => t.feeder.feedsBoardId))));
  const onRisers = project.boards.filter((b) => tapped.has(b.id));
  const kinds = new Set([...ends.map((b) => boardSymbolOf(project, b)), ...drawn.flatMap((f) => away[f.id] ?? []), ...onRisers.map((b) => boardSymbolOf(project, b))]);
  for (const id of PANEL_SYMBOL_IDS) if (kinds.has(id)) add(id, SYMBOLS[id].label, (x, y) => <Sym id={id} x={x} y={y} s={SYM_SCALE.legend} />);
  if (ends.some((b) => b.existing)) add('existing-board', 'Existing board: dashed outline', (x, y) => <Sym id="p-db" x={x} y={y} s={SYM_SCALE.legend} existing />);
  if (shown.some((b) => b.existing) || project.feeders.some((f) => f.existing)) add('existing', 'EXISTING: already installed, not in the BOQ', (x, y) => (
    <line x1={x - 12} y1={y} x2={x + 12} y2={y} className="ln" style={{ strokeDasharray: '5 3' }} />
  ));
  if (drawn.length) add('cable', `Cable ${cableTypeDef(DEFAULT_CABLE_TYPE).label.replace(/ \(.*\)$/, '')} unless marked`, (x, y) => <line x1={x} y1={y - 10} x2={x} y2={y + 10} className="ln" />);
  if (drawn.some((f) => cableTypeOf(project, f).fireRated)) add('fr', 'Fire-rated cable (FR, MICC)', (x, y) => <line x1={x} y1={y - 10} x2={x} y2={y + 10} className="ln fr" />);
  const others = [...new Set(drawn.map((f) => labelCode(project, f)).filter((c) => c && c !== 'FR' && c !== 'MICC'))];
  if (others.length) add('ctype', `Marked cables: ${others.join(', ')}`, (x, y) => <text x={x} y={y + 3} textAnchor="middle" className="iec-t s">code</text>);
  if (has('breaker')) add('cb', 'Circuit breaker (MCB / MCCB)', (x, y) => <Sym id="cb" x={x} y={y} s={SYM_SCALE.legend} />);
  if (has('acb') || shown.some((b) => incomerDeviceOf(b) === 'ACB' || b.standby?.changeover === 'ACB')) add('acb', 'Air circuit breaker, withdrawable', (x, y) => <Sym id="acb" x={x} y={y} s={SYM_SCALE.legend} />);
  if (shown.some((b) => !b.standby && incomerDeviceOf(b) === 'MCCB-NA')) add('nonauto', 'Non-automatic breaker (incomer isolation)', (x, y) => <Sym id="nonauto" x={x} y={y} s={SYM_SCALE.legend} />);
  if (has('isolator')) add('isol', 'Switch-disconnector', (x, y) => <Sym id="isolator" x={x} y={y} s={SYM_SCALE.legend} />);
  const switches = new Set(drawn.map(feederSwitchOf));
  if (switches.has('rcbo')) add('rcbo', 'RCBO: breaker with earth leakage protection', (x, y) => <Sym id="rcbo" x={x} y={y} s={SYM_SCALE.legend} />);
  if (drawn.some((f) => elcbUnitOf(f))) add('elcb', 'Earth leakage: core-balance CT wired to the ELCB (or RCCB, ELR), sensitivity above', (x, y) => (
    <g>
      <line x1={x} y1={y - 12} x2={x} y2={y + 12} className="ln" />
      <Sym id="cbct" x={x - 6} y={y} s={SYM_SCALE.legend} />
      <rect x={x + 2} y={y - 5.5} width="20" height="11" className="sym" />
      <text x={x + 12} y={y + 2.5} textAnchor="middle" className="iec-t s" style={{ fontSize: 6.5, fontWeight: 700 }}>ELCB</text>
    </g>
  ));
  if (loads.some((f) => sldDevices(f).extras.includes('UVR'))) add('uvr', 'Undervoltage relay (UVR)', (x, y) => <Sym id="uvr" x={x} y={y} s={SYM_SCALE.legend} />);
  const prot = shown.map((b) => b.protection);
  if (drawn.some((f) => f.kwhMeter === 'CT') || shown.some((b) => { const i = panelItems(b); return (i.meter && (b.protection?.ctRatio || b.supply?.ctRatio)) || ((riser || rows) && (b.pmu || i.amps)); })) add('ct', 'Current transformer', (x, y) => <Sym id="ct" x={x} y={y} s={SYM_SCALE.legend} />);
  const relays = [...new Set(prot.flatMap((p) => p?.relays ?? []))];
  if (relays.length) add('relay', `Protection relays: ${relays.join(', ')}`, (x, y) => (
    <g className="iec"><circle cx={x - 8} cy={y} r="4.5" className="sym-ln" /><line x1={x - 3.5} y1={y} x2={x + 6} y2={y} className="ln" style={{ strokeDasharray: '2 1.5' }} /><text x={x + 8} y={y + 3} className="iec-t s">{relays[0]}</text></g>
  ));
  const changeover = shown.filter((b) => b.standby?.changeover === 'ACB');
  if (changeover.length) {
    if (!only) add('emi', 'Electro-mechanical interlock (mains / generator)', (x, y) => (
      <g className="iec"><path d={`M${x - 14} ${y + 5} L${x - 8} ${y - 3} H${x + 8} L${x + 14} ${y + 5}`} className="ln" /><path d={`M${x - 4} ${y - 3} l4 4 l4 -4 z`} className="sym-open" /></g>
    ));
  }
  if (shown.some((b) => panelItems(b).trips)) {
    add('trip', 'Breaker trip functions: OC overcurrent, SC short circuit, EF earth fault', (x, y) => (
      <g className="iec"><rect x={x - 10} y={y - 6} width="20" height="12" className="sym" /><text x={x} y={y + 3} textAnchor="middle" className="iec-t s">OC</text></g>
    ));
  }
  if (shown.some((b) => b.pmu)) add('pmu', 'Power meter (PMU) with link to BMS', (x, y) => <Sym id="pmu" x={x} y={y} s={SYM_SCALE.legend} />);
  if (prot.some((p) => p?.apfc)) add('pfr', 'Power factor relay (PFR), CT from the incomer', (x, y) => <Sym id="pfrelay" x={x} y={y} s={SYM_SCALE.legend} />);
  if (shown.some((b) => panelItems(b).amps || panelItems(b).volts)) {
    add('am', 'Ammeter (A) / voltmeter (V), selector switch (S/S)', (x, y) => <g><Sym id="ammeter" x={x - 10} y={y} s={SYM_SCALE.legend} /><Sym id="voltmeter" x={x + 10} y={y} s={SYM_SCALE.legend} /></g>);
  }
  if (shown.some((b) => panelItems(b).lamps)) {
    add('lamps', 'Phase indicating lamps R, Y, B', (x, y) => <Sym id="lamp" x={x - 6} y={y} s={SYM_SCALE.legend} />);
  }
  if ((!only && (!riser || (project as DrawnProject).pitsToo)) && shown.some((b) => b.earthing?.show ?? earthPitsByDefault(b))) add('pit', 'Earth pit with inspection cover', (x, y) => (
    <g className="iec"><rect x={x - 7} y={y - 11} width="14" height="9" className="sym" /><line x1={x} y1={y - 6} x2={x} y2={y + 6} className="ln" /><path d={`M${x - 7} ${y + 6} h14 M${x - 4.5} ${y + 9} h9 M${x - 2} ${y + 12} h4`} className="ln" /></g>
  ));
  if (drawn.some((f) => f.kwhMeter)) add('kwh', 'kWh meter', (x, y) => <Sym id="kwh" x={x} y={y} s={SYM_SCALE.legend} />);
  if (drawn.some((f) => f.localIsolator)) add('iso', 'Local isolator at the equipment', (x, y) => <Sym id="isolator" x={x} y={y} s={SYM_SCALE.legend} />);
  if (shown.some((b) => b.spd)) add('spd', 'Surge protection device (SPD)', (x, y) => <Sym id="spd" x={x} y={y - 4} s={SYM_SCALE.legend} />);
  const starters = new Set(loads.map((f) => sldDevices(f).starterType).filter((t): t is StarterType => !!t));
  for (const t of ['DOL', 'SD', 'SS', 'VFD'] as const) if (starters.has(t)) add(starterSymbolOf(t), SYMBOLS[starterSymbolOf(t)].label, (x, y) => <Sym id={starterSymbolOf(t)} x={x} y={y} s={besideScaleOf(starterSymbolOf(t), SYM_SCALE.legend)} />);
  if (types.has('motor') || types.has('fire-pump')) add('m', 'Motor (FP = fire pump)', (x, y) => <LoadSym x={x} y={y} type="motor" s={SYM_SCALE.legend} />);
  if (types.has('lighting')) add('lamp', 'Lighting', (x, y) => <LoadSym x={x} y={y} type="lighting" s={SYM_SCALE.legend} />);
  if (types.has('sockets')) add('so', 'Socket outlets', (x, y) => <LoadSym x={x} y={y} type="sockets" s={SYM_SCALE.legend} />);
  if (types.has('capacitor')) add('cap', 'Capacitor bank', (x, y) => <LoadSym x={x} y={y} type="capacitor" s={SYM_SCALE.legend} />);
  if (types.has('pv')) add('pv', 'Solar PV / generation', (x, y) => <LoadSym x={x} y={y} type="pv" s={SYM_SCALE.legend} />);
  const EQUIP: [LoadType, string][] = [['hvac', 'HVAC equipment (AC)'], ['ev', 'EV charger (EV)'], ['it', 'IT / data (IT)'], ['general', 'Other load (L)']];
  for (const [t, label] of EQUIP) if (types.has(t)) add(`eq-${t}`, label, (x, y) => <LoadSym x={x} y={y} type={t} s={SYM_SCALE.legend} />);
  return out;
}

export const LEGEND_W = 250;
export const LEGEND_ROW = 30;
/** Symbol column centre and label start inside the legend box. */
export const LEGEND_SYM_X = 34;
export const LEGEND_TEXT_X = 64;
/** Legend box width: fits the longest label (≈ 6 px per character). */
export const legendWidth = (entries: LegendEntry[]) => Math.max(LEGEND_W, Math.ceil(LEGEND_TEXT_X + 14 + Math.max(0, ...entries.map((e) => e.label.length)) * 6.1));
