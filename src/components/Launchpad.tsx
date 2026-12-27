import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Bug, Calculator, Database, DraftingCompass, FolderOpen, Gauge, LayoutGrid, List, MessagesSquare, Pin, Plus, Search, Sparkles, TrendingDown, Upload, Zap } from 'lucide-react';
import { PROJECT_STATUSES } from '../types';
import { pinnedFiles, togglePinned, whenText, type ProjectMeta } from '../model/projectStore';
import { launchList, matchesText } from '../model/projectList';
import type { QuickStudyId } from '../model/quickStudy';
import type { Release } from '../model/whatsNew';

const DISCUSSIONS = 'https://github.com/Pdhruv15/LV-Design-Studio/discussions';
const ISSUES = 'https://github.com/Pdhruv15/LV-Design-Studio/issues/new/choose';
const STUDY_LABEL: Record<QuickStudyId, string> = { shortCircuit: 'Short circuit study', voltageDrop: 'Voltage drop study', motorStarting: 'Motor starting study' };
const LAYOUT = 'lvds.home.layout';
const savedLayout = (): 'list' | 'cards' => { try { return localStorage.getItem(LAYOUT) === 'cards' ? 'cards' : 'list'; } catch { return 'list'; } };

/** What a project card shows for its state: the study it is, else its status. */
export function ProjectBadge({ m }: { m: ProjectMeta }) {
  return m.purpose
    ? <span className="pstat">{STUDY_LABEL[m.purpose]}</span>
    : <span className={`pstat s-${m.status ?? 'design'}`}>{PROJECT_STATUSES.find((x) => x.value === (m.status ?? 'design'))!.label.replace(/ \(.*\)$/, '')}</span>;
}

/** The start screen: recent projects at the left, what to start in the middle, what's new and help at the right. */
export default function Launchpad({ list, recent, currentFile, continueName, continueNote, folder, desktop, onContinue, onOpen, onAll, onNew, onPick, onSample, onQuick, onCalcs, onCad, onDatabase, onHelp, onReleases, onChooseFolder, onDropFile }: {
  /** Active (not archived) projects. */
  list: ProjectMeta[];
  recent: string[];
  currentFile?: string;
  continueName?: string;
  continueNote: string;
  folder: string;
  desktop: boolean;
  /** Absent when there is nothing to continue. */
  onContinue?: () => void;
  onOpen: (file: string) => void;
  onAll: () => void;
  onNew: () => void;
  onPick: () => void;
  onSample: () => void;
  onQuick: (study: QuickStudyId) => void;
  onCalcs: () => void;
  onCad: () => void;
  onDatabase: () => void;
  onHelp: () => void;
  onReleases: () => void;
  onChooseFolder: () => void;
  onDropFile: (f: File) => void;
}) {
  const [pinned, setPinned] = useState(pinnedFiles);
  const [layout, setLayout] = useState(savedLayout);
  const [find, setFind] = useState<string | null>(null); // null = the search box is closed
  const [over, setOver] = useState(false);
  const [release, setRelease] = useState<Release>();
  useEffect(() => {
    let gone = false;
    void import('../model/whatsNew').then((m) => { if (!gone) setRelease(m.RELEASES[0]); }).catch(() => undefined);
    return () => { gone = true; };
  }, []);
  const choose = (l: 'list' | 'cards') => { setLayout(l); try { localStorage.setItem(LAYOUT, l); } catch { /* preference only */ } };
  const shown = find?.trim() ? list.filter((m) => matchesText(m, find)) : launchList(list, recent, pinned);
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes('Files');

  return (
    <div className="launch"
      onDragOver={(e) => { if (!hasFiles(e)) return; e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { if (!hasFiles(e)) return; e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onDropFile(f); }}>
      <section className="launch-pan launch-recent" aria-label="Recent projects">
        <header>
          <h2>Recent projects</h2>
          <button className="icon-btn" aria-label="Search projects" aria-pressed={find !== null} title="Search projects" onClick={() => setFind(find === null ? '' : null)}><Search size={15} /></button>
          <button className="icon-btn" aria-label="Show as a list" aria-pressed={layout === 'list'} title="List" onClick={() => choose('list')}><List size={15} /></button>
          <button className="icon-btn" aria-label="Show as cards" aria-pressed={layout === 'cards'} title="Cards" onClick={() => choose('cards')}><LayoutGrid size={15} /></button>
        </header>
        {find !== null && <input className="launch-find" type="search" autoFocus aria-label="Search projects" placeholder="Name, client, plot, tag…" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setFind(null); }} />}
        <ul className={`as-${layout}`}>
          {shown.map((m) => {
            const pin = pinned.includes(m.file);
            return (
              <li key={m.file} className={`project-row${m.file === currentFile ? ' on' : ''}`}>
                <button className="project-open" onClick={() => onOpen(m.file)} title={`Open ${m.name}`}>
                  <b>{m.name}</b>
                  {layout === 'cards' && <span className="m">{[m.owner, m.revision && `Rev ${m.revision}`, m.boards && `${m.boards} board${m.boards === 1 ? '' : 's'}`].filter(Boolean).join(' · ') || '—'}</span>}
                  <span className="m">{[m.plotNo && `Plot ${m.plotNo}`, whenText(m.updatedAt)].filter(Boolean).join(' · ')}</span>
                  <ProjectBadge m={m} />
                </button>
                <button className="icon-btn" aria-label={`${pin ? 'Unpin' : 'Pin'} ${m.name}`} aria-pressed={pin} title={pin ? 'Unpin' : 'Pin to the top'} onClick={() => setPinned(togglePinned(m.file))}><Pin size={14} /></button>
              </li>
            );
          })}
          {!shown.length && <li className="m launch-none">{find?.trim() ? 'Nothing matches.' : 'No saved projects yet. Start a new one, or look around the sample.'}</li>}
        </ul>
        <footer>
          <button className="linkish" onClick={onAll}>All projects ({list.length})</button>
          {desktop && <button className="linkish m" onClick={onChooseFolder} title={`Saved in ${folder || 'the projects folder'}. Choose another folder, e.g. a synced one`}>Projects folder…</button>}
        </footer>
      </section>

      <section className="launch-mid" aria-label="Start">
        <div className="launch-brand"><img src="icon.svg" alt="" /><h1>LV Design Studio</h1></div>
        <button className="launch-continue" onClick={onContinue} disabled={!onContinue}>
          <ArrowRight size={22} aria-hidden /><span><b>Continue{continueName ? ` ${continueName}` : ''}</b><small>{continueNote}</small></span>
        </button>
        <div className="launch-acts">
          <button onClick={onNew}><Plus size={18} aria-hidden />New project</button>
          <button onClick={onPick}><FolderOpen size={18} aria-hidden />Open project…</button>
          <button onClick={onSample} title="A villa with an MDB, SMDBs and studies"><Sparkles size={18} aria-hidden />Explore sample</button>
        </div>
        <h2>Quick study, no project setup</h2>
        <div className="launch-acts">
          <button onClick={() => onQuick('shortCircuit')}><Zap size={18} aria-hidden />Short circuit</button>
          <button onClick={() => onQuick('voltageDrop')}><TrendingDown size={18} aria-hidden />Voltage drop</button>
          <button onClick={() => onQuick('motorStarting')}><Gauge size={18} aria-hidden />Motor starting</button>
        </div>
        <h2>Tools</h2>
        <div className="launch-acts">
          <button onClick={onCalcs}><Calculator size={18} aria-hidden />Quick calcs</button>
          <button onClick={onCad}><DraftingCompass size={18} aria-hidden />Design CAD</button>
          <button onClick={onDatabase}><Database size={18} aria-hidden />Database</button>
        </div>
        <p className={`launch-drop${over ? ' over' : ''}`}><Upload size={18} aria-hidden />Drop a project file, or a DWG / DXF floor plan, here</p>
      </section>

      <aside className="launch-side">
        {release && (
          <section className="launch-pan" aria-label="What's new">
            <header><h2>What’s new in {release.version}</h2></header>
            <ul className="launch-news">{release.items.slice(0, 3).map((x) => <li key={x.title}><b>{x.title}</b><span className="m" title={x.text}>{x.text}</span></li>)}</ul>
            <footer><button className="linkish" onClick={onReleases}>Recent releases</button></footer>
          </section>
        )}
        <section className="launch-pan" aria-label="Help and community">
          <header><h2>Help and community</h2></header>
          <div className="launch-links">
            <button onClick={onHelp}><BookOpen size={16} aria-hidden />Help</button>
            <a href={DISCUSSIONS} target="_blank" rel="noreferrer"><MessagesSquare size={16} aria-hidden />Discussions<span className="m">opens in browser</span></a>
            <a href={ISSUES} target="_blank" rel="noreferrer"><Bug size={16} aria-hidden />Report a problem<span className="m">opens in browser</span></a>
          </div>
        </section>
      </aside>
    </div>
  );
}
