import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Project } from '../types';
import { specCheck } from './specCheck';
import { specView, type SpecDoc, type SpecSection } from './specDoc';
import { starterSpec } from './specStarter';

const docOf = (sections: SpecSection[]): SpecDoc => ({ title: 'Test spec', sections });
const sec = (id: string, title: string, texts: string[], extra: Partial<SpecSection> = {}): SpecSection => ({
  id, title, included: true,
  clauses: texts.map((text, i) => ({ id: `${id}C${i + 1}`, kind: 'clause' as const, text })),
  ...extra
});

/** Project with every kind of equipment populated so all 10 rules have values to check against. */
function richProject(): Project {
  return {
    ...sampleProject,
    voltageV: 415,
    frequencyHz: 50,
    ambientC: 45,
    gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11, faultMva: 500, xr: 10, mvSwbKa: 25 }],
    boards: [
      {
        id: 'MDB-1', name: 'Main Distribution Board', kind: 'MDB',
        sourceKva: 1500, sourceImpedancePct: 6,
        ratedCurrentA: 1600, busbarIcwKa: 36, ipRating: 'IP42',
        standby: { kva: 500, atsRatingA: 1600, changeover: 'ATS' }
      },
      { id: 'DB-1', name: 'Sub Distribution Board', kind: 'DB', upstreamId: 'MDB-1', ratedCurrentA: 400, busbarIcwKa: 10, ipRating: 'IP31' },
      { id: 'UPS-1', name: 'UPS Board', kind: 'UPS', upstreamId: 'MDB-1', ratedCurrentA: 250, upsKva: 100 }
    ],
    feeders: []
  };
}

describe('specCheck', () => {
  it('rule 1: board rating (A) — flags mismatch, accepts matching and skips excluded words and units', () => {
    const p = richProject();
    const d = docOf([sec('S1', 'LV switchboards', [
      'The main switchboard shall be rated 2,000 A.',
      'MDB-1 is rated 1600A and DB-1 is rated 400 A.',
      'The switchboard incomer breaker is rated 2,000 A.',
      'The switchboard ATS transfer switch is rated 2,000 A.',
      'Busbar trunking is rated 2,000 A.',
      'Switchboard rated 2,000 Ah and 2,000 A/m and 1600 A4.',
      'Switchboard rated up to 2,000 A, above 2,000 A, 2,000 A minimum, or 2,000 A.'
    ])]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: '2,000 A', sectionId: 'S1', clauseId: 'S1C1' });
    expect(diffs[0].found).toBe('“2,000 A” is typed. No board in the project is rated 2,000 A; MDB-1 is 1,600 A, DB-1 is 400 A and UPS-1 is 250 A.');
    expect(diffs[0].fix?.label).toBe('Use Rated current');
  });

  it('rule 1: two boards with different ratings accept both; more than three boards uses N others', () => {
    const base = richProject();
    const pTwo: Project = { ...base, boards: base.boards.slice(0, 2) };
    const dTwo = docOf([sec('S1', 'LV switchboards', [
      'The main board is rated 1,600 A.',
      'The distribution board is rated 400 A.',
      'The distribution board is rated 800 A.'
    ])]);
    const diffsTwo = specCheck(dTwo, pTwo).filter((x) => x.kind === 'different');
    expect(diffsTwo).toHaveLength(1);
    expect(diffsTwo[0].found).toBe('“800 A” is typed. No board in the project is rated 800 A; MDB-1 is 1,600 A and DB-1 is 400 A.');

    const pMany: Project = {
      ...base,
      boards: [
        base.boards[0],
        { id: 'DB-1', name: 'DB 1', kind: 'DB', upstreamId: 'MDB-1', ratedCurrentA: 400 },
        { id: 'DB-2', name: 'DB 2', kind: 'DB', upstreamId: 'MDB-1', ratedCurrentA: 250 },
        { id: 'DB-3', name: 'DB 3', kind: 'DB', upstreamId: 'MDB-1', ratedCurrentA: 160 }
      ]
    };
    const dMany = docOf([sec('S1', 'LV switchboards', ['Main switchboard rated 2,000 A.'])]);
    const diffsMany = specCheck(dMany, pMany).filter((x) => x.kind === 'different');
    expect(diffsMany[0].found).toBe('“2,000 A” is typed. No board in the project is rated 2,000 A; MDB-1 is 1,600 A and 3 others.');
  });

  it('rule 2: board short-time withstand (kA) — allows "not less than", skips MV/RMU and plain "less than"', () => {
    const p = richProject();
    const d = docOf([sec('S1', 'LV switchboards', [
      'The rated short-time withstand current shall be not less than 50 kA for 1 s.',
      'The switchboard withstand shall be 36 kA for 1 s.',
      'The RMU short-time withstand shall be 25 kA for 1 s.',
      'The MV switchboard withstand shall be 25 kA.',
      'Withstand less than 50 kA is not acceptable.'
    ])]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: '50 kA' });
    expect(diffs[0].fix?.label).toBe('Use Short-time withstand (1 s)');
  });

  it('rule 3: board IP rating — ignores case/space, skips outdoor/wet/plant room/weatherproof', () => {
    const p = richProject();
    const d = docOf([sec('S1', 'LV switchboards', [
      'The main switchboard shall be IP54.',
      'The main switchboard shall be ip 42 and DB-1 shall be IP31.',
      'Outdoor switchboards shall be IP65.',
      'Switchboards in a wet plant room shall be weatherproof IP55.'
    ])]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: 'IP54' });
    expect(diffs[0].fix?.label).toBe('Use Degree of protection');
  });

  it('rule 4: transformer rating (kVA/MVA) — checks unit and total, skips instrument tx, loads, mixed sentences, no fix for MVA', () => {
    const p = richProject();
    const d = docOf([
      sec('S1', 'Distribution transformers', [
        'Rating: 1,000 kVA.',
        'The transformer is rated 2 MVA.',
        'The transformer is rated 1.5 MVA.',
        'The current transformer is rated 1,000 kVA.',
        'The transformer supplies a 800 kVA load.',
        'Transformer demand is 800 kVA.',
        'The transformer and generator are rated 1,000 kVA.'
      ], { scopeKey: 'transformers' })
    ]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(2);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: '1,000 kVA' });
    expect(diffs[0].fix?.label).toBe('Use Transformer ratings');
    expect(diffs[1]).toMatchObject({ ref: '1.2', typed: '2 MVA' });
    expect(diffs[1].fix).toBeUndefined(); // MVA never gets a fix
  });

  it('rule 5: generator rating (kVA) — includes standby, supply, MV and total; skips mixed sentences and loads', () => {
    const p = richProject();
    const d = docOf([
      sec('S1', 'Standby generators and changeover', [
        'The standby generator is rated 750 kVA.',
        'Rating: 500 kVA.',
        'The genset at 80 per cent loading is 400 kVA.',
        'Generator and UPS are rated 750 kVA.'
      ], { scopeKey: 'generators' })
    ]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: '750 kVA' });
    expect(diffs[0].fix?.label).toBe('Use Standby generator ratings');
  });

  it('rule 6: UPS rating (kVA) — matches UPS fields, skips mixed sentences and load', () => {
    const p = richProject();
    const d = docOf([
      sec('S1', 'UPS systems', [
        'Rating: 150 kVA.',
        'The UPS is rated 100 kVA.',
        'The UPS supplies a 80 kVA load.'
      ], { scopeKey: 'ups' })
    ]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: '150 kVA' });
    expect(diffs[0].fix?.label).toBe('Use UPS ratings');
  });

  it('rule 7: system voltage (V) — accepts V/sqrt(3) within 1.5 V, skips DC/control/test/VA, no fix below 300 V', () => {
    const p = richProject(); // 415 V -> 239.6 V phase-neutral
    const d = docOf([sec('S1', 'General', [
      'The supply is 400 V three phase.',
      'The nominal voltage is 220 V single phase.',
      'The supply is 415 V three phase and 240 V single phase.',
      'The control supply is 230 V DC.',
      'The supply insulation test voltage is 500 V.',
      'The supply is 110 V extra-low and 400 VA.',
      'The supply is 380-415 V.'
    ])]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(2);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: '400 V', found: '“400 V” is typed. The project’s system voltage is 415 V.' });
    expect(diffs[0].fix?.label).toBe('Use System voltage');
    expect(diffs[1]).toMatchObject({ ref: '1.2', typed: '220 V' });
    expect(diffs[1].fix).toBeUndefined(); // < 300 V gets no fix
  });

  it('rule 8: frequency (Hz) — checks 50 and 60 only, skips other Hz and 50/60 or ranges', () => {
    const p = richProject(); // 50 Hz
    const d = docOf([sec('S1', 'General', [
      'The supply is 60 Hz.',
      'The supply is 50 Hz.',
      'Equipment operates at 400 Hz.',
      'Suitable for 50 Hz or 60 Hz and 50/60 Hz.'
    ])]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: '60 Hz', found: '“60 Hz” is typed. The project’s frequency is 50 Hz.' });
    expect(diffs[0].fix?.label).toBe('Use Frequency');
  });

  it('rule 9: ambient temperature (°C) — checks ambient, skips ground/soil/cable/battery/storage/conductor', () => {
    const p = richProject(); // 45 °C
    const d = docOf([sec('S1', 'General', [
      'Suitable for continuous use at an ambient temperature of 50 °C.',
      'Suitable for continuous use at an ambient temperature of 45 °C.',
      'Cable ambient ground and soil temperature is 35 °C.',
      'Battery storage ambient temperature is 25 °C.',
      'Conductor ambient temperature is 40 °C.'
    ])]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: '50 °C', found: '“50 °C” is typed. The project’s ambient temperature is 45 °C.' });
    expect(diffs[0].fix?.label).toBe('Use Ambient temperature');
  });

  it('rule 10: MV system voltage (kV) — checks >= 1 kV with system/nominal voltage, skips rated/impulse/test', () => {
    const p = richProject(); // 11 kV
    const d = docOf([sec('S1', 'MV switchgear', [
      'The MV system voltage is 22 kV.',
      'The nominal voltage is 11 kV.',
      'The nominal voltage is 0.4 kV.',
      'The rated system voltage of the switchgear is 12 kV.',
      'Impulse test at system voltage 75 kV.'
    ])]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ ref: '1.1', typed: '22 kV', found: '“22 kV” is typed. The project’s MV voltage is 11 kV.' });
    expect(diffs[0].fix?.label).toBe('Use MV voltage');
  });

  it('ignores fields, tables, pictures, captions and unticked sections, but checks included appendices, headings and notes', () => {
    const p = richProject();
    const d = docOf([
      {
        id: 'S1', title: 'General', included: true,
        clauses: [
          { id: 'C1', kind: 'clause', text: 'The supply is {{project.voltage}}, {{project.frequency}}.' },
          { id: 'C2', kind: 'table', text: 'The supply is 60 Hz.', table: { rows: [['Supply', '60 Hz']] } },
          { id: 'C3', kind: 'image', text: 'The supply is 60 Hz.', image: { src: 'data:image/png;base64,AA==', w: 10, h: 10 } }
        ]
      },
      { id: 'S2', title: 'Unticked', included: false, clauses: [{ id: 'C4', kind: 'clause', text: 'The supply is 60 Hz.' }] },
      {
        id: 'S3', title: 'Notes', included: true, appendix: true,
        clauses: [
          { id: 'C5', kind: 'heading', text: '60 Hz supply' },
          { id: 'C6', kind: 'note', text: '60 Hz only.' }
        ]
      }
    ]);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs.map((x) => [x.sectionId, x.clauseId, x.ref])).toEqual([
      ['S3', 'C5', 'A.1'],
      ['S3', 'C6', 'A']
    ]);
  });

  it('fix replaces only the chosen occurrence of two equal figures and works beside a field; stale fix is a no-op', () => {
    const p = richProject();
    const d = docOf([sec('S1', 'LV switchboards', [
      '{{main.id}} switchboard rated 2,000 A; main board rated 2,000 A.'
    ])]);
    const snap = structuredClone(d);
    const diffs = specCheck(d, p).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(2);
    const afterSecond = diffs[1].fix!.apply(d);
    expect(afterSecond.sections[0].clauses[0].text).toBe('{{main.id}} switchboard rated 2,000 A; main board rated {{main.rated}}.');
    // Original doc was not mutated.
    expect(d).toEqual(snap);
    // Applying the first fix against the already-edited doc returns it unchanged.
    expect(diffs[0].fix!.apply(afterSecond)).toBe(afterSecond);
    // Applying the first fix against the original doc replaces only the first occurrence beside {{main.id}}.
    const afterFirst = diffs[0].fix!.apply(d);
    expect(afterFirst.sections[0].clauses[0].text).toBe('{{main.id}} switchboard rated {{main.rated}}; main board rated 2,000 A.');
  });

  it('does not offer a fix when the field holds several ratings', () => {
    const base = richProject();
    const pMulti: Project = {
      ...base,
      gridSources: [
        { id: 'G1', name: 'Grid 1', kv: 11, faultMva: 500, xr: 10, mvSwbKa: 25 },
        { id: 'G2', name: 'Grid 2', kv: 22, faultMva: 500, xr: 10, mvSwbKa: 25 }
      ],
      boards: [
        { ...base.boards[0], id: 'MDB-1', sourceKva: 1500 },
        { ...base.boards[0], id: 'MDB-2', sourceKva: 1000 }
      ]
    };
    const d = docOf([
      sec('S1', 'Distribution transformers', ['The transformer is rated 800 kVA.'], { scopeKey: 'transformers' }),
      sec('S2', 'MV switchgear', ['The MV system voltage is 33 kV.'])
    ]);
    const diffs = specCheck(d, pMulti).filter((x) => x.kind === 'different');
    expect(diffs).toHaveLength(2);
    expect(diffs[0].fix).toBeUndefined();
    expect(diffs[1].fix).toBeUndefined();
  });

  it('missing items match view.missing in count and order, covering known, unknown and live schedules', () => {
    const p: Project = { ...sampleProject, boards: [], feeders: [] };
    const d = docOf([{
      id: 'S1', title: 'General', included: true,
      clauses: [
        { id: 'C1', kind: 'clause', text: 'Doc {{doc.number}} and {{made.up}}.' },
        { id: 'C2', kind: 'table', text: 'Main board list', schedule: { kind: 'boards' } }
      ]
    }]);
    const view = specView(d, p);
    const items = specCheck(d, p, view).filter((x) => x.kind === 'missing');
    expect(items).toHaveLength(view.missing.length);
    expect(items.map((x) => [x.ref, x.found, x.fix])).toEqual([
      ['1.1', 'Document number is not set in the project.', undefined],
      ['1.1', '“made.up” is not a project value.', undefined],
      ['Table 1', 'Main board list: the project has no boards.', undefined]
    ]);
  });

  it('section items cover add, tick and untick, and untick only unticks its own section', () => {
    const p = richProject(); // has transformers, generators, ups, mv; no trays
    const d = docOf([
      sec('S1', 'General requirements', ['Scope.']),
      sec('S2', 'Distribution transformers', ['Tx.'], { included: false, scopeKey: 'transformers' }),
      sec('S3', 'Cable containment', ['Trays A.']),
      sec('S4', 'Cable trays', ['Trays B.'])
    ]);
    const items = specCheck(d, p).filter((x) => x.kind === 'section');
    const addGen = items.find((x) => x.fix?.label === 'Add section' && x.found.includes('generators'));
    const tickTx = items.find((x) => x.fix?.label === 'Tick section');
    const unticks = items.filter((x) => x.fix?.label === 'Untick section');

    expect(addGen?.ref).toBe('None');
    expect(addGen?.sectionId).toBeUndefined();
    expect(tickTx).toMatchObject({ ref: 'None', sectionId: 'S2' });
    expect(unticks.map((u) => [u.ref, u.sectionId])).toEqual([['2', 'S3'], ['3', 'S4']]);

    // Unticking S3 leaves S4 included.
    const afterUntick = unticks[0].fix!.apply(d);
    expect(afterUntick.sections.find((s) => s.id === 'S3')!.included).toBe(false);
    expect(afterUntick.sections.find((s) => s.id === 'S4')!.included).toBe(true);

    // Ticking S2 includes it.
    const afterTick = tickTx!.fix!.apply(d);
    expect(afterTick.sections.find((s) => s.id === 'S2')!.included).toBe(true);

    // Adding section inserts the missing starter section.
    const afterAdd = addGen!.fix!.apply(d);
    expect(afterAdd.sections.some((s) => s.scopeKey === 'generators' && s.included)).toBe(true);
  });

  it('starter wording produces no "different" item on sampleProject, 01-villa.lvds and all mv-networks samples', () => {
    const projects: [string, Project][] = [['sampleProject', sampleProject]];
    const load = (filePath: string): Project => {
      const j = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return j.boards ? j : j.project;
    };
    const root = path.resolve(__dirname, '../..');
    projects.push(['01-villa.lvds', load(path.join(root, 'docs/samples/01-villa.lvds'))]);
    const mvDir = path.join(root, 'docs/samples/mv-networks');
    for (const f of fs.readdirSync(mvDir).filter((x) => x.endsWith('.lvds')).sort()) {
      projects.push([f, load(path.join(mvDir, f))]);
    }
    for (const [name, proj] of projects) {
      const diffs = specCheck(starterSpec(proj), proj).filter((x) => x.kind === 'different');
      expect(diffs, `${name} should have no different items`).toEqual([]);
    }
  });

  describe('ordinary sentences', () => {
    const p: Project = { ...sampleProject, boards: sampleProject.boards.map((b, i) => (i ? b : { ...b, busbarIcwKa: 50 })) };
    const typedIn = (title: string, text: string) => specCheck({ title: 'T', sections: [{ id: 'S1', title, included: true, clauses: [{ id: 'C1', kind: 'clause', text }] }] }, p).filter((x) => x.kind === 'different').map((x) => x.typed);

    it.each([
      ['LV switchboards', 'The main switchboard shall have busbars rated 2,500 A.'],
      ['LV switchboards', 'The peak withstand shall be 105 kA.'],
      ['LV switchboards', 'The switchboard shall withstand 40 kA for 3 s.'],
      ['LV switchboards', 'Instruments on the switchboard shall be rated 5 A.'],
      ['LV switchboards', 'Each outgoing MCCB on the switchboard shall be rated 250 A.'],
      ['LV switchboards', 'Rated insulation voltage of the supply busbars: 1,000 V.'],
      ['Distribution boards', 'The neutral bar of each distribution board shall be rated 200 A.'],
      ['Distribution boards', 'Distribution boards shall have socket outlets rated 63 A.'],
      ['Earthing', 'The earth bar of the switchboard shall be rated 800 A.'],
      ['MV switchgear and RMUs', 'The MV switchboard shall be rated 1,250 A.'],
      ['MV switchgear and RMUs', 'The switchboard shall be rated 630 A and shall withstand 25 kA for 1 s. The enclosure shall be IP3X.'],
      ['General', 'The contractor shall supply 1,000 V insulating mats.'],
      ['General', 'Supply 690 V rated terminals.'],
      ['General', 'The average ambient temperature is 35 °C.'],
      ['General', 'Sockets on the supply side shall be IP44 beside the distribution board.'],
      ['Cables and wiring', 'Supply and install 600/1,000 V cables.'],
      ['Surge protection', 'Surge devices on the supply shall have a rating of 320 V.'],
      ['Lighting', 'Luminaires shall suit an ambient temperature of 25 °C.'],
      ['UPS', 'The UPS room shall be kept at an ambient temperature of 25 °C.'],
      ['Transformers', 'Temperature rise at 45 °C ambient shall be 60 °C.'],
      ['Transformers', 'The auxiliary transformer shall be 5 kVA and the earthing transformer 100 kVA.'],
      ['Generators', 'The alternator shall supply 400 V.'],
      ['Control', 'The control supply shall be 110 V.']
    ])('%s: “%s” gives no warning', (title, text) => { expect(typedIn(title, text)).toEqual([]); });

    it.each([
      ['LV switchboards', 'The main switchboard shall be rated 2,000 A at 415 V.', '2,000 A'],
      ['LV switchboards', 'MDB-1 rating: 2000A.', '2000A'],
      ['LV switchboards', 'Provide one 2,000 A rated main switchboard.', '2,000 A'],
      ['LV switchboards', 'The rated short-time withstand current shall be not less than 65 kA for 1 s.', '65 kA'],
      ['LV switchboards', 'The degree of protection shall be IP31.', 'IP31'],
      ['General', 'The supply is 400 V, three phase and neutral.', '400 V'],
      ['General', 'Equipment shall suit a 380 V supply.', '380 V'],
      ['General', 'Equipment shall be suitable for use at an ambient temperature of 50 °C.', '50 °C'],
      ['Transformers', 'The transformer shall be 1,500 kVA.', '1,500 kVA']
    ])('%s: “%s” is listed', (title, text, typed) => { expect(typedIn(title, text)).toEqual([typed]); });
  });

  it('lists broken references after missing items, offers Tick section when target is in an unticked section, and keeps missing aligned', () => {
    const p = richProject();
    const d = docOf([
      {
        id: 'S1', title: 'General', included: true,
        clauses: [
          { id: 'C1', kind: 'clause', text: 'Doc {{doc.number}}, gone {{ref.GONE}}, off {{ref.X1}}, off sec {{ref.S2}}, and {{made.up}}.' },
          { id: 'C2', kind: 'clause', text: 'Supply is 60 Hz per {{ref.C1}}.' }
        ]
      },
      { id: 'S2', title: 'Standby notes', included: false, clauses: [{ id: 'X1', kind: 'clause', text: 'Unticked.' }] }
    ]);
    const view = specView(d, p);
    const items = specCheck(d, p, view);
    const kinds = items.map((x) => x.kind);
    // Order: different, missing, reference, section
    expect(kinds.indexOf('missing')).toBeLessThan(kinds.indexOf('reference'));
    const missing = items.filter((x) => x.kind === 'missing');
    expect(missing).toHaveLength(view.missing.length);
    expect(missing.map((x) => x.found)).toEqual(['Document number is not set in the project.', '“made.up” is not a project value.']);
    const refs = items.filter((x) => x.kind === 'reference');
    expect(refs.map((x) => [x.id, x.ref, x.sectionId, x.clauseId, x.found, x.fix?.label])).toEqual([
      ['reference:S1:C1:0', '1.1', 'S1', 'C1', 'The clause it refers to was deleted or is not included.', undefined],
      ['reference:S1:C1:1', '1.1', 'S1', 'C1', 'It refers to a clause of Standby notes, which is not included.', 'Tick section'],
      ['reference:S1:C1:2', '1.1', 'S1', 'C1', 'It refers to a clause of Standby notes, which is not included.', 'Tick section']
    ]);
    // Applying Tick section fixes the unticked-section references
    const ticked = refs[1].fix!.apply(d);
    expect(ticked.sections.find((s) => s.id === 'S2')!.included).toBe(true);
    expect(specCheck(ticked, p).filter((x) => x.kind === 'reference')).toHaveLength(1);
    // Reference beside a typed value counts as no text and does not break value checking
    expect(items.filter((x) => x.kind === 'different').map((x) => x.typed)).toEqual(['60 Hz']);
  });

  it('reports blank and removed design parameters with their own messages', () => {
    const p = richProject();
    const d: SpecDoc = {
      title: 'Params',
      params: [
        { id: 'P1', name: 'Maximum outdoor temperature', value: '', unit: '°C' },
        { id: 'P2', name: 'Altitude above sea level', value: '500', unit: 'm' }
      ],
      sections: [
        sec('S1', 'General', [
          'Outdoor temperature {{param.P1}}, altitude {{param.P2}}, and removed {{param.P9}} or {{param.none}}.'
        ])
      ]
    };
    const missing = specCheck(d, p).filter((x) => x.kind === 'missing');
    expect(missing.map((x) => x.found)).toEqual([
      'Maximum outdoor temperature has no value: set it in Design parameters.',
      'A design parameter it uses is not in this specification.',
      'A design parameter it uses is not in this specification.'
    ]);
  });
});
