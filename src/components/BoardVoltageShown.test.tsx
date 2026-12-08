// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ResultsTable from './ResultsTable';
import SingleLineDiagram from './SingleLineDiagram';
import SystemDiagram from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { startSamples } from '../model/startSamples';
import { boardVoltageV } from '../calc/boardVoltage';
import { evaluateProject, faultCurrentKA, faultWithUnits, impedanceToBoard } from '../calc/electrical';
import { buildAnnotations, DEFAULT_LAYERS } from '../diagram/annotations';
import { equipmentSchedule } from '../docs/schedules';
import { exportDss } from '../engines/opendss/exportDss';
import type { Board, Feeder, Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const draw = (p: Project): string => {
  const run = evaluateProject(p);
  return renderToStaticMarkup(
    <SystemDiagram project={p} calcProject={p} results={run} annotations={buildAnnotations(p, run)} layers={{ ...DEFAULT_LAYERS, fault: true }}
      selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />
  );
};
const dss = (p: Project): string => exportDss(p).script.replace(/^! Exported:.*$/m, '');
const withBoardVoltages = (p: Project): Project => ({ ...p, boards: p.boards.map((b) => ({ ...b, voltageV: p.voltageV })) });
const withoutBoardVoltages = (p: Project): Project => ({ ...p, boards: p.boards.map(({ voltageV: _v, ...b }) => b) });

const projects: [string, Project][] = [['demonstration project', sampleProject], ...startSamples().map((s): [string, Project] => [s.file, s.project])];

describe('a project with no board voltage', () => {
  it.each(projects)('%s: the drawing, the equipment schedule and the OpenDSS export are as with every board at the project voltage', (_n, p) => {
    expect(p.boards.some((b) => b.voltageV !== undefined)).toBe(false);
    const q = withBoardVoltages(p);
    expect(draw(withoutBoardVoltages(p))).toBe(draw(p));
    expect(draw(q).replace(/<title>[^<]*<\/title>/g, '')).toBe(draw(p).replace(/<title>[^<]*<\/title>/g, ''));
    expect(JSON.stringify(equipmentSchedule(q))).toBe(JSON.stringify(equipmentSchedule(p)));
    expect(dss(q)).toBe(dss(p));
  });
});

describe('a 415 V main board with a 500 kVA, 6 % in-line transformer to a 690 V board', () => {
  const load: Feeder = { id: 'L-SUB', boardId: 'SUB', name: 'Load', loadKw: 200, demandFactor: 1, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 70, cores: 4, breakerRatingA: 250, breakerIcuKa: 36 };
  const p: Project = {
    ...sampleProject,
    faultPoints: undefined,
    boards: [...sampleProject.boards, { id: 'SUB', name: 'SUB', kind: 'SMDB', upstreamId: 'MDB-1', voltageV: 690 } as Board],
    feeders: [...sampleProject.feeders, { id: 'INC-SUB', boardId: 'MDB-1', name: 'To SUB', feedsBoardId: 'SUB', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 50, cableCsaMm2: 95, cores: 4, breakerRatingA: 400, breakerIcuKa: 36, inlineTx: { sourceKva: 500, sourceImpedancePct: 6, vectorGroup: 'Dyn11' } }, load]
  };
  const run = evaluateProject(p);

  it('the main board head shows 415 V, and the busbar of the board below, drawn with its own project, 690 V', () => {
    const el = document.createElement('div');
    el.innerHTML = draw(p);
    expect([...el.querySelectorAll('text.m')].map((t) => t.textContent)).toContain('415 V');
    const sub = p.boards.find((b) => b.id === 'SUB')!;
    const bus = (b: Board) => renderToStaticMarkup(<SingleLineDiagram board={b} project={p} results={run.filter((r) => r.feeder.boardId === b.id)} selected={null} onSelect={noop} />);
    expect(bus(sub)).toContain('SUB · 690 V');
    expect(bus(p.boards.find((b) => b.id === 'MDB-1')!)).toContain('MDB-1 · 415 V');
    expect(boardVoltageV(p, 'SUB')).toBe(690);
  });

  it('the fault level at SUB is worked out at 690 V', () => {
    // Hand figures (see inlineTxFull.test.ts): Z at SUB = 25.52 + j83.12 mohm, Ik″ = 1.05 × 690 ÷ (√3 × 86.95 mohm) = 4.81 kA.
    const a = buildAnnotations(p, run);
    const kA = faultCurrentKA(impedanceToBoard(p, 'SUB'), 690);
    expect(Math.round(kA * 100) / 100).toBe(4.81);
    expect(a.boards.SUB.faultKA).toBeCloseTo(faultWithUnits(p, 'SUB', impedanceToBoard(p, 'SUB')).ikKa, 9); // 4.81 + the PV circuit on MDB-1 (4.82 kA)
    expect(Math.round(a.boards.SUB.faultKA! * 100) / 100).toBe(4.82);
    expect(a.boards.SUB.voltageV).toBeCloseTo((690 * a.boards.SUB.voltagePct!) / 100, 9);
  });

  it('the OpenDSS export writes the 690 V bus at 0.69 kV, the in-line transformer as a Transformer element, and a voltage base for each level', () => {
    const s = dss(p);
    expect(s).toMatch(/New Transformer\.TXI_INC-SUB phases=3 windings=2 buses=\[bb_MDB-1 tx_INC-SUB\] conns=\[delta wye\] kVs=\[0\.415 0\.69\] kVAs=\[500 500\]/);
    expect(s).toMatch(/New Line\.INC-SUB phases=3 bus1=tx_INC-SUB bus2=bb_SUB /);
    expect(s).toMatch(/New Load\.L-SUB bus1=ld_L-SUB phases=3 kv=0\.69 /);
    expect(s).toContain('Set voltagebases=[11 0.415 0.69]');
  });

  it('the in-line circuit shows the breaker-side Ib, 327.34 A, beside its 400 A breaker', () => {
    // 200 kW at PF 0.85 at 690 V: Ib = 200 ÷ 0.85 ÷ (√3 × 0.69) = 196.88 A; on the 415 V side × 690 ÷ 415 = 327.34 A.
    const r = run.find((x) => x.feeder.id === 'INC-SUB')!;
    expect(Math.round(r.ib * 100) / 100).toBe(196.88);
    expect(Math.round(r.breakerIb! * 100) / 100).toBe(327.34);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<ResultsTable results={run.filter((x) => x.feeder.id === 'INC-SUB')} vdLimitPct={p.vdLimitPct} selected={null} onSelect={noop} />));
    act(() => ([...host.querySelectorAll('button')].find((x) => x.textContent === 'Protection') as HTMLElement).click());
    const cells = [...host.querySelectorAll('tbody td')].map((c) => c.textContent);
    expect(cells.slice(0, 3)).toEqual(['INC-SUB', '327.3', '400']);
    act(() => root.unmount());
  });
});
