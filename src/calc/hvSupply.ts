import type { Board, GridSource, Project, Rmu } from '../types';
import { boardVoltageV } from './boardVoltage';
import { transformerPrimaryKv } from './transformerVoltage';
import { C_MV, C_MV_MIN, gridFaultMva, gridFaultMvaMin, gridSourceOf, gridXr, intakeTxOf } from './electrical';
import { calcGridSources, importedSupply } from './importedSupply';
import { meshGridOf, meshIntakeOf, meshRmuNames } from './mvMeshLevels';

/** MV supply and RMUs: the grid source's fault level, the RMU records and their labels (the RMU checks are in mvChecks.ts). */

/** Up to `d` decimals, trailing zeros dropped (11 kV, 26.2 kA). */
const num = (v: number, d = 1) => v.toLocaleString('en-US', { maximumFractionDigits: d });

/** Initial short-circuit current Ik″ (kA) of a grid source at its own voltage. */
export function gridFaultKa(g: GridSource): number | undefined {
  const s = gridFaultMva(g);
  return s && g.kv > 0 ? s / (Math.sqrt(3) * g.kv) : undefined;
}

/** The RMU record for a name used on the main boards. */
export const rmuRecord = (project: Project, name: string): Rmu | undefined => project.rmus?.find((r) => r.name === name.trim());

/** The MV loop record an RMU belongs to, if any. */
export function rmuLoop(project: Project, name: string) {
  const id = rmuRecord(project, name)?.loopId;
  return id ? project.mvLoops?.find((l) => l.id === id) : undefined;
}

/** Grid source feeding an RMU: its loop's source, else its own, else the project's first. */
export function rmuSource(project: Project, name: string): GridSource | undefined {
  const onMesh = meshIntakeOf(project, name);
  if (onMesh) return onMesh;
  const list = project.gridSources ?? [];
  const id = rmuLoop(project, name)?.sourceId ?? rmuRecord(project, name)?.sourceId;
  return (id && list.find((g) => g.id === id)) || list[0];
}

/** Cable ways (R ring load-break switch, V breaker) and tee-offs (T) of an RMU configuration such as "RRTT" or
 * "VVT". `breakers` counts the V ways among the cable ways. */
export function rmuWays(config: string): { ring: number; tOff: number; breakers?: number } {
  const c = config.toUpperCase();
  const count = (l: string) => [...c].filter((x) => x === l).length;
  const breakers = count('V');
  return { ring: count('R') + breakers, tOff: count('T'), ...(breakers ? { breakers } : {}) };
}

/** How many transformers an RMU can feed: the tee-offs of its recorded configuration (RT / RRT 1, RRTT 2,
 * RRTTT 3), or 2 when no configuration is entered. */
export function rmuTeeOffs(project: Project, name: string): number {
  const config = rmuRecord(project, name)?.config?.trim();
  return config ? rmuWays(config).tOff : 2;
}

/** The standard configuration with one more tee-off, offered when another transformer goes on a full RMU. */
const GROW: Record<string, string> = { RRT: 'RRTT', RRTT: 'RRTTT' };
export const rmuGrow = (config?: string): string | undefined => (config ? GROW[config.trim().toUpperCase()] : undefined);

/** One line on the MV network for the reports: the grid fault levels used, or undefined when the
 * network is taken as infinite (no grid source with a fault level). */
export function mvNetworkText(project: Project): string | undefined {
  const pkg = project.mvSupply;
  const mine = project.boards.filter((b) => !b.upstreamId && b.sourceKva);
  const covered = mine.filter((b) => importedSupply(project, b.id));
  const ids = new Set(mine.filter((b) => !covered.includes(b)).map((b) => gridSourceOf(project, b)?.id));
  // With a file in use the project's own sources count only where a transformer outside the file is fed by them.
  const own = (project.gridSources ?? []).filter((g) => !covered.length || ids.has(g.id));
  const used = [...own, ...calcGridSources({ mvSupply: pkg })].filter((g) => gridFaultMva(g));
  if (!used.length) return undefined;
  const one = (g: GridSource) => { const t = intakeTxOf(g); return `${g.name}${g.operator ? ` (${g.operator})` : ''} ${num(g.kv, 1)} kV${t ? ` (fed from ${num(t.hvKv, 1)} kV through ${(t.units ?? 1) > 1 ? `${t.units} × ` : ''}${num(t.kva / 1000, 2)} MVA, uk ${num(t.zPct, 1)} %)` : ''}, S″kQ ${num(gridFaultMva(g)!, 1)} MVA (${num(gridFaultKa(g)!, 1)} kA), X/R ${num(gridXr(g), 1)}`; };
  const from = covered.length ? `MV supply imported from MV Design Studio (${pkg!.projectName}, ${pkg!.exportedAt.slice(0, 10)}). ` : '';
  return `${from}MV network from the grid fault level: ${used.map(one).join('; ')}; c max = ${C_MV} on the MV side, impedance referred to the LV side through each transformer${meshRmuNames(project).size ? '; behind the MV mesh the level at each RMU' : ''}`;
}

/** The minimum-case MV network for the report's method line: the sources with a minimum fault level, else the note
 * that the maximum is used. */
export function mvMinNetworkText(project: Project): string {
  const mesh = meshRmuNames(project);
  if (!mesh.size) return gridMinText(project);
  const given = [...mesh].some((r) => { const g = meshGridOf(project, r); return !!g?.faultKaMin; });
  const text = given
    ? `Behind the MV mesh the minimum, where given, is the level at the RMU, the lowest of one outage, c min = ${C_MV_MIN.toFixed(1)} on the MV side, cable R at 80 °C`
    : 'Behind the MV mesh no minimum is given, so checks that need it are not checked';
  const others = project.boards.filter((b) => !b.upstreamId && b.sourceKva && !mesh.has(b.rmu?.trim() ?? ''));
  // No closing full stop: the report puts this in brackets and closes the sentence after them.
  if (!others.length) return text;
  const ids = new Set(others.map((b) => gridSourceOf(project, b)?.id));
  return `${text}. Elsewhere: ${gridMinText(project, (project.gridSources ?? []).filter((g) => ids.has(g.id))).replace(/\.$/, '')}`;
}

function gridMinText(project: Project, sources = project.gridSources ?? []): string {
  const used = sources.filter((g) => gridFaultMva(g));
  const low = used.filter((g) => gridFaultMvaMin(g));
  if (!low.length) return 'The MV source and the transformers are taken as in the maximum case (no minimum MV fault level is entered).';
  const one = (g: GridSource) => `${g.name} S″kQ min ${num(gridFaultMvaMin(g)!, 1)} MVA`;
  const rest = used.length > low.length ? ', the other sources on their maximum level' : '';
  return `The MV network on its minimum fault level (${low.map(one).join('; ')}), c min = ${C_MV_MIN.toFixed(1)} on the MV side${rest}; the transformers as in the maximum case.`;
}

/** Short label of a grid source for the SLD: operator, voltage and fault level. */
export function gridLabel(g: GridSource): string {
  const s = gridFaultMva(g), t = intakeTxOf(g);
  return [t ? `${num(t.hvKv, 1)}/${num(g.kv, 1)} kV ${num(t.kva / 1000, 2)} MVA` : `${num(g.kv, 1)} kV`, s ? `${num(s, 1)} MVA` : undefined].filter(Boolean).join(' · ');
}

/** Short label of an RMU for the SLD box: name, configuration and voltage. */
export function rmuLabel(project: Project, name: string): string {
  const r = rmuRecord(project, name);
  const kv = rmuSource(project, name)?.kv;
  return [name, r?.config, kv ? `${num(kv)} kV` : '11 kV'].filter(Boolean).join(' · ');
}

/** MV voltage of a main board's transformer primary as the labels write it (11, 22, 6.6): the typed primary voltage,
 * else that of the grid source feeding it (`gridSourceOf`: the one its RMU names, else the project's first), else 11. */
export function txKv(project: Project, board: Board): string {
  return num(transformerPrimaryKv(project, board));
}

/** MV voltage of the grid source feeding a main board (what its RMU is rated on), as the labels write it. */
export function gridKv(project: Project, board: Board): string {
  const kv = gridSourceOf(project, board)?.kv;
  return num(kv && kv > 0 ? kv : 11);
}

/** A transformer's voltage ratio as the SLD and its schedule write it, e.g. "22 / 0.415 kV" (the BOQ's "22/0.415 kV"
 * with `sep` "/"): its grid source's voltage over the project's. */
export const txRatio = (project: Project, board: Board, sep = ' / '): string =>
  `${txKv(project, board)}${sep}${(boardVoltageV(project, board.id) / 1000).toFixed(3)} kV`;

/** The RMU's ratings as one line (the SLD tooltip and the Transformers card). */
export function rmuRatings(project: Project, name: string): string {
  const r = rmuRecord(project, name);
  if (!r) return '';
  return [
    r.ratedKv ? `${num(r.ratedKv)} kV` : undefined,
    r.ratedA ? `${num(r.ratedA, 0)} A` : undefined,
    r.ikKa ? `${num(r.ikKa)} kA ${r.ikDurationS ?? 1} s` : undefined,
    r.insulation ? (r.insulation === 'eco-gas' ? 'eco-gas' : r.insulation === 'SF6' ? 'SF6' : `${r.insulation} insulated`) : undefined,
    r.tOff === 'vcb' ? 'T-off circuit breaker + relay' : r.tOff === 'fuse' ? `T-off switch-fuse${r.fuseA ? ` ${num(r.fuseA, 0)} A` : ''}` : undefined,
    r.owner ? `${r.owner === 'authority' ? 'authority' : 'consumer'} owned` : undefined,
    r.normallyOpen ? `${r.normallyOpen} normally open` : undefined
  ].filter(Boolean).join(', ');
}
