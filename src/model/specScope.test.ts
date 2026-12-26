import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { newRiser } from '../calc/busbar';
import type { Feeder, Project } from '../types';
import { removeSection, withSectionIncluded, type SpecDoc } from './specDoc';
import { issueRevision } from './specRevisions';
import { applyMatch, matchProject } from './specScope';
import { starterSpec } from './specStarter';

const baseFeeder = (over: Partial<Feeder>): Feeder => ({
  id: 'F-X', boardId: 'MDB-1', name: 'Extra feeder', loadKw: 10, demandFactor: 1, powerFactor: 0.9,
  lengthM: 20, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 36, ...over
});

/** Bare project with none of the matchable equipment. */
const bareProject = (): Project => ({
  ...sampleProject,
  boards: sampleProject.boards.filter((b) => b.kind !== 'MCC').map((b) => ({ ...b, sourceKva: undefined })),
  feeders: sampleProject.feeders.filter((f) => f.loadType !== 'pv' && f.feedsBoardId !== 'MCC-1' && f.boardId !== 'MCC-1'),
  trays: undefined, rmus: undefined, gridSources: undefined, mvSources: undefined, upsSystems: undefined, busRisers: undefined, pv: undefined
});

describe('specScope — matchProject & applyMatch', () => {
  it('uses equipmentIn and detects containment from tray routes or feeder trayRoute, never adding containment (rules 1 & 3)', () => {
    const doc = starterSpec(sampleProject);
    // sampleProject has transformers, pv, mcc — no trays or trayRoute, while Cable containment starts included.
    expect(matchProject(doc, sampleProject)).toEqual([
      { key: 'containment', action: 'untick', sectionId: 'S13', title: 'Cable containment', found: 'No cable tray routes', what: 'Unticks the section; its wording stays' }
    ]);

    const withRoutes: Project = {
      ...sampleProject,
      trays: { routes: [{ id: 'R1', name: 'A', cables: [] }], settings: { method: 'fill', spacing: 'touching', spacingMm: 0, sparePct: 25, fillPct: 45, depthMm: 50, widths: [300], maxWidthMm: 600, includeEcc: false, trayType: 'Perforated tray' } }
    };
    expect(matchProject(doc, withRoutes)).toEqual([]);

    const withFeederRoute: Project = {
      ...sampleProject,
      feeders: sampleProject.feeders.map((f, i) => (i === 0 ? { ...f, trayRoute: 'A-B' } : f))
    };
    expect(matchProject(doc, withFeederRoute)).toEqual([]);

    // Containment never produces an add or tick row even if unticked or deleted while routes exist.
    expect(matchProject(withSectionIncluded(doc, 'S13', false), withRoutes)).toEqual([]);
    expect(matchProject(removeSection(doc, 'S13'), withRoutes)).toEqual([]);
  });

  it('matches by scopeKey exclusively when present, by whole-word title regex when absent, ignores near misses and appendices (rule 2)', () => {
    const p: Project = {
      ...sampleProject,
      boards: sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, standby: { kva: 500 } } : b)),
      gridSources: [{ id: 'G1', name: 'Grid', kv: 11, mvSwbKa: 25 }]
    };
    // Section with scopeKey 'transformers' renamed to include "MV switchgear" still covers ONLY transformers.
    const doc: SpecDoc = {
      title: 'Test',
      sections: [
        { id: 'A1', title: 'Transformers and MV switchgear', included: true, scopeKey: 'transformers', clauses: [] },
        { id: 'A2', title: 'Standby generator', included: true, clauses: [] },
        { id: 'A3', title: 'Solar PV system', included: true, clauses: [] },
        { id: 'A4', title: 'Motor control center', included: true, clauses: [] },
        { id: 'A5', title: 'Current transformers', included: true, clauses: [] },
        { id: 'A6', title: 'Uninterrupted supply', included: true, clauses: [] },
        { id: 'A7', title: 'PVC conduits', included: true, clauses: [] },
        { id: 'A8', title: 'MCCB switchboards', included: true, clauses: [] },
        { id: 'A9', title: 'Cable trays', included: true, clauses: [] },
        // Appendix with matching title and scopeKey never counts as covering mv or being unticked.
        { id: 'AP1', title: 'MV switchgear and RMUs', included: true, appendix: true, scopeKey: 'mv', clauses: [] },
        { id: 'AP2', title: 'UPS systems', included: true, appendix: true, clauses: [] }
      ]
    };
    const rows = matchProject(doc, p);
    // MV is NOT covered by A1 (scopeKey is transformers) nor AP1 (appendix), so MV is added;
    // Near misses A5..A8 and appendix AP2 are NOT unticked; only A9 (Cable trays) is unticked.
    expect(rows.map((r) => [r.key, r.action, r.sectionId])).toEqual([
      ['mv', 'add', undefined],
      ['containment', 'untick', 'A9']
    ]);

    // Without scopeKey, "Transformers and MV switchgear" covers both transformers and mv.
    const noKey: SpecDoc = { ...doc, sections: doc.sections.map((s) => (s.id === 'A1' ? { ...s, scopeKey: undefined } : s)) };
    expect(matchProject(noKey, p).map((r) => r.key)).toEqual(['containment']);
  });

  it('produces tick rows when an unticked section covers a present key and add rows when none does (rule 3)', () => {
    const doc = removeSection(withSectionIncluded(starterSpec(sampleProject), 'S3', false), 'S6');
    const rows = matchProject(doc, sampleProject);
    expect(rows.find((r) => r.key === 'transformers')).toEqual({
      key: 'transformers', action: 'tick', sectionId: 'S3', title: 'Distribution transformers',
      found: 'TX-1, 1,000 kVA', what: 'Ticks the section; its wording stays'
    });
    expect(rows.find((r) => r.key === 'pv')).toEqual({
      key: 'pv', action: 'add', title: 'Solar PV',
      found: 'Circuit Solar PV inverter on MDB-1', what: 'Adds the section after UPS systems'
    });
  });

  it('unticks only when all covered keys are absent, and lists each duplicate section separately (rule 4)', () => {
    // Combined title covers both transformers (present) and mv (absent) -> no untick row.
    const combined: SpecDoc = {
      title: 'Test',
      sections: [
        { id: 'X1', title: 'Transformers and MV switchgear', included: true, clauses: [] },
        { id: 'X2', title: 'Solar PV', included: true, clauses: [] },
        { id: 'X3', title: 'Rooftop PV array', included: true, clauses: [] }
      ]
    };
    // With transformers present (and PV absent): X1 stays, both X2 and X3 get untick rows.
    const noPv: Project = { ...sampleProject, feeders: sampleProject.feeders.filter((f) => f.loadType !== 'pv') };
    const rows = matchProject(combined, noPv);
    expect(rows.filter((r) => r.action === 'untick')).toEqual([
      { key: 'pv', action: 'untick', sectionId: 'X2', title: 'Solar PV', found: 'No solar PV', what: 'Unticks the section; its wording stays' },
      { key: 'pv', action: 'untick', sectionId: 'X3', title: 'Rooftop PV array', found: 'No solar PV', what: 'Unticks the section; its wording stays' }
    ]);
    // applyMatch for 'pv' unticks BOTH X2 and X3.
    const res = applyMatch(combined, noPv, ['pv']);
    expect(res.unticked).toEqual(['Solar PV', 'Rooftop PV array']);
    expect(res.doc.sections.find((s) => s.id === 'X2')!.included).toBe(false);
    expect(res.doc.sections.find((s) => s.id === 'X3')!.included).toBe(false);

    // When both transformers and mv are absent, X1 gives an untick row.
    const bare = bareProject();
    expect(matchProject({ title: 'Test', sections: [combined.sections[0]] }, bare)).toEqual([
      { key: 'mv', action: 'untick', sectionId: 'X1', title: 'Transformers and MV switchgear', found: 'No MV switchgear; No transformers', what: 'Unticks the section; its wording stays' }
    ]);
  });

  it('never offers to untick a title that also names something every project has; MV cables are not MV switchgear', () => {
    const doc = (...titles: string[]): SpecDoc => ({ title: 'T', sections: titles.map((title, i) => ({ id: `X${i}`, title, included: true, clauses: [] })) });
    expect(matchProject(doc('LV switchboards and motor control centres', 'Distribution boards and capacitor banks', 'Cables and containment', 'LV and MV cables'), bareProject())).toEqual([]);
    expect(matchProject(doc('MV switchboards', 'Cable trays'), bareProject()).map((r) => r.key)).toEqual(['mv', 'containment']);
    const mv: Project = { ...bareProject(), gridSources: [{ id: 'G1', name: 'Grid', kv: 11, mvSwbKa: 25 }] };
    expect(matchProject(doc('MV cables'), mv).map((r) => [r.key, r.action])).toEqual([['mv', 'add']]);
  });

  it('formats found text for every present equipment kind, caps at three with "and N more", and never prints undefined (rule 5)', () => {
    const p: Project = {
      ...sampleProject,
      boards: [
        ...sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, rmu: 'RMU-1', standby: { kva: 500 } } : b)),
        { id: 'MDB-2', name: 'MDB-2', kind: 'MDB', sourceKva: 1500, rmu: 'RMU-2' },
        { id: 'MDB-3', name: 'MDB-3', kind: 'MDB', sourceKva: 800 },
        { id: 'MDB-4', name: 'MDB-4', kind: 'MDB', sourceKva: 500 },
        { id: 'MCC-2', name: 'No rating MCC', kind: 'MCC', upstreamId: 'MDB-1' },
        { id: 'UPS-1', name: 'UPS board', kind: 'UPS', upstreamId: 'MDB-1', upsKva: 60 }
      ],
      rmus: [{ name: 'RMU-1', config: 'RRT' }, { name: 'RMU-2', config: 'RRT' }],
      upsSystems: [{
        id: 'U1', name: 'Server room UPS', loads: [{ id: 'L1', name: 'Racks', qty: 1, va: 20000 }],
        growthPct: 10, maxLoadingPct: 80, outputPf: 0.9, inverterEff: 0.95, autonomyMin: 15,
        chem: 'vrla', dcVoltage: 240, blockV: 12, ageing: 1.25, tempFactor: 1, designMargin: 1.1
      }],
      busRisers: [newRiser('R1', 'MDB-1')],
      feeders: [
        ...sampleProject.feeders,
        baseFeeder({ id: 'F-TX', name: 'In-line step-down', feedsBoardId: 'SMDB-FF', inlineTx: { sourceKva: 250, sourceImpedancePct: 4 } }),
        baseFeeder({ id: 'F-CAP', name: 'Main capacitor bank', loadType: 'capacitor', kvar: 100 }),
        baseFeeder({ id: 'F-BUS', name: 'Main busduct', busduct: { rMohmPerM: 0.04, xMohmPerM: 0.02, ratingA: 800 } })
      ]
    };
    const emptyDoc: SpecDoc = { title: 'Empty', sections: [] };
    const byKey = new Map(matchProject(emptyDoc, p).map((r) => [r.key, r.found]));
    expect(byKey.get('mv')).toBe('RMU-1; RMU-2');
    expect(byKey.get('transformers')).toBe('TX-1, 1,000 kVA; TX-2, 1,500 kVA; TX-3, 800 kVA; and 2 more');
    expect(byKey.get('generators')).toBe('MDB-1, 500 kVA');
    expect(byKey.get('ups')).toBe('UPS-1, 60 kVA; Server room UPS, 30 kVA');
    expect(byKey.get('pv')).toBe('Circuit Solar PV inverter on MDB-1');
    expect(byKey.get('pfc')).toBe('Main capacitor bank, 100 kvar');
    expect(byKey.get('mcc')).toBe('MCC-1, 400 A; MCC-2');
    expect(byKey.get('busbar')).toBe('Main busduct; Busbar riser R1');
    for (const v of byKey.values()) expect(v).not.toContain('undefined');

    // In-line transformer alone, PV array fallback, MV switchboard and MV source fallbacks.
    const pInline: Project = {
      ...bareProject(),
      feeders: [baseFeeder({ id: 'F-IN', feedsBoardId: 'SMDB-FF', inlineTx: { sourceKva: 250, sourceImpedancePct: 4 } })],
      pv: {} as Project['pv'],
      gridSources: [{ id: 'G1', name: 'Grid', kv: 11, mvSwbKa: 25 }]
    };
    const byInline = new Map(matchProject(emptyDoc, pInline).map((r) => [r.key, r.found]));
    expect(byInline.get('transformers')).toBe('In line to SMDB-FF, 250 kVA');
    expect(byInline.get('pv')).toBe('PV array');
    expect(byInline.get('mv')).toBe('MV switchboard');

    const pMvSrc: Project = { ...bareProject(), mvSources: [{ id: 'M1', name: 'MV wind', kind: 'wind', kva: 1000 }] };
    expect(matchProject(emptyDoc, pMvSrc).find((r) => r.key === 'mv')!.found).toBe('MV wind');
  });

  it('formats all nine absent descriptions and orders add/tick before untick in starter order (rules 5 & 6)', () => {
    // All 9 sections included in reverse order against a bare project -> untick rows sorted in starter order.
    const full = starterSpec();
    const allIncluded: SpecDoc = { ...full, sections: full.sections.map((s) => ({ ...s, included: true })).reverse() };
    const absentRows = matchProject(allIncluded, bareProject());
    expect(absentRows.map((r) => [r.key, r.found])).toEqual([
      ['mv', 'No MV switchgear'],
      ['transformers', 'No transformers'],
      ['generators', 'No standby generator'],
      ['ups', 'No UPS'],
      ['pv', 'No solar PV'],
      ['pfc', 'No capacitor bank'],
      ['mcc', 'No motor control centre'],
      ['busbar', 'No busbar trunking'],
      ['containment', 'No cable tray routes']
    ]);

    // Mix of add, tick and untick: add/tick first in starter order, then untick in starter order.
    const mixed: SpecDoc = {
      title: 'Mix',
      sections: [
        { id: 'S1', title: 'General requirements', included: true, clauses: [] },
        { id: 'S4', title: 'Standby generators and changeover', included: true, scopeKey: 'generators', clauses: [] },
        { id: 'S6', title: 'Solar PV', included: false, scopeKey: 'pv', clauses: [] },
        { id: 'S13', title: 'Cable containment', included: true, clauses: [] }
      ]
    };
    const rows = matchProject(mixed, sampleProject);
    expect(rows.map((r) => [r.action, r.key])).toEqual([
      ['add', 'transformers'],
      ['tick', 'pv'],
      ['add', 'mcc'],
      ['untick', 'generators'],
      ['untick', 'containment']
    ]);
  });

  it('never edits existing clauses, ignores unselected keys, and returns the same doc when nothing changes (rules 7 & 10)', () => {
    const base = starterSpec(sampleProject);
    const edited: SpecDoc = {
      ...base,
      sections: base.sections.map((s) => (s.id === 'S1' ? { ...s, clauses: [{ id: 'C1', kind: 'clause', text: 'My own wording.' }] } : s))
    };
    const beforeDoc = JSON.stringify(edited);
    const beforeProj = JSON.stringify(sampleProject);

    expect(applyMatch(edited, sampleProject, []).doc).toBe(edited);
    expect(applyMatch(edited, sampleProject, ['mv']).doc).toBe(edited);

    const res = applyMatch(edited, sampleProject, ['containment']);
    expect(res.unticked).toEqual(['Cable containment']);
    expect(res.doc.sections.find((s) => s.id === 'S1')!.clauses[0].text).toBe('My own wording.');
    expect(res.doc.sections.find((s) => s.id === 'S13')!.clauses).toEqual(edited.sections.find((s) => s.id === 'S13')!.clauses);
    // Input objects are not mutated.
    expect(JSON.stringify(edited)).toBe(beforeDoc);
    expect(JSON.stringify(sampleProject)).toBe(beforeProj);
  });

  it('assigns fresh ids unused in doc.sections, issued revisions, or sibling added sections (rule 8)', () => {
    // Issue a revision that contains S3 (transformers) and S6 (pv), then delete both from current doc.
    const issued = issueRevision(starterSpec(sampleProject), { id: 'A', description: 'Issued' }, new Date('2026-01-01'), sampleProject);
    const oldIds = new Set(issued.revisions![0].sections.flatMap((s) => [s.id, ...s.lines.map((l) => l.id)]));
    const stripped = removeSection(removeSection(issued, 'S3'), 'S6');
    const curIds = new Set(stripped.sections.flatMap((s) => [s.id, ...s.clauses.map((c) => c.id)]));

    const res = applyMatch(stripped, sampleProject, ['transformers', 'pv']);
    expect(res.added).toEqual(['Distribution transformers', 'Solar PV']);
    const addedSecs = res.doc.sections.filter((s) => s.scopeKey === 'transformers' || s.scopeKey === 'pv');
    expect(addedSecs).toHaveLength(2);
    const newIds: string[] = [];
    for (const s of addedSecs) {
      expect(s.included).toBe(true);
      expect(oldIds.has(s.id)).toBe(false);
      expect(curIds.has(s.id)).toBe(false);
      newIds.push(s.id);
      for (const c of s.clauses) {
        expect(oldIds.has(c.id)).toBe(false);
        expect(curIds.has(c.id)).toBe(false);
        newIds.push(c.id);
      }
    }
    expect(new Set(newIds).size).toBe(newIds.length); // no duplicates across sibling added sections
  });

  it('places added sections in starter order, before the first appendix, or first when none precede them (rule 9)', () => {
    // Case A: earlier starter section exists -> straight after it; multiple added keep starter order.
    const docA: SpecDoc = {
      title: 'A',
      sections: [
        { id: 'S1', title: 'General requirements', included: true, clauses: [] },
        { id: 'S8', title: 'LV switchboards', included: true, clauses: [] }
      ]
    };
    const resA = applyMatch(docA, sampleProject, ['transformers', 'pv', 'mcc']);
    expect(resA.doc.sections.map((s) => s.title)).toEqual([
      'General requirements', 'Distribution transformers', 'Solar PV', 'LV switchboards', 'Motor control centres'
    ]);

    // Case B: no earlier starter section, later starter exists -> before it ("Adds the section first").
    const docB: SpecDoc = {
      title: 'B',
      sections: [{ id: 'S8', title: 'LV switchboards', included: true, clauses: [] }]
    };
    expect(matchProject(docB, sampleProject).find((r) => r.key === 'transformers')!.what).toBe('Adds the section first');
    const resB = applyMatch(docB, sampleProject, ['transformers', 'pv']);
    expect(resB.doc.sections.map((s) => s.title)).toEqual(['Distribution transformers', 'Solar PV', 'LV switchboards']);

    // Case C: no starter sections at all, with an appendix -> after last numbered section, always before first appendix.
    const docC: SpecDoc = {
      title: 'C',
      sections: [
        { id: 'X1', title: 'Preliminaries', included: true, clauses: [] },
        { id: 'AP1', title: 'Schedules', included: true, appendix: true, clauses: [] }
      ]
    };
    expect(matchProject(docC, sampleProject).find((r) => r.key === 'transformers')!.what).toBe('Adds the section after Preliminaries');
    const resC = applyMatch(docC, sampleProject, ['transformers', 'mcc']);
    expect(resC.doc.sections.map((s) => s.title)).toEqual(['Preliminaries', 'Distribution transformers', 'Motor control centres', 'Schedules']);

    // Case D: only an appendix -> first, before the appendix.
    const docD: SpecDoc = {
      title: 'D',
      sections: [{ id: 'AP1', title: 'Schedules', included: true, appendix: true, clauses: [] }]
    };
    expect(matchProject(docD, sampleProject).find((r) => r.key === 'transformers')!.what).toBe('Adds the section first');
    const resD = applyMatch(docD, sampleProject, ['transformers', 'pv']);
    expect(resD.doc.sections.map((s) => s.title)).toEqual(['Distribution transformers', 'Solar PV', 'Schedules']);
  });
});
