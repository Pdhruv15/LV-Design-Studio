// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../../data/sampleProject';
import { placeDevices } from '../../elv/placed';
import { finalCircuits, placeBoard, placedOn, placeLvPoint } from '../../model/cadDevices';
import { elvPlacedOn } from '../elv/elvCadDevices';
import type { Project } from '../../types';
import { PropertiesPalette } from './CadProperties';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const level = { building: 'V', level: 'GF' };
const q = (sel: string) => document.querySelector(sel) as HTMLElement;
const el = (label: string) => q(`[aria-label="${label}"]`);
const type = (input: HTMLInputElement, v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); });
const key = (t: HTMLElement, k: string) => act(() => { t.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });

function testProject(): Project {
  let p: Project = {
    ...sampleProject,
    voltageV: 400,
    lvPoints: undefined,
    elvDevices: undefined,
    building: {
      buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }],
      rooms: [{ id: 'R1', buildingId: 'V', levelId: 'GF', name: 'Majlis', type: 'living', areaM2: 36, outline: [[0, 0], [8, 0], [8, 8], [0, 8]] }]
    }
  };
  p = placeBoard(p, 'DB-GF1', level, 1, 1);
  p = placeLvPoint(p, level, 'ltg', 'DB-GF1-Y1', 2, 3).project;
  p = placeLvPoint(p, level, 's13', 'DB-GF1-R3', 4, 3).project;
  p = placeDevices(p, 'V', 'GF', [{ type: 'camera', x: 5, y: 5 }]).project;
  return p;
}

function renderPalette(project: Project, items: ReturnType<typeof placedOn>, over: { onChange?: (n: Project, m: string) => void; onEdit?: (e: string) => void; onEditCircuit?: (b: string, f?: string) => void } = {}) {
  const onChange = over.onChange ?? vi.fn();
  const onEdit = over.onEdit ?? vi.fn();
  const onEditCircuit = over.onEditCircuit ?? vi.fn();
  act(() => root.render(
    <PropertiesPalette
      items={[]}
      devices={items.length}
      devicePanel={{ project, items, circuits: finalCircuits(project), level, onChange, onEdit, onEditCircuit }}
      layers={['LV-SKETCH']}
      styles={{}}
      current="LV-SKETCH"
      textMm={2.5}
      k={0.001}
      onItems={vi.fn()}
      onCurrent={vi.fn()}
      onTextMm={vi.fn()}
    />
  ));
  return { onChange, onEdit, onEditCircuit };
}

describe('CadDeviceProperties inside PropertiesPalette', () => {
  it('shows a light fixture with read-only voltage/phase/breaker, Edit circuit button, and editable wattage synced to circuit load', () => {
    const p = testProject();
    const light = placedOn(p, level).find((d) => d.id === 'P1')!;
    const { onChange, onEditCircuit } = renderPalette(p, [light]);

    // Voltage, Phase, Breaker are read-only spans (no clickable button for them).
    const rows = Object.fromEntries([...document.querySelectorAll('.cad-pp-row')].map((r) => [r.querySelector('.k')!.textContent, r.querySelector('.v')!]));
    expect(rows['Voltage'].querySelector('button')).toBeNull();
    expect(rows['Phase'].querySelector('button')).toBeNull();
    expect(rows['Breaker'].querySelector('button')).toBeNull();
    expect(rows['Voltage'].textContent).toContain('231 V (1-ph)');
    expect(rows['Phase'].textContent).toBe('Y');

    // Edit circuit button invokes callback with boardId and feederId.
    act(() => { (el('Edit circuit') as HTMLButtonElement).click(); });
    expect(onEditCircuit).toHaveBeenCalledWith('DB-GF1', 'DB-GF1-Y1');

    // Editing Wattage updates Feeder.loadItems via updateCircuit.
    act(() => { (el('Wattage') as HTMLButtonElement).click(); });
    type(el('Wattage') as HTMLInputElement, '45');
    key(el('Wattage'), 'Enter');
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = vi.mocked(onChange).mock.calls[0][0] as Project;
    const f = next.feeders.find((x) => x.id === 'DB-GF1-Y1')!;
    expect(f.loadItems?.some((it) => it.unitWatts === 45)).toBe(true);
  });

  it('shows distribution board voltage, rating, kind and load summary', () => {
    const p = testProject();
    const board = placedOn(p, level).find((d) => d.what === 'board')!;
    const { onChange } = renderPalette(p, [board]);

    expect(document.body.textContent).toContain('DB-GF1');
    expect(document.body.textContent).toContain('Connected / MD');
    act(() => { (el('Rated current') as HTMLButtonElement).click(); });
    type(el('Rated current') as HTMLInputElement, '125');
    key(el('Rated current'), 'Enter');
    const next = vi.mocked(onChange).mock.calls[0][0] as Project;
    expect(next.boards.find((b) => b.id === 'DB-GF1')!.ratedCurrentA).toBe(125);
  });

  it('shows ELV device power as read-only from the ELV catalogue', () => {
    const p = testProject();
    const cam = elvPlacedOn(p, level)[0];
    renderPalette(p, [cam]);

    const rows = Object.fromEntries([...document.querySelectorAll('.cad-pp-row')].map((r) => [r.querySelector('.k')!.textContent, r.querySelector('.v')!]));
    expect(rows['Power / Load'].textContent).toBe('12.95 W');
    expect(rows['Power / Load'].querySelector('button')).toBeNull();
    expect(rows['Supply'].textContent).toBe('48 V DC PoE');
  });

  it('shows "varies" for several mixed devices and keeps align/space buttons in a compact bar', () => {
    const p = testProject();
    const items = [...placedOn(p, level).filter((d) => d.what === 'lv'), ...elvPlacedOn(p, level)];
    const { onEdit } = renderPalette(p, items);

    expect([...document.querySelectorAll('[aria-label="Devices shown"] option')].map((o) => o.textContent)).toContain('All devices (3)');
    expect(document.querySelectorAll('.cad-pp-vr').length).toBeGreaterThan(0);

    const alignRow = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Align row')!;
    const space = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Space equally')!;
    expect(space.disabled).toBe(false);
    act(() => { alignRow.click(); });
    expect(onEdit).toHaveBeenCalledWith('row');
  });
});
