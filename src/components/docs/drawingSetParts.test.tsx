// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../../data/sampleProject';
import { autoSheets, drawable, type DrawingSet } from '../../model/drawingSet';
import { savePdf } from '../../util/files';
import { drawingSetPdfParts, exportDrawingSet, type PreparedSheet } from './sheetRender';

vi.mock('../../util/files', async (real) => ({ ...await real<typeof import('../../util/files')>(), savePdf: vi.fn(async () => 'Saved') }));

// Sheets are drawn by the real renderer in the app (it measures SVG text, which needs a browser); here each sheet's
// page is a stand-in, so the test covers how the set is assembled for Export set and the issue package.
const prepared = async (_p: unknown, set: DrawingSet, _r: unknown, only?: string[]) =>
  set.sheets.filter((s) => drawable(s) && (!only || only.includes(s.id))).map((s) => ({ s, html: `<svg>${s.number}</svg>`, size: s.size ?? 'A3' }) as unknown as PreparedSheet);

describe('drawing set parts for Export set and the issue package', () => {
  it('gives the register first, then every drawable sheet in order, each with its title', async () => {
    const set = { ...autoSheets(sampleProject, 'perMdb'), register: true };
    const p = { ...sampleProject, drawingSet: set };
    const made: string[] = [];
    const toBytes = async ({ html }: { html: string }) => { made.push(html); return new Uint8Array([made.length]); };
    const d = await drawingSetPdfParts(p, set, undefined, toBytes, undefined, true, prepared);
    const sheets = set.sheets.filter(drawable);
    expect(sheets.length).toBeGreaterThan(0);
    expect(d).toMatchObject({ register: true, sheets: sheets.length });
    expect(d.parts).toHaveLength(sheets.length + 1);
    expect(d.titles).toEqual(['Drawing register', ...sheets.map((s) => `${s.number}  ${s.title}`)]);
    expect(made[0]).toMatch(/drawing register/i);
    for (const s of sheets) expect(made.join('')).toContain(s.number);
  });

  it('leaves the register out when the set has none, when sheets are chosen, or when there are no sheets', async () => {
    const toBytes = async () => new Uint8Array([1]);
    const set = { ...autoSheets(sampleProject, 'perMdb'), register: false };
    expect((await drawingSetPdfParts({ ...sampleProject, drawingSet: set }, set, undefined, toBytes, undefined, true, prepared)).titles[0]).not.toBe('Drawing register');
    const withReg = { ...set, register: true };
    const one = withReg.sheets.filter(drawable)[0];
    const chosen = await drawingSetPdfParts({ ...sampleProject, drawingSet: withReg }, withReg, undefined, toBytes, [one.id], undefined, prepared);
    expect(chosen.titles).toEqual([`${one.number}  ${one.title}`]);
    const empty: DrawingSet = { prefix: 'E-SLD-', sheets: [], register: true };
    expect(await drawingSetPdfParts({ ...sampleProject, drawingSet: empty }, empty, undefined, toBytes, undefined, true, prepared)).toEqual({ parts: [], titles: [], sheets: 0, register: false });
  });

  it('exports individual sheets with CSS page size and self-numbering for A3 portrait and A4 sheets', async () => {
    vi.mocked(savePdf).mockClear();
    const set: DrawingSet = {
      prefix: 'E-SLD-',
      sheets: [
        { id: 's1', number: 'E-SLD-001', title: 'Riser', kind: 'system', boards: ['MDB-1'], size: 'A3 portrait' },
        { id: 's2', number: 'E-SLD-002', title: 'DB', kind: 'system', boards: ['DB-GF1'], size: 'A4' }
      ]
    };
    const statuses: string[] = [];
    await exportDrawingSet({ ...sampleProject, drawingSet: set }, set, undefined, true, (m) => statuses.push(m), undefined, false, undefined, prepared);
    expect(savePdf).toHaveBeenCalledTimes(2);
    for (const call of vi.mocked(savePdf).mock.calls) {
      expect(call[2]).toEqual({ cssPages: true, selfNumbered: true });
    }
    expect(statuses[0]).toContain('Saved 2 of 2 sheets');
  });
});
