import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { lineText, specView, starterSpec, withAppendix, withSectionIncluded } from './specDoc';
import { detectProjectScope, syncSpecScope } from './specScope';

describe('specification — project-aware scope sync', () => {
  it('detects transformers, generators, UPS and solar PV from the project model', () => {
    const p = {
      ...sampleProject,
      boards: [
        { ...sampleProject.boards[0], sourceKva: 1000, standby: { kva: 500 } },
        { ...sampleProject.boards[0], id: 'UPS-1', name: 'UPS Board', kind: 'UPS' as const, upsKva: 120, sourceKva: undefined, standby: undefined }
      ],
      pv: {} as unknown as typeof sampleProject.pv
    };
    const s = detectProjectScope(p);
    expect(s.transformers).toBe(1);
    expect(s.transformerKva).toBe(1000);
    expect(s.generators).toBe(1);
    expect(s.generatorKva).toBe(500);
    expect(s.ups).toBe(1);
    expect(s.upsKva).toBe(120);
    expect(s.solar).toBe(true);
  });

  it('adds missing equipment sections before appendices and resolves gen.kva and ups.kva fields', () => {
    const p = {
      ...sampleProject,
      boards: [
        { ...sampleProject.boards[0], sourceKva: 1000, standby: { kva: 500 } },
        { ...sampleProject.boards[0], id: 'UPS-1', name: 'UPS Board', kind: 'UPS' as const, upsKva: 120, sourceKva: undefined, standby: undefined }
      ]
    };
    const base = withAppendix(starterSpec(), 'S10', true);
    const r = syncSpecScope(base, p);
    expect(r.unchanged).toBe(false);
    expect(r.added).toEqual(['Transformers and MV switchgear', 'Standby diesel generator', 'Uninterruptible power supply (UPS)']);
    // Appendices stay at the end.
    expect(r.doc.sections[r.doc.sections.length - 1].appendix).toBe(true);
    // Running again is a no-op.
    expect(syncSpecScope(r.doc, p).unchanged).toBe(true);
    // Generator and UPS fields resolve live in specView.
    const view = specView(r.doc, p);
    const genBlock = view.blocks.find((b) => b.title === 'Standby diesel generator')!;
    const upsBlock = view.blocks.find((b) => b.title === 'Uninterruptible power supply (UPS)')!;
    expect(genBlock.lines.map(lineText).join(' ')).toContain('500 kVA');
    expect(upsBlock.lines.map(lineText).join(' ')).toContain('120 kVA');
  });

  it('enables an existing matching section instead of duplicating it', () => {
    const p = {
      ...sampleProject,
      boards: [{ ...sampleProject.boards[0], sourceKva: 800, standby: { kva: 250 } }]
    };
    const first = syncSpecScope(starterSpec(), p);
    const genSec = first.doc.sections.find((s) => s.title === 'Standby diesel generator')!;
    const disabled = withSectionIncluded(first.doc, genSec.id, false);
    const second = syncSpecScope(disabled, p);
    expect(second.added).toEqual([]);
    expect(second.enabled).toEqual(['Standby diesel generator']);
    expect(second.doc.sections.filter((s) => s.title === 'Standby diesel generator').length).toBe(1);
  });
});
