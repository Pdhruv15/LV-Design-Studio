import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { buildDashboard } from '../calc/dashboard';
import { buildBom } from '../calc/bom';
import { runCalculations } from '../calc/runs';
import { CATALOGUE, unavailable, type ExportContext } from '../components/docs/exportCatalogue';
import { buildBoqWorkbook } from '../docs/boqWorkbook';
import { buildFormWorkbook, workbookBytes } from '../docs/formWorkbook';
import { fillLoadScheduleTemplate } from '../docs/xlsxTemplate';
import { buildSheetDxfPages } from '../docs/sheetDxf';
import type { SheetInfo } from '../docs/sldSheet';
import { earthingDrawing } from '../diagram/earthingDrawing';
import { earthingLayout } from '../model/earthingPlan';
import { autoSize, drawable, earthingSheetCount, earthingSheetOf, setOf, sheetRev, type DrawingSheet } from '../model/drawingSet';
import { numberBom } from '../model/boqRevisions';
import { priceBom } from '../model/priceList';
import { specView } from '../model/specDoc';
import { specCheck } from '../model/specCheck';
import { matchProject } from '../model/specScope';
import { starterSpec } from '../model/specStarter';
import { changedSinceIssue, specChanges } from '../model/specRevisions';
import { missingList } from '../docs/specReport';
import { specDocxBytes } from '../docs/specWord';
import { safeFileName } from '../util/files';
import { roomsExport } from '../exchange/inbox';
import { bcfExport } from '../exchange/bcf';
import { designExport } from '../exchange/designExport';
import { estimateElv } from '../elv/estimate';
import { elvLoadsPackage } from '../elv/package';
import { elvInput, elvSettingsFor } from './elvTools';
import type { Project } from '../types';
import { openProjectFull, PROJECT_FILE } from './project';
import { planMissingNote } from '../model/planLink';
import type { Tool, ToolContext } from './tools';
import { realAgentDir } from './write';
import { findFile, openToAppend, readFileWithin, realDirs, writeNewFile } from './safeFiles';
import { findRenderer, runInRenderer } from './electronExport';

/** Stage 3: exports. Each export tool previews by default: the files it would make, and whether the design is ready
 * (check failures, proposals waiting in Reports → Changes). Making the files needs the name of the engineer who
 * approved the export, and is refused while checks fail or proposals wait unless the engineer says to export anyway.
 * Files go to <projects folder>/Exports/<project>/<date>/, never over an existing file; every export is logged.
 *
 * Documents come from the app's own export catalogue (Reports → Export centre), as HTML, or as PDF made by the app's
 * own PDF pipeline. Drawing sheets (SLD, panel, riser) as DXF come from the app's Reports → Drawings export. PDFs and
 * those sheets need the app's renderer: Electron (electronExport.ts) runs it without a window, and only after the
 * export is approved. Without Electron, reports are HTML and the earthing schematic is the only DXF. */

const project = z.string().describe('Project file name in the projects folder, as given by list_projects');
const approvedBy = z.string().trim().min(2).optional().describe('Name of the engineer who approved this export (required to export)');
const exportAnyway = z.boolean().default(false).describe('Export even though checks fail or proposals are waiting (the engineer decided so)');
const mode = z.enum(['preview', 'export']).default('preview').describe('preview = list the files and readiness, nothing is written; export = write the files (needs approvedBy)');

interface OutFile { name: string; data: string | Uint8Array; about: string }
/** Files made only once the export is approved (in Electron): the preview lists what they will be. */
interface Planned { files: { name: string; about: string }[]; renderer: string; make: () => Promise<OutFile[]> }
interface ExportEntry { id: string; at: string; file: string; tool: string; approvedBy: string; exportedAnyway: boolean; readiness: Readiness; files: string[]; client?: string }
interface Readiness { fail: number; check: number; proposalsWaiting: string[] }

/** The export log, in a real .lvds-agent folder. */
const exportsLog = (folder: string) => path.join(realAgentDir(folder), 'exports.jsonl');
/** Load schedule templates are read up to the desktop app's workbook limit (electron/limits.cjs workbookBytes). */
const MAX_TEMPLATE_BYTES = 20 * 1024 * 1024;

function readiness(p: Project): Readiness {
  const d = buildDashboard(p, runCalculations(p));
  return {
    fail: d.todo.filter((t) => t.status === 'bad').length,
    check: d.todo.filter((t) => t.status === 'warn').length,
    proposalsWaiting: (p.modifications ?? []).filter((m) => (m.status === 'proposed' || m.status === 'review' || (m.status === 'accepted' && !m.applied))).map((m) => `${m.id} ${m.title} (${m.status}${m.status === 'accepted' ? ', not applied' : ''})`)
  };
}

/** The shared preview / approval / write path of every export tool. */
async function runExport(args: Record<string, unknown>, ctx: ToolContext, tool: string, make: (p: Project) => Promise<OutFile[] | Planned> | OutFile[] | Planned) {
  const { project: p, file, drawnWorkMissing } = await openProjectFull({ ref: String(args.project ?? ''), folder: ctx.folder, anywhere: ctx.anywhere });
  const ready = readiness(p);
  const made = await make(p);
  const planned = Array.isArray(made) ? undefined : made;
  const files = Array.isArray(made) ? made : made.files;
  if (!files.length) throw new Error('Nothing to export from this project.');
  const stem = path.basename(file).replace(PROJECT_FILE, '');
  const sub = ['Exports', safeFileName(stem), new Date().toISOString().slice(0, 10)];
  const dir = path.join(ctx.folder, ...sub);
  const problems = [
    ...(drawnWorkMissing ? [`${planMissingNote(drawnWorkMissing)} Exports leave the drawings out`] : []),
    ...(ready.fail ? [`${ready.fail} item(s) fail the checks (run_checks)`] : []),
    ...(ready.proposalsWaiting.length ? [`proposals waiting in Reports → Changes: ${ready.proposalsWaiting.join('; ')}`] : [])
  ];
  const listing = files.map((f) => ({ file: f.name, about: f.about }));
  if (args.mode !== 'export') {
    return {
      mode: 'preview', written: false, folder: dir, files: listing, ...(planned ? { madeBy: planned.renderer } : {}), readiness: ready,
      next: problems.length
        ? `Not ready: ${problems.join('; ')}. Fix these first, or export with exportAnyway true if the engineer decides so. Exporting needs approvedBy (the engineer's name).`
        : 'Ready. Call again with mode export and approvedBy (the name of the engineer who approved it).'
    };
  }
  const by = typeof args.approvedBy === 'string' ? args.approvedBy.trim() : '';
  if (by.length < 2) throw new Error('Exporting needs approvedBy: the name of the engineer who approved this export.');
  if (problems.length && args.exportAnyway !== true) throw new Error(`Not exported: ${problems.join('; ')}. Fix these first, or set exportAnyway true if the engineer decides to export as it is.`);
  const out = planned ? await planned.make() : (files as OutFile[]);
  if (!out.length) throw new Error('Nothing was made: no files to write.');
  // MCP and the local API: real folders only, so a link planted in the projects folder cannot send the files outside it.
  if (ctx.anywhere) fs.mkdirSync(dir, { recursive: true });
  else realDirs(ctx.folder, ...sub);
  const log = openToAppend(exportsLog(ctx.folder)); // checked before anything is written
  try {
    const written = out.map((f) => writeNewFile(dir, f.name, f.data));
    const entry: ExportEntry = { id: `E-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(2).toString('hex')}`, at: new Date().toISOString(), file: path.basename(file), tool, approvedBy: by, exportedAnyway: problems.length > 0, readiness: ready, files: written.map((w) => path.relative(ctx.folder, w)), ...(ctx.client ? { client: ctx.client } : {}) };
    fs.writeFileSync(log, JSON.stringify(entry) + '\n', 'utf-8');
    return { mode: 'done', written: true, export: entry.id, approvedBy: by, ...(entry.exportedAnyway ? { exportedAnyway: problems } : {}), files: written };
  } finally {
    fs.closeSync(log);
  }
}

/** The template, read from a path or a name in the projects folder; MCP and the local API only read inside that folder. */
function templateFile(ref: string, ctx: ToolContext): { name: string; bytes: Buffer } {
  const name = ref.trim();
  if (!name) throw new Error('Give the template: the path of your .xlsx, or its file name in the projects folder.');
  if (!/\.xlsx$/i.test(name)) throw new Error('The template must be an .xlsx file (Excel workbook).');
  const full = findFile(name, ctx);
  if (!full) throw new Error(`No template "${name}" found.`);
  const bytes = readFileWithin(full, ctx, MAX_TEMPLATE_BYTES, `Only templates inside the projects folder (${ctx.folder}) can be read here.`);
  if (!bytes) throw new Error(`${path.basename(full)} is larger than ${MAX_TEMPLATE_BYTES / 1024 / 1024} MB.`);
  return { name: path.basename(full), bytes };
}

const exportContext = (p: Project): ExportContext => ({ project: p, run: runCalculations(p), stale: [] });

/** The renderer for PDFs and drawing sheets, or an error saying how to get one. */
function renderer(what: string, instead: string) {
  const r = findRenderer();
  if ('missing' in r) throw new Error(`${what} cannot be made here: ${r.missing}. ${instead}`);
  return r;
}

const SHEET_TYPES = { sld: 'system', panel: 'board', riser: 'riser', earthing: 'earthing', plan: 'plan' } as const;
type SheetType = keyof typeof SHEET_TYPES;
const typeOf = (s: DrawingSheet) => (Object.keys(SHEET_TYPES) as SheetType[]).find((k) => SHEET_TYPES[k] === s.kind) ?? 'sld'; // the legend sheet goes with the SLDs
const LABEL: Record<SheetType, string> = { sld: 'SLD sheet', panel: 'DB circuit diagram', riser: 'riser diagram', earthing: 'earthing schematic', plan: 'lighting, power or ELV plan layout' };

/** The sheets of Reports → Drawings chosen by number and type; `all` when that is every sheet that is drawn. */
function chosenSheets(p: Project, sheets: string[] | undefined, types: SheetType[] | undefined, instead = '') {
  const set = setOf(p);
  if (!set.sheets.length) throw new Error(`This project has no drawing sheets yet: create them in the app (Reports → Drawings)${instead}.`);
  const unknown = sheets?.filter((n) => !set.sheets.some((s) => s.number.toLowerCase() === n.toLowerCase()));
  if (unknown?.length) throw new Error(`No sheet ${unknown.join(', ')}. Sheets: ${set.sheets.map((s) => s.number).join(', ')}.`);
  const chosen = set.sheets.filter((s) => drawable(s) && (!sheets || sheets.some((n) => n.toLowerCase() === s.number.toLowerCase())) && (!types || types.includes(typeOf(s))));
  if (!chosen.length) throw new Error('No drawing sheets to export with these choices.');
  return { chosen, all: chosen.length === set.sheets.filter(drawable).length };
}

/** The chosen sheets as one PDF, as the app's Export set makes it (with the drawing register when the whole set is exported). */
function sheetsPdf(p: Project, sheets: string[] | undefined, types: SheetType[] | undefined): Planned {
  const { chosen, all } = chosenSheets(p, sheets, types);
  const r = renderer('Drawing sheets as PDF', 'Export them from the app (Reports → Drawings).');
  return {
    renderer: r.where,
    files: [{ name: `${safeFileName(`${p.name} SLD drawing set`)}.pdf`, about: `PDF, ${chosen.length} sheet${chosen.length === 1 ? '' : 's'}: ${chosen.slice(0, 8).map((s) => s.number).join(', ')}${chosen.length > 8 ? ' …' : ''}` }],
    make: () => runInRenderer({ kind: 'sheets-pdf', project: p, only: all ? undefined : chosen.map((s) => s.id) }, r)
  };
}

/** The drawing sheets of Reports → Drawings, as its DXF export makes them (one file per sheet, plus continuation sheets). */
function sheetsDxf(p: Project, sheets: string[] | undefined, types: SheetType[] | undefined): Planned {
  const { chosen, all } = chosenSheets(p, sheets, types, ', or export the earthing schematic with drawing earthing');
  const r = renderer('SLD, panel and riser sheets as DXF', 'Export them from the app (Reports → Drawings), or export the earthing schematic with drawing earthing.');
  return {
    renderer: r.where,
    files: chosen.map((s) => ({ name: `${safeFileName(`${s.number}${s.rev || sheetRev(s) ? `_Rev${s.rev || sheetRev(s)}` : ''}`)}.dxf`, about: `${s.title} (${LABEL[typeOf(s)]}, ${s.size === 'auto' ? 'paper size to fit' : s.size}; continuation sheets are added where the drawing does not fit)` })),
    make: () => runInRenderer({ kind: 'sheets-dxf', project: p, only: all ? undefined : chosen.map((s) => s.id) }, r)
  };
}
const REPORT_KEYS = CATALOGUE.map((e) => e.key) as [string, ...string[]];

export const EXPORT_TOOLS: Tool[] = [
  {
    name: 'list_exports',
    title: 'Documents that can be exported',
    description: 'The documents this project can export (the app\'s Export centre list, plus the forms and BOQ workbooks and the earthing DXF), and why any cannot be made yet.',
    input: { project },
    usesProject: true,
    run: async (a, ctx) => {
      const { project: p } = await openProjectFull({ ref: String(a.project ?? ''), folder: ctx.folder, anywhere: ctx.anywhere });
      const c = exportContext(p);
      const r = findRenderer();
      return {
        reports: CATALOGUE.map((e) => ({ report: e.key, title: e.title, group: e.category, ...(unavailable(e, c) ? { unavailable: unavailable(e, c) } : {}) })),
        workbooks: [{ tool: 'export_forms_xlsx', title: 'DEWA connected load, MD, TCL and DB schedule forms (.xlsx)' }, { tool: 'export_boq_xlsx', title: 'Bill of quantities (.xlsx)' }, { tool: 'export_schedule_template', title: 'DB load schedules in your own Excel template (.xlsx)' }],
        documents: [{ tool: 'export_spec_docx', title: 'Specification as a Word document (.docx)' }],
        drawings: [
          { tool: 'export_dxf', drawing: 'earthing', title: 'Earthing schematic (.dxf)', ...(earthingLayout(p).items.length ? {} : { unavailable: 'No equipment to earth' }) },
          { tool: 'export_dxf', drawing: 'sld', title: `SLD, panel and riser sheets of Reports → Drawings (.dxf, ${setOf(p).sheets.filter(drawable).length} sheet(s))`, ...(!setOf(p).sheets.length ? { unavailable: 'No drawing sheets yet: create them in the app (Reports → Drawings)' } : 'missing' in r ? { unavailable: `Needs Electron: ${r.missing}` } : {}) },
          { tool: 'export_drawings_pdf', title: 'The drawing set of Reports → Drawings as one PDF', ...(!setOf(p).sheets.length ? { unavailable: 'No drawing sheets yet: create them in the app (Reports → Drawings)' } : 'missing' in r ? { unavailable: `Needs Electron: ${r.missing}` } : {}) }
        ],
        pdf: 'missing' in r ? `Reports as PDF need Electron: ${r.missing}. As HTML they can be made here.` : `Reports as PDF (export_report with format pdf) are made by ${r.where}.`,
        readiness: readiness(p)
      };
    }
  },
  {
    name: 'export_report',
    title: 'Export a report (HTML or PDF)',
    description: 'Makes one document of the app\'s Export centre (calculation report, voltage drop, schedules, DEWA forms, BOQ, project summary …) with the same content as the app: as HTML (open it in a browser and print to PDF), or as PDF made like the app makes it (needs Electron: the app\'s source folder with npm install and npm run build, or the installed app). Preview first; exporting needs approvedBy.',
    input: {
      project, report: z.enum(REPORT_KEYS).describe(CATALOGUE.map((e) => `${e.key} = ${e.title}`).join('; ')),
      format: z.enum(['html', 'pdf']).default('html').describe('html = HTML file(s) to print from a browser; pdf = PDF as the app makes it (needs Electron)'),
      approvedBy, exportAnyway, mode
    },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_report', (p) => {
      const entry = CATALOGUE.find((e) => e.key === a.report)!;
      const c = exportContext(p);
      const why = unavailable(entry, c);
      if (why) throw new Error(`${entry.title} cannot be made: ${why}.`);
      if (a.format === 'pdf') {
        const r = renderer('A PDF', 'Use format html and print it to PDF from a browser.');
        const parts = entry.build(c);
        return { renderer: r.where, files: parts.map((part) => ({ name: `${part.file}.pdf`, about: `${part.title} (PDF, as the app's Export centre makes it)` })), make: () => runInRenderer({ kind: 'report-pdf', project: p, report: entry.key, author: typeof a.approvedBy === 'string' ? a.approvedBy.trim() : undefined }, r) };
      }
      return entry.build(c).map((part) => ({ name: `${part.file}.html`, data: part.html, about: `${part.title} (HTML; print to PDF from a browser, ${part.page.pageSize ?? 'A4'}${part.page.landscape ? ' landscape' : ''})` }));
    })
  },
  {
    name: 'export_forms_xlsx',
    title: 'Export DEWA forms (Excel)',
    description: 'The DEWA connected load / maximum demand, TCL summary, riser and DB load schedule forms as one Excel workbook, as the app makes it. Optionally only some panels or forms. Preview first; exporting needs approvedBy.',
    input: {
      project, panels: z.array(z.string()).optional().describe('Only these panels (default all)'),
      forms: z.array(z.enum(['tx', 'riser', 'md', 'db'])).optional().describe('tx = TCL summary, riser = busbar risers, md = connected load & MD, db = DB load schedules (default all)'),
      approvedBy, exportAnyway, mode
    },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_forms_xlsx', async (p) => {
      const panels = a.panels as string[] | undefined;
      const unknown = panels?.filter((id) => !p.boards.some((b) => b.id === id));
      if (unknown?.length) throw new Error(`No panel ${unknown.join(', ')}.`);
      const wb = buildFormWorkbook(p, { boardIds: panels, forms: a.forms as ('tx' | 'riser' | 'md' | 'db')[] | undefined });
      return [{ name: `${safeFileName(`${p.name} - DEWA load forms`)}.xlsx`, data: await workbookBytes(wb), about: `Excel workbook, ${wb.worksheets.length} sheet(s): ${wb.worksheets.map((w) => w.name).slice(0, 8).join(', ')}${wb.worksheets.length > 8 ? ' …' : ''}` }];
    })
  },
  {
    name: 'export_schedule_template',
    title: 'Export DB load schedules in your own Excel template',
    description: 'Fills your own .xlsx load schedule template: placeholders such as {{board.id}}, {{board.incomer}}, {{total.all}}, and a row with {{row.sl}}, {{row.ref}}, {{row.mcb}}, {{row.wire}}, {{row.room}}, {{row.points.ltg}}, {{row.R}} … that is repeated for every circuit and spare. One sheet per DB. Unknown placeholders are reported. Preview first; exporting needs approvedBy.',
    input: {
      project, template: z.string().describe('The template .xlsx: a path, or a file name in the projects folder'),
      panels: z.array(z.string()).optional().describe('Only these DBs (default every DB with schedule circuits)'),
      approvedBy, exportAnyway, mode
    },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_schedule_template', async (p) => {
      const panels = a.panels as string[] | undefined;
      const unknown = panels?.filter((id) => !p.boards.some((b) => b.id === id));
      if (unknown?.length) throw new Error(`No panel ${unknown.join(', ')}.`);
      const tpl = templateFile(String(a.template ?? ''), ctx);
      const { workbook, boards, warnings } = await fillLoadScheduleTemplate(p, tpl.bytes, { boardIds: panels });
      const stem = tpl.name.replace(/\.xlsx$/i, '');
      return [{ name: `${safeFileName(`${p.name} - ${stem}`)}.xlsx`, data: await workbookBytes(workbook), about: `Excel workbook from your template, ${boards.length} DB(s): ${boards.slice(0, 8).join(', ')}${boards.length > 8 ? ' …' : ''}${warnings.length ? ` — ${warnings.join(' ')}` : ''}` }];
    })
  },
  {
    name: 'export_boq_xlsx',
    title: 'Export BOQ (Excel)',
    description: 'The bill of quantities by tender section, priced from the project price list and numbered by BOQ revision, as the app makes it. Preview first; exporting needs approvedBy.',
    input: { project, approvedBy, exportAnyway, mode },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_boq_xlsx', async (p) => {
      const bom = numberBom(priceBom(buildBom(p), p.priceList, p.boq), p.boqRevisions);
      const wb = buildBoqWorkbook(p, bom, p.priceList);
      return [{ name: `${safeFileName(`${p.name} - BOQ`)}.xlsx`, data: await workbookBytes(wb), about: 'Excel workbook: bill of quantities' }];
    })
  },
  {
    name: 'export_dxf',
    title: 'Export drawings (DXF)',
    description: 'Drawing sheets as DXF with the frame and title block, as the app makes them. drawing earthing: the earthing schematic. drawing sld: the sheets of Reports → Drawings (SLD, DB circuit, riser and earthing sheets), the same files as its "DXF per sheet" export; optionally only some sheets or types. sld needs Electron (the app\'s source folder with npm install and npm run build, or the installed app). Preview first; exporting needs approvedBy.',
    input: {
      project, drawing: z.enum(['earthing', 'sld']).default('earthing').describe('earthing = earthing schematic; sld = the drawing set of Reports → Drawings'),
      sheets: z.array(z.string()).optional().describe('drawing sld: only these sheet numbers (default all)'),
      types: z.array(z.enum(['sld', 'panel', 'riser', 'earthing', 'plan'])).optional().describe('drawing sld: only these sheet types (sld = SLD sheets, panel = DB circuit diagrams, riser, earthing, plan = lighting / power / ELV / containment layouts; default all)'),
      approvedBy, exportAnyway, mode
    },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_dxf', (p) => {
      if (a.drawing === 'sld') return sheetsDxf(p, a.sheets as string[] | undefined, a.types as SheetType[] | undefined);
      if (!earthingLayout(p).items.length) throw new Error('No equipment to earth in this project.');
      // Every sheet of the schematic: it continues over several when one would print below the readable scale.
      const set = p.drawingSet, count = earthingSheetCount(p, set), inSet = !!set?.sheets.some((s) => s.kind === 'earthing');
      const nos = Array.from({ length: count }, (_, k) => `E-EAR-${String(k + 1).padStart(3, '0')}`);
      return Array.from({ length: count }, (_, k) => {
        const i = set?.sheets.findIndex((s) => s.kind === 'earthing' && (s.part ?? 0) === k) ?? -1;
        const s = i >= 0 ? set!.sheets[i] : undefined;
        const sheet = earthingSheetOf(set, { part: k });
        if (!inSet) sheet.nos = nos;
        const d = earthingDrawing(p, undefined, true, { mono: true, sheet });
        const size = s && s.size !== 'auto' ? s.size : autoSize(d.w, d.h).size;
        const title = `Earthing schematic diagram${count > 1 ? ` (${k + 1} of ${count})` : ''}`;
        const info: SheetInfo = s
          ? { no: s.number, title: s.title, count: set!.sheets.length, index: i + 1, status: s.status || set!.status || undefined, rev: s.rev || undefined, date: s.date || undefined, drawnBy: s.drawnBy || undefined, checkedBy: s.checkedBy || undefined, approvedBy: s.approvedBy || undefined }
          : { no: sheet.nos?.[k] || nos[k], title, count: inSet ? set!.sheets.length : count, index: k + 1 };
        const pages = buildSheetDxfPages(p, d.svg, size, info);
        const base = safeFileName(info.no || `earthing-${k + 1}`);
        return pages.map((pg) => ({ name: `${base}${pg.count > 1 ? `-${pg.index}` : ''}.dxf`, data: pg.data, about: `DXF, ${size}${pg.continuation ? ', continuation sheet' : ''}${pg.warnings.length ? ` — ${pg.warnings.join('; ')}` : ''}` }));
      }).flat();
    })
  },
  {
    name: 'export_drawings_pdf',
    title: 'Export drawings (PDF)',
    description: 'The drawing set of Reports → Drawings (SLD, DB circuit, riser, earthing and plan sheets) as one PDF, as the app\'s Export set makes it, with the drawing register when the whole set is exported; optionally only some sheets or types. Needs Electron (the app\'s source folder with npm install and npm run build, or the installed app). Preview first; exporting needs approvedBy.',
    input: {
      project,
      sheets: z.array(z.string()).optional().describe('Only these sheet numbers (default all)'),
      types: z.array(z.enum(['sld', 'panel', 'riser', 'earthing', 'plan'])).optional().describe('Only these sheet types (default all)'),
      approvedBy, exportAnyway, mode
    },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_drawings_pdf', (p) => sheetsPdf(p, a.sheets as string[] | undefined, a.types as SheetType[] | undefined))
  },
  {
    name: 'export_project_json',
    title: 'Export the project as JSON',
    description: 'The whole project as a plain .json file: the same data as the .lvds project file, for scripts and other programs (the app opens it too). Preview first; exporting needs approvedBy.',
    input: { project, approvedBy, exportAnyway, mode },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_project_json', (p) => [{ name: `${safeFileName(p.name || 'project')}.json`, data: JSON.stringify(p, null, 2), about: `project data, ${p.boards.length} boards, ${p.feeders.length} circuits` }])
  },
  {
    name: 'export_rooms_package',
    title: 'Export rooms as an exchange package',
    description: 'The rooms of Building information (building, level, name, type, area) as an exchange package (JSON, contract lvds.exchange version 1) for another program, e.g. ELV design. Each room\'s ID is its source ID, so loads that come back name the rooms. Preview first; exporting needs approvedBy.',
    input: { project, approvedBy, exportAnyway, mode },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_rooms_package', (p) => {
      const name = `${safeFileName(p.name || 'project')}-rooms.json`;
      const pkg = roomsExport(p, new Date().toISOString(), (t) => crypto.createHash('sha256').update(t).digest('hex'), p.name);
      return [{ name, data: JSON.stringify(pkg, null, 2), about: `rooms package, ${pkg.items.length} room${pkg.items.length === 1 ? '' : 's'}` }];
    })
  },
  {
    name: 'export_design_package',
    title: 'Export the electrical design as JSON',
    description: 'The electrical design as one JSON file (contract lvds.design version 1, contracts/design.schema.json) for BIM add-ins and scripts: boards, circuits (breaker, cable, length, load) and ELV devices, each with its permanent uid and its tag, and the results of a calculation made now (design current, voltage drop, fault levels, Zs, pass / fail). Key on uid: tags change on rename. Preview first; exporting needs approvedBy.',
    input: { project, approvedBy, exportAnyway, mode },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_design_package', (p) => {
      const pkg = designExport(p, { exportedAt: new Date().toISOString(), sha256: (t) => crypto.createHash('sha256').update(t).digest('hex') });
      return [{ name: `${safeFileName(p.name || 'project')}-design.json`, data: JSON.stringify(pkg, null, 2), about: `design package, ${pkg.boards.length} boards, ${pkg.circuits.length} circuits, ${pkg.elvDevices.length} ELV devices` }];
    })
  },
  {
    name: 'export_bcf',
    title: 'Export review comments as BCF',
    description: 'The design review comments as a BCF 2.1 file (BIM Collaboration Format, .bcf) for BIM coordination tools: one topic per comment with its status, severity, category, finding and notes. Each comment keeps the same topic GUID, so replies come back to it with import_bcf. Preview first; exporting needs approvedBy.',
    input: { project, approvedBy, exportAnyway, mode },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_bcf', async (p) => {
      const n = p.reviewComments?.length ?? 0;
      if (!n) return [];
      return [{ name: `${safeFileName(p.name || 'project')}-review.bcf`, data: await bcfExport(p), about: `BCF 2.1, ${n} topic${n === 1 ? '' : 's'}` }];
    })
  },
  {
    name: 'export_elv_loads_package',
    title: 'Export ELV loads as an exchange package',
    description: 'The supplies of the ELV estimate (elv_estimate) as an ELV loads package (JSON, contract lvds.exchange version 1): one load per fire alarm panel, PoE switch group, door controller group, floor rack and amplifier set, with its kW and the rooms it serves. LV takes it in with exchange_review / exchange_apply. Preview first; exporting needs approvedBy.',
    input: { project, ...elvInput, approvedBy, exportAnyway, mode },
    usesProject: true, writes: true,
    run: (a, ctx) => runExport(a, ctx, 'export_elv_loads_package', (p) => {
      const pkg = elvLoadsPackage(p, estimateElv(p, elvSettingsFor(p, a, ctx)), new Date().toISOString(), (t) => crypto.createHash('sha256').update(t).digest('hex'));
      const kW = Math.round(pkg.items.reduce((t, x) => t + x.kW, 0) * 100) / 100;
      return [{ name: `${safeFileName(p.name || 'project')}-elv-loads.json`, data: JSON.stringify(pkg, null, 2), about: `ELV loads package, ${pkg.items.length} supplies, ${kW} kW (estimate, typical values to verify)` }];
    })
  },
  {
    name: 'spec_check',
    title: 'Check the specification',
    description: 'Checks the project specification (or the starter wording if the project has none): included sections and clauses, missing project values, typed values that differ from the project, sections to match to the project, and issued revisions and changes since the last issue. Read-only.',
    input: { project },
    usesProject: true,
    run: async (a, ctx) => {
      const { project: p } = await openProjectFull({ ref: String(a.project ?? ''), folder: ctx.folder, anywhere: ctx.anywhere });
      const doc = p.spec ?? starterSpec(p);
      const view = specView(doc, p);
      const rows = matchProject(doc, p);
      const items = specCheck(doc, p, view, rows);
      const ch = specChanges(doc, p);
      return {
        source: p.spec ? 'project' : 'starter',
        title: doc.title,
        sections: view.blocks.length,
        clauses: view.blocks.reduce((n, b) => n + b.lines.length, 0),
        missing: missingList(view),
        different: items.filter((x) => x.kind === 'different').map((x) => ({ clause: x.ref, typed: x.typed!, found: x.found })),
        sectionsToMatch: rows.map((r) => ({ section: r.title, action: r.action, found: r.found })),
        revisions: {
          issued: (doc.revisions ?? []).map((r) => r.id),
          changed: changedSinceIssue(doc, p),
          count: ch.count
        }
      };
    }
  },
  {
    name: 'export_spec_docx',
    title: 'Export specification (Word)',
    description: 'The project specification (or the starter wording if the project has none) as a Word document (.docx), as the Specification page makes it. Preview first; exporting needs approvedBy.',
    input: { project, approvedBy, exportAnyway, mode },
    usesProject: true, writes: true,
    run: async (a, ctx) => {
      let bytes = 0;
      const res = await runExport(a, ctx, 'export_spec_docx', async (p) => {
        const doc = p.spec ?? starterSpec(p);
        const data = await specDocxBytes(p, doc);
        bytes = data.byteLength;
        return [{ name: `${safeFileName(p.name || 'project')} - ${safeFileName(doc.title)}.docx`, data, about: `Word document: ${doc.title} (${bytes} bytes)` }];
      });
      return res.written ? { ...res, path: (res.files as string[])[0], bytes } : res;
    }
  }
];
