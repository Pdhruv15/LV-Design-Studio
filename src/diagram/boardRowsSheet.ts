import { transformerNote } from '../calc/sourceLinks';
import type { Project } from '../types';
import { boardVoltageV } from '../calc/boardVoltage';
import { panelSummary } from '../calc/panelDemand';
import { boardSummary } from '../calc/summary';
import { transformerPrimaryKv } from '../calc/transformerVoltage';
import { groupBoardWays } from '../model/boardRiserWays';
import { atsLines, atsOf, breakerLines, changeoverBreakers, isInterlocked } from '../model/changeover';
import { incomerItems } from '../model/incomerItems';
import { boardLocation } from '../model/levels';
import { txName } from '../model/transformers';
import { incomerDeviceOf } from '../types';
import { fmtFixed } from '../util/format';
import { feedFlag } from './feedFlag';
import { busbarLines, incomerTexts, genTexts, textWidth } from './panelLabels';
import { ATS_GEN_DX, ATS_SCALE, atsSides, boardWays, cut, esc, generatorAt, head, incomer, line, n, sheetMarks, sheetSvg, text, type AnchorBox, type PanelSheetOpts, type Way } from './panelSheetParts';
import { sourceSymSvg } from './sourceSymbol';
import { supplyPoint } from './supplyPoint';
import { symSvg, SYM_SCALE } from './symbolLibrary';

/** The SLD sheet of one board whose ways do not fit the paper on one busbar (printable SVG, black and white): the busbar in
 * rows, joined by a dashed link that names the ways, each row in its own dotted frame. The incoming supply stands on the
 * centre of the first row and the generator level with it. Every device is a symbol of symbolLibrary.tsx. */

export interface BoardRowsOpts extends PanelSheetOpts {
  /** The sheet each board fed from this one is drawn on. */
  sheetOf?: Record<string, string>;
}
export interface BoardRowsSheet { svg: string; w: number; h: number; rows: number; fits: boolean }

const BUS_X = 20, SIDE = 50; // busbar from the drawing's left edge, and its end from the right one (room for the link)
const FIRST = 28, LAST = 26; // the first way from the busbar's end, and room after the last way's text
const SRC_Y = 42; // centre of the feed flag, the source and the generator: one line
const SRC_R = 14 * SYM_SCALE.source;
const GEN_ATS = 150, GEN_LOCKED = 192; // the generator from the incoming line
const DASH = '8 5';

/** The sheet of `boardId`, laid out for the paper's drawing area. */
export function boardRowsDrawing(project: Project, boardId: string, o: BoardRowsOpts): BoardRowsSheet | undefined {
  const b = project.boards.find((x) => x.id === boardId);
  if (!b) return undefined;
  const ways = groupBoardWays(project, boardId), refs = !!o.cableRefs, out: string[] = [];
  const anchors = new Map<string, AnchorBox>();
  const gap = ways.ways.some((e) => e.kind === 'feeder' && !e.toBoard && e.feeder.localIsolator) ? 20 : 0; // local isolators, outside the panel
  const list = boardWays(project, b, ways, out, anchors, { refs, gap, valuesOf: o.valuesOf, twoLine: true, sheetOf: o.sheetOf });

  // Every row has the same pitch, so the ways of all rows stand under one another.
  const pitch = Math.max(98, ...list.map((w) => w.w)), room = (W: number) => W - BUS_X - SIDE - FIRST - LAST - pitch + 34;
  const per = Math.max(1, Math.floor(room(o.width) / pitch) + 1), W = Math.max(o.width, 700);
  const rows: Way[][] = [];
  for (let i = 0; i < Math.max(1, list.length); i += per) rows.push(list.slice(i, i + per));
  const step = Math.min(pitch * 1.4, per > 1 ? room(W) / (per - 1) : pitch);
  const busEnd = W - SIDE, x = (BUS_X + busEnd) / 2;

  // The supply over the frame, its flag, source and generator centred on one line.
  const gen = b.standby, locked = isInterlocked(b), k = locked ? changeoverBreakers(project, b) : undefined;
  const genX = x + (locked ? GEN_LOCKED : GEN_ATS);
  let lead = SRC_Y + SRC_R; // where the incoming line starts
  const beside = (ls: string[]) => ls.forEach((t, i) => out.push(text(x - 44, SRC_Y - 8 + i * 12, t, 9, !i, 'end')));
  if (b.upstreamId) {
    const flag = feedFlag(project, b, false, o.fedFrom), lines = [...(flag.way ? [`WAY ${flag.way}`] : []), ...flag.sheet];
    const w = Math.max(68, textWidth(flag.board, 10, true) + 12, ...lines.map((t) => textWidth(t, 9) + 12)), body = 19 + 11 * lines.length, top = SRC_Y - (body + 11) / 2;
    lead = top + body + 11;
    out.push(`<path class="ln" d="M${n(x - w / 2)} ${n(top)}H${n(x + w / 2)}V${n(top + body)}L${n(x)} ${n(lead)}L${n(x - w / 2)} ${n(top + body)}Z" fill="none" stroke="#000" stroke-width="1.2"/>`);
    out.push(text(x, top + 13, flag.board, 10, true, 'middle'), ...lines.map((t, i) => text(x, top + 24 + i * 11, t, 9, false, 'middle')));
    flag.beside.forEach((t, i) => out.push(text(x - w / 2 - 10, SRC_Y - 5 + i * 12, t, 9, !i, 'end')));
  } else if (b.sourceKva) {
    const kv = +transformerPrimaryKv(project, b).toFixed(2);
    out.push(symSvg('tx', x, SRC_Y, SYM_SCALE.source));
    lead = SRC_Y + 16 * SYM_SCALE.source;
    beside([`${txName(project, b.id) ?? 'TRANSFORMER'} · ${b.sourceKva} kVA`, `${kv} / ${+(boardVoltageV(project, b.id) / 1000).toFixed(3)} kV · ${b.vectorGroup ?? 'Dyn11'} · ${b.sourceImpedancePct ?? '—'}% Z`, b.rmu?.trim() ? `from ${b.rmu.trim()}` : `from ${kv} kV supply`, ...[transformerNote(project, b) ?? []].flat()]);
  } else {
    const sp = supplyPoint(project, b, true);
    if (sp?.mode === 'source') out.push(sourceSymSvg(sp.kind, n(x), SRC_Y, SRC_R));
    else { lead = SRC_Y + 10; out.push(head(x, lead, 'd')); }
    if (sp) beside([sp.title, ...sp.lines.slice(0, 3)]);
  }
  const F1 = Math.max(95, lead + 27);

  // In the frame: the changeover switch, or the incomer with what it carries.
  const { spd, ...items } = { ...incomerItems(project, b) };
  const inc = incomerTexts(project, b), ir = b.protection?.irSetting ?? b.supply?.irSetting;
  const set = (v?: number) => (v ? ` · SET ${v.toFixed(2)}` : '');
  const icu = inc?.icu ?? (inc && b.incomerBreaker?.icuKa ? `${b.incomerBreaker.icuKa} kA` : '');
  const second = (kA: string, v?: number) => `${kA}${set(v)}`.replace(/^ · /, '');
  let end = F1 + 6;
  const ats = gen && !locked ? atsOf(project, b) : undefined;
  if (ats) {
    const y = F1 + 75, half = 16 * ATS_SCALE;
    out.push(line(x, lead, x, y - half), symSvg('ats', x, y, ATS_SCALE), ...atsSides(x, y - half - 7));
    atsLines(ats).forEach((t, i) => out.push(text(x + ATS_GEN_DX + 28, y - 4 + i * 11, t, 9, !i)));
    out.push(`<path class="ln" d="M${n(x + ATS_GEN_DX)} ${n(y - half)}V${F1 + 31}H${n(genX)}V${SRC_Y + SRC_R}" fill="none" stroke="#000" stroke-width="1.2"/>`);
    end = y + half;
  } else out.push(line(x, lead, x, end));
  const shown = items.amps || items.lamps || items.volts || items.pmu || items.meter || items.trips.length || items.relays.length;
  const mains = k ? { withdrawable: k.mains.drawOut, lines: [`${k.mains.ratingA ?? '—'} A 4P ${k.mains.device}`, second(k.mains.icuKa ? `${k.mains.icuKa} kA` : '', k.mains.irSetting)] }
    : inc ? { withdrawable: incomerDeviceOf(b) === 'ACB', lines: [inc.device, second(icu, ir)] } : undefined;
  const from = end;
  if (mains || shown) end = incomer(out, x, from, -1, mains, items);
  let linesFrom = end; // the incomer lines, on to the busbar
  if (k) {
    out.push(line(genX, SRC_Y + SRC_R, genX, from), text(x - 7, F1 - 7, 'NORMAL SUPPLY', 8, true, 'end'), text(genX + 7, F1 - 7, 'EMERGENCY SUPPLY', 8, true));
    end = Math.max(end, incomer(out, genX, from, 1, { withdrawable: k.generator.drawOut, lines: [breakerLines(k.generator)[0].replace('A', ' A 4P ') + k.generator.device, second(k.generator.icuKa ? `${k.generator.icuKa} kA` : '', k.generator.irSetting)] }, items));
    const mid = (x + genX) / 2, ly = from + 42;
    linesFrom = end;
    end = Math.max(end, ly + 30); // the busbar clear of the interlock's text when the incomers show nothing more
    out.push(`<path class="ln" d="M${n(x + 5)} ${from + 24}L${n(x + 36)} ${ly}H${n(mid - 6)}M${n(mid + 6)} ${ly}H${n(genX - 36)}L${n(genX - 5)} ${from + 24}" fill="none" stroke="#000" stroke-width="0.9"/>`,
      symSvg('interlock', mid, ly, 1), text(mid, ly + 24, 'ELECTRO-MECHANICAL', 9, true, 'middle'), text(mid, ly + 36, 'INTERLOCK', 9, true, 'middle'));
  }
  if (gen) out.push(...generatorAt(genX, SRC_Y, genTexts(project, b), 'd'));

  // The rows.
  const more = o.valuesOf ? Math.max(0, ...ways.ways.map((e) => (e.kind === 'feeder' ? o.valuesOf!(e.feeder).length : 0))) : 0;
  const under = gap + 64 + (4 + more) * 11, linkX = W - 14, frameW = W - 32;
  const sm = panelSummary(project, b), bus = busbarLines(b), isc = boardSummary(project, b).faultKA;
  const nos = (r: Way[]) => r.flatMap((w) => (w.no ? [w.no] : []));
  let F = F1, H = 0;
  rows.forEach((r, i) => {
    const B = Math.ceil(i ? F + 60 : Math.max(end + 24, F + 76)), foot = Math.ceil(B + Math.max(40, ...r.map((w) => w.reach)) + 6);
    if (!i) for (const at of k ? [x, genX] : [x]) out.push(line(at, at === x && !mains && !shown ? from : Math.min(linesFrom, B), at, B));
    out.push(`<rect class="frame-ln" x="0.6" y="${n(F)}" width="${n(frameW)}" height="${n(foot - F)}" fill="none" stroke="#000" stroke-width="1.2" stroke-dasharray="2 4.4" data-frame="${esc(b.id)}"/>`);
    out.push(line(BUS_X, B, busEnd, B, 3.6, '', 'bus'));
    r.forEach((w, j) => w.draw(BUS_X + FIRST + step * j, foot, B));
    if (!i) {
      const idW = textWidth(b.id, 14, true) + 10, tw = x - BUS_X - (shown ? 170 : 110);
      out.push(text(BUS_X, F + 27, b.id, 14, true), text(BUS_X + idW, F + 27, cut([bus && `${bus[0]} ${bus[1].replace('BUSBAR', 'busbar')}`, Number.isFinite(isc) && `Isc ${isc.toFixed(1)} kA`].filter(Boolean).join(' · '), tw - idW, 9), 9));
      out.push(text(BUS_X, F + 40, cut([`TCL ${fmtFixed(sm.tclKw, 2)} kW`, `MD ${fmtFixed(sm.mdlKw, 2)} kW`, ...(sm.aggregateKw === undefined ? [] : [`Aggregate MD ${fmtFixed(sm.aggregateKw, 2)} kW`]), boardLocation(project, b)].filter(Boolean).join(' · '), tw, 9), 9));
      if (spd) { const sx = busEnd - 100; out.push(line(sx, B, sx, B - 10), symSvg('spd', sx, B - 22.8, 0.8, true), text(sx + 12, B - 20, `SPD ${spd}`, 9)); }
      anchors.set(b.id, { x: 0, y: F, w: frameW, h: foot - F });
    } else {
      const no = nos(r), name = [no.length && (no.length > 1 ? `ways ${no[0]} to ${no[no.length - 1]}` : `way ${no[0]}`), r.length > no.length && (no.length ? 'spares' : 'spare ways')].filter(Boolean).join(' and '), title = `${b.id}, ${name}`;
      out.push(text(BUS_X, F + 26, title, 12, true), text(BUS_X + textWidth(title, 12, true) + 14, F + 26, `the same ${b.ratedCurrentA ? `${b.ratedCurrentA} A ` : ''}busbar`, 9));
    }
    H = foot + under;
    const next = rows[i + 1];
    if (!next) return;
    // The dashed link round to the next row, an arrow on each leg.
    const ym = H + 26, to = nos(next)[0], last = nos(r).slice(-1)[0], B2 = ym + 38 + 60;
    out.push(line(busEnd, B, linkX, B, 1.2, DASH), line(linkX, B, linkX, ym, 1.2, DASH), line(linkX, ym, 12, ym, 1.2, DASH), line(12, ym, 12, B2, 1.2, DASH), line(12, B2, BUS_X, B2));
    out.push(head(linkX, (B + ym) / 2, 'd'), head(W / 2, ym, 'l'), head(12, ym + 30, 'd'));
    out.push(text(linkX - 10, ym - 8, `${b.id} BUSBAR CONTINUES TO ${to ? `WAY ${to}` : 'THE SPARE WAYS'}`.toUpperCase(), 10, true, 'end'), text(24, ym + 18, `${b.id} BUSBAR${last ? ` FROM WAY ${last}` : ', SPARE WAYS'}`.toUpperCase(), 10, true));
    F = ym + 38;
  });
  H = Math.ceil(H);
  return { svg: sheetSvg(W, H, out.join('') + sheetMarks(anchors, W, o)), w: W, h: H, rows: rows.length, fits: W <= o.width && H <= o.height };
}
