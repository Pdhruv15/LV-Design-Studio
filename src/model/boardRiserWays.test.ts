import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { boardSummary, boardTotals } from '../calc/summary';
import { panelSummary } from '../calc/panelDemand';
import { addG10RiserMockup } from './riserMockup';
import { groupBoardWays } from './boardRiserWays';
import type { Project } from '../types';

const g10Standalone = () => addG10RiserMockup({ ...sampleProject, boards: [], feeders: [], busRisers: [], building: undefined });

describe('groupBoardWays', () => {
  it('collapses G+10 riser into 1 outgoing way with 11 tap-offs and exact totals', () => {
    const g10 = g10Standalone();
    const g = groupBoardWays(g10.project, g10.sourceBoardId);

    expect(g.wayCount).toBe(1);
    expect(g.ways).toHaveLength(1);
    expect(g.risers).toHaveLength(1);
    expect(g.groupedFeederIds.size).toBe(11);

    const w = g.risers[0];
    expect(w.riser.id).toBe(g10.riserId);
    expect(w.tapOffCount).toBe(11);
    expect(w.tapOffs).toHaveLength(11);
    expect(w.breakerDevice).toBe('ACB');
    expect(w.breakerRatingA).toBe(800);
    expect(w.faultKa).toBe(50);
    expect(w.buswayRatingA).toBe(1000);
    expect(w.materialLabel).toBe('Cu');
    expect(w.lengthM).toBeCloseTo(52.9, 1);
    expect(w.tclKw).toBeCloseTo(625.0, 2);
    expect(w.mdlKw).toBeCloseTo(500.0, 2);
    expect(w.designA).toBeCloseTo(772.9, 1);
    expect(w.phases.R).toBeCloseTo(625 / 3, 4);
    expect(w.phases.Y).toBeCloseTo(625 / 3, 4);
    expect(w.phases.B).toBeCloseTo(625 / 3, 4);

    // Decision A invariant: source board electrical calculations match exactly.
    const srcBoard = g10.project.boards.find((b) => b.id === g10.sourceBoardId)!;
    const ps = panelSummary(g10.project, srcBoard);
    const bt = boardTotals(g10.project, g10.sourceBoardId);
    const bs = boardSummary(g10.project, srcBoard);
    expect(ps.tclKw).toBeCloseTo(625.0, 2);
    expect(ps.mdlKw).toBeCloseTo(500.0, 2);
    expect(bt.demandKw).toBeCloseTo(500.0, 2);
    expect(bs.currentA).toBeCloseTo(772.9, 1);

    // Tap-off details & footnote.
    expect(w.tapOffs[0].board.id).toBe('BLD-G10-SMDB-G');
    expect(w.tapOffs[0].tapOffA).toBe(125);
    expect(w.tapOffs[0].breakerRatingA).toBe(125);
    expect(w.tapOffs[0].tclKw).toBeCloseTo(75.0, 2);
    expect(w.tapOffs[0].mdlKw).toBeCloseTo(60.0, 2);
    expect(w.tapOffs[0].currentA).toBeCloseTo(92.7, 1);
    expect(w.tapOffs[1].board.id).toBe('BLD-G10-SMDB-L01');
    expect(w.tapOffs[1].tapOffA).toBe(100);
    expect(w.tapOffs[1].mdlKw).toBeCloseTo(44.0, 2);
    expect(w.noteIndex).toBe(1);
    expect(w.noteText).toContain('Note 1:');
    expect(w.noteText).toContain('800 A TP ACB');
    expect(w.noteText).toContain('1000 A Cu busway, 52.9 m');
    expect(w.noteText).toContain('BLD-G10-SMDB-G (125 A, 60.00 kW MD)');
    expect(w.noteText).toContain('BLD-G10-SMDB-L01 to BLD-G10-SMDB-L10 (10 × 100 A, 44.00 kW MD each)');
  });

  it('keeps non-riser feeders beside the riser way on a mixed board', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    const baseOutgoing = sampleProject.feeders.filter((f) => f.boardId === 'MDB-1');
    const g = groupBoardWays(m.project, 'MDB-1');

    expect(g.risers).toHaveLength(1);
    expect(g.wayCount).toBe(baseOutgoing.length + 1);
    expect(g.ways.filter((w) => w.kind === 'feeder')).toHaveLength(baseOutgoing.length);
    expect(g.ways.filter((w) => w.kind === 'riser')).toHaveLength(1);
  });

  it('returns boards with no busbar risers completely unchanged', () => {
    for (const b of sampleProject.boards) {
      const g = groupBoardWays(sampleProject, b.id);
      expect(g.risers).toHaveLength(0);
      expect(g.groupedFeederIds.size).toBe(0);
      expect(g.ways.every((w) => w.kind === 'feeder')).toBe(true);
    }
  });

  it('uses riserIncomerBreakerType (MCCB when explicit feeding feeder has device MCCB)', () => {
    const g10 = g10Standalone();
    const p: Project = {
      ...g10.project,
      feeders: [
        ...g10.project.feeders,
        {
          id: g10.riserId,
          boardId: g10.sourceBoardId,
          name: 'Riser incomer',
          loadKw: 0,
          demandFactor: 1,
          powerFactor: 0.9,
          lengthM: 15,
          cableCsaMm2: 240,
          cores: 4,
          breakerRatingA: 800,
          breakerIcuKa: 50,
          device: 'MCCB'
        }
      ]
    };
    const g = groupBoardWays(p, g10.sourceBoardId);
    expect(g.wayCount).toBe(1);
    expect(g.risers[0].breakerDevice).toBe('MCCB');
  });

  it('includes downstream panels via downstreamSummary on tap-off labels', () => {
    const g10 = g10Standalone();
    const p: Project = {
      ...g10.project,
      boards: [
        ...g10.project.boards,
        { id: 'DB-L01-A', name: 'Flat A', kind: 'DB', upstreamId: 'BLD-G10-SMDB-L01' }
      ],
      feeders: [
        ...g10.project.feeders,
        {
          id: 'INC-DB-L01-A', boardId: 'BLD-G10-SMDB-L01', feedsBoardId: 'DB-L01-A', name: 'DB-L01-A',
          loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 10, cableCsaMm2: 16, cores: 4,
          breakerRatingA: 63, breakerIcuKa: 10, breakerType: 'C'
        }
      ]
    };
    const g = groupBoardWays(p, g10.sourceBoardId);
    const l01 = g.risers[0].tapOffs.find((t) => t.board.id === 'BLD-G10-SMDB-L01')!;
    expect(l01.boardSummaryLabel).toBe('BLD-G10-SMDB-L01 + 1 panel (DB)');
  });
});
