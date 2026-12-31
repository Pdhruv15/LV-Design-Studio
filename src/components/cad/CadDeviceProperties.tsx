import { useState, type ReactNode } from 'react';
import {
  boardSummaryInfo, deviceKindChoices, deviceLayerOf, elvDeviceInfo, lvCircuitInfo, lvPointWatts, normalizeDeg, sharedVal,
  updateAccessories, updateBoards, updateElvDevices, updateLvPoints
} from '../../model/cadDeviceProps';
import { circuitLabel, EMERGENCY_ITEMS, LV_PALETTE, lvItemOf, SWITCH_TYPES, type CadAccessory, type EmergencyKind, type LvPoint, type PlacedItem } from '../../model/cadDevices';
import { circuitAfter, countBy, replaceDevices, replacements, toCircuit, type DeviceEdit } from '../../model/deviceEdit';
import type { LevelRef } from '../../model/levels';
import { PLAN_SYMBOLS } from '../../model/planSymbols';
import type { ElvDevice } from '../elv/elvCadProps';
import { BOARD_KINDS, INCOMER_DEVICES, type Board, type BoardKind, type Feeder, type IncomerDevice, type Project } from '../../types';

/** Design CAD → Properties palette rows for placed electrical & ELV devices, accessories and distribution boards.
 * Supports single and multi-select with "varies", arbitrary rotation angles, recorded mounting height, editable
 * LV fixture/socket wattage synced into Feeder.loadItems via updateCircuit, read-only circuit voltage/phase/breaker
 * with an "Edit circuit" button, read-only ELV power from the ELV catalogue, and a compact align/space action bar. */

const VARIES = '__varies';
const ACC_TYPES = LV_PALETTE.filter((x) => 'acc' in x.kind).map((x) => ({ id: x.id, label: x.label }));

export interface DevicePropertiesProps {
  project: Project;
  items: PlacedItem[];
  circuits: Feeder[];
  level?: LevelRef;
  levelName?: string;
  onChange: (next: Project, message: string) => void;
  onEdit: (e: DeviceEdit, arg?: string) => void;
  onEditCircuit?: (boardId: string, feederId?: string) => void;
  onElvSchedule?: () => void;
  onNote?: (note: string) => void;
}

const parseNum = (s: string): number | undefined => {
  const clean = s.trim().replace(/\s*(m|mm|°|deg|w|v|a)$/i, '').replace(',', '.');
  if (!clean) return undefined;
  const n = Number(clean);
  return Number.isFinite(n) ? n : undefined;
};

export function CadDeviceProperties({ project, items, circuits, level, levelName, onChange, onEdit, onEditCircuit, onElvSchedule, onNote }: DevicePropertiesProps) {
  const [kind, setKind] = useState('');
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const [edit, setEdit] = useState<{ key: string; draft: string } | null>(null);
  const [warn, setWarn] = useState('');

  const choices = deviceKindChoices(items);
  const shownKind = kind && items.some((it) => it.label === kind) ? kind : '';
  const sel = shownKind ? items.filter((it) => it.label === shownKind) : items;
  if (!sel.length) return null;

  const families = new Set(sel.map((it) => it.what));
  const fam = families.size === 1 ? [...families][0] : 'mixed';
  const one = sel.length === 1 ? sel[0] : undefined;

  const lvPts = sel.filter((it) => it.what === 'lv').map((it) => (project.lvPoints ?? []).find((d) => d.id === it.id)).filter((d): d is LvPoint => !!d);
  const accs = sel.filter((it) => it.what === 'acc').map((it) => (project.cadAccessories ?? []).find((d) => d.id === it.id)).filter((d): d is CadAccessory => !!d);
  const boards = sel.filter((it) => it.what === 'board').map((it) => project.boards.find((b) => b.id === it.id)).filter((b): b is Board => !!b);
  const elvs = sel.filter((it) => it.what === 'elv').map((it) => (project.elvDevices ?? []).find((e) => e.id === it.id)).filter((e): e is ElvDevice => !!e);

  const say = (msg: string) => onNote?.(msg);
  const varies = <i className="cad-pp-vr">varies</i>;
  const row = (label: string, value: ReactNode, title?: string) => (
    <div className="cad-pp-row" key={label}><span className="k" title={title}>{label}</span><span className="v">{value}</span></div>
  );
  const section = (id: string, title: string, body: ReactNode) => (
    <div key={id}>
      <button type="button" className="cad-pp-sec" aria-expanded={!fold[id]} onClick={() => setFold({ ...fold, [id]: !fold[id] })}>{fold[id] ? '▸' : '▾'} {title}</button>
      {!fold[id] && <div className="cad-pp-kv">{body}</div>}
    </div>
  );

  const inlineRow = (key: string, label: string, display: ReactNode, initial: string, onCommit: (draft: string) => boolean, opts: { num?: boolean; title?: string } = {}) => {
    if (edit?.key === key) {
      const done = () => {
        if (edit.draft === initial) setEdit(null); // nothing typed: no undo step
        else if (onCommit(edit.draft)) setEdit(null);
      };
      return row(label, (
        <input autoFocus aria-label={label} className={opts.num ? 'r' : undefined} value={edit.draft}
          onChange={(e) => setEdit({ key, draft: e.target.value })}
          onBlur={done}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); done(); }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null); say(''); }
          }} />
      ), opts.title);
    }
    return row(label, (
      <button type="button" className={`cad-pp-val${opts.num ? ' r' : ''}`} aria-label={label} onClick={() => { say(''); setEdit({ key, draft: initial }); }}>
        {display}
      </button>
    ), opts.title);
  };

  // Shared values across all selected devices
  const layerSh = sharedVal(sel.map(deviceLayerOf));
  const xSh = sharedVal(sel.map((it) => it.x));
  const ySh = sharedVal(sel.map((it) => it.y));
  const roomSh = sharedVal(sel.map((it) => it.room ?? '—'));

  const canRotate = sel.every((it) => it.what !== 'board');
  const rotVals = sel.map((it) => {
    if (it.what === 'lv') return normalizeDeg((project.lvPoints ?? []).find((d) => d.id === it.id)?.rot);
    if (it.what === 'acc') return normalizeDeg((project.cadAccessories ?? []).find((d) => d.id === it.id)?.rot);
    if (it.what === 'elv') return normalizeDeg((project.elvDevices ?? []).find((d) => d.id === it.id)?.rotationDeg);
    return 0;
  });
  const rotSh = sharedVal(rotVals);

  const tagVals = sel.map((it) => {
    if (it.what === 'lv') return (project.lvPoints ?? []).find((d) => d.id === it.id)?.tag ?? '';
    if (it.what === 'acc') return (project.cadAccessories ?? []).find((d) => d.id === it.id)?.tag ?? '';
    if (it.what === 'elv') return (project.elvDevices ?? []).find((d) => d.id === it.id)?.tag ?? '';
    return '';
  });
  const tagSh = sharedVal(tagVals);

  const mhVals = sel.map((it) => {
    if (it.what === 'lv') return (project.lvPoints ?? []).find((d) => d.id === it.id)?.mountingHeightM;
    if (it.what === 'acc') return (project.cadAccessories ?? []).find((d) => d.id === it.id)?.mountingHeightM;
    if (it.what === 'board') return project.boards.find((b) => b.id === it.id)?.mountingHeightM;
    return (project.elvDevices ?? []).find((d) => d.id === it.id)?.mountingHeightM;
  });
  const mhSh = sharedVal(mhVals);

  // Batch helpers for mixed device kinds
  const applyCoord = (axis: 'x' | 'y', raw: string): boolean => {
    const n = parseNum(raw);
    if (n === undefined) { say(`Position ${axis.toUpperCase()}: type a number in metres.`); return false; }
    let next = project;
    if (lvPts.length) next = updateLvPoints(next, lvPts.map((d) => d.id), { [axis]: n });
    if (accs.length) next = updateAccessories(next, accs.map((d) => d.id), { [axis]: n });
    if (boards.length) next = updateBoards(next, boards.map((b) => b.id), level, { [axis]: n });
    if (elvs.length) next = updateElvDevices(next, elvs.map((e) => e.id), { [axis]: n });
    onChange(next, `${sel.length === 1 ? sel[0].label : `${sel.length} devices`}: position ${axis.toUpperCase()} ${n.toFixed(2)} m`);
    return true;
  };

  const applyRot = (raw: string): boolean => {
    const n = parseNum(raw);
    if (n === undefined) { say('Rotation: type an angle in degrees.'); return false; }
    const deg = normalizeDeg(n);
    let next = project;
    if (lvPts.length) next = updateLvPoints(next, lvPts.map((d) => d.id), { rot: deg });
    if (accs.length) next = updateAccessories(next, accs.map((d) => d.id), { rot: deg });
    if (elvs.length) next = updateElvDevices(next, elvs.map((e) => e.id), { rotationDeg: deg });
    onChange(next, `${sel.length === 1 ? sel[0].label : `${sel.length} devices`}: rotation ${deg.toFixed(1)}°`);
    return true;
  };

  const applyTag = (raw: string): boolean => {
    let next = project;
    if (lvPts.length) next = updateLvPoints(next, lvPts.map((d) => d.id), { tag: raw });
    if (accs.length) next = updateAccessories(next, accs.map((d) => d.id), { tag: raw });
    if (elvs.length) next = updateElvDevices(next, elvs.map((e) => e.id), { tag: raw });
    onChange(next, `${sel.length === 1 ? sel[0].label : `${sel.length} devices`}: tag ${raw.trim() || 'cleared'}`);
    return true;
  };

  const applyMountingHeight = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) {
      let next = project;
      if (lvPts.length) next = updateLvPoints(next, lvPts.map((d) => d.id), { mountingHeightM: null });
      if (accs.length) next = updateAccessories(next, accs.map((d) => d.id), { mountingHeightM: null });
      if (boards.length) next = updateBoards(next, boards.map((b) => b.id), level, { mountingHeightM: null });
      if (elvs.length) next = updateElvDevices(next, elvs.map((e) => e.id), { mountingHeightM: null });
      onChange(next, `${sel.length === 1 ? sel[0].label : `${sel.length} devices`}: mounting height cleared`);
      return true;
    }
    const n = parseNum(trimmed);
    if (n === undefined || n < 0) { say('Mounting height: type a height in metres (0 or more).'); return false; }
    let next = project;
    if (lvPts.length) next = updateLvPoints(next, lvPts.map((d) => d.id), { mountingHeightM: n });
    if (accs.length) next = updateAccessories(next, accs.map((d) => d.id), { mountingHeightM: n });
    if (boards.length) next = updateBoards(next, boards.map((b) => b.id), level, { mountingHeightM: n });
    if (elvs.length) next = updateElvDevices(next, elvs.map((e) => e.id), { mountingHeightM: n });
    onChange(next, `${sel.length === 1 ? sel[0].label : `${sel.length} devices`}: mounting height ${n.toFixed(2)} m`);
    return true;
  };

  // Device type choices (for LV, ELV or Acc)
  const swapOpts = fam === 'acc' ? ACC_TYPES : replacements(project, sel);
  const currentTypeId = (() => {
    if (fam === 'lv') {
      const ids = lvPts.map((d) => lvItemOf(d.type, d.variant)?.id ?? d.type);
      return sharedVal(ids);
    }
    if (fam === 'elv') return sharedVal(elvs.map((d) => d.type));
    if (fam === 'acc') return sharedVal(accs.map((d) => d.type));
    return 'varies' as const;
  })();
  const anyEmergency = lvPts.some((d) => !!d.emergency);

  const onTypeChange = (typeId: string) => {
    if (typeId === VARIES) return;
    if (fam === 'acc') {
      const next = updateAccessories(project, accs.map((d) => d.id), { type: typeId });
      onChange(next, `${accs.length === 1 ? PLAN_SYMBOLS[typeId]?.label ?? typeId : `${accs.length} accessories`}: type changed`);
      return;
    }
    const r = replaceDevices(project, sel, typeId);
    if (r.changed) onChange(r.project, `${r.changed} device${r.changed === 1 ? '' : 's'} replaced`);
  };

  // LV Electrical section data
  const lvCirSh = lvPts.length ? sharedVal(lvPts.map((d) => d.feederId)) : 'varies';
  const lvInfos = lvPts.map((d) => lvCircuitInfo(project, d.feederId));
  const lvVoltSh = lvInfos.length ? sharedVal(lvInfos.map((x) => x?.voltageText ?? '—')) : 'varies';
  const lvPhaseSh = lvInfos.length ? sharedVal(lvInfos.map((x) => x?.phaseText ?? '—')) : 'varies';
  const lvBreakerSh = lvInfos.length ? sharedVal(lvInfos.map((x) => x?.breakerText ?? '—')) : 'varies';
  const lvCableSh = lvInfos.length ? sharedVal(lvInfos.map((x) => x?.cableText ?? '—')) : 'varies';
  const lvWattsList = lvPts.map((d) => lvPointWatts(project, d));
  const lvWattsSh = lvWattsList.length ? sharedVal(lvWattsList.map((x) => x.watts)) : 'varies';
  const lvSrcSh = lvWattsList.length ? sharedVal(lvWattsList.map((x) => x.source)) : 'varies';
  const lvLumSh = lvPts.length ? sharedVal(lvPts.map((d) => d.luminaire?.label ?? '')) : 'varies';
  const lvScaleSh = lvPts.length ? sharedVal(lvPts.map((d) => d.scale ?? 1)) : 'varies';
  const lvEmSh = lvPts.length ? sharedVal(lvPts.map((d) => d.emergency ?? '')) : 'varies';
  const allLtg = lvPts.length > 0 && lvPts.every((d) => d.type === 'ltg');
  const singleLvInfo = lvCirSh !== 'varies' ? lvCircuitInfo(project, lvCirSh.v) : undefined;

  const onLvCircuitChange = (feederId: string) => {
    if (feederId === VARIES) return;
    const after = circuitAfter(project, sel.filter((it) => it.what === 'lv'), feederId);
    const f = circuits.find((x) => x.id === feederId);
    setWarn(after.over && f ? `${circuitLabel(project, f).split(' · ')[0]} now has ${after.over.n} of this type (over ${after.over.max} allowed)` : '');
    const r = toCircuit(project, sel.filter((it) => it.what === 'lv'), feederId);
    if (r.changed) onChange(r.project, `${r.changed} device${r.changed === 1 ? '' : 's'} moved to ${f ? circuitLabel(project, f).split(' · ')[0] : feederId}`);
  };

  const applyLvWatts = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (lvPts.some((d) => !!d.luminaire)) { say('Wattage: type watts in W (0 or more).'); return false; }
      const next = updateLvPoints(project, lvPts.map((d) => d.id), { watts: null });
      const info = lvCirSh !== 'varies' ? lvCircuitInfo(next, lvCirSh.v) : undefined;
      onChange(next, `Wattage reset to DB default${info ? ` (${info.ref}: ${info.loadKw.toFixed(2)} kW, ${info.breakerText})` : ''}`);
      return true;
    }
    const n = parseNum(trimmed);
    if (n === undefined || n < 0) { say('Wattage: type a number in W (0 or more).'); return false; }
    const next = updateLvPoints(project, lvPts.map((d) => d.id), { watts: n });
    const info = lvCirSh !== 'varies' ? lvCircuitInfo(next, lvCirSh.v) : undefined;
    const note = info ? `${info.ref}: ${info.loadKw.toFixed(2)} kW · ${info.breakerText}` : '';
    if (note) say(note);
    onChange(next, `${lvPts.length === 1 ? sel[0].label : `${lvPts.length} devices`}: wattage ${n} W${note ? ` (${note})` : ''}`);
    return true;
  };

  // Board section data
  const boardNameSh = boards.length ? sharedVal(boards.map((b) => b.name)) : 'varies';
  const boardKindSh = boards.length ? sharedVal(boards.map((b) => b.kind ?? 'DB')) : 'varies';
  const boardRatingSh = boards.length ? sharedVal(boards.map((b) => b.ratedCurrentA)) : 'varies';
  const boardVoltSh = boards.length ? sharedVal(boards.map((b) => b.voltageV)) : 'varies';
  const boardIncomerSh = boards.length ? sharedVal(boards.map((b) => b.incomerDevice ?? 'ISOL')) : 'varies';
  const boardIpSh = boards.length ? sharedVal(boards.map((b) => b.ipRating ?? '')) : 'varies';
  const oneBoard = boards.length === 1 && fam === 'board' ? boards[0] : undefined;
  const oneBoardInfo = oneBoard ? boardSummaryInfo(project, oneBoard) : undefined;

  // Accessory section data
  const accHasCircuit = accs.length > 0 && accs.every((d) => SWITCH_TYPES.includes(d.type) || d.type === 'cb-box');
  const accCirSh = accs.length ? sharedVal(accs.map((d) => d.feederId ?? '')) : 'varies';

  // ELV section data
  const elvInfos = elvs.map((d) => elvDeviceInfo(project, d));
  const elvSysSh = elvInfos.length ? sharedVal(elvInfos.map((x) => x.systemLabel)) : 'varies';
  const elvPowerSh = elvInfos.length ? sharedVal(elvInfos.map((x) => x.powerText)) : 'varies';
  const elvSupplySh = elvInfos.length ? sharedVal(elvInfos.map((x) => x.supplyText)) : 'varies';
  const elvCovSh = elvInfos.length ? sharedVal(elvInfos.map((x) => x.coverageText ?? '')) : 'varies';
  const elvRefSh = elvs.length ? sharedVal(elvs.map((d) => d.circuitRef ?? '')) : 'varies';

  return (
    <div className="cad-pp-dev">
      {choices.length > 1 && (
        <select className="cad-pp-kind" aria-label="Devices shown" value={shownKind} onChange={(e) => { setKind(e.target.value); setEdit(null); setWarn(''); }}>
          {choices.map((c) => <option key={c.id} value={c.id}>{c.label} ({c.n})</option>)}
        </select>
      )}
      {one
        ? <div><b>{one.label}</b> <span className="m">{one.what === 'lv' ? 'LV point' : one.what === 'elv' ? 'ELV device' : one.what === 'acc' ? 'Accessory' : 'Board'}</span></div>
        : <>
          <div><b>{sel.length} devices selected</b>{levelName && <span className="m"> · {levelName}</span>}</div>
          <dl className="cad-props" aria-label="Devices selected">
            <dt>Devices</dt><dd>{countBy(sel, (it) => it.label)}</dd>
            {lvPts.length > 0 && <><dt>Circuits</dt><dd>{countBy(sel.filter((it) => it.what === 'lv'), (it) => it.detail.split(' · ')[0])}</dd></>}
          </dl>
        </>}
      {warn && <div className="cad-pp-note m" role="alert">⚠ {warn}</div>}

      {section('dev-general', 'General', <>
        {row('Layer', <span className="ro">{layerSh === 'varies' ? varies : layerSh.v}</span>)}
        {fam === 'board' && <>
          {row('Board ID', <span className="ro">{oneBoard ? oneBoard.id : varies}</span>)}
          {inlineRow('b-name', 'Name', boardNameSh === 'varies' ? varies : boardNameSh.v, boardNameSh === 'varies' ? '' : boardNameSh.v, (raw) => {
            if (!raw.trim()) { say('Name: type a board name.'); return false; }
            onChange(updateBoards(project, boards.map((b) => b.id), level, { name: raw }), `Board ${oneBoard ? oneBoard.id : `${boards.length} boards`}: name "${raw.trim()}"`);
            return true;
          })}
          {row('Kind', (
            <select aria-label="Board kind" value={boardKindSh === 'varies' ? VARIES : boardKindSh.v} onChange={(e) => {
              if (e.target.value === VARIES) return;
              onChange(updateBoards(project, boards.map((b) => b.id), level, { kind: e.target.value as BoardKind }), `Board kind: ${e.target.value}`);
            }}>
              {boardKindSh === 'varies' && <option value={VARIES} disabled>varies</option>}
              {BOARD_KINDS.map((k) => <option key={k.value} value={k.value}>{k.value} · {k.label}</option>)}
            </select>
          ))}
        </>}
        {fam === 'elv' && row('System', <span className="ro">{elvSysSh === 'varies' ? varies : elvSysSh.v}</span>)}
        {fam !== 'board' && (swapOpts.length > 0 && !anyEmergency ? row('Device type', (
          <select aria-label="Device type" value={currentTypeId === 'varies' ? VARIES : currentTypeId.v} onChange={(e) => onTypeChange(e.target.value)}>
            {currentTypeId === 'varies' && <option value={VARIES} disabled>varies</option>}
            {swapOpts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        )) : row('Device type', <span className="ro">{sharedVal(sel.map((it) => it.label)) === 'varies' ? varies : sel[0].label}</span>))}
        {fam !== 'board' && inlineRow('tag', 'Tag', tagSh === 'varies' ? varies : (tagSh.v || '—'), tagSh === 'varies' ? '' : tagSh.v, applyTag)}
      </>)}

      {section('dev-geom', 'Geometry', <>
        {inlineRow('x', 'Position X', xSh === 'varies' ? varies : `${xSh.v.toFixed(2)} m`, xSh === 'varies' ? '' : xSh.v.toFixed(2), (d) => applyCoord('x', d), { num: true })}
        {inlineRow('y', 'Position Y', ySh === 'varies' ? varies : `${ySh.v.toFixed(2)} m`, ySh === 'varies' ? '' : ySh.v.toFixed(2), (d) => applyCoord('y', d), { num: true })}
        {canRotate && inlineRow('rot', fam === 'elv' ? 'Facing angle' : 'Rotation', rotSh === 'varies' ? varies : `${rotSh.v.toFixed(1)}°`, rotSh === 'varies' ? '' : rotSh.v.toFixed(1), applyRot, { num: true, title: 'Any angle in degrees anticlockwise' })}
        {fam === 'lv' && inlineRow('scale', 'Symbol scale', lvScaleSh === 'varies' ? varies : lvScaleSh.v.toFixed(2), lvScaleSh === 'varies' ? '' : lvScaleSh.v.toFixed(2), (raw) => {
          const n = parseNum(raw);
          if (n === undefined || n <= 0) { say('Symbol scale: type a positive number.'); return false; }
          onChange(updateLvPoints(project, lvPts.map((d) => d.id), { scale: n }), `${lvPts.length === 1 ? sel[0].label : `${lvPts.length} devices`}: scale ${n.toFixed(2)}`);
          return true;
        }, { num: true })}
        {inlineRow('mh', 'Mounting height', mhSh === 'varies' ? varies : mhSh.v !== undefined ? `${mhSh.v.toFixed(2)} m` : '—', mhSh === 'varies' || mhSh.v === undefined ? '' : mhSh.v.toFixed(2), applyMountingHeight, { num: true, title: 'Recorded only; does not change cable or wiring lengths.' })}
      </>)}

      {fam === 'lv' && section('dev-elec', 'Electrical', <>
        {row('Circuit', (
          <select aria-label="Circuit" value={lvCirSh === 'varies' ? VARIES : lvCirSh.v} onChange={(e) => onLvCircuitChange(e.target.value)}>
            {lvCirSh === 'varies' && <option value={VARIES} disabled>varies</option>}
            {circuits.map((c) => <option key={c.id} value={c.id}>{circuitLabel(project, c)}</option>)}
          </select>
        ), 'Moves the point(s) to another circuit and recounts both circuits.')}
        {lvLumSh !== 'varies' && lvLumSh.v && row('Luminaire', <span className="ro">{lvLumSh.v}</span>)}
        {inlineRow(
          'watts',
          'Wattage',
          lvWattsSh === 'varies' ? varies : <>{lvWattsSh.v} W{lvSrcSh !== 'varies' && lvSrcSh.v === 'board' && <span className="cad-pp-by"> (DB)</span>}</>,
          lvWattsSh === 'varies' ? '' : String(lvWattsSh.v),
          applyLvWatts,
          { num: true, title: 'Syncs circuit load (Feeder.loadItems) so kW, breaker, cable and voltage drop recalculate.' }
        )}
        {row('Voltage', <span className="ro">{lvVoltSh === 'varies' ? varies : lvVoltSh.v}</span>, 'Read-only from the circuit\'s board.')}
        {row('Phase', <span className="ro">{lvPhaseSh === 'varies' ? varies : lvPhaseSh.v}</span>, 'Read-only from the circuit.')}
        {row('Breaker', <span className="ro">{lvBreakerSh === 'varies' ? varies : lvBreakerSh.v}</span>, 'Read-only from the circuit.')}
        {row('Cable', <span className="ro">{lvCableSh === 'varies' ? varies : lvCableSh.v}</span>, 'Read-only from the circuit.')}
        {allLtg && row('Emergency', (
          <select aria-label="Emergency" value={lvEmSh === 'varies' ? VARIES : lvEmSh.v} onChange={(e) => {
            if (e.target.value === VARIES) return;
            const val = e.target.value ? (e.target.value as EmergencyKind) : null;
            onChange(updateLvPoints(project, lvPts.map((d) => d.id), { emergency: val }), val ? `Marked ${EMERGENCY_ITEMS[val].label}` : 'Emergency flag cleared');
          }}>
            {lvEmSh === 'varies' && <option value={VARIES} disabled>varies</option>}
            <option value="">No</option>
            {(Object.keys(EMERGENCY_ITEMS) as EmergencyKind[]).map((k) => <option key={k} value={k}>{EMERGENCY_ITEMS[k].label}</option>)}
          </select>
        ))}
      </>)}

      {fam === 'acc' && accHasCircuit && section('dev-acc-elec', 'Electrical', <>
        {row('Circuit', (
          <select aria-label="Controlled circuit" value={accCirSh === 'varies' ? VARIES : accCirSh.v} onChange={(e) => {
            if (e.target.value === VARIES) return;
            const fid = e.target.value || null;
            onChange(updateAccessories(project, accs.map((d) => d.id), { feederId: fid }), fid ? 'Controlled circuit set' : 'Controlled circuit cleared');
          }}>
            {accCirSh === 'varies' && <option value={VARIES} disabled>varies</option>}
            <option value="">— none —</option>
            {circuits.map((c) => <option key={c.id} value={c.id}>{circuitLabel(project, c)}</option>)}
          </select>
        ))}
      </>)}

      {fam === 'board' && section('dev-board-elec', 'Electrical', <>
        {inlineRow('b-rating', 'Rated current', boardRatingSh === 'varies' ? varies : boardRatingSh.v !== undefined ? `${boardRatingSh.v} A` : '—', boardRatingSh === 'varies' || boardRatingSh.v === undefined ? '' : String(boardRatingSh.v), (raw) => {
          const trimmed = raw.trim();
          if (!trimmed) { onChange(updateBoards(project, boards.map((b) => b.id), level, { ratedCurrentA: null }), 'Board rating cleared'); return true; }
          const n = parseNum(trimmed);
          if (n === undefined || n <= 0) { say('Rated current: type a positive current in A.'); return false; }
          onChange(updateBoards(project, boards.map((b) => b.id), level, { ratedCurrentA: n }), `Board rating ${n} A`);
          return true;
        }, { num: true })}
        {inlineRow('b-volt', 'System voltage', boardVoltSh === 'varies' ? varies : boardVoltSh.v !== undefined ? `${boardVoltSh.v} V` : <span className="cad-pp-by">{oneBoardInfo ? `${oneBoardInfo.voltageV} V (project)` : `${project.voltageV} V`}</span>, boardVoltSh === 'varies' || boardVoltSh.v === undefined ? '' : String(boardVoltSh.v), (raw) => {
          const trimmed = raw.trim();
          if (!trimmed) { onChange(updateBoards(project, boards.map((b) => b.id), level, { voltageV: null }), 'Board voltage reset to upstream / project'); return true; }
          const n = parseNum(trimmed);
          if (n === undefined || n <= 0) { say('System voltage: type a positive voltage in V.'); return false; }
          onChange(updateBoards(project, boards.map((b) => b.id), level, { voltageV: n }), `Board voltage ${n} V`);
          return true;
        }, { num: true })}
        {row('Incomer', (
          <select aria-label="Incomer" value={boardIncomerSh === 'varies' ? VARIES : boardIncomerSh.v} onChange={(e) => {
            if (e.target.value === VARIES) return;
            onChange(updateBoards(project, boards.map((b) => b.id), level, { incomerDevice: e.target.value as IncomerDevice }), `Board incomer: ${e.target.value}`);
          }}>
            {boardIncomerSh === 'varies' && <option value={VARIES} disabled>varies</option>}
            {INCOMER_DEVICES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        ))}
        {inlineRow('b-ip', 'IP rating', boardIpSh === 'varies' ? varies : (boardIpSh.v || '—'), boardIpSh === 'varies' ? '' : boardIpSh.v, (raw) => {
          onChange(updateBoards(project, boards.map((b) => b.id), level, { ipRating: raw }), `Board IP rating ${raw.trim() || 'cleared'}`);
          return true;
        })}
      </>)}

      {oneBoardInfo && section('dev-board-load', 'Load summary', <>
        {row('Upstream', <span className="ro">{oneBoardInfo.upstream}</span>)}
        {row('Circuits', <span className="ro">{oneBoardInfo.circuitsCount}</span>)}
        {row('Connected / MD', <span className="ro">{oneBoardInfo.connectedKw.toFixed(1)} / {oneBoardInfo.demandKw.toFixed(1)} kW</span>)}
        {row('Phase R / Y / B', <span className="ro">{oneBoardInfo.phaseR.toFixed(1)} / {oneBoardInfo.phaseY.toFixed(1)} / {oneBoardInfo.phaseB.toFixed(1)} kW</span>)}
      </>)}

      {fam === 'elv' && section('dev-elv', 'ELV data', <>
        {inlineRow('elv-ref', 'Loop / Port ref', elvRefSh === 'varies' ? varies : (elvRefSh.v || '—'), elvRefSh === 'varies' ? '' : elvRefSh.v, (raw) => {
          onChange(updateElvDevices(project, elvs.map((e) => e.id), { circuitRef: raw }), `ELV ref ${raw.trim() || 'cleared'}`);
          return true;
        })}
        {row('Power / Load', <span className="ro">{elvPowerSh === 'varies' ? varies : elvPowerSh.v}</span>, 'Read-only from the project ELV catalogue.')}
        {row('Supply', <span className="ro">{elvSupplySh === 'varies' ? varies : elvSupplySh.v}</span>, 'Read-only from the project ELV catalogue.')}
        {elvCovSh !== 'varies' && elvCovSh.v && row('Coverage', <span className="ro">{elvCovSh.v}</span>)}
      </>)}

      {section('dev-misc', 'Misc', <>
        {row('Room', <span className="ro">{roomSh === 'varies' ? varies : roomSh.v}</span>)}
        {one && row('Device ID', <span className="ro">{one.id}</span>)}
      </>)}

      <div className="cad-devbtns" aria-label="Device actions">
        {fam === 'lv' && singleLvInfo && onEditCircuit && (
          <button type="button" className="chip primary" aria-label="Edit circuit" onClick={() => onEditCircuit(singleLvInfo.boardId, singleLvInfo.feederId)}>
            Edit circuit {singleLvInfo.ref}
          </button>
        )}
        {oneBoard && onEditCircuit && (
          <button type="button" className="chip primary" onClick={() => onEditCircuit(oneBoard.id)}>
            Load schedule
          </button>
        )}
        {fam === 'elv' && onElvSchedule && (
          <button type="button" className="chip primary" onClick={onElvSchedule}>
            ELV schedule
          </button>
        )}
        {sel.length >= 2 && <>
          <button type="button" className="chip" onClick={() => onEdit('row')}>Align row</button>
          <button type="button" className="chip" onClick={() => onEdit('column')}>Align col</button>
          <button type="button" className="chip" disabled={sel.length < 3} onClick={() => onEdit('space')}>Space equally</button>
        </>}
        <button type="button" className="chip" onClick={() => onEdit('move')}>Move</button>
        {fam !== 'board' && <button type="button" className="chip" onClick={() => onEdit('copy')}>Copy</button>}
        <button type="button" className="chip" onClick={() => onEdit('delete')}>Delete</button>
      </div>
    </div>
  );
}
