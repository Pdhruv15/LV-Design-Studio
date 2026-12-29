// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MvGridView from './MvGridView';
import MvRmusView from './MvRmusView';
import { mvSamples } from '../model/mvSamples';
import type { MvRibbonTools } from './mvRibbon';
import type { Project } from '../types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const mesh = mvSamples().find((s) => s.file === '06-mesh.lvds')!.project;

describe('MV mesh on the MV side', () => {
  let host: HTMLDivElement, root: Root, latest: Project;
  beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); latest = mesh; });
  afterEach(() => { act(() => root.unmount()); host.remove(); });
  const headings = () => [...host.querySelectorAll('th')].map((h) => h.textContent);
  function Grid() {
    const [p, set] = useState(mesh);
    return <MvGridView project={p} onChange={(n) => { latest = n; set(n); }} onStatus={() => {}} />;
  }

  it('Grid & generators: the MV LINKS grid with its results, the flag and the intakes', () => {
    act(() => root.render(<Grid />));
    expect(host.textContent).toContain('MV LINKS');
    expect(headings()).toEqual(expect.arrayContaining(['CURRENT A', 'TOWARDS', 'WORST A', 'WHEN', '% OF RATED', 'ITS OWN kA', 'BUSBAR V %']));
    expect(host.textContent).toContain('Line differential protection covers the cable only.');
    const flag = [...host.querySelectorAll('label')].find((l) => l.textContent!.includes('Intakes may run in parallel'))!.querySelector('input')!;
    expect(flag.checked).toBe(true);
    act(() => flag.click());
    expect(latest.mvLinksParallel).toBeUndefined();
    expect(host.textContent).toContain('parallel running not confirmed');
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Add link')!.click());
    expect(latest.mvLinks).toHaveLength(13);
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Remove link L13"]')!.click());
    expect(latest.mvLinks).toEqual(mesh.mvLinks);
  });

  it('a project with no links and no V unit shows no mesh block', () => {
    const ring = mvSamples().find((s) => s.file === '04-closed-ring.lvds')!.project;
    act(() => root.render(<MvGridView project={ring} onChange={() => {}} onStatus={() => {}} />));
    expect(host.textContent).not.toContain('MV LINKS');
  });

  it('the ribbon Add menu starts a mesh: MV link adds the first link and shows the grid', () => {
    const ring = mvSamples().find((s) => s.file === '04-closed-ring.lvds')!.project;
    let tools: MvRibbonTools | undefined;
    function Ring() {
      const [p, set] = useState(ring);
      return <MvGridView project={p} onChange={(n) => { latest = n; set(n); }} onStatus={() => {}} onRibbon={(r) => { tools = r; }} />;
    }
    act(() => root.render(<Ring />));
    expect(tools!.add.menu!.map((m) => m.label)).toEqual(['Grid source', 'Genset', 'PV', 'BESS', 'Wind', 'Loop', 'MV link']);
    act(() => tools!.onAdd('link'));
    expect(latest.mvLinks).toHaveLength(1);
    expect(latest.mvLoops).toEqual(ring.mvLoops);
    expect(host.textContent).toContain('MV LINKS');
    expect(host.textContent).toContain('L01: pick FROM and TO');
  });

  it('RMUs tab: the MESH RMUs table', () => {
    act(() => root.render(<MvRmusView project={mesh} onChange={() => {}} onStatus={() => {}} />));
    expect(host.textContent).toContain('MESH RMUs');
    expect(headings()).toEqual(expect.arrayContaining(['NORMAL', 'WORST', 'RATED']));
    expect(host.textContent).toContain('kA rating below the fault');
  });
});
