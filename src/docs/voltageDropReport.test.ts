import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { islandSample } from '../model/islandSample';
import { riserVd } from '../calc/busbar';
import { vdCandidates, vdRow, vdRows } from '../calc/voltageDrop';
import { parseNumber } from '../components/EditCell';
import { buildVdReportHtml, VD_HEADERS, vdCells } from './voltageDropReport';

describe('voltage drop report', () => {
  const rows = vdRows(sampleProject, vdCandidates(sampleProject).map((f) => f.id));

  it('has one section per panel, with from / to and no final circuits', () => {
    const html = buildVdReportHtml(sampleProject, rows, 'Entire system');
    for (const id of ['MDB-1', 'SMDB-GF', 'SMDB-FF', 'MCC-1']) expect(html).toMatch(new RegExp(`<h2[^>]*>(?:<a class="dest"[^>]*></a>)?${id} – `));
    expect(html).not.toMatch(/<h2[^>]*>(?:<a class="dest"[^>]*><\/a>)?DB-GF1/);
    expect(html).not.toContain('DB-GF1-R1');
    expect(html).toContain('<td>Water pump</td>');
  });

  it('gives every row a value for every column', () => {
    for (const r of rows) expect(vdCells(r)).toHaveLength(VD_HEADERS.length);
  });

  it('escapes names typed into the table', () => {
    const p = { ...sampleProject, feeders: sampleProject.feeders.map((f) => (f.id === 'MCC-WP' ? { ...f, name: 'AHU <1> & "2"' } : f)) };
    const html = buildVdReportHtml(p, vdRows(p, ['MCC-WP']), 'x');
    expect(html).toContain('AHU &lt;1&gt; &amp; &quot;2&quot;');
  });
});

describe('voltage drop report page 1', () => {
  const rows = vdRows(sampleProject, vdCandidates(sampleProject).map((f) => f.id));
  const html = buildVdReportHtml({ ...sampleProject, vdReportDocNo: 'VD-001' }, rows, 'Entire system');

  it('is black and white with page numbers and its own document number', () => {
    const colours = [...new Set(html.match(/#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/gi) ?? [])];
    const grey = (h: string) => { const x = h.length === 4 ? h.slice(1).split('').map((c) => c + c) : [h.slice(1, 3), h.slice(3, 5), h.slice(5, 7)]; return x.every((c) => c.toLowerCase() === x[0].toLowerCase()); };
    expect(colours.filter((c) => !grey(c))).toEqual([]);
    expect(html).toContain('counter(pages)');
    expect(html).toContain('VD-001');
  });

  it('leaves out From panel, a single limit and empty columns per panel (Motor start only on panels with motors)', () => {
    const tables = html.split('<table class="grid vd">').slice(1).map((t) => t.slice(0, t.indexOf('</thead>')));
    expect(tables.length).toBeGreaterThan(0);
    for (const t of tables) {
      expect(t).not.toContain('From panel');
      if (new Set(rows.map((r) => r.limitPct)).size === 1) expect(t).not.toContain('Limit (%)');
      expect(t).toContain('Total Vd (%)');
    }
    const panelHead = (id: string) => {
      const i = html.indexOf(`id="vd-${id}"`);
      const s = html.indexOf('<table class="grid vd">', i);
      return html.slice(s, html.indexOf('</thead>', s));
    };
    expect(panelHead('MDB-1')).not.toContain('Motor start (%)');
    expect(panelHead('SMDB-GF')).not.toContain('Motor start (%)');
    expect(panelHead('MCC-1')).toContain('Motor start (%)');
    expect(html).not.toContain('LV Design Studio');
  });

  it('shows 10 cables needing attention on page 1 and lists every one after the summary', () => {
    const p = { ...sampleProject, vdLimitPct: 0.01 };
    const rows = vdRows(p, vdCandidates(p).map((f) => f.id));
    const tight = buildVdReportHtml(p, rows, 'x');
    const n = Number(tight.match(/Needs attention \((\d+)\)/)?.[1]);
    expect(n).toBeGreaterThan(10);
    expect(tight).toContain(`…and ${n - 10} more`);
    const all = tight.match(/<h2>Items needing attention \(all (\d+)\)<\/h2>[\s\S]*?<\/table>/);
    expect(Number(all?.[1])).toBe(n);
    for (const r of rows.filter((x) => x.status !== 'ok')) expect(all![0]).toContain(`<td>${r.feeder.id}</td>`);
    // Rule 4: FAIL is boxed with statusSpan in both summary and panel tables.
    expect(tight).toContain('<td class="bad c"><span class="st">FAIL</span></td>');
    // Rule 2: mV/A/m prints 2 decimals for >= 1.0 and 3 decimals only for < 1.0.
    const mvCol = VD_HEADERS.indexOf('mV/A/m');
    for (const r of rows) {
      const mv = vdCells(r)[mvCol];
      if (r.mvPerAm >= 1) expect(mv).toMatch(/^\d+\.\d{2}$/);
      else expect(mv).toMatch(/^0\.\d{3}$/);
    }
  });
});

describe('typed numbers', () => {
  it('accepts plain numbers, a decimal point or comma', () => {
    expect([parseNumber('45'), parseNumber('0.85'), parseNumber('.5'), parseNumber('2,5'), parseNumber(' 12 '), parseNumber('12.')]).toEqual([45, 0.85, 0.5, 2.5, 12, 12]);
  });
  it('rejects anything else', () => {
    expect([parseNumber(''), parseNumber('abc'), parseNumber('1.2.3'), parseNumber('-4'), parseNumber('1e3')]).toEqual([null, null, null, null, null]);
  });
});

describe('voltage drop report defect fixes (VD1, VD3, VD4, VD5, VD15, VD16)', () => {
  it('VD1 & VD16: missing cable length prints — (never NaN), shows DATA REQUIRED, and sorts first among failures', () => {
    const p = {
      ...sampleProject,
      vdLimitPct: 0.5,
      feeders: sampleProject.feeders.map((f) => (f.id === 'DB-EV' ? { ...f, lengthM: NaN } : f))
    };
    const rows = vdRows(p, vdCandidates(p).map((f) => f.id));
    const ev = rows.find((r) => r.feeder.id === 'DB-EV')!;
    const cells = vdCells(ev);
    expect(cells[VD_HEADERS.indexOf('Length (m)')]).toBe('—');
    expect(cells[VD_HEADERS.indexOf('Vd (V)')]).toBe('—');
    expect(cells[VD_HEADERS.indexOf('Vd (%)')]).toBe('—');
    expect(cells[VD_HEADERS.indexOf('Result')]).toBe('DATA REQUIRED');
    expect(cells.join(' ')).not.toContain('NaN');

    const html = buildVdReportHtml(p, rows, 'Entire system');
    expect(html).not.toContain('NaN');
    const attn = html.match(/Needs attention \(\d+\)<\/b><table class="grid">([\s\S]*?)<\/table>/)?.[1] ?? '';
    const firstRow = attn.match(/<tr><td>([^<]+)<\/td>[\s\S]*?<\/tr>/)?.[0] ?? '';
    expect(firstRow).toContain('<td>DB-EV</td>');
    expect(firstRow).toContain('DATA REQUIRED');
  });

  it('VD3: generation circuits are excluded from load tables and printed in the voltage rise section', () => {
    const rows = vdRows(sampleProject, vdCandidates(sampleProject).map((f) => f.id));
    expect(rows.some((r) => r.feeder.id === 'DB-PV')).toBe(false);
    const html = buildVdReportHtml(sampleProject, rows, 'Entire system');
    const mdbTable = html.split('<h2 id="vd-MDB-1">')[1].split('<h2 ')[0];
    expect(mdbTable).not.toContain('DB-PV');
    expect(html).toContain('<h2>Voltage rise (generation)</h2>');
    expect(html).toContain('DB-PV');
    expect(html).toContain('+0.55');
  });

  it('VD4: fractional cable lengths print with one decimal instead of rounding to whole metres', () => {
    const p = islandSample('A');
    const c4b = vdRow(p, p.feeders.find((f) => f.id === 'C4B')!);
    const c4c = vdRow(p, p.feeders.find((f) => f.id === 'C4C')!);
    const lenIdx = VD_HEADERS.indexOf('Length (m)');
    expect(vdCells(c4b)[lenIdx]).toBe('9.5');
    expect(vdCells(c4c)[lenIdx]).toBe('5.5');
  });

  it('VD5: header is Cable / busduct; busducts, in-line transformers and aluminium cables are labelled accurately with tx regulation included', () => {
    expect(VD_HEADERS).toContain('Cable / busduct');
    expect(VD_HEADERS).not.toContain('Cable (Cu)');
    const p = islandSample('A');
    const rows = vdRows(p, vdCandidates(p).map((f) => f.id));
    const col = (h: string) => VD_HEADERS.indexOf(h);
    const w0 = vdCells(rows.find((r) => r.feeder.id === 'W0')!);
    const tu1 = vdCells(rows.find((r) => r.feeder.id === 'TU1')!);
    const t1 = vdCells(rows.find((r) => r.feeder.id === 'T1')!);
    const c1 = vdCells(rows.find((r) => r.feeder.id === 'C1')!);
    const c2 = vdCells(rows.find((r) => r.feeder.id === 'C2')!);
    expect(w0[col('Cable / busduct')]).toBe('Busduct 5000 A');
    expect(tu1[col('Cable / busduct')]).toBe('Tx 3150 kVA, 6% Z');
    expect(tu1[col('Length (m)')]).toBe('—');
    expect(tu1[col('mV/A/m')]).toBe('—');
    expect(Number(tu1[col('Vd (%)')])).toBeGreaterThan(0);
    expect(tu1[col('Total Vd (%)')]).toBe(c1[col('Upstream (%)')]);
    expect(t1[col('Cable / busduct')]).toBe('Tx 1000 kVA, 6% Z');
    expect(Number(t1[col('Vd (%)')])).toBeGreaterThan(0);
    expect(t1[col('Total Vd (%)')]).toBe(c2[col('Upstream (%)')]);

    const pAl = {
      ...sampleProject,
      cableDataByType: true,
      feeders: sampleProject.feeders.map((f) => (f.id === 'DB-EV' ? { ...f, cableType: 'AL/XLPE/SWA/PVC' } : f))
    };
    const evAl = vdCells(vdRow(pAl, pAl.feeders.find((f) => f.id === 'DB-EV')!));
    expect(evAl[col('Cable / busduct')]).toBe('4C × 25 mm² (Al)');
  });

  it('VD15: Design basis states motor-start limit when motors exist and per-board voltages on multi-voltage networks', () => {
    const sampleRows = vdRows(sampleProject, vdCandidates(sampleProject).map((f) => f.id));
    const sampleHtml = buildVdReportHtml(sampleProject, sampleRows, 'Entire system');
    expect(sampleHtml).toContain('motor starting limit 10 %');

    const island = islandSample('A');
    const islandRows = vdRows(island, vdCandidates(island).map((f) => f.id));
    const islandHtml = buildVdReportHtml(island, islandRows, 'Entire system');
    expect(islandHtml).toContain('11 kV / 400 V');
    expect(islandHtml).toContain("each board's line voltage");
    expect(islandHtml).not.toContain('% of 400 V');
  });

  it('VD16: oversized busbar riser (noType) omits z = 0.000 mΩ/m and empty table', () => {
    const main = sampleProject.boards.find((b) => !b.upstreamId)!;
    const riser = { id: 'R1', name: 'R1', sourceBoardId: main.id, material: 'cu' as const, feedM: 20, floorHeightM: 3.6, offsetFloors: 0, elementM: 3, elbows: 0, floors: [{ id: 'F1', name: 'L1', kw: 100, pf: 0.9 }] };
    const p = { ...sampleProject, busbarData: { cu: [], al: [] }, busRisers: [riser] };
    const v = riserVd(p, riser);
    const html = buildVdReportHtml(p, [], 'All', [v]);
    expect(html).not.toContain('z = 0.000 mΩ/m');
    expect(html).not.toContain('<th>Section</th>');
    expect(html).toContain('Not calculated');
  });
});
