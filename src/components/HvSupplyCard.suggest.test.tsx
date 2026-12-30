// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HvSupplyCard from './HvSupplyCard';
import { applyMvProposals, suggestMvSettings } from '../calc/mvGradingSuggest';
import { mvGradingChains } from '../calc/mvGrading';
import { newProject, type MvRelay, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.unstubAllGlobals(); });

describe('HvSupplyCard: Suggest settings with nothing left to propose', () => {
  /** A graded project with the relay settings already applied; `upstreamRelay` is the operator's. */
  const settled = (upstreamRelay: MvRelay): Project => {
    const p: Project = {
      ...newProject('Suggest'),
      voltageV: 415,
      gridSources: [{ id: 'GRID-1', name: 'GRID-1', kv: 11, faultMva: 250, earthFaultA: 400, upstreamRelay }],
      rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'vcb', relay: { curve: 'SI', pickupA: 70, tms: 0.05 } }],
      boards: [{
        id: 'MDB-1', name: 'MDB-1', kind: 'MDB', rmu: 'RMU-1', sourceKva: 1000, sourceImpedancePct: 5, ratedCurrentA: 1600,
        incomerDevice: 'ACB', incomerBreaker: { icuKa: 50, isdMultiple: 6, tsdS: 0.1, iiMultiple: 'off' }
      }],
      feeders: []
    };
    return applyMvProposals(p, suggestMvSettings(p, mvGradingChains(p)[0]).proposals);
  };
  const messageFor = async (p: Project): Promise<string> => {
    let said = '';
    vi.stubGlobal('alert', (m: string) => { said = m; });
    act(() => root.render(<HvSupplyCard project={p} onChange={() => undefined} />));
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Suggest settings…')!;
    await act(async () => { button.click(); await Promise.resolve(); });
    return said;
  };
  const upstream: MvRelay = { curve: 'SI', pickupA: 600, tms: 0.9, earthPickupA: 100, earthTms: 0.9 };

  it('says the margins are met only when every check passes', async () => {
    expect(await messageFor(settled(upstream))).toContain('The settings already meet the margins');
  });

  it("says no setting can meet every check, and names the operator's relay, when only that relay fails", async () => {
    const p = settled({ ...upstream, earthPickupA: 150 });
    const said = await messageFor(p);
    expect(said).toContain('No setting can meet every check');
    expect(said).not.toContain('already meet');
    const { proposals, unmet } = suggestMvSettings(p, mvGradingChains(p)[0]);
    expect(proposals).toEqual([]);
    expect(unmet).toEqual(['GRID-1 upstream (G7): Ie> 150 A (> 120 A, 30 % of 400 A) — ask the network operator']);
  });
});
