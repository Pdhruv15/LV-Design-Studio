import { diversityWarning, dssNames, exportDss, feederPerKm } from './opendss/exportDss';
import type { CalcEngine, EngineProbe, StudyResults } from './types';
import type { Feeder, Project } from '../types';
import { cables } from '../calc/cableTable';
import { resistanceFactor } from '../calc/electrical';

/** The cable data the app is using (Cables.xlsx or the reference table) and
 * the resistance factor for the project's conductor temperature: sent with
 * every engine run so the comparison uses exactly the same data. */
export const engineCableData = (project: Project) => ({
  cables: cables().map((c) => [c.csaMm2, c.rOhmPerKm20C, c.xOhmPerKm, c.ampacityA] as [number, number, number, number]),
  rFactor: resistanceFactor(project.vdTempC)
});

const hasBridge = () => typeof window !== 'undefined' && !!window.lvds?.engines;

let probeCache: Promise<EngineProbe | { error: string }> | null = null;

/** Asks the Python helper which engines are installed. Cached until
 * `refresh` is set (e.g. after the user picks a different Python). */
export function probeEngines(refresh = false): Promise<EngineProbe | { error: string }> {
  if (!hasBridge()) return Promise.resolve({ error: 'External engines are only available in the desktop app.' });
  if (!probeCache || refresh) probeCache = window.lvds.engines.probe();
  return probeCache;
}

export interface EngineRequest {
  engine: 'opendss' | 'pandapower';
  project: Project;
  dss?: string;
  cables: [number, number, number, number][];
  rFactor: number;
  /** R and X (Ω/km, one run, at the voltage-drop temperature) and runs of each feeder's own cable or busduct, by feeder id; null: no data for it. */
  lines: Record<string, [number, number, number] | null>;
  /** OpenDSS: the script's names of the boards and feeders, by id. */
  names?: { boards: Record<string, string>; feeders: Record<string, string> };
}

function lineOf(project: Project, f: Feeder): [number, number, number] | null {
  try {
    const { r, x, runs } = feederPerKm(project, f);
    return [r, x, runs];
  } catch {
    return null; // no cable data for the size
  }
}

/** What the Python helper is sent to study a project (also used by the engine golden tests). */
export function engineRequest(engine: EngineRequest['engine'], project: Project): EngineRequest {
  const names = dssNames(project);
  return {
    engine, project, ...engineCableData(project), lines: Object.fromEntries(project.feeders.map((f) => [f.id, lineOf(project, f)])),
    ...(engine === 'opendss' ? { dss: exportDss(project).script, names: { boards: Object.fromEntries(names.boards), feeders: Object.fromEntries(names.feeders) } } : {})
  };
}

function pythonEngine(id: EngineRequest['engine'], name: string): CalcEngine {
  return {
    id,
    name,
    async isAvailable() {
      const probe = await probeEngines();
      return !('error' in probe) && !!probe.engines[id]?.available;
    },
    async run(project): Promise<StudyResults> {
      if (!hasBridge()) throw new Error('External engines are only available in the desktop app.');
      if (project.mvLinks?.length) throw new Error('This comparison does not cover an MV mesh (links between RMUs): the engine reads the MV supplies only, so its figures would not compare.');
      const res = await window.lvds.engines.run(engineRequest(id, project));
      if ('error' in res) throw new Error(res.error);
      const diversity = diversityWarning(project);
      return diversity ? { ...res, messages: [diversity, ...res.messages] } : res;
    }
  };
}

/** OpenDSS via OpenDSSDirect.py: runs the same script as the .dss export. */
export const openDssEngine = pythonEngine('opendss', 'OpenDSS');

/** pandapower: Newton-Raphson load flow + IEC 60909 short circuit. */
export const pandapowerEngine = pythonEngine('pandapower', 'pandapower (IEC 60909)');
