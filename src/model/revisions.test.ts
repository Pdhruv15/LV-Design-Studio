import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { updateCircuit, addCircuit } from './schedule';
import { changedSinceRevision, currentRevision, diffProjects, issueRevision, nextRevisionId, restoreRevision, revisionStamp, snapshotOf } from './revisions';

describe('revisions', () => {
  it('issues A, B, C… with date, description and a frozen copy', () => {
    const a = issueRevision(sampleProject, { description: 'First submission', by: 'PG', date: '2026-09-27' });
    expect(currentRevision(a)).toMatchObject({ id: 'A', date: '2026-09-27', description: 'First submission', by: 'PG' });
    expect(currentRevision(a)!.snapshot).not.toHaveProperty('revisions');
    const b = issueRevision(a, { description: 'DEWA comments' });
    expect(b.revisions!.map((r) => r.id)).toEqual(['A', 'B']);
    expect(revisionStamp(b)).toMatch(/^REV B · \d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(revisionStamp(a)).toBe('REV A · 27 Sep 2026');
    expect(revisionStamp(sampleProject)).toBe('REV A (draft)');
  });

  it('continues past Z with AA', () => {
    const p = { ...sampleProject, revisions: Array.from({ length: 26 }, () => currentRevision(issueRevision(sampleProject, { description: '' }))!) };
    expect(nextRevisionId(p)).toBe('AA');
  });

  it('the frozen copy does not change when the design does', () => {
    const a = issueRevision(sampleProject, { description: 'A' });
    const edited = updateCircuit(a, 'DB-GF1-R3', { points: { cooker: 2 } });
    expect(currentRevision(edited)!.snapshot.feeders.find((f) => f.id === 'DB-GF1-R3')!.points).toEqual({ cooker: 1 });
    expect(changedSinceRevision(a)).toBe(false);
    expect(changedSinceRevision(edited)).toBe(true);
  });

  it('lists added, removed and changed circuits with from → to per field', () => {
    let p = updateCircuit(sampleProject, 'DB-GF1-R1', { points: { ltg: 14 }, remarks: 'Chandelier' });
    p = addCircuit(p, 'DB-GF1', 'R', 9).project;
    p = { ...p, feeders: p.feeders.filter((f) => f.id !== 'DB-GF1-B1') };
    const d = diffProjects(snapshotOf(sampleProject), p);
    const byId = new Map(d.changes.map((c) => [c.id, c]));
    expect(byId.get('DB-GF1-R9')).toMatchObject({ kind: 'added', what: 'circuit', label: 'DB-GF1 R9' });
    expect(byId.get('DB-GF1-B1')).toMatchObject({ kind: 'removed', what: 'circuit', label: 'DB-GF1 B1 (External lighting)' });
    const r1 = byId.get('DB-GF1-R1')!;
    expect(r1.kind).toBe('changed');
    expect(r1.fields).toContainEqual({ field: 'Points', from: 'ltg 12', to: 'ltg 14' });
    expect(r1.fields).toContainEqual({ field: 'Load (kW)', from: '1.2', to: '1.4' });
    expect(r1.fields).toContainEqual({ field: 'Remarks', from: '—', to: 'Chandelier' });
    const db = d.boardKw.find((b) => b.boardId === 'DB-GF1')!;
    expect(db.to - db.from).toBeCloseTo(0.2 - 1.0, 9); // +2 lights, −External lighting (10 × 100 W)
  });

  it('a value given from upstream, or a change inside the incoming cable, is an engineering change of the panel', () => {
    const base = { ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { id: b.id, name: b.name, supply: { faultKa: 25, vdUsedPct: 1.6, incomer: { cableCsaMm2: 240, lengthM: 20 } } } : b)) };
    const edit = (supply: object) => ({ ...base, boards: base.boards.map((b) => (b.id === 'MDB-1' ? { ...b, supply } : b)) });
    for (const supply of [{ faultKa: 25, vdUsedPct: 2.1, incomer: { cableCsaMm2: 240, lengthM: 20 } }, { faultKa: 25, vdUsedPct: 1.6, incomer: { cableCsaMm2: 240, lengthM: 25 } }, { faultKa: 25, vdUsedPct: 1.6, zeOhm: 0.1, incomer: { cableCsaMm2: 240, lengthM: 20 } }]) {
      const c = diffProjects(snapshotOf(base), snapshotOf(edit(supply))).changes.find((x) => x.id === 'MDB-1')!;
      expect(c).toMatchObject({ kind: 'changed', what: 'board', class: 'engineering' });
      expect(c.fields[0].field).toBe('Incoming supply');
    }
  });

  it('reports board and project setting changes, and nothing for identical projects', () => {
    expect(diffProjects(snapshotOf(sampleProject), sampleProject).changes).toEqual([]);
    const p = {
      ...sampleProject,
      vdLimitPct: 5,
      boards: sampleProject.boards.map((b) => (b.id === 'DB-GF1' ? { ...b, pointWatts: { ...b.pointWatts, ltg: 120 } } : b))
    };
    const d = diffProjects(snapshotOf(sampleProject), p);
    expect(d.changes.find((c) => c.what === 'project')!.fields).toEqual([{ field: 'VD limit (%)', from: '4', to: '5' }]);
    expect(d.changes.find((c) => c.id === 'DB-GF1')!.fields[0].field).toBe('WATT / UNIT');
  });

  it('restores a revision but keeps the history', () => {
    const a = issueRevision(sampleProject, { description: 'A' });
    const edited = updateCircuit(a, 'DB-GF1-R3', { points: { cooker: 2 } });
    const b = issueRevision(edited, { description: 'B' });
    const back = restoreRevision(b, 'A');
    expect(back.feeders.find((f) => f.id === 'DB-GF1-R3')!.points).toEqual({ cooker: 1 });
    expect(back.revisions!.map((r) => r.id)).toEqual(['A', 'B']);
  });

  it('restoreRevision keeps admin/bookkeeping fields and restores engineering info fields', () => {
    const start = { ...sampleProject, id: 'p-1', status: 'design' as const, tags: ['old'], info: { owner: 'Old owner', mdDemandFactor: 0.75, builtUpAreaM2: 400 } };
    const revA = issueRevision(start, { description: 'A' });
    const later = { ...revA, status: 'approved' as const, tags: ['final'], notes: 'Approved', info: { owner: 'New owner', mdDemandFactor: 0.9, builtUpAreaM2: 500 } };
    const restored = restoreRevision(later, 'A');
    expect(restored.id).toBe('p-1');
    expect(restored.status).toBe('approved');
    expect(restored.tags).toEqual(['final']);
    expect(restored.notes).toBe('Approved');
    expect(restored.info).toEqual({ owner: 'New owner', mdDemandFactor: 0.75, builtUpAreaM2: 400 });
    // When the restored revision had no engineering info fields, they are cleared while admin info stays.
    const noEng = issueRevision({ ...sampleProject, info: { owner: 'Old owner' } }, { description: 'A' });
    const withEng = { ...noEng, info: { owner: 'Current owner', mdDemandFactor: 0.8 } };
    expect(restoreRevision(withEng, 'A').info).toEqual({ owner: 'Current owner' });
  });

  it('formats loadItems and spareWays field changes cleanly', () => {
    const edited = {
      ...sampleProject,
      boards: sampleProject.boards.map((b) => (b.id === 'DB-GF1' ? { ...b, spareWays: [{ id: 'sp1', kind: 'spare' as const, phase: 'R' as const, way: 3, ratingA: 20 }, { id: 'sp2', kind: 'space' as const, phase: 'RYB' as const, ratingA: 63 }] } : b)),
      feeders: sampleProject.feeders.map((f) => (f.id === 'DB-GF1-R1' ? { ...f, loadItems: [{ pointType: 'ltg' as const, quantity: 6, unitWatts: 10, name: 'L1' }] } : f))
    };
    const d = diffProjects(snapshotOf(sampleProject), edited);
    expect(d.changes.find((c) => c.id === 'DB-GF1')!.fields).toContainEqual({ field: 'Spares and spaces', from: '—', to: 'SPARE R3 20 A, SPACE TP' });
    expect(d.changes.find((c) => c.id === 'DB-GF1-R1')!.fields.find((f) => f.field === 'Load items')).toMatchObject({ from: '—' });
  });
});
