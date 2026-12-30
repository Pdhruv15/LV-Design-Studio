import { type GridSource, type MvRelay, type Project, type RelayCurve } from '../types';
import { onMvSide } from '../diagram/mvArrangement';
import { updateGridSource, updateRmu } from '../model/hvSupply';
import { transformerPrimaryKv } from './transformerVoltage';
import {
  boardGridId,
  fuseTimeS,
  gradingSettings,
  lvBreakerTimeAtS,
  mvGradingChains,
  relayEarthTimeS,
  relayTimeS,
  type MvGradingChain
} from './mvGrading';

/** Suggested MV relay settings that meet the grading checks (G1–G5, G7). Pure: nothing changes until the user applies
 * the proposals with `applyMvProposals`. Fuses and the grid source's upstream relay (the network operator's setting)
 * are never changed; the other relays are graded below the upstream relay. Curve type and I>> stay as they are. */

const SQRT3 = Math.sqrt(3);
const EPS = 1e-9;

export type MvRelayField = 'pickupA' | 'tms' | 'earthPickupA' | 'earthTms';

export const MV_FIELD_LABEL: Record<MvRelayField, string> = { pickupA: 'I> A', tms: 'TMS', earthPickupA: 'Ie> A', earthTms: 'Ie TMS' };

export interface MvProposal {
  /** Label shown to the user, e.g. "RMU-1 tee-off relay", "MV incomer relay". */
  device: string;
  field: MvRelayField;
  from?: number;
  to: number;
  why: string;
  /** Where the value is written. */
  target: { rmu: string } | { gridId: string; relay: 'incomerRelay' };
}

export interface MvSuggestion {
  proposals: MvProposal[];
  /** Checks that still fail with the proposals applied (a fuse, the operator's upstream relay, too little minimum fault). */
  unmet: string[];
}

const pos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const fmt = (v: number): string => String(r2(v));

/** TMS steps: IDMT 0.025 then 0.03–1.2 in 0.01 steps; definite time 0.01–2 s in 0.01 s steps. */
const IDMT_STEPS = [0.025, ...Array.from({ length: 118 }, (_, i) => (i + 3) / 100)];
const DT_STEPS = Array.from({ length: 200 }, (_, i) => (i + 1) / 100);
const stepsFor = (curve: RelayCurve | undefined): number[] => (curve === 'DT' ? DT_STEPS : IDMT_STEPS);

/** CT primary amps from a ratio such as "100/5". */
function ctPrimary(ct: string | undefined): number | undefined {
  const m = ct?.match(/^\s*([0-9.]+)\s*\//);
  const v = m ? Number(m[1]) : NaN;
  return pos(v) ? v : undefined;
}

/** Pick-up step: 5 % of the CT primary when a CT ratio is set, else 5 A. */
export function pickupStepA(r?: MvRelay): number {
  const ct = ctPrimary(r?.ctRatio);
  return ct ? r2(ct * 0.05) : 5;
}

const roundUp = (v: number, step: number): number => r2(Math.ceil(v / step - 1e-6) * step);
const roundDown = (v: number, step: number): number => r2(Math.floor(v / step + 1e-6) * step);

export function mvChainHasRelay(chain: MvGradingChain): boolean {
  return chain.rmu.tOff === 'vcb' || !!chain.grid?.incomerRelay;
}

/** A check that stays failed: its RMU or grid source, and the labels of the checks the text explains. */
interface Unmet { text: string; covers: string[]; rmu?: string; gridId?: string }

const TEE_PICKUP = ['G5 Pick-up', 'G5 Pick-up (tee-off)'];
const INC_PICKUP = ['G5 Pick-up (incomer)'];
const TEE_EARTH = ['G7 Earth fault pick-up', 'G7 Earth fault pick-up (tee-off)'];
const INC_EARTH = ['G7 Earth fault pick-up (incomer)'];

/** Proposals for every chain in the project (shared RMUs and incomers are worked out once). */
function suggestAll(project: Project): { proposals: MvProposal[]; unmet: Unmet[] } {
  const settings = gradingSettings(project);
  const marginRelay = settings.gradingMarginRelayS;
  const marginFuse = settings.gradingMarginFuseS;
  const chains = mvGradingChains(project);
  const proposals: MvProposal[] = [];
  const unmet: Unmet[] = [];
  const multiGrid = (project.gridSources?.length ?? 0) > 1;

  const mvMains = project.boards.filter((b) => onMvSide(b) && pos(b.sourceKva));
  const gridFlcSum = new Map<string, number>();
  for (const b of mvMains) {
    const gid = boardGridId(project, b);
    if (!gid) continue;
    gridFlcSum.set(gid, (gridFlcSum.get(gid) ?? 0) + b.sourceKva! / (SQRT3 * transformerPrimaryKv(project, b)));
  }

  const lvMaxKaOf = (c: MvGradingChain): number | undefined =>
    c.faults.lvMaxKaAtMv !== undefined ? c.faults.lvMaxKaAtMv * (c.tx.mvKv / c.tx.lvKv) : undefined;

  // ---- Tee-off relays (one per RMU) -------------------------------------------------------------------------
  const rmuNames = [...new Set(chains.map((c) => c.rmu.name))];
  const teeFinal = new Map<string, MvRelay>();

  // A proposal equal to the present setting changes nothing: left out.
  const push = (p: MvProposal) => { if (p.from === undefined || !(Math.abs(p.from - p.to) < EPS)) proposals.push(p); };

  const pickupFor = (
    device: string, target: MvProposal['target'], relay: MvRelay | undefined,
    flcA: number, minFaultA: number | undefined, tag: { rmu?: string; gridId?: string }
  ): number => {
    const cur = relay?.pickupA;
    const minPickup = 1.2 * flcA;
    const ok = pos(cur) && cur >= minPickup - EPS && (minFaultA === undefined || minFaultA >= 1.5 * cur - EPS);
    if (ok) return cur;
    const to = roundUp(minPickup, pickupStepA(relay));
    push({ device, field: 'pickupA', from: cur, to, why: `at least 1.2 × FLC (${fmt(flcA)} A), in ${fmt(pickupStepA(relay))} A steps`, target });
    if (minFaultA !== undefined && minFaultA < 1.5 * to - EPS) {
      unmet.push({ text: `${device}: minimum fault ${fmt(minFaultA)} A is below 1.5 × the lowest allowed pick-up (${fmt(to)} A)`, covers: 'rmu' in target ? TEE_PICKUP : INC_PICKUP, ...tag });
    }
    return to;
  };

  for (const name of rmuNames) {
    const cs = chains.filter((c) => c.rmu.name === name);
    const rmu = cs[0].rmu;
    const tag = { rmu: name };
    const grid = cs[0].grid;
    if (rmu.tOff === 'fuse') {
      // A fuse is never changed: report what it cannot meet.
      for (const c of cs) {
        const flc = c.tx.flcMvA;
        const fuseT = (a: number) => fuseTimeS(rmu.fuseA ?? 0, a, rmu.fusePoints);
        if (!(rmu.fuseA && rmu.fuseA > 0) && !(rmu.fusePoints && rmu.fusePoints.length >= 2)) continue;
        const dev = `${name} tee-off fuse`;
        if (!(fuseT(settings.inrushMultiple * flc) > settings.inrushTimeS)) unmet.push({ text: `${dev} operates at the transformer inrush (G1): choose another fuse`, covers: ['G1 Transformer inrush'], ...tag });
        const lvMv = c.faults.lvMaxKaAtMv;
        if (lvMv !== undefined && !(fuseT(lvMv * 1000) <= 2 + EPS)) unmet.push({ text: `${dev} does not clear the LV through-fault within 2 s (G2): choose another fuse`, covers: ['G2 Through-fault'], ...tag });
        const lvKa = lvMaxKaOf(c);
        const tLv = lvKa !== undefined ? lvBreakerTimeAtS(c.board, lvKa * 1000) : undefined;
        if (lvMv !== undefined && tLv !== undefined) {
          const t = fuseT(lvMv * 1000);
          if (Number.isFinite(t) && t - tLv < marginFuse - EPS) unmet.push({ text: `${dev} does not grade with the ${c.board.id} main breaker (G3): choose another fuse`, covers: ['G3 MV against LV breaker'], ...tag });
        }
      }
      continue;
    }
    if (rmu.tOff !== 'vcb') continue;

    const device = `${name} tee-off relay`;
    const target = { rmu: name };
    const relay = rmu.relay;
    const flcA = Math.max(...cs.map((c) => c.tx.flcMvA));
    const minFaults = cs.map((c) => c.faults.lvMinKaAtMv).filter((v): v is number => v !== undefined).map((v) => v * 1000);
    const pickupA = pickupFor(device, target, relay, flcA, minFaults.length ? Math.min(...minFaults) : undefined, tag);
    const curve = relay?.curve;
    const hasInc = !!grid?.incomerRelay;
    const upRelay = grid?.upstreamRelay;
    const mk = (tms: number): MvRelay => ({ ...relay, pickupA, tms });

    const lower = (t: MvRelay): boolean => cs.every((c) => {
      const inrush = relayTimeS(t, settings.inrushMultiple * c.tx.flcMvA);
      if (inrush !== undefined && !(inrush > settings.inrushTimeS)) return false;
      const lvMv = c.faults.lvMaxKaAtMv;
      const lvKa = lvMaxKaOf(c);
      const tLv = lvKa !== undefined ? lvBreakerTimeAtS(c.board, lvKa * 1000) : undefined;
      if (lvMv !== undefined && tLv !== undefined) {
        const tMv = relayTimeS(t, lvMv * 1000);
        if (tMv !== undefined && tMv - tLv < marginFuse - EPS) return false;
      }
      return true;
    });
    const upper = (t: MvRelay): boolean => cs.every((c) => {
      const lvMv = c.faults.lvMaxKaAtMv;
      if (lvMv !== undefined) {
        const tf = relayTimeS(t, lvMv * 1000);
        if (tf === undefined || tf > 2 + EPS) return false;
      }
      if (!hasInc && upRelay && c.faults.mvBusMaxKa !== undefined) {
        const tUp = relayTimeS(upRelay, c.faults.mvBusMaxKa * 1000);
        const tTee = relayTimeS(t, c.faults.mvBusMaxKa * 1000);
        if (tUp === undefined || tTee === undefined || tUp - tTee < marginRelay - EPS) return false;
      }
      return true;
    });
    const steps = stepsFor(curve);
    const curTms = relay?.tms;
    let finalTms = curTms;
    if (!(pos(curTms) && lower(mk(curTms)) && upper(mk(curTms)))) {
      const pick = steps.find((s) => lower(mk(s)));
      if (pick === undefined) {
        unmet.push({ text: `${device}: no ${curve === 'DT' ? 'time' : 'TMS'} up to ${fmt(steps[steps.length - 1])} avoids inrush trip and grades with the LV breaker (G1, G3)`, covers: ['G1 Transformer inrush', 'G3 MV against LV breaker'], ...tag });
      } else {
        finalTms = pick;
        push({ device, field: 'tms', from: curTms, to: pick, why: 'no trip at inrush and grades with the LV main breaker', target });
        if (!upper(mk(pick))) unmet.push({ text: `${device}: with ${fmt(pick)} it exceeds 2 s at the LV through-fault or cannot grade below the upstream relay (G2, G4)`, covers: ['G2 Through-fault', 'G4 Grading (upstream / tee-off)'], ...tag });
      }
    }
    teeFinal.set(name, { ...relay, pickupA, tms: finalTms });
  }

  // ---- Earth pick-up and TMS (G7) -----------------------------------------------------------------------------
  const earthPickup = (device: string, target: MvProposal['target'], relay: MvRelay | undefined, efA: number, tag: { rmu?: string; gridId?: string }): number | undefined => {
    const max = 0.3 * efA;
    const cur = relay?.earthPickupA;
    if (pos(cur) && cur <= max + EPS) return cur;
    const step = max >= 25 ? 5 : 1;
    const to = roundDown(max, step);
    if (!(to > 0)) { unmet.push({ text: `${device}: 30 % of the earth fault current (${fmt(max)} A) is below the lowest earth pick-up step`, covers: 'rmu' in target ? TEE_EARTH : INC_EARTH, ...tag }); return cur; }
    push({ device, field: 'earthPickupA', from: cur, to, why: `at most 30 % of the earth fault current (${fmt(efA)} A), in ${step} A steps`, target });
    return to;
  };

  const earthGrids = new Map<string, MvGradingChain[]>();
  for (const c of chains) if (c.grid && pos(c.grid.earthFaultA)) earthGrids.set(c.grid.id, [...(earthGrids.get(c.grid.id) ?? []), c]);

  const earthDone = new Set<string>();
  for (const [gid, cs] of earthGrids) {
    const grid = cs[0].grid!;
    const efA = grid.earthFaultA!;
    const upRelay = grid.upstreamRelay;
    const upEarthTime = upRelay && pos(upRelay.earthPickupA) ? relayEarthTimeS(upRelay, efA) : undefined;
    const hasInc = !!grid.incomerRelay;
    const teeEarthT: number[] = [];
    for (const rn of [...new Set(cs.map((c) => c.rmu.name))]) {
      const rmu = cs.find((c) => c.rmu.name === rn)!.rmu;
      if (rmu.tOff !== 'vcb' || earthDone.has(rn)) continue;
      earthDone.add(rn);
      const device = `${rn} tee-off relay`;
      const target = { rmu: rn };
      const relay = teeFinal.get(rn) ?? rmu.relay;
      const ep = earthPickup(device, target, relay, efA, { rmu: rn });
      if (!pos(ep)) continue;
      const base: MvRelay = { ...relay, earthPickupA: ep };
      const steps = stepsFor(relay?.earthCurve ?? relay?.curve);
      const okUp = (tms: number) => hasInc || upEarthTime === undefined || (() => {
        const t = relayEarthTimeS({ ...base, earthTms: tms }, efA);
        return t !== undefined && upEarthTime - t >= marginRelay - EPS;
      })();
      const cur = rmu.relay?.earthTms;
      let tms = cur;
      if (!(pos(cur) && okUp(cur))) {
        tms = steps.find(okUp);
        if (tms === undefined) { unmet.push({ text: `${device}: earth TMS cannot grade below the upstream relay (G7)`, covers: ['G7 Earth grading (upstream / tee-off)'], rmu: rn }); tms = cur; }
        else push({ device, field: 'earthTms', from: cur, to: tms, why: 'earth fault graded below the upstream relay', target });
      }
      const fin: MvRelay = { ...base, earthTms: tms };
      const t = pos(tms) ? relayEarthTimeS(fin, efA) : undefined;
      if (t !== undefined) teeEarthT.push(t);
    }
    if (hasInc) {
      const inc = grid.incomerRelay!;
      const device = `${multiGrid ? `${grid.name} ` : ''}MV incomer relay`;
      const target = { gridId: gid, relay: 'incomerRelay' as const };
      const ep = earthPickup(device, target, inc, efA, { gridId: gid });
      if (pos(ep)) {
        const base: MvRelay = { ...inc, earthPickupA: ep };
        const need = teeEarthT.length ? Math.max(...teeEarthT) + marginRelay : 0;
        const ok = (tms: number) => {
          const t = relayEarthTimeS({ ...base, earthTms: tms }, efA);
          return t !== undefined && t >= need - EPS && (upEarthTime === undefined || upEarthTime - t >= marginRelay - EPS);
        };
        const cur = inc.earthTms;
        if (!(pos(cur) && ok(cur))) {
          const steps = stepsFor(inc.earthCurve ?? inc.curve);
          const lowerOnly = (tms: number) => { const t = relayEarthTimeS({ ...base, earthTms: tms }, efA); return t !== undefined && t >= need - EPS; };
          const pick = steps.find(lowerOnly);
          if (pick === undefined) unmet.push({ text: `${device}: no earth TMS grades above the tee-off relays (G7)`, covers: ['G7 Earth grading (incomer / tee-off)'], gridId: gid });
          else {
            push({ device, field: 'earthTms', from: cur, to: pick, why: `earth fault graded ${fmt(marginRelay)} s above the tee-off relays`, target });
            if (!ok(pick)) unmet.push({ text: `${device}: earth TMS ${fmt(pick)} cannot also grade below the grid upstream relay (G7) — ask the network operator`, covers: ['G7 Earth grading (upstream / incomer)'], gridId: gid });
          }
        }
      }
    }
  }

  // ---- Incomer relay phase settings (G4, G5) ---------------------------------------------------------------------
  for (const grid of project.gridSources ?? []) {
    const inc = grid.incomerRelay;
    if (!inc) continue;
    const cs = chains.filter((c) => c.grid?.id === grid.id);
    if (!cs.length) continue;
    const device = `${multiGrid ? `${grid.name} ` : ''}MV incomer relay`;
    const target = { gridId: grid.id, relay: 'incomerRelay' as const };
    const tag = { gridId: grid.id };
    const sumFlc = gridFlcSum.get(grid.id) ?? Math.max(...cs.map((c) => c.tx.flcMvA));
    const minFaults = cs.map((c) => c.faults.lvMinKaAtMv).filter((v): v is number => v !== undefined).map((v) => v * 1000);
    const pickupA = pickupFor(device, target, inc, sumFlc, minFaults.length ? Math.min(...minFaults) : undefined, tag);
    const mk = (tms: number): MvRelay => ({ ...inc, pickupA, tms });
    const up = grid.upstreamRelay;
    const lower = (t: MvRelay): boolean => cs.every((c) => {
      const iMv = c.faults.mvBusMaxKa;
      if (iMv === undefined) return true;
      const tInc = relayTimeS(t, iMv * 1000);
      if (tInc === undefined) return false;
      if (c.rmu.tOff === 'fuse') {
        if (!(c.rmu.fuseA && c.rmu.fuseA > 0) && !(c.rmu.fusePoints && c.rmu.fusePoints.length >= 2)) return true;
        return tInc - fuseTimeS(c.rmu.fuseA ?? 0, iMv * 1000, c.rmu.fusePoints) >= marginFuse - EPS;
      }
      const tee = teeFinal.get(c.rmu.name);
      if (!tee) return true;
      const tTee = relayTimeS(tee, iMv * 1000);
      if (tTee === undefined) return true;
      return tInc - tTee >= marginRelay - EPS;
    });
    const upper = (t: MvRelay): boolean => cs.every((c) => {
      const iMv = c.faults.mvBusMaxKa;
      if (iMv === undefined || !up) return true;
      const tUp = relayTimeS(up, iMv * 1000);
      const tInc = relayTimeS(t, iMv * 1000);
      return tUp !== undefined && tInc !== undefined && tUp - tInc >= marginRelay - EPS;
    });
    const cur = inc.tms;
    if (pos(cur) && lower(mk(cur)) && upper(mk(cur))) continue;
    const pick = stepsFor(inc.curve).find((s) => lower(mk(s)));
    if (pick === undefined) {
      unmet.push({ text: `${device}: no ${inc.curve === 'DT' ? 'time' : 'TMS'} grades above the tee-off devices (G4)`, covers: ['G4 Grading (incomer / tee-off)'], ...tag });
      continue;
    }
    push({ device, field: 'tms', from: cur, to: pick, why: `grades ${fmt(marginRelay)} s above the tee-off relays (${fmt(marginFuse)} s above fuses)`, target });
    if (!upper(mk(pick))) unmet.push({ text: `${device}: TMS ${fmt(pick)} cannot also grade below the grid upstream relay (G4) — the operator's setting is fixed: ask the network operator`, covers: ['G4 Grading (upstream / incomer)'], ...tag });
  }

  // ---- Every check still failing with the proposals applied is reported, unless a line above explains it ----------
  const isOf = (u: Unmet, c: MvGradingChain) => u.rmu === c.rmu.name || (u.gridId !== undefined && u.gridId === c.grid?.id);
  for (const c of proposals.length ? mvGradingChains(applyMvProposals(project, proposals)) : chains) {
    for (const k of c.checks) {
      if (k.status !== 'bad' || unmet.some((u) => isOf(u, c) && u.covers.includes(k.label))) continue;
      const operator = k.label.includes('upstream') && !k.text.includes('ask the network operator');
      const text = `${k.device} (${k.label.slice(0, 2)}): ${k.text}${operator ? ' — ask the network operator' : ''}`;
      // A check of the tee-off belongs to its RMU, one of the incomer or upstream relay alone to the grid source.
      unmet.push({ text, covers: [], ...(/\((upstream|incomer|upstream \/ incomer)\)/.test(k.label) ? { gridId: c.grid?.id } : { rmu: c.rmu.name }) });
    }
  }
  return { proposals, unmet };
}

/** Proposed settings for one chain: its tee-off relay (shared RMUs count every chain they feed) and the MV incomer
 * relay of its grid source. A fuse and the grid's upstream relay are never changed; checks they block are in `unmet`. */
export function suggestMvSettings(project: Project, chain: MvGradingChain): MvSuggestion {
  const all = suggestAll(project);
  const mine = (t: { rmu?: string; gridId?: string }) =>
    (t.rmu !== undefined && t.rmu === chain.rmu.name) || (t.gridId !== undefined && t.gridId === chain.grid?.id);
  const tgt = (p: MvProposal) => ('rmu' in p.target ? { rmu: p.target.rmu } : { gridId: p.target.gridId });
  return {
    proposals: all.proposals.filter((p) => mine(tgt(p))),
    unmet: [...new Set(all.unmet.filter(mine).map((u) => u.text))]
  };
}

/** The project with the proposals written into the relays (one change for one Undo). */
export function applyMvProposals(project: Project, proposals: MvProposal[]): Project {
  let p = project;
  const clean = (r: MvRelay): MvRelay => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) as MvRelay;
  for (const pr of proposals) {
    if ('rmu' in pr.target) {
      const name = pr.target.rmu;
      const rmu = p.rmus?.find((x) => x.name === name);
      p = updateRmu(p, name, { relay: clean({ ...rmu?.relay, [pr.field]: pr.to }) });
    } else {
      const gid = pr.target.gridId;
      const g: GridSource | undefined = p.gridSources?.find((x) => x.id === gid);
      if (g) p = updateGridSource(p, gid, { incomerRelay: clean({ ...g.incomerRelay, [pr.field]: pr.to }) });
    }
  }
  return p;
}
