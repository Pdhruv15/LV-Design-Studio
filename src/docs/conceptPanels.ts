import type { DmSubstationRoom, Project } from '../types';
import { assess, type LoadAssessment } from '../calc/loadAssessment';
import { loadTypeOfName } from '../calc/loadAssessmentMdb';
import { dmType } from '../calc/dmSubstation';
import { roomChecks, SIZE_FROM, substationRooms, type SizedRoom, type SizeFrom } from '../calc/roomSizes';
import { lvStage, type LvItem, type LvStage } from '../calc/laPanels';
import { rowFigures, type LaGroup, type LaUnitType } from '../calc/loadGroups';
import { diversityUse, factorText, sheetDiversity } from '../calc/laDiversity';
import { chooseGenerator, type GeneratorChoice } from '../calc/sizing';
import { esc } from './report';

/** The concept design report of a project on group sheets, by substation, transformer and main panel (landscape).
 * MD: the sum of the units and services, each after its own factors. Aggregate MD: MD × the diversity factor between
 * them. Design demand: aggregate MD + future load. Load that runs on the generator only is in neither TCL nor MD. */

/** kW connected, kW and kVA of maximum demand, kW and kVA on the generator. */
export interface PanelLoad { tcl: number; mdKw: number; md: number; essKw: number; ess: number }
export interface PanelRow extends PanelLoad { panel: string; load: string; qty?: number }
export interface MainRow extends PanelLoad { id: string; ss: string; tx: string; rows: PanelRow[] }
export interface EssentialItem { label: string; kw: number; demandFactor: number; pct: number; essKw: number; pf: number; ess: number; life: boolean }
export interface EssentialBoard { id: string; ss: string; main: string; items: EssentialItem[]; essKw: number; ess: number; generator: GeneratorChoice; motor?: { label: string; kw: number } }
export interface SubstationRow { ref: string; name: string; mains: MainRow[]; duty: number; units: number; openKva: number; standby?: string; type: string; rooms: SizedRoom[]; sizeFrom: SizeFrom; checks: string[]; totalM2?: number; error?: string }
export interface ConceptPanels {
  groups: LaGroup[];
  units: { load: string; qty?: number; tcl: number; mdKw: number; md: number; ess: number }[];
  total: PanelLoad;
  subs: SubstationRow[];
  boards: EssentialBoard[];
  txKva?: number;
  diversity: number; /** Both diversity factors with the engineer's reason, when diversity is used twice and kept so. */ diversityKept?: string; sparePct: number; loadingPct: number; genLoadingPct: number; voltage: number; frequency: number;
  /** The authority whose guide gives the room sizes, when the project is set to it. */
  roomGuide?: string;
  notes: string[];
}

const zero = (): PanelLoad => ({ tcl: 0, mdKw: 0, md: 0, essKw: 0, ess: 0 });
const plus = (t: PanelLoad, x: PanelLoad) => { t.tcl += x.tcl; t.mdKw += x.mdKw; t.md += x.md; t.essKw += x.essKw; t.ess += x.ess; return t; };
export const sumLoads = (xs: PanelLoad[]): PanelLoad => xs.reduce(plus, zero());
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** What an item puts on its normal or its essential panel. */
function itemLoad(i: LvItem, essential: boolean, share: number): PanelLoad {
  const kw = (i.kw * (i.life ? (essential ? 1 : 0) : essential ? i.essentialShare : 1 - i.essentialShare)) * share;
  const mdKw = kw * i.demandFactor, md = mdKw / i.pf;
  return { tcl: i.life ? 0 : kw, mdKw: i.life ? 0 : mdKw, md: i.life ? 0 : md, essKw: essential ? mdKw : 0, ess: essential ? md : 0 };
}
const typeName = (g: LaGroup, t: LaUnitType) => (g.types.length > 1 ? `${g.name}, ${t.label}` : g.name);

/** The rows and the total of one sheet of Appendix A, for one unit. */
export function sheetLoad(g: LaGroup, t: LaUnitType): PanelLoad {
  return sumLoads(t.rows.map((r) => { const f = rowFigures(r, g), life = f.df === 0; return { tcl: life ? 0 : f.kw, mdKw: life ? 0 : f.demandKw, md: life ? 0 : f.diversifiedKva, essKw: f.essentialKw, ess: f.essentialKva }; }));
}

function mainRows(x: LvStage, groups: LaGroup[]): MainRow[] {
  const groupOf = (line: string) => { const key = line.slice(0, line.lastIndexOf('@')); return groups.find((g) => key === g.id || key.startsWith(`${g.id}:`))!; };
  return x.mains.map((m) => {
    const rows = m.panels.flatMap((p) => {
      const by = new Map<string, PanelRow>();
      for (const l of x.lines) for (const part of l.parts) for (const essential of [false, true]) {
        if ((essential ? part.essential : part.normal) !== p.id) continue;
        const g = groupOf(l.id), seen = new Set<string>();
        for (const i of l.items) {
          const t = g.types.find((y) => i.id.startsWith(`${y.id}.`))!, key = `${g.id}|${t.id}`, load = itemLoad(i, essential, part.shares[i.type]);
          if (!(load.tcl + load.ess > 0)) continue;
          const row = by.get(key) ?? { panel: p.id, load: `${typeName(g, t)}${essential && part.normal ? ', essential' : ''}`, qty: g.kind === 'units' ? 0 : undefined, ...zero() };
          by.set(key, row);
          plus(row, load);
          if (row.qty !== undefined && !seen.has(key)) row.qty += i.units * part.shares[i.type];
          seen.add(key);
        }
      }
      return [...by.values()];
    });
    return { id: m.id, ss: x.subs[m.ss].ref, tx: m.tx, rows, ...sumLoads(rows) };
  });
}

function essentialBoards(x: LvStage, groups: LaGroup[], loadingPct: number): EssentialBoard[] {
  return x.panels.filter((p) => p.kind === 'essential').flatMap((p) => {
    const by = new Map<string, EssentialItem>(), lines = x.lines.filter((l) => l.parts.some((q) => q.essential === p.id));
    const names = new Set(lines.map((l) => groups.find((g) => l.id.startsWith(`${g.id}@`) || l.id.startsWith(`${g.id}:`))?.name));
    let motor: EssentialBoard['motor'];
    for (const l of lines) {
      const g = groups.find((y) => l.id.startsWith(`${y.id}@`) || l.id.startsWith(`${y.id}:`))!, mine = l.parts.filter((q) => q.essential === p.id);
      for (const i of l.items) {
        const e = itemLoad(i, true, 1), on = mine.reduce((s, q) => s + q.shares[i.type], 0);
        if (!(e.ess * on > 0)) continue;
        const key = `${g.id}|${i.id}`, have = by.get(key), label = names.size > 1 ? `${g.name}: ${i.label}` : i.label;
        const row = have ?? { label, kw: 0, demandFactor: i.demandFactor, pct: i.essentialShare * 100, essKw: 0, pf: i.pf, ess: 0, life: i.life };
        row.kw += i.kw * on; row.essKw += e.essKw * on; row.ess += e.ess * on;
        by.set(key, row);
        const type = loadTypeOfName(i.label), whole = i.units || 1; // the item of one unit, not its share here
        if ((type === 'motor' || type === 'fire-pump') && i.kw / whole > (motor?.kw ?? 0) + 1e-6) motor = { label: i.label, kw: Math.round((i.kw / whole) * 100) / 100 };
      }
    }
    const items = [...by.values()], essKw = items.reduce((s, i) => s + i.essKw, 0), ess = items.reduce((s, i) => s + i.ess, 0);
    if (!(ess > 0)) return [];
    return [{ id: p.id, ss: x.subs[p.ss].ref, main: p.main, items, essKw, ess, motor, generator: chooseGenerator(essKw, ess, loadingPct / 100) }];
  });
}

/** Undefined for an assessment that is not on group sheets. */
export function conceptPanels(p: Pick<Project, 'loadAssessment' | 'substations' | 'designReference' | 'frequencyHz' | 'roomStandards'>): ConceptPanels | undefined {
  const a: LoadAssessment | undefined = p.loadAssessment, groups = a?.groups;
  if (!a || !groups?.length) return undefined;
  const x = lvStage(a, assess(a)), sup = a.supply, saved: DmSubstationRoom[] = p.substations ?? [], genLoadingPct = 100 / (sup.genMargin || 1);
  const units = groups.flatMap((g) => g.types.map((t) => {
    const q = Math.max(0, t.qty || 0), s = sheetLoad(g, t);
    return { load: typeName(g, t), qty: g.kind === 'units' ? q : undefined, tcl: s.tcl * q, mdKw: s.mdKw * q, md: s.md * q, essKw: s.essKw * q, ess: s.ess * q };
  }));
  const mains = x ? mainRows(x, groups) : [], boards = x ? essentialBoards(x, groups, genLoadingPct) : [], notes: string[] = [];
  const subs = (x?.subs ?? []).map((s, i): SubstationRow => {
    const own = saved.find((y) => [s.ref, s.name].filter(Boolean).includes(y.name)) ?? (saved.length === x!.subs.length ? saved[i] : undefined);
    const type = own?.type ?? 'conventional', r = substationRooms(p, { type, transformers: s.units, sizes: own?.sizes });
    return { ref: s.ref, name: s.name, mains: mains.filter((m) => m.ss === s.ref), duty: s.duty, units: s.units, openKva: s.openKva, standby: s.standby?.id, type: dmType(type).label, rooms: r.rooms, sizeFrom: r.from, checks: roomChecks(s.ref, r), totalM2: r.error ? undefined : r.totalAreaM2, error: r.error };
  });
  if (!x) notes.push('Substations, transformers and panels: choose the transformers and substations in the load assessment');
  else {
    if (!x.ss.allOk) notes.push('Division of the loads between the substations: it does not add up to 100 %');
    const open = subs.reduce((s, y) => s + y.openKva, 0);
    if (open >= 0.05) notes.push(`${num(open, 1)} kVA of load is not on a panel yet`);
    if (mains.some((m) => m.rows.some((r) => r.qty !== undefined && Math.abs(r.qty - Math.round(r.qty)) >= 0.005))) notes.push('Whole number of units on each panel: the units are divided by percentage, so some quantities have a decimal');
    const same = saved.length === subs.length && subs.every((s) => saved.some((y) => y.transformers === s.units && (y.name === s.ref || y.name === s.name)));
    if (saved.length && !same) notes.push('The substations saved on the Substation area page differ from the load assessment. This report uses the load assessment');
    if (!saved.length) notes.push('Type of each substation');
    notes.push(...subs.flatMap((s) => s.checks));
  }
  const twice = diversityUse(a);
  if (twice && twice.kept === undefined) notes.push('Diversity is used on items of the load sheets and again at the main panel');
  if (groups.some((g) => g.kind === 'services')) notes.push('Equipment ratings of pumps and other services, with the mechanical design');
  if (boards.length) notes.push(`Generator rooms${boards.some((b) => b.motor) ? ' and the starting of the largest motors' : ''}`);
  notes.push('Location of each substation and its access from the road');
  return {
    groups, units, total: sumLoads(units), subs, boards, txKva: x?.txKva, diversity: sup.coincidence || 1, diversityKept: twice?.kept === undefined ? undefined : `${twice.groups.map((g) => `${factorText(g.factors)} within ${g.name}`).join(', ')}, and ${num(twice.project, 2)} between groups at the main panel: ${twice.kept}`, sparePct: sup.sparePct || 0,
    loadingPct: sup.maxLoadingPct || 100, genLoadingPct, voltage: sup.voltage || 400, frequency: p.frequencyHz || 50,
    roomGuide: /dubai/i.test(p.designReference?.name ?? '') ? 'Dubai Municipality' : undefined, notes
  };
}

/** An item with a diversity factor of its own (0 is load on the generator only). */
const itemDiversity = (g: LaGroup) => sheetDiversity(g).length > 0;

// ---- Print ----

const num = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const some = (v: number, d = 0) => (v > 0 ? num(v, d) : '–');
/** A share of a group can be a part of a unit: then one decimal. */
const count = (v: number | undefined) => (v === undefined ? '–' : num(v, Math.abs(v - Math.round(v)) < 0.005 ? 0 : 1));
const td = (...v: string[]) => v.map((x) => `<td class="n">${x}</td>`).join('');
const th = (names: string[], text = 1) => `<thead><tr>${names.map((h, i) => `<th${i >= text ? ' class="n"' : ''}>${h}</th>`).join('')}</tr></thead>`;
const kv = (rows: [string, string][]) => `<table class="kv"><tbody>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>`;
const cols = (w: number[]) => { const all = w.reduce((s, x) => s + x, 0); return `<colgroup>${w.map((x) => `<col style="width:${((x / all) * 100).toFixed(1)}%">`).join('')}</colgroup>`; };
const pfOf = (kw: number, kva: number) => (kva > 0 ? num(kw / kva, 2) : '–');
const box = (title: string, rows: [string, number, string, boolean?][]) =>
  `<table class="box"><thead><tr><th>${title}</th><th class="n">Value</th><th>Unit</th></tr></thead><tbody>${rows.map(([a, v, u, b]) => `<tr${b ? ' class="total"' : ''}><td>${a}</td><td class="n">${num(v, 1)}</td><td>${u}</td></tr>`).join('')}</tbody></table>`;
const TCL = 'Total connected load (TCL)', MD = 'Maximum demand (MD)', ESS = 'Essential load on the standby generator';
const loadBox = (title: string, t: PanelLoad) => box(title, [[TCL, t.tcl, 'kW'], [MD, t.mdKw, 'kW'], [MD, t.md, 'kVA', true], ...(t.ess > 0 ? [[ESS, t.ess, 'kVA'] as [string, number, string]] : [])]);

export const CONCEPT_PANELS_CSS = `
.keep { break-inside: avoid; margin-bottom: 4mm; } h2, h3 { break-after: avoid; } h3 { margin: 2mm 0 1.5mm; } .pb { break-before: page; }
table.sh, table.kv, table.box { font-size: 8pt; } table.sh { margin-bottom: 2mm; } table.sh th, table.sh td, table.kv th, table.kv td, table.box th, table.box td { padding: 2px 4px; }
table.fx { table-layout: fixed; } body table.kv th { width: 22%; } tr.g td { background: #f2f2f2; } td.c { text-align: center; } li { margin: 1mm 0; }
table.box { width: 46%; margin-left: 54%; } table.box th:nth-child(2) { width: 18%; } table.box th:last-child { width: 12%; }`;

function transformers(c: ConceptPanels): string {
  const E = c.total.ess > 0, F = c.sparePct > 0, kva = c.txKva!, limit = c.loadingPct / 100;
  const figures = (t: PanelLoad, tx: number) => {
    const agg = t.md * c.diversity, future = (agg * c.sparePct) / 100, design = agg + future, rating = tx * kva;
    return td(num(t.tcl), num(t.mdKw), pfOf(t.mdKw, t.md), num(t.md), num(c.diversity, 2), num(agg), ...(F ? [num(future)] : []), `<b>${num(design)}</b>`, num(design / limit), `<b>${num(rating)}</b>`, num((design / rating) * 100), num(rating * limit - design), ...(E ? [some(t.ess)] : []));
  };
  const rows = c.subs.map((s) => {
    const part = s.openKva >= 0.05, ms = s.mains.map((m, i) => `<tr>${i ? '' : `<td rowspan="${s.mains.length + 1 + (part ? 1 : 0)}"><b>${esc(s.ref)}</b>${s.name ? `<br>${esc(s.name)}` : ''}</td>`}<td class="nw">${esc(m.tx)}</td><td class="nw">${esc(m.id)}</td>${figures(m, 1)}</tr>`).join('');
    return `${ms}${part ? `<tr><td colspan="2">Not on a panel yet</td><td colspan="${11 + (F ? 1 : 0) + (E ? 1 : 0)}">${num(s.openKva, 1)} kVA, not in the totals</td></tr>` : ''}<tr class="total"><td colspan="2">Total ${esc(s.ref)}</td>${figures(sumLoads(s.mains), s.duty)}</tr>`;
  }).join('');
  const all = sumLoads(c.subs.flatMap((s) => s.mains)), duty = c.subs.reduce((s, x) => s + x.duty, 0), standby = c.subs.filter((s) => s.standby);
  return `<table class="sh">${th(['Substation', 'Transformer', 'Main panel', 'TCL (kW)', 'MD (kW)', 'Power factor', 'MD (kVA)', 'Diversity factor', 'Aggregate MD (kVA)', ...(F ? [`Future load ${num(c.sparePct, Number.isInteger(c.sparePct) ? 0 : 1)} % (kVA)`] : []), 'Design demand (kVA)', `Required at ${num(c.loadingPct)} % (kVA)`, 'Selected rating (kVA)', 'Loading (%)', 'Spare (kVA)', ...(E ? ['Essential (kVA)'] : [])], 3)}<tbody>${rows}<tr class="total"><td colspan="3">Total project</td>${figures(all, duty)}</tr></tbody></table>
  <div class="keep">${kv([
    ['TCL', 'Total connected load'],
    ['MD', 'Maximum demand: sum of the units and services on the panel, each after its own demand factor (section 4). No diversity between them.'],
    ['Aggregate MD', 'MD × diversity factor between units and services: the highest load expected on the panel at one time'],
    ['Design demand', F ? 'Aggregate MD + future load' : 'Aggregate MD. No future load is included.'],
    ['Spare', `Selected rating × ${num(c.loadingPct)} % maximum loading − design demand`],
    ['Power factor', 'Average of the loads on the panel, rounded to 2 digits. The kVA of each load is added directly.'],
    ...(standby.length ? [['Standby transformers', `${standby.map((s) => esc(s.standby!)).join(', ')}, ${num(kva)} kVA each, not in the ratings above`] as [string, string]] : []),
    ...(E ? [['Essential', 'Load on the generator. Fire and life safety loads run on the generator only and are not in the MD.'] as [string, string]] : [])
  ])}</div>`;
}

function mainPanels(c: ConceptPanels): string {
  const one = (m: MainRow) => {
    const E = m.ess > 0, names = ['Panel', 'Load', 'Quantity', 'TCL per unit (kW)', 'MD per unit (kVA)', 'TCL (kW)', 'MD (kW)', 'Power factor', 'MD (kVA)', ...(E ? ['Essential (kVA)'] : [])];
    const rows = m.rows.map((r, i) => {
      const first = i === 0 || m.rows[i - 1].panel !== r.panel, span = m.rows.filter((y) => y.panel === r.panel).length, q = r.qty && r.qty > 0 ? r.qty : undefined;
      return `<tr>${first ? `<td class="nw"${span > 1 ? ` rowspan="${span}"` : ''}>${esc(r.panel)}</td>` : ''}<td>${esc(r.load)}</td>${td(count(q), q ? num(r.tcl / q, 1) : '–', q ? num(r.md / q, 1) : '–', num(r.tcl, 1), num(r.mdKw, 1), pfOf(r.mdKw, r.md), num(r.md, 1), ...(E ? [some(r.ess, 1)] : []))}</tr>`;
    }).join('');
    return `<div class="keep"><h3>${esc(m.id)} · ${esc(m.ss)}, ${esc(m.tx)} (${num(c.txKva!)} kVA)</h3>${m.rows.length ? `<table class="sh fx">${cols([9, 24, 8, 12, 12, 9, 8, 8, 8, ...(E ? [9] : [])])}${th(names, 2)}<tbody>${rows}</tbody></table>${loadBox(`Total ${esc(m.id)}`, m)}` : '<p>No load on this panel.</p>'}</div>`;
  };
  const mains = c.subs.flatMap((s) => s.mains);
  return `${mains.map(one).join('')}${mains.length > 1 ? `<div class="keep">${loadBox('Total project', sumLoads(mains))}</div>` : ''}
  <p class="note">MD: after the demand factor of each load (Appendix A), without diversity between units. The aggregate MD, after diversity, is in section 3.${c.total.ess > 0 ? ' Fire and life safety loads run on the generator only and are not in the TCL and MD.' : ''}</p>`;
}

function essential(c: ConceptPanels): string {
  const M = c.boards.some((b) => b.motor), pct = num(c.genLoadingPct);
  const sel = c.boards.map((b) => { const g = b.generator, fit = g.kva !== undefined; return `<tr><td>${esc(b.ss)}</td><td>${esc(b.main)}</td><td>${esc(b.id)}</td>${td(num(b.essKw, 1), pfOf(b.essKw, b.ess), num(b.ess, 1), num(g.requiredKva), fit ? `<b>${num(g.kva!)}</b>` : 'to confirm', fit ? num(g.kw!) : '–', fit ? num(Math.max(b.ess / g.kva!, b.essKw / g.kw!) * 100) : '–')}${M ? `<td>${b.motor ? `${esc(b.motor.label)}, ${num(b.motor.kw, Number.isInteger(b.motor.kw) ? 0 : 1)} kW` : '–'}</td>` : ''}</tr>`; }).join('');
  const board = (b: EssentialBoard) => {
    const row = (i: EssentialItem) => `<tr><td>${esc(i.label)}</td>${td(num(i.kw, 1), num(i.demandFactor, 2), `${num(i.pct)} %`, num(i.essKw, 1), num(i.pf, 2), num(i.ess, 1))}</tr>`;
    const life = b.items.filter((i) => i.life);
    return `<div class="keep"><h3>${esc(b.id)} · ${esc(b.ss)}, from ${esc(b.main)}</h3><table class="sh fx">${cols([34, 11, 11, 11, 11, 11, 11])}${th(['Load', 'TCL (kW)', 'Demand factor', 'On generator', 'Essential (kW)', 'Power factor', 'Essential (kVA)'])}<tbody>${b.items.filter((i) => !i.life).map(row).join('')}${life.length ? `<tr class="g"><td colspan="7"><b>Fire and life safety, on the generator only</b></td></tr>${life.map(row).join('')}` : ''}</tbody></table>${box(`Total ${esc(b.id)}`, [['Essential load', b.essKw, 'kW'], ['Essential load', b.ess, 'kVA', true]])}</div>`;
  };
  return `<h3>Generator selection</h3><table class="sh"><thead><tr><th>Substation</th><th>Main panel</th><th>Essential panel</th>${['Essential (kW)', 'Power factor', 'Essential (kVA)', `Required at ${pct} % (kVA)`, 'Selected rating (kVA)', 'Selected rating (kW)', 'Loading (%)'].map((h) => `<th class="n">${h}</th>`).join('')}${M ? '<th>Largest motor load</th>' : ''}</tr></thead><tbody>${sel}</tbody></table>
  <p class="note">Generator loaded to ${pct} % or less in both kVA and kW. No diversity between loads and no future load.${M ? ' Starting of the largest motor to be checked before the rating is final.' : ''}</p>${c.boards.map(board).join('')}`;
}

function space(c: ConceptPanels): string {
  const R = c.subs.some((s) => s.rooms.some((r) => r.key === 'rmu')), G = c.boards.length > 0, froms = new Set(c.subs.filter((s) => !s.error).map((s) => s.sizeFrom));
  const size = (r: SizedRoom | undefined) => (r ? [`${num(r.lengthM, 2)} × ${num(r.widthM, 2)}`, num(r.areaM2, 1)] : ['–', '–']);
  const rows = c.subs.map((s) => {
    const of = (...k: string[]) => s.rooms.find((r) => k.includes(r.key)), gen = c.boards.filter((b) => b.ss === s.ref);
    return `<tr><td>${esc(s.ref)}</td><td>${esc(s.type)}</td>${td(`${s.units} × ${num(c.txKva!)} kVA`)}${s.error ? `<td colspan="${R ? 8 : 6}">${esc(s.error)}</td>` : td(...size(of('substation', 'transformer')), ...(R ? size(of('rmu')) : []), ...size(of('lv')), `<b>${num(s.totalM2!, 1)}</b>`)}${s.error ? '' : `<td>${SIZE_FROM[s.sizeFrom]}</td>`}${G ? `<td>${gen.length ? `${gen.map((b) => (b.generator.kva ? `1 × ${num(b.generator.kva)} kVA` : 'Generator')).join(', ')}, to confirm` : '–'}</td>` : ''}</tr>`;
  }).join('');
  return `<table class="sh"><thead><tr><th>Substation</th><th>Type</th>${['Transformers', 'Substation or transformer room (m)', 'Area (m²)', ...(R ? ['RMU room (m)', 'Area (m²)'] : []), 'LV room (m)', 'Area (m²)', 'Total (m²)'].map((h) => `<th class="n">${h}</th>`).join('')}<th>Size from</th>${G ? '<th>Generator room</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>
  <p class="note">Clear length × width. ${[...(froms.has('guide') ? [`Standard sizes: the minimum for the substation type and number of transformers${c.roomGuide ? `, to the ${c.roomGuide} guide` : ''}.`] : []), ...(froms.has('standard') ? ['Project standard: the standard sizes as changed for this project.'] : []), ...(froms.has('project') ? ['Project: size set for this substation.'] : [])].join(' ')} Room sizes, access and ventilation to be agreed with the electricity authority.</p>`;
}

function sheets(c: ConceptPanels): string {
  let no = 0;
  return c.groups.flatMap((g) => g.types.map((t) => {
    const units = g.kind === 'units', q = Math.max(0, t.qty || 0), rows = t.rows.map((r) => ({ r, f: rowFigures(r, g) })).filter((x) => x.f.kw > 0);
    const E = rows.some((x) => x.f.essentialKva > 0), A = rows.some((x) => x.r.area && x.r.density), D = rows.some((x) => x.f.df !== 0 && !near(x.f.df, 1));
    const names = ['Item', 'Description', ...(A ? ['Area (m²)', 'Density (W/m²)'] : []), 'TCL (kW)', 'Power factor', 'TCL (kVA)', 'Demand factor', ...(D ? ['Diversity factor'] : []), 'MD (kW)', 'MD (kVA)', ...(E ? ['Essential (kVA)'] : [])];
    let item = 0;
    const row = ({ r, f }: (typeof rows)[number]) => { const life = f.df === 0, area = r.area && r.density; return `<tr><td class="c">${++item}</td><td>${esc(r.label)}</td>${td(...(A ? [area ? num(r.area!) : '–', area ? num(r.density!, Number.isInteger(r.density) ? 0 : 1) : '–'] : []), num(f.kw, 2), num(f.pf, 2), num(f.kva, 2), num(f.uf, 2), ...(D ? [life ? '–' : num(f.df, 2)] : []), life ? '–' : num(f.demandKw, 2), life ? '–' : num(f.diversifiedKva, 2), ...(E ? [some(f.essentialKva, 2)] : []))}</tr>`; };
    const life = rows.filter((x) => x.f.df === 0), s = sheetLoad(g, t), many = units && q !== 1;
    const line = (a: string, v: number, u: string, b = false) => `<tr${b ? ' class="total"' : ''}><td>${a}</td><td class="n">${num(v, 2)}</td>${many ? `<td class="n">${num(v * q, 1)}</td>` : ''}<td>${u}</td></tr>`;
    return `<div class="keep"><h3>A${++no}. ${esc(typeName(g, t))}${units ? ` · quantity ${count(q)}` : ''}</h3>${rows.length ? `<table class="sh fx">${cols([5, 28, ...names.slice(2).map(() => 67 / (names.length - 2))])}${th(names, 2)}<tbody>${rows.filter((x) => x.f.df !== 0).map(row).join('')}${life.length ? `<tr class="g"><td colspan="${names.length}"><b>Fire and life safety, on the generator only (not in the totals of TCL and MD)</b></td></tr>${life.map(row).join('')}` : ''}</tbody></table>
<table class="box"><thead><tr><th>Total</th>${many ? `<th class="n">One unit</th><th class="n">${count(q)} units</th>` : '<th class="n">Value</th>'}<th>Unit</th></tr></thead><tbody>${line(TCL, s.tcl, 'kW')}${line(MD, s.mdKw, 'kW')}${line(MD, s.md, 'kVA', true)}${s.ess > 0 ? line(ESS, s.ess, 'kVA') : ''}</tbody></table>` : '<p>No load entered.</p>'}</div>`;
  })).join('');
}

const PHASE_V: Record<number, number> = { 380: 220, 400: 230, 415: 240 };

/** Sections 1 to 8 and Appendix A. */
export function conceptPanelsBody(c: ConceptPanels): string {
  const E = c.total.ess > 0, agg = c.total.md * c.diversity, design = agg * (1 + c.sparePct / 100), duty = c.subs.reduce((s, x) => s + x.duty, 0), extra = c.subs.reduce((s, x) => s + x.units, 0) - duty;
  const missing = '<p class="missing">To confirm: no transformers and substations in the load assessment yet.</p>', ready = c.txKva !== undefined && c.subs.length > 0;
  const area = c.subs.every((s) => s.totalM2 !== undefined) ? c.subs.reduce((s, x) => s + x.totalM2!, 0) : undefined, F = c.sparePct > 0;
  const summary = kv([
    ['Development', c.units.map((u) => (u.qty === undefined ? esc(u.load) : `${count(u.qty)} × ${esc(u.load)}`)).join(', ')],
    [TCL, `${num(c.total.tcl)} kW`], [MD, `${num(c.total.mdKw)} kW, ${num(c.total.md)} kVA`], ['Aggregate MD', `${num(agg)} kVA (diversity factor ${num(c.diversity, 2)})`],
    ['Design demand', `<b>${num(design)} kVA</b>${F ? ` (with ${num(c.sparePct)} % future load)` : ''}`],
    ['Substations and transformers', ready ? `<b>${c.subs.length} substation${c.subs.length === 1 ? '' : 's'}, ${duty} × ${num(c.txKva!)} kVA</b>${extra ? ` and ${extra} standby` : ''}, loaded to ${num((design / (duty * c.txKva!)) * 100)} % on average` : 'To confirm'],
    ...(c.boards.length ? [['Standby generators', c.boards.map((b) => `${b.generator.kva ? `1 × ${num(b.generator.kva)} kVA` : 'to confirm'} (${esc(b.ss)})`).join(', ')] as [string, string]] : []),
    ...(ready && area !== undefined ? [['Substation and LV rooms', `${num(area, 1)} m²${c.subs.every((s) => s.sizeFrom === 'guide') ? ' minimum' : ''}${c.boards.length ? ', without generator rooms' : ''}`] as [string, string]] : [])
  ]);
  const units = `<table class="sh">${th(['Load', 'Quantity', 'TCL per unit (kW)', 'MD per unit (kVA)', 'TCL (kW)', 'MD (kW)', 'MD (kVA)', ...(E ? ['Essential (kVA)'] : [])])}<tbody>${c.units.map((u) => `<tr><td>${esc(u.load)}</td>${td(count(u.qty), u.qty ? num(u.tcl / u.qty, 1) : '–', u.qty ? num(u.md / u.qty, 1) : '–', num(u.tcl), num(u.mdKw), num(u.md), ...(E ? [some(u.ess)] : []))}</tr>`).join('')}<tr class="total"><td>Total project</td>${td('', '', '', num(c.total.tcl), num(c.total.mdKw), num(c.total.md), ...(E ? [num(c.total.ess)] : []))}</tr></tbody></table>`;
  const assumptions = kv([
    ['LV system', `${num(c.voltage)} / ${PHASE_V[c.voltage] ?? Math.round(c.voltage / Math.sqrt(3))} V, 3-phase, ${c.frequency} Hz`],
    ['Load densities', 'Typical values per m² for each use (Appendix A)'], ['Demand factor', 'Applied to each load, includes utilisation'],
    ['Diversity factor', c.diversityKept ? esc(c.diversityKept) : `${num(c.diversity, 2)} between units and services, at the main panel`],
    ['Future load', F ? `${num(c.sparePct)} % of the aggregate MD, included in the transformer rating` : 'None included'],
    ['Transformer loading', `${num(c.loadingPct)} % maximum`], ...(E ? [['Generator loading', `${num(c.genLoadingPct)} % maximum, in kVA and kW`] as [string, string]] : [])
  ]);
  const parts: [string, string][] = [
    ['Project summary', summary], ['Load by unit type', units], ['Maximum demand and transformer selection', ready ? transformers(c) : missing], ['Loads on each main panel', ready ? mainPanels(c) : missing],
    ...(E ? [['Essential load and generators', c.boards.length ? essential(c) : missing] as [string, string]] : []),
    ['Space requirements', ready ? space(c) : missing], ['Design assumptions', assumptions], ['To be confirmed', `<ul>${c.notes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`]
  ];
  return `${parts.map(([title, html], i) => `<h2${ready && (i === 2 || i === 3) ? ' class="pb"' : ''}>${i + 1}. ${title}</h2>${html}`).join('\n')}
<h2 class="pb">Appendix A. Load sheets</h2><p class="note">TCL = area × density, or the rated power. kVA = kW ÷ power factor of the load. MD = TCL × demand factor, which includes utilisation${c.groups.some(itemDiversity) ? ', × the diversity factor of the item' : ''}. Diversity between units is applied in section 3.</p>${sheets(c)}`;
}
