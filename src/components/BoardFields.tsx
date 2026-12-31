import { BOARD_KINDS, INCOMER_DEVICES, PANEL_SECTIONS, RELAY_TYPES, SPD_TYPES, type Board, type IncomerDevice, type IncomerShows, type BuildingInfo, type EarthingPlan, type OtherBuilding } from '../types';
import { panelItems } from '../model/incomerItems';
import { othersKva } from '../model/existing';
import { findFloor, floorList, levelKey } from '../model/levels';
import { DEFAULT_TRANSFORMER_XR, GENERATOR_XD_SUBTRANSIENT_PCT, GENERATOR_XD_TRANSIENT_DEFAULT_PCT } from '../calc/electrical';
import { LV_VOLTAGES_V, MV_VOLTAGES_KV, TAP_STEPS_PCT, VECTOR_GROUPS, tapBoostPct } from '../calc/transformerVoltage';
import { txt } from '../util/format';
import { earthPitsByDefault } from '../diagram/supplyPoint';
import { txKvaPatch } from '../model/transformers';
import TxKvaPicker from './TxKvaPicker';

/** Groups of the 'general' fields, so the edit dialog can show them as tabs. */
export type BoardFieldGroup = 'board' | 'incomer' | 'sld' | 'location';
export const BOARD_FIELD_GROUPS: [BoardFieldGroup, string][] = [['board', 'General'], ['incomer', 'Incomer & protection'], ['sld', 'On the SLD'], ['location', 'Location & make']];

/** Editable board fields, shared by the properties panel (applied as you
 * type) and the double-click edit dialog (applied on Save).
 * 'general': equipment data (all groups, or only `groups`); 'source': transformer data (main boards). */
export default function BoardFields({ board, onChange, section, building, groups, earthing, sourceKv, shortCircuit, txSizes }: { board: Board; onChange: (b: Board) => void; section: 'general' | 'source'; building?: BuildingInfo; groups?: BoardFieldGroup[]; earthing?: EarthingPlan; sourceKv?: number; /** Short circuit study: only the fault data is shown (no ratings, devices, relays, enclosure). */ shortCircuit?: boolean; /** kVA choices for the 'source' section (the project's size list). */ txSizes?: number[] }) {
  const show = (g: BoardFieldGroup) => !groups || groups.includes(g);
  // A heading over each group when a tab shows more than one (the tab name already says it otherwise).
  const head = (g: BoardFieldGroup) => (!groups || groups.length > 1) && <h4 className="kv-head">{BOARD_FIELD_GROUPS.find(([k]) => k === g)?.[1]}</h4>;
  const floors = floorList(building);
  const defaultKv = sourceKv && sourceKv > 0 ? sourceKv : 11; // the primary voltage when none is typed
  const primaryKvs = [...MV_VOLTAGES_KV, ...LV_VOLTAGES_V.map((v) => v / 1000)];
  const isMain = !board.upstreamId;
  const earthDefault = earthPitsByDefault(board);
  function set<K extends keyof Board>(key: K, value: Board[K]) {
    onChange({ ...board, [key]: value });
  }
  const setProt = (patch: Partial<NonNullable<Board['protection']>>) => {
    const p = { ...board.protection, ...patch };
    set('protection', Object.values(p).some((v) => v !== undefined) ? p : undefined);
  };
  const numOrU = (v: string) => (v.trim() === '' || Number.isNaN(+v) ? undefined : +v);
  const setInc = (patch: Partial<NonNullable<Board['incomerBreaker']>>) => {
    // Typing the incomer's Icu or Icm accepts the suggested value: the "suggested" marker goes.
    const p = { ...board.incomerBreaker, ...patch, ...('icuKa' in patch || 'icmKa' in patch ? { suggested: undefined } : {}) };
    set('incomerBreaker', Object.values(p).some((v) => v !== undefined) ? p : undefined);
  };
  const inc = board.incomerBreaker;
  // Incomer details: each tick is kept only where it differs from the board's default.
  const items = panelItems(board), ownSet = board.protection?.irSetting;
  const setShows = (patch: Partial<IncomerShows>) => {
    const s = { ...board.incomerShows, ...patch };
    set('incomerShows', Object.values(s).some((v) => v !== undefined) ? s : undefined);
  };
  const itemTick = (key: keyof typeof items, label: string) => (
    <label className="row">
      <input type="checkbox" checked={items[key]} onChange={(e) => setShows({ [key]: e.target.checked === panelItems({ ...board, incomerShows: undefined })[key] ? undefined : e.target.checked })} />
      {label}
    </label>
  );
  const setEarth = (patch: Partial<NonNullable<Board['earthing']>>) => {
    const e = { ...board.earthing, ...patch };
    set('earthing', Object.values(e).some((v) => v !== undefined) ? e : undefined);
  };
  const text = (key: 'name' | 'ipRating' | 'location' | 'manufacturer' | 'model', placeholder = '') => (
    // Full text on hover: long names are cut off in a narrow side panel.
    <input value={board[key] ?? ''} title={board[key] || undefined} placeholder={placeholder} onChange={(e) => set(key, e.target.value || (key === 'name' ? '' : undefined))} />
  );
  const num = (key: 'ratedCurrentA' | 'sourceKva' | 'sourceImpedancePct' | 'sourceXr' | 'sourcePkKw', step = 1, placeholder = '') => (
    <input
      type="number"
      step={step}
      min="0"
      placeholder={placeholder}
      value={board[key] ?? ''}
      onChange={(e) => set(key, e.target.value === '' ? undefined : +e.target.value)}
    />
  );

  if (section === 'source') {
    return (
      <div className="form-kv">
        <label>Transformer (kVA){txSizes ? <TxKvaPicker value={board.sourceKva} sizes={txSizes} onChange={(kva) => onChange({ ...board, ...txKvaPatch(board, kva) })} /> : num('sourceKva', 50)}</label>
        <label>Impedance Z (%){num('sourceImpedancePct', 0.1)}</label>
        <label>X/R ratio{num('sourceXr', 0.5, String(DEFAULT_TRANSFORMER_XR))}</label>
        <label>Pk (kW){num('sourcePkKw', 0.1, 'from X/R')}</label>
        <label>Vector group
          <input value={board.vectorGroup ?? ''} placeholder="Dyn11" list={`vector-groups-${board.id}`} onChange={(e) => set('vectorGroup', e.target.value.trim() || undefined)} />
          <datalist id={`vector-groups-${board.id}`}>{VECTOR_GROUPS.map((g) => <option key={g} value={g} />)}</datalist>
        </label>
        <label>Primary voltage
          <select value={board.sourcePrimaryKv ?? ''} onChange={(e) => set('sourcePrimaryKv', e.target.value === '' ? undefined : +e.target.value)}>
            <option value="">{`${defaultKv} kV (source)`}</option>
            {[...MV_VOLTAGES_KV, ...LV_VOLTAGES_V.map((v) => v / 1000), ...(board.sourcePrimaryKv && !primaryKvs.includes(board.sourcePrimaryKv) ? [board.sourcePrimaryKv] : [])].map((kv) => <option key={kv} value={kv}>{kv >= 3 ? `${kv} kV` : `${Math.round(kv * 1000)} V`}</option>)}
          </select>
        </label>
        <label>Tap
          <select value={board.sourceTapPct ?? 0} onChange={(e) => set('sourceTapPct', +e.target.value === 0 ? undefined : +e.target.value)}>
            {TAP_STEPS_PCT.map((t) => <option key={t} value={t}>{t === 0 ? '0 % (principal)' : `${t > 0 ? '+' : '−'}${Math.abs(t)} % (secondary ${tapBoostPct({ sourceTapPct: t } as Board) > 0 ? '+' : '−'}${Math.abs(tapBoostPct({ sourceTapPct: t } as Board)).toFixed(2)} %)`}</option>)}
          </select>
        </label>
      </div>
    );
  }
  return (
    <div className="form-kv">
      {show('board') && (
        <>
          {head('board')}
          <label>Name{text('name')}</label>
          <label>
            Type
            <select value={board.kind ?? (isMain ? 'MDB' : 'DB')} title={BOARD_KINDS.find((k) => k.value === (board.kind ?? (isMain ? 'MDB' : 'DB')))?.label} onChange={(e) => set('kind', e.target.value as Board['kind'])}>
              {BOARD_KINDS.map((k) => (
                <option key={k.value} value={k.value}>{k.label}</option>
              ))}
            </select>
          </label>
          {!shortCircuit && <label>Rated current (A){num('ratedCurrentA', 1, 'e.g. 400')}</label>}
          {!shortCircuit && <fieldset className="relays">
            <legend>Existing installation</legend>
            <label className="row" title="Already installed (an extension / retrofit): drawn dashed and tagged EXISTING, left out of the BOQ, checked against its recorded demand plus the new load">
              <input type="checkbox" checked={!!board.existing} onChange={(e) => set('existing', e.target.checked ? {} : undefined)} />
              Existing board{!board.upstreamId && board.sourceKva ? ' and transformer' : ''}
            </label>
            {board.existing && (() => {
              const ex = board.existing;
              const setEx = (patch: Partial<NonNullable<Board['existing']>>) => set('existing', { ...ex, ...patch });
              const n = (v: string) => (v.trim() === '' || Number.isNaN(+v) ? undefined : +v);
              const others = ex.others ?? [];
              const setOthers = (list: OtherBuilding[]) => setEx({ others: list.length ? list : undefined });
              const setOther = (i: number, patch: Partial<OtherBuilding>) => setOthers(others.map((o, j) => (j === i ? { ...o, ...patch } : o)));
              const kept = othersKva(board);
              return (
                <div className="earth-kv" title="The recorded maximum demand covers all existing load on and below this board; new load is added on top">
                  <label>Recorded MD (kVA)<input inputMode="decimal" value={ex.recordedKva ?? ''} placeholder="from the supplier / logger" onChange={(e) => setEx({ recordedKva: n(e.target.value) })} /></label>
                  <label>or as current (A)<input inputMode="decimal" value={ex.recordedA ?? ''} placeholder="if read in A" onChange={(e) => setEx({ recordedA: n(e.target.value) })} /></label>
                  <label>Power factor<input inputMode="decimal" value={ex.powerFactor ?? ''} placeholder="0.9" onChange={(e) => setEx({ powerFactor: n(e.target.value) })} /></label>
                  <label>Margin (%)<input inputMode="decimal" value={ex.marginPct ?? ''} placeholder="0" onChange={(e) => setEx({ marginPct: n(e.target.value) })} /></label>
                  <label>Recorded on<input value={ex.recordedOn ?? ''} placeholder="e.g. 2026-08-12" onChange={(e) => setEx({ recordedOn: e.target.value || undefined })} /></label>
                  <label>Source<input value={ex.source ?? ''} placeholder="meter reading / logger 7 days" onChange={(e) => setEx({ source: e.target.value || undefined })} /></label>
                  <label>Spare ways at survey<input inputMode="numeric" value={ex.spareWays ?? ''} placeholder="count" onChange={(e) => setEx({ spareWays: n(e.target.value) })} /></label>
                  <fieldset className="relays" title="Buildings supplied from this board that are not drawn in the project: the higher of allocated and recorded load is kept for each">
                    <legend>Other buildings on this supply</legend>
                    {others.map((o, i) => (
                      <div key={i} className="earth-kv">
                        <label>Name<input value={o.name} placeholder="e.g. Block B" aria-label={`Other building ${i + 1} name`} onChange={(e) => setOther(i, { name: e.target.value })} /></label>
                        <label>Reference<input value={o.ref ?? ''} placeholder="Utility NOC / load letter" aria-label={`Other building ${i + 1} reference`} onChange={(e) => setOther(i, { ref: e.target.value || undefined })} /></label>
                        <label>Allocated (kVA)<input inputMode="decimal" value={o.allocatedKva ?? ''} aria-label={`Other building ${i + 1} allocated kVA`} onChange={(e) => setOther(i, { allocatedKva: n(e.target.value) })} /></label>
                        <label>Recorded (kVA)<input inputMode="decimal" value={o.recordedKva ?? ''} aria-label={`Other building ${i + 1} recorded kVA`} onChange={(e) => setOther(i, { recordedKva: n(e.target.value) })} /></label>
                        <button type="button" className="icon-btn" title="Remove building" aria-label={`Remove other building ${i + 1}`} onClick={() => setOthers(others.filter((_, j) => j !== i))}>×</button>
                      </div>
                    ))}
                    <button type="button" className="chip" onClick={() => setOthers([...others, { name: '' }])}>+ Add building</button>
                    {kept > 0 && <span className="m">Kept for them: {txt.power(kept)} kVA (the higher of allocated and recorded, each)</span>}
                  </fieldset>
                </div>
              );
            })()}
          </fieldset>}
          {!shortCircuit && board.kind === 'UPS' && (
            <label>UPS rating (kVA)
              <input inputMode="decimal" value={board.upsKva ?? ''} placeholder="e.g. 20"
                onChange={(e) => set('upsKva', e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value)} />
            </label>
          )}
          {!shortCircuit && <><label>
            Busbar material
            <select value={board.busbarMaterial ?? ''} onChange={(e) => set('busbarMaterial', (e.target.value || undefined) as Board['busbarMaterial'])}>
              <option value="">—</option>
              <option value="copper">Copper</option>
              <option value="aluminium">Aluminium</option>
            </select>
          </label>
          <label>Busbar Icw (kA, 1 s)
            <input inputMode="decimal" value={board.busbarIcwKa ?? ''} placeholder="from the panel builder"
              title="Rated short-time withstand current of the busbar for 1 s (IEC 61439-1). Printed on the busbar and checked against the fault level at this board."
              onChange={(e) => set('busbarIcwKa', e.target.value === '' || Number.isNaN(+e.target.value) || +e.target.value <= 0 ? undefined : +e.target.value)} />
          </label>
          <label>Diversity factor (DF)
            <input inputMode="decimal" value={board.mdDemandFactor ?? ''} placeholder="from its loads"
              title="This panel's own DF: MD = TCL × DF on the SLD summary box and the MD form. Blank = its loads' maximum demand ÷ connected load."
              onChange={(e) => set('mdDemandFactor', e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value)} />
          </label>
          <label>IP rating{text('ipRating', 'e.g. IP42')}</label></>}
        </>
      )}
      {show('incomer') && (
        <>
          {head('incomer')}
          <label>Standby generator (kVA)
            <input inputMode="decimal" value={board.standby?.kva ?? ''} placeholder="none"
              title="Leave blank for no generator. Everything on and below this board then counts as essential load."
              onChange={(e) => set('standby', e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : { ...board.standby, kva: +e.target.value })} />
          </label>
          {board.standby && !shortCircuit && (
            <label>Changeover
              <select value={board.standby.changeover ?? 'ATS'} onChange={(e) => set('standby', { ...board.standby!, changeover: e.target.value === 'ACB' ? 'ACB' : undefined })}
                title="Interlocked: mains and generator incomers into the busbar, each with its own breaker and instruments, electro-mechanically interlocked">
                <option value="ATS">ATS (4P, switched neutral)</option>
                <option value="ACB">Mains + generator breakers, electro-mechanically interlocked</option>
              </select>
            </label>
          )}
          {board.standby && !board.standby.sharedWith && (
            <label className="row" title="A set that is synchronised with the supply feeds a fault together with it. Leave unticked for a standby set behind a changeover: only one source is connected at a time.">
              <input type="checkbox" checked={!!board.standby.parallel} onChange={(e) => set('standby', { ...board.standby!, parallel: e.target.checked || undefined })} />
              Runs in parallel with the supply (adds to the fault level)
            </label>
          )}
          {board.standby && (
            <>
              <label>X″d (%)
                <input inputMode="decimal" value={board.standby.xdPct ?? ''} placeholder={String(GENERATOR_XD_SUBTRANSIENT_PCT)}
                  onChange={(e) => set('standby', { ...board.standby!, xdPct: e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value })} />
              </label>
              <label>Ra (%)
                <input inputMode="decimal" value={board.standby.raPct ?? ''} placeholder="from X/R"
                  onChange={(e) => set('standby', { ...board.standby!, raPct: e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value })} />
              </label>
              <label>X′d (%)
                <input inputMode="decimal" value={board.standby.xdTransientPct ?? ''} placeholder={String(GENERATOR_XD_TRANSIENT_DEFAULT_PCT)}
                  onChange={(e) => set('standby', { ...board.standby!, xdTransientPct: e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value })} />
              </label>
            </>
          )}
          {board.standby && !shortCircuit && board.standby.changeover !== 'ACB' && (
            <>
              <label>ATS rating (A)
                <input inputMode="decimal" value={board.standby.atsRatingA ?? ''} placeholder={board.ratedCurrentA ? `${board.ratedCurrentA} (board)` : 'board rating'}
                  onChange={(e) => set('standby', { ...board.standby!, atsRatingA: e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value })} />
              </label>
              <label>ATS transfer
                <select value={board.standby.transition ?? 'open'} onChange={(e) => set('standby', { ...board.standby!, transition: e.target.value === 'closed' ? 'closed' : undefined })}>
                  <option value="open">Open transition (break before make)</option>
                  <option value="closed">Closed transition (make before break)</option>
                </select>
              </label>
              <label>ATS category (IEC 60947-6-1)
                <select value={board.standby.category ?? 'AC-33B'} onChange={(e) => set('standby', { ...board.standby!, category: e.target.value === 'AC-31B' ? 'AC-31B' : undefined })}>
                  <option value="AC-33B">AC-33B — mixed loads with motors</option>
                  <option value="AC-31B">AC-31B — resistive loads only</option>
                </select>
              </label>
            </>
          )}
          {!shortCircuit && <><label>Incomer device (SLD)
            <select value={board.incomerDevice ?? ''} onChange={(e) => set('incomerDevice', e.target.value ? (e.target.value as IncomerDevice) : undefined)}
              title="Drawn on the incoming line above the board name. A non-automatic breaker is the UAE practice for an isolator: breaker body, no trip.">
              <option value="">Default (non-automatic breaker; none on boards fed from an LV source)</option>
              {INCOMER_DEVICES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </label>
          {(board.incomerDevice === 'ACB' || board.incomerDevice === 'MCCB') && <>
            <label>Incomer Icu (kA)<input inputMode="decimal" value={inc?.icuKa ?? ''} onChange={(e) => setInc({ icuKa: numOrU(e.target.value) })} /></label>
            <label>Incomer Icm (kA)<input inputMode="decimal" value={inc?.icmKa ?? ''} onChange={(e) => setInc({ icmKa: numOrU(e.target.value) })} /></label>
            <label>Incomer Isd (× Ir)<input inputMode="decimal" value={inc?.isdMultiple ?? ''} onChange={(e) => setInc({ isdMultiple: numOrU(e.target.value) })} /></label>
            <label>Incomer tsd (s)<input inputMode="decimal" value={inc?.tsdS ?? ''} onChange={(e) => setInc({ tsdS: numOrU(e.target.value) })} /></label>
            <label>Incomer Ii (× Ir)<input inputMode="decimal" disabled={inc?.iiMultiple === 'off'} value={inc?.iiMultiple === 'off' ? '' : inc?.iiMultiple ?? ''} onChange={(e) => setInc({ iiMultiple: numOrU(e.target.value) })} /></label>
            <label className="row"><input type="checkbox" checked={inc?.iiMultiple === 'off'} onChange={(e) => setInc({ iiMultiple: e.target.checked ? 'off' : undefined })} />Incomer Ii off</label>
          </>}
          <label>Incomer CT ratio
            <input value={board.protection?.ctRatio ?? ''} placeholder={board.supply?.ctRatio ?? 'e.g. 1600/5A'}
              onChange={(e) => setProt({ ctRatio: e.target.value || undefined })} />
          </label>
          <label>Incomer Ir setting (× In)
            <input inputMode="decimal" value={board.protection?.irSetting ?? ''} placeholder={board.supply?.irSetting ? String(board.supply.irSetting) : 'e.g. 0.9'}
              onChange={(e) => setProt({ irSetting: e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value })} />
          </label>
          <fieldset className="relays">
            <legend>Incomer relays (shown on the SLD)</legend>
            {RELAY_TYPES.map((r) => (
              <label key={r.value} className="row">
                <input type="checkbox" checked={!!board.protection?.relays?.includes(r.value)}
                  onChange={(e) => { const cur = board.protection?.relays ?? []; const next = e.target.checked ? [...cur, r.value] : cur.filter((x) => x !== r.value); setProt({ relays: next.length ? next : undefined }); }} />
                {r.label}
              </label>
            ))}
            <label className="row">
              <input type="checkbox" checked={!!board.protection?.apfc} onChange={(e) => setProt({ apfc: e.target.checked || undefined })} />
              APFC relay CT (to the capacitor bank)
            </label>
          </fieldset>
          <label>Surge protection (SPD)
            <select value={board.spd ?? ''} onChange={(e) => set('spd', (e.target.value || undefined) as Board['spd'])}>
              <option value="">None</option>
              {SPD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label></>}
        </>
      )}
      {show('sld') && (
        <>
          <fieldset className="relays">
            <legend>On the SLD</legend>
            {!shortCircuit && <>
            <label className="row" title="Draws the items below at this panel's incomer. The BOQ counts them either way.">
              <input type="checkbox" checked={board.incomerShows?.show !== false} onChange={(e) => setShows({ show: e.target.checked ? undefined : false })} />
              <b>Incomer details</b>
            </label>
            {itemTick('amps', 'Ammeters, one for each phase (A A A)')}
            {itemTick('lamps', 'Phase lamps (R Y B)')}
            {itemTick('trips', 'Protection (OC SC EF)')}
            {itemTick('meter', 'Check meter (kWh)')}
            {items.meter && <div className="earth-kv"><label>CT ratio <input value={board.protection?.ctRatio ?? ''} placeholder={board.supply?.ctRatio ?? 'e.g. 1600/5A'} onChange={(e) => setProt({ ctRatio: e.target.value || undefined })} /></label></div>}
            <label className="row" title="Power meter on the incomer, linked to the BMS — one per incomer on a mains / generator changeover; counted in the BOQ">
              <input type="checkbox" checked={!!board.pmu} onChange={(e) => set('pmu', e.target.checked || undefined)} />
              Power meter (PMU) to BMS
            </label>
            {itemTick('volts', 'Voltmeter with selector switch (V SS)')}
            <label className="row">
              <input type="checkbox" checked={!!board.spd} onChange={(e) => set('spd', e.target.checked ? (isMain ? 'T1+2' : 'T2') : undefined)} />
              Surge protection (SPD)
            </label>
            {board.spd && <div className="earth-kv"><label>SPD type <select value={board.spd} onChange={(e) => set('spd', e.target.value as Board['spd'])}>{SPD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label></div>}
            <label className="row" title={ownSet === undefined && board.supply?.irSetting ? 'From the incoming supply data' : undefined}>
              <input type="checkbox" checked={!!(ownSet ?? board.supply?.irSetting)} disabled={ownSet === undefined && !!board.supply?.irSetting} onChange={(e) => setProt({ irSetting: e.target.checked ? 1 : undefined })} />
              Breaker setting (SET)
            </label>
            {!!(ownSet ?? board.supply?.irSetting) && <div className="earth-kv"><label>Set at (× In) <input inputMode="decimal" value={ownSet ?? ''} placeholder={String(board.supply?.irSetting ?? '')} onChange={(e) => setProt({ irSetting: numOrU(e.target.value) })} /></label></div>}
            <p className="m">The breaker with its rating and setting, and the interlock, stay when the switch is off.</p>
            </>}
            {PANEL_SECTIONS.map((x) => (
              <label key={x.value} className="row" title="Drawn as a labelled section beside the busbar on the board sheet">
                <input type="checkbox" checked={!!board.sections?.includes(x.value)}
                  onChange={(e) => { const cur = board.sections ?? []; const next = e.target.checked ? PANEL_SECTIONS.map((p) => p.value).filter((v) => v === x.value || cur.includes(v)) : cur.filter((v) => v !== x.value); set('sections', next.length ? next : undefined); }} />
                {x.label}
              </label>
            ))}
            <label className="row">
              <input type="checkbox" checked={board.earthing?.show ?? earthDefault} onChange={(e) => setEarth({ show: e.target.checked === earthDefault ? undefined : e.target.checked })} />
              Earth pit detail{!isMain && ' (main boards only)'}
            </label>
            {(board.earthing?.show ?? earthDefault) && (
              <div className="earth-kv">
                <label title="Blank: the count from Design ▸ Earth pits">Pits <input inputMode="numeric" value={board.earthing?.pits ?? ''} placeholder="plan" onChange={(e) => setEarth({ pits: numOrU(e.target.value) })} /></label>
                <label>Earth conductor mm² <input inputMode="decimal" value={board.earthing?.conductorMm2 ?? ''} placeholder="auto" onChange={(e) => setEarth({ conductorMm2: numOrU(e.target.value) })} /></label>
                <label title="Blank: the electrode length from Design ▸ Earth pits">Electrode m <input inputMode="decimal" value={board.earthing?.electrodeM ?? ''} placeholder="plan" onChange={(e) => setEarth({ electrodeM: numOrU(e.target.value) })} /></label>
                <label>Spacing m <input inputMode="decimal" value={board.earthing?.spacingM ?? ''} placeholder="6" onChange={(e) => setEarth({ spacingM: numOrU(e.target.value) })} /></label>
              </div>
            )}
          </fieldset>
        </>
      )}
      {show('location') && (
        <>
          {head('location')}
          <label title="The floor, from Building information — the one list of levels used everywhere (SLD summary box, riser diagram, schedules)">Level
            {floors.length ? (
              <select value={board.level && findFloor(building, board.level) ? levelKey(board.level) : ''} onChange={(e) => set('level', floors.find((f) => f.key === e.target.value)?.ref)}>
                <option value="">— not set —</option>
                {(building?.buildings ?? []).map((bd) => (
                  <optgroup key={bd.id} label={bd.name}>
                    {floors.filter((f) => f.buildingId === bd.id).slice().reverse().map((f) => <option key={f.key} value={f.key}>{f.name}{f.elevationM ? ` (${f.elevationM >= 0 ? '+' : ''}${f.elevationM.toFixed(2)})` : ''}</option>)}
                  </optgroup>
                ))}
              </select>
            ) : <span className="m">Add levels in Building information</span>}
          </label>
          {(() => {
            // Earth riser: only where the panel's building has more than one.
            const risers = (earthing?.risers ?? []).filter((r) => r.buildingId === board.level?.building);
            if (risers.length < 2 || !board.upstreamId) return null;
            return (
              <label title="The earth riser whose floor earth bar this panel's earth bar connects to (Design → Earth pits → Settings → Earth risers)">Earth riser
                <select value={board.earthRiser ?? ''} onChange={(e) => set('earthRiser', e.target.value || undefined)}>
                  <option value="">First riser on its level</option>
                  {risers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </label>
            );
          })()}
          <label>Room / place{text('location', 'e.g. Elec. room 3.01')}</label>
          <label>Manufacturer{text('manufacturer')}</label>
          <label>Model{text('model')}</label>
        </>
      )}
    </div>
  );
}
