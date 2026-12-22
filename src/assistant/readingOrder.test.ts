import { describe, expect, it } from 'vitest';
import { readCommand } from './reader';

describe('reading order: the rules read fixed forms and leave loose wording to the model', () => {
  it.each([
    'show me the ESMDB boards on GF',
    'show first floor demand load pls',
    'show me which checks are failng right now?',
    'show all ckts in DB-14 pls',
    'check the max demand for level RF',
    'rank the DBs by max demand',
    'go to b.o.q screen',
  ])('leaves a loose sentence unread: %s', (sentence) => {
    expect(['unclear', 'question']).toContain(readCommand(sentence).type);
    expect(readCommand(sentence).type === 'goto').toBe(false);
  });

  it('reads a demand question about one board as a board question', () => {
    expect(readCommand('tell me the max demand for SMDB-3095')).toEqual({
      v: 1,
      type: 'question',
      question: { tool: 'get_panel', panel: 'SMDB-3095' },
    });
  });

  it('keeps the project summary for project-wide demand questions', () => {
    for (const s of ['total max demand', 'open the project summary', 'tell me the total connected load for the site', 'project summary across all risers']) {
      expect(readCommand(s), s).toMatchObject({ type: 'question', question: { tool: 'project_summary' } });
    }
  });

  it('drops filler words from a go-to that names a board', () => {
    expect(readCommand('locate riser board MCC-632 on the floor plan')).toMatchObject({ type: 'goto', panel: 'MCC-632', words: [] });
    expect(readCommand('open the BOQ now')).toMatchObject({ type: 'goto', view: 'boq', words: [] });
  });

  it('scopes a filtered question to a board named without in/on/for', () => {
    expect(readCommand('chk EDB 59 feeders above 85% utilisation')).toMatchObject({
      type: 'question',
      question: { tool: 'circuit_results', panel: 'EDB-59' },
    });
    expect(readCommand('ckts above 100a in DB-11')).toMatchObject({ type: 'question', question: { tool: 'circuit_results', panel: 'DB-11' } });
    expect(readCommand('cables over 4% voltage drop')).toMatchObject({ type: 'question', question: { tool: 'circuit_results' } });
    expect((readCommand('cables over 4% voltage drop') as { question: { panel?: string } }).question.panel).toBeUndefined();
  });

  it('refuses MV equipment and export formats as not supported', () => {
    for (const s of ['install MV unit MV-SWG-1 feeding MDB-410', 'put a 33 kV VCB incomer ahead of SMDB-442', 'kindly dump the max demand table to CSV']) {
      expect(readCommand(s), s).toMatchObject({ type: 'refused', reason: 'not-supported' });
    }
  });

  it('leaves the connected load of a board, a level or a board kind to the model', () => {
    for (const s of ['what is DB-7288 connected load', 'give me the connected load on the ground floor', 'which DBs have the biggest connected load']) {
      expect(readCommand(s).type, s).toBe('unclear');
    }
    expect(readCommand('total connected load for the whole job')).toMatchObject({ question: { tool: 'project_summary' } });
  });

  it('refuses a request to send the demand report as not supported', () => {
    expect(readCommand('email the max demand report to the client')).toMatchObject({ type: 'refused', reason: 'not-supported' });
  });

  it('writes a lower-case building in the usual way', () => {
    expect(readCommand('rename wing east to East Block')).toMatchObject({
      type: 'setup',
      command: { kind: 'renameBuilding', from: 'Wing East', to: 'East Block' },
    });
  });

  it('keeps every old behaviour when the new reading order is switched off', () => {
    expect(readCommand('tell me the max demand for SMDB-3095', { changeCommands: false })).toMatchObject({ question: { tool: 'project_summary' } });
    expect(readCommand('locate riser board MCC-632 on the floor plan', { changeCommands: false })).toMatchObject({ words: ['locate', 'riser', 'board'] });
  });
});
