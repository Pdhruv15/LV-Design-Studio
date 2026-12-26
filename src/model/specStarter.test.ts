import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Board, Feeder, Project } from '../types';
import { fieldKeys, lineText, specFields, specView } from './specDoc';
import { groupOf } from './specGroups';
import { equipmentIn, starterSpec, type SpecScopeKey } from './specStarter';

const mv = JSON.parse(readFileSync('docs/samples/mv-networks/03-secondary-selective.lvds', 'utf8')) as Project;
const bare = { ...sampleProject, boards: [{ ...sampleProject.boards[0], sourceKva: undefined, standby: undefined }], feeders: [], pv: undefined } as Project;
const main = (patch: Partial<Board>): Project => ({ ...bare, boards: [{ ...bare.boards[0], ...patch }] });
const feeder = (patch: Partial<Feeder>): Project => ({ ...bare, feeders: [{ ...sampleProject.feeders.find((f) => !f.feedsBoardId)!, generation: undefined, loadType: undefined, ...patch }] });
const has = (p: Project) => (Object.entries(equipmentIn(p)) as [SpecScopeKey, boolean][]).filter(([, on]) => on).map(([k]) => k);
const ticked = (p: Project) => starterSpec(p).sections.filter((s) => s.included).map((s) => s.title);
const text = (p: Project, title: string) => specView(starterSpec(p), p).blocks.find((b) => b.title === title)!.lines.map(lineText).join('\n');

describe('starter wording', () => {
  const all = starterSpec();

  it('has a section for each kind of equipment, each in a group, in General, Products and Execution', () => {
    expect(all.sections).toHaveLength(19);
    expect(all.sections.filter((s) => groupOf(s) === 'other')).toEqual([]);
    const own = ['General requirements', 'Earthing and lightning protection', 'Testing, commissioning and handover'];
    for (const s of all.sections.filter((x) => !own.includes(x.title))) expect(s.clauses.filter((c) => c.kind === 'heading').map((c) => c.text), s.title).toEqual(['General', 'Products', 'Execution']);
  });

  it('uses only fields the app has, and ids of its own that are the same in every project', () => {
    const known = new Set(specFields(sampleProject).map((f) => f.key));
    const used = all.sections.flatMap((x) => x.clauses.flatMap((c) => fieldKeys(c.text)));
    expect(used.length).toBeGreaterThan(40);
    expect(used.filter((k) => !known.has(k))).toEqual([]);
    const ids = all.sections.flatMap((x) => [x.id, ...x.clauses.map((c) => c.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    const by = new Map(all.sections.flatMap((s) => s.clauses.map((c) => [c.id, c.text] as const)));
    for (const c of starterSpec(mv).sections.flatMap((s) => s.clauses)) expect(by.get(c.id)).toBe(c.text);
  });

  it('names no standard and no authority, and gives no test values: they are the engineer’s to enter', () => {
    const words = all.sections.flatMap((x) => x.clauses.map((c) => c.text.replace(/\{\{[^}]*\}\}/g, ''))).join(' ');
    expect(words).not.toMatch(/\b(IEC|BS|EN|NFPA|IEEE|DEWA|ADDC|SEWA|SIRA|DCD)\b/);
    expect(words.replace('for 1 s', '')).not.toMatch(/\d/);
  });

  it('ticks a section on equipment only where the project has it', () => {
    expect(has(bare)).toEqual([]);
    expect(has(main({ sourceKva: 1000 }))).toEqual(['transformers']);
    expect(has(main({ standby: { kva: 500 } as Board['standby'] }))).toEqual(['generators']);
    expect(has(main({ upsKva: 60 }))).toEqual(['ups']);
    expect(has(main({ kind: 'MCC' }))).toEqual(['mcc']);
    expect(has(feeder({ loadType: 'pv' }))).toEqual(['pv']);
    expect(has(feeder({ loadType: 'capacitor', kvar: 100 }))).toEqual(['pfc']);
    expect(has(feeder({ busduct: { rMohmPerM: 0.03, xMohmPerM: 0.02 } }))).toEqual(['busbar']);
    expect(has(mv)).toEqual(['mv', 'transformers']);
    expect(ticked(bare)).toEqual(['General requirements', 'LV switchboards', 'Distribution boards', 'Cables and wiring', 'Cable containment', 'Earthing and lightning protection', 'Lighting and emergency lighting', 'Testing, commissioning and handover']);
    expect(ticked(sampleProject)).toEqual(expect.arrayContaining(['Distribution transformers', 'Solar PV', 'Motor control centres']));
    expect(starterSpec(bare).sections).toHaveLength(19); // the others are there to tick
  });

  it('leaves out a line on something the project does not have, and keeps one whose value is only not set', () => {
    const ats = text(main({ standby: { kva: 500 } as Board['standby'] }), 'Standby generators and changeover');
    expect(ats).toContain('Standby generators: 1. Rating: 500 kVA.');
    expect(ats).toContain('Automatic transfer switches: rated');
    expect(ats).not.toMatch(/MV generators|as the supply|star point/);
    expect(text(mv, 'LV switchboards')).toContain('Bus couplers: 6 × 1,600 A.');
    expect(text(sampleProject, 'LV switchboards')).not.toContain('Bus couplers');
    expect(text(sampleProject, 'LV switchboards')).toContain('DATA REQUIRED: Short-time withstand (1 s)');
    const noRating = { ...mv, rmus: mv.rmus!.map((r) => ({ ...r, ratedA: undefined })) } as Project;
    expect(text(noRating, 'MV switchgear and RMUs')).toContain('DATA REQUIRED: RMU rating');
  });

  it('numbers every clause for the sample project', () => {
    const v = specView(starterSpec(sampleProject), sampleProject);
    expect(v.blocks).toHaveLength(11);
    expect(v.blocks.every((b) => b.lines.every((l) => l.no.startsWith(`${b.no}.`)))).toBe(true);
  });
});
