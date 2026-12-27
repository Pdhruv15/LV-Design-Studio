import { Packer } from 'docx';
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { SpecDoc } from '../model/specDoc';
import { buildSpecDocx } from './specWord';

describe('specification — design parameters in Word', () => {
  it('prints a set parameter as plain text, an empty one as DATA REQUIRED, and keeps parameters off the cover', async () => {
    const doc: SpecDoc = {
      title: 'Electrical specification',
      params: [
        { id: 'P1', name: 'Maximum outdoor temperature', value: '50', unit: '°C' },
        { id: 'P2', name: 'Altitude above sea level', value: '', unit: 'm' }
      ],
      setup: { cover: { on: true }, contents: { on: false } },
      sections: [{ id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Suit {{param.P1}}, altitude {{param.P2}}, old {{param.P9}}.' }
      ] }]
    };
    const { default: JSZip } = await import('jszip');
    const xml = await (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, doc)))).file('word/document.xml')!.async('string');
    expect(xml).toContain('50 °C');
    expect(xml).toMatch(/<w:b\/>[\s\S]*?<w:u w:val="single"\/>[\s\S]*?DATA REQUIRED: Altitude above sea level/);
    expect(xml).toMatch(/<w:b\/>[\s\S]*?<w:u w:val="single"\/>[\s\S]*?DATA REQUIRED: design parameter/);
    expect(xml).not.toContain('Maximum outdoor temperature\t'); // not printed on cover
  });
});
