import { cellName, STYLE, type SheetEdit, type SheetModel } from '../../docs/sheet';
import { essentialState, rowFigures, setEssentialAll, typeTotals, validPf, type LaColumnKey, type LaGroup, type LaGroupRow, type LaUnitType } from '../../calc/loadGroups';

/** The columns of a group sheet, in order; the item sheet is one grid row per item under the group's own row. */
export type GridKey = 'item' | 'desc' | 'area' | 'density' | 'unit' | 'kw' | 'pf' | 'kva' | 'uf' | 'dem' | 'df' | 'div' | 'tot' | 'ess' | 'essKva' | 'rem';

const f2 = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n3 = (v: number) => String(+v.toFixed(3));
export const UNITS = ['W/m²', 'kW'];
export const ESS_CHOICES = ['No', '25 %', '50 %', '75 %', '100 %'];

const SPEC: Record<GridKey, { title: string; width: number; left?: boolean; source?: string[] }> = {
  item: { title: 'Item', width: 46 }, desc: { title: 'Description', width: 190, left: true }, area: { title: 'Area m²', width: 70 },
  density: { title: 'Load density', width: 70 }, unit: { title: 'Unit', width: 70, source: UNITS }, kw: { title: 'Total power kW', width: 80 },
  pf: { title: 'Power factor', width: 70 }, kva: { title: 'Total power kVA', width: 80 }, uf: { title: 'Demand factor', width: 70 },
  dem: { title: 'Demanded kVA', width: 80 }, df: { title: 'Diversity factor', width: 70 }, div: { title: 'Diversified kVA', width: 80 },
  tot: { title: 'Total diversified kVA', width: 90 }, ess: { title: 'Essential load (% on generator)', width: 110, source: ESS_CHOICES },
  essKva: { title: 'Essential kVA', width: 80 }, rem: { title: 'Remarks', width: 150, left: true }
};

export function gridKeys(hide: LaColumnKey[]): GridKey[] {
  const v = (k: LaColumnKey) => !hide.includes(k);
  return ['item', 'desc', ...(v('area') ? ['area', 'density', 'unit'] as GridKey[] : []), 'kw', ...(v('pf') ? ['pf'] as GridKey[] : []), ...(v('kva') ? ['kva'] as GridKey[] : []),
    ...(v('uf') ? ['uf'] as GridKey[] : []), 'dem', ...(v('df') ? ['df'] as GridKey[] : []), 'div', 'tot', ...(v('ess') ? ['ess', 'essKva'] as GridKey[] : []), ...(v('rem') ? ['rem'] as GridKey[] : [])];
}

export const essLabel = (pct: number | undefined) => (pct ? `${+pct.toFixed(1)} %` : 'No');

/** One grid for the selected unit type of a group: row 0 holds the group's own values, then one row per item. */
export function itemModel(g: LaGroup, type: LaUnitType, letter: string, keys: GridKey[]): SheetModel {
  const tt = typeTotals(type, g);
  const ess = essentialState(g);
  const rows: (string | number)[][] = [];
  const styles: Record<string, string> = {};
  const put = (y: number, x: number, s: string) => { styles[cellName(x, y)] = s; };
  rows.push(keys.map((k) => {
    switch (k) {
      case 'item': return letter;
      case 'desc': return `${g.name.toUpperCase()} — group values`;
      case 'pf': return n3(g.pf); case 'uf': return n3(g.uf); case 'df': return n3(g.df);
      case 'ess': return ess === 'all' ? '100 %' : ess === 'mixed' ? 'Mixed' : 'No';
      default: return '';
    }
  }));
  keys.forEach((k, x) => { if (k === 'item' || k === 'desc') put(0, x, STYLE.label); else if (!['pf', 'uf', 'df', 'ess'].includes(k)) put(0, x, STYLE.label); });
  type.rows.forEach((row, i) => {
    const f = rowFigures(row, g);
    const y = i + 1;
    const byDensity = row.density !== undefined;
    rows.push(keys.map((k, x) => {
      switch (k) {
        case 'item': put(y, x, STYLE.calc); return `${letter}.${i + 1}`;
        case 'desc': return row.label;
        case 'area': if (!byDensity) put(y, x, STYLE.muted); return byDensity ? n3(row.area ?? 0) : '';
        case 'density': if (!byDensity) put(y, x, STYLE.muted); return byDensity ? n3(row.density ?? 0) : '';
        case 'unit': return byDensity ? 'W/m²' : 'kW';
        case 'kw': if (byDensity) put(y, x, STYLE.calc); return byDensity ? f2(f.kw) : n3(row.kw ?? 0);
        case 'pf': return n3(f.pf); case 'uf': return n3(f.uf); case 'df': return n3(f.df);
        case 'kva': put(y, x, STYLE.calc); return f2(f.kva);
        case 'dem': put(y, x, STYLE.calc); return f2(f.demandKva);
        case 'div': put(y, x, STYLE.calc); return f2(f.diversifiedKva);
        case 'tot': put(y, x, STYLE.calc); return i === 0 ? f2(tt.diversifiedKva) : '';
        case 'ess': return essLabel(row.essentialPct);
        case 'essKva': put(y, x, STYLE.calc); return row.essentialPct ? f2(f.essentialKva) : '';
        case 'rem': return row.remarks ?? '';
      }
    }));
  });
  const merges: Record<string, [number, number]> = {};
  const tx = keys.indexOf('tot');
  if (type.rows.length > 1) merges[cellName(tx, 1)] = [1, type.rows.length];
  return {
    cols: keys.map((k) => ({ title: SPEC[k].title, width: SPEC[k].width, input: true, align: SPEC[k].left ? 'left' as const : 'center' as const, source: SPEC[k].source })),
    data: rows, merges, groups: [{ title: '', colspan: keys.length }], styles, shape: `${g.id}:${type.id}:${keys.join()}:${type.rows.length}`,
    editable: (y, x) => {
      const k = keys[x];
      if (y === 0) return k === 'pf' || k === 'uf' || k === 'df' || k === 'ess';
      const byDensity = type.rows[y - 1]?.density !== undefined;
      if (k === 'item' || k === 'kva' || k === 'dem' || k === 'div' || k === 'tot' || k === 'essKva') return false;
      if (k === 'area' || k === 'density') return byDensity;
      if (k === 'kw') return !byDensity;
      return true;
    }
  };
}

const num = (v: string): number | null => { const t = v.trim().replace(',', '.'); return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null; };

/** Applies typed grid edits to the group; the messages are for values that do not fit. An empty power factor,
 * demand factor or diversity factor on an item goes back to the group's. */
export function applyItemEdits(g: LaGroup, typeId: string, keys: GridKey[], edits: SheetEdit[]): { group: LaGroup; rejected: string[] } {
  let group = g;
  const rejected: string[] = [];
  for (const e of edits) {
    const k = keys[e.x];
    const v = String(e.value);
    const rowIdx = e.y - 1;
    const setRow = (fn: (r: LaGroupRow) => LaGroupRow) => { group = { ...group, types: group.types.map((t) => (t.id !== typeId ? t : { ...t, rows: t.rows.map((r, i) => (i === rowIdx ? fn(r) : r)) })) }; };
    const bad = (what: string) => rejected.push(`${what}: “${v}”`);
    if (e.y === 0) {
      if (k === 'ess') {
        if (v === 'Mixed') continue;
        const pct = v === 'No' ? 0 : num(v.replace('%', ''));
        if (pct === null || pct < 0 || pct > 100) bad('Essential share must be 0 to 100 %'); else group = setEssentialAll(group, pct);
        continue;
      }
      const n = num(v);
      if (k === 'pf') { if (n === null || validPf(n) !== n) bad('Power factor must be above 0 and at most 1'); else group = { ...group, pf: n }; }
      else if ((k === 'uf' || k === 'df')) { if (n === null || n < 0 || n > 1) bad(`${k === 'uf' ? 'Demand' : 'Diversity'} factor must be 0 to 1`); else group = { ...group, [k]: n }; }
      continue;
    }
    if (k === 'desc') { setRow((r) => ({ ...r, label: v.trim() || r.label })); continue; }
    if (k === 'rem') { setRow((r) => ({ ...r, remarks: v.trim() || undefined })); continue; }
    if (k === 'unit') {
      setRow((r) => {
        const { area: _a, density: _d, kw: _k, ...rest } = r;
        if (v === 'W/m²') return { ...rest, area: r.area ?? 0, density: r.density ?? 0 };
        return { ...rest, kw: +rowFigures(r, group).kw.toFixed(3) };
      });
      continue;
    }
    if (k === 'ess') {
      const pct = v === 'No' ? 0 : num(v.replace('%', ''));
      if (pct === null || pct < 0 || pct > 100) bad('Essential share must be 0 to 100 %'); else setRow((r) => ({ ...r, essentialPct: pct > 0 ? pct : undefined }));
      continue;
    }
    if (k === 'pf' || k === 'uf' || k === 'df') {
      if (v.trim() === '') { setRow((r) => { const { [k]: _gone, ...rest } = r; return rest; }); continue; }
      const n = num(v);
      const ok = n !== null && (k === 'pf' ? n > 0 && n <= 1 : n >= 0 && n <= 1);
      if (!ok) bad(k === 'pf' ? 'Power factor must be above 0 and at most 1' : `${k === 'uf' ? 'Demand' : 'Diversity'} factor must be 0 to 1`);
      else setRow((r) => ({ ...r, [k]: n }));
      continue;
    }
    if (k === 'area' || k === 'density' || k === 'kw') {
      const n = v.trim() === '' ? 0 : num(v);
      if (n === null || n < 0) bad(`${SPEC[k].title} must be a number of 0 or more`); else setRow((r) => ({ ...r, [k]: n }));
    }
  }
  return { group, rejected };
}
