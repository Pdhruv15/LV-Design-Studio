// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import SystemDiagram from '../components/SystemDiagram';
import { buildBom } from '../calc/bom';
import { evaluateProject } from '../calc/electrical';
import { legendEntries } from '../diagram/IecSymbols';
import { layoutSystem } from '../diagram/layout';
import type { Board, Feeder, Project } from '../types';
import { atIncomerSetting, drawnProject, issueSheets, sheetHash, type DrawingSet, type DrawingSheet } from './drawingSet';
import { drawnIncomers, incomerItems, panelItems } from './incomerItems';

/** A made-up main board with every incomer item, and a sub-board with its own surge device. */
const fd = (id: string, boardId: string, x: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 20, demandFactor: 0.8, powerFactor: 0.8, lengthM: 30, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 36, breakerType: 'MCCB', ...x
});
const project = (main: Partial<Board> = {}, drawing?: Project['drawing']): Project => ({
  id: 'p', name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 5, updatedAt: '', drawing,
  boards: [
    { id: 'MDB', name: 'Main', kind: 'MDB', sourceKva: 1500, sourceImpedancePct: 6, ratedCurrentA: 2500, incomerDevice: 'ACB', pmu: true, spd: 'T1+2',
      protection: { ctRatio: '2500/5A', irSetting: 0.9, relays: ['EFR'] }, standby: { kva: 1100, changeover: 'ACB' }, ...main },
    { id: 'SMDB', name: 'Sub', kind: 'SMDB', upstreamId: 'MDB', ratedCurrentA: 250, spd: 'T2' }
  ],
  feeders: [fd('M-1', 'MDB'), fd('M-2', 'MDB'), fd('M-S', 'MDB', { feedsBoardId: 'SMDB' }), fd('S-1', 'SMDB'), fd('S-2', 'SMDB')]
}) as unknown as Project;
const OFF = { incomerDetails: false };
const draw = (p: Project) => renderToStaticMarkup(createElement(SystemDiagram, {
  project: p, calcProject: p, results: evaluateProject(p), selectedFeederId: null, selectedBoardId: null, hideLegend: true, onSelectFeeder: () => {}, onSelectBoard: () => {}
}));

describe('incomer details', () => {
  it('shows what the panel has: a default for each item, and its own ticks', () => {
    const p = project(), i = incomerItems(p, p.boards[0]);
    expect(i).toEqual({ amps: true, lamps: true, volts: true, trips: ['oc', 'sc', 'ef'], relays: ['EFR'], meter: '2500/5A CHECK METER', pmu: true, spd: 'T1+2' });
    expect(panelItems(p.boards[1])).toEqual({ amps: false, lamps: false, volts: false, trips: false, meter: false });
    const own = project({ incomerShows: { amps: false, meter: false } });
    expect(incomerItems(own, own.boards[0])).toMatchObject({ amps: false, lamps: true, volts: true });
    expect(incomerItems(own, own.boards[0]).meter).toBeUndefined();
  });

  it.each([['the drawing', project({}, OFF)], ['the board', project({ incomerShows: { show: false } })]])('switched off by %s leaves the breaker with its rating and setting, and the interlock', (_, p) => {
    expect(incomerItems(p, p.boards[0])).toEqual({ amps: false, lamps: false, volts: false, trips: [], relays: [], pmu: false, spd: undefined });
    const on = draw(project()), off = draw(p);
    for (const t of ['data-sym="pmu"', '>TO BMS<', 'data-sym="ammeter"', 'data-sym="voltmeter"', '>OC<', 'CT 2500/5A']) { expect(on, t).toContain(t); expect(off, t).not.toContain(t); }
    for (const t of ['INTERLOCK', 'Ir 0.9×In', 'SET@0.9', '2500']) expect(off, t).toContain(t);
    expect(off.match(/data-sym="spd"/g)).toHaveLength(1); // the sub-board's own, on its busbar
    const keys = legendEntries(p).map((e) => e.key);
    for (const k of ['am', 'lamps', 'pmu', 'trip', 'relay', 'ct']) expect(keys).not.toContain(k);
    expect(keys).toContain('emi');
  });

  it('makes an interlocked board shorter when off', () => {
    const h = (p: Project) => { const b = layoutSystem(p, 0, { frames: true }).boards.find((x) => x.board.id === 'MDB')!; return b.busY - b.headY; };
    expect([h(project()), h(drawnIncomers(project({}, OFF)))]).toEqual([200, 110]);
  });

  it('draws the items of an incomer that is not interlocked as their library symbols on its protection line', () => {
    const svg = draw(project({ standby: undefined, incomerShows: { trips: true, meter: true } }));
    expect(svg).toContain('>CT 2500/5A · Ir 0.9×In · EFR<');
    const xs = ['trip-oc', 'trip-sc', 'trip-ef', 'kwh', 'pmu'].map((id) => Number(svg.match(new RegExp(`data-sym="${id}" data-sym-x="([\\d.]+)"`))?.[1]));
    // Side by side from the CT outwards, none on another.
    for (let i = 1; i < xs.length; i++) expect(xs[i - 1] - xs[i]).toBeGreaterThanOrEqual(21);
  });

  it('never changes the BOQ, which counts each ticked item', () => {
    const list = (p: Project) => buildBom(p).map((l) => [l.key, l.qty]);
    expect(list(project({}, OFF))).toEqual(list(project()));
    expect(list(project({ incomerShows: { show: false } }))).toEqual(list(project()));
    const keys = buildBom(project({ incomerShows: { amps: false } })).map((l) => l.key);
    expect(keys).not.toContain('ammeter-ss');
    expect(keys).toEqual(expect.arrayContaining(['voltmeter-ss', 'lamps-ryb']));
  });

  it('is the same project when nothing is off', () => {
    const p = project();
    expect(drawnIncomers(p)).toBe(p);
  });

  it('an issued sheet keeps the setting it was issued with, until it is issued again', () => {
    const sheet: DrawingSheet = { id: 's', number: '1', title: '', kind: 'system', boards: ['MDB'], size: 'A1' }, set: DrawingSet = { prefix: '', sheets: [sheet] };
    const issue = (d: DrawingSet, p: Project) => issueSheets(d, ['s'], { date: '2026-12-27', purpose: 'FOR APPROVAL', description: '', bump: true }, undefined, (s) => sheetHash(p, d, s), undefined, undefined, p.drawing?.incomerDetails === false).set;
    const shown = (p: Project, d: DrawingSet) => drawnProject(p, d, d.sheets[0]).drawing?.incomerDetails !== false;
    const on = project(), off = project({}, OFF);
    expect([shown(on, set), shown(off, set)]).toEqual([true, false]);
    const a = issue(set, on), b = issue(set, off);
    expect([shown(off, a), shown(on, b)]).toEqual([true, false]);
    expect(sheetHash(off, a, a.sheets[0])).toBe(a.sheets[0].issuedHash); // the switch alone is no change since the issue
    expect(shown(off, issue(a, off))).toBe(false);
    expect(atIncomerSetting(on, a.sheets[0])).toBe(on);
  });
});
