// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Project } from '../types';
import { readPackage, reviewPackage } from './inbox';
import { addIfcLevels, decodeStepString, ifcRoomsPackage, missingIfcLevels, readIfcModel } from './ifcRead';

const sha256 = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
const text = fs.readFileSync(path.resolve(__dirname, '../../tests/fixtures/exchange/villa-rooms.ifc'), 'utf-8');
const empty = (): Project => ({ name: 'Villa', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '', boards: [], feeders: [] });

describe('IFC rooms and levels', () => {
  const model = readIfcModel(text);

  it('reads storeys in metres and spaces with their floor areas', () => {
    expect(model.schema).toBe('IFC4');
    expect(model.buildings).toEqual([{ name: 'Villa', storeys: [{ id: 20, name: 'Ground', elevationM: 0 }, { id: 21, name: 'First', elevationM: 4 }, { id: 22, name: 'Roof', elevationM: 7.5 }] }]);
    expect(model.spaces.map((s) => [s.name, s.number, s.level, s.areaM2])).toEqual([
      ['Kitchen', 'G01', 'Ground', 25.04], ["Majlis ét's", 'G02', 'Ground', 40.5], ['Bedroom; master', 'F01', 'First', 40.5], ['Void', 'F02', 'First', undefined]
    ]);
    expect(model.warnings).toEqual(['Void: no floor area in the model (export base quantities); left out of the rooms.']);
  });

  it('decodes STEP string escapes', () => {
    expect(decodeStepString('A\\X2\\00C400D6\\X0\\B\\X\\E9\\S\\a')).toBe('AÄÖBéá');
  });

  it('gives the inbox a valid rooms package with a stable hash', () => {
    const pkg = ifcRoomsPackage(model, { file: 'Villa-ARC.ifc', sha256 });
    const r = readPackage(pkg, sha256);
    expect(r.ok).toBe(true);
    expect(pkg.exportedAt).toBe('2026-11-30T09:15:00Z');
    expect(ifcRoomsPackage(readIfcModel(text), { file: 'Villa-ARC.ifc', sha256 }).sha256).toBe(pkg.sha256);
    expect(pkg.items).toHaveLength(3);
  });

  it('adds the missing levels with floor-to-floor heights, then every room can be placed', () => {
    const missing = missingIfcLevels(empty(), model);
    expect(missing.map((m) => [m.level, m.heightM, m.kind])).toEqual([['Ground', 4, 'ground'], ['First', 3.5, 'typical'], ['Roof', 3.5, 'roof']]);
    const project = addIfcLevels(empty(), missing);
    expect(missingIfcLevels(project, model)).toEqual([]);
    const pkg = ifcRoomsPackage(model, { file: 'Villa-ARC.ifc', sha256 });
    const review = reviewPackage(project, pkg, pkg.sha256!);
    expect(review.problems.filter((p) => p.field === 'building' || p.field === 'level')).toEqual([]);
    expect(review.counts.added).toBe(3);
  });

  it('refuses text that is not IFC', () => {
    expect(() => readIfcModel('{"schema":"lvds.exchange"}')).toThrow(/Not an IFC file/);
  });
});
