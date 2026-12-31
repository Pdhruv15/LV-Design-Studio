import { describe, expect, it } from 'vitest';
import type { Board, Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import { buildBom } from './bom';
import { deratedAmpacityA, localSources } from './electrical';
import { buildDashboard } from './dashboard';
import { generatorScenario } from './scenario';
import { generatorNotes, sourceItems, transformerNote } from './sourceLinks';
import { generatorBoards, setGenerator, shareGenerator, withGeneratorInStep } from '../model/generatorSets';
import { deleteBoard } from '../model/edit';
import { renamePanels } from '../model/renamePanels';
import { checkReferences } from '../model/integrity';
import { substationSchedule } from '../docs/substationSchedule';
import { earthingLayout } from '../model/earthingPlan';

const load = (id: string, boardId: string, kw: number) => ({ id, boardId, name: id, loadKw: kw, demandFactor: 1, powerFactor: 0.8, lengthM: 10, cableCsaMm2: 95, cores: 4 as const, breakerRatingA: 200, breakerIcuKa: 36 });
const board = (id: string, more: Partial<Board>): Board => ({ id, name: id, kind: 'EMDB', upstreamId: 'MDB-1', ratedCurrentA: 400, ...more });
const two: Project = {
  ...sampleProject, ambientC: 40, ties: [], busRisers: [],
  boards: [{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 1500, sourceImpedancePct: 6, ratedCurrentA: 2500 },
    board('EMDB', { standby: { kva: 400 } }), board('FDB', { standby: { kva: 400, changeover: 'ACB' } })],
  feeders: [{ ...load('F1', 'MDB-1', 0), feedsBoardId: 'EMDB' }, { ...load('F2', 'MDB-1', 0), feedsBoardId: 'FDB' }, load('L1', 'EMDB', 120), load('L2', 'FDB', 80)]
};
const one = shareGenerator(two, 'EMDB', 'FDB', true);
const by = (p: Project, id: string) => p.boards.find((b) => b.id === id)!;
const qty = (p: Project, key: string) => buildBom(p).filter((i) => i.key.startsWith(key)).reduce((a, i) => a + i.qty, 0);

describe('source connections', () => {
  it('sizes the generator and transformer links on the rated current of the source', () => {
    const [gen, tx] = sourceItems({ ...two, boards: two.boards.slice(0, 2), voltageV: 400 });
    // 400 kVA ÷ (√3 × 400 V) = 577 A; the next breaker is 630 A.
    expect([gen.tag, Math.round(gen.ratedA), gen.breakerA, gen.type]).toEqual(['GEN-1', 577, 630, 'fire-cable']);
    expect(deratedAmpacityA(gen.cable!.csaMm2, 40, gen.cable!.runs)).toBeGreaterThanOrEqual(630);
    expect([tx.breakerA, tx.type, tx.buswayA]).toEqual([2500, 'busway', 2500]);
  });
  it('is not drawn or measured until its length is given', () => {
    expect(generatorNotes(two, by(two, 'EMDB'))).toEqual([]);
    expect(transformerNote(two, by(two, 'MDB-1'))).toBeUndefined();
    expect(qty(two, 'src-') + qty(two, 'gen-brk')).toBe(0);
  });
  it('writes and measures the link: cable by its runs, trunking by its length', () => {
    const p = { ...setGenerator(one, 'EMDB', { link: { lengthM: 25, cable: { csaMm2: 240, runs: 2 } } }) };
    p.boards = p.boards.map((b) => (b.id === 'MDB-1' ? { ...b, sourceLink: { lengthM: 9 } } : b));
    expect(generatorNotes(p, by(p, 'EMDB'))).toEqual(['630 A 4P ACB', '2 × 4C 240 mm² FR · 25 m', 'also to FDB']);
    expect(transformerNote(p, by(p, 'MDB-1'))).toBe('BUSBAR TRUNKING 2500 A · 9 m');
    expect([qty(p, 'src-cable:gen'), qty(p, 'src-busway:tx'), qty(p, 'gen-brk')]).toEqual([50, 9, 1]);
  });
  it('says why a typed value does not fit', () => {
    const items = (link: Board['standby']) => sourceItems({ ...two, boards: [two.boards[0], board('EMDB', { standby: link })] })[0].problems;
    expect(items({ kva: 400, link: { lengthM: 25, breakerA: 400 } })[0]).toContain('below the rated current');
    expect(items({ kva: 400, link: { lengthM: 25, cable: { csaMm2: 95, runs: 1 } } })[0]).toContain('below its 630 A breaker');
    expect(items({ kva: 400, link: { lengthM: 2000, cable: { csaMm2: 240, runs: 2 } } })[0]).toContain('voltage drop');
  });
});

describe('one generator for several boards', () => {
  it('counts the set once, with every board and its load on it', () => {
    expect([qty(two, 'gen:400'), qty(one, 'gen:400')]).toEqual([2, 1]);
    expect(buildDashboard(one).generators).toHaveLength(1);
    expect(sourceItems(one)[0].feeds).toEqual(['EMDB', 'FDB']);
    expect(earthingLayout(one).items.filter((i) => i.kind === 'gn')).toHaveLength(1);
    // 120 + 80 kW at 0.8 = 250 kVA on 400 kVA, seen from both boards.
    expect(generatorScenario(one).generators.map((g) => g.loadingPct.toFixed(1))).toEqual(['62.5', '62.5']);
    expect(generatorScenario(two).generators.map((g) => g.loadingPct.toFixed(1))).toEqual(['37.5', '25.0']);
  });
  it('keeps the changeover of each board and one rating for the set', () => {
    expect(by(one, 'FDB').standby!.changeover).toBe('ACB');
    expect(setGenerator(one, 'EMDB', { kva: 500 }).boards.map((b) => b.standby?.kva)).toEqual([undefined, 500, 500]);
    const edited = one.boards.map((b) => (b.id === 'FDB' ? { ...b, standby: { ...b.standby!, kva: 630 } } : b));
    expect(withGeneratorInStep(edited, 'FDB').map((b) => b.standby?.kva)).toEqual([undefined, 630, 630]);
  });
  it('follows a rename, and the next board takes the set when its board goes', () => {
    const renamed = renamePanels(one, [{ from: 'EMDB', to: 'EMDB-1' }]);
    expect(by(renamed, 'FDB').standby!.sharedWith).toBe('EMDB-1');
    const gone = deleteBoard(one, 'EMDB');
    expect(generatorBoards(gone).map((b) => b.id)).toEqual(['FDB']);
    expect(checkReferences(gone)).toEqual([]);
    const off = withGeneratorInStep(one.boards.map((b) => (b.id === 'EMDB' ? { ...b, standby: undefined } : b)), 'EMDB');
    expect(off[2].standby).toEqual({ kva: 400, changeover: 'ACB' });
  });
  it('counts a set that runs in parallel with the supply on its own board only', () => {
    const par = shareGenerator({ ...two, boards: two.boards.map((b) => (b.standby ? { ...b, standby: { ...b.standby, parallel: true } } : b)) }, 'EMDB', 'FDB', true);
    expect(par.boards.map((b) => localSources(par, b).filter((x) => x.kind === 'generator').length)).toEqual([0, 1, 0]);
  });
  it('is one generator on the substation schedule', () => {
    const title = (p: Project) => JSON.stringify(substationSchedule(p)).match(/STANDBY GENERATOR[^"]*/)![0];
    expect([title(two), title(one)]).toEqual(['STANDBY GENERATORS GEN-1 to GEN-2', 'STANDBY GENERATOR GEN-1']);
  });
  it('gives a board its own set again', () => {
    expect(generatorBoards(shareGenerator(one, 'EMDB', 'FDB', false))).toHaveLength(2);
  });
});
