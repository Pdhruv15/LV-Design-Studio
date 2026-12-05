// @vitest-environment node
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { newComment, withComment } from '../model/reviewComments';
import type { Project } from '../types';
import { applyBcf, bcfExport, guidOf, readBcf, topicGuid } from './bcf';

const NOW = new Date('2026-12-05T10:00:00Z');
function project(): Project {
  const p: Project = { id: 'proj-1', name: 'Villa & Co', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '', boards: [], feeders: [] };
  const c = newComment(p, { category: 'earthing', severity: 'major', finding: 'Zs too high on <C3>', criterion: 'BS 7671 §411.3.2', raisedBy: 'AK' }, NOW);
  return withComment(p, { ...c, history: [...c.history, { status: 'responded', at: '2026-12-05T11:00:00Z', by: 'PS', note: 'Cable upsized' }], status: 'responded', response: 'Upsized to 6 mm²' });
}

async function bcfWith(xml: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('bcf.version', '<Version VersionId="3.0"/>');
  zip.file('a1b2/markup.bcf', xml);
  return zip.generateAsync({ type: 'uint8array' });
}

describe('BCF', () => {
  it('makes stable version-4 GUIDs', () => {
    expect(guidOf('x')).toBe(guidOf('x'));
    expect(guidOf('x')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('exports each comment as a topic with its notes, and reads back to nothing new', async () => {
    const p = project();
    const topics = await readBcf(await bcfExport(p));
    expect(topics).toHaveLength(1);
    expect(topics[0]).toMatchObject({ guid: topicGuid(p, p.reviewComments![0]), title: 'RC-001: Zs too high on <C3>', status: 'Responded', priority: 'Major', labels: ['Earthing'], author: 'AK' });
    expect(topics[0].description).toContain('Criterion: BS 7671 §411.3.2');
    expect(topics[0].comments.map((c) => c.text)).toEqual(['[Responded] Cable upsized', 'Response: Upsized to 6 mm²']);
    const r = applyBcf(p, topics, { now: NOW });
    expect(r).toMatchObject({ added: [], updated: [], skipped: 1 });
    expect(r.project).toBe(p);
  });

  it('adds new topics as comments and appends replies once, without changing the status', async () => {
    const p = project();
    const g = topicGuid(p, p.reviewComments![0]);
    const bytes = await bcfWith(`<?xml version="1.0"?><Markup><Topic Guid="${g}" TopicStatus="Closed"><Title>RC-001</Title><Comments><Comment Guid="c-1"><Date>2026-12-06T08:00:00Z</Date><Author>BIM lead</Author><Comment>Checked in model</Comment></Comment></Comments></Topic></Markup>`);
    const zip = new JSZip();
    zip.file('t2/markup.bcf', '<Markup><Topic Guid="NEW-1" TopicType="Clash"><Title>Tray clashes with duct</Title><Priority>High</Priority><Labels>Drawing</Labels><Description>Level 2 corridor</Description><CreationAuthor>MEP</CreationAuthor><CreationDate>2026-12-04T09:00:00Z</CreationDate></Topic></Markup>');
    const topics = [...await readBcf(bytes), ...await readBcf(await zip.generateAsync({ type: 'uint8array' }))];
    const r = applyBcf(p, topics, { by: 'PS', now: NOW });
    expect(r.updated).toEqual(['RC-001']);
    expect(r.added).toEqual(['RC-002']);
    const [c1, c2] = r.project.reviewComments!;
    expect(c1.status).toBe('responded');
    expect(c1.history.slice(-2).map((h) => h.note)).toEqual(['Checked in model', 'BCF status "Closed"; close the comment here once checked.']);
    expect(c2).toMatchObject({ bcfGuid: 'new-1', severity: 'critical', category: 'drawing', finding: 'Tray clashes with duct\n\nLevel 2 corridor', raisedBy: 'MEP', createdAt: '2026-12-04T09:00:00.000Z', status: 'open' });
    const again = applyBcf(r.project, await readBcf(await bcfExport(r.project)), { now: NOW });
    expect(again.skipped).toBe(2);
  });

  it('refuses a file that is not BCF', async () => {
    await expect(readBcf(new TextEncoder().encode('not a zip'))).rejects.toThrow(/Not a BCF file/);
  });
});
