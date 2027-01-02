import ExcelJS from 'exceljs';
import { Packer } from 'docx';
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { LpsInputs } from '../calc/lightningProtection';
import type { Project } from '../types';
import { buildLightningReportHtml, lightningLayoutSvg, lightningReportBlocks, LPS_SECTIONS } from './lightningReport';
import { buildLightningDocx } from './lightningWord';
import { buildLightningWorkbook } from './lightningWorkbook';
import { eseRadiusM, lightningProtection } from '../calc/lightningProtection';
import { evaluateSheet } from '../calc/sheetFormula';
import { RISK_NOTE, type RiskInputs } from '../calc/lightningRisk';

const lightning: LpsInputs = {
  lengthM: 40, widthM: 25, heightM: 18, method: 'mesh', lpsClass: 'II', riskRef: 'RA-01', meshM: 10, sphereRadiusM: 30, downSpacingM: 10,
  rodHeightM: 3, angleDeg: 45, eseMastM: 5, eseDeltaTUs: 60, eseDownPerTerminal: 2, earthPitPerDown: true
};
const project: Project = { ...sampleProject, lightning };
const isGrey = (h: string) => {
  const x = h.length === 4 ? h.slice(1).split('').map((c) => c + c) : [h.slice(1, 3), h.slice(3, 5), h.slice(5, 7)];
  return x.every((c) => c.toLowerCase() === x[0].toLowerCase());
};

describe('lightning protection report', () => {
  it('has the eight sections, in order, and only the ones asked for', () => {
    expect(lightningReportBlocks(project, lightning).map((b) => b.key)).toEqual(LPS_SECTIONS.map((s) => s.key).filter((x) => x !== 'risk'));
    expect(lightningReportBlocks(project, lightning, ['checks', 'inputs']).map((b) => b.key)).toEqual(['inputs', 'checks']);
  });

  it('shows entries for the selected method (missing as Not entered) and hides unselected-method rows', () => {
    const meshPairs = new Map(lightningReportBlocks(project, { ...lightning, meshM: undefined }, ['inputs'])[0].pairs);
    expect(meshPairs.get('Mesh size')).toBe('Not entered');
    expect(meshPairs.get('Protection class')).toBe('Class II');
    expect(meshPairs.has('Rolling sphere radius')).toBe(false);
    expect(meshPairs.has('ESE advance time ΔT')).toBe(false);
    const spherePairs = new Map(lightningReportBlocks(project, { ...lightning, method: 'sphere', sphereRadiusM: undefined }, ['inputs'])[0].pairs);
    expect(spherePairs.get('Rolling sphere radius')).toBe('Not entered');
    expect(spherePairs.has('Mesh size')).toBe(false);
  });

  it('replaces an all-Not-set surge protection table with a concise note', () => {
    const noSpd = lightningReportBlocks(project, lightning, ['surge'])[0];
    expect(noSpd.table).toBeUndefined();
    expect(noSpd.notes).toEqual(['SPD not assigned on any board.']);
    const withSpd = lightningReportBlocks({ ...project, boards: project.boards.map((b, i) => (i ? b : { ...b, spd: 'T1+2' })) }, lightning, ['surge'])[0];
    expect(withSpd.table?.rows.length).toBe(project.boards.length);
  });

  it('the methods table carries the working and DATA REQUIRED', () => {
    const rows = lightningReportBlocks(project, { ...lightning, eseDeltaTUs: undefined }, ['methods'])[0].table!.rows;
    expect(rows[0][0]).toBe('Mesh on flat roof (selected)');
    expect(rows[2][3]).toContain('2 · √(2rh − h²)');
    expect(rows[3][4]).toBe('DATA REQUIRED');
  });

  it('PDF sheet: black-and-white, escaped, with the roof layout drawing', () => {
    const html = buildLightningReportHtml({ ...project, name: 'Tower <A>' });
    expect(html).toContain('Tower &lt;A&gt;');
    expect(html).toContain('<svg');
    expect(html).toContain('not an IEC 62305 method');
    expect(html).toContain('counter(pages)');
    expect(html).toContain('<thead>');
    expect(html.match(/#[0-9a-f]{3,6}/gi)!.every(isGrey)).toBe(true);
    expect(buildLightningReportHtml(project, ['inputs'])).not.toContain('<svg');
  });

  it('roof layout drawing: 14 down conductors, 5 runs inside the edge', () => {
    const svg = lightningLayoutSvg(lightning, lightningProtection(lightning));
    expect(svg.match(/<circle /g)!.length).toBe(14 + 1); // + legend
    expect(svg.match(/<line /g)!.length).toBe(5 + 1);
    expect(lightningLayoutSvg({ ...lightning, widthM: 0 }, lightningProtection({ ...lightning, widthM: 0 }))).toBe('');
  });

  it('ESE: the roof conductor is in the quantities and one down conductor is flagged', () => {
    const one = lightningReportBlocks(project, { ...lightning, method: 'ese', eseDownPerTerminal: 1 }, ['layout', 'down', 'quantities', 'checks']);
    expect(one[0].notes![0]).toContain('1 down conductor at a corner. The roof conductors from the masts are measured but not drawn.');
    expect(new Map(one[1].pairs).get('Down conductors')).toBe('1');
    expect(one[2].table!.rows[0]).toEqual(['Roof conductor', '32.5', 'm']);
    expect(one[3].table!.rows.some((r) => r[1].startsWith('Only one down conductor'))).toBe(true);
  });

  it('a project with no study still gives a sheet that says what is missing', () => {
    const html = buildLightningReportHtml(sampleProject);
    expect(html).toContain('Not entered');
    expect(html).toContain('Building size not set');
  });
});

describe('lightning protection workbook', () => {
  const cell = (ws: ExcelJS.Worksheet, label: string) => {
    let out: ExcelJS.Cell | undefined;
    ws.eachRow((row) => { if (row.getCell(1).value === label && !out) out = row.getCell(2); });
    return out!;
  };

  it('keeps live formulas with the app\'s results, and reads back', async () => {
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(await buildLightningWorkbook(project).xlsx.writeBuffer());
    const inp = back.getWorksheet('Inputs')!, calc = back.getWorksheet('Calculation')!;
    expect(inp.getCell('B5').value).toBe(40);
    expect(inp.getCell('B11').value).toBe(10);
    expect(inp.getCell('B19').value).toBe('Yes');
    expect(cell(calc, 'Perimeter').value).toMatchObject({ formula: expect.stringContaining('2*(Inputs!$B$5+Inputs!$B$6)'), result: 130 });
    expect(cell(calc, 'Roof conductor').value).toMatchObject({ result: 285 });
    expect(cell(calc, 'Largest bay diagonal').value).toMatchObject({ result: 26.15 });
    expect(cell(calc, 'Protection radius Rp').value).toMatchObject({ result: 86.46 });
    expect(cell(calc, 'Down conductors').value).toMatchObject({ result: 14 });
    expect(cell(calc, 'Earth pits').value).toMatchObject({ result: 14 });
  });

  it('roof conductor for rods by angle, and ESE: live for one mast with corner down conductors', () => {
    const rows: [ExcelJS.CellValue, ExcelJS.CellValue][] = [];
    buildLightningWorkbook(project).getWorksheet('Calculation')!.eachRow((row) => rows.push([row.getCell(1).value, row.getCell(2).value]));
    const roofs = rows.filter(([a]) => a === 'Roof conductor').map(([, v]) => v);
    expect(roofs[1]).toMatchObject({ result: 620, formula: expect.stringContaining('Bay options') });
    expect(roofs[2]).toMatchObject({ result: 65, formula: expect.stringContaining('(Inputs!$B$5+Inputs!$B$6)/2') });
  });

  it('the Bay options sheet works out the same rods and terminals as the app', () => {
    for (const change of [{}, { lengthM: 150, widthM: 60, eseMastM: 3, sphereRadiusM: 28, eseDeltaTUs: 30 }, { lengthM: 30, widthM: 18, angleDeg: 62, eseDeltaTUs: 1, sphereRadiusM: 20 }, { lengthM: 12, widthM: 90, rodHeightM: 1.5, eseMastM: 2, eseDeltaTUs: 5 }]) {
      const i = { ...lightning, ...change }, wb = buildLightningWorkbook({ ...sampleProject, lightning: i }), calc = wb.getWorksheet('Calculation')!;
      const radius: Record<string, number> = {
        [cell(calc, 'Radius protected at roof level').address]: i.rodHeightM! * Math.tan((i.angleDeg! * Math.PI) / 180),
        [cell(calc, 'Protection radius Rp').address]: eseRadiusM(i.eseMastM!, i.sphereRadiusM!, i.eseDeltaTUs!)
      };
      // On one sheet, with the inputs and the two radii as numbers, for the app's own formula engine.
      const flat = (f: string) => '=' + f.replace(/'Bay options'!/g, '').replace(/Inputs!\$B\$5/g, `${i.lengthM}`).replace(/Inputs!\$B\$6/g, `${i.widthM}`)
        .replace(/(?:Calculation!)?\$B\$(\d+)(?![\d:])/g, (all, n) => (radius[`B${n}`] === undefined ? all : `${radius[`B${n}`]}`)).replace(/NA\(\)/g, '1/0');
      const cells: Record<string, string> = {}, saved: Record<string, ExcelJS.CellValue> = {};
      wb.getWorksheet('Bay options')!.eachRow((row, n) => { if (n > 3) row.eachCell((c) => {
        const v = c.value as ExcelJS.CellFormulaValue | number;
        cells[c.address] = typeof v === 'number' ? `${v}` : flat(v.formula);
        if (typeof v !== 'number') saved[c.address] = v.result as ExcelJS.CellValue;
      }); });
      const rods: ExcelJS.Row[] = [];
      calc.eachRow((row) => { if (row.getCell(1).value === 'Rods') rods.push(row); });
      cells.J1 = flat((rods[0].getCell(2).value as ExcelJS.CellFormulaValue).formula);
      cells.J2 = flat((cell(calc, 'Terminals').value as ExcelJS.CellFormulaValue).formula.replace(/^IFERROR\(IF\([^,]*,1,(.*)\),"DATA REQUIRED"\)$/, '$1'));
      const got = evaluateSheet(cells), r = lightningProtection(i), of = (id: string) => r.methods.find((m) => m.method === id)!.terminals;
      expect([got.J1.value, got.J2.value]).toEqual([of('angle'), of('ese')]);
      for (const [k, v] of Object.entries(saved)) {
        if (typeof v === 'number') expect(got[k].value, k).toBeCloseTo(v, 1); else expect(got[k].value ?? '', k).toBe('');
      }
    }
  });

  it('later formulas point at the right cells', () => {
    const calc = buildLightningWorkbook(project).getWorksheet('Calculation')!;
    const per = cell(calc, 'Perimeter').address, runs = cell(calc, 'Runs across the length').address;
    const f = (cell(calc, 'Roof conductor').value as ExcelJS.CellFormulaValue).formula;
    expect(f).toContain(per.replace(/([A-Z]+)(\d+)/, '$$$1$$$2'));
    expect(f).toContain(runs.replace(/([A-Z]+)(\d+)/, '$$$1$$$2'));
  });

  it('a blank input is left blank and its results say DATA REQUIRED', () => {
    const wb = buildLightningWorkbook({ ...sampleProject, lightning: { lengthM: 40, widthM: 25, heightM: 18, method: 'mesh' } });
    expect(wb.getWorksheet('Inputs')!.getCell('B11').value).toBeNull();
    expect(cell(wb.getWorksheet('Calculation')!, 'Roof conductor').value).toMatchObject({ result: 'DATA REQUIRED' });
    expect(cell(wb.getWorksheet('Calculation')!, 'Down conductors').value).toMatchObject({ result: 'DATA REQUIRED' });
  });
});

describe('lightning protection Word file', () => {
  it('packs to a .docx with the chosen sections', async () => {
    const buf = await Packer.toBuffer(buildLightningDocx(project, ['inputs', 'notes']));
    expect(buf.subarray(0, 2).toString()).toBe('PK');
    expect(buf.length).toBeGreaterThan(2000);
  });
});

describe('lightning risk assessment in the report', () => {
  // The 35 × 26 × 8.5 m villa of the engine's tests; every factor is the engineer's own entry.
  const risk: RiskInputs = { shape: 'rectangle', thunderDays: 40, strikeRatio: 1, locationFactor: 1, fireRisk: 0.02, fireProvisions: 0.5, specialHazard: 1, typicalLoss: 0.5,
    tolerableRisk: 1e-5, damageProbability: { none: 1, IV: 0.2, III: 0.1, II: 0.05, I: 0.02 }, sensitivity: 1.5 };
  const villa: LpsInputs = { ...lightning, lengthM: 35, widthM: 26, heightM: 8.5, risk };
  const p: Project = { ...sampleProject, lightning: villa };

  it('comes first, as three sections: inputs, working and the risk for each class', () => {
    const blocks = lightningReportBlocks(p, villa);
    expect(blocks.slice(0, 4).map((b) => b.key)).toEqual(['risk', 'risk', 'risk', 'inputs']);
    expect(new Map(blocks[0].pairs).get('Tolerable risk')).toBe('1 × 10⁻⁵ per year');
    expect(blocks[1].table!.rows[1]).toEqual(['Collection area', expect.stringContaining('35 × 26 + 6 × 8.5'), '6063.82 m²']);
    expect(blocks[2].table!.rows[3]).toEqual(['Class II (minimum)', '0.05', '6.06 × 10⁻⁶', 'PASS']);
    expect(blocks[2].notes).toEqual([expect.stringContaining('× 1.5 the minimum is Class II (9.1 × 10⁻⁶ per year)'), 'Minimum protection from this assessment: Class II.', expect.stringContaining('One risk component only')]);
    expect(lightningReportBlocks(p, villa, ['inputs']).map((b) => b.key)).toEqual(['inputs']);
  });

  it('carries the verification line and shows no source or standard number for the factors', () => {
    const blocks = lightningReportBlocks(p, villa, ['risk']);
    expect(blocks[0].notes).toEqual([RISK_NOTE]);
    expect(JSON.stringify(blocks)).not.toMatch(/IEC|NFC|62305/);
    expect(lightningReportBlocks(p, villa, ['notes'])[0].notes).toContain(RISK_NOTE);
  });

  it('a missing factor is Not entered and the result says DATA REQUIRED', () => {
    const blocks = lightningReportBlocks(p, { ...villa, risk: { ...risk, typicalLoss: undefined } }, ['risk', 'checks']);
    expect(new Map(blocks[0].pairs).get('Typical loss')).toBe('Not entered');
    expect(blocks[2].notes![0]).toBe('DATA REQUIRED: typical loss.');
    expect(blocks[3].table!.rows.some((r) => r[1].startsWith('Risk assessment: DATA REQUIRED'))).toBe(true);
  });

  it('PDF sheet: the collection area sketch, black-and-white', () => {
    const html = buildLightningReportHtml(p, ['risk']);
    expect(html.match(/<svg/g)!.length).toBe(1);
    expect(html).toContain('collection area 6,063.82 m²');
    expect(html.match(/#[0-9a-f]{3,6}/gi)!.every(isGrey)).toBe(true);
    expect(buildLightningReportHtml({ ...sampleProject, lightning: { ...villa, risk: { ...risk, shape: 'area', collectionAreaM2: 5000 } } }, ['risk'])).not.toContain('<svg');
  });

  it('workbook: a Risk assessment sheet with live formulas and the app\'s results; none without a risk assessment', async () => {
    expect(buildLightningWorkbook(project).getWorksheet('Risk assessment')).toBeUndefined();
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(await buildLightningWorkbook(p).xlsx.writeBuffer());
    const ws = back.getWorksheet('Risk assessment')!;
    const cell = (label: string, col = 2) => { let out: ExcelJS.Cell | undefined; ws.eachRow((row) => { if (row.getCell(1).value === label && !out) out = row.getCell(col); }); return out!; };
    expect(cell('Thunderstorm days').value).toBe(40);
    expect(cell('Building length').value).toMatchObject({ formula: 'IF(Inputs!$B$5="","",Inputs!$B$5)', result: 35 });
    expect((cell('Collection area').value as ExcelJS.CellFormulaValue).formula).toContain('$B$8*$B$9+6*$B$10*($B$8+$B$9)+9*PI()*$B$10^2');
    expect((cell('Collection area').value as ExcelJS.CellFormulaValue).result).toBeCloseTo(6063.82, 2);
    expect((cell('Direct strikes on building').value as ExcelJS.CellFormulaValue).result).toBeCloseTo(0.024255, 6);
    expect(cell('Class II', 3).value).toMatchObject({ result: 'OK' });
    expect(cell('Class III', 3).value).toMatchObject({ result: 'Exceeds' });
    expect(cell('Minimum protection').value).toMatchObject({ result: 'Class II', formula: expect.stringContaining('"More than Class I"') });
    expect((cell('No protection').value as ExcelJS.CellFormulaValue).formula).toContain(cell('Direct strikes on building').address.replace(/([A-Z]+)(\d+)/, '$$$1$$$2'));
  });

  it('Word file: packs with the risk sections', async () => {
    const buf = await Packer.toBuffer(buildLightningDocx(p, ['risk']));
    expect(buf.subarray(0, 2).toString()).toBe('PK');
  });
});

describe('lightning risk assessment report — roof outline', () => {
  const outline: [number, number][] = [[0, 0], [40, 0], [40, 15], [20, 15], [20, 30], [0, 30]];
  const study: LpsInputs = { ...lightning, heightM: 8, risk: { shape: 'outline', outline, thunderDays: 40, strikeRatio: 1, locationFactor: 1 } };
  const p: Project = { ...sampleProject, lightning: study };

  it('the PDF draws the outline on its 3 × height band, black-and-white, and the working carries the cross-check', () => {
    const html = buildLightningReportHtml(p, ['risk']);
    expect(html.match(/<path /g)!.length).toBe(2);
    expect(html).toContain('stroke-linejoin="round"');
    expect(html).toContain('Roof outline 900 m²');
    expect(html.match(/#[0-9a-f]{3,6}/gi)!.every(isGrey)).toBe(true);
    const blocks = lightningReportBlocks(p, study, ['risk']);
    expect(new Map(blocks[0].pairs).get('Collection area')).toBe('Roof outline pushed out by 3 × height');
    expect(blocks[1].table!.rows.map((r) => r[0])).toContain('Collection area — cross-check');
  });

  it('workbook: the outline\'s collection area goes in as the entered area', () => {
    const ws = buildLightningWorkbook(p).getWorksheet('Risk assessment')!;
    expect(ws.getCell('B11').value as number).toBeGreaterThan(5000);
    expect(ws.getCell('B8').value).toBeNull();
  });
});

describe('lightning risk assessment report — parts with their own height', () => {
  const study: LpsInputs = { ...lightning, heightM: 8, risk: { shape: 'outline', outline: [[0, 0], [40, 0], [40, 30], [0, 30]], thunderDays: 40, strikeRatio: 1, locationFactor: 1,
    parts: [{ outline: [[10, 10], [14, 10], [14, 14], [10, 14]], heightM: 20 }] } };
  const p: Project = { ...sampleProject, lightning: study };

  it('names the parts in the inputs and draws each on its own band', () => {
    const blocks = lightningReportBlocks(p, study, ['risk']);
    expect(new Map(blocks[0].pairs).get('Collection area')).toBe('Roof outline and its parts, each pushed out by 3 × its own height');
    expect(new Map(blocks[0].pairs).get('Parts with their own height')).toBe('1: 16 m² roof, 20 m high');
    const html = buildLightningReportHtml(p, ['risk']);
    expect(html.match(/<path /g)!.length).toBe(4);
    expect(html).toContain('and 1 part · each reaches 3 × its own height (shaded)');
    expect(html.match(/#[0-9a-f]{3,6}/gi)!.every(isGrey)).toBe(true);
  });
});

describe('lightning risk assessment report — other risk components', () => {
  const risk: RiskInputs = { shape: 'rectangle', thunderDays: 40, strikeRatio: 1, locationFactor: 1, fireRisk: 0.02, fireProvisions: 0.5, specialHazard: 1, typicalLoss: 0.5, tolerableRisk: 1e-5,
    damageProbability: { none: 1, IV: 0.2, III: 0.1, II: 0.05, I: 0.02 }, nearReachM: 500,
    lines: [{ name: 'Power', lengthM: 1000, strikeWidthM: 40, nearWidthM: 4000, installationFactor: 0.5, environmentFactor: 0.5, typeFactor: 1 }],
    components: { touchBuilding: { on: true, loss: 1e-4, byClass: true, classProbability: { none: 1, IV: 0.2, III: 0.1, II: 0.05, I: 0.02 } }, damageLine: { on: true, loss: 0.005, probability: 0.01 }, systemsNear: { loss: 1 } } };
  const villa: LpsInputs = { ...lightning, lengthM: 35, widthM: 26, heightM: 8.5, risk };
  const p: Project = { ...sampleProject, lightning: villa };

  it('lists the components and the lines as entered, and the risk by component with its total', () => {
    const blocks = lightningReportBlocks(p, villa, ['risk']);
    expect(blocks.map((b) => b.title.replace('Risk assessment — ', ''))).toEqual(['preliminary: inputs as entered', 'other risk components as entered', 'incoming lines as entered', 'working', 'risk for each protection class', 'risk per year by component']);
    expect(blocks[1].table!.rows).toEqual([
      ['Injury by touch and step voltage — strike on the building', '1 × 10⁻⁴', 'No protection: 1; Class IV: 0.2; Class III: 0.1; Class II: 0.05; Class I: 0.02'],
      ['Physical damage — strike on an incoming line', '0.005', '0.01']]);
    expect(blocks[2].table!.rows).toEqual([['Power', '1,000', '40', '4,000', '0.5', '0.5', '1', '—', '—']]);
    expect(new Map(blocks[0].pairs).get('Density for near and line strikes')).toBe('As for the building');
    expect(new Map(blocks[0].pairs).has('Distance for strikes near the building')).toBe(false);
    // Class II: 6.06 × 10⁻⁶ + 1.21 × 10⁻⁷ + 0.04 × 0.01 × 0.005 = 2 × 10⁻⁶.
    expect(blocks[5].table!.rows.map((r) => [r[0], r[4]])).toEqual([['Physical damage — strike on the building', '6.06 × 10⁻⁶'], ['Injury by touch and step voltage — strike on the building', '1.21 × 10⁻⁷'],
      ['Physical damage — strike on an incoming line', '2 × 10⁻⁶'], ['Total', '8.19 × 10⁻⁶']]);
    expect(blocks[4].table!.rows[3]).toEqual(['Class II (minimum)', '0.05', '8.19 × 10⁻⁶', 'PASS']);
    expect(blocks[4].notes![blocks[4].notes!.length - 1]).toContain('Risk components included: physical damage — strike on the building; injury by touch and step voltage');
    expect(JSON.stringify(blocks)).not.toMatch(/IEC|NFC|62305/);
  });

  it('workbook: the other components come from the app, the total and the verdict stay live', async () => {
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(await buildLightningWorkbook(p).xlsx.writeBuffer());
    const ws = back.getWorksheet('Risk assessment')!;
    const row = (label: string) => { let out: ExcelJS.Row | undefined; ws.eachRow((r) => { if (r.getCell(1).value === label && !out) out = r; }); return out!; };
    const two = row('Class II');
    expect((two.getCell(2).value as ExcelJS.CellFormulaValue).result).toBeCloseTo(6.0638e-6, 9);
    expect(two.getCell(3).value as number).toBeCloseTo(1.2128e-7 + 2e-6, 10);
    expect(two.getCell(4).value).toMatchObject({ formula: expect.stringContaining('+'), result: expect.closeTo(8.185e-6, 8) });
    expect(two.getCell(5).value).toMatchObject({ result: 'OK' });
    expect(row('Class III').getCell(5).value).toMatchObject({ result: 'Exceeds' });
    expect(row('Minimum protection').getCell(2).value).toMatchObject({ result: 'Class II', formula: expect.stringContaining('$E$') });
  });
});

describe('lightning risk assessment report — a probability for each line', () => {
  it('shows each line\'s own probability beside the component', () => {
    const line = { lengthM: 1000, strikeWidthM: 40, installationFactor: 0.5, environmentFactor: 0.5, typeFactor: 1 };
    const study: LpsInputs = { ...lightning, lengthM: 35, widthM: 26, heightM: 8.5, risk: { shape: 'rectangle', thunderDays: 40, strikeRatio: 1, locationFactor: 1,
      lines: [{ ...line, name: 'Power', probabilities: { damageLine: { probability: 0.01 } } }, { ...line, lengthM: 500 }], components: { damageLine: { on: true, loss: 0.005, byLine: true } } } };
    const blocks = lightningReportBlocks({ ...sampleProject, lightning: study }, study, ['risk']);
    expect(blocks[1].table!.rows).toEqual([['Physical damage — strike on an incoming line', '0.005', 'Power — 0.01 | Line 2 — Not entered']]);
  });
});
