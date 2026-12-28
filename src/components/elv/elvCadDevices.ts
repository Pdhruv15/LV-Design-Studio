import { buildingInfoOf } from '../../calc/building';
import type { ElvSystem } from '../../elv/defaults';
import { ELV_DEVICES, type ElvDeviceType } from '../../elv/devices';
import { moveDevice, placeDevices, removeDevices } from '../../elv/placed';
import type { Project } from '../../types';

/** ELV devices in the CAD view: the palette and placing / moving / deleting them through the ELV placement
 * (`project.elvDevices`), so the ELV schedules and estimate count them. Shapes match the LV side's palette items and
 * placed items (src/model/cadDevices.ts), so the CAD page lists both together. */

type Level = { building: string; level: string };
export interface ElvPlaced { key: string; id: string; what: 'elv'; x: number; y: number; label: string; detail: string; symbol: { shape: string; text: string }; room?: string }

export { ELV_PALETTE, type ElvPaletteItem } from './elvLabels';

export function placeElv(p: Project, type: ElvDeviceType, level: Level, x: number, y: number): { project: Project; message: string } {
  const { project } = placeDevices(p, level.building, level.level, [{ type, x, y }]);
  return { project, message: `${ELV_DEVICES[type].label} placed` };
}
/** The ELV system a device belongs to (its coverage and Copy to level go by it). */
export const elvSystemOf = (type: ElvDeviceType): ElvSystem => ELV_DEVICES[type].system;

export const moveElv = (p: Project, id: string, x: number, y: number) => moveDevice(p, id, x, y);
/** A camera or speaker turned by an angle (degrees, anticlockwise; kept in whole degrees, as ROTATE sets one), as Rotate
 * turns it with other objects. Other devices keep their way. */
export function turnElv(p: Project, id: string, byDeg: number): Project {
  const d = (p.elvDevices ?? []).find((x) => x.id === id), shape = d ? ELV_DEVICES[d.type].symbol.shape : undefined;
  if (!d || (shape !== 'camera' && shape !== 'speaker')) return p;
  return moveDevice(p, id, d.x, d.y, ((Math.round((d.rotationDeg ?? 0) + byDeg) % 360) + 360) % 360);
}
export const removeElv = (p: Project, id: string) => removeDevices(p, [id]);

export function elvPlacedOn(p: Project, level: Level): ElvPlaced[] {
  const rooms = buildingInfoOf(p).rooms;
  return (p.elvDevices ?? []).filter((d) => d.buildingId === level.building && d.levelId === level.level).map((d) => ({
    key: `elv:${d.id}`, id: d.id, what: 'elv' as const, x: d.x, y: d.y, label: ELV_DEVICES[d.type].label, detail: ELV_DEVICES[d.type].system.replace(/-/g, ' '),
    symbol: ELV_DEVICES[d.type].symbol, room: d.roomId ? rooms.find((r) => r.id === d.roomId)?.name : undefined
  }));
}

/** Design CAD → Edit devices (src/model/deviceEdit.ts) on ELV devices. */
export const isElvType = (t: string): t is ElvDeviceType => t in ELV_DEVICES;
/** The devices of the same system a device can be replaced with (a smoke detector: a heat detector, not a camera). */
export const elvAlike = (types: string[]): { id: string; label: string }[] => {
  const systems = new Set(types.map((t) => (isElvType(t) ? ELV_DEVICES[t].system : '')));
  if (systems.size !== 1 || systems.has('')) return [];
  const sys = [...systems][0];
  return (Object.keys(ELV_DEVICES) as ElvDeviceType[]).filter((t) => ELV_DEVICES[t].system === sys).map((t) => ({ id: t, label: ELV_DEVICES[t].label }));
};
/** A device as another of its system; null when it is already that type or the type is of another system. */
export function replaceElv(p: Project, id: string, type: string): Project | null {
  const d = (p.elvDevices ?? []).find((e) => e.id === id);
  if (!d || d.type === type || !isElvType(type) || ELV_DEVICES[type].system !== ELV_DEVICES[d.type].system) return null;
  return { ...p, elvDevices: (p.elvDevices ?? []).map((e) => (e.id === id ? { ...e, type } : e)) };
}
/** A copy of a device (its type and the way it faces, optionally turned by `byDeg` anticlockwise) at a point. */
export function copyElv(p: Project, id: string, level: Level, x: number, y: number, byDeg = 0): Project | null {
  const d = (p.elvDevices ?? []).find((e) => e.id === id);
  if (!d) return null;
  const shape = ELV_DEVICES[d.type].symbol.shape;
  const rot = byDeg && (shape === 'camera' || shape === 'speaker')
    ? ((Math.round((d.rotationDeg ?? 0) + byDeg) % 360) + 360) % 360
    : d.rotationDeg;
  return placeDevices(p, level.building, level.level, [{ type: d.type, x, y, ...(rot !== undefined ? { rotationDeg: rot } : {}) }]).project;
}
export const removeElvs = (p: Project, ids: string[]) => removeDevices(p, ids);
export const placeElvAt = (p: Project, type: ElvDeviceType, level: Level, at: [number, number][]) => placeDevices(p, level.building, level.level, at.map(([x, y]) => ({ type, x, y }))).project;
