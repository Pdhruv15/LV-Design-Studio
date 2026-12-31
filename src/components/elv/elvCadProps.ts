import { ELV_DEVICES } from '../../elv/devices';
import { elvBasis } from '../../elv/estimate';
import { moveDevice, type ElvDevice } from '../../elv/placed';
import type { Project } from '../../types';
import { normalizeDeg } from '../../util/angle';

/** Design CAD → Properties palette: the ELV rows and writes. LV reaches ELV devices only through here. */

export type { ElvDevice };

export interface ElvDeviceInfo {
  systemLabel: string;
  powerText: string;
  supplyText: string;
  coverageText?: string;
  watts?: number;
}

const SYSTEM_NAMES: Record<string, string> = {
  'fire-alarm': 'Fire alarm',
  cctv: 'CCTV',
  'access-control': 'Access control',
  ict: 'ICT / Data',
  'public-address': 'Public address'
};

/** Read-only electrical power/load of an ELV device from the project's ELV catalogue. */
export function elvDeviceInfo(p: Project, d: ElvDevice): ElvDeviceInfo {
  const spec = ELV_DEVICES[d.type];
  const { catalogue } = elvBasis(p.elv);
  const load = spec.load(catalogue);
  let powerText = '0 W';
  let supplyText = 'Passive';
  if (load.loop) {
    powerText = `${load.quiescentMa ?? 0} mA stdby / ${load.alarmMa ?? 0} mA alarm`;
    supplyText = '24 V DC loop';
  } else if (load.watts !== undefined && load.watts > 0) {
    powerText = `${Number(load.watts.toFixed(2))} W`;
    supplyText = spec.system === 'cctv' || spec.system === 'ict' ? '48 V DC PoE'
      : spec.system === 'access-control' ? '12 V DC'
        : spec.system === 'public-address' ? '100 V line' : 'ELV supply';
  } else if (load.port) {
    powerText = '0 W (passive port)';
    supplyText = 'Cat6 / patch';
  }
  const cov = spec.coverage;
  const coverageText = !cov ? undefined
    : cov.kind === 'radius' ? `${cov.m} m radius`
      : cov.kind === 'spacing' ? `${cov.m} m spacing`
        : cov.kind === 'travel' ? `${cov.m} m max travel`
          : `${cov.fovDeg}° · ${cov.pixelsH}px`;
  return {
    systemLabel: SYSTEM_NAMES[spec.system] ?? spec.system,
    powerText,
    supplyText,
    coverageText,
    watts: load.watts
  };
}

export interface ElvPatch {
  x?: number;
  y?: number;
  rotationDeg?: number;
  tag?: string;
  circuitRef?: string;
  mountingHeightM?: number | null;
}

/** Updates one or several placed ELV devices in one project step (position updates roomId via `moveDevice`). */
export function updateElvDevices(p: Project, ids: readonly string[], patch: ElvPatch): Project {
  const idSet = new Set(ids);
  let next = p;
  if (patch.x !== undefined || patch.y !== undefined || patch.rotationDeg !== undefined) {
    for (const id of ids) {
      const d = (next.elvDevices ?? []).find((e) => e.id === id);
      if (!d) continue;
      const nx = patch.x !== undefined && Number.isFinite(patch.x) ? patch.x : d.x;
      const ny = patch.y !== undefined && Number.isFinite(patch.y) ? patch.y : d.y;
      const rot = patch.rotationDeg !== undefined && Number.isFinite(patch.rotationDeg) ? normalizeDeg(patch.rotationDeg) : d.rotationDeg;
      next = moveDevice(next, id, nx, ny, rot);
    }
  }
  if (patch.tag !== undefined || patch.circuitRef !== undefined || patch.mountingHeightM !== undefined) {
    next = {
      ...next,
      elvDevices: (next.elvDevices ?? []).map((d): ElvDevice => {
        if (!idSet.has(d.id)) return d;
        const out: ElvDevice = { ...d };
        if (patch.tag !== undefined) {
          const t = patch.tag.trim();
          if (t) out.tag = t; else delete out.tag;
        }
        if (patch.circuitRef !== undefined) {
          const c = patch.circuitRef.trim();
          if (c) out.circuitRef = c; else delete out.circuitRef;
        }
        if (patch.mountingHeightM !== undefined) {
          if (patch.mountingHeightM === null || !Number.isFinite(patch.mountingHeightM) || patch.mountingHeightM < 0) delete out.mountingHeightM;
          else out.mountingHeightM = Math.round(patch.mountingHeightM * 1000) / 1000;
        }
        return out;
      })
    };
  }
  return next;
}

/** What a placed ELV device writes on its block when the drawing is saved. */
export function elvExportFields(p: Project, id: string): { type?: string; rotDeg: number; tag: string; cct: string; watts: string; mountH: string; system: string } {
  const d = (p.elvDevices ?? []).find((q) => q.id === id);
  if (!d) return { rotDeg: 0, tag: id, cct: '', watts: '', mountH: '', system: 'ELV' };
  const { watts } = elvDeviceInfo(p, d);
  return {
    type: d.type,
    rotDeg: d.rotationDeg ?? 0,
    tag: d.tag ?? id,
    cct: d.circuitRef ?? '',
    watts: watts !== undefined && watts > 0 ? String(watts) : '',
    mountH: d.mountingHeightM !== undefined ? d.mountingHeightM.toFixed(2) : '',
    system: ELV_DEVICES[d.type].system.toUpperCase()
  };
}
