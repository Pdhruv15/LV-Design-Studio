import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SingleLineDiagram from './SingleLineDiagram';
import { sampleProject } from '../data/sampleProject';
import { evaluateProject } from '../calc/electrical';
import { onSld } from '../model/sldScope';
import type { Project, SpareWay } from '../types';

/** The Board view draws each circuit's library symbol just above its card. */
const results = evaluateProject(sampleProject);
const view = (boardId: string) => {
  const board = sampleProject.boards.find((b) => b.id === boardId)!;
  return renderToStaticMarkup(
    <SingleLineDiagram board={board} project={sampleProject} results={results.filter((r) => r.feeder.boardId === boardId)} selected={null} onSelect={() => {}} />
  );
};

describe('Board view symbols', () => {
  it('draws a load symbol above each load card (SMDB-FF)', () => {
    const svg = view('SMDB-FF');
    expect(svg).toContain('>IT</text>'); // FF-IT: IT / data equipment box
    expect(svg).toContain('>L</text>'); // FF-LAB: other load
    expect(svg.match(/<g class="iec"/g)!.length).toBeGreaterThanOrEqual(8); // a breaker and a symbol per circuit
  });

  it('draws the board\'s symbol below a way that feeds a board (SMDB-GF → DB-GF1)', () => {
    expect(view('SMDB-GF')).toContain('data-sym="p-db"');
  });

  it('draws motors on an MCC as the motor symbol, the fire pump marked FP, at load size', () => {
    const svg = view('MCC-1');
    expect(svg).toContain('>3~</text>');
    expect(svg).toContain('>FP</text>');
    expect(svg).toMatch(/<circle cx="[\d.]+" cy="252" r="12.25"/); // big enough for M and 3~ inside
  });

  it('ends a way to a board in its symbol, with a card for the board name, TCL and MDL', () => {
    const svg = view('SMDB-GF');
    expect(svg).toMatch(/<rect x="[\d.]+" y="241.06" width="43.75" height="21.88"/); // DB symbol at load size
    expect(svg).toContain('>DB-GF1</text>');
    expect(svg).toMatch(/>TCL [\d,]+\.\d\d kW</);
    expect(svg).toMatch(/>MDL [\d.]+ kW · \d+ A</);
    expect(svg).not.toContain('→ DB-GF1');
  });

  it('keeps the incomer breaker clear of the busbar, with a run of line below it', () => {
    const svg = view('SMDB-FF');
    expect(svg).toMatch(/<line x1="([\d.]+)" y1="86" x2="\1" y2="118"/);
  });
});

describe('Board view: a main board\'s incoming supply', () => {
  it('names the MV voltage of its grid source, 11 kV without one', () => {
    const board = sampleProject.boards.find((b) => b.id === 'MDB-1')!;
    const draw = (project?: Project) => renderToStaticMarkup(<SingleLineDiagram board={board} project={project} results={[]} selected={null} onSelect={() => {}} />);
    expect([draw(sampleProject), draw()].every((svg) => svg.includes('>11 kV incoming</text>'))).toBe(true);
    expect(draw({ ...sampleProject, gridSources: [{ id: 'G', name: 'G', kv: 22 }] })).toContain('>22 kV incoming</text>');
  });
});

describe('Board view: way count of the final circuits box', () => {
  const db = sampleProject.boards.find((b) => b.id === 'DB-GF1')!;
  const own = results.filter((r) => r.feeder.boardId === db.id && !onSld(r.feeder)).slice(0, 7);
  const draw = (spareWays?: SpareWay[]) => renderToStaticMarkup(<SingleLineDiagram board={{ ...db, spareWays }} project={sampleProject} results={own} selected={null} onSelect={() => {}} />);
  it('counts spares with the circuits: 7 circuits and 2 spares are 9 ways', () => {
    const svg = draw([{ id: 'sp1', kind: 'spare', phase: 'R', way: 20, ratingA: 20 }, { id: 'sp2', kind: 'space', phase: 'Y', way: 20, ratingA: 20 }]);
    expect(own).toHaveLength(7);
    expect(svg).toContain('>9 ways</text>');
    expect(svg).toContain('>7 circuits · ');
  });
  it('is the circuits alone without spares', () => expect(draw()).toContain('>7 ways</text>'));
});
