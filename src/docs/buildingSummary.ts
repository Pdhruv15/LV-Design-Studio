import ExcelJS from 'exceljs';
import type { Project } from '../types';
import { buildingCount, buildingInfoOf, buildingUseText, summarizeBuilding } from '../calc/building';
import { floorLoads, unitLoads } from '../calc/buildingDesign';
import { panelSummary } from './mdSheet';
import { connectedPhaseKw } from './mdSheet';
import { revisionStamp } from '../model/revisions';
import { docFooter, printDoc } from './printDoc';
import { esc, fig } from './report';

/** One page per building for the submission: levels with area and load,
 * flats and their meters, totals (TCL, MDL, W/m²). */

const INTEGER = '#,##0', ONE_DECIMAL = '#,##0.0', TWO_DECIMALS = '#,##0.00';

export interface BuildingSheet {
  name: string; count: number; use: string; description: string; floors: number; gfaM2: number; buaM2: number; heightM: number;
  rows: { tag: string; level: string; kind: string; grossM2: number; connectedKw: number; demandKw: number; wPerM2: number; dbs: string }[];
  units: { type: string; count: number; connectedKw: number; meters: string }[];
  meters: Record<string, number>;
  tclKw: number; mdlKw: number; df: number; source?: string;
}

export function buildingSheet(project: Project, buildingId: string): BuildingSheet | undefined {
  const info = buildingInfoOf(project);
  const b = info.buildings.find((x) => x.id === buildingId);
  if (!b) return undefined;
  const sum = summarizeBuilding(info, b);
  const fl = floorLoads(project, buildingId);
  const units = unitLoads(project, buildingId);
  const byType = new Map<string, { count: number; kw: number; meters: Map<string, number> }>();
  const meters: Record<string, number> = {};
  for (const u of units) {
    const t = byType.get(u.type) ?? { count: 0, kw: 0, meters: new Map() };
    t.count++; t.kw += u.connectedKw;
    if (u.meter) { t.meters.set(u.meter, (t.meters.get(u.meter) ?? 0) + 1); meters[u.meter] = (meters[u.meter] ?? 0) + 1; }
    byType.set(u.type, t);
  }
  const tclKw = fl.reduce((s, r) => s + r.connectedKw, 0);
  const src = b.riser?.fromBoardId ? project.boards.find((x) => x.id === b.riser!.fromBoardId) : undefined;
  const df = src ? panelSummary(project, src).df : tclKw ? fl.reduce((s, r) => s + r.demandKw, 0) / tclKw : 1;
  return {
    name: b.name, count: buildingCount(b), use: buildingUseText(info, b), description: sum.description, floors: sum.floors, gfaM2: sum.gfaM2, buaM2: sum.buaM2, heightM: sum.heightM,
    rows: fl.map((r) => ({ tag: r.floor.tag, level: r.floor.name, kind: r.floor.level.kind, grossM2: r.grossM2, connectedKw: r.connectedKw, demandKw: r.demandKw, wPerM2: r.grossM2 ? (r.connectedKw * 1000) / r.grossM2 : 0, dbs: r.dbs.join(', ') })),
    units: [...byType.entries()].map(([type, t]) => ({ type, count: t.count, connectedKw: t.kw, meters: [...t.meters.entries()].map(([m, n]) => `${n} × ${m}`).join(', ') })),
    meters, tclKw, mdlKw: tclKw * df, df, source: src ? `${src.id} (TCL incl. services ${fig.power(connectedPhaseKw(project, src.id).R + connectedPhaseKw(project, src.id).Y + connectedPhaseKw(project, src.id).B)} kW)` : undefined
  };
}

export function buildingSummaryHtml(project: Project, ids: string[]): string {
  const sheets = ids.map((id) => buildingSheet(project, id)).filter((x): x is BuildingSheet => !!x);
  const page = (s: BuildingSheet) => `<section class="pg">
  <header><div><h1>${esc(s.name)} — building load summary</h1><div class="m">${esc(project.name)} · ${esc(revisionStamp(project))}${project.info?.plotNo ? ` · Plot ${esc(project.info.plotNo)}` : ''}</div>${s.count > 1 ? `<div>${s.count} identical buildings: the figures are for one</div>` : ''}</div></header>
  <table class="kv"><tr><th>Use</th><td>${esc(s.use || '—')}</td><th>Floors</th><td>${esc(s.description || '—')} (${s.floors})</td><th>Height</th><td>${fig.fixed(s.heightM, 1)}&nbsp;m</td></tr>
  <tr><th>GFA</th><td>${fig.size(s.gfaM2)} m²</td><th>Built-up area</th><td>${fig.size(s.buaM2)} m²</td><th>Fed from</th><td>${esc(s.source ?? '—')}</td></tr></table>
  <h2>Load per floor</h2>
  <table><colgroup><col style="width:14mm"><col style="width:28mm"><col style="width:26mm"><col style="width:26mm"><col style="width:26mm"><col style="width:18mm"><col></colgroup><thead><tr><th>Floor</th><th>Level</th><th class="n">Gross area (m²)</th><th class="n">Connected (kW)</th><th class="n">Demand (kW)</th><th class="n">W/m²</th><th>DBs</th></tr></thead><tbody>
  ${s.rows.map((r) => `<tr><td class="c">${esc(r.tag)}</td><td>${esc(r.level)}</td><td class="n">${r.grossM2 ? fig.size(r.grossM2) : '—'}</td><td class="n">${fig.power(r.connectedKw)}</td><td class="n">${fig.power(r.demandKw)}</td><td class="n">${r.wPerM2 ? fig.fixed(r.wPerM2, 1) : '—'}</td><td class="m">${esc(r.dbs)}</td></tr>`).join('')}
  <tr class="b"><td colspan="3">Total connected load (TCL) of the floors</td><td class="n">${fig.power(s.tclKw)}</td><td class="n">${fig.power(s.rows.reduce((a, r) => a + r.demandKw, 0))}</td><td class="n">${s.gfaM2 ? fig.fixed((s.tclKw * 1000) / s.gfaM2, 1) : '—'}</td><td></td></tr></tbody></table>
  ${s.units.length ? `<h2>Flats / tenants</h2><table><thead><tr><th>Unit type</th><th class="n">Units</th><th class="n">Connected (kW, all)</th><th class="n">Per unit (kW)</th><th>Meters</th></tr></thead><tbody>
  ${s.units.map((u) => `<tr><td>${esc(u.type)}</td><td class="n">${u.count}</td><td class="n">${fig.power(u.connectedKw)}</td><td class="n">${fig.power(u.connectedKw / u.count)}</td><td>${esc(u.meters)}</td></tr>`).join('')}</tbody></table>
  <p>kWh meters for the meter room: ${Object.entries(s.meters).map(([m, n]) => `<b>${n}</b> × ${esc(m)}`).join(' · ') || '—'}</p>` : ''}
  <table class="kv tot"><tr><th>TCL</th><td>${fig.power(s.tclKw)} kW</td><th>DF</th><td>${fig.ratio(s.df)}</td><th>MDL</th><td>${fig.power(s.mdlKw)} kW</td></tr></table>
  <p class="m">Floor loads are the designed DBs' totals (generated from the rooms, or the DB chosen for the rooms). Common services on the source board are in its TCL.</p>
  </section>`;
  const body = `<style>
  .pg { break-after: page; } .pg:last-child { break-after: auto; }
  header { display: flex; gap: 10px; align-items: center; border-bottom: 1.5pt solid #000; padding-bottom: 4px; margin-bottom: 6px; }
  h1 { font-size: 13pt; margin: 0; } h2 { font-size: 10pt; margin: 4mm 0 1.5mm; text-transform: none; letter-spacing: 0; } .m { color: #444; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 2mm; } th, td { border: 0.3pt solid #999; padding: 1mm 1.8mm; text-align: left; }
  thead th { background: #f2f2f2; color: #000; } .b td { font-weight: 700; } .kv th { background: #f2f2f2; width: 13%; } .tot { margin-top: 3mm; font-size: 10pt; }
  </style>${sheets.map(page).join('')}`;
  return printDoc(project, { title: `${project.name} — building summary`, headRight: 'Building summary', footer: docFooter(project), body });
}

export function buildingSummaryWorkbook(project: Project, ids: string[]): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  for (const id of ids) {
    const s = buildingSheet(project, id);
    if (!s) continue;
    const ws = wb.addWorksheet(s.name.slice(0, 31));
    ws.addRow([`${s.name} — building load summary`]).font = { bold: true, size: 13 };
    ws.addRow([project.name, revisionStamp(project)]);
    if (s.count > 1) ws.addRow([`${s.count} identical buildings: the figures are for one`]);
    const summary = ws.addRow(['Use', s.use, 'Floors', `${s.description} (${s.floors})`, 'GFA (m²)', +s.gfaM2.toFixed(2), 'BUA (m²)', +s.buaM2.toFixed(2)]);
    summary.getCell(6).numFmt = TWO_DECIMALS; summary.getCell(8).numFmt = TWO_DECIMALS;
    ws.addRow([]);
    ws.addRow(['Floor', 'Level', 'Gross area (m²)', 'Connected (kW)', 'Demand (kW)', 'W/m²', 'DBs']).font = { bold: true };
    for (const r of s.rows) {
      const row = ws.addRow([r.tag, r.level, r.grossM2 ? +r.grossM2.toFixed(2) : null, +r.connectedKw.toFixed(2), +r.demandKw.toFixed(2), r.wPerM2 ? +r.wPerM2.toFixed(1) : null, r.dbs]);
      row.getCell(3).numFmt = TWO_DECIMALS; row.getCell(4).numFmt = TWO_DECIMALS; row.getCell(5).numFmt = TWO_DECIMALS; row.getCell(6).numFmt = ONE_DECIMAL;
    }
    const total = ws.addRow(['Total', '', '', +s.tclKw.toFixed(2), +s.rows.reduce((a, r) => a + r.demandKw, 0).toFixed(2)]);
    total.font = { bold: true }; total.getCell(4).numFmt = TWO_DECIMALS; total.getCell(5).numFmt = TWO_DECIMALS;
    if (s.units.length) {
      ws.addRow([]);
      ws.addRow(['Unit type', 'Units', 'Connected (kW)', 'Per unit (kW)', 'Meters']).font = { bold: true };
      for (const u of s.units) {
        const row = ws.addRow([u.type, u.count, +u.connectedKw.toFixed(2), +(u.connectedKw / u.count).toFixed(2), u.meters]);
        row.getCell(2).numFmt = INTEGER; row.getCell(3).numFmt = TWO_DECIMALS; row.getCell(4).numFmt = TWO_DECIMALS;
      }
    }
    ws.addRow([]);
    const totals = ws.addRow(['TCL (kW)', +s.tclKw.toFixed(2), 'DF', +s.df.toFixed(2), 'MDL (kW)', +s.mdlKw.toFixed(2)]);
    totals.font = { bold: true }; totals.getCell(2).numFmt = TWO_DECIMALS; totals.getCell(4).numFmt = TWO_DECIMALS; totals.getCell(6).numFmt = TWO_DECIMALS;
    ws.columns = [10, 26, 16, 16, 14, 10, 40, 12].map((width) => ({ width }));
  }
  if (!wb.worksheets.length) wb.addWorksheet('Empty');
  return wb;
}
