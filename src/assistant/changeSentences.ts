import { normalizeBoardTag, normalizeSpaces, parseLevel } from './terms';
import type { SetupCommand } from './reader';

/** The fixed sentences that change what is already in the project: delete a board or circuit, move a board under
 * another, rename a building or a level. Each names exactly one target, so a looser or mixed request ("delete all the
 * DBs", "delete DB-1 and DB-2") is not read here and the guard still refuses it. The guard lets these through to the
 * reader, which makes the command; the app then asks twice (policy.ts) and keeps the step in the app's history for Undo. */

const TAG = '((?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\\s-]?[a-z]*\\d+[a-z0-9-]*)';
const CIRCUIT = '([a-z0-9]+(?:-[a-z0-9]+)*-[a-z]*\\d+[a-z0-9]*)';
const BUILDING = '((?:building|tower|block|villa|wing|podium)\\s+[^,:]+?)';
const POLITE = '(?:please\\s+|pls\\s+|can\\s+you\\s+)?';
const MAX_NAME = 60;

function tagOf(raw: string): string | null {
  return normalizeBoardTag(raw.replace(/^(\D+?)\s+(?=\d)/, '$1-'));
}

const clean = (s: string) => normalizeSpaces(s).replace(/[.,;:!?]+$/g, '').trim();

/** A building typed in lower case ("wing east") is matched to the project's names without regard to case; show it
 * the way buildings are usually written. Mixed case is left as typed. */
const buildingRef = (s: string) =>
  s === s.toLowerCase() ? s.replace(/\b([a-z])/g, (c) => c.toUpperCase()) : s;

export function parseChangeSentence(rawLine: string): SetupCommand | null {
  const line = clean(rawLine);

  const del = new RegExp(`^${POLITE}(?:delete|remove)\\s+(?:the\\s+)?(?:(?:board|panel)\\s+)?${TAG}$`, 'i').exec(line);
  if (del) {
    const panel = tagOf(del[1]);
    return panel ? { kind: 'deleteBoard', panel } : null;
  }

  const delC = new RegExp(`^${POLITE}(?:delete|remove)\\s+(?:the\\s+)?circuit\\s+${CIRCUIT}$`, 'i').exec(line);
  if (delC) return { kind: 'deleteCircuit', circuit: delC[1].toUpperCase() };

  const mv = new RegExp(`^${POLITE}(?:move|reparent|re-parent)\\s+${TAG}\\s+(?:under|below|to|onto)\\s+${TAG}$`, 'i').exec(line);
  if (mv) {
    const panel = tagOf(mv[1]);
    const to = tagOf(mv[2]);
    return panel && to ? { kind: 'moveBoard', panel, to } : null;
  }

  const lvl = new RegExp(`^${POLITE}rename\\s+(?:level|floor)\\s+(.+?)\\s+(?:in|of|on)\\s+${BUILDING}\\s+to\\s+(.+)$`, 'i').exec(line);
  if (lvl) {
    const level = parseLevel(lvl[1]);
    const to = clean(lvl[3]);
    return level && to && to.length <= MAX_NAME ? { kind: 'renameLevel', building: buildingRef(clean(lvl[2])), level, to } : null;
  }

  const bld = new RegExp(`^${POLITE}rename\\s+${BUILDING}\\s+to\\s+(.+)$`, 'i').exec(line);
  if (bld) {
    const to = clean(bld[2]);
    return to && to.length <= MAX_NAME ? { kind: 'renameBuilding', from: buildingRef(clean(bld[1])), to } : null;
  }
  return null;
}
