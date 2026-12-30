import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { engineRequest } from '../../src/engines/external';
import type { EngineProbe, StudyResults } from '../../src/engines/types';
import { getCable } from '../../src/calc/cableTable';
import { evaluateProject, resistanceFactor } from '../../src/calc/electrical';
import type { Project } from '../../src/types';
import { referenceNetworks } from './referenceNetworks';

/** The external engines (engines/python/lvds_engine.py) run on the reference networks:
 * - golden results: every value must match tests/engines/golden/<engine>.json, made with the versions
 *   pinned in engines/python/requirements.txt. After an intended change, regenerate them with
 *   `UPDATE_GOLDEN=1 npx vitest run tests/engines` and review the diff;
 * - hand calculation and engine-to-engine agreement, so the golden values are known to be right;
 * - the error messages the app shows when a study cannot run.
 * Skipped when Python or an engine is missing, except with LVDS_ENGINES=required (CI). */

const SCRIPT = 'engines/python/lvds_engine.py';
const GOLDEN = 'tests/engines/golden';
const ENGINES = ['opendss', 'pandapower'] as const;
type EngineId = (typeof ENGINES)[number];
const required = process.env.LVDS_ENGINES === 'required';
const update = !!process.env.UPDATE_GOLDEN;
const python = process.env.LVDS_PYTHON ?? ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
const probe: EngineProbe | null = python ? JSON.parse(spawnSync(python, [SCRIPT], { input: '{"engine":"probe"}', encoding: 'utf8' }).stdout) : null;
const has = (id: EngineId) => !!probe?.engines[id]?.available;

function call(request: object, args: string[] = []): Promise<StudyResults | { error: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(python!, [...args, SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', () => {
      try {
        resolve(JSON.parse(out));
      } catch {
        reject(new Error(`Not JSON on stdout: ${out.slice(0, 200)} ${err.slice(-400)}`));
      }
    });
    child.stdin.end(JSON.stringify(request));
  });
}
const study = async (engine: EngineId, project: Project) => {
  const res = await call(engineRequest(engine, project));
  if ('error' in res) throw new Error(`${engine} on ${project.name}: ${res.error}`);
  return res;
};
const errorOf = async (engine: EngineId, project: Project, args: string[] = []) => {
  const res = await call(engineRequest(engine, project), args);
  return 'error' in res ? res.error : '(no error)';
};

/** Golden form: values to 6 significant figures, without the line naming the engine version. */
const VERSION_LINE = /^(OpenDSS DSS C-API|pandapower \d)/;
const sig = (n: number) => Number(n.toPrecision(6));
const roundAll = (o: Record<string, Record<string, number>> = {}) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([q, n]) => [q, sig(n)]))]));
const golden = (r: StudyResults) => ({ feeders: roundAll(r.feeders as never), boards: roundAll(r.boards as never), messages: r.messages.filter((m) => !VERSION_LINE.test(m)) });

describe('external engines on the reference networks', () => {
  if (required) {
    it('Python and both engines are installed (LVDS_ENGINES=required)', () => {
      expect(python, 'no python3 / python on PATH').toBeTruthy();
      for (const id of ENGINES) expect(probe?.engines[id], `${id} not installed: pip install -r engines/python/requirements.txt`).toMatchObject({ available: true });
    });
  }

  const results: Partial<Record<EngineId, Record<string, StudyResults>>> = {};
  beforeAll(async () => {
    await Promise.all(ENGINES.filter(has).map(async (id) => {
      const entries = await Promise.all(Object.entries(referenceNetworks).map(async ([name, p]) => [name, await study(id, p)] as const));
      results[id] = Object.fromEntries(entries);
    }));
  }, 120_000);

  for (const id of ENGINES) {
    describe.skipIf(!has(id))(`${id} golden results`, () => {
      const file = join(GOLDEN, `${id}.json`);
      const info = probe?.engines[id];
      const sameVersion = !info?.tested || info.version === info.tested;

      it.skipIf(!sameVersion && !required)(`match ${file} (made with ${id} ${info?.tested ?? '?'})`, () => {
        expect(info?.version, `installed ${id} differs from the pinned version`).toBe(info?.tested);
        const now = Object.fromEntries(Object.entries(results[id]!).map(([n, r]) => [n, golden(r)]));
        if (update) {
          mkdirSync(GOLDEN, { recursive: true });
          writeFileSync(file, JSON.stringify({ engine: id, version: info?.version, networks: now }, null, 2) + '\n');
          return;
        }
        expect(existsSync(file), `${file} missing: run with UPDATE_GOLDEN=1`).toBe(true);
        const want = JSON.parse(readFileSync(file, 'utf8')).networks as typeof now;
        expect(Object.keys(now).sort()).toEqual(Object.keys(want).sort());
        for (const [net, w] of Object.entries(want)) {
          const got = now[net];
          expect(got.messages, `${net} messages`).toEqual(w.messages);
          for (const part of ['feeders', 'boards'] as const) {
            expect(Object.keys(got[part]).sort(), `${net} ${part}`).toEqual(Object.keys(w[part]).sort());
            for (const [el, values] of Object.entries(w[part])) {
              expect(Object.keys(got[part][el]).sort(), `${net} ${el}`).toEqual(Object.keys(values).sort());
              for (const [q, v] of Object.entries(values)) {
                const g = got[part][el][q];
                expect(Math.abs(g - v), `${net} ${el} ${q}: ${g} vs golden ${v}`).toBeLessThanOrEqual(1e-4 * Math.max(1, Math.abs(v)));
              }
            }
          }
        }
      });
    });
  }

  // 1000 kVA, 5 % (X/R 5) at 400 V from a stiff source: Ik = S / (√3 · U · z) = 28.87 kA.
  const S = 1000e3, U = 400, z = 0.05, xr = 5;
  const ikTx = S / (Math.sqrt(3) * U * z) / 1000;
  const within = (got: number | undefined, want: number, pct: number) => {
    expect(got).toBeDefined();
    expect(Math.abs(got! / want - 1) * 100, `${got} vs hand ${want.toFixed(3)}`).toBeLessThanOrEqual(pct);
  };
  const handLoad = () => {
    const ib = 100e3 / (Math.sqrt(3) * U * 0.9);
    const c = getCable(95);
    const r = c.rOhmPerKm20C * resistanceFactor(undefined);
    const vd = (Math.sqrt(3) * ib * 0.05 * (r * 0.9 + c.xOhmPerKm * Math.sin(Math.acos(0.9)))) / U * 100;
    return { ib, vd };
  };

  it.skipIf(!has('opendss'))('OpenDSS agrees with hand calculation (c = 1)', () => {
    const r = results.opendss!['single-transformer'];
    within(r.boards!.MDB.faultKA, ikTx, 0.5);
    within(r.feeders.L1.ib, handLoad().ib, 3); // constant power: slightly above nominal-voltage current
    within(r.feeders.L1.vdTotalPct, handLoad().vd, 3);
  });

  it.skipIf(!has('pandapower'))('pandapower agrees with hand calculation (IEC 60909: cmax 1.10, KT)', () => {
    const xt = (z * xr) / Math.sqrt(1 + xr * xr);
    const kt = (0.95 * 1.1) / (1 + 0.6 * xt);
    const r = results.pandapower!['single-transformer'];
    within(r.boards!.MDB.faultKA, (1.1 * ikTx) / kt, 0.5);
    within(r.feeders.L1.ib, handLoad().ib, 3);
    within(r.feeders.L1.vdTotalPct, handLoad().vd, 3);
  });

  it.skipIf(!has('opendss') || !has('pandapower'))('OpenDSS and pandapower agree on balanced load flow', () => {
    for (const net of ['single-transformer', 'three-level', 'pv-generation', 'two-transformers']) {
      const a = results.opendss![net], b = results.pandapower![net];
      for (const [id, fb] of Object.entries(b.feeders)) {
        const fa = a.feeders[id];
        expect(Math.abs(fa.ib! - fb.ib!), `${net} ${id} Ib ${fa.ib} vs ${fb.ib}`).toBeLessThanOrEqual(0.01 * Math.max(fb.ib!, 1));
        expect(Math.abs(fa.vdTotalPct! - fb.vdTotalPct!), `${net} ${id} VD`).toBeLessThanOrEqual(0.05);
      }
      for (const [id, bb] of Object.entries(b.boards!)) {
        expect(Math.abs(a.boards![id].voltagePct! - bb.voltagePct!), `${net} ${id} busbar V`).toBeLessThanOrEqual(0.1);
      }
    }
  });
});

describe.skipIf(!python)('external engines read the project as the app does', () => {
  const inc = (id: string, to: string, lengthM: number) => ({ id, boardId: 'MDB', feedsBoardId: to, name: id, loadKw: 0, demandFactor: 1, powerFactor: 1, lengthM, cableCsaMm2: 95, cores: 4 as const, breakerRatingA: 250, breakerIcuKa: 36 });
  const net = (a: string, b: string): Project => ({
    name: 'Ref as the app', voltageV: 400, frequencyHz: 50, ambientC: 30, vdLimitPct: 4, updatedAt: '',
    boards: [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }, { id: a, name: a, upstreamId: 'MDB' }, { id: b, name: b, upstreamId: 'MDB' }],
    feeders: [inc('F 1', a, 20), inc('F.1', b, 90), { ...inc('L1', '', 20), boardId: a, feedsBoardId: undefined, loadKw: 60, powerFactor: 0.9 }, { ...inc('L2', '', 20), boardId: b, feedsBoardId: undefined, loadKw: 90, powerFactor: 0.9 }]
  });
  const base = net('DB 1', 'DB.1'); // two names that OpenDSS would read as one
  const cases: Record<string, Project> = {
    'similar names': base,
    'aluminium cables': { ...base, cableDataByType: true, feeders: base.feeders.map((f) => ({ ...f, cableType: 'AL/XLPE/SWA/PVC' })) },
    'a busduct': { ...base, feeders: base.feeders.map((f) => (f.id === 'F.1' ? { ...f, busduct: { rMohmPerM: 0.05, xMohmPerM: 0.03, ratingA: 800 } } : f)) }
  };
  for (const id of ENGINES) for (const [name, p] of Object.entries(cases)) {
    it.skipIf(!has(id))(`${id}: ${name}`, async () => {
      const r = await study(id, p);
      for (const e of evaluateProject(p)) expect(Math.abs(r.feeders[e.feeder.id].vdTotalPct! / e.vdTotalPct - 1), `${e.feeder.id} ${r.feeders[e.feeder.id].vdTotalPct} vs ${e.vdTotalPct}`).toBeLessThan(0.06);
    }, 60_000);
  }
});

describe.skipIf(!python)('external engine error messages', () => {
  const net = referenceNetworks['three-level'];
  const overloaded: Project = { ...net, feeders: net.feeders.map((f) => (f.id === 'MDB-CH' ? { ...f, loadKw: 40000 } : f)) };

  it('rejects networks that cannot be studied, naming every problem', async () => {
    const noSource = { ...net, boards: net.boards.map((b) => ({ ...b, sourceKva: undefined })) };
    expect(await errorOf('pandapower', noSource)).toContain('No main board has transformer data');
    const loop = { ...net, boards: net.boards.map((b) => (b.id === 'MDB' ? { ...b, upstreamId: 'DB' } : b)) };
    expect(await errorOf('pandapower', loop)).toMatch(/loop of upstream boards/);
    const bad = { ...net, feeders: net.feeders.map((f) => (f.id === 'DB-LTG' ? { ...f, lengthM: 0 } : f.id === 'DB-PWR' ? { ...f, powerFactor: 1.4 } : f)) };
    const msg = await errorOf('opendss', bad);
    expect(msg).toContain('Feeder DB-LTG has a cable length of 0 m');
    expect(msg).toContain('Feeder DB-PWR has a power factor of 1.4');
  });

  it('says how to install an engine that is missing', async () => {
    // -S skips site-packages, so neither engine package can be imported.
    expect(await errorOf('pandapower', net, ['-S'])).toMatch(/pandapower is not installed .* pip install -r ".*requirements\.txt"/);
    expect(await errorOf('opendss', net, ['-S'])).toMatch(/opendssdirect\.py is not installed/);
  });

  const cause = /main board MDB has \d+ kVA of demand on a 1600 kVA transformer/;
  it.skipIf(!has('pandapower'))('pandapower: a load flow that does not converge names the likely cause', async () => {
    const msg = await errorOf('pandapower', overloaded);
    expect(msg).toMatch(/pandapower load flow did not converge after 100 iterations/);
    expect(msg).toMatch(cause);
  }, 60_000);

  it.skipIf(!has('opendss'))('OpenDSS energises a main board on an LV supply with a stated fault level; pandapower still refuses it', async () => {
    const lv = { ...net, boards: net.boards.map((b) => (b.id === 'MDB' ? { ...b, sourceKva: undefined, sourceImpedancePct: undefined, supply: { faultKa: 25 } } : b)) };
    const res = await study('opendss', lv);
    expect(res.boards!.MDB.voltagePct).toBeGreaterThan(90);
    if (has('pandapower')) expect(await errorOf('pandapower', lv)).toContain('No main board has transformer data');
  }, 60_000);

  it.skipIf(!has('opendss'))('OpenDSS joins the supply source to the busbar by the given incoming cable: the busbar voltage falls below the source-side level', async () => {
    const lv = (supply: object) => ({ ...net, boards: net.boards.map((b) => (b.id === 'MDB' ? { ...b, sourceKva: undefined, sourceImpedancePct: undefined, supply } : b)) });
    const plain = await study('opendss', lv({ faultKa: 25 }));
    const cabled = await study('opendss', lv({ faultKa: 25, incomer: { cableCsaMm2: 240, lengthM: 50, parallel: 4 } }));
    expect(cabled.boards!.MDB.voltagePct).toBeGreaterThan(80);
    expect(cabled.boards!.MDB.voltagePct).toBeLessThan(plain.boards!.MDB.voltagePct!); // the cable's own drop
  }, 60_000);

  it.skipIf(!has('opendss'))('OpenDSS voltage drop agrees with the built-in one for a supply with drop already used and an incoming cable (0.25 points, as the compare screen)', async () => {
    const lv = (supply: object) => ({ ...net, boards: net.boards.map((b) => (b.id === 'MDB' ? { ...b, sourceKva: undefined, sourceImpedancePct: undefined, supply } : b)) });
    for (const supply of [{ faultKa: 25, xr: 3, vdUsedPct: 1.6 }, { faultKa: 25, xr: 3, vdUsedPct: 1.6, incomer: { cableCsaMm2: 240, lengthM: 50, parallel: 2 } }]) {
      const p = lv(supply);
      const res = await study('opendss', p);
      for (const r of evaluateProject(p)) expect(Math.abs(res.feeders[r.feeder.id].vdTotalPct! - r.vdTotalPct), `${r.feeder.id} ${JSON.stringify(supply)}`).toBeLessThanOrEqual(0.25);
    }
  }, 60_000);

  for (const id of ENGINES) {
    it.skipIf(!has(id))(`${id}: a standby or fire-only circuit draws nothing in the normal load flow, as in the app`, async () => {
      const mark = (p: Project, feeder: string, m: object): Project => ({ ...p, feeders: p.feeders.map((f) => (f.id === feeder ? { ...f, ...m } : f)) });
      const all = await study(id, net);
      const off = await study(id, mark(net, 'SMDB-AHU', { demandFactor: 0 }));
      for (const m of [{ standbyUnit: true }, { fireOnly: true }]) {
        const r = await study(id, mark(net, 'SMDB-AHU', m));
        expect(r.feeders['SMDB-AHU'].ib!).toBeLessThan(0.1);
        expect(r.feeders['MDB-SMDB'].ib!).toBeLessThan(all.feeders['MDB-SMDB'].ib! - 50); // 45 kW at 0.8 is 81 A
        expect(r.feeders['MDB-SMDB'].ib!).toBeCloseTo(off.feeders['MDB-SMDB'].ib!, 3);
        expect(r.boards!.DB.voltagePct!).toBeCloseTo(off.boards!.DB.voltagePct!, 4);
        // Nor is it named as the cause of an overload: this load does not solve when it runs.
        expect((await study(id, mark(overloaded, 'MDB-CH', m))).messages.join(' ')).not.toMatch(/kVA of demand/);
      }
      // A generation circuit has no duty: a mark left on it does not switch it off.
      const pv = referenceNetworks['pv-generation'];
      expect((await study(id, mark(pv, 'PV', { standbyUnit: true }))).feeders.PV.ib!).toBeCloseTo((await study(id, pv)).feeders.PV.ib!, 3);
    }, 120_000);
  }

  it.skipIf(!has('opendss'))('OpenDSS: loads below 95 % voltage are flagged, with the likely cause', async () => {
    const res = await study('opendss', overloaded);
    const note = res.messages.find((m) => m.startsWith('Load voltage is below 95 %'));
    expect(note).toMatch(/MDB-CH/);
    expect(note).toMatch(cause);
  }, 60_000);
});
