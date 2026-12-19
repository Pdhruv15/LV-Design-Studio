// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { applyDatabase, databaseSeeds, EMPTY_DATABASE, parseDatabase, type RawDatabase } from './database';
import { catalog, rule } from './catalog';
import { MARKET_TX_KVA, transformerSizes } from '../calc/sizeLists';
import { typicalImpedancePct } from '../calc/txGen';
import { fallbackRate, loadPriceLists } from '../model/priceList';
import { roomTypesOf } from '../calc/building';
import { LUMINAIRES, luminairesOf } from '../calc/roomLighting';
import { TYPICAL_BUSBAR_DATA } from '../calc/busbar';
import { buswayPeMohmPerM } from '../calc/busway';

const raw = (books: Record<string, Record<string, string | number>[]>): RawDatabase => ({
  folder: '/x', readAt: 0, books: Object.fromEntries(Object.entries(books).map(([id, rows]) => [id, { file: `${id}.xlsx`, rows: rows.map((r, i) => ({ _row: i + 2, ...r })) }]))
});

afterEach(() => applyDatabase(EMPTY_DATABASE));

describe('database catalogue', () => {
  it('reads transformers, generators, busbar, equipment, room / unit types, prices and rules', () => {
    const db = parseDatabase(raw({
      transformers: [{ kva: 1000, zPct: 6, price: 120000 }, { kva: 1500, zPct: 6.5 }, { kva: 'x' }],
      generators: [{ kva: 500, xdPct: 14, price: 90000 }],
      busbar: [{ material: 'Cu', ratingA: 1600, rMohmPerM: 0.03, xMohmPerM: 0.01, ratePerM: 950 }],
      equipment: [{ category: 'SPD', description: 'SPD T2', price: 1800, boqKey: 'spd:T2' }],
      roomTypes: [{ id: 'Office Open', label: 'Open office', wPerM2: 120, ltgM2PerPoint: 8, laSpace: 'Office' }],
      unitTypes: [{ unitType: '1BR', room: 'Living', roomType: 'living', areaM2: 30 }, { unitType: '1BR', room: 'Bed', roomType: 'bedroom', areaM2: 14, meter: '1-PH' }],
      prices: [{ list: 'Schneider', key: 'mccb:250:TP+N:36', rate: 2400, install: 150 }],
      rules: [{ key: 'pfMinimum', value: 0.95 }, { key: 'maxLtgPerCircuit', value: 8 }]
    }));
    expect(db.issues.some((i) => i.includes('transformers.xlsx row 4'))).toBe(true);
    applyDatabase(db);
    expect(transformerSizes()).toEqual([1000, 1500]);
    expect(typicalImpedancePct(1000)).toBe(6);
    expect(catalog().busbar[0].material).toBe('cu');
    expect(rule('pfMinimum')).toBe(0.95);
    expect(rule('meter1PhMaxKw')).toBe(13); // default kept
    expect(fallbackRate('spd:T2')).toBe(1800);
    expect(fallbackRate('tx:1000:6')).toBe(120000);
    expect(loadPriceLists()[0].name).toBe('Schneider (Excel)');
    expect(catalog().unitTypes[0].rooms.length).toBe(2);
    expect(roomTypesOf({ buildings: [], rooms: [] })[0].id).toBe('office-open');
    expect(roomTypesOf({ buildings: [], rooms: [] })[0].laSpace).toBe('office');
  });
  it('reads the busway PE resistance when given, else leaves the phase R as the typical PE', () => {
    applyDatabase(parseDatabase(raw({ busbar: [
      { material: 'Cu', ratingA: 800, rMohmPerM: 0.08, xMohmPerM: 0.02 },
      { material: 'Cu', ratingA: 1000, rMohmPerM: 0.065, xMohmPerM: 0.022, peMohmPerM: 0.04 },
      { material: 'Cu', ratingA: 1250, rMohmPerM: 0.052, xMohmPerM: 0.019, peMohmPerM: 0 }
    ] })));
    const [a, b, c] = TYPICAL_BUSBAR_DATA.cu;
    expect(a.peMohmPerM).toBeUndefined();
    expect(buswayPeMohmPerM(a)).toBe(0.08);
    expect(b.peMohmPerM).toBe(0.04);
    expect(buswayPeMohmPerM(b)).toBe(0.04);
    expect(c.peMohmPerM).toBeUndefined(); // 0 = blank
  });
  it('reads the space densities as named standards and skips bad rows', () => {
    const db = parseDatabase(raw({ spaceDensities: [
      { standard: 'Authority A', id: 'Fine Dining', label: 'F&B', ltg: 12, pwr: 60, clg: 200, dwelling: 'no', reference: 'Table 4' },
      { standard: 'Authority A', id: 'fine-dining', label: 'F&B terrace', location: 'outdoor, open', ltg: 6, pwr: 10 },
      { standard: 'Authority A', id: 'fine-dining', label: 'F&B again', ltg: 1, pwr: 1 },
      { standard: 'Authority A', id: 'x', label: 'Odd', location: 'Roof', ltg: 1, pwr: 1 },
      { standard: 'Authority A', id: 'y', label: 'No power', ltg: 1 },
      { standard: 'Company', id: 'apt', label: 'Apartment', ltg: 8, pwr: 35, clg: 40, acBasis: 'Electrical load', dwelling: 'Yes' },
      { standard: 'Company', id: 'office', label: 'Office', location: 'Indoor, cooled', ltg: 9, pwr: 25, acBasis: '' }
    ] }));
    expect(db.issues.filter((i) => i.startsWith('spaceDensities.xlsx'))).toEqual([
      'spaceDensities.xlsx row 4: duplicate fine-dining in Authority A — skipped',
      'spaceDensities.xlsx row 5: unknown location Roof — skipped',
      'spaceDensities.xlsx row 6: Standard, Id, Space, Lighting and Power are needed — skipped'
    ]);
    applyDatabase(db);
    expect(catalog().spaceStandards).toEqual([
      { name: 'Authority A', spaces: [
        { id: 'fine-dining', label: 'F&B', ltg: 12, pwr: 60, clg: 200, reference: 'Table 4' },
        { id: 'fine-dining', label: 'F&B terrace', location: 'oo', ltg: 6, pwr: 10, clg: 0 }
      ] },
      { name: 'Company', acBasis: 'electrical', spaces: [
        { id: 'apt', label: 'Apartment', ltg: 8, pwr: 35, clg: 40, dwelling: true },
        { id: 'office', label: 'Office', ltg: 9, pwr: 25, clg: 0 }
      ] }
    ]);
  });
  it('reads luminaires for Light room, skips bad rows, and falls back to the typical list when empty', () => {
    expect(luminairesOf()).toBe(LUMINAIRES);
    const db = parseDatabase(raw({ luminaires: [
      { id: 'Philips RC132', label: 'CoreLine panel 34 W', lumens: 3400, watts: 34, shrMax: 1.3, manufacturer: 'Signify' },
      { id: 'no-flux', label: 'Missing lumens', watts: 10 },
      { id: 'philips-rc132', label: 'Same id again', lumens: 1, watts: 1 }
    ] }));
    expect(db.issues.filter((i) => i.startsWith('luminaires.xlsx'))).toEqual([
      'luminaires.xlsx row 3: Id, Name, Luminous flux (lm) and Power (W) are needed, as positive numbers — skipped',
      'luminaires.xlsx row 4: duplicate id philips-rc132 — skipped'
    ]);
    applyDatabase(db);
    expect(luminairesOf()).toEqual([{ id: 'philips-rc132', label: 'CoreLine panel 34 W', lumens: 3400, watts: 34, shrMax: 1.3, manufacturer: 'Signify' }]);
    applyDatabase(parseDatabase(raw({})));
    expect(luminairesOf()).toBe(LUMINAIRES);
  });
  it('goes back to the built-in values when a workbook is emptied', () => {
    applyDatabase(parseDatabase(raw({ transformers: [{ kva: 1000 }] })));
    applyDatabase(parseDatabase(raw({})));
    expect(transformerSizes()).toEqual(MARKET_TX_KVA);
  });
});

describe('Excel workbooks (desktop side)', () => {
  const require = createRequire(import.meta.url);
  const database = require('../../electron/database.cjs');
  it('creates the new workbooks with a Read me, saves from the app with a backup, keeps the dropdowns', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lvdb-'));
    const { created } = await database.ensureDatabase(dir, databaseSeeds());
    expect(created).toEqual(expect.arrayContaining(['Transformers.xlsx', 'RoomTypes.xlsx', 'SpaceDensities.xlsx', 'Luminaires.xlsx', 'Rules.xlsx', 'Prices.xlsx']));
    const read1 = await database.readDatabase(dir);
    expect(read1.books.transformers.rows.length).toBeGreaterThan(10);
    expect(read1.books.roomTypes.rows.length).toBeGreaterThan(10);
    expect(read1.books.luminaires.rows.map((r: { lumens: number }) => r.lumens)).toEqual(LUMINAIRES.map((l) => l.lumens));
    await database.writeBook(dir, 'busbar', [{ material: 'Cu', ratingA: 800, rMohmPerM: 0.08, xMohmPerM: 0.02, peMohmPerM: 0.05 }]);
    const read2 = await database.readDatabase(dir);
    expect(read2.books.busbar.rows).toHaveLength(1);
    expect(read2.books.busbar.rows[0].ratingA).toBe(800);
    expect(read2.books.busbar.rows[0].peMohmPerM).toBe(0.05);
    expect(read2.books.busbar.missingColumns).toEqual([]);
    expect(fs.readdirSync(path.join(dir, 'LV Database', 'Backups')).some((f) => f.startsWith('Busbar '))).toBe(true);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(fs.readFileSync(path.join(dir, 'LV Database', 'Busbar.xlsx')) as unknown as ArrayBuffer);
    expect(wb.getWorksheet('Read me')).toBeTruthy();
    expect(wb.getWorksheet('Busbar')!.getCell('A2').dataValidation?.type).toBe('list');
    database.writeLibrary(dir, { 'lvds.sldNotes': ['a'] });
    expect(database.readLibrary(dir)['lvds.sldNotes']).toEqual(['a']);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
