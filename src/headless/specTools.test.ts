// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { withClause, type SpecDoc } from '../model/specDoc';
import { starterSpec } from '../model/specStarter';
import { issueRevision } from '../model/specRevisions';
import type { Project } from '../types';
import { callTool, offeredTools, toolByName, type ToolContext } from './tools';

const canLink = (() => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lvds-spec-link-'));
  try { fs.symlinkSync(path.join(d, 'x'), path.join(d, 'y')); return true; } catch { return false; } finally { fs.rmSync(d, { recursive: true, force: true }); }
})();

let root: string, folder: string, outside: string;
let ctx: ToolContext;
const file = (n: string) => path.join(folder, `${n}.json`);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool results are checked field by field
const run = async (name: string, args: Record<string, unknown>): Promise<Record<string, any>> => (await callTool(toolByName(name)!, args, ctx)) as Record<string, any>;
const exportsDir = () => path.join(folder, 'Exports');
const exported = () => (fs.existsSync(exportsDir()) ? fs.readdirSync(exportsDir(), { recursive: true }).map(String).filter((f) => /\.\w+$/.test(f)) : []);

function editedSpec(): SpecDoc {
  const base: SpecDoc = {
    title: 'LV Electrical Specification',
    sections: [
      {
        id: 'S1', title: 'General', included: true,
        clauses: [
          { id: 'c1', kind: 'clause', text: 'Project: {{project.name}}. Document ref: {{doc.number}}.' },
          { id: 'c2', kind: 'clause', text: 'System voltage: {{project.voltage}}.' }
        ]
      },
      {
        id: 'S2', title: 'Switchgear', included: true,
        clauses: [{ id: 'c3', kind: 'clause', text: 'Main board: {{main.id}}.' }]
      },
      {
        id: 'S3', title: 'Excluded Section', included: false,
        clauses: [{ id: 'c4', kind: 'clause', text: 'Excluded clause {{lightning.class}}.' }]
      }
    ]
  };
  const issued = issueRevision(base, { id: 'A', description: 'Issued for review', by: 'A. Engineer' }, new Date('2026-01-15'));
  return withClause(issued, 'S2', 'c3', { text: 'Main switchboard: {{main.id}} (revised).' });
}

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lvds-spec-'));
  process.env.LVDS_APP_DATA = path.join(root, 'app');
});
afterAll(() => { delete process.env.LVDS_APP_DATA; fs.rmSync(root, { recursive: true, force: true }); });
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(root, 'projects-'));
  outside = fs.mkdtempSync(path.join(root, 'outside-'));
  const withSpec: Project = { ...sampleProject, id: 'proj-spec', name: 'Villa Spec', spec: editedSpec() };
  const noSpec: Project = { ...sampleProject, id: 'proj-nospec', name: 'Villa Plain', spec: undefined };
  fs.writeFileSync(file('WithSpec'), JSON.stringify(withSpec, null, 2));
  fs.writeFileSync(file('NoSpec'), JSON.stringify(noSpec, null, 2));
  fs.writeFileSync(path.join(outside, 'Outside.json'), JSON.stringify(withSpec, null, 2));
  ctx = { folder, anywhere: false, write: true };
});

describe('spec_check and export_spec_docx', () => {
  it('checks a project specification with a missing field, issued revision, and edit', async () => {
    const r = await run('spec_check', { project: 'WithSpec' });
    expect(r).toMatchObject({
      source: 'project',
      title: 'LV Electrical Specification',
      sections: 2,
      clauses: 3,
      missing: [{ label: 'Document number', clauses: ['1.1'] }]
    });
    expect(r.revisions.issued).toEqual(['A']);
    expect(r.revisions.changed).toBe(true);
    expect(r.revisions.count).toBeGreaterThanOrEqual(1);
    expect(exported()).toEqual([]);
  });

  it('checks a project with no specification using the starter wording', async () => {
    const starter = starterSpec(sampleProject);
    const r = await run('spec_check', { project: 'NoSpec' });
    expect(r.source).toBe('starter');
    expect(r.title).toBe(starter.title);
    expect(r.sections).toBe(starter.sections.filter((s) => s.included).length);
    expect(r.clauses).toBeGreaterThan(0);
    expect(r.revisions).toEqual({ issued: [], changed: true, count: 0 });
    expect(exported()).toEqual([]);
  });

  it('reports revisions.changed true when a project value changes after issuing', async () => {
    const base: SpecDoc = {
      title: 'LV Electrical Specification',
      sections: [{ id: 'S1', title: 'General', included: true, clauses: [{ id: 'c1', kind: 'clause', text: 'System voltage: {{project.voltage}}.' }] }]
    };
    const issued = issueRevision(base, { id: 'A', description: 'Issued for tender', by: 'A. Engineer' }, new Date('2026-01-15'), sampleProject);
    const updated: Project = { ...sampleProject, id: 'proj-val', name: 'Villa Val', voltageV: 400, spec: issued };
    fs.writeFileSync(file('ValChanged'), JSON.stringify(updated, null, 2));
    const r = await run('spec_check', { project: 'ValChanged' });
    expect(r.revisions).toEqual({ issued: ['A'], changed: true, count: 1 });
  });

  it('exports a valid Word (.docx) file and returns its path and byte size', async () => {
    const pre = await run('export_spec_docx', { project: 'WithSpec' });
    expect(pre).toMatchObject({ mode: 'preview', written: false });
    expect(pre.files[0].file).toMatch(/\.docx$/);
    expect(exported()).toEqual([]);

    const done = await run('export_spec_docx', { project: 'WithSpec', mode: 'export', approvedBy: 'A. Engineer' });
    expect(done.written).toBe(true);
    expect(done.path).toBe(done.files[0]);
    expect(done.path).toMatch(/\.docx$/);
    const raw = fs.readFileSync(done.path);
    expect(raw.subarray(0, 2).toString()).toBe('PK');
    expect(done.bytes).toBe(raw.byteLength);
    expect(done.bytes).toBeGreaterThan(100);
  });

  it('exports a project with no spec using the starter wording', async () => {
    const done = await run('export_spec_docx', { project: 'NoSpec', mode: 'export', approvedBy: 'A. Engineer' });
    expect(done.written).toBe(true);
    const raw = fs.readFileSync(done.path);
    expect(raw.subarray(0, 2).toString()).toBe('PK');
    expect(done.bytes).toBe(raw.byteLength);
  });

  it('refuses paths outside the allowed folder', async () => {
    const outsideProject = path.join(outside, 'Outside.json');
    await expect(run('spec_check', { project: outsideProject })).rejects.toThrow(/inside the projects folder/);
    await expect(run('export_spec_docx', { project: outsideProject, mode: 'export', approvedBy: 'A. Engineer' })).rejects.toThrow(/inside the projects folder/);
    if (canLink) {
      fs.symlinkSync(outside, path.join(folder, 'Exports'), 'dir');
      await expect(run('export_spec_docx', { project: 'WithSpec', mode: 'export', approvedBy: 'A. Engineer' })).rejects.toThrow(/Exports is not a real folder/);
      expect(fs.readdirSync(outside)).toEqual(['Outside.json']);
    }
  });

  it('offers spec_check read-only and export_spec_docx only with write enabled', () => {
    const ro = offeredTools({ folder: '.', anywhere: false }).map((t) => t.name);
    const rw = offeredTools({ folder: '.', anywhere: false, write: true }).map((t) => t.name);
    expect(ro).toContain('spec_check');
    expect(ro).not.toContain('export_spec_docx');
    expect(rw).toContain('export_spec_docx');
  });

  it('reports typed values that differ from the project and sections to match', async () => {
    const custom: SpecDoc = {
      title: 'Check Spec',
      sections: [
        { id: 'S1', title: 'LV switchboards', included: true, clauses: [{ id: 'c1', kind: 'clause', text: 'The main switchboard is rated 2,000 A.' }] },
        { id: 'S2', title: 'Standby generators and changeover', included: true, scopeKey: 'generators', clauses: [{ id: 'c2', kind: 'clause', text: 'Generator.' }] }
      ]
    };
    fs.writeFileSync(file('DiffSpec'), JSON.stringify({ ...sampleProject, id: 'proj-diff', name: 'Villa Diff', spec: custom }, null, 2));
    const r = await run('spec_check', { project: 'DiffSpec' });
    expect(r.different).toEqual([
      expect.objectContaining({ clause: '1.1', typed: '2,000 A', found: expect.stringContaining('No board in the project is rated 2,000 A') })
    ]);
    expect(r.sectionsToMatch).toEqual(expect.arrayContaining([
      expect.objectContaining({ section: 'Distribution transformers', action: 'add' }),
      expect.objectContaining({ section: 'Standby generators and changeover', action: 'untick' })
    ]));
    expect(exported()).toEqual([]);
  });
});
