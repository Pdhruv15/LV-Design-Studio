import { applyTransformers, planTransformers } from '../model/transformers';
import { planEmergency } from '../model/emergency';
import { earthingLayout, withEarthPitIds } from '../model/earthingPlan';
import { fallbackPriceEntry } from '../model/priceList';
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { sampleProject } from '../data/sampleProject';
import { buildBom } from './bom';
import { compareBom, newPriceList, priceBom } from '../model/priceList';
import { buildBoqWorkbook, buildPriceTemplate, readPriceWorkbook } from '../docs/boqWorkbook';
import { workbookBytes } from '../docs/formWorkbook';
import { runsOf } from './electrical';
import { BUILTIN_CATALOGUES, selectionFrom, sizeEnclosure } from './enclosure';
import { addG10RiserMockup } from '../model/riserMockup';
import { PV_DEFAULTS, sizePv } from './solar';
import type { Board, Feeder, Project, Rmu } from '../types';

const p = sampleProject;

describe('bill of materials', () => {
  const bom = buildBom(p);
  it.each([['ACB', 'MCCB'], ['MCCB', 'C']] as const)('uses the selected %s device even when calculation type is %s', (device, breakerType) => {
    const f = { ...p.feeders[0], device, breakerType };
    const rows = buildBom({ ...p, boards: [], feeders: [f] });
    expect(rows.filter((x) => /^(acb|mccb|mcb):/.test(x.key))).toHaveLength(1);
    expect(rows.find((x) => x.key.startsWith(`${device.toLowerCase()}:`))?.qty).toBe(1);
  });
  it('has a panel per board and a breaker per feeder', () => {
    expect(bom.filter((x) => x.section === 'A').reduce((a, x) => a + x.qty, 0)).toBe(p.boards.length);
    const breakers = bom.filter((x) => /^(mcb|mccb|acb):/.test(x.key)).reduce((a, x) => a + x.qty, 0);
    expect(breakers).toBe(p.feeders.length);
  });
  it('rolls up sub-main cable metres including parallel runs', () => {
    const cableM = bom.filter((x) => x.key.startsWith('cable:')).reduce((a, x) => a + x.qty, 0);
    const expected = p.feeders.filter((f) => !f.phase).reduce((a, f) => a + f.lengthM * runsOf(f), 0);
    expect(cableM).toBeGreaterThanOrEqual(Math.floor(expected));
    expect(cableM).toBeLessThanOrEqual(Math.ceil(expected) + bom.length);
  });
  it('adds glands at both ends of sub-main cables', () => {
    const glands = bom.filter((x) => x.key.startsWith('gland:')).reduce((a, x) => a + x.qty, 0);
    expect(glands).toBe(p.feeders.filter((f) => !f.phase).reduce((a, f) => a + 2 * runsOf(f), 0));
  });
  it('adds the transformer, generator and protection from the boards', () => {
    const q = { ...p, boards: p.boards.map((b, i) => (i === 0 ? { ...b, standby: { kva: 500, changeover: 'ACB' as const }, protection: { ctRatio: '1600/5A', relays: ['ELR' as const] } } : b)) };
    const keys = buildBom(q).map((x) => x.key);
    expect(keys).toEqual(expect.arrayContaining(['gen:500', 'ct:1600/5A', 'relay:ELR']));
    expect(keys.some((k) => k.startsWith('acb-il:'))).toBe(true);
    expect(keys.some((k) => k.startsWith('tx:'))).toBe(true);
  });
});

describe('contractor takeoff corrections', () => {
  const root: Board = { id: 'MDB', name: 'Main board', kind: 'MDB', ratedCurrentA: 400, instruments: false, earthing: { show: false } };
  const db: Board = { id: 'DB', name: 'Test DB', kind: 'DB', upstreamId: root.id, ratedCurrentA: 63, elcbGroupSize: 6, elcbRatingA: 63, elcbSensitivityMa: 30 };
  const circuit = (patch: Partial<Feeder> = {}): Feeder => ({
    id: 'R1', boardId: db.id, name: 'Final circuit', phase: 'R', way: 1, cores: 2,
    lengthM: 10, cableCsaMm2: 2.5, cpcMm2: 1.5, breakerRatingA: 16, breakerIcuKa: 10,
    loadKw: 1, demandFactor: 1, powerFactor: 1, ...patch
  });
  const project = (feeders: Feeder[], boards = [root, db]): Project => ({ ...p, boards, feeders });
  const six = [1, 2].flatMap((way) => (['R', 'Y', 'B'] as const).map((phase) => circuit({ id: `${phase}${way}`, phase, way })));

  it('includes four grouped ELCBs from the existing 21-circuit sample DB', () => {
    const rccbs = buildBom(p).filter((x) => x.key.startsWith('rccb:'));
    expect(rccbs.reduce((s, x) => s + x.qty, 0)).toBe(4);
    expect(rccbs.every((x) => x.description.includes('TP+N'))).toBe(true);
  });

  it('counts one RCCB per six circuits or per three circuits without per-circuit duplicates', () => {
    const withRcd = six.map((f) => ({ ...f, rcdMa: 30 }));
    const grouped = buildBom(project(withRcd));
    expect(grouped.filter((x) => x.key.startsWith('rccb:'))).toEqual([
      expect.objectContaining({ key: 'rccb:30:TP+N:63', qty: 1, quantitySource: 'Load schedule ELCB groups' })
    ]);
    expect(grouped.some((x) => x.key.startsWith('rcd:'))).toBe(false);
    const three = buildBom(project(withRcd, [root, { ...db, elcbGroupSize: 3 }]));
    expect(three.find((x) => x.key === 'rccb:30:TP+N:63')?.qty).toBe(2);
    const individual = buildBom(project(withRcd, [root, { ...db, elcbGroupSize: 0 }]));
    expect(individual.some((x) => x.key.startsWith('rccb:'))).toBe(false);
    expect(individual.filter((x) => x.key.startsWith('rcd:')).reduce((s, x) => s + x.qty, 0)).toBe(6);
  });

  it('retains independent feeder RCDs and uses two poles for a single-phase DB group', () => {
    const items = buildBom(project([
      circuit(),
      circuit({ id: 'MDB-OUT', boardId: root.id, phase: undefined, way: undefined, rcdMa: 300, cores: 4 })
    ]));
    expect(items.find((x) => x.key === 'rccb:30:SP+N:63')?.qty).toBe(1);
    expect(items.find((x) => x.key === 'rcd:300:TP+N:16')?.qty).toBe(1);
  });

  it('measures a 10 m two-wire circuit as 20 m of L/N and 10 m of its separate CPC', () => {
    const items = buildBom(project([circuit()]));
    expect(items.find((x) => x.key === 'wire-conductor:2.5')).toMatchObject({ unit: 'm', qty: 20 });
    expect(items.find((x) => x.key === 'cpc:1.5')).toMatchObject({ unit: 'm', qty: 10 });
    expect(items.some((x) => x.key.startsWith('wire:'))).toBe(false);
    expect(items.some((x) => /conduit/.test(x.key))).toBe(false);
  });

  it('measures three-phase parallel wiring and rounds only after adding matching conductor lengths', () => {
    const items = buildBom(project([
      circuit({ id: 'TP', phase: 'RYB', cores: 4, parallel: 2, lengthM: 10.1 }),
      circuit({ id: 'R2', way: 2, lengthM: 0.1 })
    ]));
    // 4 × 2 × 10.1 + 2 × 0.1 = 81 conductor metres; CPC = 20.3, rounded to 21.
    expect(items.find((x) => x.key === 'wire-conductor:2.5')?.qty).toBe(81);
    expect(items.find((x) => x.key === 'cpc:1.5')?.qty).toBe(21);
  });

  it('does not reuse legacy complete-circuit wire rates for conductor metres', () => {
    const priced = priceBom(buildBom(project([circuit()])), { ...newPriceList(), rates: { 'wire:2.5': { rate: 999 } } });
    expect(priced.items.find((x) => x.key === 'wire-conductor:2.5')).toMatchObject({ source: 'missing', rate: undefined });
  });

  it('separates panels by busbar material, manufacturer and model while merging identical specifications', () => {
    const boards: Board[] = [
      { ...db, id: 'CU1', busbarMaterial: 'copper', manufacturer: 'Brand A', model: 'Range 1' },
      { ...db, id: 'CU2', busbarMaterial: 'copper', manufacturer: 'Brand A', model: 'Range 1' },
      { ...db, id: 'AL', busbarMaterial: 'aluminium', manufacturer: 'Brand A', model: 'Range 1' },
      { ...db, id: 'BRAND', busbarMaterial: 'copper', manufacturer: 'Brand B', model: 'Range 1' },
      { ...db, id: 'MODEL', busbarMaterial: 'copper', manufacturer: 'Brand A', model: 'Range 2' }
    ];
    const panels = buildBom(project([], boards)).filter((x) => x.key.startsWith('panel:'));
    expect(panels).toHaveLength(4);
    expect(panels.find((x) => x.where.includes('CU1'))).toMatchObject({ qty: 2, where: ['CU1', 'CU2'] });
    expect(panels.find((x) => x.where.includes('AL'))?.description).toContain('Al busbar');
  });

  it('takes an authority incomer and meter from supply settings, independently of the busbar rating', () => {
    const authority = { ...root, ratedCurrentA: undefined, supply: { device: 'MCCB' as const, ratingA: 250, meter: 'CT' as const } };
    const items = buildBom(project([], [authority]));
    expect(items.find((x) => x.key === 'incomer:MCCB:250')?.qty).toBe(1);
    expect(items.find((x) => x.key === 'kwh:CT')?.qty).toBe(1);
    const largerBus = buildBom(project([], [{ ...authority, ratedCurrentA: 400 }]));
    expect(largerBus.find((x) => x.key.startsWith('panel:'))?.description).toContain('400 A');
    expect(largerBus.find((x) => x.key === 'incomer:MCCB:250')?.qty).toBe(1);
  });

  it('separates saved surface, flush, revised and resized enclosures while merging identical specifications', () => {
    const catalogue = BUILTIN_CATALOGUES[0];
    const input = { equipmentModules: 64, spareModules: 8, elcbCount: 10 };
    const enclosure = (mounting: 'surface' | 'flush') => {
      const result = sizeEnclosure(catalogue, input, mounting);
      return selectionFrom(catalogue, result.candidates[0], input, mounting, result.required);
    };
    const surface = enclosure('surface');
    const flush = enclosure('flush');
    const boards = [
      { ...db, id: 'S1', enclosure: surface }, { ...db, id: 'S2', enclosure: structuredClone(surface) },
      { ...db, id: 'F', enclosure: flush }, { ...db, id: 'REV', enclosure: { ...surface, revision: 'revised' } },
      { ...db, id: 'SIZE', enclosure: { ...surface, dims: { ...surface.dims!, h: surface.dims!.h + 10 } } }
    ];
    const panels = buildBom(project([], boards)).filter((x) => x.key.startsWith('panel:'));
    expect(panels).toHaveLength(4);
    expect(panels.find((x) => x.where.includes('S1'))).toMatchObject({ qty: 2, where: ['S1', 'S2'] });
    expect(panels.find((x) => x.where.includes('F'))?.description).toContain('flush mounted');
    expect(panels.find((x) => x.where.includes('F'))?.description).toContain(`H${flush.dims!.h}`);
    expect(panels.find((x) => x.where.includes('REV'))?.description).toContain('rev. revised');
  });

  it('takes an explicit feeder isolator instead of inventing an MCCB', () => {
    const items = buildBom(project([circuit({ device: 'ISOL', breakerType: 'MCCB' })]));
    expect(items.find((x) => x.key === 'switch-isol:16:SP')?.qty).toBe(1);
    expect(items.some((x) => x.key.startsWith('mccb:'))).toBe(false);
  });

  it('keeps schedule points opt-in and flags plant supply as client responsibility', () => {
    const q = project([circuit({ points: { ltg: 4, s13: 3, pump: 1, sac: 2, exfan: 1 } })]);
    expect(buildBom(q).some((x) => x.section === 'J')).toBe(false);
    const points = buildBom({ ...q, boq: { includeSchedulePoints: true } }).filter((x) => x.section === 'J');
    expect(points.reduce((s, x) => s + x.qty, 0)).toBe(11);
    expect(points.find((x) => x.key.startsWith('point:ltg:'))).toMatchObject({ qty: 4, supplyBy: 'contractor', quantitySource: 'Load schedule point counts' });
    expect(points.find((x) => x.key.startsWith('point:s13:'))).toMatchObject({ qty: 3, supplyBy: 'contractor' });
    for (const type of ['pump', 'sac', 'exfan']) expect(points.find((x) => x.key.startsWith(`point:${type}:`))?.supplyBy).toBe('client');
  });

  it('keeps selected point products and custom spare descriptions distinct across DBs', () => {
    const second: Board = { ...db, id: 'DB2', pointItems: { ltg: 'Panel light' }, spareNames: { spare1: 'IT rack' } };
    const q = project([
      circuit({ points: { ltg: 4, spare1: 1 } }),
      circuit({ id: 'DB2-R1', boardId: second.id, points: { ltg: 2, spare1: 2 } })
    ], [root, { ...db, pointItems: { ltg: 'Downlight' }, spareNames: { spare1: 'Coffee machine' } }, second]);
    const points = buildBom({ ...q, boq: { includeSchedulePoints: true } }).filter((x) => x.section === 'J');
    expect(points).toHaveLength(4);
    expect(points.find((x) => x.key === 'point:ltg:Downlight')?.qty).toBe(4);
    expect(points.find((x) => x.key === 'point:ltg:Panel%20light')?.qty).toBe(2);
    expect(points.find((x) => x.key === 'point:spare1:IT%20rack')).toMatchObject({ qty: 2, supplyBy: 'client' });
  });
});

describe('pricing', () => {
  const items = buildBom(p);
  it('uses the list first, then typical rates, and adds markup', () => {
    const k = items.find((x) => x.key.startsWith('panel:'))!.key;
    const l = { ...newPriceList(), markupPct: 10, rates: { [k]: { rate: 1000, labour: 200 } } };
    const b = priceBom(items, l);
    const it = b.items.find((x) => x.key === k)!;
    expect(it.source).toBe('list');
    expect(it.amount).toBe(it.qty * 1200);
    expect(b.items.some((x) => x.source === 'typical')).toBe(true);
    expect(b.missing).toBeGreaterThan(0);
    expect(b.total).toBeCloseTo(b.subtotal * 1.1);
  });
  it('compares with an earlier design', () => {
    const later = { ...p, feeders: p.feeders.map((f, i) => (i === 0 ? { ...f, lengthM: f.lengthM + 50 } : f)) };
    const ch = compareBom(items, buildBom(later));
    expect(ch.some((c) => c.key.startsWith('cable:') && c.delta === 50 * runsOf(p.feeders[0]))).toBe(true);
  });
  it('writes the Excel BOQ and reads rates back from the template', async () => {
    const wb = buildBoqWorkbook(p, priceBom(items));
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Summary', 'BOQ']);
    const t = buildPriceTemplate(items);
    t.worksheets[0].getCell(2, 4).value = 123;
    t.worksheets[0].getCell(3, 4).value = 45;
    t.worksheets[0].getCell(3, 5).value = 5;
    const back = new ExcelJS.Workbook();
    const bytes = await workbookBytes(t);
    await back.xlsx.load(bytes.buffer as ArrayBuffer);
    const r = await readPriceWorkbook(bytes.buffer as ArrayBuffer, items);
    expect(r.read).toBe(2);
    expect(r.rates[items[0].key].rate).toBe(123);
    expect(r.rates[items[1].key]).toMatchObject({ rate: 45, labour: 5 });
  });
});

describe('your own BOQ lines and adjustments', () => {
  const items = buildBom(p);
  const cable = items.find((x) => x.key.startsWith('cable:'))!;
  it('adds manual items in your own section', () => {
    const b = priceBom(items, undefined, { sections: [{ id: 'K', title: 'Testing' }], manual: [{ id: 'x', section: 'K', description: 'T&C', unit: 'LS', qty: 1, rate: 5000, labour: 500 }] });
    const k = b.sections.find((s) => s.section === 'K')!;
    expect(k.title).toBe('Testing');
    expect(k.amount).toBe(5500);
    expect(k.items[0].source).toBe('manual');
  });
  it('applies wastage, your quantity and by-others', () => {
    const w = priceBom(items, undefined, { wastage: { E: 10 } }).items.find((x) => x.key === cable.key)!;
    expect(w.qty).toBe(Math.ceil(cable.qty * 1.1));
    const o = priceBom(items, undefined, { overrides: { [cable.key]: { qty: 999, designQty: cable.qty } } }).items.find((x) => x.key === cable.key)!;
    expect(o.qty).toBe(999);
    expect(o.designQty).toBe(cable.qty);
    expect(o.changed).toBe(false);
    const ex = priceBom(items, undefined, { overrides: { [cable.key]: { excluded: true } } }).items.find((x) => x.key === cable.key)!;
    expect(ex.amount).toBe(0);
    expect(ex.source).toBe('excluded');
  });
  it('flags a line when the design quantity moved after you adjusted it', () => {
    const o = priceBom(items, undefined, { overrides: { [cable.key]: { qty: 5, designQty: cable.qty - 1 } } });
    expect(o.changed).toBe(1);
  });
  it('takes the discount off the total with markup', () => {
    const b = priceBom(items, { ...newPriceList(), markupPct: 10 }, { discountPct: 5 });
    expect(b.total).toBeCloseTo(b.subtotal * 1.1 * 0.95);
  });
});

describe('instruments and earthing', () => {
  it('main boards get instruments and earth pits by default; the panel can switch them off', () => {
    const keys = buildBom(p).map((x) => x.key);
    expect(keys).toEqual(expect.arrayContaining(['ammeter-ss', 'voltmeter-ss', 'lamps-ryb', 'earth-pit:3']));
    expect(buildBom(p).find((x) => x.key === 'earth-pit:3')!.qty).toBe(p.boards.filter((b) => !b.upstreamId).length * 2);
    const off = { ...p, boards: p.boards.map((b) => ({ ...b, instruments: false, earthing: { show: false } })) };
    expect(buildBom(off).some((x) => x.key === 'ammeter-ss' || x.key.startsWith('earth-pit'))).toBe(false);
  });
});

describe('BOQ: RMU, bus couplers, manufacturer references, emergency lines, earth pits, starting rates', () => {
  const withTx = () => {
    let p: Project = { ...sampleProject };
    p = applyTransformers(p, planTransformers(p, [{ kva: 1500 }, { kva: 1500 }], true, 2, 'SS-01'));
    return p;
  };
  it('one RMU line per RMU, supplied by others; a bus coupler per tie', () => {
    const items = buildBom(withTx());
    const rmu = items.find((i) => i.key === 'rmu:11kV')!;
    expect(rmu).toMatchObject({ qty: 1, where: ['RMU (TX-1)'], supplyBy: 'others' }); // the sample's TX-1 on its own RMU
    // RMU-1 feeds the two new transformers: a tee-off for each, as the SLD draws it.
    expect(items.find((i) => i.key === 'rmu:11kV:RRTT')).toMatchObject({ qty: 1, where: ['RMU-1 (TX-2, TX-3)'], supplyBy: 'others',
      description: '11 kV ring main unit (RMU): 2 × ring load-break switch + 2 × T-off switch-fuse, SF6 / solid insulated, with earthing switches' });
    expect(items.find((i) => i.key.startsWith('tie:'))).toMatchObject({ section: 'B', qty: 1 });
  });
  it('writes the transformer and RMU lines at the voltage of their grid source; at 11 kV the keys stay as they were', () => {
    const lines = (q: Project) => buildBom(q).filter((i) => /^(tx|rmu):/.test(i.key)).map((i) => [i.key, i.qty, i.description.replace(/ \(RMU\):.*/, ' (RMU)')]);
    const p0 = withTx(); // the sample's TX-1 on its own, and TX-2, TX-3 on RMU-1
    expect(lines(p0)).toEqual([
      ['rmu:11kV', 1, '11 kV ring main unit (RMU)'],
      ['rmu:11kV:RRTT', 1, '11 kV ring main unit (RMU)'],
      ['tx:1000:5', 1, 'Distribution transformer 1000 kVA, 11/0.415 kV, Dyn11, Z 5 %'],
      ['tx:1500:6', 2, 'Distribution transformer 1500 kVA, 11/0.415 kV, Dyn11, Z 6 %']
    ]);
    // RMU-1 on a 33 kV source; TX-1 on the first, 11 kV.
    const p: Project = { ...p0, gridSources: [{ id: 'A', name: 'A', kv: 11 }, { id: 'B', name: 'B', kv: 33 }], rmus: [{ name: 'RMU-1', sourceId: 'B' }] };
    expect(lines(p)).toEqual([
      ['rmu:11kV', 1, '11 kV ring main unit (RMU)'],
      ['rmu:33kV:RRTT', 1, '33 kV ring main unit (RMU)'],
      ['tx:1000:5', 1, 'Distribution transformer 1000 kVA, 11/0.415 kV, Dyn11, Z 5 %'],
      ['tx:1500:6:33kV', 2, 'Distribution transformer 1500 kVA, 33/0.415 kV, Dyn11, Z 6 %']
    ]);
    // The LV side is the project's voltage, as on the SLD.
    expect(lines({ ...p0, voltageV: 400 })[2][2]).toBe('Distribution transformer 1000 kVA, 11/0.400 kV, Dyn11, Z 5 %');
  });
  it('describes an RMU as its record says, else as the SLD draws it; the standard unit keeps its key', () => {
    const p0 = withTx(); // RMU-1 feeds TX-2 and TX-3, with no record
    const [tx2, tx3] = p0.boards.filter((b) => b.rmu === 'RMU-1').map((b) => b.id);
    const boards = (q: Project, f: (b: Board) => Board): Project => ({ ...q, boards: q.boards.map(f) });
    const rec = (r: Omit<Rmu, 'name'>, q = p0): Project => ({ ...q, rmus: [{ name: 'RMU-1', ...r }] });
    const rmu1 = (q: Project) => buildBom(q).find((i) => i.key.startsWith('rmu:') && i.where.some((w) => w.startsWith('RMU-1 (')));
    const line = (q: Project) => { const i = rmu1(q)!; return [i.key, i.description.replace(/^11 kV ring main unit \(RMU\): (.*), with earthing switches$/, '$1')]; };
    // The record's configuration, tee-off device and insulation.
    expect(line(rec({ config: 'RRTT', tOff: 'vcb', insulation: 'SF6' }))).toEqual(['rmu:11kV:RRTT:vcb:SF6',
      '2 × ring load-break switch + 2 × T-off circuit breaker with protection relay, SF6 insulated']);
    expect(line(rec({ config: 'rrttt', insulation: 'eco-gas' }))).toEqual(['rmu:11kV:RRTTT:eco-gas', '2 × ring load-break switch + 3 × T-off switch-fuse, eco-gas insulated']); // one spare
    // Never fewer tee-offs than the transformers on it (the RMU check warns about an RRT feeding two).
    expect(line(rec({ config: 'RRT' }))[0]).toBe('rmu:11kV:RRTT');
    // RMU-1 with TX-2 only: three ring switches as recorded; RMU-2 (TX-3) has no record.
    const one = boards(p0, (b) => (b.id === tx3 ? { ...b, rmu: 'RMU-2' } : b));
    expect(line(rec({ config: 'RRRT', insulation: 'solid' }, one))).toEqual(['rmu:11kV:RRRT:solid', '3 × ring load-break switch + 1 × T-off switch-fuse, solid insulated']);
    // The standard unit (RRT, switch-fuse, no insulation entered) keeps rmu:11kV: TX-1's, RMU-1's and RMU-2's are one line.
    expect(buildBom(rec({ config: 'RRT', tOff: 'fuse' }, one)).filter((i) => i.key.startsWith('rmu:')).map((i) => [i.key, i.qty])).toEqual([['rmu:11kV', 3]]);
    // An insulation the app does not know (an edited file) counts as none entered.
    expect(line(rec({ insulation: 'oil' as Rmu['insulation'] }))[0]).toBe('rmu:11kV:RRTT');
    // An existing transformer is not listed but takes a tee-off; an RMU feeding only existing ones has no line.
    expect(rmu1(boards(p0, (b) => (b.id === tx3 ? { ...b, existing: {} } : b)))).toMatchObject({ key: 'rmu:11kV:RRTT', where: ['RMU-1 (TX-2)'] });
    expect(rmu1(boards(p0, (b) => (b.id === tx2 || b.id === tx3 ? { ...b, existing: {} } : b)))).toBeUndefined();
    // A main board on RMU-1 with no transformer entered yet takes a tee-off, as on the SLD; one on an authority LV supply does not.
    const add = (b: Partial<Board>): Project => ({ ...p0, boards: [...p0.boards, { id: 'MDB-X', name: 'MDB-X', kind: 'MDB', rmu: 'RMU-1', substation: 'SS-01', ...b }] });
    expect(line(add({}))[0]).toBe('rmu:11kV:RRTTT');
    expect(line(add({ supply: { fedFrom: 'DEWA' } }))[0]).toBe('rmu:11kV:RRTT');
  });
  it('breakers carry a manufacturer reference "or approved equal" without changing their keys', () => {
    const mcb = buildBom(sampleProject).find((i) => i.key.startsWith('mcb:') && / SP,/.test(i.description))!;
    expect(mcb.description).toMatch(/ref\. Schneider Electric Acti9 iC60N or approved equal/);
    expect(mcb.key).not.toMatch(/Schneider/);
  });
  it('emergency system items are separate lines', () => {
    const e = planEmergency(sampleProject, { count: 1, mainsFrom: 'MDB-1', esmdb: 1, edb: 1, incomers: true });
    const p = { ...sampleProject, boards: [...sampleProject.boards, ...e.boards], feeders: [...sampleProject.feeders, ...e.feeders] };
    const emg = buildBom(p).filter((i) => i.key.endsWith(':emg'));
    expect(emg.length).toBeGreaterThan(0);
    expect(emg.every((i) => i.description.startsWith('Emergency system — '))).toBe(true);
  });
  it('earth pits by kind match the earthing schematic', () => {
    const p = { ...withTx(), earthingPlan: {} };
    const pits = buildBom(p).filter((i) => i.key.startsWith('earth-pit'));
    const L = earthingLayout(p);
    for (const k of ['rmu', 'txn', 'txb', 'lv']) expect(pits.find((i) => i.key.endsWith(`:${k}`))?.qty ?? 0).toBe(L.pits.filter((x) => x.kind === k).length);
  });
  it('starting rates for everything except panels and conductor-metre wiring', () => {
    const missing = buildBom(withTx()).filter((i) => !fallbackPriceEntry(i.key)).map((i) => i.key.split(':')[0]);
    expect([...new Set(missing)].sort()).toEqual(['panel', 'wire-conductor']);
  });
});

describe('emergency changeover in the BOQ', () => {
  const p = sampleProject;
  const withBoard = (patch: Partial<(typeof p.boards)[number]>) => ({ ...p, boards: p.boards.map((b, i) => (i === 0 ? { ...b, ...patch } : b)) });
  const line = (q: typeof p, prefix: string) => buildBom(q).find((x) => x.key.startsWith(prefix));

  it('counts instruments, PMU and SPD per incomer on an interlocked changeover', () => {
    const q = withBoard({ standby: { kva: 500, changeover: 'ACB' }, instruments: true, pmu: true, spd: 'T1+2' });
    expect(line(q, 'ammeter-ss')!.qty).toBe(2);
    expect(line(q, 'lamps-ryb')!.qty).toBe(2);
    expect(line(q, 'pmu')!.qty).toBe(2);
    expect(line(q, 'spd:')!.qty).toBe(2);
    expect(line(q, 'acb-il:')!.description).toMatch(/electro-mechanical interlock/);
  });

  it('describes the ATS with its rating, switched neutral, transition and category', () => {
    const q = withBoard({ standby: { kva: 500 }, pmu: true });
    expect(line(q, 'ats:')!.description).toMatch(/4P, switched neutral, open transition, AC-33B/);
    expect(line(q, 'pmu')!.qty).toBe(1);
  });
});

describe('solar PV and EV chargers', () => {
  const line = (rows: ReturnType<typeof buildBom>, key: string) => rows.find((x) => x.key.startsWith(key));
  it('lists the PV system from the PV sizing, in power equipment', () => {
    const r = sizePv(PV_DEFAULTS, p.voltageV);
    const rows = buildBom({ ...p, pv: { ...PV_DEFAULTS, boardId: 'MDB-1' } });
    const pv = rows.filter((x) => x.key.startsWith('pv-'));
    expect(pv.every((x) => x.section === 'D' && x.description.startsWith('Solar PV — ') && x.where.includes('MDB-1'))).toBe(true);
    expect(line(rows, 'pv-module:')!.qty).toBe(r.panels);
    expect(line(rows, 'pv-mount')!.qty).toBe(r.panels);
    expect(line(rows, 'pv-inverter:')!.qty).toBe(r.inverters);
    expect(line(rows, 'pv-dc-cable')!.qty).toBe(r.strings);
    expect(line(rows, 'pv-connector')!.qty).toBe(2 * r.strings);
    expect(line(rows, 'pv-dc-isol:')!.qty).toBe(Math.min(r.strings, r.inverters * PV_DEFAULTS.inverter.mppts));
    expect(line(rows, 'pv-dc-spd:')!.qty).toBe(r.inverters);
    // The sample has a PV way on MDB-1, so its breaker is already there.
    expect(line(rows, 'pv-ac-isol:')).toBeUndefined();
    expect(pv.filter((x) => !fallbackPriceEntry(x.key))).toEqual([]);
  });
  it('adds an AC isolator only when no PV way is drawn', () => {
    const r = sizePv(PV_DEFAULTS, p.voltageV);
    const rows = buildBom({ ...p, feeders: p.feeders.filter((f) => f.loadType !== 'pv'), pv: PV_DEFAULTS });
    const iso = line(rows, 'pv-ac-isol:')!;
    expect(iso.key).toBe(`pv-ac-isol:${r.acBreakerA}:TP+N`);
    expect(iso.where).toEqual(['Solar PV']);
  });
  it('has no PV lines without a PV system or with no panels', () => {
    expect(buildBom(p).some((x) => x.key.startsWith('pv-'))).toBe(false);
    expect(buildBom({ ...p, pv: { ...PV_DEFAULTS, targetKwp: 0 } }).some((x) => x.key.startsWith('pv-'))).toBe(false);
  });
  it('prices the PV lines from a price list', () => {
    const rows = buildBom({ ...p, pv: PV_DEFAULTS });
    const key = line(rows, 'pv-inverter:')!.key;
    const list = { ...newPriceList('Test'), rates: { [key]: { rate: 1000 } } };
    const priced = priceBom(rows, list);
    expect(priced.items.find((x) => x.key === key)!.amount).toBe(1000 * line(rows, 'pv-inverter:')!.qty);
  });
  it('adds one charger per new EV circuit, beside its breaker and cable', () => {
    const base = p.feeders.find((f) => f.id === 'DB-GF1-R1')!;
    const ev: Feeder = { ...base, id: 'EV1', name: 'EV charger', loadType: 'ev', loadKw: 7.4, breakerRatingA: 40, cableCsaMm2: 6, points: undefined };
    const ev3: Feeder = { ...ev, id: 'EV2', phase: 'RYB', cores: 4, loadKw: 22 };
    const old: Feeder = { ...ev, id: 'EV3', existing: true };
    const before = buildBom(p).filter((x) => x.key.startsWith('ev-charger:')).reduce((a, x) => a + x.qty, 0);
    expect(before).toBe(p.feeders.filter((f) => f.loadType === 'ev' && !f.existing).length);
    const rows = buildBom({ ...p, feeders: [...p.feeders, ev, ev3, old] });
    expect(line(rows, 'ev-charger:7.4:1P')).toMatchObject({ section: 'D', qty: 1, where: ['DB-GF1'] });
    expect(line(rows, 'ev-charger:22:3P')!.qty).toBe(1);
    expect(rows.filter((x) => x.key.startsWith('ev-charger:')).reduce((a, x) => a + x.qty, 0)).toBe(before + 2);
  });
});

describe('BOQ: earth pits by supply of a first board, spare RMUs', () => {
  const pitsOf = (q: Project) => buildBom(q).filter((i) => i.key.startsWith('earth-pit')).reduce((a, i) => a + i.qty, 0);
  const metOf = (q: Project) => buildBom(q).filter((i) => i.key.startsWith('met:')).length;
  const asFirst = (mut: Partial<Board>): Project => ({ ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, sourceKva: undefined, sourceImpedancePct: undefined, ...mut } : b)) });
  it('a first board with its own transformer keeps its pits (pinned: 2 without a plan, 2 in the layout)', () => {
    expect(pitsOf(sampleProject)).toBe(2);
    const plan = { ...sampleProject, earthingPlan: {} };
    expect(pitsOf(plan)).toBe(earthingLayout(plan).pits.length);
    expect(earthingLayout(plan).pits.filter((x) => x.kind === 'lv')).toHaveLength(2);
  });
  it('a source-fed first board keeps its pits', () => {
    const q = asFirst({ supply: { fedBy: 'source' } });
    expect(pitsOf(q)).toBe(2);
    expect(earthingLayout({ ...q, earthingPlan: {} }).pits.filter((x) => x.kind === 'lv')).toHaveLength(2);
  });
  it('a first board fed from a board outside the project has no pits or main earth bar by default', () => {
    const q = asFirst({ supply: { fedBy: 'board' } });
    expect(pitsOf(q)).toBe(0);
    expect(metOf(q)).toBe(0);
    const plan = { ...q, earthingPlan: {} };
    expect(pitsOf(plan)).toBe(0);
    const L = earthingLayout(plan);
    expect(L.pits.filter((x) => x.kind === 'lv')).toHaveLength(0);
    expect(withEarthPitIds(plan).earthPitIds?.['lv:MDB-1']).toBeUndefined();
  });
  it('an explicit setting on the board or in the plan still wins', () => {
    const on = asFirst({ supply: { fedBy: 'board' }, earthing: { show: true, pits: 3 } });
    expect(pitsOf(on)).toBe(3);
    expect(earthingLayout({ ...on, earthingPlan: {} }).pits.filter((x) => x.kind === 'lv')).toHaveLength(2);
    const counted = { ...asFirst({ supply: { fedBy: 'board' } }), earthingPlan: { pits: { 'lv:MDB-1': 3 } } };
    expect(earthingLayout(counted).pits.filter((x) => x.kind === 'lv')).toHaveLength(3);
    expect(pitsOf(counted)).toBe(3);
  });

  const rmuProject = (extra: Rmu[]): Project => {
    const p0 = applyTransformers({ ...sampleProject }, planTransformers(sampleProject, [{ kva: 1500 }, { kva: 1500 }], true, 2, 'SS-01'));
    return { ...p0, rmus: [{ name: 'RMU-1', config: 'RRTT' }, ...extra] };
  };
  const rmuLines = (q: Project) => buildBom(q).filter((i) => i.key.startsWith('rmu:')).map((i) => [i.key, i.qty, i.where]);
  it('an RMU record no board names is priced like a used one, with no transformer or cable lines', () => {
    const used = rmuLines(rmuProject([]));
    expect(used).toEqual([['rmu:11kV', 1, ['RMU (TX-1)']], ['rmu:11kV:RRTT', 1, ['RMU-1 (TX-2, TX-3)']]]);
    const q = rmuProject([{ name: 'RMU-SPARE', config: 'RRTT' }]);
    expect(rmuLines(q)).toEqual([...used.slice(0, 1), ['rmu:11kV:RRTT', 2, ['RMU-1 (TX-2, TX-3)', 'RMU-SPARE']]]);
    expect(buildBom(q).filter((i) => i.key.startsWith('tx:')).length).toBe(buildBom(rmuProject([])).filter((i) => i.key.startsWith('tx:')).length);
    expect(rmuLines(rmuProject([{ name: 'RMU-S2' }]))[0]).toEqual(['rmu:11kV', 2, ['RMU (TX-1)', 'RMU-S2']]);
  });
  it('a project with no RMU records and the sample project are unchanged', () => {
    expect(rmuLines(sampleProject)).toEqual([['rmu:11kV', 1, ['RMU (TX-1)']]]);
    expect(rmuLines({ ...sampleProject, rmus: [] })).toEqual([['rmu:11kV', 1, ['RMU (TX-1)']]]);
  });
});

describe('BOQ group I: earth riser items (C4)', () => {
  const isEarthRiserKey = (k: string) => /^earth-(feb|riser-cable|lv-cable|panel-cpc)(:|$)/.test(k);

  it('adds no earth riser lines for a project with no earth riser', () => {
    expect(buildBom(sampleProject).filter((i) => isEarthRiserKey(i.key))).toEqual([]);
    const emptyBld: Project = {
      ...sampleProject,
      building: { buildings: [{ id: 'EMPTY', name: 'Empty', levels: [{ id: 'G', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
    };
    expect(buildBom(emptyBld).filter((i) => isEarthRiserKey(i.key))).toEqual([]);
  });

  it('adds floor earth bars, riser cable (default 0.5 m and editable 0.8 m allowance), LV room cable and grouped panel conductors for G+10', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    const bom = buildBom(m.project);
    const er = bom.filter((i) => isEarthRiserKey(i.key));
    expect(er.every((i) => i.section === 'I')).toBe(true);

    const feb = er.find((i) => i.key === 'earth-feb')!;
    expect(feb).toMatchObject({ unit: 'no', qty: 11, description: 'Floor earth bar with two test links' });

    const riser = er.find((i) => i.key.startsWith('earth-riser-cable:'))!;
    expect(riser.unit).toBe('m');
    expect(riser.qty).toBe(43); // Math.ceil(36.9 + 11 × 0.5 = 42.4)
    expect(riser.description).toContain('1C 95 mm² G/Y PVC earth cable');
    expect(riser.quantitySource).toContain('36.9 m vertical');
    expect(riser.quantitySource).toContain('42.4 m');

    const lv = er.find((i) => i.key.startsWith('earth-lv-cable:'))!;
    expect(lv).toMatchObject({ unit: 'no', qty: 1 });
    expect(lv.description).toContain('1C 150 mm² G/Y PVC earth cable');
    expect(lv.description).toContain('length to site');

    const cpc70 = er.find((i) => i.key === 'earth-panel-cpc:70')!;
    const cpc35 = er.find((i) => i.key === 'earth-panel-cpc:35')!;
    expect(cpc70).toMatchObject({ unit: 'no', qty: 1 });
    expect(cpc70.description).toContain('70 mm²');
    expect(cpc70.description).toContain('length to site');
    expect(cpc35).toMatchObject({ unit: 'no', qty: 10 });
    expect(cpc35.description).toContain('35 mm²');
    expect(cpc35.description).toContain('length to site');

    // Editable earthRiserAllowanceM = 0.8 m → 36.9 + 11 × 0.8 = 45.7 m (rounded to 46 m in BOQ).
    const bom08 = buildBom({ ...m.project, earthRiserAllowanceM: 0.8 });
    const riser08 = bom08.find((i) => i.key.startsWith('earth-riser-cable:'))!;
    expect(riser08.qty).toBe(46);
    expect(riser08.quantitySource).toContain('45.7 m');
  });

  it('leaves a board earthed to its panel on the same floor to its own feeder, and lists fire-rated panel conductors apart', () => {
    const { project, panelIds: [, first, second] } = addG10RiserMockup(sampleProject, 'MDB-1');
    const level = project.boards.find((b) => b.id === first)!.level;
    const flat: Project['boards'][number] = { id: 'DB-FLAT', name: 'Flat', kind: 'DB', upstreamId: first, level };
    const feed = { ...project.feeders.find((f) => f.feedsBoardId === first)!, id: 'TO-FLAT', boardId: first, feedsBoardId: 'DB-FLAT', lengthM: 20, cableCsaMm2: 16 };
    const p: Project = { ...project, boards: [...project.boards, flat], feeders: [...project.feeders, feed]
      .map((f) => (f.feedsBoardId === second ? { ...f, cableType: 'FR BS 8491', parallel: 2 } : f)) };
    const count = (q: Project) => Object.fromEntries(buildBom(q).filter((i) => i.key.startsWith('earth-panel-cpc')).map((i) => [i.key, i.qty]));
    expect(count(project)).toEqual({ 'earth-panel-cpc:70': 1, 'earth-panel-cpc:35': 10 });
    expect(count(p)).toEqual({ 'earth-panel-cpc:70': 1, 'earth-panel-cpc:35': 9, 'earth-panel-cpc-fr:35': 2 });
    expect(buildBom(p).find((i) => i.key === 'earth-panel-cpc-fr:35')!.description).toContain('Cu, fire-rated, G/Y');
    const ecc16 = (q: Project) => buildBom(q).find((i) => i.key === 'ecc:16')?.qty ?? 0;
    expect(ecc16(p) - ecc16(project)).toBe(20); // the flat's earth conductor, once
  });

  it('counts busbar riser fixings at every level the riser passes', () => {
    const { project, riserId, panelIds } = addG10RiserMockup(sampleProject, 'MDB-1');
    const fixings = (q: Project) => buildBom(q).find((i) => i.key === 'busway-fix')!.qty;
    const withRiser = (over: Partial<NonNullable<Project['busRisers']>[number]>): Project => ({ ...project, busRisers: project.busRisers!.filter((r) => r.id === riserId).map((r) => ({ ...r, ...over })) });
    const floors = project.busRisers!.find((r) => r.id === riserId)!.floors;
    expect(fixings(withRiser({}))).toBe(11);
    expect(fixings(withRiser({ floors: floors.slice(8) }))).toBe(10); // tap-offs at L8 to L10 only: L1 to L7 are passed too
    // The riser foot in a basement: the ground floor is passed as well.
    const deep = withRiser({ floors: floors.slice(8) }), bId = project.boards.find((b) => b.id === panelIds[0])!.level!.building;
    const building = { ...deep.building!, buildings: deep.building!.buildings.map((b) => (b.id === bId ? { ...b, levels: [{ id: 'B1', name: 'Basement', kind: 'basement' as const, heightM: 3.5 }, ...b.levels] } : b)) };
    const src = deep.busRisers![0].sourceBoardId;
    expect(fixings({ ...deep, building, boards: deep.boards.map((b) => (b.id === src ? { ...b, level: { building: bId, level: 'B1' } } : b)) })).toBe(11);
    // One height for all: the tap-offs, repeated floors included, and the floors before the first.
    expect(fixings(withRiser({ floorHeights: 'one', offsetFloors: 2, floors: [{ id: 'T', name: 'Typical', kw: 40, pf: 0.9, count: 5 }] }))).toBe(7);
  });

  it('lists the equipment earth bars of the earthing schematic and a conductor from each to its pits', () => {
    const p: Project = { ...sampleProject, earthingPlan: {} }, L = earthingLayout(p), qty = (k: string) => buildBom(p).find((i) => i.key.startsWith(k))?.qty ?? 0;
    const own = L.items.filter((i) => !['lv', 'sub', 'lp'].includes(i.kind));
    expect(own.length).toBeGreaterThan(2);
    expect(qty('earth-bar')).toBe(own.filter((i) => i.pits > 0).length);
    expect(qty('earth-bar-body')).toBe(own.filter((i) => i.sharesPitsOf && !i.pits).length);
    expect(qty('earth-to-pit:')).toBe(own.reduce((n, i) => n + i.pits, 0));
    expect(buildBom({ ...sampleProject, earthingPlan: undefined }).some((i) => /^earth-(bar|to-pit)/.test(i.key))).toBe(false);
  });

  it('uses the user-typed riser cable and LV room cable text in BOQ descriptions', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    const custom: Project = {
      ...m.project,
      earthingPlan: {
        riserTape: '1C 120 mm² G/Y XLPE earth cable',
        lvRoomCable: '1C 185 mm² G/Y XLPE earth cable'
      }
    };
    const bom = buildBom(custom);
    expect(bom.find((i) => i.key.startsWith('earth-riser-cable:'))!.description).toBe('Earth riser cable — 1C 120 mm² G/Y XLPE earth cable');
    expect(bom.find((i) => i.key.startsWith('earth-lv-cable:'))!.description).toBe('Earth cable, LV room earth bar to riser — 1C 185 mm² G/Y XLPE earth cable (length to site)');
  });
});
