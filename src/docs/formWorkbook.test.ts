import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { sampleProject } from '../data/sampleProject';
import { buildFormWorkbook, workbookBytes } from './formWorkbook';
import { buildMdSheet } from './mdSheet';
import { buildDbSheet } from './dbSheet';
import { workbookHtml } from './sheetPdf';
import { applyReference, BUILT_IN_REFERENCES } from '../model/designReference';
import { addG10RiserMockup } from '../model/riserMockup';

async function roundTrip(wb: ExcelJS.Workbook) {
  const back = new ExcelJS.Workbook();
  await back.xlsx.load((await workbookBytes(wb)).buffer as ArrayBuffer);
  return back;
}

const text = (ws: ExcelJS.Worksheet) => {
  const out: string[] = [];
  ws.eachRow((row) => row.eachCell((c) => { if (c.value !== null && c.value !== undefined) out.push(String(c.value)); }));
  return out;
};

describe('submission workbook (Excel)', () => {
  it("DB form: a DB with no board above it is fed from the project's authority", async () => {
    const addc = applyReference(sampleProject, BUILT_IN_REFERENCES.find((r) => r.id === 'builtin-addc')!);
    const alone = { ...addc, boards: addc.boards.map((b) => (b.id === 'DB-GF1' ? { ...b, upstreamId: undefined } : b.upstreamId ? b : { ...b, supply: { ...b.supply, fedFrom: undefined } })) };
    const wb = await roundTrip(buildFormWorkbook(alone, { boardIds: ['DB-GF1'], forms: ['db'] }));
    expect(text(wb.worksheets[0])).toContain('FED FROM : ADDC');
  });

  it('submission order: TCL summary, MDB, SMDB, DB, then MCC', async () => {
    const wb = await roundTrip(buildFormWorkbook(sampleProject));
    expect(wb.worksheets.map((w) => w.name)).toEqual(['TCL SUMMARY', 'MDB-1 LOAD SUMMARY', 'SMDB-GF MD', 'SMDB-FF MD', 'DB-GF1 SCHEDULE', 'MCC-1 MD']);
  });

  it('MD form: title, rows, totals, demand factor line and A4 landscape', async () => {
    const wb = await roundTrip(buildFormWorkbook(sampleProject, { boardIds: ['SMDB-GF'], forms: ['md'] }));
    const ws = wb.worksheets[0];
    const t = text(ws);
    const s = buildMdSheet(sampleProject, 'SMDB-GF');
    expect(t).toContain('DETAILS OF CONNECTED LOAD / MAX. DEMAND'); // an SMDB: no kWh metering
    expect(t.some((v) => v.includes('kWh METER') || v.startsWith('Type of Meter'))).toBe(false);
    expect(t).toContain('DB-GF1 (VILLA GROUND FLOOR DB)');
    expect(t).toContain('OUT GOING');
    expect(t).toContain(s.totals[s.keys.indexOf('tcl')]);
    expect(t.some((v) => v.startsWith(`DEMAND FACTOR :  ${s.form.demandFactor.toFixed(2)}`))).toBe(true);
    expect(ws.pageSetup.orientation).toBe('landscape');
    expect(ws.pageSetup.paperSize).toBe(9);
    expect(ws.pageSetup.fitToPage).toBe(true);
    expect(ws.pageSetup.fitToWidth).toBe(1);
    expect(ws.pageSetup.fitToHeight).toBe(0);
    expect(ws.pageSetup.printTitlesRow).toBe('4:5');
    expect(ws.getCell('A7').isMerged).toBe(true); // OUT GOING spans the row
  });

  it('DB form: villa point columns, merged vertical incomer, TOTAL (kW), cable line; no app-only columns', async () => {
    const wb = await roundTrip(buildFormWorkbook(sampleProject, { boardIds: ['DB-GF1'], forms: ['db'] }));
    const ws = wb.worksheets[0];
    const t = text(ws);
    const s = buildDbSheet(sampleProject, 'DB-GF1');
    expect(t).toContain('LOAD DISTRIBUTION SCHEDULE');
    for (const h of ['LTG', 'EX.FAN', '13A T.S/O', 'FCU', 'SPUR O/L', 'ISOL', 'OTH', 'WATTS/ UNIT', 'TOTAL (kW)']) expect(t).toContain(h);
    expect(t).not.toContain('LENGTH (m)');
    expect(t).not.toContain('CHECK');
    expect(t).toContain(s.cableText);
    expect(ws.getCell('A6').value).toBe('100A TP ISOLATOR');
    expect(ws.getCell('A6').alignment?.textRotation).toBe(90);
    expect(ws.getCell('A7').isMerged).toBe(true);
    expect(t).toContain('Living lighting');
    expect(ws.pageSetup.orientation).toBe('landscape');
    expect(ws.pageSetup.paperSize).toBe(8);
    expect(ws.pageSetup.fitToPage).toBe(true);
    expect(ws.pageSetup.fitToWidth).toBe(1);
    expect(ws.pageSetup.fitToHeight).toBe(0);
    expect(ws.pageSetup.printTitlesRow).toBe('4:5');
    expect(ws.pageSetup.printArea).toMatch(/^A1:[A-Z]+\d+$/);
    expect(ws.headerFooter.oddHeader).toContain('REV A (draft)');
  });

  it('sets landscape fit-to-width, printArea and repeated header rows on TX and Riser forms', async () => {
    const g10 = addG10RiserMockup({ ...sampleProject, boards: [], feeders: [], busRisers: [], building: undefined });
    const wb = await roundTrip(buildFormWorkbook(g10.project, { forms: ['tx', 'riser'] }));
    const tx = wb.getWorksheet('TCL SUMMARY')!;
    expect(tx.pageSetup).toMatchObject({ paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '5:6' });
    expect(tx.pageSetup.printArea).toMatch(/^A1:S\d+$/);
    const riser = wb.worksheets.find((w) => w.name.endsWith('RISER'))!;
    expect(riser.pageSetup).toMatchObject({ paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '6:7' });
    expect(riser.pageSetup.printArea).toMatch(/^A1:S\d+$/);
  });

  it('MD form Excel and PDF print one riser line plus Note 1 listing tap-offs', async () => {
    const g10 = addG10RiserMockup({ ...sampleProject, boards: [], feeders: [], busRisers: [], building: undefined });
    const wbOrig = buildFormWorkbook(g10.project, { boardIds: [g10.sourceBoardId], forms: ['md'] });
    const wb = await roundTrip(wbOrig);
    const ws = wb.worksheets[0];
    const t = text(ws);

    // One riser line (name, ACB 800, busway rating + length, phase kW, TCL, MD, See Note 1)
    expect(t).toContain('G+10 MAIN BUSBAR RISER (11 TAP-OFFS)');
    expect(t).toContain('800');
    expect(t).toContain('1000 A TPN+E Cu BUSWAY');
    expect(t).toContain('52.9');
    expect(t).toContain('See Note 1');
    expect(t.some((v) => v.startsWith('Note 1:') && v.includes('BLD-G10-SMDB-G') && v.includes('BLD-G10-SMDB-L01 to BLD-G10-SMDB-L10'))).toBe(true);
    // Individual SMDBs do not appear as separate outgoing feeder rows on MDB MD form.
    expect(t).not.toContain('BLD-G10-SMDB-G (G FLOOR SMDB)');
    expect(t.some((v) => v.includes('MAX. DEMAND:  500.00  KW'))).toBe(true);
    expect(t.some((v) => v.includes('TOTAL CONNECTED LOAD :  625.00  KW'))).toBe(true);

    // PDF HTML matches Excel: black-and-white, one riser line + Note 1
    const html = workbookHtml(g10.project, wbOrig, `${g10.sourceBoardId} MD`);
    expect(html).toContain('G+10 MAIN BUSBAR RISER (11 TAP-OFFS)');
    expect(html).toContain('1000 A TPN+E Cu BUSWAY');
    expect(html).toContain('52.9');
    expect(html).toContain('625.00');
    expect(html).toContain('500.00');
    expect(html).toContain('See Note 1');
    expect(html).toContain('Note 1:');
    expect(html).toContain('Refer to the Busbar Riser MD form for the per-floor schedule.');
  });

  it('keeps sampleProject MD Excel and PDF identical when no busbar riser exists', async () => {
    const wbA = buildFormWorkbook(sampleProject, { boardIds: ['MDB-1'], forms: ['md'] });
    const wbB = buildFormWorkbook({ ...sampleProject, busRisers: [] }, { boardIds: ['MDB-1'], forms: ['md'] });
    expect(workbookHtml(sampleProject, wbA, 'MDB-1')).toBe(workbookHtml(sampleProject, wbB, 'MDB-1'));
    expect(text(wbA.worksheets[0]).some((v) => v.startsWith('Note 1:'))).toBe(false);
  });

  it('DB form: wraps room and remarks cells and grows row height for wrapped lines', async () => {
    const longRoom = 'Ground floor main living room architectural cove lighting and chandeliers';
    const longRemarks = 'Coordinate dimming controller with BMS panel in ground floor electrical room';
    const project = {
      ...sampleProject,
      feeders: sampleProject.feeders.map((f) =>
        f.id === 'DB-GF1-R1' ? { ...f, room: longRoom, remarks: longRemarks } : f
      )
    };
    const wb = await roundTrip(buildFormWorkbook(project, { boardIds: ['DB-GF1'], forms: ['db'] }));
    const ws = wb.worksheets[0];
    const s = buildDbSheet(project, 'DB-GF1');
    const cols = s.sheetCols.filter((c) => !c.appOnly);
    const roomCol = cols.findIndex((c) => c.key === 'room') + 1;
    const remarksCol = cols.findIndex((c) => c.key === 'remarks') + 1;

    // Row 6 is R1 (long room + remarks), row 7 is Y1 (short single-line "Majlis lighting").
    expect(ws.getCell(6, roomCol).value).toBe(longRoom);
    expect(ws.getCell(6, roomCol).alignment?.wrapText).toBe(true);
    expect(ws.getCell(6, remarksCol).alignment?.wrapText).toBe(true);
    expect(ws.getRow(6).height).toBeGreaterThan(45);
    expect(ws.getCell(7, roomCol).alignment?.wrapText).toBe(true);
    expect(ws.getRow(7).height).toBe(15);
  });

  it('DB form: keeps single-row RCBO and No-RCD labels horizontal and grows row height, while multi-row ELCBs stay vertical', async () => {
    const project = {
      ...sampleProject,
      feeders: sampleProject.feeders.map((f) =>
        f.id === 'DB-GF1-R7' ? { ...f, rcbo: true }
        : f.id === 'DB-GF1-Y7' ? { ...f, noRcd: 'Fire alarm' }
        : f
      )
    };
    const wb = await roundTrip(buildFormWorkbook(project, { boardIds: ['DB-GF1'], forms: ['db'] }));
    const ws = wb.worksheets[0];

    const findElcbRow = (needle: string) => {
      for (let r = 6; r <= ws.rowCount; r++) {
        const v = String(ws.getCell(r, 2).value ?? '');
        if (v.includes(needle)) return r;
      }
      return -1;
    };

    const elcbRow = findElcbRow('ELCB-1');
    const rcboRow = findElcbRow('RCBO-1');
    const noRcdRow = findElcbRow('No RCD');
    expect(elcbRow).toBeGreaterThan(5);
    expect(rcboRow).toBeGreaterThan(5);
    expect(noRcdRow).toBeGreaterThan(5);

    // Multi-row ELCB stays merged and rotated 90 deg.
    expect(ws.getCell(elcbRow, 2).isMerged).toBe(true);
    expect(ws.getCell(elcbRow, 2).alignment?.textRotation).toBe(90);

    // Single-row RCBO stays horizontal (no 90 deg rotation), wraps, and row grows past 15 pt.
    expect(ws.getCell(rcboRow, 2).isMerged).toBe(false);
    expect(ws.getCell(rcboRow, 2).alignment?.textRotation).toBeUndefined();
    expect(ws.getCell(rcboRow, 2).alignment?.wrapText).toBe(true);
    expect(ws.getRow(rcboRow).height).toBeGreaterThan(25);

    // Single-row No-RCD stays horizontal, wraps, and row grows past 15 pt.
    expect(ws.getCell(noRcdRow, 2).isMerged).toBe(false);
    expect(ws.getCell(noRcdRow, 2).alignment?.textRotation).toBeUndefined();
    expect(ws.getCell(noRcdRow, 2).alignment?.wrapText).toBe(true);
    expect(ws.getRow(noRcdRow).height).toBeGreaterThan(25);
  });

  it('MD form: grows wrapped feeder row heights from line count while keeping single-line rows at 20 pt', async () => {
    const longName = 'Electric vehicle fast charging bays north basement parking zone A';
    const longRemarks = 'Dedicated emergency supply feeder with automatic transfer switch coordination and metering';
    const mdSample = {
      ...sampleProject,
      feeders: sampleProject.feeders.map((f) =>
        f.id === 'DB-EV' ? { ...f, name: longName, remarks: longRemarks } : f
      )
    };
    const wb = await roundTrip(buildFormWorkbook(mdSample, { boardIds: ['MDB-1'], forms: ['md'] }));
    const ws = wb.worksheets[0];
    let evRow = -1, pvRow = -1;
    for (let r = 6; r <= ws.rowCount; r++) {
      const v = String(ws.getCell(r, 1).value ?? '').toUpperCase();
      if (v.includes('ELECTRIC VEHICLE FAST CHARGING')) evRow = r;
      if (v.includes('SOLAR PV INVERTER')) pvRow = r;
    }
    expect(evRow).toBeGreaterThan(5);
    expect(pvRow).toBeGreaterThan(5);
    expect(ws.getRow(evRow).height).toBeGreaterThan(40);
    expect(ws.getRow(pvRow).height).toBe(20);
  });

  it('TX summary form: grows wrapped transformer row heights from line count', async () => {
    const g10 = addG10RiserMockup({ ...sampleProject, boards: [], feeders: [], busRisers: [], building: undefined });
    const project = {
      ...g10.project,
      boards: g10.project.boards.map((b) =>
        !b.upstreamId
          ? {
              ...b,
              txRef: 'TX-01 MAIN SUBSTATION NORTH TRANSFORMER FEEDER',
              supply: { ...b.supply, cable: '6x(4C x 300 mm2 XLPE/SWA/PVC CU ARMOURED CABLE IN TRENCH)' }
            }
          : b
      )
    };
    const wb = await roundTrip(buildFormWorkbook(project, { forms: ['tx'] }));
    const txWs = wb.getWorksheet('TCL SUMMARY')!;
    let txRow = -1;
    for (let r = 7; r <= txWs.rowCount; r++) {
      if (String(txWs.getCell(r, 1).value ?? '').includes('TX-01 MAIN SUBSTATION')) { txRow = r; break; }
    }
    expect(txRow).toBeGreaterThan(6);
    expect(txWs.getRow(txRow).height).toBeGreaterThan(22);
  });

  it('Riser form: computes row heights from wrapped line count for tap-off and diversity rows', async () => {
    const g10 = addG10RiserMockup({ ...sampleProject, boards: [], feeders: [], busRisers: [], building: undefined });
    const longFloor = 'Level 10 Mechanical Plant Room and Penthouse Distribution Panel Tap-Off';
    const project = {
      ...g10.project,
      busRisers: (g10.project.busRisers ?? []).map((br) => ({
        ...br,
        floors: [...br.floors, { id: 'fl-extra', name: longFloor, heightM: 4, kw: 25 }]
      }))
    };
    const wb = await roundTrip(buildFormWorkbook(project, { forms: ['riser'] }));
    const riserWs = wb.worksheets.find((w) => w.name.endsWith('RISER'))!;
    let longRow = -1, shortRow = -1;
    for (let r = 8; r <= riserWs.rowCount; r++) {
      const v = String(riserWs.getCell(r, 1).value ?? '');
      if (v === longFloor) longRow = r;
      if (v.startsWith('BLD-G10-SMDB-G')) shortRow = r;
    }
    expect(longRow).toBeGreaterThan(7);
    expect(shortRow).toBeGreaterThan(7);
    expect(riserWs.getRow(longRow).height).toBeGreaterThan(40);
    expect(riserWs.getRow(shortRow).height).toBe(20);
  });
});
