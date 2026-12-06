import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Filter, Search, X } from 'lucide-react';
import type { Board, Project } from '../../types';
import { scheduleCircuits } from '../../calc/loadSchedule';
import { loadScheduleRows } from '../../docs/loadScheduleDoc';
import { isFail } from '../../docs/scheduleCheck';
import { findFloor } from '../../model/levels';
import type { ScheduleGroup } from '../../model/scheduleGroups';
import {
  FILTER_KEYS, FILTER_TITLE, activeFilters, allCount, boardFacts, filterBoards, filterOptions, filterValueLabel, groupByFloor, searchBoards,
  type BoardFacts, type BoardFilters, type FilterKey
} from '../../model/scheduleBoardFilter';
import MenuButton from '../MenuButton';

/** Filters chosen on each tab (project + tab), kept while the app is open; never saved in the project. */
const kept = new Map<string, BoardFilters>();
const NONE: BoardFilters = {};
const GAP = 6;
const ALL_TEXT: Record<FilterKey, string> = { floor: 'All floors', fedFrom: 'All', status: 'All', building: 'All', existing: 'All' };

/** Measured widths (px) of the row's free space, the panel buttons, the form switch, the Filter bar and "+ n more". */
interface Widths { avail: number; chips: number[]; form: number; bar: number; more: number }
const sameWidths = (a: Widths, b: Widths) => a.avail === b.avail && a.form === b.form && a.bar === b.bar && a.more === b.more && a.chips.length === b.chips.length && a.chips.every((w, i) => w === b.chips[i]);
const rowWidth = (ws: number[]) => ws.reduce((s, w) => s + w, 0) + Math.max(ws.length - 1, 0) * GAP;

/** The panel buttons of the open tab. They stay as they are while all of them fit on the row; when they do not,
 * a Filter button (Floor, Fed from, Status, Building, New / existing) narrows the row and "+ n more" opens a searchable list.
 * Screen only: the order is by number and nothing here is saved. */
export default function LsPanelRow({ project, tab, boards, board, incomplete, onBoard, children }: {
  project: Project; tab: string; boards: Board[]; board: Board; incomplete: Set<string>; onBoard: (id: string) => void; children?: React.ReactNode;
}) {
  const key = `${project.id ?? ''}|${tab}`;
  const [, bump] = useState(0);
  const filters = kept.get(key) ?? NONE;
  const setFilters = (f: BoardFilters) => { kept.set(key, f); bump((n) => n + 1); };
  // Opening a panel by any route (button, list, select, ribbon) sets Floor to its floor.
  const floorKey = findFloor(project.building, board.level)?.key;
  useEffect(() => {
    const cur = kept.get(key) ?? NONE;
    if (cur.floor !== floorKey) { kept.set(key, { ...cur, floor: floorKey }); bump((n) => n + 1); }
  }, [key, board.id, floorKey]);

  const [menu, setMenu] = useState(false);
  const [list, setList] = useState(false);
  // "Fails a check" is worked out circuit by circuit: only when the menu is open or the Status filter is on.
  const needFails = menu || filters.status === 'fails' || filters.status === 'done';
  const failing = useMemo(() => {
    const out = new Set<string>();
    if (needFails) for (const b of boards) if (scheduleCircuits(project, b.id).length && loadScheduleRows(project, b.id).rows.some(isFail)) out.add(b.id);
    return out;
  }, [needFails, project, boards]);
  const facts = useMemo(() => boardFacts(project, boards, incomplete, failing, tab as ScheduleGroup), [project, boards, incomplete, failing, tab]);

  // Fit: measured from hidden copies of the buttons and the row's free width, not a fixed count.
  const panels = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [w, setW] = useState<Widths>({ avail: 0, chips: [], form: 0, bar: 0, more: 100 });
  const read = () => {
    const p = panels.current, m = measure.current;
    if (!p || !m) return;
    const num = (sel: string, was: number) => p.querySelector<HTMLElement>(sel)?.offsetWidth || was;
    const next: Widths = {
      avail: p.clientWidth, chips: [...m.children].map((c) => (c as HTMLElement).offsetWidth),
      form: p.querySelector<HTMLElement>('.ls-form')?.offsetWidth ?? 0, bar: p.querySelector<HTMLElement>('.ls-fbar')?.offsetWidth ?? 0, more: num('.ls-more', w.more)
    };
    setW((prev) => sameWidths(prev, next) ? prev : next);
  };
  const readRef = useRef(read);
  readRef.current = read;
  useLayoutEffect(() => { read(); });
  useEffect(() => {
    if (!panels.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => readRef.current());
    ro.observe(panels.current);
    return () => ro.disconnect();
  }, []);

  const formRoom = w.form ? w.form + GAP : 0;
  const fits = w.avail <= 0 || w.chips.length !== facts.length || rowWidth(w.chips) + formRoom <= w.avail;
  const shownFacts = filterBoards(facts, filters);
  // Filter mode: the filtered panels that fit after the Filter bar (and "+ n more" when some do not).
  const widthOf = (f: BoardFacts) => w.chips[facts.indexOf(f)] ?? 0;
  const room = w.avail - w.bar - GAP - formRoom;
  const take = (limit: number) => { let used = 0, n = 0; for (const f of shownFacts) { const next = used + widthOf(f) + (n ? GAP : 0); if (next > limit) break; used = next; n++; } return n; };
  const fitAll = take(room) === shownFacts.length;
  const count = fitAll ? shownFacts.length : take(room - w.more - GAP);
  const visible = shownFacts.slice(0, count);
  const hidden = shownFacts.length - visible.length;

  const chip = (f: BoardFacts) => {
    const b = f.board, not = incomplete.has(b.id);
    return (
      <button key={b.id} className={`chip${b.id === board.id ? ' on' : ''}`} title={not ? `${b.id}: schedule not filled yet` : b.name} onClick={() => b.id !== board.id && onBoard(b.id)}>
        {b.id}{not && <span className="warn"> !</span>}
      </button>
    );
  };
  const options = menu ? filterOptions(facts, filters) : undefined;
  const tags = activeFilters(filters);
  const roomsOf = (id: string) => scheduleCircuits(project, id).map((f) => f.room ?? '').filter(Boolean);

  return (
    <div className="ls-panels" data-doc-id="load-schedule-panels" ref={panels}>
      <div className="ls-measure" ref={measure} aria-hidden>
        {facts.map((f) => <span key={f.board.id} className="chip">{f.board.id}{incomplete.has(f.board.id) && <span className="warn"> !</span>}</span>)}
      </div>
      {fits ? facts.map(chip) : (
        <>
          <div className="ls-fbar">
            <MenuButton label={<><Filter size={14} strokeWidth={1.8} aria-hidden /> Filter{tags.length > 0 && <span className="ls-fbadge">{tags.length}</span>}</>} title="Filter the panels of this tab" active={tags.length > 0} open={menu} onOpen={setMenu}>
              {() => (
                <div className="ls-fmenu">
                  {FILTER_KEYS.filter((k) => options![k].length).map((k) => (
                    <div className="ls-fcol" key={k}>
                      <span className="mp-h">{FILTER_TITLE[k]}</span>
                      <button className={`ls-fopt${filters[k] === undefined ? ' on' : ''}`} onClick={() => setFilters({ ...filters, [k]: undefined })}>
                        <span>{ALL_TEXT[k]}</span><span className="m">{allCount(facts, filters, k)}</span>
                      </button>
                      {options![k].map((o) => (
                        <button key={o.value} className={`ls-fopt${filters[k] === o.value ? ' on' : ''}`} onClick={() => setFilters({ ...filters, [k]: o.value })}>
                          <span>{o.label}</span><span className="m">{o.count}{o.notFilled > 0 && k !== 'status' ? ` · ${o.notFilled} !` : ''}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                  <div className="ls-fmenu-foot">
                    <span className="m">Counts are within the other choices</span>
                    <button className="chip" disabled={!tags.length} onClick={() => setFilters(NONE)}>Clear filters</button>
                  </div>
                </div>
              )}
            </MenuButton>
            {tags.map((k) => (
              <span key={k} className="ls-ftag"><span className="m">{FILTER_TITLE[k]}</span> {filterValueLabel(facts, filters, k)}
                <button aria-label={`Remove ${FILTER_TITLE[k]} filter`} title={`Remove the ${FILTER_TITLE[k]} filter`} onClick={() => setFilters({ ...filters, [k]: undefined })}><X size={11} strokeWidth={1.8} aria-hidden /></button>
              </span>
            ))}
          </div>
          {visible.map(chip)}
          {hidden > 0 && (
            <span className="ls-more">
              <MenuButton label={`+ ${hidden} more`} title="Every panel of the row, with search" align="right" open={list} onOpen={setList}>
                {(close) => <PanelList facts={shownFacts} current={board.id} incomplete={incomplete} roomsOf={roomsOf} onOpen={(id) => { close(); if (id !== board.id) onBoard(id); }} />}
              </MenuButton>
            </span>
          )}
        </>
      )}
      {children}
    </div>
  );
}

/** The "+ n more" list: a search box, the row's panels grouped by floor; typing searches, up / down move, Enter opens. */
function PanelList({ facts, current, incomplete, roomsOf, onOpen }: { facts: BoardFacts[]; current: string; incomplete: Set<string>; roomsOf: (id: string) => string[]; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const found = useMemo(() => searchBoards(facts, q, roomsOf), [facts, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => groupByFloor(found), [found]);
  const flat = groups.flatMap((g) => g.items);
  const [at, setAt] = useState(() => Math.max(flat.findIndex((f) => f.board.id === current), 0));
  const cursor = Math.min(at, Math.max(flat.length - 1, 0));
  const on = useRef<HTMLButtonElement>(null);
  useEffect(() => { on.current?.scrollIntoView?.({ block: 'nearest' }); }, [cursor, q]);
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(cursor + 1, flat.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(cursor - 1, 0)); }
    else if (e.key === 'Enter' && flat[cursor]) { e.preventDefault(); onOpen(flat[cursor].board.id); }
  };
  return (
    <div className="ls-list">
      <label className="ls-search"><Search size={14} strokeWidth={1.8} aria-hidden />
        <input autoFocus value={q} placeholder="Find a panel: number, name or room" aria-label="Find a panel" onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={key} />
      </label>
      <div className="ls-list-body">
        {groups.map((g) => (
          <div key={g.key}>
            <div className="ls-grp"><span>{g.label}</span><span className="m">{g.items.length} panel{g.items.length === 1 ? '' : 's'} · {g.items.filter((f) => incomplete.has(f.board.id)).length} not filled</span></div>
            <div className="ls-grid">
              {g.items.map((f) => {
                const here = flat[cursor] === f, not = incomplete.has(f.board.id);
                return (
                  <button key={f.board.id} ref={here ? on : undefined} className={`chip${f.board.id === current ? ' on' : ''}${here ? ' kb' : ''}`} aria-selected={here} title={not ? `${f.board.id}: schedule not filled yet` : f.board.name} tabIndex={-1} onClick={() => onOpen(f.board.id)}>
                    {f.board.id}{not && <span className="warn"> !</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {!flat.length && <p className="m">No panel matches.</p>}
      </div>
      <div className="ls-list-foot m"><span>Type to search · ↑ ↓ move · Enter opens · Esc closes</span><span><span className="warn">!</span> = schedule not filled yet</span></div>
    </div>
  );
}
