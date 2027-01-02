import { setProjectCables } from './calc/cableTable';
import { withGeneratorInStep } from './model/generatorSets';
import { meshLevelNote } from './calc/mvMeshLevels';
import { pickProject } from './model/projectStore';
import { autoCheckpoint } from './model/checkpoints';
import { chooseProjectFile, downloadProjectFile, readProjectFile } from './util/webApp';
import WebBanner from './components/WebBanner';
import { ask as askUser, askForm, askText, ConfirmHost, tell } from './components/ConfirmDialog';
import { CircleCheck, Files, Play, TriangleAlert, X } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyPage as lazy } from './util/onDemand';
import { ErrorBoundary, setCrashKeeper } from './components/ErrorBoundary';
import { Feeder, Board, Project, Rmu, newProject } from './types';
import { choiceReady, copyProjectFileToFolder, createChosenFolders, folderDisk, projectFolderOf, type FolderChoice } from './components/projectFolderActions';
import { folderBuildings, folderVars } from './model/projectFolderPlan';
import { villaSample } from './data/villaSample';
import { evaluateProject, type Status } from './calc/electrical';
import { boardIncomerLabel } from './docs/loadScheduleDoc';
import { panelSummary } from './docs/mdSheet';
import { boardLocation } from './model/levels';
import { planTarget } from './model/planTarget';
import ResultsTable from './components/ResultsTable';
import SidePanel from './components/SidePanel';
import InspectorPanel from './components/InspectorPanel';
import FeederForm from './components/FeederForm';
import BoardForm from './components/BoardForm';
const BomView = lazy(() => import('./components/docs/BomView'));
import { exportDss } from './engines/opendss/exportDss';
const EngineCompare = lazy(() => import('./components/EngineCompare'));
import SystemDiagram, { canvasDrawing, type ShownPart } from './components/SystemDiagram';
import { hasMvSide, mvDrawable } from './diagram/mvArrangement';
import { partInfo, partKey, partProject, partSteps, parsePart, shownPart, showRows, WHOLE_NETWORK, type SldPart } from './diagram/mvShow';
import BoardSheetView from './components/BoardSheetView';
import SystemSummaryCards from './components/SystemSummaryCards';
import { FaultPointsTable } from './components/FaultPointsTable';
import BoardPanel from './components/BoardPanel';
const EarthingStudy = lazy(() => import('./components/studies/EarthingStudy'));
const SelectionStudy = lazy(() => import('./components/studies/SelectionStudy'));
const VoltageDropStudy = lazy(() => import('./components/studies/VoltageDropStudy'));
const RevisionsView = lazy(() => import('./components/docs/RevisionsView'));
const SpacePlanView = lazy(() => import('./components/docs/SpacePlanView'));
const TrayScheduleView = lazy(() => import('./components/docs/TrayScheduleView'));
const SubstationAreaView = lazy(() => import('./components/docs/SubstationAreaView'));
const LoadAssessmentView = lazy(() => import('./components/docs/LoadAssessmentView'));
const UpsStudy = lazy(() => import('./components/studies/UpsStudy'));
const LightningStudy = lazy(() => import('./components/studies/LightningStudy'));
const SheetsPage = lazy(() => import('./components/sheets/SheetsPage'));
const SpecPage = lazy(() => import('./components/spec/SpecPage'));
const SolarStudy = lazy(() => import('./components/studies/SolarStudy'));
const StudyReportsView = lazy(() => import('./components/docs/StudyReportsView'));
const QuickCalcs = lazy(() => import('./components/QuickCalcs'));
const CoordinationStudy = lazy(() => import('./components/studies/CoordinationStudy'));
const TransformerGeneratorStudy = lazy(() => import('./components/studies/SizingStudy').then((m) => ({ default: m.TransformerGeneratorStudy })));
const PfcStudy = lazy(() => import('./components/studies/PfcStudy'));
const BusbarStudy = lazy(() => import('./components/studies/BusbarStudy'));
const BuildingView = lazy(() => import('./components/docs/BuildingView'));
const ProjectDashboard = lazy(() => import('./components/docs/ProjectDashboard'));
const HelpView = lazy(() => import('./components/HelpView'));
const ParametersView = lazy(() => import('./components/docs/ParametersView'));
const TitleBlockDesigner = lazy(() => import('./components/docs/TitleBlockDesigner'));
const CadSheets = lazy(() => import('./components/cad/CadSheets'));
import { withCableRefs } from './model/cableRefs';
import { withEarthPitIds } from './model/earthingPlan';
import type { DrawingsTab } from './components/docs/DrawingsView';
import { addTransformerOnRmu, rmuAddPlan } from './model/mvGrow';
import { addUpstreamBoard, connectPlan, connectTo, FEEDING_KINDS, stayOnBoardAfter, upstreamPlan } from './model/growUp';
import { addBoardSheets, earthSheetFor, publishState, setOf } from './model/drawingSet';
import { boardsInSupplyOrder } from './calc/summary';
const ComponentEditor = onDemand(() => import('./components/ComponentEditor'));
import { componentPreset, newComponent, syncComponent, type UserComponent } from './model/components';
const documents = () => import('./components/docs/Documents');
const CableScheduleView = lazy(() => documents().then((m) => ({ default: m.CableScheduleView })));
const EquipmentScheduleView = lazy(() => documents().then((m) => ({ default: m.EquipmentScheduleView })));
const ReportView = lazy(() => documents().then((m) => ({ default: m.ReportView })));
const LoadScheduleView = lazy(() => import('./components/docs/LoadScheduleView'));
import { refreshBoard } from './model/schedule';
import { convertSpareWay } from './model/wayConversion';
const DatabaseView = lazy(() => import('./components/docs/DatabaseView'));
const DesignReferencesView = lazy(() => import('./components/docs/DesignReferencesView'));
import { pullLibrary } from './database/librarySync';
import { applyReference, type DesignReference } from './model/designReference';
import { PANEL_CATEGORIES, withProjectFormat, type PanelCategory, type ScheduleFormat } from './model/scheduleFormats';
import { boardSheet } from './docs/sheetLink';
import { applyDatabase, applyParameters, databaseSeeds, EMPTY_DATABASE, parseDatabase, syncLibrary, type Database, type RawDatabase } from './database/database';

// window.lvds is only present when running inside Electron. Fall back to
// in-memory-only mode so the same UI still runs in a plain browser tab
// during development (`vite` alone, without `electron .`).
const hasBridge = typeof window !== 'undefined' && !!window.lvds;
// The database needs the desktop app's main process to be up to date too
// (an older running instance has the bridge but no database handlers).
const hasDatabase = hasBridge && !!window.lvds.database;

import type { MainView } from './views';
import { PALETTE_PAGES } from './views';
import CommandPalette, { ShortcutHelp, type Command } from './components/CommandPalette';
import AssistantPanel from './components/AssistantPanel';
import McpControl from './components/McpControl';
import { liveAnswer, type LiveActions, type LiveState } from './model/liveLink';
import { beforeAutoName, modeOf, withMode } from './model/liveChanges';
import McpChangesPanel, { useLiveChanges } from './components/McpChangesPanel';
import type { GotoView } from './assistant/terms';
import SldSheetsMenu from './components/sld/SldSheetsMenu';
import Ribbon, { type BomCommand, tabForStage, tabForView, viewForTab, type DiagramTool, type RibbonActions, type RibbonTab } from './components/Ribbon';
import { advanceStage, ifcIssued, nextStage, prevStage, setTenderRoute, STAGE_INFO, stageOf, stepBackStage, tenderRoute } from './model/designStage';
const ProjectSettings = onDemand(() => import('./components/ProjectSettings'));
const LaPanelsDialog = onDemand(() => import('./components/docs/LaPanelsDialog'));
const TurnIntoFullDialog = onDemand(() => import('./components/TurnIntoFullDialog'));
import type { BoardTab } from './components/BoardPanel';
import BoardEditForm from './components/BoardEditForm';
import RmuEditForm from './components/RmuEditForm';
import { rmuExists, saveRmu } from './model/rmuEdit';
import { withAlternates } from './model/mvPrimary';
import MenuButton from './components/MenuButton';
import DiagramResultsBar, { type ResultSource } from './components/DiagramResultsBar';
import { buildAnnotations, DEFAULT_LAYERS, type ResultLayers } from './diagram/annotations';
import { EXTERNAL_ENGINES } from './engines';
import type { StudyResults } from './engines/types';
import { deleteBoard } from './model/edit';
import { stepLabel, useHistory } from './model/history';
import { syncTypical } from './model/typicalDbs';
import { autoRunDelayMs, resultsBlocked, runCalculations, staleStudies, STUDY_LABEL, type CalcRun } from './calc/runs';
import { StaleBanner } from './components/ui';
import { generatorScenario, transformerOutage, type SupplyMode } from './calc/scenario';
import { removeTie, TIE_NO_INTERLOCK, TIE_OPERATION, TIE_POLES, tieInterlockText, tieRatings, updateTie, type TiePatch } from './model/sldEdit';
import { typicalImpedancePct } from './calc/txGen';
import { removeStandby, standbyBreakerA, standbyFor, standbyRatings, updateStandby } from './model/standbyTx';
import type { ColorBy } from './diagram/heatmap';
import { buildQuickStudy, type QuickStudySpec } from './model/quickStudy';
import { isMotorStarting, isShortCircuit, isStudyProject, isVoltageDrop, motorStartingDrawing, shortCircuitDrawing, voltageDropDrawing, SC_FALLBACK_VIEW, studyTabs, studyViewOk } from './model/shortCircuitMode';
import { suggestCableSizes, voltageDropFigures, vdTableRows } from './calc/voltageDrop';
import { VoltageDropTable } from './components/VoltageDropTable';
import { PvRiseCases } from './components/PvRiseCases';
import { riseLimitBoardId } from './calc/voltageRise';
import { setRiseLimit } from './model/supplyEdit';
import { motorStartFigures, START_ON_LABEL, suggestStarters, type StartOn } from './calc/motorStarting';
import { isMotor } from './calc/motor';
import { MotorStartingTable } from './components/MotorStartingTable';
import MotorStartingPanel from './components/MotorStartingPanel';
import { setLevelVoltage } from './calc/scFromSld';
import { applyStartLevel, DEFAULT_START, startOpensMv, type StartChoice } from './model/startLevel';
import { applyMove, armHint, boardTakes, dropMany, dropsOn, libraryEntries, stayOnBoard, type DropResult, type DropTarget, type MoveItem, type PaletteItem } from './model/sldEdit';
import { sldMenu, type SldMenuState, type SldTarget } from './model/sldMenu';
import { describeBulk } from './model/bulkEdit';
import { deleteMany, pasteFeeders, type PickItem } from './model/sldMenuEdit';
import { runSldMenu, type SldMenuCtx } from './components/sld/sldMenuRun';
import { getArmedItem, setArmedItem } from './diagram/dragItem';
import EquipmentPalette from './components/EquipmentPalette';
import { loadUserPresets, mergePresets, presetFromFeeder, presetsFile, readPresetsFile, saveUserPresets, type FeederPreset } from './model/presets';
const PresetEditor = onDemand(() => import('./components/PresetEditor'));
import { isScheduleCircuit } from './calc/loadSchedule';
import { CABLE_TYPE_DEFS, cableTypeDef } from './model/cableTypes';
import { safeFileName, savePdf, saveText } from './util/files';
import { MvReportDialog } from './components/MvReportDialog';
import { syncPanelsOf } from './calc/mvSyncPanel';
const AnonymizedSampleDialog = onDemand(() => import('./components/AnonymizedSampleDialog'));
const SldExportDialog = lazy(() => import('./components/SldExportDialog'));
const CadLoadsDialog = lazy(() => import('./components/CadLoadsDialog'));
const CadPage = lazy(() => import('./components/cad/CadPage'));
const WhatsNewDialog = lazy(() => import('./components/WhatsNewDialog'));
const OutputDialogs = lazy(() => import('./components/docs/OutputDialogs').then((m) => ({ default: m.OutputHost })));
const PasteBoardDialog = onDemand(() => import('./components/PasteBoardDialog'));
const EditTogetherDialog = onDemand(() => import('./components/sld/EditTogetherDialog'));
const EnclosureSizing = lazy(() => import('./components/EnclosureSizing'));
const EarthingView = onDemand(() => import('./components/EarthingView'), <p className="m">Loading…</p>);
const RiserView = onDemand(() => import('./components/RiserView'), <p className="m">Loading…</p>);
const PanelsPage = onDemand(() => import('./components/PanelsPage'), <p className="m">Loading…</p>);
const MvSidePage = onDemand(() => import('./components/MvSidePage'), <p className="m">Loading…</p>);
import DiscriminationPanel from './components/DiscriminationPanel';
import { discriminationChain } from './calc/protection';
import { pasteBoard } from './model/copyBoard';
import { draftFromOffer, onSubmissionOffer, type Submission, type SubmissionOffer } from './model/submissions';
import { applyDefaults, applyProfile, initialsOf, loadPrefs, savePrefs, signature, type Preferences } from './model/profile';
import { applyPalette, applyTheme } from './theme/theme';
import { clearRecovery, deleteProjectFile, inDesktop, keepUnsavedWork, listProjects, loadProject, emptyTrash, listTrash, loadProjectStamped, projectSnapshot, readRecoveries, recentFiles, recoveryIsCurrent, restoreProject, saveProjectFile, statProject, takePendingProject, touchRecent, whenText, writeRecovery, type ProjectMeta, type Recovery, type TrashedProject } from './model/projectStore';
import { applyDetails, withArchived, type ProjectDetails } from './model/projectList';
const ProjectDetailsDialog = onDemand(() => import('./components/ProjectDetailsDialog'));
const BriefDialog = onDemand(async () => ({ default: (await import('./components/BriefEditor')).BriefDialog }));
const NewProjectWizard = onDemand(async () => ({ default: (await import('./components/BriefEditor')).NewProjectWizard }));
import BaselineBar from './components/BaselineBar';
const ChangesView = lazy(() => import('./components/docs/ChangesView'));
const ReviewView = lazy(() => import('./components/docs/ReviewView'));
import { applyTemplateSystem, loadTemplates, saveTemplates, templateFrom, type SetupTemplate } from './model/setupTemplate';
import CheckpointsPanel from './components/docs/CheckpointsPanel';
const ReceivedDocsView = lazy(() => import('./components/docs/ReceivedDocsView'));
const ElvView = lazy(() => import('./components/elv/ElvView'));
const InboxView = lazy(() => import('./components/elv/InboxView'));
const PlaceElvDialog = lazy(() => import('./components/elv/PlaceElvDialog'));
import type { InboxItem } from './components/elv/InboxView';
const SubmissionsView = lazy(() => import('./components/docs/SubmissionsView'));
const StudyExport = lazy(() => import('./components/docs/StudyExport'));
const ExportCentre = lazy(() => import('./components/docs/ExportCentre'));
import { applyBrief, currentBrief, saveBrief, type ProjectBrief } from './model/brief';
import { defaultsPreview } from './model/setupPreview';
import { copyProject, isFutureSchema, migrateProject } from './model/projectMigrate';
import { planLinkOf, planMissingNote } from './model/planLink';
import { withUids } from './model/stableIds';
import { checkProjectShape } from './model/projectValidate';
import type { FileStamp } from './model/saveSafety';
import { useUnsaved } from './model/unsaved';
import { CompareDialog, ConflictDialog, ExternalChangeBar } from './components/SaveDialogs';
const PreferencesDialog = onDemand(() => import('./components/PreferencesDialog'));
import PanelTree from './components/PanelTree';
import MvTree from './components/MvTree';
import { moveBoard, moveSummary, reorderBoard } from './model/moveBoard';
const ProjectsDashboard = lazy(() => import('./components/ProjectsDashboard'));
import { NameDialog, UnsavedDialog } from './components/FileDialogs';
import type { BoardKind, ProjectStatus, StudyReportKind } from './types';
import { MAIN_SLOT, PLAN_SLOT, rememberedDrawing, useCad, useCadDocs, type CadActions } from './components/cad/cadState';
import { draftSettings } from './model/cadDraft';
import { ownAliases, ownKeys } from './components/cad/cadShortcuts';
import { cadFileMenu, planLevel } from './components/cad/cadFileMenu';
import { plansOf } from './model/cadPlans';
import { chooseDrawing, openDrawing, type CadView } from './engines/cad/cadEngine';
import { openTitleBlockInCad } from './model/titleBlockCad';
import { isDrawingLayoutId } from './model/drawingLayouts';
import { isFileLayoutId } from './model/fileLayouts';
import { onDemand } from './util/onDemand';
import { currentRevision, revisionStamp } from './model/revisions';
import { useSheetUi } from './components/sld/sheetUi';
import type { OutputDialog } from './components/docs/outputHost';
import type { Release, WhatsNewAction } from './model/whatsNew';
import { markSeen, mayHaveUnseen } from './model/whatsNewSeen';
import { fmtTime } from './util/format';
import type { CadShow } from './components/cad/cadObjectMenus';
import { isFromWin, isHtmlEl } from './components/detached/ownerWindow';
import DetachedWindow from './components/detached/DetachedWindow';
import { openDetachedWindow } from './components/detached/detachedDoc';
import { overElement, placeAt, type ScreenPoint } from './components/detached/tabDrag';
import { windowRefusedMessage } from './components/detached/windowPlace';
import SldTabs, { SLD_TAB_LABEL } from './components/sld/SldTabs';
const MV_PART: SldPart = { kind: 'mv' };
/** The LV, MV and Entire network tabs: the system diagram. */
const isSystem = (m: DiagramMode) => m === 'system' || m === 'mv' || m === 'network';
type DiagramMode = 'system' | 'mv' | 'network' | 'board' | 'earthing' | 'riser' | 'shortCircuit' | 'voltageDrop' | 'motorStarting';

/** Fixed, read-only start position used only by the offline manual capture command. */
const MANUAL_CAPTURE = (() => {
  if (typeof window === 'undefined') return undefined;
  const p = new URLSearchParams(window.location.search);
  if (p.get('manualCapture') !== '1') return undefined;
  const requested = p.get('manualView');
  const view: MainView = requested === 'load-schedule' ? 'load-schedule' : 'design';
  return { view, boardId: p.get('manualBoard') ?? '' };
})();

/** Pages that show network study results (they follow the last run). */
/** Pages the panel tree filters to a board and the boards below it. */
const FOCUS_VIEWS: MainView[] = ['earthing', 'selection', 'cable-schedule'];

const STUDY_VIEWS: MainView[] = ['voltage-drop', 'earthing', 'selection', 'coordination', 'cable-schedule', 'report'];

/** A project as the app holds it once opened: with its id and version, earth pit IDs and cable reference
 * numbers already in place — so opening never counts as an unsaved change (these are bookkeeping, not edits). */
const normalised = (p: Project, file?: string): Project => withCableRefs(withEarthPitIds(migrateProject(p, file)));

/** SLD labels on pages that do not show them: building them costs time on every edit. */
const NO_LABELS: ReturnType<typeof buildAnnotations> = { feeders: {}, boards: {} };

/** The shortcut modifier as the platform writes it. */
const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

export default function App() {
  // The project, with undo / redo. Opening or starting a project clears the history.
  const [opening] = useState(() => normalised(villaSample));
  const history = useHistory<Project>(opening);
  const project = history.value;
  setProjectCables(project.cableRows); // the project's own cable rows, before the database's (same list = no change)
  const setHistory = history.set;
  const setProject: typeof history.set = useCallback((value, opts) => setHistory((prev) => {
    const before = withEarthPitIds(prev);
    const next = typeof value === 'function' ? value(before) : value;
    return withUids(withEarthPitIds(syncTypical(next, before), before), before);
  }, opts), [setHistory]);
  // SLD tabs: null = Design (the working canvas), else a drawing sheet.
  const [sheetTab, setSheetTab] = useState<string | null>(null);
  const [drawingsTab, setDrawingsTab] = useState<DrawingsTab>('sheets');
  const sheetUi = useSheetUi();
  // Earthing screen → Sheets: the sheet of what it shows, in Design CAD → Sheets (added to the set the first time).
  const openEarthSheet = (kind: 'earthing' | 'earthRiser' | 'earthFloor', buildingId?: string, part = 0) => {
    const set = setOf(project), r = earthSheetFor(set, project, kind, buildingId, part);
    if (!r.id) { setStatus(buildingId || kind === 'earthing' ? 'That sheet has nothing on it yet' : 'Add the building in Building information first'); return; }
    if (r.set !== set) setProject({ ...project, drawingSet: r.set }, { step: true });
    setSheetTab(r.id);
    setView('drawings');
  };
  // SLD page → Sheets menu → Make a sheet of a board on its own: its circuit-diagram sheet, opened in Design CAD → Sheets.
  const makeBoardSheet = (boardId: string) => {
    const r = addBoardSheets(setOf(project), [boardId]);
    setProject({ ...project, drawingSet: r.set }, { step: true });
    setStatus(`Added ${r.set.sheets.find((s) => s.id === r.ids[0])?.number ?? 'a sheet'} to the drawing set`);
    setSheetTab(r.ids[0]);
    setView('drawings');
  };
  // The ribbon's Sheets groups: the register tabs, and the open sheet's markup, view and issue buttons.
  const openSheet = useMemo(() => (sheetTab ? setOf(project).sheets.find((x) => x.id === sheetTab) : undefined), [project, sheetTab]);
  const sheetPublish = useMemo(() => (openSheet ? publishState(project, setOf(project), openSheet, currentRevision(project)?.id) : undefined), [project, openSheet]);
  const sheetRibbon = {
    tab: drawingsTab, open: !!openSheet, onTab: (t: DrawingsTab) => { setSheetTab(null); setDrawingsTab(t); setView('drawings'); },
    ui: sheetUi, kind: openSheet?.kind, selected: openSheet?.markups?.find((m) => m.id === sheetUi.selId), publish: sheetPublish,
    legend: { on: project.drawing?.legend !== false, shown: true },
    onLegend: () => setProject({ ...project, drawing: { ...project.drawing, legend: project.drawing?.legend === false } }, { step: true })
  };
  // Results under the SLD: open / closed (remembered); a row click centres the drawing on it.
  const [resTab, setResTab] = useState<'summary' | 'buses' | 'feeders' | 'faults' | 'voltage' | 'motors' | null>(() => { try { const v = localStorage.getItem('lvds.resTab'); return v === 'summary' || v === 'buses' || v === 'feeders' || v === 'faults' || v === 'voltage' || v === 'motors' ? v : null; } catch { return null; } });
  const [sldFocus, setSldFocus] = useState<{ kind: 'board' | 'feeder'; id: string; n: number } | undefined>();
  // SLD ribbon: Fit asked for (a new number each time), and Panels opened afresh (a repeat group).
  const [sldFit, setSldFit] = useState(0);
  // SLD ribbon → View → Show: the part of the network the system diagram draws, and the board selected when it was
  // chosen (selecting another board outside the part then shows that board's part: proposal 2026-11-18, decision 4).
  const [sldShow, setSldShow] = useState<{ part: SldPart; sel?: string }>({ part: WHOLE_NETWORK });
  const [netShow, setNetShow] = useState<{ part: SldPart; sel?: string }>({ part: WHOLE_NETWORK }); // the Entire network tab's own
  // What the Load schedule page says its ribbon tools can do (it clears this when it goes away).
  const [scheduleRibbon, setScheduleRibbon] = useState<RibbonActions['schedule']>();
  const [mvRibbon, setMvRibbon] = useState<RibbonActions['mvSide']>();
  const [panelsTx, setPanelsTx] = useState<number | undefined>();
  const [mvRmu, setMvRmu] = useState<string | undefined>();
  const [mvFocus, setMvFocus] = useState<{ id: string; n: number }>();
  const [emgKva, setEmgKva] = useState<number>();
  const [dbTab, setDbTab] = useState<string>(); // the Database tab the Load assessment's Edit standards… opens
  // The SLD menu's Repeat branch on other floors: Panels opens on that tab with this board picked.
  const [repeatRoot, setRepeatRoot] = useState<string | undefined>();
  const [inspectorShown, setInspectorShown] = useState(0); // the SLD menu's Properties brings a hidden inspector back
  // A cable type new to the project gets the next free reference number (kept).
  const patchHistory = history.patch;
  useEffect(() => { patchHistory(withCableRefs); }, [patchHistory, project.feeders, project.cableRefs]);
  const [currentFile, setCurrentFile] = useState<string | undefined>(undefined);
  const [projectsFolder, setProjectsFolder] = useState<string>('');
  const [projectList, setProjectList] = useState<ProjectMeta[]>([]);
  const [trashList, setTrashList] = useState<TrashedProject[]>([]);
  const [wizard, setWizard] = useState(false);
  const [sheetToOpen, setSheetToOpen] = useState<string>();
  const [briefDialog, setBriefDialog] = useState(false);
  const [detailsFor, setDetailsFor] = useState<{ file: string; project: Project } | null>(null);
  // Unsaved changes: the project differs from the one last saved or opened.
  const [saved, setSaved] = useState<Project | null>(project);
  // "Unsaved" means the content differs from what was saved — undoing back to the saved state is clean again.
  const dirty = useUnsaved(project, saved);
  /** What the open file was when read or last saved (desktop): a different file on disk is a conflict. */
  const fileStamp = useRef<FileStamp | null | undefined>(undefined);
  const [saveState, setSaveState] = useState<{ kind: 'idle' | 'saving' | 'failed'; msg?: string }>({ kind: 'idle' });
  const [conflict, setConflict] = useState<{ file: string; mine: Project; disk: Project | null; diskStamp?: FileStamp | null } | null>(null);
  const [external, setExternal] = useState<'changed' | 'missing' | null>(null);
  const [readOnly, setReadOnly] = useState<string | null>(null);
  const [compare, setCompare] = useState<{ aName: string; bName: string; a: Project; b: Project } | null>(null);
  const [prefs, setPrefs] = useState<Preferences>(loadPrefs);
  useEffect(() => applyTheme(prefs.app.theme), [prefs.app.theme]);
  useEffect(() => applyPalette(prefs.app.palette), [prefs.app.palette]);
  const [showPrefs, setShowPrefs] = useState(false);
  const [recent, setRecent] = useState<string[]>(recentFiles);
  // One recovery copy per project; the newest is offered first.
  const [recoveries, setRecoveries] = useState<Recovery[]>([]);
  const recovery = recoveries[0] ?? null;
  /** Asking what to do with unsaved changes before `then`. */
  const [ask, setAsk] = useState<{ action: string; then: () => void } | null>(null);
  const [nameAsk, setNameAsk] = useState<{ title: string; note?: string; initial: string; okLabel: string; then: (name: string) => void } | null>(null);
  // For timers and window events, which outlive a render.
  const live = useRef({ project, saved, currentFile, recoveries });
  live.current = { project, saved, currentFile, recoveries };
  // Changes the app makes by itself (the database syncing) don't count as
  // the user's unsaved changes when there were none.
  const adoptNext = useRef(false);
  useEffect(() => {
    if (adoptNext.current) { adoptNext.current = false; setSaved(project); }
  }, [project]);
  const [activeBoardId, setActiveBoardId] = useState<string>(() =>
    project.boards.some((b) => b.id === MANUAL_CAPTURE?.boardId) ? MANUAL_CAPTURE!.boardId : project.boards[0]?.id ?? '');
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('');
  // After a BOQ, variation or report PDF: offer to record it as a submission.
  const [subOffer, setSubOffer] = useState<SubmissionOffer | null>(null);
  const [subDraft, setSubDraft] = useState<Submission | undefined>();
  useEffect(() => onSubmissionOffer(setSubOffer), []);
  const [view, setViewState] = useState<MainView>(() => MANUAL_CAPTURE?.view ?? 'projects'); // the app starts on the projects list
  // The generator handed over by Tx & Gen sizing is for that one visit to Panels.
  useEffect(() => { if (view !== 'panels') setEmgKva(undefined); }, [view]);
  useEffect(() => { if (view !== 'sheets') setSheetToOpen(undefined); }, [view]); // Open in my format picks a sheet once, not on every later visit
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>(() => (MANUAL_CAPTURE ? tabForView(MANUAL_CAPTURE.view) : 'home'));
  const [tool, setTool] = useState<DiagramTool>('select');
  const [feederPreset, setFeederPreset] = useState<Partial<Feeder>>({});
  const [boardTab, setBoardTab] = useState<BoardTab>('general');
  const [showSettings, setShowSettings] = useState(false);
  const [showTurnFull, setShowTurnFull] = useState(false);
  const [showMvReport, setShowMvReport] = useState(false);
  const [showLaPanels, setShowLaPanels] = useState(false);
  // A linked DB that was changed itself stands on its own from then on (src/model/typicalDbs.ts): say so once.
  const linkedDbs = useRef<string[]>([]);
  useEffect(() => {
    const own = linkedDbs.current.filter((id) => project.boards.some((b) => b.id === id && b.generated && !b.typical));
    linkedDbs.current = project.boards.filter((b) => b.typical === 'linked').map((b) => b.id);
    if (own.length) setStatus(`${own.join(', ')} no longer follows the typical DB, as you changed it. Boards → Add panels from load assessment… links it again.`);
  }, [project.boards]);
  const [showAnonymized, setShowAnonymized] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantInitial, setAssistantInitial] = useState<string | undefined>(undefined);
  const [assistantGhost, setAssistantGhost] = useState<{ project: Project; ids: string[] } | undefined>(undefined);
  const [helpOpen, setHelpOpen] = useState(false);
  const [editBoardId, setEditBoardId] = useState<string | null>(null);
  const [editRmuName, setEditRmuName] = useState<string | null>(null);
  const [layers, setLayers] = useState<ResultLayers>(DEFAULT_LAYERS);
  // A short circuit study draws the fault values (Ik″, ip) on its boards; the fault mark picked in the fault table.
  const scStudy = isShortCircuit(project);
  const vdStudy = isVoltageDrop(project); // a voltage drop study: the drop table under the SLD, its own tab
  const sldLayers = useMemo(() => (scStudy && !layers.fault ? { ...layers, fault: true } : layers), [scStudy, layers]);
  const [faultSel, setFaultSel] = useState<string | null>(null);
  const [resultSource, setResultSource] = useState<ResultSource>('builtin');
  const [engineRun, setEngineRun] = useState<{ project: Project; results: StudyResults } | null>(null);
  const [simRunning, setSimRunning] = useState(false);
  const [simError, setSimError] = useState('');
  const [db, setDb] = useState<Database>(EMPTY_DATABASE);
  const [colorBy, setColorBy] = useState<ColorBy>('none');
  const [supply, setSupply] = useState<SupplyMode>('normal');
  const [showExport, setShowExport] = useState(false);
  const [showCadLoads, setShowCadLoads] = useState(false);
  // CAD view: the drawings stay open while other pages are shown.
  const cadDocs = useCadDocs(project.id);
  const cadS = useCad(cadDocs, MAIN_SLOT);
  const planS = useCad(cadDocs, PLAN_SLOT); // the drawings moved to the window of their own
  const cadDraft = useMemo(() => draftSettings(prefs.app.cadDraft), [prefs.app.cadDraft]);
  const cadAliases = useMemo(() => ownAliases(prefs.app.cadAliases), [prefs.app.cadAliases]);
  const cadKeys = useMemo(() => ownKeys(prefs.app.cadKeys), [prefs.app.cadKeys]);
  /** Runs an action of the CAD page; from another page (the sheets) it shows the drawing first and runs once the page
   * is there. */
  // Design CAD in its own window: the window, and the page the main window showed before it was moved.
  const [cadWin, setCadWinState] = useState<Window | null>(null);
  const cadWinRef = useRef<Window | null>(null);
  const setCadWin = (w: Window | null) => { cadWinRef.current = w; setCadWinState(w); };
  const pageBeforeCad = useRef<MainView>('dashboard');
  useEffect(() => { if (view !== 'cad' && view !== 'projects') pageBeforeCad.current = view; }, [view]);
  /** Closes the window without changing the page shown (another project opens, or the projects list shows). */
  const closeCadWin = () => { const w = cadWinRef.current; if (!w) return; setCadWin(null); try { if (!w.closed) w.close(); } catch { /* already gone */ } };
  /** From a click: moves Design CAD to a window of its own (the open drawings and tools go with it). */
  function detachCad() {
    if (cadWinRef.current) { cadWinRef.current.focus(); return; }
    const w = openDetachedWindow('cad');
    if (!w) { setStatus(windowRefusedMessage()); return; }
    setCadWin(w);
    if (view === 'cad') setView(pageBeforeCad.current);
    setStatus('Design CAD moved to its own window');
  }
  /** Brings Design CAD back to this window (Put back, or the window was closed). */
  function putCadBack() {
    if (!cadWinRef.current) return;
    closeCadWin();
    setView('cad');
    setStatus('Design CAD is back in the main window');
  }
  // A drawing in a window of its own: the window (drawings of slot PLAN_SLOT show there; the page of the main window keeps the rest).
  const [planWin, setPlanWinState] = useState<Window | null>(null);
  const planWinRef = useRef<Window | null>(null);
  const setPlanWin = (w: Window | null) => { planWinRef.current = w; setPlanWinState(w); };
  /** Gives the drawings of the window back to the main window (shown there as they were) and closes it: the window was
   * closed, another project opens, or its last drawing left. */
  const putPlansBack = () => {
    const w = planWinRef.current; if (!w) return;
    setPlanWin(null);
    cadDocs.moveAll(PLAN_SLOT, MAIN_SLOT);
    try { if (!w.closed) w.close(); } catch { /* already gone */ }
  };
  /** From a click on a drawing's tab menu: moves it to the window of drawings (opened now, or already open). */
  function moveOutDrawing(v: CadView, at?: ScreenPoint) {
    if (planWinRef.current) { cadDocs.moveToSlot(v, PLAN_SLOT); planWinRef.current.focus(); return; }
    const w = openDetachedWindow('cadplan', window, at && placeAt(at));
    if (!w) { setStatus(windowRefusedMessage()); return; }
    setPlanWin(w);
    cadDocs.moveToSlot(v, PLAN_SLOT);
    setStatus(`${v.file} moved to its own window`);
  }
  /** The tab menu, or a drag (`at`: the drop point on the screen): a drag counts only over the main window's tab row. */
  function moveBackDrawing(v: CadView, at?: ScreenPoint) {
    if (at && !overElement(window, window.document.querySelector('.cad-tabs'), at)) return;
    cadDocs.moveToSlot(v, MAIN_SLOT);
    setStatus(`${v.file} is back in the main window`);
  }
  useEffect(() => { putPlansBack(); }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps -- another project opens
  // The last drawing of the window left or was closed: the window goes.
  useEffect(() => { if (planWin && !cadDocs.tabs.some((d) => d.slot === PLAN_SLOT)) putPlansBack(); });
  useEffect(() => { closeCadWin(); }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps -- another project opens
  useEffect(() => { if (view === 'projects') { closeCadWin(); putPlansBack(); } }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  const cadDo = (fn: (x: CadActions) => void, cs: typeof cadS = cadS) => {
    if (cs.slot !== MAIN_SLOT) { fn(cs.actions.current); planWinRef.current?.focus(); return; } // the ribbon of a drawing's own window
    if (cadWinRef.current) { fn(cadS.actions.current); cadWinRef.current.focus(); }
    else if (view === 'cad') fn(cadS.actions.current);
    else { cadS.pending.current = fn; setView('cad'); }
  };
  // File → Reopen: the drawing open last on this computer while it is not open (desktop only, as on the start screen).
  const cadLast = rememberedDrawing(project.id), cadLastFile = cadLast?.split(/[\\/]/).pop();
  const cadReopen = cadLast && cadLastFile && window.lvds?.cadFile?.readBytes && !cadS.drawings.some((d) => d.file.toLowerCase() === cadLastFile.toLowerCase())
    ? { label: `Reopen ${cadLastFile}`, title: `Open ${cadLast} again: the drawing open last`, onClick: () => cadDo((x) => x.reopen()) } : undefined;
  /** The Design CAD page is shown by the page of the main window; a drawing's own window is always showing. */
  const goCad = (cs: typeof cadS) => { if (cs.slot === MAIN_SLOT) setView('cad'); };
  const openCad = async (cs: typeof cadS = cadS) => {
    goCad(cs);
    try { const v = await chooseDrawing(); if (v) { cs.open(v); setStatus(`${v.file} opened`); } } catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
  };
  // What's new: the releases this computer has not seen yet, shown once after an update; Help opens it again.
  // The release list is a long text that is rarely needed: it is read only when this version was not seen yet,
  // or when What's new is opened.
  const [whatsNew, setWhatsNew] = useState<Release[]>([]);
  useEffect(() => {
    if (!mayHaveUnseen(__APP_VERSION__)) return;
    let gone = false;
    void import('./model/whatsNew').then((m) => { if (!gone) setWhatsNew(m.pendingReleases(__APP_VERSION__)); }).catch(() => undefined);
    return () => { gone = true; };
  }, []);
  const showReleases = (n: number) => void import('./model/whatsNew').then((m) => setWhatsNew(m.RELEASES.slice(0, n))).catch(() => undefined);
  const showLatestRelease = () => showReleases(1);
  const closeWhatsNew = () => { markSeen(__APP_VERSION__); setWhatsNew([]); };
  // Design CAD → Output: the dialog open, and the sheet Plot acts on (the open sheet, or the layout's on its paper).
  const [outputDlg, setOutputDlg] = useState<OutputDialog | null>(null);
  const whatsNewAction = (a: WhatsNewAction) => {
    closeWhatsNew();
    if (a === 'sheets') { setSheetTab(null); setDrawingsTab('sheets'); setView('drawings'); return; }
    // Floor plan items of earlier releases open Design CAD, which does what the Floor plan page did.
    setView('cad');
    if (a === 'floor-plan-lengths') cadS.setTool('cable');
    else if (a === 'floor-plan-trays') cadS.setTool('tray');
    else if (a === 'floor-plan-boards') { cadS.setDevice('db'); cadS.setTool('dev'); }
  };
  // Packages from other programs waiting for review, per project (not saved: nothing changes until accepted).
  const [inbox, setInbox] = useState<{ key: string; item: InboxItem }[]>([]);
  const [showPlaceElv, setShowPlaceElv] = useState(false);
  const inboxKey = project.id ?? project.name;
  const inboxHere = inbox.filter((x) => x.key === inboxKey).map((x) => x.item);
  // Copy / paste of a board with everything below it.
  const [copiedBoard, setCopiedBoard] = useState<string | null>(null);
  const [copiedLoads, setCopiedLoads] = useState<string[]>([]); // one clipboard: a board, or one or more loads
  const [editTogether, setEditTogether] = useState<string[] | null>(null);
  const [pasteTarget, setPasteTarget] = useState<string | null>(null);
  /** A board pasted from the Board tab's menu: the view stays on that board. */
  const [pasteStay, setPasteStay] = useState<string | null>(null);
  const [createdPanelIds, setCreatedPanelIds] = useState<string[]>([]);
  // Study pages filtered to a board and the boards below it (panel tree).
  const [focus, setFocus] = useState<string | null>(null);
  const [bomCmd, setBomCmd] = useState<{ cmd: BomCommand; n: number } | undefined>();
  // A ribbon command belongs to the visit it was given in: leaving the BOQ drops it, so it does not run again when the view opens next time.
  useEffect(() => { if (view !== 'boq') setBomCmd(undefined); }, [view]);
  // Leaving the SLD: an item chosen and not placed is put down; leaving Panels: it opens on its first tab next time.
  useEffect(() => { if (view !== 'design') setArmedItem(null); if (view !== 'panels') { setPanelsTx(undefined); setRepeatRoot(undefined); } }, [view]);

  // LV Database: Excel workbooks in the projects folder. Every save in Excel
  // arrives here; the data is applied to the calculations, library-linked
  // WATT/UNIT values are synced, and the project is re-evaluated.
  function receiveDatabase(raw: RawDatabase & { created?: string[] }) {
    const parsed = parseDatabase(raw);
    applyDatabase(parsed);
    setDb(parsed);
    adoptNext.current = live.current.project === live.current.saved;
    setProject((p) => {
      const s = syncLibrary(p, parsed);
      const next = s.changedBoards.reduce((q, id) => refreshBoard(q, id), s.project);
      return { ...next }; // new object so every calculation re-runs with the new data
    });
    const created = raw.created?.length ? `Created ${raw.created.join(', ')} in the database folder. ` : '';
    const issues = parsed.issues.length ? `${parsed.issues.length} database problem(s) — see Database. ` : '';
    setStatus(`${created}${issues}Database synced ${fmtTime(raw.readAt)}`);
  }

  function initDatabase() {
    if (!hasDatabase) return;
    window.lvds.database.init(databaseSeeds()).then(receiveDatabase).then(() => pullLibrary()).catch((e) => setStatus(`Database: ${e.message}`));
  }

  // The latest handlers, so the listener registered once on start never runs an old render's copy.
  const dbHandlers = useRef({ initDatabase, receiveDatabase });
  dbHandlers.current = { initDatabase, receiveDatabase };
  useEffect(() => {
    if (!hasDatabase) return;
    dbHandlers.current.initDatabase();
    return window.lvds.database.onChange((raw) => dbHandlers.current.receiveDatabase(raw));
  }, []);
  // A drawing opened from Finder / Explorer ("Open with LV Design Studio"): opened in Design CAD.
  const cadRef = useRef(cadS);
  cadRef.current = cadS;
  const setViewRef = useRef<(v: MainView) => void>(() => {});
  useEffect(() => {
    const cad = window.lvds?.cadFile;
    if (!cad?.takePending) return;
    const take = () => void cad.takePending!().then(async (d) => {
      if (!d) return;
      const v = await openDrawing(d.file, d.bytes, d.path);
      cadRef.current.open(v); setViewRef.current('cad'); setStatus(`${v.file} opened`);
    }).catch((e: unknown) => setStatus(e instanceof Error ? e.message : String(e)));
    take();
    return cad.onPending?.(take);
  }, []);
  // Navigating (left menu or ribbon) keeps the ribbon on the matching tab.
  const setView = (v: MainView) => {
    if (v === 'cad' && cadWinRef.current) { cadWinRef.current.focus(); return; } // Design CAD is in its own window
    if (project.purpose && !studyViewOk(project.purpose, v)) v = SC_FALLBACK_VIEW; // a study has no page for it
    setViewState(v);
    setRibbonTab((t) => tabForView(v, t));
  };
  setViewRef.current = setView;
  // The sheets page shows the sheets of the tab it is open on: the SLD tab the SLD, riser and earthing
  // sheets, Design CAD the plan sheets. A sheet of the other kind asked for opens on its own tab instead.
  const sheetsScope: 'schematic' | 'plans' = ribbonTab === 'sld' ? 'schematic' : 'plans';
  useEffect(() => {
    if (view !== 'drawings' && view !== 'drawing-register') return;
    if (sheetsScope === 'schematic' && openSheet?.kind === 'plan') setRibbonTab('cad');
    else if (sheetsScope === 'plans' && openSheet && openSheet.kind !== 'plan') setRibbonTab('sld');
  }, [view, sheetsScope, openSheet]);
  // A study project (a project opened, or one just set) never rests on a page or ribbon tab it hides.
  const studyNow = project.purpose;
  useEffect(() => {
    if (!studyNow) return;
    if (!studyViewOk(studyNow, view)) setViewState(SC_FALLBACK_VIEW);
    setRibbonTab((t) => (studyTabs(studyNow).includes(t) ? t : tabForView(studyViewOk(studyNow, view) ? view : SC_FALLBACK_VIEW)));
  }, [studyNow, view, ribbonTab]);
  // A project opens on the ribbon tab of the page shown: Project for its Overview, its design stage's tab for a page of that stage
  // (a manual picture keeps the tab of the page it shows).
  const stageNow = stageOf(project);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another project is opened, not on every stage change
  useEffect(() => { if (!MANUAL_CAPTURE) setRibbonTab(tabForView(view, tabForStage(stageNow))); }, [project.id]);
  /** The stage gate: issue this stage's package as a revision (the new baseline) and move to the next stage. */
  async function issueStage() {
    const from = stageOf(project), to = nextStage(project);
    const what = from === 'ifc' ? 'Issue the IFC package' : `Issue the ${STAGE_INFO[from].label.toLowerCase()} package and move to ${to ? STAGE_INFO[to].label : 'the next stage'}`;
    if (!(await askUser({ title: `${what}?`, message: `This records a revision (drawings ${STAGE_INFO[from].sheetStatus}) and makes it the baseline; later changes are tracked against it.`, confirmLabel: from === 'ifc' ? 'Issue IFC' : 'Issue and move on' }))) return;
    const next = advanceStage(project, { by: prefs.profile.name });
    void autoCheckpoint(project, `Before issuing the ${STAGE_INFO[from].label.toLowerCase()} package`, undefined, setStatus);
    setProject(next, { step: true });
    setStatus(`${STAGE_INFO[from].issue} recorded as Rev ${next.revisions![next.revisions!.length - 1].id}${to && to !== from ? ` — now at ${STAGE_INFO[to].label}` : ''}`);
    if (to && to !== from) setRibbonTab(tabForStage(to));
  }
  /** Undo a stage gate issued by mistake (the revision stays). */
  async function stepBack() {
    const reopen = stageOf(project) === 'ifc' && ifcIssued(project), to = prevStage(project);
    if (!reopen && !to) return;
    if (!(await askUser(reopen
      ? { title: 'Reopen IFC?', message: 'The IFC revision stays in the history; the project is no longer marked as issued for construction.', confirmLabel: 'Reopen IFC' }
      : { title: `Go back to ${STAGE_INFO[to!].label}?`, message: `The issued revision stays in the history and remains the baseline; the drawings take the ${STAGE_INFO[to!].sheetStatus} status again.`, confirmLabel: 'Go back' }))) return;
    setProject(stepBackStage(project), { step: true });
    setStatus(reopen ? 'IFC reopened' : `Back to ${STAGE_INFO[to!].label}`);
    if (!reopen) setRibbonTab(tabForStage(to!));
  }
  const [showFeederForm, setShowFeederForm] = useState<'new' | 'edit' | null>(null);
  const [showBoardForm, setShowBoardForm] = useState(false);
  const [boardPreset, setBoardPreset] = useState<{ kind: BoardKind; ratingA: number } | undefined>();
  const [diagramTab, setDiagramModeState] = useState<DiagramMode>('system');
  const hasMv = useMemo(() => hasMvSide(project), [project]);
  const diagramMode: DiagramMode = diagramTab === 'network' && !hasMv ? 'system' : diagramTab; // no Entire network tab without an MV side
  // One SLD tab can run in a window of its own: the window and the tab it shows. The selection stays one state, so a
  // board picked in either window shows in the other.
  const [sldWin, setSldWinState] = useState<{ win: Window; mode: DiagramMode } | null>(null);
  const sldWinRef = useRef<{ win: Window; mode: DiagramMode } | null>(null);
  const setSldWin = (w: { win: Window; mode: DiagramMode } | null) => { sldWinRef.current = w; setSldWinState(w); };
  /** Shows a tab in this window; one that is in its own window brings that window forward (this window shows the notice). */
  const setDiagramMode = (m: DiagramMode) => { if (sldWinRef.current?.mode === m) sldWinRef.current.win.focus(); setDiagramModeState(m); };
  /** The system diagram for a tool that works on one: the LV, MV or Entire network tab in front stays, unless it does not draw
   * the side the tool needs; from any other tab, LV. */
  const showDiagram = (side?: 'LV' | 'MV') => {
    if (diagramMode === 'network' || (diagramMode === 'mv' && side !== 'LV') || (diagramMode === 'system' && !(side === 'MV' && hasMv))) { setDiagramMode(diagramMode); return; }
    setDiagramMode(side === 'MV' && hasMv ? 'mv' : 'system');
  };
  /** Closes the window without changing the page shown (another project opens, or the projects list shows). */
  const closeSldWin = () => { const o = sldWinRef.current; if (!o) return; setSldWin(null); try { if (!o.win.closed) o.win.close(); } catch { /* already gone */ } };
  /** From a click: moves an SLD tab to a window of its own. */
  function detachSld(mode: DiagramMode, at?: ScreenPoint) {
    if (sldWinRef.current) { sldWinRef.current.win.focus(); return; }
    const w = openDetachedWindow('sld', window, at && placeAt(at));
    if (!w) { setStatus(windowRefusedMessage()); return; }
    setSldWin({ win: w, mode });
    if (diagramMode === mode) setDiagramModeState(mode === 'system' ? 'board' : 'system');
    setStatus(`${SLD_TAB_LABEL[mode]} moved to its own window`);
  }
  /** Brings the tab back to this window and shows it (Put back, or the window was closed). */
  function putSldBack() {
    const o = sldWinRef.current;
    if (!o) return;
    closeSldWin();
    setView('design');
    setDiagramModeState(o.mode);
    setStatus(`${SLD_TAB_LABEL[o.mode]} is back in the main window`);
  }
  useEffect(() => { setDiagramModeState((m) => project.purpose ?? (m === 'mv' || m === 'network' ? 'system' : m)); }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps -- a study project opens on its tab (the tab has the purpose's name), once; any other not on MV
  // The Voltage drop tab (in this window or its own): the figures it draws, the drop table and the two layers (ΔU labels, worst final circuit stubs).
  const vdTab = diagramMode === 'voltageDrop' || sldWin?.mode === 'voltageDrop';
  const vdShown = vdTab || vdStudy;
  const [vdLayers, setVdLayers] = useState({ du: true, worst: true });
  // The Motor starting tab (in this window or its own): the figures it draws, the dip table, the dip layer and the source the motors start on.
  const msTab = diagramMode === 'motorStarting' || sldWin?.mode === 'motorStarting';
  const msStudy = isMotorStarting(project); // a motor starting study: the dip table under the SLD, its own tab
  const msShown = msTab || msStudy;
  const [msDip, setMsDip] = useState(true);
  const [msOn, setMsOn] = useState<StartOn>('grid');
  const resTabEff = resTab === 'faults' && !scStudy ? null : resTab === 'voltage' && !vdShown ? null : resTab === 'motors' && !msShown ? null : resTab;
  useEffect(() => { closeSldWin(); }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps -- another project opens
  useEffect(() => { if (view === 'projects') closeSldWin(); }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheetsMenu, setSheetsMenu] = useState(false); // the Sheets menu after the diagram tabs (⌘5)
  const [panel, setPanel] = useState<'feeder' | 'board'>('board');
  /** The right-hand panel on the SLD: the selection's properties, or the equipment library when nothing is picked. */
  const [inspTab, setInspTab] = useState<'properties' | 'equipment'>('equipment');
  const [inspHidden, setInspHidden] = useState(false);

  // Network studies run on demand (Run calculations / F5): results come from
  // the last run, and a study shows as out of date once one of its own
  // inputs changes. Auto-run (project setting) runs them on every change.
  const [run, setRun] = useState<CalcRun | undefined>(() => runCalculations(project));
  const autoRun = !!project.calc?.autoRun;
  useEffect(() => {
    if (!autoRun || run?.project === project) return;
    // At once after a quick run; after a slow one (a very large network) wait for a pause, so typing is one run.
    const wait = autoRunDelayMs(run?.ms);
    if (!wait) { setRun(runCalculations(project)); return; }
    const t = setTimeout(() => setRun(runCalculations(project)), wait);
    return () => clearTimeout(t);
  }, [autoRun, project, run?.project, run?.ms]);
  const staleKeys = useMemo(() => staleStudies(run, project), [run, project]);
  const stale = staleKeys.map((k) => STUDY_LABEL[k]);
  // What the studies show: the project as last run while out of date,
  // otherwise the live one (same results, current names).
  const calcProject = staleKeys.length && run ? run.project : project;
  // Why calculated results cannot be exported now: the same rule on every page and in the Export centre.
  const exportBlocked = resultsBlocked(run, staleKeys);
  /** The concept design report as a PDF (the Concept ribbon and the Load assessment page). */
  const exportConceptReport = async () => { const c = await import('./docs/conceptReport'); const m = await savePdf(`${safeFileName(project.name)} - concept design report.pdf`, c.buildConceptReportHtml(project, { preparedBy: prefs.profile.name }), { pageSize: 'A4', landscape: c.conceptReportLandscape(project), cssPages: true }, { output: 'conceptReport', project }); if (m) setStatus(m); };
  const studyExport = (study: StudyReportKind, board?: string | null) => <StudyExport study={study} project={project} run={run} stale={stale} focus={board} onStatus={setStatus} />;
  const runNow = () => {
    const r = runCalculations(project);
    setRun(r);
    const fails = r.results.filter((x) => x.status === 'bad').length;
    setStatus(`Calculated ${r.results.length} feeders in ${Math.max(1, Math.round(r.ms))} ms — ${fails ? `${fails} failing` : 'all within the calculated limits'}`);
    return r;
  };
  /** Voltage drop tab, Voltage drop: opens the drop table under the diagram (the figures are live, there is nothing to wait for). */
  function showVdTable() {
    setResTab('voltage'); try { localStorage.setItem('lvds.resTab', 'voltage'); } catch { /* ignore */ }
    const over = vdFig ? vdTableRows(vdFig).filter((r) => r.totalPct > r.limitPct).length : 0;
    setStatus(over ? `Voltage drop: ${over} cable${over > 1 ? 's' : ''} over the ${project.vdLimitPct} % limit` : `Voltage drop: every cable is within the ${project.vdLimitPct} % limit`);
  }
  /** Voltage drop tab, Suggest cable sizes: every cable over the limit that was not typed gets the smallest size that meets it, as one undo step. */
  function suggestSizes() {
    const r = suggestCableSizes(project);
    const left = [r.typed.length && `${r.typed.length} typed size${r.typed.length > 1 ? 's' : ''} left`, r.none.length && `${r.none.length} with no size that meets it`].filter(Boolean).join(', ');
    if (!r.changed.length) { setStatus(left ? `No cable sizes suggested: ${left}` : `Every cable is within the ${project.vdLimitPct} % limit`); return; }
    setProject(r.project, { step: true });
    setStatus(`Suggested a bigger size for ${r.changed.map((c) => `${c.id} ${c.fromMm2} → ${c.toMm2} mm²`).join(', ')}${left ? ` (${left})` : ''} (undo with ⌘Z)`);
  }
  /** Motor starting tab, Motor starting: opens the dip table under the diagram (the figures are live, there is nothing to wait for). */
  function showMsTable() {
    setResTab('motors'); try { localStorage.setItem('lvds.resTab', 'motors'); } catch { /* ignore */ }
    const failing = msFig ? new Set(msFig.rows.filter((r) => !r.ok).map((r) => r.feeder.id)).size : 0;
    setStatus(failing ? `Motor starting: ${failing} motor${failing > 1 ? 's' : ''} outside the limits` : 'Motor starting: every motor starts within the limits');
  }
  /** Motor starting tab, Suggest starters: each failing motor without a typed starter gets the first starter that passes, as one undo step. */
  function suggestMotorStarters() {
    const r = suggestStarters(project);
    const left = [r.typed.length && `${r.typed.length} typed starter${r.typed.length > 1 ? 's' : ''} left`, r.none.length && `${r.none.length} with no starter that passes`].filter(Boolean).join(', ');
    if (!r.changed.length) { setStatus(left ? `No starters suggested: ${left}` : 'Every motor starts within the limits'); return; }
    setProject(r.project, { step: true });
    setStatus(`Suggested a starter for ${r.changed.map((c) => `${c.id} ${c.from} → ${c.to}`).join(', ')}${left ? ` (${left})` : ''} (undo with ⌘Z)`);
  }
  const allResults = useMemo(() => {
    const live = new Map(project.feeders.map((f) => [f.id, f]));
    return (run?.results ?? []).map((r) => ({ ...r, feeder: live.get(r.feeder.id) ?? r.feeder }));
  }, [run, project]);
  const board = project.boards.find((b) => b.id === activeBoardId) ?? project.boards[0];
  const boardResults = useMemo(() => allResults.filter((r) => r.feeder.boardId === board?.id), [allResults, board]);
  const selectedFeeder = project.feeders.find((f) => f.id === selected);

  // Show: the part drawn (the one chosen, or the part of a board selected outside it since), the project as drawn,
  // and the chip on the drawing. Only the view changes: the calculations stay those of the whole network. The LV tab and
  // the study tabs share one part; the MV tab always draws the MV side, and Entire network keeps a part of its own.
  const selBoard = panel === 'board' ? board?.id : selectedFeeder?.boardId;
  useEffect(() => { for (const set of [setSldShow, setNetShow]) set((v) => (v.sel === undefined ? v : { ...v, sel: undefined })); }, [selBoard]);
  const sldPartKey = useMemo(() => partKey(shownPart(project, sldShow.part, sldShow.sel, selBoard)), [project, sldShow, selBoard]);
  const sldPart = useMemo(() => parsePart(sldPartKey) ?? WHOLE_NETWORK, [sldPartKey]);
  const sldDrawn = useMemo(() => partProject(project, sldPart), [project, sldPart]);
  const netPartKey = useMemo(() => partKey(shownPart(project, netShow.part, netShow.sel, selBoard)), [project, netShow, selBoard]);
  const netPart = useMemo(() => parsePart(netPartKey) ?? WHOLE_NETWORK, [netPartKey]);
  const ghostPart = diagramMode === 'network' ? netPart : sldPart;
  const sldGhostDrawn = useMemo(() => (assistantGhost ? partProject(assistantGhost.project, ghostPart) : undefined), [assistantGhost, ghostPart]);
  const scDrawn = useMemo(() => shortCircuitDrawing(sldDrawn), [sldDrawn]);
  const vdFig = useMemo(() => (vdShown ? voltageDropFigures(sldDrawn) : undefined), [vdShown, sldDrawn]);
  const vdDrawn = useMemo(() => (vdTab && vdFig ? voltageDropDrawing(sldDrawn, vdFig) : sldDrawn), [vdTab, vdFig, sldDrawn]);
  const msFig = useMemo(() => (msShown ? motorStartFigures(sldDrawn) : undefined), [msShown, sldDrawn]);
  const msDrawn = useMemo(() => (msTab ? motorStartingDrawing(sldDrawn) : sldDrawn), [msTab, sldDrawn]);
  // The source asked for stays only while a generator is drawn.
  const msOnEff: StartOn = msFig?.hasGenerator ? msOn : 'grid';
  const pickPart = useCallback((p: SldPart) => setSldShow({ part: p, sel: selBoard }), [selBoard]);
  const netDrawn = useMemo(() => partProject(project, netPart), [project, netPart]);
  const mvDrawn = useMemo(() => partProject(project, MV_PART), [project]);
  const pickNetPart = useCallback((p: SldPart) => setNetShow({ part: p, sel: selBoard }), [selBoard]);
  const partOn = (mode: DiagramMode): SldPart => (mode === 'mv' ? MV_PART : mode === 'network' ? netPart : sldPart);
  /** Show a part on the system diagram (Show list, right-click, panel tree): on Entire network when it is in front, else on
   * LV. The MV overview is the MV tab, and Show all there is the entire network. */
  const showPartKey = (key: string) => {
    const p = parsePart(key);
    if (!p) return;
    setView('design');
    if (p.kind === 'mv') { setDiagramMode('mv'); return; }
    if (hasMv && (diagramMode === 'network' || (diagramMode === 'mv' && p.kind === 'all'))) { setDiagramMode('network'); pickNetPart(p); return; }
    setDiagramMode('system'); pickPart(p);
  };
  /** The links between the LV and MV tabs: the other tab, centred on the same main board. */
  const openOn = (mode: 'system' | 'mv', id: string) => { selectBoard(id); setSldFocus({ kind: 'board', id, n: Date.now() }); setDiagramMode(mode); };
  const chipOf = (part: SldPart, pick: (p: SldPart) => void): ShownPart | undefined => {
    if (part.kind === 'all') return undefined;
    const steps = partSteps(project, part);
    const step = (p?: SldPart) => (p ? { name: partInfo(project, p).name, go: () => pick(p) } : undefined);
    return { key: partKey(part), ...partInfo(project, part), overview: part.kind === 'mv', prev: step(steps.prev), next: step(steps.next), onShowAll: () => pick(WHOLE_NETWORK) };
  };
  const sldShown = useMemo(() => chipOf(sldPart, pickPart), [project, sldPart, pickPart]); // eslint-disable-line react-hooks/exhaustive-deps -- chipOf reads the project only
  const netShown = useMemo(() => chipOf(netPart, pickNetPart), [project, netPart, pickNetPart]); // eslint-disable-line react-hooks/exhaustive-deps
  const mvShown = chipOf(MV_PART, () => showPartKey('all'));
  const shownOn = (mode: DiagramMode) => (mode === 'mv' ? mvShown : mode === 'network' ? netShown : sldShown);
  const frontPart = partOn(diagramMode), frontShown = shownOn(diagramMode);
  const sldShowRows = useMemo(() => {
    const rows = showRows(project, frontPart, selBoard);
    // The LV tab draws every board without the MV side: its first row says so.
    return hasMv && diagramMode === 'system' ? rows.map((r) => (r.key === 'all' ? { ...r, label: 'All LV boards', title: 'Draw every board' } : r)) : rows;
  }, [project, frontPart, selBoard, hasMv, diagramMode]);
  // The MV tab draws no circuits and no sub-boards: picking one (panel tree, Check, Find) shows it on LV.
  const offMv = panel === 'feeder' ? !!selectedFeeder : !!board?.upstreamId;
  useEffect(() => { if (offMv) setDiagramModeState((m) => (m === 'mv' ? 'system' : m)); }, [panel, selected, board?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- on a new pick only, so the MV tab can be opened with one selected

  // Engine results are used only while they match the current project and
  // the chosen source; any edit falls back to the instant built-in values.
  const engineFresh = !!engineRun && engineRun.project === project && engineRun.results.engineId === resultSource;
  const labelsShown = view === 'design' || view === 'drawings' || view === 'drawing-register';
  const annotations = useMemo(
    () => (labelsShown ? buildAnnotations(calcProject, allResults, engineFresh ? engineRun!.results : undefined) : NO_LABELS),
    [labelsShown, calcProject, allResults, engineFresh, engineRun]
  );
  // Generator mode: the SLD shows the network as it runs on the standby
  // generators (built-in engine only).
  const hasGenerator = project.boards.some((b) => b.standby);
  const onGenerator = supply === 'generator' && hasGenerator;
  // Transformer outage: a main board with a bus tie to another, or with a standby transformer.
  const tiedRoots = [...new Set([...(project.ties ?? []).flatMap((t) => [t.a, t.b]), ...(project.standbyTxs ?? []).flatMap((s) => s.boards)])]
    .filter((id) => project.boards.some((b) => b.id === id && !b.upstreamId && b.sourceKva));
  const outageId = supply.startsWith('outage:') && tiedRoots.includes(supply.slice(7)) ? supply.slice(7) : undefined;
  const genScenario = useMemo(
    () => (onGenerator ? generatorScenario(calcProject) : outageId ? transformerOutage(calcProject, outageId) : undefined),
    [calcProject, onGenerator, outageId]
  );
  const genResults = useMemo(() => (genScenario ? evaluateProject(genScenario.project) : undefined), [genScenario]);
  const genAnnotations = useMemo(() => (genScenario && genResults ? buildAnnotations(genScenario.project, genResults) : undefined), [genScenario, genResults]);

  // The selected feeder's breaker chain, highlighted on the SLD.
  const chain = useMemo(() => {
    if (panel !== 'feeder' || !selectedFeeder) return undefined;
    const m = new Map<string, Status>();
    const f = calcProject.feeders.find((x) => x.id === selectedFeeder.id);
    if (!f) return undefined;
    for (const r of discriminationChain(calcProject, f)) {
      m.set(r.upstream.id, r.status);
      if (!m.has(r.downstream.id)) m.set(r.downstream.id, r.status);
    }
    return m;
  }, [calcProject, panel, selectedFeeder]);

  const resultsNote = (() => {
    if (onGenerator) return { text: 'Generator supply — built-in results; fault levels from the generators’ X″d (15 %)', cls: 'warn' };
    if (outageId) return { text: `Transformer of ${outageId} out — built-in results with ${standbyFor(project, outageId) ? `standby transformer ${standbyFor(project, outageId)!.id} feeding it` : 'the bus tie closed'}`, cls: 'warn' };
    const name = EXTERNAL_ENGINES.find((e) => e.id === resultSource)?.name;
    if (resultSource === 'builtin') return { text: 'Built-in estimate — bus voltages from the main busbar' };
    if (simRunning) return { text: `Running ${name}…` };
    if (simError) return { text: simError, cls: 'bad' };
    if (engineFresh) return { text: `${name} results (transformer drop included)`, cls: 'ok' };
    if (engineRun?.results.engineId === resultSource) return { text: 'Project changed — showing built-in values; run again', cls: 'warn' };
    return { text: 'Showing built-in values until you run the simulation', cls: 'warn' };
  })();

  async function runSimulation() {
    const engine = EXTERNAL_ENGINES.find((e) => e.id === resultSource);
    if (!engine) return;
    setSimRunning(true);
    setSimError('');
    try {
      const snapshot = project;
      setEngineRun({ project: snapshot, results: await engine.run(snapshot) });
    } catch (e) {
      setSimError(e instanceof Error ? e.message : String(e));
    } finally {
      setSimRunning(false);
    }
  }

  useEffect(() => {
    refreshList();
    readRecoveries().then(setRecoveries);
    if (!hasBridge) return;
    window.lvds.settings.get().then((s) => setProjectsFolder(s.projectsFolder));
  }, []);

  // Recovery copy of unsaved work, every few minutes (Profile & preferences).
  // Paused while a recovered copy is waiting to be restored or discarded.
  useEffect(() => {
    const min = prefs.app.autosaveMin;
    if (!min) return;
    const t = setInterval(() => {
      const { project: p, saved: s, currentFile: f, recoveries: pending } = live.current;
      // Not while a recovered copy of this same project is still waiting to be restored or discarded.
      // Nor when the copy written last time is still this project (no edit since): the whole project is written each time.
      if (p !== s && !pending.some((r) => r.projectId === p.id) && !recoveryIsCurrent(p)) writeRecovery({ file: f, at: Date.now(), project: p });
    }, min * 60000);
    return () => clearInterval(t);
  }, [prefs.app.autosaveMin]);

  // Closing the window (or reloading) with unsaved changes: keep a recovery
  // copy and ask first.
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      const { project: p, saved: s, currentFile: f, recoveries: pending } = live.current;
      if (p === s) return;
      if (!pending.some((r) => r.projectId === p.id)) writeRecovery({ file: f, at: Date.now(), project: p });
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);
  // A crash takes this component down, and with it what the effect above would keep on closing.
  useEffect(() => setCrashKeeper(() => keepUnsavedWork(live.current)), []);

  useEffect(() => {
    document.title = `${dirty ? '● ' : ''}${project.name} — LV Design Studio v${__APP_VERSION__}`;
  }, [dirty, project.name]);

  // Back in the window: did the open project's file change meanwhile (another computer, a sync, another program)?
  useEffect(() => {
    if (!hasBridge) return;
    const check = async () => {
      const { currentFile: f } = live.current;
      const known = fileStamp.current;
      if (!f || !known) return;
      const now = await statProject(f);
      if (now === undefined) return;
      if (now === null) setExternal('missing');
      else if (now.hash !== known.hash) setExternal('changed');
    };
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, []);

  /** The file on disk next to what is open: the same review as a save conflict. */
  async function reviewDiskChanges() {
    const f = currentFile;
    if (!f) return;
    try {
      const r = await loadProjectStamped(f);
      setConflict({ file: f, mine: project, disk: r.project, diskStamp: r.stamp });
    } catch (e) { setStatus(`Could not read ${f}: ${e instanceof Error ? e.message : String(e)}`); }
  }

  async function reloadFromDisk(file: string) {
    try {
      const { project: p, stamp } = await loadProjectStamped(file);
      loadIntoApp(p, file, `Loaded the version of ${p.name} on disk`, stamp);
    } catch (e) { setStatus(`Could not open ${file}: ${e instanceof Error ? e.message : String(e)}`); }
  }

  /** Conflict dialog: take the file on disk, and keep what is open here as recoverable work. */
  async function useDiskVersion() {
    const c = conflict;
    if (!c?.disk) return;
    const rec: Recovery = { projectId: project.id, file: c.file, at: Date.now(), project };
    if (project.id && await writeRecovery(rec)) setRecoveries((l) => [rec, ...l.filter((x) => x.projectId !== rec.projectId)]);
    loadIntoApp(c.disk, c.file, `Loaded the version on disk — your unsaved version is kept as recoverable work`, c.diskStamp);
  }

  async function compareFiles(file: string, other: string) {
    try {
      const [a, b] = await Promise.all([loadProject(file), loadProject(other)]);
      setCompare({ aName: file, bName: other, a, b });
    } catch (e) { setStatus(`Could not compare: ${e instanceof Error ? e.message : String(e)}`); }
  }

  async function restoreRecovery() {
    const r = recovery;
    if (!r) return;
    // The file's baseline: what it is now — or, when it was saved again after this copy was made, a stamp that
    // can never match, so the first save asks what to do instead of overwriting.
    const now = r.file ? await statProject(r.file) : undefined;
    const stamp = r.file ? (r.fileChangedSince ? { mtimeMs: 0, size: 0, hash: 'file-changed-after-recovery-copy' } : now) : undefined;
    loadIntoApp(r.project, r.file, `Restored your unsaved work from ${whenText(r.at)}${r.fileChangedSince ? ' — the file was saved again since; saving will ask what to do' : ' — save it to keep it'}`, stamp);
    setSaved(null); // restored work is unsaved
    setRecoveries((list) => list.filter((x) => x !== r));
  }

  // When another board opens, select its first circuit unless the selection is already on it.
  // Only on a board change: picking or clearing a circuit on the same board must not re-select one.
  const lastBoardId = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (board?.id === lastBoardId.current) return;
    lastBoardId.current = board?.id;
    if (!board) return;
    if (!boardResults.find((r) => r.feeder.id === selected)) {
      setSelected(boardResults[0]?.feeder.id ?? null);
    }
  }, [board, boardResults, selected]);

  function selectFeeder(id: string) {
    const f = project.feeders.find((x) => x.id === id);
    if (!f) return;
    setSelected(id);
    setActiveBoardId(f.boardId);
    setPanel('feeder');
    setInspTab('properties');
  }

  function selectBoard(id: string) {
    setActiveBoardId(id);
    setPanel('board');
    setInspTab('properties');
  }

  /** Opens a view, a board or a circuit: the Assistant's go-to rows, and go_to over the live link. */
  function goTo(go: { panel?: string; circuit?: string; view?: GotoView }) {
    if (go.view === 'schedule') { if (go.panel) setActiveBoardId(go.panel); setView('load-schedule'); return; }
    if (go.view === 'sld') { setView('design'); setDiagramMode('system'); if (go.panel) selectBoard(go.panel); return; }
    if (go.view === 'documents') { setView('modifications'); return; }
    if (go.view === 'boq') { setView('boq'); return; }
    if (go.view === 'cad') { setView('cad'); return; }
    if (go.view === 'settings') { setShowSettings(true); return; }
    if (go.panel && go.circuit) { setView('design'); setSheetTab(null); selectFeeder(go.circuit); setSldFocus({ kind: 'feeder', id: go.circuit, n: Date.now() }); return; }
    if (go.panel) { setView('design'); setSheetTab(null); selectBoard(go.panel); setSldFocus({ kind: 'board', id: go.panel, n: Date.now() }); }
  }

  /** Design CAD's right-click menus: a board's load schedule, the SLD at a circuit or board, the board's own diagram,
   * the riser, the cable schedule of a board, or the ELV page. */
  function showFromCad(s: CadShow) {
    if (cadWinRef.current) window.focus(); // the page asked for is in this window
    if (s.to === 'load-schedule') { if (s.board) setActiveBoardId(s.board); setView('load-schedule'); return; }
    if (s.to === 'cable-schedule') { setFocus(s.board ?? null); setView('cable-schedule'); return; }
    if (s.to === 'cable-tray') { setView('cable-tray'); return; }
    if (s.to === 'elv') { setView('elv'); return; }
    if (s.to === 'drawing-register') { setView('drawing-register'); return; }
    setView('design');
    setDiagramMode(s.to === 'board' ? 'board' : s.to === 'riser' ? 'riser' : 'system');
    if (s.feeder) selectFeeder(s.feeder); else if (s.board) selectBoard(s.board);
  }

  /** Show on plan: the selected board or circuit on its floor plan in Design CAD, or why it is not on one. */
  function showOnPlan(of?: { board?: string; feeder?: string }) {
    const t = planTarget(project, of ?? (panel === 'feeder' && selected ? { feeder: selected } : board ? { board: board.id } : {}));
    if (typeof t === 'string') { setStatus(t); return; }
    cadDo((x) => x.showOnPlan(t));
  }

  function updateBoard(b: Board) {
    setProject((prev) => ({ ...prev, boards: withGeneratorInStep(prev.boards.map((x) => (x.id === b.id ? b : x)), b.id) }));
  }

  function refreshList() {
    listProjects().then(setProjectList).catch(() => setProjectList([]));
    listTrash().then(setTrashList).catch(() => setTrashList([]));
  }

  /** Saves the open project (Ctrl+S); with a name, as a new project file (Save as: its own project,
   * with the current one left as it was last saved). A file that someone else changed since it was opened
   * is not overwritten: the conflict dialog asks (force = the user chose to overwrite). Resolves to false
   * when it couldn't be saved. */
  async function saveProject(asName?: string, force = false): Promise<boolean> {
    if (readOnly && !asName) {
      setStatus(`Not saved: ${readOnly} Use Save as to keep your own copy.`);
      setSaveState({ kind: 'failed', msg: readOnly });
      return false;
    }
    const named = asName ? copyProject(project, 'save-as', asName, prefs.profile.name) : project;
    const toSave = { ...named, updatedAt: new Date().toISOString(), updatedBy: prefs.profile.name || named.updatedBy };
    setSaveState({ kind: 'saving' });
    try {
      const out = await saveProjectFile(asName ? undefined : currentFile, toSave, { expected: asName ? undefined : fileStamp.current, force });
      if (out.conflict) {
        const disk = await loadProjectStamped(out.file).then((r) => r.project).catch(() => null);
        setConflict({ file: out.file, mine: project, disk, diskStamp: out.disk });
        setSaveState({ kind: 'idle' });
        setStatus('Not saved — the file changed on disk. Choose what to keep.');
        return false;
      }
      if (named !== project) setProject(named, { step: true });
      setSaved(named);
      setCurrentFile(out.file);
      fileStamp.current = out.stamp;
      setExternal(null);
      setReadOnly(null);
      setRecent(touchRecent(out.file));
      void clearRecovery(project.id);
      void clearRecovery(named.id);
      setSaveState({ kind: 'idle' });
      const savedMsg = `Saved ${named.name} · ${fmtTime(new Date())}`;
      setStatus(savedMsg);
      void copyProjectFileToFolder(named, out.file).then((m) => { if (m) setStatus(`${savedMsg} — ${m}`); });
      refreshList();
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setSaveState({ kind: 'failed', msg });
      setStatus(`Not saved: ${msg}`);
      return false;
    }
  }

  /** Runs `then` now, or after asking about unsaved changes. */
  function guard(action: string, then: () => void) {
    if (!dirty) return then();
    setAsk({ action, then });
  }

  function loadIntoApp(p: Project, file: string | undefined, message: string, stamp?: FileStamp | null) {
    // A file without the structure the app needs is not opened (the current project stays as it is).
    try { checkProjectShape(p, file ?? 'The file'); } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatus(msg);
      void tell('This file can’t be opened', msg);
      return;
    }
    // Older files get an id and version here; opening alone never counts as an unsaved change.
    const opened = normalised(p, file);
    history.load(opened);
    cadS.projectOpened(opened.id);
    setSaved(opened);
    fileStamp.current = file ? stamp : undefined;
    setExternal(null);
    setConflict(null);
    setSaveState({ kind: 'idle' });
    const drawnWorkMissing = planLinkOf(p); // its drawn work file could not be read (model/planPackage)
    setReadOnly(isFutureSchema(p) ? 'This project was saved by a newer version of LV Design Studio, so it is open read-only.' : drawnWorkMissing ? planMissingNote(drawnWorkMissing) : null);
    setRun(runCalculations(opened)); // results for the project as opened
    // Presets saved with the project join this computer's presets.
    if (p.feederPresets?.length) {
      const m = mergePresets(loadUserPresets(), p.feederPresets);
      if (m.added) { setUserPresets(m.list); saveUserPresets(m.list); }
    }
    setCurrentFile(file);
    setActiveBoardId(p.boards[0]?.id ?? '');
    setCreatedPanelIds([]);
    setAssistantOpen(false);
    setAssistantInitial(undefined);
    setAssistantGhost(undefined);
    setSelected(null);
    setStatus(isFutureSchema(p) ? `${message} — read-only (saved by a newer version)` : drawnWorkMissing ? `${message} — read-only (drawn work missing)` : message);
    setView('dashboard'); // a project opens on its dashboard
  }

  /** Open project…: the desktop file picker; in the browser, the list below. */
  async function pickAndOpen() {
    if (!hasBridge) {
      try {
        const r = await chooseProjectFile();
        if (r) guard('opening another project', () => loadIntoApp(r.project, undefined, `Opened ${r.name} — saved in this browser when you press Save; Download file keeps a copy on your computer`));
      } catch (e) { setStatus(`Could not open the file: ${e instanceof Error ? e.message : String(e)}`); }
      return;
    }
    try {
      openPicked(await pickProject());
    } catch (e) {
      setStatus(`Could not open the project: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Design CAD from the start screen: on the open project, or on a blank one while only the start-up sample is loaded. */
  function onWorkingProject(then: () => void) {
    if (project.id === opening.id && !currentFile && !dirty) loadIntoApp(applyDefaults(applyParameters(newProject('Untitled project'), db), prefs), undefined, 'New project — Save gives it a name');
    then();
  }

  /** A file dropped on the start screen: a project opens as from Open project…, a DWG / DXF plan opens in Design CAD. */
  async function openDropped(f: File) {
    const plan = /\.(dwg|dxf)$/i.test(f.name);
    if (!plan && !/\.(lvds|json)$/i.test(f.name)) { setStatus(`${f.name} was not opened: drop a project (.lvds) or a DWG / DXF floor plan.`); return; }
    try {
      const desktop = window.lvds?.projects?.openDropped;
      if (plan) onWorkingProject(() => undefined);
      if (desktop) { if (!await desktop(f)) setStatus(`${f.name} could not be opened from there. Use Open project… instead.`); return; }
      if (plan) {
        const v = await openDrawing(f.name, new Uint8Array(await f.arrayBuffer()));
        cadRef.current.open(v);
        setViewRef.current('cad');
        setStatus(`${v.file} opened`);
        return;
      }
      const r = await readProjectFile(f);
      openPicked({ data: r.project, from: r.name });
    } catch (e) { setStatus(`Could not open ${f.name}: ${e instanceof Error ? e.message : String(e)}`); }
  }

  /** What Open project… chose, or a .lvds opened from Finder / Explorer: a file in the projects folder, or a project from elsewhere. */
  function openPicked(r: { file?: string; data?: Project; from?: string } | null) {
    if (!r) return;
    if (r.file) return openProject(r.file);
    if (r.data) guard('opening another project', () => { loadIntoApp(r.data!, undefined, `Opened ${r.data!.name} from ${r.from} — Save keeps it in the projects folder`); });
  }
  const openPickedRef = useRef(openPicked);
  openPickedRef.current = openPicked;
  useEffect(() => {
    const projects = window.lvds?.projects;
    if (!projects?.takePending) return;
    const take = () => void takePendingProject().then((r) => openPickedRef.current(r))
      .catch((e: unknown) => setStatus(`Could not open the project: ${e instanceof Error ? e.message : String(e)}`));
    take();
    return projects.onPending?.(take);
  }, []);

  /** Export JSON…: a plain .json copy of the project as it is now. */
  async function exportJson() {
    try {
      const m = await saveText(`${safeFileName(project.name || 'project')}.json`, JSON.stringify(project, null, 2), 'JSON', 'json', { output: 'projectJson' });
      if (m) setStatus(m);
    } catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
  }

  function openProject(file: string) {
    if (file === currentFile && !dirty) { setView('dashboard'); return; } // the project's Overview, like any opened project
    guard('opening another project', async () => {
      try {
        const { project: p, stamp } = await loadProjectStamped(file);
        loadIntoApp(p, file, `Opened ${p.name}`, stamp);
        setRecent(touchRecent(file));
      } catch (e) {
        setStatus(`Could not open ${file}: ${e instanceof Error ? e.message : String(e)}`);
        refreshList();
      }
    });
  }

  function saveAs(initial = `${project.name} (copy)`) {
    setNameAsk({ title: 'Save as a new project', note: 'A new project with its own identity (revision history is kept); the current one stays as it was last saved.', initial, okLabel: 'Save', then: (n) => saveProject(n) });
  }

  /** Turn into full project → Keep a copy: the study as it is now, saved as its own project beside this one. */
  async function keepStudyCopy(study: Project) {
    const copy = copyProject(study, 'save-as', `${study.name} (study)`, prefs.profile.name);
    await saveProjectFile(undefined, copy);
    refreshList();
    setStatus(`Kept “${copy.name}” as the short circuit study`);
  }

  function duplicateFile(file: string) {
    const m = projectList.find((x) => x.file === file);
    setNameAsk({
      title: 'Duplicate project',
      note: 'A copy to start a similar job: a new project with its own identity. Its revision history and transmittals are not copied, and its status starts at Design.',
      initial: `${m?.name ?? 'Project'} (copy)`,
      okLabel: 'Create copy',
      then: async (name) => {
        try {
          const p = await loadProject(file);
          await saveProjectFile(undefined, copyProject(migrateProject(p, file), 'duplicate', name, prefs.profile.name));
          refreshList();
          setStatus(`Created “${name}” — it’s in the projects list`);
        } catch (e) {
          setStatus(`Not copied: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    });
  }

  async function deleteFile(file: string) {
    const m = projectList.find((x) => x.file === file);
    if (!(await askUser({ title: `Delete the project “${m?.name ?? file}”?`, message: 'It moves to the trash and can be restored for 30 days.', confirmLabel: 'Move to trash', danger: true }))) return;
    try {
      await deleteProjectFile(file);
      setRecent(touchRecent(file, true));
      if (file === currentFile) { setCurrentFile(undefined); setSaved(null); } // still open, now unsaved
      setStatus(`Moved ${m?.name ?? file} to the trash — Projects → Trash restores it for 30 days`);
    } catch (e) {
      setStatus(`Not deleted: ${e instanceof Error ? e.message : String(e)}`);
    }
    refreshList();
  }

  /** Changes some details of a project file — the open one through the app's own state (and save), another one by
   * reading it fresh, changing it and saving with the changed-on-disk check. */
  async function patchProjectFile(file: string, change: (p: Project) => Project, what: string) {
    const changedOnDisk = () => setStatus(`${what} not saved — the file changed on disk. Open the project and save to review the differences.`);
    try {
      if (file === currentFile) {
        const next = change(project);
        setProject(next, { step: true });
        if (dirty) { setStatus(`${what} changed — save the project to keep it`); return; }
        const out = await saveProjectFile(file, { ...next, updatedAt: new Date().toISOString(), updatedBy: prefs.profile.name || next.updatedBy }, { expected: fileStamp.current });
        if (out.conflict) { changedOnDisk(); return; }
        fileStamp.current = out.stamp;
        setSaved(next);
      } else {
        const { project: p, stamp } = await loadProjectStamped(file);
        const out = await saveProjectFile(file, { ...change(p), updatedAt: new Date().toISOString(), updatedBy: prefs.profile.name || p.updatedBy }, { expected: stamp });
        if (out.conflict) { changedOnDisk(); return; }
      }
      refreshList();
    } catch (e) {
      setStatus(`${what} not saved: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const setFileStatus = (file: string, st: ProjectStatus) => patchProjectFile(file, (p) => ({ ...p, status: st }), 'Status');
  const archiveFile = (file: string, archived: boolean) => patchProjectFile(file, (p) => withArchived(p, archived), archived ? 'Archive' : 'Restore from archive');

  async function openDetails(file: string) {
    try {
      const p = file === currentFile ? project : (await loadProjectStamped(file)).project;
      setDetailsFor({ file, project: p });
    } catch (e) { setStatus(`Could not open the details: ${e instanceof Error ? e.message : String(e)}`); }
  }

  async function restoreFromTrash(trashFile: string) {
    try {
      const file = await restoreProject(trashFile);
      setStatus(`Restored ${file}`);
    } catch (e) { setStatus(`Not restored: ${e instanceof Error ? e.message : String(e)}`); }
    refreshList();
  }

  async function emptyTheTrash() {
    if (!(await askUser({ title: `Delete the ${trashList.length} project${trashList.length === 1 ? '' : 's'} in the trash for good?`, message: 'This cannot be undone.', confirmLabel: 'Empty trash', danger: true }))) return;
    await emptyTrash();
    refreshList();
  }

  function savePreferences(p: Preferences) {
    setPrefs(p);
    setShowPrefs(false);
    setStatus(savePrefs(p) ? 'Preferences saved' : 'Preferences could not be stored on this computer (is the logo very large?)');
  }

  async function chooseFolder() {
    if (!hasBridge) return;
    const s = await window.lvds.settings.chooseProjectsFolder();
    setProjectsFolder(s.projectsFolder);
    refreshList();
    initDatabase(); // the database folder lives inside the projects folder
  }

  async function exportOpenDss() {
    const { script, warnings } = exportDss(project);
    const warnNote = warnings.length ? ` — ${warnings.length} warning(s): ${warnings.join(' ')}` : '';
    const m = await saveText(`${safeFileName(project.name)}.dss`, script, 'OpenDSS script', 'dss', { output: 'openDss' });
    if (m) setStatus(`${m}${warnNote}`);
  }

  /** New project: the wizard (role, parties, scope, deliverables) or Quick create from the name alone. */
  function startNewProject() {
    guard('starting a new project', () => setWizard(true));
  }

  /** The Load schedule tab's Open in my format: the panel as a sheet in the project's format for its category, in Sheets. */
  function openBoardSheet(boardId: string) {
    const r = boardSheet(project, boardId);
    if (!r) { setStatus('Choose a format for this panel in Sheets → My formats first.'); return; }
    if (r.project !== project) setProject(r.project, { step: true });
    setSheetToOpen(r.sheetId);
    setView('sheets');
    setStatus(`Opened ${boardId} in Sheets.`);
  }

  function createProject(name: string, brief?: ProjectBrief, template?: SetupTemplate, reference?: DesignReference, formats?: Partial<Record<PanelCategory, ScheduleFormat>>, folder?: FolderChoice, projectNo?: string, start?: StartChoice) {
    setWizard(false);
    // Your Parameters.xlsx defaults, then your profile's defaults and details, then a setup template,
    // then the authority's rule set chosen in the wizard, then the brief.
    const base0 = applyDefaults(applyParameters(newProject(name), db), prefs);
    const base1 = template ? applyTemplateSystem(base0, template) : base0;
    const base = reference ? applyReference(base1, reference) : base1;
    const briefed0 = brief ? applyBrief(base, brief) : base;
    const briefed = projectNo ? { ...briefed0, info: { ...briefed0.info, projectNo } } : briefed0;
    // The project keeps its own copy of the folder template; where the folder is stays on this computer.
    const made = folder ? { ...briefed, folder: projectFolderOf(folder.template) } : briefed;
    const started = applyStartLevel(made, start ?? DEFAULT_START);
    const opensMv = !!start && startOpensMv(start);
    const mvHint = ' Enter the MV supply and the RMUs here.';
    loadIntoApp(PANEL_CATEGORIES.reduce((p, c) => withProjectFormat(p, c.key, formats?.[c.key]), started), undefined, opensMv ? `New project — not saved yet.${mvHint}` : 'New project — not saved yet');
    if (opensMv) setView('mv-side');
    const disk = folderDisk();
    if (folder && disk && choiceReady(folder, disk)) {
      createChosenFolders(disk, made.id, folder, folderVars(made), folderBuildings(made, folder.template))
        .then((m) => setStatus(`New project, not saved yet. ${m}${opensMv ? mvHint : ''}`))
        .catch((e: unknown) => setStatus(`New project, not saved yet. The project folder was not made: ${e instanceof Error ? e.message : String(e)}${opensMv ? mvHint : ''}`));
    }
  }

  /** Quick study: the project of the dialog's choices (no client, scope, deliverables or folder), saved at once and opened on the SLD. */
  function createQuickStudy(spec: QuickStudySpec) {
    guard('starting a quick study', () => { void (async () => {
      try {
        const from = spec.start !== 'copy' ? undefined : spec.copyFrom ? (await loadProjectStamped(spec.copyFrom)).project : project;
        const base = applyDefaults(applyParameters(newProject(spec.name), db), prefs);
        const made = buildQuickStudy(base, spec, from);
        const toSave = { ...made, updatedAt: new Date().toISOString(), updatedBy: prefs.profile.name || made.updatedBy };
        const out = await saveProjectFile(undefined, toSave);
        if (out.conflict) throw new Error('a file with that name changed on disk');
        loadIntoApp(toSave, out.file, `Quick study ${toSave.name} · saved`, out.stamp);
        setRecent(touchRecent(out.file));
        refreshList();
        setView('design');
      } catch (e) {
        setStatus(`The quick study was not made: ${e instanceof Error ? e.message : String(e)}`);
      }
    })(); });
  }

  function saveFeeder(f: Feeder, level?: { boardId: string; voltageV: number | undefined }) {
    setProject((prev) => {
      const exists = prev.feeders.some((x) => x.id === f.id);
      const feeders = exists ? prev.feeders.map((x) => (x.id === f.id ? f : x)) : [...prev.feeders, f];
      const next = { ...prev, feeders };
      return level ? setLevelVoltage(next, level.boardId, level.voltageV) : next; // a short circuit study's in-line transformer sets the voltage of the board below
    });
    setSelected(f.id);
    setShowFeederForm(null);
  }

  function openAddFeeder(preset: Partial<Feeder>) {
    setView('design');
    setFeederPreset(preset);
    setShowFeederForm('new');
  }

  /** The main board (with the transformer) that supplies the selected board. */
  const mainOfSelected = () => {
    let b: Board | undefined = board;
    for (let i = 0; b?.upstreamId && i < 50; i++) { const up: string = b.upstreamId; b = project.boards.find((x) => x.id === up); }
    return b ?? project.boards.find((x) => !x.upstreamId);
  };

  async function confirmDeleteSelected() {
    if (panel === 'feeder' && selectedFeeder) { await confirmDeleteFeeder(selectedFeeder.id); return; }
    if (board) await confirmRemoveBoard(board.id);
  }
  /** Deletes a board and everything below it, after asking. */
  async function confirmRemoveBoard(id: string) {
    if (await askUser({ title: `Delete ${id} and everything fed from it?`, confirmLabel: `Delete ${id}`, danger: true })) removeBoard(id);
  }

  /** Add upstream board… on a first board: asks for the board type and reference (or confirms the transformer), then one undo step; on the Board tab (`stay`) the view stays on that board. */
  async function addUpstream(id: string, stay?: string) {
    const plan = upstreamPlan(project, id);
    const message = <>{plan.lines.map((l) => <p key={l}>{l}</p>)}</>;
    if (plan.transformer) {
      if (await askUser({ title: plan.title, message, confirmLabel: 'Add transformer' })) showResult(stayOnBoardAfter(addUpstreamBoard(project, id), stay));
      return;
    }
    const a = await askForm({ title: plan.title, message, fields: [{ key: 'kind', label: 'Board type', initial: plan.kind, options: FEEDING_KINDS, required: true }, { key: 'id', label: 'Reference', initial: plan.id, required: true }], confirmLabel: 'Add board' });
    if (!a) return;
    const kind = a.kind as BoardKind, ref = a.id.trim();
    // A reference left as the suggested <type>-n while the type changed is suggested again for the new type.
    const generated = ref === plan.id && kind !== plan.kind && new RegExp(`^${plan.kind}-\\d+$`).test(ref);
    showResult(stayOnBoardAfter(addUpstreamBoard(project, id, { kind, ...(generated ? {} : { id: ref }) }), stay));
  }
  /** Add transformer and main board on an RMU (start at the 11 kV side): asks first when the RMU is full and would grow (RRT → RRTT), else adds at once; one undo step. */
  async function addTxOnRmu(name: string) {
    const plan = rmuAddPlan(project, name);
    if (plan.blocked) { setStatus(plan.blocked); return; }
    if (plan.grow && !(await askUser({ title: plan.title, message: <>{plan.lines.map((l) => <p key={l}>{l}</p>)}</>, confirmLabel: 'Add transformer' }))) return;
    showResult(addTransformerOnRmu(project, name));
  }
  /** Connect to… on a first board: asks first only when values given for its supply would be removed. */
  async function connectToBoard(id: string, to: string) {
    const plan = connectPlan(project, id, to);
    if (plan.loses && !(await askUser({ title: plan.title, message: <>{plan.lines.map((l) => <p key={l}>{l}</p>)}</>, confirmLabel: 'Connect' }))) return;
    showResult(connectTo(project, id, to));
  }

  function editFeeder(id: string) {
    selectFeeder(id);
    setShowFeederForm('edit');
  }

  function saveBoardEdit(b: Board) {
    updateBoard(b);
    setEditBoardId(null);
  }

  function saveRmuEdit(from: string, draft: Rmu): string | undefined {
    const r = saveRmu(project, from, draft);
    if (r.problem) { setStatus(r.problem); return r.problem; }
    if (r.project !== project) {
      setProject(r.project, { step: true });
      if (r.name !== from) {
        for (const set of [setSldShow, setNetShow]) set((v) => (v.part.kind === 'rmu' && v.part.name === from ? { ...v, part: { kind: 'rmu', name: r.name } } : v));
      }
      setStatus(withAlternates(project, r.project, r.name !== from ? `Updated RMU ${from} → ${r.name} (undo with ⌘Z)` : `Updated ${r.name} (undo with ⌘Z)`));
    }
    setEditRmuName(null);
    return undefined;
  }

  function removeBoard(id: string) {
    try {
      const next = deleteBoard(project, id);
      setProject(next);
      setEditBoardId(null);
      // Deleting another board from the Board tab (its menu) leaves the view on the board shown.
      const kept = view === 'design' && diagramMode === 'board' ? next.boards.find((b) => b.id === activeBoardId) : undefined;
      const main = kept ?? next.boards.find((b) => !b.upstreamId) ?? next.boards[0];
      if (main) selectBoard(main.id);
      setStatus(`Deleted ${id}`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    }
  }

  function deleteFeeder(id: string) {
    setProject((prev) => ({ ...prev, feeders: prev.feeders.filter((x) => x.id !== id) }));
    setSelected(null);
    setShowFeederForm(null);
  }

  // Study changes made from a page whose results are out of date would act
  // on the last-run copy of the project: ask for a run first.
  const blocked = () => setStatus('Results are out of date — run the calculations first (F5), then apply');

  /** An item from the equipment library dropped on the SLD. */
  const [userPresets, setUserPresets] = useState<FeederPreset[]>(loadUserPresets);
  const [sldFull, setSldFull] = useState(false);
  const [editPreset, setEditPreset] = useState<FeederPreset | null>(null);
  function savePresets(next: FeederPreset[], message: string) {
    setUserPresets(next);
    // A copy goes into the project, so the presets travel with it to another PC.
    setProject((p) => ({ ...p, feederPresets: next.length ? next : undefined }));
    setStatus(saveUserPresets(next) ? message : `${message} — but it could not be stored on this computer`);
  }
  function openPresetEditor(p: FeederPreset | null, mode: 'edit' | 'copy') {
    const id = `up-${Date.now().toString(36)}`;
    if (!p) return setEditPreset({ id, name: '', kind: 'load', loadType: 'general', loadName: 'Load', loadKw: 5, powerFactor: 0.9, demandFactor: 1, lengthM: 30 });
    const { builtIn: _b, ...rest } = p;
    setEditPreset(mode === 'copy' ? { ...rest, id, name: `${p.name} (copy)` } : rest);
  }
  async function exportPresets() {
    const m = await saveText('feeder-presets.json', presetsFile(userPresets), 'Feeder presets', 'json', { output: 'feederPresets' });
    if (m) setStatus(`${m} — import it on another PC from My presets`);
  }
  function importPresets(text: string) {
    const arr = readPresetsFile(text);
    if (!arr) return setStatus('That file is not a feeder presets file');
    const { list, added, updated } = mergePresets(userPresets, arr);
    savePresets(list, `Imported presets: ${added} new, ${updated} updated`);
  }
  /** What the ⌘K palette offers: boards, drawing sheets, pages and commands. */
  function commands(): Command[] {
    const design = () => setView('design');
    const out: Command[] = [];
    const cmd = (label: string, run: () => void, keys?: string, hint?: string) => out.push({ id: `c:${label}`, group: 'Commands', label, run, keys, hint });
    const mod = MOD;
    cmd('Run calculations', runNow, 'F5', 'network studies');
    cmd('Save', () => { void saveProject(); }, `${mod}S`);
    cmd('Save as…', () => saveAs(), `⇧${mod}S`);
    cmd('Export JSON…', () => { void exportJson(); }, undefined, 'plain json copy scripts other programs');
    cmd('Export anonymized sample…', () => setShowAnonymized(true), undefined, 'share privacy anonymous issue report');
    cmd('Undo', () => history.undo(), `${mod}Z`);
    cmd('Redo', () => history.redo(), `⇧${mod}Z`);
    cmd('Add a board…', () => { design(); setBoardPreset(undefined); setShowBoardForm(true); });
    if (board) cmd(`Add a feeder on ${board.id}…`, () => { design(); openAddFeeder({}); }, undefined, 'circuit load');
    cmd('Export the SLD…', () => { design(); showDiagram(); setShowExport(true); }, undefined, 'PDF DXF SVG');
    cmd('Loads from CAD floor plan…', () => setShowCadLoads(true), undefined, 'Design CAD DWG DXF blocks fixtures count CCT');
    const cadTool = (t: Parameters<typeof cadS.setTool>[0]) => { cadS.setTool(t); setView('cad'); };
    cmd('Design CAD…', () => setView('cad'), undefined, 'floor plan open DWG DXF architect plan CAD drawing measure');
    cmd('Open drawing in Design CAD…', () => void openCad(), undefined, 'CAD DWG DXF open drawing model space layers snap');
    cmd('New drawing in Design CAD', () => cadDo((x) => x.newDrawing()), undefined, 'CAD DWG DXF new blank drawing NEW QNEW');
    cmd('What\'s new…', showLatestRelease, undefined, 'release notes update changes new features version');
    cmd('Cable routes in Design CAD…', () => cadTool('cable'), undefined, 'Floor plan DWG DXF route measure length cable lengths');
    cmd('Board locations in Design CAD…', () => { cadS.setDevice('db'); cadTool('dev'); }, undefined, 'Floor plan DWG DXF room level position place board');
    cmd('Cable trays in Design CAD…', () => cadTool('tray'), undefined, 'Floor plan DWG DXF cable tray route length fittings');
    cmd('Rooms and areas from Design CAD…', () => cadTool('room'), undefined, 'Floor plan DWG DXF architect layers room area m2 building measure');
    cmd('LV system diagram', () => { design(); setDiagramMode('system'); }, `${mod}1`, 'SLD');
    cmd('MV system diagram', () => { design(); setDiagramMode('mv'); }, `${mod}9`, 'SLD MV overview ring RMU substation transformer');
    if (hasMv) cmd('Entire network diagram', () => { design(); setDiagramMode('network'); }, undefined, 'SLD system diagram whole LV MV');
    cmd('Short circuit diagram', () => { design(); setDiagramMode('shortCircuit'); }, `${mod}6`, 'SLD fault levels cables busbars');
    cmd('Voltage drop diagram', () => { design(); setDiagramMode('voltageDrop'); }, `${mod}7`, 'SLD voltage drop cables busbars limit');
    cmd('Motor starting diagram', () => { design(); setDiagramMode('motorStarting'); }, `${mod}8`, 'SLD motor starting voltage dip busbars motors starter generator');
    cmd('Riser diagram', () => { design(); setDiagramMode('riser'); }, `${mod}4`, 'riser schematic building levels');
    if (board) cmd(`Board diagram — ${board.id}`, () => { design(); setDiagramMode('board'); }, `${mod}2`);
    cmd('Project settings…', () => setShowSettings(true));
    cmd('Keyboard shortcuts', () => setHelpOpen(true), '?', 'help keys');
    for (const b of boardsInSupplyOrder(project)) {
      out.push({ id: `b:${b.id}`, group: 'Boards', label: b.id, hint: b.name && b.name !== b.id ? b.name : undefined, run: () => { design(); setSheetTab(null); selectBoard(b.id); setSldFocus({ kind: 'board', id: b.id, n: Date.now() }); } });
    }
    for (const sh of setOf(project).sheets) {
      out.push({ id: `s:${sh.id}`, group: 'Drawing sheets', label: sh.number, hint: sh.title, run: () => { setSheetTab(sh.id); setView('drawings'); } }); // opens it in Design CAD → Sheets
    }
    for (const [v, label] of PALETTE_PAGES) out.push({ id: `p:${v}`, group: 'Pages', label, run: () => setView(v) });
    return out;
  }

  function saveAsPreset(f: Feeder) {
    // Opens the preset editor (the desktop app has no prompt box) with the feeder's parts.
    const name = f.feedsBoardId ? `${project.boards.find((b) => b.id === f.feedsBoardId)?.kind ?? 'DB'} ${f.breakerRatingA} A` : `${f.name} ${f.loadKw} kW`;
    setEditPreset(presetFromFeeder(project, f, name));
  }

  /** A quick fix of a circuit (its hover card and the SLD menu). */
  function fixFeeder(id: string, patch: Partial<Feeder>, label: string) {
    setProject((p) => ({ ...p, feeders: p.feeders.map((f) => (f.id === id ? { ...f, ...patch } : f)) }), { step: true });
    selectFeeder(id);
    setStatus(`${id}: ${label} (undo with ⌘Z)`);
  }
  /** The cable type of every outgoing way of a board (the Panels tree and the SLD menu); 'auto' = by the load. */
  function setBoardCableType(id: string, t: string) {
    const ids = project.feeders.filter((f) => f.boardId === id && !isScheduleCircuit(f)).map((f) => f.id);
    setProject((p) => ({ ...p, feeders: p.feeders.map((f) => (ids.includes(f.id) ? { ...f, cableType: t === 'auto' ? undefined : t } : f)) }), { step: true });
    setStatus(`${ids.length} cable${ids.length === 1 ? '' : 's'} from ${id}: ${t === 'auto' ? 'automatic type (fire-rated for life safety)' : cableTypeDef(t).label}`);
  }
  /** The incomer of a board has its length checked after a move to another source. */
  function setLengthChecked(id: string) {
    setProject({ ...project, feeders: project.feeders.map((f) => (f.feedsBoardId === id ? { ...f, lengthToCheck: undefined } : f)) }, { step: true });
  }
  /** A bus coupler's operation or rating (its dialog and the SLD menu). */
  function applyTie(id: string, patch: TiePatch) {
    const t = project.ties?.find((x) => x.id === id);
    if (!t) return;
    const closed = patch.closed ?? !!t.closed, ratingA = patch.ratingA ?? t.ratingA, poles = patch.poles ?? t.poles ?? 4, interlock = patch.interlock ?? t.interlock !== false;
    if (closed === !!t.closed && ratingA === t.ratingA && poles === (t.poles ?? 4) && interlock === (t.interlock !== false)) return;
    setProject((p) => updateTie(p, id, { closed, ratingA, poles, interlock }), { step: true });
    setStatus(`${id}: ${ratingA} A ${poles === 3 ? 'TP' : '4P'}, ${closed ? 'normally closed — transformers in parallel' : 'normally open'} (undo with ⌘Z)`);
  }
  async function confirmRemoveTie(id: string) {
    if (!(await askUser({ title: `Remove bus coupler ${id}?`, confirmLabel: 'Remove', danger: true }))) return;
    setProject(removeTie(project, id), { step: true });
    setStatus(`Removed bus coupler ${id}`);
  }
  /** Delete several picked boards and loads: one question, one undo step. */
  async function confirmDeleteMany(items: PickItem[]) {
    const boards = items.filter((x) => x.kind === 'board').length, loads = items.length - boards;
    const what = [loads ? `${loads} load${loads === 1 ? '' : 's'}` : '', boards ? `${boards} board${boards === 1 ? '' : 's'} with everything below ${boards === 1 ? 'it' : 'them'}` : ''].filter(Boolean).join(' and ');
    if (!(await askUser({ title: `Delete ${what}?`, confirmLabel: `Delete ${items.length}`, danger: true }))) return;
    showResult(deleteMany(project, items));
  }
  async function confirmDeleteFeeder(id: string) {
    if (await askUser({ title: `Delete feeder ${id}?`, confirmLabel: 'Delete feeder', danger: true })) deleteFeeder(id);
  }

  const [dropQty, setDropQty] = useState(1);
  function dropItem(item: PaletteItem, target: DropTarget, stay?: string) {
    const r = dropMany(project, item, target, dropQty, db.loads);
    // A component dropped: its new ways remember it, so editing it updates them.
    if (item.kind === 'preset' && item.preset.id.startsWith('cmp-') && r.project !== project) {
      const old = new Set(project.feeders.map((f) => f.id));
      const cid = item.preset.id.slice(4);
      r.project = { ...r.project, feeders: r.project.feeders.map((f) => (!old.has(f.id) && !f.feedsBoardId ? { ...f, componentId: cid } : f)) };
    }
    showResult(r, stay);
  }

  const [editComponent, setEditComponent] = useState<UserComponent | null>(null);
  const componentPresets = useMemo(() => (project.components ?? []).map((c) => componentPreset(project, c)), [project]);
  function saveComponent(c: UserComponent) {
    const list = project.components ?? [];
    const next = { ...project, components: list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c] };
    const s = syncComponent(next, c);
    setProject(s.project, { step: true });
    setEditComponent(null);
    setStatus(`Saved the component “${c.name}”${s.updated ? ` — ${s.updated} cop${s.updated > 1 ? 'ies' : 'y'} on the SLD updated` : ' — drag it from My components onto a busbar'}`);
  }

  /** Something already on the SLD dragged to another busbar or feeder. */
  function moveItem(item: MoveItem, target: DropTarget) {
    showResult(applyMove(project, item, target));
  }

  function showResult(r: DropResult, stay?: string) {
    if (r.project !== project) setProject(r.project, { step: true });
    // On the Board tab the view stays on that board: a new board is shown by its way here.
    const select = stay ? stayOnBoard(r.project, r.select, stay) : r.select;
    if (select?.type === 'board') selectBoard(select.id);
    if (select?.type === 'feeder') {
      setSelected(select.id);
      const f = r.project.feeders.find((x) => x.id === select.id);
      if (f) setActiveBoardId(f.boardId);
      setPanel('feeder');
    }
    // An RMU added on LV is drawn on the MV tab.
    if (diagramMode === 'system' && (r.project.rmus?.length ?? 0) > (project.rmus?.length ?? 0)) setDiagramMode('mv');
    setStatus(r.message);
  }

  /** Delete key on the diagram: the selected feeder, or the selected board
   * with everything below it. */
  function deleteSelection() {
    if (panel === 'feeder' && selectedFeeder) return confirmDeleteSelected();
    if (panel === 'board' && board) void confirmRemoveBoard(board.id);
  }

  /** The SLD's right-click menus: what a row shows (sldMenu.ts) and what it does (components/sld/sldMenuRun.ts). */
  const sldMenuState = (v: { grid: 'lines' | 'dots' | 'off'; detail: 'auto' | 'all'; branch?: string }, part = sldPart): SldMenuState => ({
    project, calcProject, results: allResults, copiedBoard: copiedBoard ?? undefined, copiedLoads, canUndo: history.canUndo, canRedo: history.canRedo,
    layers, colorBy, supply: onGenerator ? 'generator' : outageId ? `outage:${outageId}` : 'normal', hasGenerator, outages: tiedRoots, grid: v.grid, detail: v.detail, branch: v.branch,
    part: part.kind === 'all' ? undefined : partKey(part)
  });
  const sldMenuFor = (mode: DiagramMode) => (t: SldTarget, v: { grid: 'lines' | 'dots' | 'off'; detail: 'auto' | 'all'; branch?: string }) => sldMenu(sldMenuState(v, partOn(mode)), t);
  const sldMenuCtx: SldMenuCtx = {
    project, calcProject, copiedBoard: copiedBoard ?? undefined, copiedLoads,
    status: setStatus, apply: showResult, selectBoard, selectFeeder, editBoard: setEditBoardId, editFeeder, editRmu: setEditRmuName,
    openSchedule: (id) => { setActiveBoardId(id); setView('load-schedule'); },
    openBoardDiagram: () => setDiagramMode('board'),
    addLoad: (id, preset) => { setActiveBoardId(id); openAddFeeder(preset); },
    addBoard: (id) => { setActiveBoardId(id); setBoardPreset(undefined); setShowBoardForm(true); },
    addUpstream: (id) => { void addUpstream(id); },
    addTxOnRmu: (name) => { void addTxOnRmu(name); },
    connectTo: (id, to) => { void connectToBoard(id, to); },
    copyBoard, copyLoad, copyLoads,
    openTogether: setEditTogether,
    deleteMany: (items) => { void confirmDeleteMany(items); },
    pasteBoard: (id) => { setActiveBoardId(id); setPasteTarget(id); },
    repeatBranch: (id) => { setRepeatRoot(id); setPanelsTx(Date.now()); setView('panels'); },
    moveItem, setCableType: setBoardCableType, lengthChecked: setLengthChecked, fixFeeder,
    deleteBoard: (id) => { void confirmRemoveBoard(id); },
    deleteLoad: (id) => { void confirmDeleteFeeder(id); },
    showOnPlan,
    zoomTo: (kind, id) => setSldFocus({ kind, id, n: Date.now() }),
    properties: (kind, id) => { if (kind === 'board') { selectBoard(id); setBoardTab('general'); } else selectFeeder(id); setInspectorShown(Date.now()); },
    txSizing: () => setView('sizing'),
    hvSupply: () => setView('mv-side'),
    dropItem: (item, target) => showResult(dropMany(project, item, target, 1, db.loads)),
    setSupply, toggleLayer: (k) => setLayers({ ...layers, [k]: !layers[k] }), setColorBy,
    exportSld: () => { setView('design'); showDiagram(); setShowExport(true); },
    undo: history.undo, redo: history.redo,
    setTie: applyTie, removeTie: (id) => { void confirmRemoveTie(id); },
    showPart: showPartKey,
    askName: (title, initial) => askText(title, { label: 'Name', initial, required: true, confirmLabel: 'Add' })
  };

  /** The Board tab's menus: the same actions, with the view kept on this board (a sub-board's Edit opens its dialog without switching). */
  const boardTabMenuFor = (t: SldTarget) => sldMenu(sldMenuState({ grid: 'lines', detail: 'auto' }), t, 'board', board.id);
  const boardTabMenuCtx: SldMenuCtx = {
    ...sldMenuCtx,
    apply: (r) => showResult(r, board.id),
    addUpstream: (id) => { void addUpstream(id, board.id); },
    selectBoard: (id) => { if (id === board.id) selectBoard(id); },
    openBoardDiagram: (id) => { selectBoard(id); setDiagramMode('board'); },
    pasteBoard: (id) => { setPasteStay(board.id); setPasteTarget(id); },
    moveItem: (item, target) => showResult(applyMove(project, item, target), board.id)
  };

  // ⌘Z / Ctrl+Z undo, ⇧⌘Z / Ctrl+Y redo, Delete on the diagram. Typing in a
  // field or a sheet keeps its own undo and delete.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A key in Design CAD's own window acts as on the Design CAD page, one in an SLD tab's window as on the Design page.
      const inCadWin = (!!cadWin && isFromWin(e, cadWin)) || (!!planWin && isFromWin(e, planWin)); // either Design CAD window
      const inSldWin = !!sldWin && isFromWin(e, sldWin.win);
      const here: MainView = inCadWin ? 'cad' : inSldWin ? 'design' : view;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && here !== 'projects') {
        // Command palette, from anywhere (also while typing).
        e.preventDefault();
        if (inCadWin || inSldWin) window.focus();
        setHelpOpen(false);
        setPaletteOpen((o) => !o);
        return;
      }
      if (e.key === 'F5') {
        // Run the network studies, from anywhere (also while typing).
        e.preventDefault();
        runNow();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        // Save / Save as, from anywhere (also while typing).
        e.preventDefault();
        if (e.shiftKey) saveAs();
        else saveProject();
        return;
      }
      const t = isHtmlEl(e.target) ? e.target : null;
      // Table cells save straight into the project, so ⌘Z there is the app's
      // undo (a whole paste or fill is one step); other fields keep their own.
      const inGrid = !!t?.closest('.gx-wrap, .ls-wrap');
      const typing = !!t && !inGrid && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
      if (typing) return;
      if (inGrid && !((e.metaKey || e.ctrlKey) && /^[zy]$/i.test(e.key))) return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape' && getArmedItem()) setArmedItem(null); // chosen on the ribbon while the library is hidden
      if (e.key === '?' && !mod && !e.altKey && here !== 'projects') {
        e.preventDefault();
        if (inCadWin || inSldWin) window.focus();
        setHelpOpen((o) => !o);
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && /^[1-46-9]$/.test(e.key) && here === 'design' && !inSldWin) { // a tab's own window shows one tab
        e.preventDefault();
        setDiagramMode(e.key === '1' ? 'system' : e.key === '2' ? 'board' : e.key === '3' ? 'earthing' : e.key === '4' ? 'riser' : e.key === '6' ? 'shortCircuit' : e.key === '7' ? 'voltageDrop' : e.key === '8' ? 'motorStarting' : 'mv');
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && e.key === '5' && here === 'design' && !inSldWin) {
        e.preventDefault();
        setSheetsMenu((o) => !o);
        return;
      }
      if (!mod && !e.altKey && (e.key === '[' || e.key === ']') && here === 'drawings') {
        // Previous / next sheet in Design CAD → Sheets (All sheets first).
        const ids = [null, ...setOf(project).sheets.filter((x) => (x.kind === 'plan') === (sheetsScope === 'plans')).map((x) => x.id)];
        const i = Math.max(0, ids.indexOf(sheetTab));
        const next = ids[Math.min(ids.length - 1, Math.max(0, i + (e.key === ']' ? 1 : -1)))];
        if (next !== sheetTab) { e.preventDefault(); setSheetTab(next); }
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else history.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        history.redo();
      } else if (mod && e.key.toLowerCase() === 'c' && here === 'design' && panel === 'board' && board && !!t?.closest('.sysdiag')) {
        e.preventDefault();
        copyBoard(board.id);
      } else if (mod && e.key.toLowerCase() === 'c' && here === 'design' && panel === 'feeder' && selectedFeeder && !selectedFeeder.feedsBoardId && !!t?.closest('.sysdiag')) {
        e.preventDefault();
        copyLoad(selectedFeeder.id);
      } else if (mod && e.key.toLowerCase() === 'v' && here === 'design' && panel === 'board' && board && copiedBoard && !!t?.closest('.sysdiag')) {
        e.preventDefault();
        setPasteTarget(board.id);
      } else if (mod && e.key.toLowerCase() === 'v' && here === 'design' && copiedLoads.length > 0 && !!t?.closest('.sysdiag') && (panel === 'board' ? !!board : !!selectedFeeder)) {
        // A copied load goes at the end of the selected board, or before the selected load.
        e.preventDefault();
        showResult(pasteFeeders(project, copiedLoads, panel === 'feeder' && selectedFeeder ? { type: 'feeder', feederId: selectedFeeder.id } : { type: 'bus', boardId: board!.id }));
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && here === 'design' && !!t?.closest('.sysdiag')) {
        e.preventDefault();
        deleteSelection();
      } else if (!mod && !e.altKey && here === 'design' && (e.key === 'v' || e.key === 'V')) {
        setTool('select'); // V: select tool
      } else if (!mod && !e.altKey && here === 'design' && (e.key === 'h' || e.key === 'H')) {
        setTool('pan'); // H: pan tool
      }
    };
    window.addEventListener('keydown', onKey);
    cadWin?.addEventListener('keydown', onKey);
    planWin?.addEventListener('keydown', onKey);
    sldWin?.win.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); cadWin?.removeEventListener('keydown', onKey); planWin?.removeEventListener('keydown', onKey); sldWin?.win.removeEventListener('keydown', onKey); };
  });

  /** The results drawer's chips and the ribbon's Check: each click selects the next circuit of the list and centres it
   * on the drawing. */
  function showNextCircuit(list: { feeder: { id: string } }[]) {
    if (!list.length) return;
    const i = list.findIndex((r) => panel === 'feeder' && r.feeder.id === selected);
    const id = list[(i + 1) % list.length].feeder.id;
    setSheetTab(null);
    selectFeeder(id);
    setSldFocus({ kind: 'feeder', id, n: Date.now() });
  }

  function copyBoard(id: string) {
    setCopiedBoard(id);
    setCopiedLoads([]);
    setStatus(`Copied ${id} with everything below it — select the board to paste it on and press Paste (⌘V / Ctrl+V)`);
  }

  function copyLoad(id: string) { copyLoads([id]); }
  function copyLoads(ids: string[]) {
    setCopiedLoads(ids);
    setCopiedBoard(null);
    setStatus(`Copied ${ids.length === 1 ? ids[0] : `${ids.length} loads`} — select a board or a load and press Paste (⌘V / Ctrl+V)`);
  }

  function addBoard(b: Board, incomer: Feeder) {
    setProject((prev) => ({ ...prev, boards: [...prev.boards, b], feeders: [...prev.feeders, incomer] }));
    setActiveBoardId(b.id);
    setPanel('board');
    setShowBoardForm(false);
  }

  /** A board clicked in the panel tree: what it does depends on the page. */
  function pickBoard(id: string) {
    if (view === 'design') return selectBoard(id);
    if (FOCUS_VIEWS.includes(view)) return setFocus(focus === id ? null : id);
    setActiveBoardId(id);
    if (view !== 'load-schedule' && view !== 'coordination') setStatus(`${id} selected — double-click it to open it on the SLD`);
  }

  // Recent projects (Home ▸ Recent): the recently opened, else the latest saved.
  const navRecent = [...recent.map((f) => projectList.find((m) => m.file === f)).filter((m): m is ProjectMeta => !!m), ...projectList]
    .filter((m, i, a) => a.indexOf(m) === i).slice(0, 5);

  const home = view === 'projects';

  // Live link (MCP plan steps 5 and 6): while Preferences → Appearance & saving has it on, `lvds mcp` can read the open
  // project, run the calculations and open a view (src/model/liveLink.ts). With "Let it change the open project too" on,
  // it can also change it: each change waits for a press, or Auto for this project (src/model/liveChanges.ts). Desktop only.
  const liveRev = useRef({ p: project, n: 0 });
  if (liveRev.current.p !== project) liveRev.current = { p: project, n: liveRev.current.n + 1 };
  const liveChangesOn = !!prefs.app.liveLink && !!prefs.app.liveLinkChanges && hasBridge;
  const liveMode = modeOf(prefs.app.liveLinkAuto, project);
  const liveChanges = useLiveChanges({
    project, rev: liveRev.current.n, mode: liveMode,
    setMode: (m) => { const p = { ...prefs, app: { ...prefs.app, liveLinkAuto: withMode(prefs.app.liveLinkAuto, project, m) } }; setPrefs(p); savePrefs(p); },
    apply: (next, label) => setProject(next, { step: true, label }),
    undo: history.undo, undoLabel: history.undoLabel,
    saveCopy: async (p) => {
      const copy = copyProject(p, 'save-as', beforeAutoName(p, new Date()), prefs.profile.name);
      await saveProjectFile(undefined, copy);
      refreshList();
      setStatus(`Saved “${copy.name}” before Auto: the AI program's changes are applied without asking from now on`);
    },
    onStatus: setStatus
  });
  const liveLinkCtx = useRef<{ state: LiveState; act: LiveActions; cancel: (id: number) => void }>();
  liveLinkCtx.current = {
    cancel: liveChanges.act.cancel,
    state: { project, unsaved: dirty, outOfDate: stale, file: currentFile ? currentFile.split(/[\\/]/).pop() : undefined, rev: liveRev.current.n, changes: liveChangesOn ? liveMode : 'off' },
    act: { calculate: runNow, goTo, snapshot: projectSnapshot, change: liveChanges.act.change, undoLast: liveChanges.act.undoLast }
  };
  const liveLinkOn = !!prefs.app.liveLink;
  /** MCP in the top bar and on Design CAD's status bar: the same switch as in Preferences. */
  const mcpSwitch = { on: liveLinkOn, onToggle: () => { const p = { ...prefs, app: { ...prefs.app, liveLink: liveLinkOn ? undefined : true } }; setPrefs(p); savePrefs(p); } };
  useEffect(() => {
    const ll = typeof window !== 'undefined' ? window.lvds?.liveLink : undefined;
    if (!ll) return;
    ll.set(liveLinkOn).catch((e: unknown) => setStatus(`Live link: ${e instanceof Error ? e.message : String(e)}`));
    if (!liveLinkOn) return;
    // A change card the AI program stopped waiting for is taken down.
    const offCancel = ll.onCancel?.((c) => liveLinkCtx.current?.cancel(c.id));
    const offRequest = ll.onRequest((req) => {
      const ctx = liveLinkCtx.current;
      if (!ctx) return;
      liveAnswer(req.method, req.params ?? {}, ctx.state, ctx.act, req.id).then(
        (result) => ll.answer({ id: req.id, ok: true, result }),
        (e: unknown) => ll.answer({ id: req.id, ok: false, error: e instanceof Error ? e.message : String(e) })
      ).catch(() => { /* the window was closing */ });
    });
    return () => { offCancel?.(); offRequest(); };
  }, [liveLinkOn]);
  // The panel tree where clicking a board does something; not on Projects, Overview, Help or settings pages.
  // The LV tab of a project with an MV side has no MV switchboard to drop on, and the MV tab no busbars or feeders.
  const boardAcceptsFor = (mode: DiagramMode, b: Board | undefined) => (b && mode === 'board' ? (item: PaletteItem) => boardTakes(project, item, b.id)
    : mode === 'mv' ? (item: PaletteItem) => dropsOn(item).some((t) => t !== 'bus' && t !== 'feeder')
      : mode === 'system' && hasMv ? (item: PaletteItem) => item.kind !== 'mvsource' : undefined);
  const equipmentDocked = (accepts?: (item: PaletteItem) => boolean) => equipment(accepts, true);
  const equipment = (accepts?: (item: PaletteItem) => boolean, docked = false) => (
    <EquipmentPalette docked={docked} shortCircuit={isShortCircuit(project)} voltageDrop={vdStudy} motorStarting={msStudy} accepts={accepts} onHint={setStatus} library={libraryEntries(db.loads)} presets={userPresets} qty={dropQty} onQty={setDropQty}
                    onDeletePreset={(id) => savePresets(userPresets.filter((p) => p.id !== id), 'Deleted the preset')}
                    onEditPreset={openPresetEditor} onExportPresets={exportPresets} onImportPresets={importPresets}
                    components={componentPresets}
                    onEditComponent={(id) => setEditComponent(id ? project.components?.find((c) => c.id === id) ?? null : newComponent(`c${Date.now().toString(36)}`))}
                    onDeleteComponent={(id) => setProject((p) => ({ ...p, components: (p.components ?? []).filter((c) => c.id !== id), feeders: p.feeders.map((f) => (f.componentId === id ? { ...f, componentId: undefined, componentValues: undefined } : f)) }), { step: true })} />
  );
  // Design CAD has its properties palette there instead, and the spreadsheets and the specification use no board: the
  // Panels list is for SLD, the load schedule and the rest.
  const showTree = !['projects', 'dashboard', 'help', 'parameters', 'titleblock', 'database', 'design-references', 'calculators', 'cad', 'sheets', 'specification'].includes(view);

  // What the ribbon acts on, for the page it shows: `view` is the page (Design CAD's own window passes 'cad').
  const ribbonA = (view: MainView, cs = cadS): RibbonActions => ({
          view,
          onView: setView,
          sheets: { ...sheetRibbon, selected: ((view === 'cad' || cs.slot !== 'a') && cs.layout ? setOf(project).sheets.find((x) => x.id === cs.layout) : openSheet)?.markups?.find((m) => m.id === sheetUi.selId) },
          onBom: (cmd) => { setView('boq'); setBomCmd((c) => ({ cmd, n: (c?.n ?? 0) + 1 })); },
          hasPriceList: !!project.priceList,
          tool,
          onTool: setTool,
          boardId: board?.id ?? '',
          selectedFeederId: panel === 'feeder' ? selected : null,
          selection: panel === 'feeder' && selected ? { kind: 'feeder', id: selected } : board ? { kind: 'board', id: board.id } : null,
          onAddFeeder: openAddFeeder,
          onAddBoard: (preset) => { setBoardPreset(preset); setShowBoardForm(true); },
          onLaPanels: project.loadAssessment?.groups?.length ? () => setShowLaPanels(true) : undefined,
          onBoardProperties: () => { setView('design'); if (board) selectBoard(board.id); setBoardTab('general'); },
          onEditSelected: () => { setView('design'); if (panel === 'feeder' && selectedFeeder) setShowFeederForm('edit'); else if (board) setEditBoardId(board.id); },
          onDeleteSelected: confirmDeleteSelected,
          onExportDss: exportOpenDss,
          onSettings: () => setShowSettings(true),
          onRun: runNow,
          staleCount: staleKeys.length,
          sld: (() => {
            const onSld = view === 'design', onBoard = onSld && panel === 'board' && !!board;
            const bad = allResults.filter((r) => r.status === 'bad'), warn = allResults.filter((r) => r.status === 'warn');
            const system = () => { setView('design'); showDiagram('LV'); };
            return {
              fails: bad.length, warns: warn.length, onCheck: () => { system(); showNextCircuit(bad.length ? bad : warn); },
              onArm: (item: PaletteItem, label: string) => { if (!(view === 'design' && diagramMode === 'board' && board && boardTakes(project, item, board.id))) { setView('design'); showDiagram(item.kind === 'mvsource' ? 'MV' : 'LV'); } setArmedItem(item); setDropQty(1); setStatus(armHint(item, label)); },
              onHvSupply: () => setView('mv-side'),
              system: onSld && !!board && isSystem(diagramMode),
              layers, onLayers: setLayers, incomers: project.drawing?.incomerDetails !== false,
              onIncomers: () => setProject((p) => ({ ...p, drawing: { ...p.drawing, incomerDetails: p.drawing?.incomerDetails === false ? undefined : false } })), colorBy, onColorBy: setColorBy,
              supply: onGenerator ? 'generator' as const : outageId ? `outage:${outageId}` as const : 'normal' as const, onSupply: setSupply, hasGenerator, outages: tiedRoots,
              canCopy: onBoard, onCopy: () => { if (board) copyBoard(board.id); },
              canPaste: onBoard && !!copiedBoard && project.boards.some((b) => b.id === copiedBoard), copied: copiedBoard ?? undefined, onPaste: () => { if (board) setPasteTarget(board.id); },
              onShowOnPlan: () => showOnPlan(),
              onFit: () => setSldFit((n) => n + 1),
              onExport: () => { setView('design'); showDiagram(); setShowExport(true); },
              show: { rows: sldShowRows, shown: frontShown?.name ?? 'All', onShow: showPartKey }
            };
          })(),
          schedule: view === 'load-schedule' ? scheduleRibbon : undefined,
          mvSide: view === 'mv-side' ? mvRibbon : undefined,
          onUndo: history.undo,
          onRedo: history.redo,
          canUndo: history.canUndo,
          canRedo: history.canRedo,
          onNew: startNewProject,
          onSave: () => saveProject(),
          onSaveAs: () => saveAs(),
          onExportJson: () => { void exportJson(); },
          onAnonymizedSample: () => setShowAnonymized(true),
          cad: { tool: cs.tool, onTool: (t) => { cs.setTool(cs.tool === t ? 'none' : t); goCad(cs); }, onOpen: () => void openCad(cs), onNew: () => cadDo((x) => x.newDrawing(), cs), onSave: () => cadDo((x) => x.save(), cs), onSaveDwg: () => cadDo((x) => x.saveDwg(), cs), onClose: () => cadDo((x) => x.close(), cs), onSaveAs: () => cadDo((x) => x.saveAs(), cs), onCloseOthers: () => cadDo((x) => x.closeOthers(), cs), onExport: (k) => cadDo((x) => x.exportAs(k), cs), onPublish: () => cadDo((x) => x.publish(), cs), onPurge: () => cadDo((x) => x.purge(), cs), onSettings: () => cadDo((x) => x.settings(), cs), onDelete: () => cadDo((x) => x.remove(), cs), hasSelection: !!cs.selected, onLayers: () => cadDo((x) => x.layerManager(), cs), onLayerManager: () => cadDo((x) => x.layerManager(), cs), onRefs: () => cadDo((x) => x.refs(), cs), inLayout: !!cs.layout && (view === 'cad' || cs.slot !== 'a'), onLayoutCmd: (c) => cadDo((x) => x.layoutCmd(c), cs),
            onPaper: !!cs.layout && (view === 'cad' || cs.slot !== 'a') && !cs.msVp, onCommand: (c) => cadDo((x) => x.command(c), cs),
            reopen: cadReopen,
            propsOn: cs.showProps, onProps: () => { cs.setShowProps(!cs.showProps); goCad(cs); }, blocksOn: cs.showBlocks,
            info: cs.ribbonInfo, onSetProps: (p) => cadDo((x) => x.setProps(p), cs),
            labels: !!prefs.app.cadLabels, onLabels: (on) => { const p = { ...prefs, app: { ...prefs.app, cadLabels: on || undefined } }; setPrefs(p); savePrefs(p); },
            panelOrder: prefs.app.cadRibbonOrder, onPanelOrder: (order) => { const p = { ...prefs, app: { ...prefs.app, cadRibbonOrder: order.length ? order : undefined } }; setPrefs(p); savePrefs(p); },
            hasDrawing: !!cs.view,
            file: (() => {
              const f = cadFileMenu(project, cs, (next, message) => { setProject(next, { step: true }); setStatus(message); }, setStatus);
              const show = (m: { label: string; title: string; onClick: () => void; sep?: boolean }[]) => m.map((x) => ({ ...x, onClick: () => { goCad(cs); x.onClick(); } }));
              return { ...f, plans: show(f.plans), levels: show(f.levels), units: show(f.units) };
            })(),
            onRoles: () => { cs.setShowRoles(!cs.showRoles); goCad(cs); }, rolesOn: cs.showRoles, onAddFound: () => cadDo((x) => x.addFound(), cs),
            onSchedules: () => cadDo((x) => x.schedules(), cs),
            onPlaceBoard: () => { cs.setDevice('db'); cs.setTool('dev'); goCad(cs); }, placingBoard: cs.tool === 'dev' && cs.device === 'db',
            onCoverage: () => { cs.setCoverage(!cs.coverage); goCad(cs); }, coverageOn: cs.coverage,
            device: cs.device, recentDevices: cs.recentDevices, onDevice: (id) => { cs.setDevice(id); cs.setTool('dev'); goCad(cs); },
            fillDevice: cs.fillDevice, onFill: (t) => { cs.setFillDevice(t); cs.setTool('fill'); goCad(cs); },
            coverageSystem: cs.coverageSystem, onCoverageOf: (s) => { if (s) cs.setCoverageSystem(s); cs.setCoverage(!!s); goCad(cs); },
            onWireAll: () => cadDo((x) => x.wireAll(), cs), onTags: () => { cs.setWireTags(!cs.wireTags); goCad(cs); }, tagsOn: cs.wireTags,
            onCopyLevels: () => cadDo((x) => x.copyLevels(), cs),
            copyWhy: (() => {
              const here = planLevel(project, cs.view?.file).floor;
              return view !== 'cad' ? 'the drawing is not showing' : !here ? 'this drawing is not the plan of a level yet: set its level in Drafting settings (DS)' : plansOf(project).every((x) => x.floor.key === here.key) ? 'the project has no other level' : undefined;
            })() },
          output: { onPlot: () => { if ((view === 'cad' || cs.slot !== 'a') && (isDrawingLayoutId(cs.layout) || isFileLayoutId(cs.layout))) cadDo((x) => x.layoutCmd('PLOT'), cs); else setOutputDlg('plot'); }, onSetups: () => setOutputDlg('setups'), onPrinters: () => setOutputDlg('printers'), onPens: () => setOutputDlg('pens'), onBatch: () => setOutputDlg('batch'), onRegister: () => setOutputDlg('register') },
          onProfile: () => setShowPrefs(true),
          onChooseFolder: chooseFolder,
          folderLabel: hasBridge ? `Folder: ${projectsFolder.split(/[\\/]/).pop() || 'choose…'}` : 'This browser',
          dirty,
          recent: navRecent.map((m) => ({ file: m.file, name: m.name, when: whenText(m.updatedAt) })),
          currentFile,
          onOpenRecent: openProject,
          dbIssues: db.issues.length,
          inboxCount: inboxHere.length,
          shortCircuit: isShortCircuit(project),
          voltageDropStudy: vdStudy,
          motorStartingStudy: msStudy,
          ms: view === 'design' && msShown ? {
            onTab: diagramMode === 'motorStarting', dip: msDip, onDip: () => setMsDip((v) => !v), on: msOnEff, hasGenerator: !!msFig?.hasGenerator,
            onStartOn: () => setMsOn(msOnEff === 'grid' ? 'generator' : 'grid'),
            over: msFig ? new Set(msFig.rows.filter((r) => !r.ok).map((r) => r.feeder.id)).size : 0,
            onRun: showMsTable, onSuggest: suggestMotorStarters, onReport: () => setView('study-reports')
          } : undefined,
          vd: view === 'design' && vdShown ? {
            onTab: diagramMode === 'voltageDrop', du: vdLayers.du, onDu: () => setVdLayers((v) => ({ ...v, du: !v.du })), worst: vdLayers.worst, onWorst: () => setVdLayers((v) => ({ ...v, worst: !v.worst })),
            over: vdFig ? vdTableRows(vdFig).filter((r) => r.totalPct > r.limitPct).length : 0,
            onRun: showVdTable, onSuggest: suggestSizes, onReport: () => setView('study-reports')
          } : undefined,
          onTurnIntoFull: () => setShowTurnFull(true),
          stage: stageOf(project),
          nextStage: nextStage(project),
          ifcIssued: ifcIssued(project),
          onAdvanceStage: issueStage,
          route: tenderRoute(project),
          onRoute: (r) => setProject(setTenderRoute(project, r), { step: true }),
          onMvReport: async () => { const m = await savePdf(`${safeFileName(project.name)} - MV network design report.pdf`, (await import('./docs/mvDesignReport')).mvDesignReportHtml(project), { pageSize: 'A4', landscape: false, cssPages: true }, { output: 'mvDesignReport', project }); if (m) setStatus(m); },
          onMvReportDetails: () => setShowMvReport(true),
          onMvSyncPrint: syncPanelsOf(project).length ? async () => { const m = await savePdf(`${safeFileName(project.name)} - MV sync panel schedule.pdf`, (await import('./docs/mvSyncPrint')).mvSyncScheduleHtml(project), { pageSize: 'A3', landscape: true, cssPages: true }, { output: 'mvSyncSchedule', project }); if (m) setStatus(m); } : undefined,
          onConceptReport: exportConceptReport
        });

  // The Design CAD page, drawn in this window or in its own (`dock`: it is in its own, so it offers Put back).
  const cadPageEl = (dock: boolean, cs = cadS) => (
    <CadPage cad={cs} project={project} mcp={mcpSwitch} onUndo={history.undo} onRedo={history.redo} canUndo={history.canUndo} canRedo={history.canRedo} undoLabel={history.undoLabel} redoLabel={history.redoLabel} onShow={showFromCad} draft={cadDraft} aliases={cadAliases} keys={cadKeys} autosaveMin={prefs.app.autosaveMin} appPrefs={{ theme: prefs.app.theme, palette: prefs.app.palette, cadLabels: prefs.app.cadLabels, ribbonOrder: prefs.app.cadRibbonOrder ?? [] }} folders={hasBridge ? { chooseProjects: chooseFolder, chooseDatabase: async () => { await window.lvds.settings.chooseDatabaseFolder(); initDatabase(); } } : undefined} onOutput={(w) => setOutputDlg(w)} onPrefs={(x) => { const a = { ...prefs.app, cadDraft: x.draft, autosaveMin: x.autosaveMin }; if (x.app) { a.theme = x.app.theme; a.palette = x.app.palette; a.cadLabels = x.app.cadLabels || undefined; if (x.app.ribbonOrder.length) a.cadRibbonOrder = x.app.ribbonOrder; else delete a.cadRibbonOrder; if (Object.keys(x.app.aliases).length) a.cadAliases = x.app.aliases; else delete a.cadAliases; if (Object.keys(x.app.keys).length) a.cadKeys = x.app.keys; else delete a.cadKeys; } const p = { ...prefs, app: a }; setPrefs(p); savePrefs(p); }} onDetach={dock || cs.slot !== MAIN_SLOT ? undefined : detachCad} onDock={dock ? putCadBack : undefined} onMoveOut={cs.slot === MAIN_SLOT ? moveOutDrawing : undefined} onMoveBack={cs.slot === MAIN_SLOT ? undefined : moveBackDrawing} onChange={(next, message, join) => { setProject(next, { step: !join, join, label: stepLabel(message) }); setStatus(message); }} onStatus={setStatus} sheetUi={sheetUi} run={run} onSheet={(id) => { setSheetTab(id); setView('drawings'); }} />
  );

  // The SLD page's command bar and the tab it shows, drawn in this window or in the window of a tab that moved out.
  const sldBar = (mode: DiagramMode, board: Board) => (
    <div className="sld-bar" data-doc-id="sld-command-bar">
      <MenuButton label="+ Add" title="Add a feeder, a board, or paste a copied board">
        {(close) => (
          <>
            <button onClick={() => { close(); openAddFeeder({}); }}>Feeder on {board.id}</button>
            <button onClick={() => { close(); setShowBoardForm(true); }}>Board</button>
            {copiedBoard && project.boards.some((b) => b.id === copiedBoard) && <button onClick={() => { close(); setPasteTarget(board.id); }}>Paste {copiedBoard} on {board.id} (⌘V)</button>}
          </>
        )}
      </MenuButton>
      {selectedFeeder && panel === 'feeder' && (
        <MenuButton label={selectedFeeder.id} title={`${selectedFeeder.id}: edit, save as preset`}>
          {(close) => (
            <>
              <button onClick={() => { close(); setShowFeederForm('edit'); }}>Edit {selectedFeeder.id}…</button>
              <button onClick={() => { close(); saveAsPreset(selectedFeeder); }} title="Save this way (breaker, RCD, meter, isolator and its load or sub-board) as a preset to drag onto any busbar">Save as preset</button>
            </>
          )}
        </MenuButton>
      )}
      {mode === 'motorStarting' && msFig?.hasGenerator && (
        <span className="m">Start on:{' '}
          <span className="seg" role="radiogroup" aria-label="Start on">
            {(['grid', 'generator'] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={msOnEff === k} className={msOnEff === k ? 'on' : ''} onClick={() => setMsOn(k)}>{START_ON_LABEL[k]}</button>)}
          </span>
        </span>
      )}
      {isSystem(mode) && (
        <DiagramResultsBar
          source={resultSource}
          onSource={(s) => { setResultSource(s); setSimError(''); }}
          onRun={runSimulation}
          running={simRunning}
          note={resultsNote}
          supply={onGenerator ? 'generator' : outageId ? `outage:${outageId}` : 'normal'}
          onSupply={setSupply}
          calc={{ stale: staleKeys.length, staleWhat: stale.join(', '), fails: allResults.filter((r) => r.status === 'bad').length, at: MANUAL_CAPTURE ? undefined : run?.at, onRun: runNow }}
        />
      )}
    </div>
  );
  // The equipment library is the Equipment tab of the right-hand panel; the SLD in its own window, or with that panel hidden, keeps the strip.
  const libInPanel = (mode: DiagramMode) => isSystem(mode) || mode === 'board' || mode === 'shortCircuit' || mode === 'voltageDrop' || mode === 'motorStarting';
  const showLib = inspTab === 'equipment' && libInPanel(diagramMode);
  const sldBody = (mode: DiagramMode, board: Board, inWindow = false) => (
    mode === 'mv' && !mvDrawable(project) ? (
      <div className="dtw-note">
        <div className="card" role="status">
          <p>No MV side yet: no main board is on a transformer or an RMU.</p>
          <div className="dtw-actions"><button className="primary" onClick={() => setView('mv-side')}>Open MV side</button></div>
        </div>
      </div>
    ) : libInPanel(mode) ? (
      <div className={`sld-edit${mode !== 'board' && sldFull ? ' full' : ''}${mode === 'board' ? ' board-edit' : ''}`}>
      {(inWindow || inspHidden) && equipment(boardAcceptsFor(mode, board))}
      {mode === 'board' ? (
      <BoardSheetView project={project} board={board} results={allResults} selected={panel === 'feeder' && !showLib ? selected : null} onSelect={selectFeeder} onBoard={selectBoard} onSelectNone={() => setInspTab('equipment')} onOpenEarthing={() => setDiagramMode('earthing')}
        onChange={(p) => setProject(p, { step: true })} onStatus={setStatus}
        diagram={{ incomerLabel: boardIncomerLabel(project, board), summary: { loc: boardLocation(project, board), ...panelSummary(project, board) } }}
        onDropItem={(item, target) => dropItem(item, target, board.id)}
        menuFor={boardTabMenuFor} onMenu={(t, action, value) => runSldMenu(boardTabMenuCtx, t, action, value)} />
      ) : (
      <SystemDiagram
        key={mode === 'mv' || mode === 'network' ? mode : mode === 'system' && hasMv ? 'lv' : 'sld'} // another arrangement opens on its own view
        {...canvasDrawing(showExport)}
        project={mode === 'shortCircuit' ? scDrawn : mode === 'voltageDrop' ? vdDrawn : mode === 'motorStarting' ? msDrawn : mode === 'mv' ? mvDrawn : (sldGhostDrawn ?? (mode === 'network' ? netDrawn : sldDrawn))}
        lvSide={mode === 'system' && hasMv}
        onOpenMv={(id) => openOn('mv', id)}
        onOpenLv={mode === 'mv' ? (id) => openOn('system', id) : undefined}
        ghostIds={mode === 'system' || mode === 'network' ? assistantGhost?.ids : undefined}
        study={mode === 'shortCircuit' || mode === 'voltageDrop' || mode === 'motorStarting' ? mode : undefined}
        voltageDrop={mode === 'voltageDrop' && vdFig ? { fig: vdFig, du: vdLayers.du, worst: vdLayers.worst } : undefined}
        motorStarting={mode === 'motorStarting' && msFig ? { fig: msFig, on: msOnEff, dip: msDip } : undefined}
        wholeProject={shownOn(mode) ? project : undefined}
        shown={shownOn(mode)}
        calcProject={calcProject}
        stale={staleKeys.length > 0}
        results={genResults ?? allResults}
        selectedFeederId={panel === 'feeder' && !showLib ? selected : null}
        selectedBoardId={panel === 'board' && !showLib ? board.id : null}
        onSelectFeeder={selectFeeder}
        onSelectBoard={selectBoard}
        onSelectNone={() => setInspTab('equipment')}
        tool={tool}
        annotations={genAnnotations ?? annotations}
        layers={mode === 'shortCircuit' && !sldLayers.fault ? { ...sldLayers, fault: true } : mode === 'voltageDrop' ? { ...sldLayers, fault: false, vd: false, current: false } : mode === 'motorStarting' ? { ...sldLayers, fault: false, vd: false } : sldLayers}
        selectedFaultId={scStudy ? faultSel : null}
        onEditFeeder={editFeeder}
        onEditBoard={(id) => { selectBoard(id); setEditBoardId(id); }}
        onEditRmu={setEditRmuName}
        onOpenSchedule={(id) => { setActiveBoardId(id); setView('load-schedule'); }}
        onConvertSpare={async (boardId, wayId) => {
          const source = project.boards.find((b) => b.id === boardId)?.spareWays?.find((w) => w.id === wayId);
          if (!source) { setStatus('That spare / space is no longer on the board'); return; }
          const what = source.kind === 'spare' ? 'spare' : 'space';
          const poles = source.phase === 'RYB' ? 'TP' : 'SP';
          if (!(await askUser({ title: `Convert ${what} to a circuit?`, message: `${boardId}: ${source.ratingA} A ${poles}. The new circuit starts with no load; enter its load and cable length after converting.`, confirmLabel: 'Convert' }))) return;
          const r = convertSpareWay(project, boardId, wayId);
          if (r.project === project) { setStatus(r.message); return; }
          setProject(r.project, { step: true });
          if (r.id) { setSelected(r.id); setActiveBoardId(boardId); setPanel('feeder'); }
          setStatus(`${r.message} (undo with ⌘Z)`);
        }}
        colorBy={mode === 'voltageDrop' && vdLayers.du ? 'vd' : colorBy}
        scenario={genScenario}
        chain={chain}
        fit={sldFit}
        resizable
        fullScreen={sldFull}
        onToggleFullScreen={() => setSldFull((v) => !v)}
        focus={sldFocus}
        onFixFeeder={fixFeeder}
        onDrawing={(d) => setProject((p) => ({ ...p, drawing: { ...p.drawing, ...d } }))}
        onEditTie={async (id) => {
          const t = project.ties?.find((x) => x.id === id);
          if (!t) return;
          const r = await askForm({
            title: `Bus coupler ${id}`, message: `${t.a} ↔ ${t.b}`, confirmLabel: 'Apply',
            fields: [
              { key: 'op', label: 'Operation', required: true, options: Object.values(TIE_OPERATION), initial: t.closed ? TIE_OPERATION.closed : TIE_OPERATION.open,
                hint: 'Normally closed: the busbar fault is from both transformers and they share the load (checked in Transformer & generator)' },
              { key: 'rating', label: 'Rating', required: true, options: tieRatings(t.ratingA), initial: `${t.ratingA} A` },
              { key: 'poles', label: 'Poles', required: true, options: Object.values(TIE_POLES), initial: t.poles === 3 ? TIE_POLES.three : TIE_POLES.four,
                hint: 'The transformer incomers it works with have the same poles' },
              { key: 'interlock', label: 'Interlock', required: true, options: [tieInterlockText(project, id), TIE_NO_INTERLOCK], initial: t.interlock === false ? TIE_NO_INTERLOCK : tieInterlockText(project, id),
                hint: 'For a normally open coupler. The positions it allows are checked in Transformer & generator' }
            ]
          });
          if (!r) return;
          if (r.op === TIE_OPERATION.remove) { await confirmRemoveTie(id); return; }
          applyTie(id, { closed: r.op === TIE_OPERATION.closed, ratingA: parseInt(r.rating, 10) || t.ratingA, poles: r.poles === TIE_POLES.three ? 3 : 4, interlock: r.interlock !== TIE_NO_INTERLOCK });
        }}
        onEditStandby={async (id) => {
          const s = project.standbyTxs?.find((x) => x.id === id);
          if (!s) return;
          const keep = 'Normally open, interlocked', remove = 'Remove this transformer';
          const r = await askForm({
            title: `Standby transformer ${id}`, message: `Feeds ${s.boards.join(' or ')} when its transformer is out`, confirmLabel: 'Apply',
            fields: [
              { key: 'op', label: 'Operation', required: true, options: [keep, remove], initial: keep },
              { key: 'kva', label: 'Transformer', required: true, options: standbyRatings(s.sourceKva), initial: `${s.sourceKva} kVA` },
              { key: 'rating', label: 'Breakers', required: true, options: tieRatings(s.ratingA), initial: `${s.ratingA} A`, hint: 'One to each busbar section' }
            ]
          });
          if (!r) return;
          if (r.op === remove) {
            setProject((p) => removeStandby(p, id), { step: true });
            setStatus(`Removed standby transformer ${id} (undo with ⌘Z)`);
            return;
          }
          const sourceKva = parseInt(r.kva, 10) || s.sourceKva, picked = parseInt(r.rating, 10) || s.ratingA;
          // A new size brings its own breakers and impedance, unless a breaker was picked too.
          const ratingA = sourceKva !== s.sourceKva && picked === s.ratingA ? standbyBreakerA(sourceKva, project.voltageV) : picked;
          if (sourceKva === s.sourceKva && ratingA === s.ratingA) return;
          setProject((p) => updateStandby(p, id, { sourceKva, ratingA, ...(sourceKva !== s.sourceKva ? { sourceImpedancePct: typicalImpedancePct(sourceKva) } : {}) }), { step: true });
          setStatus(`${id}: ${sourceKva} kVA, ${s.boards.length} × ${ratingA} A (undo with ⌘Z)`);
        }}
        onDropItem={dropItem}
        onMoveItem={moveItem}
        onPatchFeeder={(id, patch) => {
          setProject((p) => ({ ...p, feeders: p.feeders.map((f) => (f.id === id ? { ...f, ...patch, cpcMm2: patch.cableCsaMm2 && patch.cableCsaMm2 !== f.cableCsaMm2 ? undefined : f.cpcMm2, ...(patch.cableCsaMm2 && patch.cableCsaMm2 !== f.cableCsaMm2 ? { cableSuggested: undefined } : {}) } : f)) }), { step: true });
          selectFeeder(id);
          setStatus(`${id}: cable ${patch.parallel ? `${patch.parallel} × ` : ''}${patch.cores}C × ${patch.cableCsaMm2} mm², ${patch.lengthM} m`);
        }}
        menuFor={sldMenuFor(mode)}
        onMenu={(t, action, value) => runSldMenu(sldMenuCtx, t, action, value)}
        onStatus={setStatus}
        screenMarks={!showExport}
      />
      )}
      </div>
    ) : mode === 'riser' ? (
      <RiserView project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} onOpenSheet={(id) => { setSheetTab(id); setView('drawings'); }} />
    ) : mode === 'earthing' ? (
      <EarthingView embedded project={project} onChange={(p) => setProject(p, { step: true })} onSheets={openEarthSheet} />
    ) : null
  );

  return (
    <div className={`app-root${home ? ' home' : ''}`} data-doc-id="app-shell">
      <div className="top">
        <div className="brand">
          <img className="brand-mark" src="icon.svg" alt="" />
          <div>
            LV Design Studio <span className="app-ver">v{__APP_VERSION__}</span>
            <small>Low-voltage power design suite</small>
          </div>
        </div>
        <div className="crumb">
          {home ? <b>Projects</b> : <>
            <button className="linkish" onClick={() => setView('projects')} title="All projects">Projects</button> / <button className="linkish crumb-project" onClick={() => setView('dashboard')} title={`${project.name} — Overview`}><b>{project.name}</b></button>
            {' / '}{view === 'dashboard' ? <b>Overview</b> : <button className="linkish" onClick={() => setView('dashboard')} title="This project's overview">Overview</button>}
          </>}
          {!home && dirty && <span className="dirty-dot" role="img" aria-label="Unsaved changes" title={currentFile ? 'Unsaved changes — Ctrl+S / ⌘S to save' : 'Not saved yet — Ctrl+S / ⌘S to save'} />}
          {status && <span className="saved" title={status}>{status}</span>}
        </div>
        <div className="sp" />
        {home
          ? <button className="chip" onClick={() => setView('help')} title="Help">Help</button>
          : <>
            <button className="chip cmdk-open" onClick={() => setPaletteOpen(true)} title="Find a board, sheet or page, or run a command (? lists every shortcut)">Search <kbd>{MOD}K</kbd></button>
            <button className="chip" aria-pressed={assistantOpen} onClick={() => { setAssistantInitial(undefined); setAssistantOpen((o) => { if (o) setAssistantGhost(undefined); return !o; }); }} title="Set up boards, levels and details, or ask about the project — runs on this computer">Assistant</button>
            <McpControl {...mcpSwitch} place="top" onSay={setStatus} />
            {saveState.kind === 'failed' && <span className="save-failed" role="alert" title={saveState.msg}>Not saved — {saveState.msg && saveState.msg.length > 60 ? `${saveState.msg.slice(0, 60)}…` : saveState.msg}</span>}
            <button className="chip" disabled={saveState.kind === 'saving'} onClick={() => saveProject()} title="Save (Ctrl+S / ⌘S) — New, Open and Save as are on the Project tab">{saveState.kind === 'saving' ? 'Saving…' : saveState.kind === 'failed' ? 'Retry save' : <>Save{dirty && <span className="dirty-dot" role="img" aria-label="unsaved changes" />}</>}</button>
          </>}
        {!home && !hasBridge && <button className="chip" onClick={() => setStatus(downloadProjectFile(project))} title="Download this project as a file to keep on your computer (opens here or in the desktop app)">Download file</button>}
        <button className="chip user-chip" onClick={() => setShowPrefs(true)} title={prefs.profile.name ? `${signature(prefs.profile)} — profile & preferences` : 'Set up your profile: name, designation, company, logo and design defaults'}>
          <span className="av">{initialsOf(prefs.profile.name)}</span>{prefs.profile.name ? prefs.profile.name.split(/\s+/)[0] : 'Profile'}
        </button>
      </div>
      {!hasBridge && <WebBanner />}
      {recovery && (
        <div className="recover-bar" role="alert">
          <span>Unsaved work on <b>{recovery.project.name}</b> from {whenText(recovery.at)} was kept{recoveries.length > 1 ? ` (${recoveries.length} projects have recovered work)` : ' when the app closed'}.{recovery.fileChangedSince ? ' The project file was saved again after that, so restoring will ask before it overwrites anything.' : ''}</span>
          <button className="chip primary" onClick={() => guard('restoring the recovered work', restoreRecovery)}>Restore it</button>
          <button className="chip" onClick={() => { void clearRecovery(recovery.projectId); setRecoveries((l) => l.slice(1)); }}>Discard</button>
        </div>
      )}

      {!home && subOffer && (
        <div className="recover-bar" role="status">
          <span>Saved <b>{subOffer.title}</b>. Record it as a submission (to whom, purpose, due date)?</span>
          <button className="chip primary" onClick={() => { setSubDraft(draftFromOffer(project, subOffer, new Date().toISOString().slice(0, 10))); setSubOffer(null); setView('submissions'); }}>Record submission</button>
          <button className="chip" onClick={() => setSubOffer(null)}>Skip</button>
        </div>
      )}

      {!home && external && <ExternalChangeBar kind={external} dirty={dirty} onReload={() => currentFile && reloadFromDisk(currentFile)} onReview={reviewDiskChanges} onDismiss={() => setExternal(null)} />}
      {!home && readOnly && <div className="recover-bar" role="alert"><span>{readOnly} Use Save as to keep your own copy.</span></div>}

      {!home && <Ribbon
        tab={ribbonTab}
        onTab={(t) => {
          setRibbonTab(t);
          // Design CAD in its own window: its tab brings the window forward; this window shows the notice.
          if (t === 'cad' && cadWinRef.current) { cadWinRef.current.focus(); setViewState('cad'); return; }
          const v = viewForTab(t, view, isShortCircuit(project) || msStudy || (vdStudy ? 'voltageDrop' : false)); if (v !== view) setViewState(v);
        }}
        a={cadWin ? { ...ribbonA(view), cad: { ...ribbonA(view).cad!, out: true, onFocusWindow: () => cadWin.focus() } } : ribbonA(view)}
      />}
      {sldWin && board && (
        <DetachedWindow kind="sld" win={sldWin.win} title={`${SLD_TAB_LABEL[sldWin.mode]} — ${project.name} — LV Design Studio`} onClosed={putSldBack}>
          <main className="mid dtw-main">
            <ErrorBoundary level="page" resetKey={`${project.id} ${board.id} sld-window`}>
              <section className="stage">
                <div className="stage-head">
                  <SldTabs inWindow mode={sldWin.mode} onMode={() => {}} boardId={board.id} mod={MOD} out={sldWin.mode} onDetach={detachSld} onDock={putSldBack} onDragBack={(at) => { if (overElement(window, window.document.querySelector('.sld-tabs'), at)) putSldBack(); }} />
                  {sldBar(sldWin.mode, board)}
                </div>
                {sldBody(sldWin.mode, board, true)}
              </section>
            </ErrorBoundary>
          </main>
        </DetachedWindow>
      )}
      {planWin && (
        <DetachedWindow kind="cadplan" win={planWin} title={`${planS.view?.file ?? 'Design CAD'} — ${project.name} — LV Design Studio`} onClosed={putPlansBack}>
          <Ribbon only="cad" tab="cad" onTab={() => {}} a={ribbonA('cad', planS)} />
          <main className="mid dtw-main">
            <ErrorBoundary level="page" resetKey={`${project.id} cad-plan-window`}>
              {cadPageEl(false, planS)}
            </ErrorBoundary>
          </main>
        </DetachedWindow>
      )}
      {cadWin && (
        <DetachedWindow kind="cad" win={cadWin} title={`Design CAD — ${project.name} — LV Design Studio`} onClosed={putCadBack}>
          <Ribbon only="cad" tab="cad" onTab={() => {}} a={ribbonA('cad')} />
          <main className="mid dtw-main">
            <ErrorBoundary level="page" resetKey={`${project.id} cad-window`}>
              {cadPageEl(true)}
            </ErrorBoundary>
          </main>
        </DetachedWindow>
      )}

      <div className="app">
        {!showTree ? <span /> : view === 'mv-side' ? <MvTree
          project={project}
          onChange={(p) => setProject(p, { step: true })}
          onStatus={setStatus}
          onPick={(id) => setMvFocus({ id, n: Date.now() })}
          onOpenSchedule={(id) => { setActiveBoardId(id); setView('load-schedule'); }}
          onShowOnSld={(id) => { setView('design'); selectBoard(id); }}
        /> : <PanelTree
          project={project}
          results={allResults}
          view={view}
          activeId={FOCUS_VIEWS.includes(view) ? focus ?? undefined : board?.id}
          focusId={FOCUS_VIEWS.includes(view) ? focus : null}
          copiedId={copiedBoard}
          highlightedIds={createdPanelIds}
          onClearHighlights={() => setCreatedPanelIds([])}
          onPick={pickBoard}
          onOpen={(id) => { setView('design'); selectBoard(id); }}
          shownPart={view === 'design' ? frontShown?.key : undefined}
          onShowPart={showPartKey}
          menu={{
            onAddBoard: (id) => { setActiveBoardId(id); setBoardPreset(undefined); setShowBoardForm(true); },
            onAddFeeder: (id) => { setActiveBoardId(id); openAddFeeder({}); },
            onProperties: (id) => { setView('design'); selectBoard(id); setBoardTab('general'); },
            onSchedule: (id) => { setActiveBoardId(id); setView('load-schedule'); },
            onCopy: copyBoard,
            onPaste: (id) => { setActiveBoardId(id); setPasteTarget(id); },
            onDelete: (id) => { void confirmRemoveBoard(id); },
            onMove: async (id, to) => {
              if (!(await askUser({ title: `Supply ${id} from ${to}?`, message: `${moveSummary(project, id, to)}\n\nCtrl+Z / ⌘Z undoes it.`, confirmLabel: 'Move it' }))) return;
              const moved = moveBoard(project, id, to);
              setProject(moved, { step: true });
              setStatus(`${id} is now supplied from ${to}${moved.feeders.find((f) => f.feedsBoardId === id)?.lengthToCheck ? ' — check the incomer cable length' : ''}.`);
            },
            onReorder: (id, dir) => setProject(reorderBoard(project, id, dir), { step: true }),
            onLengthChecked: setLengthChecked,
            cableTypes: CABLE_TYPE_DEFS.filter((d) => d.value !== 'XLPE/SWA/PVC'),
            onCableType: setBoardCableType
          }}
        />}

        {view === 'design' && board ? (
          <>
            <main className="mid" data-doc-id="sld-workspace">
            <ErrorBoundary level="page" resetKey={`${project.id} ${board.id}`}>
              {!!project.revisions?.length && <BaselineBar project={project} onCompare={() => setView('revisions')} onImpact={() => setView('modifications')} />}
              <section className="stage">
                <div className="stage-head">
                  <SldTabs mode={diagramMode} hasMv={hasMv} onMode={setDiagramMode} boardId={board.id} mod={MOD} out={sldWin?.mode ?? null} onDetach={detachSld} onDock={putSldBack}>
                    <MenuButton open={sheetsMenu} onOpen={setSheetsMenu} label={<><Files size={14} strokeWidth={1.8} aria-hidden />Sheets</>}
                      title={`Sheets of this diagram and the sheet set, in Design CAD → Sheets (${MOD}5). Paper, scale and pens: Page setups there`}>
                      {(close) => (
                        <SldSheetsMenu project={project} mode={diagramMode === 'board' || diagramMode === 'riser' || diagramMode === 'earthing' ? diagramMode : 'system'} boardId={board.id} close={close}
                          onOpen={(id) => { setSheetTab(id); setView('drawings'); }} onTab={sheetRibbon.onTab} onMakeBoardSheet={makeBoardSheet} />
                      )}
                    </MenuButton>
                  </SldTabs>
                  {sldBar(diagramMode, board)}
                </div>
                {sldWin && sldWin.mode === diagramMode ? (
                  <div className="dtw-note">
                    <div className="card" role="status">
                      <p>{SLD_TAB_LABEL[diagramMode]} is open in its own window.</p>
                      <div className="dtw-actions">
                        <button className="primary" onClick={() => sldWin.win.focus()}>Show window</button>
                        <button onClick={putSldBack}>Put back here</button>
                      </div>
                    </div>
                  </div>
                ) : sldBody(diagramMode, board)}
              </section>
              <section className={`res-drawer${resTabEff ? ' open' : ''}`} data-doc-id="sld-results">
                <div className="rd-tabs" role="tablist" aria-label="Results">
                  {([['summary', 'System summary'], ['buses', 'Bus voltages & loading'], ['feeders', `Feeders on ${board.id}`], ...(scStudy ? [['faults', 'Fault points'] as const] : []), ...(vdShown ? [['voltage', 'Voltage drop'] as const] : []), ...(msShown ? [['motors', 'Motor starting'] as const] : [])] as const).map(([k, label]) => (
                    <button key={k} role="tab" aria-selected={resTabEff === k} className={resTabEff === k ? 'on' : ''}
                      onClick={() => setResTab((t) => { const v = t === k ? null : k; try { localStorage.setItem('lvds.resTab', v ?? ''); } catch { /* ignore */ } return v; })}>{label}</button>
                  ))}
                  <span className="sp" />
                  {(() => {
                    const bad = allResults.filter((r) => r.status === 'bad'), warn = allResults.filter((r) => r.status === 'warn');
                    const next = showNextCircuit;
                    const at = (list: typeof bad) => { const i = list.findIndex((r) => panel === 'feeder' && r.feeder.id === selected); return i < 0 ? '' : ` · ${i + 1} of ${list.length}`; };
                    return <>
                      {bad.length > 0 && <button className="rd-chip bad" onClick={() => next(bad)} title="Show the next failing circuit on the drawing">{bad.length} fail{at(bad)} ›</button>}
                      {warn.length > 0 && <button className="rd-chip warn" onClick={() => next(warn)} title="Show the next circuit to check on the drawing">{warn.length} to check{at(warn)} ›</button>}
                      {!bad.length && !warn.length && <span className="rd-chip">all within limits</span>}
                    </>;
                  })()}
                  {resTabEff && <button className="icon-btn" title="Close" aria-label="Close the results" onClick={() => { setResTab(null); try { localStorage.setItem('lvds.resTab', ''); } catch { /* ignore */ } }}><X size={14} aria-hidden /></button>}
                </div>
                {resTabEff && (
                  <div className="rd-body">
                    {resTabEff === 'faults' ? (
                      <FaultPointsTable project={project} selectedId={faultSel} onSelect={setFaultSel} onChange={setProject} />
                    ) : resTabEff === 'voltage' ? (
                      vdFig && <>
                        <VoltageDropTable project={sldDrawn} figures={vdFig} selectedFeederId={panel === 'feeder' ? selected : null} selectedBoardId={panel === 'board' ? board.id : null}
                          onSelectFeeder={(id) => { selectFeeder(id); setSldFocus({ kind: 'feeder', id, n: Date.now() }); }} />
                        <PvRiseCases project={sldDrawn}
                          onLightLoad={(pct) => setProject((p) => { const { vdRiseLightLoadPct: _l, ...rest } = p; return pct === undefined ? rest : { ...rest, vdRiseLightLoadPct: pct }; })}
                          onRiseLimit={(pct) => { const id = riseLimitBoardId(sldDrawn); if (id) setProject((p) => ({ ...p, boards: p.boards.map((b) => (b.id === id ? setRiseLimit(b, pct) : b)) })); }} />
                      </>
                    ) : resTabEff === 'motors' ? (
                      msFig && <MotorStartingTable figures={msFig} selectedFeederId={panel === 'feeder' ? selected : null}
                        onSelectFeeder={(id) => { selectFeeder(id); setSldFocus({ kind: 'feeder', id, n: Date.now() }); }} />
                    ) : resTabEff !== 'feeders' ? (
                      <SystemSummaryCards
                        only={resTabEff}
                        project={calcProject}
                        selectedBoardId={panel === 'board' ? board.id : null}
                        onSelectBoard={(id) => { selectBoard(id); setSldFocus({ kind: 'board', id, n: Date.now() }); }}
                        annotations={engineFresh ? annotations : undefined}
                        sourceLabel={engineFresh ? `${EXTERNAL_ENGINES.find((e) => e.id === resultSource)?.name} load flow: voltages include the transformer's own drop; fault levels from the engine's fault study.` : undefined}
                      />
                    ) : (
                      <ResultsTable note={meshLevelNote(project)} results={boardResults} vdLimitPct={project.vdLimitPct} selected={selected} onSelect={(id) => { selectFeeder(id); setSldFocus({ kind: 'feeder', id, n: Date.now() }); }} />
                    )}
                  </div>
                )}
              </section>
            </ErrorBoundary>
            </main>

            <InspectorPanel label={showLib ? 'Equipment library' : panel === 'board' ? 'Board properties' : 'Circuit results'} showRequest={inspectorShown} onHidden={setInspHidden}>
              {libInPanel(diagramMode) && (
                <div className="seg insp-tabs" role="tablist" aria-label="Properties or equipment">
                  <button type="button" role="tab" aria-selected={!showLib} className={showLib ? '' : 'on'} onClick={() => setInspTab('properties')}>Properties</button>
                  <button type="button" role="tab" aria-selected={showLib} className={showLib ? 'on' : ''} onClick={() => setInspTab('equipment')}>Equipment</button>
                </div>
              )}
              {showLib ? equipmentDocked(boardAcceptsFor(diagramMode, board)) : panel === 'board' ? (
                <BoardPanel project={calcProject.boards.some((b) => b.id === board.id) ? calcProject : project} board={board} results={allResults} onChange={updateBoard} onSelectFeeder={selectFeeder} tab={boardTab} onTab={setBoardTab} onEnclosure={() => setView('enclosure')} main={mainOfSelected()} />
              ) : (
                <>
                  {msTab && msFig && selectedFeeder && isMotor(selectedFeeder) && (
                    <MotorStartingPanel project={sldDrawn} feeder={selectedFeeder} figures={msFig}
                      onChange={(patch) => { setProject((p) => ({ ...p, feeders: p.feeders.map((f) => (f.id === selectedFeeder.id ? { ...f, ...patch } : f)) }), { step: true }); setStatus(`${selectedFeeder.id}: motor starting settings changed`); }} />
                  )}
                  <SidePanel results={boardResults} selected={selected} />
                  {staleKeys.length > 0 && <StaleBanner stale={stale} onRun={runNow} what="the feeder results" />}
                  {selectedFeeder && calcProject.feeders.some((f) => f.id === selectedFeeder.id) && (
                    <DiscriminationPanel project={calcProject} feeder={calcProject.feeders.find((f) => f.id === selectedFeeder.id)!} />
                  )}
                </>
              )}
            </InspectorPanel>
          </>
        ) : (
          <main className="mid wide" data-doc-id={view === 'load-schedule' ? 'load-schedule-workspace' : undefined}>
            <ErrorBoundary level="page" resetKey={`${project.id} ${view}`}>
            <Suspense fallback={<p className="m">Loading…</p>}>
            {view === 'load-schedule' && board && (
              <LoadScheduleView project={project} onOpenRiser={() => setView('busbar')} boardId={board.id} db={db} onBoard={(id) => setActiveBoardId(id)} onChange={setProject} onStatus={setStatus} onSettings={() => setShowSettings(true)} onSchedule={setScheduleRibbon} onOpenSheet={openBoardSheet} />
            )}
            {view === 'database' && (
              <DatabaseView
                db={db}
                initialTab={dbTab}
                available={hasDatabase}
                onRefresh={() => window.lvds.database.read().then(receiveDatabase)}
                onApplyParameters={() => {
                  setProject((p) => p.boards.reduce((q, b) => refreshBoard(q, b.id), applyParameters(p, db)));
                  setStatus('Applied Parameters.xlsx to this project');
                }}
                onStatus={setStatus}
              />
            )}
            {view === 'design-references' && (
              <DesignReferencesView
                project={project}
                onApply={(ref) => setProject((p) => p.boards.reduce((q, b) => refreshBoard(q, b.id), applyReference(p, ref)), { step: true })}
                onStatus={setStatus}
              />
            )}
            {view === 'engines' && (
              <>
                <section className="stage"><h3>Load flow — engine comparison</h3></section>
                <div className="tw">{studyExport('lf')}</div>
                <EngineCompare project={project} />
              </>
            )}
            {STUDY_VIEWS.includes(view) && <StaleBanner stale={stale} onRun={runNow} what="the results on this page" />}
            {view === 'voltage-drop' && <VoltageDropStudy project={project} calcProject={calcProject} stale={staleKeys.length > 0} onChange={setProject} onStatus={setStatus} />}
            {view === 'earthing' && <EarthingStudy exportBar={studyExport('earth', focus)} project={calcProject} focus={focus} onClearFocus={() => setFocus(null)} onSelectFeeder={(id) => { setView('design'); selectFeeder(id); }} />}
            {/* Pages that also change the design act on the live project, so
                they only apply changes while their results are up to date. */}
            {view === 'selection' && <SelectionStudy exportBar={studyExport('cable', focus)} project={calcProject} focus={focus} onClearFocus={() => setFocus(null)} onChange={staleKeys.length ? blocked : setProject} />}
            {view === 'coordination' && <CoordinationStudy exportBar={studyExport('disc')} project={calcProject} board={board?.id} onBoard={setActiveBoardId} />}
            {view === 'sizing' && <TransformerGeneratorStudy project={project} onStatus={setStatus} onOpen={(v, kva) => { if (v === 'panels') setEmgKva(kva); setView(v); }} onChange={(p) => setProject(p, { step: true })} />}
            {(view === 'drawings' || view === 'drawing-register') && (
              <CadSheets project={project} calcProject={calcProject} results={allResults} annotations={annotations} run={run} sheetId={sheetTab} tab={drawingsTab} ui={sheetUi}
                onActive={setSheetTab} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} onOpen={setView}
                scope={sheetsScope} onOpenCad={() => setRibbonTab('cad')} onOpenSld={() => setRibbonTab('sld')} />
            )}
            {view === 'parameters' && <ParametersView project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} onTitleBlock={() => setView('titleblock')} />}
            {view === 'titleblock' && <TitleBlockDesigner project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} onParams={() => setView('parameters')}
              onEditInCad={(t) => {
                // The block as a drawing of its own at 1 : 1 mm: its lines and texts drawn objects on the TB layers, an A3 frame for reference.
                const r = openTitleBlockInCad(project, t);
                setProject(r.project, { step: true });
                void openDrawing(r.file, new TextEncoder().encode(r.dxf)).then((v) => { cadS.open(v); setView('cad'); setStatus(`${r.template.name} open in Design CAD: draw on it, then TBSAVE (or Save as template on the Properties palette)`); })
                  .catch((e: unknown) => setStatus(e instanceof Error ? e.message : String(e)));
              }} />}
            {view === 'help' && <HelpView project={project} run={run} stale={staleKeys} saved={!!currentFile && !dirty} onGo={(v) => (v === 'settings' ? setShowSettings(true) : setView(v))} onWhatsNew={showLatestRelease} />}
            {view === 'dashboard' && (
              <ProjectDashboard
                project={project}
                run={run}
                stale={staleKeys}
                saved={!!currentFile && !dirty}
                onOpen={(v) => (v === 'settings' ? setShowSettings(true) : setView(v))}
                onEditBrief={() => setBriefDialog(true)}
                onChangeProject={(p) => setProject(p, { step: true })}
                onIssueStage={issueStage}
                onStepBack={stepBack}
                onRun={runNow}
                onStatus={setStatus}
                onGo={(g) => {
                  if (g.feederId) { setView('design'); selectFeeder(g.feederId); return; }
                  if (g.boardId) setActiveBoardId(g.boardId);
                  setView(g.view);
                }}
              />
            )}
            {view === 'cad' && !cadWin && cadPageEl(false)}
            {view === 'cad' && cadWin && (
              <div className="dtw-note">
                <div className="card" role="status">
                  <p>Design CAD is open in its own window.</p>
                  <div className="dtw-actions">
                    <button className="primary" onClick={() => cadWin.focus()}>Show window</button>
                    <button onClick={putCadBack}>Put back here</button>
                  </div>
                </div>
              </div>
            )}
            {view === 'building' && <BuildingView project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} onOpen={(v) => setView(v)} />}
            {view === 'load-assessment' && <LoadAssessmentView onExportPdf={exportConceptReport} project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} onOpen={(v) => { if (v === 'database') setDbTab('spaceDensities'); setView(v); }} />}
            {view === 'busbar' && <BusbarStudy project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} />}
            {view === 'pfc' && <PfcStudy project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} />}
            {view === 'cable-schedule' && <CableScheduleView blocked={exportBlocked} project={calcProject} focus={focus} onClearFocus={() => setFocus(null)} onStatus={setStatus} />}
            {view === 'equipment' && <EquipmentScheduleView blocked={exportBlocked} project={calcProject} onStatus={setStatus} />}
            {view === 'report' && <ReportView project={calcProject} stale={staleKeys.length > 0} onRun={runNow} onStatus={setStatus}
              docNo={project.calcReportDocNo} onDocNo={(v) => setProject((p) => ({ ...p, calcReportDocNo: v || undefined }))} />}
            {view === 'space-planning' && (
              <SpacePlanView
                project={project}
                onChange={(p, step) => setProject(p, step ? { step: true } : undefined)}
                onStatus={setStatus}
                onOpen={(v) => setView(v)}
                onCreated={() => {
                  const first = project.boards[0]?.id;
                  setView('design');
                  setDiagramMode('system');
                  if (first) setActiveBoardId(first);
                }}
              />
            )}
            {view === 'study-reports' && <StudyReportsView project={project} me={{ preparedBy: signature(prefs.profile), checkedBy: prefs.profile.checkedBy }} run={run} stale={stale} onRun={runNow} onChange={setProject} onStatus={setStatus} />}
            {view === 'calculators' && <QuickCalcs project={project} />}
            {view === 'panels' && <PanelsPage key={`${panelsTx ?? 0}-${emgKva ?? ''}`} emergencyKva={emgKva} initialTab={repeatRoot ? 'repeat' : undefined} repeatRoot={repeatRoot} project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} onBuilding={() => setView('building')}
              onCreated={(next, m, added) => { setProject(next, { step: true }); setCreatedPanelIds(added); setStatus(m); }} />}
            {view === 'mv-side' && <MvSidePage onRibbon={setMvRibbon} project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} rmu={mvRmu} onRmu={setMvRmu} focus={mvFocus} onFocus={setMvFocus}
              onOpenSchedule={(id) => { setActiveBoardId(id); setView('load-schedule'); }} onShowOnSld={(id) => { setView('design'); selectBoard(id); }}
              onCreate={(next, m) => { setProject(next, { step: true }); setStatus(m); }} onSettings={() => setShowSettings(true)} />}
            {view === 'earth-schematic' && <EarthingView project={project} onChange={(p) => setProject(p, { step: true })} onSheets={openEarthSheet} />}
            {view === 'enclosure' && <EnclosureSizing key={board?.id} project={project} boardId={board?.id} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} />}
            {view === 'substation-area' && <SubstationAreaView project={project} onChange={(p, step) => setProject(p, step ? { step: true } : undefined)} onStatus={setStatus} />}
            {view === 'ups' && <UpsStudy project={project} onChange={(p, step) => setProject(p, step ? { step: true } : undefined)} onStatus={setStatus} />}
            {view === 'solar' && <SolarStudy project={project} onChange={(p, step) => setProject(p, step ? { step: true } : undefined)} onStatus={setStatus} />}
            {view === 'lightning' && <LightningStudy project={project} onChange={(p, step) => setProject(p, step ? { step: true } : undefined)} onStatus={setStatus} />}
            {view === 'sheets' && <SheetsPage openSheetId={sheetToOpen} project={project} onChange={(p, step) => setProject(p, step ? { step: true } : undefined)} onStatus={setStatus} onUndo={history.undo} />}
            {view === 'specification' && <SpecPage project={project} onChange={(p, step) => setProject(p, step ? { step: true } : undefined)} onStatus={setStatus} onUndo={history.undo} />}
            {view === 'cable-tray' && (
              <TrayScheduleView project={project} onChange={(p, step) => setProject(p, step ? { step: true } : undefined)} onStatus={setStatus} />
            )}
            {view === 'elv' && <ElvView project={project} revision={revisionStamp(project)} onChange={(p) => setProject(p)} onStatus={setStatus} onPlace={() => setShowPlaceElv(true)}
              onSend={(pkg, hash) => { setInbox((l) => [...l.filter((x) => !(x.key === inboxKey && x.item.pkg.kind === pkg.kind && x.item.pkg.source.file === pkg.source.file)), { key: inboxKey, item: { pkg, hash } }]); setView('inbox'); setStatus('ELV loads sent to the inbox: review and accept them.'); }} />}
            {view === 'inbox' && <InboxView project={project} pending={inboxHere} me={prefs.profile.name ?? ''} onStatus={setStatus} onPlace={() => setShowPlaceElv(true)}
              onOpen={(item) => setInbox((l) => [...l, { key: inboxKey, item }])}
              onDecided={(next, item, m) => { setProject(next, { step: true }); setInbox((l) => l.filter((x) => x.item.hash !== item.hash)); setStatus(m); }} />}
            {view === 'received-docs' && <ReceivedDocsView project={project} onChange={(p) => setProject(p)} onStatus={setStatus} onInbox={() => setView('inbox')} />}
            {view === 'export-centre' && <ExportCentre project={project} run={run} stale={staleKeys} onStatus={setStatus} />}
            {view === 'submissions' && <SubmissionsView project={project} draft={subDraft} me={prefs.profile.name ? initialsOf(prefs.profile.name) : ''} onChange={(p) => { setProject(p, { step: true }); setSubDraft(undefined); }} onStatus={setStatus} />}
            {view === 'review' && <ReviewView project={project} me={prefs.profile.name} run={run} stale={staleKeys} onChange={(p) => setProject(p)} onStatus={setStatus} onGo={(v) => setView(v)} />}
            {view === 'modifications' && <ChangesView project={project} me={prefs.profile.name} run={run} onChange={(p) => setProject(p)} onApply={(p) => setProject(p, { step: true })} onStatus={setStatus} onGo={(v) => setView(v)} />}
            {view === 'revisions' && <><RevisionsView project={project} me={prefs.profile.name ? initialsOf(prefs.profile.name) : ''} onChange={setProject} onStatus={setStatus} /><div style={{ padding: '0 16px 16px' }}><CheckpointsPanel project={project} onRestore={(p) => setProject(p, { step: true })} onOpenCopy={(p, m) => guard('opening another project', () => loadIntoApp(p, undefined, m))} onStatus={setStatus} /></div></>}
            {view === 'projects' && (
              <ProjectsDashboard
                list={projectList}
                recent={recent}
                currentFile={currentFile}
                currentName={project.name}
                dirty={dirty}
                folder={projectsFolder}
                desktop={inDesktop()}
                onOpen={openProject}
                onNew={startNewProject}
                onQuickStudy={createQuickStudy}
                onDuplicate={duplicateFile}
                onDelete={deleteFile}
                onStatus={setFileStatus}
                onChooseFolder={chooseFolder}
                onPick={pickAndOpen}
                onContinue={() => setView('dashboard')}
                onCalcs={() => setView('calculators')}
                onCad={() => onWorkingProject(() => setView('cad'))}
                onDatabase={() => setView('database')}
                onHelp={() => setView('help')}
                onReleases={() => showReleases(10)}
                onDropFile={(f) => void openDropped(f)}
                onCompare={compareFiles}
                onDetails={openDetails}
                onArchive={archiveFile}
                trash={trashList}
                onRestore={restoreFromTrash}
                onEmptyTrash={emptyTheTrash}
                onSample={() => guard('opening the sample', () => loadIntoApp(JSON.parse(JSON.stringify(villaSample)), undefined, 'Sample project — explore freely; Save keeps your own copy'))}
              />
            )}
            {view === 'boq' && (
              <>
                <section className="stage"><h3>Bill of quantities — whole project</h3></section>
                <BomView command={bomCmd} project={project} results={allResults} me={prefs.profile.name ? initialsOf(prefs.profile.name) : ''} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} />
              </>
            )}
            </Suspense>
            </ErrorBoundary>
          </main>
        )}
      </div>

      {!home && <div className="foot">
        <span>Base: {project.voltageV} V, 3-phase, {project.frequencyHz} Hz</span>
        <span>Ambient: {project.ambientC} °C</span>
        <span>Vd limit: {project.vdLimitPct}%</span>
        <span className="sp" />
        <span className={`calc-state ${staleKeys.length ? 'warn' : 'ok'}`} title={staleKeys.length ? `Out of date: ${stale.join(', ')}` : undefined}>
          {staleKeys.length ? <TriangleAlert size={13} aria-hidden /> : <CircleCheck size={13} aria-hidden />}
          {staleKeys.length ? `${staleKeys.length} stud${staleKeys.length === 1 ? 'y' : 'ies'} out of date` : `Calculations up to date${run && !MANUAL_CAPTURE ? ` (${fmtTime(run.at)})` : ''}`}
        </span>
        <button className={`chip run-chip${staleKeys.length ? ' stale' : ''}`} onClick={runNow} title="Run the network studies (F5)">
          <Play size={12} aria-hidden /> Run (F5)
        </button>
        <button className="chip" onClick={() => setProject({ ...project, calc: { ...project.calc, autoRun: !autoRun } })} title="Run the studies on every change (small projects)">
          Auto-run: {autoRun ? 'on' : 'off'}
        </button>
        <span>{hasBridge ? `Projects folder: ${projectsFolder}` : 'Web version — projects are saved in this browser'}</span>
      </div>}

      {showFeederForm && board && (
        <FeederForm
          project={project}
          boardId={board.id}
          initial={showFeederForm === 'edit' ? selectedFeeder : undefined}
          preset={showFeederForm === 'new' ? feederPreset : undefined}
          library={db.loads}
          onSave={saveFeeder}
          onDelete={showFeederForm === 'edit' && selectedFeeder ? () => deleteFeeder(selectedFeeder.id) : undefined}
          onClose={() => setShowFeederForm(null)}
        />
      )}
      {editBoardId && project.boards.some((b) => b.id === editBoardId) && (() => {
        const b = project.boards.find((x) => x.id === editBoardId)!;
        const incomer = project.feeders.find((f) => f.feedsBoardId === b.id && f.boardId === b.upstreamId);
        const deletable = !!b.upstreamId || project.boards.filter((x) => !x.upstreamId).length > 1;
        return (
          <BoardEditForm
            key={b.id}
            project={project}
            board={b}
            onSave={saveBoardEdit}
            onDelete={deletable ? () => removeBoard(b.id) : undefined}
            onEditIncomer={incomer ? () => { setEditBoardId(null); editFeeder(incomer.id); } : undefined}
            onClose={() => setEditBoardId(null)}
          />
        );
      })()}
      {editRmuName && rmuExists(project, editRmuName) && (
        <RmuEditForm
          key={editRmuName}
          project={project}
          rmuName={editRmuName}
          onSave={(draft) => saveRmuEdit(editRmuName, draft)}
          onClose={() => setEditRmuName(null)}
        />
      )}
      {pasteTarget && copiedBoard && project.boards.some((b) => b.id === copiedBoard) && (
        <PasteBoardDialog
          project={project}
          sourceId={copiedBoard}
          targetId={pasteTarget}
          onClose={() => { setPasteTarget(null); setPasteStay(null); }}
          onPaste={(r) => {
            const res = pasteBoard(project, copiedBoard, pasteTarget, r);
            if (pasteStay) showResult({ project: res.project, select: { type: 'board', id: res.rootId }, message: res.message }, pasteStay);
            else {
              setProject(res.project, { step: true });
              selectBoard(res.rootId);
              setStatus(res.message);
            }
            setPasteTarget(null);
            setPasteStay(null);
          }}
        />
      )}
      {editTogether && (
        <EditTogetherDialog
          project={project}
          ids={editTogether}
          onClose={() => setEditTogether(null)}
          onApply={(r) => {
            setProject(r.project, { step: true });
            setEditTogether(null);
            setStatus(`Edited ${r.changed} load${r.changed === 1 ? '' : 's'}: ${describeBulk(r.edit, r.label)} (undo with ⌘Z)`);
          }}
        />
      )}
      {editPreset && (
        <PresetEditor
          initial={editPreset}
          onClose={() => setEditPreset(null)}
          onSave={(p) => {
            const exists = userPresets.some((x) => x.id === p.id);
            savePresets(exists ? userPresets.map((x) => (x.id === p.id ? p : x)) : [...userPresets, p], `${exists ? 'Updated' : 'Saved'} the preset “${p.name}”`);
            setEditPreset(null);
          }}
        />
      )}
      {showPlaceElv && (
        <Suspense fallback={null}><PlaceElvDialog
          project={project}
          me={prefs.profile.name ?? ''}
          onApply={(next, message) => { void autoCheckpoint(project, 'Before placing ELV loads', undefined, setStatus); setProject(next, { step: true }); setStatus(message); setShowPlaceElv(false); }}
          onClose={() => setShowPlaceElv(false)}
        /></Suspense>
      )}
      {whatsNew.length > 0 && (
        <Suspense fallback={null}><WhatsNewDialog releases={whatsNew} onAction={whatsNewAction} onClose={closeWhatsNew} /></Suspense>
      )}
      {outputDlg && (
        <Suspense fallback={null}><OutputDialogs which={outputDlg} project={project} run={run} sheetId={view === 'cad' && cadS.layout ? cadS.layout : openSheet?.id}
          onChange={(next, message) => { setProject(next, { step: true }); setStatus(message); }} onStatus={setStatus} onClose={() => setOutputDlg(null)} /></Suspense>
      )}
      {showCadLoads && (
        <Suspense fallback={null}><CadLoadsDialog
          project={project}
          library={db.loads}
          view={cadS.view}
          onOpenCad={() => { setShowCadLoads(false); setView('cad'); }}
          onApply={(next, message) => { void autoCheckpoint(project, 'Before Loads from CAD', undefined, setStatus); setProject(next, { step: true }); setStatus(message); setShowCadLoads(false); }}
          onClose={() => setShowCadLoads(false)}
        /></Suspense>
      )}
      {showExport && (
        <Suspense fallback={null}><SldExportDialog
          project={project}
          part={frontShown?.name ?? (hasMv && diagramMode === 'system' ? 'LV' : undefined)}
          liveDoc={sldWin && !sldWin.win.closed ? sldWin.win.document : undefined}
          stale={staleKeys.length > 0}
          onSave={(d) => setProject((p) => ({ ...p, drawing: d }))}
          onStatus={setStatus}
          onClose={() => setShowExport(false)}
        /></Suspense>
      )}
      {editComponent && <ComponentEditor project={project} initial={editComponent} onSave={saveComponent} onClose={() => setEditComponent(null)} />}
      {showPrefs && (
        <PreferencesDialog
          prefs={prefs}
          project={project}
          onSave={savePreferences}
          onApplyToProject={(u) => { setProject((p) => applyProfile(p, u, true), { step: true }); setStatus(`Your details are in “${project.name}”’s title block and reports`); }}
          onClose={() => setShowPrefs(false)}
        />
      )}
      {ask && (
        <UnsavedDialog
          name={project.name}
          action={ask.action}
          onCancel={() => setAsk(null)}
          onDiscard={() => { const then = ask.then; setAsk(null); void clearRecovery(project.id); then(); }}
          onSave={async () => { const then = ask.then; setAsk(null); if (await saveProject()) then(); }}
        />
      )}
      {conflict && (
        <ConflictDialog name={conflict.mine.name} mine={conflict.mine} disk={conflict.disk}
          onCancel={() => setConflict(null)}
          onOverwrite={() => { if (conflict.disk) void autoCheckpoint(conflict.disk, 'Version on disk, before it was overwritten', undefined, setStatus); setConflict(null); void saveProject(undefined, true); }}
          onSaveCopy={() => { setConflict(null); saveAs(`${conflict.mine.name} (my changes)`); }}
          onLoadDisk={useDiskVersion} />
      )}
      {wizard && (
        <NewProjectWizard templates={loadTemplates()} initialName="Untitled project" company={prefs.profile.company} taken={projectList.map((m) => m.name)}
          defaults={defaultsPreview(db, prefs)} storage={hasBridge ? projectsFolder || 'the projects folder' : 'this browser (use Download file to keep a copy)'} onChooseFolder={hasBridge ? chooseFolder : undefined} folderParent={hasBridge ? projectsFolder : ''}
          onCancel={() => setWizard(false)} onQuick={(n) => createProject(n)} onCreate={createProject} />
      )}
      {briefDialog && (
        <BriefDialog initial={currentBrief(project)} info={project.info} company={prefs.profile.company}
          onSaveTemplate={async (b) => { const n = await askText('Save as a setup template', { label: 'Template name', placeholder: 'e.g. Villa, authority consultant', required: true }); if (!n) return; const t = templateFrom(applyBrief(project, b), n); setStatus(saveTemplates([...loadTemplates(), t]) ? `Saved setup template “${n}”: scope, deliverables and system defaults. No party names or project data are kept.` : 'Could not save the template in this browser'); }}
          onCancel={() => setBriefDialog(false)}
          onSave={(b) => { setBriefDialog(false); setProject(saveBrief(project, b), { step: true }); setStatus('Scope and deliverables updated — save the project to keep them'); }} />
      )}
      {detailsFor && (
        <ProjectDetailsDialog file={detailsFor.file} project={detailsFor.project} onCancel={() => setDetailsFor(null)}
          onSave={(d: ProjectDetails) => { const f = detailsFor.file; setDetailsFor(null); void patchProjectFile(f, (p) => applyDetails(p, d), 'Details'); }} />
      )}
      {compare && <CompareDialog {...compare} onClose={() => setCompare(null)} />}
      {nameAsk && (
        <NameDialog
          title={nameAsk.title}
          note={nameAsk.note}
          initial={nameAsk.initial}
          okLabel={nameAsk.okLabel}
          taken={projectList.map((m) => m.name)}
          onCancel={() => setNameAsk(null)}
          onOk={(n) => { const then = nameAsk.then; setNameAsk(null); then(n); }}
        />
      )}
      {paletteOpen && (
        <CommandPalette
          commands={commands()}
          onClose={() => setPaletteOpen(false)}
          onAsk={(q) => { setAssistantInitial(q); setAssistantOpen(true); }}
        />
      )}
      {!home && liveChangesOn && <McpChangesPanel {...liveChanges.panel} mode={liveMode} />}
      {!home && assistantOpen && (
        <AssistantPanel
          project={project}
          run={run}
          resultsStale={!run || stale.length > 0}
          commands={commands()}
          initialText={assistantInitial}
          onApply={(next, m, added) => { setProject(next, { step: true }); if (added?.length) setCreatedPanelIds(added); setStatus(m); }}
          onUndo={() => history.undo()}
          onRedo={() => history.redo()}
          onOpenBoard={(id) => { setView('design'); setSheetTab(null); selectBoard(id); setSldFocus({ kind: 'board', id, n: Date.now() }); }}
          onGo={goTo}
          onEditBoard={(id) => setEditBoardId(id)}
          onOpenBuildHierarchy={() => { setRepeatRoot(undefined); setPanelsTx(undefined); setView('panels'); }}
          onPreview={setAssistantGhost}
          onClose={() => { setAssistantOpen(false); setAssistantInitial(undefined); setAssistantGhost(undefined); }}
        />
      )}
      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}
      {showAnonymized && <AnonymizedSampleDialog project={project} onClose={() => setShowAnonymized(false)} onStatus={setStatus} />}
      {showSettings && (
        <ProjectSettings
          project={project}
          // Minimum wire sizes may have changed: re-size every auto-sized schedule circuit.
          onSave={(p) => { setProject(p.boards.reduce((q, b) => refreshBoard(q, b.id), p)); setShowSettings(false); }}
          onClose={() => setShowSettings(false)}
          onKeepCopy={keepStudyCopy}
        />
      )}
      {showMvReport && <MvReportDialog project={project} onClose={() => setShowMvReport(false)} onApply={(next) => { setProject(next, { step: true }); setShowMvReport(false); }} />}
      {showLaPanels && <LaPanelsDialog project={project} onChange={(p) => setProject(p, { step: true })} onStatus={setStatus} onClose={() => setShowLaPanels(false)} />}
      {showTurnFull && isStudyProject(project) && (
        <TurnIntoFullDialog
          project={project}
          onKeepCopy={keepStudyCopy}
          onStay={() => setShowTurnFull(false)}
          onConfirm={(next) => { setProject(next, { step: true }); setShowTurnFull(false); setStatus('Turned into a full project: the hidden tabs are back. Undo (Ctrl+Z) turns it back.'); }}
        />
      )}
      {showBoardForm && board && (
        <BoardForm project={project} parentBoardId={board.id} preset={boardPreset} onSave={addBoard} onClose={() => { setShowBoardForm(false); setBoardPreset(undefined); }} />
      )}
      <ConfirmHost />
    </div>
  );
}
