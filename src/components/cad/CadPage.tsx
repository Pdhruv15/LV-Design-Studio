import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, PanelLeft } from 'lucide-react';
import DetachedWindow from '../detached/DetachedWindow';
import { openDetachedWindow } from '../detached/detachedDoc';
import { windowRefusedMessage } from '../detached/windowPlace';
import CadCanvas, { type CadHover, type CadMarks, type CadToggles, type CanvasDevice, type CanvasWiring } from './CadCanvas';
import { NO_ACTIONS, rememberedDrawing, SAMPLE_PLANS, samplePlansFor, type CadRibbonInfo, type CadState, type CadTool } from './cadState';
import { cadCommand, commandFullName, toolAlias, toolName, type CadAction, type OwnAliases } from './cadCommands';
import { chordOf, type OwnKeys } from './cadShortcuts';
import { getClip, hasClip, putClip } from './cadClipboardStore';
import { hasPreviousView } from './cadViewHistory';
import { QuickSelectDialog } from './CadQuickSelect';
import { CadStatusToggles } from './CadStatusToggles';
import { CadFilePaper, type PaperEdit } from './CadFilePaper';
import { fileLayoutId, fileLayoutOf, fileLayoutTitle, paperOf } from '../../model/fileLayouts';
import { addDrawingViewport, alignDrawingView, arrangeDrawingViewports, asFileLayout, clipDrawingViewport, copyDrawingViewport, drawingLayoutId, drawingLayoutOf, drawingLayoutsOf, dvId, dvIndex, fitDrawingViewports, layoutPaperMm, newDrawingLayout, nextLayoutName, panDrawingView, paperName, patchDrawingViewport, removeDrawingViewport, scaleDrawingViewport, viewportScaleN, unclipDrawingViewport, withDrawingLayouts, withPaper, withViewportBox, zoomDrawingView, type DrawingLayout } from '../../model/drawingLayouts';
import type { ZoomReq } from './CadCanvas';
import type { ZoomMenuKey } from '../drawingView';
import { parseZoomScale } from '../../model/cadView';
import { selectSimilar, type SimilarOpts } from '../../model/cadQuickSelect';
import { endTowards, linesCross, nearestPiece, nearestSegment, onRound, roundOfSegments, segmentsBetween } from '../../model/cadDims';
import { clipPayload, clipText, lowerLeft, parseClip, pastedItems, withPasted, type ClipPayload } from '../../model/cadClipboard';
import CadCommandLine from './CadCommandLine';
import McpControl, { type McpSwitch } from '../McpControl';
import CadMenu from './CadMenu';
import { addSelectedTool, blankMenu, commandMenu, countLine, measureOf, shownBy, SNAP_OVERRIDES, TOOL_MENU_ICON, type CtxEntry, type CtxHead, type CtxItem, type MenuCommon, type ObjectHide } from './cadContextMenu';
import { detectRooms, seedsOf } from '../../model/cadRoomDetect';
import { compareLine, compareRefLines, type RefDiff } from '../../model/cadRefCompare';
import { closeRefEdit, refEditOf, startRefEdit, workingSet } from '../../model/cadRefEdit';
import { blockEditorChanged, blockEditorOf, closeBlockEditor, openBlockEditor, saveBlockEditor } from '../../model/cadBlockEditor';
import { closedToggled, findCount, findReplace, gripMenu, withVertexAdded, withVertexRemoved } from './cadDrawnMenus';
import { argOf, drawingObjectHead, drawingObjectMenu, drawingPaperMenu, paperMenu, viewportHead, viewportMenu, xrefMenu } from './cadSheetMenus';
import { drawnHead, drawnMenu } from './cadDrawnObjectMenu';
import { deviceHead, deviceMenu, devArg, devicesInRoom, luxCheckLine, roomEntry, roomLoads, trayCheckLine, type CadShow, type DeviceMore } from './cadObjectMenus';
import { isNumber, promptOptions, shortPrompt, spaceEnters, type SpaceMode } from './cadPrompt';
import CadDynInput, { type DynBox } from './CadDynInput';
import CadTextEdit from './CadTextEdit';
import CadNoteEdit from './CadNoteEdit';
import { above, sameOrder, textToFront, toBack, toFront, under, type TextKind } from '../../model/cadDrawOrder';
import { canDivide, pointsAlong, pointsEvery, pointShapeLabel, pointStyleOf } from '../../model/cadPoints';
import { askedAttdefs, attdefsOf, attSyncNamePrompt, blockable, blockDefOf, blockDefsOf, blockNameError, defineBlock, expandInsert, explodeInsert, insertedNames, saveBlockAs, syncBlockAttributes, withBlockDef, type CadBlockDef } from '../../model/cadBlocks';
import { ATTRIBUTE_HEAD, attributeRows, attributesCsv, cleanTag } from '../../model/cadAttributes';
import { blockNameFromFile, defFromGeometry, defFromPieces, loadRecentBlocks, pushRecentBlock } from '../../model/cadBlockLibrary';
import BlocksPalette, { INSERT_DEFAULTS, type InsertSettings, type LibraryFile } from './BlocksPalette';
import { centreLine, centreMark } from '../../model/cadCentre';
import { DATA_TABLE_KINDS, TABLE_DEFAULT, dataTableItems, nextDataTableId, parseDataTableKind, refreshDataTables, typedTable, type DataTableKind, type TableSpec } from '../../model/cadTable';
import { alignedMleaders, collectedMleaders, mleaderLayerOf, mleaderLayerSetting, mleaderNote, newMleader, nearestLeader, withLeaderAdded, withLeaderRemoved, withMleaderLayer } from '../../model/cadMleader';
import { attachLabel, attachOf, noteAttached, noteBox, noteWithWidth, parseAttach, plainText, type NoteAttach, type NotePara } from '../../model/cadMtext';
import { ATT_DRAFT, AttDefDialog, AttEditDialog, AttPromptDialog, BlockDialog, DIALOG_TOOLS, DimStyleDialog, EditDialog, MleaderStyleDialog, PointStyleDialog, PurgeDialog, TableDialog, TextStyleDialog, type AttDraft, type BlockDraft } from './CadDialogs';
import { autoDimGap, breaksDim, ordDatumOf, ordinateDir, withOrdDatum, dimBreaksAt, dimTextAlong, dimTextAngle, dimTextAt, dimTextHome, movesDimText, styleTextAlong, withBreaks, dimDirFor, dimLayerOf, dimLayerSetting, dimPicksObject, pickedDimStyle, qdimPointsOf, qdimPointsOfDrawing, quickDims, restyledDims, spacedDims, USE_CURRENT, withDimLayer, type QdimMode } from '../../model/cadDimTools';
import { currentDimStyle, currentMleaderStyle, currentTextStyle, dimLookOf, mleaderStylesOf, mleaderStylesToStore, dimStandardAsBefore, dimStylesOf, dimStylesToStore, lookOf, STANDARD, textStylesOf, textStylesToStore } from '../../model/cadStyles';
import { blockInsertsOf, chooseDrawing, setPickerDocument, drawingWithDevices, explodeObjects, openDrawing, readRefGeometry, refGeometryOf, reopenDrawing, sampleDrawing, type CadObject, type CadView, type DeviceOut } from '../../engines/cad/cadEngine';
import { planSymbolShapes, symbolBox } from '../../model/planSymbols';
import type { ShapeOut } from '../../model/cadSketch';
import { newDrawingDxf, newDrawingName } from '../../model/cadNewDrawing';
import { boundaryOfPiece, cropItems, cropNote, cropPieces, hatchLookup, type CropBoundary, type CropSide } from '../../model/cadCrop';
import { builtInAsCustom, formatPat, parsePat, specCopy, specWith, withPatterns, type CustomPattern } from '../../model/cadHatch';
import { circlePts, isAssociative, loopOf, lostAssociation } from '../../model/cadHatchAssoc';
import { keepComputerPatterns, loadComputerPatterns } from '../../model/cadPatternStore';
import { erasedOf, restoredErased, shownView, withErased, type ErasedParts } from '../../model/cadErased';
import { CIRCUIT_ATTRIBUTES } from '../../model/cadLoads';
import PlanSymbolIcon from './PlanSymbolIcon';
import { cableLabel, cablesOf, circuitLabel, circuitTag, circuitWay, finalCircuits, LV_PALETTE, PALETTE_GROUPS, moveItem, placedOn, placeItem, placeAccessory, placeLvPoint, removeItem, rotateAccessories, rotateLvPoints, type PaletteItem, type PlacedItem } from '../../model/cadDevices';
import { addSketch, addSketchBatch, withSketchItems, pointStyleOut, insBaseOut, blockDefsOut, arcStartCentreEnd, arcThrough, circle2P, circleThrough, dimLabel, dimMeasure, dimOf, linearDir, nextDim, ellipseOf, polygonPts, itemAt, moved, rectangle, removeSketch, rotated, segmentsOf, shapesOut, sketchOf, trayLength, TRAY_LAYER, TRAY_SERVICES, TRAY_WIDTHS, typedPoint, updateSketch, withText } from '../../model/cadSketch';
import { canConvertToCloud, cloudSourceLabel, convertObjectToCloud, parseReverseChoice, REVCLOUD_OBJECT_PROMPT, REVCLOUD_PROMPT, REVCLOUD_REVERSE_PROMPT, reverseCloud, type CloudAsk } from '../../model/cadRevcloud';
import { sketchSnapper } from '../../model/cadSnap';
import { expandPickable, groupItems, groupOfItem, groupsOf, groupsOut, parsePickStyleInput, pickStylePrompt, toggleGroupSelection, ungroupItems, withCopiedGroups } from '../../model/cadGroups';
import { devicesBySelection, drawingObjectsBySelection, lastPickableSketch, parseSelectionMode, prevSelectionTracker, resolvePreviousSelection, selectionBounds, selectionLabel, selectionPreview, selectionPrompt, sketchBySelection, stepSelectionMode, type ActiveSelectionMode } from '../../model/cadSelection';
import { angUndoState, isCommandUndo, OWNS_UNDO, pushItemsUndo, pushLineUndo, stepCommandUndo, type CommandUndoEntry } from '../../model/cadCommandUndo';
import { routeSettings, sizeRoute, trayPlanOf } from '../../calc/cableTray';
import { fittingCounts, trayFittings, type TrayFitting } from '../../model/cadTrayFittings';
import type { DtagShow, SketchItem } from '../../types';
import { ELV_PALETTE, elvPlacedOn, elvSystemOf, isElvType, moveElv, placeElv, removeElv } from '../../components/elv/elvCadDevices';
import { canFill, coverageGaps, coverageNote, elvLayer, fillAt, fillRooms, rotate as rotateElv, SYSTEM_LABEL } from '../../components/elv/elvPlan';
import { safeFileName, saveBinary, saveBinaryAt, savePdf, saveText } from '../../util/files';
import { angleDeg, areaOf, boxOf, distance, inside, m, m2, roomAround, segmentsOn } from '../../model/cadMeasure';
import { layerMapFor, layersWith, roomsFromPlan, withLayerMap } from '../../model/cadRooms';
import { layerStatsOf, objectPath, outlinePoints, planOfView } from '../../model/cadViewPlan';
import { planDrawings, scheduleSummary, updateSchedules } from '../../model/cadPlanSchedules';
import { arcPoints, isWired, levelWiring, toggleWiring, wireBoard, wireLevel, type WiringArc } from '../../model/cadWiring';
import { buildingInfoOf, roomTypesOf } from '../../calc/building';
import { planOfLevel, plansOf, replacePlan, withoutLevelPlan, withPlanBase } from '../../model/cadPlans';
import { belowPlacement, levelBelowOf } from '../../model/levelBelow';
import { newerInFolder, withFolderPlans } from '../../model/planFolder';
import PlansFromFolder from './PlansFromFolder';
import { levelTree, type LevelNode } from '../../model/levelTree';
import CadLevelTree from './CadLevelTree';
import type { PlanTarget } from '../../model/planTarget';
import { CAD_UNITS, planScale } from '../../model/cadUnits';
import CadLayerTable from '../CadLayerTable';
import CadTabs from './CadTabs';
import LevelCheckPanel from './LevelCheckPanel';
import { checkLevel, type LevelFinding } from '../../model/levelCheck';
import RoomLightingPanel, { lightingOf, LUX_START, type LuxSettings } from './RoomLightingPanel';
import SocketRoomPanel, { SOCK_START, socketItemOf, type SockSettings } from './SocketRoomPanel';
import { placeRoomLights } from '../../model/roomLights';
import RoomDeviceTemplatePanel from './RoomDeviceTemplatePanel';
import { approveLvRoomTemplate, proposeLvRoomTemplate, type RoomDeviceTemplateKind, type RoomDeviceTemplateScope } from '../../model/roomDeviceTemplate';
import ContainmentSegmentPanel from './ContainmentSegmentPanel';
import { checkLvContainment, type ContainmentSegmentCheck } from '../../model/cadContainmentCheck';
import { approveElvRoomTemplate, proposeElvRoomTemplate } from '../../components/elv/elvRoomTemplate';
import EmergencyPanel, { EM_PROMPT, EM_START, emFitting, type EmSettings } from './EmergencyPanel';
import LvRoutePlannerPanel, { type LvRouteMode } from './LvRoutePlannerPanel';
import ElvRoutePlannerPanel from '../../components/elv/ElvRoutePlannerPanel';
import { approveElvCadRoute, checkElvRoute, elvCadRouteLabels, elvCadRouteSketches, elvRouteLayer, ELV_ROUTE_RULES, type ElvSystem } from '../../components/elv/elvCadRoutes';
import { EMPHASIS_LABEL, emergencyLayout, OPEN_AREA_M2, type EmphasisKind } from '../../calc/emergencyLighting';
import { placeEmergency } from '../../model/emergencyPlace';
import { lengthBreakdown, pullCadLengths } from '../../model/cadLengths';
import { dtagLeader, dtagPlace, dtagState, dtagText, dtagUpdate, parseShow, DTAG_SHOWS, taggable, unlinkIfEdited, updateLine, type DtagPlaceMode } from '../../model/cadDeviceTags';
import { alongLabel, COUNT_HEAD, countByLayer, countRows, deviceTypeName, drawnTable, lblDefault, lengthLabel, lengthSum, parseEvery, segmentAt, SUM_HEAD, sumLines, sumRows, toTsv, trayTags, type LabelSide } from '../../model/cadLengthTools';
import { LV_ROUTE_LIMITS, planLvRoutes, type LvRoutePlan, type LvRoutePrecision } from '../../model/lvRoutePlanner';
import { EMERGENCY_ITEMS, SWITCH_TYPES } from '../../model/cadDevices';
import { openFor, planLevel, setPlanLevel } from './cadFileMenu';
import { pathOfPlan, rememberPath, type CadExport, type SavedCopy } from './cadState';
import CadOptions from './CadOptions';
import { keepLibraries } from './cadSettingsFile';
import type { OptAt } from '../../model/cadOptions';
import CadSaveAs, { CloseUnsaved } from './CadSaveAs';
import { cadFileMenu } from './cadFileMenu';
import { cursorModeOf, DRAFT_DEFAULTS, layerSettingsOf, OSNAP_BITS, pickRadiusPx, type DraftSettings, type OsnapMode } from '../../model/cadDraft';
import { CABLE_HEAD, cableRows, DEVICE_HEAD, deviceRows } from '../../model/cadExports';
import { toDxf } from '../../docs/dxf';
import { changeViewports, DrawingViewportPanel, layoutOverlay, layoutsOf, LayoutTabs, moveLayout, newLayout, patchViewport, TablePanel, ViewportPanel, vpId, type DrawingTab } from './CadLayouts';
import { patchTable, TABLE_WIDTH, tableId, tableName, tablesOf, withTables, type TableKind } from '../../model/sheetTables';
import { layoutExtent, layoutPaper, layoutRegion, layoutViewports, PLAN_LABEL, PLAN_TYPES, planLegendLabels, planScale as sheetScale } from '../../docs/planLayout';
import { drawingLayoutFromTemplate, layoutsFromTemplates, loadLayoutTemplates, saveLayoutTemplates, sheetWithTemplate, templateFromFileLayout, templateFromPaper, templateFromSheet, withLayoutTemplate, type LayoutTemplate } from '../../model/layoutTemplates';
import { layoutDesign, layoutPlotHtml } from '../../docs/layoutPlot';
import { CopyLevelsDialog } from './CopyLevelsDialog';
import { ImportLayoutsDialog, LayoutManagerDialog, LayoutPaperDialog, LayoutPlotDialog, LayoutTemplatesDialog, ScaleListDialog } from './CadLayoutDialogs';
import { applySetupManaged, copyManaged, deleteManaged, managerRows, moveManaged, renameManaged, type ManagerCtx } from './cadLayoutManager';
import { setupsOf, tablesOf as penTablesOf } from '../../model/plotSetup';
import { plotPrinter, setPlotPrinter } from '../../util/printers';
import type { PalettePref, ThemePref } from '../../theme/theme';
import { alignView, arrangementOf, arrangeViewports, clipViewport, copyViewport, fitView, isFrozen, isLocked, resetVpOverrides, scalesOf, toggleFrozen, unclipViewport, vpLayerOverrideOf, vpName, vpOverrideCount, vpToModel, vpWindow, withScales, withVpLayerOverride, type PlanViewport } from '../../model/planViewports';
import { renumber, setOf, type PlanType } from '../../model/drawingSet';
import { PublishDialog, SheetWorkspace } from '../sld/SheetWorkspace';
import type { MarkupTool } from '../sld/markupTools';
import type { SheetUi } from '../sld/sheetUi';
import type { CalcRun } from '../../calc/runs';
import { exportDrawingSet } from '../docs/sheetRender';
import { pickedRoom, putRooms, renameRoom, setRoomType } from '../../model/floorPlanActions';
import { floorLabel, floorList, type Floor } from '../../model/levels';
import { circuitRoom, nextWithRoom, pointMax } from '../../model/circuitRoom';
import { circuitsWithoutRoomSockets, placeRoomSockets, shareSockets, socketLayout, wallNear } from '../../model/roomSockets';
import { planRoomLights, planRoomSets, ROOM_SCOPE_MAX, roomsInScope, scopeCounts, type RoomScope } from '../../model/roomScope';
import RoomScopeButtons from './RoomScopeButtons';
import CircuitPicker from './CircuitPicker';
import type { CadLayerMap, CadLayerRole, Project } from '../../types';
import { fmtFixed, fmtUpTo } from '../../util/format';
import DeviceToolbar from './DeviceToolbar';
import { AnnoPanel, type HatchOpts } from './AnnotatePanel';
import { HatchStrip, type HatchOriginAt, type HatchPick } from './HatchStrip';
import { annoOf, centreOf, hatchArea, hatchBox, hatchBoundaryItems, hatchItem, hatchOutline, hatchOutlinePts, islandsIn, HATCH_START, leaderItems, northArrowItems, roomTagItems, symbolUnits, SYMBOL_R_MM, textUnits, unitsPerPaperMm, type HatchSpec } from '../../model/cadAnnotate';
import { alignedTo, alignEdge, cased, centredAt, ISO_TEXT_MM, justLabel, keynoteItems, legendNext, nextKeynote, numberText, oriented, padOf, parseFrame, parseJust, rejustified, spaced, textBox, textCorners, textHeightInfo, textWidth, untaggedRooms, withTextHeight, type AlignMode, type CaseMode, type OrientMode } from '../../model/cadText';
import { LayerPalette, layerRows, type LayerRow, type ViewportLayers } from './CadLayerManager';
import { PropertiesPalette } from './CadProperties';
import { isTbFile, LOGO_BOX, logoItems, saveTitleBlockFromCad, TB_FIELDS, TB_LAYERS, tbIdOf } from '../../model/titleBlockCad';
import { LOGO_FIELD } from '../../model/titleBlock';
import { AttachDialog, RefManager, useCadRefs } from './CadRefs';
import { placeRef, placeRefExtras, refGeometry, refNear, type CadRef, type RefGeometry } from '../../model/cadRefs';
import { readRefFile } from './refFiles';
import { blockStandIn, defsWithDrawingBlocks, missingBlockHandles, standInHandle, standInsFor, takeOverNote, takeOverSummary, type BlockInfo, type TakeOverCtx } from '../../model/cadTakeOver';
import { drawnLayers, effective, layersOut, layerStylesOf, matchedProps, styleOf, withProps, type LayerStyle, type ObjectProps } from '../../model/cadLayerStyle';
import { linetypesOf, MAX_LIN_BYTES, mergeLinetypes, parseLin, withLinetypes } from '../../model/cadLinetypes';
import { colourCss, colourLabel } from '../../model/cadColours';
import { parseScript, SCRIPT_CANCEL, scriptEcho, scriptEnd, scriptEscStop, scriptFailure, scriptPickAsk, scriptRefusal, SCRIPT_UNCHANGED, type ScriptLine } from '../../model/cadScript';
import { recordAlready, recordCancel, recordedText, recordPicked, recordPoint, RECORD_START, recordTyped, RECORD_VIEW_TOOLS, STOP_DROPPED, stopKept, STOP_NOT_RECORDING, STOP_NOTHING } from '../../model/cadRecord';
import { applyLayerPatch, archOnOf, attDispOf, currentLayerOf, drawingBaseOf, drawingBaseOverrideOf, extentsOf, isolate, layerFileOf, layersToChange, ltScaleOf, newLayerName, newLayerRefusal, newPropsOf, newVpFrozenLayers, renameLayer, renameState, restoreState, unisolate, updateState, withAttDisp, withCurrentLayer, withDrawingBase, withLayerFile, withLayerFilter, withLtScale, withNewLayer, withNewProps, withoutLayer, withoutLayerFilter, withoutState, withSavedState, BAD_CHARS, type LayerPatch, type LayerRestoreMask, type LayerStateSet } from '../../model/cadLayerState';
import { annoFindings, fixHeights, isoAtLeast, layoutScaleOf, paperScaleOf, rescaleItems, rescaleTotal, type AnnoCtx, type AnnoFinding } from '../../model/cadRescale';
import { emptyPurgeSet, filterPurgeNames, findUnused, parsePurgeKind, PURGE_KINDS, purgeSelected, purgeSummary, type PurgeKind, type PurgeSet } from '../../model/cadPurge';
import { canLengthen, decurvePolyline, fitPolyline, joinPolylines, lengthenItem, lengthenLength, nearEndOf, reverseItem, setClosed, setPolylineWidth, toPolyline, type LengthenMode } from '../../model/cadPedit';
import { followLinks, jumpLine, joinTexts, overkill, swlinkItems, textNumbers, tsumLine, tsumTotal, type TextPart } from '../../model/cadCleanup';
import { angleBetween, copiesToLayer, idMaker, mergeLayers, mergeRefusal, objectsOn, toLayer, walkOrder, walkStep } from '../../model/cadLayerTools';
import { arcSweepDeg, captureErased, createLastErasedStore, formatArcAngleMeasure, formatLinesAngleMeasure, formatRadiusMeasure, MEASUREGEOM_PROMPT, measureLinesAngle, measureRadius, OOPS_EMPTY, parseMeasureGeomOption, restoreErased } from './cadMeasureOops';
import { colorPrompt, formatLtScale, lineweightLabel, lineweightPrompt, linetypeLabel, linetypeListText, linetypePrompt, ltScalePrompt, parseColorInput, parseLineweightInput, parseLinetypeInput, parseLtScaleInput, type PropAsk } from './cadPropCmds';
import { DONUT_CENTRE_PROMPT, DONUT_DEFAULT_INSIDE, donutDefaultOutside, donutInsidePrompt, donutItem, donutOutsidePrompt, formatDonutNumber, nextOutsideDefault, parseDonutDiameter, type DonutStep } from './cadDonut';
import { attDispLabel, attDispPrompt, basePrompt, formatBaseCoord, parseAttDispInput } from './cadBaseAttdisp';
import { ED_START, EditToolPanel, kindOf, SketchToolbar, type EditSettings, type EditTool, type SketchEdit } from './SketchEditPanel';
import { arrayPolar, arrayRect, breakAt, chamfer, crossingsOf, edgesFor, explode, extend, extendPiece, fillet, gripMoved, gripsOf, isPath, join, aligned, alignOf, mirrored, offset, scaled, reachesOf, sketchInWindow, stretched, stretchPoints, throughDistance, trim, trimPiece, type Edit } from '../../model/cadEdit';
import { rotateClick, rotatePreviewAngle, rotatePrompt, rotateTyped, scaleClick, scalePreviewFactor, scalePrompt, scaleTyped, transformRubberLine, type RotateOpt, type ScaleOpt } from '../../model/cadTransformOpts';
import { ArrayPanel, ARL_START, MatchPanel, MATCH_START, SelectionPanel, type ArlSettings, type MatchSettings } from './DeviceEditPanel';
import { alongLine, arranged, circuitAfter, copyDevices, copyRotateDevices, deleteDevices, editsFor, inWindow, matchDevice, moveDevices, onBoard, placeAlong, renameBoard, replaceDevices, replacements, rotateDevices, toCircuit, typeOf, type DeviceEdit } from '../../model/deviceEdit';
import { isEl, isInput, isSelect, isTextArea, useOwnerWindow } from '../detached/ownerWindow';

type Pt = [number, number];
/** What Edit hatch asks of a click: the pattern's origin, an island to keep clear (add) or hatch again (remove), a hatch to copy. */
type HePhase = 'origin' | 'add' | 'remove' | 'match';
type Result =
  | { kind: 'dist'; a: Pt; b: Pt }
  | { kind: 'area'; points: Pt[]; how: 'corners' | 'object' | 'room' | 'trace'; name?: string }
  | { kind: 'object'; o: CadObject }
  | { kind: 'device'; it: PlacedItem }
  | { kind: 'sketch'; it: SketchItem };

const hex = (rgb: number) => (rgb === 0xff000007 ? 'var(--cad-ink)' : `#${rgb.toString(16).padStart(6, '0')}`);
/** The properties dock's width: default and limits (px), and where its side and width are kept. */
const DOCK_W = 280, DOCK_MIN = 220, DOCK_MAX = 480, DOCK_KEY = 'lvds.cad.dock';
/** The layer palette's docked width: default and limits (px), kept on this computer. */
const LAYER_W = 420, LAYER_MIN = 220, LAYER_MAX = 720, LAYER_KEY = 'lvds.cad.layersW';
/** Tools whose next point has a length and angle from the last one: the boxes of dynamic input. */
const POINT_TOOLS: CadTool[] = ['line', 'xline', 'ray', 'pline', 'tray', 'cable', 'dim', 'dimlin', 'dimal', 'move', 'copy', 'dist', 'area', 'trace', 'leader'];
const HELP = 'Commands: OPEN · CLOSE · CLOSEALL · SAVE (DXF) · SAVEDWG · ROOMS (add found rooms) · RA (click inside a room) · TRACE (trace a room) · PN (pick its name) · CT (cable tray run) · CR (cable route) · LR (link a line as a cable route) · SCHED (update schedules) · WC (wire circuits) · W1 (wire one) · TAGS · FILL (fill a room with an ELV device) · LUX (light a room by the lumen method) · RDT (room device template) · EM (emergency lighting) · SEL (select devices: Shift-click, or a window) · QS (quick select) · SELECTSIMILAR · ARL (array on line) · MA (match) · ALIGNH / ALIGNV / SPACE (the devices selected) · AL (align objects by points) · TR (trim) · EX (extend) · O (offset) · F (fillet) · CHA (chamfer) · BR (break) · J (join) · X (explode) · B (block from drawn objects: the dialog; -BLOCK on the command line) · I (the Blocks palette: this drawing, Recent, Library; -INSERT by name) · ATT (attribute definition for a block) · ATE (edit a block\'s attributes; or double-click it) · ATTEXT (the attributes as a table) · PO (point) · DIV (points at the divisions of an object) · ME (points every length along it) · PTYPE (point style) · DR (draw order: Front, Back, Above or Under an object) · TEXTTOFRONT (texts, dimensions, leaders over the rest) · MI (mirror) · SC (scale) · S (stretch) · AR (array) · CROP (BCROP, cut a block along an outline) · MP (match properties) · H (hatch) · HE (edit a hatch: pattern, spacing, angle, origin, islands; or double-click it) · BO (boundary: a closed polyline round an area) · LE (leader) · RT (room tag) · NORTH · PLANBASE (base point of the level) · LEVELBELOW (the level below, in grey) · LA (layer palette) · CLAYER (current layer) · LAYISO / LAYUNISO · OVERKILL · TSUM · TXT2MTXT · JUMP (CROSSOVER) · SWLINK (CONTROL) · LAYCUR / COPYTOLAYER / LAYMRG / LAYWALK (layer tools) · ID (point) · ANGLE (between two lines) · RESTOREDWG (erased drawing objects back) · COV (coverage) · L (line) · XL (XLINE, construction line) · RAY · PL (polyline, C closes) · REC · C (circle) · A (arc, 3 points) · T (text) · MT (notes in a box, lines wrapped to its width) · MLD (multileader) · MLEADERADD / MLEADERREMOVE · MLA (align multileaders) · MLEADERLAYER (layer of new multileaders) · MASK / WIPEOUT (a paper-colour area) · TABLE (TB, a table typed by hand) · CENTERMARK / CENTERLINE (centre lines) · MLC (collect them) · MLS (multileader style) · ED (edit a text, dimension or multileader in place, or double-click it) · TJ (justify texts) · TH (text height; TH and mm sets new text or the texts picked) · FIND (find and replace words in the texts; FIND and words) · TA (align or space texts) · TC (text case) · TPREFIX / TSUFFIX · TOR (readable text) · TCEN (centre between two points) · TCOPY (words of another text) · TFRAME (circle, box or hexagon round texts) · TMASK (mask under texts) · TCOUNT (numbered texts) · DTAG (tags that follow devices; DTAG U brings them up to date) · KN (keynote with a legend) · RTALL (tag all rooms) · DIM (click a line, arc or circle, or two points) · DLI (linear) · DAL (aligned) · DRA (radius) · DDI (diameter) · DAN (angular) · DAR (arc length) · DJO (jogged radius) · DOR (ordinate; D sets its datum) · QDIM (a row of dimensions over a pick) · DIMSPACE (space rows of dimensions) · DIMBREAK (gaps where lines cross a dimension) · DIMTEDIT (move or turn a dimension\'s text) · DIMLAYER (layer of new dimensions) · ST (text style; STYLE R and a name makes it current) · D (dimension style; DIMSTYLE A updates the dimensions picked) · M (move) · CO (copy) · COPYCLIP (Ctrl+C) · COPYBASE (Ctrl+Shift+C) · PASTECLIP (Ctrl+V) · PASTEORIG · RO (rotate) · E (erase) · DI (distance) · AREA (O = object) · RA (room area) · DEV (add device) · M (move) · E (delete) · LI (inspect) · FIT (ZE) · Z (zoom: W window, P previous, S scale) · LAYERS (layers panel) · OSNAP (F3) · GRID (F7) · ORTHO (F8) · SNAP (F9) · POLAR (F10) · OTRACK (F11) · DYN (F12) · LWT · DS (drafting settings) · LEGEND (LG) / NOTES (a legend or notes table on a layout, moved by its frame) · SAVEAS · EXPORT · PUBLISH · F2 history · Esc cancels, Enter or Space ends a step or repeats the last command.';
/** Bind's count in the Save line: reference lines, texts and hatches. */
const boundText = (shapes: { kind: string }[]) => {
  const n = (k: string) => shapes.filter((x) => x.kind === k).length, en = (v: number) => v.toLocaleString('en-GB');
  const [l, t, h] = [n('line'), n('text'), n('hatch')];
  return [`${en(l)} reference line${l === 1 ? '' : 's'}`, t ? `${en(t)} text${t === 1 ? '' : 's'}` : '', h ? `${en(h)} hatch${h === 1 ? '' : 'es'}` : ''].filter(Boolean).join(', ');
};
/** LAYCUR, COPYTOLAYER, LAYMRG, LAYWALK, ID and ANGLE (src/model/cadLayerTools.ts): the word each says first, and what each asks next. */
const NO_IDS: ReadonlySet<string> = new Set();
const LH_NAME: Partial<Record<CadTool, string>> = { laycur: 'LAYCUR', copytolayer: 'COPYTOLAYER', laymrg: 'LAYMRG', laywalk: 'LAYWALK', idpoint: 'ID', angle: 'ANGLE' };
type MeasureGeomHk = { mode: 'choose' } | { mode: 'radius' } | { mode: 'angle'; first?: [Pt, Pt] };
type LayerHk = { step: 'pick' | 'layer' | 'obj' | 'create' | 'from' | 'fromName' | 'into' | 'intoName' | 'confirm' | 'walk' | 'point' | 'first' | 'second'; ids?: string[]; name?: string; from?: string; into?: string; seg?: [Pt, Pt] };
/** OVERKILL, TSUM, TXT2MTXT, JUMP and SWLINK (src/model/cadCleanup.ts): the word each says first, and what each asks next. */
const CK_NAME: Partial<Record<CadTool, string>> = { overkill: 'OVERKILL', tsum: 'TSUM', txt2mtxt: 'TXT2MTXT', jump: 'JUMP', swlink: 'SWLINK', rescale: 'RESCALE', annocheck: 'ANNOCHECK', purge: 'PURGE', dtable: 'DTABLE', pedit: 'PEDIT', lengthen: 'LENGTHEN', reverse: 'REVERSE' };
/** RESCALE and ANNOCHECK (src/model/cadRescale.ts) take the same hook: `from`, `to` (RESCALE); `mode`, `paper`, `pscale`, `min`, the findings and the one shown (ANNOCHECK); `-PURGE` uses `pu*`; `DTABLE` uses `dtKind`; `PEDIT`/`LENGTHEN`/`REVERSE` use `pe*`/`len*`. */
type CleanHk = { step: 'pick' | 'tol' | 'after' | 'where' | 'line' | 'mode' | 'sw' | 'lights' | 'rsFrom' | 'rsScope' | 'rsSel' | 'acSrc' | 'acPaper' | 'acScale' | 'acMin' | 'acLoop' | 'puKind' | 'puPattern' | 'puAsk' | 'puEach' | 'dtKind' | 'dtPlace' | 'pePick' | 'peConvert' | 'peOpt' | 'peWidth' | 'lenMode' | 'lenVal' | 'lenPick' | 'revPick'; ids?: string[] | 'all'; parts?: TextPart[]; line?: string; sw?: string; lights?: string[];
  from?: number; to?: number; mode?: 'layouts' | 'paper'; paper?: string; pscale?: number; min?: number; finds?: AnnoFinding[]; at?: number;
  puKind?: PurgeKind | 'all'; puList?: { kind: PurgeKind; name: string }[]; puIdx?: number; puKeep?: PurgeSet; dtKind?: DataTableKind;
  peId?: string; lenMode?: LengthenMode; lenVal?: number };
const PROMPT: Record<CadTool, string> = {
  none: 'Click an object to see what it is.',
  dist: 'DI  Specify first point:',
  area: 'AREA  Specify first corner point or [Object]:',
  containment: 'CONTAINMENTCHECK  Select an LV cable-tray segment:',
  check: 'CHK  The list is in the side panel: click a line to go there.',
  room: 'ROOM  Click inside a room (its outline comes from the walls):',
  trace: 'TRACE  Specify first corner of the room:',
  name: 'NAME  Click the room name on the drawing:',
  tray: 'TRAY  Specify start point of the tray run:',
  cable: 'ROUTE  Specify start point of the cable route:',
  link: 'LINK  Click a line of the drawing: it becomes the cable route:',
  dev: 'DEV  Specify insertion point:',
  fill: 'FILL  Click inside a room: the ELV device chosen is placed at its coverage spacing:',
  lux: 'LUX  Point at a room to see its lights by the lumen method, click to keep them:',
  sockroom: 'SOCK  Click inside a room: its sockets along the walls, then Place:',
  roomtemplate: 'RDT  Click one room to preview its coordinated LV and ELV devices:',
  em: 'EM  Escape route: click its points from the far end to the exit, Enter to finish:',
  arl: 'ARL  Array on line: click the start of the line:',
  match: 'MA  Match: click the device (or drawn object) to copy from:',
  matchprop: 'MATCHPROP  Select the source object:',
  hatch: 'HATCH  Pick an internal point (inside a closed object or a room), or use the Hatch strip: Select, Set point, Match:',
  hatchedit: 'HATCHEDIT  Select a hatch (its settings are in the Hatch strip):',
  boundary: 'BOUNDARY  Pick internal point or [Islands] <Islands on>:',
  laycur: 'LAYCUR  Select objects:',
  copytolayer: 'COPYTOLAYER  Select objects:',
  laymrg: 'LAYMRG  Select an object on the layer to merge:',
  laywalk: 'LAYWALK  [Next/Previous/Done] <Next>:',
  idpoint: 'ID  Specify point:',
  angle: 'ANGLE  Select the first line:',
  measuregeom: MEASUREGEOM_PROMPT,
  overkill: 'OVERKILL  Select objects or Enter for all drawn lines:',
  rescale: 'RESCALE  From 1:<100> to 1:<200>:',
  annocheck: 'ANNOCHECK  Check [Each layout/Paper and scale] <Each layout>:',
  purge: 'PURGE  [Blocks/Layers/Text styles/Dim styles/Multileader styles/Linetypes/All] <All>:',
  dtable: 'DTABLE  [Luminaires/Boards/Cables/Trays/Rooms] <Luminaires>:',
  pedit: 'PEDIT  Select polyline (or line/arc to convert):',
  lengthen: 'LENGTHEN  Select an object or [DElta/Percent/Total] <Total>:',
  reverse: 'REVERSE  Select lines or polylines to reverse:',
  tsum: 'TSUM  Select texts:',
  txt2mtxt: 'TXT2MTXT  Select texts:',
  jump: 'JUMP  Select the line that jumps:',
  swlink: 'SWLINK  Select the switch:',
  leader: 'LEADER  Specify leader arrow point:',
  mleader: 'MLEADER  Specify leader arrowhead location:',
  mleaderadd: 'MLEADERADD  Select a multileader:',
  mleaderremove: 'MLEADERREMOVE  Select a multileader:',
  mleaderalign: 'MLEADERALIGN  Select multileaders:',
  mleadercollect: 'MLEADERCOLLECT  Select multileaders:',
  rtag: 'ROOMTAG  Click inside a room:',
  tjust: 'TJUST  Select texts (click, Shift-click or a window), then Enter:',
  talign: 'TALIGN  Select texts (click, Shift-click or a window), then Enter:',
  tcase: 'TCASE  Select texts, then Enter:',
  tprefix: 'TPREFIX  Select texts, then Enter:',
  tsuffix: 'TSUFFIX  Select texts, then Enter:',
  torient: 'TORIENT  Select texts, then Enter:',
  tcen: 'TCEN  Select the text, then Enter:',
  tcopy: 'TCOPY  Select the texts to change, then Enter:',
  rtall: 'ROOMTAGALL  Tag [All rooms/Untagged only] <Untagged>:',
  tframe: 'TFRAME  Select texts, then Enter:',
  tmask: 'TMASK  Select texts, then Enter:',
  tcount: 'TCOUNT  Prefix <>:',
  lensum: 'LENSUM  Select lines, polylines, trays or routes:',
  lentxt: 'LENTXT  Select trays, routes, lines or polylines:',
  traytag: 'TRAYTAG  Select trays:',
  count: 'COUNT  [Layer/Table/Copy] <Done>:',
  lbl: 'LBL  Select a line or a segment:',
  dtag: 'DTAG  Select devices or boards:',
  keynote: 'KEYNOTE  Number (Enter: the next):',
  th: 'TXTHEIGHT  Select texts and dimensions, then Enter (Enter with none: the height for new text):',
  north: 'NORTH  Specify insertion point:',
  planbase: 'PLANBASE  Pick the same grid point on every level (for example grid A/1):',
  base: 'BASE  Enter base point <0,0>:',
  group: 'GROUP  Select objects:',
  ungroup: 'UNGROUP  Select a group:',
  wire: 'WIRE  Click a device: its circuit is wired (or its wiring taken off):',
  move: 'MOVE  Select object, then specify base point:',
  copy: 'COPY  Select object, then specify base point:',
  copybase: 'COPYBASE  Specify base point:',
  paste: 'PASTECLIP  Specify insertion point:',
  zoom: 'ZOOM  [Window/Previous/Scale/Extents] <Window>:',
  zoomwin: 'ZOOM  First corner:',
  zoomscale: 'ZOOM  Scale factor (2, 0.5 or 2x):',
  pan: 'PAN  Drag to pan. Enter or Esc to end:',
  selsim: 'SELECTSIMILAR  Select objects or [Settings]:',
  rotate: 'ROTATE  Select object, then specify base point:',
  mirror: 'MIRROR  Select objects (click them), then Enter:',
  scale: 'SCALE  Select objects (click them), then Enter:',
  align: 'ALIGN  Select objects:',
  stretch: 'STRETCH  Drag a window (right to left) round the points to move:',
  trim: 'TRIM  Select the part to cut away (Shift-click extends):',
  extend: 'EXTEND  Select the end to lengthen (Shift-click trims):',
  offset: 'OFFSET  Select object to offset or [Exit]:',
  fillet: 'FILLET  Select first object or [Radius/Trim]:',
  chamfer: 'CHAMFER  Select first line or [Distance/Trim]:',
  break: 'BREAK  Select the object where it breaks:',
  join: 'JOIN  Select the lines and polylines to join, then Enter:',
  explode: 'EXPLODE  Select a polyline or rectangle:',
  array: 'ARRAY  Select objects (click them), then Enter:',
  line: 'LINE  Specify first point:',
  xline: 'XLINE  Specify a point:',
  ray: 'RAY  Specify start point:',
  pline: 'PLINE  Specify start point:',
  rect: 'RECTANG  Specify first corner point:',
  circle: 'CIRCLE  Specify center point or [2P/3P]:',
  donut: 'DONUT  Specify inside diameter of donut <0>:',
  circle2p: 'CIRCLE  Specify first end of the diameter:',
  circle3p: 'CIRCLE  Specify first point on the circle:',
  circled: 'CIRCLE  Specify center point (then the diameter):',
  arcsce: 'ARC  Specify start point (then the centre, then the end, anticlockwise):',
  polygon: 'POLYGON  Specify center (type a number first for the sides), or [Inscribed/Circumscribed]:',
  ellipse: 'ELLIPSE  Specify center, or [Axis end]:',
  revcloud: REVCLOUD_PROMPT,
  wipeout: 'MASK  Specify first corner or [Polygonal] <Rectangular>:',
  table: 'TABLE  Rows, columns and heading in the dialog:',
  centermark: 'CENTERMARK  Select circle or arc to add centre mark:',
  centerline: 'CENTERLINE  Select first line:',
  arc: 'ARC  Specify start point:',
  text: 'TEXT  Specify start point of text:',
  mtext: 'MTEXT  First corner:',
  draworder: 'DRAWORDER  Select objects:',
  texttofront: 'TEXTTOFRONT  [Text/Dimensions/Leaders/All] <All>:',
  point: 'POINT  Specify a point:',
  divide: 'DIVIDE  Select object to divide:',
  measure: 'MEASURE  Select object to measure:',
  block: 'BLOCK  Block name:',
  blockpick: 'BLOCK  Specify base point:',
  insert: 'INSERT  Insertion point or [Scale/Rotate]:',
  attedit: 'ATTEDIT  Select a block:',
  attpick: 'ATTDEF  Specify insertion point:',
  attsync: 'ATTSYNC  Select a block or [Name]:',
  dim: 'DIM  Select a line, arc or circle, or specify first extension line origin:',
  dimlin: 'DIMLINEAR  Specify first extension line origin:',
  dimal: 'DIMALIGNED  Specify first extension line origin:',
  dimcont: 'DIMCONTINUE  Specify second extension line origin (from the last dimension):',
  dimbase: 'DIMBASELINE  Specify second extension line origin (from the last dimension):',
  qdim: 'QDIM  Select geometry to dimension:',
  dimspace: 'DIMSPACE  Select base dimension:',
  dimbreak: 'DIMBREAK  Select dimensions to add or remove breaks:',
  dimtedit: 'DIMTEDIT  Select dimension:',
  dimrad: 'DIMRADIUS  Select arc or circle:',
  dimdia: 'DIMDIAMETER  Select arc or circle:',
  dimang: 'DIMANGULAR  Select arc, circle, line or <specify vertex>:',
  dimarc: 'DIMARC  Select arc segment:',
  dimjog: 'DIMJOGGED  Select arc or circle:',
  dimord: 'DIMORDINATE  Specify feature location or [Datum]:',
  textedit: 'TEXTEDIT  Select a text or dimension:',
  xattach: 'XATTACH  Specify insertion point:',
  xclip: 'XCLIP  Click the corners of the clip outline, Enter to finish (two corners: a rectangle), or [Object] to pick a closed outline:',
  crop: 'CROP  Select a block to crop:'
};
const f2 = (s: string) => (s.trim() !== '' && Number.isFinite(Number(s)) ? Number(s).toFixed(2) : s);
/** The first prompt of a tool, with the edit tools' options and their values now (Enter takes the one in < >). */
/** No command, after one has ended: Space or Enter starts it again, and the command line says so. */
const repeatHint = (label: string) => `${PROMPT.none.replace(/\.$/, '')} · Space repeats ${label}`;
function editPrompt(tool: CadTool, s: EditSettings): string {
  if (tool === 'offset') return `OFFSET  Specify offset distance or [Through/Erase/Layer] <${s.through ? 'Through' : f2(s.offset)}>:`;
  if (tool === 'fillet') return `FILLET  Select first object or [Radius/Trim] <R ${f2(s.radius)}${s.trim ? '' : ', No trim'}>:`;
  if (tool === 'chamfer') return `CHAMFER  Select first line or [Distance/Trim] <${f2(s.d1)}, ${f2(s.d2)}${s.trim ? '' : ', No trim'}>:`;
  return PROMPT[tool];
}
const OFFSET_SIDE = 'OFFSET  Specify point on side to offset:';
const CROP_OUTLINE = 'CROP  Click the corners of the crop outline, Enter to finish (two corners: a rectangle), or [Circle/Object]:';
const NO_PARTS: ErasedParts = { objects: [], ranges: [] };
/** CROP: the block of the drawing (or the drawn items) being cut, and where the command is. */
type CropTarget = { handle: string; label: string } | { items: string[]; label: string };
type CropState = { step: 'pick' | 'confirm' | 'outline' | 'centre' | 'radius' | 'object' | 'side'; target?: CropTarget; centre?: Pt; outline?: CropBoundary };
const arrayType = (s: EditSettings) => `ARRAY  Enter array type [Rectangular/Polar] <${s.polar ? 'Polar' : 'Rectangular'}>:`;
const ALIGN_SAY = ['ALIGN  Specify first source point:', 'ALIGN  Specify first destination point:', 'ALIGN  Specify second source point or <continue>:', 'ALIGN  Specify second destination point:'];
const ALIGN_ASK = 'ALIGN  Scale objects to the alignment points? [Yes/No] <No>:';
/** Quick dimension: where the row goes, with the way it is laid; and the most it draws at once. */
const qdimWhere = (mode: QdimMode) => `QDIM  Specify dimension line position, or [Continuous/Baseline] <${mode === 'continuous' ? 'Continuous' : 'Baseline'}>:`;
const QDIM_MAX = 300;
const DIMSPACE_GAP = 'DIMSPACE  Enter value or [Auto] <Auto>:';
const BRK_BY = 'DIMBREAK  Select objects to break the dimensions or [Auto/Remove] <Auto>:';
const TEDIT_WHERE = 'DIMTEDIT  Specify new location for dimension text or [Left/Right/Center/Home/Angle]:';
/** The Dimensions panel's pick-and-place tools (Quick, Adjust space, Break, Text position): their own steps. */
const DQ_TOOLS: CadTool[] = ['qdim', 'dimspace', 'dimbreak', 'dimtedit'];
/** Objects of the opened drawing that Break does not break at: their words, fills and points. */
const NO_BREAK_KINDS = new Set(['text', 'mtext', 'attrib', 'hatch', 'solid', 'point']);
const mirrorAsk = (s: EditSettings) => `MIRROR  Erase source objects? [Yes/No] <${s.keep ? 'No' : 'Yes'}>:`;
/** Layer of the cable routes drawn or linked in the app. */
const CABLE_LAYER = 'E-CABLE';
type RouteService = 'lv' | 'elv';
const elvTrayService = (system: ElvSystem, service: string | undefined) => service === 'ELV'
  || (system === 'fire-alarm' && service === 'Fire alarm') || ((system === 'ict' || system === 'cctv') && service === 'Data');
/** The smallest room of a level whose outline (metres) is around a point (drawing units, `k` metres per unit). */
function roomAtPointOf(p: Project, f: { ref: { building: string; level: string } }, at: Pt, k: number) {
  return buildingInfoOf(p).rooms
    .filter((r) => r.buildingId === f.ref.building && r.levelId === f.ref.level && (r.outline?.length ?? 0) >= 3 && inside([at[0] * k, at[1] * k], r.outline!))
    .sort((a, b) => a.areaM2 - b.areaM2)[0];
}
const pathLength = (pts: Pt[]) => pts.slice(1).reduce((t, q, i) => t + distance(pts[i], q), 0);
/** Layers for what is drawn in the app (written into the DXF on save). */
const DRAW_LAYER = 'LV-SKETCH', ANNO_LAYER = 'LV-ANNO';
/** Layers of the circuit wiring and its tags (written into the DXF / DWG on save). */
const WIRING_LAYER = 'E-LV-WIRING', TAG_LAYER = 'E-LV-TAGS';
/** The edit tools on what was drawn (Draw → Edit, Mirror / Scale / Stretch in Modify), and those that work on objects
 * picked first. */
const EDIT_TOOLS: CadTool[] = ['draworder', 'texttofront', 'trim', 'extend', 'offset', 'fillet', 'chamfer', 'break', 'join', 'explode', 'mirror', 'scale', 'align', 'stretch', 'array', 'tjust', 'th', 'talign', 'tcase', 'tprefix', 'tsuffix', 'torient', 'tcen', 'tcopy', 'tframe', 'tmask'];
/** The most objects a shadow before the click shows (pasted ones too); above it only the rubber line does. */
const SHADOW_MAX = 2000;
const PICK_FIRST: CadTool[] = ['draworder', 'join', 'mirror', 'scale', 'align', 'array', 'tjust', 'th', 'talign', 'tcase', 'tprefix', 'tsuffix', 'torient', 'tcen', 'tcopy', 'tframe', 'tmask'];
/** The text tools: on the texts picked first, then a value on the command line (TCEN and TCOPY: points or a text clicked). */
const TEXT_TOOLS: CadTool[] = ['tjust', 'th', 'talign', 'tcase', 'tprefix', 'tsuffix', 'torient', 'tcen', 'tcopy', 'tframe', 'tmask'];
/** The tools that change the objects picked: started with objects of the opened drawing picked, they take them over as drawn objects
 * first. COPY, ARRAY and MIRROR (originals kept) copy the drawing's objects as they are, and take nothing over. */
const TAKE_OVER_TOOLS: CadTool[] = ['move', 'rotate', 'scale', 'stretch', 'offset', 'trim', 'extend', 'break', 'fillet', 'chamfer', 'join', 'explode', 'align', 'matchprop', 'draworder', 'textedit', 'hatchedit', ...TEXT_TOOLS];
/** Edits of the toolbar and the menus that start a tool (the tool takes the objects over), and those that change nothing of the objects:
 * neither takes objects of the opened drawing over in `editSketch`. */
const TOOL_EDITS: SketchEdit[] = ['move', 'copy', 'rotate', 'mirror', 'scale', 'array', 'trim', 'extend', 'offset', 'fillet', 'chamfer', 'break', 'jointool'];
/** What takes a block of the opened drawing over whole (as one insert); every other tool and edit takes over its pieces. */
const WHOLE_TOOLS: CadTool[] = ['move', 'rotate', 'scale', 'stretch', 'align', 'matchprop', 'draworder'];
const WHOLE_EDITS: SketchEdit[] = ['edatt', 'bedit', 'refedit', 'blkreplace', 'blkreset', 'blkexplode', 'blkcount', 'selblock'];
const NO_TAKE_OVER: SketchEdit[] = ['erase', 'deselect', 'props', 'isolate', 'count', 'qmeasure', 'similar', 'filter', 'clipboard', 'addsel', 'repeat', 'find', 'qselect', 'selblock', 'blkcount'];
/** Edits that open a box or a dialog of their own: the take-over stays as a step of its own. */
const OWN_STEP: SketchEdit[] = ['mkblock', 'ntwidth', 'edatt', 'bedit', 'refedit', 'hedit', 'horigin'];
/** The multileader tools (S12 of the 2D gap plan): MLEADER draws one; the others work on those picked or clicked. */
const ML_TOOLS: CadTool[] = ['mleader', 'mleaderadd', 'mleaderremove', 'mleaderalign', 'mleadercollect'];
/** What a multileader tool is waiting for: the multileaders to work on (pick), the one to align to (ref), the direction
 * (dir), or where the collected one goes (where); `target` is the multileader Add and Remove work on. */
type MlState = { step: 'pick' | 'ref' | 'dir' | 'where'; ref?: string; target?: string; mode: 'vertical' | 'horizontal' };
const ML_WHERE = 'MLEADERCOLLECT  Specify collected multileader location or [Vertical/Horizontal] <Vertical>:';
const MTEXT_CORNER = 'MTEXT  Opposite corner or [Height/Justify/Width]:';
const MTEXT_JUST = (j?: NoteAttach) => `MTEXT  Justify [TL/TC/TR/ML/MC/MR/BL/BC/BR] <${j ?? 'TL'}>:`;
const MTEXT_TYPE = (isNew: boolean) => `MTEXT  Type the note (Enter starts a new line); Ctrl/⌘+Enter or OK keeps it, Esc ${isNew ? 'cancels' : 'leaves it as it was'}:`;
type DrMode = 'front' | 'back' | 'above' | 'under';
/** Where the Blocks palette's library folder is remembered on this computer. */
const LIB_KEY = 'lvds.cad.blockFolder';
const DR_OPTIONS = 'DRAWORDER  [Above objects/Under objects/Front/Back] <Back>:';
const DR_REF = 'DRAWORDER  Select reference objects:';
const TFRAME_PROMPT = 'TFRAME  Frame [Circle/Box/Hexagon/None] <Circle>:';
const TMASK_PROMPT = 'TMASK  Mask behind the text [Yes/No] <Yes>:';
const TCOUNT_PLACE = 'TCOUNT  Place text or [Select existing/Undo]:';
const TALIGN_PROMPT = 'TALIGN  Align [Left/Right/Centre/Top/Bottom/Spacing] <Left>:';
const TCASE_PROMPT = 'TCASE  Case [Upper/Lower/Title/Sentence] <Upper>:';
const TORIENT_PROMPT = 'TORIENT  Readable from [Bottom/Right/Both] <Both>:';
const TJUST_PROMPT = (now: string) => `TJUST  Justify [Left/Centre/Right/TL/TC/TR/ML/MC/MR/BL/BC/BR] <${now}>:`;
/** The objects TXTHEIGHT sets the height of. */
const hasTextHeight = (it: SketchItem) => it.kind === 'text' || it.kind === 'mtext' || it.kind === 'dim';
const TH_PROMPT = (mm: number, forNew: boolean) => `TXTHEIGHT  Height on paper (mm)${forNew ? ' for new text' : ''} ${ISO_TEXT_MM.join(' · ')} <${mm}>:`;
const DRAW_TOOLS: CadTool[] = ['point', 'line', 'xline', 'ray', 'pline', 'tray', 'cable', 'rect', 'circle', 'arc', 'text', 'dim', 'dimlin', 'dimal', 'dimcont', 'dimbase', 'move', 'copy', 'rotate', 'polygon', 'ellipse', 'circle2p', 'circle3p', 'circled', 'arcsce', 'revcloud', 'wipeout'];

/** The CAD view: a DWG / DXF drawing opened natively, as a CAD program shows it — model space, crosshair, snaps, layers,
 * a command line and a status bar. Engine in Rust (WebAssembly), desktop and web alike. Measure a distance, an area (by
 * corners, a closed object, or inside a room), and click any object to see what it is. */
const NO_ALIASES: OwnAliases = {};
const NO_KEYS: OwnKeys = {};

export default function CadPage({ cad, project, onChange: onChangeProp, onStatus, sheetUi, run: calcRun, onSheet, draft = DRAFT_DEFAULTS, autosaveMin = 2, onPrefs, aliases = NO_ALIASES, keys = NO_KEYS, appPrefs, folders, onOutput, onUndo, onRedo, canUndo = false, canRedo = false, undoLabel, redoLabel, onShow, onDetach, onDock, onMoveOut, onMoveBack, mcp }: {
  cad: CadState;
  /** Opens a board's load schedule, the SLD, the riser, the cable schedule or the ELV page (the right-click menus). */
  onShow?: (s: CadShow) => void;
  /** In the main window: moves Design CAD to a window of its own. */
  onDetach?: () => void;
  /** In Design CAD's own window: puts it back in the main window. */
  onDock?: () => void;
  /** A drawing's tab menu: moves it to a window of its own, or (in that window) back to the main window. */
  onMoveOut?: (v: CadView, at?: { x: number; y: number }) => void;
  onMoveBack?: (v: CadView, at?: { x: number; y: number }) => void;
  /** The project's undo and redo (UNDO, REDO and the right-click menu). */
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  /** What Undo and Redo would take back and do again ("Move"), for the right-click menus. */
  undoLabel?: string;
  redoLabel?: string;
  /** The MCP switch on the status bar, after Drafting settings (McpControl.tsx). */
  mcp?: McpSwitch;
  /** Drafting settings (DS), and the project's recovery-copy minutes, kept in Preferences by the app. */
  draft?: DraftSettings;
  autosaveMin?: number;
  onPrefs?: (p: { draft: DraftSettings; autosaveMin: number; app?: { theme: ThemePref; palette: PalettePref; cadLabels: boolean; ribbonOrder: string[]; aliases: OwnAliases; keys: OwnKeys } }) => void;
  /** The user's own typed names and keys (Options → Shortcuts & aliases), kept in Preferences by the app. */
  aliases?: OwnAliases;
  keys?: OwnKeys;
  /** The app's own settings Options shows on General and Display. */
  appPrefs?: { theme?: ThemePref; palette?: PalettePref; cadLabels?: boolean; ribbonOrder?: string[] };
  /** Options → Files & saving: the app's folder choosers (desktop app). */
  folders?: { chooseProjects: () => Promise<void>; chooseDatabase: () => Promise<void> };
  /** Options → Plot & publish: Page setups or Pen tables. */
  onOutput?: (which: 'setups' | 'pens') => void;
  project: Project;
  /** `join`: part of the step before it (a take-over of the drawing's objects and the edit after it undo together). */
  onChange: (next: Project, message: string, join?: boolean) => void;
  onStatus: (m: string) => void;
  /** The sheets' markup tools (shared with the Sheets ribbon): a layout tab's paper markups use them. */
  sheetUi?: SheetUi;
  /** The calculation run the sheets print. */
  run?: CalcRun;
  /** Page setup: the layout's sheet in Sheets. */
  onSheet?: (sheetId: string) => void;
}) {
  const ow = useOwnerWindow();
  useEffect(() => { // the web file picker opens in the window shown (the one last focused, with two windows)
    const set = () => setPickerDocument(ow.document, cad.slot);
    set();
    ow.addEventListener('focus', set);
    return () => { ow.removeEventListener('focus', set); setPickerDocument(null, cad.slot); };
  }, [ow, cad.slot]);
  const paperTool = sheetUi?.setTool;
  const onPlot = (id: string) => void exportDrawingSet(project, setOf(project), calcRun, false, onStatus, [id], false);
  const { view, tool } = cad;
  const projRef = useRef(project); projRef.current = project;
  // SCRIPT: the run in progress. Every change it makes after the first joins the first one's undo step (one ⌘Z undoes the run).
  const scrRef = useRef<{ name: string; lines: ScriptLine[]; total: number; i: number; echo: string; stepped: boolean; paused?: boolean } | null>(null);
  // RECORD: the lines kept so far (not saved with the project), and the tool a typed line has just started (so the tool's own start is not written twice).
  const recRef = useRef<string[] | null>(null);
  const recTyped = useRef<CadTool | null>(null);
  const recording = () => (recRef.current && !scrRef.current ? recRef.current : null);
  const [scrStep, setScrStep] = useState(0);
  const scrFile = useRef<HTMLInputElement>(null);
  const linFile = useRef<HTMLInputElement>(null);
  const onChange = (next: Project, message: string, join?: boolean) => {
    const s = scrRef.current;
    onChangeProp(next, message, join || (s?.stepped ? true : undefined));
    if (s) s.stepped = true;
  };
  const toolRef = useRef(tool); toolRef.current = tool;
  // Objects of the opened drawing taken over as drawn objects by the first edit (their handles erased, stand-ins added): the
  // edit that follows joins that step, and an edit given up undoes it. `seen`: the project has shown the take-over.
  const takenRef = useRef<{ file: string; handle: string; cmd: string; seen: boolean } | null>(null);
  const [toolTick, setToolTick] = useState(0);
  const pendingEdit = useRef<{ e: SketchEdit; arg?: string; cmd: string } | null>(null);
  const [editTick, setEditTick] = useState(0);
  /** The pieces of the drawing's objects as drawn objects, by handle, while the file and its erased list stay as they are. */
  const standCache = useRef(new Map<string, SketchItem[]>());
  /** What each cached object could not keep as it was (splines and partial ellipses as polylines…), for the take-over's message. */
  const standNotes = useRef(new Map<string, ReturnType<typeof takeOverSummary>>());
  /** The insert and block definition read for each cached Block object (none: not an insert, or unreadable); whether it stands in as one block is decided at each use. */
  const blockCache = useRef(new Map<string, BlockInfo | null>());
  /** The last reason a take-over was refused, said again once the tool it stopped has ended. */
  const refused = useRef('');
  /** What to say after the prompt when the tool ends (the prompt is said by the tool effect, so a timer could come before it). */
  const sayAfterTool = useRef('');
  // Objects of the drawing erased by CROP: the engine no longer picks or snaps to them, the canvas leaves them out, and
  // `drawn` is the drawing without them (rooms, walls, cutting edges, texts).
  // Isolate / Hide objects of the drawing hide their handles too, in this view only (not in the project, so not saved).
  const [dwHide, setDwHide] = useState<{ file: string; handles: string[] } | null>(null);
  const projErased = (view ? erasedOf(project, view.file) : []).join(',');
  const erasedKey = (view ? [...erasedOf(project, view.file), ...(dwHide?.file === view.file ? dwHide.handles : [])] : []).join(',');
  const [erasedParts, setErasedParts] = useState<{ view: CadView; key: string; parts: ErasedParts } | null>(null);
  useEffect(() => {
    if (!view || (!erasedKey && erasedParts?.view !== view)) return;
    let live = true;
    void view.erase(erasedKey ? erasedKey.split(',') : []).then((parts) => { if (live) setErasedParts({ view, key: erasedKey, parts }); }, () => {});
    return () => { live = false; };
  }, [view, erasedKey]); // eslint-disable-line react-hooks/exhaustive-deps -- by value
  const hidden = erasedParts && erasedParts.view === view && erasedParts.key === erasedKey ? erasedParts.parts : NO_PARTS;
  const drawn = useMemo(() => (view && erasedKey ? shownView(view, hidden, erasedKey.split(',')) : view), [view, hidden, erasedKey]);
  const [crop, setCrop] = useState<CropState | null>(null);
  const [cursor, setCursor] = useState<{ at: Pt | null; snap?: string; pixel?: number }>({ at: null });
  const [cmd, setCmd] = useState('');
  const [busy, setBusy] = useState(false);
  const [points, setPoints] = useState<Pt[]>([]);
  const [cmdSteps, setCmdSteps] = useState<CommandUndoEntry[]>([]);
  const [objectMode, setObjectMode] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  // Another drawing showing (its tab, one opened or closed): what was picked or being drawn on the last one goes.
  const [pickedOn, setPickedOn] = useState(view);
  // Light room (LUX): the room kept (its lights stay previewed while the panel is edited) and the panel's settings.
  const [luxRoom, setLuxRoom] = useState<string | null>(null);
  const [luxSet, setLuxSet] = useState<LuxSettings>(LUX_START);
  // Socket room (SOCK): the room kept, the panel's settings, the walls left out and the sockets taken off.
  const [sockRoom, setSockRoom] = useState<string | null>(null);
  const [sockSet, setSockSet] = useState<SockSettings>(SOCK_START);
  const [sockSkip, setSockSkip] = useState<number[]>([]);
  const [sockOff, setSockOff] = useState<string[]>([]);
  // All rooms like this: the rooms one run of Fill room or Light room takes; kept when the tool is left.
  const [roomScope, setRoomScope] = useState<RoomScope>('room');
  // Room devices (RDT): one selected room and one bounded, session-only preview. Only approval writes device points.
  const [roomTemplateRoom, setRoomTemplateRoom] = useState<string | null>(null);
  const [roomTemplateKind, setRoomTemplateKind] = useState<RoomDeviceTemplateKind>('office');
  const [roomTemplateScope, setRoomTemplateScope] = useState<RoomDeviceTemplateScope>('both');
  const [roomTemplateLighting, setRoomTemplateLighting] = useState('');
  const [roomTemplatePower, setRoomTemplatePower] = useState('');
  const [roomTemplateReplace, setRoomTemplateReplace] = useState(true);
  // LV containment check: a selected drawn tray segment. The bounded results exist only while this tool is active.
  const [containmentSegment, setContainmentSegment] = useState<string | null>(null);
  // Check level: the line last clicked, and a counter that Check again bumps so the list is worked out afresh.
  const [checkSel, setCheckSel] = useState<string | null>(null);
  const [checkRun, setCheckRun] = useState(0);
  // Emergency (EM): the escape routes, points of emphasis and open-area rooms marked (metres), kept until Place or Cancel.
  const [em, setEm] = useState<{ routes: Pt[][]; points: { at: Pt; kind: EmphasisKind }[]; rooms: string[] }>({ routes: [], points: [], rooms: [] });
  const [emSet, setEmSet] = useState<EmSettings>(EM_START);
  // LV optimal route: session-only settings and preview. Hard engine limits are in model/lvRoutePlanner.ts; no route
  // search grid is saved in the project. ELV circuits deliberately stay on the manual route workflow for now.
  const [lvRouteMode, setLvRouteMode] = useState<LvRouteMode>('manual');
  const [lvRouteOptions, setLvRouteOptions] = useState(2);
  const [lvRoutePrecision, setLvRoutePrecision] = useState<LvRoutePrecision>('balanced');
  const [lvRoutePlan, setLvRoutePlan] = useState<LvRoutePlan | null>(null);
  const [lvRouteSelected, setLvRouteSelected] = useState(0);
  const [routeService, setRouteService] = useState<RouteService>('lv');
  const [elvRouteSystem, setElvRouteSystem] = useState<ElvSystem>('ict');
  // Edit devices: several devices picked (Shift-click or a window; one device is cad.selected), the menu at the cursor
  // after a right click (canvas pixels), Array on line and Match settings, and the board being renamed.
  const [picked, setPicked] = useState<string[]>([]);
  // Options of the drawing tools: a polygon's sides and whether its corners (inscribed) or its sides' middles
  // (circumscribed) are on the circle; a revision cloud by points (Polygonal) and its arc length typed (drawing units);
  // an ellipse by the two ends of an axis; a circle by its diameter (D after the centre).
  const [polySides, setPolySides] = useState(4);
  const [polyIn, setPolyIn] = useState(true);
  const [cloudPoly, setCloudPoly] = useState(false);
  const [cloudAsk, setCloudAsk] = useState<CloudAsk>(null);
  const [cloudArc, setCloudArc] = useState<number | null>(null);
  const [ellAxis, setEllAxis] = useState(false);
  const [circleDia, setCircleDia] = useState(false);
  const [arlSet, setArlSet] = useState<ArlSettings>(ARL_START);
  const [matchFrom, setMatchFrom] = useState<string | null>(null);
  // The rotation the next socket or switch is placed at (degrees anticlockwise).
  const [devRot, setDevRot] = useState(0);
  const [matchSet, setMatchSet] = useState<MatchSettings>(MATCH_START);
  const [renaming, setRenaming] = useState<string | null>(null);
  /** A room being renamed or given its type on the command line (the room's right-click menu). */
  const [roomAsk, setRoomAsk] = useState<{ id: string; step: 'name' | 'type' } | null>(null);
  /** Where the last right-click on the plan was, and the room there. */
  const ctxAt = useRef<{ at: Pt; room?: string } | null>(null);
  /** Light room… from a room's menu: the room LUX starts on. */
  const luxNext = useRef<string | null>(null);
  const sockNext = useRef<string | null>(null);
  /** Crop… from a block's menu: the block CROP starts on. */
  const cropNext = useRef<CropState | null>(null);
  /** Move / Copy / Rotate from a grip's menu: the base point the tool starts with. */
  const pointsNext = useRef<Pt[] | null>(null);
  /** FIND on the command line: the words to find, then what replaces them. */
  const [findAsk, setFindAsk] = useState<{ step: 'what' } | { step: 'with'; what: string } | null>(null);
  /** COLOR / LINETYPE / LWEIGHT / LTSCALE typed prompt on the command line. */
  const [propAsk, setPropAsk] = useState<PropAsk | null>(null);
  /** ATTDISP typed prompt on the command line. */
  const [attDispAsk, setAttDispAsk] = useState(false);
  /** PICKSTYLE: session-only group selection switch (1 on, 0 off) and its command-line prompt state. */
  const [groupSelect, setGroupSelect] = useState(true);
  const [pickStyleAsk, setPickStyleAsk] = useState(false);
  /** DONUT session defaults (last diameters used) and active step. */
  const [donutLast, setDonutLast] = useState<{ inside: number; outside?: number }>({ inside: DONUT_DEFAULT_INSIDE });
  const [donutState, setDonutState] = useState<{ step: DonutStep; inside: number; outside: number } | null>(null);
  /** BCLOSE with changes not saved: asked whether to save them first. */
  const [beClose, setBeClose] = useState(false);
  /** BSAVEAS: waiting for the new block name in the block editor. */
  const [bsaveAsAsk, setBsaveAsAsk] = useState(false);
  /** ATTSYNC: true when waiting for a block name after [Name]. */
  const [attSyncName, setAttSyncName] = useState(false);
  /** REFCLOSE without Save or Discard: asked which. */
  const [reClose, setReClose] = useState(false);
  /** XCOMPARE: a reference beside its new revision — the lines added and removed, the areas of change, the one shown. */
  const [cmp, setCmp] = useState<{ ref: string; file: string; d: RefDiff; i: number } | null>(null);
  /** The object of the opened drawing, or the reference, the last right-click was on. */
  const ctxObj = useRef<{ dw?: CadObject; ref?: string; vp?: string; fvp?: number } | null>(null);
  /** The right-click menu on a layout's paper or one of its viewports (phase 3), at a point of the paper's stage. */
  const [paperCtx, setPaperCtx] = useState<{ at: Pt; items: CtxEntry[]; head?: CtxHead; label?: string } | null>(null);
  const paperStage = useRef<HTMLDivElement>(null);
  // Edit tools: their settings, the first object picked (and where), objects picked first or points next, the Stretch
  // window, the grip being dragged, and a first pick set by the toolbar before the tool starts.
  const [edSet, setEdSet] = useState<EditSettings>(ED_START);
  const [edStep, setEdStep] = useState<{ id: string; at: Pt } | null>(null);
  const [edPhase, setEdPhase] = useState<'pick' | 'points'>('pick');
  const [stretchBox, setStretchBox] = useState<[Pt, Pt] | null>(null);
  const [grip, setGrip] = useState<{ id: string; i: number } | null>(null);
  /** A grip clicked (not dragged) on a drawn object picked: hot, its right-click menu shows. */
  const [hotGrip, setHotGrip] = useState<{ id: string; i: number } | null>(null);
  const preset = useRef<{ id: string; at: Pt } | null>(null);
  // The command line: the question an edit tool asks (a distance, a radius, Yes / No…), the height and rotation TEXT
  // asks after its point, the commands typed before (Up / Down), the recent commands (Enter with no tool repeats the
  // first), the taller history (F2) or the command list (F1), and the right-click menu of the prompt.
  const [edAsk, setEdAsk] = useState<'offset' | 'radius' | 'd1' | 'd2' | 'erase' | 'factor' | 'type' | 'ascale' | null>(null);
  const [rotOpt, setRotOpt] = useState<RotateOpt | null>(null);
  const [scaleOpt, setScaleOpt] = useState<ScaleOpt | null>(null);
  const [textAsk, setTextAsk] = useState<{ step: 'height' | 'rot' | null; mm: number; rot: number } | null>(null);
  /** MTEXT (S6 of the 2D gap plan): the note being typed in its box (a new one, not drawn yet, has no id), what the
   * second prompt asks (or Width… from the right-click menu), and the height and justification chosen for new notes. */
  const [edNote, setEdNote] = useState<{ id?: string; draft: SketchItem; ml?: Omit<SketchItem, 'id'> } | null>(null);
  /** The multileader tools' step (S12). */
  const [ml, setMl] = useState<MlState | null>(null);
  /** Quick dimension (QDIM), Adjust space (DIMSPACE), Break (DIMBREAK) and Text position (DIMTEDIT): the step,
   * DIMSPACE's base dimension or the one DIMTEDIT moves the text of, and the objects Break breaks at; QDIM's way of
   * laying its row is kept for the next time. */
  const [dq, setDq] = useState<{ step: 'pick' | 'where' | 'base' | 'gap' | 'by' | 'angle'; base?: string; by?: { sk: string[]; dw: CadObject[] } } | null>(null);
  const [qdMode, setQdMode] = useState<QdimMode>('continuous');
  const [mtAsk, setMtAsk] = useState<{ step: 'height' | 'just' | 'width' | 'ntwidth'; id?: string } | null>(null);
  const [mtSet, setMtSet] = useState<{ mm?: number; just?: NoteAttach }>({});
  /** DRAWORDER (S7): the order chosen before the objects (from the ribbon or the right-click menu), if any. */
  const [drMode, setDrMode] = useState<DrMode | null>(null);
  /** DIVIDE / MEASURE (S8): the object clicked and where, while its number of parts or length is typed. */
  const [divPick, setDivPick] = useState<{ it: SketchItem; at: Pt; block?: string; align?: boolean; step?: 'bname' | 'align' } | null>(null);
  /** BLOCK (S9): the Block definition dialog's draft while it is open, and the -BLOCK command-line flow's step. */
  const [blockDlg, setBlockDlg] = useState<BlockDraft | null>(null);
  const [blk, setBlk] = useState<{ step: 'name' | 'base' | 'objects'; name: string; base?: Pt } | null>(null);
  /** INSERT (S10): the block waiting at the cursor (one of the drawing's, a recent one or one from the library, added to
   * the drawing's blocks when placed), the palette's settings, what -INSERT asks, the blocks inserted lately and the
   * library folder's files. */
  const [insBlock, setInsBlock] = useState<CadBlockDef | null>(null);
  const [insSet, setInsSet] = useState<InsertSettings>(INSERT_DEFAULTS);
  const [insAsk, setInsAsk] = useState<'scale' | 'rot' | null>(null);
  const [recentBlocks, setRecentBlocks] = useState<CadBlockDef[]>(() => loadRecentBlocks());
  const [library, setLibrary] = useState<{ folder: string | null; files: LibraryFile[] }>({ folder: null, files: [] });
  /** Attributes (S11): the Attribute definition dialog's draft, the insert whose attributes are being edited, a block
   * placed whose attribute prompts are being answered (on the command line one by one, or in a dialog), and ATTEXT's
   * format question. */
  const [attDlg, setAttDlg] = useState<AttDraft | null>(null);
  const [attEdit, setAttEdit] = useState<string | null>(null);
  const [attPend, setAttPend] = useState<{ def: CadBlockDef; at: Pt; asked: SketchItem[]; i: number; values: Record<string, string>; dialog: boolean } | null>(null);
  const [attExt, setAttExt] = useState(false);
  useEffect(() => {
    // The library folder chosen last on this computer, listed again (desktop app).
    let folder: string | null = null;
    try { folder = localStorage.getItem(LIB_KEY); } catch { /* none */ }
    const list = window.lvds?.cadFile?.listFolder;
    if (folder && list) void list(folder).then((r) => { if (r) setLibrary({ folder: r.folder, files: r.files }); }, () => {});
  }, []);
  // TALIGN after its texts: the edge chosen and what it waits for (the text or point to line up with, or the gap).
  const [tAsk, setTAsk] = useState<{ mode: AlignMode | 'spacing'; step: 'ref' | 'gap' } | null>(null);
  // LENSUM, LENTXT and LBL (src/model/cadLengthTools.ts): what each asks for next, the side and text kept for the next
  // label, the segment picked (LBL), and the table of a sum (LENSUM).
  const trayEvery = useRef(6);
  // COUNT: what was counted (names and layers) while it asks Layer, Table or Copy; `cntNext` hands it to the tool's start.
  const [ct, setCt] = useState<{ step: 'after' | 'where'; names: string[]; layers: string[] } | null>(null);
  const cntNext = useRef<{ step: 'after' | 'where'; names: string[]; layers: string[] } | null>(null);
  // DTAG (src/model/cadDeviceTags.ts): what it asks next, the devices tagged (in pick order), what they show and the one a leader is for; the Show and Place last used.
  const [dt, setDt] = useState<{ step: 'ask' | 'pick' | 'show' | 'place' | 'click'; keys: string[]; show: DtagShow; idx: number } | null>(null);
  const dtLast = useRef<{ show: DtagShow; place: DtagPlaceMode }>({ show: 'circuit', place: 'beside' });
  // LAYCUR, COPYTOLAYER, LAYMRG, LAYWALK, ID, ANGLE: what each asks next; LAYWALK keeps the project and layer rows from before it (Esc puts them back).
  const [lh, setLh] = useState<LayerHk | null>(null);
  // MEASUREGEOM (src/components/cad/cadMeasureOops.ts): option prompt, radius pick, or angle picks.
  const [mg, setMg] = useState<MeasureGeomHk | null>(null);
  // OOPS (src/components/cad/cadMeasureOops.ts): single last-erased set, cleared when another project opens.
  const lastErasedRef = useRef(createLastErasedStore());
  useEffect(() => { lastErasedRef.current.clear(); }, [project.id]);
  // OVERKILL, TSUM, TXT2MTXT, JUMP, SWLINK: what each asks next; the tolerance (mm) and the jump kind last used.
  const [ck, setCk] = useState<CleanHk | null>(null);
  const ckLast = useRef<{ tol: number; jump: 'arc' | 'gap'; min: number }>({ tol: 1, jump: 'arc', min: 1.8 });
  const walkRef = useRef<{ base: Project; rows: LayerRow[]; order: string[]; i: number; shown: boolean } | null>(null);
  const [lw, setLw] = useState<{ step: 'pick' | 'after' | 'where' | 'side' | 'segment' | 'text' | 'every'; side: LabelSide; last?: string; seg?: { id: string; a: Pt; b: Pt; def: string }; heading?: string; rows?: string[][] } | null>(null);
  // TCOUNT: its prefix, number, step, digits and suffix, what it asks for next, and the texts placed (for Undo).
  const [tc, setTc] = useState<{ step: 'prefix' | 'start' | 'step' | 'suffix' | 'place' | 'pick'; prefix: string; n: number; inc: number; pad: number; suffix: string; placed: string[] } | null>(null);
  // KEYNOTE: the number asked, then where it goes, its text, and (the first time) where the legend starts.
  const [kn, setKn] = useState<{ step: 'number' | 'place' | 'text' | 'legend'; n: number; at?: Pt; note?: string } | null>(null);
  const [typed, setTyped] = useState<string[]>([]);
  const [recent, setRecent] = useState<{ label: string; tool?: CadTool; text?: string }[]>([]);
  const { log, setLog } = cad;
  // Dynamic input at the cursor: what is typed in its boxes, and its options list open (with the one picked).
  const [dynVals, setDynVals] = useState<string[]>([]);
  const [dynMenu, setDynMenu] = useState<number | null>(null);
  const dynRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  // The settings dialog shown: the edit tool's, styles, quick select, table or purge.
  const [dlg, setDlg] = useState<'edit' | 'style' | 'dimstyle' | 'mlstyle' | 'qselect' | 'ptype' | 'table' | 'purge' | null>(null);
  /** PASTECLIP: the objects following the cursor until they are placed. */
  const [pasting, setPasting] = useState<ClipPayload | null>(null);
  const [promptMenu, setPromptMenu] = useState<{ at: Pt; items: CtxEntry[]; head?: CtxHead; label?: string } | null>(null);
  // ISOLATEOBJECTS / HIDEOBJECTS: the objects shown only, or hidden, on this view (not saved); Snap overrides ▸: the one
  // snap mode for the next point ('none': no snap); the values typed at prompts lately (Recent input ▸).
  const [objHide, setObjHide] = useState<ObjectHide | null>(null);
  const [snapOnce, setSnapOnce] = useState<OsnapMode | 'none' | null>(null);
  const [inputs, setInputs] = useState<string[]>([]);
  // ZOOM Window / Scale / Previous asked of the canvas (S2 of the 2D gap plan); what DIMRADIUS / DIMDIAMETER and
  // DIMANGULAR have picked so far (S4); what SELECTSIMILAR matches besides kind and layer (S3).
  const [zoomReq, setZoomReq] = useState<ZoomReq | undefined>();
  /** TEXTEDIT: the drawn text or dimension being typed over in the box on the canvas, and what is typed so far. */
  const [edText, setEdText] = useState<{ id: string; value: string } | null>(null);
  // The arc or circle a radius or diameter dimension is drawn on (DIM: `k`, the kind its pick gave).
  const [radPick, setRadPick] = useState<{ c: Pt; r: number; k?: 'radius' | 'diameter' } | null>(null);
  /** CENTERLINE: the first line clicked. */
  const [clFirst, setClFirst] = useState<[Pt, Pt] | null>(null);
  // TABLE (Annotate → Tables): the table being placed, once its dialog is closed with OK; the last one asked, for the next.
  const [tbl, setTbl] = useState<TableSpec | null>(null);
  const tblLast = useRef<TableSpec>(TABLE_DEFAULT);
  const [arcPick, setArcPick] = useState<{ c: Pt; r: number; ends: [Pt, Pt] } | null>(null);
  const [jogPick, setJogPick] = useState<{ c: Pt; r: number; o?: Pt } | null>(null);
  const [ordPick, setOrdPick] = useState<{ f?: Pt; force?: 'x' | 'y'; datum?: true } | null>(null);
  const [angPick, setAngPick] = useState<{ seg1?: [Pt, Pt]; at1?: Pt; v?: Pt; p1?: Pt; p2?: Pt; vertex?: true } | null>(null);
  const [ssOpts, setSsOpts] = useState<SimilarOpts>({ colour: false, linetype: false });
  const [ssAsk, setSsAsk] = useState(false);
  // Typed selection modes (F, WP, CP, P, L) at any "Select objects" prompt.
  const [selMode, setSelMode] = useState<ActiveSelectionMode | null>(null);
  const prevSelRef = useRef(prevSelectionTracker());
  // Layer palette shown, and the object Match properties copies from.
  const [showLM, setShowLM] = useState(false);
  // The properties palette (Ctrl/Cmd+1): shown while a drawing is open, unless hidden.
  const { showProps, setShowProps } = cad;
  const [mpFrom, setMpFrom] = useState<string | null>(null);
  const [hatchSet, setHatchSet] = useState<HatchSpec>(HATCH_START);
  // HATCH: islands, associative and keeping imported patterns on this computer; the patterns kept there.
  const [hatchOpts, setHatchOpts] = useState<HatchOpts>({ islands: true, assoc: true, keep: false });
  const [computerPats, setComputerPats] = useState<CustomPattern[]>(loadComputerPatterns);
  // HATCHEDIT: the hatches being edited and what is asked of a click (the pattern's origin, islands to add or remove).
  const [heIds, setHeIds] = useState<string[]>([]);
  const [hePhase, setHePhase] = useState<null | HePhase>(null);
  // HATCH: what the next click does (the hatch strip's pick modes), and where the strip is shown (the ribbon's row, else here).
  const [hatchPick, setHatchPick] = useState<'point' | 'select' | 'origin' | 'match'>('point');
  const [stripHost, setStripHost] = useState<HTMLElement | null>(null);
  // After every commit: the ribbon (a sibling) makes or drops its host in the same commit; no change, no re-render.
  useLayoutEffect(() => { const el = tool === 'hatch' || tool === 'hatchedit' ? ow.document.getElementById('cad-hatch-strip-host') : null; setStripHost((h) => (h === el ? h : el)); }); // eslint-disable-line react-hooks/exhaustive-deps
  // The ribbon may draw its host a moment after this page: look once more on the next frame.
  useEffect(() => {
    if (tool !== 'hatch' && tool !== 'hatchedit') return;
    const id = ow.requestAnimationFrame(() => setStripHost((h) => { const el = ow.document.getElementById('cad-hatch-strip-host'); return h === el ? h : el; }));
    return () => ow.cancelAnimationFrame(id);
  }, [tool, ow]);
  const mpNext = useRef<string | null>(null);
  const heNext = useRef<{ ids: string[]; phase: HePhase | null } | null>(null);
  // BOUNDARY: whether islands get their own polylines.
  const [boundIsl, setBoundIsl] = useState(true);
  // References: the manager shown, the reference being attached (its dialog, or a point being picked for it), the one
  // being clipped and whether its clip is a closed outline picked on the plan.
  const [showXR, setShowXR] = useState(false);
  const [copying, setCopying] = useState(false);
  const [xDraft, setXDraft] = useState<CadRef | null>(null);
  const [xClip, setXClip] = useState<{ name: string; outline: boolean } | null>(null);
  if (pickedOn !== view) { setPickedOn(view); setResult(null); setPoints([]); setCmdSteps([]); setObjectMode(false); setLuxRoom(null); setSockRoom(null); setSockSkip([]); setSockOff([]); setRoomTemplateRoom(null); setContainmentSegment(null); setEm({ routes: [], points: [], rooms: [] }); setLvRoutePlan(null); setLvRouteSelected(0); setPicked([]); setSelMode(null); }
  const input = useRef<HTMLInputElement>(null);
  const last = rememberedDrawing(project.id);
  const units = planScale(project, view?.file, view?.info.units);
  /** INSUNITS code of the units the drawing is worked in (for the clipboard). */
  const unitCode = CAD_UNITS.find((u) => u.id === units.unit)?.code ?? 4;
  // A title block drawing (Project → Title block → Edit in CAD): millimetres at 1 : 1, texts at their height on the TB layers.
  const tb = isTbFile(view?.file);
  const toM = (v: number) => v * units.factor;
  const toM2 = (v: number) => v * units.factor * units.factor;

  async function load(read: () => Promise<CadView | null>, missing?: string) {
    setBusy(true);
    try {
      const v = await read();
      if (v) { cad.open(v); onStatus(`${v.file} opened`); } else if (missing) cad.say(missing);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      cad.say(msg); onStatus(msg);
    } finally { setBusy(false); }
  }
  const openFile = () => void load(() => chooseDrawing());
  /** NEW: a blank drawing in millimetres, Drawing1.dxf or the next name free; Save asks where the first time. */
  const newFile = () => {
    const file = newDrawingName(project, cad.drawings.map((d) => d.file));
    void load(async () => { const v = await openDrawing(file, new TextEncoder().encode(newDrawingDxf())); cad.say(`NEW  ${file} — a blank drawing in millimetres. Save As names it the first time.`); return v; });
  };
  /** Shows the tab of a file already open, else reads it into a new one. */
  const showOrLoad = (file: string, read: () => Promise<CadView | null>, missing?: string) => {
    const tab = cad.tabOf(file);
    if (tab) cad.show(tab); else void load(read, missing);
  };
  /** A level's plan can be shown: open in a tab, a sample, or a file whose folder is known on this computer. */
  const canOpenPlan = (file: string) => !!cad.tabOf(file) || SAMPLE_PLANS.some((s) => s.file === file) || (!!pathOfPlan(project.id, file) && !!window.lvds?.cadFile?.readBytes);
  /** Shows a level's plan: its tab, else loads it; with no file yet, asks for a drawing and makes it the level's plan. */
  const openPlan = (file: string | undefined, floor: Floor) => showOrLoad(file ?? '', async () => {
    const v = !file ? await chooseDrawing() : SAMPLE_PLANS.some((s) => s.file === file) ? await sampleDrawing(file) : await reopenDrawing(pathOfPlan(project.id, file)!);
    if (v && !file) setPlanLevel(project, v.file, floor, change, v.info.units);
    return v;
  }, 'That drawing is no longer where it was. Open it from Plans.');
  // Show on plan (from the SLD): the target waits for its drawing to be the one shown, then it is picked and zoomed to.
  const [showTarget, setShowTarget] = useState<PlanTarget | null>(null);
  const showOnPlan = (t: PlanTarget) => {
    if (!canOpenPlan(t.file)) { onStatus(`${t.file}: open it from Plans (its folder is not known on this computer)`); return; }
    const floor = plansOf(project).find((x) => x.file === t.file)?.floor;
    if (!floor) return;
    setShowTarget(t);
    openPlan(t.file, floor);
  };
  // Closing drawings changed since they were saved asks first (Save / Don't save / Cancel); a Save As started from there
  // closes them once saved.
  const [closing, setClosing] = useState<CadView[] | null>(null);
  const closeAfterSave = useRef<CadView[] | null>(null);
  // The properties dock: its side and width, kept on this computer.
  const [dockState, setDockState] = useState<{ side: 'left' | 'right'; w: number }>(() => {
    try { const d = JSON.parse(localStorage.getItem(DOCK_KEY) ?? 'null') as { side?: string; w?: number } | null; return { side: d?.side === 'right' ? 'right' : 'left', w: Math.max(DOCK_MIN, Math.min(DOCK_MAX, Number(d?.w) || DOCK_W)) }; }
    catch { return { side: 'left', w: DOCK_W }; }
  });
  const setDock = (p: Partial<typeof dockState>) => setDockState((d) => { const n = { ...d, ...p }; try { localStorage.setItem(DOCK_KEY, JSON.stringify(n)); } catch { /* not kept */ } return n; });
  const attDisp = attDispOf(project, view?.file);
  const drawingBase = drawingBaseOf(project, view?.file, view?.info.insbase);
  const dockSide = dockState.side;
  /** Dragging the dock's inner edge widens or narrows it (DOCK_MIN–DOCK_MAX px). */
  const startDockDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = dockState.w, sign = dockSide === 'left' ? 1 : -1;
    const move = (ev: PointerEvent) => setDock({ w: Math.max(DOCK_MIN, Math.min(DOCK_MAX, Math.round(w0 + sign * (ev.clientX - x0)))) });
    const up = () => { ow.removeEventListener('pointermove', move); ow.removeEventListener('pointerup', up); };
    ow.addEventListener('pointermove', move); ow.addEventListener('pointerup', up);
  };
  // The layer palette's docked width, kept on this computer.
  const [layerW, setLayerWState] = useState<number>(() => {
    try { const n = Number(localStorage.getItem(LAYER_KEY)); return Math.max(LAYER_MIN, Math.min(LAYER_MAX, Number.isFinite(n) && n > 0 ? n : LAYER_W)); }
    catch { return LAYER_W; }
  });
  const setLayerW = (w: number) => {
    const next = Math.max(LAYER_MIN, Math.min(LAYER_MAX, Math.round(w)));
    setLayerWState(next);
    try { localStorage.setItem(LAYER_KEY, String(next)); } catch { /* not kept */ }
  };
  /** Dragging the layer palette's right edge widens or narrows it (LAYER_MIN–LAYER_MAX px). */
  const startLayerDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = layerW;
    const move = (ev: PointerEvent) => setLayerW(w0 + (ev.clientX - x0));
    const up = () => { ow.removeEventListener('pointermove', move); ow.removeEventListener('pointerup', up); };
    ow.addEventListener('pointermove', move); ow.addEventListener('pointerup', up);
  };
  // Detached palette windows (Layers and Properties): closing a window docks the palette again.
  const [layersWin, setLayersWinState] = useState<Window | null>(null);
  const layersWinRef = useRef<Window | null>(null);
  const setLayersWin = (w: Window | null) => { layersWinRef.current = w; setLayersWinState(w); };
  const detachLayers = () => {
    if (layersWinRef.current && !layersWinRef.current.closed) { layersWinRef.current.focus(); return; }
    const w = openDetachedWindow('cadlayers', ow);
    if (!w) { const msg = windowRefusedMessage(); onStatus(msg); cad.say(msg); return; }
    setLayersWin(w);
    setShowLM(true);
  };
  const dockLayers = () => {
    const w = layersWinRef.current;
    if (!w) return;
    setLayersWin(null);
    setShowLM(true);
    try { if (!w.closed) w.close(); } catch { /* already gone */ }
  };
  const [propsWin, setPropsWinState] = useState<Window | null>(null);
  const propsWinRef = useRef<Window | null>(null);
  const setPropsWin = (w: Window | null) => { propsWinRef.current = w; setPropsWinState(w); };
  const detachProps = () => {
    if (propsWinRef.current && !propsWinRef.current.closed) { propsWinRef.current.focus(); return; }
    const w = openDetachedWindow('cadprops', ow);
    if (!w) { const msg = windowRefusedMessage(); onStatus(msg); cad.say(msg); return; }
    setPropsWin(w);
    setShowProps(true);
  };
  const dockProps = () => {
    const w = propsWinRef.current;
    if (!w) return;
    setPropsWin(null);
    setShowProps(true);
    try { if (!w.closed) w.close(); } catch { /* already gone */ }
  };
  useEffect(() => {
    if (!view && layersWinRef.current) {
      const w = layersWinRef.current;
      setLayersWin(null);
      try { if (!w.closed) w.close(); } catch { /* already gone */ }
    }
  }, [view]);
  const closeNow = (views?: CadView[]) => { setClosing(null); closeAfterSave.current = null; const done = cad.close(views); if (done) onStatus(done); };
  const closeDrawings = (views?: CadView[]) => {
    const going = views ?? cad.drawings;
    if (going.some((v) => cad.isDirty(v.file))) { setClosing(going); return; }
    closeNow(views);
  };

  // Until a drawing has been open (and with none to reopen), the sample villa is shown — a test aid (SAMPLE_PLANS). Once
  // closed it stays closed.
  useEffect(() => {
    if (cad.slot !== 'a' || view || cad.sampleDone.current || last || !SAMPLE_PLANS.length) return; // only the main page offers the sample
    cad.sampleDone.current = true;
    void load(() => sampleDrawing(samplePlansFor(project)[0].file)); // the sample project's own plan first
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the page first shows no drawing

  // A tool chosen (ribbon or command line): start it afresh and say what it asks for.
  useEffect(() => {
    // LAYWALK left any way but Done (Esc, another command): every layer back as it was, joined to the walk's undo step.
    const walking = walkRef.current;
    if (walking && tool !== 'laywalk') { walkRef.current = null; onChange(walking.base, 'LAYWALK  Every layer back as it was', true); cad.say('LAYWALK  Every layer is back as it was.'); }
    // Objects of the opened drawing picked: the first edit takes them over as drawn objects, then the tool goes on as if
    // drawn objects had been picked. A tool given up after that undoes the take-over.
    if (tool === 'none') { if (takenRef.current?.seen) cancelTakeOver(); }
    else if (pickedDw.length && TAKE_OVER_TOOLS.includes(tool)) { takeOverForTool(); return; }
    const pre = preset.current;
    setPoints(pointsNext.current ?? []); pointsNext.current = null; setCmdSteps([]); setObjectMode(false); setLuxRoom(luxNext.current); luxNext.current = null; setSockRoom(sockNext.current); sockNext.current = null; setSockSkip([]); setSockOff([]); setRoomTemplateRoom(null); setContainmentSegment(null); setLvRoutePlan(null); setLvRouteSelected(0); if (tool !== 'match') setMatchFrom(null); cad.setTextAt(null);
    setCloudPoly(false); setCloudAsk(null); setEllAxis(false); setCircleDia(false);
    setDonutState(tool === 'donut' && view ? { step: 'inside', inside: donutLast.inside, outside: donutLast.outside ?? donutDefaultOutside(units.factor) } : null);
    setEdStep(pre); preset.current = null; setStretchBox(null); const mp = mpNext.current; mpNext.current = null; setMpFrom(mp);
    const first = picked.some((k) => k.startsWith('sk:')) || !!cad.selected?.startsWith('sk:') || ((tool === 'mirror' || tool === 'array') && pickedDw.length > 0);
    setEdPhase(first ? 'points' : 'pick');
    setEdAsk(tool === 'offset' && !pre ? 'offset' : tool === 'array' && first ? 'type' : null); setRotOpt(null); setScaleOpt(null); setTextAsk(null); setTAsk(null); setPromptMenu(null); setMtAsk(null); setEdNote(null); setSnapOnce(null);
    setTc(tool === 'tcount' ? { step: 'prefix', prefix: '', n: 1, inc: 1, pad: 0, suffix: '', placed: [] } : null);
    setCt(tool === 'count' ? cntNext.current : null); cntNext.current = null; setDt(null); setLh(null); setCk(null); setMg(tool === 'measuregeom' ? { mode: 'choose' } : null);
    setLw(tool === 'lensum' || tool === 'lbl' || tool === 'lentxt' || tool === 'traytag' ? { step: tool === 'lbl' ? 'segment' : 'pick', side: 'above' } : null);
    setKn(tool === 'keynote' ? { step: 'number', n: nextKeynote(sketch) } : null);
    setDlg((d) => (DIALOG_TOOLS.includes(tool as EditTool) ? 'edit' : tool === 'table' ? 'table' : d === 'edit' || d === 'table' ? null : d)); setTbl(null);
    if (tool !== 'none' && tool !== 'xattach' && tool !== 'xclip' && tool !== 'count') { const label = PROMPT[tool].split(' ')[0]; setRecent((r) => [{ label, tool }, ...r.filter((x) => x.label !== label)].slice(0, 8)); }
    setCrop(tool === 'crop' ? cropNext.current ?? { step: 'pick' } : null); cropNext.current = null;
    setRadPick(null); setClFirst(null); setAngPick(null); setArcPick(null); setJogPick(null); setOrdPick(tool === 'dimord' ? {} : null); setSsAsk(false); setSelMode(null); setEdText(null);
    // HATCHEDIT with hatches picked first: they are edited at once; BOUNDARY starts with islands on.
    const he = heNext.current; heNext.current = null;
    const preHatches = tool === 'hatchedit' ? (pickedSk.length ? pickedSk : selSketch ? [selSketch] : []).filter((x) => x.hatch).map((x) => x.id) : [];
    setHeIds(he ? he.ids : preHatches); setHePhase(he?.phase ?? null); setHatchPick('point'); setBoundIsl(true);
    cad.say(`Command: ${PICK_FIRST.includes(tool) && first ? (tool === 'draworder' ? (drMode === 'above' || drMode === 'under' ? DR_REF : DR_OPTIONS) : tool === 'array' ? arrayType(edSet) : TEXT_TOOLS.includes(tool) ? textToolPrompt(tool) : `${tool.toUpperCase()}  ${tool === 'mirror' ? 'Specify first point of the mirror line:' : tool === 'scale' ? 'Specify base point:' : tool === 'align' ? ALIGN_SAY[0].slice(7) : 'Enter to join them:'}`) : tool === 'matchprop' && mp ? 'MATCHPROP  Select destination object(s):' : pre && tool === 'offset' ? OFFSET_SIDE : tool === 'insert' && !insBlock ? 'INSERT  Block name:' : tool === 'attpick' ? PROMPT.attpick : tool === 'blockpick' && blockDlg?.picking === 'objects' ? 'BLOCK  Select objects — Enter when done:' : tool === 'none' && recent[0] ? repeatHint(recent[0].label) : tool === 'cable' && routeService === 'elv' ? `ROUTE  Optimal ${SYSTEM_LABEL[elvRouteSystem]} route: click source and destination.` : tool === 'cable' && lvRouteMode === 'optimal' ? 'ROUTE  Optimal LV route: choose the cable, then click source and destination.' : tool === 'rescale' ? ckPrompt({ step: 'rsFrom' }) : tool === 'donut' ? donutInsidePrompt(donutLast.inside) : tool === 'base' ? basePrompt(drawingBase) : editPrompt(tool, edSet)}`);
    if (tool === 'hatchedit' && preHatches.length && !he) cad.say(hatchEditSay(null, preHatches.length));
    // The multileader tools: what is picked already decides the first step.
    const mls = pickedSk.filter((x) => x.kind === 'mleader');
    if (tool === 'mleaderadd' || tool === 'mleaderremove') {
      const t = mls.length === 1 ? mls[0] : undefined;
      setMl({ step: 'pick', target: t?.id, mode: 'vertical' });
      if (t) cad.say(tool === 'mleaderadd' ? 'MLEADERADD  Specify leader arrowhead location:' : 'MLEADERREMOVE  Specify leaders to remove:');
    } else if (tool === 'mleaderalign') { setMl({ step: mls.length ? 'ref' : 'pick', mode: 'vertical' }); if (mls.length) cad.say('MLEADERALIGN  Select multileader to align to:'); }
    else if (tool === 'mleadercollect') { setMl({ step: mls.length > 1 ? 'where' : 'pick', mode: 'vertical' }); if (mls.length > 1) cad.say(ML_WHERE); }
    else setMl(null);
    // QDIM with objects picked first asks at once where the row goes; DIMSPACE starts with its base dimension.
    if (tool === 'qdim') { setDq({ step: qdPts.length > 1 ? 'where' : 'pick' }); if (qdPts.length > 1) cad.say(qdimWhere(qdMode)); }
    else if (tool === 'dimbreak') { const ready = pickedSk.some(breaksDim); setDq({ step: ready ? 'by' : 'pick', by: { sk: [], dw: [] } }); if (ready) cad.say(BRK_BY); }
    else if (tool === 'dimtedit') { const one = pickedSk.length === 1 && pickedSk[0].kind === 'dim' ? pickedSk[0] : undefined; setDq({ step: one ? 'where' : 'pick', base: one?.id }); if (one) cad.say(TEDIT_WHERE); }
    else setDq(tool === 'dimspace' ? { step: 'base' } : null);
    // CROP with drawn items picked first: they are what is cut.
    if (tool === 'crop' && first) { const ids = picked.length ? picked.filter((k) => k.startsWith('sk:')).map((k) => k.slice(3)) : [cad.selected!.slice(3)]; setCrop({ step: 'outline', target: { items: ids, label: `${ids.length} drawn object${ids.length === 1 ? '' : 's'}` } }); cad.say(CROP_OUTLINE); }
    // SELECTSIMILAR with drawn objects picked first: they are the pattern. ZOOM needs the model view.
    if (tool === 'selsim' && (first || pickedDw.length)) applySimilar();
    // LENSUM and LENTXT with drawn objects picked first: they are the ones worked on.
    if (tool === 'lensum' && first) lensumRun(pickedSk);
    else if (tool === 'lentxt' && first) { setLw({ step: 'side', side: 'above' }); cad.say(LENTXT_SIDE); }
    else if (tool === 'traytag' && first) traytagPicked(pickedSk);
    else if (tool === 'dtag') dtagStart();
    else if (LH_NAME[tool]) lhStart();
    else if (CK_NAME[tool]) ckStart();
    else if (tool === 'measuregeom' && !view) { cad.say('MEASUREGEOM  Open a drawing first.'); cad.setTool('none'); }
    else if ((tool === 'donut' || tool === 'base' || tool === 'group' || tool === 'ungroup' || tool === 'attsync') && !view) { cad.say(`${tool.toUpperCase()}  Open a drawing first.`); cad.setTool('none'); }
    else if (tool === 'group' && pickedSk.length >= 2) commitGroup(pickedSk, pickedDw.length, pickedItems.length);
    else if (tool === 'ungroup' && pickedSk.length > 0) commitUngroup(pickedSk);
    // DRAWORDER with objects picked first and Front or Back chosen on a menu: done at once.
    if (tool === 'draworder' && first && (drMode === 'front' || drMode === 'back')) applyDrawOrder(drMode);
    if (tool !== 'draworder') setDrMode(null);
    setDivPick(null);
    if (tool !== 'block') setBlk(null); else { setBlk({ step: 'name', name: '' }); input.current?.focus(); }
    if (tool !== 'insert') { setInsBlock(null); setInsAsk(null); setAttPend(null); } else if (!insBlock) input.current?.focus();
    if (tool !== 'attsync') setAttSyncName(false);
    else if (view) {
      if (!defs.length) { cad.say('ATTSYNC  This drawing has no blocks of its own yet: make one with BLOCK.'); cad.setTool('none'); }
      else if (pickedSk.length === 1 && !pickedItems.length && pickedSk[0].kind === 'insert' && pickedSk[0].block) { runAttSync(pickedSk[0].block); cad.setTool('none'); }
      else { setAttSyncName(false); input.current?.focus(); }
    }
    // TEXTEDIT with one text or dimension picked first: its box opens at once.
    if (tool === 'textedit' && first) { const one = pickedSk.length === 1 ? pickedSk[0] : pickedSk.length ? undefined : selSketch; if (one) startTextEdit(one); }
    if ((tool === 'zoom' || tool === 'zoomwin' || tool === 'zoomscale') && zoomRefused()) cad.setTool('none');
    if (sayAfterTool.current) { cad.say(sayAfterTool.current); sayAfterTool.current = ''; }
  }, [tool, toolTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Layer palette styles. The architect's layers: On as turned on or off in the app (kept in the project, so each change is
  // one undo step), else as the drawing has them; shown: on and not frozen; picked: shown and not locked (snapped to still).
  const styles = useMemo(() => layerStylesOf(project, view?.file), [project, view]);
  const archStyle = useMemo(() => (view ? view.info.layers.map((l) => styleOf(styles, l.name)) : []), [view, styles]);
  const archOn = useMemo(() => (view ? archOnOf(project, view.file, view.info.layers) : new Uint8Array()), [view, project]);
  const layersOn = useMemo(() => (archStyle.some((st) => st.freeze) ? archOn.map((v, i) => (v && !archStyle[i]?.freeze ? 1 : 0)) : archOn), [archOn, archStyle]);
  const pickOn = useMemo(() => (archStyle.some((st) => st.lock) ? layersOn.map((v, i) => (v && !archStyle[i]?.lock ? 1 : 0)) : layersOn), [layersOn, archStyle]);
  // Zoom extents leave the frozen layers out.
  const fitExtents = useMemo(() => (view && archStyle.some((st) => st.freeze) ? extentsOf(view.segs, view.segLayers, view.info.origin, (i) => !archStyle[i]?.freeze) : undefined), [view, archStyle]);
  // Layer roles (File → Layer roles): the project's, else a guess from the layer's name and what it holds.
  const layerStats = useMemo(() => (drawn ? layerStatsOf(drawn) : []), [drawn]);
  const roles = useMemo(() => layerMapFor(project, layerStats), [project, layerStats]);
  // Confirmed Wall layers are the route planner's obstacles. Room area keeps its earlier fallback to every shown layer
  // when no Wall lines are available; the planner never uses that broad fallback (it would include furniture and text).
  const wallLayerIds = useMemo(() => {
    if (!view) return [];
    const wallNames = layersWith(roles, 'wall');
    return view.info.layers.map((_, i) => i).filter((i) => layersOn[i] && wallNames.has(view.info.layers[i].name.toLowerCase()));
  }, [view, layersOn, roles]);
  const routeWalls = useMemo(() => (!drawn ? [] : segmentsOn(drawn.segs, drawn.segLayers, drawn.info.origin, new Set(wallLayerIds))), [drawn, wallLayerIds]);
  const walls = useMemo(() => {
    if (!view || !drawn) return [];
    if (routeWalls.length) return routeWalls;
    const shown = view.info.layers.map((_, i) => i).filter((i) => layersOn[i]);
    return segmentsOn(drawn.segs, drawn.segLayers, drawn.info.origin, new Set(shown));
  }, [view, drawn, layersOn, routeWalls]);

  // Devices are kept per level, in metres on its plan: the level this drawing shows, and what is placed on it.
  const floors = floorList(project.building).filter((f) => !f.ref.index);
  const { floor, set: levelSet } = planLevel(project, view?.file);
  const plans = plansOf(project);
  const tree = useMemo(() => levelTree(project), [project]);
  // The level tree's right-click menu, and Check level asked for a level whose plan is not shown yet.
  const [levelMenu, setLevelMenu] = useState<{ n: LevelNode; at: { x: number; y: number } } | null>(null);
  const [checkAfter, setCheckAfter] = useState<string | null>(null);
  const checkArmed = useRef(false);
  const checkLevelOf = (n: LevelNode) => {
    if (view && levelSet && floor?.key === n.key) { cad.setTool('check'); return; }
    if (!n.file) { onStatus(`${n.floor.name} has no plan yet: open a drawing for it first`); return; }
    checkArmed.current = false;
    setCheckAfter(n.key);
    openPlan(n.file, n.floor);
  };
  useEffect(() => {
    if (!checkAfter) return;
    if (view && levelSet && floor?.key === checkAfter) { setCheckAfter(null); cad.setTool('check'); }
    else if (busy) checkArmed.current = true;
    else if (checkArmed.current) setCheckAfter(null); // the plan could not be shown
  }, [checkAfter, view, busy, levelSet, floor?.key]); // eslint-disable-line react-hooks/exhaustive-deps -- once the level's drawing is shown
  useEffect(() => {
    if (!levelMenu) return;
    const off = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('.cad-menu')) setLevelMenu(null); };
    ow.addEventListener('pointerdown', off, true);
    return () => ow.removeEventListener('pointerdown', off, true);
  }, [levelMenu, ow]);
  // Show level below: the plan under the one shown, read like a reference and drawn in grey, lined up by the base points.
  // Kept per computer.
  const [belowOn, setBelowOn] = useState(() => { try { return localStorage.getItem('lvds.cad.levelBelow') === '1'; } catch { return false; } });
  const toggleBelow = () => {
    const on = !belowOn;
    setBelowOn(on);
    try { localStorage.setItem('lvds.cad.levelBelow', on ? '1' : '0'); } catch { /* not kept */ }
    cad.say(`LEVELBELOW  ${on ? 'The level below shows in grey.' : 'The level below is hidden.'}`);
  };
  const [belowG, setBelowG] = useState<{ g: RefGeometry; file: string; units?: number; level: Floor } | null>(null);
  const belowSaid = useRef('');
  const belowFloor = view && levelSet ? levelBelowOf(project, floor) : undefined;
  const belowPlan = belowFloor ? planOfLevel(project, belowFloor.ref) : undefined;
  useEffect(() => {
    if (!belowOn || !belowFloor || !belowPlan) { setBelowG(null); return; }
    let alive = true;
    const say = (m: string) => { if (belowSaid.current !== m) { belowSaid.current = m; cad.say(`LEVELBELOW  ${m}`); } };
    void (async () => {
      const tab = cad.tabOf(belowPlan.file);
      const g = tab ? refGeometryOf(tab) : await readRefFile(project.id, belowPlan.file).catch(() => null);
      if (!alive) return;
      if (!g) { say(`${belowFloor.name}'s plan (${belowPlan.file}) cannot be read here: open it, or its folder is not known on this computer.`); setBelowG(null); return; }
      setBelowG({ g, file: belowPlan.file, units: tab?.info.units ?? belowPlan.units, level: belowFloor });
    })();
    return () => { alive = false; };
  }, [belowOn, belowFloor?.key, belowPlan?.file, view?.file]); // eslint-disable-line react-hooks/exhaustive-deps -- read again when the level or its plan changes
  /** The level below placed on the plan shown (plan units), with what to say when a base point is missing. */
  const belowPlaced = useMemo(() => {
    if (!belowOn || !belowG || !view || !floor || !levelSet) return undefined;
    const at = belowPlacement(project, { level: floor.ref, file: view.file, units: view.info.units }, { level: belowG.level.ref, file: belowG.file, units: belowG.units });
    const ref: CadRef = { name: 'Level below', file: belowG.file, type: 'overlay', at: at.at, scale: at.scale, rot: 0, fade: 70, print: false };
    return { ...placeRef(belowG.g, ref), missing: at.missing, below: belowG.level };
  }, [belowOn, belowG, view, floor, levelSet, project.cadPlans]); // eslint-disable-line react-hooks/exhaustive-deps -- by the plans' base points and units
  useEffect(() => {
    if (!belowPlaced?.missing || !floor) return;
    const name = belowPlaced.missing === 'below' ? belowPlaced.below.name : floor.name;
    const m = `no base point on ${name}: PLANBASE sets it. The two origins are laid together.`;
    if (belowSaid.current !== m) { belowSaid.current = m; cad.say(`LEVELBELOW  ${m}`); }
  }, [belowPlaced?.missing, belowPlaced?.below.key]); // eslint-disable-line react-hooks/exhaustive-deps -- said once
  // Plans from a folder (desktop): the folder chosen, and the levels whose folder holds a newer revision of their plan.
  const [folderDlg, setFolderDlg] = useState<{ folder: string; files: { file: string; path: string }[] } | null>(null);
  const chooseFolder = async () => { const r = await window.lvds?.cadFile?.choosePlanFolder?.(); if (r) setFolderDlg(r); };
  const applyFolder = (rows: { file: string; path: string; floor: Floor }[]) => {
    const r = withFolderPlans(project, rows);
    for (const x of rows) rememberPath(project.id, x.file, x.path);
    change(r.project, `${rows.length} plan${rows.length === 1 ? '' : 's'} set from ${folderDlg?.folder.split(/[\\/]/).filter(Boolean).pop() ?? 'the folder'} · ⌘Z to undo`);
    setFolderDlg(null);
  };
  const [newer, setNewer] = useState<Record<string, { file: string; path: string }>>({});
  const newerChecked = useRef<string | undefined>(undefined);
  useEffect(() => {
    const list = window.lvds?.cadFile?.listFolder;
    if (!list || newerChecked.current === project.id) return;
    newerChecked.current = project.id;
    const folders = new Map<string, string[]>(); // folder → the levels whose plan is in it
    for (const x of plansOf(project)) {
      const path = x.file ? pathOfPlan(project.id, x.file) : undefined;
      if (path) { const dir = path.replace(/[\\/][^\\/]*$/, ''); folders.set(dir, [...(folders.get(dir) ?? []), x.floor.key]); }
    }
    void (async () => {
      const found: Record<string, { file: string; path: string }> = {};
      for (const [dir, keys] of folders) {
        const listed = await list(dir).catch(() => null);
        if (!listed) continue;
        for (const h of newerInFolder(project, listed.files)) if (keys.includes(h.levelKey)) found[h.levelKey] = { file: h.file, path: listed.files.find((f) => f.file === h.file)!.path };
      }
      setNewer(found);
    })();
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps -- once per project, when the page opens it
  const levelMenuItems = (n: LevelNode): CtxEntry[] => {
    const path = n.file ? pathOfPlan(project.id, n.file) : undefined;
    return [
      { label: 'Open plan', arg: 'open', off: !n.file || !canOpenPlan(n.file) },
      { label: 'Choose plan…', arg: 'choose' },
      ...(newer[n.key] ? [{ label: `Replace with ${newer[n.key].file}`, arg: 'newer' } as CtxItem] : []),
      { label: 'Replace plan…', arg: 'replace', off: !n.file },
      { label: 'Remove plan link', arg: 'remove', off: !n.file },
      ...(path && window.lvds?.cadFile?.showInFolder ? [{ label: 'Show in folder', arg: 'folder' } as CtxItem] : []),
      '-',
      ...(view && levelSet && floor?.key === n.key ? [{ label: 'Set base point…', arg: 'base' } as CtxItem, { label: 'Show level below', arg: 'below', on: belowOn, off: !levelBelowOf(project, n.floor) } as CtxItem] : []),
      { label: 'Check level', arg: 'check', off: !n.file }
    ];
  };
  const pickLevelMenu = (x: CtxItem) => {
    const n = levelMenu?.n;
    setLevelMenu(null);
    if (!n) return;
    if (x.arg === 'open') openPlan(n.file, n.floor);
    else if (x.arg === 'choose') void openFor(project, cad, change, onStatus, n.floor, undefined, false);
    else if (x.arg === 'replace') void openFor(project, cad, change, onStatus, n.floor, n.file, true);
    else if (x.arg === 'newer' && newer[n.key]) {
      const f = newer[n.key], r = replacePlan(project, f.file, n.floor.ref);
      rememberPath(project.id, f.file, f.path);
      change(r.project, `${f.file} is the plan of ${n.floor.name}${r.replaced ? ` in place of ${r.replaced} (what you drew moved to it)` : ''} · ⌘Z to undo`);
      setNewer(({ [n.key]: _gone, ...rest }) => rest);
    }
    else if (x.arg === 'remove') change(withoutLevelPlan(project, n.floor.ref), `${n.file} is no longer the plan of ${n.floor.name} · ⌘Z to undo`);
    else if (x.arg === 'folder') { const path = n.file ? pathOfPlan(project.id, n.file) : undefined; if (path) void window.lvds?.cadFile?.showInFolder?.(path); }
    else if (x.arg === 'base') cad.setTool('planbase');
    else if (x.arg === 'below') toggleBelow();
    else if (x.arg === 'check') checkLevelOf(n);
  };
  const placed: PlacedItem[] = useMemo(() => (floor ? [...placedOn(project, floor.ref), ...elvPlacedOn(project, floor.ref)] : []), [project, floor]);
  const palette: PaletteItem[] = [...LV_PALETTE, ...ELV_PALETTE];
  const item = palette.find((x) => x.id === cad.device) ?? palette[0];
  const circuits = useMemo(() => finalCircuits(project), [project]);
  // Add device: the point type it places and, when its circuit is full for it, the next circuit with room (Tab takes it).
  const devType = 'lv' in item.kind ? item.kind.lv : undefined;
  const devNext = useMemo(() => nextWithRoom(circuits, circuits.find((f) => f.id === cad.feederId), devType), [circuits, cad.feederId, devType]);
  const selectedItem = placed.find((d) => d.key === cad.selected) ?? null;
  // The devices picked: several (Shift-click or a window), else the one selected.
  const pickedItems = useMemo(() => (picked.length ? placed.filter((d) => picked.includes(d.key)) : selectedItem ? [selectedItem] : []), [picked, placed, selectedItem]);
  // What the engineer drew on this drawing (drawing units), its snap points, and the drawn object selected.
  const sketch = useMemo(() => (view ? sketchOf(project, view.file) : []), [project, view]);
  // Device tags out of date or whose device is gone (screen marks; the open line).
  const dtagInfo = useMemo(() => {
    const s = floor && sketch.some((x) => x.dtag) ? dtagState(project, floor.ref, sketch, placed) : { stale: [], gone: [] };
    return { stale: new Set(s.stale), gone: new Set(s.gone) };
  }, [project, floor, sketch, placed]);
  // Switch control lines whose switch or a light is gone: red on screen (they print plain and dashed).
  const swGone = useMemo(() => {
    if (!floor || !sketch.some((x) => x.swlink)) return NO_IDS;
    const keys = new Set(placed.map((d) => d.key));
    return new Set(sketch.filter((x) => x.swlink && (!keys.has(x.swlink.sw) || x.swlink.lights.some((k) => !keys.has(k)))).map((x) => x.id));
  }, [floor, sketch, placed]);
  const dtagSaid = useRef('');
  useEffect(() => {
    const k = view && floor ? `${view.file}|${floor.key}` : '';
    if (!k || dtagSaid.current === k) return;
    dtagSaid.current = k;
    const n = dtagInfo.stale.size + dtagInfo.gone.size;
    if (n) cad.say(`DTAG  ${n} tag${n === 1 ? ' needs' : 's need'} updating — type DTAG U`);
  }, [view, floor, dtagInfo]); // eslint-disable-line react-hooks/exhaustive-deps -- said once per drawing opened
  /** The drawing's own blocks, and the architect's block names (which a new block cannot take). */
  const defs = useMemo(() => (view ? blockDefsOf(project, view.file) : []), [project, view]);
  const archBlockNames = useMemo(() => (view ? [...new Set(view.blocks().map((b) => b.block))] : []), [view]);
  const hitAt = (items: SketchItem[], at: Pt, tol: number) => itemAt(items, at, tol, defs);
  // Snaps come from what shows: objects on layers that are off or frozen are not snapped to (locked ones are).
  const shown = useMemo(() => shownBy(objHide, view?.file), [objHide, view]);
  const shownSketch = useMemo(() => sketch.filter((it) => shown(`sk:${it.id}`)), [sketch, shown]);
  const shownPlaced = useMemo(() => placed.filter((d) => shown(d.key)), [placed, shown]);
  const sketchSnap = useMemo(() => sketchSnapper(shownSketch, defs, styles, attDisp), [shownSketch, defs, styles, attDisp]);
  // Objects on locked, hidden or frozen layers cannot be picked.
  // Edit block in place (REFEDIT): the objects of the block being edited; the rest of the drawing faded and not picked.
  const re = refEditOf(project, view?.file);
  const reOthers = useMemo(() => (re ? new Set(re.others) : null), [re]);
  const reWork = useMemo(() => (re ? new Set(workingSet(project, re).map((it) => it.id)) : undefined), [project, re]);
  const pickable = useMemo(() => shownSketch.filter((it) => { const e = effective(it, styles); return !e.lock && !e.hidden && !reOthers?.has(it.id); }), [shownSketch, styles, reOthers]);
  const groups = useMemo(() => (view ? groupsOf(project, view.file) : []), [project, view]);
  // A drawing opened (or shown) while one of its blocks is edited in place: said once.
  useEffect(() => { if (re) cad.say(`REFEDIT  "${re.insert.block}" is being edited in place: the rest is faded and locked. REFCLOSE saves it back into the block or discards it.`); }, [view?.file]); // eslint-disable-line react-hooks/exhaustive-deps -- once per drawing shown
  // Snap overrides ▸: for the next point, object snap on with that one mode only (on what the app drew and on references
  // too), or off for 'none'.
  const snapBit = snapOnce && snapOnce !== 'none' ? OSNAP_BITS[snapOnce] : 0;
  const snapDraft = snapOnce ? { ...draft, osnap: snapBit } : draft;
  /** A click picks what is inside the pick box: half its size, in screen pixels (times `pixel` for drawing units). */
  const pickR = pickRadiusPx(draft);
  const snapToggles = snapOnce ? { ...cad.toggles, osnap: snapOnce !== 'none' } : cad.toggles;
  const selSketch = sketch.find((it) => `sk:${it.id}` === cad.selected) ?? null;
  // A hot grip cools when the pick, the tool or the drawing changes.
  useEffect(() => { setHotGrip(null); }, [cad.selected, picked, tool, sketch]);
  // The drawn objects picked: several, else the one selected; and everything picked.
  const pickedSk = useMemo(() => (picked.length ? sketch.filter((it) => picked.includes(`sk:${it.id}`)) : selSketch ? [selSketch] : []), [picked, sketch, selSketch]);
  // Objects of the opened drawing picked (Shift-click, kept as `dw:<handle>` in picked), else the one clicked. Erasing
  // them only lists their handles (project.cadErased): the drawing file is never changed.
  const dwObjects = useRef(new Map<string, { file: string; o: CadObject }>());
  const pickedDw = useMemo(() => (picked.length ? picked.flatMap((k) => { const x = k.startsWith('dw:') ? dwObjects.current.get(k) : undefined; return x && x.file === view?.file ? [x.o] : []; })
    : result?.kind === 'object' ? [result.o] : []), [picked, result, view]);
  const pickedDwIds = useMemo(() => pickedDw.map((o) => o.id), [pickedDw]);
  // What Quick dimension measures of the objects picked: drawn ones and those of the opened drawing.
  const qdPts = useMemo(() => (tool === 'qdim' && view ? [...pickedSk.flatMap(qdimPointsOf), ...qdimPointsOfDrawing(pickedDw, view.segs)] : []), [tool, pickedSk, pickedDw, view]);
  const dwHighlight = useMemo(() => pickedDw.map((o): [number, number] => [o.seg_start, o.seg_end]), [pickedDw]);
  const pickedKeys = new Set([...pickedItems.map((d) => d.key), ...pickedSk.map((it) => `sk:${it.id}`), ...pickedDw.map((o) => `dw:${o.handle}`)]);
  const many = pickedItems.length + pickedSk.length > 1;
  // True whenever the active tool is waiting at a "Select objects" prompt (F, WP, CP, P, L apply).
  const atSelectPrompt =
    (PICK_FIRST.includes(tool) && edPhase === 'pick') || tool === 'group' || tool === 'ungroup' || (tool === 'selsim' && !ssAsk)
    || ((tool === 'move' || tool === 'copy' || tool === 'rotate') && !points.length && !selSketch && !selectedItem && !many && !pickedDw.length)
    || ((tool === 'laycur' || tool === 'copytolayer') && lh?.step === 'pick')
    || ((tool === 'overkill' || tool === 'tsum' || tool === 'txt2mtxt') && ck?.step === 'pick')
    || (tool === 'rescale' && ck?.step === 'rsSel')
    || (tool === 'block' && blk?.step === 'objects') || (tool === 'blockpick' && blockDlg?.picking === 'objects')
    || ((tool === 'mleaderalign' || tool === 'mleadercollect') && ml?.step === 'pick')
    || ((tool === 'qdim' || tool === 'dimspace' || tool === 'dimbreak') && dq?.step === 'pick')
    || (tool === 'dimbreak' && dq?.step === 'by')
    || (tool === 'tcount' && tc?.step === 'pick') || (tool === 'dtag' && dt?.step === 'pick')
    || ((tool === 'lensum' || tool === 'lentxt' || tool === 'traytag') && lw?.step === 'pick')
    || (tool === 'swlink' && ck?.step === 'lights');
  useEffect(() => {
    if (!view) return;
    prevSelRef.current.sync(view.file, atSelectPrompt, { deviceKeys: pickedItems.map((d) => d.key), sketchIds: pickedSk.map((it) => it.id), dwHandles: pickedDw.map((o) => o.handle) });
  }, [view, atSelectPrompt, pickedItems, pickedSk, pickedDw]);
  // Objects of the opened drawing picked stand in as drawn objects (ids `dw:<handle>:<n>`, not in the project): read from the
  // drawing with the engine's explode (about 30 ms on a drawing of 260 000 lines), so the menu, toolbar, Properties and the
  // grips work on them as on drawn ones. The first edit takes them over.
  const dwKey = pickedDw.map((o) => o.handle).join(',');
  // A block of the drawing that the app's insert shows exactly stands in as one insert (one grip, taken over whole); its
  // definition is `defs` here, `loose` are the pieces of every object (what the tools that cut or flip take over).
  const [dwStand, setDwStand] = useState<{ key: string; items: SketchItem[]; loose: SketchItem[]; defs: CadBlockDef[] }>({ key: '', items: [], loose: [], defs: [] });
  useEffect(() => { standCache.current.clear(); standNotes.current.clear(); blockCache.current.clear(); }, [view, projErased, project.cadLinetypes]);
  useEffect(() => {
    if (!view || !pickedDw.length) { setDwStand((c) => (c.key ? { key: '', items: [], loose: [], defs: [] } : c)); return; }
    let live = true;
    void standInsOf(pickedDw).then((r) => { if (live) setDwStand({ key: dwKey, items: r.items, loose: r.loose, defs: r.defs }); }, () => {});
    return () => { live = false; };
  }, [dwKey, view, projErased, project.cadLinetypes]); // eslint-disable-line react-hooks/exhaustive-deps -- by value
  const dwItems = useMemo(() => (dwKey && dwStand.key === dwKey ? dwStand.items : []), [dwKey, dwStand]);
  const dwLoose = useMemo(() => (dwKey && dwStand.key === dwKey ? dwStand.loose : []), [dwKey, dwStand]);
  const dwDefs = useMemo(() => (dwKey && dwStand.key === dwKey ? dwStand.defs : []), [dwKey, dwStand]);
  /** The project's blocks and those the stand-ins use (not in the project until taken over). */
  const defsAll = useMemo(() => (dwDefs.length ? [...defs, ...dwDefs.filter((d) => !blockDefOf(defs, d.name))] : defs), [defs, dwDefs]);
  /** The drawn objects picked, and those the objects of the drawing picked stand in as. */
  const srcSk = useMemo(() => [...pickedSk, ...dwItems], [pickedSk, dwItems]);
  /** Every drawn object of the page and the stand-ins of the drawing's objects picked (for grips). */
  const srcAll = useMemo(() => [...sketch, ...dwItems], [sketch, dwItems]);
  // A take-over is "seen" once the project shows it; undone (⌘Z) after that, it no longer joins or cancels anything.
  useEffect(() => {
    const t = takenRef.current;
    if (!t) return;
    if (erasedOf(project, t.file).includes(t.handle)) t.seen = true; else if (t.seen) takenRef.current = null;
  }, [project]);
  // An edit of the toolbar or a menu waiting for its take-over: it runs once the drawn objects are picked.
  useEffect(() => {
    const p = pendingEdit.current;
    if (!p || pickedDw.length) return;
    pendingEdit.current = null;
    editSketch(p.e, p.arg);
    if (OWN_STEP.includes(p.e)) takenRef.current = null;
    else setTimeout(() => { if (takenRef.current?.seen && toolRef.current === 'none') cancelTakeOver(); }, 80);
  }, [editTick]); // eslint-disable-line react-hooks/exhaustive-deps -- once per take-over
  // Grips on every drawn object picked, up to the limit set in Options; each in a shape that suits it.
  const gripList = useMemo(() => (draft.grips && tool === 'none' && srcSk.length > 0 && pickedSk.length + pickedItems.length + pickedDw.length <= draft.gripMax
    ? srcSk.flatMap((it) => gripsOf(it, defsAll, attDisp).map((g, i) => ({ id: it.id, i, ...g, shape: (g.kind === 'radius' || g.kind === 'width' ? 'diamond' : g.kind === 'mid' && it.pts.length > 2 ? 'bar' : 'square') as 'square' | 'bar' | 'diamond' }))) : []),
  [draft.grips, draft.gripMax, tool, srcSk, defsAll, attDisp, pickedSk.length, pickedItems.length, pickedDw.length]);
  const gripOf = (g: { id: string; i: number } | null) => (g ? gripList.findIndex((x) => x.id === g.id && x.i === g.i) : -1);
  // The architect's lines on shown layers: cutting edges and boundaries for Trim and Extend.
  const drawingSegs = useMemo(() => (drawn && (tool === 'trim' || tool === 'extend') ? segmentsOn(drawn.segs, drawn.segLayers, drawn.info.origin, new Set(drawn.info.layers.map((_, i) => i).filter((i) => layersOn[i]))) : []), [drawn, layersOn, tool]);
  const fittings = useMemo(() => trayFittings(sketch, 0.001 / units.factor).fittings, [sketch, units.factor]);
  const cables = useMemo(() => cablesOf(project), [project]);
  const lvPowerRouteSegments = useMemo(() => {
    const ids = new Set(project.feeders.map((f) => f.id));
    return sketch.filter((it) => it.cable && ids.has(it.cable.feederId)).flatMap((it) => segmentsOf(it));
  }, [sketch, project.feeders]);
  const elvPreferredSegments = useMemo(() => sketch.filter((it) => it.tray && elvTrayService(elvRouteSystem, it.tray.service)).flatMap((it) => segmentsOf(it)), [sketch, elvRouteSystem]);
  const lvRoute = lvRoutePlan?.ok ? lvRoutePlan.routes[Math.min(lvRouteSelected, lvRoutePlan.routes.length - 1)] : undefined;
  const lvRouteImpact = useMemo(() => {
    const feeder = project.feeders.find((f) => f.id === cad.cableFeeder);
    if (routeService !== 'lv' || !feeder || !lvRoute || !view) return undefined;
    const otherPlansM = planDrawings(project, { file: view.file, insunits: view.info.units }).reduce((total, drawing) => total + drawing.items.reduce((sum, it) => {
      if (it.cable?.feederId !== feeder.id || drawing.file.toLowerCase() === view.file.toLowerCase()) return sum;
      return sum + pathLength(it.pts) * drawing.mPerUnit;
    }, 0), 0);
    const proposal = pullCadLengths(project, [{ feederId: feeder.id, length: otherPlansM + lvRoute.lengthM, pieces: 1 }], 6).proposals[0];
    return { currentM: feeder.lengthM, proposedM: proposal?.proposedM ?? feeder.lengthM, detail: proposal ? lengthBreakdown(proposal) : `${lvRoute.lengthM.toFixed(1)} m route; the feeder length is already up to date.` };
  }, [project, cad.cableFeeder, lvRoute, view, routeService]);
  const activeRoutePreview: SketchItem[] = lvRoute && (routeService === 'elv' || cad.cableFeeder) ? [{ id: '_route-proposal', kind: 'pline', layer: routeService === 'elv' ? elvRouteLayer(elvRouteSystem) : CABLE_LAYER, pts: lvRoute.points.map(([x, y]): Pt => [x / units.factor, y / units.factor]), ...(routeService === 'lv' ? { cable: { feederId: cad.cableFeeder } } : {}) }] : [];
  const approvedElvRoutes = useMemo(() => (floor ? elvCadRouteSketches(project, { building: floor.ref.building, level: floor.ref.level }, units.factor) : []), [project, floor, units.factor]);
  const approvedElvLabels = useMemo(() => (floor ? elvCadRouteLabels(project, { building: floor.ref.building, level: floor.ref.level }) : {}), [project, floor]);
  // ELV: Fill room and Coverage keep their own choices; Copy to level goes by the system of the ELV device Add device places.
  const elvItem = ELV_PALETTE.find((e) => e.id === cad.device);
  const elvSystem = elvSystemOf(elvItem?.kind.elv ?? 'smoke-detector');
  const fillItem = ELV_PALETTE.find((e) => e.id === cad.fillDevice) ?? ELV_PALETTE[0];
  const fillRoomOf = tool === 'fill' && cursor.at && floor ? roomAtPointOf(project, floor, cursor.at, units.factor) : undefined;
  const fillRoom = fillRoomOf?.id;
  const elv = useMemo(() => (floor && (cad.coverage || fillRoom) ? elvLayer(project, { building: floor.ref.building, level: floor.ref.level }, units.factor, {
    system: cad.coverage ? cad.coverageSystem : elvSystemOf(fillItem.kind.elv), coverage: cad.coverage, selected: null,
    ...(fillRoom && cursor.at ? { preview: { type: fillItem.kind.elv, at: [cursor.at[0] * units.factor, cursor.at[1] * units.factor] as Pt, ...(fillRoomOf && roomScope !== 'room' ? { rooms: roomsInScope(project, fillRoomOf, roomScope).rooms.map((r) => r.outline!) } : {}) } } : {})
  }) : undefined), [project, floor?.key, cad.coverageSystem, cad.coverage, fillRoom, roomScope, fillItem.id, units.factor]); // eslint-disable-line react-hooks/exhaustive-deps -- the preview follows the room under the pointer, not every move
  const notCovered = elv ? elv.coverage.filter((c) => c.gaps.length).length : 0;
  const cableLabels = useMemo(() => Object.fromEntries(sketch.filter((it) => it.cable).map((it) => {
    const f = project.feeders.find((x) => x.id === it.cable!.feederId);
    return [it.id, f ? cableLabel(project, f).split(' · ')[0] : `${it.cable!.feederId} (removed)`];
  })), [sketch, project]);
  const routeLabels = useMemo(() => ({ ...cableLabels, ...approvedElvLabels }), [cableLabels, approvedElvLabels]);
  // Annotation text height: paper mm at the annotation scale (2.5 mm at 1:100 = 0.25 m), in drawing units.
  const anno = annoOf(project);
  const textH = textUnits(anno, units.factor);
  // Device symbols are annotation too: the same size on paper at every scale (1.8 mm radius).
  const rUnits = symbolUnits(anno, units.factor);
  /** Devices as a saved drawing takes them: a plain symbol as its circle and letters, a plan symbol as its own lines
   * with the label beside it. */
  const devicesOut = (list: PlacedItem[]): { devs: DeviceOut[]; symbols: ShapeOut[] } => {
    const devs: DeviceOut[] = [], symbols: ShapeOut[] = [], k = rUnits / SYMBOL_R_MM;
    for (const d of list) {
      const layer = d.what === 'lv' || d.what === 'acc' ? 'E-LV-POINTS' : d.what === 'elv' ? 'E-ELV-DEVICES' : 'E-BOARDS', x = d.x / units.factor, y = d.y / units.factor;
      const label = d.what === 'lv' ? d.detail.split(' · ')[0] : d.what === 'acc' ? '' : d.label, { plan, tag } = d.symbol as PaletteItem['symbol'], rot = 'rot' in d ? d.rot : undefined, box = plan ? symbolBox(plan, tag, rot) : undefined;
      if (!plan || !box) { devs.push({ layer, x, y, r: rUnits * (d.what === 'board' ? 2 : 1), text: d.symbol.text, label }); continue; }
      symbols.push(...planSymbolShapes(plan, layer, x, y, k, tag, rot));
      if (label) symbols.push({ layer, kind: 'text', pts: [[x + (box.x1 + 0.6) * k, y - textH * 0.3]], text: label, h: textH * 0.6, rot: 0 });
    }
    return { devs, symbols };
  };
  // Light room: the room kept, else the one under the pointer, with its lights by the lumen method.
  const luxHover = tool === 'lux' && !luxRoom && cursor.at && floor ? roomAtPointOf(project, floor, cursor.at, units.factor)?.id : undefined;
  const luxOf = tool === 'lux' ? buildingInfoOf(project).rooms.find((r) => r.id === (luxRoom ?? luxHover)) : undefined;
  const lit = useMemo(() => (luxOf ? lightingOf(project, luxOf, luxSet) : undefined), [project, luxOf?.id, luxSet]); // eslint-disable-line react-hooks/exhaustive-deps -- follows the room, not every pointer move
  // All rooms like this for Light room: each room worked out for its own outline, its lights on one circuit.
  const luxPlan = useMemo(() => (luxOf && roomScope !== 'room' ? planRoomLights(circuits, cad.feederId, roomsInScope(project, luxOf, roomScope).rooms, (room) => {
    const r = lightingOf(project, room, room.id === luxOf.id ? luxSet : { ...luxSet, lux: undefined, ceil: undefined, wp: undefined });
    return r.result.invalid || !r.result.count ? undefined : { points: r.result.points, lux: r.result.achievedLux };
  }) : undefined), [project, luxOf?.id, luxSet, roomScope, circuits, cad.feederId]); // eslint-disable-line react-hooks/exhaustive-deps -- follows the room, not every pointer move
  // Socket room: the room kept, else the one under the pointer, with its sockets along the walls and the circuits they use.
  const sockHover = tool === 'sockroom' && !sockRoom && cursor.at && floor ? roomAtPointOf(project, floor, cursor.at, units.factor)?.id : undefined;
  const sockOf = tool === 'sockroom' ? buildingInfoOf(project).rooms.find((r) => r.id === (sockRoom ?? sockHover)) : undefined;
  const sockType = socketItemOf(sockSet);
  const sockLayout = useMemo(() => (sockOf?.outline ? socketLayout(sockOf.outline, { spacingM: Number(sockSet.spacing) || 0, skip: sockSkip, off: sockOff }) : undefined), [sockOf?.id, sockSet.spacing, sockSkip, sockOff]); // eslint-disable-line react-hooks/exhaustive-deps -- follows the room, not every pointer move
  const sockShare = useMemo(() => {
    if (!sockLayout || !sockOf || !floor) return undefined;
    // With Replace the sockets now in the room leave their circuits first, so their places count as free.
    let from = circuits;
    if (sockSet.replace) { try { from = circuitsWithoutRoomSockets(project, floor.ref, sockOf.id, circuits); } catch { from = circuits; } }
    return shareSockets(from, cad.feederId, sockType.type, sockLayout.sockets.map((x) => x.key));
  }, [project, floor?.key, sockOf?.id, sockLayout, sockSet.replace, sockType.type, circuits, cad.feederId]); // eslint-disable-line react-hooks/exhaustive-deps -- follows the room, not every pointer move
  // Room template: calculate only the selected service scope, one room, with hard point limits in both helpers.
  const roomTemplateOf = tool === 'roomtemplate' ? buildingInfoOf(project).rooms.find((r) => r.id === roomTemplateRoom) : undefined;
  const lvRoomTemplate = useMemo(() => (roomTemplateOf && roomTemplateScope !== 'elv' ? proposeLvRoomTemplate(project, roomTemplateOf, roomTemplateKind) : undefined), [project, roomTemplateOf?.id, roomTemplateKind, roomTemplateScope]); // eslint-disable-line react-hooks/exhaustive-deps -- follows the selected room
  const elvRoomTemplate = useMemo(() => (roomTemplateOf && roomTemplateScope !== 'lv' ? proposeElvRoomTemplate(roomTemplateOf, roomTemplateKind) : undefined), [project, roomTemplateOf?.id, roomTemplateKind, roomTemplateScope]); // eslint-disable-line react-hooks/exhaustive-deps -- follows the selected room
  // All rooms like this for Room devices: each room's own proposal, shared out over the circuits.
  const rdtSets = useMemo(() => {
    if (!roomTemplateOf || roomScope === 'room') return undefined;
    const lvOn = roomTemplateScope !== 'elv', elvOn = roomTemplateScope !== 'lv';
    const rooms = roomsInScope(project, roomTemplateOf, roomScope).rooms;
    return rooms.map((room) => {
      try { return { room, lv: lvOn ? proposeLvRoomTemplate(project, room, roomTemplateKind) : undefined, elv: elvOn ? proposeElvRoomTemplate(room, roomTemplateKind) : undefined }; } catch { return { room }; }
    });
  }, [project, roomTemplateOf?.id, roomTemplateKind, roomTemplateScope, roomScope]); // eslint-disable-line react-hooks/exhaustive-deps -- follows the selected room
  const rdtPlan = useMemo(() => (rdtSets ? planRoomSets(circuits, roomTemplateLighting, rdtSets.map((x) => x.room), (room) => {
    const x = rdtSets.find((y) => y.room.id === room.id);
    if (!x || (roomTemplateScope !== 'elv' && !x.lv) || (roomTemplateScope !== 'lv' && !x.elv)) return undefined;
    return { lights: x.lv?.lights ?? [], sockets: x.lv?.sockets.length ?? 0, elv: x.elv ? x.elv.dataOutlets.length + x.elv.accessPoints.length + x.elv.smokeDetectors.length : 0, limited: !!x.lv?.limited || !!x.elv?.limited };
  }, roomTemplateScope !== 'elv') : undefined), [rdtSets, circuits, roomTemplateLighting, roomTemplateScope]);
  const containmentCheck = useMemo(() => tool === 'containment'
    ? checkLvContainment(project, sketch)
    : { segments: [], truncated: false, checkedRoutes: 0, issues: 0 }, [tool, project, sketch]);
  // Check level: worked out only while the tool runs, and again on Check again.
  const levelCheck = useMemo(() => {
    if (tool !== 'check' || !floor) return undefined;
    const rooms = buildingInfoOf(project).rooms.filter((r) => r.buildingId === floor.ref.building && r.levelId === floor.ref.level && (r.outline?.length ?? 0) >= 3);
    return checkLevel(project, floor.ref, {
      rooms, placed,
      lightNeed: (room) => { const r = lightingOf(project, room, luxSet); return r.result.invalid ? undefined : { needed: r.result.count, lux: r.input.targetLux }; },
      coverage: coverageGaps(project, { building: floor.ref.building, level: floor.ref.level }).map((g) => ({ system: g.system, label: g.label, roomsNotCovered: g.roomsNotCovered }))
    });
  }, [tool, project, floor, placed, luxSet, checkRun]); // eslint-disable-line react-hooks/exhaustive-deps -- the list is rebuilt when asked
  useEffect(() => {
    if (tool !== 'check' || !floor) return;
    if (levelCheck) cad.say(`CHK  ${floorLabel(project.building, floor)}: ${levelCheck.toLook ? `${levelCheck.toLook} to look at` : 'nothing to look at'} in ${levelCheck.rooms} room${levelCheck.rooms === 1 ? '' : 's'} — click a line to go there.`);
  }, [tool, checkRun]); // eslint-disable-line react-hooks/exhaustive-deps -- said when the tool starts and on Check again
  const roomTemplateGhosts: CanvasDevice[] = tool !== 'roomtemplate' ? [] : (() => {
    const out: CanvasDevice[] = [];
    const add = (at: Pt[], key: string, symbol: { shape: string; text: string; plan?: string; tag?: string }, elv = false) => at.forEach(([x, y], i) => out.push({ key: `${key}${i}`, x: x / units.factor, y: y / units.factor, r: rUnits, shape: symbol.shape, text: symbol.text, ...(symbol.plan ? { plan: symbol.plan, tag: symbol.tag } : {}), label: '', elv, ghost: true }));
    const kept = rdtPlan && rdtSets ? rdtSets.filter((x) => rdtPlan.rows.find((r) => r.room.id === x.room.id && !r.why)) : undefined;
    const sets = kept ? kept.map((x) => ({ key: x.room.id, lv: 'lv' in x ? x.lv : undefined, elv: 'elv' in x ? x.elv : undefined })) : [{ key: '', lv: lvRoomTemplate, elv: elvRoomTemplate }];
    for (const { key, lv, elv } of sets) {
      if (lv) {
        add(lv.lights, `rdtl${key}`, { shape: 'cross', text: '' });
        add(lv.sockets, `rdts${key}`, LV_PALETTE.find((x) => x.id === 's13t')!.symbol);
      }
      if (elv) {
        add(elv.dataOutlets, `rdtd${key}`, ELV_PALETTE.find((x) => x.id === 'data-outlet')!.symbol, true);
        add(elv.accessPoints, `rdta${key}`, ELV_PALETTE.find((x) => x.id === 'access-point')!.symbol, true);
        add(elv.smokeDetectors, `rdtf${key}`, ELV_PALETTE.find((x) => x.id === 'smoke-detector')!.symbol, true);
      }
    }
    return out;
  })();
  // Emergency: the layout of what is marked, previewed until placed.
  const emRooms = useMemo(() => buildingInfoOf(project).rooms.filter((r) => em.rooms.includes(r.id) && r.outline), [project, em.rooms]);
  const emLayout = useMemo(() => { const f = emFitting(emSet); return emergencyLayout(em.routes, em.points, emRooms.map((r) => ({ name: r.name, outline: r.outline! })), f.fitting, f.signViewM); }, [em, emRooms, emSet]);
  const emGhost = (x: number, y: number, it: { symbol: { shape: string; text: string } }, key: string): CanvasDevice => ({ key, x: x / units.factor, y: y / units.factor, r: rUnits, shape: it.symbol.shape, text: it.symbol.text, label: '', ghost: true });
  const emGhosts: CanvasDevice[] = tool !== 'em' ? [] : [
    ...emLayout.fittings.map((f, i) => emGhost(f.at[0], f.at[1], EMERGENCY_ITEMS.fitting, `emf${i}`)),
    ...emLayout.signs.map((g, i) => emGhost(g.at[0], g.at[1], EMERGENCY_ITEMS[g.kind === 'exit' ? 'exit-sign' : 'direction-sign'], `ems${i}`)),
    ...em.points.map((q, i) => emGhost(q.at[0], q.at[1], { symbol: { shape: 'square', text: 'P' } }, `emp${i}`))
  ];
  // Array on line: the line clicked (to the cursor until its end is clicked) and the devices along it (metres).
  const arlItem = palette.find((x) => x.id === arlSet.device);
  const arlLine: Pt[] = tool !== 'arl' ? [] : points.length >= 2 ? points.slice(0, 2) : points.length === 1 && cursor.at ? [points[0], cursor.at] : [];
  const arlAt: Pt[] = arlLine.length === 2 ? alongLine(arlLine[0].map((v) => v * units.factor) as Pt, arlLine[1].map((v) => v * units.factor) as Pt,
    arlSet.by === 'n' ? { count: Number(arlSet.value) || 0 } : { spacing: Number(arlSet.value) || 0 }, arlSet.ends) : [];
  // Socket room: a wall left out is drawn as a line.
  const sockSkipLines: SketchItem[] = tool !== 'sockroom' || !sockOf?.outline ? [] : sockSkip.map((w) => ({ id: `_sock${w}`, layer: '', kind: 'pline', pts: [sockOf.outline![w], sockOf.outline![(w + 1) % sockOf.outline!.length]].map(([x, y]): Pt => [x / units.factor, y / units.factor]) }));
  const emRoutes: SketchItem[] = tool !== 'em' ? [] : em.routes.map((r, i) => ({ id: `_em${i}`, layer: '', kind: 'pline', pts: r.map(([x, y]): Pt => [x / units.factor, y / units.factor]) }));
  const ghosts: CanvasDevice[] = [
    ...(elv?.symbols ?? []).filter((x) => x.ghost).map((x, i) => ({ key: `ghost${i}`, x: x.at[0], y: x.at[1], r: rUnits, shape: x.shape, text: x.text, label: '', elv: true, ghost: true })),
    ...(luxPlan ? luxPlan.rows.filter((r) => r.feederId).flatMap((r) => r.points) : lit?.result.points ?? []).map(([x, y], i) => ({ key: `lux${i}`, x: x / units.factor, y: y / units.factor, r: rUnits, shape: 'cross', text: '', label: '', ghost: true })),
    ...(sockLayout?.sockets ?? []).map((q) => ({ key: `sock${q.key}`, x: q.at[0] / units.factor, y: q.at[1] / units.factor, r: rUnits, shape: sockType.item.symbol.shape, text: sockType.item.symbol.text, ...(sockType.item.symbol.plan ? { plan: sockType.item.symbol.plan, tag: sockType.item.symbol.tag, rot: q.rot } : {}), label: '', ghost: true })),
    ...roomTemplateGhosts,
    ...emGhosts,
    ...arlAt.map(([x, y], i) => ({ key: `arl${i}`, x: x / units.factor, y: y / units.factor, r: rUnits, shape: arlItem?.symbol.shape ?? 'cross', text: arlItem?.symbol.text ?? '', label: '', ghost: true }))
  ];
  const devices: CanvasDevice[] = cad.showDevices ? [...ghosts, ...placed.filter((d) => shown(d.key)).map((d) => ({
    key: d.key, x: d.x / units.factor, y: d.y / units.factor, r: d.what === 'board' && !('plan' in d.symbol && d.symbol.plan) ? rUnits * 2 : rUnits, shape: d.symbol.shape, text: d.symbol.text, ...('plan' in d.symbol && d.symbol.plan ? { plan: d.symbol.plan, tag: d.symbol.tag, rot: d.rot } : {}),
    label: d.what === 'lv' ? d.detail.split(' · ')[0] : d.what === 'board' ? d.label : '', selected: pickedKeys.has(d.key), elv: d.what === 'elv'
  }))] : ghosts;
  // Circuit wiring on this level (metres), and as the canvas draws it (drawing units).
  const wiring = useMemo(() => (floor ? levelWiring(project, floor.ref) : []), [project, floor]);
  const toUnits = (w: WiringArc): WiringArc => ({ a: [w.a[0] / units.factor, w.a[1] / units.factor], c: [w.c[0] / units.factor, w.c[1] / units.factor], b: [w.b[0] / units.factor, w.b[1] / units.factor] });
  const canvasWiring: CanvasWiring[] = cad.showDevices ? wiring.map((w) => ({
    arcs: w.arcs.map(toUnits), ...(w.home ? { home: toUnits(w.home) } : {}),
    tag: cad.wireTags ? { at: [w.tagAt[0] / units.factor, w.tagAt[1] / units.factor] as Pt, s: w.warning ? `${w.tag.split(' · ')[0]} · ${w.warning}` : w.tag, warn: !!w.warning } : undefined
  })) : [];
  const deviceAt = (at: Pt, pixel: number) => {
    let best: { d: PlacedItem; dist: number } | undefined;
    for (const d of placed) {
      if (!shown(d.key)) continue;
      const dist = distance(at, [d.x / units.factor, d.y / units.factor]);
      if (dist <= Math.max(rUnits * (d.what === 'board' ? 2 : 1), 8 * pixel) && (!best || dist < best.dist)) best = { d, dist };
    }
    return best?.d;
  };
  // The cursor's shape, and what a click would pick, marked before the click (what is picked already is green: it is
  // only flagged, for the − a Shift-click would take it off with).
  // Devices and drawn objects are found at once; objects of the opened drawing ask the engine once the cursor rests 40 ms.
  const cursorMode = cursorModeOf(tool, cad.history[cad.history.length - 1], grip !== null || !!selMode);
  const [hover, setHover] = useState<CadHover | undefined>();
  useEffect(() => {
    const at = cursor.at, px = cursor.pixel;
    const keep = (h: CadHover | undefined) => setHover((was) => (was?.device === h?.device && was?.sketch === h?.sketch && was?.seg?.[0] === h?.seg?.[0] && was?.seg?.[1] === h?.seg?.[1] && was?.picked === h?.picked ? was : h));
    if (!at || !px || cursorMode === 'point' || tool === 'pan') { keep(undefined); return; }
    // Trim and Extend work on drawn lines only: devices and the opened drawing's objects are not marked.
    const linesOnly = tool === 'trim' || tool === 'extend';
    const d = linesOnly ? undefined : deviceAt(at, px);
    if (d) { keep({ device: d.key, picked: pickedKeys.has(d.key), label: `${d.label}${d.detail ? ` · ${d.detail}` : ''}` }); return; }
    const sk = hitAt(pickable, at, pickR * px);
    if (sk) { keep({ sketch: sk, picked: pickedKeys.has(`sk:${sk.id}`), label: `${kindOf(sk)} · ${sk.layer}` }); return; }
    if (!view || linesOnly) { keep(undefined); return; }
    let live = true;
    const t = setTimeout(() => void view.pick(at[0], at[1], pickR * px, pickOn).then((o) => {
      if (live) keep(o ? { seg: [o.seg_start, o.seg_end], picked: pickedKeys.has(`dw:${o.handle}`), label: `${o.kind}${o.block ? ` ${o.block}` : ''} · ${view.info.layers[o.layer]?.name ?? '?'}` } : undefined);
    }), 40);
    return () => { live = false; clearTimeout(t); };
  }, [cursor.at, cursor.pixel, cursorMode, tool, view, pickable, pickOn, pickR, placed, pickedItems, pickedSk, pickedDw]); // eslint-disable-line react-hooks/exhaustive-deps -- deviceAt and pickedKeys follow placed and the picks
  // Shift held in Trim or Extend: the other command's shadow shows, as a Shift-click does the other command.
  const [shiftOn, setShiftOn] = useState(false);
  useEffect(() => {
    if (tool !== 'trim' && tool !== 'extend') return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Shift') setShiftOn(e.type === 'keydown'); };
    const off = () => setShiftOn(false);
    ow.addEventListener('keydown', key); ow.addEventListener('keyup', key); ow.addEventListener('blur', off);
    return () => { ow.removeEventListener('keydown', key); ow.removeEventListener('keyup', key); ow.removeEventListener('blur', off); off(); };
  }, [tool, ow]);
  /** Switch control lines (SWLINK) drawn again where their switch or lights are now (so every change keeps them right, in the same undo step). */
  const withLinksFollowed = (p: Project) => {
    if (!view || !floor) return p;
    const items = sketchOf(p, view.file);
    if (!items.some((x) => x.swlink)) return p;
    const at = new Map(placedOn(p, floor.ref).map((d) => [d.key, [d.x / units.factor, d.y / units.factor] as Pt]));
    const r = followLinks(items, (k) => at.get(k), textH);
    return r.moved ? withSketchItems(p, view.file, r.items) : p;
  };
  const change = (next0: Project, message: string, keep = false) => {
    const next = withLinksFollowed(next0);
    // A hatch that lost its boundary in this change says so.
    const lost = view ? lostAssociation(sketchOf(project, view.file), sketchOf(next, view.file)) : 0;
    const said = lost && !message.includes('No longer associative') ? `${message} · HATCH  No longer associative` : message;
    // The edit after a take-over joins the take-over's undo step (`keep`: this change is the take-over).
    const join = !keep && !!takenRef.current;
    if (join) takenRef.current = null;
    onChange(next, said, join || undefined); cad.say(said); if (view) cad.markDirty(view.file);
  };
  const xr = useCadRefs({ project, view, tabOf: cad.tabOf, change, say: cad.say });
  // XCOMPARE: the lines removed (the theme's bad colour, red) and added (its ok colour, green) over the references.
  const cmpRefs = useMemo(() => {
    const tone = (name: string, fallback: string) => ow.getComputedStyle(ow.document.documentElement).getPropertyValue(name).trim() || fallback;
    const below = belowPlaced ? [{ segs: belowPlaced.segs, segLayers: new Uint16Array(belowPlaced.segs.length / 4), colours: [tone('--mut', 'grey')], fade: 70 }] : [];
    if (!cmp) return below.length ? [...xr.placed, ...below] : xr.placed;
    return [...xr.placed, ...below,
      { segs: cmp.d.removed, segLayers: new Uint16Array(cmp.d.removed.length / 4), colours: [tone('--bad', 'red')], fade: 0 },
      { segs: cmp.d.added, segLayers: new Uint16Array(cmp.d.added.length / 4), colours: [tone('--ok', 'green')], fade: 0 }];
  }, [xr.placed, cmp, belowPlaced, ow]);
  const snapRef = snapOnce ? (x: number, y: number, r: number) => { const q = xr.snap(x, y, r); return q && q.kind & snapBit ? q : undefined; } : xr.snap;

  // Layer palette (LM): the drawing's layer record (current layer, layers added, states), its rows, and the changes made
  // there — each one undo step; the architect's On stays with the drawing open.
  const layerFile = layerFileOf(project, view?.file);
  const curLayer = currentLayerOf(project, view?.file);
  const lRows = useMemo(() => (view ? layerRows({ view, layersOn: archOn, sketch, styles, added: layerFile.layers, current: curLayer, refs: xr.placed }) : []), [view, archOn, sketch, styles, layerFile.layers, curLayer, xr.placed]);
  // LAYERSTATE (LAS): the layer palette with its Layer states list open.
  const [askStates, setAskStates] = useState(false);
  const openLayerStates = () => { if (!view) { cad.say('LAYERSTATE  Open a drawing first.'); return; } setShowLM(true); setAskStates(true); };
  const layerChange = (next: Project, what: string) => {
    if (!view) return;
    if (next !== project) change(next, `${what} · ⌘Z to undo`); else cad.say(what);
  };
  // The same name can be a drawn layer and one of the architect's: it counts once.
  const layerNames = (list: { name: string }[]) => { const n = new Set(list.map((r) => r.name.toLowerCase())).size; return n === 1 ? `Layer ${list[0].name}` : `${n} layers`; };
  const isolateLayers = (keep: string[]) => {
    if (!view) return;
    const mode = layerSettingsOf(draft).isoMode;
    const r = isolate(project, view.file, lRows, keep, mode);
    layerChange(r.project, `LAYISO  ${keep.join(', ')} kept ${mode === 'lockFade' ? 'unlocked' : 'on'}, ${r.off} other layer${r.off === 1 ? '' : 's'} ${mode === 'lockFade' ? 'locked' : 'off'} (LAYUNISO puts them back)`);
  };
  const unisolateLayers = () => {
    const r = view && unisolate(project, view.file, lRows);
    if (!r) cad.say('LAYUNISO  Nothing is isolated.'); else layerChange(r, 'LAYUNISO  The layers Isolate changed are back as before');
  };
  // A frozen layer cannot be current (what is drawn on it would not show): every way of setting it comes here.
  const setCurrentLayer = (name: string) => {
    if (!view) return;
    if (styleOf(styles, name).freeze) { cad.say(`CLAYER  ${name} is frozen: thaw it first to make it current.`); return; }
    change(withCurrentLayer(project, view.file, name), `CLAYER  Current layer: ${name} · ⌘Z to undo`);
  };
  const addLayer = () => {
    const name = newLayerName(lRows.map((r) => r.name));
    if (view) change(withNewLayer(project, view.file, name), `LAYER  ${name} added · ⌘Z to undo`);
    return name;
  };
  const addLayerVpFrozen = () => {
    const name = newLayerName(lRows.map((r) => r.name));
    if (view) {
      let q = applyLayerPatch(withNewLayer(project, view.file, name), view.file, [{ name, group: 'drawn' }], { newVpFreeze: true });
      if (sheetL) q = changeViewports(q, sheetL, (list) => list.map((v) => ({ ...v, frozen: [...(v.frozen ?? []), name] })));
      else if (dwgL) q = withDrawingLayouts(q, view.file, dwgLayouts.map((l) => (l === dwgL ? { ...l, viewports: l.viewports.map((v) => ({ ...v, frozen: [...(v.frozen ?? []), name] })) } : l)));
      change(q, `LAYER  ${name} added (VP frozen) · ⌘Z to undo`);
    }
    return name;
  };
  // The layers of the objects picked: the drawn objects', and the architect's object clicked.
  const pickedLayers = () => [...new Set([...pickedSk.map((it) => it.layer), ...(result?.kind === 'object' && view?.info.layers[result.o.layer] ? [view.info.layers[result.o.layer].name] : [])])];
  /** LAYOFF, LAYFRZ, LAYLCK, LAYULK: the layers of the objects picked, all at once; what goes out of sight is unpicked. */
  const layerCmd = (cmd: string, patch: Pick<LayerPatch, 'on' | 'freeze' | 'lock'>, done: string) => {
    if (!view) { cad.say(`${cmd}  Open a drawing first.`); return; }
    const names = pickedLayers();
    if (!names.length) { cad.say(`${cmd}  Pick an object on the layer first, then ${cmd}.`); return; }
    const { rows, skipped } = layersToChange(lRows, names, patch, curLayer);
    const note = skipped ? ` (${skipped} is the current layer: not frozen)` : '';
    if (!rows.length) { cad.say(`${cmd}  Nothing to change${note}.`); return; }
    layerChange(applyLayerPatch(project, view.file, rows, patch), `${cmd}  ${layerNames(rows)} ${done}${note}`);
    if (patch.on === false || patch.freeze) { setPicked([]); cad.setSelected(null); setResult(null); }
  };
  /** LAYON, LAYTHW: every layer on, every layer thawed. */
  const allLayers = (cmd: string, patch: Pick<LayerPatch, 'on' | 'freeze'>, done: string) => {
    if (!view) { cad.say(`${cmd}  Open a drawing first.`); return; }
    const rows = lRows.filter((r) => ('on' in patch ? !r.on : r.freeze));
    if (!rows.length) cad.say(`${cmd}  Every layer is ${done} already.`); else layerChange(applyLayerPatch(project, view.file, rows, patch), `${cmd}  ${layerNames(rows)} ${done}`);
  };
  // Colour, linetype and lineweight: of the drawn objects picked, or of new objects while none is (absent = ByLayer).
  const newProps = useMemo(() => newPropsOf(project, view?.file), [project, view?.file]);
  const ltScale = ltScaleOf(project, view?.file);
  useEffect(() => { setPropAsk(null); }, [view?.file]);
  const curColorProp = pickedSk.length && pickedSk.every((it) => it.color === pickedSk[0].color) ? pickedSk[0].color : newProps.color;
  const curLtProp = pickedSk.length && pickedSk.every((it) => it.lt === pickedSk[0].lt) ? pickedSk[0].lt : newProps.lt;
  const curLwProp = pickedSk.length && pickedSk.every((it) => it.lw === pickedSk[0].lw) ? pickedSk[0].lw : newProps.lw;
  const loadedLinetypes = linetypesOf(project);
  const propLabel = (patch: ObjectProps) => ('color' in patch ? colourLabel(patch.color) : 'lt' in patch ? linetypeLabel(patch.lt, loadedLinetypes) : patch.lw === undefined ? 'ByLayer' : `${patch.lw.toFixed(2)} mm`);
  const setProps = (patch: ObjectProps) => {
    if (!view) { cad.say('Open a drawing first.'); return; }
    const what = 'color' in patch ? 'Colour' : 'lt' in patch ? 'Linetype' : 'Lineweight';
    if (pickedSk.length + dwItems.length) {
      // Objects of the opened drawing picked are taken over with the new property, in the one change.
      const n = pickedSk.length + pickedDw.length, mine = pickedSk.map((it) => withProps(it, patch)), msg = `${what} ${propLabel(patch)}: ${n} object${n === 1 ? '' : 's'} · ⌘Z to undo`;
      if (dwItems.length) changeStandIns(dwItems.map((it) => withProps(it, patch)), msg, mine); else change(mine.reduce((q, it) => updateSketch(q, view.file, it), project), msg);
    } else change(withNewProps(project, view.file, patch), `${what} of new objects: ${propLabel(patch)} · ⌘Z to undo`);
  };
  const loadLinFile = (name: string, text: string, size?: number) => {
    if (size !== undefined && size > MAX_LIN_BYTES) {
      cad.say(`LINETYPE  ${name}: the file is larger than 2 MB: not loaded.`);
      return;
    }
    const parsed = parseLin(text);
    const merged = mergeLinetypes(project.cadLinetypes, parsed.linetypes);
    const parts: string[] = [];
    if (merged.added.length) parts.push(`${merged.added.length} loaded (${merged.added.slice(0, 6).join(', ')}${merged.added.length > 6 ? '…' : ''})`);
    if (merged.replaced.length) parts.push(`${merged.replaced.length} updated (${merged.replaced.slice(0, 6).join(', ')}${merged.replaced.length > 6 ? '…' : ''})`);
    if (merged.keptBuiltin.length) parts.push(`built-in kept: ${merged.keptBuiltin.join(', ')}`);
    if (parsed.skippedComplex.length) parts.push(`skipped text/shape: ${parsed.skippedComplex.join(', ')}`);
    if (parsed.errors.length) parts.push(parsed.errors.length === 1 ? parsed.errors[0] : `${parsed.errors[0]} (+${parsed.errors.length - 1} more)`);
    if (merged.added.length + merged.replaced.length > 0) {
      change(withLinetypes(project, merged.linetypes), `LINETYPE  ${name}: ${parts.join(' · ')} · ⌘Z to undo`);
    } else {
      cad.say(`LINETYPE  ${name}: ${parts.length ? parts.join(' · ') : 'no linetypes found.'}`);
    }
  };
  const applyColorCmd = (arg: string, fromPrompt: boolean) => {
    const r = parseColorInput(arg);
    if (!r.ok) {
      cad.say(`COLOR  "${arg.trim()}" is not a colour (use BYLAYER, 1-255, a colour name, or R,G,B).`);
      if (fromPrompt) cad.say(colorPrompt(curColorProp));
      return;
    }
    setPropAsk(null);
    setProps({ color: r.color });
  };
  const applyLinetypeCmd = (arg: string, fromPrompt: boolean) => {
    const r = parseLinetypeInput(arg, loadedLinetypes);
    if (r.kind === 'load') {
      setPropAsk(null);
      linFile.current?.click();
      return;
    }
    if (r.kind === 'list') {
      cad.say(linetypeListText(loadedLinetypes));
      setPropAsk('linetype');
      cad.say(linetypePrompt(curLtProp, loadedLinetypes));
      input.current?.focus();
      return;
    }
    if (r.kind === 'invalid') {
      cad.say(`LINETYPE  "${arg.trim()}" is not a linetype. Type ? to list them.`);
      if (fromPrompt) cad.say(linetypePrompt(curLtProp, loadedLinetypes));
      return;
    }
    setPropAsk(null);
    setProps({ lt: r.lt });
  };
  const applyLineweightCmd = (arg: string, fromPrompt: boolean) => {
    const r = parseLineweightInput(arg);
    if (!r.ok) {
      cad.say(`LWEIGHT  "${arg.trim()}" is not a lineweight (use BYLAYER or a width in mm, e.g. 0.25).`);
      if (fromPrompt) cad.say(lineweightPrompt(curLwProp));
      return;
    }
    setPropAsk(null);
    setProps({ lw: r.lw });
  };
  const applyLtScaleCmd = (arg: string, fromPrompt: boolean) => {
    const n = parseLtScaleInput(arg);
    if (n === undefined) {
      cad.say('LTSCALE  Type a positive number greater than 0.');
      if (fromPrompt) cad.say(ltScalePrompt(ltScale));
      return;
    }
    setPropAsk(null);
    if (!view) { cad.say('LTSCALE  Open a drawing first.'); return; }
    if (Math.abs(n - ltScale) < 1e-12) { cad.say(`LTSCALE  Linetype scale is already ${formatLtScale(ltScale)}.`); return; }
    change(withLtScale(project, view.file, n), `LTSCALE  Linetype scale ${formatLtScale(n)} · ⌘Z to undo`);
  };
  const applyBasePoint = (pt: Pt) => {
    cad.setTool('none');
    if (!view) { cad.say('BASE  Open a drawing first.'); return; }
    if (Math.abs(pt[0] - drawingBase[0]) < 1e-12 && Math.abs(pt[1] - drawingBase[1]) < 1e-12) {
      cad.say(`BASE  Kept ${formatBaseCoord(drawingBase[0])},${formatBaseCoord(drawingBase[1])}.`);
      return;
    }
    change(withDrawingBase(project, view.file, pt, view.info.insbase), `BASE  Drawing base point set to ${formatBaseCoord(pt[0])},${formatBaseCoord(pt[1])} · ⌘Z to undo`);
  };
  const applyAttDispCmd = (arg: string, fromPrompt: boolean) => {
    const mode = parseAttDispInput(arg);
    if (!mode) {
      cad.say(`ATTDISP  "${arg.trim()}" is not valid (use Normal, ON or OFF).`);
      if (fromPrompt) cad.say(attDispPrompt(attDisp));
      return;
    }
    setAttDispAsk(false);
    if (!view) { cad.say('ATTDISP  Open a drawing first.'); return; }
    if (mode === attDisp) { cad.say(`ATTDISP  Attribute display is already ${attDispLabel(attDisp)}.`); return; }
    change(withAttDisp(project, view.file, mode), `ATTDISP  Attribute display ${attDispLabel(mode)} · ⌘Z to undo`);
  };
  const applyPickStyleCmd = (arg: string, fromPrompt: boolean) => {
    const on = parsePickStyleInput(arg);
    if (on === undefined) {
      cad.say(`PICKSTYLE  "${arg.trim()}" is not valid (use 0 or 1).`);
      if (fromPrompt) cad.say(pickStylePrompt(groupSelect));
      return;
    }
    setPickStyleAsk(false);
    setGroupSelect(on);
    cad.say(`PICKSTYLE  Group selection ${on ? 'on (1)' : 'off (0)'}.`);
  };
  const commitGroup = (items: SketchItem[], ignoredDw = 0, ignoredDevs = 0) => {
    if (!view) { cad.say('GROUP  Open a drawing first.'); cad.setTool('none'); return; }
    const note = [
      ignoredDw ? `${ignoredDw} drawing object${ignoredDw === 1 ? '' : 's'} left out (drawn objects only)` : '',
      ignoredDevs ? `${ignoredDevs} device${ignoredDevs === 1 ? '' : 's'} left out (drawn objects only)` : ''
    ].filter(Boolean).join('; ');
    const r = groupItems(project, view.file, items.map((it) => it.id));
    if (r.error || !r.group) {
      cad.say(`${r.error ?? 'GROUP  Select at least two drawn objects.'}${note ? ` (${note})` : ''}`);
      cad.setTool('none');
      return;
    }
    change(r.project, `GROUP  ${r.group.name} (${r.group.members.length} objects)${note ? ` · ${note}` : ''} · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  };
  const commitUngroup = (items: SketchItem[]) => {
    if (!view) { cad.say('UNGROUP  Open a drawing first.'); cad.setTool('none'); return; }
    const r = ungroupItems(project, view.file, items.map((it) => it.id));
    if (!r.removed.length) {
      cad.say('UNGROUP  None of the selected objects is in a group.');
      cad.setTool('none');
      return;
    }
    change(r.project, `UNGROUP  ${r.removed.length === 1 ? `Group ${r.removed[0]}` : `${r.removed.length} groups (${r.removed.join(', ')})`} dissolved · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  };
  const placeDonut = (at: Pt) => {
    if (!donutState) return;
    const item = donutItem(at, donutState.inside, donutState.outside, curLayer, newProps);
    const id = draw(item, donutState.inside > 0 ? `Donut ${formatDonutNumber(donutState.inside)} / ${formatDonutNumber(donutState.outside)}` : `Donut dot ${formatDonutNumber(donutState.outside)}`);
    if (id) setCmdSteps((s) => pushItemsUndo(s, [id]));
    cad.say(DONUT_CENTRE_PROMPT);
  };
  // Model and layouts (paper space, src/components/cad/CadLayouts.tsx): the level's layouts, the one showing, its
  // viewports, the one picked and the one worked in (MS).
  const [mv, setMv] = useState(false);
  const [vpClip, setVpClip] = useState<{ layout: string | null; id: string; pts: Pt[] } | null>(null); // VPCLIP: the viewport (as cad.vpSel holds it) and the corners of its outline picked so far
  const [placing, setPlacing] = useState<TableKind | null>(null); // LEGEND / NOTES: the next click on the paper places the table
  const [renamingLayout, setRenamingLayout] = useState<string | null>(null);
  const [layoutDlg, setLayoutDlg] = useState<'templates' | 'paper' | 'scales' | 'plot' | 'manager' | null>(null); // Output → Layout: templates, the paper, the scale list, plot, the layout manager
  const [importList, setImportList] = useState<{ file: string; list: LayoutTemplate[] } | null>(null); // LAYOUT I: the layouts of another drawing, to pick from
  const [maxFrom, setMaxFrom] = useState<string | null>(null); // VPMAX: the layout to go back to (VPMIN)
  useEffect(() => { if (cad.layout) setMaxFrom(null); }, [cad.layout]); // back on a layout by its tab: nothing is maximised any more
  const lv = floor ? { buildingId: floor.ref.building, levelId: floor.ref.level, name: floor.name } : undefined;
  const layouts = layoutsOf(project, lv);
  const sheetL = cad.layout ? layouts.find((s) => s.id === cad.layout) : undefined;
  /** The drawing file's own layout showing (paper space as saved in the file), when that tab is picked. */
  const fileL = fileLayoutOf(view?.layouts, cad.layout);
  /** The layouts made on this drawing here (+), and the one showing; shown on paper as the file's own are. */
  const dwgLayouts = drawingLayoutsOf(project, view?.file);
  const dwgL = drawingLayoutOf(dwgLayouts, cad.layout);
  const paperL = useMemo(() => fileL ?? (dwgL ? asFileLayout(dwgL, (view?.layouts.length ?? 0) + dwgLayouts.indexOf(dwgL) + 1) : undefined), [fileL, dwgL]); // eslint-disable-line react-hooks/exhaustive-deps -- by the layout
  // The design made in the app, through each viewport of the layout showing: on its paper and in its plot (the level by
  // its IDs: the floor is worked out anew on every render).
  const designB = floor?.ref.building, designL = floor?.ref.level;
  const paperDesign = useMemo(() => (view && paperL ? layoutDesign(project, view.file, view.info.units, paperL, designB && designL ? { building: designB, level: designL } : undefined, true) : undefined), [project, view, paperL, designB, designL]);
  const layoutNames = [...(view?.layouts ?? []).map((l) => l.name), ...dwgLayouts.map((l) => l.name)];
  const setDwgLayouts = (list: typeof dwgLayouts, what: string) => { if (view) change(withDrawingLayouts(project, view.file, list), `LAYOUT  ${what} · ⌘Z to undo`); };
  /** A layout made on the drawing (+): renamed, copied, moved along the tabs or deleted (its tab's menu and its paper's). */
  const drawingTabActs: { rename: (d: DrawingTab) => void; copy: (d: DrawingTab) => void; move: (d: DrawingTab, dir: -1 | 1) => void; remove: (d: DrawingTab) => void } = {
    rename: (d) => { setRenamingLayout(d.id); cad.say(`RENAME  Type the new name of ${d.name}:`); input.current?.focus(); },
    copy: (d) => { const l = drawingLayoutOf(dwgLayouts, d.id); if (!l) return; const c = { ...l, name: nextLayoutName(layoutNames), viewports: l.viewports.map((v) => ({ ...v })) }; setDwgLayouts([...dwgLayouts, c], `${l.name} copied as ${c.name}`); cad.setLayout(drawingLayoutId(c.name)); },
    move: (d, dir) => { const i = dwgLayouts.findIndex((l) => drawingLayoutId(l.name) === d.id), j = i + dir; if (i < 0 || j < 0 || j >= dwgLayouts.length) return; const list = [...dwgLayouts]; [list[i], list[j]] = [list[j], list[i]]; setDwgLayouts(list, `${d.name} moved ${dir < 0 ? 'left' : 'right'}`); },
    remove: (d) => { setDwgLayouts(dwgLayouts.filter((l) => drawingLayoutId(l.name) !== d.id), `${d.name} deleted`); if (cad.layout === d.id) cad.setLayout(null); }
  };
  const addDrawingLayout = (fromManager = false) => {
    if (!view) return;
    const l = newDrawingLayout(nextLayoutName(layoutNames), view.info.extents, units.factor * 1000, layoutPaperMm(draft.layoutPaper, draft.layoutPortrait), newVpFrozenLayers(project, view.file));
    setDwgLayouts([...dwgLayouts, l], `${l.name} — ${paperName(l.paper).replace(' landscape', '')} paper, the whole drawing in one viewport at ${fileLayoutTitle(asFileLayout(l, 0), units.factor * 1000).split(' at ')[1] ?? '1:100'} · Page setup changes the paper`);
    cad.setLayout(drawingLayoutId(l.name));
    // Options → Plot & publish: its Page setup opens as it is made (not from the Layout manager, which stays open).
    if (draft.layoutSetupOpen && !fromManager) setLayoutDlg('paper');
  };
  /** A layout tab picked (or opened from the Layout manager): shown, and what it is said in the command line. */
  const pickLayout = (id: string | null) => {
    if (!view) return;
    cad.setLayout(id);
    const f = fileLayoutOf(view.layouts, id), d = drawingLayoutOf(dwgLayouts, id);
    if (f) cad.say(`LAYOUT  ${f.name} — the drawing file's own layout, as saved: ${fileLayoutTitle(f, units.factor * 1000)}.`);
    else if (d) cad.say(`LAYOUT  ${d.name} — ${fileLayoutTitle(asFileLayout(d, 0), units.factor * 1000)}.`);
    else if (id) cad.say(`LAYOUT  ${layouts.find((x) => x.id === id)?.number ?? ''} — the paper; double-click inside a viewport to work in it, MV adds one.`);
  };
  /** The Layout manager (LAYOUTMANAGER): each action is one project change (one undo step) made by cadLayoutManager.ts. */
  const mgrCtx: ManagerCtx | undefined = view ? { file: view.file, fileNames: view.layouts.map((l) => l.name), lv } : undefined;
  const mgrName = (id: string) => drawingLayoutOf(dwgLayouts, id)?.name ?? layouts.find((x) => x.id === id)?.number ?? id;
  const mgrList = (l: string[]) => `${l.length} layout${l.length === 1 ? '' : 's'}`;
  const managerActs = !mgrCtx ? undefined : {
    rename: (id: string, name: string): string | undefined => {
      const r = renameManaged(project, mgrCtx, id, name);
      if ('error' in r) return r.error;
      change(r.project, `LAYOUT  ${mgrName(id)} renamed ${name.trim()} · ⌘Z to undo`);
      if (cad.layout === id) cad.setLayout(r.id);
      return undefined;
    },
    copy: (ids: string[]) => {
      const r = copyManaged(project, mgrCtx, ids);
      if (r.made.length) change(r.project, `LAYOUT  ${mgrList(r.made)} copied: ${r.made.join(', ')} · ⌘Z to undo`); else cad.say("LAYOUT  Nothing to copy: the drawing file's own layouts are as saved.");
    },
    move: (id: string, dir: -1 | 1) => { const next = moveManaged(project, mgrCtx, id, dir); if (next) change(next, `LAYOUT  ${mgrName(id)} moved ${dir < 0 ? 'up' : 'down'} · ⌘Z to undo`); },
    remove: (ids: string[]) => {
      const r = deleteManaged(project, mgrCtx, ids);
      if (!r.gone.length) { cad.say("LAYOUT  Nothing to delete: the drawing file's own layouts are as saved."); return; }
      change(r.project, `LAYOUT  ${mgrList(r.gone)} deleted: ${r.gone.join(', ')} · ⌘Z to undo`);
      if (cad.layout && ids.includes(cad.layout)) cad.setLayout(null);
    },
    apply: (setupId: string, ids: string[]) => {
      const r = applySetupManaged(project, mgrCtx, setupId, ids), name = setupsOf(project).find((x) => x.id === setupId)?.name ?? setupId;
      if (r.applied) change(r.project, `LAYOUT  Page setup ${name} given to ${r.applied} plan sheet${r.applied === 1 ? '' : 's'}${r.skipped ? ` (${r.skipped} layout${r.skipped === 1 ? '' : 's'} skipped: paper only)` : ''} · ⌘Z to undo`);
    }
  };
  useEffect(() => { if (cad.layout && !sheetL && !fileL && !dwgL) cad.setLayout(null); }, [cad.layout, sheetL, fileL, dwgL]); // eslint-disable-line react-hooks/exhaustive-deps -- a layout gone (deleted, another level)
  useEffect(() => { if (!sheetL) { if (!dwgL) setMv(false); setPlacing(null); } }, [sheetL, dwgL]);
  const vps = sheetL ? layoutViewports(project, sheetL) : [];
  const msV = vps.find((v) => v.id === cad.msVp), selV = vps.find((v) => v.id === cad.vpSel);
  // The tables placed on the layout (src/model/sheetTables.ts); a picked one shares the viewport pick.
  const tables = sheetL ? tablesOf(sheetL) : [], selT = tables.find((t) => t.id === cad.vpSel);
  const setTables = (f: (list: typeof tables) => typeof tables, what: string) => { if (sheetL) change({ ...project, drawingSet: withTables(setOf(project), sheetL.id, f(tablesOf(sheetL))) }, `${sheetL.number || 'Layout'}  ${what} · ⌘Z to undo`); };
  const legendLabels = useMemo(() => (sheetL && selT?.kind === 'legend' ? planLegendLabels(project, sheetL) : []), [project, sheetL, selT?.kind]);
  /** The viewport a command acts on: the one worked in, else the one picked, else the only one. */
  const vpTarget = msV ?? selV ?? (vps.length === 1 ? vps[0] : undefined);
  // What the ribbon shows of this drawing (Layers, Properties and the layout tools): set when it changes, cleared on leaving the page.
  const dvSel = dvIndex(dwgL, cad.vpSel), dvMs = dvIndex(dwgL, cad.msVp);
  /** The viewport of a layout made here that a command acts on: the one worked in, else the one picked, else the only one (-1: none). */
  const dvTarget = dvMs >= 0 ? dvMs : dvSel >= 0 ? dvSel : dwgL?.viewports.length === 1 ? 0 : -1;
  useEffect(() => { if (vpClip && (vpClip.layout !== cad.layout || !(sheetL ? vps.some((v) => v.id === vpClip.id) : dwgL && dvIndex(dwgL, vpClip.id) >= 0))) setVpClip(null); }, [cad.layout, sheetL, dwgL, vps.length]); // eslint-disable-line react-hooks/exhaustive-deps -- another layout, or the viewport gone: picking ends
  const setDwgL = (next: DrawingLayout, what: string) => { if (dwgL) setDwgLayouts(dwgLayouts.map((l) => (l === dwgL ? next : l)), `${dwgL.name}: ${what}`); };
  const dvT = dwgL && dvTarget >= 0 ? dwgL.viewports[dvTarget] : undefined;
  const vpState = vpTarget ? { locked: isLocked(vpTarget), frame: !!vpTarget.frame } : dvT ? { locked: !!dvT.locked, frame: !!dvT.frame } : undefined;
  const ribbonInfo = useMemo<CadRibbonInfo | null>(() => {
    if (!view) return null;
    const shared = <K extends keyof ObjectProps>(k: K): ObjectProps[K] | 'varies' => { const v = new Set(pickedSk.map((it) => it[k])); return v.size > 1 ? 'varies' : [...v][0]; };
    return {
      layers: lRows.filter((r) => r.group === 'drawn').map((r) => ({ name: r.name, color: colourCss(r.color), on: r.on, freeze: r.freeze, lock: r.lock })), current: curLayer, picked: pickedSk.length, blocks: defs.map((d) => d.name),
      props: pickedSk.length ? { color: shared('color'), lt: shared('lt'), lw: shared('lw') } : newProps, ...(project.cadLinetypes?.length ? { linetypes: project.cadLinetypes.map((l) => l.name) } : {}), mleaderStyles: { names: mleaderStylesOf(project).styles.map((x) => x.name), current: mleaderStylesOf(project).current },
      dimStyles: { names: dimStylesOf(project).styles.map((x) => x.name), current: dimStylesOf(project).current, ...(pickedDimStyle(pickedSk) ? { picked: pickedDimStyle(pickedSk) } : {}) },
      textStyles: { names: textStylesOf(project).styles.map((x) => x.name), current: textStylesOf(project).current }, textH: textHeightInfo(pickedSk, currentTextStyle(project).heightMm || anno.textMm, unitsPerPaperMm(anno, units.factor)),
      dimLayer: dimLayerSetting(project, view.file), mlLayer: mleaderLayerSetting(project, view.file), scales: scalesOf(project), vp: vpState
    };
  }, [view, lRows, curLayer, pickedSk, newProps, defs, project.plot?.scales, project.cadMleaderStyles, project.cadDimStyles, project.cadTextStyles, project.cadAnno, project.cadLinetypes, units.factor, project.cadLayerFile, vpState?.locked, vpState?.frame]); // eslint-disable-line react-hooks/exhaustive-deps -- the scale list, not the whole project
  // Set by what it says, not by identity: the page draws on every mouse move, and the ribbon redraws with what it sets.
  const ribbonKey = JSON.stringify(ribbonInfo);
  useEffect(() => { cad.setRibbonInfo(ribbonInfo); }, [ribbonKey]); // eslint-disable-line react-hooks/exhaustive-deps -- by value
  useEffect(() => () => cad.setRibbonInfo(null), []); // eslint-disable-line react-hooks/exhaustive-deps -- on leaving the page

  const setVps = (f: (list: PlanViewport[]) => PlanViewport[], what: string) => { if (sheetL) change(changeViewports(project, sheetL, f), `${sheetL.number || 'Layout'}  ${what} · ⌘Z to undo`); };
  const patchVp = (v: PlanViewport, patch: Partial<PlanViewport>, what: string) => setVps((l) => patchViewport(l, v.id, patch), `${vpName(vps, v.id)}: ${what}`);
  const addLayout = (type: PlanType) => {
    if (!lv) { cad.say('LAYOUT  Add the building and its levels in Building information first: a layout is a plan sheet of a level.'); return; }
    const r = newLayout(setOf(project), lv, type);
    change({ ...project, drawingSet: r.set }, `LAYOUT  ${r.set.sheets.find((x) => x.id === r.id)?.number ?? ''} ${lv.name} · ${PLAN_LABEL[type]} — a new layout and plan sheet · ⌘Z to undo`);
    cad.setLayout(r.id);
  };
  // Viewports of a layout made here (src/model/drawingLayouts.ts), named by their place: Viewport 1, 2 …
  const dvScale = (v: DrawingLayout['viewports'][0]) => viewportScaleN(v, units.factor * 1000);
  /** Works in a viewport (MS): the wheel and a drag then move its view. */
  const dvWorkIn = (i: number) => {
    const v = dwgL?.viewports[i];
    if (!v) return;
    cad.setMsVp(dvId(i)); cad.setVpSel(dvId(i));
    cad.say(`MSPACE  In Viewport ${i + 1} (1:${dvScale(v)}${v.locked ? ', locked' : ''}): the wheel and a drag move its view. PS or a double-click outside returns to the paper.`);
  };
  const dvLock = (i: number) => {
    const v = dwgL?.viewports[i];
    if (dwgL && v) setDwgL(patchDrawingViewport(dwgL, i, { locked: v.locked ? undefined : true }), v.locked ? `Viewport ${i + 1}: unlocked: the wheel and a drag inside it move its view` : `Viewport ${i + 1}: locked`);
  };
  const dvFrame = (i: number) => {
    const v = dwgL?.viewports[i];
    if (dwgL && v) setDwgL(patchDrawingViewport(dwgL, i, { frame: v.frame ? undefined : true }), v.frame ? `Viewport ${i + 1}: frame on screen only` : `Viewport ${i + 1}: frame prints`);
  };
  const dvScaleTo = (i: number, n: number) => { if (dwgL && dwgL.viewports[i] && n > 0) setDwgL(scaleDrawingViewport(dwgL, i, n, units.factor * 1000), `Viewport ${i + 1} at 1:${n}`); };
  const dvErase = (i: number) => { if (dwgL && dwgL.viewports[i]) { setDwgL(removeDrawingViewport(dwgL, i), `Viewport ${i + 1} deleted`); cad.setVpSel(null); cad.setMsVp(null); } };
  // VPCLIP: a viewport cut to an outline clicked corner by corner on the paper (Enter closes it, U takes a corner back).
  const clipName = (id: string) => (sheetL ? vpName(vps, id) : `Viewport ${dvIndex(dwgL, id) + 1}`);
  const clipHas = (id: string) => (sheetL ? !!vps.find((v) => v.id === id)?.clip : !!dwgL?.viewports[dvIndex(dwgL, id)]?.clip);
  const clipStart = (id: string) => { cad.setMsVp(null); cad.setVpSel(id); setVpClip({ layout: cad.layout, id, pts: [] }); cad.say('VPCLIP  Click the corners of the outline on the paper. Enter closes it (three corners or more), U takes the last corner back, Esc cancels.'); };
  const clipOff = (id: string) => {
    if (!clipHas(id)) { cad.say(`VPCLIP  ${clipName(id)} has no outline.`); return; }
    const what = `${clipName(id)}: outline removed, it is its frame again`;
    if (sheetL) setVps((l) => unclipViewport(l, id), what); else if (dwgL) setDwgL(unclipDrawingViewport(dwgL, dvIndex(dwgL, id)), what);
  };
  const clipPoint = (at: Pt) => { if (!vpClip) return; const pts = [...vpClip.pts, at]; setVpClip({ ...vpClip, pts }); cad.say(`VPCLIP  Corner ${pts.length}: click the next, Enter to close, U to take it back.`); };
  const clipBack = () => {
    if (!vpClip) return;
    const pts = vpClip.pts.slice(0, -1);
    if (pts.length === vpClip.pts.length) { cad.say('VPCLIP  No corner to take back.'); return; }
    setVpClip({ ...vpClip, pts }); cad.say(`VPCLIP  Corner taken back: ${pts.length} left.`);
  };
  const clipClose = () => {
    if (!vpClip) return;
    const { id, pts } = vpClip, what = (n: number) => `${clipName(id)} clipped to an outline of ${n} corners`;
    if (sheetL) { const n = clipViewport(vps, id, pts)?.find((v) => v.id === id)?.clip?.length; if (!n) { cad.say('VPCLIP  An outline needs three corners that enclose an area: click more corners, or Esc.'); return; } setVps((l) => clipViewport(l, id, pts) ?? l, what(n)); }
    else if (dwgL) { const i = dvIndex(dwgL, id), next = clipDrawingViewport(dwgL, i, pts), n = next?.viewports[i].clip?.length; if (!next || !n) { cad.say('VPCLIP  An outline needs three corners that enclose an area: click more corners, or Esc.'); return; } setDwgL(next, what(n)); }
    setVpClip(null);
  };
  /** Editing the viewports of the layout made here, over its paper (CadFilePaper). */
  const paperEdit: PaperEdit | undefined = dwgL ? {
    sel: dvSel >= 0 ? dvSel : null, ms: dvMs >= 0 ? dvMs : null, mv, outline: vpClip?.layout === cad.layout ? vpClip?.pts : null, onOutlinePoint: clipPoint,
    onSelect: (i) => cad.setVpSel(i === null ? null : dvId(i)),
    onMs: (i) => { if (i === null) { cad.setMsVp(null); cad.say('PSPACE  On the paper.'); } else dvWorkIn(i); },
    onBox: (i, box, how) => setDwgL(withViewportBox(dwgL, i, box, how), `Viewport ${i + 1} ${how === 'move' ? 'moved' : 'resized'}`),
    onNew: (box) => {
      setMv(false);
      const ext = view!.info.extents, next = addDrawingViewport(dwgL, box, ext, units.factor * 1000, newVpFrozenLayers(project, view!.file));
      setDwgL(next, `Viewport ${next.viewports.length} added at 1:${dvScale(next.viewports[next.viewports.length - 1])}`);
      cad.setVpSel(dvId(next.viewports.length - 1));
    },
    onPan: (i, dx, dy) => setDwgL(patchDrawingViewport(dwgL, i, panDrawingView(dwgL.viewports[i], dx, dy)), `Viewport ${i + 1}: view moved`),
    onZoom: (i, f, at) => { const v = dwgL.viewports[i], z = zoomDrawingView(v, f, at); setDwgL(patchDrawingViewport(dwgL, i, z), `Viewport ${i + 1}: view at 1:${dvScale({ ...v, ...z })}`); }
  } : undefined;
  /** LAYOUT I: the layouts of another drawing, read and listed to pick from (that drawing is closed again at once). */
  async function importLayouts() {
    if (!view) { cad.say('LAYOUT  Open a drawing first.'); return; }
    let other: CadView | null = null;
    try {
      other = await chooseDrawing({ templates: true });
      if (!other) return;
      const k = planScale(project, other.file, other.info.units).factor * 1000;
      if (!other.layouts.length) cad.say(`LAYOUT  ${other.file} has no layouts.`);
      else setImportList({ file: other.file, list: other.layouts.map((l) => templateFromFileLayout(l.name, l, k)) });
    } catch (e) { cad.say(`LAYOUT  ${e instanceof Error ? e.message : String(e)}`); } finally { other?.close(); }
  }
  const importPicked = (ticked: LayoutTemplate[], keep: boolean) => {
    if (!view || !importList) return;
    const made = layoutsFromTemplates(ticked, layoutNames, view.info.extents, units.factor * 1000);
    if (!made.length) return;
    setDwgLayouts([...dwgLayouts, ...made], `${made.length} layout${made.length === 1 ? '' : 's'} from ${importList.file}: ${made.map((l) => l.name).join(', ')}`);
    cad.setLayout(drawingLayoutId(made[0].name));
    if (keep) saveLayoutTemplates(ticked.reduce((l, t) => withLayoutTemplate(l, t), loadLayoutTemplates()));
  };
  const PAPER_TOOLS: Record<string, MarkupTool> = { T: 'text', TEXT: 'text', NOTE: 'text', CLOUD: 'cloud', REVCLOUD: 'cloud', LE: 'callout', LEADER: 'callout', CALLOUT: 'callout', ARROW: 'arrow', L: 'line', LINE: 'line', REC: 'rect', RECTANG: 'rect' };
  /** Layout commands (and LAYOUT / MODEL from the Model tab); true when the command was one. */
  function layoutCmd(c: string): boolean {
    const [w, arg] = c.split(' ');
    const layoutShowing = !!(sheetL || fileL || dwgL), mpu = units.factor * 1000;
    const PORTS_HELP = 'VPORTS  Type VPORTS and an arrangement: 1, 2V, 2H, 3L, 3R, 3A, 3B, 4 or KEY (Output → Layout viewports → Arrange lists them).';
    if ((w === 'LAYOUT' || w === 'LO') && (arg === 'T' || arg === 'TEMPLATE')) { if (view) setLayoutDlg('templates'); else cad.say('LAYOUT  Open a drawing first.'); return true; }
    if ((w === 'LAYOUT' || w === 'LO') && (arg === 'S' || arg === 'SAVEAS')) { if (layoutShowing) setLayoutDlg('templates'); else cad.say('LAYOUT  Open a layout tab first: a template keeps its paper, viewports and tables.'); return true; }
    if (w === 'SCALELISTEDIT') { setLayoutDlg('scales'); return true; }
    if (w === 'LAYOUTMANAGER' || ((w === 'LAYOUT' || w === 'LO') && (arg === 'M' || arg === 'MANAGER'))) { if (view) setLayoutDlg('manager'); else cad.say('LAYOUTMANAGER  Open a drawing first.'); return true; }
    if (w === 'VPMIN') {
      const back = maxFrom && (layouts.some((x) => x.id === maxFrom) || drawingLayoutOf(dwgLayouts, maxFrom) || fileLayoutOf(view?.layouts, maxFrom)) ? maxFrom : null;
      if (back) { cad.setLayout(back); setMaxFrom(null); cad.say('VPMIN  Back on the layout.'); } else cad.say('VPMIN  No viewport is maximised (VPMAX on a layout first).');
      return true;
    }
    if ((w === 'LAYOUT' || w === 'LO') && (arg === 'I' || arg === 'IMPORT')) { void importLayouts(); return true; }
    if (w === 'VPCLIP' && (sheetL || dwgL)) {
      const id = sheetL ? vpTarget?.id : dvTarget >= 0 ? dvId(dvTarget) : undefined;
      if (!id) cad.say('VPCLIP  Pick a viewport first: click its frame.');
      else if (arg === 'D' || arg === 'DELETE') clipOff(id);
      else if (!arg || arg === 'P' || arg === 'POLYGONAL') clipStart(id);
      else cad.say('VPCLIP  Type VPCLIP to click the corners of an outline, or VPCLIP D to take it off.');
      return true;
    }
    if (dwgL) {
      const t = dvTarget, vs = dwgL.viewports, ext = view!.info.extents;
      if (w === 'VPORTS') {
        const a = arrangementOf(arg ?? '');
        if (!a) cad.say(PORTS_HELP);
        else { setDwgL(arrangeDrawingViewports(dwgL, a, ext, mpu), `viewports arranged, ${a.label.toLowerCase()}`); cad.setVpSel(null); cad.setMsVp(null); }
        return true;
      }
      if (w === 'VPFIT') {
        if (t >= 0) setDwgL(fitDrawingViewports(dwgL, ext, mpu, t), `Viewport ${t + 1}: the whole drawing at 1:${dvScale(fitDrawingViewports(dwgL, ext, mpu, t).viewports[t])}`);
        else setDwgL(fitDrawingViewports(dwgL, ext, mpu), `the whole drawing in ${vs.length} viewport${vs.length === 1 ? '' : 's'}`);
        return true;
      }
      if (w === 'VPSCALE') {
        const n = Math.round(Number(/^(?:1:)?(\d+(?:\.\d+)?)$/.exec(arg ?? '')?.[1]));
        if (n > 0 && t >= 0) dvScaleTo(t, n);
        else if (n > 0) cad.say(vs.length ? `VPSCALE  ${dwgL.name} has ${vs.length} viewports: pick one first (click its frame), or right-click inside one.` : `VPSCALE  ${dwgL.name} has no viewport (MV adds one).`);
        else cad.say(`VPSCALE  ${dwgL.name} is at ${vs.map((q) => `1:${dvScale(q)}`).join(', ') || 'no viewport'}. Type VPSCALE and a scale, e.g. VPSCALE 50.`);
        return true;
      }
      if (w === 'VPLOCK') { if (t < 0) cad.say('VPLOCK  Pick a viewport first (click its frame).'); else dvLock(t); return true; }
      if (w === 'VPFRAME') { if (t < 0) cad.say('VPFRAME  Pick a viewport first (click its frame).'); else dvFrame(t); return true; }
      if (w === 'VPCOPY') {
        if (t < 0) cad.say('VPCOPY  Pick a viewport first (click its frame).');
        else { setDwgL(copyDrawingViewport(dwgL, t), `Viewport ${t + 1} copied as Viewport ${vs.length + 1}`); cad.setVpSel(dvId(vs.length)); }
        return true;
      }
      if (w === 'VPALIGN') {
        const dir = arg === 'H' || arg === 'V' ? (arg.toLowerCase() as 'h' | 'v') : undefined;
        if (t < 0) cad.say('VPALIGN  Pick a viewport first (click its frame).');
        else if (t === 0) cad.say('VPALIGN  Pick another viewport: the others line up with Viewport 1.');
        else if (!dir) cad.say('VPALIGN  Type VPALIGN H (side by side) or VPALIGN V (stacked).');
        else setDwgL(alignDrawingView(dwgL, t, dir), `Viewport ${t + 1} lined up with Viewport 1 (${dir === 'h' ? 'side by side' : 'stacked'})`);
        return true;
      }
      if (w === 'VPMAX') {
        const v = vs[t >= 0 ? t : 0];
        if (!v || !(v.h > 0)) { cad.say(`VPMAX  ${dwgL.name} has no viewport.`); return true; }
        const vw = (v.vh * v.w) / v.h;
        setMaxFrom(cad.layout); cad.setLayout(null);
        setTimeout(() => zoomTo({ kind: 'window', a: [v.cx - vw / 2, v.cy - v.vh / 2], b: [v.cx + vw / 2, v.cy + v.vh / 2] }));
        cad.say(`VPMAX  ${dwgL.name}: the viewport's area on the Model tab. VPMIN or the layout's tab goes back to the paper.`);
        return true;
      }
      if (w === 'MV' || w === 'MVIEW') { cad.setMsVp(null); setMv(true); cad.say('MVIEW  Click two corners of the new viewport on the paper:'); return true; }
      if (w === 'MS' || w === 'MSPACE') {
        if (vs.length) dvWorkIn(t >= 0 ? t : 0); else cad.say(`MSPACE  ${dwgL.name} has no viewport (MV adds one).`);
        return true;
      }
      if (w === 'PS' || w === 'PSPACE') { cad.setMsVp(null); cad.say('PSPACE  On the paper.'); return true; }
      if (w === 'PLOT') { setLayoutDlg('plot'); return true; }
      if (w === 'LEGEND' || w === 'LG' || w === 'NOTES') { cad.say(`${w}  Legend and notes tables go on the project's plan sheets (right-click a tab for a new plan sheet of the level).`); return true; }
      if (w === 'PAGESETUP') { setLayoutDlg('paper'); return true; }
    }
    if (w === 'LAYOUT' || w === 'LO') {
      // LAYOUT alone: a layout of the drawing; LAYOUT L / P / E / C: a plan sheet of the level.
      const t = arg ? PLAN_TYPES.find((x) => x.toUpperCase().startsWith(arg)) : undefined;
      if (t) addLayout(t); else addDrawingLayout();
      return true;
    }
    if (w === 'MODEL') { cad.setLayout(null); return true; }
    if (fileL && w === 'PLOT') { setLayoutDlg('plot'); return true; }
    if (fileL && w === 'PAGESETUP') { cad.say(`PAGESETUP  ${fileL.name} is the drawing file's own layout: its paper (${paperName([paperOf(fileL).w, paperOf(fileL).h])}) is as the file has it. A layout made with + takes its own paper.`); return true; }
    if (fileL && /^(MV|MVIEW|MS|MSPACE|PS|PSPACE|VPSCALE|VPLOCK|LEGEND|LG|NOTES|VPORTS|VPFIT|VPCOPY|VPALIGN|VPFRAME|VPCLIP|VPMAX)$/.test(w)) {
      cad.say(`${w}  ${fileL.name} is the drawing file's own layout, shown as it was saved. To change its viewports, save it as a template (LAYOUT S) and make a layout from it, or make one with +.`);
      return true;
    }
    if (!sheetL) return false;
    if (w === 'MV' || w === 'MVIEW') { cad.setMsVp(null); setMv(true); cad.say('MVIEW  Click two corners of the new viewport on the paper:'); return true; }
    if (w === 'MS' || w === 'MSPACE') { const v = vpTarget ?? vps[0]; if (v) { cad.setMsVp(v.id); cad.say(`MSPACE  Working in the model through ${vpName(vps, v.id)} (1:${v.scale}${isLocked(v) ? ', locked' : ''}). PS or a double-click outside returns to the paper.`); } return true; }
    if (w === 'PS' || w === 'PSPACE') { cad.setMsVp(null); cad.say('PSPACE  On the paper.'); return true; }
    if (w === 'VPSCALE') {
      const v = vpTarget, k = Math.round(Number(/^(?:1:)?(\d+(?:\.\d+)?)$/.exec(arg ?? '')?.[1]));
      if (!v) cad.say('VPSCALE  Pick a viewport first (click its frame).');
      else if (!(k > 0)) cad.say(`VPSCALE  ${vpName(vps, v.id)} is at 1:${v.scale}. Type VPSCALE and a scale, e.g. VPSCALE 50.`);
      else patchVp(v, { scale: k }, `scale 1:${k}`);
      return true;
    }
    if (w === 'VPLOCK') { const v = vpTarget; if (!v) cad.say('VPLOCK  Pick a viewport first (click its frame).'); else patchVp(v, isLocked(v) ? { locked: false } : { locked: undefined }, isLocked(v) ? 'unlocked: pan and zoom inside it move its view' : 'locked'); return true; }
    if (w === 'VPORTS') {
      const a = arrangementOf(arg ?? ''), region = layoutRegion(project, sheetL), ext = layoutExtent(project, sheetL);
      if (!a) cad.say(PORTS_HELP);
      else if (!region || !ext) cad.say("VPORTS  This layout's level has nothing on it yet.");
      else {
        const centre: Pt = [(ext.x0 + ext.x1) / 2, (ext.y0 + ext.y1) / 2];
        setVps((l) => arrangeViewports(l, a, region, { at: centre, scale: sheetScale(sheetL.scale) }, centre), `viewports arranged: ${a.label.toLowerCase()}`);
        cad.setVpSel(null); cad.setMsVp(null);
      }
      return true;
    }
    if (w === 'VPCOPY') {
      const v = vpTarget, area = layoutPaper(project, sheetL)?.area;
      if (!v || !area) cad.say('VPCOPY  Pick a viewport first (click its frame).');
      else { const n = vps.length + 1; setVps((l) => copyViewport(l, v.id, area), `${vpName(vps, v.id)} copied as Viewport ${n}`); cad.setVpSel(vpId(vps)); }
      return true;
    }
    if (w === 'VPFIT') {
      const v = vpTarget, ext = layoutExtent(project, sheetL);
      if (!v) cad.say('VPFIT  Pick a viewport first (click its frame).');
      else if (!ext) cad.say("VPFIT  This layout's level has nothing on it yet.");
      else { const f = fitView(v, ext, scalesOf(project)); patchVp(v, f, `the whole level at 1:${f.scale}`); }
      return true;
    }
    if (w === 'VPALIGN') {
      const v = vpTarget, dir = arg === 'H' || arg === 'V' ? (arg.toLowerCase() as 'h' | 'v') : undefined;
      if (!v) cad.say('VPALIGN  Pick a viewport first (click its frame).');
      else if (v.id === vps[0].id) cad.say('VPALIGN  Pick another viewport: the others line up with Viewport 1.');
      else if (!dir) cad.say('VPALIGN  Type VPALIGN H (side by side) or VPALIGN V (stacked).');
      else patchVp(v, { at: alignView(vps[0], v, dir) }, `lined up with Viewport 1 (${dir === 'h' ? 'side by side' : 'stacked'})`);
      return true;
    }
    if (w === 'VPFRAME') { const v = vpTarget; if (!v) cad.say('VPFRAME  Pick a viewport first (click its frame).'); else patchVp(v, { frame: v.frame ? undefined : true }, v.frame ? 'frame on screen only' : 'frame prints'); return true; }
    if (w === 'VPMAX') {
      const v = vpTarget;
      if (!v) { cad.say('VPMAX  Pick a viewport first (click its frame).'); return true; }
      const win = vpWindow(v), k = units.factor;
      setMaxFrom(sheetL.id); cad.setMsVp(null); cad.setLayout(null);
      setTimeout(() => zoomTo({ kind: 'window', a: [win.x0 / k, win.y0 / k], b: [win.x1 / k, win.y1 / k] }));
      cad.say(`VPMAX  ${vpName(vps, v.id)}: its area on the Model tab (1:${v.scale}). VPMIN or the layout's tab goes back to the paper.`);
      return true;
    }
    if (w === 'LEGEND' || w === 'LG' || w === 'NOTES') {
      const kind: TableKind = w === 'NOTES' ? 'notes' : 'legend';
      cad.setMsVp(null); setMv(false); setPlacing(kind);
      cad.say(`${w}  Click where the ${kind} table's top left corner goes on the paper${kind === 'legend' ? ' (its rows follow the plan; pick its frame for the width, rows and columns)' : ' (the sheet\'s notes go in it)'}:`);
      return true;
    }
    if (w === 'PAGESETUP') { onSheet?.(sheetL.id); return true; }
    if (w === 'PLOT') { onPlot(sheetL.id); return true; }
    if (!msV && PAPER_TOOLS[w] && !arg) {
      if (!paperTool) return false;
      paperTool(PAPER_TOOLS[w]);
      cad.say(`${w}  On the paper: drag where it goes (Esc stops).`);
      return true;
    }
    return false;
  }
  const unitName = (insunits?: number) => CAD_UNITS.find((u) => u.code === insunits)?.id;
  async function startAttach() {
    setShowXR(false);
    const d = await xr.actions.attach();
    if (d) { setXDraft(d); cad.say(`XATTACH  ${d.file}: choose where it goes, then Attach.`); }
  }
  function startClip(r: CadRef) { setShowXR(false); setXClip({ name: r.name, outline: false }); setPoints([]); cad.setTool('xclip'); }
  function finishClip(pts: Pt[]) {
    const r = xr.refs.find((x) => x.name === xClip?.name);
    if (!r) { cad.setTool('none'); return; }
    const outline = pts.length === 2 ? rectangle(pts[0], pts[1]) : pts;
    if (outline.length < 3) { cad.say('XCLIP  Click two corners (a rectangle) or three or more, then Enter:'); return; }
    xr.actions.update(r, { clip: outline }, `clipped to ${pts.length === 2 ? 'a rectangle' : `an outline of ${outline.length} corners`}`);
    setPoints([]); setXClip(null); cad.setTool('none');
  }
  /** CROP on a block of the drawing: asked first when it is on a circuit (Loads from CAD counts it), else its outline. */
  function cropOf(o: CadObject): { state: CropState; say: string } {
    const target = { handle: o.handle, label: o.block ?? 'The block' };
    const cct = Object.entries(o.attrs ?? {}).find(([k, v]) => CIRCUIT_ATTRIBUTES.includes(k.toUpperCase()) && v.trim());
    return cct ? { state: { step: 'confirm', target }, say: `CROP  ${target.label} is on circuit ${cct[1]} (counted in Loads from CAD). Cropped, it is plain geometry and no longer counts as a load. Crop it? [Yes/No] <No>:` }
      : { state: { step: 'outline', target }, say: CROP_OUTLINE };
  }
  /** CROP: a click picks the block (or a drawn item), a corner, the circle's centre or radius, or a closed object. */
  async function cropClick(at: Pt, pixel: number) {
    if (!view || !crop) return;
    if (crop.step === 'pick') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (sk) { setCrop({ step: 'outline', target: { items: [sk.id], label: '1 drawn object' } }); cad.say(CROP_OUTLINE); return; }
      const o = await view.pick(at[0], at[1], pickR * pixel, pickOn);
      if (!o || o.kind !== 'Block') { cad.say(o ? `CROP  That is a ${o.kind.toLowerCase()}, not a block (references: XCLIP). Select a block to crop:` : 'CROP  No block there. Select a block to crop:'); return; }
      const c = cropOf(o); setCrop(c.state); cad.say(c.say); return;
    }
    if (crop.step === 'outline') { setPoints((p) => [...p, at]); cad.say(`CROP  Next corner${points.length ? ', Enter to finish' : ''}:`); return; }
    if (crop.step === 'centre') { setCrop({ ...crop, step: 'radius', centre: at }); cad.say('CROP  Radius of the circle (click or type):'); return; }
    if (crop.step === 'radius' && crop.centre) { cropOutline({ kind: 'circle', c: crop.centre, r: distance(crop.centre, at) }); return; }
    if (crop.step === 'object') {
      const b = await outlineAround(at);
      if (!b) { cad.say('CROP  No closed outline around that point. Click inside one, or Esc:'); return; }
      cropOutline(b);
    }
  }
  /** CROP: what is typed — Yes / No, Enter (finish the corners), Circle, Object, a corner, a radius, Inside / Outside. */
  function cropTyped(c: string, raw: string): boolean {
    if (!crop) return false;
    if (crop.step === 'confirm') {
      if (c === 'Y' || c === 'YES') { setCrop({ ...crop, step: 'outline' }); cad.say(CROP_OUTLINE); } else { cad.say('CROP  Not cropped.'); cad.setTool('none'); }
      return true;
    }
    if (crop.step === 'outline') {
      if (c === '') {
        const outline = points.length === 2 ? rectangle(points[0], points[1]) : points;
        if (outline.length < 3) { cad.say('CROP  Click two corners (a rectangle) or three or more, then Enter:'); return true; }
        cropOutline({ kind: 'polygon', pts: outline }); return true;
      }
      if (c === 'C' || c === 'CIRCLE') { setPoints([]); setCrop({ ...crop, step: 'centre' }); cad.say('CROP  Centre of the circle:'); return true; }
      if (c === 'O' || c === 'OBJECT') { setPoints([]); setCrop({ ...crop, step: 'object' }); cad.say('CROP  Click inside a closed polyline, circle or room:'); return true; }
      const p = typedPoint(raw, points[points.length - 1], cursor.at);
      if (p) { setPoints((q) => [...q, p]); cad.say(`CROP  Next corner, Enter to finish:`); return true; }
      return false;
    }
    if (crop.step === 'radius' && crop.centre && isNumber(c) && Number(c) > 0) { cropOutline({ kind: 'circle', c: crop.centre, r: Number(c) }); return true; }
    if (crop.step === 'side') {
      if (c === '' || c === 'I' || c === 'INSIDE') { void doCrop('inside'); return true; }
      if (c === 'O' || c === 'OUTSIDE') { void doCrop('outside'); return true; }
      cad.say('CROP  [Inside/Outside] <Inside>:'); return true;
    }
    return c === '';
  }
  function cropOutline(b: CropBoundary) { setPoints([]); setCrop((q) => (q ? { ...q, step: 'side', outline: b } : q)); cad.say('CROP  [Inside/Outside] <Inside>:'); }
  /** The smallest closed outline around a point: a closed drawn item, a room, or a closed object of the drawing (its
   * arcs kept exact, from the engine). */
  async function outlineAround(at: Pt): Promise<CropBoundary | undefined> {
    if (!view || !drawn) return undefined;
    const rooms = floor ? buildingInfoOf(project).rooms.filter((q) => q.buildingId === floor.ref.building && q.levelId === floor.ref.level && (q.outline?.length ?? 0) > 2).map((q) => q.outline!.map(([x, y]): Pt => [x / units.factor, y / units.factor])) : [];
    const h = hatchOutline(pickable, at, rooms);
    const mine = h ? { a: h.circle ? Math.PI * h.circle.r ** 2 : areaOf(h.pts).area, b: (h.circle ? { kind: 'circle', ...h.circle } : { kind: 'polygon', pts: h.pts }) as CropBoundary } : undefined;
    const around = drawn.outlines().filter((o) => pickOn[o.layer] && o.area !== undefined && (!mine || o.area < mine.a) && inside(at, outlinePoints(drawn, o))).sort((p, q) => p.area! - q.area!)[0];
    if (around) {
      const { pieces } = await explodeObjects(view, [around.handle]);
      const b = pieces[around.handle]?.map(boundaryOfPiece).find(Boolean);
      if (b) return b;
    }
    if (mine) return mine.b;
    const q = roomAround(walls, at, units.factor);
    return q ? { kind: 'polygon', pts: q.points } : undefined;
  }
  /** HATCH → Import .pat…: the file's patterns join the project's (one of the same name replaced); the first is picked. */
  function importPat(text: string, name: string) {
    const { patterns, errors } = parsePat(text);
    const left = errors.length ? ` ${errors.length} problem${errors.length === 1 ? '' : 's'}: ${errors[0]}${errors.length > 1 ? ' …' : ''}` : '';
    if (!patterns.length) { cad.say(`HATCH  No patterns read from ${name}.${left}`); return; }
    const msg = `HATCH  ${patterns.length} pattern${patterns.length === 1 ? '' : 's'} imported from ${name}, kept with the project${hatchOpts.keep ? ' and on this computer' : ''}.${left} · ⌘Z to undo`;
    if (hatchOpts.keep) setComputerPats(keepComputerPatterns(patterns));
    onChange({ ...project, cadPatterns: withPatterns(project.cadPatterns, patterns) }, msg);
    cad.say(msg);
    setHatchSet(specWith(hatchSet, patterns[0]));
  }
  /** HATCH → Export .pat…: every pattern in the list (built in, this project's, those kept on this computer) as a .pat file. */
  async function exportPat() {
    const all = withPatterns(withPatterns(builtInAsCustom(), computerPats), project.cadPatterns ?? []);
    const done = await saveText('hatch-patterns.pat', formatPat(all), 'Hatch pattern file', 'pat', { output: 'hatchPatterns' });
    cad.say(done ? `HATCH  ${all.length} patterns exported. ${done}` : 'HATCH  Export cancelled.');
  }
  /** The room outlines of this level (drawing units). */
  const roomOutlines = (): Pt[][] => (floor ? buildingInfoOf(project).rooms.filter((r) => r.buildingId === floor.ref.building && r.levelId === floor.ref.level && (r.outline?.length ?? 0) > 2).map((r) => r.outline!.map(([x, y]): Pt => [x / units.factor, y / units.factor])) : []);
  /** The area around a point for HATCH and BOUNDARY: the smallest closed drawn object, else the smallest room, else the
   * area the walls close, else the area the drawn lines close; with its islands (closed drawn objects inside) if asked. */
  function areaAround(at: Pt, islands: boolean): NonNullable<ReturnType<typeof hatchOutline>> | undefined {
    const o = hatchOutline(pickable, at, roomOutlines(), islands);
    if (o) return o;
    const drawn = pickable.filter((it) => !it.infinite && !it.hatch && it.kind !== 'text' && it.kind !== 'mtext' && it.kind !== 'attdef' && it.kind !== 'dim' && it.kind !== 'point').flatMap((it) => segmentsOf(it, units.factor, defs));
    const room = roomAround(walls, at, units.factor), r = room ?? roomAround([...walls, ...drawn], at, units.factor);
    if (!r) return undefined;
    const isl = islands ? islandsIn(pickable, { pts: r.points }) : { holes: [], ids: [] };
    return { pts: r.points, from: room ? 'room' : 'lines', holes: isl.holes, islandIds: isl.ids };
  }
  /** The hatch at a point: one whose edge is near it, else the smallest one it lies inside (not in an island). */
  function hatchAtPoint(at: Pt, pixel: number): SketchItem | undefined {
    const hatches = pickable.filter((x) => x.hatch);
    return itemAt(hatches, at, pickR * pixel, defs) ?? hatches.filter((x) => inside(at, hatchOutlinePts(x)) && !(x.holes ?? []).some((h) => inside(at, h))).sort((a, b) => hatchArea(a) - hatchArea(b))[0];
  }
  /** The hatches being edited (HE), as they are now. */
  const heItems = useMemo(() => sketch.filter((x) => x.hatch && heIds.includes(x.id)), [sketch, heIds]);
  /** HE on these hatches, with a click asked of the first at once (the pattern's origin, islands) when `phase` is set. */
  function startHatchEdit(items: SketchItem[], phase: HePhase | null) {
    const ids = items.filter((x) => x.hatch).map((x) => x.id);
    if (!ids.length) return;
    pick([], items.filter((x) => x.hatch));
    if (tool === 'hatchedit') { setHeIds(ids); setHePhase(phase); cad.say(hatchEditSay(phase, ids.length)); }
    else { heNext.current = { ids, phase }; cad.setTool('hatchedit'); setTimeout(() => cad.say(hatchEditSay(phase, ids.length))); }
  }
  const hatchEditSay = (phase: HePhase | null, n: number) => (phase === 'origin' ? 'HATCHEDIT  Click the pattern\'s origin:'
    : phase === 'add' ? 'HATCHEDIT  Click inside closed objects in the hatch to keep clear (Enter ends):'
    : phase === 'remove' ? 'HATCHEDIT  Click inside an island to hatch it again (Enter ends):'
    : phase === 'match' ? 'HATCHEDIT  Click the hatch to copy the pattern from (Esc steps back):'
    : `HATCHEDIT  ${n} hatch${n === 1 ? '' : 'es'} selected: change ${n === 1 ? 'it' : 'them'} in the Hatch strip, or click another hatch (Enter ends)`);
  /** One undo step: the hatches being edited changed by `fn`. */
  function heUpdate(fn: (it: SketchItem) => SketchItem, what: string) {
    if (!view || !heItems.length) return;
    change(heItems.reduce((p, it) => updateSketch(p, fileOf(), fn(it)), project), `HATCHEDIT  ${what} · ⌘Z to undo`);
  }
  /** The panel changed the pattern, spacing or angle: only what changed goes to every hatch edited. */
  function heSpec(next: HatchSpec) {
    const base = heItems[0]?.hatch;
    if (!base) return;
    const pat = next.pattern !== base.pattern || next.custom?.name !== base.custom?.name, sc = next.scale !== base.scale;
    heUpdate((it) => {
      const { custom: _c, ...own } = it.hatch!, custom = pat ? next.custom : it.hatch!.custom;
      return { ...it, hatch: { ...own, pattern: pat ? next.pattern : own.pattern, scale: sc ? next.scale : own.scale, angle: !pat && !sc ? next.angle : own.angle, ...(custom ? { custom } : {}) } };
    }, pat ? `Pattern ${next.custom?.name ?? next.pattern.toUpperCase()}` : sc ? `Spacing ${next.scale} mm` : `Angle ${next.angle}°`);
  }
  /** A click while HATCHEDIT asks for one: the origin, an island to keep clear, or an island to hatch again. */
  function heClick(at: Pt, pixel: number) {
    const h = heItems[0];
    if (hePhase && h) {
      if (hePhase === 'match') {
        const src = hatchAtPoint(at, pixel);
        if (!src?.hatch) { cad.say('HATCHEDIT  No hatch there. Click a hatch to copy from, or Esc:'); return; }
        const from = src.hatch;
        heUpdate((it) => ({ ...it, hatch: specCopy(from) }), `Matched to ${from.custom?.name ?? from.pattern.toUpperCase()}: scale ${from.scale} mm, angle ${from.angle}°`);
        setHePhase(null);
        return;
      }
      if (hePhase === 'origin') { heUpdate((it) => ({ ...it, hatch: { ...it.hatch!, origin: at } }), `Origin ${m(toM(at[0]))}, ${m(toM(at[1]))}`); setHePhase(null); return; }
      if (hePhase === 'add') {
        const o = hatchOutline(pickable.filter((x) => x.id !== h.id), at, [], false);
        const loop = o ? (o.circle ? circlePts(o.circle.c, o.circle.r, 32) : o.pts) : undefined, id = o?.ids?.[0];
        if (!loop || !loop.every((q) => inside(q, hatchOutlinePts(h)))) { cad.say('HATCHEDIT  No closed object inside the hatch there. Click inside one, or Enter:'); return; }
        if ((id && h.assoc?.includes(id)) || (h.holes ?? []).some((x) => x.length === loop.length && x.every((q, i) => q[0] === loop[i][0] && q[1] === loop[i][1]))) { cad.say('HATCHEDIT  That object is an island already. Click another, or Enter:'); return; }
        const follows = isAssociative(h, sketch) && !!id;
        heUpdate((it) => ({ ...it, holes: [...(it.holes ?? []), loop], ...(follows ? { assoc: [...it.assoc!, id!] } : {}) }), `Island added (${(h.holes?.length ?? 0) + 1})`);
        return;
      }
      // Remove: the smallest island around the click.
      const i = (h.holes ?? []).map((x, j) => ({ x, j })).filter(({ x }) => inside(at, x)).sort((a, b) => hatchArea({ kind: 'pline', pts: a.x }) - hatchArea({ kind: 'pline', pts: b.x }))[0]?.j;
      if (i === undefined) { cad.say('HATCHEDIT  No island there. Click inside one, or Enter:'); return; }
      const follows = isAssociative(h, sketch);
      heUpdate((it) => { const holes = it.holes!.filter((_, j) => j !== i), { holes: _h, ...rest } = it; return { ...rest, ...(holes.length ? { holes } : {}), ...(follows ? { assoc: it.assoc!.filter((_, j) => j !== i + 1) } : {}) }; }, `Island hatched again (${(h.holes?.length ?? 1) - 1} left)`);
      return;
    }
    const hit = hatchAtPoint(at, pixel);
    if (!hit) { cad.say('HATCHEDIT  Nothing there. Select a hatch:'); return; }
    startHatchEdit([hit], null);
  }
  /** The Hatch strip's pick buttons: what the next click does. A second press of Set point or Match goes back to the default. */
  function hatchMode(m: HatchPick) {
    if (tool === 'hatch') {
      const next = m === 'keep' || m === 'again' ? 'point' : m, on = (next === 'origin' || next === 'match') && next === hatchPick ? 'point' : next;
      setHatchPick(on);
      cad.say(on === 'select' ? 'HATCH  Click a closed polyline, rectangle or circle to hatch it:'
        : on === 'origin' ? 'HATCH  Click the pattern origin for the next hatches:'
        : on === 'match' ? 'HATCH  Click a hatch to copy its pattern, scale, angle and origin:' : PROMPT.hatch);
    } else if (tool === 'hatchedit') {
      const want: HePhase | null = m === 'keep' ? 'add' : m === 'again' ? 'remove' : m === 'origin' || m === 'match' ? m : null, next = want && want === hePhase ? null : want;
      setHePhase(next);
      cad.say(hatchEditSay(next, heIds.length));
    }
  }
  /** The strip's Origin list: the corner or the centre of the one hatch edited, or no origin (0, 0) for it or the next hatches. */
  function hatchOrigin(k: HatchOriginAt) {
    if (k === 'reset') {
      if (tool === 'hatch') { setHatchSet(({ origin: _o, ...rest }) => rest); cad.say('HATCH  The pattern origin is 0, 0 again.'); return; }
      heUpdate((it) => { const { origin: _o, ...rest } = it.hatch!; return { ...it, hatch: rest }; }, 'Origin reset to 0, 0');
      return;
    }
    const h = heItems[0];
    if (!h || heItems.length !== 1) return;
    const at = hatchBox(h)[k === 'corner' ? 'corner' : 'centre'];
    heUpdate((it) => ({ ...it, hatch: { ...it.hatch!, origin: at } }), `Origin ${m(toM(at[0]))}, ${m(toM(at[1]))} (${k === 'corner' ? 'bottom left' : 'centre'} of the boundary)`);
  }
  /** The strip's Outline: a closed polyline (a circle for a round hatch) along the outline of each hatch edited, on the current layer. */
  function outlineHatches() {
    if (!view || !heItems.length) return;
    const made = hatchBoundaryItems(heItems, curLayer);
    change(made.reduce((q, x) => addSketch(q, fileOf(), x).project, project), `HATCHEDIT  ${made.length} outline${made.length === 1 ? '' : 's'} drawn on ${curLayer} · ⌘Z to undo`);
  }
  /** The strip's Follow boundary: for the next hatches on or off; for a hatch edited, let go of its boundary objects. */
  function hatchFollow() {
    if (tool === 'hatch') { setHatchOpts((o) => ({ ...o, assoc: !o.assoc })); return; }
    heUpdate((it) => { const { assoc: _a, ...rest } = it; return rest; }, 'No longer associative');
  }
  /** A new hatch on an outline found (a point inside it, or a drawn object selected), with its islands as asked. */
  function makeHatch(o: NonNullable<ReturnType<typeof hatchOutline>>) {
    const assoc = hatchOpts.assoc ? o.ids : undefined, item = hatchItem(o, hatchSet, assoc), n = o.holes.length;
    draw(item, `Hatch ${hatchSet.pattern.toUpperCase()}${o.from === 'room' ? ' in the room' : ''}, ${m2(toM2(hatchArea(item)))}${n ? ` · ${n} island${n === 1 ? '' : 's'}` : ''}${assoc ? ' · associative' : ''}`);
  }
  /** HATCH with Set point, Match or Select chosen: the click sets the origin, copies a hatch, or hatches the closed object clicked. */
  function hatchClick(at: Pt, pixel: number) {
    if (hatchPick === 'origin') {
      setHatchSet((s) => ({ ...s, origin: at })); setHatchPick('point');
      cad.say(`HATCH  Pattern origin set at ${m(toM(at[0]))}, ${m(toM(at[1]))} m: used by the next hatches. Pick an internal point:`);
      return;
    }
    if (hatchPick === 'match') {
      const src = hatchAtPoint(at, pixel);
      if (!src?.hatch) { cad.say('HATCH  No hatch there. Click a hatch to copy, or choose Pick point:'); return; }
      setHatchSet(specCopy(src.hatch)); setHatchPick('point');
      cad.say(`HATCH  Matched ${src.hatch.custom?.name ?? src.hatch.pattern.toUpperCase()}: scale ${src.hatch.scale} mm, angle ${src.hatch.angle}° for the next hatches. Pick an internal point:`);
      return;
    }
    if (hatchPick === 'select') {
      const it = itemAt(pickable.filter((x) => !x.hatch && !!loopOf(x)), at, pickR * pixel, defs);
      const loop = it && loopOf(it);
      if (!it || !loop) { cad.say('HATCH  No closed polyline, rectangle or circle there. Click on its edge, or choose Pick point:'); return; }
      const circle = it.kind === 'circle' && it.r ? { c: it.pts[0], r: it.r } : undefined, pts = circle ? it.pts : loop;
      const isl = hatchOpts.islands ? islandsIn(pickable, { pts: loop, circle }, it.id) : { holes: [], ids: [] };
      makeHatch({ pts, ...(circle ? { circle } : {}), from: 'object', holes: isl.holes, islandIds: isl.ids, ids: [it.id, ...isl.ids] });
    }
  }
  /** CROP: cuts the block (or drawn items) along the outline; the kept pieces become drawn items, the block is erased. */
  async function doCrop(side: CropSide) {
    if (!view || !crop?.target || !crop.outline) return;
    const { target, outline } = crop, file = view.file;
    const again = (why: string) => { cad.say(`CROP  ${why}`); setCrop({ ...crop, step: 'outline', outline: undefined }); cad.say(CROP_OUTLINE); };
    try {
      if ('items' in target) {
        const its = sketch.filter((x) => target.items.includes(x.id)), r = cropItems(its, outline, side);
        if (r.error) { again(r.error); return; }
        const next = r.items!.reduce((q, x) => addSketch(q, file, x).project, its.reduce((q, x) => removeSketch(q, file, x.id), project));
        change(next, `CROP  ${cropNote(r)} · ${its.length} drawn object${its.length === 1 ? '' : 's'} replaced · ⌘Z to undo`);
      } else {
        const { pieces, truncated } = await explodeObjects(view, [target.handle]);
        // Hatches keep the drawing's pattern lines (at 1:100, as drawn hatches are spaced).
        const r = cropPieces(pieces[target.handle] ?? [], outline, side, hatchLookup(view, 0.1 / units.factor), project.cadLinetypes);
        if (r.error) { again(r.error); return; }
        const next = r.items!.reduce((q, x) => addSketch(q, file, x).project, withErased(project, file, [target.handle]));
        change(next, `CROP  ${cropNote(r)}${truncated ? ' (a very large array: its first 200,000 pieces)' : ''} · original block erased · ⌘Z to undo`);
      }
    } catch (e) { cad.say(`CROP  ${e instanceof Error ? e.message : String(e)}`); }
    setCrop(null); setPicked([]); cad.setSelected(null); setResult(null); cad.setTool('none');
  }
  /** What an object of the opened drawing is called in a message: "Line on A-WALL", "Block L1 on E-LIGHT". */
  const dwLabel = (o: CadObject) => `${o.kind}${o.block ? ` ${o.block}` : ''} on ${view?.info.layers[o.layer]?.name ?? '?'}`;
  /** The pieces of these objects of the drawing as drawn stand-ins (read once per object, kept while the file and its erased list stay).
   * `items` / `by`: a block that the app's insert shows exactly as one insert (with its definition in `defs`), every other object as its
   * pieces; `loose` / `byLoose`: the pieces of every object. */
  async function standInsOf(objs: CadObject[]): Promise<{ items: SketchItem[]; by: Map<string, SketchItem[]>; loose: SketchItem[]; byLoose: Map<string, SketchItem[]>; defs: CadBlockDef[]; note: string }> {
    const cache = standCache.current, need = objs.filter((o) => !cache.has(o.handle));
    if (need.length && view) {
      // Exact pieces: ellipses, notes, hatch patterns and dimensions come whole; sized in the current annotation scale and dimension style.
      const blocks = need.filter((o) => o.kind === 'Block');
      const [{ pieces }, infos] = await Promise.all([explodeObjects(view, need.map((o) => o.handle), { exact: true }), blocks.length ? blockInsertsOf(view, blocks.map((o) => o.handle)).catch(() => ({} as Record<string, BlockInfo>)) : Promise.resolve({} as Record<string, BlockInfo>)]);
      const p = projRef.current, st = currentDimStyle(p), k = unitsPerPaperMm(annoOf(p), units.factor), ctx: TakeOverCtx = { unit: k, dim: { look: lookOf(st, k), textH: st.textMm * k }, linetypes: p.cadLinetypes };
      for (const o of need) {
        const mine = pieces[o.handle] ?? pieces[o.handle.toUpperCase()] ?? (need.length === 1 ? Object.values(pieces).flat() : []);
        cache.set(o.handle, standInsFor(o.handle, mine, ctx));
        standNotes.current.set(o.handle, takeOverSummary(mine, ctx));
        blockCache.current.set(o.handle, infos[o.handle] ?? infos[o.handle.toUpperCase()] ?? null);
      }
    }
    const byLoose = new Map(objs.map((o): [string, SketchItem[]] => [o.handle, cache.get(o.handle) ?? []]));
    const whole = new Map<string, NonNullable<ReturnType<typeof blockStandIn>>>();
    for (const o of objs) {
      const info = blockCache.current.get(o.handle), w = info && view ? blockStandIn(o.handle, info, blockDefsOf(projRef.current, view.file), view.info.units, projRef.current.cadLinetypes) : null;
      if (w) whole.set(o.handle, w);
    }
    const by = new Map(objs.map((o): [string, SketchItem[]] => [o.handle, whole.has(o.handle) ? [whole.get(o.handle)!.insert] : byLoose.get(o.handle)!]));
    const sum = { splines: 0, ellipses: 0, hatches: 0 };
    for (const o of objs) { const n = !whole.has(o.handle) && standNotes.current.get(o.handle); if (n) { sum.splines += n.splines; sum.ellipses += n.ellipses; sum.hatches += n.hatches; } }
    const defs = [...new Map([...whole.values()].map((w): [string, CadBlockDef] => [w.def.name.toLowerCase(), w.def])).values()];
    return { items: objs.flatMap((o) => by.get(o.handle)!), by, loose: objs.flatMap((o) => byLoose.get(o.handle)!), byLoose, defs, note: takeOverNote(sum) };
  }
  /** The project with the blocks that inserts among `items` use (stand-ins of the drawing's blocks) defined, where it lacks them. */
  function withStandDefs(p: Project, items: readonly SketchItem[], pool: CadBlockDef[]): Project {
    let next = p;
    for (const name of insertedNames(items as SketchItem[])) {
      const d = blockDefOf(pool, name);
      if (d && !blockDefOf(blockDefsOf(next, fileOf()), name)) next = withBlockDef(next, fileOf(), d);
    }
    return next;
  }
  /** Why objects of the drawing cannot become drawn ones now (nothing the app can draw, or a locked layer), said on the command line. */
  function takeOverRefusal(cmd: string, objs: CadObject[], by: Map<string, SketchItem[]>): boolean {
    const empty = objs.find((o) => !by.get(o.handle)?.length);
    const locked = [...new Set([...by.values()].flat().filter((it) => effective(it, styles).lock).map((it) => it.layer))];
    const n = objs.filter((o) => by.get(o.handle)!.some((it) => locked.includes(it.layer))).length;
    const why = empty ? `${cmd}  ${dwLabel(empty)} has nothing the app can draw: nothing is changed.` : locked.length ? `${cmd}  ${n} object${n === 1 ? '' : 's'} on locked layer ${locked[0]}: unlock it first (LAYULK).` : '';
    if (why) { refused.current = why; cad.say(why); }
    return !!why;
  }
  /** The project with objects of the drawing taken over: their handles erased, their stand-ins (those in `edited` as edited) added as drawn objects. */
  function withTakenOver(base: Project, objs: CadObject[], by: Map<string, SketchItem[]>, edited?: Map<string, SketchItem>, pool: CadBlockDef[] = []) {
    let next = withErased(base, fileOf(), objs.map((o) => o.handle));
    const items: SketchItem[] = [];
    for (const it of objs.flatMap((o) => by.get(o.handle) ?? [])) {
      const { id: _id, ...x } = edited?.get(it.id) ?? it;
      const a = addSketch(next, fileOf(), x); next = a.project; items.push({ ...x, id: a.id } as SketchItem);
    }
    return { next: withStandDefs(next, items, pool), items };
  }
  /** The first edit of objects of the opened drawing: they become drawn objects where they stand (same layer, colour, linetype,
   * lineweight and arcs), the handles erased, in one change; the pick moves to the new objects. Refused, with nothing changed,
   * on a locked layer or when an object has nothing the app can draw. The edit after it joins this step (one ⌘Z).
   * A block of the drawing that the app shows exactly stays one block (an insert, its definition added to the project's blocks);
   * `loose` takes every object over as its pieces (the tools that cut, flip or explode). */
  async function takeOver(cmd: string, objs: CadObject[] = pickedDw, loose = false): Promise<{ next: Project; items: SketchItem[] } | null> {
    if (!view || !objs.length) return null;
    try {
      const r = await standInsOf(objs), by = loose ? r.byLoose : r.by;
      if (takeOverRefusal(cmd, objs, by)) return null;
      const t = withTakenOver(projRef.current, objs, by, undefined, loose ? [] : r.defs);
      change(t.next, `${cmd}  ${objs.length} object${objs.length === 1 ? '' : 's'} of ${view.file} taken over as drawn objects${r.note ? ` · ${r.note}` : ''}`, true);
      takenRef.current = { file: view.file, handle: objs[0].handle.toUpperCase(), cmd, seen: false };
      pick(pickedItems, [...pickedSk, ...t.items]);
      return t;
    } catch (e) { cad.say(`${cmd}  ${e instanceof Error ? e.message : String(e)}`); return null; }
  }
  /** An edit given up after a take-over: the take-over is undone. */
  function cancelTakeOver() {
    const t = takenRef.current;
    takenRef.current = null;
    if (t?.seen && onUndo) { onUndo(); setTimeout(() => cad.say(`${t.cmd}  Cancelled: the drawing's objects are as they were.`)); }
  }
  /** A tool started with objects of the drawing picked: they are taken over, then the tool starts afresh on the drawn objects. */
  function takeOverForTool() {
    const cmd = (toolName(tool) ?? tool.toUpperCase()).toUpperCase();
    // A block of the drawing exploded takes its own path (EXPLODE on the menu); the other objects: the take-over is the explode.
    if (tool === 'explode' && pickedDw.length === 1 && pickedDw[0].kind === 'Block') { ctxObj.current = { dw: pickedDw[0] }; void dwAct('explode'); cad.setTool('none'); return; }
    refused.current = '';
    cad.say(`TAKE OVER  ${pickedDw.length} object${pickedDw.length === 1 ? '' : 's'} of ${fileOf()} become drawn objects…`);
    void takeOver(cmd, pickedDw, !WHOLE_TOOLS.includes(tool)).then((r) => {
      if (!r) { sayAfterTool.current = refused.current; cad.setTool('none'); setToolTick((n) => n + 1); }
      else if (tool === 'explode') { takenRef.current = null; cad.setTool('none'); } else setToolTick((n) => n + 1);
    });
  }
  /** ONE change for an edit of stand-ins (a grip drag, Properties): the objects of the drawing are taken over with `edited` in place of their stand-ins. */
  function changeStandIns(edited: SketchItem[], message: string, alsoDrawn: SketchItem[] = []): boolean {
    if (!view) return false;
    const handles = new Set(edited.map((x) => standInHandle(x.id)).filter((h): h is string => !!h)), objs = pickedDw.filter((o) => handles.has(o.handle));
    const by = new Map(objs.map((o): [string, SketchItem[]] => [o.handle, dwItems.filter((x) => standInHandle(x.id) === o.handle)]));
    if (!objs.length || takeOverRefusal(message.split(' ')[0], objs, by)) return false;
    const t = withTakenOver(alsoDrawn.reduce((q, it) => updateSketch(q, fileOf(), it), project), objs, by, new Map(edited.map((x) => [x.id, x])), dwDefs);
    change(t.next, message);
    pick(pickedItems, [...pickedSk, ...t.items]);
    return true;
  }
  function removeSelected() {
    // Objects of the opened drawing (with any devices and drawn objects picked too): erased by handle, in one change.
    if (pickedDw.length && view) {
      const dwHandles = pickedDw.map((o) => o.handle);
      lastErasedRef.current.record(captureErased(project, { file: view.file, sketch: pickedSk, dwHandles, devices: pickedItems }));
      let next = withErased(project, view.file, dwHandles);
      if (pickedItems.length) next = deleteDevices(next, pickedItems);
      for (const it of pickedSk) next = removeSketch(next, view.file, it.id);
      const n = pickedDw.length + pickedItems.length + pickedSk.length;
      change(next, `${n === 1 ? dwLabel(pickedDw[0]) : `${n} objects`} erased (the drawing file is unchanged; RESTOREDWG brings erased drawing objects back)${pickedItems.length ? ' — point counts updated' : ''} · ⌘Z to undo`);
      setPicked([]); cad.setSelected(null); setResult(null); return;
    }
    if (selSketch && view) {
      lastErasedRef.current.record(captureErased(project, { file: view.file, sketch: [selSketch] }));
      change(removeSketch(project, view.file, selSketch.id), `${selSketch.tray ? 'Cable tray' : selSketch.cable ? 'Cable route' : selSketch.kind === 'pline' ? 'Polyline' : selSketch.kind[0].toUpperCase() + selSketch.kind.slice(1)} erased · ⌘Z to undo`);
      cad.setSelected(null); setResult(null); return;
    }
    if (many) {
      lastErasedRef.current.record(captureErased(project, { file: view?.file, sketch: view ? pickedSk : [], devices: pickedItems }));
      let next = pickedItems.length ? deleteDevices(project, pickedItems) : project;
      if (view) for (const it of pickedSk) next = removeSketch(next, view.file, it.id);
      change(next, `${pickedItems.length + pickedSk.length} objects erased${pickedItems.length ? ' — point counts updated' : ''} · ⌘Z to undo`);
      setPicked([]); cad.setSelected(null); setResult(null); return;
    }
    if (!selectedItem) { cad.say('ERASE  Select an object first (click it).'); return; }
    lastErasedRef.current.record(captureErased(project, { file: view?.file, devices: [selectedItem] }));
    change(selectedItem.what === 'elv' ? removeElv(project, selectedItem.id) : removeItem(project, selectedItem), `${selectedItem.label} deleted${selectedItem.what === 'lv' ? ` — taken off ${selectedItem.detail.split(' · ')[0]}` : ''} · ⌘Z to undo`);
    cad.setSelected(null); setResult(null);
  }
  function runOops() {
    const saved = lastErasedRef.current.take();
    if (!saved) { cad.say(OOPS_EMPTY); return; }
    const r = restoreErased(project, saved);
    if (!r.count) { cad.say(OOPS_EMPTY); return; }
    setPicked([]); cad.setSelected(null); setResult(null);
    change(r.project, `OOPS  ${r.count === 1 ? '1 object' : `${r.count} objects`} brought back${r.lvCount ? ' — point counts updated' : ''} · ⌘Z to undo`);
  }
  /** Block definitions for saving `items`: the app's blocks plus any opened-drawing blocks (with a model-space insert)
   * that `items` inserts without a definition in `defs`, so their attribute definitions are available to `shapesOut`. */
  async function saveDefsFor(items: readonly SketchItem[]): Promise<CadBlockDef[]> {
    if (!view) return defs;
    const handles = missingBlockHandles(items, defs, () => view.blocks());
    return handles.length ? defsWithDrawingBlocks(defs, await blockInsertsOf(view, handles).catch(() => ({} as Record<string, BlockInfo>)), view.info.units) : defs;
  }
  /** Save / Save As: the drawing as received with what was drawn, the devices placed and the wiring (as chosen), as a
   * copy — the architect's drawing is never written. `again` writes over the copy saved before (the desktop app: only a
   * file chosen in its save dialog this session); `keep` records it as where Save goes next. */
  async function writeCopy(c: SavedCopy, again: boolean, keep = true): Promise<boolean> {
    if (!view) return false;
    try {
      const shownDevices = c.devices ? placed : [], { devs: out, symbols } = devicesOut(shownDevices);
      const wired = c.wiring ? wiring : [];
      const wires = wired.flatMap((w) => [...w.arcs, ...(w.home ? [w.home] : [])].map((a) => ({ layer: WIRING_LAYER, kind: 'pline' as const, pts: arcPoints(toUnits(a)) })));
      const tags = wired.map((w) => ({ layer: TAG_LAYER, kind: 'text' as const, pts: [[w.tagAt[0] / units.factor, w.tagAt[1] / units.factor] as Pt], text: w.tag, h: textH * 0.6, rot: 0 }));
      const refLines = c.bind ? xr.bound() : [];
      const drawn = c.drawn ? sketch : [];
      const saveDefs = await saveDefsFor(drawn);
      const shapes = [...shapesOut(drawn, units.factor, saveDefs, ltScale, project.cadLinetypes), ...blockDefsOut(defs, units.factor, ltScale, project.cadLinetypes), ...groupsOut(c.drawn ? groups : []), pointStyleOut(pointStyleOf(project)), insBaseOut(drawingBase), ...symbols, ...wires, ...tags, ...refLines];
      const bytes = await drawingWithDevices(view, out, [...shapes, ...layersOut(project, view.file, { shapes, devices: out, drawingLayers: view.info.layers.map((l) => l.name), metresPerUnit: units.factor, ltScale })], c.as, erasedKey ? erasedKey.split(',') : [], c.version);
      const over = again && c.path ? window.lvds?.files?.overwriteBinary : undefined;
      let r: { message: string; path?: string; name: string } | null;
      if (over && c.path) { await over({ file: c.path, bytes, bak: draft.keepBak }); r = { message: `Saved ${c.name}`, path: c.path, name: c.name }; }
      else r = await saveBinaryAt(c.name, bytes, c.as === 'dwg' ? 'DWG drawing' : 'DXF drawing', c.as, c.as === 'dwg' ? 'application/acad' : 'application/dxf', { output: 'cadDrawing', project });
      if (!r) return false;
      if (keep) { cad.saved.current.set(view.file.toLowerCase(), { ...c, name: r.name, path: r.path }); cad.markDirty(view.file, false); }
      cad.say(`SAVE  ${r.message} (${shownDevices.length} device${shownDevices.length === 1 ? '' : 's'} on E-LV-POINTS / E-ELV-DEVICES / E-BOARDS, ${drawn.length} drawn object${drawn.length === 1 ? '' : 's'} on ${DRAW_LAYER} / ${ANNO_LAYER}${refLines.length ? `, ${boundText(refLines)} bound on NAME$0$LAYER layers` : ''}${wired.length ? `, ${wired.length} circuit${wired.length === 1 ? '' : 's'} wired on ${WIRING_LAYER} / ${TAG_LAYER}` : ''})`);
      onStatus(r.message);
      return true;
    } catch (e) { const msg = e instanceof Error ? e.message : String(e); cad.say(msg); onStatus(msg); return false; }
  }
  const [saveAs, setSaveAs] = useState<SavedCopy | null>(null);
  /** What Save As starts with for this drawing: the copy saved last, else a new name in the format set (DS). */
  const copyOf = (as?: 'dwg' | 'dxf', bind = false): SavedCopy | null => {
    if (!view) return null;
    const last = cad.saved.current.get(view.file.toLowerCase());
    const own = /^DXF/i.test(view.info.format) ? 'dxf' : 'dwg';
    const fmt = as ?? last?.as ?? (draft.saveFormat === 'own' ? own : draft.saveFormat);
    const base = last ? last.name.replace(/\.(dwg|dxf)$/i, '') : `${view.file.replace(/\.(dwg|dxf)$/i, '')} - with devices${bind ? ' and references' : ''}`;
    return { ...(last ?? { drawn: true, devices: true, wiring: true }), bind: bind || !!last?.bind, path: last?.path, name: `${base}.${fmt}`, as: fmt, version: as && as !== last?.as ? '' : last?.version ?? '' };
  };
  const startSaveAs = (as?: 'dwg' | 'dxf', bind = false) => { const c = copyOf(as, bind); if (c) { setSaveAs(c); cad.say('SAVEAS  The file name, format and what goes in:'); } else cad.say('SAVEAS  Open a drawing first.'); };
  /** Save: to the copy saved last; the first time, Save As. */
  const saveNow = async () => {
    if (!view) { cad.say('SAVE  Open a drawing first.'); return false; }
    const c = cad.saved.current.get(view.file.toLowerCase());
    if (!c) { startSaveAs(); return false; }
    return writeCopy(c, true);
  };
  // File → Export: what is on screen (PDF in black and white, or PNG), the objects picked, or the lists of the plan.
  const page = useRef<HTMLElement>(null);
  /** The drawing as on screen, as a PNG data URL; `print`: black lines on white, for the PDF. */
  const viewImage = (print: boolean): string | null => {
    const c = page.current?.querySelector<HTMLCanvasElement>('canvas.cad-layer');
    if (!c || !c.width) return null;
    try {
      if (!print) return c.toDataURL('image/png');
      const o = document.createElement('canvas');
      o.width = c.width; o.height = c.height;
      const ctx = o.getContext('2d');
      if (!ctx) return null;
      const bg = c.getContext('2d')?.getImageData(0, 0, 1, 1).data;
      const dark = !bg || bg[0] + bg[1] + bg[2] < 384;
      ctx.filter = `grayscale(1)${dark ? ' invert(1)' : ''} contrast(1.4)`;
      ctx.drawImage(c, 0, 0);
      return o.toDataURL('image/png');
    } catch { return null; }
  };
  async function exportAs(kind: CadExport) {
    if (!view) { cad.say('EXPORT  Open a drawing first.'); return; }
    const base = view.file.replace(/\.(dwg|dxf)$/i, '');
    const say = (m: string | null) => { if (m) { cad.say(`EXPORT  ${m}`); onStatus(m); } };
    try {
      if (kind === 'pdfLayout') { if (sheetL) { onPlot(sheetL.id); cad.say(`EXPORT  ${sheetL.number} with its page setup`); } else if (paperL) setLayoutDlg('plot'); else cad.say('EXPORT  Open a layout tab first (PDF of this layout).'); return; }
      if (kind === 'pdfView' || kind === 'png') {
        const img = viewImage(kind === 'pdfView');
        if (!img) { cad.say('EXPORT  The view could not be read.'); return; }
        if (kind === 'png') { const bin = atob(img.split(',')[1]); say(await saveBinary(`${base}.png`, Uint8Array.from(bin, (ch) => ch.charCodeAt(0)), 'PNG image', 'png', 'image/png', { output: 'cadDrawing', project })); return; }
        const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
        const title = `${view.file}${floor ? ` · ${floorLabel(project.building, floor)}` : ''} · ${new Date().toISOString().slice(0, 10)}`;
        say(await savePdf(`${base}.pdf`, `<!doctype html><html><head><meta charset="utf-8"><title>${esc(view.file)}</title><style>body{margin:0;font:10pt sans-serif;color:black}img{display:block;max-width:100%;max-height:180mm;margin:0 auto;border:0.3mm solid black}p{margin:2mm 0}</style></head><body><p>${esc(title)}</p><img src="${img}" alt=""></body></html>`, { pageSize: 'A3', landscape: true }, { output: 'cadDrawing', project }));
        return;
      }
      if (kind === 'wblock') {
        const items = pickedSk.length ? pickedSk : selSketch ? [selSketch] : [];
        if (!items.length && !pickedItems.length) { cad.say('WBLOCK  Pick the drawn objects or devices first, then WBLOCK.'); return; }
        const { devs, symbols } = devicesOut(pickedItems);
        const itemIds = new Set(items.map((it) => it.id));
        const wGroups = groups.filter((g) => g.members.every((id) => itemIds.has(id)));
        const saveDefs = await saveDefsFor(items);
        const shapes = [...shapesOut(items, units.factor, saveDefs, ltScale, project.cadLinetypes), ...blockDefsOut(saveDefs, units.factor, ltScale, project.cadLinetypes), ...groupsOut(wGroups), pointStyleOut(pointStyleOf(project)), insBaseOut(drawingBase), ...symbols];
        const bytes = await drawingWithDevices({ bytes: new TextEncoder().encode(toDxf([])) }, devs, [...shapes, ...layersOut(project, view.file, { shapes, devices: devs, metresPerUnit: units.factor, ltScale })], 'dxf');
        say(await saveBinary(`${base} - objects.dxf`, bytes, 'DXF drawing', 'dxf', 'application/dxf', { output: 'cadDrawing', project }));
        return;
      }
      const { default: ExcelJS } = await import('exceljs');
      const { workbookBytes } = await import('../../docs/formWorkbook');
      const wb = new ExcelJS.Workbook();
      // Block attributes (ATTEXT): block, tag, value, layer, place, and the feeder a CIRCUIT value names.
      if (kind === 'attributes' || kind === 'attributesCsv') {
        const rows = attributeRows(sketch, defs, units.factor, project.feeders);
        if (!rows.length) { cad.say('EXPORT  No blocks with attributes on this plan.'); return; }
        if (kind === 'attributesCsv') { say(await saveBinary(`${base} - attributes.csv`, new TextEncoder().encode(attributesCsv(rows)), 'CSV file', 'csv', 'text/csv', { output: 'cadDrawing', project })); return; }
        const ws = wb.addWorksheet('Attributes');
        ws.addRow([`${view.file}${floor ? ` · ${floorLabel(project.building, floor)}` : ''}`]);
        ws.addRow([...ATTRIBUTE_HEAD, 'Feeder']).font = { bold: true };
        for (const r of rows) ws.addRow([r.block, r.tag, r.value, r.layer, Math.round(r.x * 1000) / 1000, Math.round(r.y * 1000) / 1000, r.feeder ?? '']);
        ws.columns.forEach((col) => { col.width = 18; });
        say(await saveBinary(`${base} - attributes.xlsx`, await workbookBytes(wb), 'Excel workbook', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { output: 'cadDrawing', project }));
        return;
      }
      const ws = wb.addWorksheet(kind === 'devices' ? 'Devices' : 'Cable routes');
      ws.addRow([`${view.file}${floor ? ` · ${floorLabel(project.building, floor)}` : ''}`]);
      ws.addRow(kind === 'devices' ? DEVICE_HEAD : CABLE_HEAD).font = { bold: true };
      const rows = kind === 'devices' ? deviceRows(placed) : cableRows(sketch, (id) => cableLabels[id] ?? id, units.factor);
      for (const r of rows) ws.addRow(r);
      ws.columns.forEach((col) => { col.width = 18; });
      if (!rows.length) { cad.say(`EXPORT  No ${kind === 'devices' ? 'devices placed' : 'cable routes drawn'} on this plan.`); return; }
      say(await saveBinary(`${base} - ${kind === 'devices' ? 'devices' : 'cable routes'}.xlsx`, await workbookBytes(wb), 'Excel workbook', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { output: 'cadDrawing', project }));
    } catch (e) { const msg = e instanceof Error ? e.message : String(e); cad.say(msg); onStatus(msg); }
  }
  // Options (OP) open at a page (DS: Drafting, UN: This drawing); Publish (the sheets of this drawing's layouts ticked).
  const [optAt, setOptAt] = useState<OptAt | null>(null);
  const [publishing, setPublishing] = useState(false)
;
  const openPurge = () => {
    if (!view) { cad.say('PURGE  Open a drawing first.'); return; }
    if (blockEditorOf(view.file)) { cad.say('PURGE  Close the block editor (BCLOSE) before purging.'); return; }
    setDlg('purge');
  };
  const purgeOpts = () => ({
    archLayers: view ? view.info.layers.map((l) => l.name) : [],
    protectedBlocks: view ? cad.tabs.map((t) => blockEditorOf(t.view.file)).filter((b): b is { name: string; host: string } => !!b && b.host.toLowerCase() === view.file.toLowerCase()).map((b) => b.name) : []
  });
  cad.actions.current = { newDrawing: newFile, save: () => void saveNow(), saveDwg: () => startSaveAs('dwg'), saveAs: () => startSaveAs(), exportAs: (k) => void exportAs(k), publish: () => setPublishing(true), purge: openPurge, settings: (t) => setOptAt(t ?? 'snap'), close: () => { if (view) closeDrawings([view]); }, closeOthers: () => { if (view) closeDrawings(cad.drawings.filter((v) => v !== view)); }, remove: removeSelected, addFound: () => addFound(), schedules: () => schedules(), copyLevels: () => copyLevels(), wireAll: () => wireAll(), layerManager: () => { if (view) setShowLM((v) => !v); else cad.say('LAYER  Open a drawing first.'); }, layerStates: () => openLayerStates(), refs: () => { if (view) setShowXR(true); else cad.say('XREF  Open a drawing first.'); }, layoutCmd: (c) => { if (!layoutCmd(c)) cad.say(`${c}  Open a layout tab first.`); }, command: (t) => run(t), setProps, showOnPlan, plansFromFolder: () => void chooseFolder(), reopen: () => { if (last) void load(() => reopenDrawing(last), 'That drawing is no longer where it was. Open it again.'); } };
  // While the page is not shown the ribbon's actions do nothing (they would work on a project as it was).
  useEffect(() => () => { cad.actions.current = NO_ACTIONS; }, []); // eslint-disable-line react-hooks/exhaustive-deps -- on leaving the page
  // Show on plan: once the target's drawing is the one shown, pick the target and zoom to it.
  useEffect(() => {
    if (!showTarget) return;
    if (view && view.file.toLowerCase() === showTarget.file.toLowerCase()) {
      setShowTarget(null);
      const items = placed.filter((d) => showTarget.keys.includes(d.key));
      setResult(items.length === 1 ? { kind: 'device', it: items[0] } : null);
      cad.setSelected(items.length === 1 ? items[0].key : showTarget.itemIds.length === 1 ? `sk:${showTarget.itemIds[0]}` : null);
      setPicked(items.length > 1 ? items.map((d) => d.key) : showTarget.itemIds.length > 1 ? showTarget.itemIds.map((id) => `sk:${id}`) : []);
      const w = showTarget.box, k = units.factor;
      if (w) zoomTo({ kind: 'window', a: [w.x0 / k, w.y0 / k], b: [w.x1 / k, w.y1 / k] });
      onStatus(showTarget.note ? `${showTarget.note}: ${showTarget.label}` : showTarget.label);
    } else if (!busy) setShowTarget(null); // the drawing could not be shown
  }, [showTarget, view, busy]); // eslint-disable-line react-hooks/exhaustive-deps -- once the target's drawing is shown
  // A ribbon command given while another page was shown runs now that the page is here.
  useEffect(() => { const fn = cad.pending.current; if (fn) { cad.pending.current = null; fn(cad.actions.current); } });

  /** Light room: places the kept room's lights on the circuit chosen. */
  function placeLux() {
    if (!floor || !luxOf || !lit) return;
    try {
      if (luxPlan) {
        const got = luxPlan.rows.filter((r) => r.feederId);
        if (!got.length) { cad.say(`LUX  No room could be lit: ${luxPlan.rows[0]?.why ?? 'no room'}`); return; }
        let next = project;
        for (const row of got) next = placeRoomLights(next, floor.ref, row.room.id, row.feederId!, row.points, luxSet.replace, lit.luminaire).project;
        const out = luxPlan.rows.length - got.length;
        change(next, `${luxPlan.lights} light${luxPlan.lights === 1 ? '' : 's'} placed in ${got.length} room${got.length === 1 ? '' : 's'} on ${luxPlan.circuits.length} circuit${luxPlan.circuits.length === 1 ? '' : 's'}${out ? ` — ${out} room${out === 1 ? '' : 's'} left out` : ''} · ⌘Z to undo`);
        setLuxRoom(null);
        return;
      }
      const r = placeRoomLights(project, floor.ref, luxOf.id, cad.feederId, lit.result.points, luxSet.replace, lit.luminaire);
      const f = project.feeders.find((x) => x.id === cad.feederId)!;
      change(r.project, `${r.ids.length} light${r.ids.length === 1 ? '' : 's'} placed in ${luxOf.name} on ${circuitLabel(project, f).split(' · ')[0]} — ${Math.round(lit.result.achievedLux)} lx${r.removed ? ` (${r.removed} taken off first)` : ''} · ⌘Z to undo`);
      setLuxRoom(null);
    } catch (e) { cad.say(`LUX  ${e instanceof Error ? e.message : String(e)}`); }
  }
  /** Socket room: places the kept room's sockets on the circuits shared out, in one change. */
  function placeSock() {
    if (!floor || !sockOf || !sockLayout || !sockShare) return;
    try {
      const r = placeRoomSockets(project, floor.ref, sockOf.id, sockType.type, sockType.variant, sockLayout.sockets, sockShare, sockSet.replace);
      const n = r.ids.length, c = sockShare.rows.length, left = sockShare.left.length;
      change(r.project, `${n} socket${n === 1 ? '' : 's'} placed in ${sockOf.name} on ${c} circuit${c === 1 ? '' : 's'}${r.removed ? ` (${r.removed} taken off first)` : ''}${left ? ` — ${left} without a circuit with room` : ''} · ⌘Z to undo`);
      setSockRoom(null); setSockSkip([]); setSockOff([]);
    } catch (e) { cad.say(`SOCK  ${e instanceof Error ? e.message : String(e)}`); }
  }
  /** Room devices: approves the bounded LV and/or ELV preview in one undoable project change. */
  function approveRoomTemplate() {
    if (!floor || !roomTemplateOf) return;
    if (rdtPlan && rdtSets) {
      const got = rdtPlan.rows.filter((r) => !r.why);
      if (!got.length) { cad.say(`RDT  No room could be done: ${rdtPlan.rows[0]?.why ?? 'no room'}`); return; }
      try {
        let next = project, removed = 0;
        for (const row of got) {
          const x = rdtSets.find((y) => y.room.id === row.room.id)!;
          if (x.lv) { const r = approveLvRoomTemplate(next, floor.ref, x.lv, row.feederId ?? roomTemplateLighting, roomTemplatePower, roomTemplateReplace); next = r.project; removed += r.removed; }
          if (x.elv) { const r = approveElvRoomTemplate(next, row.room, x.elv, roomTemplateReplace); next = r.project; removed += r.removed; }
        }
        const out = rdtPlan.rows.length - got.length;
        change(next, `RDT  ${rdtPlan.devices} device${rdtPlan.devices === 1 ? '' : 's'} approved in ${got.length} room${got.length === 1 ? '' : 's'}${out ? ` — ${out} room${out === 1 ? '' : 's'} left out` : ''}${removed ? ` · ${removed} replaced` : ''} · ⌘Z to undo`);
        setRoomTemplateRoom(null);
      } catch (e) { cad.say(`RDT  ${e instanceof Error ? e.message : String(e)}`); }
      return;
    }
    try {
      let next = project, placed = 0, removed = 0, lvPlaced = 0, elvPlaced = 0;
      if (roomTemplateScope !== 'elv') {
        if (!lvRoomTemplate) throw new Error('Select a room to preview first.');
        const r = approveLvRoomTemplate(next, floor.ref, lvRoomTemplate, roomTemplateLighting, roomTemplatePower, roomTemplateReplace);
        next = r.project; placed += r.placed; lvPlaced = r.placed; removed += r.removed;
      }
      if (roomTemplateScope !== 'lv') {
        if (!elvRoomTemplate) throw new Error('Select a room to preview first.');
        const r = approveElvRoomTemplate(next, roomTemplateOf, elvRoomTemplate, roomTemplateReplace);
        next = r.project; placed += r.placed; elvPlaced = r.placed; removed += r.removed;
      }
      change(next, `RDT  ${placed} device${placed === 1 ? '' : 's'} approved in ${roomTemplateOf.name}${lvPlaced && elvPlaced ? ` (${lvPlaced} LV, ${elvPlaced} ELV)` : ''}${removed ? ` · ${removed} replaced` : ''} · ⌘Z to undo`);
      setRoomTemplateRoom(null);
    } catch (e) { cad.say(`RDT  ${e instanceof Error ? e.message : String(e)}`); }
  }
  /** Applies a single-tier recommendation to the drawn run; multi-tier recommendations stay in the tray schedule. */
  function applyContainmentSize(segment: ContainmentSegmentCheck) {
    if (!view || !segment.recommendedWidthMm || segment.recommendedTiers !== 1) return;
    const item = sketch.find((candidate) => candidate.id === segment.id && candidate.tray);
    if (!item?.tray || item.tray.widthMm === segment.recommendedWidthMm) return;
    change(updateSketch(project, view.file, { ...item, tray: { ...item.tray, widthMm: segment.recommendedWidthMm } }), `CONTAINMENTCHECK  ${segment.name} changed to ${segment.recommendedWidthMm} mm · ⌘Z to undo`);
  }
  /** Emergency: the escape route being drawn becomes one of the routes. */
  function finishRoute() {
    if (points.length >= 2) {
      const r = points.map(([x, y]): Pt => [x * units.factor, y * units.factor]);
      setEm((e) => ({ ...e, routes: [...e.routes, r] }));
      cad.say(`EM  Escape route ${em.routes.length + 1}, ${m(pathLength(points) * units.factor)} — draw another, mark points of emphasis or open areas, then Place.`);
    } else cad.say(EM_PROMPT.route);
    setPoints([]);
  }
  /** Emergency: places the fittings and signs on the circuit chosen. */
  function placeEm() {
    if (!floor) return;
    try {
      const r = placeEmergency(project, floor.ref, cad.feederId, emLayout);
      const f = project.feeders.find((x) => x.id === cad.feederId)!;
      change(r.project, `${r.fittings} emergency light${r.fittings === 1 ? '' : 's'} and ${r.signs} sign${r.signs === 1 ? '' : 's'} placed on ${circuitLabel(project, f).split(' · ')[0]} · ⌘Z to undo`);
      setEm({ routes: [], points: [], rooms: [] }); setPoints([]);
    } catch (e) { cad.say(`EM  ${e instanceof Error ? e.message : String(e)}`); }
  }
  /** Wire circuits: every circuit with devices on this level, with a home run to its DB. */
  function wireAll() {
    if (!floor) { cad.say('WIRE  Add the building and its levels in Building information first; devices are kept per level.'); return; }
    const r = wireLevel(project, floor.ref);
    if (!r.added.length) { cad.say(wiring.length ? `WIRE  Every circuit on this level is wired (${wiring.length}).` : 'WIRE  No circuit has devices on this level: place lights or sockets on circuits first.'); return; }
    const missing = levelWiring(r.project, floor.ref).filter((w) => r.added.includes(w.feederId) && w.warning).length;
    change(r.project, `${r.added.length} circuit${r.added.length === 1 ? '' : 's'} wired on ${floorLabel(project.building, floor)}${missing ? ` (${missing} without a home run: place the DB on this level)` : ''} · Update schedules sends the lengths to the cable schedule · ⌘Z to undo`);
  }
  /** Wire one: the circuit of the device clicked, on or off. */
  function wireOne(at: Pt, pixel: number) {
    const d = deviceAt(at, pixel);
    const pt = d?.what === 'lv' ? (project.lvPoints ?? []).find((x) => x.id === d.id) : undefined;
    const f = pt && project.feeders.find((x) => x.id === pt.feederId);
    if (!f || !floor) { cad.say('WIRE  Click a light, socket or other device on a circuit:'); return; }
    const r = toggleWiring(project, f.id);
    const w = r.wired ? levelWiring(r.project, floor.ref).find((x) => x.feederId === f.id) : undefined;
    change(r.project, r.wired ? `${w?.tag ?? circuitLabel(project, f)} wired${w?.warning ? ` — ${w.warning}` : ''} · ⌘Z to undo` : `Wiring of ${circuitLabel(project, f).split(' · ')[0]} taken off · ⌘Z to undo`);
  }

  /** Copy to levels (CL): opens the window that copies this level's devices to other levels. */
  function copyLevels() {
    if (!floor) { cad.say('CL  This drawing is not the plan of a level yet: set its level in Drafting settings (DS).'); return; }
    setCopying(true);
  }

  /** Picks devices and drawn objects: one (it is the selected object, its details on the right), several, or none. */
  function pick(items: PlacedItem[], sks: SketchItem[] = [], dws: CadObject[] = []) {
    const expSk = expandPickable(sks, pickable, groups, groupSelect);
    if (dws.length === 1 && !items.length && !expSk.length) { setPicked([]); cad.setSelected(null); setResult({ kind: 'object', o: dws[0] }); return; }
    if (dws.length) {
      for (const o of dws) dwObjects.current.set(`dw:${o.handle}`, { file: view?.file ?? '', o });
      setPicked([...items.map((d) => d.key), ...expSk.map((it) => `sk:${it.id}`), ...dws.map((o) => `dw:${o.handle}`)]); cad.setSelected(null); setResult(null);
      return;
    }
    if (items.length + expSk.length === 1) {
      setPicked([]);
      if (items.length) { cad.setSelected(items[0].key); setResult({ kind: 'device', it: items[0] }); } else { cad.setSelected(`sk:${expSk[0].id}`); setResult({ kind: 'sketch', it: expSk[0] }); }
      return;
    }
    setPicked([...items.map((d) => d.key), ...expSk.map((it) => `sk:${it.id}`)]); cad.setSelected(null); setResult(null);
  }
  const picks = (n: number) => `${n} object${n === 1 ? '' : 's'} selected`;
  /** A window (drawing units): the devices and drawn objects in it, added to those picked with Shift. Stretch keeps it
   * as the points to move. */
  async function pickWindow(a: Pt, b: Pt, crossing: boolean, add: boolean) {
    if (tool === 'zoomwin') { zoomTo({ kind: 'window', a, b }); cad.setTool('none'); return; }
    if (tool === 'stretch') { setStretchBox([a, b]); setPoints([]); cad.say('STRETCH  Specify base point:'); return; }
    const found = inWindow(placed.filter((d) => shown(d.key)), [a[0] * units.factor, a[1] * units.factor], [b[0] * units.factor, b[1] * units.factor], crossing, rUnits * units.factor);
    const foundSk = sketchInWindow(pickable, a, b, crossing, defs);
    if (tool === 'ungroup') {
      if (!foundSk.length) { cad.say('UNGROUP  Nothing in the window. Select a group:'); return; }
      commitUngroup(foundSk); return;
    }
    const items = add || tool !== 'none' ? [...pickedItems, ...found.filter((d) => !pickedKeys.has(d.key))] : found;
    const sks = add || tool !== 'none' ? [...pickedSk, ...foundSk.filter((it) => !pickedKeys.has(`sk:${it.id}`))] : foundSk;
    const expSk = tool === 'dtag' ? [] : expandPickable(sks, pickable, groups, groupSelect);
    if (tool === 'group') {
      if (!expSk.length) { cad.say(found.length ? 'GROUP  Only drawn objects can be grouped. Select objects:' : 'GROUP  Nothing in the window. Select objects:'); return; }
      pick([], expSk, []);
      cad.say(`GROUP  ${picks(expSk.length)}${found.length ? ' (devices ignored)' : ''} — Enter when done`); return;
    }
    // The drawing's own objects too (the engine's window pick), with no tool running or while a tool asks for objects.
    const asking = tool === 'none' || (PICK_FIRST.includes(tool) && edPhase === 'pick') || (tool === 'qdim' && dq?.step === 'pick');
    const inDw = asking && view ? await view.pickWindow(a, b, crossing, pickOn) : { objects: [] as CadObject[], truncated: false };
    const dws = add || tool !== 'none' ? [...pickedDw, ...inDw.objects.filter((o) => !pickedKeys.has(`dw:${o.handle}`))] : inDw.objects;
    const devs = tool === 'none' || tool === 'dtag';
    pick(devs ? items : [], expSk, dws);
    const n = (devs ? items.length : 0) + expSk.length + dws.length;
    cad.say(n ? `SEL  ${picks(n)}${inDw.truncated ? ' (the first 20 000)' : ''}${tool !== 'none' ? ' — Enter when done' : ''}` : 'SEL  Nothing in the window.');
  }
  /** Applies objects found by a typed selection mode (F, WP, CP, P, L) to the active "Select objects" prompt. */
  function applySelectionMode(foundDevs: PlacedItem[], foundSk: SketchItem[], foundDw: CadObject[], truncated: boolean, emptyMsg: string) {
    const cmd = (PROMPT[tool]?.split(' ')[0] || tool.toUpperCase());
    if (tool === 'ungroup') {
      if (!foundSk.length) { cad.say(`UNGROUP  ${emptyMsg} Select a group:`); return; }
      commitUngroup(foundSk); return;
    }
    if (tool === 'dimbreak' && dq?.step === 'by') {
      const by = dq.by ?? { sk: [], dw: [] };
      const addSk = foundSk.map((x) => x.id).filter((id) => !pickedKeys.has(`sk:${id}`) && !by.sk.includes(id));
      const addDw = foundDw.filter((o) => !by.dw.some((x) => x.handle === o.handle));
      if (!addSk.length && !addDw.length) { cad.say(`DIMBREAK  ${emptyMsg} ${BRK_BY.slice(10)}`); return; }
      const next = { sk: [...by.sk, ...addSk], dw: [...by.dw, ...addDw] };
      setDq({ ...dq, by: next }); cad.say(`DIMBREAK  ${next.sk.length + next.dw.length} object${next.sk.length + next.dw.length === 1 ? '' : 's'} to break at — Enter when done`); return;
    }
    if (tool === 'swlink' && ck?.step === 'lights') {
      const lights = foundDevs.filter((d) => d.what === 'lv' && project.lvPoints?.find((p) => p.id === d.id)?.type === 'ltg');
      const keys = [...new Set([...(ck.lights ?? []), ...lights.map((d) => d.key)])];
      if (!lights.length) { cad.say(`SWLINK  ${emptyMsg} Select the lights it controls, then Enter:`); return; }
      setCk({ ...ck, lights: keys }); pick(placed.filter((x) => keys.includes(x.key) || x.key === ck.sw));
      cad.say(`SWLINK  ${keys.length} light${keys.length === 1 ? '' : 's'} — Enter when done`); return;
    }
    const wantDevs = tool === 'dtag' || tool === 'move' || tool === 'copy' || tool === 'rotate';
    const wantDw = (PICK_FIRST.includes(tool) && edPhase === 'pick') || (tool === 'qdim' && dq?.step === 'pick') || tool === 'selsim' || tool === 'move' || tool === 'copy' || tool === 'rotate';
    const items = wantDevs ? [...pickedItems, ...foundDevs.filter((d) => !pickedKeys.has(d.key))] : [];
    const sks = tool === 'dtag' ? [] : [...pickedSk, ...foundSk.filter((it) => !pickedKeys.has(`sk:${it.id}`))];
    const expSk = tool === 'dtag' ? [] : expandPickable(sks, pickable, groups, groupSelect);
    const dws = wantDw ? [...pickedDw, ...foundDw.filter((o) => !pickedKeys.has(`dw:${o.handle}`))] : [];
    if (tool === 'group') {
      if (!foundSk.length) { cad.say(foundDevs.length || foundDw.length ? 'GROUP  Only drawn objects can be grouped. Select objects:' : `GROUP  ${emptyMsg} Select objects:`); return; }
      pick([], expSk, []); cad.say(`GROUP  ${picks(expSk.length)}${foundDevs.length ? ' (devices ignored)' : ''} — Enter when done`); return;
    }
    const foundN = (wantDevs ? foundDevs.length : 0) + (tool === 'dtag' ? 0 : foundSk.length) + (wantDw ? foundDw.length : 0);
    if (!foundN) { cad.say(`${cmd}  ${emptyMsg}`); return; }
    pick(items, expSk, dws);
    const n = items.length + expSk.length + dws.length;
    if (tool === 'move' || tool === 'copy' || tool === 'rotate') {
      if (dws.length && tool !== 'copy') { setToolTick((k) => k + 1); return; }
      cad.say(tool === 'rotate' && items.length === 1 && !expSk.length && !dws.length ? 'ROTATE  Click where it faces:' : `${cmd}  ${picks(n)} — specify base point:`); return;
    }
    cad.say(`${cmd}  ${picks(n)}${truncated ? ' (the first 20 000)' : ''} — Enter when done`);
  }
  /** Evaluates a completed Fence (F), Window Polygon (WP) or Crossing Polygon (CP) selection. */
  async function finishSelectionMode(mode: ActiveSelectionMode) {
    const foundSk = sketchBySelection(pickable, mode.pts, mode.kind, defs);
    const wantDevs = tool === 'dtag' || tool === 'swlink' || tool === 'move' || tool === 'copy' || tool === 'rotate';
    const foundDevs = wantDevs ? devicesBySelection(shownPlaced, mode.pts, mode.kind, units.factor, rUnits) : [];
    const wantDw = (PICK_FIRST.includes(tool) && edPhase === 'pick') || (tool === 'qdim' && dq?.step === 'pick') || (tool === 'dimbreak' && dq?.step === 'by') || tool === 'selsim' || tool === 'move' || tool === 'copy' || tool === 'rotate';
    let foundDw: CadObject[] = [], truncated = false;
    if (wantDw && view) {
      const b = selectionBounds(mode.pts);
      if (b) {
        const cand = await view.pickWindow([b[0], b[1]], [b[2], b[3]], mode.kind !== 'wp', pickOn);
        truncated = cand.truncated;
        foundDw = drawingObjectsBySelection(cand.objects, view.segs, view.info.origin, view.info.texts, mode.pts, mode.kind);
      }
    }
    applySelectionMode(foundDevs, foundSk, foundDw, truncated, `Nothing selected by ${selectionLabel(mode.kind).toLowerCase()}.`);
  }
  /** Handles typed selection modes (F, WP, CP, P, L) and points/Enter/Undo while Fence, WP or CP is active. */
  function selModeTyped(raw: string, c: string): boolean {
    if (selMode) {
      const step = stepSelectionMode(selMode, raw, c, cursor.at);
      if (step.kind === 'finish') { setSelMode(null); void finishSelectionMode(step.mode); return true; }
      if (step.kind === 'tooFew') { setSelMode(null); cad.say(step.message); return true; }
      if (step.kind === 'update') { setSelMode(step.mode); cad.say(step.message); return true; }
      cad.say(step.message); return true;
    }
    if (!atSelectPrompt || !view) return false;
    const mode = parseSelectionMode(c);
    if (!mode) return false;
    if (mode === 'fence' || mode === 'wp' || mode === 'cp') {
      const next: ActiveSelectionMode = { kind: mode, pts: [] };
      setSelMode(next); cad.say(selectionPrompt(next)); return true;
    }
    if (mode === 'last') {
      const last = lastPickableSketch(pickable);
      applySelectionMode([], last ? [last] : [], [], false, 'No pickable drawn object.'); return true;
    }
    const snap = prevSelRef.current.get(view.file);
    if (!snap) { cad.say('No previous selection.'); return true; }
    const erased = new Set([...erasedOf(project, view.file), ...(dwHide?.file === view.file ? dwHide.handles : [])]);
    const prev = resolvePreviousSelection(snap, shownPlaced, pickable, dwObjects.current, view.file, erased, pickOn);
    applySelectionMode(prev.devices, prev.sketch, prev.dw, false, 'Previous selection has no pickable objects.'); return true;
  }
  /** TEXTEDIT (ED, a double-click on the object, Edit text on its right-click menu): the box over a drawn text or
   * dimension to type over it (S5 of the Design CAD 2D gap plan). One on a locked layer is refused. */
  function startTextEdit(it: SketchItem) {
    // A block with attributes opens its Edit attributes dialog (S11).
    if (it.kind === 'insert') {
      if (effective(it, styles).lock) { cad.say(`ATTEDIT  Block on layer ${it.layer}, which is locked: unlock it first (LAYULK).`); return; }
      if (!attdefsOf(blockDefOf(defs, it.block)).length) { cad.say(`ATTEDIT  Block "${it.block}" has no attributes to edit.`); return; }
      cad.setSelected(`sk:${it.id}`); setResult({ kind: 'sketch', it }); setAttEdit(it.id); return;
    }
    if (it.kind !== 'text' && it.kind !== 'dim' && it.kind !== 'mtext' && it.kind !== 'mleader') { cad.say(`TEXTEDIT  That is a ${kindOf(it).toLowerCase()}, not a text or dimension. Select a text or dimension:`); return; }
    if (effective(it, styles).lock) { cad.say(`TEXTEDIT  ${kindOf(it)} on layer ${it.layer}, which is locked: unlock it first (LAYULK).`); return; }
    setPicked([]); cad.setSelected(`sk:${it.id}`); setResult({ kind: 'sketch', it });
    // A note opens its own editor (MTEXT, S6).
    if (it.kind === 'mtext') { setEdNote({ id: it.id, draft: it }); cad.say(MTEXT_TYPE(false)); return; }
    // A multileader's words open in the same editor (MLEADER, S12).
    if (it.kind === 'mleader') { setEdNote({ id: it.id, draft: mleaderNote(it, true)! }); cad.say(MTEXT_TYPE(false)); return; }
    setEdText({ id: it.id, value: it.text ?? '' });
    cad.say(it.kind === 'dim' ? 'TEXTEDIT  Type the dimension\'s text (<> stands for the measured value; blank gives it back), Enter:' : 'TEXTEDIT  Type the text, Enter (Esc keeps it as it was):');
  }
  /** The box closed: Enter or a click outside keep what was typed (one undo step), Esc leaves the object as it was. */
  function endTextEdit(commit: boolean) {
    const ed = edText;
    setEdText(null);
    if (!ed) return;
    const it = sketch.find((x) => x.id === ed.id), next = it && commit ? withText(it, ed.value, units.factor) : it;
    if (it && next && next !== it) change(updateSketch(project, fileOf(), next), `TEXTEDIT  ${it.kind === 'dim' ? (next.text === undefined ? 'Dimension measured again' : `Dimension text "${next.text}"`) : `Text "${next.text}"`} · ⌘Z to undo`);
    else { if (!commit) cad.say('*Cancel*'); cancelTakeOver(); } // a text of the drawing taken over and left as it was is given back
    if (tool === 'textedit') cad.say(PROMPT.textedit);
  }
  /** The multileader a click picks, refused on a locked layer. */
  function mlPick(at: Pt, pixel: number, name: string): SketchItem | undefined {
    const sk = hitAt(pickable, at, pickR * pixel);
    if (!sk || sk.kind !== 'mleader') { cad.say(`${name}  Click a multileader (a drawn one, not the architect's drawing):`); return undefined; }
    return sk;
  }
  /** Quick dimension's row through `at` over the points picked, in the current dimension style: baseline ones step
   * out as Baseline's do. Points closer than half a millimetre along the line are one. */
  function qdimRow(at: Pt): Omit<SketchItem, 'id'>[] {
    const style = newDim(), h = style?.h ?? textH * 0.8;
    const { dir, dims } = quickDims(qdPts, at, qdMode, 0.0005 / units.factor, Math.max(3.75 * unitsPerPaperMm(anno, units.factor), 1.5 * h));
    return dims.map((pts) => ({ kind: 'dim', layer: dimLayerNow, pts, dir, ...(style ?? { text: toM(dimMeasure({ pts, dir })).toFixed(2), h }) }));
  }
  /** QDIM: the row drawn where clicked, one undo step. */
  function qdimPlace(at: Pt) {
    if (!view) return;
    const row = qdimRow(at);
    if (!row.length) { cad.say('QDIM  What is picked lies at one place along that line: nothing to dimension.'); return; }
    if (row.length > QDIM_MAX) { cad.say(`QDIM  ${row.length} dimensions is more than ${QDIM_MAX}: pick fewer objects.`); return; }
    change(row.reduce((q, x) => addSketch(q, view.file, x).project, project), `QDIM  ${row.length} dimension${row.length === 1 ? '' : 's'}, ${qdMode} · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  }
  /** DIMSPACE: the dimensions picked spaced `gap` (drawing units) apart from the base, one undo step. */
  function dimspaceApply(gap: number) {
    const base = sketch.find((x) => x.id === dq?.base);
    if (!base) { cad.setTool('none'); return; }
    const r = spacedDims(base, pickedSk, gap), left = r.skipped ? `; ${r.skipped} at another angle, or radial, left as ${r.skipped === 1 ? 'it was' : 'they were'}` : '';
    if (!r.spaced) cad.say(`DIMSPACE  No dimension picked lies parallel to the base${left}.`);
    else if (!r.moved.length) cad.say(`DIMSPACE  The dimensions are spaced so already${left}.`);
    else change(r.moved.reduce((q, x) => updateSketch(q, fileOf(), x), project), `DIMSPACE  ${r.spaced} dimension${r.spaced === 1 ? '' : 's'} ${gap ? `spaced ${m(toM(gap))} apart` : 'lined up with the base'}${left} · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  }
  /** DIMBREAK: gaps in the dimensions picked where the objects chosen cross them, or (Auto) everything shown that does;
   * Remove takes their gaps off. One undo step. */
  async function dimbreakApply(mode: 'by' | 'auto' | 'remove') {
    const dims = pickedSk.filter(breaksDim);
    if (!dims.length || !view) { cad.setTool('none'); return; }
    const n = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`;
    if (mode === 'remove') {
      const had = dims.filter((d) => d.brk?.length);
      if (had.length) change(had.reduce((q, d) => updateSketch(q, fileOf(), withBreaks(d, [])), project), `DIMBREAK  Breaks taken off ${n(had.length, 'dimension')} · ⌘Z to undo`);
      else cad.say('DIMBREAK  The dimensions picked have no breaks.');
      pick([], []); cad.setTool('none'); return;
    }
    const S = view.segs, ofDw = (os: readonly CadObject[]) => os.filter((o) => !NO_BREAK_KINDS.has(o.kind.toLowerCase())).flatMap((o) => segmentsBetween(S, o.seg_start, o.seg_end));
    const drawn = (its: readonly SketchItem[]) => its.flatMap((it) => segmentsOf(it, units.factor, defs));
    const chosen = mode === 'by' ? [...drawn(sketch.filter((x) => dq?.by?.sk.includes(x.id))), ...ofDw(dq?.by?.dw ?? [])] : undefined;
    const others = mode === 'auto' ? shownSketch.filter((x) => x.kind !== 'text' && x.kind !== 'mtext' && x.kind !== 'point' && x.kind !== 'attdef') : [];
    const out: SketchItem[] = [];
    for (const d of dims) {
      let segs = chosen;
      if (!segs) {
        // Auto: the drawn objects shown and the drawing's objects across the dimension's box.
        const ls = dimOf(d, units.factor).lines.flat(), xs = ls.map((q) => q[0]), ys = ls.map((q) => q[1]);
        const inBox = await view.pickWindow([Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], true, pickOn);
        segs = [...drawn(others.filter((x) => x.id !== d.id)), ...ofDw(inBox.objects)];
      }
      const brk = dimBreaksAt(d, segs, units.factor);
      if (brk.length || d.brk?.length) out.push(withBreaks(d, brk));
    }
    const gaps = out.reduce((k, d) => k + (d.brk?.length ?? 0), 0);
    if (!gaps && !out.length) cad.say(`DIMBREAK  Nothing crosses the ${dims.length === 1 ? 'dimension' : 'dimensions'} picked.`);
    else change(out.reduce((q, d) => updateSketch(q, fileOf(), d), project), `DIMBREAK  ${n(gaps, 'break')} in ${n(out.length, 'dimension')} · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  }
  /** DIMTEDIT: the dimension with its text placed, one undo step; undefined says why not. */
  function dimteditApply(next: SketchItem | undefined, what: string) {
    if (!next) { cad.say('DIMTEDIT  This dimension was drawn before dimension styles: give it a style first (Update), then Left, Right or Center.'); return; }
    change(updateSketch(project, fileOf(), next), `DIMTEDIT  ${what} · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  }
  /** A click with Quick dimension, Adjust space, Break or Text position (Annotate → Dimensions). A second click on an
   * object picked leaves it out. */
  async function dqClick(at: Pt, pixel: number) {
    if (!dq) return;
    const sk = hitAt(pickable, at, pickR * pixel);
    if (tool === 'dimbreak') {
      if (dq.step === 'pick') {
        if (!sk || !breaksDim(sk)) { cad.say('DIMBREAK  Click a linear or aligned dimension (a drawn one):'); return; }
        const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
        pick([], sks); cad.say(`DIMBREAK  ${picks(sks.length)} — Enter when done`); return;
      }
      // The objects to break at: drawn ones, else ones of the opened drawing.
      const by = dq.by ?? { sk: [], dw: [] };
      let next: typeof by;
      if (sk) { if (pickedKeys.has(`sk:${sk.id}`)) { cad.say('DIMBREAK  That is one of the dimensions picked: click what crosses them.'); return; } next = { ...by, sk: by.sk.includes(sk.id) ? by.sk.filter((x) => x !== sk.id) : [...by.sk, sk.id] }; }
      else {
        const o = view ? await view.pick(at[0], at[1], pickR * pixel, pickOn) : null;
        if (!o) { cad.say(`DIMBREAK  Nothing there. ${BRK_BY.slice(10)}`); return; }
        next = { ...by, dw: by.dw.some((x) => x.handle === o.handle) ? by.dw.filter((x) => x.handle !== o.handle) : [...by.dw, o] };
      }
      const k = next.sk.length + next.dw.length;
      setDq({ ...dq, by: next }); cad.say(`DIMBREAK  ${k} object${k === 1 ? '' : 's'} to break at — Enter when done`); return;
    }
    if (tool === 'dimtedit') {
      const it = sketch.find((x) => x.id === dq.base);
      if (dq.step === 'pick' || !it) {
        if (!sk || sk.kind !== 'dim') { cad.say(`DIMTEDIT  Click a dimension (a drawn one). ${PROMPT.dimtedit.slice(10)}`); return; }
        pick([], [sk]); setDq({ step: 'where', base: sk.id }); cad.say(TEDIT_WHERE); return;
      }
      if (dq.step === 'angle') { cad.say('DIMTEDIT  Type the angle of the text (degrees), or Enter for as drawn:'); return; }
      if (!movesDimText(it)) { cad.say('DIMTEDIT  A radius, diameter or angle keeps its text where it is drawn (move it by its grip): Home or Angle.'); return; }
      dimteditApply(dimTextAt(it, at), 'Text moved'); return;
    }
    if (tool === 'qdim') {
      if (dq.step === 'where') { qdimPlace(at); return; }
      // A drawn object, else one of the opened drawing.
      if (sk) { const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk]; pick([], sks, pickedDw); cad.say(`QDIM  ${picks(sks.length + pickedDw.length)} — Enter when done`); return; }
      const o = view ? await view.pick(at[0], at[1], pickR * pixel, pickOn) : null;
      if (!o) { cad.say(`QDIM  Nothing there. ${PROMPT.qdim.slice(6)}`); return; }
      const dws = pickedKeys.has(`dw:${o.handle}`) ? pickedDw.filter((x) => x.handle !== o.handle) : [...pickedDw, o];
      pick([], pickedSk, dws); cad.say(`QDIM  ${picks(pickedSk.length + dws.length)} — Enter when done`); return;
    }
    if (dq.step === 'base') {
      if (!sk || sk.kind !== 'dim' || sk.dimKind || sk.pts.length < 3) { cad.say('DIMSPACE  Click a linear or aligned dimension (a drawn one). Select base dimension:'); return; }
      pick([], []); setDq({ step: 'pick', base: sk.id }); cad.say('DIMSPACE  Select dimensions to space:'); return;
    }
    if (dq.step === 'pick') {
      if (sk?.id === dq.base) { cad.say('DIMSPACE  That is the base dimension: pick the ones to space from it.'); return; }
      if (!sk || sk.kind !== 'dim') { cad.say('DIMSPACE  Click a dimension. Select dimensions to space — Enter when done:'); return; }
      const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
      pick([], sks); cad.say(`DIMSPACE  ${picks(sks.length)} — Enter when done`); return;
    }
    cad.say(DIMSPACE_GAP);
  }
  /** Typed input at a Quick dimension, Adjust space, Break or Text position prompt; false lets a typed point through
   * (QDIM's row, DIMTEDIT's text). */
  function dqTyped(c: string): boolean {
    if (!dq) return false;
    if (tool === 'dimbreak') {
      if (dq.step === 'pick') {
        if (c) { cad.say('DIMBREAK  Click the dimensions to break, then Enter.'); return true; }
        if (!pickedSk.some(breaksDim)) { cad.setTool('none'); return true; }
        setDq({ ...dq, step: 'by' }); cad.say(BRK_BY); return true;
      }
      const k = (dq.by?.sk.length ?? 0) + (dq.by?.dw.length ?? 0);
      if (c === 'R' || c === 'REMOVE') { void dimbreakApply('remove'); return true; }
      if (c === 'A' || c === 'AUTO' || (!c && !k)) { void dimbreakApply('auto'); return true; }
      if (!c) { void dimbreakApply('by'); return true; }
      cad.say(`DIMBREAK  "${c}" is not an option. ${BRK_BY.slice(10)}`); return true;
    }
    if (tool === 'dimtedit') {
      const it = sketch.find((x) => x.id === dq.base);
      if (dq.step === 'pick' || !it) { if (!c) cad.setTool('none'); else cad.say(`DIMTEDIT  Click a dimension. ${PROMPT.dimtedit.slice(10)}`); return true; }
      if (dq.step === 'angle') {
        if (!c) { dimteditApply(dimTextAngle(it, undefined), 'Text at its angle as drawn'); return true; }
        if (!isNumber(c)) { cad.say(`DIMTEDIT  "${c}" is not an angle: type it in degrees, or Enter for as drawn.`); return true; }
        dimteditApply(dimTextAngle(it, Number(c)), `Text turned to ${Number(c)}°`); return true;
      }
      const along = ({ L: 'first', LEFT: 'first', R: 'second', RIGHT: 'second', C: 'centre', CENTER: 'centre', CENTRE: 'centre' } as Record<string, 'first' | 'second' | 'centre'>)[c];
      if (along) {
        if (!movesDimText(it)) { cad.say('DIMTEDIT  Left, Right and Center are for linear and aligned dimensions: Home or Angle.'); return true; }
        dimteditApply(dimTextAlong(it, along === 'centre' ? undefined : along), along === 'centre' ? 'Text centred' : `Text next to the ${along} extension line`); return true;
      }
      if (c === 'H' || c === 'HOME') { dimteditApply(dimTextHome(it, styleTextAlong(project, it)), 'Text back where its style puts it'); return true; }
      if (c === 'A' || c === 'ANGLE') { setDq({ ...dq, step: 'angle' }); cad.say('DIMTEDIT  Specify angle for dimension text (degrees, Enter: as drawn):'); return true; }
      if (!c) { cad.setTool('none'); return true; }
      return false;
    }
    if (tool === 'qdim' && dq.step === 'pick') {
      if (c) return false;
      if (!pickedSk.length && !pickedDw.length) { cad.setTool('none'); return true; }
      if (qdPts.length < 2) { cad.say('QDIM  Nothing to measure in what is picked: pick lines, polylines, arcs or circles.'); return true; }
      setDq({ step: 'where' }); cad.say(qdimWhere(qdMode)); return true;
    }
    if (tool === 'qdim') {
      const mode: QdimMode | undefined = c === 'C' || c === 'CONTINUOUS' ? 'continuous' : c === 'B' || c === 'BASELINE' ? 'baseline' : undefined;
      if (mode) { setQdMode(mode); cad.say(qdimWhere(mode)); return true; }
      if (!c) { cad.say(qdimWhere(qdMode)); return true; }
      return false;
    }
    if (dq.step === 'base') { if (c) { cad.say(`DIMSPACE  Click the base dimension. ${PROMPT.dimspace.slice(10)}`); return true; } cad.setTool('none'); return true; }
    if (dq.step === 'pick') {
      if (c) { cad.say('DIMSPACE  Click the dimensions to space, then Enter.'); return true; }
      if (!pickedSk.some((x) => x.kind === 'dim' && x.id !== dq.base)) { cad.setTool('none'); return true; }
      setDq({ ...dq, step: 'gap' }); cad.say(DIMSPACE_GAP); return true;
    }
    const base = sketch.find((x) => x.id === dq.base);
    if (!c || c === 'A' || c === 'AUTO') { dimspaceApply(base ? autoDimGap(base, textH * 0.8) : 0); return true; }
    if (!isNumber(c) || Number(c) < 0) { cad.say(`DIMSPACE  "${c}" is not a gap: type it in metres, or Enter for Auto. ${DIMSPACE_GAP.slice(10)}`); return true; }
    dimspaceApply(Number(c) / units.factor); return true;
  }
  /** A click with a multileader tool (S12 of the 2D gap plan). */
  function mlClick(at: Pt, pixel: number) {
    if (tool === 'mleader') {
      if (edNote) return; // the words are being typed: the box takes the clicks
      if (!points.length) { setPoints([at]); cad.say('MLEADER  Specify leader landing location:'); return; }
      mlFinish(points[0], at, pixel); return;
    }
    if (tool === 'mleaderadd' || tool === 'mleaderremove') {
      const name = tool === 'mleaderadd' ? 'MLEADERADD' : 'MLEADERREMOVE', t = ml?.target ? sketch.find((x) => x.id === ml.target) : undefined;
      if (!t) {
        const sk = mlPick(at, pixel, name);
        if (!sk) return;
        pick([], [sk]); setMl({ step: 'pick', target: sk.id, mode: 'vertical' });
        cad.say(tool === 'mleaderadd' ? 'MLEADERADD  Specify leader arrowhead location:' : 'MLEADERREMOVE  Specify leaders to remove:'); return;
      }
      if (effective(t, styles).lock) { cad.say(`${name}  Multileader on layer ${t.layer}, which is locked: unlock it first (LAYULK).`); return; }
      if (tool === 'mleaderadd') { change(updateSketch(project, fileOf(), withLeaderAdded(t, at)), 'MLEADERADD  Leader added · ⌘Z to undo'); cad.say('MLEADERADD  Specify leader arrowhead location:'); return; }
      const next = withLeaderRemoved(t, nearestLeader(t, at));
      if (!next) { cad.say('MLEADERREMOVE  A multileader keeps at least one leader.'); return; }
      change(updateSketch(project, fileOf(), next), 'MLEADERREMOVE  Leader removed · ⌘Z to undo'); cad.say('MLEADERREMOVE  Specify leaders to remove:'); return;
    }
    const name = tool === 'mleaderalign' ? 'MLEADERALIGN' : 'MLEADERCOLLECT';
    if (!ml || ml.step === 'pick') {
      const sk = mlPick(at, pixel, name);
      if (!sk) return;
      const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
      pick([], sks); cad.say(`${name}  ${picks(sks.length)} — Enter when done`); return;
    }
    if (ml.step === 'ref') { const sk = mlPick(at, pixel, name); if (sk) { setMl({ ...ml, step: 'dir', ref: sk.id }); cad.say('MLEADERALIGN  Specify direction <vertical>:'); } return; }
    if (ml.step === 'dir') { mlAlign(at); return; }
    mlCollect(at);
  }
  /** Enter with multileaders picked: on to the next step (a multileader tool asks for at least one, Collect two). */
  function mlPickDone() {
    const mls = pickedSk.filter((x) => x.kind === 'mleader'), name = tool === 'mleaderalign' ? 'MLEADERALIGN' : 'MLEADERCOLLECT';
    if (!mls.length) { cad.setTool('none'); return; }
    if (tool === 'mleadercollect') { if (mls.length < 2) { cad.say('MLEADERCOLLECT  Pick at least two multileaders.'); return; } setMl({ step: 'where', mode: ml?.mode ?? 'vertical' }); cad.say(ML_WHERE); return; }
    setMl({ step: 'ref', mode: 'vertical' }); cad.say(`${name}  Select multileader to align to:`);
  }
  /** Typed input at a multileader prompt: Enter ends the step, V / H the way Collect joins the words. True when it was one. */
  function mlTyped(c: string): boolean {
    if (tool === 'mleaderalign' || tool === 'mleadercollect') {
      if (ml?.step === 'pick' && !c) { mlPickDone(); return true; }
      if (ml?.step === 'dir' && !c) { mlAlign(undefined); return true; }
      if (ml?.step === 'where' && tool === 'mleadercollect' && (c === 'V' || c === 'VERTICAL' || c === 'H' || c === 'HORIZONTAL')) { const mode = c[0] === 'V' ? 'vertical' : 'horizontal'; setMl({ ...ml, mode }); cad.say(`MLEADERCOLLECT  ${mode === 'vertical' ? 'Vertical' : 'Horizontal'}. ${ML_WHERE}`); return true; }
      if (ml?.step === 'where' && !c) { cad.say(ML_WHERE); return true; }
    }
    if (!c && !(tool === 'mleader' && points.length)) { cad.setTool('none'); return true; }
    if (!c) { setPoints([]); cad.say(PROMPT.mleader); return true; }
    return false;
  }
  /** The multileaders picked lined up on the one clicked, in the direction clicked (none: vertical). */
  function mlAlign(dirPt: Pt | undefined) {
    const ref = sketch.find((x) => x.id === ml?.ref), items = pickedSk.filter((x) => x.kind === 'mleader' && x.id !== ml?.ref);
    if (!ref || !items.length) { cad.say('MLEADERALIGN  Nothing to align: pick other multileaders than the one aligned to.'); cad.setTool('none'); return; }
    if (items.some((x) => effective(x, styles).lock)) { cad.say('MLEADERALIGN  A multileader is on a locked layer: unlock it first (LAYULK).'); return; }
    const out = alignedMleaders(items, ref, dirPt);
    change(out.reduce((q, x) => updateSketch(q, fileOf(), x), project), `MLEADERALIGN  ${out.length} multileader${out.length === 1 ? '' : 's'} aligned · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  }
  /** The multileaders picked made one, its landing at the point clicked; the others are erased. */
  function mlCollect(at: Pt) {
    const items = pickedSk.filter((x) => x.kind === 'mleader');
    if (items.length < 2) { cad.say('MLEADERCOLLECT  Pick at least two multileaders.'); cad.setTool('none'); return; }
    if (items.some((x) => effective(x, styles).lock)) { cad.say('MLEADERCOLLECT  A multileader is on a locked layer: unlock it first (LAYULK).'); return; }
    const made = collectedMleaders(items, at, ml?.mode ?? 'vertical');
    const next = addSketch(items.reduce((q, x) => removeSketch(q, fileOf(), x.id), project), fileOf(), made).project;
    change(next, `MLEADERCOLLECT  ${items.length} multileaders collected · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  }
  /** MLEADER's second click: the landing. With words (the style's content is Notes) the note editor opens at their place, filled in with
   * the device's circuit when the style asks for it; none: made at once. */
  function mlFinish(tip: Pt, land: Pt, pixel: number) {
    const style = currentMleaderStyle(project), k = tb ? 1 : unitsPerPaperMm(anno, units.factor), layer = tb ? TB_LAYERS.text : mleaderLayerOf(project, view?.file, curLayer);
    const tpl = newMleader(tip, land, undefined, style, k, layer, anno.textMm);
    if (style.content === 'none') { draw({ ...tpl, ...newProps }, 'MLEADER  Multileader'); setPoints([]); cad.say(PROMPT.mleader); return; }
    let words: NotePara[] = [{ runs: [] }];
    if (style.circuit) {
      const d = deviceAt(tip, pixel), pt = d?.what === 'lv' ? project.lvPoints?.find((x) => x.id === d.id) : undefined, f = pt ? project.feeders.find((x) => x.id === pt.feederId) : undefined;
      if (f) words = [{ runs: [{ s: circuitTag(f) }] }];
    }
    setEdNote({ draft: mleaderNote({ id: 'new', ...tpl, note: words } as SketchItem, true)!, ml: tpl });
    cad.say(MTEXT_TYPE(true));
  }
  /** A left double-click on a drawn text, dimension or note, with no tool running, opens its box. */
  function doubleClick(at: Pt, pixel: number) {
    if (!view || (tool !== 'none' && tool !== 'textedit') || edText || edNote) return;
    const it = hitAt(sketch.filter((x) => !effective(x, styles).hidden), at, pickR * pixel);
    if (it && (it.kind === 'text' || it.kind === 'dim' || it.kind === 'mtext' || it.kind === 'mleader' || it.kind === 'insert')) startTextEdit(it);
    // A hatch (its edge, or inside it): HATCHEDIT with it.
    else if (!it || it.hatch) { const h = tool === 'none' ? hatchAtPoint(at, pixel) : undefined; if (h) startHatchEdit([h], null); }
  }
  /** The height on paper (mm) a new note takes: as set with H, else the current text style's, else the annotation height. */
  const mtMm = () => mtSet.mm ?? (currentTextStyle(project).heightMm || anno.textMm);
  /** MTEXT: the box from its two corners (its top left and its width; the words set its height) opens the editor for a
   * new note, justified as chosen with J (top left by default). */
  function openNote(a: Pt, b: Pt) {
    const mm = mtMm(), h = tb ? mm : textUnits({ ...anno, textMm: mm }, units.factor), w = Math.max(2 * h, Math.abs(b[0] - a[0]));
    const base: SketchItem = { id: 'new', kind: 'mtext', layer: tb ? TB_LAYERS.text : ANNO_LAYER, pts: [[Math.min(a[0], b[0]), Math.max(a[1], b[1])]], note: [{ runs: [] }], h, w };
    setPoints([]); setMtAsk(null);
    setEdNote({ draft: mtSet.just ? noteAttached(base, mtSet.just) : base });
    cad.say(MTEXT_TYPE(true));
  }
  /** The note's editor closed: OK, Ctrl/⌘+Enter or a click outside keep the words (one undo step: a new note is drawn,
   * an old one changed, with the height, justification and width set in its bar), Esc leaves things as they were. */
  function endNoteEdit(commit: boolean, paras: NotePara[] = []) {
    const ed = edNote;
    setEdNote(null);
    if (!ed) return;
    const words = paras.some((p) => p.runs.some((r) => r.s.trim()));
    // A multileader's words: a new one is drawn with them (nothing drawn without), an old one takes them back.
    if (ed.ml || sketch.find((x) => x.id === ed.id)?.kind === 'mleader') {
      const was = ed.id ? sketch.find((x) => x.id === ed.id) : undefined;
      if (!commit) cad.say('*Cancel*');
      else if (ed.ml) { if (words) draw({ ...ed.ml, ...newProps, h: ed.draft.h, ...(ed.draft.w !== undefined ? { w: ed.draft.w } : {}), note: paras }, 'MLEADER  Multileader'); else cad.say('MLEADER  Nothing typed: no multileader drawn.'); }
      else if (was && words) change(updateSketch(project, fileOf(), { ...was, h: ed.draft.h, ...(ed.draft.w !== undefined ? { w: ed.draft.w } : {}), note: paras }), 'MLEADER  Multileader words changed · ⌘Z to undo');
      else if (was) cad.say('MLEADER  Nothing typed: the multileader is as it was.');
      if (ed.ml) { setPoints([]); cad.say(PROMPT.mleader); }
      return;
    }
    if (!commit) cad.say('*Cancel*');
    else if (!ed.id) { const { id: _id, ...rest } = ed.draft; if (words) draw({ ...rest, note: paras }, 'Note'); else cad.say('MTEXT  Nothing typed: no note drawn.'); }
    else {
      const was = sketch.find((x) => x.id === ed.id), next = words ? { ...ed.draft, note: paras } : ed.draft;
      if (was && JSON.stringify(next) !== JSON.stringify(was)) change(updateSketch(project, fileOf(), next), 'MTEXT  Note changed · ⌘Z to undo');
      else if (!words) cad.say('MTEXT  Nothing typed: the note is as it was.');
    }
    if (tool === 'mtext') cad.setTool('none');
  }
  /** Right click: with a tool running, Enter (the command menu when the prompt has options, or with Shift: Recent
   * input, Snap overrides…); with none, the menu of edits for the device or drawn object under it (or what is picked),
   * Erase for an object of the opened drawing, else the blank-canvas menu (cadContextMenu.ts). */
  async function contextAt(at: Pt, pixel: number, screen: Pt, shift = false, byKey = false) {
    setPromptMenu(null);
    const mc = menuCommon();
    if (tool !== 'none') {
      const opts = promptOptions(cad.history[cad.history.length - 1] ?? '');
      if ((!opts.length || (draft.rightClick === 'repeat' && !byKey)) && !shift) { run(''); return; }
      const last = cad.history[cad.history.length - 1] ?? '', cmdName = toolName(tool) ?? tool.toUpperCase();
      setPromptMenu({ at: screen, items: commandMenu({ options: opts, inputs, toggles: cad.toggles, snapOnce: snapOnce === 'none' ? null : snapOnce }), head: { icon: TOOL_MENU_ICON[tool] ?? 'enter', title: cmdName, detail: shortPrompt(last) || undefined }, label: 'Command menu' });
      return;
    }
    // A hot grip of a drawn object picked (phase 4): move, copy, rotate or mirror from it, and a polyline's vertices.
    const hotIt = hotGrip ? srcAll.find((x) => x.id === hotGrip.id) : undefined;
    if (hotIt && hotGrip) {
      const g = gripsOf(hotIt, defsAll, attDisp)[hotGrip.i];
      if (g) { setPromptMenu({ at: screen, items: gripMenu({ index: hotGrip.i, kind: g.kind, it: hotIt }), head: { icon: 'move', title: 'Grip', detail: kindOf(hotIt) } }); return; }
    }
    // From the keyboard with objects picked, the menu is theirs: nothing under the point is picked instead.
    const noHit = byKey && pickedItems.length + pickedSk.length + pickedDw.length > 0;
    const d = noHit ? undefined : deviceAt(at, pixel), sk = d || noHit ? undefined : hitAt(pickable, at, pickR * pixel);
    const room = floor ? roomAtPointOf(project, floor, at, units.factor) : undefined;
    ctxAt.current = { at, room: room?.id };
    if (d && !pickedKeys.has(d.key)) pick([d]);
    else if (sk && !pickedKeys.has(`sk:${sk.id}`)) pick([], [sk]);
    // Devices only (the one clicked, or those picked): the device, board or ELV menu.
    const devs = d && !pickedKeys.has(d.key) ? [d] : !sk && !pickedSk.length ? pickedItems : [];
    if (devs.length && (d || !sk)) { setPromptMenu({ at: screen, items: devMenu(devs), head: deviceHead({ items: devs, circuit: devCircuit(devs) }) }); return; }
    if (!d && !sk && !pickedItems.length && !pickedSk.length) {
      // An object of the opened drawing: picked (if it was not), with Erase (run as it then stands, through the actions).
      const o = view ? await view.pick(at[0], at[1], pickR * pixel, pickOn) : null;
      if (o && !pickedKeys.has(`dw:${o.handle}`)) pick([], [], [o]);
      if (o || pickedDw.length) {
        // The menu of drawn objects, on the stand-ins of what is picked (the same one order); its header says "opened drawing".
        const objs = o && !pickedKeys.has(`dw:${o.handle}`) ? [o] : pickedDw, one = objs.length === 1 ? objs[0] : undefined, n = objs.length;
        ctxObj.current = { dw: one };
        const zoomSel = !!one && !!view && one.seg_end > one.seg_start, layer = one ? view?.info.layers[one.layer]?.name : undefined;
        const sr = await standInsOf(objs).then((r) => r, () => undefined), stand = sr?.items ?? [], standDefs = sr ? [...defs, ...sr.defs.filter((d) => !blockDefOf(defs, d.name))] : defs;
        if (stand.length) {
          const only = stand.length === 1 ? stand[0] : undefined, block = one?.kind === 'Block' ? one.block ?? '' : undefined;
          const st = { ...mc, items: stand, devices: 0, repeat: recent[0]?.label, canShow: !!onShow, blocks: defs.map((x) => x.name), dimStyles: dimStylesOf(project).styles.map((x) => x.name),
            withAtts: (it: SketchItem) => attdefsOf(blockDefOf(standDefs, it.block)).length > 0, lengthM: only && isPath(only) ? toM(pathLength(only.pts)) : undefined, dwBlock: block };
          setPromptMenu({ at: screen, items: drawnMenu(st), head: only && block === undefined ? { ...drawnHead(st), detail: `opened drawing · ${layer ?? ''}` } : drawingObjectHead({ kind: one?.kind ?? 'Object', layer, picked: n }), label: 'Edit drawn objects' }); return;
        }
        setPromptMenu({ at: screen, items: drawingObjectMenu({ ...mc, block: one?.kind === 'Block' ? one.block : undefined, picked: n, zoomSel }), head: drawingObjectHead({ kind: one?.kind ?? 'Object', layer, picked: n }) }); return;
      }
      // A reference drawing's lines (phase 3).
      const r = refNear(xr.placed, at, pickR * pixel);
      if (r) { ctxObj.current = { ref: r.name }; setPromptMenu({ at: screen, items: xrefMenu(r) }); return; }
      // Right-click set to repeat: on blank canvas it repeats the last command, as Space does; Shift and the menu key open the menu.
      if (draft.rightClick === 'repeat' && !shift && !byKey) { run(''); return; }
      const blank = blankMenu({ ...mc, recent: recent.map((x) => x.label), objectsHidden: !!objHide && objHide.file === view?.file });
      // Inside a room with an outline: the room's tools first (phase 2).
      const rt = room ? roomTypesOf(buildingInfoOf(project)).find((t) => t.id === room.type) : undefined;
      const editing = blockEditorOf(view?.file);
      const top: CtxEntry[] = editing ? [{ label: `Save block "${editing.name}"`, key: 'BSAVE', cmd: 'BSAVE' }, { label: 'Close block editor', key: 'BCLOSE', cmd: 'BCLOSE' }, '-']
        : re ? [{ label: `Save back to "${re.insert.block}"`, key: 'REFCLOSE', act: 'option', arg: 'REFCLOSE SAVE' }, { label: 'Discard changes', act: 'option', arg: 'REFCLOSE DISCARD' }, '-'] : [];
      setPromptMenu({ at: screen, items: room ? [...top, roomEntry({ room, typeLabel: rt?.label, elv: fillItem.label }), '-', ...blank] : [...top, ...blank] });
      return;
    }
    // Drawn objects (and devices with them): the one menu of every picked object.
    const fresh = sk && !pickedKeys.has(`sk:${sk.id}`) ? sk : undefined, sks = fresh ? [fresh] : pickedSk, one = sks.length === 1 && !pickedItems.length && isPath(sks[0]) ? sks[0] : undefined;
    const st = { ...mc, items: sks, devices: fresh ? 0 : pickedItems.length, repeat: recent[0]?.label, canShow: !!onShow, blocks: defs.map((x) => x.name), dimStyles: dimStylesOf(project).styles.map((x) => x.name),
      withAtts: (it: SketchItem) => attdefsOf(blockDefOf(defs, it.block)).length > 0, lengthM: one ? toM(pathLength(one.pts)) : undefined };
    setPromptMenu({ at: screen, items: drawnMenu(st), head: drawnHead(st), label: 'Edit drawn objects' });
  }
  /** ISOLATEOBJECTS / HIDEOBJECTS: the drawn objects and devices picked shown alone, or hidden (more hidden join those
   * hidden already); this view only, not saved. The drawing's own objects picked go the same way. */
  async function hideObjects(mode: 'isolate' | 'hide') {
    const cmd = mode === 'isolate' ? 'ISOLATEOBJECTS' : 'HIDEOBJECTS';
    const keys = [...pickedItems.map((d) => d.key), ...pickedSk.map((it) => `sk:${it.id}`)], n = keys.length + pickedDw.length;
    if (!view || !n) { cad.say(`${cmd}  Pick the objects first.`); return; }
    const before = objHide && objHide.file === view.file ? objHide.keys : [], keep = new Set(keys);
    const all = [...placed.map((d) => d.key), ...sketch.map((it) => `sk:${it.id}`)];
    // The drawing's own objects: their handles go to the engine with the erased ones (this view only, not saved). Isolated, every
    // other object of the drawing is hidden (up to the first 20 000 the engine lists).
    let handles = dwHide?.file === view.file ? dwHide.handles : [], cut = false;
    if (pickedDw.length) {
      if (mode === 'hide') handles = [...new Set([...handles, ...pickedDw.map((o) => o.handle)])];
      else {
        const [x0, y0, x1, y1] = view.info.extents, every = await view.pickWindow([x0, y0], [x1, y1], true, new Uint8Array(view.info.layers.length).fill(1)), mine = new Set(pickedDw.map((o) => o.handle));
        handles = [...new Set([...handles, ...every.objects.map((o) => o.handle).filter((h) => !mine.has(h))])]; cut = every.truncated;
      }
    }
    setObjHide({ file: view.file, mode, keys: [...new Set([...before, ...(mode === 'hide' ? keys : all.filter((k) => !keep.has(k)))])] });
    if (pickedDw.length) setDwHide({ file: view.file, handles });
    setPicked([]); cad.setSelected(null); setResult(null);
    cad.say(`${cmd}  ${n} object${n === 1 ? '' : 's'} ${mode === 'isolate' ? 'shown alone' : 'hidden'}${cut ? ' (the first 20 000 of the others hidden)' : ''} · UNISOLATEOBJECTS shows all again`);
  }
  /** ADDSELECTED: the tool that draws the object picked, with its layer current (a device: the same device type). */
  function addSelected() {
    if (pickedSk.length + pickedItems.length !== 1) { cad.say('ADDSELECTED  Pick one object first.'); return; }
    const d = pickedItems[0];
    if (d) {
      const t = typeOf(project, d), p = palette.find((x) => ('lv' in x.kind && x.kind.lv === t) || ('elv' in x.kind && x.kind.elv === t));
      if (!p) { cad.say(`ADDSELECTED  ${d.label}: not a device of the palette.`); return; }
      cad.setDevice(p.id); cad.setTool('dev'); return;
    }
    const it = pickedSk[0], t = addSelectedTool(it);
    if (!t) { cad.say(`ADDSELECTED  ${kindOf(it)}: nothing to draw it with.`); return; }
    if (it.layer && it.layer !== curLayer) run(`CLAYER ${it.layer}`);
    if (t === 'insert') { const def = it.block ? blockByName(it.block) : undefined; if (def) startInsert(def); else cad.say('ADDSELECTED  The block is not in this drawing.'); return; }
    cad.setTool(t);
  }
  /** The LV circuit of a placed device (none for a board or an ELV device). */
  const feederOfDev = (d: PlacedItem) => (d.what === 'lv' ? (project.lvPoints ?? []).find((x) => x.id === d.id)?.feederId : undefined);
  /** What the right-click menus need of the page: undo and redo (with the step's name), the Properties palette, the clipboard. */
  const menuCommon = (): MenuCommon => ({ canUndo, canRedo, undoLabel, redoLabel, propsOn: showProps, canPaste: hasClip() });
  /** The circuit all the LV devices picked are on (wired: its home run is drawn), if they are on one. */
  function devCircuit(items: PlacedItem[]): { id: string; board: string; wired: boolean } | undefined {
    const fs = new Set(items.map(feederOfDev)), fid = fs.size === 1 ? [...fs][0] : undefined, f = fid ? project.feeders.find((x) => x.id === fid) : undefined;
    return f ? { id: f.id, board: f.boardId, wired: isWired(project, f.id) } : undefined;
  }
  /** The right-click menu of the devices picked (src/components/cad/cadObjectMenus.ts). */
  function devMenu(items: PlacedItem[]): CtxEntry[] {
    const fs = new Set(items.map(feederOfDev)), types = new Map<string, { label: string; count: number }>();
    for (const it of items) { const t = typeOf(project, it); types.set(t, { label: it.label, count: (types.get(t)?.count ?? 0) + 1 }); }
    const fid = fs.size === 1 ? [...fs][0] : undefined, circuit = devCircuit(items);
    const swapNow = types.size === 1 ? [...types.keys()][0] : undefined;
    return deviceMenu({
      ...menuCommon(), items, edits: editsFor(project, items), oneType: types.size === 1, canShow: !!onShow, repeat: recent[0]?.label,
      circuits: circuits.map((c) => ({ id: c.id, label: circuitLabel(project, c), now: c.id === fid })),
      swaps: replacements(project, items).map((x) => ({ id: x.id, label: x.label, now: x.id === swapNow })),
      types: [...types].map(([id, v]) => ({ id, ...v })),
      ...(circuit ? { circuit } : {})
    });
  }
  /** Wire one: the circuit's home run drawn, or taken off. */
  function wireCircuit(feederId: string) {
    const f = project.feeders.find((x) => x.id === feederId);
    if (!f || !floor) return;
    const r = toggleWiring(project, f.id);
    const w = r.wired ? levelWiring(r.project, floor.ref).find((x) => x.feederId === f.id) : undefined;
    change(r.project, r.wired ? `${w?.tag ?? circuitLabel(project, f)} wired${w?.warning ? ` — ${w.warning}` : ''} · ⌘Z to undo` : `Wiring of ${circuitLabel(project, f).split(' · ')[0]} taken off · ⌘Z to undo`);
  }
  /** A device entry of the right-click menu: an edit of the toolbar, or one the menu adds. */
  function deviceAct(edit: DeviceEdit | DeviceMore, value?: string) {
    const items = pickedItems, one = items[0];
    setPromptMenu(null);
    if (!one || !floor) return;
    const fid = feederOfDev(one), f = fid ? project.feeders.find((x) => x.id === fid) : undefined;
    const board = one.what === 'board' ? one.id : f?.boardId;
    const show = (s: CadShow, what: string) => { if (!onShow) return; onShow(s); cad.say(what); };
    switch (edit) {
      case 'samecircuit': {
        if (!f) return;
        const on = shownPlaced.filter((d) => feederOfDev(d) === f.id);
        pick(on); cad.say(`SEL  ${on.length} device${on.length === 1 ? '' : 's'} on ${circuitLabel(project, f).split(' · ')[0]} on this level`); return;
      }
      case 'sametype': {
        const t = typeOf(project, one), same = shownPlaced.filter((d) => d.what === one.what && typeOf(project, d) === t);
        pick(same); cad.say(`SEL  ${same.length} × ${one.label} on this level`); return;
      }
      case 'homerun': if (f) wireCircuit(f.id); return;
      case 'homeruns': {
        const r = wireBoard(project, floor.ref, one.id);
        if (!r.added.length) { cad.say(`WIRE  Every circuit of ${one.id} with devices on this level is wired.`); return; }
        change(r.project, `${r.added.length} circuit${r.added.length === 1 ? '' : 's'} of ${one.id} wired on ${floorLabel(project.building, floor)} · ⌘Z to undo`); return;
      }
      case 'schedule': if (board) show({ to: 'load-schedule', board }, `Load schedule of ${board}`); return;
      case 'sld': show(f ? { to: 'sld', feeder: f.id, board: f.boardId } : { to: 'sld', board }, `SLD: ${f ? circuitLabel(project, f).split(' · ')[0] : board}`); return;
      case 'board': show({ to: 'board', board }, `Board diagram of ${board}`); return;
      case 'riser': show({ to: 'riser', board }, `Riser diagram: ${board}`); return;
      case 'feeder': show({ to: 'cable-schedule', board }, `Cable schedule of ${board}`); return;
      case 'elvschedule': show({ to: 'elv' }, 'ELV schedule'); return;
      case 'rotate': cad.setSelected(one.key); setResult({ kind: 'device', it: one }); cad.setTool('rotate'); setTimeout(() => cad.say('ROTATE  Click where it faces:')); return;
      default: editDevices(edit, value);
    }
  }
  /** A room entry of the blank-canvas menu, on the room under the right-click. */
  function roomAct(a: string) {
    const c = ctxAt.current, room = c?.room ? buildingInfoOf(project).rooms.find((r) => r.id === c.room) : undefined;
    if (!room || !c || !floor) return;
    const name = room.name;
    switch (a) {
      case 'sock': sockNext.current = room.id; if (tool === 'sockroom') { setSockRoom(room.id); setSockSkip([]); setSockOff([]); } else cad.setTool('sockroom'); setTimeout(() => cad.say(`SOCK  ${name}: set the socket, spacing and circuit, then Place.`)); return;
      case 'lux': luxNext.current = room.id; if (tool === 'lux') setLuxRoom(room.id); else cad.setTool('lux'); setTimeout(() => cad.say(`LUX  ${name}: set the luminaire and circuit, then Place.`)); return;
      case 'luxcheck': {
        const need = lightingOf(project, room, luxSet), lights = devicesInRoom(shownPlaced.filter((d) => d.what === 'lv' && typeOf(project, d) === 'ltg'), room).length;
        cad.say(need.result.invalid ? `LUX CHECK  ${name}: ${need.result.invalid}` : luxCheckLine(name, lights, need.result.count, need.input.targetLux)); return;
      }
      case 'em': setEm((e) => ({ ...e, rooms: e.rooms.includes(room.id) ? e.rooms : [...e.rooms, room.id] })); setEmSet((s) => ({ ...s, mode: 'open' })); cad.setTool('em'); setTimeout(() => cad.say(`EM  ${name} (${m2(room.areaM2)}): open area. Click more rooms or draw the escape routes, then Place.`)); return;
      case 'fill': {
        const r = fillAt(project, { building: floor.ref.building, level: floor.ref.level }, fillItem.kind.elv, [c.at[0] * units.factor, c.at[1] * units.factor]);
        if (r.next) change(r.next, r.message); else cad.say(`FILL  ${r.message}`); return;
      }
      case 'select': { const on = devicesInRoom(shownPlaced, room); pick(on); cad.say(`SEL  ${on.length} device${on.length === 1 ? '' : 's'} in ${name}`); return; }
      case 'loads': cad.say(`LOADS  ${name}: ${roomLoads(room, roomTypesOf(buildingInfoOf(project)).find((t) => t.id === room.type), shownPlaced).line}`); return;
      case 'area': { const o = room.outline ?? [], per = o.reduce((t, q, i) => t + distance(q, o[(i + 1) % o.length]), 0); cad.say(`AREA  ${name}: ${m2(room.areaM2)}${per ? `, perimeter ${m(per)}` : ''}`); return; }
      case 'rename': setRoomAsk({ id: room.id, step: 'name' }); cad.say(`RENAME  New name of ${name}:`); input.current?.focus(); return;
      case 'type': {
        const types = roomTypesOf(buildingInfoOf(project)), now = types.find((t) => t.id === room.type);
        setRoomAsk({ id: room.id, step: 'type' });
        cad.say(`ROOM TYPE  ${name}: type the room type (${types.slice(0, 6).map((t) => t.label).join(', ')}${types.length > 6 ? ', …' : ''}) <${now?.label ?? 'none'}>:`); input.current?.focus(); return;
      }
    }
  }
  /** A block of the opened drawing, from its right-click menu: its inserts counted, exploded into drawn
   * objects (the block erased from the drawing; one undo step), copied as a block of the app's own, or cropped. */
  async function dwAct(a: string) {
    const o = ctxObj.current?.dw, name = o?.block;
    if (!view || !o) return;
    const erased = new Set(erasedOf(project, view.file));
    const all = name ? view.blocks().filter((b) => b.block === name && !erased.has(b.handle)) : [];
    const what = `"${name ?? ''}"`;
    switch (argOf(a).action) {
      case 'count': cad.say(`COUNT  ${what}: ${all.length} in this drawing`); return;
      case 'copyblock': if (name) await insertArchBlock(name); return;
      case 'selblock': await similarDw([o], 'SELECT'); return;
      case 'crop': { const c = cropOf(o); cropNext.current = c.state; cad.setTool('crop'); setTimeout(() => cad.say(c.say)); return; }
      case 'explode': {
        try {
          const { pieces, truncated } = await explodeObjects(view, [o.handle], { exact: true });
          const list = pieces[o.handle] ?? Object.values(pieces).flat();
          const items = defFromPieces(name ?? 'block', list, [0, 0], view.info.units).items;
          if (!items.length) { cad.say(`EXPLODE  ${what} has nothing the app can draw.`); return; }
          const next = items.reduce((q, { id: _id, ...x }) => addSketch(q, view.file, x).project, withErased(project, view.file, [o.handle]));
          pick([]); change(next, `EXPLODE  ${what}: ${items.length} drawn objects${truncated ? ' (a very large array: its first 200,000 pieces)' : ''}, the block erased from the drawing · ⌘Z to undo`);
        } catch (e) { cad.say(`EXPLODE  ${e instanceof Error ? e.message : String(e)}`); }
      }
    }
  }
  /** A reference drawing, from its right-click menu (the References palette's actions). */
  function xrefAct(a: string) {
    const r = xr.refs.find((x) => x.name === ctxObj.current?.ref);
    if (!r || !view) return;
    const { action, value } = argOf(a);
    switch (action) {
      case 'open': {
        const tab = cad.tabOf(r.file), path = pathOfPlan(project.id, r.file);
        if (tab) { cad.show(tab); return; }
        if (SAMPLE_PLANS.some((x) => x.file === r.file)) { showOrLoad(r.file, () => sampleDrawing(r.file)); return; }
        if (path && window.lvds?.cadFile?.readBytes) { showOrLoad(r.file, () => reopenDrawing(path), `XREF  ${r.file} is no longer where it was: Repath it in References (XR).`); return; }
        cad.say(`XREF  ${r.file}: where it is on this computer is not known — open it with OPEN, or Repath it in References (XR).`); return;
      }
      case 'clip': startClip(r); return;
      case 'unclip': xr.actions.update(r, { clip: undefined }, 'clip off'); return;
      case 'fade': xr.actions.update(r, { fade: Number(value) }, `faded ${value} %`); return;
      case 'reload': xr.actions.reload(r); return;
      case 'unload': xr.actions.unload(r); return;
      case 'detach': xr.actions.detach(r); return;
      case 'compare': void startCompare(r); return;
      case 'rooms': detectRoomsFrom(r); return;
      case 'bind': { const c = copyOf(/^DXF/i.test(view.info.format) ? 'dxf' : 'dwg', true); if (c) void writeCopy({ ...c, path: undefined }, false, false); return; }
      case 'print': xr.actions.update(r, { print: !r.print }, r.print ? 'does not print on the plan sheets' : 'prints on the plan sheets'); return;
      case 'layers': setShowLM(true); return;
      case 'manager': setShowXR(true); return;
    }
  }
  /** XCOMPARE: the new revision chosen, placed as the reference is, its lines compared (5 mm; areas within 2 m). */
  async function startCompare(r: CadRef) {
    const now = xr.placed.find((x) => x.ref.name === r.name);
    if (!now) { cad.say(`XCOMPARE  ${r.name} is not loaded: Reload it first.`); return; }
    cad.say(`XCOMPARE  ${r.name}: choose the new revision of ${r.file}`);
    const g = await xr.actions.newRevision();
    if (!g) { cad.say('XCOMPARE  Nothing chosen.'); return; }
    if (g.file.toLowerCase() === r.file.toLowerCase()) { cad.say(`XCOMPARE  That is ${r.file} itself: choose the new revision's file (another name).`); return; }
    const d = compareRefLines(now.segs, placeRef(g, { ...r, file: g.file }).segs, 0.005 / units.factor, 2 / units.factor);
    setCmp({ ref: r.name, file: g.file, d, i: -1 });
    cad.say(compareLine(r.name, d));
    cad.say(d.areas.length ? 'XCOMPARE  [Next/Clouds/Accept/Exit] <Next>:' : 'XCOMPARE  [Accept/Exit] <Exit>:');
    input.current?.focus();
  }
  /** An option typed while comparing: the next area, clouds round every area, the new revision taken, or the end. */
  function compareOption(c: string) {
    if (!cmp) return;
    const n = cmp.d.areas.length, a = c[0] ?? (n ? 'N' : 'E'), r = xr.refs.find((x) => x.name === cmp.ref);
    const ask = n ? '[Next/Clouds/Accept/Exit] <Next>:' : '[Accept/Exit] <Exit>:';
    if (a === 'N' && n) {
      const i = (cmp.i + 1) % n, [x0, y0, x1, y1] = cmp.d.areas[i];
      setCmp({ ...cmp, i }); zoomTo({ kind: 'window', a: [x0, y0], b: [x1, y1] });
      cad.say(`XCOMPARE  Area ${i + 1} of ${n} · ${ask}`); return;
    }
    if (a === 'C' && n && view) {
      const arc = 15 * unitsPerPaperMm(anno, units.factor);
      const next = cmp.d.areas.reduce((q, [x0, y0, x1, y1]) => addSketch(q, view.file, { kind: 'pline', layer: ANNO_LAYER, closed: true, cloud: arc, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }).project, project);
      change(next, `XCOMPARE  ${n} revision cloud${n === 1 ? '' : 's'} round the changes of ${cmp.ref} · ⌘Z to undo`);
      cad.say(`XCOMPARE  ${ask}`); return;
    }
    if (a === 'A' && r) { setCmp(null); xr.actions.update(r, { file: cmp.file, unloaded: undefined }, `now the new revision ${cmp.file}`); return; }
    if (a === 'E' || a === 'X') { setCmp(null); cad.say(`XCOMPARE  Done: ${cmp.ref} is still ${r?.file ?? ''}.`); return; }
    cad.say(`XCOMPARE  ${ask}`);
  }
  /** A viewport or the paper of a layout, from its right-click menu. */
  function layoutAct(kind: 'vp' | 'paper', a: string) {
    const { action, value } = argOf(a);
    if (!sheetL) return;
    if (kind === 'paper') {
      if (action === 'cmd' && value) { run(value); return; }
      if (action === 'register') { if (onShow) { onShow({ to: 'drawing-register' }); cad.say('Drawing register: the sheet list'); } return; }
      if (action === 'status' && value) {
        const set = setOf(project);
        change({ ...project, drawingSet: { ...set, sheets: set.sheets.map((x) => (x.id === sheetL.id ? { ...x, status: value } : x)) } }, `${sheetL.number || 'Layout'}  issue status ${value} · ⌘Z to undo`);
      }
      return;
    }
    const v = vps.find((x) => x.id === ctxObj.current?.vp);
    if (!v) return;
    const name = vpName(vps, v.id);
    switch (action) {
      case 'ms': cad.setVpSel(v.id); cad.setMsVp(v.id); cad.say(`MSPACE  Working in the model through ${name}. A double-click outside (or PS) returns to the paper.`); return;
      case 'max': {
        const w = vpWindow(v), k = units.factor;
        cad.setMsVp(null); cad.setLayout(null);
        setTimeout(() => zoomTo({ kind: 'window', a: [w.x0 / k, w.y0 / k], b: [w.x1 / k, w.y1 / k] }));
        cad.say(`${name}: its area on the Model tab (1:${v.scale}). The layout tab goes back to the paper.`); return;
      }
      case 'scale': patchVp(v, { scale: Number(value) }, `scale 1:${value}`); return;
      case 'lock': patchVp(v, isLocked(v) ? { locked: false } : { locked: undefined }, isLocked(v) ? 'unlocked: pan and zoom inside it move its view' : 'locked'); return;
      case 'frame': patchVp(v, { frame: v.frame ? undefined : true }, v.frame ? 'frame on screen only' : 'frame prints'); return;
      case 'clip': clipStart(v.id); return;
      case 'unclip': clipOff(v.id); return;
      case 'layers': cad.setVpSel(v.id); setShowLM(true); return;
      case 'erase': setVps((l) => l.filter((x) => x.id !== v.id), `${name} deleted${vps.length === 1 ? ' (the layout shows the level as worked out again)' : ''}`); cad.setVpSel(null); cad.setMsVp(null); return;
    }
  }
  /** Right-click on a layout of the drawing (its own or one made here): inside a viewport (its index) or on the paper. */
  function filePaperContext(i: number | null, x: number, y: number) {
    if (!paperL) return;
    const r = paperStage.current?.getBoundingClientRect(), at: Pt = [x - (r?.left ?? 0), y - (r?.top ?? 0)];
    const v = i !== null ? paperL.viewports[i] : undefined, mpu = units.factor * 1000;
    ctxObj.current = { fvp: i ?? undefined };
    if (dwgL && i !== null) cad.setVpSel(dvId(i));
    const dv = dwgL && i !== null ? dwgL.viewports[i] : undefined;
    const scale = v && v.h > 0 ? Math.round((v.vh * mpu) / v.h) : undefined;
    setPaperCtx({ at, items: drawingPaperMenu({ inside: !!v, editable: !!dwgL, scale, scales: scalesOf(project), locked: !!dv?.locked, frame: !!dv?.frame, clipped: !!dv?.clip }), head: v ? { icon: 'viewport', title: 'Viewport', detail: scale ? `1:${scale}` : undefined } : undefined });
  }
  /** An entry of that menu. */
  function filePaperAct(a: string) {
    const { action, value } = argOf(a), i = ctxObj.current?.fvp, v = paperL && i !== undefined ? paperL.viewports[i] : undefined;
    if (action === 'cmd' && value) { run(value); return; }
    const tab = dwgL ? { id: drawingLayoutId(dwgL.name), name: dwgL.name, title: '' } : undefined;
    if (action === 'rename' && tab) { drawingTabActs.rename(tab); return; }
    if (action === 'copy' && tab) { drawingTabActs.copy(tab); return; }
    if (action === 'delete' && tab) { drawingTabActs.remove(tab); return; }
    if (!v || !(v.h > 0)) return;
    if (dwgL && i !== undefined) {
      if (action === 'ms') { dvWorkIn(i); return; }
      if (action === 'lock') { dvLock(i); return; }
      if (action === 'frame') { dvFrame(i); return; }
      if (action === 'clip') { clipStart(dvId(i)); return; }
      if (action === 'unclip') { clipOff(dvId(i)); return; }
      if (action === 'erase') { dvErase(i); return; }
    }
    if (action === 'max') {
      const vw = (v.vh * v.w) / v.h;
      cad.setLayout(null);
      setTimeout(() => zoomTo({ kind: 'window', a: [v.cx - vw / 2, v.cy - v.vh / 2], b: [v.cx + vw / 2, v.cy + v.vh / 2] }));
      cad.say(`${paperL!.name}: the viewport's area on the Model tab.`); return;
    }
    if (action === 'scale' && dwgL && i !== undefined) dvScaleTo(i, Number(value));
  }
  /** Right-click on a layout's paper (a viewport's id when inside one), at the screen point. */
  function paperContext(id: string | null, x: number, y: number) {
    if (!sheetL) return;
    const r = paperStage.current?.getBoundingClientRect(), at: Pt = [x - (r?.left ?? 0), y - (r?.top ?? 0)];
    const v = id ? vps.find((q) => q.id === id) : undefined;
    if (v) { cad.setVpSel(v.id); ctxObj.current = { vp: v.id }; setPaperCtx({ at, items: viewportMenu(v, scalesOf(project), showProps), head: viewportHead(v) }); return; }
    ctxObj.current = null; setPaperCtx({ at, items: paperMenu({ status: sheetL.status }) });
  }
  /** A right-click menu entry picked: its command typed, or the page action. */
  function ctxPick(x: CtxItem) {
    setPromptMenu(null);
    if (x.cmd) { run(x.cmd); return; }
    const a = x.arg ?? '';
    switch (x.act) {
      case 'repeat': { const r = recent[Number(a)]; if (r) repeat(r); return; }
      case 'properties': setShowProps((v) => !v); return;
      case 'sk': { const { action, value } = argOf(a); editSketch(action as SketchEdit, value); return; }
      case 'enter': run(''); return;
      case 'cancel': cancel(); return;
      case 'option': case 'input': run(a); return;
      case 'snap': {
        const m = a as OsnapMode | 'none';
        setSnapOnce(m);
        cad.say(m === 'none' ? 'No snap for the next point.' : `${SNAP_OVERRIDES.find((q) => q.mode === m)?.label ?? m} snap for the next point.`);
        return;
      }
      case 'deselect': setPicked([]); cad.setSelected(null); setResult(null); return;
      case 'dev': { const d = devArg(a); deviceAct(d.edit, d.value); return; }
      case 'room': roomAct(a); return;
      case 'dw': void dwAct(a); return;
      case 'xref': xrefAct(a); return;
      case 'vp': case 'paper': layoutAct(x.act, a); return;
      case 'grip': gripAct(a); return;
      case 'fpaper': filePaperAct(a); return;
    }
  }
  const fileOf = () => view?.file ?? '';
  /** The project with a drawn item replaced by what an edit made of it: the first keeps its ID, the rest are added. */
  const replaced = (p: Project, it: SketchItem, items: Omit<SketchItem, 'id'>[]) => {
    if (!items.length) return removeSketch(p, fileOf(), it.id);
    let next = updateSketch(p, fileOf(), { ...items[0], id: it.id } as SketchItem);
    for (const x of items.slice(1)) next = addSketch(next, fileOf(), x).project;
    return next;
  };
  const added = (p: Project, items: Omit<SketchItem, 'id'>[]) => items.reduce((q, x) => addSketch(q, fileOf(), x).project, p);
  const failed = (r: Edit, cmd: string) => { if (r.error) cad.say(`${cmd}  ${r.error}`); return !!r.error; };
  /** An edit from the toolbar, the menu or the side panel, on the drawn objects picked. */
  function editSketch(e: SketchEdit, arg?: string) {
    const sks = pickedSk, one = sks.length === 1 && !pickedItems.length ? sks[0] : undefined;
    if (e === 'filter' && arg) {
      if (arg === 'devices') pick(pickedItems); else if (arg === 'drawn') pick([], sks); else pick([], sks.filter((it) => kindOf(it) === arg));
      return;
    }
    // Objects of the opened drawing picked: a tool takes them over as it starts; a change of them takes them over first, then runs.
    if (pickedDw.length && !NO_TAKE_OVER.includes(e)) {
      if (TOOL_EDITS.includes(e)) { cad.setTool(e === 'jointool' ? 'join' : e as CadTool); return; }
      void takeOver(e.toUpperCase(), pickedDw, !WHOLE_EDITS.includes(e)).then((r) => { if (r) { pendingEdit.current = { e, arg, cmd: e.toUpperCase() }; setEditTick((n) => n + 1); } });
      return;
    }
    if (e === 'width' && one?.tray && arg) { change(updateSketch(project, fileOf(), { ...one, tray: { ...one.tray, widthMm: Number(arg) } }), `Cable tray ${arg} mm · ⌘Z to undo`); return; }
    if (e === 'clipboard') { if (arg) run(arg === 'cut' ? 'CUTCLIP' : arg === 'copy' ? 'COPYCLIP' : arg === 'copybase' ? 'COPYBASE' : arg === 'paste' ? 'PASTECLIP' : 'PASTEORIG'); return; }
    if (e === 'props') { setShowProps(true); return; }
    if (e === 'repeat') { if (recent[0]) repeat(recent[0]); return; }
    if (e === 'edtext') { if (one) startTextEdit(one); return; }
    if (e === 'ntwidth') { if (one?.kind === 'mtext') { setMtAsk({ step: 'ntwidth', id: one.id }); cad.say(`MTEXT  Width (m) <${toM(noteBox(one).w).toFixed(2)}>:`); input.current?.focus(); } return; }
    if (e === 'edatt') { if (one?.kind === 'insert') startTextEdit(one); return; }
    if (e === 'bedit') { if (one?.kind === 'insert') blockEdit(one.block); return; }
    if (e === 'refedit') { if (one?.kind === 'insert') refEdit(); return; }
    if (e === 'blkreplace' || e === 'blkreset' || e === 'blkexplode' || e === 'blkcount') { if (one?.kind === 'insert') blockMenuEdit(e, one, arg); return; }
    if (e === 'find') { run('FIND'); return; }
    if (e === 'dtagupd') { dtagUpdateNow(new Set(sks.filter((x) => x.dtag).map((x) => x.id))); return; }
    if (e === 'dtagdev') {
      const d = one?.dtag ? placed.find((x) => x.key === one.dtag!.key) : undefined;
      if (d) { pick([d]); cad.say(`DTAG  ${d.label}${d.detail ? ` · ${d.detail.split(' · ')[0]}` : ''} selected`); } else cad.say('DTAG  This tag\'s device is no longer on the plan.');
      return;
    }
    if (e === 'hedit' || e === 'horigin') { if (one?.hatch) startHatchEdit([one], e === 'horigin' ? 'origin' : null); return; }
    if (e === 'hislands') { if (one?.hatch && one.holes?.length) { const { holes: _h, ...rest } = one; change(updateSketch(project, fileOf(), { ...rest, ...(one.assoc?.length ? { assoc: one.assoc.slice(0, 1) } : {}) }), 'HATCH  Islands removed · ⌘Z to undo'); } return; }
    if (e === 'jointool') { cad.setTool('join'); return; }
    if (e === 'txjust' || e === 'txheight' || e === 'txcase' || e === 'txframe' || e === 'txmask' || e === 'dimstyle' || e === 'dimprec' || e === 'dimpos' || e === 'dimreset'
      || e === 'hscale' || e === 'hangle' || e === 'hboundary' || e === 'plclose' || e === 'explode1' || e === 'roomfrom' || e === 'tocable') { if (one) drawnEdit(e, one, arg); return; }
    if (e === 'selblock') { if (one?.kind === 'insert') { pick([], sketch.filter((it) => it.kind === 'insert' && it.block === one.block)); cad.say(`SELECT  Every "${one.block}" block picked`); } return; }
    if (e === 'mkblock') { openBlockDialog(); return; }
    if (e === 'draworder') { const mode = arg as DrMode | undefined; if (!mode) return; if (mode === 'front' || mode === 'back') applyDrawOrder(mode); else { setDrMode(mode); cad.setTool('draworder'); } return; }
    if (e === 'ntjust') { const j = arg ? parseAttach(arg) : undefined; if (one?.kind === 'mtext' && j) change(updateSketch(project, fileOf(), noteAttached(one, j)), `MTEXT  Note justified ${attachLabel(j).toLowerCase()} · ⌘Z to undo`); return; }
    if (e === 'similar') { run('SELECTSIMILAR'); return; }
    if (e === 'qselect') { run('QSELECT'); return; }
    if (e === 'isolate') { run(arg === 'hide' ? 'HIDEOBJECTS' : arg === 'end' ? 'UNISOLATEOBJECTS' : 'ISOLATEOBJECTS'); return; }
    if (e === 'deselect') { setPicked([]); cad.setSelected(null); setResult(null); return; }
    if (e === 'addsel') { run('ADDSELECTED'); return; }
    if (e === 'qmeasure') { run('QUICKMEASURE'); return; }
    if (e === 'count') { run('COUNT'); return; }
    if (e === 'traysize' || e === 'traycables' || e === 'trayfill' || e === 'reverse' || e === 'trace' || e === 'routesld') { if (one) routeEdit(e, one); return; }
    if (e === 'erase') { removeSelected(); return; }
    if (e === 'join') { applyJoin(); return; }
    if (e === 'filter' || e === 'width') return;
    if ((e === 'offset' || e === 'fillet' || e === 'chamfer') && one) preset.current = { id: one.id, at: gripsOf(one).find((g) => g.kind === 'mid')?.at ?? one.pts[0] };
    cad.setTool(e);
  }
  /** The LV tools of a cable tray or cable route picked (its right-click menu). */
  function routeEdit(e: 'traysize' | 'traycables' | 'trayfill' | 'reverse' | 'trace' | 'routesld', it: SketchItem) {
    if (e === 'reverse') {
      change(updateSketch(project, fileOf(), { ...it, pts: [...it.pts].reverse() }), `${it.tray ? 'Cable tray' : it.cable ? 'Cable route' : kindOf(it)} reversed · ⌘Z to undo`); return;
    }
    const f = it.cable ? project.feeders.find((x) => x.id === it.cable!.feederId) : undefined;
    if (e === 'trace' || e === 'routesld') {
      if (!f) { cad.say(`TRACE  The circuit ${it.cable?.feederId ?? ''} is not in the project.`); return; }
      if (e === 'routesld') { onShow?.({ to: 'sld', feeder: f.id, board: f.boardId }); cad.say(`SLD: ${circuitLabel(project, f).split(' · ')[0]}`); return; }
      const on = shownPlaced.filter((d) => feederOfDev(d) === f.id || (d.what === 'board' && (d.id === f.boardId || d.id === f.feedsBoardId)));
      pick(on, [it]); cad.say(`TRACE  ${circuitLabel(project, f)}: ${on.length} device${on.length === 1 ? '' : 's'} and boards on this level`); return;
    }
    const tray = it.tray!, plan = trayPlanOf(project), route = tray.route ? plan.routes.find((r) => r.name.toLowerCase() === tray.route!.toLowerCase()) : undefined;
    if (!route) { cad.say('TRAY  This tray is on no route: choose its route in Properties first (the route\'s cables size it).'); return; }
    const auto = sizeRoute(project, plan, { ...route, widthMm: undefined });
    if (e === 'traycables') {
      const lines = auto.lines.filter((l) => !l.ecc);
      cad.say(lines.length ? `CABLES  Route ${route.name}: ${lines.length} cable${lines.length === 1 ? '' : 's'} — ${lines.slice(0, 6).map((l) => `${l.from} → ${l.to} ${l.description}`).join('; ')}${lines.length > 6 ? `; and ${lines.length - 6} more` : ''}` : `CABLES  Route ${route.name}: no cables on it yet (Cable tray page, or Update schedules).`);
      return;
    }
    if (!auto.cableCount) { cad.say(`TRAY  Route ${route.name} has no cables yet: nothing to size it from.`); return; }
    if (e === 'traysize') {
      if (auto.autoWidthMm === tray.widthMm) { cad.say(`TRAY  ${tray.widthMm} mm is already the size the cables of route ${route.name} need.`); return; }
      change(updateSketch(project, fileOf(), { ...it, tray: { ...tray, widthMm: auto.autoWidthMm } }), `TRAY  Route ${route.name}: ${auto.cableCount} cables need ${auto.autoWidthMm} mm${auto.autoTiers > 1 ? ` in ${auto.autoTiers} tiers` : ''} (was ${tray.widthMm} mm) · ⌘Z to undo`);
      return;
    }
    const drawn = sizeRoute(project, plan, { ...route, widthMm: tray.widthMm });
    cad.say(trayCheckLine(tray.widthMm, drawn.fillPctActual, routeSettings(plan, route).fillPct, auto.autoWidthMm));
  }
  /** A block drawn here, from its right-click menu: replaced by another block (the attribute values it shares kept),
   * its attributes back to the definition's, exploded, or its inserts counted. */
  function blockMenuEdit(e: 'blkreplace' | 'blkreset' | 'blkexplode' | 'blkcount', it: SketchItem, arg?: string) {
    const name = it.block ?? '';
    if (e === 'blkcount') {
      const n = shownSketch.filter((x) => x.kind === 'insert' && x.block?.toLowerCase() === name.toLowerCase()).length;
      cad.say(`COUNT  "${name}": ${n} in this drawing`); return;
    }
    if (e === 'blkexplode') {
      const r = explode(it, defs);
      if (!failed(r, 'EXPLODE')) change(replaced(project, it, r.items!), `EXPLODE  "${name}": ${r.items!.length} objects · ⌘Z to undo`);
      return;
    }
    if (e === 'blkreset') {
      if (!it.attrs && !it.attrAt) { cad.say(`ATTRIBUTES  "${name}" already shows its block's default values.`); return; }
      const { attrs: _attrs, attrAt: _attrAt, ...rest } = it;
      change(updateSketch(project, fileOf(), rest as SketchItem), `ATTRIBUTES  "${name}": back to the block's default values · ⌘Z to undo`); return;
    }
    const def = arg ? blockByName(arg) : undefined;
    if (!def) { cad.say('REPLACE  That block is not in this drawing.'); return; }
    const tags = new Set(attdefsOf(def).map((a) => a.tag!.toUpperCase()));
    const kept = Object.fromEntries(Object.entries(it.attrs ?? {}).filter(([t]) => tags.has(t.toUpperCase())));
    const keptAt = Object.fromEntries(Object.entries(it.attrAt ?? {}).filter(([t]) => tags.has(t.toUpperCase())));
    const { attrs: _old, attrAt: _oldAt, ...rest } = it;
    let next = blockDefOf(defs, def.name) ? project : withBlockDef(project, fileOf(), def);
    next = updateSketch(next, fileOf(), { ...rest, block: def.name, ...(Object.keys(kept).length ? { attrs: kept } : {}), ...(Object.keys(keptAt).length ? { attrAt: keptAt } : {}) } as SketchItem);
    change(next, `REPLACE  "${name}" → "${def.name}"${Object.keys(kept).length ? `, ${Object.keys(kept).length} attribute value${Object.keys(kept).length === 1 ? '' : 's'} kept` : ''} · ⌘Z to undo`);
  }
  /** A text, dimension, hatch, polyline or line picked, from its right-click menu (phase 4): one undo step each. */
  function drawnEdit(e: 'txjust' | 'txheight' | 'txcase' | 'txframe' | 'txmask' | 'dimstyle' | 'dimprec' | 'dimpos' | 'dimreset' | 'hscale' | 'hangle' | 'hboundary' | 'plclose' | 'explode1' | 'roomfrom' | 'tocable', it: SketchItem, arg?: string) {
    const k = unitsPerPaperMm(anno, units.factor), put = (next: SketchItem, what: string) => change(updateSketch(project, fileOf(), next), `${what} · ⌘Z to undo`);
    const baseLook = () => it.look ?? lookOf(currentDimStyle(project), k);
    switch (e) {
      case 'txjust': { const j = arg ? parseJust(arg) : undefined; if (j) put(rejustified(it, j), `TJUST  Text justified ${justLabel(j).toLowerCase()}`); return; }
      case 'txheight': { const mm = Number(arg); if (mm > 0) put(withTextHeight(it, mm * k), `TXTHEIGHT  Text ${mm} mm on paper`); return; }
      case 'txcase': if (it.text && arg) put(unlinkIfEdited(it, { ...it, text: cased(it.text, arg as CaseMode) }), `TCASE  ${arg} case`); return;
      case 'txframe': { const { frame: _f, ...rest } = it; put(arg && arg !== 'none' ? { ...rest, frame: arg as SketchItem['frame'] } : rest as SketchItem, arg && arg !== 'none' ? `TFRAME  ${arg} frame` : 'TFRAME  Frame taken off'); return; }
      case 'txmask': { const { mask: _m, ...rest } = it; put(it.mask ? rest as SketchItem : { ...rest, mask: true }, it.mask ? 'TMASK  Text unmasked' : 'TMASK  Text masked'); return; }
      case 'dimreset': { const { text: _t, ...rest } = it; put(rest as SketchItem, 'DIM  Text override removed: the measurement shows'); return; }
      case 'dimprec': put({ ...it, look: { ...baseLook(), decimals: Number(arg) } }, `DIM  Precision ${Number(arg) ? `0.${'0'.repeat(Number(arg))}` : '0'}`); return;
      case 'dimpos': {
        const b = baseLook(), { textPos: _p, gap: _g, ...rest } = b;
        put({ ...it, look: arg === 'outside' ? rest : { ...rest, textPos: arg as 'above' | 'centered' | 'below', gap: b.gap ?? currentDimStyle(project).gapMm * k } }, `DIM  Text ${arg === 'centered' ? 'centred' : arg}`); return;
      }
      case 'dimstyle': {
        const [next] = arg ? restyledDims(project, [it], arg, k, units.factor) ?? [] : [];
        if (next) put(next, `DIM  Style "${next.dimStyle ?? STANDARD}"`);
        return;
      }
      case 'hscale': if (it.hatch) put({ ...it, hatch: { ...it.hatch, scale: +(it.hatch.scale * Number(arg)).toPrecision(6) } }, `HATCH  Scale ${+(it.hatch.scale * Number(arg)).toPrecision(6)}`); return;
      case 'hangle': if (it.hatch) put({ ...it, hatch: { ...it.hatch, angle: Number(arg) } }, `HATCH  Angle ${arg}°`); return;
      case 'hboundary': {
        // The outline and each island drawn as closed polylines (a circle stays a circle) on the hatch's layer; the hatch
        // follows them from now on.
        const { id: _id, hatch: _h, holes: _o, assoc: _a, ...base } = it;
        let next = project;
        const ids: string[] = [], add = (item: Omit<SketchItem, 'id'>) => { const r = addSketch(next, fileOf(), item); next = r.project; ids.push(r.id); };
        add(it.kind === 'circle' ? base : { ...base, kind: 'pline', closed: true });
        for (const h of it.holes ?? []) add({ layer: it.layer, kind: 'pline', pts: h, closed: true, ...(it.color ? { color: it.color } : {}), ...(it.lt ? { lt: it.lt } : {}), ...(it.lw !== undefined ? { lw: it.lw } : {}) });
        change(updateSketch(next, fileOf(), { ...it, assoc: ids }), `HATCH  Its boundary drawn as ${ids.length} closed polyline${ids.length === 1 ? '' : 's'}; the hatch is associative with ${ids.length === 1 ? 'it' : 'them'} · ⌘Z to undo`);
        return;
      }
      case 'plclose': put(closedToggled(it), it.closed ? 'PEDIT  Polyline opened' : 'PEDIT  Polyline closed'); return;
      case 'explode1': { const r = explode(it, defs); if (!failed(r, 'EXPLODE')) change(replaced(project, it, r.items!), `EXPLODE  ${r.items!.length} lines · ⌘Z to undo`); return; }
      case 'roomfrom': {
        const { area } = areaOf(it.pts);
        setResult({ kind: 'area', points: it.pts, how: 'room', name: nameInside(it.pts) });
        cad.say(`Room area = ${m2(toM2(area))} — add it as a room in the panel on the right`); return;
      }
      case 'tocable': {
        const f = project.feeders.find((x) => x.id === cad.cableFeeder);
        if (!f) { cad.setTool('cable'); setTimeout(() => cad.say('ROUTE  Choose the cable in the panel on the right, then right-click the polyline again: Convert to cable route.')); return; }
        put({ ...it, kind: 'pline', layer: CABLE_LAYER, cable: { feederId: f.id } }, `Cable route of ${cableLabel(project, f)}: ${m(toM(pathLength(it.pts)))}`); return;
      }
    }
  }
  /** A grip right-clicked (phase 4): Move, Copy, Rotate or Mirror from it, or a vertex added, removed, or the polyline closed. */
  function gripAct(a: string) {
    const { action, value } = argOf(a), it = hotGrip ? srcAll.find((x) => x.id === hotGrip.id) : selSketch, i = Number(value);
    if (!it) return;
    const g = gripsOf(it, defsAll, attDisp)[i];
    if (!g) return;
    if (action === 'move' || action === 'copy' || action === 'rotate' || action === 'mirror') {
      pointsNext.current = [g.at]; cad.setTool(action);
      setTimeout(() => cad.say(action === 'rotate' ? rotatePrompt(null, true) : action === 'mirror' ? 'MIRROR  Through the grip. Specify second point of the mirror line:' : `${action.toUpperCase()}  From the grip. Specify second point:`)); return;
    }
    const next = action === 'add' ? withVertexAdded(it, i) : action === 'remove' ? withVertexRemoved(it, i) : closedToggled(it);
    if (next === it) return;
    const said = `${action === 'add' ? 'GRIP  Vertex added' : action === 'remove' ? 'GRIP  Vertex removed' : it.closed ? 'PEDIT  Polyline opened' : 'PEDIT  Polyline closed'} · ⌘Z to undo`;
    if (standInHandle(it.id)) changeStandIns([next], said); else change(updateSketch(project, fileOf(), next), said);
  }
  /** REFEDIT: the block picked taken apart where it stands, to edit among the drawing's objects. */
  function refEdit() {
    if (!view) { cad.say('REFEDIT  Open a drawing first.'); return; }
    if (blockEditorOf(view.file)) { cad.say('REFEDIT  Not in the block editor: BSAVE and BCLOSE it, or edit the block there.'); return; }
    const one = pickedSk.length === 1 && !pickedItems.length && pickedSk[0].kind === 'insert' ? pickedSk[0] : selSketch?.kind === 'insert' ? selSketch : undefined;
    if (!one) { cad.say(re ? `REFEDIT  "${re.insert.block}" is being edited in place: REFCLOSE saves or discards it.` : 'REFEDIT  Pick one block drawn here, then REFEDIT (or right-click it: Edit block in place).'); return; }
    const r = startRefEdit(project, view.file, one.id);
    if ('error' in r) { cad.say(r.error); return; }
    pick([]);
    change(r.project, `REFEDIT  Editing "${r.block}" in place: its ${r.n} object${r.n === 1 ? '' : 's'} picked out, the rest faded and locked. Draw, erase or change them; REFCLOSE saves them back into the block or discards them`);
  }
  /** REFCLOSE: the edit in place ended, saved into the block or discarded (asked when not said). */
  function refClose(save?: boolean) {
    if (!re && !project.cadRefEdit) { cad.say('REFCLOSE  No block is being edited in place (REFEDIT starts it).'); return; }
    if (save === undefined) { setReClose(true); cad.say(`REFCLOSE  Save the changes to "${project.cadRefEdit!.insert.block}"? [Save/Discard/Cancel] <Save>:`); input.current?.focus(); return; }
    const r = closeRefEdit(project, save);
    if ('error' in r) { cad.say(r.error); return; }
    pick([]);
    change(r.project, `${r.message} · ⌘Z to undo`);
  }
  /** BEDIT: a block of this drawing opened in the block editor (its tab, if open already, shown). */
  function blockEdit(name?: string) {
    if (!view) { cad.say('BEDIT  Open a drawing first.'); return; }
    if (blockEditorOf(view.file)) { cad.say('BEDIT  This is the block editor: BSAVE saves the block, BCLOSE closes it.'); return; }
    if (project.cadRefEdit) { cad.say(`BEDIT  "${project.cadRefEdit.insert.block}" is being edited in place: REFCLOSE first (Save or Discard).`); return; }
    const one = pickedSk.length === 1 && !pickedItems.length && pickedSk[0].kind === 'insert' ? pickedSk[0] : undefined;
    const want = name?.trim() || one?.block;
    if (!want) { cad.say(defs.length ? `BEDIT  Pick a block, or type BEDIT and its name: ${defs.slice(0, 8).map((d) => d.name).join(', ')}${defs.length > 8 ? ', …' : ''}` : 'BEDIT  This drawing has no blocks of its own yet: make one with BLOCK (an architect\'s block: Copy as a block of this drawing first).'); return; }
    const r = openBlockEditor(project, view.file, want, view.info.units);
    if (!r) { cad.say(`BEDIT  No block "${want}" in this drawing.`); return; }
    const tab = cad.tabOf(r.file);
    if (tab) { cad.show(tab); return; }
    change(r.project, `BEDIT  "${r.def.name}" open in the block editor: ${r.def.items.length} object${r.def.items.length === 1 ? '' : 's'}, base point at 0, 0 · BSAVE saves it into ${view.file}, BCLOSE closes`);
    void load(() => openDrawing(r.file, new TextEncoder().encode(r.dxf)));
  }
  /** BSAVE: the block editor's objects into the block. */
  function blockSave(): boolean {
    if (!view) return false;
    const r = saveBlockEditor(project, view.file);
    if (r.changed) change(r.project, `${r.message} · ⌘Z to undo`); else cad.say(r.message);
    return r.changed;
  }
  /** ATTSYNC: update every placed insert of `name` to its current attribute definitions (one undo step). */
  function runAttSync(name: string): boolean {
    if (!view) { cad.say('ATTSYNC  Open a drawing first.'); return false; }
    const r = syncBlockAttributes(sketch, defs, name);
    if (r.changed) change(withSketchItems(project, view.file, r.items), `${r.message} · ⌘Z to undo`);
    else cad.say(r.message);
    return !!r.def;
  }
  /** BSAVEAS: save the block editor's objects as a new block under a new name, leaving the original unchanged. */
  function blockSaveAs(name?: string): boolean {
    const be = view ? blockEditorOf(view.file) : undefined;
    if (!view || !be) { cad.say('BSAVEAS  Not in the block editor (BEDIT opens a block in it).'); return false; }
    if (name === undefined) { setBsaveAsAsk(true); cad.say('BSAVEAS  New block name:'); input.current?.focus(); return false; }
    const hostView = cad.tabOf(be.host);
    const hostArch = hostView ? [...new Set(hostView.blocks().map((b) => b.block))] : [];
    const r = saveBlockAs(project, be.host, view.file, be.name, name, sketch, hostArch);
    if (r.saved) { setBsaveAsAsk(false); change(r.project, `${r.message} · ⌘Z to undo`); }
    else cad.say(bsaveAsAsk ? `${r.message} New block name:` : r.message);
    return r.saved;
  }
  /** BCLOSE: the block editor closed, its copies taken out of the project (saved first, or not, when asked). */
  function blockClose(save?: boolean) {
    if (!view) return;
    const be = blockEditorOf(view.file);
    if (!be) { cad.say('BCLOSE  Not in the block editor (BEDIT opens a block in it).'); return; }
    if (save === undefined && blockEditorChanged(project, view.file)) { setBeClose(true); cad.say(`BCLOSE  Save the changes to "${be.name}"? [Yes/No/Cancel] <Yes>:`); input.current?.focus(); return; }
    const saved = save ? saveBlockEditor(project, view.file) : undefined;
    const next = closeBlockEditor(saved?.project ?? project, view.file), editor = view, host = cad.tabOf(be.host);
    change(next, saved ? `${saved.message} · block editor closed · ⌘Z to undo` : `BCLOSE  Block editor of "${be.name}" closed${save === false ? ', changes not saved' : ''}`);
    closeNow([editor]);
    if (host) cad.show(host);
  }
  /** A block by name: one of the drawing's, else one inserted lately (added to the drawing when placed). */
  const blockByName = (name: string): CadBlockDef | undefined => blockDefOf(defs, name.trim()) ?? recentBlocks.find((d) => d.name.toLowerCase() === name.trim().toLowerCase());
  /** INSERT: the block chosen (in the palette, by name, or from Insert's arrow) waits at the cursor for its insertion point. */
  function startInsert(def: CadBlockDef) {
    if (!view) { cad.say('INSERT  Open a drawing first.'); return; }
    setInsBlock(def); setInsAsk(null);
    if (tool === 'insert') cad.say(PROMPT.insert); else cad.setTool('insert');
  }
  /** The block placed: into the drawing's blocks when it is not there yet, then one insert at the point (or, with
   * Explode ticked, its objects), one undo step; Recent remembers it. Repeat placement keeps the tool. */
  function placeInsert(def: CadBlockDef, at: Pt) {
    // A block with attributes: each prompt first (on the command line, or in a dialog as Options has it).
    const asked = insSet.explode ? [] : askedAttdefs(def);
    if (asked.length) {
      if (draft.attDialog) { setAttPend({ def, at, asked, i: 0, values: {}, dialog: true }); return; }
      setAttPend({ def, at, asked, i: 0, values: {}, dialog: false }); cad.say(`INSERT  ${asked[0].prompt || asked[0].tag} <${asked[0].text ?? ''}>:`); input.current?.focus(); return;
    }
    finishInsert(def, at, {});
  }
  /** The block placed with its attribute values. */
  function finishInsert(def: CadBlockDef, at: Pt, attrs: Record<string, string>) {
    const known = blockDefOf(defs, def.name), allDefs = known ? defs : [...defs, def];
    let next = known ? project : withBlockDef(project, fileOf(), def);
    const ins: SketchItem = { id: '_', kind: 'insert', layer: curLayer, pts: [at], block: def.name, ...(insSet.scale !== 1 ? { sc: insSet.scale } : {}), ...(insSet.rot ? { rot: (insSet.rot * Math.PI) / 180 } : {}), ...(Object.keys(attrs).length ? { attrs } : {}), ...newProps };
    if (insSet.explode) for (const it of explodeInsert(ins, allDefs)) next = addSketch(next, fileOf(), it).project;
    else { const { id: _id, ...rest } = ins; next = addSketch(next, fileOf(), rest).project; }
    change(next, `INSERT  "${def.name}"${insSet.explode ? ', exploded,' : ''} at ${m(toM(at[0]))}, ${m(toM(at[1]))} · ⌘Z to undo`);
    setRecentBlocks((r) => pushRecentBlock(def, r));
    if (insSet.repeat) cad.say(PROMPT.insert); else { setInsBlock(null); cad.setTool('none'); }
  }
  /** One of the architect's blocks, as a block of the app's own: what the engine explodes an insert of it into. */
  async function insertArchBlock(name: string) {
    if (!view) return;
    const ins = view.blocks().find((b) => b.block === name);
    if (!ins) { cad.say(`INSERT  No insert of "${name}" to copy in the drawing.`); return; }
    try {
      const { pieces } = await explodeObjects(view, [ins.handle]);
      const list = pieces[ins.handle] ?? Object.values(pieces).flat();
      if (!list.length) { cad.say(`INSERT  "${name}" has nothing the app can draw.`); return; }
      // A block the app's insert shows exactly: the same definition as when the block is taken over, base point and attributes kept.
      const info = (await blockInsertsOf(view, [ins.handle]).catch(() => ({} as Record<string, BlockInfo>)))[ins.handle.toUpperCase()];
      const exact = info ? blockStandIn(ins.handle, info, blockDefsOf(project, view.file), view.info.units, project.cadLinetypes)?.def : undefined;
      startInsert(exact ?? defFromPieces(name, list, undefined, view.info.units));
    } catch (e) { cad.say(`INSERT  ${e instanceof Error ? e.message : String(e)}`); }
  }
  /** A drawing file of the library as one block named after it. */
  async function insertLibraryFile(f: LibraryFile) {
    try {
      const bytes = f.blob ? new Uint8Array(await f.blob.arrayBuffer()) : f.path ? (await window.lvds?.cadFile?.readBytes?.(f.path))?.bytes : undefined;
      if (!bytes) { cad.say(`INSERT  ${f.file} could not be read.`); return; }
      startInsert(defFromGeometry(blockNameFromFile(f.file), await readRefGeometry(f.file, bytes), drawingBaseOverrideOf(project, f.file)));
    } catch (e) { cad.say(`INSERT  ${f.file}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  /** Folder… on the desktop: a folder of DWG / DXF files, remembered on this computer. */
  async function chooseLibraryFolder() {
    const r = await window.lvds?.cadFile?.chooseBlockFolder?.();
    if (!r) return;
    setLibrary({ folder: r.folder, files: r.files });
    try { localStorage.setItem(LIB_KEY, r.folder); } catch { /* not kept */ }
  }
  /** A block dragged from the palette and dropped on the drawing. */
  function dropBlock(at: Pt, name: string) { const def = blockByName(name); if (def) { setInsBlock(def); placeInsert(def, at); } }
  /** BLOCK (B, Make block… on the right-click menu): the Block definition dialog, with the drawn objects picked as its
   * objects and the lowest left corner of their points as the base point to start from. */
  function openBlockDialog() {
    if (!view) { cad.say('BLOCK  Open a drawing first.'); return; }
    const items = pickedSk.filter(blockable), pts = items.flatMap((it) => it.pts);
    setBlockDlg({ name: '', base: ((bx) => (bx ? [bx[0], bx[1]] : null))(boxOf(pts)), ids: items.map((it) => it.id), mode: 'convert', description: '' });
    cad.say(`BLOCK  Block definition${items.length ? `: ${picks(items.length)}` : ''}`);
  }
  /** The block defined from the objects (trays and cable routes left out), the objects then kept, replaced by one insert
   * at the base point, or taken away: one undo step. */
  function applyBlock(name: string, base: Pt, ids: string[], mode: BlockDraft['mode'], description: string) {
    const items = sketch.filter((it) => ids.includes(it.id) && blockable(it));
    if (!items.length) { cad.say('BLOCK  Nothing to make a block of: trays and cable routes stay as they are.'); return; }
    const def = defineBlock(name, items, base, { units: view?.info.units, ...(description.trim() ? { description: description.trim() } : {}) });
    let next = withBlockDef(project, fileOf(), def);
    if (mode !== 'retain') for (const it of items) next = removeSketch(next, fileOf(), it.id);
    if (mode === 'convert') next = addSketch(next, fileOf(), { kind: 'insert', layer: curLayer, pts: [base], block: def.name }).project;
    change(next, `BLOCK  "${def.name}" defined from ${picks(items.length).replace(' selected', '')}${mode === 'convert' ? ' and inserted' : mode === 'delete' ? ', the objects removed' : ''} · ⌘Z to undo`);
    setBlockDlg(null); setBlk(null); pick([], []); cad.setTool('none');
  }
  /** DRAWORDER: the drawn objects picked to the front, the back, or just above or under the reference object; the list's
   * order is the paint order on the canvas, the sheets and in the DXF / DWG (one undo step). */
  function applyDrawOrder(mode: DrMode, ref?: SketchItem) {
    const ids = drTargets().map((it) => it.id), n = ids.length, what = `${n} object${n === 1 ? '' : 's'}`;
    const next = mode === 'front' ? toFront(sketch, ids) : mode === 'back' ? toBack(sketch, ids) : ref ? (mode === 'above' ? above : under)(sketch, ids, [ref.id]) : sketch;
    const where = mode === 'front' ? 'in front' : mode === 'back' ? 'at the back' : `${mode} the ${kindOf(ref ?? sketch[0]).toLowerCase()}`;
    if (!n) cad.say('DRAWORDER  Nothing picked.');
    else if (sameOrder(sketch, next)) cad.say(`DRAWORDER  ${what} already ${where}.`);
    else change(withSketchItems(project, fileOf(), next), `DRAWORDER  ${what} ${mode === 'front' ? 'brought to the front' : mode === 'back' ? 'sent to the back' : `put ${where}`} · ⌘Z to undo`);
    setDrMode(null); pick([], []); cad.setTool('none');
  }
  /** The drawn objects DRAWORDER moves: those picked, else the one selected. */
  const drTargets = () => (pickedSk.length ? pickedSk : selSketch ? [selSketch] : []);
  /** TEXTTOFRONT: the texts and notes, dimensions, leaders, or all three, over everything else. */
  function applyTextToFront(which: TextKind) {
    const next = textToFront(sketch, which), name = { text: 'texts', dims: 'dimensions', leaders: 'leaders', all: 'texts, dimensions and leaders' }[which];
    if (sameOrder(sketch, next)) cad.say(`TEXTTOFRONT  The ${name} are in front already.`);
    else change(withSketchItems(project, fileOf(), next), `TEXTTOFRONT  The ${name} brought to the front · ⌘Z to undo`);
    cad.setTool('none');
  }
  /** Join: the drawn objects picked that meet end to end become one. */
  function applyJoin() {
    const r = join(pickedSk, 0.01 / units.factor);
    if (failed(r, 'JOIN')) return;
    const [first, ...rest] = pickedSk.filter((it) => r.joined!.includes(it.id));
    let next = replaced(project, first, r.items!);
    for (const it of rest) next = removeSketch(next, fileOf(), it.id);
    change(next, `JOIN  ${r.joined!.length} objects joined into one polyline${pickedSk.length > r.joined!.length ? ` (${pickedSk.length - r.joined!.length} did not meet the others)` : ''} · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  }
  /** Array: copies of the drawn objects picked (rectangular, or polar round `centre`). */
  function applyArray(centre?: Pt, polar = edSet.polar) {
    const f = units.factor, n = (s: string, d: number) => (Number.isFinite(Number(s)) && s.trim() !== '' ? Number(s) : d);
    const perItem = srcSk.map((it) => (polar ? arrayPolar(it, centre!, n(edSet.n, 6), n(edSet.angle, 360), edSet.rotate) : arrayRect(it, n(edSet.rows, 2), n(edSet.cols, 3), n(edSet.dx, 1) / f, n(edSet.dy, 1) / f)));
    const instances = perItem[0]?.length ?? 0;
    if (!instances || !srcSk.length) { cad.say('ARRAY  Nothing to copy: more rows, columns or items.'); return; }
    const copies: Omit<SketchItem, 'id'>[] = [];
    for (let k = 0; k < instances; k += 1) for (let i = 0; i < srcSk.length; i += 1) if (perItem[i][k]) copies.push(perItem[i][k]);
    const batch = addSketchBatch(project, fileOf(), copies);
    const srcIds = srcSk.map((it) => it.id);
    const pairs = Array.from({ length: instances }, (_, k) => ({ sourceIds: srcIds, copiedIds: batch.ids.slice(k * srcSk.length, (k + 1) * srcSk.length) }));
    const next = withCopiedGroups(withStandDefs(batch.project, srcSk, dwDefs), fileOf(), pairs);
    change(next, `ARRAY  ${copies.length} cop${copies.length === 1 ? 'y' : 'ies'} made · ⌘Z to undo`);
    pick([], []); cad.setTool('none');
  }
  /** Mirror: the drawn objects picked about the line from `a` to `b`, the originals erased or kept. */
  async function applyMirror(a: Pt, b: Pt, erase: boolean) {
    // Originals of the opened drawing kept: copied as they are. Erased: taken over first (one ⌘Z with the mirroring).
    let base = project, src = erase ? pickedSk : [...pickedSk, ...dwLoose];
    if (erase && pickedDw.length) { const t = await takeOver('MIRROR', pickedDw, true); if (!t) return; base = t.next; src = [...pickedSk, ...t.items]; }
    const flipped = src.map((it) => mirrored(it, a, b));
    let next = base;
    if (erase) {
      src.forEach((it, i) => { next = updateSketch(next, fileOf(), { ...flipped[i], id: it.id } as SketchItem); });
    } else {
      const batch = addSketchBatch(next, fileOf(), flipped);
      next = withCopiedGroups(batch.project, fileOf(), [{ sourceIds: pickedSk.map((it) => it.id), copiedIds: batch.ids.slice(0, pickedSk.length) }]);
    }
    change(next, `MIRROR  ${picks(src.length).replace(' selected', '')} mirrored${erase ? '' : ', originals kept'} · ⌘Z to undo`);
    setEdSet({ ...edSet, keep: !erase }); setEdAsk(null);
    setPoints([]); pick([], []); cad.setTool('none');
  }
  /** Scale: the drawn objects picked by a factor about the base point (or copies kept). */
  function applyScale(base: Pt, k: number, copy = false, saveFactor?: string) {
    if (!(k > 0)) { cad.say(`SCALE  The factor must be above 0. ${scalePrompt(edSet.factor, scaleOpt)}`); return; }
    let next: Project;
    if (copy) {
      const batch = addSketchBatch(project, fileOf(), pickedSk.map((it) => { const { id: _id, ...rest } = scaled(it, base, k); return rest; }));
      next = withCopiedGroups(batch.project, fileOf(), [{ sourceIds: pickedSk.map((it) => it.id), copiedIds: batch.ids }]);
    } else next = pickedSk.reduce((q, it) => updateSketch(q, fileOf(), scaled(it, base, k)), project);
    const shown = saveFactor !== undefined ? k : +k.toFixed(4);
    change(next, `SCALE  ${picks(pickedSk.length).replace(' selected', '')} scaled${copy ? ' (copy)' : ''} × ${shown} · ⌘Z to undo`);
    if (saveFactor !== undefined) setEdSet({ ...edSet, factor: saveFactor });
    setEdAsk(null); setScaleOpt(null);
    setPoints([]); pick([], []); cad.setTool('none');
  }
  /** Rotate with one or several objects picked: the drawn ones turn about the base point; the devices move round it, and
   * cameras and speakers also turn by the angle (radians, anticlockwise). With `copy`, originals stay. */
  function applyRotate(base: Pt, a: number, copy = false) {
    const f = units.factor, deg = ((a * 180) / Math.PI).toFixed(2);
    if (!many && selSketch) {
      let next: Project;
      if (copy) {
        const { id: _id, ...rest } = rotated(selSketch, base, a);
        const batch = addSketchBatch(project, fileOf(), [rest]);
        next = withCopiedGroups(batch.project, fileOf(), [{ sourceIds: [selSketch.id], copiedIds: batch.ids }]);
      } else next = updateSketch(project, fileOf(), rotated(selSketch, base, a));
      change(next, `Rotated${copy ? ' (copy)' : ''} ${deg}° · ⌘Z to undo`);
      setPoints([]); setRotOpt(null); cad.setSelected(null); setResult(null); cad.setTool('none'); return;
    }
    let next: Project, count: number;
    if (copy) {
      const r = pickedItems.length && floor ? copyRotateDevices(project, pickedItems, [base[0] * f, base[1] * f], a, floor.ref) : { project, copied: 0 };
      const batch = addSketchBatch(r.project, fileOf(), pickedSk.map((it) => { const { id: _id, ...rest } = rotated(it, base, a); return rest; }));
      next = withCopiedGroups(batch.project, fileOf(), [{ sourceIds: pickedSk.map((it) => it.id), copiedIds: batch.ids }]);
      count = r.copied + pickedSk.length;
    } else {
      next = pickedItems.length && floor ? rotateDevices(project, pickedItems, [base[0] * f, base[1] * f], a, floor.ref) : project;
      for (const it of pickedSk) next = updateSketch(next, fileOf(), rotated(it, base, a));
      count = pickedItems.length + pickedSk.length;
    }
    change(next, `${count} object${count === 1 ? '' : 's'} rotated${copy ? ' (copy)' : ''} ${deg}° · ⌘Z to undo`);
    setPoints([]); setRotOpt(null); cad.setTool('none');
  }
  /** Align: the drawn objects picked moved by the first pair of points and, with a second pair, turned (and, if asked, scaled) onto it. */
  function applyAlign(p: Pt[], scale: boolean) {
    const t = alignOf(p[0], p[1], p[2], p[3], scale);
    if (!t) { cad.say('ALIGN  The two source points, or the two destination points, are the same.'); return; }
    const r2 = (x: number) => String(Math.round(x * 100) / 100 || 0), n = pickedSk.length;
    const deg = ((((t.a * 180) / Math.PI + 180) % 360) + 360) % 360 - 180;
    change(pickedSk.reduce((q, it) => updateSketch(q, fileOf(), aligned(it, p[0], t)), project), `ALIGN  ${n} object${n === 1 ? '' : 's'} aligned${p.length < 4 ? ' (moved)' : `, turned ${r2(deg === -180 ? 180 : deg)}°${scale ? `, scaled ${r2(t.k)}` : ''}`} · ⌘Z to undo`);
    setEdAsk(null); setPoints([]); pick([], []); cad.setTool('none');
  }
  /** A click with an edit tool (drawing units). */
  function editClick(at: Pt, pixel: number, shiftKey: boolean) {
    const sk = hitAt(pickable, at, pickR * pixel), f = units.factor, num = (s: string) => Number(s);
    const cmd = tool.toUpperCase();
    if (PICK_FIRST.includes(tool) && edPhase === 'pick') {
      if (!sk) { cad.say(`${cmd}  Click a drawn object (the architect's drawing is not changed):`); return; }
      const sks = toggleGroupSelection(pickedSk, sk, pickable, groups, groupSelect);
      pick([], sks); cad.say(`${cmd}  ${picks(sks.length)} — Enter when done`); return;
    }
    if (tool === 'draworder' && edPhase === 'points' && (drMode === 'above' || drMode === 'under')) {
      if (!sk) { cad.say(`DRAWORDER  Nothing there. ${DR_REF}`); return; }
      if (drTargets().some((it) => it.id === sk.id)) { cad.say(`DRAWORDER  That is one of the objects picked: click another. ${DR_REF}`); return; }
      applyDrawOrder(drMode, sk); return;
    }
    if (tool === 'talign' && tAsk?.step === 'ref') {
      const mode = tAsk.mode as AlignMode, texts = pickedSk.filter((it) => it.kind === 'text');
      const ref = sk?.kind === 'text' ? alignEdge(sk, mode) : mode === 'top' || mode === 'bottom' ? at[1] : at[0];
      changeTexts('TALIGN', texts.filter((it) => it.id !== sk?.id).map((it) => alignedTo(it, mode, ref)), `lined up ${mode} on ${sk?.kind === 'text' ? `"${sk.text}"` : 'the point'}`); return;
    }
    if (tool === 'tcen' && edPhase === 'points') {
      const texts = pickedSk.filter((it) => it.kind === 'text');
      if (texts.length !== 1) { cad.say(textToolPrompt(tool)); return; }
      if (!points.length) { setPoints([at]); cad.say('TCEN  Specify second point:'); return; }
      const mid: Pt = [(points[0][0] + at[0]) / 2, (points[0][1] + at[1]) / 2];
      setPoints([]); changeTexts('TCEN', [centredAt(texts[0], mid)], 'centred between the points'); return;
    }
    if (tool === 'tcopy' && edPhase === 'points') {
      if (sk?.kind !== 'text') { cad.say('TCOPY  Click a drawn text to copy the words from:'); return; }
      const texts = pickedSk.filter((it) => it.kind === 'text' && it.id !== sk.id);
      changeTexts('TCOPY', texts.map((it) => ({ ...it, text: sk.text })), `given the words "${sk.text}"`); return;
    }
    if (tool === 'trim' || tool === 'extend') {
      if (!sk) { cad.say(`${cmd}  Click a drawn line (the architect's lines are not changed):`); return; }
      const asTrim = (tool === 'trim') !== shiftKey, edges = edgesFor(sketch, sk.id, drawingSegs);
      const r = asTrim ? trim(sk, at, edges) : extend(sk, at, edges);
      if (failed(r, asTrim ? 'TRIM' : 'EXTEND')) return;
      change(replaced(project, sk, r.items!), asTrim ? `TRIM  ${m(toM((r as { cut?: number }).cut ?? 0))} cut off · ⌘Z to undo` : `EXTEND  ${m(toM((r as { gain?: number }).gain ?? 0))} longer · ⌘Z to undo`);
      return;
    }
    if (tool === 'explode') {
      if (!sk) { cad.say('EXPLODE  Click a polyline or rectangle:'); return; }
      const r = explode(sk, defs);
      if (!failed(r, 'EXPLODE')) change(replaced(project, sk, r.items!), `EXPLODE  ${r.items!.length} ${sk.kind === 'mtext' ? 'texts' : sk.kind === 'insert' ? 'objects' : 'lines'} · ⌘Z to undo`);
      return;
    }
    if (tool === 'offset' || tool === 'fillet' || tool === 'chamfer' || tool === 'break') {
      if (!edStep) {
        if (!sk) { cad.say(`${cmd}  Click a drawn object:`); return; }
        setEdStep({ id: sk.id, at }); setEdAsk(null);
        cad.say(tool === 'offset' ? (edSet.through ? 'OFFSET  Specify through point:' : OFFSET_SIDE) : tool === 'break' ? 'BREAK  Specify second break point <split here>:' : `${cmd}  Select second object:`);
        return;
      }
      const first = sketch.find((x) => x.id === edStep.id);
      setEdStep(null);
      if (!first) return;
      if (tool === 'offset') {
        const d = edSet.through ? throughDistance(first, at) : num(edSet.offset) / f;
        const r = offset(first, d, at);
        // On the current layer (where new drawing goes) unless a tray, which stays on its own. With Erase the source
        // itself moves: a cable route stays the route of its circuit, on its layer.
        const items = r.items?.map((x, i) => (edSet.erase && i === 0 && first.cable ? { ...x, cable: first.cable, layer: first.layer }
          : edSet.layer === 'current' && !x.tray ? { ...x, layer: curLayer } : x));
        if (!failed(r, 'OFFSET')) change(edSet.erase ? replaced(project, first, items!) : added(project, items!), `OFFSET  ${first.tray ? `Cable tray ${first.tray.widthMm} mm` : kindOf(first)} ${edSet.erase ? 'moved' : 'copied'} ${m(toM(d))} to the side${edSet.through ? ' (through the point)' : ''} · ⌘Z to undo`);
        cad.say(PROMPT.offset); return;
      }
      if (tool === 'break') {
        const r = breakAt(first, edStep.at, at);
        if (!failed(r, 'BREAK')) change(replaced(project, first, r.items!), `BREAK  ${kindOf(first)} broken · ⌘Z to undo`);
        return;
      }
      if (!sk) { cad.say(`${cmd}  Click the second line:`); setEdStep(edStep); return; }
      const r = tool === 'fillet' ? fillet(first, edStep.at, sk, at, num(edSet.radius) / f) : chamfer(first, edStep.at, sk, at, num(edSet.d1) / f, num(edSet.d2) / f);
      if (failed(r, cmd)) return;
      const [a, b, ...extra] = r.items!;
      // No trim: the lines stay as they are, only the arc (or the chamfer line) is added.
      if (!edSet.trim && !extra.length) { cad.say(`${cmd}  Nothing to add with no trim at 0: set the ${tool === 'fillet' ? 'radius' : 'distances'} first.`); return; }
      change(edSet.trim ? added(replaced(replaced(project, first, [a]), sk, [b]), extra) : added(project, extra), `${cmd}  ${tool === 'fillet' ? (extra.length ? `radius ${m(num(edSet.radius))}` : 'sharp corner') : `${m(num(edSet.d1))} × ${m(num(edSet.d2))}`}${edSet.trim ? '' : ', lines not trimmed'}${r.note ? ` — ${r.note}` : ''} · ⌘Z to undo`);
      return;
    }
    if (tool === 'mirror') {
      if (!points.length) { setPoints([at]); cad.say('MIRROR  Specify second point of the mirror line:'); return; }
      // Then: erase the originals? A click takes the answer in < >, as Enter does.
      if (edAsk === 'erase') { applyMirror(points[0], points[1], !edSet.keep); return; }
      setPoints([points[0], at]); setEdAsk('erase'); cad.say(mirrorAsk(edSet)); return;
    }
    if (tool === 'scale') {
      if (edAsk === 'factor' && points.length) {
        const r = scaleClick(points[0], at, edSet.factor, scaleOpt);
        if (r.kind === 'stay') { setScaleOpt(r.opt); r.messages.forEach((msg) => cad.say(msg)); }
        else if (r.kind === 'apply') applyScale(points[0], r.factor, r.copy, r.saveFactor);
        return;
      }
      setPoints([at]); setEdAsk('factor'); setScaleOpt({ copy: false }); cad.say(scalePrompt(edSet.factor)); return;
    }
    if (tool === 'align') {
      if (edAsk === 'ascale') { applyAlign(points, false); return; }
      const same = (q: Pt) => Math.hypot(at[0] - q[0], at[1] - q[1]) < 1e-9;
      if (points.length === 2 && same(points[0])) { cad.say('ALIGN  The source points are the same: specify the second source point again:'); return; }
      if (points.length === 3 && same(points[1])) { cad.say('ALIGN  The destination points are the same: specify the second destination point again:'); return; }
      const next = [...points, at];
      setPoints(next);
      if (next.length === 4) { setEdAsk('ascale'); cad.say(ALIGN_ASK); } else cad.say(ALIGN_SAY[next.length]);
      return;
    }
    if (tool === 'array') {
      if (edAsk === 'type') { cad.say(arrayType(edSet)); return; }
      if (edSet.polar) applyArray(at, true); else { setEdAsk('type'); cad.say(arrayType(edSet)); }
      return;
    }
    if (tool === 'stretch') {
      if (!stretchBox) { cad.say(PROMPT.stretch); return; }
      if (!points.length) { setPoints([at]); cad.say('STRETCH  Specify second point:'); return; }
      const [dx, dy] = [at[0] - points[0][0], at[1] - points[0][1]], [a, b] = stretchBox;
      let next = project, n = 0;
      for (const it of pickable) { const st = stretched(it, a, b, dx, dy); if (st) { next = updateSketch(next, fileOf(), st); n += 1; } }
      const inBox = cad.showDevices && !re ? inWindow(shownPlaced, [a[0] * f, a[1] * f], [b[0] * f, b[1] * f], false, 0) : [];
      if (inBox.length && floor) next = moveDevices(next, inBox, new Map(inBox.map((d): [string, Pt] => [d.key, [d.x + dx * f, d.y + dy * f]])), floor.ref);
      if (!n && !inBox.length) cad.say('STRETCH  Nothing has points in the window.');
      else change(next, `STRETCH  ${n} drawn object${n === 1 ? '' : 's'}${inBox.length ? ` and ${inBox.length} device${inBox.length === 1 ? '' : 's'}` : ''} by ${m(toM(Math.hypot(dx, dy)))} · ⌘Z to undo`);
      setPoints([]); setStretchBox(null); cad.setTool('none');
    }
  }
  /** An edit from the toolbar, the menu or the side panel, on the devices picked. */
  function editDevices(e: DeviceEdit, arg?: string) {
    const items = pickedItems;
    if (!floor || !items.length) return;
    const what = items.length === 1 ? items[0].label : `${items.length} devices`;
    try {
      if (e === 'filter' && arg) { const keep = items.filter((d) => typeOf(project, d) === arg); pick(keep); cad.say(`SEL  ${keep.length} × ${keep[0]?.label ?? arg} kept`); }
      else if (e === 'row' || e === 'column' || e === 'space') {
        const to = arranged(items, e);
        change(moveDevices(project, items, to, floor.ref), `${e === 'space' ? `SPACE  ${items.length} devices spaced equally` : `${e === 'row' ? 'ALIGNH' : 'ALIGNV'}  ${items.length} devices in a ${e}`} · ⌘Z to undo`);
      } else if (e === 'array') {
        const d = (project.lvPoints ?? []).find((x) => x.id === items[0].id);
        setArlSet((s) => ({ ...s, device: typeOf(project, items[0]) }));
        if (d) cad.setFeederId(d.feederId);
        cad.setTool('arl');
      } else if (e === 'replace' && arg) {
        const r = replaceDevices(project, items, arg);
        const to = palette.find((x) => x.id === arg)?.label ?? arg;
        const lighting = items.some((d) => /^ltg$/.test(typeOf(project, d))) && arg !== 'ltg' && items[0].what === 'lv';
        if (r.changed) change(r.project, `REPLACE  ${what} → ${to}${lighting ? ' — check the circuit: it was a lighting point' : ''} · ⌘Z to undo`); else cad.say(`REPLACE  Nothing to change: already ${to}, or an emergency light or sign.`);
      } else if (e === 'circuit' && arg) {
        const f = project.feeders.find((x) => x.id === arg);
        const after = circuitAfter(project, items, arg);
        const r = toCircuit(project, items, arg);
        if (r.changed && f) change(r.project, `CIRCUIT  ${what} on ${circuitLabel(project, f).split(' · ')[0]} (${after.points} points${after.over ? `; ${after.over.n} of this type, over the ${after.over.max} allowed` : ''}) · ⌘Z to undo`);
        else cad.say('CIRCUIT  Already on that circuit.');
      } else if (e === 'coverage') {
        const t = typeOf(project, items[0]); if (isElvType(t)) cad.setCoverageSystem(elvSystemOf(t));
        if (!cad.coverage) cad.setCoverage(true);
      } else if (e === 'match') {
        setMatchFrom(items[0].key); cad.setTool('match');
        setTimeout(() => cad.say(`MA  From ${items[0].label}: click each device to change.`));
      } else if (e === 'move' || e === 'copy') {
        if (items.length === 1) cad.setSelected(items[0].key);
        cad.setTool(e);
        setTimeout(() => cad.say(`${e.toUpperCase()}  ${what}: specify base point:`));
      } else if (e === 'delete') removeSelected();
      else if (e === 'rename') {
        setRenaming(items[0].id); cad.say(`RENAME  Type the new name of ${items[0].id} (now ${items[0].detail || 'none'}), Enter:`); input.current?.focus();
      } else if (e === 'circuits') {
        const on = onBoard(project, placed, items[0].id);
        pick(on); cad.say(`SEL  ${on.length} device${on.length === 1 ? '' : 's'} on ${items[0].id}'s circuits on this level`);
      }
    } catch (err) { cad.say(err instanceof Error ? err.message : String(err)); }
  }
  /** Array on line: places the devices along the line. */
  function placeArl() {
    if (!floor || !arlItem) return;
    try {
      const r = placeAlong(project, floor.ref, arlSet.device, cad.feederId, arlAt);
      const f = 'lv' in arlItem.kind ? project.feeders.find((x) => x.id === cad.feederId) : undefined;
      change(r.project, `ARL  ${r.placed} × ${arlItem.label} placed${f ? ` on ${circuitLabel(project, f).split(' · ')[0]}` : ''} · ⌘Z to undo`);
      setPoints([]);
    } catch (err) { cad.say(`ARL  ${err instanceof Error ? err.message : String(err)}`); }
  }

  /** The room name inside an outline: a text on a layer named like room names, else any text inside. */
  const nameInside = (poly: Pt[]) => {
    const texts = (drawn?.info.texts ?? []).filter((t) => layersOn[t.layer] && inside([t.x, t.y], poly));
    const named = texts.find((t) => /ROOM|RM|NAME|SPACE/i.test(view!.info.layers[t.layer]?.name ?? ''));
    return (named ?? texts[0])?.s.trim();
  };

  function finishArea(pts: Pt[]) {
    if (pts.length < 3) { cad.say('An area needs at least 3 corners.'); return; }
    setResult({ kind: 'area', points: pts, how: tool === 'trace' ? 'trace' : 'corners', name: nameInside(pts) });
    const { area, perimeter } = areaOf(pts);
    cad.say(`Area = ${m2(toM2(area))}, Perimeter = ${m(toM(perimeter))}`);
    setPoints([]);
  }

  /** The dimension Continue and Baseline go on from: the last one drawn on this drawing. */
  const lastDim = useMemo(() => { for (let i = sketch.length - 1; i >= 0; i -= 1) if (sketch[i].kind === 'dim' && sketch[i].pts.length > 2 && !sketch[i].dimKind) return sketch[i]; return undefined; }, [sketch]);
  /** The next dimension of the chain to `to`: baseline ones step out by 3.75 mm on paper (ISO), or 1.5 × their text. */
  const chainDim = (base: SketchItem, to: Pt) => nextDim(base, to, tool === 'dimcont' ? 'continue' : 'baseline', Math.max(3.75 * unitsPerPaperMm(anno, units.factor), 1.5 * (base.h ?? 0)));
  const draw = (item: Omit<SketchItem, 'id'>, what: string) => {
    if (!view) return;
    const { project: next, id } = addSketch(project, view.file, item);
    change(next, `${what} · ⌘Z to undo`);
    return id;
  };
  /** The object a modify tool works on: the drawn object or the device under the click. */
  const selectAt = (at: Pt, pixel: number): boolean => {
    const d = deviceAt(at, pixel);
    if (d) { cad.setSelected(d.key); setResult({ kind: 'device', it: d }); return true; }
    const sk = hitAt(pickable, at, pickR * pixel);
    if (sk) {
      const exp = expandPickable([sk], pickable, groups, groupSelect);
      if (exp.length > 1) { pick([], exp); return true; }
      cad.setSelected(`sk:${sk.id}`); setResult({ kind: 'sketch', it: sk }); return true;
    }
    return false;
  };
  /** Moves (or copies) the selected object by (dx, dy) drawing units. */
  function shift(dx: number, dy: number, copy: boolean) {
    if (!view || !floor && !selSketch) return;
    if (selSketch) {
      if (copy) { const id = draw({ ...moved(selSketch, dx, dy), id: undefined } as Omit<SketchItem, 'id'>, 'Copied'); if (id) setCmdSteps((s) => pushItemsUndo(s, [id])); }
      else change(updateSketch(project, view.file, moved(selSketch, dx, dy)), 'Moved · ⌘Z to undo');
      return;
    }
    if (!selectedItem || !floor) return;
    const [x, y] = [selectedItem.x + dx * units.factor, selectedItem.y + dy * units.factor];
    if (!copy) { change(selectedItem.what === 'elv' ? moveElv(project, selectedItem.id, x, y) : moveItem(project, selectedItem, x, y, floor.ref), `${selectedItem.label} moved · ⌘Z to undo`); return; }
    if (selectedItem.what === 'lv') {
      const src = (project.lvPoints ?? []).find((p) => p.id === selectedItem.id)!;
      change(placeLvPoint(project, floor.ref, src.type, src.feederId, x, y, src.emergency, src.luminaire, src.rot, src.variant).project, `${selectedItem.label} copied onto ${selectedItem.detail.split(' · ')[0]} · ⌘Z to undo`);
    } else if (selectedItem.what === 'elv') {
      const src = (project.elvDevices ?? []).find((p) => p.id === selectedItem.id)!;
      change(placeElv(project, src.type, floor.ref, x, y).project, `${selectedItem.label} copied · ⌘Z to undo`);
    } else if (selectedItem.what === 'acc') {
      const src = (project.cadAccessories ?? []).find((p) => p.id === selectedItem.id)!;
      change(placeAccessory(project, floor.ref, src.type, x, y, { feederId: src.feederId, rot: src.rot }).project, `${selectedItem.label} copied · ⌘Z to undo`);
    } else cad.say('COPY  A board is one item; place another board with Add device.');
  }

  // ---- clipboard (COPYCLIP, COPYBASE, PASTECLIP, PASTEORIG; src/model/cadClipboard.ts)

  /** Why the objects picked cannot be copied, said on the command line; nothing when they can. */
  function clipRefusal(name: string): boolean {
    if (!view) { cad.say(`${name}  Open a drawing first.`); return true; }
    if (!srcSk.length) { cad.say(`${name}  Pick drawn objects first${pickedItems.length ? ' (devices are not copied to the clipboard; use CO to copy them on this plan)' : ''}.`); return true; }
    return false;
  }
  /** The drawn objects picked to the clipboard, from `base` (COPYBASE) or their lower-left corner. */
  function copyClip(base?: Pt) {
    const name = base ? 'COPYBASE' : 'COPYCLIP';
    if (clipRefusal(name) || !view) return;
    putClip(clipText(clipPayload(withStandDefs(project, srcSk, dwDefs), view.file, srcSk, base ?? lowerLeft(srcSk), unitCode)));
    const n = pickedSk.length + pickedDw.length, d = pickedItems.length;
    cad.say(`${name}  ${n} object${n === 1 ? '' : 's'} copied${d ? ` · ${d} device${d === 1 ? '' : 's'} not copied (devices stay on their plan)` : ''}`);
  }
  /** CUTCLIP (Ctrl+X): the drawn objects picked to the clipboard, then erased (one undo step); devices stay. */
  function cutClip() {
    if (clipRefusal('CUTCLIP') || !view) return;
    putClip(clipText(clipPayload(withStandDefs(project, srcSk, dwDefs), view.file, srcSk, lowerLeft(srcSk), unitCode)));
    const n = pickedSk.length + pickedDw.length, d = pickedItems.length;
    change(pickedSk.reduce((q, it) => removeSketch(q, view.file, it.id), pickedDw.length ? withErased(project, view.file, pickedDw.map((o) => o.handle)) : project), `CUTCLIP  ${n} object${n === 1 ? '' : 's'} cut to the clipboard${d ? ` · ${d} device${d === 1 ? '' : 's'} left (devices stay on their plan)` : ''} · ⌘Z to undo`);
    setPicked([]); cad.setSelected(null); setResult(null);
  }
  /** PASTECLIP: the copied objects follow the cursor to the insertion point. PASTEORIG: the same coordinates, into
   * another drawing. */
  function pasteClip(orig: boolean) {
    const name = orig ? 'PASTEORIG' : 'PASTECLIP';
    if (!view) { cad.say(`${name}  Open a drawing first.`); return; }
    const take = (text: string | null) => {
      if (!text) { cad.say(`${name}  Nothing copied yet: pick drawn objects and press Ctrl+C.`); return; }
      const r = parseClip(text);
      if ('error' in r) { cad.say(`${name}  ${r.error}`); return; }
      if (!orig) { setPasting(r.clip); cad.setTool('paste'); return; }
      if (r.clip.file.toLowerCase() === view.file.toLowerCase()) { cad.say('PASTEORIG  Not in the drawing the objects came from — use PASTECLIP.'); return; }
      placeClip(r.clip, 'orig');
    };
    const got = getClip();
    if (typeof got === 'string') take(got); else void got.then(take);
  }
  /** The copied objects into this drawing as one undo step. */
  function placeClip(c: ClipPayload, at: Pt | 'orig') {
    if (!view) return;
    const name = at === 'orig' ? 'PASTEORIG' : 'PASTECLIP';
    const r = pastedItems(c, view.file, unitCode, at), w = withPasted(project, view.file, c, r.items), n = r.items.length;
    const plain = r.plain ? ` · ${r.plain} tray${r.plain === 1 ? ' or cable route pasted as a polyline' : 's or cable routes pasted as polylines'} (their data stays in its own drawing)` : '';
    const layers = w.layersAdded.length ? ` · layer${w.layersAdded.length === 1 ? '' : 's'} ${w.layersAdded.join(', ')} added` : '';
    change(w.project, `${name}  ${n} object${n === 1 ? '' : 's'} pasted${plain}${layers} · ⌘Z to undo`);
  }

  // ---- zoom (ZOOM Window / Previous / Scale, S2 of the 2D gap plan; src/model/cadView.ts, cadViewHistory.ts)

  const zoomTo = (d: ZoomReq['do']) => setZoomReq((z) => ({ n: (z?.n ?? 0) + 1, do: d }));
  /** Why ZOOM cannot run now: no drawing, or a layout (its paper fits the pane and its viewports keep their scale). */
  function zoomRefused(): boolean {
    if (!view) { cad.say('ZOOM  Open a drawing first.'); return true; }
    if (cad.layout) { cad.say('ZOOM  Works in the model view; a layout\'s paper fits the pane and its viewports keep their scale.'); return true; }
    return false;
  }
  function zoomPrev() {
    if (zoomRefused() || !view) return;
    if (!hasPreviousView(view)) { cad.say('ZOOM  No previous view'); return; }
    zoomTo({ kind: 'previous' });
  }
  /** An option typed at ZOOM's prompt (Enter: Window). */
  function zoomOption(k: string) {
    if (k === 'W') cad.setTool('zoomwin');
    else if (k === 'P') { zoomPrev(); cad.setTool('none'); }
    else if (k === 'S') cad.setTool('zoomscale');
    else if (k === 'E') { cad.fit(); cad.setTool('none'); }
    else cad.say(PROMPT.zoom);
  }
  /** The zoom chip's menu, and the right-click entries with nothing picked. */
  function zoomMenu(k: ZoomMenuKey) {
    if (k === 'extents') cad.fit();
    else if (k === 'previous') zoomPrev();
    else if (!zoomRefused()) cad.setTool(k === 'window' ? 'zoomwin' : 'zoomscale');
  }

  // ---- QSELECT and SELECTSIMILAR (S3; src/model/cadQuickSelect.ts)

  /** The objects the Quick select dialog found: the selection, or added to it. */
  function applyQuickSelect(found: SketchItem[], add: boolean) {
    setDlg(null);
    if (!found.length && !add) { cad.say('QSELECT  No object matches.'); return; }
    const sks = add ? [...pickedSk, ...found.filter((it) => !pickedKeys.has(`sk:${it.id}`))] : found;
    pick([], sks);
    cad.say(`QSELECT  ${picks(sks.length)}`);
  }
  /** SELECTSIMILAR: every pickable drawn object like those picked. */
  function applySimilar() {
    if (pickedDw.length && !pickedSk.length) { void similarDw(pickedDw, 'SELECTSIMILAR'); cad.setTool('none'); return; }
    if (!pickedSk.length) { cad.say('SELECTSIMILAR  Pick a drawn object first (click it, then Enter).'); return; }
    const found = selectSimilar(pickable, pickedSk, ssOpts);
    pick([], found);
    cad.say(`SELECTSIMILAR  ${picks(found.length)}`);
    cad.setTool('none');
  }
  /** The objects of the drawing like these (same kind and layer, and the same block name for a block): the engine's answer, picked. */
  async function similarDw(like: CadObject[], cmd: string) {
    if (!view) return;
    const key = (o: CadObject) => `${o.kind}|${o.layer}|${o.block ?? ''}`, once = [...new Map(like.map((o) => [key(o), o])).values()];
    const all = await Promise.all(once.map((o) => view.pickLike(o.kind, o.layer, o.block ?? '', pickOn)));
    const found = [...new Map(all.flatMap((r) => r.objects).map((o) => [o.handle, o])).values()];
    pick([], [], found);
    cad.say(`${cmd}  ${picks(found.length)}${all.some((r) => r.truncated) ? ' (the first 20 000)' : ''}`);
  }
  /** What is typed at SELECTSIMILAR's prompts: Enter selects, S asks what else to match. */
  function similarInput(c: string) {
    if (ssAsk) { setSsOpts({ colour: c === 'C' || c === 'B', linetype: c === 'L' || c === 'B' }); setSsAsk(false); cad.say(PROMPT.selsim); return; }
    if (c === 'S') { setSsAsk(true); cad.say('SELECTSIMILAR  Also match [Colour/Linetype/Both/None] <None>:'); return; }
    if (c === '') { applySimilar(); return; }
    cad.say(PROMPT.selsim);
  }

  // ---- DIMRADIUS, DIMDIAMETER, DIMANGULAR (S4; src/model/cadSketch.ts radialDimLines / angularDimLines, cadDims.ts)

  /** The layer new dimensions go on (DIMLAYER: LV-ANNO unless the drawing sets another, or the current layer). */
  const dimLayerNow = dimLayerOf(project, view?.file, curLayer);
  /** What a new dimension takes from the current dimension style: its text height, look and the style's name; none
   * while Standard is unchanged (sized from its length, as before). */
  const newDim = (): Pick<SketchItem, 'h' | 'look' | 'dimStyle'> | undefined => {
    const ds = dimLookOf(project, units.factor);
    return ds && { h: ds.textH, look: ds.look, ...(ds.style.name !== STANDARD ? { dimStyle: ds.style.name } : {}) };
  };
  /** A new radius, diameter or angular dimension in the current dimension style (plain, as DIM is, without one). */
  const dimItem = (pts: Pt[], dimKind: NonNullable<SketchItem['dimKind']>): Omit<SketchItem, 'id'> =>
    ({ kind: 'dim', dimKind, layer: dimLayerNow, pts, ...(newDim() ?? { h: textH * 0.8 }) });
  const radialItem = (q: { c: Pt; r: number }, at: Pt, k: 'radius' | 'diameter') => dimItem([q.c, onRound(q.c, q.r, at), at], k);
  /** What is under a click for the dimensions: a drawn arc or circle (an arc with its ends) or the straight piece of a
   * drawn line, else the same of the opened drawing (its circles and arcs come as segments; src/model/cadDims.ts). */
  async function roundOrLineAt(at: Pt, pixel: number): Promise<{ round?: { c: Pt; r: number; ends?: [Pt, Pt] }; line?: [Pt, Pt] }> {
    const sk = hitAt(pickable, at, pickR * pixel);
    if (sk) {
      if (sk.kind !== 'circle' && sk.kind !== 'arc') return { line: nearestPiece(sk, at) };
      const r = sk.r ?? 0, e = (a: number): Pt => [sk.pts[0][0] + r * Math.cos(a), sk.pts[0][1] + r * Math.sin(a)];
      return { round: { c: sk.pts[0], r, ...(sk.kind === 'arc' ? { ends: [e(sk.a0 ?? 0), e(sk.a1 ?? 0)] as [Pt, Pt] } : {}) } };
    }
    const o = view ? await view.pick(at[0], at[1], pickR * pixel, pickOn) : null;
    if (!o || !view) return {};
    const kind = o.kind.toLowerCase(), S = view.segs;
    if (kind !== 'circle' && kind !== 'arc') return { line: nearestSegment(S, o.seg_start, o.seg_end, at) };
    const q = roundOfSegments(S, o.seg_start, o.seg_end);
    if (!q) return {};
    const ends: [Pt, Pt] = [[S[o.seg_start * 4], S[o.seg_start * 4 + 1]], [S[(o.seg_end - 1) * 4 + 2], S[(o.seg_end - 1) * 4 + 3]]];
    // An arc of the opened drawing comes in either direction: its ends anticlockwise, by the middle segment's start.
    const mi = Math.floor((o.seg_start + o.seg_end) / 2) * 4;
    if (kind === 'arc' && (ends[0][0] - q.c[0]) * (S[mi + 1] - q.c[1]) - (ends[0][1] - q.c[1]) * (S[mi] - q.c[0]) < 0) ends.reverse();
    return { round: { c: q.c, r: o.radius ?? q.r, ...(kind === 'arc' ? { ends } : {}) } };
  }

  async function click(at: Pt, pixel: number, shiftKey = false) {
    if (!view) return;
    // RECORD keeps a clicked point (a typed one is kept as typed); clicks that pick objects are counted at the Enter instead.
    const rec = recording();
    // MOVE, COPY and ROTATE pick their object by this click while nothing is picked: kept as the pick comment below.
    const picking = (tool === 'move' || tool === 'copy' || tool === 'rotate') && !points.length && !selSketch && !selectedItem && !many && !pickedDw.length;
    if (rec && pixel !== 1e-9 && tool !== 'none' && !RECORD_VIEW_TOOLS.includes(tool) && !picking && !selMode && !(PICK_FIRST.includes(tool) && edPhase === 'pick') && !(tool === 'qdim' && dq?.step === 'pick')) rec.push(recordPoint(at, units.unit));
    setPromptMenu(null);
    if (snapOnce) setSnapOnce(null);
    if (selMode) { const next: ActiveSelectionMode = { ...selMode, pts: [...selMode.pts, at] }; setSelMode(next); cad.say(selectionPrompt(next)); return; }
    const last = points[points.length - 1];
    if (tool === 'xattach') { if (xDraft) setXDraft({ ...xDraft, at }); cad.setTool('none'); return; }
    if (tool === 'copybase') { copyClip(at); cad.setTool('none'); return; }
    if (tool === 'paste') { if (pasting) placeClip(pasting, at); setPasting(null); cad.setTool('none'); return; }
    if (tool === 'containment') {
      const tray = hitAt(pickable.filter((item) => item.tray), at, pickR * pixel);
      const segment = tray && containmentCheck.segments.find((candidate) => candidate.id === tray.id);
      if (!segment) { cad.say('CONTAINMENTCHECK  No checked cable-tray segment there. Select an LV cable-tray segment:'); return; }
      setContainmentSegment(segment.id);
      cad.say(`CONTAINMENTCHECK  ${segment.name}${segment.routeName ? ` · Route ${segment.routeName}` : ''}: ${segment.status === 'within-limit' ? 'within limit' : segment.status === 'overloaded' ? 'overloaded' : 'review'}.`);
      return;
    }
    if (tool === 'zoomwin') {
      if (!last) { setPoints([at]); cad.say('ZOOM  Opposite corner:'); return; }
      zoomTo({ kind: 'window', a: last, b: at }); setPoints([]); cad.setTool('none'); return;
    }
    if (tool === 'group') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (sk) {
        const sks = toggleGroupSelection(pickedSk, sk, pickable, groups, groupSelect);
        pick([], sks); cad.say(`GROUP  ${picks(sks.length)} — Enter when done`); return;
      }
      const d = deviceAt(at, pixel);
      const dw = !d ? await view.pick(at[0], at[1], pickR * pixel, pickOn) : null;
      cad.say(d || dw ? 'GROUP  Only drawn objects can be grouped. Select objects:' : 'GROUP  Nothing there. Select objects:');
      return;
    }
    if (tool === 'ungroup') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk) { cad.say('UNGROUP  Select a group:'); return; }
      if (!groupOfItem(groups, sk.id)) { cad.say('UNGROUP  That object is not in a group. Select a group:'); return; }
      commitUngroup([sk]); return;
    }
    if (tool === 'selsim') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk) { cad.say('SELECTSIMILAR  Nothing there: click a drawn object, or Enter with those picked:'); return; }
      const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
      pick([], sks); cad.say(`SEL  ${picks(sks.length)} — Enter when done`); return;
    }
    if (tool === 'textedit') {
      const sk = hitAt(sketch.filter((x) => !effective(x, styles).hidden), at, pickR * pixel);
      if (sk) startTextEdit(sk); else cad.say('TEXTEDIT  Nothing there. Select a text or dimension:');
      return;
    }
    // Centre lines: a centre mark on a circle or arc, a centre line between two lines (drawn or of the drawing opened),
    // on the annotation layer in the Center linetype, 3 mm on paper past them.
    if (tool === 'centermark' || tool === 'centerline') {
      const ext = 3 * unitsPerPaperMm(anno, units.factor), { round, line } = await roundOrLineAt(at, pixel);
      if (tool === 'centermark') {
        if (!round) { cad.say('CENTERMARK  No arc or circle there. Select circle or arc to add centre mark:'); return; }
        if (!view) return;
        change(centreMark(round.c, round.r, ext, ANNO_LAYER).reduce((q, x) => addSketch(q, view.file, x).project, project), 'Centre mark · ⌘Z to undo');
        cad.say(PROMPT.centermark); return;
      }
      if (!line) { cad.say(`CENTERLINE  No line there. Select ${clFirst ? 'second' : 'first'} line:`); return; }
      if (!clFirst) { setClFirst(line); cad.say('CENTERLINE  Select second line:'); return; }
      const cl = centreLine(clFirst, line, ext, ANNO_LAYER);
      setClFirst(null);
      if (!cl) { cad.say('CENTERLINE  Those have no length; there is no centre line. Select first line:'); return; }
      draw(cl, 'Centre line'); cad.say(PROMPT.centerline); return;
    }
    if (tool === 'dimrad' || tool === 'dimdia') {
      const name = tool === 'dimrad' ? 'DIMRADIUS' : 'DIMDIAMETER';
      if (!radPick) {
        const { round } = await roundOrLineAt(at, pixel);
        if (!round) { cad.say(`${name}  No arc or circle there. Select arc or circle:`); return; }
        setRadPick(round); cad.say(`${name}  Dimension line location:`); return;
      }
      const item = radialItem(radPick, at, tool === 'dimrad' ? 'radius' : 'diameter');
      draw(item, `${tool === 'dimrad' ? 'Radius' : 'Diameter'} dimension ${dimLabel(item as SketchItem, units.factor)}`);
      setRadPick(null); cad.say(PROMPT[tool]); return;
    }
    if (tool === 'dimarc') {
      if (!arcPick) {
        const { round } = await roundOrLineAt(at, pixel);
        if (round && !round.ends) { cad.say('DIMARC  That is a circle: pick an arc.'); return; }
        if (!round?.ends) { cad.say('DIMARC  No arc there. Select arc segment:'); return; }
        setArcPick({ c: round.c, r: round.r, ends: round.ends }); cad.say('DIMARC  Specify arc length dimension location:'); return;
      }
      const item = dimItem([arcPick.c, arcPick.ends[0], arcPick.ends[1], at], 'arclen');
      draw(item, `Arc length dimension ${dimLabel(item as SketchItem, units.factor)}`);
      setArcPick(null); cad.say(PROMPT.dimarc); return;
    }
    if (tool === 'dimjog') {
      if (!jogPick) {
        const { round } = await roundOrLineAt(at, pixel);
        if (!round) { cad.say('DIMJOGGED  No arc or circle there. Select arc or circle:'); return; }
        setJogPick({ c: round.c, r: round.r }); cad.say('DIMJOGGED  Specify center location override:'); return;
      }
      if (!jogPick.o) { setJogPick({ ...jogPick, o: at }); cad.say('DIMJOGGED  Specify dimension line location:'); return; }
      const item = dimItem([jogPick.c, onRound(jogPick.c, jogPick.r, at), at, jogPick.o], 'jogged');
      draw(item, `Jogged radius dimension ${dimLabel(item as SketchItem, units.factor)}`);
      setJogPick(null); cad.say(PROMPT.dimjog); return;
    }
    if (tool === 'dimord') {
      const P = ordPick ?? {};
      if (P.datum) {
        if (view) change(withOrdDatum(project, view.file, at), `DIMORDINATE  Datum set at ${Math.round(at[0])},${Math.round(at[1])} · ⌘Z to undo`);
        setOrdPick({}); cad.say(PROMPT.dimord); return;
      }
      if (!P.f) { setOrdPick({ f: at }); cad.say('DIMORDINATE  Specify leader endpoint or [Xdatum/Ydatum]:'); return; }
      const item = { ...dimItem([P.f, at, ordDatumOf(project, view.file)], 'ordinate'), dir: ordinateDir(P.f, at, P.force) };
      draw(item, `Ordinate dimension ${dimLabel(item as SketchItem, units.factor)}`);
      setOrdPick({}); cad.say(PROMPT.dimord); return;
    }
    if (tool === 'dimang') {
      const P = angPick ?? {};
      if (P.v && P.p1 && P.p2) {
        const item = dimItem([P.v, P.p1, P.p2, at], 'angular');
        draw(item, `Angular dimension ${dimLabel(item as SketchItem, units.factor)}`);
        setAngPick(null); cad.say(PROMPT.dimang); return;
      }
      if (P.v && P.p1) { setAngPick({ ...P, p2: at }); cad.say('DIMANGULAR  Dimension arc line location:'); return; }
      if (P.vertex) {
        if (!P.v) { setAngPick({ ...P, v: at }); cad.say('DIMANGULAR  Specify first angle endpoint:'); } else { setAngPick({ ...P, p1: at }); cad.say('DIMANGULAR  Specify second angle endpoint:'); }
        return;
      }
      if (P.seg1 && P.at1) {
        const { line } = await roundOrLineAt(at, pixel);
        if (!line) { cad.say('DIMANGULAR  No line there. Select second line:'); return; }
        const x = linesCross(P.seg1, line);
        if (!x) { cad.say('DIMANGULAR  The lines are parallel. Select second line:'); return; }
        setAngPick({ v: x, p1: endTowards(P.seg1, x, P.at1), p2: endTowards(line, x, at) }); cad.say('DIMANGULAR  Dimension arc line location:'); return;
      }
      // The first pick: an arc (its ends), a circle (the point clicked, then another), a line (then a second), or
      // nothing there, which makes the point the vertex.
      const { round, line } = await roundOrLineAt(at, pixel);
      if (round?.ends) { setAngPick({ v: round.c, p1: round.ends[0], p2: round.ends[1] }); cad.say('DIMANGULAR  Dimension arc line location:'); return; }
      if (round) { setAngPick({ v: round.c, p1: onRound(round.c, round.r, at) }); cad.say('DIMANGULAR  Specify second angle endpoint:'); return; }
      if (line) { setAngPick({ seg1: line, at1: at }); cad.say('DIMANGULAR  Select second line:'); return; }
      setAngPick({ vertex: true, v: at }); cad.say('DIMANGULAR  Specify first angle endpoint:'); return;
    }
    if (tool === 'crop' && crop) { await cropClick(at, pixel); return; }
    if (tool === 'xclip') {
      if (xClip?.outline) {
        const rooms = floor ? buildingInfoOf(project).rooms.filter((q) => q.buildingId === floor.ref.building && q.levelId === floor.ref.level && (q.outline?.length ?? 0) > 2).map((q) => q.outline!.map(([x, y]): Pt => [x / units.factor, y / units.factor])) : [];
        const o = hatchOutline(pickable, at, rooms) ?? (() => { const q = roomAround(walls, at, units.factor); return q ? { pts: q.points } : undefined; })();
        if (!o) { cad.say('XCLIP  No closed outline around that point. Click inside one, or Esc:'); return; }
        finishClip(o.pts); return;
      }
      setPoints((p) => [...p, at]); cad.say(`XCLIP  Next corner${points.length ? ', Enter to finish' : ''}:`); return;
    }
    if (tool === 'tcount' && tc) {
      if (tc.step === 'pick') {
        const sk = hitAt(pickable, at, pickR * pixel);
        if (sk?.kind !== 'text') { cad.say('TCOUNT  Click the texts to renumber, in order, then Enter:'); return; }
        const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
        pick([], sks); cad.say(`TCOUNT  ${picks(sks.length)} — Enter when done`); return;
      }
      if (tc.step !== 'place') { cad.say('TCOUNT  Finish the prefix, start, step and suffix on the command line first.'); return; }
      const id = draw({ kind: 'text', layer: ANNO_LAYER, pts: [at], text: numberText(tc.prefix, tc.n, tc.pad, tc.suffix), h: textH, just: 'MC' }, `TCOUNT  "${numberText(tc.prefix, tc.n, tc.pad, tc.suffix)}"`);
      setTc({ ...tc, n: tc.n + tc.inc, placed: id ? [...tc.placed, id] : tc.placed }); cad.say(TCOUNT_PLACE); return;
    }
    if (tool === 'count' && ct) {
      if (ct.step !== 'where') { cad.say(COUNT_AFTER); return; }
      if (!view) return;
      const rows = countRows(ct.names), items = drawnTable(`COUNT · ${ct.names.length} in all`, COUNT_HEAD, rows, at, textH, ANNO_LAYER);
      change(items.reduce((q, x) => addSketch(q, view.file, x).project, project), `COUNT  Table written (${rows.length - 1} item${rows.length === 2 ? '' : 's'} with the total) · ⌘Z to undo`);
      cad.setTool('none'); return;
    }
    if (tool === 'table') {
      if (!tbl) { cad.say('TABLE  Give the rows, columns and heading in the dialog first.'); return; }
      if (!view) return;
      if (tbl.source && tbl.source !== 'blank') {
        const meta = DATA_TABLE_KINDS.find((k) => k.id === tbl.source)!;
        const built = dataTableItems(project, tbl.source, at, textH, ANNO_LAYER, { id: nextDataTableId(sketch), scope: tbl.scope, level: floor?.ref, heading: tbl.heading });
        change(built.items.reduce((q, x) => addSketch(q, view.file, x).project, project), `TABLE  ${meta.label} (${built.rows} row${built.rows === 1 ? '' : 's'}) · TABLEUPDATE refreshes it · ⌘Z to undo`);
        cad.setTool('none'); return;
      }
      const items = typedTable(tbl, at, textH, ANNO_LAYER);
      const tag = { id: nextDataTableId(sketch), kind: 'blank' as const, at, h: textH };
      change(items.reduce((q, x) => addSketch(q, view.file, { ...x, dtable: tag }).project, project), `TABLE  ${tbl.rows} row${tbl.rows === 1 ? '' : 's'} × ${tbl.cols} column${tbl.cols === 1 ? '' : 's'}: edit a cell with ED or a double-click · ⌘Z to undo`);
      cad.setTool('none'); return;
    }
    if ((tool === 'lensum' || tool === 'lentxt' || tool === 'traytag' || tool === 'lbl') && lw) { lwClick(at, pixel); return; }
    if (tool === 'dtag' && dt) { dtClick(at, pixel); return; }
    if (LH_NAME[tool] && lh) { await lhClick(at, pixel); return; }
    if (tool === 'measuregeom' && mg) { await mgClick(at, pixel); return; }
    if (CK_NAME[tool] && ck) { ckClick(at, pixel); return; }
    if (tool === 'keynote' && kn) {
      if (kn.step === 'place') { setKn({ ...kn, step: 'text', at }); cad.say('KEYNOTE  Note text:'); input.current?.focus(); return; }
      if (kn.step === 'legend') { addKeynote(kn.n, kn.at!, kn.note ?? '', at); return; }
      cad.say(kn.step === 'number' ? `KEYNOTE  Type the number first <${kn.n}>:` : 'KEYNOTE  Type the note text first:'); return;
    }
    if (tool === 'matchprop') {
      const sk = hitAt(pickable, at, pickR * pixel), from = sketch.find((x) => x.id === mpFrom);
      if (!sk) { cad.say(from ? 'MATCHPROP  Select destination object:' : PROMPT.matchprop); return; }
      if (!from || sk.id === from.id) { setMpFrom(sk.id); cad.say('MATCHPROP  Select destination object(s):'); return; }
      change(updateSketch(project, fileOf(), matchedProps(from, sk)), `MATCHPROP  Properties copied to the ${kindOf(sk).toLowerCase()} · ⌘Z to undo`);
      return;
    }
    if (DQ_TOOLS.includes(tool)) { await dqClick(at, pixel); return; }
    if (ML_TOOLS.includes(tool)) { mlClick(at, pixel); return; }
    if (EDIT_TOOLS.includes(tool)) { editClick(at, pixel, shiftKey); return; }
    if (tool === 'copy' && pickedDw.length) {
      // Objects of the opened drawing: copied as drawn objects, the originals stay where they are.
      if (!dwItems.length) { cad.say('COPY  Reading the objects of the drawing…'); return; }
      if (!points.length) { setPoints([at]); cad.say('COPY  Specify second point:'); return; }
      const [ux, uy] = [at[0] - points[0][0], at[1] - points[0][1]], src = srcSk;
      change(withStandDefs(added(project, src.map((it) => { const { id: _id, ...rest } = moved(it, ux, uy); return rest; })), src, dwDefs), `COPY  ${pickedDw.length + pickedSk.length} object${pickedDw.length + pickedSk.length === 1 ? '' : 's'} copied as drawn objects, the drawing's own stay · Enter stops · ⌘Z to undo`);
      return;
    }
    if ((tool === 'move' || tool === 'copy') && many && (floor || !pickedItems.length)) {
      if (!points.length) { setPoints([at]); cad.say(`${tool.toUpperCase()}  Specify second point:`); return; }
      const [ux, uy] = [at[0] - points[0][0], at[1] - points[0][1]], [dx, dy] = [ux * units.factor, uy * units.factor];
      const n = pickedItems.length + pickedSk.length;
      if (tool === 'move') {
        let next = pickedItems.length && floor ? moveDevices(project, pickedItems, new Map(pickedItems.map((d): [string, Pt] => [d.key, [d.x + dx, d.y + dy]])), floor.ref) : project;
        for (const it of pickedSk) next = updateSketch(next, fileOf(), moved(it, ux, uy));
        change(next, `${n} objects moved · ⌘Z to undo`);
        setPoints([]); cad.setTool('none');
      } else {
        const r = pickedItems.length && floor ? copyDevices(project, pickedItems, dx, dy, floor.ref) : { project, copied: 0 };
        const batch = addSketchBatch(r.project, fileOf(), pickedSk.map((it) => { const { id: _id, ...rest } = moved(it, ux, uy); return rest; }));
        const next = withCopiedGroups(batch.project, fileOf(), [{ sourceIds: pickedSk.map((it) => it.id), copiedIds: batch.ids }]);
        change(next, `${r.copied + pickedSk.length} object${r.copied + pickedSk.length === 1 ? '' : 's'} copied${r.copied ? ' — point counts updated' : ''} · Enter stops · ⌘Z to undo`);
        if (!pickedItems.length) setCmdSteps((s) => pushItemsUndo(s, batch.ids));
      }
      return;
    }
    // Rotate with several objects picked: about a base point, by the angle to a second point (or one typed / [Copy/Reference]).
    if (tool === 'rotate' && many && (floor || !pickedItems.length)) {
      if (!points.length) { setPoints([at]); setRotOpt({ copy: false }); cad.say(rotatePrompt()); return; }
      const r = rotateClick(points[0], at, rotOpt);
      if (r.kind === 'stay') { setRotOpt(r.opt); r.messages.forEach((msg) => cad.say(msg)); }
      else if (r.kind === 'apply') applyRotate(points[0], r.angle, r.copy);
      return;
    }
    if (tool === 'arl') {
      if (!floor) { cad.say('ARL  Add the building and its levels in Building information first.'); return; }
      setPoints(points.length >= 2 ? [at] : [...points, at]);
      cad.say(points.length === 1 ? 'ARL  Set the device, number or spacing and circuit on the right, then Place (or Enter).' : 'ARL  Click the end of the line:');
      return;
    }
    if (tool === 'match') {
      const d = deviceAt(at, pixel);
      const from = placed.find((x) => x.key === matchFrom);
      if (!d && !from) {
        const sk = hitAt(pickable, at, pickR * pixel);
        if (sk) { mpNext.current = sk.id; cad.setTool('matchprop'); return; }
      }
      if (!d) { cad.say(from ? 'MA  Click a device to change:' : PROMPT.match); return; }
      if (!from || d.key === from.key) { setMatchFrom(d.key); cad.say(`MA  From ${d.label}${d.detail ? ` · ${d.detail.split(' · ')[0]}` : ''}: click each device to change.`); return; }
      const next = matchDevice(project, from, d, matchSet);
      if (next === project) cad.say(`MA  ${d.label}: nothing to take from ${from.label}.`);
      else change(next, `MA  ${d.label} matched to ${from.label}${from.what === 'lv' && matchSet.circuit ? ` on ${from.detail.split(' · ')[0]}` : ''} · ⌘Z to undo`);
      return;
    }
    if (tool === 'move' || tool === 'copy' || tool === 'rotate') {
      if (!selSketch && !selectedItem) {
        if (selectAt(at, pixel)) { recording()?.push(recordPicked(1), ''); cad.say(tool === 'rotate' && !hitAt(pickable, at, pickR * pixel) ? 'ROTATE  Click where it faces:' : `${tool.toUpperCase()}  Specify base point:`); } else cad.say(`${tool.toUpperCase()}  Select object:`);
        return;
      }
      if (tool === 'rotate' && !selSketch) {
        // A camera or speaker turns to face the point clicked (its coverage follows); other devices keep their way.
        if (selectedItem?.what !== 'elv') { cad.say('ROTATE  Drawn objects, cameras and speakers only (other devices keep their orientation).'); return; }
        const deg = (Math.atan2(at[1] - selectedItem.y / units.factor, at[0] - selectedItem.x / units.factor) * 180) / Math.PI;
        const r = rotateElv(project, selectedItem.id, deg);
        change(r.next, r.message); setPoints([]); cad.setSelected(null); setResult(null); cad.setTool('none'); return;
      }
      if (!points.length) { setPoints([at]); if (tool === 'rotate') setRotOpt({ copy: false }); cad.say(tool === 'rotate' ? rotatePrompt() : `${tool.toUpperCase()}  Specify second point:`); return; }
      const base = points[0];
      if (tool === 'rotate') {
        const r = rotateClick(base, at, rotOpt);
        if (r.kind === 'stay') { setRotOpt(r.opt); r.messages.forEach((msg) => cad.say(msg)); }
        else if (r.kind === 'apply') applyRotate(base, r.angle, r.copy);
        return;
      }
      shift(at[0] - base[0], at[1] - base[1], tool === 'copy');
      if (tool === 'move') { setPoints([]); cad.setSelected(null); setResult(null); cad.setTool('none'); }
      return;
    }
    if (tool === 'line') {
      if (last) {
        const id = draw({ kind: 'line', layer: curLayer, pts: [last, at], ...newProps }, `Line ${m(toM(distance(last, at)))}`);
        if (id) setCmdSteps((s) => pushLineUndo(s, id, last));
      }
      setPoints([at]); cad.say('LINE  Specify next point or Enter to stop:'); return;
    }
    if (tool === 'xline' || tool === 'ray') {
      const cmd = tool === 'xline' ? 'XLINE' : 'RAY';
      if (!last) { setPoints([at]); cad.say(`${cmd}  Specify through point:`); return; }
      if (distance(last, at) < 1e-9) { cad.say(`${cmd}  The through point must differ from the base point:`); return; }
      const id = draw({ kind: 'line', infinite: tool, layer: curLayer, pts: [last, at], ...newProps }, cmd === 'XLINE' ? 'Construction line' : 'Ray');
      if (id) setCmdSteps((s) => pushItemsUndo(s, [id]));
      cad.say(`${cmd}  Specify through point or Enter to stop:`); return;
    }
    if (tool === 'cable' && routeService === 'elv') {
      if (!floor || !levelSet) { cad.say('ROUTE  Set this drawing\'s level in File → Level before adding an ELV route.'); return; }
      if (!wallLayerIds.length || !routeWalls.length) { cad.say('ROUTE  Set a shown drawing layer to Wall in File → Layer roles first.'); return; }
      if (!points.length) { setLvRoutePlan(null); setLvRouteSelected(0); setPoints([at]); cad.say(`ROUTE  ${SYSTEM_LABEL[elvRouteSystem]} source set — click the destination:`); return; }
      findElvRoute(points[0], at); return;
    }
    if (tool === 'cable' && lvRouteMode === 'optimal') {
      if (!points.length) {
        const feeder = project.feeders.find((f) => f.id === cad.cableFeeder);
        if (!feeder) { cad.say('ROUTE  Choose the LV cable first (the panel on the right).'); return; }
        if (feeder.elvLoad) { cad.say('ROUTE  Optimal routing is LV-only in this release.'); return; }
        if (!wallLayerIds.length || !routeWalls.length) { cad.say('ROUTE  Set a shown drawing layer to Wall in File → Layer roles first.'); return; }
        setLvRoutePlan(null); setLvRouteSelected(0); setPoints([at]); cad.say('ROUTE  Specify destination point:'); return;
      }
      findLvRoute(points[0], at); return;
    }
    if (tool === 'tray' || tool === 'cable') { setPoints((p) => [...p, at]); cad.say(`${tool === 'tray' ? 'TRAY' : 'ROUTE'}  Specify next point${points.length ? ', Enter to finish' : ''}:`); return; }
    if (tool === 'link') {
      const feeder = project.feeders.find((f) => f.id === cad.cableFeeder);
      if (!feeder) { cad.say('LINK  Choose the cable first (the panel on the right).'); return; }
      const o = await view.pick(at[0], at[1], pickR * pixel, pickOn);
      const pts = o ? objectPath(view, o) : [];
      if (pts.length < 2) { cad.say('LINK  That is not a line or polyline. Click a line of the drawing:'); return; }
      draw({ kind: 'pline', layer: CABLE_LAYER, pts, cable: { feederId: feeder.id } }, `Cable route of ${cableLabel(project, feeder)}: ${m(toM(pathLength(pts)))} (linked from ${view.info.layers[o!.layer]?.name ?? 'the drawing'})`);
      return;
    }
    if (tool === 'pline') {
      if (points.length >= 3 && distance(at, points[0]) <= 8 * pixel) { finishPline(true); return; }
      setPoints((p) => [...p, at]); cad.say('PLINE  Specify next point or [Close], Enter to finish:'); return;
    }
    // INSERT: the block waiting at the cursor goes where the click is (unless its attributes are being answered).
    if (tool === 'insert') {
      if (attPend) { if (!attPend.dialog) { const ad = attPend.asked[attPend.i]; cad.say(`INSERT  ${ad.prompt || ad.tag} <${ad.text ?? ''}>:`); } return; }
      if (!insBlock) { cad.say('INSERT  Type the block name first. Block name:'); input.current?.focus(); return; }
      placeInsert(insBlock, at); return;
    }
    // ATTDEF's Pick on plan: the insertion point, then back to the dialog.
    if (tool === 'attpick') { if (attDlg) setAttDlg({ ...attDlg, at, picking: false }); cad.setTool('none'); return; }
    // ATTEDIT: the block clicked, then its attributes in the dialog.
    if (tool === 'attedit') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk || sk.kind !== 'insert') { cad.say(`ATTEDIT  ${sk ? `That is a ${kindOf(sk).toLowerCase()}, not a block. ` : ''}Select a block:`); return; }
      if (!attdefsOf(blockDefOf(defs, sk.block)).length) { cad.say(`ATTEDIT  "${sk.block}" has no attributes. Select a block:`); return; }
      cad.setSelected(`sk:${sk.id}`); setResult({ kind: 'sketch', it: sk }); setAttEdit(sk.id); cad.setTool('none'); return;
    }
    // ATTSYNC: pick a block insert to synchronise every insert of its block definition.
    if (tool === 'attsync') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk || sk.kind !== 'insert') { cad.say(`ATTSYNC  ${sk ? `That is a ${kindOf(sk).toLowerCase()}, not a block. ` : ''}${attSyncName ? attSyncNamePrompt(defs).slice(9) : 'Select a block or [Name]:'}`); return; }
      if (!blockDefOf(defs, sk.block)) { cad.say(`ATTSYNC  No block "${sk.block}" in this drawing. Select a block or [Name]:`); return; }
      runAttSync(sk.block!); cad.setTool('none'); return;
    }
    // -BLOCK: the base point clicked, then the objects clicked (Enter when done).
    if (tool === 'block' && blk) {
      if (blk.step === 'base') { setBlk({ ...blk, step: 'objects', base: at }); cad.say(`BLOCK  Select objects${pickedSk.length ? ` (${picks(pickedSk.length)})` : ''} — Enter when done:`); return; }
      if (blk.step === 'objects') { const sk = hitAt(pickable, at, pickR * pixel); if (!sk) { cad.say('BLOCK  Nothing there. Select objects — Enter when done:'); return; } const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk]; pick([], sks); cad.say(`BLOCK  ${picks(sks.length)} — Enter when done`); return; }
      cad.say(PROMPT.block); input.current?.focus(); return;
    }
    // The Block definition dialog stepping aside: its base point, or its objects (Enter when done).
    if (tool === 'blockpick' && blockDlg) {
      if (blockDlg.picking === 'base') { setBlockDlg({ ...blockDlg, base: at, picking: undefined }); cad.setTool('none'); return; }
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk) { cad.say('BLOCK  Nothing there. Select objects — Enter when done:'); return; }
      const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
      pick([], sks); cad.say(`BLOCK  ${picks(sks.length)} — Enter when done`); return;
    }
    if (tool === 'point') { const id = draw({ kind: 'point', layer: curLayer, pts: [at], ...newProps }, 'Point'); if (id) setCmdSteps((s) => pushItemsUndo(s, [id])); cad.say(PROMPT.point); return; }
    if (tool === 'divide' || tool === 'measure') {
      const ask = tool === 'divide' ? 'DIVIDE  Number of segments or [Block]:' : 'MEASURE  Segment length or [Block]:';
      if (divPick) { cad.say(ask); return; }
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk || !canDivide(sk)) { cad.say(`${tool.toUpperCase()}  ${sk ? `A ${kindOf(sk).toLowerCase()} cannot be ${tool === 'divide' ? 'divided' : 'measured out'}. ` : ''}Click a line, polyline, arc, circle or ellipse:`); return; }
      setDivPick({ it: sk, at }); cad.setSelected(`sk:${sk.id}`); setResult({ kind: 'sketch', it: sk });
      cad.say(ask); input.current?.focus(); return;
    }
    if (tool === 'rect') {
      if (!last) { setPoints([at]); cad.say('RECTANG  Specify other corner point:'); return; }
      const pts = rectangle(last, at);
      draw({ kind: 'pline', layer: curLayer, pts, closed: true, ...newProps }, `Rectangle ${m(toM(Math.abs(at[0] - last[0])))} × ${m(toM(Math.abs(at[1] - last[1])))}`);
      setPoints([]); cad.say(PROMPT.rect); return;
    }
    if (tool === 'circle') {
      if (!last) { setPoints([at]); cad.say('CIRCLE  Specify radius (a point, or type it):'); return; }
      finishCircle(distance(last, at)); return;
    }
    if (tool === 'donut') {
      if (donutState?.step === 'centre') placeDonut(at);
      return;
    }
    if (tool === 'arc') {
      if (points.length < 2) { setPoints((p) => [...p, at]); cad.say(points.length ? 'ARC  Specify end point:' : 'ARC  Specify second point:'); return; }
      const a = arcThrough(points[0], points[1], at);
      if (!a) cad.say('ARC  The three points are in line; pick another end point.');
      else { draw({ ...a, layer: curLayer, ...newProps } as Omit<SketchItem, 'id'>, `Arc radius ${m(toM(a.r ?? 0))}`); setPoints([]); cad.say(PROMPT.arc); }
      return;
    }
    if (tool === 'circle2p') {
      if (!last) { setPoints([at]); cad.say('CIRCLE  Specify other end of the diameter:'); return; }
      const q = circle2P(last, at);
      if (q.r > 0) draw({ kind: 'circle', layer: curLayer, pts: [q.c], r: q.r, ...newProps }, `Circle radius ${m(toM(q.r))}`);
      setPoints([]); cad.say(PROMPT.circle2p); return;
    }
    if (tool === 'circle3p') {
      if (points.length < 2) { setPoints((p) => [...p, at]); cad.say(points.length ? 'CIRCLE  Specify third point on the circle:' : 'CIRCLE  Specify second point on the circle:'); return; }
      const q = circleThrough(points[0], points[1], at);
      if (!q) { cad.say('CIRCLE  The three points are in line; pick another third point.'); return; }
      draw({ kind: 'circle', layer: curLayer, pts: [q.c], r: q.r, ...newProps }, `Circle radius ${m(toM(q.r))}`);
      setPoints([]); cad.say(PROMPT.circle3p); return;
    }
    if (tool === 'circled') {
      if (!last) { setPoints([at]); cad.say('CIRCLE  Specify diameter (a point, or type it):'); return; }
      finishCircle(distance(last, at) / 2); return;
    }
    if (tool === 'arcsce') {
      if (points.length < 2) { setPoints((p) => [...p, at]); cad.say(points.length ? 'ARC  Specify end point (anticlockwise):' : 'ARC  Specify center point:'); return; }
      const a = arcStartCentreEnd(points[0], points[1], at);
      if (!a) cad.say('ARC  Pick an end point away from the centre.');
      else { draw({ ...a, layer: curLayer, ...newProps } as Omit<SketchItem, 'id'>, `Arc radius ${m(toM(a.r ?? 0))}`); setPoints([]); cad.say(PROMPT.arcsce); }
      return;
    }
    if (tool === 'polygon') {
      if (!last) { setPoints([at]); cad.say(`POLYGON  Specify radius (a point, or type it), or [Inscribed/Circumscribed] <${polyIn ? 'I' : 'C'}>:`); return; }
      finishPolygon(at); return;
    }
    if (tool === 'ellipse') {
      if (points.length < 2) { setPoints((p) => [...p, at]); cad.say(points.length ? 'ELLIPSE  Specify distance to the other axis:' : ellAxis ? 'ELLIPSE  Specify other end of the axis:' : 'ELLIPSE  Specify end of the axis:'); return; }
      finishEllipse(at); return;
    }
    if (tool === 'wipeout') {
      if (cloudPoly) {
        if (points.length >= 3 && distance(at, points[0]) <= 8 * pixel) { finishMask(points); return; }
        setPoints((p) => [...p, at]); cad.say(`MASK  Specify next point${points.length >= 2 ? ', Enter or C to close' : ''}:`); return;
      }
      if (!last) { setPoints([at]); cad.say('MASK  Specify opposite corner:'); return; }
      finishMask(rectangle(last, at)); return;
    }
    if (tool === 'revcloud') {
      if (cloudAsk?.step === 'object') { pickCloudObject(at, pixel); return; }
      if (cloudAsk?.step === 'arc') { cad.say('REVCLOUD  Type an arc length greater than zero:'); return; }
      // A point given at Reverse direction answers No and starts the next cloud.
      if (cloudAsk) setCloudAsk(null);
      if (cloudPoly) {
        if (points.length >= 3 && distance(at, points[0]) <= 8 * pixel) { finishCloud(points); return; }
        setPoints((p) => [...p, at]); cad.say(`REVCLOUD  Specify next point${points.length >= 2 ? ', Enter or C to close' : ''}:`); return;
      }
      if (!last) { setPoints([at]); cad.say('REVCLOUD  Specify opposite corner:'); return; }
      finishCloud(rectangle(last, at)); return;
    }
    if (tool === 'mtext') {
      if (edNote) return; // the words are being typed: the box takes the clicks
      if (!last) { setPoints([at]); setMtAsk(null); cad.say(MTEXT_CORNER); return; }
      openNote(last, at); return;
    }
    if (tool === 'text') {
      // A title block field from the Properties palette: placed as it is.
      if (cad.textPreset) {
        const pre = cad.textPreset;
        if (pre.text === LOGO_FIELD && view) {
          // The logo area: a dashed rectangle about the point with the field at its centre; stretch it to size.
          let next = project;
          for (const it of logoItems({ x: at[0] - LOGO_BOX.w / 2, y: at[1] - LOGO_BOX.h / 2, w: LOGO_BOX.w, h: LOGO_BOX.h }, () => '')) next = addSketch(next, view.file, { ...it, layer: pre.layer }).project;
          change(next, 'Logo area · stretch the rectangle to size · ⌘Z to undo');
        } else draw({ kind: 'text', layer: pre.layer, pts: [at], text: pre.text, h: pre.h }, `Field ${pre.text}`);
        cad.setTextPreset(null); cad.say(PROMPT.text); return;
      }
      // The current text style's height, else (0) asked each time from the annotation text height.
      const style = currentTextStyle(project);
      cad.setTextAt(at);
      if (style.heightMm > 0) { setTextAsk({ step: 'rot', mm: style.heightMm, rot: 0 }); cad.say('TEXT  Specify rotation angle <0>:'); }
      else { setTextAsk({ step: 'height', mm: anno.textMm, rot: 0 }); cad.say(`TEXT  Specify height <${anno.textMm} mm>:`); }
      input.current?.focus(); return;
    }
    if (tool === 'hatchedit') { heClick(at, pixel); return; }
    if (tool === 'boundary') {
      const o = areaAround(at, boundIsl);
      if (!o) { cad.say('BOUNDARY  No closed area around that point. Click inside one, or Enter:'); return; }
      // The outline (a circle stays a circle) and, with islands on, a closed polyline for each island, on the current layer.
      const outer: Omit<SketchItem, 'id'> = o.circle ? { kind: 'circle', layer: curLayer, pts: [o.circle.c], r: o.circle.r } : { kind: 'pline', layer: curLayer, pts: o.pts, closed: true };
      const isl = o.holes.map((h, i): Omit<SketchItem, 'id'> => {
        const src = sketch.find((x) => x.id === o.islandIds[i]);
        return src?.kind === 'circle' && src.r ? { kind: 'circle', layer: curLayer, pts: [src.pts[0]], r: src.r } : { kind: 'pline', layer: curLayer, pts: h, closed: true };
      });
      change([outer, ...isl].reduce((q, x) => addSketch(q, fileOf(), x).project, project), `BOUNDARY  1 polyline${isl.length ? ` and ${isl.length} island${isl.length === 1 ? '' : 's'}` : ''} made · ⌘Z to undo`);
      return;
    }
    if (tool === 'hatch') {
      if (hatchPick !== 'point') { hatchClick(at, pixel); return; }
      const o = areaAround(at, hatchOpts.islands);
      if (!o) { cad.say('HATCH  No closed object, room or area bounded by lines around that point: draw a closed polyline first.'); return; }
      makeHatch(o);
      return;
    }
    if (tool === 'leader') { setPoints((p) => [...p, at]); cad.say(points.length ? 'LEADER  Next point, or type the text and Enter:' : 'LEADER  Specify next point:'); if (points.length) input.current?.focus(); return; }
    if (tool === 'rtag') {
      const room = roomAtPoint(at);
      if (!room) { cad.say('ROOMTAG  No room with an outline there: add it first (Room area, Trace or Rooms).'); return; }
      const c = centreOf(room.outline!.map(([x, y]): Pt => [x / units.factor, y / units.factor]));
      if (view) change(roomTagItems(room.name, room.areaM2, c, textH).reduce((q, x) => addSketch(q, view.file, x).project, project), `Room tag ${room.name} · ⌘Z to undo`);
      return;
    }
    if (tool === 'planbase') {
      cad.setTool('none');
      if (!view || !floor || !levelSet) { cad.say('PLANBASE  This drawing is not a level\'s plan yet: choose its Level first.'); return; }
      change(withPlanBase(project, floor.ref, { x: at[0], y: at[1] }), `Base point of ${floorLabel(project.building, floor)} set · ⌘Z to undo`);
      return;
    }
    if (tool === 'base') { applyBasePoint(at); return; }
    if (tool === 'north') { if (view) change(northArrowItems(at, textH).reduce((q, x) => addSketch(q, view.file, x).project, project), 'North arrow · ⌘Z to undo'); cad.setTool('none'); return; }
    if (tool === 'dim' || tool === 'dimlin' || tool === 'dimal') {
      const name = tool === 'dim' ? 'DIM' : tool === 'dimlin' ? 'DIMLINEAR' : 'DIMALIGNED';
      // DIM takes its kind from what is clicked first: an arc its radius, a circle its diameter, a line its two ends;
      // a snapped point, a typed one or nothing under the click starts one between two points.
      if (tool === 'dim' && radPick) {
        const item = radialItem(radPick, at, radPick.k ?? 'diameter');
        draw(item, `${radPick.k === 'radius' ? 'Radius' : 'Diameter'} dimension ${dimLabel(item as SketchItem, units.factor)}`);
        setRadPick(null); cad.say(PROMPT.dim); return;
      }
      if (tool === 'dim' && !points.length && pixel > 1e-6 && dimPicksObject(cursor.snap)) {
        const { round, line } = await roundOrLineAt(at, pixel);
        if (round) { const k = round.ends ? 'radius' : 'diameter'; setRadPick({ c: round.c, r: round.r, k }); cad.say(`DIM  ${k === 'radius' ? 'Radius of the arc' : 'Diameter of the circle'}: dimension line location:`); return; }
        if (line && distance(line[0], line[1]) > 0) { setPoints([line[0], line[1]]); cad.say('DIM  The line picked: dimension line location:'); return; }
      }
      if (points.length < 2) { setPoints((p) => [...p, at]); cad.say(points.length ? `${name}  Specify dimension line location:` : `${name}  Specify second extension line origin:`); return; }
      // Linear: horizontal or vertical by where the line is dragged; DIM is aligned beside an oblique pair, as Aligned
      // always is. It measures along its line.
      const dir = tool === 'dimlin' ? linearDir(points[0], points[1], at) : tool === 'dim' ? dimDirFor(points[0], points[1], at) : undefined;
      const len = dimMeasure({ pts: points, dir });
      // A dimension of a style keeps no text: it is measured (in the style's unit) wherever it is drawn or saved.
      draw({ kind: 'dim', layer: dimLayerNow, pts: [points[0], points[1], at], ...(dir !== undefined ? { dir } : {}), ...(newDim() ?? { text: toM(len).toFixed(2), h: textH * 0.8 }) }, `${dir === undefined ? 'Aligned dimension' : 'Linear dimension'} ${m(toM(len))}`);
      setPoints([]); cad.say(PROMPT[tool]); return;
    }
    if (tool === 'dimcont' || tool === 'dimbase') {
      const name = tool === 'dimcont' ? 'DIMCONTINUE' : 'DIMBASELINE';
      if (!lastDim) { cad.say(`${name}  No dimension on this drawing to go on from: draw one first (DIM or DLI).`); return; }
      const next = chainDim(lastDim, at);
      if (!next) { cad.say(`${name}  That point measures nothing along the dimension line.`); return; }
      const len = dimMeasure(next);
      // One drawn before dimension styles carries its length as text: so does the next.
      const id = draw({ ...(next.look ? next : { ...next, text: toM(len).toFixed(2) }), layer: dimLayerNow }, `${tool === 'dimcont' ? 'Continued' : 'Baseline'} dimension ${m(toM(len))}`);
      if (id) setCmdSteps((s) => pushItemsUndo(s, [id]));
      cad.say(PROMPT[tool]); return;
    }
    if (tool === 'none') {
      const d = deviceAt(at, pixel);
      const skHit = shiftKey && !d ? hitAt(pickable, at, pickR * pixel) : undefined;
      if (d && shiftKey) {
        const items = pickedKeys.has(d.key) ? pickedItems.filter((x) => x.key !== d.key) : [...pickedItems, d];
        pick(items, pickedSk, pickedDw); cad.say(`SEL  ${picks(items.length + pickedSk.length + pickedDw.length)}`); return;
      }
      if (skHit) {
        const sks = toggleGroupSelection(pickedSk, skHit, pickable, groups, groupSelect);
        pick(pickedItems, sks, pickedDw); cad.say(`SEL  ${picks(pickedItems.length + sks.length + pickedDw.length)}`); return;
      }
      // Shift-click on an object of the opened drawing adds it to what is picked (or takes it off).
      const dwHit = shiftKey && !d ? await view.pick(at[0], at[1], pickR * pixel, pickOn) : null;
      if (dwHit) {
        const dws = pickedKeys.has(`dw:${dwHit.handle}`) ? pickedDw.filter((o) => o.handle !== dwHit.handle) : [...pickedDw, dwHit];
        pick(pickedItems, pickedSk, dws); cad.say(`SEL  ${picks(pickedItems.length + pickedSk.length + dws.length)}`); return;
      }
      setPicked([]);
      if (d) { cad.setSelected(d.key); setResult({ kind: 'device', it: d }); cad.say(`LIST  ${d.label}${d.detail ? ` · ${d.detail}` : ''}${d.room ? ` · ${d.room}` : ''}`); return; }
      cad.setSelected(null);
      const sk = hitAt(pickable, at, pickR * pixel);
      if (sk) {
        const exp = expandPickable([sk], pickable, groups, groupSelect);
        if (exp.length > 1) {
          const grp = groupOfItem(groups, sk.id);
          pick([], exp);
          cad.say(`LIST  Group ${grp?.name ?? ''} (${exp.length} objects)`);
          return;
        }
        cad.setSelected(`sk:${sk.id}`); setResult({ kind: 'sketch', it: sk }); cad.say(`LIST  ${sk.tray ? `Cable tray ${sk.tray.widthMm} mm, ${m(toM(trayLength(sk)))}${sk.tray.route ? ` on route ${sk.tray.route}` : ', no route'}` : sk.cable ? `Cable route of ${cableLabels[sk.id] ?? sk.cable.feederId}, ${m(toM(pathLength(sk.pts)))}` : sk.kind === 'pline' ? 'Polyline' : sk.kind} on ${sk.layer} (drawn here)`); return;
      }
      const o = await view.pick(at[0], at[1], pickR * pixel, pickOn);
      setResult(o ? { kind: 'object', o } : null);
      if (o) cad.say(`LIST  ${o.kind}${o.block ? ` ${o.block}` : ''} on ${view.info.layers[o.layer]?.name ?? '?'}${o.length !== undefined && !o.closed ? `, length ${m(toM(o.length))}` : ''}${o.area !== undefined ? `, area ${m2(toM2(o.area))}` : ''}`);
    } else if (tool === 'dist') {
      if (points.length === 0) { setPoints([at]); setResult(null); cad.say('DI  Specify second point:'); return; }
      const a = points[0];
      setResult({ kind: 'dist', a, b: at });
      cad.say(`Distance = ${m(toM(distance(a, at)))}, Angle = ${angleDeg(a, at).toFixed(2)}°, ΔX = ${m(toM(at[0] - a[0]))}, ΔY = ${m(toM(at[1] - a[1]))}`);
      setPoints([]);
    } else if (tool === 'area' || tool === 'trace') {
      if (objectMode && tool === 'area') {
        const o = await view.pick(at[0], at[1], pickR * pixel, pickOn, true);
        if (!o || o.area === undefined) { cad.say('AREA  That is not a closed object (polyline, circle, hatch). Select a closed object:'); return; }
        const segs: Pt[] = [];
        for (let i = o.seg_start; i < o.seg_end; i += 1) segs.push([view.segs[i * 4] + view.info.origin[0], view.segs[i * 4 + 1] + view.info.origin[1]]);
        setResult({ kind: 'area', points: segs, how: 'object' });
        cad.say(`Area = ${m2(toM2(o.area))}${o.length !== undefined ? `, Perimeter = ${m(toM(o.length))}` : ''}`);
        return;
      }
      if (points.length >= 3 && distance(at, points[0]) <= 8 * pixel) { finishArea(points); return; }
      if (points.length === 0) setResult(null);
      setPoints((p) => [...p, at]);
      cad.say(`${tool === 'trace' ? 'TRACE' : 'AREA'}  Specify next corner point or press Enter to close:`);
    } else if (tool === 'dev') {
      if (!floor) { cad.say('DEV  Add the building and its levels in Building information first; devices are kept per level.'); return; }
      try {
        const [x, y] = [at[0] * units.factor, at[1] * units.factor];
        const r = 'elv' in item.kind ? placeElv(project, (ELV_PALETTE.find((e) => e.id === item.id) ?? ELV_PALETTE[0]).kind.elv, floor.ref, x, y)
          : placeItem(project, item, floor.ref, x, y, { feederId: cad.feederId, boardId: cad.boardId, rot: devRot });
        change(r.project, `${r.message} · ⌘Z to undo`); cad.usedDevice(item.id);
        // A circuit at or over the most the Rules sheet allows says so, and names the next one with room.
        const max = pointMax(devType), now = r.project.feeders.find((f) => f.id === cad.feederId);
        if (devType && max !== undefined && now && (now.points?.[devType] ?? 0) >= max) {
          const n = now.points![devType]!, nx = nextWithRoom(finalCircuits(r.project), now, devType);
          const nxName = nx && (nx.boardId === now.boardId ? circuitWay(nx) : circuitLabel(r.project, nx));
          setTimeout(() => cad.say(`DEV  ${circuitLabel(r.project, now)} is ${n > max ? 'over' : 'full'}: ${n} of ${max} (Rules sheet).${nx ? ` Next with room: ${nxName} — Tab to use it, or pick a circuit` : ' No circuit with room: pick a circuit, or add one in the load schedule'}`));
        }
      } catch (e) { cad.say(`DEV  ${e instanceof Error ? e.message : String(e)}`); }
    } else if (tool === 'wire') {
      wireOne(at, pixel);
    } else if (tool === 'fill') {
      if (!floor) { cad.say('FILL  Add the building and its levels in Building information first.'); return; }
      const level = { building: floor.ref.building, level: floor.ref.level }, here = roomAtPointOf(project, floor, at, units.factor);
      if (here && roomScope !== 'room') {
        const { rooms, left } = roomsInScope(project, here, roomScope);
        const r = fillRooms(project, level, fillItem.kind.elv, rooms.map((x) => ({ name: x.name, outline: x.outline! })));
        const message = left ? r.message.replace(' · ⌘Z to undo', ` — ${left} more over ${ROOM_SCOPE_MAX} rooms a run · ⌘Z to undo`) : r.message;
        if (r.next) change(r.next, message); else cad.say(`FILL  ${message}`);
        return;
      }
      const r = fillAt(project, level, fillItem.kind.elv, [at[0] * units.factor, at[1] * units.factor]);
      if (r.next) change(r.next, r.message); else cad.say(`FILL  ${r.message}`);
    } else if (tool === 'lux') {
      if (!floor) { cad.say('LUX  Add the building and its levels in Building information first.'); return; }
      const room = roomAtPointOf(project, floor, at, units.factor);
      if (!room) { cad.say('LUX  No room with an outline there: add it first (Room area, Trace or Rooms).'); return; }
      const r = lightingOf(project, room, { ...luxSet, lux: undefined, ceil: undefined, wp: undefined });
      setLuxRoom(room.id); setLuxSet((s) => ({ ...s, lux: undefined, ceil: undefined, wp: undefined }));
      cad.say(r.result.invalid ? `LUX  ${room.name}: ${r.result.invalid}` : `LUX  ${room.name}: ${r.result.count} light${r.result.count === 1 ? '' : 's'} for ${r.input.targetLux} lx — set the luminaire and circuit, then Place.`);
    } else if (tool === 'sockroom') {
      if (!floor) { cad.say('SOCK  Add the building and its levels in Building information first.'); return; }
      if (sockOf?.outline && sockLayout && sockRoom) {
        // A socket within reach of the click is taken off (or put back); else a wall within 0.3 m is left out (or taken back).
        const reach = Math.max(rUnits, 8 * pixel);
        const hit = sockLayout.all.filter((q) => distance(at, [q.at[0] / units.factor, q.at[1] / units.factor]) <= reach).sort((a, b) => distance(at, [a.at[0] / units.factor, a.at[1] / units.factor]) - distance(at, [b.at[0] / units.factor, b.at[1] / units.factor]))[0];
        if (hit) { setSockOff((o) => (o.includes(hit.key) ? o.filter((k) => k !== hit.key) : [...o, hit.key])); return; }
        const wall = wallNear(sockOf.outline, [at[0] * units.factor, at[1] * units.factor], 0.3);
        if (wall !== undefined) setSockSkip((w) => (w.includes(wall) ? w.filter((x) => x !== wall) : [...w, wall]));
        return;
      }
      const room = roomAtPointOf(project, floor, at, units.factor);
      if (!room) { cad.say('SOCK  No room with an outline there: add it first (Room area, Trace or Rooms).'); return; }
      const l = socketLayout(room.outline!, { spacingM: Number(sockSet.spacing) || 0, skip: [], off: [] });
      setSockRoom(room.id); setSockSkip([]); setSockOff([]);
      cad.say(`SOCK  ${room.name}: ${l.sockets.length} socket${l.sockets.length === 1 ? '' : 's'} on ${m(l.usedM)} of wall — click a wall to leave it out, a socket to take it off, then Place.`);
    } else if (tool === 'roomtemplate') {
      if (!floor) { cad.say('RDT  Add the building and its levels in Building information first.'); return; }
      const room = roomAtPointOf(project, floor, at, units.factor);
      if (!room) { cad.say('RDT  No room with an outline there: add it first (Room area, Trace or Rooms).'); return; }
      setRoomTemplateRoom(room.id);
      if (!roomTemplateLighting) setRoomTemplateLighting(circuits.find((f) => (f.points?.ltg ?? 0) > 0 || /light/i.test(f.name ?? ''))?.id ?? '');
      if (!roomTemplatePower) setRoomTemplatePower(circuits.find((f) => (f.points?.s13t ?? 0) > 0 || (f.points?.s13 ?? 0) > 0 || /power|socket/i.test(f.name ?? ''))?.id ?? '');
      cad.say(`RDT  ${room.name}: review the bounded proposal and circuits, then Approve.`);
    } else if (tool === 'em') {
      if (!floor) { cad.say('EM  Add the building and its levels in Building information first.'); return; }
      const atM: Pt = [at[0] * units.factor, at[1] * units.factor];
      if (emSet.mode === 'route') { setPoints((p) => [...p, at]); cad.say(`EM  Specify next point of the escape route${points.length ? ', Enter to finish' : ''}:`); return; }
      if (emSet.mode === 'point') { setEm((e) => ({ ...e, points: [...e.points, { at: atM, kind: emSet.kind }] })); cad.say(`EM  ${EMPHASIS_LABEL[emSet.kind]} marked.`); return; }
      const room = roomAtPointOf(project, floor, at, units.factor);
      if (!room) { cad.say('EM  No room with an outline there: add it first (Room area, Trace or Rooms).'); return; }
      const on = em.rooms.includes(room.id);
      setEm((e) => ({ ...e, rooms: on ? e.rooms.filter((x) => x !== room.id) : [...e.rooms, room.id] }));
      cad.say(on ? `EM  ${room.name}: open area taken off.` : `EM  ${room.name} (${m2(room.areaM2)}): open area${room.areaM2 > OPEN_AREA_M2 ? '' : ' — 60 m² or less: needed only when an escape route passes through it'}.`);
    } else if (tool === 'room') {
      const r = roomAround(walls, at, units.factor);
      if (!r) { cad.say('ROOM AREA  No closed room around that point (open to the outside, or over 50 m across). Use AREA and click its corners.'); return; }
      setResult({ kind: 'area', points: r.points, how: 'room', name: nameInside(r.points) });
      cad.say(`Room area = ${m2(toM2(r.area))}`);
    } else if (tool === 'name') {
      const o = await view.pick(at[0], at[1], pickR * pixel, pickOn);
      const text = o?.text?.trim();
      if (!text) { cad.say('NAME  That is not a text. Click the room name on the drawing:'); return; }
      if (result?.kind === 'area' && result.how !== 'object') { setResult({ ...result, name: text }); cad.say(`NAME  ${text} — Add as room… to add it`); return; }
      const room = floor && roomAtPoint(at);
      if (!room) { cad.say(`NAME  “${text}” is not inside a room yet: find the room first (Click inside or Trace).`); return; }
      if (room.name.toLowerCase() === text.toLowerCase()) { cad.say(`NAME  ${room.name} already`); return; }
      change(renameRoom(project, room.id, text), `${room.name} renamed ${text} · ⌘Z to undo`);
    }
  }

  /** The smallest room of the plan's level whose outline (metres) is around a point (drawing units). */
  const roomAtPoint = (at: Pt) => (floor ? roomAtPointOf(project, floor, at, units.factor) : undefined);

  /** Add found rooms: the closed outlines on the room-outline layers (Layer roles), named by the text inside, added to
   * Building information on the plan's level (a room found again keeps its ID; one undo step). */
  /** DETECTROOMS: every room round a room-name text, found from the walls (the drawing's, or a reference's lines and
   * texts), each once, named by its text, added to the level (as ROOMS adds them). */
  function detectRoomsFrom(r?: CadRef) {
    if (!view) return;
    if (!floor) { cad.say('DETECTROOMS  Add the building and its levels in Building information first; rooms are kept per level.'); return; }
    const pl = r ? xr.placed.find((x) => x.ref.name === r.name) : undefined;
    if (r && !pl) { cad.say(`DETECTROOMS  ${r.name} is not loaded: Reload it first.`); return; }
    const w: [Pt, Pt][] = pl ? Array.from({ length: pl.segs.length / 4 }, (_, i): [Pt, Pt] => [[pl.segs[i * 4], pl.segs[i * 4 + 1]], [pl.segs[i * 4 + 2], pl.segs[i * 4 + 3]]]) : walls;
    const texts = pl ? placeRefExtras(pl.g, pl.ref).texts.map((t) => ({ x: t.x, y: t.y, s: t.s, layer: pl.g.layers[t.layer]?.name }))
      : (drawn?.info.texts ?? []).filter((t) => layersOn[t.layer]).map((t) => ({ x: t.x, y: t.y, s: t.s, layer: view.info.layers[t.layer]?.name }));
    const { seeds, capped } = seedsOf(texts);
    if (!w.length || !seeds.length) { cad.say(`DETECTROOMS  ${!w.length ? 'No wall lines shown' : 'No room names (texts) shown'}${r ? ` in ${r.name}` : ''}: rooms are found round their name texts.`); return; }
    const found = detectRooms(seeds, (at) => roomAround(w, at, units.factor), 0.5 / units.factor ** 2);
    if (!found.length) { cad.say('DETECTROOMS  No closed room round any room name: the walls may be open, or on a layer that is off. Use RA (click inside) or Trace.'); return; }
    const k = units.factor, rooms = found.map((f) => pickedRoom(project, f.name, f.area * k * k, view.file, floor.ref, f.points.map(([x, y]): Pt => [Math.round(x * k * 1000) / 1000, Math.round(y * k * 1000) / 1000])));
    const { project: next } = putRooms(project, rooms, floor.ref, roles);
    change(next, `DETECTROOMS  ${rooms.length} room${rooms.length === 1 ? '' : 's'} found from the walls${r ? ` of ${r.name}` : ''} on ${floorLabel(project.building, floor)}, ${m2(rooms.reduce((t, x) => t + x.areaM2, 0))} in all${capped ? ' (the first 400 room names tried)' : ''} · ⌘Z to undo`);
  }
  function addFound() {
    if (!view) return;
    if (!floor) { cad.say('ROOMS  Add the building and its levels in Building information first; rooms are kept per level.'); return; }
    if (!roles.some((r) => r.role === 'room')) { cad.say('ROOMS  No layer has the role Room outline: set it in File → Layer roles, or use Click inside / Trace.'); cad.setShowRoles(true); return; }
    const code = CAD_UNITS.find((u) => u.id === units.unit)!.code;
    const { rooms, zones } = roomsFromPlan(planOfView(drawn ?? view, code, layersOn), roles, project.cadLength);
    if (!rooms.length) { cad.say('ROOMS  No closed outlines on the room-outline layers that are shown. Use Click inside or Trace.'); return; }
    const { project: next } = putRooms(project, rooms.map((r) => ({ ...r, file: view.file })), floor.ref, roles);
    const label = floorLabel(project.building, floor);
    change(next, `${rooms.length} room${rooms.length === 1 ? '' : 's'} from the plan on ${label}${rooms.some((r) => !r.named) ? ` (${rooms.filter((r) => !r.named).length} without a name: Pick name)` : ''}${zones ? ` · ${zones} zone outline${zones === 1 ? '' : 's'} left out` : ''}${levelSet ? '' : ' — level not set: File → Level'} · ⌘Z to undo`);
  }

  function finishPline(closed: boolean) {
    if (points.length >= 2) draw({ kind: 'pline', layer: curLayer, pts: points, closed, ...newProps }, `Polyline (${points.length} points${closed ? ', closed' : ''})`);
    setPoints([]); cad.say(PROMPT.pline);
  }
  /** A cable route along the points clicked, for the cable chosen. */
  function finishCable() {
    const feeder = project.feeders.find((f) => f.id === cad.cableFeeder);
    if (!feeder) cad.say('ROUTE  Choose the cable first (the panel on the right).');
    else if (points.length >= 2) draw({ kind: 'pline', layer: CABLE_LAYER, pts: points, cable: { feederId: feeder.id } }, `Cable route of ${cableLabel(project, feeder)}: ${m(toM(pathLength(points)))}`);
    setPoints([]); cad.say(PROMPT.cable);
  }
  /** Bounded LV-only route search between two clicked points. The planner keeps no grid after this result is made. */
  function findLvRoute(startAt: Pt, endAt: Pt) {
    const feeder = project.feeders.find((f) => f.id === cad.cableFeeder);
    setPoints([]); setLvRouteSelected(0);
    if (!feeder) { setLvRoutePlan({ ok: false, code: 'invalid', message: 'Choose the LV cable first.' }); cad.say('ROUTE  Choose the LV cable first.'); return; }
    if (feeder.elvLoad) { setLvRoutePlan({ ok: false, code: 'invalid', message: 'Optimal routing is LV-only in this release. Draw this ELV supply route manually.' }); cad.say('ROUTE  Optimal routing is LV-only in this release.'); return; }
    if (!wallLayerIds.length || !routeWalls.length) {
      const message = 'No shown drawing layer is mapped as Wall. Set Wall in File → Layer roles, then try again.';
      setLvRoutePlan({ ok: false, code: 'invalid', message }); cad.say(`ROUTE  ${message}`); return;
    }
    const result = planLvRoutes({
      start: [startAt[0] * units.factor, startAt[1] * units.factor],
      end: [endAt[0] * units.factor, endAt[1] * units.factor],
      walls: routeWalls,
      metresPerUnit: units.factor,
      settings: { options: lvRouteOptions, precision: lvRoutePrecision }
    });
    setLvRoutePlan(result);
    if (result.ok) cad.say(`ROUTE  ${result.routes.length} bounded LV option${result.routes.length === 1 ? '' : 's'} found · recommended ${result.routes[0].lengthM.toFixed(1)} m · choose and approve in the panel.`);
    else cad.say(`ROUTE  ${result.message}`);
  }
  /** System-first ELV route search: walls are hard obstacles, LV routes are segregation exclusions and matching
   * containment is a preference. All three geometry sets stay in drawing units until the bounded planner rasterises. */
  function findElvRoute(startAt: Pt, endAt: Pt) {
    setPoints([]); setLvRouteSelected(0);
    if (!floor || !levelSet) { setLvRoutePlan({ ok: false, code: 'invalid', message: 'Set this drawing\'s level in File → Level first.' }); return; }
    if (!wallLayerIds.length || !routeWalls.length) {
      const message = 'No shown drawing layer is mapped as Wall. Set Wall in File → Layer roles, then try again.';
      setLvRoutePlan({ ok: false, code: 'invalid', message }); cad.say(`ROUTE  ${message}`); return;
    }
    const result = planLvRoutes({
      start: [startAt[0] * units.factor, startAt[1] * units.factor], end: [endAt[0] * units.factor, endAt[1] * units.factor],
      walls: routeWalls, avoid: lvPowerRouteSegments, preferred: elvPreferredSegments, metresPerUnit: units.factor,
      settings: { options: lvRouteOptions, precision: lvRoutePrecision, avoidClearanceM: ELV_ROUTE_RULES[elvRouteSystem].separationM, preferredClearanceM: 0.5, offPreferredPenalty: elvPreferredSegments.length ? 0.35 : 0 }
    });
    setLvRoutePlan(result);
    if (result.ok) {
      const check = checkElvRoute(elvRouteSystem, result.routes[0].lengthM);
      cad.say(`ROUTE  ${result.routes.length} bounded ${SYSTEM_LABEL[elvRouteSystem]} option${result.routes.length === 1 ? '' : 's'} found · recommended ${result.routes[0].lengthM.toFixed(1)} m · ${check.status}.`);
    } else cad.say(`ROUTE  ${result.message}`);
  }
  function resetLvRoute() { setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0); cad.say(routeService === 'elv' ? `ROUTE  ${SYSTEM_LABEL[elvRouteSystem]}: click the source point:` : 'ROUTE  Click the LV route source point:'); }
  /** Approves one proposed route, replacing this drawing's earlier pieces for the feeder and updating schedules in the
   * same undoable project change. */
  function approveLvRoute() {
    if (!view || !lvRoutePlan?.ok) return;
    const feeder = project.feeders.find((f) => f.id === cad.cableFeeder);
    const route = lvRoutePlan.routes[Math.min(lvRouteSelected, lvRoutePlan.routes.length - 1)];
    if (!feeder || feeder.elvLoad || !route) return;
    const old = sketch.filter((it) => it.cable?.feederId === feeder.id).length;
    const withoutOld = old ? withSketchItems(project, view.file, sketch.filter((it) => it.cable?.feederId !== feeder.id)) : project;
    const added = addSketch(withoutOld, view.file, { kind: 'pline', layer: CABLE_LAYER, pts: route.points.map(([x, y]): Pt => [x / units.factor, y / units.factor]), cable: { feederId: feeder.id } }).project;
    const updated = updateSchedules(added, planDrawings(added, { file: view.file, insunits: view.info.units }));
    const letter = String.fromCharCode(65 + Math.min(lvRouteSelected, lvRoutePlan.routes.length - 1));
    const summary = updated.lengths || updated.feederTrays || updated.trays.length ? scheduleSummary(updated) : 'schedules already matched';
    change(updated.project, `LV route ${letter} approved for ${cableLabel(project, feeder)}: ${route.lengthM.toFixed(1)} m${old ? ` · replaced ${old} earlier route piece${old === 1 ? '' : 's'}` : ''} · ${summary} · ⌘Z to undo`);
    setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0);
  }
  /** Stores only the approved ELV route in metres; alternatives and search arrays are discarded. */
  function approveElvRoute() {
    if (!floor || !levelSet || !lvRoutePlan?.ok) return;
    const route = lvRoutePlan.routes[Math.min(lvRouteSelected, lvRoutePlan.routes.length - 1)];
    if (!route) return;
    const check = checkElvRoute(elvRouteSystem, route.lengthM);
    if (check.status === 'fail') { cad.say(`ROUTE  ${check.text}; choose another route.`); return; }
    const saved = approveElvCadRoute(project, { building: floor.ref.building, level: floor.ref.level }, elvRouteSystem, route.points, elvPreferredSegments.length > 0);
    const letter = String.fromCharCode(65 + Math.min(lvRouteSelected, lvRoutePlan.routes.length - 1));
    change(saved.project, `${saved.route.id} · ${SYSTEM_LABEL[elvRouteSystem]} route ${letter} approved: ${route.lengthM.toFixed(1)} m · ${check.status === 'review' ? 'length review required' : 'length check passed'} · ELV cable route schedule updated · ⌘Z to undo`);
    setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0);
  }
  /** Update schedules: tray route lengths and fittings, feeder lengths and tray routes, from every level's plan. */
  function schedules() {
    if (!view) return;
    const u = updateSchedules(project, planDrawings(project, { file: view.file, insunits: view.info.units }));
    const same = JSON.stringify([u.project.trays, u.project.feeders]) === JSON.stringify([project.trays, project.feeders]);
    if (same) { cad.say(`SCHED  Up to date: ${scheduleSummary(u)}`); return; }
    change(u.project, `Schedules updated: ${scheduleSummary(u)} · ⌘Z to undo`);
  }
  /** A cable tray run along the points clicked, at the chosen width; on a tray route only once one is chosen. */
  function finishTray() {
    if (points.length >= 2) {
      const { widthMm, service, route } = cad.tray;
      const it = { kind: 'pline' as const, layer: TRAY_LAYER, pts: points, tray: { widthMm, service, ...(route ? { route } : {}) } };
      draw(it, `Cable tray ${widthMm} mm ${service.toLowerCase()}, ${m(toM(trayLength({ ...it, id: '' })))}${route ? ` on route ${route}` : ' (no route: assign one when you know it)'}`);
    }
    setPoints([]); cad.say(PROMPT.tray);
  }
  function finishCircle(r: number) {
    if (!points[0] || r <= 0) return;
    draw({ kind: 'circle', layer: curLayer, pts: [points[0]], r, ...newProps }, `Circle radius ${m(toM(r))}`);
    setPoints([]); setCircleDia(false); cad.say(PROMPT[tool] ?? PROMPT.circle);
  }
  /** A regular polygon round the centre clicked, its corners (or its sides' middles) on the circle through `at`. */
  function finishPolygon(at: Pt) {
    const c = points[0];
    if (!c || distance(c, at) <= 0) return;
    draw({ kind: 'pline', layer: curLayer, pts: polygonPts(c, at, polySides, polyIn), closed: true, ...newProps }, `Polygon of ${polySides} sides, ${polyIn ? 'inscribed in' : 'circumscribed about'} radius ${m(toM(distance(c, at)))}`);
    setPoints([]); cad.say(PROMPT.polygon);
  }
  /** An ellipse: from its centre and one axis's end, or from that axis's two ends; `other` gives the other axis. */
  function finishEllipse(other: Pt) {
    const [a, b] = points;
    if (!a || !b) return;
    const e = ellAxis ? ellipseOf([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b, other) : ellipseOf(a, b, other);
    if (!e) { cad.say('ELLIPSE  The other axis has no length; pick a point away from the first axis.'); return; }
    const r = Math.hypot(e.ax![0], e.ax![1]);
    draw({ ...e, layer: curLayer, ...newProps } as Omit<SketchItem, 'id'>, `Ellipse ${m(toM(2 * r))} × ${m(toM(2 * r * (e.ratio ?? 1)))}`);
    setPoints([]); setEllAxis(false); cad.say(PROMPT.ellipse);
  }
  /** A revision cloud round the outline (a rectangle, or the points clicked) on the annotation layer: its arcs as typed,
   * else 15 mm long on paper at the annotation scale. */
  function finishCloud(outline: Pt[]) {
    const arc = cloudArc ?? 15 * unitsPerPaperMm(anno, units.factor);
    if (outline.length < 3 || areaOf(outline).area <= 0) { cad.say('REVCLOUD  The outline has no area; pick another corner.'); return; }
    const id = draw({ kind: 'pline', layer: ANNO_LAYER, pts: outline, closed: true, cloud: arc }, `Revision cloud, arcs ${m(toM(arc))} long`);
    setPoints([]); setCloudPoly(false);
    if (id) { setCloudAsk({ step: 'reverse', id }); cad.say(REVCLOUD_REVERSE_PROMPT); } else cad.say(PROMPT.revcloud);
  }
  function pickCloudObject(at: Pt, pixel: number) {
    if (!view) return;
    const sk = hitAt(pickable.filter(canConvertToCloud), at, pickR * pixel) ?? hitAt(pickable, at, pickR * pixel);
    if (!sk) { cad.say(`REVCLOUD  No drawn object there. ${REVCLOUD_OBJECT_PROMPT.slice(10)}`); return; }
    const arc = cloudArc ?? 15 * unitsPerPaperMm(anno, units.factor);
    const res = convertObjectToCloud(sk, arc);
    if (!res.ok) { cad.say(res.reason); return; }
    change(updateSketch(project, view.file, res.item), `Revision cloud from ${cloudSourceLabel(sk)}, arcs ${m(toM(arc))} long · ⌘Z to undo`);
    setCloudAsk({ step: 'reverse', id: res.item.id }); cad.say(REVCLOUD_REVERSE_PROMPT);
  }
  /** A Mask (MASK, WIPEOUT) over the outline (a rectangle, or the points clicked) on the annotation layer: the paper
   * colour over what was drawn before it; TEXTTOFRONT brings texts, dimensions and leaders back over it. */
  function finishMask(outline: Pt[]) {
    if (outline.length < 3 || areaOf(outline).area <= 0) { cad.say('MASK  The outline has no area; pick another corner.'); return; }
    draw({ kind: 'pline', layer: ANNO_LAYER, pts: outline, closed: true, mask: true }, 'Mask');
    setPoints([]); cad.say(PROMPT.wipeout);
  }

  /** Typed input for an edit tool: an option of its prompt (the capital letters, or the word), a value, or Enter alone
   * (the value in < >, else the end of the step, then of the tool). True when it was one. */
  function editInput(typedC: string): boolean {
    const opt = promptOptions(cad.history[cad.history.length - 1] ?? '').find((o) => o.option.toUpperCase() === typedC);
    const c = opt ? opt.key : typedC, num = isNumber(c) && !c.startsWith('-') ? String(Number(c)) : undefined, CMD = tool.toUpperCase();
    // DRAWORDER after the objects: Front or Back at once; Above or Under then wait for the reference clicked.
    if (tool === 'draworder' && edPhase === 'points') {
      if (drMode === 'above' || drMode === 'under') { if (c) cad.say(`DRAWORDER  Click the reference object. ${DR_REF}`); return true; }
      const k = c || 'B';
      if (k === 'F' || k === 'B') { applyDrawOrder(k === 'F' ? 'front' : 'back'); return true; }
      if (k === 'A' || k === 'U') { setDrMode(k === 'A' ? 'above' : 'under'); cad.say(DR_REF); return true; }
      cad.say(`DRAWORDER  "${c}" is not an option. ${DR_OPTIONS}`); return true;
    }
    if (tool === 'texttofront') {
      const which = ({ T: 'text', D: 'dims', L: 'leaders', A: 'all' } as Record<string, TextKind>)[c || 'A'];
      if (!which) { cad.say(`TEXTTOFRONT  "${c}" is not an option. ${PROMPT.texttofront}`); return true; }
      applyTextToFront(which); return true;
    }
    if (tool === 'offset') {
      if (num) { setEdSet({ ...edSet, offset: num, through: false }); setEdAsk(null); cad.say(`OFFSET  Distance ${f2(num)} m`); if (!edStep) cad.say(PROMPT.offset); return true; }
      if (edStep) { if (c) return false; setEdStep(null); cad.say(PROMPT.offset); return true; }
      if (edAsk === 'offset') {
        if (!c) { setEdAsk(null); cad.say(PROMPT.offset); return true; }
        const s: EditSettings | undefined = c === 'T' ? { ...edSet, through: !edSet.through } : c === 'E' ? { ...edSet, erase: !edSet.erase } : c === 'L' ? { ...edSet, layer: edSet.layer === 'source' ? 'current' : 'source' } : undefined;
        if (!s) return false;
        setEdSet(s);
        cad.say(c === 'T' ? `OFFSET  Through point: ${s.through ? 'Yes' : 'No'}` : c === 'E' ? `OFFSET  Erase source after offsetting: ${s.erase ? 'Yes' : 'No'}` : `OFFSET  Copies on the ${s.layer === 'source' ? "source object's layer" : `current layer (${curLayer})`}`);
        cad.say(editPrompt('offset', s)); return true;
      }
      if (!c || c === 'E') { cad.setTool('none'); return true; }
      return false;
    }
    if (tool === 'fillet' || tool === 'chamfer') {
      const fil = tool === 'fillet';
      if (edAsk === 'radius' || edAsk === 'd1' || edAsk === 'd2') {
        if (c && !num) return false;
        const s = num ? { ...edSet, [edAsk]: num } : edSet;
        setEdSet(s);
        if (edAsk === 'd1') { setEdAsk('d2'); cad.say(`CHAMFER  Specify second chamfer distance <${f2(s.d2)}>:`); return true; }
        setEdAsk(null); cad.say(editPrompt(tool, s)); return true;
      }
      if (num) { const s = fil ? { ...edSet, radius: num } : { ...edSet, d1: num, d2: num }; setEdSet(s); cad.say(edStep ? `${CMD}  ${fil ? 'Radius' : 'Distances'} ${f2(num)} m` : editPrompt(tool, s)); return true; }
      if (!edStep && c === (fil ? 'R' : 'D')) { setEdAsk(fil ? 'radius' : 'd1'); cad.say(fil ? `FILLET  Specify fillet radius <${f2(edSet.radius)}>:` : `CHAMFER  Specify first chamfer distance <${f2(edSet.d1)}>:`); return true; }
      if (!edStep && c === 'T') { const s = { ...edSet, trim: !edSet.trim }; setEdSet(s); cad.say(`${CMD}  Trim: ${s.trim ? 'Yes' : 'No'}`); cad.say(editPrompt(tool, s)); return true; }
      if (!c) { if (edStep) { setEdStep(null); cad.say(editPrompt(tool, edSet)); } else cad.setTool('none'); return true; }
      return false;
    }
    if (tool === 'mirror' && edAsk === 'erase' && points.length === 2) {
      if (c && c !== 'Y' && c !== 'N') return false;
      applyMirror(points[0], points[1], c ? c === 'Y' : !edSet.keep); return true;
    }
    if (tool === 'scale' && edAsk === 'factor' && points.length) {
      const r = scaleTyped(typedC, points[0], cursor.at, edSet.factor, scaleOpt);
      if (r.kind === 'pass') return false;
      if (r.echo) cad.say(r.echo);
      if (r.kind === 'stay') { setScaleOpt(r.opt); r.messages.forEach((msg) => cad.say(msg)); return true; }
      applyScale(points[0], r.factor, r.copy, r.saveFactor); return true;
    }
    if (tool === 'align' && edPhase === 'points') {
      if (edAsk === 'ascale') { if (c && c !== 'Y' && c !== 'YES' && c !== 'N' && c !== 'NO') return false; applyAlign(points, c === 'Y' || c === 'YES'); return true; }
      if (!c) { if (points.length === 2) applyAlign(points, false); else cad.say(ALIGN_SAY[points.length]); return true; }
    }
    if (tool === 'array' && edAsk === 'type') {
      if (c === 'R' || (!c && !edSet.polar)) { setEdSet({ ...edSet, polar: false }); applyArray(undefined, false); return true; }
      if (c === 'P' || !c) { setEdSet({ ...edSet, polar: true }); setEdAsk(null); cad.say('ARRAY  Specify center point of array:'); return true; }
      return false;
    }
    // A text tool with its texts picked: the justification or height typed (Enter: the default).
    // (TCEN, TCOPY and TALIGN's reference take clicks or typed points, not words.)
    const clicks = ((tool === 'tcen' || tool === 'tcopy') || (tool === 'talign' && tAsk?.step === 'ref')) && !!c;
    if (TEXT_TOOLS.includes(tool) && edPhase === 'points' && !clicks) { textToolInput(c); return true; }
    if (c) return false;
    if (tool === 'break') {
      const it = edStep && sketch.find((x) => x.id === edStep.id);
      const r = it ? breakAt(it, edStep.at) : undefined;
      if (!edStep) { cad.setTool('none'); return true; }
      setEdStep(null);
      if (it && r && !failed(r, 'BREAK')) change(replaced(project, it, r.items!), `BREAK  ${kindOf(it)} split in two · ⌘Z to undo`);
      return true;
    }
    if (tool === 'join') { if (pickedSk.length || pickedDw.length) applyJoin(); else cad.setTool('none'); return true; }
    if (PICK_FIRST.includes(tool) && edPhase === 'pick') {
      // Enter with nothing picked ends the command, as at any prompt with nothing to do (TXTHEIGHT asks the height for new
      // text instead).
      if (!pickedSk.length && !pickedDw.length && tool !== 'th') { cad.setTool('none'); return true; }
      // Objects of the drawing picked by a window: taken over, then the tool starts again on the drawn objects.
      if (pickedDw.length && TAKE_OVER_TOOLS.includes(tool)) { takeOverForTool(); return true; }
      setEdPhase('points');
      if (tool === 'array') { setEdAsk('type'); cad.say(arrayType(edSet)); } else if (TEXT_TOOLS.includes(tool)) cad.say(textToolPrompt(tool)); else if (tool === 'draworder') { if (drMode === 'front' || drMode === 'back') applyDrawOrder(drMode); else cad.say(drMode ? DR_REF : DR_OPTIONS); } else cad.say(tool === 'mirror' ? 'MIRROR  Specify first point of the mirror line:' : tool === 'align' ? ALIGN_SAY[0] : 'SCALE  Specify base point:');
      return true;
    }
    if (tool === 'array' && !edSet.polar && srcSk.length) { applyArray(); return true; }
    if (tool === 'trim' || tool === 'extend' || tool === 'explode' || (tool === 'stretch' && !stretchBox)) { cad.setTool('none'); return true; }
    return false;
  }
  /** The edit tool's prompt as it is now, with the values in < > as they are now: the command line shows it in place
   * of the one said before, so a value changed in the dialog shows there at once. */
  const promptNow = (s: EditSettings): string | undefined => (tool === 'offset' ? (edStep ? undefined : edAsk === 'offset' ? editPrompt(tool, s) : PROMPT.offset)
    : tool === 'fillet' || tool === 'chamfer' ? (edStep ? undefined : edAsk === 'radius' ? `FILLET  Specify fillet radius <${f2(s.radius)}>:` : edAsk === 'd1' ? `CHAMFER  Specify first chamfer distance <${f2(s.d1)}>:`
      : edAsk === 'd2' ? `CHAMFER  Specify second chamfer distance <${f2(s.d2)}>:` : editPrompt(tool, s))
    : tool === 'mirror' && edAsk === 'erase' ? mirrorAsk(s) : tool === 'scale' && edAsk === 'factor' && !scaleOpt?.ref ? scalePrompt(s.factor, scaleOpt) : tool === 'align' && edAsk === 'ascale' ? ALIGN_ASK : tool === 'array' && edAsk === 'type' ? arrayType(s) : undefined);
  /** Runs a recent command again (Enter or Space with no tool, Repeat in the right-click menu). */
  const repeat = (x: { tool?: CadTool; text?: string }) => { if (x.tool) cad.setTool(x.tool); else if (x.text) run(x.text); };

  /** FIND's first answer: how many of the words are drawn here, then what replaces them. */
  function findWhat(what: string) {
    const n = findCount(sketch, what);
    if (!n) { setFindAsk(null); cad.say(`FIND  "${what}" is not in the texts drawn here.`); return; }
    setFindAsk({ step: 'with', what }); cad.say(`FIND  ${n} found for "${what}". Replace with (Enter: leave them):`);
  }
  // RECORD: a tool started from the ribbon or a menu is kept by its typed name (a typed line has been kept as typed already).
  useEffect(() => {
    const typed = recTyped.current;
    recTyped.current = null;
    const rec = recording();
    if (!rec || tool === 'none' || typed === tool || RECORD_VIEW_TOOLS.includes(tool)) return;
    const word = PROMPT[tool].split(' ')[0], c = cadCommand(word);
    const name = c && 'tool' in c && c.tool === tool ? word : toolAlias(tool);
    if (name) rec.push(name);
  }, [tool]);
  useEffect(() => { recTyped.current = null; });
  // SCRIPT plays one line per render: `run` reads the state of the screen, so the next line waits until this render has taken the last.
  useEffect(() => {
    const s = scrRef.current;
    if (!s) return;
    const prev = s.lines[s.i - 1];
    if (prev) {
      const at = cad.history.lastIndexOf(s.echo);
      const failed = scriptFailure(prev.n, at < 0 ? [] : cad.history.slice(at + 1));
      if (failed) { stopScript(failed); return; }
    }
    const l = s.lines[s.i];
    if (!l) {
      scrRef.current = null;
      const end = scriptEnd(s.name, s.lines.filter((x) => x.pick === undefined).length, s.stepped);
      if (s.stepped) onChangeProp(projRef.current, end, true);
      cad.say(end);
      return;
    }
    // `; picked N objects (pick them again)`: the script waits for the user's picks; Enter (which ends the pick) goes on.
    if (l.pick !== undefined) { s.i += 1; s.echo = ''; s.paused = true; cad.say(scriptPickAsk(l.n, l.pick)); return; }
    const refused = scriptRefusal(l.n, l.text, aliases, tool === 'none');
    if (refused) { stopScript(refused); return; }
    s.echo = scriptEcho(l); s.i += 1;
    cad.say(s.echo);
    if (l.text === SCRIPT_CANCEL) cancel(); else run(l.text);
    setScrStep((x) => x + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrStep]);
  /** SCRIPT stops: the message, then the drawing as it was (the run's one undo step taken back). */
  function stopScript(message: string) {
    const s = scrRef.current;
    scrRef.current = null;
    if (!s) return;
    cad.say(message);
    if (s.stepped) onUndo?.();
    cad.say(SCRIPT_UNCHANGED);
    cad.setTool('none');
  }
  function startScript(name: string, text: string) {
    const { lines, total } = parseScript(text);
    if (!view) { cad.say('SCRIPT  Open a drawing first.'); return; }
    if (!lines.length) { cad.say(`SCRIPT  ${name}: no commands in the file.`); return; }
    cad.say(`SCRIPT  Script file: ${name}`);
    scrRef.current = { name, lines, total, i: 0, echo: '', stepped: false };
    setScrStep((x) => x + 1);
  }
  /** Steps back one point, segment, continued dimension or sub-step inside the active command (src/model/cadCommandUndo.ts). */
  function runCommandUndo(): boolean {
    const cableStartPrompt = tool === 'cable' && routeService === 'elv'
      ? `ROUTE  ${SYSTEM_LABEL[elvRouteSystem]}: click the source point:`
      : tool === 'cable' && lvRouteMode === 'optimal'
        ? 'ROUTE  Click the LV route source point:'
        : undefined;
    const r = stepCommandUndo({
      tool, points, steps: cmdSteps, objectMode, cloudPoly, cloudAskStep: cloudAsk?.step ?? null, ellAxis,
      xClipOutline: xClip?.outline, cropStep: crop?.step ?? null,
      donutStep: donutState?.step ?? null, donutInside: donutState?.inside, donutOutside: donutState?.outside,
      radPick: !!radPick, arcPick: !!arcPick, jogPick: !!jogPick, jogHasOverride: !!jogPick?.o,
      ordActive: !!(ordPick?.f || ordPick?.datum), angState: angUndoState(angPick), clFirst: !!clFirst,
      edStep: !!edStep, edAsk, edScaleFactor: edSet.factor, stretchBox: !!stretchBox, rotOpt, scaleOpt,
      mtAskStep: mtAsk?.step ?? null, angleSecond: tool === 'angle' && lh?.step === 'second',
      mgState: mg ? (mg.mode === 'angle' && mg.first ? 'angleSecond' : mg.mode) : null,
      startPrompt: editPrompt(tool, edSet), cableStartPrompt
    });
    if (!r.undone && !OWNS_UNDO.has(tool)) return false;
    const p = r.patch;
    if (p.points !== undefined) setPoints(p.points);
    if (p.steps !== undefined) setCmdSteps(p.steps);
    if (p.objectMode === false) setObjectMode(false);
    if (p.clearCloudAsk) setCloudAsk(null);
    if (p.clearCircleDia) setCircleDia(false);
    if (p.clearXClipOutline) setXClip((x) => (x ? { ...x, outline: false } : x));
    if (p.cropStep) setCrop((q) => (q ? { ...q, step: p.cropStep!, centre: undefined, outline: undefined } : q));
    if (p.donutStep) setDonutState((d) => (d ? { ...d, step: p.donutStep! } : d));
    if (p.clearRadPick) setRadPick(null);
    if (p.clearArcPick) setArcPick(null);
    if (p.jogBack === 'override') setJogPick((j) => (j ? { c: j.c, r: j.r } : null));
    if (p.jogBack === 'all') setJogPick(null);
    if (p.clearOrdPick) setOrdPick({});
    if (p.angBack === 'p2') setAngPick((a) => (a ? { ...a, p2: undefined } : null));
    if (p.angBack === 'p1') setAngPick((a) => (a ? { ...a, p1: undefined } : null));
    if (p.angBack === 'v') setAngPick({ vertex: true });
    if (p.angBack === 'all') setAngPick(null);
    if (p.clearClFirst) setClFirst(null);
    if (p.clearEdStep) setEdStep(null);
    if (p.edAsk !== undefined) setEdAsk(p.edAsk);
    if (p.clearStretchBox) setStretchBox(null);
    if (p.rotOpt !== undefined) setRotOpt(p.rotOpt);
    if (p.scaleOpt !== undefined) setScaleOpt(p.scaleOpt);
    if (p.clearMtAsk) setMtAsk(null);
    if (p.angleBack) setLh({ step: 'first' });
    if (p.mgBack === 'first') setMg({ mode: 'angle' });
    if (p.mgBack === 'choose') setMg({ mode: 'choose' });
    if (p.removeIds?.length && view) {
      const existing = new Set(sketch.map((x) => x.id));
      const drop = p.removeIds.filter((id) => existing.has(id));
      if (drop.length) {
        let next = project;
        for (const id of drop) next = removeSketch(next, view.file, id);
        change(next, r.message);
        return true;
      }
    }
    cad.say(r.message);
    return true;
  }
  function run(text: string) {
    const raw = text.trim();
    const typedC = raw.toUpperCase().replace(/\s+/g, ' ');
    // PP and PRINT are PLOT everywhere, on layouts and sheets too.
    const c = typedC === 'PP' || typedC === 'PRINT' ? 'PLOT' : typedC;
    // SCRIPT paused for picks: Enter ends the pick as usual and the script goes on (a recorded Enter after the pause is that Enter).
    const paused = scrRef.current?.paused ? scrRef.current : null;
    if (paused && !raw && !selMode) { paused.paused = false; if (paused.lines[paused.i]?.text === '' && paused.lines[paused.i].pick === undefined) paused.i += 1; setScrStep((x) => x + 1); }
    // RECORD keeps the line (or, at the Enter that ends a pick, the number of objects picked and that Enter).
    const rec = recording();
    if (rec && !RECORD_VIEW_TOOLS.includes(tool)) {
      const nPicked = PICK_FIRST.includes(tool) && edPhase === 'pick' && !raw && !selMode ? pickedSk.length + pickedDw.length : 0;
      if (nPicked) rec.push(recordPicked(nPicked), '');
      else { const kept = recordTyped(raw, aliases, tool === 'none'); if (kept !== undefined) rec.push(kept); }
    }
    const started = cadCommand(c, aliases);
    recTyped.current = started && 'tool' in started && started.tool !== tool ? started.tool : null;
    setPromptMenu(null);
    if (vpClip) {
      if (c === '' || c === 'C' || c === 'CLOSE') { clipClose(); return; }
      if (c === 'U' || c === 'UNDO') { clipBack(); return; }
      setVpClip(null); // another command: picking stops first
    }
    if (tool === 'pan' && !c) { cad.setTool('none'); cad.say('PAN  Ended.'); return; }
    // A value typed at a prompt (a number, a point, a distance) is kept for Recent input ▸ on the command menu.
    if (tool !== 'none' && /\d/.test(raw) && !cadCommand(c, aliases)) setInputs((l) => [raw, ...l.filter((x) => x !== raw)].slice(0, 8));
    // Width… on a note's right-click menu: the box's new width in metres (its left edge stays).
    if (mtAsk?.step === 'ntwidth' && mtAsk.id) {
      const it = sketch.find((x) => x.id === mtAsk.id), n = Number(raw.replace(',', '.'));
      if (!raw || !it) { setMtAsk(null); cad.say('*Cancel*'); return; }
      if (!(n > 0)) { cad.say('MTEXT  Type the width in metres.'); return; }
      setMtAsk(null); change(updateSketch(project, fileOf(), noteWithWidth(it, n / units.factor)), `MTEXT  Note ${m(n)} wide · ⌘Z to undo`); return;
    }
    // Typed input for the tool in use: the text of TEXT, a radius, an angle, a point or a distance.
    if (renamingLayout && raw) {
      const id = renamingLayout, set = setOf(project);
      setRenamingLayout(null);
      const d = drawingLayoutOf(dwgLayouts, id);
      if (d) {
        if (layoutNames.some((n) => n.toLowerCase() === raw.toLowerCase() && n !== d.name)) { cad.say(`RENAME  There is a layout "${raw}" already.`); return; }
        setDwgLayouts(dwgLayouts.map((x) => (x === d ? { ...x, name: raw } : x)), `${d.name} renamed "${raw}"`);
        if (cad.layout === id) cad.setLayout(drawingLayoutId(raw));
        return;
      }
      change({ ...project, drawingSet: { ...set, sheets: set.sheets.map((x) => (x.id === id ? { ...x, title: raw } : x)) } }, `LAYOUT  renamed "${raw}" · ⌘Z to undo`);
      return;
    }
    if (cmp) { compareOption(c); return; }
    if (reClose) {
      setReClose(false);
      const a = c[0];
      if (!c || a === 'S') refClose(true); else if (a === 'D') refClose(false); else cad.say('*Cancel*');
      return;
    }
    if (beClose) {
      setBeClose(false);
      const a = c[0];
      if (!c || a === 'Y') blockClose(true); else if (a === 'N') blockClose(false); else cad.say('*Cancel*');
      return;
    }
    if (bsaveAsAsk) {
      if (!raw) { setBsaveAsAsk(false); cad.say('*Cancel*'); return; }
      if (!view || !blockEditorOf(view.file)) { setBsaveAsAsk(false); cad.say('BSAVEAS  Not in the block editor (BEDIT opens a block in it).'); return; }
      blockSaveAs(raw); return;
    }
    if (findAsk) {
      if (!raw) { setFindAsk(null); cad.say(findAsk.step === 'with' ? 'FIND  Nothing replaced.' : '*Cancel*'); return; }
      if (findAsk.step === 'what') { findWhat(raw); return; }
      const r = findReplace(sketch, findAsk.what, raw);
      setFindAsk(null);
      change(r.changed.reduce((q, x) => updateSketch(q, fileOf(), unlinkIfEdited(sketch.find((o) => o.id === x.id) ?? x, x)), project), `FIND  ${r.n} replaced: "${findAsk.what}" → "${raw}" in ${r.changed.length} object${r.changed.length === 1 ? '' : 's'} · ⌘Z to undo`); return;
    }
    if (attDispAsk) {
      if (!raw) {
        setAttDispAsk(false);
        cad.say(`ATTDISP  Kept ${attDispLabel(attDisp)}.`);
        return;
      }
      applyAttDispCmd(raw, true);
      return;
    }
    if (pickStyleAsk) {
      if (!raw) {
        setPickStyleAsk(false);
        cad.say(`PICKSTYLE  Kept ${groupSelect ? '1 (on)' : '0 (off)'}.`);
        return;
      }
      applyPickStyleCmd(raw, true);
      return;
    }
    if (tool === 'donut' && donutState && donutState.step !== 'centre') {
      if (isCommandUndo(c)) { runCommandUndo(); return; }
      if (donutState.step === 'inside') {
        if (!raw) {
          const out = nextOutsideDefault(donutState.outside, donutState.inside, units.factor);
          setDonutState({ step: 'outside', inside: donutState.inside, outside: out });
          cad.say(donutOutsidePrompt(out));
          return;
        }
        const r = parseDonutDiameter(raw, 'inside');
        if (!r.ok) { cad.say(r.error); cad.say(donutInsidePrompt(donutState.inside)); return; }
        const out = nextOutsideDefault(donutState.outside, r.value, units.factor);
        setDonutState({ step: 'outside', inside: r.value, outside: out });
        cad.say(donutOutsidePrompt(out));
        return;
      }
      if (!raw) {
        setDonutLast({ inside: donutState.inside, outside: donutState.outside });
        setDonutState({ ...donutState, step: 'centre' });
        cad.say(DONUT_CENTRE_PROMPT);
        return;
      }
      const r = parseDonutDiameter(raw, 'outside', donutState.inside);
      if (!r.ok) { cad.say(r.error); cad.say(donutOutsidePrompt(donutState.outside)); return; }
      setDonutLast({ inside: donutState.inside, outside: r.value });
      setDonutState({ ...donutState, outside: r.value, step: 'centre' });
      cad.say(DONUT_CENTRE_PROMPT);
      return;
    }
    if (propAsk) {
      if (!raw) {
        const keep = propAsk === 'color' ? `COLOR  Kept ${colourLabel(curColorProp)}.`
          : propAsk === 'linetype' ? `LINETYPE  Kept ${linetypeLabel(curLtProp, loadedLinetypes)}.`
          : propAsk === 'lweight' ? `LWEIGHT  Kept ${lineweightLabel(curLwProp)}.`
          : `LTSCALE  Kept ${formatLtScale(ltScale)}.`;
        setPropAsk(null); cad.say(keep); return;
      }
      if (propAsk === 'color') { applyColorCmd(raw, true); return; }
      if (propAsk === 'linetype') { applyLinetypeCmd(raw, true); return; }
      if (propAsk === 'lweight') { applyLineweightCmd(raw, true); return; }
      applyLtScaleCmd(raw, true); return;
    }
    if (roomAsk) {
      const room = buildingInfoOf(project).rooms.find((r) => r.id === roomAsk.id);
      setRoomAsk(null);
      if (!raw || !room) { cad.say('*Cancel*'); return; }
      if (roomAsk.step === 'name') { change(renameRoom(project, room.id, raw), `${room.name} renamed ${raw} · ⌘Z to undo`); return; }
      const types = roomTypesOf(buildingInfoOf(project)), low = raw.toLowerCase();
      const t = types.find((x) => x.label.toLowerCase() === low || x.id.toLowerCase() === low) ?? types.find((x) => x.label.toLowerCase().startsWith(low));
      if (!t) { cad.say(`ROOM TYPE  No room type "${raw}" (the types are in Building information).`); return; }
      change(setRoomType(project, room.id, t.id), `${room.name}: ${t.label} · ⌘Z to undo`); return;
    }
    if (renaming && raw) {
      const id = renaming;
      setRenaming(null);
      try { change(renameBoard(project, id, raw), `${id} renamed ${raw} · ⌘Z to undo`); } catch (e) { cad.say(`RENAME  ${e instanceof Error ? e.message : String(e)}`); }
      return;
    }
    if (selModeTyped(raw, c)) return;
    if (tool === 'crop' && crop && cropTyped(c, raw)) return;
    if (tool === 'xclip' && (c === '' || c === 'C')) { finishClip(points); return; }
    if (tool === 'xclip' && c === 'O' && xClip) { setXClip({ ...xClip, outline: true }); setPoints([]); cad.say('XCLIP  Click inside a closed outline (a closed polyline, or a room):'); return; }
    if (tool === 'leader' && points.length >= 2 && raw) {
      if (view) change(leaderItems(points, raw, textH).reduce((q, x) => addSketch(q, view.file, x).project, project), `Leader "${raw}" · ⌘Z to undo`);
      setPoints([]); cad.say(PROMPT.leader); return;
    }
    // TEXT: its height (paper mm) and rotation (degrees) after the point, then the text. A word typed at either is the text.
    if (tool === 'text' && cad.textAt && textAsk?.step && (!c || isNumber(c))) {
      const n = c ? Number(c) : undefined;
      if (textAsk.step === 'height') { setTextAsk({ ...textAsk, step: 'rot', mm: n && n > 0 ? n : textAsk.mm }); cad.say(`TEXT  Specify rotation angle <${textAsk.rot}>:`); }
      else { setTextAsk({ ...textAsk, step: null, rot: n ?? textAsk.rot }); cad.say('TEXT  Enter text:'); }
      return;
    }
    // ATTEXT: the table's format.
    if (attExt) {
      setAttExt(false);
      if (!c || c === 'E' || c === 'EXCEL') void exportAs('attributes'); else if (c === 'C' || c === 'CSV') void exportAs('attributesCsv'); else cad.say(`ATTEXT  "${c}" is not a format.`);
      return;
    }
    // A block placed whose attributes are asked one by one: the value typed, Enter for the default.
    if (tool === 'insert' && attPend && !attPend.dialog) {
      const ad = attPend.asked[attPend.i], values = { ...attPend.values, [ad.tag ?? '']: raw.trim() ? raw : ad.text ?? '' };
      if (attPend.i + 1 < attPend.asked.length) { const nx = attPend.asked[attPend.i + 1]; setAttPend({ ...attPend, i: attPend.i + 1, values }); cad.say(`INSERT  ${nx.prompt || nx.tag} <${nx.text ?? ''}>:`); }
      else { setAttPend(null); finishInsert(attPend.def, attPend.at, values); }
      return;
    }
    // INSERT on the command line: the block's name (-INSERT), S or R for its scale and rotation, a point typed to place it.
    if (tool === 'insert') {
      if (!insBlock) { if (!raw) { cad.say('INSERT  Block name:'); return; } const def = blockByName(raw); if (!def) { cad.say(`INSERT  No block "${raw.trim()}" in this drawing or Recent. Block name:`); return; } setInsBlock(def); cad.say(PROMPT.insert); return; }
      if (insAsk === 'scale') { if (!c) { setInsAsk(null); cad.say(PROMPT.insert); return; } const n = Number(raw.replace(',', '.')); if (!(n > 0)) { cad.say(`INSERT  A number above 0. Scale <${insSet.scale}>:`); return; } setInsSet({ ...insSet, scale: n }); setInsAsk(null); cad.say(PROMPT.insert); return; }
      if (insAsk === 'rot') { if (!c) { setInsAsk(null); cad.say(PROMPT.insert); return; } const n = Number(raw.replace(',', '.')); if (!Number.isFinite(n)) { cad.say(`INSERT  Degrees. Rotation <${insSet.rot}>:`); return; } setInsSet({ ...insSet, rot: n }); setInsAsk(null); cad.say(PROMPT.insert); return; }
      if (c === 'S' || c === 'SCALE') { setInsAsk('scale'); cad.say(`INSERT  Scale <${insSet.scale}>:`); return; }
      if (c === 'R' || c === 'ROTATE') { setInsAsk('rot'); cad.say(`INSERT  Rotation <${insSet.rot}>:`); return; }
      const p = typedPoint(raw, undefined, cursor.at);
      if (p) { placeInsert(insBlock, p); return; }
      cad.say(c ? `INSERT  "${c}" is not an option. ${PROMPT.insert}` : PROMPT.insert); return;
    }
    // -INSERT with the name typed (what Insert's arrow sends): the block waits at the cursor.
    const insTyped = /^-INSERT\s+(.+)$/i.exec(raw.trim());
    if (insTyped && view) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      cad.say(`Command: -INSERT ${insTyped[1].trim()}`);
      const def = blockByName(insTyped[1]);
      if (!def) { cad.say(`INSERT  No block "${insTyped[1].trim()}" in this drawing or Recent.`); return; }
      startInsert(def); return;
    }
    // -BLOCK on the command line: the name, the base point (typed, or clicked), then the objects: Enter when picked.
    if (tool === 'block' && blk) {
      if (blk.step === 'name') { const why = blockNameError(raw, archBlockNames); if (why) { cad.say(`BLOCK  ${why} Block name:`); return; } setBlk({ step: 'base', name: raw.trim() }); cad.say(PROMPT.blockpick); return; }
      if (blk.step === 'base') { const p = typedPoint(raw, undefined, cursor.at); if (!p) { cad.say('BLOCK  A point (x,y), or click it. Specify base point:'); return; } setBlk({ ...blk, step: 'objects', base: p }); cad.say(`BLOCK  Select objects${pickedSk.length ? ` (${picks(pickedSk.length)})` : ''} — Enter when done:`); return; }
      if (!c) { if (!pickedSk.length) { cad.say('BLOCK  Nothing picked. Select objects — Enter when done:'); return; } applyBlock(blk.name, blk.base!, pickedSk.map((it) => it.id), 'convert', ''); return; }
      cad.say('BLOCK  Click the objects, Enter when done:'); return;
    }
    if (tool === 'blockpick' && blockDlg?.picking === 'objects' && !c) { setBlockDlg({ ...blockDlg, ids: pickedSk.map((it) => it.id), picking: undefined }); cad.setTool('none'); return; }
    if (tool === 'attsync') {
      if (!raw) { cad.setTool('none'); return; }
      if (c === '?') { cad.say(`ATTSYNC  Blocks in this drawing: ${defs.map((d) => d.name).join(', ')}`); cad.say(attSyncName ? attSyncNamePrompt(defs) : PROMPT.attsync); return; }
      if (!attSyncName && (c === 'N' || c === 'NAME')) { setAttSyncName(true); cad.say(attSyncNamePrompt(defs)); return; }
      if (!attSyncName && (c === 'S' || c === 'SELECT')) { cad.say('ATTSYNC  Select a block:'); return; }
      if (runAttSync(raw)) cad.setTool('none');
      else cad.say(attSyncName ? attSyncNamePrompt(defs) : PROMPT.attsync);
      return;
    }
    // DIVIDE / MEASURE after the object: the number of parts, or the length in metres; Block waits for Steps 9 and 10.
    if ((tool === 'divide' || tool === 'measure') && divPick) {
      const CMD = tool.toUpperCase(), ask = tool === 'divide' ? 'DIVIDE  Number of segments or [Block]:' : 'MEASURE  Segment length or [Block]:';
      // Block: its name (one of the drawing's, or a recent one), then whether it turns with the object, then the number.
      if (divPick.step === 'bname') { if (!raw) { setDivPick({ ...divPick, step: undefined }); cad.say(ask); return; } const def = blockByName(raw); if (!def) { cad.say(`${CMD}  No block "${raw.trim()}" in this drawing or Recent. Block name:`); return; } setDivPick({ ...divPick, block: def.name, step: 'align' }); cad.say(`${CMD}  Align block with object? [Yes/No] <Yes>:`); return; }
      if (divPick.step === 'align') { if (c && c !== 'Y' && c !== 'YES' && c !== 'N' && c !== 'NO') { cad.say(`${CMD}  Yes or No. Align block with object? [Yes/No] <Yes>:`); return; } setDivPick({ ...divPick, align: !c || c === 'Y' || c === 'YES', step: undefined }); cad.say(ask.replace(' or [Block]', '')); return; }
      if (c === 'B' || c === 'BLOCK') { setDivPick({ ...divPick, step: 'bname' }); cad.say(`${CMD}  Block name:`); return; }
      if (!c) { cad.say(ask); return; }
      const n = Number(raw.replace(',', '.'));
      const pts = tool === 'divide' ? (Number.isInteger(n) && n >= 2 ? pointsAlong(divPick.it, n) : []) : n > 0 ? pointsEvery(divPick.it, n / units.factor, divPick.at) : [];
      if (!pts.length) {
        cad.say(tool === 'divide' ? `DIVIDE  A whole number of 2 or more. ${ask}` : n > 0 ? `MEASURE  The ${kindOf(divPick.it).toLowerCase()} is shorter than ${m(n)}: no point fits. ${ask}` : `MEASURE  A length in metres. ${ask}`);
        return;
      }
      const def = divPick.block ? blockByName(divPick.block) : undefined;
      let next = def && !blockDefOf(defs, def.name) ? withBlockDef(project, fileOf(), def) : project;
      for (const q of pts) next = addSketch(next, fileOf(), def ? { kind: 'insert', layer: curLayer, pts: [q.at], block: def.name, ...(divPick.align && q.angle ? { rot: q.angle } : {}), ...newProps } : { kind: 'point', layer: curLayer, pts: [q.at], ...newProps }).project;
      change(next, `${CMD}  ${pts.length} ${def ? `"${def.name}" block${pts.length === 1 ? '' : 's'}` : `point${pts.length === 1 ? '' : 's'}`} on the ${kindOf(divPick.it).toLowerCase()} · ⌘Z to undo`);
      if (def) setRecentBlocks((r) => pushRecentBlock(def, r));
      setDivPick(null); cad.setTool('none'); return;
    }
    // MTEXT at the second corner: H, J or W, then the value asked for; a point typed is the corner.
    if (tool === 'mtext' && points.length === 1 && !edNote) {
      if (mtAsk && isCommandUndo(c)) { runCommandUndo(); return; }
      if (mtAsk?.step === 'height') { const n = Number(c); if (c && !(n > 0)) { cad.say(`MTEXT  Height on paper (mm) <${mtMm()}>:`); return; } if (n > 0) setMtSet({ ...mtSet, mm: n }); setMtAsk(null); cad.say(MTEXT_CORNER); return; }
      if (mtAsk?.step === 'just') { const j = c ? parseAttach(c) : mtSet.just ?? 'TL'; if (!j) { cad.say(`MTEXT  "${c}" is not a justification. ${MTEXT_JUST(mtSet.just)}`); return; } setMtSet({ ...mtSet, just: j }); setMtAsk(null); cad.say(MTEXT_CORNER); return; }
      if (mtAsk?.step === 'width') { const n = Number(raw.replace(',', '.')); if (!(n > 0)) { cad.say('MTEXT  Width (m):'); return; } openNote(points[0], [points[0][0] + n / units.factor, points[0][1]]); return; }
      if (c === 'H') { setMtAsk({ step: 'height' }); cad.say(`MTEXT  Height on paper (mm) <${mtMm()}>:`); return; }
      if (c === 'J') { setMtAsk({ step: 'just' }); cad.say(MTEXT_JUST(mtSet.just)); return; }
      if (c === 'W') { setMtAsk({ step: 'width' }); cad.say('MTEXT  Width (m):'); return; }
    }
    if (tool === 'zoom') { zoomOption(c || 'W'); return; }
    if (tool === 'zoomscale') {
      const z = parseZoomScale(raw);
      if (!z) { cad.say('ZOOM  A factor such as 2, 0.5 or 2x:'); return; }
      zoomTo({ kind: 'scale', ...z }); cad.say(`ZOOM  ${z.k}× ${z.relative ? 'the view' : 'the whole drawing'}`); cad.setTool('none'); return;
    }
    if (tool === 'selsim') { similarInput(c); return; }
    if (tool === 'hatchedit' && !c) {
      if (hePhase) { setHePhase(null); cad.say(hatchEditSay(null, heIds.length)); } else { cad.setTool('none'); cad.say('HATCHEDIT  Ended.'); }
      return;
    }
    if (tool === 'boundary') {
      if (c === 'I' || c === 'ISLANDS') { setBoundIsl(!boundIsl); cad.say(`BOUNDARY  Pick internal point or [Islands] <Islands ${boundIsl ? 'off' : 'on'}>:`); return; }
      if (!c) { cad.setTool('none'); cad.say('BOUNDARY  Ended.'); return; }
    }
    if (tool === 'dimarc' || tool === 'dimjog') {
      if (!c) { if (tool === 'dimarc' ? arcPick : jogPick) { setArcPick(null); setJogPick(null); cad.say(PROMPT[tool]); } else { cad.setTool('none'); cad.say(`${PROMPT[tool].split(' ')[0]}  Ended.`); } return; }
    }
    if (tool === 'dimord') {
      const P = ordPick ?? {};
      if (!c) { if (P.f || P.datum) { setOrdPick({}); cad.say(PROMPT.dimord); } else { cad.setTool('none'); cad.say('DIMORDINATE  Ended.'); } return; }
      if (!P.f && !P.datum && (c === 'D' || c === 'DATUM')) { const d = ordDatumOf(project, view?.file); setOrdPick({ datum: true }); cad.say(`DIMORDINATE  Specify datum point <${Math.round(d[0])},${Math.round(d[1])}>:`); return; }
      if (P.f && (c === 'X' || c === 'XDATUM' || c === 'Y' || c === 'YDATUM')) { setOrdPick({ ...P, force: c[0] === 'X' ? 'x' : 'y' }); cad.say(`DIMORDINATE  ${c[0]} datum. Specify leader endpoint or [Xdatum/Ydatum]:`); return; }
    }
    if (tool === 'dimang' && !c && !angPick) { setAngPick({ vertex: true }); cad.say('DIMANGULAR  Specify angle vertex:'); return; }
    if (tool === 'tcount' && tc) { tcountInput(text, c); return; }
    if (tool === 'count' && ct) {
      if (ct.step === 'where') {
        const p = typedPoint(raw, undefined, cursor.at);
        if (p) { click(p, 1e-9); return; }
        if (!c) { setCt({ ...ct, step: 'after' }); cad.say(COUNT_AFTER); return; }
        cad.say(COUNT_WHERE); return;
      }
      if (c === '' || c === 'D' || c === 'DONE') { cad.setTool('none'); return; }
      if (c === 'L' || c === 'LAYER') { cad.say(`COUNT  By layer: ${countByLayer(ct.layers)} — ${ct.names.length} in all`); cad.say(COUNT_AFTER); return; }
      if (c === 'T' || c === 'TABLE') { setCt({ ...ct, step: 'where' }); cad.say(COUNT_WHERE); return; }
      if (c === 'C' || c === 'COPY') {
        const rows = countRows(ct.names);
        void navigator.clipboard?.writeText(toTsv(COUNT_HEAD, rows)).catch(() => undefined);
        cad.say(`COUNT  Copied ${rows.length} row${rows.length === 1 ? '' : 's'} for Sheets or Excel.`); cad.setTool('none'); return;
      }
      cad.say(`COUNT  "${raw}" is not an option. ${COUNT_AFTER}`); return;
    }
    if ((tool === 'lensum' || tool === 'lentxt' || tool === 'traytag' || tool === 'lbl') && lw) { lwInput(raw, c); return; }
    if (tool === 'dtag' && dt) { dtInput(raw, c); return; }
    if (LH_NAME[tool] && lh) { lhInput(raw, c); return; }
    if (tool === 'measuregeom' && mg) { mgInput(raw, c); return; }
    if (CK_NAME[tool] && ck) { ckInput(raw, c); return; }
    if (tool === 'keynote' && kn) {
      if (kn.step === 'number') {
        const n = c ? Number(c) : kn.n;
        if (c && !/^\d+$/.test(c)) { cad.say(`KEYNOTE  A whole number <${kn.n}>:`); return; }
        setKn({ step: 'place', n }); cad.say(`KEYNOTE  Place keynote ${n}:`); return;
      }
      if (kn.step === 'text') {
        if (!raw) { cad.say('KEYNOTE  Type the note text:'); return; }
        if (legendNext(sketch)) { addKeynote(kn.n, kn.at!, raw); return; }
        setKn({ ...kn, step: 'legend', note: raw }); cad.say('KEYNOTE  Legend position (the top left of its title):'); return;
      }
      const p = typedPoint(raw, undefined, cursor.at);
      if (p) { click(p, 1e-9); return; }
      cad.say(kn.step === 'place' ? `KEYNOTE  Click where keynote ${kn.n} goes:` : 'KEYNOTE  Click where the legend starts:'); return;
    }
    if ((tool === 'tprefix' || tool === 'tsuffix') && edPhase === 'points') {
      if (!raw) { cad.say(`${tool.toUpperCase()}  Nothing added.`); cad.setTool('none'); return; }
      const texts = pickedSk.filter((it) => it.kind === 'text');
      // As typed, spaces at the ends included ("EX. " before a name).
      changeTexts(tool.toUpperCase(), texts.map((it) => ({ ...it, text: tool === 'tprefix' ? `${text}${it.text ?? ''}` : `${it.text ?? ''}${text}` })), `with "${text}" ${tool === 'tprefix' ? 'before' : 'after'}`); return;
    }
    if (tool === 'rtall') {
      const key = promptOptions(PROMPT.rtall).find((o) => o.option.toUpperCase() === c)?.key ?? c;
      if (key === '' || key === 'A' || key === 'U') { tagAllRooms(key === 'A'); return; }
    }
    if (tool === 'text' && cad.textAt && raw) {
      const t = textAsk ?? { mm: anno.textMm, rot: 0 };
      draw({ kind: 'text', layer: tb ? (/\{[^}]+\}/.test(raw) ? TB_LAYERS.field : TB_LAYERS.text) : ANNO_LAYER, pts: [cad.textAt], text: raw, h: tb ? t.mm : textUnits({ ...anno, textMm: t.mm }, units.factor), ...(t.rot ? { rot: (t.rot * Math.PI) / 180 } : {}) }, `Text "${raw}"`);
      cad.setTextAt(null); setTextAsk(null); cad.say(PROMPT.text); return;
    }
    if (!renaming && EDIT_TOOLS.includes(tool) && editInput(c)) return;
    if (!renaming && tool === 'rotate' && points.length === 1 && ((many && (floor || !pickedItems.length)) || !!selSketch)) {
      const r = rotateTyped(raw, points[0], cursor.at, rotOpt);
      if (r.kind !== 'pass') {
        if (r.echo) cad.say(r.echo);
        if (r.kind === 'stay') { setRotOpt(r.opt); r.messages.forEach((msg) => cad.say(msg)); }
        else applyRotate(points[0], r.angle, r.copy);
        return;
      }
    }
    if (c && layoutCmd(c)) { setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30)); return; }
    // CLAYER and a layer's name: new lines, polylines, rectangles, circles and arcs go on it.
    // DRAWORDER with its order typed (or from the ribbon): the objects picked, else those picked next, go there.
    const rc = /^REFCLOSE\s+(S|D|SAVE|DISCARD)$/i.exec(raw.trim());
    if (rc) { cad.say(`Command: ${c}`); refClose(rc[1][0].toUpperCase() === 'S'); return; }
    // While a block is edited in place, the drawing is not saved or exported (its block is taken apart).
    if (project.cadRefEdit && /^(SAVE|QSAVE|SAVEAS|DXFOUT|SAVEDWG|DWGOUT|EXPORT|EXPORTPDF|PNGOUT|WBLOCK|W|PUBLISH|BEDIT|BE)$/.test(c)) { cad.say(`${c}  "${project.cadRefEdit.insert.block}" is being edited in place: REFCLOSE first (Save or Discard).`); return; }
    const be = /^(?:BE|BEDIT)\s+(.+)$/i.exec(raw.trim());
    if (be && view) { setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30)); cad.say(`Command: ${c}`); blockEdit(be[1]); return; }
    const as = /^ATTSYNC\s+(.+)$/i.exec(raw.trim());
    if (as) { setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30)); cad.say(`Command: ${c}`); runAttSync(as[1]); return; }
    const bsa = /^BSAVEAS\s+(.+)$/i.exec(raw.trim());
    if (bsa) { setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30)); cad.say(`Command: ${c}`); blockSaveAs(bsa[1]); return; }
    // SAVE in the block editor saves the block.
    if ((c === 'SAVE' || c === 'QSAVE') && blockEditorOf(view?.file)) { cad.say(`Command: ${c}`); blockSave(); return; }
    const dr = /^(?:DR|DRAWORDER)\s+(F|B|A|U|FRONT|BACK|ABOVE|UNDER)$/i.exec(raw.trim());
    if (dr && view) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      cad.say(`Command: ${c}`);
      setDrMode(({ F: 'front', B: 'back', A: 'above', U: 'under' } as Record<string, DrMode>)[dr[1][0].toUpperCase()]);
      cad.setTool('draworder'); return;
    }
    // LAYER N and a name (LAYER N E-LIGHT): a new drawn layer with that name.
    const ln = /^-?LAYER\s+N(?:EW)?\s+(.+)$/i.exec(raw.trim());
    if (ln && view) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      const name = ln[1].trim(), why = newLayerRefusal(name, lRows.map((r) => r.name));
      cad.say(`Command: LAYER N ${name}`);
      if (why) cad.say(why); else change(withNewLayer(project, view.file, name), `LAYER  ${name} added · ⌘Z to undo`);
      return;
    }
    const cl = /^CLAYER\s+(.+)$/i.exec(raw.trim());
    if (cl && view) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      const want = cl[1].trim(), row = lRows.find((r) => r.name.toLowerCase() === want.toLowerCase());
      cad.say(`Command: CLAYER ${want}`);
      if (!row) cad.say(`CLAYER  There is no layer ${want}. Add it with New layer in the layer palette (LM).`);
      else if (row.group !== 'drawn') cad.say(`CLAYER  ${row.name} is ${row.group === 'arch' ? 'the architect\'s' : 'a reference\'s'}; new objects go on the app's drawn layers.`);
      else if (row.freeze) cad.say(`CLAYER  ${row.name} is frozen; thaw it first.`);
      else setCurrentLayer(row.name);
      return;
    }
    const colCmd = /^(?:COLOR|COL|COLOUR)\s+(.+)$/i.exec(raw.trim());
    if (colCmd) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      cad.say(`Command: ${raw.trim()}`);
      if (!view) { cad.say('COLOR  Open a drawing first.'); return; }
      applyColorCmd(colCmd[1], false); return;
    }
    const ltCmd = /^(?:LINETYPE|LT|LTYPE)\s+(.+)$/i.exec(raw.trim());
    if (ltCmd) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      cad.say(`Command: ${raw.trim()}`);
      if (!view) { cad.say('LINETYPE  Open a drawing first.'); return; }
      applyLinetypeCmd(ltCmd[1], false); return;
    }
    const lwCmd = /^(?:LWEIGHT|LW|LINEWEIGHT)\s+(.+)$/i.exec(raw.trim());
    if (lwCmd) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      cad.say(`Command: ${raw.trim()}`);
      if (!view) { cad.say('LWEIGHT  Open a drawing first.'); return; }
      applyLineweightCmd(lwCmd[1], false); return;
    }
    const ltsCmd = /^(?:LTSCALE|LTS)\s+(.+)$/i.exec(raw.trim());
    if (ltsCmd) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      cad.say(`Command: ${raw.trim()}`);
      if (!view) { cad.say('LTSCALE  Open a drawing first.'); return; }
      applyLtScaleCmd(ltsCmd[1], false); return;
    }
    const attdCmd = /^(?:ATTDISP|AD)\s+(.+)$/i.exec(raw.trim());
    if (attdCmd) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      cad.say(`Command: ${raw.trim()}`);
      if (!view) { cad.say('ATTDISP  Open a drawing first.'); return; }
      applyAttDispCmd(attdCmd[1], false); return;
    }
    const psCmd = /^PICKSTYLE\s+(.+)$/i.exec(raw.trim());
    if (psCmd) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      cad.say(`Command: ${raw.trim()}`);
      applyPickStyleCmd(psCmd[1], false); return;
    }
    const baseCmd = /^(?:BASE|BA)\s+(.+)$/i.exec(raw.trim());
    if (baseCmd) {
      setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
      cad.say(`Command: ${raw.trim()}`);
      if (!view) { cad.say('BASE  Open a drawing first.'); return; }
      const p = typedPoint(baseCmd[1], undefined, cursor.at);
      if (p) applyBasePoint(p); else cad.say('BASE  Type a point as x,y.');
      return;
    }
    // CMLEADERSTYLE <name>: the current multileader style (the ribbon's list).
    const cms = /^CMLEADERSTYLE\s+(.+)$/i.exec(raw.trim());
    if (cms && view) {
      const want = cms[1].trim(), st = mleaderStylesOf(project), row = st.styles.find((x) => x.name.toLowerCase() === want.toLowerCase());
      cad.say(`Command: CMLEADERSTYLE ${want}`);
      if (!row) cad.say(`CMLEADERSTYLE  There is no multileader style ${want}. MLS opens the styles.`);
      else if (row.name !== st.current) { const keep = mleaderStylesToStore({ ...st, current: row.name }), { cadMleaderStyles: _m, ...rest } = project; change(keep ? { ...project, cadMleaderStyles: keep } : rest, `CMLEADERSTYLE  Current multileader style: ${row.name} · ⌘Z to undo`); }
      return;
    }
    // STYLE R and a name: new text takes that text style (the Text panel's list). TH and mm: the height on paper of the
    // texts picked, or of new text. FIND and words: as FIND with the words answered.
    const tst = /^-?(?:STYLE|ST)\s+(?:R|RESTORE)\s+(.+)$/i.exec(raw.trim());
    if (tst && view) {
      const st = textStylesOf(project), want = tst[1].trim(), row = st.styles.find((x) => x.name.toLowerCase() === want.toLowerCase());
      cad.say(`Command: ${raw.trim()}`);
      if (!row) { cad.say(`STYLE  There is no text style ${want}. ST opens the styles.`); return; }
      const keep = textStylesToStore({ ...st, current: row.name }), { cadTextStyles: _t, ...rest } = project;
      if (JSON.stringify(keep) === JSON.stringify(project.cadTextStyles)) cad.say(`STYLE  ${row.name} is the current text style.`);
      else change(keep ? { ...project, cadTextStyles: keep } : rest, `STYLE  ${row.name} is the current text style · ⌘Z to undo`);
      return;
    }
    const thm = /^(?:TH|TXTHEIGHT|TEXTHEIGHT)\s+(\S+)$/i.exec(raw.trim());
    if (thm && view && isNumber(thm[1]) && Number(thm[1]) > 0) { cad.say(`Command: ${raw.trim()}`); applyTextHeight(Number(thm[1])); return; }
    // DTAG U: every device tag brought up to date.
    if (/^(?:DTAG|DEVTAG)\s+(?:U|UPDATE)$/i.test(raw.trim())) {
      cad.say(`Command: ${raw.trim()}`);
      if (!view || !floor) { cad.say('DTAG  Open a drawing of a level first.'); return; }
      dtagUpdateNow(); return;
    }
    const fnd = /^(?:FIND|FINDREPLACE)\s+(.+)$/i.exec(raw.trim());
    if (fnd) {
      cad.say(`Command: ${raw.trim()}`);
      if (!view) { cad.say('FIND  Open a drawing first.'); return; }
      findWhat(fnd[1].trim()); input.current?.focus(); return;
    }
    // DIMSTYLE A (Update): the dimensions picked take the current style, or the one named; DIMSTYLE R and a name: new
    // dimensions take it. The ribbon's style list runs these.
    const dst = /^-?DIMSTYLE\s+(A|APPLY|R|RESTORE)(?:\s+(.+))?$/i.exec(raw.trim());
    if (dst && view) {
      const apply = dst[1][0].toUpperCase() === 'A', st = dimStylesOf(project), want = dst[2]?.trim();
      const row = want ? st.styles.find((x) => x.name.toLowerCase() === want.toLowerCase()) : st.styles.find((x) => x.name === st.current);
      cad.say(`Command: ${raw.trim()}`);
      if (!row) { cad.say(want ? `DIMSTYLE  There is no dimension style ${want}. D opens the styles.` : 'DIMSTYLE  Type R and a style name, or A to update the dimensions picked.'); return; }
      if (!apply) {
        if (row.name !== st.current) { const keep = dimStylesToStore(project, { ...st, current: row.name }), { cadDimStyles: _d, ...rest } = project; change(keep ? { ...project, cadDimStyles: keep } : rest, `DIMSTYLE  Current dimension style: ${row.name} · ⌘Z to undo`); }
        return;
      }
      const dims = restyledDims(project, pickedSk, row.name, unitsPerPaperMm(anno, units.factor), units.factor) ?? [];
      if (!dims.length) { cad.say('DIMSTYLE  Pick the dimensions first, then Update (DIMSTYLE A).'); return; }
      change(dims.reduce((q, x) => updateSketch(q, view.file, x), project), `DIMSTYLE  ${dims.length} dimension${dims.length === 1 ? '' : 's'} in "${row.name}" · ⌘Z to undo`);
      return;
    }
    // DIMLAYER (MLEADERLAYER) and a layer's name (or . for the current layer): where new dimensions (multileaders) go.
    const dl = /^(DIM|MLEADER)LAYER\s+(.+)$/i.exec(raw.trim());
    if (dl && view) {
      const isDim = dl[1].toUpperCase() === 'DIM', cmd = isDim ? 'DIMLAYER' : 'MLEADERLAYER', what = isDim ? 'dimensions' : 'multileaders';
      const put = (v: string) => isDim ? withDimLayer(project, view.file, v) : withMleaderLayer(project, view.file, v);
      const want = dl[2].trim(), row = lRows.find((r) => r.name.toLowerCase() === want.toLowerCase());
      cad.say(`Command: ${cmd} ${want}`);
      if (want === USE_CURRENT) { change(put(USE_CURRENT), `${cmd}  New ${what} go on the current layer (${curLayer}) · ⌘Z to undo`); return; }
      if (!row && want.toUpperCase() !== ANNO_LAYER) { cad.say(`${cmd}  There is no layer ${want}. Add it with New layer in the layer palette (LM).`); return; }
      if (row && row.group !== 'drawn') { cad.say(`${cmd}  ${row.name} is ${row.group === 'arch' ? "the architect's" : "a reference's"}; new ${what} go on the app's drawn layers.`); return; }
      if (row?.freeze) { cad.say(`${cmd}  ${row.name} is frozen; thaw it first.`); return; }
      change(put(row?.name ?? ANNO_LAYER), `${cmd}  New ${what} go on ${row?.name ?? ANNO_LAYER} · ⌘Z to undo`);
      return;
    }
    if (DQ_TOOLS.includes(tool) && dqTyped(c)) return;
    if (ML_TOOLS.includes(tool) && mlTyped(c)) return;
    if (tool === 'revcloud' && cloudAsk?.step === 'arc') {
      if (isCommandUndo(c)) { runCommandUndo(); return; }
      if (!c) { setCloudAsk(null); cad.say(PROMPT.revcloud); return; }
      if (!isNumber(c) || !(Number(c) > 0)) { cad.say('REVCLOUD  Type an arc length greater than zero:'); return; }
      setCloudArc(Number(c)); setCloudAsk(null);
      cad.say(`REVCLOUD  Arcs ${m(toM(Number(c)))} long. Specify first corner:`); return;
    }
    if (tool === 'revcloud' && cloudAsk?.step === 'reverse') {
      const ans = parseReverseChoice(c);
      const point = !ans && /[,<]/.test(c);
      if (!ans && !point) { cad.say(`REVCLOUD  Yes or No. ${REVCLOUD_REVERSE_PROMPT.slice(10)}`); return; }
      if (ans === 'yes' && view) {
        const cur = sketch.find((x) => x.id === cloudAsk.id);
        if (cur) { onChange(updateSketch(project, view.file, reverseCloud(cur)), 'REVCLOUD  Direction reversed · ⌘Z to undo', true); cad.markDirty(view.file); }
        cad.say('REVCLOUD  Direction reversed.');
      }
      setCloudAsk(null);
      if (!point) { cad.say(PROMPT.revcloud); return; }
    }
    if (tool === 'revcloud' && cloudAsk?.step === 'object' && !c) { setCloudAsk(null); cad.say(PROMPT.revcloud); return; }
    if (!c) {
      if ((tool === 'area' || tool === 'trace') && points.length >= 3) finishArea(points);
      else if (tool === 'pline') finishPline(false);
      else if (tool === 'revcloud' && cloudPoly && points.length >= 3) finishCloud(points);
      else if (tool === 'wipeout' && cloudPoly && points.length >= 3) finishMask(points);
      else if (tool === 'tray') finishTray();
      else if (tool === 'em') finishRoute();
      else if (tool === 'arl' && arlAt.length && points.length >= 2) placeArl();
      else if (renaming) { setRenaming(null); cad.say('*Cancel*'); }
      else if (tool === 'cable' && routeService === 'lv' && lvRouteMode === 'manual') finishCable();
      else if (tool === 'cable') resetLvRoute();
      else if (tool === 'point') cad.setTool('none');
      else if (tool === 'donut') cad.setTool('none');
      else if (tool === 'base') { cad.setTool('none'); cad.say(`BASE  Kept ${formatBaseCoord(drawingBase[0])},${formatBaseCoord(drawingBase[1])}.`); }
      else if (tool === 'group') {
        if (pickedSk.length >= 2) commitGroup(pickedSk, pickedDw.length, pickedItems.length);
        else { if (pickedSk.length || pickedDw.length || pickedItems.length) cad.say('GROUP  Select at least two drawn objects.'); cad.setTool('none'); }
      }
      else if (tool === 'ungroup') {
        if (pickedSk.length) commitUngroup(pickedSk);
        else cad.setTool('none');
      }
      else if (tool === 'line') { setPoints([]); setCmdSteps([]); cad.say(PROMPT.line); }
      else if (tool === 'xline' || tool === 'ray') { setPoints([]); cad.setTool('none'); cad.say(`${tool === 'xline' ? 'XLINE' : 'RAY'}  Ended.`); }
      else if (tool === 'leader') { if (points.length >= 2 && view) change(addSketch(project, view.file, leaderItems(points, '', textH)[0]).project, 'Leader · ⌘Z to undo'); setPoints([]); cad.say(PROMPT.leader); }
      else if (tool === 'copy') { setPoints([]); cad.setSelected(null); setResult(null); cad.setTool('none'); }
      else if ((tool === 'move' || tool === 'rotate') && !points.length && !selSketch && !selectedItem && !many && !pickedDw.length) cad.setTool('none');
      else if (tool === 'none' && recent[0]) repeat(recent[0]);
      return;
    }
    if (tool !== 'none' && isCommandUndo(c) && runCommandUndo()) return;
    if (tool === 'pline' && c === 'C' && points.length >= 3) { finishPline(true); return; }
    if (tool === 'circle' && points.length === 1 && isNumber(c)) { finishCircle(circleDia ? Number(c) / 2 : Number(c)); return; }
    if (tool === 'circled' && points.length === 1 && isNumber(c)) { finishCircle(Number(c) / 2); return; }
    if (tool === 'circle' && !points.length && (c === '2P' || c === '3P')) { cad.setTool(c === '2P' ? 'circle2p' : 'circle3p'); return; }
    if (tool === 'circle' && points.length === 1 && (c === 'D' || c === 'DIAMETER')) { setCircleDia(true); cad.say('CIRCLE  Specify diameter (a point, or type it):'); return; }
    if (tool === 'polygon' && !points.length && /^\d+$/.test(c)) {
      const n = Number(c);
      if (n >= 3 && n <= 64) { setPolySides(n); cad.say(`POLYGON  ${n} sides. Specify center:`); } else cad.say('POLYGON  Type 3 to 64 sides.');
      return;
    }
    if (tool === 'polygon' && (c === 'I' || c === 'C' || c === 'INSCRIBED' || c === 'CIRCUMSCRIBED')) {
      const ins = c.startsWith('I');
      setPolyIn(ins); cad.say(`POLYGON  ${ins ? 'Corners on the circle (inscribed)' : 'Sides touching the circle (circumscribed)'}`); return;
    }
    if (tool === 'polygon' && points.length === 1 && isNumber(c) && Number(c) > 0) { finishPolygon([points[0][0] + Number(c), points[0][1]]); return; }
    if (tool === 'ellipse' && !points.length && (c === 'A' || c === 'AXIS')) { setEllAxis(true); cad.say('ELLIPSE  Specify end of the axis:'); return; }
    if (tool === 'ellipse' && !points.length && (c === 'C' || c === 'CENTER' || c === 'CENTRE')) { setEllAxis(false); cad.say('ELLIPSE  Specify center:'); return; }
    if (tool === 'ellipse' && points.length === 2 && isNumber(c) && Number(c) > 0) {
      // The other axis's half-length typed: a point that far across the first axis.
      const [a, b] = points, ctr: Pt = ellAxis ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a, l = distance(ctr, b) || 1;
      finishEllipse([ctr[0] - ((b[1] - ctr[1]) / l) * Number(c), ctr[1] + ((b[0] - ctr[0]) / l) * Number(c)]); return;
    }
    if (tool === 'revcloud' && !points.length && (c === 'A' || c === 'ARC')) {
      const arc = cloudArc ?? 15 * unitsPerPaperMm(anno, units.factor);
      setCloudAsk({ step: 'arc' }); cad.say(`REVCLOUD  Specify arc length in drawing units <${+arc.toFixed(6)}>:`); return;
    }
    if (tool === 'revcloud' && !points.length && (c === 'O' || c === 'OBJECT')) { setCloudPoly(false); setCloudAsk({ step: 'object' }); cad.say(REVCLOUD_OBJECT_PROMPT); return; }
    if (tool === 'revcloud' && !points.length && (c === 'P' || c === 'POLYGONAL')) { setCloudAsk(null); setCloudPoly(true); cad.say('REVCLOUD  Specify first point:'); return; }
    if (tool === 'revcloud' && !points.length && (c === 'R' || c === 'RECTANGULAR')) { setCloudAsk(null); setCloudPoly(false); cad.say(PROMPT.revcloud); return; }
    if (tool === 'revcloud' && !points.length && isNumber(c) && Number(c) > 0) { setCloudAsk(null); setCloudArc(Number(c)); cad.say(`REVCLOUD  Arcs ${m(toM(Number(c)))} long. Specify first corner:`); return; }
    if (tool === 'revcloud' && cloudPoly && c === 'C' && points.length >= 3) { finishCloud(points); return; }
    if (tool === 'wipeout' && !points.length && (c === 'P' || c === 'POLYGONAL')) { setCloudPoly(true); cad.say('MASK  Specify first point:'); return; }
    if (tool === 'wipeout' && !points.length && (c === 'R' || c === 'RECTANGULAR')) { setCloudPoly(false); cad.say(PROMPT.wipeout); return; }
    if (tool === 'wipeout' && cloudPoly && c === 'C' && points.length >= 3) { finishMask(points); return; }
    if (tool === 'rotate' && !selSketch && selectedItem?.what === 'elv' && isNumber(c)) {
      const r = rotateElv(project, selectedItem.id, Number(c));
      change(r.next, r.message); cad.setSelected(null); setResult(null); cad.setTool('none'); return;
    }
    // A number typed with Scale (before its base point) sets the factor.
    if (tool === 'scale' && edAsk !== 'factor' && isNumber(c) && !c.startsWith('-')) { const k = String(Number(c)); setEdSet({ ...edSet, factor: k }); cad.say(`SCALE  Factor ${k}`); return; }
    if (DRAW_TOOLS.includes(tool) || tool === 'base' || (tool === 'donut' && donutState?.step === 'centre') || tool === 'copybase' || tool === 'paste' || tool === 'dist' || tool === 'area' || tool === 'trace' || tool === 'zoomwin' || tool === 'dimrad' || tool === 'dimdia' || tool === 'dimang' || tool === 'dimarc' || tool === 'dimjog' || tool === 'dimord' || tool === 'mleader' || (tool === 'mleaderadd' && !!ml?.target) || (tool === 'mleaderalign' && ml?.step === 'dir') || (tool === 'mleadercollect' && ml?.step === 'where') || (tool === 'qdim' && dq?.step === 'where') || (tool === 'dimtedit' && dq?.step === 'where') || (tool === 'tcen' && edPhase === 'points') || (tool === 'talign' && tAsk?.step === 'ref') || (tool === 'align' && edPhase === 'points' && edAsk !== 'ascale')
      // Mirror's line, Scale's base point, Break's second point and Stretch's two points (after the window), as typed coordinates too.
      || (tool === 'mirror' && edPhase === 'points' && edAsk !== 'erase') || (tool === 'scale' && edPhase === 'points' && edAsk !== 'factor') || (tool === 'break' && !!edStep) || (tool === 'stretch' && !!stretchBox)) {
      const p = typedPoint(raw, points[points.length - 1] ?? edStep?.at, cursor.at);
      if (p) { cad.say(`  ${raw}`); click(p, 1e-9); return; }
    }
    cad.say(`Command: ${c}`);
    if (c === 'O' && tool === 'area') { setObjectMode(true); setPoints([]); cad.say('AREA  Select a closed object:'); return; }
    const act: Record<CadAction, () => void> = {
      new: () => newFile(),
      open: () => openFile(),
      tbSave: () => { if (!view || !tbIdOf(view.file)) { cad.say('TBSAVE  Not a title block drawing: open one with Project → Title block → Edit in CAD.'); return; } const r = saveTitleBlockFromCad(project, view.file); if (r.project !== project) change(r.project, r.message); else cad.say(r.message); },
      close: () => { if (view) closeDrawings(c === 'CLOSE' ? [view] : undefined); else cad.say('No drawing open.'); },
      fit: () => cad.fit(),
      addRooms: () => addFound(),
      detectRooms: () => detectRoomsFrom(),
      schedules: () => schedules(),
      select: () => { cad.setTool('none'); cad.say('SEL  Click a device, Shift-click to add or remove, or drag a window (left to right: inside; right to left: crossing):'); },
      xref: () => { if (view) setShowXR(true); else cad.say('XREF  Open a drawing first.'); },
      xattach: () => { if (view) void startAttach(); else cad.say('XATTACH  Open a plan first.'); },
      xclip: () => { const one = xr.refs.filter((x) => !x.unloaded); if (one.length === 1) startClip(one[0]); else if (view) { setShowXR(true); cad.say('XCLIP  Choose the reference, then Clip.'); } },
      layerManager: () => { if (view) setShowLM((v) => !v); else cad.say('LAYER  Open a drawing first.'); },
      layerStates: () => openLayerStates(),
      newLayer: () => { if (!view) { cad.say('LAYER  Open a drawing first.'); return; } setShowLM(true); const n = addLayer(); cad.say(`LAYER  ${n} added. Double-click its name in the layer palette (or F2) to rename it.`); },
      clayer: () => cad.say(`CLAYER  Current layer: ${curLayer}. Type CLAYER and a layer name to change it, e.g. CLAYER ${curLayer}.`),
      mleaderLayer: () => { const v = mleaderLayerSetting(project, view?.file); cad.say(`MLEADERLAYER  New multileaders go on ${v === USE_CURRENT ? `the current layer (${curLayer})` : v ?? ANNO_LAYER}. Type MLEADERLAYER and a layer name to change it, or MLEADERLAYER . for the current layer.`); },
      dimLayer: () => { const v = dimLayerSetting(project, view?.file); cad.say(`DIMLAYER  New dimensions go on ${v === USE_CURRENT ? `the current layer (${curLayer})` : v ?? ANNO_LAYER}. Type DIMLAYER and a layer name to change it, or DIMLAYER . for the current layer.`); },
      layiso: () => {
        const keep = pickedLayers();
        if (!view) cad.say('LAYISO  Open a drawing first.'); else if (!keep.length) cad.say('LAYISO  Pick the objects whose layers stay on first (or select layers in the layer palette, then Iso).'); else isolateLayers(keep);
      },
      layuniso: () => unisolateLayers(),
      layoff: () => layerCmd('LAYOFF', { on: false }, 'off'),
      layfrz: () => layerCmd('LAYFRZ', { freeze: true }, 'frozen'),
      laylck: () => layerCmd('LAYLCK', { lock: true }, 'locked'),
      layulk: () => layerCmd('LAYULK', { lock: false }, 'unlocked'),
      laymcur: () => {
        const names = pickedLayers();
        if (!view) cad.say('LAYMCUR  Open a drawing first.'); else if (names.length !== 1) cad.say(names.length ? 'LAYMCUR  Pick objects on one layer only.' : 'LAYMCUR  Pick an object on the layer first, then LAYMCUR.'); else run(`CLAYER ${names[0]}`);
      },
      layon: () => allLayers('LAYON', { on: true }, 'on'),
      laythw: () => allLayers('LAYTHW', { freeze: false }, 'thawed'),
      color: () => { if (!view) { cad.say('COLOR  Open a drawing first.'); return; } setPropAsk('color'); cad.say(colorPrompt(curColorProp)); input.current?.focus(); },
      linetype: () => { if (!view) { cad.say('LINETYPE  Open a drawing first.'); return; } setPropAsk('linetype'); cad.say(linetypePrompt(curLtProp, loadedLinetypes)); input.current?.focus(); },
      lweight: () => { if (!view) { cad.say('LWEIGHT  Open a drawing first.'); return; } setPropAsk('lweight'); cad.say(lineweightPrompt(curLwProp)); input.current?.focus(); },
      ltscale: () => { if (!view) { cad.say('LTSCALE  Open a drawing first.'); return; } setPropAsk('ltscale'); cad.say(ltScalePrompt(ltScale)); input.current?.focus(); },
      attdisp: () => { if (!view) { cad.say('ATTDISP  Open a drawing first.'); return; } setAttDispAsk(true); cad.say(attDispPrompt(attDisp)); input.current?.focus(); },
      pickstyle: () => { setPickStyleAsk(true); cad.say(pickStylePrompt(groupSelect)); input.current?.focus(); },
      alignDevices: () => { if (pickedItems.length < 2) cad.say(`${c}  Select two or more devices first.`); else editDevices(c === 'ALIGNV' ? 'column' : c === 'SPACE' ? 'space' : 'row'); },
      wireAll: () => wireAll(),
      copyLevels: () => copyLevels(),
      wireTags: () => cad.setWireTags(!cad.wireTags),
      coverage: () => cad.setCoverage(!cad.coverage),
      erase: () => removeSelected(),
      oops: () => runOops(),
      restoreDwg: () => {
        const n = view ? erasedOf(project, view.file).length : 0;
        if (!view || !n) { cad.say('RESTOREDWG  Nothing of this drawing is erased.'); return; }
        setPicked([]); setResult(null);
        change(restoredErased(project, view.file), `RESTOREDWG  ${n} erased drawing object${n === 1 ? '' : 's'} back · ⌘Z to undo`);
      },
      save: () => void saveNow(),
      saveDwg: () => startSaveAs('dwg'),
      saveAs: () => startSaveAs(c === 'DXFOUT' ? 'dxf' : undefined),
      closeOthers: () => { if (view) closeDrawings(cad.drawings.filter((v) => v !== view)); else cad.say('No drawing open.'); },
      export: () => cad.say('EXPORT  EXPORTPDF (PDF of this view) · PNGOUT (image) · WBLOCK (the objects picked, as DXF) · or File → Export for the layout PDF and the device and cable lists.'),
      exportPdf: () => void exportAs('pdfView'),
      pngOut: () => void exportAs('png'),
      wblock: () => void exportAs('wblock'),
      publish: () => setPublishing(true),
      purge: openPurge,
      tableUpdate: () => {
        if (!view) { cad.say('TABLEUPDATE  Open a drawing first.'); return; }
        const r = refreshDataTables(project, view.file, floor?.ref);
        if (!r.tables) { cad.say('TABLEUPDATE  No project-data tables on this drawing.'); return; }
        change(r.project, `TABLEUPDATE  ${r.tables} table${r.tables === 1 ? '' : 's'} updated · ⌘Z to undo`);
      },
      dsettings: () => setOptAt('snap'),
      options: () => setOptAt('last'),
      aliasEdit: () => setOptAt('shortcuts'),
      script: () => { if (!view) cad.say('SCRIPT  Open a drawing first.'); else if (scrRef.current) cad.say('SCRIPT  A script is running: Esc stops it.'); else scrFile.current?.click(); },
      unitsTab: () => setOptAt('drawing'),
      plot: () => { if (!view) cad.say('PLOT  Open a drawing first.'); else if (cad.layout) cad.say('PLOT  Use Output → Plot for this layout.'); else void exportAs('pdfView'); },
      properties: () => { if (!view) cad.say('PROPERTIES  Open a drawing first.'); else { setShowProps(true); cad.say('PROPERTIES  The properties palette is open (Ctrl/Cmd+1 folds it).'); } },
      record: () => {
        if (recRef.current) cad.say(recordAlready(recRef.current.length));
        else { recRef.current = []; cad.say(RECORD_START); }
      },
      stopRecord: () => {
        const kept = recRef.current;
        if (!kept) { cad.say(STOP_NOT_RECORDING); return; }
        recRef.current = null;
        if (!kept.length) { cad.say(STOP_NOTHING); return; }
        void saveText('recorded.scr', recordedText(kept), 'Design CAD script (.scr)', 'scr', { output: 'cadScript' }).then((m) => cad.say(m ? stopKept(kept.length, m.replace(/^(Saved|Downloaded) /, '')) : STOP_DROPPED));
      },
      regen: () => cad.say(`${c}  Nothing to regenerate: the view redraws by itself.`),
      osnapSettings: () => setOptAt('osnap'),
      polar: () => cad.toggle('polar'),
      otrack: () => cad.toggle('otrack'),
      dyn: () => cad.toggle('dyn'),
      history: () => setLog(log === 'history' ? null : 'history'),
      lwt: () => cad.toggle('lwt'),
      copyClip: () => copyClip(),
      cutClip: () => cutClip(),
      copyBase: () => { if (clipRefusal('COPYBASE')) return; cad.setTool('copybase'); },
      pasteClip: () => pasteClip(false),
      pasteOrig: () => pasteClip(true),
      zoomPrev: () => zoomPrev(),
      qselect: () => { if (!view) { cad.say('QSELECT  Open a drawing first.'); return; } setDlg('qselect'); },
      layers: () => setShowLM((v) => !v),
      osnap: () => cad.toggle('osnap'),
      grid: () => cad.cycleGrid(),
      ortho: () => cad.toggle('ortho'),
      snap: () => cad.toggle('snap'),
      help: () => { cad.say(HELP); setLog('help'); },
      textStyle: () => { setDlg('style'); cad.say(`STYLE  Current text style: "${currentTextStyle(project).name}"`); },
      mleaderStyle: () => { setDlg('mlstyle'); cad.say(`MLEADERSTYLE  Current multileader style: "${mleaderStylesOf(project).current}"`); },
      dimStyle: () => { setDlg('dimstyle'); cad.say(`DIMSTYLE  Current dimension style: "${dimStylesOf(project).current}"`); },
      pointStyle: () => { setDlg('ptype'); cad.say(`PTYPE  Points shown as ${pointShapeLabel(pointStyleOf(project).mode).toLowerCase()}`); },
      blockDialog: () => openBlockDialog(),
      blocksPalette: () => { if (!view) { cad.say('INSERT  Open a drawing first.'); return; } cad.setShowBlocks(!cad.showBlocks); },
      attDef: () => { if (!view) { cad.say('ATTDEF  Open a drawing first.'); return; } setAttDlg({ ...ATT_DRAFT, heightMm: currentTextStyle(project).heightMm || anno.textMm, style: currentTextStyle(project).name }); cad.say('ATTDEF  Attribute definition'); },
      attExport: () => { if (!view) { cad.say('ATTEXT  Open a drawing first.'); return; } setAttExt(true); cad.say('ATTEXT  Format [Csv/Excel] <Excel>:'); input.current?.focus(); },
      undo: () => { if (onUndo && canUndo) onUndo(); else cad.say('UNDO  Nothing to undo.'); },
      redo: () => { if (onRedo && canRedo) onRedo(); else cad.say('REDO  Nothing to redo.'); },
      selectAll: () => {
        if (!view) { cad.say('SELECTALL  Open a drawing first.'); return; }
        const devs = cad.showDevices ? placed.filter((d) => shown(d.key)) : [];
        pick(devs, pickable);
        cad.say(`SELECTALL  ${picks(devs.length + pickable.length)}`);
      },
      selectInvert: () => {
        if (!view) { cad.say('SELECTINVERT  Open a drawing first.'); return; }
        const devs = cad.showDevices ? placed.filter((d) => shown(d.key) && !pickedKeys.has(d.key)) : [], sks = pickable.filter((it) => !pickedKeys.has(`sk:${it.id}`));
        pick(devs, sks);
        cad.say(`SELECTINVERT  ${picks(devs.length + sks.length)}`);
      },
      zoomSel: () => {
        if (zoomRefused() || !view) return;
        // The objects picked: drawn ones by their segments, devices by their point, objects of the opened drawing by theirs.
        const pts: Pt[] = [...pickedItems.map((d): Pt => [d.x / units.factor, d.y / units.factor]), ...pickedSk.flatMap((it) => { const sg = segmentsOf(it, 0.001, defs); return sg.length ? sg.flat() : it.pts; }),
          ...pickedDw.flatMap((o) => { const q: Pt[] = []; for (let i = o.seg_start; i < o.seg_end; i += 1) q.push([view.segs[i * 4] + view.info.origin[0], view.segs[i * 4 + 1] + view.info.origin[1]], [view.segs[i * 4 + 2] + view.info.origin[0], view.segs[i * 4 + 3] + view.info.origin[1]]); return q; })];
        const bx = boxOf(pts);
        if (!bx) { cad.say('ZOOM  Pick the objects first.'); return; }
        const [x0, y0, x1, y1] = bx;
        const pad = Math.max(0.1 * Math.max(x1 - x0, y1 - y0), 1 / units.factor);
        zoomTo({ kind: 'window', a: [x0 - pad, y0 - pad], b: [x1 + pad, y1 + pad] });
        cad.say(`ZOOM  ${picks(pickedItems.length + pickedSk.length + pickedDw.length)} filled the view`);
      },
      count: () => {
        const any = pickedSk.length + pickedItems.length + pickedDw.length > 0;
        const sks = any ? pickedSk : pickable, devs = any ? pickedItems : cad.showDevices ? placed.filter((d) => shown(d.key)) : [];
        const names = [...pickedDw.map((o) => (o.kind === 'Block' && o.block ? `${o.block} (block)` : o.kind)), ...sks.map((it) => (it.kind === 'insert' && it.block ? `${it.block} (block)` : kindOf(it))), ...devs.map((d) => deviceTypeName(typeOf(project, d) || d.what))];
        // The layer each is on: devices on the layers Save DXF gives them.
        const layers = [...pickedDw.map((o) => view?.info.layers[o.layer]?.name ?? '?'), ...sks.map((it) => it.layer), ...devs.map((d) => (d.what === 'lv' || d.what === 'acc' ? 'E-LV-POINTS' : d.what === 'elv' ? 'E-ELV-DEVICES' : 'E-BOARDS'))];
        cad.say(names.length ? `COUNT  ${any ? 'Picked' : 'In view'}: ${countLine(names, 0)} — ${names.length} in all` : 'COUNT  Nothing to count.');
        if (!names.length) return;
        cntNext.current = { step: 'after', names, layers };
        if (tool === 'count') { setCt(cntNext.current); cntNext.current = null; cad.say(COUNT_AFTER); } else cad.setTool('count');
      },
      isolateObjects: () => hideObjects('isolate'),
      hideObjects: () => hideObjects('hide'),
      unisolateObjects: () => { if (objHide && objHide.file === view?.file) { setObjHide(null); setDwHide(null); cad.say('UNISOLATEOBJECTS  All objects shown again.'); } else cad.say('UNISOLATEOBJECTS  No objects are isolated or hidden.'); },
      addSelected: () => addSelected(),
      levelBelow: () => toggleBelow(),
      xcompare: () => { const live = xr.refs.filter((x) => !x.unloaded); if (live.length === 1) void startCompare(live[0]); else cad.say(live.length ? 'XCOMPARE  Right-click the reference to compare: Compare with new revision…' : 'XCOMPARE  This drawing has no reference loaded (XA attaches one).'); },
      refedit: () => refEdit(),
      refclose: () => refClose(),
      bedit: () => blockEdit(),
      bsave: () => { if (!view || !blockEditorOf(view.file)) { cad.say('BSAVE  Not in the block editor (BEDIT opens a block in it).'); return; } blockSave(); },
      bsaveas: () => blockSaveAs(),
      bclose: () => blockClose(),
      find: () => { if (!view) { cad.say('FIND  Open a drawing first.'); return; } setFindAsk({ step: 'what' }); cad.say('FIND  Find what (in the texts, notes, attributes and dimension texts drawn here):'); input.current?.focus(); },
      quickMeasure: () => {
        if (!pickedSk.length && !pickedDw.length) { cad.say('QUICKMEASURE  Pick lines, polylines, arcs or circles first.'); return; }
        const q = measureOf(pickedSk);
        // Objects of the drawing: the engine's own length and area (a block, text or point has none).
        for (const o of pickedDw) if ((o.length ?? 0) > 0) { q.length += o.length!; q.n += 1; if (o.closed && (o.area ?? 0) > 0) q.area += o.area!; }
        cad.say(q.n ? `QUICKMEASURE  ${q.n} object${q.n === 1 ? '' : 's'}: length ${m(toM(q.length))}${q.area > 0 ? ` · closed area ${m2(toM2(q.area))}` : ''}` : 'QUICKMEASURE  Nothing with a length is picked.');
      }
    };
    const command = cadCommand(c, aliases);
    if (command) setTyped((t) => [...t.filter((x) => x !== c), c].slice(-30));
    if (command && 'action' in command && command.action !== 'help') setRecent((r) => [{ label: c, text: c }, ...r.filter((x) => x.label !== c)].slice(0, 8));
    if (!command) cad.say(`Unknown command "${c}". Press F1 for the list.`);
    else if ('tool' in command) cad.setTool(command.tool);
    else act[command.action]();
  }

  /** The prompt of a text tool once the texts are picked: the first one's justification or height on paper as the default. */
  function textToolPrompt(t: CadTool): string {
    const texts = pickedSk.filter((it) => it.kind === 'text');
    if (t === 'tjust') return TJUST_PROMPT(justLabel(texts[0]?.just));
    if (t === 'th') {
      const sized = pickedSk.filter(hasTextHeight), h = sized[0]?.h;
      return TH_PROMPT(h ? Math.round((h / unitsPerPaperMm(anno, units.factor)) * 100) / 100 : anno.textMm, !sized.length);
    }
    if (t === 'talign') return TALIGN_PROMPT;
    if (t === 'tcase') return TCASE_PROMPT;
    if (t === 'torient') return TORIENT_PROMPT;
    if (t === 'tprefix' || t === 'tsuffix') return `${t.toUpperCase()}  Type the words to add ${t === 'tprefix' ? 'before' : 'after'} each text, Enter:`;
    if (t === 'tcen') return texts.length === 1 ? 'TCEN  Specify first point:' : `TCEN  Pick one text (${texts.length} picked).`;
    if (t === 'tframe') return TFRAME_PROMPT;
    if (t === 'tmask') return TMASK_PROMPT;
    return 'TCOPY  Click the text to copy the words from:';
  }
  /** The texts picked changed by a text tool, as one undo step; the other objects picked are left as they are. */
  function changeTexts(name: string, texts: SketchItem[], what: string) {
    const others = pickedSk.length - texts.length;
    let next = project;
    for (const it of texts) next = updateSketch(next, fileOf(), unlinkIfEdited(sketch.find((x) => x.id === it.id) ?? it, it));
    change(next, `${name}  ${texts.length} text${texts.length === 1 ? '' : 's'} ${what}${others ? ` (${others} other object${others === 1 ? '' : 's'} left as ${others === 1 ? 'it is' : 'they are'})` : ''} · ⌘Z to undo`);
    cad.setTool('none');
  }
  /** The gap TALIGN's Spacing offers: 1.5 × the first text's height, in paper mm. */
  const spacingDefault = () => { const h = pickedSk.find((it) => it.kind === 'text')?.h; return Math.round(((h ? h / unitsPerPaperMm(anno, units.factor) : anno.textMm) * 1.5) * 100) / 100; };
  /** What is typed at a text tool's prompt (Enter: the default): TJUST moves each text's anchor on its box; TXTHEIGHT
   * sets the height of the texts and dimensions picked, or of new text when none is. One undo step. */
  function textToolInput(c: string) {
    const texts = pickedSk.filter((it) => it.kind === 'text'), others = pickedSk.length - texts.length;
    const left = (n: number) => (n ? ` (${n} other object${n === 1 ? '' : 's'} left as ${n === 1 ? 'it is' : 'they are'})` : '');
    if (tool === 'tjust') {
      const j = c ? parseJust(c) : texts[0]?.just ?? 'L';
      if (!j) { cad.say(`TJUST  "${c}" is not a justification. ${textToolPrompt(tool)}`); return; }
      let next = project;
      for (const it of texts) next = updateSketch(next, fileOf(), rejustified(it, j));
      change(next, `TJUST  ${texts.length} text${texts.length === 1 ? '' : 's'} justified ${justLabel(j).toLowerCase()}${left(others)} · ⌘Z to undo`);
      cad.setTool('none'); return;
    }
    if (tool === 'tcase') {
      const mode = ({ U: 'upper', L: 'lower', T: 'title', S: 'sentence' } as Record<string, CaseMode>)[c || 'U'];
      if (!mode) { cad.say(`TCASE  "${c}" is not a case. ${TCASE_PROMPT}`); return; }
      changeTexts('TCASE', texts.map((it) => ({ ...it, text: cased(it.text ?? '', mode) })), `in ${mode} case`); return;
    }
    if (tool === 'torient') {
      const mode = ({ B: 'bottom', R: 'right', BO: 'both' } as Record<string, OrientMode>)[c || 'BO'];
      if (!mode) { cad.say(`TORIENT  "${c}" is not a side. ${TORIENT_PROMPT}`); return; }
      changeTexts('TORIENT', texts.map((it) => oriented(it, mode)), `readable from the ${mode === 'both' ? 'bottom or the right' : mode}`); return;
    }
    if (tool === 'talign') {
      if (tAsk?.step === 'gap') {
        const mm = c ? Number(c) : spacingDefault();
        if (c && (!isNumber(c) || !(mm > 0))) { cad.say(`TALIGN  Type the gap on paper in mm <${spacingDefault()}>:`); return; }
        changeTexts('TALIGN', spaced(texts, mm * unitsPerPaperMm(anno, units.factor)), `spaced ${mm} mm apart on paper`); return;
      }
      if (tAsk) { cad.say('TALIGN  Click the text to line up with, or a point:'); return; }
      const mode = ({ L: 'left', R: 'right', C: 'centre', T: 'top', B: 'bottom', S: 'spacing' } as Record<string, AlignMode | 'spacing'>)[c || 'L'];
      if (!mode) { cad.say(`TALIGN  "${c}" is not an edge. ${TALIGN_PROMPT}`); return; }
      if (mode === 'spacing') { setTAsk({ mode, step: 'gap' }); cad.say(`TALIGN  Gap between texts on paper (mm) <${spacingDefault()}>:`); return; }
      setTAsk({ mode, step: 'ref' }); cad.say(`TALIGN  ${mode[0].toUpperCase()}${mode.slice(1)}: click the text to line up with, or a point:`); return;
    }
    if (tool === 'tframe') {
      const f = parseFrame(c || 'C');
      if (!f) { cad.say(`TFRAME  "${c}" is not a frame. ${TFRAME_PROMPT}`); return; }
      changeTexts('TFRAME', texts.map((it) => { const { frame: _f, ...rest } = it; return f === 'none' ? rest : { ...rest, frame: f }; }), f === 'none' ? 'without a frame' : `framed with a ${f}`); return;
    }
    if (tool === 'tmask') {
      if (c && c !== 'Y' && c !== 'N') { cad.say(`TMASK  Yes or No. ${TMASK_PROMPT}`); return; }
      const on = c !== 'N';
      changeTexts('TMASK', texts.map((it) => { const { mask: _m, ...rest } = it; return on ? { ...rest, mask: true } : rest; }), on ? 'masked' : 'unmasked'); return;
    }
    if (tool === 'tcen' || tool === 'tcopy') { cad.say(textToolPrompt(tool)); return; }
    const sized = pickedSk.filter(hasTextHeight);
    const mm = c ? Number(c) : sized[0]?.h ? Math.round((sized[0].h / unitsPerPaperMm(anno, units.factor)) * 100) / 100 : anno.textMm;
    if (c && (!isNumber(c) || !(mm > 0))) { cad.say(`TXTHEIGHT  Type the height on paper in mm. ${textToolPrompt(tool)}`); return; }
    applyTextHeight(mm);
  }
  /** TXTHEIGHT's result (also TH and mm typed): the texts, notes and dimensions picked take the height on paper, or with
   * none picked it is the height for new text. One undo step. */
  function applyTextHeight(mm: number) {
    const sized = pickedSk.filter(hasTextHeight), left = (n: number) => (n ? ` (${n} other object${n === 1 ? '' : 's'} left as ${n === 1 ? 'it is' : 'they are'})` : '');
    if (!sized.length) { change({ ...project, cadAnno: { ...anno, textMm: mm } }, `TXTHEIGHT  New text ${mm} mm on paper at 1:${anno.scale} · ⌘Z to undo`); cad.setTool('none'); return; }
    const h = textUnits({ ...anno, textMm: mm }, units.factor);
    let next = project;
    for (const it of sized) next = updateSketch(next, fileOf(), withTextHeight(it, h));
    change(next, `TXTHEIGHT  ${sized.length} object${sized.length === 1 ? '' : 's'} ${mm} mm on paper at 1:${anno.scale}${left(pickedSk.length - sized.length)} · ⌘Z to undo`);
    cad.setTool('none');
  }

  /** What is typed at TCOUNT's prompts: the prefix and suffix as typed (Enter: none), the start (its leading zeros
   * kept as digits) and step; then at Place, S renumbers the texts picked (or asks for them), U takes the last one
   * placed back, Enter ends. */
  function tcountInput(text: string, c: string) {
    if (!tc) return;
    const say = (s: string) => cad.say(s);
    if (tc.step === 'prefix') { setTc({ ...tc, step: 'start', prefix: text.trim() ? text : '' }); say('TCOUNT  Start number <1>:'); return; }
    if (tc.step === 'start') {
      if (c && !/^\d+$/.test(c)) { say('TCOUNT  A whole number. Start number <1>:'); return; }
      setTc({ ...tc, step: 'step', n: c ? Number(c) : 1, pad: padOf(c) }); say('TCOUNT  Step <1>:'); return;
    }
    if (tc.step === 'step') {
      if (c && !/^-?\d+$/.test(c)) { say('TCOUNT  A whole number. Step <1>:'); return; }
      setTc({ ...tc, step: 'suffix', inc: c ? Number(c) : 1 }); say('TCOUNT  Suffix <>:'); return;
    }
    if (tc.step === 'suffix') { setTc({ ...tc, step: 'place', suffix: text.trim() ? text : '' }); say(`${TCOUNT_PLACE.replace(':', '')} — next "${numberText(tc.prefix, tc.n, tc.pad, text.trim() ? text : '')}":`); return; }
    const texts = pickedSk.filter((it) => it.kind === 'text');
    if (tc.step === 'pick' || c === 'S') {
      if (!texts.length) { setTc({ ...tc, step: 'pick' }); say(c === 'S' ? 'TCOUNT  Click the texts to renumber, in order, then Enter:' : 'TCOUNT  Pick the texts first.'); return; }
      if (c && c !== 'S') { say('TCOUNT  Enter renumbers the texts picked, Esc cancels.'); return; }
      let next = project, n = tc.n;
      for (const it of texts) { next = updateSketch(next, fileOf(), { ...it, text: numberText(tc.prefix, n, tc.pad, tc.suffix) }); n += tc.inc; }
      change(next, `TCOUNT  ${texts.length} text${texts.length === 1 ? '' : 's'} renumbered from ${numberText(tc.prefix, tc.n, tc.pad, tc.suffix)} · ⌘Z to undo`);
      cad.setTool('none'); return;
    }
    if (c === 'U') {
      const last = tc.placed[tc.placed.length - 1];
      if (!last) { say('TCOUNT  Nothing placed yet.'); return; }
      change(removeSketch(project, fileOf(), last), 'TCOUNT  Last text taken back · ⌘Z to undo');
      setTc({ ...tc, n: tc.n - tc.inc, placed: tc.placed.slice(0, -1) }); say(TCOUNT_PLACE); return;
    }
    if (!c) { cad.setTool('none'); return; }
    const p = typedPoint(text, undefined, cursor.at);
    if (p) { click(p, 1e-9); return; }
    say(TCOUNT_PLACE);
  }
  // ---- DTAG (src/model/cadDeviceTags.ts)

  const DTAG_ASK = 'DTAG  [Update/Select] <Update>:';
  const dtShowWord = (s: DtagShow) => DTAG_SHOWS.find((x) => x.id === s)!.label;
  const dtShowAsk = () => `DTAG  Show [Circuit/Load/Type/Room/All] <${dtShowWord(dtLast.current.show)}>:`;
  const dtPlaceAsk = () => `DTAG  Place [Beside/Leader/Frame] <${dtLast.current.place[0].toUpperCase()}${dtLast.current.place.slice(1)}>:`;
  const dtTags = (n: number) => `${n} tag${n === 1 ? '' : 's'}`;
  /** The clearance a tag keeps from a device's symbol (a board's is twice a point's). */
  const dtR = (d: PlacedItem) => rUnits * (d.what === 'board' ? 2 : 1);
  /** DTAG U: the tags out of date rewritten (only `only` when given), one undo step. */
  function dtagUpdateNow(only?: ReadonlySet<string>) {
    if (!view || !floor) return;
    const r = dtagUpdate(project, floor.ref, sketch, placed, only);
    if (!r.updated) { cad.say(r.gone ? `DTAG  ${updateLine(0, r.gone)}` : 'DTAG  Every tag is up to date.'); return; }
    change(r.items.reduce((q, x, i) => (x === sketch[i] ? q : updateSketch(q, view.file, x)), project), `DTAG  ${updateLine(r.updated, r.gone)}`);
  }
  /** The tool starts: tags out of date are offered first, else the devices are asked for (the ones picked are taken). */
  function dtagStart() {
    if (!view || !floor) { cad.say('DTAG  Open a drawing of a level first.'); cad.setTool('none'); return; }
    if (dtagInfo.stale.size + dtagInfo.gone.size) { setDt({ step: 'ask', keys: [], show: dtLast.current.show, idx: 0 }); cad.say(DTAG_ASK); return; }
    dtagPicked();
  }
  /** Devices and boards picked: what to show is asked; none picked: they are asked for. */
  function dtagPicked() {
    const keys = taggable(pickedItems).map((d) => d.key);
    if (keys.length) { setDt({ step: 'show', keys, show: dtLast.current.show, idx: 0 }); cad.say(dtShowAsk()); return; }
    setDt({ step: 'pick', keys: [], show: dtLast.current.show, idx: 0 }); cad.say(PROMPT.dtag);
  }
  /** Beside or in a box: every tag at once, one undo step. */
  function dtagWrite(keys: string[], show: DtagShow, mode: 'beside' | 'frame') {
    if (!view || !floor) return;
    const items = keys.flatMap((k) => { const d = placed.find((x) => x.key === k), t = d ? dtagText(project, floor.ref, k, show, placed) : undefined; return d && t !== undefined ? [dtagPlace(d, t, mode, textH, units.factor, dtR(d), show)] : []; });
    if (!items.length) { cad.say('DTAG  No device or board is picked.'); cad.setTool('none'); return; }
    change(items.reduce((q, x) => addSketch(q, view.file, x).project, project), `DTAG  ${dtTags(items.length)} written · ⌘Z to undo`);
    cad.setTool('none');
  }
  /** A click with DTAG: a device to pick (or take off), or where a leader's tag goes. */
  function dtClick(at: Pt, pixel: number) {
    if (!dt || !view || !floor) return;
    if (dt.step === 'pick') {
      const d = deviceAt(at, pixel);
      if (!d || !taggable([d]).length) { cad.say(`DTAG  Nothing there. ${PROMPT.dtag}`); return; }
      const devs = pickedKeys.has(d.key) ? pickedItems.filter((x) => x.key !== d.key) : [...pickedItems, d];
      pick(devs); cad.say(`DTAG  ${picks(devs.length)} — Enter when done`); return;
    }
    if (dt.step !== 'click') { cad.say(dt.step === 'ask' ? DTAG_ASK : dt.step === 'show' ? dtShowAsk() : dtPlaceAsk()); return; }
    const d = placed.find((x) => x.key === dt.keys[dt.idx]), t = d ? dtagText(project, floor.ref, d.key, dt.show, placed) : undefined;
    if (d && t !== undefined) change(dtagLeader(d, at, t, textH, units.factor, dtR(d), dt.show).reduce((q, x) => addSketch(q, view.file, x).project, project), `DTAG  ${dtTags(1)} written · ⌘Z to undo`);
    if (dt.idx + 1 >= dt.keys.length) { cad.setTool('none'); return; }
    setDt({ ...dt, idx: dt.idx + 1 }); cad.say('DTAG  Click where the tag goes:');
  }
  /** What is typed for DTAG: Update or Select, Enter on the pick, Show, Place, or a point for a leader. */
  function dtInput(raw: string, c: string) {
    if (!dt) return;
    if (dt.step === 'ask') {
      if (c === '' || c === 'U' || c === 'UPDATE') { dtagUpdateNow(); cad.setTool('none'); return; }
      if (c === 'S' || c === 'SELECT') { dtagPicked(); return; }
      cad.say(`DTAG  "${raw}" is not an option. ${DTAG_ASK}`); return;
    }
    if (dt.step === 'pick') {
      const keys = taggable(pickedItems).map((d) => d.key);
      if (!keys.length) { cad.say('DTAG  No device or board is picked.'); cad.setTool('none'); return; }
      setDt({ ...dt, step: 'show', keys }); cad.say(dtShowAsk()); return;
    }
    if (dt.step === 'show') {
      const show = c ? parseShow(c) : dtLast.current.show;
      if (!show) { cad.say(`DTAG  "${raw}" is not an option. ${dtShowAsk()}`); return; }
      dtLast.current.show = show; setDt({ ...dt, step: 'place', show }); cad.say(dtPlaceAsk()); return;
    }
    if (dt.step === 'place') {
      const mode: DtagPlaceMode | undefined = c === '' ? dtLast.current.place : c[0] === 'B' && 'BESIDE'.startsWith(c) ? 'beside' : c[0] === 'L' && 'LEADER'.startsWith(c) ? 'leader' : c[0] === 'F' && 'FRAME'.startsWith(c) ? 'frame' : undefined;
      if (!mode) { cad.say(`DTAG  "${raw}" is not an option. ${dtPlaceAsk()}`); return; }
      dtLast.current.place = mode;
      if (mode === 'leader') { setDt({ ...dt, step: 'click', idx: 0 }); cad.say('DTAG  Click where the tag goes:'); return; }
      dtagWrite(dt.keys, dt.show, mode); return;
    }
    const p = typedPoint(raw, undefined, cursor.at);
    if (p) { click(p, 1e-9); return; }
    if (!c) { cad.setTool('none'); return; }
    cad.say('DTAG  Click where the tag goes:');
  }

  // ---- OVERKILL, TSUM, TXT2MTXT, JUMP, SWLINK (src/model/cadCleanup.ts)

  const ckN = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const isSwitch = (d: PlacedItem) => d.what === 'acc' && SWITCH_TYPES.includes(String(d.symbol.plan));
  const isLight = (d: PlacedItem) => d.what === 'lv' && project.lvPoints?.find((p) => p.id === d.id)?.type === 'ltg';
  const ckPrompt = (h: CleanHk): string => {
    switch (h.step) {
      case 'tol': return `OVERKILL  Tolerance <${ckLast.current.tol} mm>:`;
      case 'after': return 'TSUM  [Write at a point/Done] <Done>:';
      case 'where': return 'TSUM  Click where the total goes:';
      case 'mode': return `JUMP  [Arc/Gap] <${ckLast.current.jump === 'arc' ? 'Arc' : 'Gap'}>:`;
      case 'lights': return 'SWLINK  Select the lights it controls, then Enter:';
      case 'rsFrom': return `RESCALE  From 1:<${anno.scale}> to 1:<${anno.scale * 2}>:`;
      case 'rsScope': return 'RESCALE  [All annotation/Selection] <All>:';
      case 'rsSel': return 'RESCALE  Select objects:';
      case 'acSrc': return PROMPT.annocheck;
      case 'acPaper': return 'ANNOCHECK  Paper [A0/A1/A2/A3/A4] <A1>:';
      case 'acScale': return `ANNOCHECK  Print scale 1:<${anno.scale}>:`;
      case 'acMin': return `ANNOCHECK  Smallest text [1.8/2.5] <${ckLast.current.min}>:`;
      case 'acLoop': { const n = h.finds?.length ?? 0; return `ANNOCHECK  ${n} finding${n === 1 ? '' : 's'}. [Next/Zoom to n/Pick all/Fix/Done] <Next>:`; }
      case 'puKind': return PROMPT.purge;
      case 'puPattern': return 'PURGE  Names to purge <*>:';
      case 'puAsk': return 'PURGE  Purge? [Yes/No] <No>:';
      case 'puEach': {
        const it = h.puList?.[h.puIdx ?? 0];
        const kindLabel = it ? PURGE_KINDS.find((k) => k.id === it.kind)?.singular ?? 'item' : 'item';
        return it ? `PURGE  Purge ${kindLabel} "${it.name}"? [Yes/No] <No>:` : 'PURGE  Done.';
      }
      case 'dtKind': return PROMPT.dtable;
      case 'dtPlace': return 'DTABLE  Specify insertion point (top left corner):';
      case 'pePick': return PROMPT.pedit;
      case 'peConvert': return 'PEDIT  Object is not a polyline. Turn it into one? [Yes/No] <Yes>:';
      case 'peOpt': {
        const cur = sketch.find((x) => x.id === h.peId);
        return `PEDIT  [${cur?.closed ? 'Open' : 'Close'}/Join/Width/Fit/Decurve/Reverse/Done] <Done>:`;
      }
      case 'peWidth': return 'PEDIT  Lineweight in mm (0 for ByLayer):';
      case 'lenMode': return PROMPT.lengthen;
      case 'lenVal': return h.lenMode === 'percent' ? 'LENGTHEN  Enter percentage length <100>:' : h.lenMode === 'delta' ? 'LENGTHEN  Enter delta length (m):' : 'LENGTHEN  Enter total length (m):';
      case 'lenPick': return 'LENGTHEN  Select an object to change (near the end to move):';
      case 'revPick': return PROMPT.reverse;
      default: return PROMPT[tool];
    }
  };
  /** What a click picks in the first step: lines, arcs and circles (OVERKILL), texts (TSUM, TXT2MTXT). */
  const ckPickable = (it: SketchItem) => (tool === 'overkill' ? (it.kind === 'line' || it.kind === 'pline' || it.kind === 'arc' || it.kind === 'circle') && !it.tray && !it.cable : it.kind === 'text');
  /** The tool starts: what is picked already is taken; else the first step asks. */
  function ckStart() {
    const name = CK_NAME[tool]!;
    if (!view) { cad.say(`${name}  Open a drawing first.`); cad.setTool('none'); return; }
    if (tool === 'rescale') { setCk({ step: 'rsFrom' }); return; }
    if (tool === 'annocheck') { setCk({ step: 'acSrc' }); cad.say(PROMPT.annocheck); return; }
    if (tool === 'purge') {
      if (blockEditorOf(view.file)) { cad.say('PURGE  Close the block editor (BCLOSE) before purging.'); cad.setTool('none'); return; }
      setCk({ step: 'puKind' }); return;
    }
    if (tool === 'dtable') { setCk({ step: 'dtKind' }); return; }
    if (tool === 'pedit') {
      const one = pickedSk.length === 1 ? pickedSk[0] : undefined;
      if (one && one.kind === 'pline') { const h: CleanHk = { step: 'peOpt', peId: one.id }; setCk(h); cad.say(ckPrompt(h)); return; }
      if (one && toPolyline(one)) { const h: CleanHk = { step: 'peConvert', peId: one.id }; setCk(h); cad.say(ckPrompt(h)); return; }
      setCk({ step: 'pePick' }); return;
    }
    if (tool === 'lengthen') { setCk({ step: 'lenMode' }); return; }
    if (tool === 'reverse') {
      const rev = pickedSk.map((x) => reverseItem(x)).filter((x): x is SketchItem => !!x);
      if (rev.length) {
        const byId = new Map(rev.map((x) => [x.id, x]));
        change(withSketchItems(project, view.file, sketch.map((x) => byId.get(x.id) ?? x)), `REVERSE  ${ckN(rev.length, 'object', 'objects')} reversed · ⌘Z to undo`);
        cad.setTool('none'); return;
      }
      setCk({ step: 'revPick' }); return;
    }
    if (tool === 'swlink') {
      if (!floor) { cad.say('SWLINK  Open a drawing of a level first.'); cad.setTool('none'); return; }
      const sws = pickedItems.filter(isSwitch);
      if (sws.length === 1) { const h: CleanHk = { step: 'lights', sw: sws[0].key, lights: pickedItems.filter(isLight).map((d) => d.key) }; setCk(h); cad.say(ckPrompt(h)); return; }
      setCk({ step: 'sw' }); return;
    }
    if (tool === 'jump') {
      const one = pickedSk.length === 1 ? pickedSk[0] : undefined;
      if (one) { ckLine(one); return; }
      setCk({ step: 'line' }); return;
    }
    const ids = pickedSk.filter(ckPickable).map((it) => it.id);
    if (!ids.length) { setCk({ step: 'pick' }); return; }
    ckPicked(ids);
  }
  /** The objects are chosen: OVERKILL asks the tolerance, TSUM reads the numbers, TXT2MTXT joins. */
  function ckPicked(ids: string[] | 'all') {
    if (tool === 'overkill') { const h: CleanHk = { step: 'tol', ids }; setCk(h); cad.say(ckPrompt(h)); return; }
    const texts = sketch.filter((it) => it.kind === 'text' && Array.isArray(ids) && ids.includes(it.id));
    if (tool === 'txt2mtxt') {
      if (texts.length < 2 || !view) { cad.say('TXT2MTXT  Select two or more texts.'); cad.setTool('none'); return; }
      const j = joinTexts(texts);
      if (!j) { cad.say('TXT2MTXT  The texts are at different angles.'); cad.setTool('none'); return; }
      const rest = withSketchItems(project, view.file, sketch.filter((it) => !texts.includes(it)));
      change(addSketch(rest, view.file, j).project, `TXT2MTXT  ${texts.length} texts joined into one note · ⌘Z to undo`);
      cad.setTool('none'); return;
    }
    // TSUM
    const { parts, skipped } = textNumbers(texts);
    tsumLine(parts, skipped).forEach((l) => cad.say(l));
    if (!parts.length) { cad.setTool('none'); return; }
    const h: CleanHk = { step: 'after', parts }; setCk(h); cad.say(ckPrompt(h));
  }
  /** OVERKILL with its tolerance (mm). */
  function ckOverkill(ids: string[] | 'all', mm: number) {
    if (!view) return;
    const r = overkill(sketch, ids, mm / 1000 / units.factor, idMaker(project));
    ckLast.current.tol = mm;
    if (!r.removed && !r.cut) { cad.say('OVERKILL  No duplicate or overlapping lines found.'); cad.setTool('none'); return; }
    change(withSketchItems(project, view.file, r.items), `OVERKILL  ${ckN(r.removed, 'duplicate line', 'duplicate lines')} removed, ${ckN(r.cut, 'overlap', 'overlaps')} cut back · ⌘Z to undo`);
    cad.setTool('none');
  }
  /** JUMP: the line is chosen, Arc or Gap is asked. */
  function ckLine(sk: SketchItem) {
    if (sk.tray || sk.cable) { cad.say('JUMP  Trays and cable routes cannot jump.'); cad.setTool('none'); return; }
    if ((sk.kind !== 'line' && sk.kind !== 'pline') || !jumpLine(sk, [], 1, 'arc')) { cad.say('JUMP  Select an open line or a polyline without arcs.'); cad.setTool('none'); return; }
    const h: CleanHk = { step: 'mode', line: sk.id }; setCk(h); cad.say(ckPrompt(h));
  }
  function ckJump(id: string, mode: 'arc' | 'gap') {
    const sk = sketch.find((it) => it.id === id), res = sk && view ? jumpLine(sk, sketch, textH / 2, mode) : undefined;
    ckLast.current.jump = mode;
    if (!sk || !view || !res) { cad.setTool('none'); return; }
    const near = res.skipped ? ` · ${ckN(res.skipped, 'crossing', 'crossings')} too near an end or each other skipped` : '';
    if (!res.jumps) { cad.say(`JUMP  No crossing to jump${near}.`); cad.setTool('none'); return; }
    const rest = withSketchItems(project, view.file, sketch.filter((it) => it.id !== sk.id));
    change(res.items.reduce((q, x) => addSketch(q, view.file, x).project, rest), `JUMP  ${ckN(res.jumps, 'jump', 'jumps')} made${near} · ⌘Z to undo`);
    cad.setTool('none');
  }
  /** SWLINK: the dashed path from the switch to its lights, one undo step. */
  function ckLink(h: CleanHk) {
    const sw = placed.find((d) => d.key === h.sw), lights = (h.lights ?? []).flatMap((k) => placed.filter((d) => d.key === k));
    if (!view || !sw || !lights.length) { cad.say('SWLINK  Select at least one light.'); return; }
    const at = (d: PlacedItem): Pt => [d.x / units.factor, d.y / units.factor];
    const { item } = swlinkItems({ key: sw.key, at: at(sw) }, lights.map((d) => ({ key: d.key, at: at(d) })), textH);
    change(addSketch(project, view.file, item).project, `SWLINK  Switch ${sw.label} → ${ckN(lights.length, 'light', 'lights')} · ⌘Z to undo`);
    cad.setTool('none');
  }
  // ---- RESCALE and ANNOCHECK (src/model/cadRescale.ts)

  const rcN = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  /** "200", "1:200", "100 200" or "1:100 to 1:200" as the scales typed: one number is the new scale, two are from and to. */
  function rsScales(raw: string): { from?: number; to: number } | undefined {
    const nums = raw.replace(/\bto\b/gi, ' ').replace(/1\s*:/g, ' ').split(/[\s,]+/).filter(Boolean).map(Number);
    if (!nums.length || nums.length > 2 || nums.some((x) => !(x > 0) || !Number.isFinite(x))) return undefined;
    return nums.length === 1 ? { to: nums[0] } : { from: nums[0], to: nums[1] };
  }
  /** RESCALE: what is drawn resized for the new annotation scale, and the scale set, as one undo step. */
  function rsRun(ids: string[] | 'all', h: CleanHk) {
    if (!view || !h.from || !h.to) return;
    const r = rescaleItems(sketch, ids, h.from, h.to), k = r.counts, total = rescaleTotal(k), na = r.left.northArrows;
    const parts = [rcN(k.texts, 'text', 'texts'), rcN(k.dimensions, 'dimension', 'dimensions'), rcN(k.leaders, 'leader', 'leaders'), rcN(k.tags, 'tag', 'tags'), rcN(k.keynotes, 'keynote', 'keynotes'), rcN(k.clouds, 'cloud', 'clouds'), rcN(k.frames, 'frame', 'frames')].filter((x) => !x.startsWith('0 '));
    const left = na ? ` · ${na === 1 ? '1 north arrow left: redraw it' : `${na} north arrows left: redraw them`} at 1:${h.to}` : '';
    const said = total ? `${rcN(total, 'object', 'objects')} resized for 1:${h.to} (${parts.join(', ')}) · ⌘Z to undo${left}` : `no annotation to resize; annotation scale set to 1:${h.to} · ⌘Z to undo${left}`;
    change({ ...withSketchItems(project, view.file, r.items), cadAnno: { ...anno, scale: h.to } }, `RESCALE  ${said}`);
    cad.setTool('none');
  }
  /** Where things print for ANNOCHECK: by each layout's viewports, or one paper and scale; and the device symbols. */
  function acCtxOf(h: CleanHk): AnnoCtx {
    const devices = placed.map((d) => ({ at: [d.x / units.factor, d.y / units.factor] as Pt, r: rUnits * (d.what === 'board' ? 2 : 1) }));
    return { metresPerUnit: units.factor, devices, scaleOf: h.mode === 'paper' ? paperScaleOf(h.paper ?? 'A1', h.pscale ?? anno.scale) : layoutScaleOf(drawingLayoutsOf(project, view?.file), units.factor * 1000) };
  }
  /** The findings listed in the history (at most 20), then the loop's prompt. */
  function acRun(h: CleanHk) {
    const min = h.min ?? 1.8, finds = annoFindings(sketch, acCtxOf(h), min);
    if (!finds.length) { cad.say(`ANNOCHECK  Every text prints at ${min} mm or more.`); cad.setTool('none'); return; }
    finds.slice(0, 20).forEach((f) => cad.say(`${f.n}  ${f.text}`));
    if (finds.length > 20) cad.say(`…  ${finds.length - 20} more (numbers 21 to ${finds.length})`);
    const next: CleanHk = { ...h, step: 'acLoop', finds, at: -1 }; setCk(next); cad.say(ckPrompt(next));
  }
  /** Zooms to finding i and picks its objects. */
  function acShow(h: CleanHk, i: number) {
    const f = h.finds?.[i];
    if (!f) return;
    const its = sketch.filter((it) => f.ids.includes(it.id)), pts = its.flatMap((it) => (it.kind === 'text' ? textCorners(it) : it.pts)), bx = boxOf(pts), tall = Math.max(...its.map((it) => it.h ?? 0), 0);
    if (bx) { const pad = Math.max(0.25 * Math.max(bx[2] - bx[0], bx[3] - bx[1]), 6 * tall, 1 / units.factor); zoomTo({ kind: 'window', a: [bx[0] - pad, bx[1] - pad], b: [bx[2] + pad, bx[3] + pad] }); }
    pick([], its); setCk({ ...h, at: i });
    cad.say(`ANNOCHECK  Finding ${i + 1} of ${h.finds!.length} picked and in view.`); cad.say(ckPrompt(h));
  }
  /** The words typed at RESCALE's and ANNOCHECK's prompts. */
  function rcInput(raw: string, c: string, bad: () => void) {
    if (!ck || !view) return;
    const go = (h: CleanHk) => { setCk(h); cad.say(ckPrompt(h)); };
    switch (ck.step) {
      case 'rsFrom': {
        const r = c ? rsScales(raw) : { to: anno.scale * 2 };
        if (!r) { cad.say(`RESCALE  Type a scale such as 200, or 100 to 200. ${ckPrompt(ck)}`); return; }
        const from = r.from ?? anno.scale;
        if (from === r.to) { cad.say(`RESCALE  Already 1:${from}: nothing to resize.`); cad.setTool('none'); return; }
        go({ ...ck, step: 'rsScope', from, to: r.to }); return;
      }
      case 'rsScope': {
        if (c === '' || c === 'A' || c === 'ALL' || c === 'ALL ANNOTATION') { rsRun('all', ck); return; }
        if (c === 'S' || c === 'SELECTION') { if (pickedSk.length) rsRun(pickedSk.map((x) => x.id), ck); else go({ ...ck, step: 'rsSel' }); return; }
        bad(); return;
      }
      case 'rsSel': {
        if (c) { cad.say(ckPrompt(ck)); return; }
        if (pickedSk.length) rsRun(pickedSk.map((x) => x.id), ck); else cad.setTool('none');
        return;
      }
      case 'acSrc': {
        const mode = c === '' || c === 'E' || c === 'EACH' || c === 'EACH LAYOUT' ? 'layouts' : c[0] === 'P' ? 'paper' : undefined;
        if (!mode) { bad(); return; }
        if (mode === 'layouts' && !drawingLayoutsOf(project, view.file).some((l) => l.viewports.length)) { cad.say('ANNOCHECK  No layouts yet: check by Paper and scale.'); go({ ...ck, step: 'acPaper', mode: 'paper' }); return; }
        go({ ...ck, mode, step: mode === 'paper' ? 'acPaper' : 'acMin' }); return;
      }
      case 'acPaper': {
        const paper = c === '' ? 'A1' : /^A[0-4]$/.test(c) ? c : undefined;
        if (!paper) { bad(); return; }
        go({ ...ck, step: 'acScale', paper }); return;
      }
      case 'acScale': {
        const n = c === '' ? anno.scale : Number(raw.replace(/^\s*1\s*:/, ''));
        if (!(n > 0) || !Number.isFinite(n)) { cad.say(`ANNOCHECK  A scale such as 100 or 1:200. ${ckPrompt(ck)}`); return; }
        go({ ...ck, step: 'acMin', pscale: n }); return;
      }
      case 'acMin': {
        const mm = c === '' ? ckLast.current.min : Number(raw.replace(',', '.'));
        if (mm !== 1.8 && mm !== 2.5) { cad.say(`ANNOCHECK  Type 1.8 or 2.5. ${ckPrompt(ck)}`); return; }
        ckLast.current.min = mm; acRun({ ...ck, min: mm }); return;
      }
      case 'acLoop': {
        const fs = ck.finds ?? [], n = fs.length, num = /^(?:Z(?:OOM)?(?:\s+TO)?\s*)?(\d+)$/.exec(c);
        if (c === '' || c === 'N' || c === 'NEXT') { acShow(ck, ((ck.at ?? -1) + 1) % n); return; }
        if (num) { const i = Number(num[1]); if (i < 1 || i > n) cad.say(`ANNOCHECK  Finding numbers run from 1 to ${n}. ${ckPrompt(ck)}`); else acShow(ck, i - 1); return; }
        if (c === 'P' || c === 'PICK' || c === 'PICK ALL' || c === 'PICKALL') {
          const ids = new Set(fs.flatMap((f) => f.ids)), its = sketch.filter((it) => ids.has(it.id));
          pick([], its); cad.say(`ANNOCHECK  ${picks(its.length)}: TH or RESCALE now work on them.`); cad.setTool('none'); return;
        }
        if (c === 'F' || c === 'FIX') {
          const min = ck.min ?? 1.8, r = fixHeights(sketch, fs, acCtxOf(ck), min);
          if (!r.fixed) { cad.say('ANNOCHECK  No texts printing too small to fix.'); cad.say(ckPrompt(ck)); return; }
          change(withSketchItems(project, view.file, r.items), `ANNOCHECK  ${rcN(r.fixed, 'text', 'texts')} raised to ${isoAtLeast(min)} mm · ⌘Z to undo`); cad.setTool('none'); return;
        }
        if (c === 'D' || c === 'DONE') { cad.setTool('none'); return; }
        bad(); return;
      }
    }
  }
  /** A click with one of these tools. */
  function ckClick(at: Pt, pixel: number) {
    if (!ck || !view) return;
    const name = CK_NAME[tool]!;
    if (tool === 'dtable' && ck.step === 'dtPlace' && ck.dtKind) {
      const meta = DATA_TABLE_KINDS.find((k) => k.id === ck.dtKind)!;
      const built = dataTableItems(project, ck.dtKind, at, textH, ANNO_LAYER, { id: nextDataTableId(sketch), scope: 'all', level: floor?.ref });
      change(built.items.reduce((q, x) => addSketch(q, view.file, x).project, project), `DTABLE  ${meta.label} (${built.rows} row${built.rows === 1 ? '' : 's'}) · TABLEUPDATE refreshes it · ⌘Z to undo`);
      cad.setTool('none'); return;
    }
    if (ck.step === 'pePick') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk) { cad.say(`PEDIT  Nothing there. ${PROMPT.pedit}`); return; }
      if (sk.kind === 'pline') { pick([], [sk]); const h: CleanHk = { step: 'peOpt', peId: sk.id }; setCk(h); cad.say(ckPrompt(h)); return; }
      if (toPolyline(sk)) { pick([], [sk]); const h: CleanHk = { step: 'peConvert', peId: sk.id }; setCk(h); cad.say(ckPrompt(h)); return; }
      cad.say(`PEDIT  Pick a polyline, line or arc. ${PROMPT.pedit}`); return;
    }
    if (ck.step === 'lenMode' || ck.step === 'lenPick') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk || !canLengthen(sk)) { cad.say(`LENGTHEN  Pick a line, open polyline or arc. ${ckPrompt(ck)}`); return; }
      if (ck.step === 'lenMode') {
        const lenM = (lengthenLength(sk) ?? 0) * units.factor;
        cad.say(`LENGTHEN  Current length: ${fmtFixed(lenM, 3)} m. ${PROMPT.lengthen}`); return;
      }
      const mode = ck.lenMode ?? 'total', val = ck.lenVal ?? 0;
      const duVal = mode === 'percent' ? val : val / units.factor;
      const next = lengthenItem(sk, nearEndOf(sk, at), mode, duVal);
      if (!next) { cad.say(`LENGTHEN  Cannot change to that length. ${ckPrompt(ck)}`); return; }
      const newM = (lengthenLength(next) ?? 0) * units.factor;
      change(updateSketch(project, view.file, next), `LENGTHEN  Length now ${fmtFixed(newM, 3)} m · ⌘Z to undo`);
      cad.say(ckPrompt(ck)); return;
    }
    if (ck.step === 'revPick') {
      const sk = hitAt(pickable, at, pickR * pixel);
      const rev = sk ? reverseItem(sk) : undefined;
      if (!rev) { cad.say(`REVERSE  Pick a line or polyline. ${PROMPT.reverse}`); return; }
      change(updateSketch(project, view.file, rev), 'REVERSE  1 object reversed · ⌘Z to undo');
      cad.setTool('none'); return;
    }
    if (ck.step === 'rsSel') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk) { cad.say(`RESCALE  Nothing there. ${ckPrompt(ck)}`); return; }
      const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
      pick([], sks); cad.say(`RESCALE  ${picks(sks.length)} — Enter when done`); return;
    }
    if (ck.step === 'pick') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk || !ckPickable(sk)) { cad.say(`${name}  Nothing there. ${PROMPT[tool]}`); return; }
      const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
      pick([], sks); cad.say(`${name}  ${picks(sks.length)} — Enter when done`); return;
    }
    if (ck.step === 'where') {
      const parts = ck.parts ?? [], total = tsumTotal(parts);
      change(addSketch(project, view.file, { kind: 'text', layer: ANNO_LAYER, pts: [at], text: total, h: textH }).project, `TSUM  Total ${total} written · ⌘Z to undo`);
      cad.setTool('none'); return;
    }
    if (ck.step === 'line') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk) { cad.say(`JUMP  Nothing there. ${PROMPT.jump}`); return; }
      ckLine(sk); return;
    }
    if (ck.step === 'sw' || ck.step === 'lights') {
      const d = deviceAt(at, pixel);
      if (ck.step === 'sw') {
        if (!d || !isSwitch(d)) { cad.say(`SWLINK  ${d ? 'That is not a switch.' : 'Nothing there.'} ${PROMPT.swlink}`); return; }
        const h: CleanHk = { step: 'lights', sw: d.key, lights: [] }; setCk(h); pick([d]); cad.say(ckPrompt(h)); return;
      }
      if (!d || !isLight(d)) { cad.say(`SWLINK  ${d ? 'That is not a light.' : 'Nothing there.'} ${ckPrompt(ck)}`); return; }
      const keys = (ck.lights ?? []).includes(d.key) ? (ck.lights ?? []).filter((k) => k !== d.key) : [...(ck.lights ?? []), d.key];
      setCk({ ...ck, lights: keys }); pick(placed.filter((x) => keys.includes(x.key) || x.key === ck.sw)); cad.say(`SWLINK  ${ckN(keys.length, 'light', 'lights')} — Enter when done`); return;
    }
    cad.say(ckPrompt(ck));
  }
  /** What is typed: Enter on the pick or the step, the tolerance, an option, or a point for TSUM's total. */
  function ckInput(raw: string, c: string) {
    if (!ck || !view) return;
    const name = CK_NAME[tool]!, bad = () => cad.say(`${name}  "${raw}" is not an option. ${ckPrompt(ck)}`);
    if (ck.step.startsWith('rs') || ck.step.startsWith('ac')) { rcInput(raw, c, bad); return; }
    if (ck.step === 'pePick' || ck.step === 'peConvert' || ck.step === 'peOpt' || ck.step === 'peWidth') {
      const cur = sketch.find((x) => x.id === ck.peId);
      if (ck.step === 'pePick') { if (!c) cad.setTool('none'); else cad.say(PROMPT.pedit); return; }
      if (!cur) { cad.setTool('none'); return; }
      if (ck.step === 'peConvert') {
        if (c === '' || c === 'Y' || c === 'YES') {
          const pl = toPolyline(cur);
          if (!pl) { cad.setTool('none'); return; }
          change(updateSketch(project, view.file, pl), 'PEDIT  Converted to polyline · ⌘Z to undo');
          const h: CleanHk = { step: 'peOpt', peId: pl.id }; setCk(h); cad.say(ckPrompt(h)); return;
        }
        if (c === 'N' || c === 'NO') { cad.setTool('none'); return; }
        bad(); return;
      }
      if (ck.step === 'peWidth') {
        const w = Number(raw.replace(',', '.'));
        if (!Number.isFinite(w) || w < 0) { cad.say(`PEDIT  Enter a width >= 0 mm. ${ckPrompt(ck)}`); return; }
        change(updateSketch(project, view.file, setPolylineWidth(cur, w)), `PEDIT  Width set to ${w > 0 ? `${w} mm` : 'ByLayer'} · ⌘Z to undo`);
        const h: CleanHk = { step: 'peOpt', peId: cur.id }; setCk(h); cad.say(ckPrompt(h)); return;
      }
      if (c === '' || c === 'D' || c === 'DONE' || c === 'X' || c === 'EXIT') { cad.setTool('none'); return; }
      if (c === 'C' || c === 'CLOSE') {
        if (cur.tray || cur.cable) { cad.say('PEDIT  Trays and cable routes stay open.'); return; }
        change(updateSketch(project, view.file, setClosed(cur, true)), 'PEDIT  Polyline closed · ⌘Z to undo');
        cad.say(ckPrompt(ck)); return;
      }
      if (c === 'O' || c === 'OPEN') {
        change(updateSketch(project, view.file, setClosed(cur, false)), 'PEDIT  Polyline opened · ⌘Z to undo');
        cad.say(ckPrompt(ck)); return;
      }
      if (c === 'J' || c === 'JOIN') {
        const fuzz = 0.005 / units.factor;
        const res = joinPolylines(cur, sketch, fuzz);
        if (!res.joinedIds.length) { cad.say('PEDIT  No touching lines, arcs or polylines found to join.'); return; }
        const drop = new Set(res.joinedIds);
        change(withSketchItems(project, view.file, sketch.filter((x) => !drop.has(x.id)).map((x) => (x.id === cur.id ? res.item : x))), `PEDIT  Joined ${ckN(res.joinedIds.length, 'object', 'objects')} · ⌘Z to undo`);
        cad.say(ckPrompt(ck)); return;
      }
      if (c === 'W' || c === 'WIDTH') { const h: CleanHk = { step: 'peWidth', peId: cur.id }; setCk(h); cad.say(ckPrompt(h)); return; }
      if (c === 'F' || c === 'FIT') {
        change(updateSketch(project, view.file, fitPolyline(cur)), 'PEDIT  Curve fitted · ⌘Z to undo');
        cad.say(ckPrompt(ck)); return;
      }
      if (c === 'DE' || c === 'DECURVE') {
        change(updateSketch(project, view.file, decurvePolyline(cur)), 'PEDIT  Polyline straightened · ⌘Z to undo');
        cad.say(ckPrompt(ck)); return;
      }
      if (c === 'R' || c === 'REVERSE') {
        const rev = reverseItem(cur);
        if (rev) change(updateSketch(project, view.file, rev), 'PEDIT  Polyline reversed · ⌘Z to undo');
        cad.say(ckPrompt(ck)); return;
      }
      bad(); return;
    }
    if (ck.step === 'lenMode' || ck.step === 'lenVal' || ck.step === 'lenPick') {
      if (ck.step === 'lenMode') {
        const m: LengthenMode | undefined = c === '' || c === 'T' || c === 'TOTAL' ? 'total' : c === 'DE' || c === 'DELTA' ? 'delta' : c === 'P' || c === 'PERCENT' ? 'percent' : undefined;
        if (!m) { bad(); return; }
        const h: CleanHk = { step: 'lenVal', lenMode: m }; setCk(h); cad.say(ckPrompt(h)); return;
      }
      if (ck.step === 'lenVal') {
        const v = c ? Number(raw.replace(',', '.')) : ck.lenMode === 'percent' ? 100 : NaN;
        if (!Number.isFinite(v) || (ck.lenMode !== 'delta' && v <= 0)) { cad.say(`LENGTHEN  Enter a valid number. ${ckPrompt(ck)}`); return; }
        const h: CleanHk = { step: 'lenPick', lenMode: ck.lenMode, lenVal: v }; setCk(h); cad.say(ckPrompt(h)); return;
      }
      if (!c) { cad.setTool('none'); return; }
      cad.say(ckPrompt(ck)); return;
    }
    if (ck.step === 'revPick') { if (!c) cad.setTool('none'); else cad.say(PROMPT.reverse); return; }
    if (ck.step === 'dtKind' || ck.step === 'dtPlace') {
      if (ck.step === 'dtKind') {
        const k = parseDataTableKind(raw);
        if (!k) { bad(); return; }
        const h: CleanHk = { step: 'dtPlace', dtKind: k }; setCk(h); cad.say(ckPrompt(h)); return;
      }
      const p = typedPoint(raw, undefined, cursor.at);
      if (p) { click(p, 1e-9); return; }
      if (!c) { cad.setTool('none'); return; }
      cad.say(ckPrompt(ck)); return;
    }
    if (ck.step.startsWith('pu')) {
      const go = (h: CleanHk) => { setCk(h); cad.say(ckPrompt(h)); };
      const applySet = (pick: PurgeSet) => {
        const r = purgeSelected(project, view.file, pick, { ...purgeOpts(), nested: true });
        if (!r.total) cad.say('PURGE  Nothing to purge.');
        else change(r.project, `PURGE  ${purgeSummary(r.counts)} · ⌘Z to undo`);
        cad.setTool('none');
      };
      if (ck.step === 'puKind') {
        const k = parsePurgeKind(raw);
        if (!k) { bad(); return; }
        go({ step: 'puPattern', puKind: k }); return;
      }
      if (ck.step === 'puPattern') {
        const u = findUnused(project, view.file, { ...purgeOpts(), nested: true });
        const kinds: PurgeKind[] = ck.puKind && ck.puKind !== 'all' ? [ck.puKind] : PURGE_KINDS.map((x) => x.id);
        const list = kinds.flatMap((k) => filterPurgeNames(u[k], raw).map((nm) => ({ kind: k, name: nm })));
        if (!list.length) { cad.say('PURGE  Nothing to purge.'); cad.setTool('none'); return; }
        go({ ...ck, step: 'puAsk', puList: list }); return;
      }
      if (ck.step === 'puAsk') {
        const list = ck.puList ?? [];
        if (c === '' || c === 'N' || c === 'NO') { cad.say('PURGE  Cancelled.'); cad.setTool('none'); return; }
        if (c === 'Y' || c === 'YES') {
          const set = emptyPurgeSet();
          for (const it of list) set[it.kind].push(it.name);
          applySet(set); return;
        }
        if (c === 'V' || c === 'VERIFY') { go({ ...ck, step: 'puEach', puIdx: 0, puKeep: emptyPurgeSet() }); return; }
        bad(); return;
      }
      if (ck.step === 'puEach') {
        const list = ck.puList ?? [], idx = ck.puIdx ?? 0, cur = list[idx];
        if (!cur) { cad.setTool('none'); return; }
        if (c !== '' && c !== 'N' && c !== 'NO' && c !== 'Y' && c !== 'YES') { bad(); return; }
        const keep = structuredClone(ck.puKeep ?? emptyPurgeSet());
        if (c === 'Y' || c === 'YES') keep[cur.kind].push(cur.name);
        if (idx + 1 < list.length) { go({ ...ck, step: 'puEach', puIdx: idx + 1, puKeep: keep }); return; }
        applySet(keep); return;
      }
    }
    switch (ck.step) {
      case 'pick': {
        if (c) { cad.say(PROMPT[tool]); return; }
        const ids = pickedSk.filter(ckPickable).map((it) => it.id);
        if (ids.length) ckPicked(ids); else if (tool === 'overkill') ckPicked('all'); else cad.setTool('none');
        return;
      }
      case 'tol': {
        const mm = c ? Number(raw.replace(',', '.')) : ckLast.current.tol;
        if (!(mm > 0)) { cad.say(`OVERKILL  A tolerance in millimetres above zero. ${ckPrompt(ck)}`); return; }
        ckOverkill(ck.ids ?? 'all', mm); return;
      }
      case 'after': {
        if (c === '' || c === 'D' || c === 'DONE') { cad.setTool('none'); return; }
        if (c === 'W' || c === 'WRITE') { const h: CleanHk = { ...ck, step: 'where' }; setCk(h); cad.say(ckPrompt(h)); return; }
        bad(); return;
      }
      case 'where': {
        const p = typedPoint(raw, undefined, cursor.at);
        if (p) { click(p, 1e-9); return; }
        if (!c) { const h: CleanHk = { ...ck, step: 'after' }; setCk(h); cad.say(ckPrompt(h)); return; }
        cad.say(ckPrompt(ck)); return;
      }
      case 'line': case 'sw': if (!c) cad.setTool('none'); else cad.say(PROMPT[tool]); return;
      case 'mode': {
        const mode = c === '' ? ckLast.current.jump : c === 'A' || c === 'ARC' ? 'arc' : c === 'G' || c === 'GAP' ? 'gap' : undefined;
        if (!mode) { bad(); return; }
        ckJump(ck.line ?? '', mode); return;
      }
      case 'lights': if (c) { cad.say(ckPrompt(ck)); return; } ckLink(ck); return;
    }
  }

  // ---- LAYCUR, COPYTOLAYER, LAYMRG, LAYWALK, ID, ANGLE (src/model/cadLayerTools.ts)

  const lhSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  /** Where a layer comes from; a name that is both a drawn layer and one of the architect's counts as drawn. */
  const lhGroupOf = (n: string) => { const rs = lRows.filter((r) => lhSame(r.name, n)); return rs.find((r) => r.group === 'drawn')?.group ?? rs[0]?.group; };
  const lhNameOf = (n: string) => lRows.find((r) => lhSame(r.name, n))?.name;
  const lhObjs = (n: number) => `${n} object${n === 1 ? '' : 's'}`;
  const lhKept = (n: number) => (n ? ` · ${n === 1 ? '1 tray or route stays on its own layer' : `${n} trays and routes stay on their own layers`}` : '');
  /** What the step waits for. */
  const lhPrompt = (h: LayerHk): string => {
    const name = LH_NAME[tool] ?? '';
    switch (h.step) {
      case 'layer': return `COPYTOLAYER  Layer name or [Pick an object] <${curLayer}>:`;
      case 'obj': return 'COPYTOLAYER  Select an object on the layer:';
      case 'create': return `COPYTOLAYER  No layer ${h.name}. [Create/Retype] <Retype>:`;
      case 'fromName': return 'LAYMRG  Layer to merge:';
      case 'into': return 'LAYMRG  Select an object on the layer to merge into:';
      case 'intoName': return 'LAYMRG  Layer to merge into:';
      case 'confirm': return `LAYMRG  Merge ${lhObjs(objectsOn(sketch, h.from ?? ''))} of ${h.from} into ${h.into} and remove ${h.from}? [Yes/No] <No>:`;
      case 'second': return 'ANGLE  Select the second line:';
      case 'walk': { const w = walkRef.current; return w ? `LAYWALK  ${w.order[w.i]} (${w.i + 1} of ${w.order.length}) [Next/Previous/Done] <Next>:` : PROMPT.laywalk; }
      default: return PROMPT[tool] || name;
    }
  };
  /** The tool starts: the objects picked are taken (or asked for); the layer to merge, a point or a line is asked. */
  function lhStart() {
    const name = LH_NAME[tool]!;
    if (!view) { cad.say(`${name}  Open a drawing first.`); cad.setTool('none'); return; }
    if (tool === 'idpoint') { setLh({ step: 'point' }); return; }
    if (tool === 'angle') { setLh({ step: 'first' }); return; }
    if (tool === 'laymrg') { setLh({ step: 'from' }); return; }
    if (tool === 'laywalk') { walkStart(); return; }
    if (pickedSk.length) { lhObjects(pickedSk.map((it) => it.id)); return; }
    if (pickedDw.length) { cad.say(`${name}  The objects of the opened drawing are not drawn objects.`); cad.setTool('none'); return; }
    setLh({ step: 'pick' });
  }
  /** LAYCUR moves the objects picked to the current layer; COPYTOLAYER asks which layer. */
  function lhObjects(ids: string[]) {
    if (!view) return;
    if (tool === 'copytolayer') { setLh({ step: 'layer', ids }); cad.say(`COPYTOLAYER  Layer name or [Pick an object] <${curLayer}>:`); return; }
    const r = toLayer(sketch, ids, curLayer);
    if (r.moved) change(withSketchItems(project, view.file, r.items), `LAYCUR  ${lhObjs(r.moved)} moved to ${curLayer}${lhKept(r.kept)} · ⌘Z to undo`);
    else cad.say(r.already ? `LAYCUR  ${r.already === 1 ? 'The object is' : 'The objects are'} on ${curLayer} already.` : 'LAYCUR  Trays and cable routes stay on their own layers: nothing to move.');
    cad.setTool('none');
  }
  /** COPYTOLAYER: copies in place on a layer (a new one when `create`), one undo step. */
  function lhCopy(ids: string[], layer: string, create?: boolean) {
    if (!view) return;
    const r = copiesToLayer(sketch, ids, layer, idMaker(project));
    if (!r.added.length) { cad.say(r.kept ? 'COPYTOLAYER  Trays and cable routes stay on their own layers: nothing to copy.' : 'COPYTOLAYER  Nothing to copy.'); cad.setTool('none'); return; }
    const next = withSketchItems(project, view.file, [...sketch, ...r.added]);
    change(create ? withNewLayer(next, view.file, layer) : next, `COPYTOLAYER  ${lhObjs(r.added.length)} copied to ${layer}${lhKept(r.kept)} · ⌘Z to undo`);
    cad.setTool('none');
  }
  /** LAYMRG: both layers known: refused, or confirmed first. */
  function lhMerge(from: string, into: string) {
    const why = mergeRefusal(layerFile, from, into, lhGroupOf);
    if (why) { cad.say(`LAYMRG  ${why}`); cad.setTool('none'); return; }
    const h: LayerHk = { step: 'confirm', from, into };
    setLh(h); cad.say(lhPrompt(h));
  }
  /** A layer named: by a click on one of its objects or by typing. */
  function lhLayer(h: LayerHk, layer: string) {
    if (h.step === 'obj') {
      if (lhGroupOf(layer) !== 'drawn') { cad.say(`COPYTOLAYER  ${layer} is not a drawn layer: drawn objects cannot go there. ${lhPrompt(h)}`); return; }
      lhCopy(h.ids ?? [], layer);
    } else if (h.step === 'from' || h.step === 'fromName') {
      const next: LayerHk = { step: 'into', from: layer }; setLh(next); cad.say(lhPrompt(next));
    } else lhMerge(h.from ?? '', layer);
  }
  /** The layer of what is clicked: a drawn object's, or one of the opened drawing's. */
  async function layerAt(at: Pt, pixel: number): Promise<string | undefined> {
    const sk = hitAt(pickable, at, pickR * pixel);
    if (sk) return sk.layer;
    const o = view ? await view.pick(at[0], at[1], pickR * pixel, pickOn) : null;
    return o ? view?.info.layers[o.layer]?.name : undefined;
  }
  const lhPoint = (at: Pt) => { cad.say(`ID  X = ${m(toM(at[0]))}, Y = ${m(toM(at[1]))}`); cad.setTool('none'); };
  /** LAYWALK starts on the current layer; the project and rows from before it are kept for Esc. */
  function walkStart() {
    const order = walkOrder(lRows);
    if (!view || !order.length) { cad.say('LAYWALK  There are no layers to show.'); cad.setTool('none'); return; }
    const i = Math.max(0, order.findIndex((n) => lhSame(n, curLayer)));
    walkRef.current = { base: project, rows: lRows, order, i, shown: false };
    walkShow(i);
  }
  /** One layer shown (as Isolate does, and turned on if it was off or frozen); the first view is an undo step, the others join it. */
  function walkShow(i: number) {
    const w = walkRef.current;
    if (!w || !view) return;
    const name = w.order[i], mine = w.rows.filter((r) => lhSame(r.name, name));
    let q = isolate(w.base, view.file, w.rows, [name]).project;
    const off = mine.filter((r) => !r.on || r.freeze);
    if (off.length) q = applyLayerPatch(q, view.file, off, { on: true, freeze: false });
    onChange(q, 'LAYWALK  Layers shown one at a time', w.shown);
    w.i = i; w.shown = true;
    setLh({ step: 'walk' }); cad.say(`LAYWALK  ${name} (${i + 1} of ${w.order.length}) [Next/Previous/Done] <Next>:`);
  }
  /** Done keeps the view; the layers Isolate turned off come back with LAYUNISO. */
  function walkDone() {
    const w = walkRef.current;
    walkRef.current = null;
    if (view) cad.markDirty(view.file);
    cad.say(`LAYWALK  Done: ${w ? `${w.order[w.i]} stays shown` : 'the view stays'} (LAYUNISO puts the other layers back)`);
    cad.setTool('none');
  }
  /** A click with one of these tools. */
  async function mgClick(at: Pt, pixel: number) {
    if (!mg || !view) return;
    if (mg.mode === 'choose') { cad.say(MEASUREGEOM_PROMPT); return; }
    const { round, line } = await roundOrLineAt(at, pixel);
    if (mg.mode === 'radius') {
      if (!round || !measureRadius(round.r)) { cad.say('MEASUREGEOM  No arc or circle there. Select arc or circle:'); return; }
      cad.say(formatRadiusMeasure(round.r));
      cad.setTool('none'); return;
    }
    if (!mg.first) {
      if (round?.ends) {
        const deg = arcSweepDeg(round.c, round.ends[0], round.ends[1]);
        if (deg !== undefined) { cad.say(formatArcAngleMeasure(deg)); cad.setTool('none'); return; }
      }
      if (line) { setMg({ mode: 'angle', first: line }); cad.say('MEASUREGEOM  Select second line:'); return; }
      cad.say('MEASUREGEOM  No arc or line there. Select arc or first line:'); return;
    }
    if (!line) { cad.say('MEASUREGEOM  No line there. Select second line:'); return; }
    cad.say(formatLinesAngleMeasure(measureLinesAngle(mg.first, line)));
    cad.setTool('none');
  }
  function mgInput(raw: string, c: string) {
    if (!mg || !view) return;
    if (isCommandUndo(c)) { runCommandUndo(); return; }
    if (mg.mode === 'choose') {
      const opt = parseMeasureGeomOption(raw);
      if (!opt) { cad.say(`MEASUREGEOM  "${raw}" is not an option. ${MEASUREGEOM_PROMPT}`); return; }
      if (opt === 'distance') { cad.setTool('dist'); return; }
      if (opt === 'area') { cad.setTool('area'); return; }
      if (opt === 'radius') { setMg({ mode: 'radius' }); cad.say('MEASUREGEOM  Select arc or circle:'); return; }
      setMg({ mode: 'angle' }); cad.say('MEASUREGEOM  Select arc or first line:'); return;
    }
    if (!c) { cad.setTool('none'); return; }
    cad.say(mg.mode === 'radius' ? 'MEASUREGEOM  Select arc or circle:' : mg.first ? 'MEASUREGEOM  Select second line:' : 'MEASUREGEOM  Select arc or first line:');
  }
  async function lhClick(at: Pt, pixel: number) {
    if (!lh || !view) return;
    const name = LH_NAME[tool]!;
    if (lh.step === 'point') { lhPoint(at); return; }
    if (lh.step === 'first' || lh.step === 'second') {
      const sk = hitAt(pickable, at, pickR * pixel), seg = sk && segmentAt(sk, at);
      if (!seg) { cad.say(`ANGLE  Nothing there: click a line or polyline. ${lhPrompt(lh)}`); return; }
      if (lh.step === 'first') { const next: LayerHk = { step: 'second', seg }; setLh(next); cad.say(lhPrompt(next)); return; }
      const r = angleBetween(lh.seg![0], lh.seg![1], seg[0], seg[1]);
      cad.say(r ? `ANGLE  ${r.deg.toFixed(2)}° (the other side ${r.other.toFixed(2)}°)` : 'ANGLE  The lines are parallel.');
      cad.setTool('none'); return;
    }
    if (lh.step === 'pick') {
      const sk = hitAt(pickable, at, pickR * pixel);
      if (!sk) { cad.say(`${name}  Nothing there. ${PROMPT[tool]}`); return; }
      const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
      pick([], sks); cad.say(`${name}  ${picks(sks.length)} — Enter when done`); return;
    }
    if (lh.step === 'obj' || lh.step === 'from' || lh.step === 'into') {
      const layer = await layerAt(at, pixel);
      if (!layer) { cad.say(`${name}  Nothing there. ${lhPrompt(lh)}`); return; }
      lhLayer(lh, layer); return;
    }
    cad.say(lhPrompt(lh));
  }
  /** What is typed for these tools: Enter on the pick, a layer name, an option, Yes or No, Next, Previous or Done, or a point. */
  function lhInput(raw: string, c: string) {
    if (!lh || !view) return;
    const name = LH_NAME[tool]!, bad = () => cad.say(`${name}  "${raw}" is not an option. ${lhPrompt(lh)}`);
    switch (lh.step) {
      case 'point': { const p = typedPoint(raw, undefined, cursor.at); if (p) lhPoint(p); else if (!c) cad.setTool('none'); else cad.say(PROMPT.idpoint); return; }
      case 'first': case 'second': if (isCommandUndo(c)) runCommandUndo(); else if (!c) cad.setTool('none'); else cad.say(lhPrompt(lh)); return;
      case 'pick': if (c) { cad.say(PROMPT[tool]); return; } if (!pickedSk.length) cad.setTool('none'); else lhObjects(pickedSk.map((it) => it.id)); return;
      case 'layer': {
        if (c === 'P' || c === 'PICK') { const next: LayerHk = { ...lh, step: 'obj' }; setLh(next); cad.say(lhPrompt(next)); return; }
        const typed = c ? raw : curLayer, row = lRows.find((r) => lhSame(r.name, typed));
        if (!row) { const next: LayerHk = { ...lh, step: 'create', name: typed }; setLh(next); cad.say(lhPrompt(next)); return; }
        if (row.group !== 'drawn') { cad.say(`COPYTOLAYER  ${row.name} is not a drawn layer: drawn objects cannot go there. ${lhPrompt(lh)}`); return; }
        lhCopy(lh.ids ?? [], row.name); return;
      }
      case 'obj': if (!c) { const next: LayerHk = { ...lh, step: 'layer' }; setLh(next); cad.say(lhPrompt(next)); } else cad.say(lhPrompt(lh)); return;
      case 'create': {
        if (c === '' || c === 'R' || c === 'RETYPE') { const next: LayerHk = { ...lh, step: 'layer' }; setLh(next); cad.say(lhPrompt(next)); return; }
        if (c !== 'C' && c !== 'CREATE') { bad(); return; }
        const n = (lh.name ?? '').trim();
        if (!n || BAD_CHARS.test(n)) { cad.say('COPYTOLAYER  A layer name cannot have < > / \\ " : ; ? * | , = or `.'); const next: LayerHk = { ...lh, step: 'layer' }; setLh(next); cad.say(lhPrompt(next)); return; }
        lhCopy(lh.ids ?? [], n, true); return;
      }
      case 'from': case 'into':
        if (c === 'N' || c === 'NAME') { const next: LayerHk = { ...lh, step: lh.step === 'from' ? 'fromName' : 'intoName' }; setLh(next); cad.say(lhPrompt(next)); return; }
        if (!c) cad.setTool('none'); else cad.say(lhPrompt(lh));
        return;
      case 'fromName': case 'intoName': {
        if (!c) { cad.setTool('none'); return; }
        const layer = lhNameOf(raw);
        if (!layer) { cad.say(`LAYMRG  No layer ${raw}. ${lhPrompt(lh)}`); return; }
        lhLayer(lh, layer); return;
      }
      case 'confirm': {
        if (c === 'Y' || c === 'YES') {
          const from = lh.from ?? '', into = lh.into ?? '', r = mergeLayers(project, view.file, from, into);
          change(r.project, `LAYMRG  ${from} merged into ${into} (${lhObjs(r.count)}); ${from} removed · ⌘Z to undo`);
          cad.setTool('none'); return;
        }
        if (c === '' || c === 'N' || c === 'NO') { cad.say('LAYMRG  Cancelled.'); cad.setTool('none'); return; }
        bad(); return;
      }
      case 'walk': {
        const w = walkRef.current;
        if (!w) { cad.setTool('none'); return; }
        if (c === '' || c === 'N' || c === 'NEXT') walkShow(walkStep(w.order, w.i, 1));
        else if (c === 'P' || c === 'PREVIOUS') walkShow(walkStep(w.order, w.i, -1));
        else if (c === 'D' || c === 'DONE') walkDone();
        else bad();
        return;
      }
    }
  }

  // ---- LENSUM, LENTXT, LBL (src/model/cadLengthTools.ts)

  const LENTXT_SIDE = 'LENTXT  [Above/Below] <Above>:';
  const LENSUM_AFTER = 'LENSUM  [Write at a point/Copy/Done] <Done>:';
  const LENSUM_WHERE = 'LENSUM  Click where the table\'s top left corner goes:';
  const lblText = (def: string) => `LBL  Text${def ? ` <${def}>` : ''}:`;
  const COUNT_AFTER = 'COUNT  [Layer/Table/Copy] <Done>:';
  const COUNT_WHERE = 'COUNT  Click where the table\'s top left corner goes:';
  const traytagEvery = () => `TRAYTAG  Every <${trayEvery.current} m>:`;
  /** TRAYTAG: only the trays picked count; then the spacing is asked. */
  function traytagPicked(items: SketchItem[]) {
    const trays = items.filter((x) => x.tray);
    if (!trays.length) { cad.say('TRAYTAG  No tray is picked.'); cad.setTool('none'); return; }
    setLw({ step: 'every', side: 'above' }); cad.say(traytagEvery());
  }
  /** LENSUM: the totals of the objects picked in the command history, then what to do with them. */
  function lensumRun(items: SketchItem[]) {
    const sum = lengthSum(project, items, units.factor);
    if (!sum.groups.length) { cad.say('LENSUM  Nothing with a length is picked.'); cad.setTool('none'); return; }
    sumLines(sum, units.label).forEach((l) => cad.say(l));
    const runs = sum.groups.reduce((n, g) => n + g.count, 0);
    setLw({ step: 'after', side: 'above', heading: `LENGTHS · ${runs} run${runs === 1 ? '' : 's'}`, rows: sumRows(sum) });
    cad.say(LENSUM_AFTER);
  }
  /** A click with LENSUM, LENTXT or LBL: an object to pick (or take off), the point of the table, or a segment. */
  function lwClick(at: Pt, pixel: number) {
    if (!lw) return;
    const name = tool.toUpperCase(), sk = hitAt(pickable, at, pickR * pixel);
    if (tool === 'lbl') {
      if (lw.step !== 'segment') { cad.say('LBL  Finish the text and side on the command line first.'); return; }
      const seg = sk && segmentAt(sk, at);
      if (!sk || !seg) { cad.say(`LBL  Nothing there: click a line or polyline.${lw.last ? ' Enter to end.' : ''}`); return; }
      const def = lw.last ?? lblDefault(project, sk);
      setLw({ ...lw, step: 'text', seg: { id: sk.id, a: seg[0], b: seg[1], def } }); cad.say(lblText(def)); input.current?.focus(); return;
    }
    if (lw.step === 'where') {
      if (!view || !lw.rows) return;
      const items = drawnTable(lw.heading ?? 'LENGTHS', SUM_HEAD, lw.rows, at, textH, ANNO_LAYER);
      change(items.reduce((q, x) => addSketch(q, view.file, x).project, project), `LENSUM  Table written (${lw.rows.length - 1} row${lw.rows.length === 2 ? '' : 's'} with the total) · ⌘Z to undo`);
      setLw({ ...lw, step: 'after' }); cad.say(LENSUM_AFTER); return;
    }
    if (lw.step !== 'pick') { cad.say(lw.step === 'after' ? LENSUM_AFTER : lw.step === 'every' ? traytagEvery() : LENTXT_SIDE); return; }
    if (!sk) { cad.say(`${name}  Nothing there. ${PROMPT[tool]}`); return; }
    const sks = pickedKeys.has(`sk:${sk.id}`) ? pickedSk.filter((x) => x.id !== sk.id) : [...pickedSk, sk];
    pick([], sks); cad.say(`${name}  ${picks(sks.length)} — Enter when done`);
  }
  /** What is typed for LENSUM, LENTXT and LBL: Enter ends the pick, an option, the text of a label, or a point. */
  function lwInput(raw: string, c: string) {
    if (!lw) return;
    const word = (s: LabelSide) => (s === 'above' ? 'Above' : 'Below');
    const pickSide = (): LabelSide | undefined => (c === '' ? lw.side : c === 'A' || c === 'ABOVE' ? 'above' : c === 'B' || c === 'BELOW' ? 'below' : undefined);
    if (tool === 'lensum') {
      if (lw.step === 'pick') {
        if (!pickedSk.length) { cad.setTool('none'); return; }
        lensumRun(pickedSk); return;
      }
      if (lw.step === 'where') {
        const p = typedPoint(raw, undefined, cursor.at);
        if (p) { click(p, 1e-9); return; }
        if (!c) { setLw({ ...lw, step: 'after' }); cad.say(LENSUM_AFTER); return; }
        cad.say(LENSUM_WHERE); return;
      }
      if (c === '' || c === 'D' || c === 'DONE') { cad.setTool('none'); return; }
      if (c === 'W' || c === 'WRITE') { setLw({ ...lw, step: 'where' }); cad.say(LENSUM_WHERE); return; }
      if (c === 'C' || c === 'COPY') {
        const rows = lw.rows ?? [];
        void navigator.clipboard?.writeText(toTsv(SUM_HEAD, rows)).catch(() => undefined);
        cad.say(`LENSUM  Copied ${rows.length} row${rows.length === 1 ? '' : 's'} for Sheets or Excel.`); cad.say(LENSUM_AFTER); return;
      }
      cad.say(`LENSUM  "${raw}" is not an option. ${LENSUM_AFTER}`); return;
    }
    if (tool === 'traytag') {
      if (lw.step === 'pick') { if (!pickedSk.length) { cad.setTool('none'); return; } traytagPicked(pickedSk); return; }
      const every = parseEvery(raw, trayEvery.current);
      if (every === undefined) { cad.say(`TRAYTAG  "${raw}" is not a spacing: type metres above zero. ${traytagEvery()}`); return; }
      const trays = pickedSk.filter((x) => x.tray), tags = trays.flatMap((x) => trayTags(x, every, units.factor, textH));
      trayEvery.current = every;
      const said = `TRAYTAG  ${tags.length} tag${tags.length === 1 ? '' : 's'} on ${trays.length} run${trays.length === 1 ? '' : 's'}`;
      if (view && tags.length) change(tags.reduce((q, x) => addSketch(q, view.file, x).project, project), said); else cad.say(said);
      cad.setTool('none'); return;
    }
    if (tool === 'lentxt') {
      if (lw.step === 'pick') {
        if (!pickedSk.length) { cad.setTool('none'); return; }
        setLw({ ...lw, step: 'side' }); cad.say(LENTXT_SIDE); return;
      }
      const sd = pickSide();
      if (!sd) { cad.say(`LENTXT  "${raw}" is not an option. ${LENTXT_SIDE}`); return; }
      const labels = pickedSk.map((it) => lengthLabel(it, sd, units.factor, textH)).filter((x): x is NonNullable<typeof x> => !!x);
      if (!view || !labels.length) { cad.say('LENTXT  Nothing to label: pick trays, routes, lines or polylines.'); cad.setTool('none'); return; }
      change(labels.reduce((q, x) => addSketch(q, view.file, x).project, project), `LENTXT  ${labels.length} length label${labels.length === 1 ? '' : 's'} written · ⌘Z to undo`);
      cad.setTool('none'); return;
    }
    // LBL
    if (lw.step === 'segment') { if (!c) { cad.setTool('none'); return; } cad.say(lw.last ? 'LBL  Select the next segment or Enter:' : PROMPT.lbl); return; }
    if (!lw.seg) return;
    if (lw.step === 'text') {
      const text = raw || lw.seg.def;
      if (!text) { cad.say(`LBL  Type the text. ${lblText('')}`); return; }
      setLw({ ...lw, step: 'side', last: text, seg: { ...lw.seg, def: text } }); cad.say(`LBL  [Above/Below] <${word(lw.side)}>:`); return;
    }
    const sd = pickSide();
    if (!sd) { cad.say(`LBL  "${raw}" is not an option. [Above/Below] <${word(lw.side)}>:`); return; }
    if (!view) return;
    change(addSketch(project, view.file, alongLabel(lw.seg.a, lw.seg.b, lw.seg.def, sd, textH)).project, `LBL  "${lw.seg.def}" written · ⌘Z to undo`);
    setLw({ step: 'segment', side: sd, last: lw.seg.def }); cad.say('LBL  Select the next segment or Enter:');
  }
  /** KEYNOTE: the hexagon bubble at its point and its line in the legend (the title too when the legend starts), one
   * undo step; then the next number is asked. */
  function addKeynote(n: number, at: Pt, note: string, legendAt?: Pt) {
    if (!view) return;
    const items = keynoteItems(n, at, note, textH, ANNO_LAYER, sketch, legendAt);
    const next = items.reduce((q, x) => addSketch(q, view.file, x).project, project);
    change(next, `KEYNOTE  ${n} "${note}"${items.length > 2 ? ' · legend started' : ''} · ⌘Z to undo`);
    const nn = n + 1;
    setKn({ step: 'number', n: nn }); cad.say(`KEYNOTE  Number <${nn}>:`);
  }

  /** ROOMTAGALL: a room tag (name and area at the centre) for every room of the level with an outline, or only those
   * with no tag yet, as one undo step. */
  function tagAllRooms(all: boolean) {
    if (!floor || !view) { cad.say('ROOMTAGALL  Open a level\'s plan first (Plans).'); cad.setTool('none'); return; }
    const rooms = buildingInfoOf(project).rooms.filter((r) => r.buildingId === floor.ref.building && r.levelId === floor.ref.level && (r.outline?.length ?? 0) >= 3);
    const todo = all ? rooms : untaggedRooms(rooms, sketch, units.factor, inside);
    if (!todo.length) { cad.say(rooms.length ? 'ROOMTAGALL  Every room of the level is tagged.' : 'ROOMTAGALL  No room with an outline on this level: add them first (Room area, Trace or Rooms).'); cad.setTool('none'); return; }
    let next = project;
    for (const r of todo) for (const it of roomTagItems(r.name, r.areaM2, centreOf(r.outline!.map(([x, y]): Pt => [x / units.factor, y / units.factor])), textH)) next = addSketch(next, view.file, it).project;
    change(next, `ROOMTAGALL  ${todo.length} room tag${todo.length === 1 ? '' : 's'} · ⌘Z to undo`);
    cad.setTool('none');
  }

  /** Esc: the step, then the tool, then what is picked (the history or command list, and a menu, close first). */
  function cancel() {
    const rec = recording();
    if (rec && !RECORD_VIEW_TOOLS.includes(tool) && (tool !== 'none' || renaming || renamingLayout || roomAsk || findAsk || propAsk || attDispAsk || pickStyleAsk || beClose || bsaveAsAsk || reClose || cmp || vpClip || mv || edNote || mtAsk)) rec.push(recordCancel());
    setCmd(''); input.current?.blur(); setPromptMenu(null);
    if (vpClip) { setVpClip(null); cad.say('VPCLIP  Cancelled.'); return; }
    if (selMode) { setSelMode(null); cad.say('*Cancel*'); return; }
    if (mv) { setMv(false); cad.say('MVIEW  Cancelled.'); return; }
    if (tool === 'hatchedit' && hePhase) { setHePhase(null); cad.say('*Cancel*'); cad.say(hatchEditSay(null, heIds.length)); return; }
    if (edNote) { const mlNew = !!edNote.ml; setEdNote(null); cad.say('*Cancel*'); if (tool === 'mtext') cad.setTool('none'); if (mlNew) { setPoints([]); cad.say(PROMPT.mleader); } }
    else if (points.length || objectMode || cad.textAt || mtAsk) { setPoints([]); setCmdSteps([]); setObjectMode(false); cad.setTextAt(null); setTextAsk(null); setEdAsk(null); setRotOpt(null); setScaleOpt(null); setMtAsk(null); cad.say('*Cancel*'); }
    else if (edStep || edAsk === 'radius' || edAsk === 'd1' || edAsk === 'd2') { setEdStep(null); setEdAsk(null); cad.say('*Cancel*'); cad.say(tool === 'offset' ? PROMPT.offset : editPrompt(tool, edSet)); }
    else if (renaming || roomAsk || findAsk || propAsk || attDispAsk || pickStyleAsk || beClose || bsaveAsAsk || reClose || cmp) { setRenaming(null); setRoomAsk(null); setFindAsk(null); setPropAsk(null); setAttDispAsk(false); setPickStyleAsk(false); setBeClose(false); setBsaveAsAsk(false); setReClose(false); setCmp(null); cad.say('*Cancel*'); } else if (tool !== 'none') cad.setTool('none'); else { setResult(null); cad.setSelected(null); setPicked([]); }
  }
  /** What Space does in the command line: types a space in text (a name, TEXT contents, a leader's text); at TEXT's
   * height and rotation, where a word is the text, ends only an empty input or a number; else ends a whole word. */
  const spaceMode: SpaceMode = renaming || renamingLayout || roomAsk || findAsk || bsaveAsAsk || (tool === 'attsync' && attSyncName) || propAsk === 'color' || propAsk === 'linetype' || (tool === 'text' && cad.textAt && !textAsk?.step) || (tool === 'leader' && points.length >= 2) || ((tool === 'tprefix' || tool === 'tsuffix') && edPhase === 'points')
    || (tool === 'tcount' && (tc?.step === 'prefix' || tc?.step === 'suffix')) || (tool === 'lbl' && lw?.step === 'text') || (tool === 'keynote' && kn?.step === 'text') ? 'text'
    : (tool === 'text' && cad.textAt) || propAsk === 'lweight' || propAsk === 'ltscale' || (tool === 'donut' && !!donutState && donutState.step !== 'centre') ? 'value' : 'command';
  /** Numbers typed go to the command line (or the box at the cursor) rather than the view's keys (0 fits, − zooms out):
   * while a tool is running or something is typed there. */
  const valuesTyped = tool !== 'none' || cmd !== '';
  // Space tapped on the drawing works as Enter when it is let go, unless it was held to pan (the mouse pressed while
  // it was down) or long enough to repeat.
  const spaceTap = useRef<{ dragged: boolean; repeated: boolean } | null>(null);

  // CAD keys while this page shows: function keys toggle, typing goes to the command line, Enter or Space ends the step
  // (with no tool, repeats the last command), Esc cancels the command (and the tool), F2 the taller history, F1 the
  // command list.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  // The drawing's world-to-screen map as the overlay last had it, for a menu opened from the keyboard.
  const toScreenRef = useRef<((p: Pt) => Pt) | null>(null);
  /** Shift+F10 or the menu key: the right-click menu at the objects picked (the centre of their extents), else at the
   * cursor's last point. */
  function menuFromKeyboard() {
    const ts = toScreenRef.current;
    const pts: Pt[] = [...pickedItems.map((d): Pt => [d.x / units.factor, d.y / units.factor]), ...pickedSk.flatMap((it) => { const sg = segmentsOf(it, 0.001, defs); return sg.length ? sg.flat() : it.pts; })];
    const bx = boxOf(pts), at: Pt | null = bx ? [(bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2] : cursor.at;
    if (!ts || !at) { cad.say('Move the cursor over the drawing first.'); return; }
    const k = Math.abs(ts([1, 0])[0] - ts([0, 0])[0]);
    void contextAt(at, k > 0 ? 1 / k : 1e-3, ts(at), false, true);
  }
  keyRef.current = (e: KeyboardEvent) => {
    const typing = isInput(e.target) || isTextArea(e.target) || isSelect(e.target);
    const mods = e.metaKey || e.ctrlKey || e.altKey;
    const fn: Record<string, keyof CadToggles> = { F3: 'osnap', F7: 'grid', F8: 'ortho', F9: 'snap', F10: 'polar', F11: 'otrack', F12: 'dyn' };
    // A key of the user's own (Options → Shortcuts & aliases), before the standard keys: F8 with Shift is the user's
    // when they gave it a command, and ORTHO's as before when they did not. Its command runs as if typed. A switch or
    // the properties palette works at once, as its standard key does; any other command only outside a dialog and
    // when no field is being typed in (the empty command line counts).
    const chord = chordOf(e), ownCmd = chord && keys[chord] !== undefined ? cadCommand(keys[chord]) : undefined;
    if (ownCmd) {
      e.preventDefault();
      if (e.repeat) return;
      const act = 'action' in ownCmd ? ownCmd.action : undefined;
      if (act === 'grid') cad.cycleGrid();
      else if (act === 'osnap' || act === 'ortho' || act === 'snap' || act === 'polar' || act === 'otrack' || act === 'dyn' || act === 'lwt') cad.toggle(act);
      else if (act === 'properties') setShowProps((v) => !v);
      else if (isEl(e.target) && e.target.closest('[aria-modal="true"], [role="dialog"]')) return;
      else if (act === 'help' || act === 'history') { if (!typing || e.target === input.current) setLog(log === act ? null : act); }
      else if (!typing || (e.target === input.current && !cmd.trim())) run(commandFullName(ownCmd));
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === '1') { e.preventDefault(); setShowProps((v) => !v); return; }
    if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !(isEl(e.target) && e.target.closest('[aria-modal="true"], [role="dialog"]'))) { e.preventDefault(); if (!e.repeat) menuFromKeyboard(); return; }
    if (fn[e.key]) { e.preventDefault(); if (fn[e.key] === 'grid') cad.cycleGrid(); else cad.toggle(fn[e.key]); return; }
    // Keys in a dialog over the page (the layer manager, references…) are the dialog's.
    if (e.defaultPrevented || (isEl(e.target) && e.target.closest('[aria-modal="true"], [role="dialog"]'))) return;
    // Add device with its circuit full: Tab goes on to the next circuit with room.
    if (e.key === 'Tab' && !mods && !e.shiftKey && tool === 'dev' && devNext && (!typing || (e.target === input.current && !input.current.value))) {
      e.preventDefault();
      cad.setFeederId(devNext.id);
      const r = circuitRoom(devNext, devType);
      cad.say(`DEV  Now on ${circuitLabel(project, devNext)} — ${r.n} of ${r.max} on the circuit`);
      return;
    }
    if ((e.key === 'F1' || e.key === 'F2') && !mods && !e.shiftKey && (!typing || e.target === input.current)) { e.preventDefault(); const k = e.key === 'F1' ? 'help' : 'history'; setLog(log === k ? null : k); return; }
    if (e.key === 'Escape' && (!typing || e.target === input.current)) {
      if (log) { setLog(null); return; }
      if (promptMenu) { setPromptMenu(null); return; }
      if (paperCtx) { setPaperCtx(null); return; }
      if (scrRef.current) { const s = scrRef.current; stopScript(scriptEscStop(s.lines[s.i - 1]?.n ?? 0, s.total)); return; }
      cancel();
      return;
    }
    // Ctrl/⌘+C, Ctrl/⌘+Shift+C and Ctrl/⌘+V: the clipboard of drawn objects (a field keeps its own; with nothing
    // picked Ctrl+C leaves the page's text selection to copy).
    const ck = e.key.toLowerCase();
    // Ctrl/⌘+A: SELECTALL (a field keeps its own).
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && !typing && ck === 'a' && view && !(isEl(e.target) && e.target.closest('[contenteditable="true"]'))) { e.preventDefault(); if (!e.repeat) run('SELECTALL'); return; }
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !typing && (ck === 'c' || ck === 'v' || ck === 'x') && !(isEl(e.target) && e.target.closest('[contenteditable="true"]'))) {
      if ((ck === 'c' || ck === 'x') && !pickedSk.length && !pickedItems.length) return;
      e.preventDefault();
      if (e.repeat) return;
      if (ck === 'v') { cad.say('Command: PASTECLIP'); pasteClip(false); }
      else if (ck === 'x') { cad.say('Command: CUTCLIP'); cutClip(); }
      else if (e.shiftKey) { cad.say('Command: COPYBASE'); if (!clipRefusal('COPYBASE')) cad.setTool('copybase'); }
      else { cad.say('Command: COPYCLIP'); copyClip(); }
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && (selectedItem || selSketch || many || pickedDw.length)) { e.preventDefault(); removeSelected(); return; }
    // Enter or Space on the drawing (not on a button, a field or a palette) works as Enter on the empty command line:
    // Enter at once, Space when it is let go (see spaceTap); once per press.
    const onControl = isEl(e.target) && !!e.target.closest('button, a, [role="tab"], [role="menuitem"], [contenteditable="true"], .cad-lpal, .cad-ppal');
    if (e.key === ' ' && spaceMode !== 'text' && !typing && !onControl && !mods) {
      e.preventDefault();
      if (!e.repeat) spaceTap.current = { dragged: false, repeated: false }; else if (spaceTap.current) spaceTap.current.repeated = true;
      return;
    }
    if (e.key === 'Enter' && !typing && !onControl && !mods) { e.preventDefault(); if (!e.repeat) run(''); return; }
    // A number (0 too: it fits the view only with no tool and nothing typed), a point or a minus goes to the first box
    // at the cursor (dynamic input), else to the command line, while a tool is running or something is typed there.
    if (!typing && !mods && /^[0-9.,-]$/.test(e.key) && valuesTyped) { (dynBoxes.length ? dynRefs[0] : input).current?.focus(); return; }
    if (!typing && !mods && /^[a-zA-Z?@]$/.test(e.key)) input.current?.focus();
  };
  const keyUpRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyUpRef.current = (e: KeyboardEvent) => {
    if (e.key !== ' ') return;
    const tap = spaceTap.current;
    spaceTap.current = null;
    if (tap && !tap.dragged && !tap.repeated) run('');
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => keyRef.current(e);
    const up = (e: KeyboardEvent) => keyUpRef.current(e);
    // A press of the mouse while Space is down pans: then Space is not Enter.
    const press = () => { if (spaceTap.current) spaceTap.current.dragged = true; };
    const blur = () => { spaceTap.current = null; };
    ow.addEventListener('keydown', key);
    ow.addEventListener('keyup', up);
    ow.addEventListener('mousedown', press, true);
    ow.addEventListener('pointerdown', press, true);
    ow.addEventListener('blur', blur);
    return () => {
      ow.removeEventListener('keydown', key); ow.removeEventListener('keyup', up);
      ow.removeEventListener('mousedown', press, true); ow.removeEventListener('pointerdown', press, true); ow.removeEventListener('blur', blur);
    };
  }, [ow]);

  // Trim and Extend before the click: the piece the click would cut away, or the length it would add up to the line it
  // meets (with Shift held, the other one). Where the edges cross the line under the cursor, and where its ends would
  // reach, are worked out once for that line; each move then only finds where the cursor is along it.
  const edgeLine = (tool === 'trim' || tool === 'extend') && hover?.sketch ? hover.sketch : undefined;
  const asTrim = (tool === 'trim') !== shiftOn;
  const lineEdges = useMemo(() => (edgeLine ? edgesFor(sketch, edgeLine.id, drawingSegs) : null), [edgeLine, sketch, drawingSegs]);
  const lineCuts = useMemo(() => (edgeLine && lineEdges && asTrim ? crossingsOf(edgeLine, lineEdges) : null), [edgeLine, lineEdges, asTrim]);
  const lineReach = useMemo(() => (edgeLine && lineEdges && !asTrim ? reachesOf(edgeLine, lineEdges) : null), [edgeLine, lineEdges, asTrim]);
  const cutPiece = edgeLine && cursor.at && lineCuts ? trimPiece(edgeLine, cursor.at, lineCuts) : null;
  const addPiece = edgeLine && cursor.at && lineReach ? extendPiece(edgeLine, cursor.at, lineReach) : null;
  // Stretch: what its window caught, as the click takes it: the drawn objects with points in it (and those points), and
  // the devices in it.
  const caught = useMemo(() => {
    if (!stretchBox) return null;
    const [a, b] = stretchBox, f = units.factor, sk = pickable.filter((it) => stretchPoints(it, a, b).length);
    const devs = cad.showDevices && !re ? inWindow(shownPlaced, [a[0] * f, a[1] * f], [b[0] * f, b[1] * f], false, 0) : [];
    return sk.length + devs.length > SHADOW_MAX ? null : { sk, pts: sk.flatMap((it) => stretchPoints(it, a, b)), devs };
  }, [stretchBox, pickable, shownPlaced, cad.showDevices, re, units.factor]);
  // Move, Copy, Rotate, Mirror, Scale and Stretch before the click: what the click would do follows the cursor, each
  // drawn object dashed and each device as its own symbol at 45 %, for up to SHADOW_MAX objects.
  const ghostAt = (d: PlacedItem, at: Pt): CanvasDevice => ({ key: `_${d.key}`, x: at[0], y: at[1], r: d.what === 'board' && !('plan' in d.symbol && d.symbol.plan) ? rUnits * 2 : rUnits, shape: d.symbol.shape, text: d.symbol.text,
    ...('plan' in d.symbol && d.symbol.plan ? { plan: d.symbol.plan, tag: d.symbol.tag, rot: d.rot } : {}), label: '', elv: d.what === 'elv', ghost: true });
  const shadow = ((): { items: SketchItem[]; devs: CanvasDevice[] } | null => {
    const c = cursor.at, b0 = points[0], f = units.factor;
    if (!c || !b0) return null;
    // Copy with objects of the opened drawing picked copies them (their stand-ins) and the drawn ones, not the devices.
    const dwCopy = tool === 'copy' && pickedDw.length > 0;
    const sks = dwCopy ? srcSk : many ? pickedSk : selSketch ? [selSketch] : [], devs = dwCopy ? [] : many ? pickedItems : selectedItem && !selSketch ? [selectedItem] : [];
    const out = (items: SketchItem[], ds: [PlacedItem, Pt][]) => (items.length + ds.length > SHADOW_MAX ? null : { items, devs: ds.map(([d, at]) => ghostAt(d, at)) });
    const by = (dx: number, dy: number) => (d: PlacedItem): [PlacedItem, Pt] => [d, [d.x / f + dx, d.y / f + dy]];
    if (tool === 'move' || tool === 'copy') return out(sks.map((it) => moved(it, c[0] - b0[0], c[1] - b0[1])), devs.map(by(c[0] - b0[0], c[1] - b0[1])));
    if (tool === 'rotate' && (many || selSketch)) {
      const a = rotatePreviewAngle(b0, c, cmd, rotOpt);
      if (a === null) return null;
      const k = Math.cos(a), sn = Math.sin(a);
      return out(sks.map((it) => rotated(it, b0, a)), (many ? pickedItems : []).map((d): [PlacedItem, Pt] => { const x = d.x / f - b0[0], y = d.y / f - b0[1]; return [d, [b0[0] + x * k - y * sn, b0[1] + x * sn + y * k]]; }));
    }
    // Mirror: about the line from its first point to the cursor, then to its second point while Yes / No is asked; the
    // objects of the opened drawing picked mirror as their stand-ins.
    if (tool === 'mirror' && edPhase === 'points') { const b1 = points[1] ?? c; return distance(b0, b1) > 1e-9 ? out([...pickedSk, ...dwLoose].map((it, i) => ({ ...mirrored(it, b0, b1), id: `_m${i}` })), []) : null; }
    // Scale: at the factor being typed (on the command line or at the cursor), else the one in < > (or Reference live).
    if (tool === 'scale' && edAsk === 'factor') { const k = scalePreviewFactor(b0, c, [dynVals[0], cmd], edSet.factor, scaleOpt); return k !== null ? out(pickedSk.map((it) => scaled(it, b0, k)), []) : null; }
    if (tool === 'stretch' && stretchBox && caught) { const [a, b] = stretchBox, dx = c[0] - b0[0], dy = c[1] - b0[1]; return out(caught.sk.map((it) => stretched(it, a, b, dx, dy)!), caught.devs.map(by(dx, dy))); }
    return null;
  })();
  // Stretch, once its window is dragged: the drawn objects it caught look picked, a square on each point that will move.
  const stretchLook = tool === 'stretch' && !points.length ? caught : null;
  // The object being drawn (or moved / copied / rotated), following the cursor.
  const cur = cursor.at;
  const lastPt = points[points.length - 1];
  const preview: SketchItem[] = !cur ? [] : (() => {
    const base = { id: '_', layer: '' };
    if (tool === 'insert' && insBlock) return expandInsert({ id: '_', kind: 'insert', layer: curLayer, pts: [cur], block: insBlock.name, sc: insSet.scale, rot: (insSet.rot * Math.PI) / 180 }, blockDefOf(defs, insBlock.name) ? defs : [...defs, insBlock]).map((it) => ({ ...it, id: '_' }));
    if (tool === 'line' && lastPt) return [{ ...base, kind: 'line', pts: [lastPt, cur] }];
    if ((tool === 'xline' || tool === 'ray') && lastPt) return [{ ...base, kind: 'line', infinite: tool, pts: [lastPt, cur] }];
    if (tool === 'leader' && points.length) return [{ ...base, kind: 'line', pts: [...points, cur] }];
    // MLEADER: the leader, arrowhead and landing from the arrowhead clicked to the cursor, then with the words typed.
    if (tool === 'mleader' && edNote?.ml) return [{ ...base, ...edNote.ml, note: edNote.draft.note, h: edNote.draft.h } as SketchItem];
    if (tool === 'mleader' && points.length) return [{ ...base, ...newMleader(points[0], cur, undefined, currentMleaderStyle(project), tb ? 1 : unitsPerPaperMm(anno, units.factor), tb ? TB_LAYERS.text : ANNO_LAYER, anno.textMm) } as SketchItem];
    if (tool === 'mleaderadd' && ml?.target) { const t = sketch.find((x) => x.id === ml.target); if (t) return [{ ...withLeaderAdded(t, cur), id: '_' }]; }
    if (tool === 'pline' && points.length) return [{ ...base, kind: 'line', pts: [...points, cur] }];
    if (tool === 'cable' && points.length) return [{ ...base, kind: 'line', pts: [...points, cur] }];
    if (tool === 'tray' && points.length) return [{ ...base, kind: 'pline', pts: [...points, cur], tray: { widthMm: cad.tray.widthMm, service: cad.tray.service } }];
    if (tool === 'em' && emSet.mode === 'route' && points.length) return [{ ...base, kind: 'line', pts: [...points, cur] }];
    if (tool === 'rect' && lastPt) return [{ ...base, kind: 'pline', pts: rectangle(lastPt, cur), closed: true }];
    if (tool === 'mtext' && lastPt && !edNote) return [{ ...base, kind: 'pline', pts: rectangle(lastPt, cur), closed: true }];
    if (tool === 'zoomwin' && lastPt) return [{ ...base, kind: 'pline', pts: rectangle(lastPt, cur), closed: true }];
    if ((tool === 'dimrad' || tool === 'dimdia') && radPick) return [{ ...base, ...radialItem(radPick, cur, tool === 'dimrad' ? 'radius' : 'diameter') }];
    if (tool === 'dimarc' && arcPick) return [{ ...base, ...dimItem([arcPick.c, arcPick.ends[0], arcPick.ends[1], cur], 'arclen') }];
    if (tool === 'dimjog' && jogPick) return [{ ...base, ...(jogPick.o ? dimItem([jogPick.c, onRound(jogPick.c, jogPick.r, cur), cur, jogPick.o], 'jogged') : { kind: 'line' as const, pts: [jogPick.c, cur] }) }];
    if (tool === 'dimord' && ordPick?.f) return [{ ...base, ...dimItem([ordPick.f, cur, ordDatumOf(project, view?.file)], 'ordinate'), dir: ordinateDir(ordPick.f, cur, ordPick.force) }];
    if (tool === 'dimang' && angPick) {
      if (angPick.v && angPick.p1 && angPick.p2) return [{ ...base, ...dimItem([angPick.v, angPick.p1, angPick.p2, cur], 'angular') }];
      if (angPick.v) return [{ ...base, kind: 'line', pts: [angPick.v, cur] }];
    }
    if (tool === 'circle' && lastPt) return [{ ...base, kind: 'circle', pts: [lastPt], r: distance(lastPt, cur) }];
    if (tool === 'donut' && donutState?.step === 'centre') return [{ ...base, ...donutItem(cur, donutState.inside, donutState.outside, curLayer, newProps) }];
    if (tool === 'arc' && points.length === 1) return [{ ...base, kind: 'line', pts: [points[0], cur] }];
    if (tool === 'arc' && points.length === 2) { const a = arcThrough(points[0], points[1], cur); return a ? [{ ...base, ...a } as SketchItem] : []; }
    if (tool === 'circle2p' && lastPt) { const q = circle2P(lastPt, cur); return [{ ...base, kind: 'circle', pts: [q.c], r: q.r }]; }
    if (tool === 'circled' && lastPt) return [{ ...base, kind: 'circle', pts: [lastPt], r: distance(lastPt, cur) / 2 }];
    if (tool === 'circle3p' && points.length === 1) return [{ ...base, kind: 'line', pts: [points[0], cur] }];
    if (tool === 'circle3p' && points.length === 2) { const q = circleThrough(points[0], points[1], cur); return q ? [{ ...base, kind: 'circle', pts: [q.c], r: q.r }] : []; }
    if (tool === 'arcsce' && points.length === 1) return [{ ...base, kind: 'line', pts: [points[0], cur] }];
    if (tool === 'arcsce' && points.length === 2) { const a = arcStartCentreEnd(points[0], points[1], cur); return a ? [{ ...base, ...a } as SketchItem] : []; }
    if (tool === 'polygon' && lastPt && distance(lastPt, cur) > 0) return [{ ...base, kind: 'pline', pts: polygonPts(lastPt, cur, polySides, polyIn), closed: true }];
    if (tool === 'ellipse' && points.length === 1) return [{ ...base, kind: 'line', pts: [points[0], cur] }];
    if (tool === 'ellipse' && points.length === 2) {
      const [a, b] = points, e = ellAxis ? ellipseOf([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b, cur) : ellipseOf(a, b, cur);
      return e ? [{ ...base, ...e } as SketchItem] : [{ ...base, kind: 'line', pts: [a, b] }];
    }
    if ((tool === 'revcloud' || tool === 'wipeout') && cloudPoly && points.length) return [{ ...base, kind: 'line', pts: [...points, cur] }];
    if (tool === 'wipeout' && lastPt) { const o = rectangle(lastPt, cur); return areaOf(o).area > 0 ? [{ ...base, kind: 'pline', pts: o, closed: true }] : []; }
    if (tool === 'revcloud' && lastPt) { const o = rectangle(lastPt, cur); return areaOf(o).area > 0 ? [{ ...base, kind: 'pline', pts: o, closed: true, cloud: cloudArc ?? 15 * unitsPerPaperMm(anno, units.factor) }] : []; }
    if (tool === 'dim' && radPick) return [{ ...base, ...radialItem(radPick, cur, radPick.k ?? 'diameter') }];
    if ((tool === 'dim' || tool === 'dimal') && points.length === 1) return [{ ...base, kind: 'line', pts: [points[0], cur] }];
    if ((tool === 'dim' || tool === 'dimal') && points.length === 2) {
      const look = dimLookOf(project, units.factor)?.look, dir = tool === 'dim' ? dimDirFor(points[0], points[1], cur) : undefined;
      return [{ ...base, kind: 'dim', pts: [points[0], points[1], cur], ...(dir !== undefined ? { dir } : {}), ...(look ? { look } : {}) }];
    }
    if (tool === 'dimlin' && points.length === 1) return [{ ...base, kind: 'line', pts: [points[0], cur] }];
    if (tool === 'dimlin' && points.length === 2) { const look = dimLookOf(project, units.factor)?.look; return [{ ...base, kind: 'dim', pts: [points[0], points[1], cur], dir: linearDir(points[0], points[1], cur), ...(look ? { look } : {}) }]; }
    if ((tool === 'dimcont' || tool === 'dimbase') && lastDim) { const n = chainDim(lastDim, cur); return n ? [{ ...n, id: '_' }] : []; }
    if (tool === 'qdim' && dq?.step === 'where') return qdimRow(cur).slice(0, QDIM_MAX).map((x, i) => ({ ...x, id: `_${i}` }) as SketchItem);
    if (tool === 'dimtedit' && dq?.step === 'where') { const it = sketch.find((x) => x.id === dq.base); if (it && movesDimText(it)) return [{ ...dimTextAt(it, cur), id: '_' }]; }
    if (shadow) return shadow.items;
    const refLine = transformRubberLine(cur, tool === 'rotate' ? rotOpt : null, tool === 'scale' ? scaleOpt : null);
    if (refLine) return [{ ...base, kind: 'line', pts: refLine }];
    if ((tool === 'move' || tool === 'copy') && lastPt) return [{ ...base, kind: 'line', pts: [lastPt, cur] }];
    if (tool === 'paste' && pasting && view) return pastedItems(pasting, view.file, unitCode, cur).items.slice(0, SHADOW_MAX).map((x, i) => ({ ...x, id: `_${i}` }) as SketchItem);
    if (addPiece) return [{ ...base, kind: 'line', pts: addPiece }];
    return [];
  })();
  const liveLabel = cur && lastPt && ['line', 'xline', 'ray', 'pline', 'tray', 'cable', 'dim', 'dimlin', 'dimal', 'move', 'copy'].includes(tool) ? `${m(toM(distance(lastPt, cur)))}  ${angleDeg(lastPt, cur).toFixed(1)}°`
    : cur && lastPt && tool === 'circle' ? `R ${m(toM(distance(lastPt, cur)))}` : undefined;
  // Dynamic input (DYN, F12): length and angle while a point is asked for after a first one, a radius for a circle,
  // else the distance, radius or factor of Offset, Fillet and Scale; and the prompt in short form with its options.
  const dynOn = !!cad.toggles.dyn && tool !== 'none' && !!cur && spaceMode !== 'text';
  const dynBoxes: DynBox[] = !dynOn || !cur || !draft.dynBoxes ? []
    : lastPt && POINT_TOOLS.includes(tool) ? [{ label: 'Length', live: fmtFixed(toM(distance(lastPt, cur)), 2), unit: 'm' }, { label: 'Angle', live: angleDeg(lastPt, cur).toFixed(1), unit: '°' }]
    : lastPt && tool === 'circle' ? [{ label: 'Radius', live: fmtFixed(toM(distance(lastPt, cur)), 2), unit: 'm' }]
    : tool === 'offset' && !edStep ? [{ label: 'Distance', live: edSet.through ? 'Through' : f2(edSet.offset), unit: 'm' }]
    : tool === 'fillet' && !edStep && !edAsk ? [{ label: 'Radius', live: f2(edSet.radius), unit: 'm' }]
    : tool === 'scale' && edAsk === 'factor' && !scaleOpt?.ref ? [{ label: 'Factor', live: edSet.factor, unit: '×' }] : [];
  const dynLine = cad.history[cad.history.length - 1] ?? '';
  const dynOptions = dynOn && draft.dynOptions ? promptOptions(dynLine) : [];
  const marks: CadMarks | null = DRAW_TOOLS.includes(tool) && lastPt ? { points: [lastPt], live: true, label: dynBoxes.length ? undefined : liveLabel }
    : result?.kind === 'dist' ? { points: [result.a, result.b], label: m(toM(distance(result.a, result.b))) }
    : result?.kind === 'area' && result.how !== 'object' ? { points: result.points, closed: true, label: m2(toM2(areaOf(result.points).area)) }
    : points.length ? (() => {
      const live = cursor.at ? [...points, cursor.at] : points;
      const corners = tool === 'area' || tool === 'trace';
      const label = tool === 'dist' && live.length === 2 ? m(toM(distance(live[0], live[1]))) : corners && live.length >= 3 ? m2(toM2(areaOf(live).area)) : undefined;
      return { points, live: true, area: corners, label };
    })()
    : tool === 'dist' || tool === 'area' || tool === 'trace' ? { points: [], live: false } : null;
  useEffect(() => { setDynVals([]); setDynMenu(null); }, [tool, points.length, edStep, edAsk, rotOpt, scaleOpt]);
  /** Enter in a box at the cursor: the point at the length and angle typed (the cursor's where not typed), as a typed
   * @length<angle; the circle's radius; or the distance, radius or factor, as typed on the command line. */
  function dynEnter() {
    const [a = '', b = ''] = dynVals.map((v) => v.trim());
    setDynVals([]); dynRefs.forEach((r) => r.current?.blur());
    if (!cur || (!a && !b)) { run(''); return; }
    const label = dynBoxes[0]?.label;
    // A point typed in a box ("x,y", "@dx,dy", "@d<angle") works as on the command line, in drawing units.
    if (/[,<@]/.test(a)) {
      const p = label === 'Length' || label === 'Radius' ? typedPoint(a, lastPt, cur) : undefined;
      if (p) { cad.say(`  ${a}`); void click(p, 1e-9); }
      else cad.say(label === 'Length' || label === 'Radius' ? `  ${a}: type a point as x,y, @dx,dy or @distance<angle (drawing units), or a length in metres.` : `${tool.toUpperCase()}  Type the ${label?.toLowerCase() ?? 'value'} as a number.`);
      return;
    }
    if (label === 'Length' && lastPt) {
      if ((a && !isNumber(a)) || (b && !isNumber(b))) { cad.say('Type a length in metres and an angle in degrees.'); return; }
      const d = a ? Number(a) / units.factor : distance(lastPt, cur), deg = b ? Number(b) : angleDeg(lastPt, cur);
      cad.say(`  ${fmtFixed(d * units.factor, 2)} m < ${fmtFixed(deg, 1)}°`);
      void click([lastPt[0] + d * Math.cos((deg * Math.PI) / 180), lastPt[1] + d * Math.sin((deg * Math.PI) / 180)], 1e-9);
      return;
    }
    if (label === 'Radius' && tool === 'circle') { const r = isNumber(a) ? Number(a) / units.factor : NaN; if (r > 0) finishCircle(r); else cad.say('CIRCLE  Type a radius above 0 (metres).'); return; }
    run(a);
  }
  /** Keys while the options under the prompt box are open: arrows move, Enter takes one, Esc closes. */
  function dynKey(e: { key: string; preventDefault: () => void }): boolean {
    if (dynMenu === null) return false;
    const n = dynOptions.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setDynMenu((dynMenu + (e.key === 'ArrowDown' ? 1 : n - 1)) % n); return true; }
    if (e.key === 'Enter') { e.preventDefault(); const o = dynOptions[dynMenu]; setDynMenu(null); if (o) run(o.key); return true; }
    if (e.key === 'Escape') { e.preventDefault(); setDynMenu(null); return true; }
    return false;
  }
  const highlight = dwHighlight;
  const objectArea = result?.kind === 'area' && result.how === 'object';

  /** The drawing: on the Model tab, or inside the viewport worked in on a layout (fitted to its window). */
  const drawCanvas = (vpProps?: Pick<React.ComponentProps<typeof CadCanvas>, 'fitBox' | 'fixed' | 'onView' | 'layersOn' | 'layerStyle'>) => (
            <CadCanvas view={view!} fadeExcept={reWork} draft={snapDraft} cursorMode={cursorMode} hover={hover} cutAway={cutPiece && edgeLine ? [{ ...cutPiece, id: edgeLine.id }] : undefined} meets={addPiece ? [addPiece[1]] : undefined} shadowDevices={shadow?.devs.length ? shadow.devs : undefined} movingPoints={stretchLook?.pts} panLeft={tool === 'pan'} pointStyle={pointStyleOf(project)} blocks={defsAll} attDisp={attDisp} onDrop={dropBlock} hidden={hidden} layersOn={layersOn} extents={fitExtents} toggles={snapToggles} gridDots={cad.gridDots} fitKey={cad.fitKey} onCursor={(at, snap, pixel) => setCursor({ at, snap, pixel })} onClick={click} marks={objectArea ? { points: result.points, closed: true } : marks} highlight={highlight} devices={devices} wiring={canvasWiring} sketch={sketch} selectedSketch={[...pickedSk.map((it) => it.id), ...(stretchLook?.sk.map((it) => it.id) ?? []), ...(tool === 'containment' && containmentSegment ? [containmentSegment] : [])]} sketchSnap={sketchSnap} preview={[...preview, ...selectionPreview(selMode, cur), ...approvedElvRoutes, ...activeRoutePreview, ...emRoutes, ...sockSkipLines, ...(grip && cursor.at ? srcAll.filter((x) => x.id === grip.id).map((x) => gripMoved(x, grip.i, cursor.at!, defsAll, attDisp)) : []), ...(arlLine.length === 2 ? [{ id: '_arl', layer: '', kind: 'line' as const, pts: arlLine }] : [])]} unitsPerMm={0.001 / units.factor} ltScale={ltScale} linetypes={project.cadLinetypes} labels={routeLabels} covers={elv?.covers} gaps={elv?.gaps}
              numbersTyped={valuesTyped} dtagMarks={dtagInfo} swGone={swGone} layerStyle={styles} refs={cmpRefs} refSnap={snapRef} windowSelect={!selMode && (tool === 'none' || tool === 'stretch' || tool === 'zoomwin' || tool === 'selsim' || tool === 'group' || tool === 'ungroup' || (PICK_FIRST.includes(tool) && edPhase === 'pick') || ((tool === 'mleaderalign' || tool === 'mleadercollect') && ml?.step === 'pick') || ((tool === 'qdim' || tool === 'dimspace' || tool === 'dimbreak') && dq?.step === 'pick') || (tool === 'tcount' && tc?.step === 'pick') || (tool === 'dtag' && dt?.step === 'pick') || ((tool === 'lensum' || tool === 'lentxt' || tool === 'traytag') && lw?.step === 'pick'))} onWindow={pickWindow} onContext={contextAt} onDouble={doubleClick} zoom={zoomReq} onZoomMenu={zoomMenu}
              grips={gripList} hotGrip={gripOf(hotGrip)} pickedObjects={pickedDwIds} onGripStart={(k) => setGrip(gripList[k] ? { id: gripList[k].id, i: gripList[k].i } : null)}
              onGripEnd={(k, at, moved) => {
                setGrip(null);
                const gr = gripList[k], it = gr && srcAll.find((x) => x.id === gr.id);
                if (!gr || !it) return;
                // Clicked, not dragged: the grip is hot (its right-click menu, phase 4).
                if (moved === false) { setHotGrip({ id: gr.id, i: gr.i }); cad.say('GRIP  Hot grip: drag it, or right-click for its menu (Move, Copy, Rotate, Mirror from it; vertices).'); return; }
                setHotGrip(null);
                const next = gripMoved(it, gr.i, at, defsAll, attDisp), said = `GRIP  ${kindOf(it)} ${gr.tag ? `attribute ${gr.tag} moved` : gr.kind === 'mid' ? 'side moved' : 'changed'}${isPath(next) ? ` — now ${m(toM(next.pts.slice(1).reduce((t, q, k) => t + distance(next.pts[k], q), 0)))}` : ''} · ⌘Z to undo`;
                // An object of the opened drawing: taken over with its stand-in moved, in the one change.
                if (standInHandle(it.id)) changeStandIns([next], said); else change(updateSketch(project, fileOf(), next), said);
              }}
              overlay={(toScreen, moving) => {
                toScreenRef.current = toScreen;
                if (edNote) {
                  // The note's editor over its box: its top left corner, width, letter and line heights on the screen, at its angle.
                  const d = edNote.draft, b = noteBox(d), o = toScreen(b.tl), e = toScreen([b.tl[0] + b.w * b.u[0], b.tl[1] + b.w * b.u[1]]), up = toScreen([b.tl[0] - b.h * b.v[0], b.tl[1] - b.h * b.v[1]]);
                  const px = Math.hypot(up[0] - o[0], up[1] - o[1]), perMm = tb ? 1 : unitsPerPaperMm(anno, units.factor);
                  return <CadNoteEdit key={edNote.id ?? 'new'} left={o[0]} top={o[1]} w={Math.hypot(e[0] - o[0], e[1] - o[1])} h={px} lineH={(px * b.lineH) / b.h} rot={d.rot ?? 0} note={d.note ?? []}
                    heightMm={Math.round((b.h / perMm) * 100) / 100} attach={attachOf(d)} unitsPerPx={b.h / Math.max(px, 1e-9)}
                    onHeightMm={(v) => setEdNote({ ...edNote, draft: { ...d, h: v * perMm } })} onAttach={(j) => { if (!edNote.ml && sketch.find((x) => x.id === edNote.id)?.kind !== 'mleader') setEdNote({ ...edNote, draft: noteAttached(d, j) }); }} onWidth={(wu) => setEdNote({ ...edNote, draft: noteWithWidth(d, wu) })}
                    onCommit={(paras) => endNoteEdit(true, paras)} onCancel={() => endNoteEdit(false)} />;
                }
                const edIt = edText ? sketch.find((x) => x.id === edText.id) : undefined;
                if (edText && edIt) {
                  // The box over the text: at the left end of its baseline, as high and wide as the text on the screen, at
                  // its angle (a dimension's text sits centred on its baseline point).
                  const b = edIt.kind === 'text' ? { ...textBox(edIt), rot: edIt.rot ?? 0 } : (() => {
                    const d = dimOf(edIt, units.factor), w = textWidth(d.label, d.h);
                    return { origin: [d.text[0] - (w / 2) * Math.cos(d.angle), d.text[1] - (w / 2) * Math.sin(d.angle)] as Pt, w, h: d.h, rot: d.angle };
                  })();
                  const o = toScreen(b.origin), e = toScreen([b.origin[0] + b.w * Math.cos(b.rot), b.origin[1] + b.w * Math.sin(b.rot)]), u = toScreen([b.origin[0] - b.h * Math.sin(b.rot), b.origin[1] + b.h * Math.cos(b.rot)]);
                  return <CadTextEdit left={o[0]} top={o[1]} w={Math.hypot(e[0] - o[0], e[1] - o[1])} h={Math.hypot(u[0] - o[0], u[1] - o[1])} rot={b.rot} value={edText.value}
                    onChange={(v) => setEdText({ ...edText, value: v })} onCommit={() => endTextEdit(true)} onCancel={() => endTextEdit(false)} />;
                }
                const dyn = dynOn && cur && !moving && !promptMenu ? (() => {
                  const [x, y] = toScreen(cur);
                  return <CadDynInput left={x + 16} top={y + 16} boxes={dynBoxes} vals={dynVals} refs={dynRefs} prompt={draft.dynPrompt ? shortPrompt(dynLine) : ''} options={dynOptions} menu={dynMenu !== null} hi={dynMenu ?? 0}
                    onVals={setDynVals} onPick={(k) => { setDynMenu(null); run(k); }} onBlur={() => setDynMenu(null)}
                    onKey={(e, i) => {
                      if (dynKey(e)) return;
                      // Enter, or Space after a whole value (not inside a point being typed), once per press.
                      if (e.key === 'Enter' || (e.key === ' ' && spaceEnters(dynVals[i] ?? ''))) { e.preventDefault(); if (!e.repeat) dynEnter(); }
                      else if (e.key === 'Tab' && dynBoxes.length > 1) { e.preventDefault(); dynRefs[(i + 1) % dynBoxes.length].current?.focus(); }
                      else if (e.key === 'ArrowDown' && dynOptions.length) { e.preventDefault(); setDynMenu(0); }
                      else if (e.key === 'Escape') { e.preventDefault(); const typedAny = dynVals.some((v) => v); setDynVals([]); e.currentTarget.blur(); if (!typedAny) cancel(); }
                      else if (/^[a-zA-Z@]$/.test(e.key) && !e.metaKey && !e.ctrlKey) input.current?.focus();
                    }} />;
                })() : null;
                if (promptMenu && !moving) return <CadMenu left={promptMenu.at[0] + 4} top={promptMenu.at[1] + 4} head={promptMenu.head} items={promptMenu.items} label={promptMenu.label ?? 'Command menu'} onPick={ctxPick} onClose={() => setPromptMenu(null)} />;
                if (tool !== 'none' || moving || grip !== null || (!pickedItems.length && !srcSk.length)) return dyn;
                if (!srcSk.length && (!floor || !cad.showDevices)) return null;
                const skPts = srcSk.flatMap((it) => { const sg = segmentsOf(it, 0.001, defsAll); return sg.length ? sg.flat() : it.pts; });
                const [bx0, by0, , by1] = boxOf([...pickedItems.map((d): Pt => [d.x / units.factor, d.y / units.factor]), ...skPts])!, pad = rUnits * 2;
                const [l, t] = toScreen([bx0 - pad, by1 + pad]), [, b] = toScreen([0, by0 - pad]);
                const at = t < 60 ? { left: Math.max(4, l), top: b + 8, place: 'below' as const } : { left: Math.max(4, l), top: t - 8, place: 'above' as const };
                if (srcSk.length) {
                  const one = srcSk.length === 1 && !pickedItems.length && isPath(srcSk[0]) ? srcSk[0] : undefined;
                  return <SketchToolbar key={[...pickedKeys].join()} items={srcSk} devices={pickedItems.length} lengthM={one ? toM(pathLength(one.pts)) : undefined} {...at} onEdit={editSketch} />;
                }
                return <DeviceToolbar key={[...pickedKeys].join()} project={project} items={pickedItems} edits={editsFor(project, pickedItems)} circuits={circuits} {...at} onEdit={editDevices} />;
              }} {...vpProps} />
  );

  // The properties dock (Ctrl/Cmd+1 folds it): in place of the Panels list, on the left (or the right, ⇄), as wide as
  // dragged. Only what is picked: its properties and details. The drawing column (`info`) stands on the other side.
  // What is picked, named in the dock's header.
  const pickedName = many ? `${pickedSk.length + pickedItems.length} picked`
    : selSketch ? kindOf(selSketch)
    : result?.kind === 'device' ? result.it.label
    : result?.kind === 'object' ? `${result.o.kind}${result.o.block ? ` · ${result.o.block}` : ''}` : '';
  const propsDocked = !propsWin;
  const layersDocked = showLM && !!view && !layersWin;
  const dockCol = showProps ? `${dockState.w}px` : '26px';
  const workColumns = [
    dockSide === 'left' ? (propsDocked ? dockCol : '') : '260px',
    layersDocked ? `${layerW}px` : '',
    cad.showBlocks && view ? '300px' : '',
    'minmax(0,1fr)',
    dockSide === 'right' ? (propsDocked ? dockCol : '') : '260px'
  ].filter(Boolean).join(' ');
  const dockBody = (
      <div className="cad-dock-b">
            {sheetL && selT && <TablePanel sheet={sheetL} table={selT} labels={legendLabels} onChange={(patch, what) => setTables((l) => patchTable(l, selT.id, patch), `${tableName(tables, selT.id)}: ${what}`)}
            onDelete={() => { setTables((l) => l.filter((x) => x.id !== selT.id), `${tableName(tables, selT.id)} deleted`); cad.setVpSel(null); }} />}
            {dwgL && dvSel >= 0 && <DrawingViewportPanel name={dwgL.name} index={dvSel} scale={dvScale(dwgL.viewports[dvSel])} scales={scalesOf(project)} locked={!!dwgL.viewports[dvSel].locked} frame={!!dwgL.viewports[dvSel].frame} clip={dwgL.viewports[dvSel].clip?.length}
              onClip={() => clipStart(dvId(dvSel))} onUnclip={() => clipOff(dvId(dvSel))} onScale={(n) => dvScaleTo(dvSel, n)} onLocked={(b) => { if (!!dwgL.viewports[dvSel].locked !== b) dvLock(dvSel); }} onFrame={(b) => { if (!!dwgL.viewports[dvSel].frame !== b) dvFrame(dvSel); }} onDelete={() => dvErase(dvSel)} />}
            {sheetL && selV && <ViewportPanel project={project} sheet={sheetL} vp={selV} refs={xr.refs.map((r) => r.name)} onChange={(patch, what) => patchVp(selV, patch, what)}
            onDelete={() => { setVps((l) => l.filter((x) => x.id !== selV.id), `${vpName(vps, selV.id)} deleted${vps.length === 1 ? ' (the layout shows the level as worked out again)' : ''}`); cad.setVpSel(null); cad.setMsVp(null); }}
            onLayers={() => setShowLM(true)} onClip={() => clipStart(selV.id)} onUnclip={() => clipOff(selV.id)} />}
          {(() => {
            const archInfo = view && srcSk.length === 0 && result?.kind === 'object'
              ? { obj: result.o, layerName: view.info.layers[result.o.layer]?.name ?? '—', layerColor: hex(view.info.layers[result.o.layer]?.rgb ?? 0) }
              : undefined;
            const drawnMany = many && pickedSk.length > 0;
            const showLegacyBox = !drawnMany && ((many && pickedItems.length > 0) || (!!result && (result.kind === 'device' || result.kind === 'dist' || result.kind === 'area')));
            const ds = dimStylesOf(project);
            const unitMeta = CAD_UNITS.find((u) => u.id === units.unit);
            return (
              <>
                {view && (srcSk.length > 0 || !!archInfo || !pickedName) && (
                  <PropertiesPalette
                    blocks={defsAll}
                    key={srcSk.map((it) => it.id).join() || (archInfo ? `arch:${archInfo.obj.handle}` : 'none')}
                    items={srcSk}
                    devices={pickedItems.length}
                    layers={drawnLayers(sketch, [...(layerFile.layers ?? []), curLayer])}
                    styles={styles}
                    current={curLayer}
                    textMm={anno.textMm}
                    k={units.factor}
                    onItems={(next, what) => {
                      // Objects of the opened drawing changed are taken over with their changes, in the one change.
                      const mine = next.filter((it) => !standInHandle(it.id)), theirs = next.filter((it) => standInHandle(it.id));
                      if (theirs.length && !changeStandIns(theirs, `${what} · ⌘Z to undo`, mine)) return;
                      if (!theirs.length) change(mine.reduce((q, it) => updateSketch(q, fileOf(), it), project), `${what} · ⌘Z to undo`);
                    }}
                    onCurrent={setCurrentLayer}
                    newProps={newProps}
                    linetypes={project.cadLinetypes}
                    onNewProps={setProps}
                    onTextMm={(mm) => change({ ...project, cadAnno: { ...anno, textMm: mm } }, `Annotation: ${mm} mm text at 1:${anno.scale} · ⌘Z to undo`)}
                    onEdit={drawnMany ? editSketch : undefined}
                    onQuickSelect={() => setDlg('qselect')}
                    onSelectObjects={() => { cad.setTool('none'); cad.say('SELECT  Click or drag a window to select objects.'); }}
                    annoScale={anno.scale}
                    onAnnoScale={(scale) => change({ ...project, cadAnno: { ...anno, scale } }, `Annotation scale 1:${scale} · ⌘Z to undo`)}
                    drawingUnits={unitMeta ? `${unitMeta.label} (${units.label})` : units.label}
                    drawingFormat={view.info.format}
                    linkedLevel={floor ? floorLabel(project.building, floor) : undefined}
                    fileName={view.file}
                    textStyles={textStylesOf(project).styles.map((s) => s.name)}
                    dimStyles={ds.styles}
                    dimStyleCurrent={ds.current}
                    onDimStyleCurrent={(name) => {
                      const keep = dimStylesToStore(project, { ...ds, current: name });
                      const { cadDimStyles: _d, ...rest } = project;
                      change(keep ? { ...rest, cadDimStyles: keep } : rest, `Dimension style: ${name} · ⌘Z to undo`);
                    }}
                    mleaderStyles={mleaderStylesOf(project).styles}
                    patterns={project.cadPatterns}
                    trayRoutes={trayPlanOf(project).routes.map((r) => ({ id: r.id, name: r.name, from: r.from, to: r.to }))}
                    fittings={fittings}
                    cables={cablesOf(project).map((f) => ({
                      id: f.id,
                      label: cableLabel(project, f),
                      lengthM: f.lengthM,
                      verticalM: f.cadVerticalM ?? project.cadLength?.verticalM ?? 6,
                      trayRoute: f.trayRoute,
                      size: f.busduct ? 'Busduct' : `${f.parallel && f.parallel > 1 ? `${f.parallel}×` : ''}${f.cores}C × ${f.cableCsaMm2} mm²`
                    }))}
                    onFeederVertical={(feederId, verticalM) => change({
                      ...project,
                      feeders: project.feeders.map((f) => (f.id === feederId ? { ...f, cadVerticalM: verticalM } : f))
                    }, `Cable vertical allowance ${verticalM.toFixed(1)} m · ⌘Z to undo`)}
                    feeders={project.feeders}
                    onRefreshTable={() => {
                      const r = refreshDataTables(project, view.file, floor?.ref);
                      if (r.tables) change(r.project, `TABLEUPDATE  ${r.tables} table${r.tables === 1 ? '' : 's'} updated · ⌘Z to undo`);
                    }}
                    archObject={archInfo}
                    onAction={(act) => {
                      if (act === 'move') cad.setTool('move');
                      else if (act === 'copy') cad.setTool('copy');
                      else if (act === 'rotate') cad.setTool('rotate');
                      else removeSelected();
                    }}
                    titleBlock={tb ? { name: project.titleTemplates?.find((x) => x.id === tbIdOf(view.file))?.name ?? '', fields: TB_FIELDS, onField: (f) => { cad.setTextPreset({ text: f, h: 2.5, layer: TB_LAYERS.field }); cad.setTool('text'); cad.say(`TEXT  Click where ${f} goes:`); }, onSave: () => { const r = saveTitleBlockFromCad(project, view.file); if (r.project !== project) change(r.project, r.message); else cad.say(r.message); } } : undefined}
                    bare
                  />
                )}
                {showLegacyBox && <>
                  <h4>{pickedName ? 'Selected' : 'Result'}{pickedName && <span className="m">{pickedName}</span>}</h4>
                  <div className="cad-res">
                    {many && pickedItems.length > 0 ? <SelectionPanel key={[...pickedKeys].join()} project={project} items={pickedItems} circuits={circuits} level={floor ? floorLabel(project.building, floor) : undefined} onEdit={editDevices} /> : result ? <ResultView r={result} view={view!} toM={toM} toM2={toM2} project={project} onChange={onChange} onMove={() => cad.setTool('move')} onRemove={removeSelected} onCopy={() => cad.setTool('copy')} onRotate={() => cad.setTool('rotate')} onAdded={() => setResult(null)} fittings={fittings} /> : null}
                  </div>
                </>}
              </>
            );
          })()}
      </div>
  );
  const dock = !showProps ? (
    <aside className="cad-dock folded" aria-label="Properties (folded)">
      <button type="button" aria-label="Show the properties palette" title="Properties (Ctrl/Cmd+1)" onClick={() => setShowProps(true)}>{dockSide === 'left' ? '»' : '«'}<b>Properties</b></button>
    </aside>
  ) : (
    <aside className={`cad-side cad-dock ${dockSide}`} aria-label="Properties">
      <div className="cad-dock-h">
        <b>Properties</b><span className="m">{pickedName || (view ? 'No selection' : '')}</span><span className="sp" />
        <button type="button" title="Layer palette (LM)" disabled={!view} onClick={() => setShowLM((v) => !v)}>Layers</button>
        <button type="button" aria-label="Open properties in a window" title="Open in a window" onClick={detachProps}><ExternalLink size={12} /></button>
        <button type="button" aria-label={`Dock on the ${dockSide === 'left' ? 'right' : 'left'}`} title={`Dock on the ${dockSide === 'left' ? 'right' : 'left'}`} onClick={() => setDock({ side: dockSide === 'left' ? 'right' : 'left' })}>⇄</button>
        <button type="button" aria-label="Fold the properties palette" title="Fold (Ctrl/Cmd+1)" onClick={() => setShowProps(false)}>{dockSide === 'left' ? '«' : '»'}</button>
      </div>
      {dockBody}
      <span className={`cad-dock-grip ${dockSide}`} role="separator" aria-orientation="vertical" aria-label="Palette width" onPointerDown={startDockDrag} />
    </aside>
  );
  // The drawing column, on the other side of the drawing from the properties dock: the drawing itself, the tool's own
  // settings, plans, layer roles and layers — kept apart from the properties of what is picked.
  const info = (
    <aside className={`cad-side cad-info ${dockSide === 'left' ? 'right' : 'left'}`} aria-label="Drawing">
      <div className="cad-dock-b">
          <h4>Drawing</h4>
          <div className="cad-res">
            {view ? (
              <>{view.file}<br /><span className="m">{view.info.format} · {units.label}{units.assumed ? ' (not set in the drawing: taken as mm)' : ''} · {fmtUpTo(view.info.segments, 0)} lines · {view.info.texts.length} texts</span><br /><span className="m">{editPrompt(tool, edSet)}</span></>
            ) : <span className="m">No drawing open.</span>}
            {view && SAMPLE_PLANS.some((x) => x.file === view.file) && (
              <div className="cad-sample">
                Sample plan for testing{' '}
                <select aria-label="Sample floor" value={view.file} onChange={(e) => { const file = e.target.value; showOrLoad(file, () => sampleDrawing(file)); }}>
                  {samplePlansFor(project, view.file).map((x) => <option key={x.file} value={x.file}>{x.label}</option>)}
                </select>
              </div>
            )}
          </div>
          {tool === 'tray' && view && (
            <>
              <h4>Cable tray</h4>
              <div className="cad-devform">
                <TrayFields project={project} widthMm={cad.tray.widthMm} service={cad.tray.service} route={cad.tray.route} onChange={(t) => cad.setTray({ ...cad.tray, ...t })} />
                <span className="m">Click the run's points, Enter to finish. The route can be left for later. End a run on another tray for a tee; a run of another width in line makes a reducer.</span>
              </div>
              <Fittings fittings={fittings} title="Fittings on this plan" />
            </>
          )}
          {tool === 'containment' && view && (
            <ContainmentSegmentPanel result={containmentCheck} selectedId={containmentSegment} onSelect={(id) => { setContainmentSegment(id); cad.say(`CONTAINMENTCHECK  ${containmentCheck.segments.find((segment) => segment.id === id)?.name ?? id} selected.`); }}
              onApply={applyContainmentSize} onOpenAssignments={() => { onShow?.({ to: 'cable-tray' }); cad.say('CONTAINMENTCHECK  Cable-tray assignments opened.'); }} />
          )}
          {tool === 'check' && view && !floor && (
            <>
              <h4>Check level</h4>
              <div className="cad-devform"><span className="m">Add the building and its levels in Building information first.</span></div>
            </>
          )}
          {tool === 'check' && view && floor && levelCheck && (
            <LevelCheckPanel levelName={floorLabel(project.building, floor)} check={levelCheck} selected={checkSel}
              onShow={(f: LevelFinding) => {
                setCheckSel(f.text);
                setShowTarget({ level: floor.ref, file: view.file, kind: 'devices', keys: f.keys ?? [], itemIds: [], box: f.box, label: f.text });
                cad.say(`CHK  ${f.text}`);
              }}
              onFix={(f: LevelFinding) => {
                if (f.fix?.tool === 'lux') {
                  const room = buildingInfoOf(project).rooms.find((r) => r.id === (f.fix as { roomId: string }).roomId);
                  if (!room) return;
                  luxNext.current = room.id; cad.setTool('lux'); setTimeout(() => cad.say(`LUX  ${room.name}: set the luminaire and circuit, then Place.`));
                } else if (f.fix?.tool === 'coverage') {
                  cad.setCoverageSystem(f.fix.system as Parameters<typeof cad.setCoverageSystem>[0]); cad.setCoverage(true);
                }
              }}
              onAgain={() => setCheckRun((n) => n + 1)} />
          )}
          {(tool === 'cable' || tool === 'link') && view && (
            <>
              <h4>Cable route</h4>
              <div className="cad-devform">
                {tool === 'cable' && <label>Service<select aria-label="Route service" value={routeService} onChange={(e) => { const service = e.target.value as RouteService; setRouteService(service); setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0); cad.say(service === 'elv' ? `ROUTE  Optimal ${SYSTEM_LABEL[elvRouteSystem]} route: click source and destination.` : lvRouteMode === 'optimal' ? 'ROUTE  Optimal LV route: choose the cable, then click source and destination.' : PROMPT.cable); }}>
                  <option value="lv">LV feeder</option><option value="elv">ELV system</option>
                </select></label>}
                {(tool === 'link' || routeService === 'lv') && <label>Cable<select aria-label="Cable" value={cad.cableFeeder} onChange={(e) => { cad.setCableFeeder(e.target.value); setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0); }}>
                  <option value="">Choose a cable…</option>
                  {cables.map((f) => <option key={f.id} value={f.id}>{cableLabel(project, f)}</option>)}
                </select></label>}
                {tool === 'cable' && routeService === 'lv' ? <LvRoutePlannerPanel mode={lvRouteMode} onMode={(mode) => { setLvRouteMode(mode); setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0); cad.say(mode === 'optimal' ? 'ROUTE  Optimal LV route: choose the cable, then click source and destination.' : PROMPT.cable); }}
                  options={lvRouteOptions} onOptions={(n) => { setLvRouteOptions(n); setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0); }}
                  precision={lvRoutePrecision} onPrecision={(p) => { setLvRoutePrecision(p); setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0); }}
                  plan={lvRoutePlan} selected={lvRouteSelected} onSelected={setLvRouteSelected} pickingStart={points.length > 0} impact={lvRouteImpact}
                  canApprove={!!lvRoute && !project.feeders.find((f) => f.id === cad.cableFeeder)?.elvLoad} onApprove={approveLvRoute} onReset={resetLvRoute} />
                  : tool === 'cable' ? <ElvRoutePlannerPanel system={elvRouteSystem} onSystem={(system) => { setElvRouteSystem(system); setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0); cad.say(`ROUTE  Optimal ${SYSTEM_LABEL[system]} route: click source and destination.`); }}
                    options={lvRouteOptions} onOptions={(n) => { setLvRouteOptions(n); setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0); }} precision={lvRoutePrecision} onPrecision={(p) => { setLvRoutePrecision(p); setPoints([]); setLvRoutePlan(null); setLvRouteSelected(0); }}
                    plan={lvRoutePlan} selected={lvRouteSelected} onSelected={setLvRouteSelected} pickingStart={points.length > 0} lvObstacles={lvPowerRouteSegments.length} preferredRuns={elvPreferredSegments.length} maxOptions={LV_ROUTE_LIMITS.maxOptions} maxCells={LV_ROUTE_LIMITS.maxCells}
                    canApprove={!!lvRoute && checkElvRoute(elvRouteSystem, lvRoute.lengthM).status !== 'fail'} onApprove={approveElvRoute} onReset={resetLvRoute} />
                    : <span className="m">Click a line or polyline of the drawing (e.g. on a cable layer).</span>}
                <span className="m">{tool === 'cable' && routeService === 'elv' ? 'Approved ELV routes are stored in metres on the level and appear in the ELV cable route schedule.' : 'Update schedules gives the cable its length and the tray routes it runs along. An approved optimal route updates them in the same undo step.'}</span>
              </div>
            </>
          )}
          {tool === 'wire' && view && (
            <>
              <h4>Wiring</h4>
              <div className="cad-devform">
                {wiring.map((w) => <span key={w.feederId} className="m">{w.tag}{w.warning ? ` — ${w.warning}` : ''}</span>)}
                <span className="m">{wiring.length ? `${wiring.length} circuit${wiring.length === 1 ? '' : 's'} wired on this level. Update schedules sends the lengths to the cable schedule.` : 'No circuit wired on this level yet: click a device, or use Wire circuits.'}</span>
              </div>
            </>
          )}
          {tool === 'lux' && view && (
            <RoomLightingPanel project={project} room={luxOf} lit={lit} settings={luxSet} onSettings={setLuxSet} circuits={circuits} feederId={cad.feederId} onFeeder={cad.setFeederId} onPlace={placeLux} scope={roomScope} onScope={setRoomScope} counts={luxOf ? scopeCounts(project, luxOf) : undefined} plan={luxPlan} levelName={floor ? floorLabel(project.building, floor) : undefined} typeLabel={luxOf ? roomTypesOf(buildingInfoOf(project)).find((t) => t.id === luxOf.type)?.label : undefined} onCancel={() => { setLuxRoom(null); cad.say(`Command: ${PROMPT.lux}`); }} />
          )}
          {tool === 'sockroom' && view && (
            <SocketRoomPanel project={project} room={sockOf} layout={sockLayout} share={sockShare} settings={sockSet} onSettings={setSockSet} circuits={circuits} feederId={cad.feederId} onFeeder={cad.setFeederId} onPlace={placeSock} onCancel={() => { setSockRoom(null); setSockSkip([]); setSockOff([]); cad.say(`Command: ${PROMPT.sockroom}`); }} />
          )}
          {tool === 'roomtemplate' && view && (
            <RoomDeviceTemplatePanel project={project} room={roomTemplateOf} kind={roomTemplateKind} onKind={setRoomTemplateKind} scope={roomTemplateScope} onScope={setRoomTemplateScope}
              lv={lvRoomTemplate} elv={elvRoomTemplate} circuits={circuits} lightingFeederId={roomTemplateLighting} onLightingFeeder={setRoomTemplateLighting}
              powerFeederId={roomTemplatePower} onPowerFeeder={setRoomTemplatePower} replace={roomTemplateReplace} onReplace={setRoomTemplateReplace}
              onApprove={approveRoomTemplate} roomScope={roomScope} onRoomScope={setRoomScope} counts={roomTemplateOf ? scopeCounts(project, roomTemplateOf) : undefined} plan={rdtPlan} levelName={floor ? floorLabel(project.building, floor) : undefined} typeLabel={roomTemplateOf ? roomTypesOf(buildingInfoOf(project)).find((t) => t.id === roomTemplateOf.type)?.label : undefined}
              onCancel={() => { setRoomTemplateRoom(null); cad.say(`Command: ${PROMPT.roomtemplate}`); }} />
          )}
          {tool === 'arl' && view && (
            <ArrayPanel project={project} settings={arlSet} onSettings={setArlSet} palette={palette} circuits={circuits} feederId={cad.feederId} onFeeder={cad.setFeederId}
              lengthM={points.length >= 2 ? distance(points[0], points[1]) * units.factor : undefined} at={points.length >= 2 ? arlAt : []} onPlace={placeArl} onCancel={() => { setPoints([]); cad.say(`Command: ${PROMPT.arl}`); }} />
          )}
          {EDIT_TOOLS.includes(tool) && !DIALOG_TOOLS.includes(tool as EditTool) && view && (
            <EditToolPanel tool={tool as EditTool} settings={edSet} onSettings={setEdSet} picked={pickedSk.length}
              step={edStep ? `${kindOf(sketch.find((x) => x.id === edStep.id) ?? sketch[0])} picked — ${tool === 'offset' ? 'click the side' : tool === 'break' ? 'click the second point, or Enter' : 'click the second line'}` : stretchBox ? 'Window set — click the base point, then the second point' : PICK_FIRST.includes(tool) && edPhase === 'points' ? (TEXT_TOOLS.includes(tool) ? 'Picked — type the value on the command line' : 'Objects picked — now the points') : undefined}
              onApply={tool === 'join' ? applyJoin : tool === 'array' && !edSet.polar ? () => applyArray() : undefined} />
          )}
          {(tool === 'text' || tool === 'mtext' || tool === 'dim' || tool === 'dimlin' || tool === 'dimal' || tool === 'dimcont' || tool === 'dimbase' || tool === 'qdim' || tool === 'dimspace' || tool === 'dimbreak' || tool === 'dimtedit' || tool === 'dimarc' || tool === 'dimjog' || tool === 'dimord' || tool === 'leader' || tool === 'mleader' || tool === 'mleaderadd' || tool === 'mleaderremove' || tool === 'mleaderalign' || tool === 'mleadercollect' || tool === 'rtag' || tool === 'rtall' || tool === 'north') && view && (
            <AnnoPanel anno={anno} onAnno={(a) => onChange({ ...project, cadAnno: a }, `Annotation: ${a.textMm} mm text at 1:${a.scale}`)}
              {...({ text: { title: 'Text', cmd: 'T', help: 'Click where it goes, type it on the command line, Enter.' }, mtext: { title: 'Notes', cmd: 'MT', help: 'Two corners for the box, then type; lines wrap to its width.' }, dim: { title: 'Dimension', cmd: 'DIM', help: 'Click a line, arc or circle, or two points; then where the dimension goes. An arc gives its radius, a circle its diameter; two points or a line give a horizontal or vertical one by where you drag, aligned beside a sloping one.' }, dimal: { title: 'Aligned dimension', cmd: 'DAL', help: 'Two points, then where the dimension line goes: along the two points.' }, dimlin: { title: 'Linear dimension', cmd: 'DLI', help: 'Two points, then where the dimension line goes: above or below them it is horizontal, beside them vertical.' }, dimcont: { title: 'Continue dimension', cmd: 'DCO', help: 'Click each next point: a dimension from the last one\'s second point, in line with it. Esc stops.' }, dimbase: { title: 'Baseline dimension', cmd: 'DBA', help: 'Click each next point: a dimension from the last one\'s first point, one step further out. Esc stops.' }, qdim: { title: 'Quick dimension', cmd: 'QDIM', help: 'Pick lines, polylines, arcs and circles (a window too), Enter, then click where the row goes: above or below them it is horizontal, beside them vertical. C or B first: Continuous or Baseline.' }, dimspace: { title: 'Adjust space', cmd: 'DIMSPACE', help: 'Click the base dimension, then the ones to space (a window too), Enter, then the gap in metres: Enter for Auto (twice the text), 0 lines them up with the base.' }, dimbreak: { title: 'Dimension break', cmd: 'DIMBREAK', help: 'Pick the dimensions (a window too), Enter; then Enter for a gap wherever a line crosses them (Auto), or click the objects to break at and Enter. R takes their gaps off.' }, dimarc: { title: 'Arc length', cmd: 'DAR', help: 'Click an arc, then where the dimension arc goes.' }, dimjog: { title: 'Jogged radius', cmd: 'DJO', help: 'Click an arc or circle, then the centre the line starts from, then where the text goes.' }, dimord: { title: 'Ordinate', cmd: 'DOR', help: 'Click a point, then where the leader ends: up or down gives its x, across its y from the datum. D sets the datum; X or Y forces the axis.' }, dimtedit: { title: 'Text position', cmd: 'DIMTEDIT', help: 'Click a dimension, then where its text goes; or L, R or C for next to an extension line or centred, H for where its style puts it, A to turn it.' }, leader: { title: 'Leader', cmd: 'LE', help: 'Click the arrow point, then the text point (more points bend it); type the text and Enter.' }, mleader: { title: 'Multileader', cmd: 'MLD', help: 'Click the arrowhead, then the landing; type the words in the note editor (several leaders, one note).' }, mleaderadd: { title: 'Add leader', cmd: 'MLEADERADD', help: 'Pick a multileader, then click each arrowhead to add; Enter ends.' }, mleaderremove: { title: 'Remove leader', cmd: 'MLEADERREMOVE', help: 'Pick a multileader, then click the leader to remove; one always stays.' }, mleaderalign: { title: 'Align multileaders', cmd: 'MLA', help: 'Pick the multileaders, Enter, the one to align to, then a direction (Enter: vertical).' }, mleadercollect: { title: 'Collect multileaders', cmd: 'MLC', help: 'Pick two or more multileaders, Enter, then click where the collected one goes.' }, rtag: { title: 'Room tag', cmd: 'RT', help: 'Click inside a room: its name and area at its centre.' }, rtall: { title: 'Tag all rooms', cmd: 'RTALL', help: 'Enter tags every room of the level with no tag yet; A tags them all again.' }, north: { title: 'North arrow', cmd: 'NORTH', help: 'Click where it goes; it points up the plan.' } } as const)[tool]} />
          )}
          {tool === 'matchprop' && view && <><h4>Match properties <span className="m">MP</span></h4><div className="cad-devform"><span className="m">{mpFrom ? 'Click each object to give it the layer, colour, linetype and lineweight of the first; Esc stops. Trays and cable routes keep their layers.' : 'Click the object to copy from.'}</span></div></>}
          {tool === 'match' && view && <MatchPanel from={placed.find((x) => x.key === matchFrom)} settings={matchSet} onSettings={setMatchSet} />}
          {tool === 'em' && view && (
            <EmergencyPanel project={project} settings={emSet} onSettings={(s) => { if (s.mode !== emSet.mode) { setPoints([]); cad.say(EM_PROMPT[s.mode]); } setEmSet(s); }} layout={emLayout} routes={em.routes.length} openRooms={emRooms.map((r) => r.name)} circuits={circuits} feederId={cad.feederId} onFeeder={cad.setFeederId} onPlace={placeEm} onCancel={() => { setEm({ routes: [], points: [], rooms: [] }); setPoints([]); cad.say(`Command: ${PROMPT.em}`); }} />
          )}
          {(tool === 'dev' || tool === 'move' || tool === 'fill') && view && (
            <>
              <h4>Devices</h4>
              <div className="cad-pal" role="group" aria-label="Device to place">
                {[...PALETTE_GROUPS, 'ELV'].map((name) => {
                  const items = palette.filter((x) => (('group' in x && x.group) || 'ELV') === name);
                  return items.length === 0 ? null : (
                    <Fragment key={name}>
                      <span className="cad-pal-h">{name}</span>
                      {items.map((x) => {
                        const s = x.symbol as PaletteItem['symbol'], icon = s.plan ?? s.icon;
                        return <button key={x.id} aria-pressed={tool === 'fill' ? x.id === cad.fillDevice : cad.device === x.id} className={'elv' in x.kind ? 'elv' : 'lv'} onClick={() => { if (tool === 'fill' && 'elv' in x.kind && isElvType(x.kind.elv) && canFill(x.kind.elv)) { cad.setFillDevice(x.kind.elv); return; } cad.setDevice(x.id); cad.setTool('dev'); }}>{icon ? <PlanSymbolIcon id={icon} tag={s.tag} /> : x.symbol.text || '●'}<span>{x.label}</span></button>;
                      })}
                    </Fragment>
                  );
                })}
              </div>
              <div className="cad-devform">
                {floors.length > 0 && (
                  <label>This drawing shows<select aria-label="Level of this drawing" value={floor?.key} onChange={(e) => { const f = floors.find((x) => x.key === e.target.value); if (f && view) setPlanLevel(project, view.file, f, change, view.info.units); }}>{floors.map((f) => <option key={f.key} value={f.key}>{floorLabel(project.building, f)}</option>)}</select></label>
                )}
                {tool === 'fill' && (
                  <div className="cad-scope-wrap"><span>Rooms</span><RoomScopeButtons scope={roomScope} onScope={setRoomScope} counts={fillRoomOf ? scopeCounts(project, fillRoomOf) : undefined} /></div>
                )}
                {('lv' in item.kind || ('acc' in item.kind && item.kind.circuit)) && (
                  <div className="cad-cir-wrap"><span>Circuit</span><CircuitPicker project={project} circuits={circuits} value={cad.feederId} onChange={cad.setFeederId} placing={devType} level={floor?.ref} /></div>
                )}
                {('lv' in item.kind || 'acc' in item.kind) && item.symbol.plan && (
                  <label>Rotation<select aria-label="Rotation" value={devRot} onChange={(e) => {
                    const rot = Number(e.target.value), turned = pickedItems.filter((d) => (d.what === 'lv' || d.what === 'acc') && 'plan' in d.symbol && d.symbol.plan), ids = (w: string) => turned.filter((d) => d.what === w).map((d) => d.id);
                    setDevRot(rot);
                    if (turned.length) change(rotateAccessories(rotateLvPoints(project, ids('lv'), rot), ids('acc'), rot), `${turned.length} device${turned.length === 1 ? '' : 's'} turned to ${rot}° · ⌘Z to undo`);
                  }}>
                    {[0, 90, 180, 270].map((r) => <option key={r} value={r}>{r}°</option>)}
                  </select></label>
                )}
                {'board' in item.kind && (
                  <label>Board<select aria-label="Board" value={cad.boardId} onChange={(e) => cad.setBoardId(e.target.value)}>
                    <option value="">Choose a board…</option>
                    {project.boards.map((b) => <option key={b.id} value={b.id}>{b.id} · {b.name}</option>)}
                  </select></label>
                )}
                {!floors.length && <p className="m">Add the building and its levels in Building information first; devices are kept per level.</p>}
                <span className="m">{placed.length} device{placed.length === 1 ? '' : 's'} on this level</span>
                {tool === 'fill'
                  ? <span className="m">{fillItem.label}{coverageNote(fillItem.kind.elv)} · {SYSTEM_LABEL[elvSystemOf(fillItem.kind.elv)]}</span>
                  : elvItem && <span className="m">{elvItem.label}{coverageNote(elvItem.kind.elv)} · {SYSTEM_LABEL[elvSystem]}</span>}
                {cad.coverage && elv && <span className="m">Coverage: {SYSTEM_LABEL[cad.coverageSystem]} · {notCovered} room{notCovered === 1 ? '' : 's'} not fully covered</span>}
              </div>
            </>
          )}
          {plans.length > 0 && (
            <>
              <h4>Plans<span className="m">{tree.withPlan} of {tree.total} levels</span>{window.lvds?.cadFile?.choosePlanFolder && <button className="chip" disabled={busy} title="Match a folder of level drawings to the levels by their names" onClick={() => void chooseFolder()}>Plans from a folder…</button>}</h4>
              <CadLevelTree project={project} tree={tree} shownKey={view && levelSet ? floor?.key : undefined} busy={busy} canOpen={canOpenPlan} isOpen={(f) => !!cad.tabOf(f)}
                layouts={[...(view?.layouts ?? []).map((l) => ({ id: fileLayoutId(l.name), name: l.name })), ...dwgLayouts.map((l) => ({ id: drawingLayoutId(l.name), name: l.name }))]}
                toLook={tool === 'check' ? levelCheck?.toLook : undefined}
                onOpen={(n) => openPlan(n.file, n.floor)} onLocate={(n) => void openFor(project, cad, change, onStatus, n.floor, n.file, true)}
                onShow={(n, t) => showOnPlan(t)} onLayout={(id) => cad.setLayout(id)} onCheck={checkLevelOf} newer={(n) => newer[n.key]?.file}
                onContext={(n, at) => setLevelMenu({ n, at })} />
              {levelMenu && <CadMenu left={levelMenu.at.x + 4} top={levelMenu.at.y + 4} head={{ icon: 'layers', title: levelMenu.n.label, detail: levelMenu.n.file ?? 'no plan' }} items={levelMenuItems(levelMenu.n)} label="Level menu" onPick={pickLevelMenu} onClose={() => setLevelMenu(null)} />}
            </>
          )}
          {view && placed.length > 0 && (
            <div className="cad-layers">
              <button className={`cad-lyr${cad.showDevices ? '' : ' off'}`} aria-pressed={cad.showDevices} onClick={() => cad.setShowDevices(!cad.showDevices)}>
                <i style={{ background: 'var(--cad-dev)' }} />Devices placed in the app<span className="m">{cad.showDevices ? 'on' : 'off'}</span>
              </button>
            </div>
          )}
          {view && cad.showRoles && (
            <>
              <h4>Layer roles</h4>
              <div>
                <CadLayerTable layers={layerStats} roles={roles}
                  onChange={(layer: string, role: CadLayerRole) => change(withLayerMap(project, roles.map((x) => (x.layer === layer ? { ...x, role } : x))), `Layer ${layer}: ${role} · ⌘Z to undo`)}
                  onApplyMap={(m: CadLayerMap[]) => change(withLayerMap(project, m), 'Layer template applied · ⌘Z to undo')} />
              </div>
            </>
          )}
      </div>
    </aside>
  );
  const fileLists = optAt ? cadFileMenu(project, cad, (next, message) => onChange(next, message), onStatus) : null;
  // The Hatch strip: in the ribbon's row while Hatch or Edit hatch runs (inline at the top of the page when there is no ribbon).
  const hatchStrip = (tool === 'hatch' || tool === 'hatchedit') && view ? (() => {
    const edit = tool === 'hatchedit', one = heItems.length === 1 ? heItems[0] : undefined, first = heItems[0];
    const follows = first ? isAssociative(first, sketch) : false;
    return (
      <HatchStrip mode={edit ? 'edit' : 'hatch'} spec={edit ? first?.hatch : hatchSet} onSpec={edit ? heSpec : setHatchSet} patterns={project.cadPatterns} computer={computerPats}
        pick={edit ? (hePhase === 'add' ? 'keep' : hePhase === 'remove' ? 'again' : hePhase ?? 'select') : hatchPick} onPick={hatchMode}
        edited={edit ? heItems.length : undefined} islands={one?.holes?.length ?? 0} origin={one?.hatch?.origin ? [toM(one.hatch.origin[0]), toM(one.hatch.origin[1])] : undefined}
        hasOrigin={edit ? heItems.some((x) => !!x.hatch?.origin) : !!hatchSet.origin} onOutline={outlineHatches} onOrigin={hatchOrigin}
        follow={edit ? follows : hatchOpts.assoc} canFollow={edit ? follows : true} onFollow={hatchFollow}
        findIslands={hatchOpts.islands} onFindIslands={() => setHatchOpts((o) => ({ ...o, islands: !o.islands }))}
        keep={hatchOpts.keep} onKeep={(on) => setHatchOpts((o) => ({ ...o, keep: on }))} onImport={importPat} onExport={() => void exportPat()}
        onDone={() => { cad.setTool('none'); cad.say(edit ? 'HATCHEDIT  Ended.' : 'HATCH  Ended.'); }} />
    );
  })() : null;
  const layerViewport: ViewportLayers | undefined = sheetL && vpTarget ? {
    name: vpName(vps, vpTarget.id),
    scaleLabel: `1:${vpTarget.scale}`,
    frozen: (l) => isFrozen(vpTarget, l),
    toggle: (l) => patchVp(vpTarget, toggleFrozen(vpTarget, l), `${l} ${isFrozen(vpTarget, l) ? 'thawed' : 'frozen'} here`),
    toggleMany: (layers) => {
      let cur: Pick<PlanViewport, 'frozen' | 'layerOverrides'> = vpTarget;
      for (const l of layers) cur = { ...cur, ...toggleFrozen(cur, l) };
      patchVp(vpTarget, { frozen: cur.frozen, layerOverrides: cur.layerOverrides }, `${layers.length} layer${layers.length === 1 ? '' : 's'} VP freeze toggled`);
    },
    overrideOf: (l) => vpLayerOverrideOf(vpTarget, l),
    setOverride: (layers, patch) => {
      let cur: Pick<PlanViewport, 'layerOverrides'> = vpTarget;
      for (const l of layers) cur = withVpLayerOverride(cur, l, patch);
      patchVp(vpTarget, cur, `VP override updated on ${layers.length} layer${layers.length === 1 ? '' : 's'}`);
    },
    resetOverrides: (layers) => patchVp(vpTarget, resetVpOverrides(vpTarget, layers), layers?.length ? `VP overrides reset on ${layers.length} layer${layers.length === 1 ? '' : 's'}` : 'VP overrides reset'),
    overrideCount: vpOverrideCount(vpTarget)
  } : dwgL && dvT && dvTarget >= 0 ? {
    name: `Viewport ${dvTarget + 1}`,
    scaleLabel: `1:${dvScale(dvT)}`,
    frozen: (l) => isFrozen(dvT, l),
    toggle: (l) => setDwgL(patchDrawingViewport(dwgL, dvTarget, toggleFrozen(dvT, l)), `Viewport ${dvTarget + 1}: ${l} ${isFrozen(dvT, l) ? 'thawed' : 'frozen'}`),
    toggleMany: (layers) => {
      let cur: Pick<PlanViewport, 'frozen' | 'layerOverrides'> = dvT;
      for (const l of layers) cur = { ...cur, ...toggleFrozen(cur, l) };
      setDwgL(patchDrawingViewport(dwgL, dvTarget, { frozen: cur.frozen, layerOverrides: cur.layerOverrides }), `Viewport ${dvTarget + 1}: ${layers.length} layer${layers.length === 1 ? '' : 's'} VP freeze toggled`);
    },
    overrideOf: (l) => vpLayerOverrideOf(dvT, l),
    setOverride: (layers, patch) => {
      let cur: Pick<PlanViewport, 'layerOverrides'> = dvT;
      for (const l of layers) cur = withVpLayerOverride(cur, l, patch);
      setDwgL(patchDrawingViewport(dwgL, dvTarget, cur), `Viewport ${dvTarget + 1}: VP override updated`);
    },
    resetOverrides: (layers) => setDwgL(patchDrawingViewport(dwgL, dvTarget, resetVpOverrides(dvT, layers)), `Viewport ${dvTarget + 1}: VP overrides reset`),
    overrideCount: vpOverrideCount(dvT)
  } : undefined;
  const activeVpData = sheetL && vpTarget ? { vpFrozen: vpTarget.frozen, vpOverrides: vpTarget.layerOverrides } : dwgL && dvT ? { vpFrozen: dvT.frozen, vpOverrides: dvT.layerOverrides } : undefined;
  const unusedLin = view && showLM && project.cadLinetypes?.length ? findUnused(project, view.file).linetypes : [];
  const layerPaletteProps = view ? {
    file: view.file,
    rows: lRows,
    current: curLayer,
    states: layerFile.states ?? [],
    isolated: !!layerFile.iso,
    viewport: layerViewport,
    linetypes: project.cadLinetypes,
    filters: layerFile.filters ?? [],
    ltScale,
    showLineweights: cad.toggles.lwt !== false,
    layerSettings: layerSettingsOf(draft),
    onApply: (rows: LayerRow[], patch: LayerPatch) => layerChange(applyLayerPatch(project, view.file, rows, patch), `${layerNames(rows)} changed`),
    onNew: addLayer,
    onNewVpFrozen: addLayerVpFrozen,
    onRename: (from: string, to: string) => {
      const r = renameLayer(project, view.file, from, to, lRows.map((x) => x.name));
      if ('error' in r) return r.error;
      change(r.project, `Layer ${from} renamed ${to} · ⌘Z to undo`);
      return undefined;
    },
    onDelete: (rows: LayerRow[]) => change(rows.reduce((q, r) => withoutLayer(q, view.file, r.name), project), `${layerNames(rows)} deleted · ⌘Z to undo`),
    onCurrent: setCurrentLayer,
    onIsolate: (rows: LayerRow[]) => isolateLayers(rows.map((r) => r.name)),
    onUnisolate: unisolateLayers,
    onSaveState: (name: string, description?: string) => change(withSavedState(project, view.file, name, lRows, { description, ...activeVpData }), `Layer state ${name} saved · ⌘Z to undo`),
    onUpdateState: (name: string) => change(updateState(project, view.file, name, lRows, activeVpData), `Layer state ${name} updated · ⌘Z to undo`),
    onRenameState: (from: string, to: string, description?: string) => change(renameState(project, view.file, from, to, description), `Layer state ${from} renamed ${to} · ⌘Z to undo`),
    onRestoreState: (name: string, mask?: LayerRestoreMask) => {
      const r = restoreState(project, view.file, name, lRows, mask);
      if (!r) return;
      let next = r.project;
      if (mask?.vpOverrides) {
        const vpPatch = { frozen: r.vpFrozen?.length ? r.vpFrozen : undefined, layerOverrides: r.vpOverrides && Object.keys(r.vpOverrides).length ? r.vpOverrides : undefined };
        if (sheetL && vpTarget) next = changeViewports(next, sheetL, (l) => patchViewport(l, vpTarget.id, vpPatch));
        else if (dwgL && dvTarget >= 0) next = withDrawingLayouts(next, view.file, dwgLayouts.map((l) => (l === dwgL ? patchDrawingViewport(dwgL, dvTarget, vpPatch) : l)));
      }
      layerChange(next, `Layer state ${name} restored${r.kept ? ` (${r.kept} stays thawed: it is the current layer)` : ''}`);
    },
    onDeleteState: (name: string) => change(withoutState(project, view.file, name), `Layer state ${name} deleted · ⌘Z to undo`),
    onImportState: (state: LayerStateSet) => {
      const list = (layerFileOf(project, view.file).states ?? []).filter((s) => s.name.toLowerCase() !== state.name.toLowerCase());
      change(withLayerFile(project, view.file, { states: [...list, state] }), `Layer state ${state.name} imported · ⌘Z to undo`);
    },
    onSaveFilter: (flt: NonNullable<typeof layerFile.filters>[number]) => change(withLayerFilter(project, view.file, flt), `Layer filter ${flt.name} saved · ⌘Z to undo`),
    onDeleteFilter: (id: string) => change(withoutLayerFilter(project, view.file, id), 'Layer filter deleted · ⌘Z to undo'),
    onLoadLin: loadLinFile,
    unusedLinCount: unusedLin.length,
    onDeleteUnusedLin: () => change(withLinetypes(project, (project.cadLinetypes ?? []).filter((l) => !unusedLin.includes(l.name))), `LINETYPE  ${unusedLin.length} unused linetype${unusedLin.length === 1 ? '' : 's'} removed · ⌘Z to undo`),
    onLtScale: (s: number) => change(withLtScale(project, view.file, s), `LTSCALE  Linetype scale ${formatLtScale(s)} · ⌘Z to undo`),
    onToggleLwt: (on: boolean) => cad.setToggles((t) => ({ ...t, lwt: on })),
    onLayerSettings: onPrefs ? (ls: ReturnType<typeof layerSettingsOf>) => onPrefs({ draft: { ...draft, layerSettings: ls }, autosaveMin }) : undefined,
    askStates,
    onStatesAsked: () => setAskStates(false)
  } : undefined;
  return (
    <section className="cad" ref={page}>
      {hatchStrip && (stripHost ? createPortal(hatchStrip, stripHost) : <div className="hatch-strip-inline">{hatchStrip}</div>)}
      <CadTabs cad={cad} project={project} busy={busy} onOpen={openFile} onClose={closeDrawings} onDetach={onDetach} onDock={onDock} onMoveOut={onMoveOut} onMoveBack={onMoveBack} />
      <div className="cad-work" style={{ gridTemplateColumns: workColumns }}>
        {dockSide === 'left' ? (propsDocked ? dock : null) : info}
        {cad.showBlocks && view && (
          <BlocksPalette defs={defs} archNames={archBlockNames} recent={recentBlocks} library={library} chosen={tool === 'insert' ? insBlock?.name : undefined} settings={insSet} onSettings={setInsSet}
            onPick={startInsert} onPickArch={(n) => void insertArchBlock(n)} onLibraryFolder={window.lvds?.cadFile?.chooseBlockFolder ? () => void chooseLibraryFolder() : undefined}
            onLibraryFiles={(files) => setLibrary({ folder: `${files.length} file${files.length === 1 ? '' : 's'} chosen`, files: files.map((b) => ({ file: b.name, blob: b })) })} onLibraryFile={(f) => void insertLibraryFile(f)}
            onInsertAt={() => { const x = Number(insSet.x.replace(',', '.')), y = Number(insSet.y.replace(',', '.')); if (!insBlock) cad.say('INSERT  Choose a block first.'); else if (!Number.isFinite(x) || !Number.isFinite(y) || !insSet.x.trim() || !insSet.y.trim()) cad.say('INSERT  Type X and Y in metres.'); else placeInsert(insBlock, [x / units.factor, y / units.factor]); }}
            onClose={() => cad.setShowBlocks(false)} />
        )}
        {layersDocked && layerPaletteProps && (
          <LayerPalette {...layerPaletteProps} onDetach={detachLayers} onResizeStart={startLayerDrag} onClose={() => setShowLM(false)} />
        )}
        {/* Save As, Close with changes and Options float over the drawing, as the other CAD dialogs do. */}
        {saveAs && view && <CadSaveAs key={view.file} initial={saveAs} own={view.info.format} hasRefs={xr.refs.length > 0} onClose={() => { setSaveAs(null); closeAfterSave.current = null; }}
          onSave={(c) => { setSaveAs(null); const after = closeAfterSave.current; void writeCopy(c, false).then((ok) => { if (ok && after) closeNow(after); }); }} />}
        {closing && <CloseUnsaved files={closing.filter((v) => cad.isDirty(v.file)).map((v) => v.file)} canSave={!!view && closing.filter((v) => cad.isDirty(v.file)).every((v) => v === view)}
          onClose={() => setClosing(null)} onDiscard={() => closeNow(closing)}
          onSave={() => { const going = closing; setClosing(null); if (view && cad.saved.current.get(view.file.toLowerCase())) void saveNow().then((ok) => { if (ok) closeNow(going); }); else { closeAfterSave.current = going; startSaveAs(); } }} />}
        {optAt && fileLists && <CadOptions at={optAt} draft={draft} toggles={cad.toggles} gridDots={cad.gridDots} level={fileLists.level} levelSet={fileLists.levelSet} levels={fileLists.levels} unit={fileLists.unit} units={fileLists.units} autosaveMin={autosaveMin} aliases={aliases} keys={keys}
          app={{ theme: appPrefs?.theme ?? 'dark', palette: appPrefs?.palette ?? 'graphite', cadLabels: !!appPrefs?.cadLabels, ribbonOrder: appPrefs?.ribbonOrder ?? [] }}
          setups={setupsOf(project).length} penTables={penTablesOf(project).map((x) => x.name)} blockFolder={library.folder ?? ''} onBlockFolder={window.lvds?.cadFile?.chooseBlockFolder ? chooseLibraryFolder : undefined}
          folders={folders} onOutput={onOutput}
          onClose={() => setOptAt(null)}
          onApply={(x) => {
            setOptAt(null);
            cad.setToggles(x.toggles); cad.setGridDots(x.gridDots);
            onPrefs?.({ draft: x.draft, autosaveMin: Math.max(0, Math.min(60, x.autosaveMin)), app: x.app });
            if (x.printer !== plotPrinter()) setPlotPrinter(x.printer);
            x.level?.onClick(); x.unit?.onClick();
            if (x.libraries) keepLibraries(x.libraries);
            cad.say('OPTIONS  Options changed.');
          }} />}
        {dlg === 'edit' && DIALOG_TOOLS.includes(tool as EditTool) && <EditDialog tool={tool as EditTool} settings={edSet} onPatch={(p) => setEdSet((x) => ({ ...x, ...p }))} onClose={() => setDlg(null)} />}
        {attDlg && tool !== 'attpick' && <AttDefDialog draft={attDlg} styles={textStylesOf(project).styles.map((x) => x.name)} k={units.factor} onDraft={setAttDlg} onClose={() => setAttDlg(null)}
          onPick={() => { setAttDlg({ ...attDlg, picking: true }); cad.setTool('attpick'); }}
          onOk={() => {
            if (!attDlg.at) return;
            const flags = Object.fromEntries(Object.entries(attDlg.modes).filter(([, on]) => on).map(([k]) => [k, true])) as NonNullable<SketchItem['att']>;
            draw({ kind: 'attdef', layer: curLayer, pts: [attDlg.at], tag: cleanTag(attDlg.tag), prompt: attDlg.prompt.trim(), text: attDlg.def, h: tb ? attDlg.heightMm : textUnits({ ...anno, textMm: attDlg.heightMm }, units.factor),
              ...(attDlg.rot ? { rot: (attDlg.rot * Math.PI) / 180 } : {}), ...(attDlg.just !== 'L' ? { just: attDlg.just } : {}), ...(Object.keys(flags).length ? { att: flags } : {}), ...newProps }, `Attribute ${cleanTag(attDlg.tag)}`);
            setAttDlg(null);
          }} />}
        {attEdit && (() => {
          const it = sketch.find((x) => x.id === attEdit), def = it ? blockDefOf(defs, it.block) : undefined;
          return it && def ? <AttEditDialog insert={it} def={def} k={units.factor} layers={lRows.filter((r) => r.group === 'drawn').map((r) => r.name)} onClose={() => setAttEdit(null)}
            onApply={(ins, d, keep) => {
              let next = updateSketch(project, fileOf(), ins);
              if (JSON.stringify(d) !== JSON.stringify(def)) next = withBlockDef(next, fileOf(), d);
              if (JSON.stringify(next) !== JSON.stringify(project)) change(next, `ATTEDIT  "${def.name}" attributes · ⌘Z to undo`);
              if (!keep) setAttEdit(null);
            }} /> : null;
        })()}
        {attPend?.dialog && <AttPromptDialog def={attPend.def} values={attPend.values} onClose={() => { setAttPend(null); cad.say('*Cancel*'); }} onOk={(values) => { const p = attPend; setAttPend(null); finishInsert(p.def, p.at, values); }} />}
        {blockDlg && tool !== 'blockpick' && <BlockDialog draft={blockDlg} names={defs.map((d) => d.name)} archNames={archBlockNames} k={units.factor}
          units={({ 1: 'inches', 2: 'feet', 4: 'millimetres', 5: 'centimetres', 6: 'metres' } as Record<number, string>)[view?.info.units ?? 0] ?? 'drawing units'}
          onDraft={setBlockDlg} onClose={() => setBlockDlg(null)} onOk={() => { if (blockDlg.base) applyBlock(blockDlg.name, blockDlg.base, blockDlg.ids, blockDlg.mode, blockDlg.description); }}
          onPick={(what) => { pick([], what === 'objects' ? sketch.filter((it) => blockDlg.ids.includes(it.id)) : []); setBlockDlg({ ...blockDlg, picking: what }); cad.setTool('blockpick'); }} />}
        {copying && floor && <CopyLevelsDialog project={project} from={floor} file={view?.file} onClose={() => setCopying(false)} onCopy={(next, message) => { setCopying(false); change(next, message); }} />}
        {dlg === 'table' && tool === 'table' && <TableDialog spec={tblLast.current} hasLevel={!!floor} onClose={() => { setDlg(null); cad.setTool('none'); cad.say('*Cancel*'); }}
          onOk={(sp) => { tblLast.current = sp; setTbl(sp); setDlg(null); cad.say('TABLE  Specify insertion point (top left corner):'); }} />}
        {dlg === 'ptype' && <PointStyleDialog style={pointStyleOf(project)} onClose={() => setDlg(null)}
          onSave={(s) => { setDlg(null); change({ ...project, cadPointStyle: s }, `PTYPE  Points shown as ${pointShapeLabel(s.mode).toLowerCase()}, ${s.size}${s.relative ? ' % of the view' : ' drawing units'} · ⌘Z to undo`); }} />}
        {dlg === 'style' && <TextStyleDialog styles={textStylesOf(project)} annoMm={anno.textMm} onClose={() => setDlg(null)}
          onSave={(s) => {
            setDlg(null);
            // Standard unchanged is not kept; saved with nothing changed, nothing changes.
            const keep = textStylesToStore(s), { cadTextStyles: _t, ...rest } = project;
            if (JSON.stringify(keep) === JSON.stringify(project.cadTextStyles)) { cad.say('STYLE  No change.'); return; }
            change(keep ? { ...project, cadTextStyles: keep } : rest, `STYLE  ${s.styles.length} text style${s.styles.length === 1 ? '' : 's'}, current "${s.current}" · ⌘Z to undo`);
          }} />}
        {dlg === 'qselect' && view && <QuickSelectDialog items={pickable} picked={pickedSk} metresPerUnit={units.factor} onClose={() => setDlg(null)} onApply={applyQuickSelect} />}
        {dlg === 'mlstyle' && <MleaderStyleDialog styles={mleaderStylesOf(project)} annoMm={anno.textMm} onClose={() => setDlg(null)}
          onSave={(s) => {
            setDlg(null);
            const keep = mleaderStylesToStore(s), { cadMleaderStyles: _m, ...rest } = project;
            if (JSON.stringify(keep) === JSON.stringify(project.cadMleaderStyles)) { cad.say('MLEADERSTYLE  No change.'); return; }
            change(keep ? { ...project, cadMleaderStyles: keep } : rest, `MLEADERSTYLE  ${s.styles.length} multileader style${s.styles.length === 1 ? '' : 's'}, current "${s.current}" · ⌘Z to undo`);
          }} />}
        {dlg === 'dimstyle' && <DimStyleDialog styles={dimStylesOf(project)} asBefore={dimStandardAsBefore(project)} onClose={() => setDlg(null)}
          onSave={(s) => {
            setDlg(null);
            const keep = dimStylesToStore(project, s), { cadDimStyles: _d, ...rest } = project;
            if (JSON.stringify(keep) === JSON.stringify(project.cadDimStyles)) { cad.say('DIMSTYLE  No change.'); return; }
            change(keep ? { ...project, cadDimStyles: keep } : rest, `DIMSTYLE  ${s.styles.length} dimension style${s.styles.length === 1 ? '' : 's'}, current "${s.current}" · ⌘Z to undo`);
          }} />}
        {dlg === 'purge' && view && <PurgeDialog project={project} file={view.file} {...purgeOpts()} onClose={() => setDlg(null)}
          onPurge={(res) => {
            setDlg(null);
            if (!res.total) { cad.say('PURGE  Nothing to purge.'); return; }
            change(res.project, `PURGE  ${purgeSummary(res.counts)} · ⌘Z to undo`);
          }} />}
        {view && paperL ? (
          <div className="cad-stage cad-paper" ref={paperStage} onMouseDown={() => setPaperCtx(null)}>
            <CadFilePaper wheel={{ step: 1 + draft.wheelPct / 100, reverse: draft.wheelReverse }} layout={paperL} model={view} layersOn={layersOn} layerStyle={styles} linetypes={project.cadLinetypes} design={paperDesign} edit={paperEdit} onContext={filePaperContext} onDblClick={() => cad.say(fileL ? `LAYOUT  ${fileL.name} is shown as the drawing file has it: work in the model on the Model tab.` : `LAYOUT  ${paperL.name} shows the model: work in it on the Model tab.`)} />
            {paperCtx && <CadMenu left={paperCtx.at[0] + 4} top={paperCtx.at[1] + 4} head={paperCtx.head} items={paperCtx.items} label={paperCtx.label ?? 'Command menu'} onPick={(x) => { setPaperCtx(null); ctxPick(x); }} onClose={() => setPaperCtx(null)} />}
          </div>
        ) : view && sheetL ? (
          <div className="cad-stage cad-paper" ref={paperStage} onMouseDown={() => setPaperCtx(null)}>
            {sheetUi ? <SheetWorkspace bare project={project} run={calcRun} sheetId={sheetL.id} design={null} ui={sheetUi} onChange={(next) => change(next, `${sheetL.number || 'Layout'}  paper changed · ⌘Z to undo`)} onStatus={onStatus} onActive={() => {}} overlay={layoutOverlay({
              project, sheet: sheetL, sel: cad.vpSel, ms: cad.msVp, mv, outline: vpClip?.layout === cad.layout ? vpClip?.pts : null, onOutlinePoint: clipPoint, place: placing,
              onSelect: cad.setVpSel,
              onPlace: (kind, at) => {
                setPlacing(null);
                const id = tableId(tables);
                setTables((l) => [...l, { id, kind, at, widthMm: TABLE_WIDTH }], `${kind === 'legend' ? 'Legend' : 'Notes'} table placed at ${at[0]}, ${at[1]} mm`);
                cad.setVpSel(id);
              },
              onTableAt: (id, at) => setTables((l) => patchTable(l, id, { at }), `${tableName(tables, id)} moved`),
              onContext: paperContext,
              onMs: (id) => { cad.setMsVp(id); if (id) cad.setVpSel(id); cad.say(id ? `MSPACE  Working in the model through ${vpName(vps, id)}. A double-click outside (or PS) returns to the paper.` : 'PSPACE  On the paper.'); },
              onBox: (id, box) => setVps((l) => patchViewport(l, id, { box }), `${vpName(vps, id)} moved or resized`),
              onNew: (box) => {
                setMv(false);
                const base = vpTarget ?? vps[0], id = vpId(vps);
                const at = base ? vpToModel(base, [box[0] + box[2] / 2, box[1] + box[3] / 2]) : [0, 0] as [number, number];
                const nvf = view ? newVpFrozenLayers(project, view.file) : [];
                setVps((l) => [...l, { id, box, at, scale: base?.scale ?? 100, ...(nvf.length ? { frozen: nvf } : {}) }], `${vpName([...vps, { id } as PlanViewport], id)} added at 1:${base?.scale ?? 100}`);
                cad.setVpSel(id);
              },
              canvas: (v, pxPerMm) => {
                const w = vpWindow(v), k = units.factor;
                const vpLayersOn = view ? layersOn.map((on, i) => (on && !isFrozen(v, view.info.layers[i].name) ? 1 : 0)) : layersOn;
                const vpStyle: Record<string, LayerStyle> = { ...styles };
                for (const l of v.frozen ?? []) vpStyle[l] = { ...styleOf(vpStyle, l), freeze: true };
                for (const [l, ov] of Object.entries(v.layerOverrides ?? {})) {
                  const base = styleOf(vpStyle, l);
                  vpStyle[l] = {
                    ...base,
                    ...(ov.freeze ? { freeze: true } : {}),
                    ...(ov.color ? { color: ov.color } : {}),
                    ...(ov.lt ? { lt: ov.lt } : {}),
                    ...(ov.lw !== undefined ? { lw: ov.lw } : {}),
                    ...(ov.transparency !== undefined ? { transparency: ov.transparency } : {})
                  };
                }
                return drawCanvas({
                  fitBox: [w.x0 / k, w.y0 / k, w.x1 / k, w.y1 / k], fixed: isLocked(v),
                  layersOn: vpLayersOn, layerStyle: vpStyle,
                  onView: (c, pxPerUnit) => {
                    const scale = Math.max(1, Math.round((1000 * pxPerMm * k) / pxPerUnit));
                    patchVp(v, { at: [+(c[0] * k).toFixed(3), +(c[1] * k).toFixed(3)], scale }, `view moved (1:${scale})`);
                  }
                });
              }
            })} /> : <p className="m">Layouts open from the app's sheets.</p>}
            {paperCtx && <CadMenu left={paperCtx.at[0] + 4} top={paperCtx.at[1] + 4} head={paperCtx.head} items={paperCtx.items} label={paperCtx.label ?? 'Command menu'} onPick={(x) => { setPaperCtx(null); ctxPick(x); }} onClose={() => setPaperCtx(null)} />}
          </div>
        ) : view ? (
          <div className="cad-stage">
            {drawCanvas()}
            <div className="cad-coords">{cursor.at ? `X ${cursor.at[0].toFixed(2)}   Y ${cursor.at[1].toFixed(2)}   ${units.label}` : units.label}</div>
          </div>
        ) : (
          <div className="cad-stage cad-empty">
            <p className="m">Open a DWG or DXF drawing. It opens here as in a CAD program — read by the app's own engine, no CAD program needed.</p>
            <div className="cad-actions">
              <button className="chip primary" disabled={busy} onClick={openFile}>{busy ? 'Opening…' : 'Open drawing…'}</button>
              <button className="chip" disabled={busy} onClick={newFile}>New drawing</button>
              {last && window.lvds?.cadFile?.readBytes && <button className="chip" disabled={busy} onClick={() => void load(() => reopenDrawing(last), 'That drawing is no longer where it was. Open it again.')}>Reopen {last.split(/[\\/]/).pop()}</button>}
              {samplePlansFor(project).map((x) => <button key={x.file} className="chip" disabled={busy} onClick={() => void load(() => sampleDrawing(x.file))}>{x.label}</button>)}
            </div>
          </div>
        )}
        {dockSide === 'right' ? (propsDocked ? dock : null) : info}
      </div>
      {layersWin && view && layerPaletteProps && (
        <DetachedWindow kind="cadlayers" win={layersWin} title={`Layers — ${view.file} — LV Design Studio`} onClosed={dockLayers}>
          <LayerPalette {...layerPaletteProps} onDock={dockLayers} onClose={() => {
            const w = layersWinRef.current;
            setLayersWin(null);
            setShowLM(false);
            try { if (w && !w.closed) w.close(); } catch { /* already gone */ }
          }} />
        </DetachedWindow>
      )}
      {propsWin && (
        <DetachedWindow kind="cadprops" win={propsWin} title={`Properties${view ? ` — ${view.file}` : ''} — LV Design Studio`} onClosed={dockProps}>
          <aside className="cad-side cad-dock" aria-label="Properties">
            <div className="cad-dock-h">
              <b>Properties</b><span className="m">{pickedName || (view ? 'No selection' : '')}</span><span className="sp" />
              <button type="button" aria-label="Dock the properties palette" title="Dock back into Design CAD" onClick={dockProps}><PanelLeft size={12} /></button>
            </div>
            {dockBody}
          </aside>
        </DetachedWindow>
      )}
      <CadCommandLine aliases={aliases} history={cad.history} live={EDIT_TOOLS.includes(tool) ? promptNow(edSet) : undefined} cmd={cmd} setCmd={setCmd} inputRef={input} typed={typed} space={spaceMode} log={log} onLog={setLog} onRun={run} />
      {view && <LayoutTabs files={view.layouts.map((l) => ({ id: fileLayoutId(l.name), name: l.name, title: fileLayoutTitle(l, units.factor * 1000) }))} drawings={dwgLayouts.map((l, n) => ({ id: drawingLayoutId(l.name), name: l.name, title: fileLayoutTitle(asFileLayout(l, n), units.factor * 1000) }))} layouts={layouts} active={sheetL?.id ?? (fileL ? fileLayoutId(fileL.name) : dwgL ? drawingLayoutId(dwgL.name) : null)} onPick={pickLayout}
        onNew={() => addDrawingLayout()} onNewSheet={addLayout}
        onDrawing={{ ...drawingTabActs, pageSetup: (d) => { cad.setLayout(d.id); setLayoutDlg('paper'); } }}
        onTemplates={() => layoutCmd('LAYOUT T')} onImport={() => layoutCmd('LAYOUT I')} onManager={() => layoutCmd('LAYOUTMANAGER')} onPlotLayout={(id) => { cad.setLayout(id); setLayoutDlg('plot'); }} onSaveTemplate={(id) => { cad.setLayout(id); setLayoutDlg('templates'); }}
        onRename={(x) => { setRenamingLayout(x.id); cad.say(`RENAME  Type the new title of ${x.number} (now "${x.title}"):`); input.current?.focus(); }}
        onCopy={(x) => { if (!lv) return; const r = newLayout(setOf(project), lv, x.plan ?? 'lighting', x); change({ ...project, drawingSet: r.set }, `LAYOUT  ${x.number} copied · ⌘Z to undo`); cad.setLayout(r.id); }}
        onMove={(x, dir) => change({ ...project, drawingSet: renumber(moveLayout(setOf(project), x.id, dir)) }, `LAYOUT  ${x.number} moved ${dir < 0 ? 'left' : 'right'} · ⌘Z to undo`)}
        onDelete={(x) => { const set = setOf(project); change({ ...project, drawingSet: { ...set, sheets: set.sheets.filter((y) => y.id !== x.id) } }, `LAYOUT  ${x.number} ${x.title} deleted (its sheet too) · ⌘Z to undo`); if (cad.layout === x.id) cad.setLayout(null); }}
        onPageSetup={(x) => onSheet?.(x.id)} onPlot={(x) => onPlot(x.id)} />}
      <div className="cad-status">
        <CadStatusToggles toggles={cad.toggles} gridDots={cad.gridDots} draft={draft} canFit={!!view} onToggle={cad.toggle} onCycleGrid={cad.cycleGrid} onSettings={setOptAt} onFit={() => cad.fit()}
          onDraft={onPrefs ? (d) => onPrefs({ draft: d, autosaveMin }) : undefined} />
        {mcp && <McpControl {...mcp} place="status" onSay={cad.say} />}
        <span className="sp" />
        {paperL ? <>
          {dwgL ? <>
            <button className="cad-tg on" aria-label={dvMs >= 0 ? 'Model space in a viewport' : 'Paper space'} title={dvMs >= 0 ? 'In the model through a viewport: click for the paper (PS)' : 'On the paper: click to work in a viewport (MS)'} onClick={() => run(dvMs >= 0 ? 'PS' : 'MS')}>{dvMs >= 0 ? 'MODEL' : 'PAPER'}</button>
            {dvT && <span>{`Viewport ${dvTarget + 1} · 1:${dvScale(dvT)}${dvT.locked ? ' · locked' : ''}`}</span>}
          </> : <span className="cad-tg on" title="On the drawing file's own layout (paper space)">PAPER</span>}
          <span>{`${paperL.name} · ${fileLayoutTitle(paperL, units.factor * 1000)}`}</span>
        </> : sheetL ? <>
          <button className={`cad-tg on`} aria-label={msV ? 'Model space in a viewport' : 'Paper space'} title={msV ? 'In the model through a viewport: click for the paper (PS)' : 'On the paper: click to work in a viewport (MS)'} onClick={() => run(msV ? 'PS' : 'MS')}>{msV ? 'MODEL' : 'PAPER'}</button>
          {vpTarget && <span>{`${vpName(vps, vpTarget.id)} · 1:${vpTarget.scale}${isLocked(vpTarget) ? ' · locked' : ''}`}</span>}
          <span>{`${sheetL.number} · ${layoutPaper(project, sheetL)?.size ?? ''} · mm`}</span>
        </> : <>
          <span>{cursor.snap ?? ''}</span>
          <span>{view ? `${view.file} · ${view.info.format} · ${units.label} · 1 : 1` : ''}</span>
        </>}
      </div>
      {layoutDlg === 'templates' && view && <LayoutTemplatesDialog canSheet={!!lv} onStatus={(m) => cad.say(m)} onClose={() => setLayoutDlg(null)}
        current={sheetL ? { name: sheetL.title || sheetL.number, make: (n) => templateFromSheet(project, sheetL, n) }
          : dwgL ? { name: dwgL.name, make: (n) => templateFromPaper(n, dwgL.paper, dwgL.viewports.map((v) => ({ x: v.x, y: v.y, w: v.w, h: v.h, scale: viewportScaleN(v, units.factor * 1000) || undefined, frame: v.frame, clip: v.clip }))) }
          : fileL ? { name: fileL.name, make: (n) => {
            const g = paperOf(fileL), k = fileL.mm_per_unit || 1;
            return templateFromPaper(n, [g.w, g.h], fileL.viewports.filter((v) => v.on).map((v) => { const [x, y] = g.mm(v.x, v.y), sc = v.h > 0 ? Math.round((v.vh * units.factor * 1000) / (v.h * k)) : 0; return { x, y, w: v.w * k, h: v.h * k, scale: sc > 0 ? sc : undefined }; }));
          } } : undefined}
        onNew={(t, as) => {
          if (as === 'drawing') {
            const l = drawingLayoutFromTemplate(t, nextLayoutName(layoutNames), view.info.extents, units.factor * 1000);
            setDwgLayouts([...dwgLayouts, l], `${l.name} — from the template ${t.name}: ${paperName(t.paper)}, ${l.viewports.length} viewport${l.viewports.length === 1 ? '' : 's'}`);
            cad.setLayout(drawingLayoutId(l.name));
            return;
          }
          if (!lv) return;
          const r = newLayout(setOf(project), lv, as), made = r.set.sheets.find((x) => x.id === r.id);
          if (!made) return;
          const set = { ...r.set, sheets: r.set.sheets.map((x) => (x.id === r.id ? sheetWithTemplate({ ...project, drawingSet: r.set }, x, t) : x)) };
          change({ ...project, drawingSet: set }, `LAYOUT  ${made.number} ${lv.name} · ${PLAN_LABEL[as]} — from the template ${t.name} · ⌘Z to undo`);
          cad.setLayout(r.id);
        }} />}
      {layoutDlg === 'plot' && view && paperL && <LayoutPlotDialog name={paperL.name} about={fileLayoutTitle(paperL, units.factor * 1000)} paper={[paperOf(paperL).w, paperOf(paperL).h]}
        html={() => layoutPlotHtml(`${view.file} · ${paperL.name}`, paperL, view, { frames: dwgL?.viewports.map((v) => !!v.frame), layersOn, linetypes: project.cadLinetypes, design: layoutDesign(project, view.file, view.info.units, paperL, designB && designL ? { building: designB, level: designL } : undefined) }).html}
        fileName={`${safeFileName(`${view.file.replace(/\.(dwg|dxf)$/i, '')} ${paperL.name}`)}.pdf`} onStatus={(m) => { cad.say(`PLOT  ${m}`); onStatus(m); }} onClose={() => setLayoutDlg(null)} />}
      {importList && <ImportLayoutsDialog file={importList.file} list={importList.list} onImport={importPicked} onClose={() => setImportList(null)} />}
      {layoutDlg === 'paper' && dwgL && <LayoutPaperDialog layout={dwgL} onClose={() => setLayoutDlg(null)} onSave={(paper) => setDwgLayouts(dwgLayouts.map((l) => (l === dwgL ? withPaper(dwgL, paper) : l)), `${dwgL.name}: ${paperName(paper)}`)} />}
      {layoutDlg === 'manager' && view && mgrCtx && managerActs && <LayoutManagerDialog file={view.file} rows={managerRows(project, mgrCtx, view.layouts, units.factor * 1000)} active={cad.layout} setups={setupsOf(project).map((x) => ({ id: x.id, name: x.name }))}
        onOpen={pickLayout} onRename={managerActs.rename} onCopy={managerActs.copy} onMove={managerActs.move} onDelete={managerActs.remove} onApplySetup={managerActs.apply} onNew={() => addDrawingLayout(true)} onClose={() => setLayoutDlg(null)} />}
      {layoutDlg === 'scales' && <ScaleListDialog scales={scalesOf(project)} onClose={() => setLayoutDlg(null)} onSave={(list) => change(withScales(project, list), `SCALELISTEDIT  ${list.length} scales in the list · ⌘Z to undo`)} />}
      <input ref={scrFile} type="file" accept=".scr,.txt" hidden aria-label="Script file" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) startScript(f.name, await f.text()); }} />
      <input ref={linFile} type="file" accept=".lin" hidden aria-label="Linetype file" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (f.size > MAX_LIN_BYTES) { loadLinFile(f.name, '', f.size); return; } loadLinFile(f.name, await f.text(), f.size); }} />
      {publishing && <PublishDialog project={project} run={calcRun} current={sheetL?.id} ticked={layouts.map((x) => x.id)} onClose={() => setPublishing(false)} onChange={(p) => onChange(p, 'Sheets issued · ⌘Z to undo')} onStatus={onStatus} onOpen={(id) => { setPublishing(false); onSheet?.(id); }} />}
      {folderDlg && <PlansFromFolder project={project} folder={folderDlg.folder} files={folderDlg.files} onApply={applyFolder} onClose={() => setFolderDlg(null)} />}
      {showXR && view && <RefManager file={view.file} level={floor ? floorLabel(project.building, floor) : undefined} x={xr} onAttach={() => void startAttach()} onClip={startClip} onBind={() => { setShowXR(false); const c = copyOf(/^DXF/i.test(view.info.format) ? 'dxf' : 'dwg', true); if (c) void writeCopy({ ...c, path: undefined }, false, false); }} onClose={() => setShowXR(false)} />}
      {xDraft && tool !== 'xattach' && view && (
        <AttachDialog key={`${xDraft.at[0]},${xDraft.at[1]}`} draft={xDraft} level={floor ? floorLabel(project.building, floor) : undefined} units={{ ref: unitName(refGeometry(xDraft.file)?.units), plan: unitName(view.info.units) }}
          onPick={(d) => { setXDraft(d); cad.setTool('xattach'); }} onCancel={() => { setXDraft(null); cad.say('*Cancel*'); }} onAttach={(d) => { setXDraft(null); xr.actions.confirm(d); }} />
      )}
    </section>
  );
}

/** The Result panel: a distance, an area (with Add as room…), or what the clicked object is. */
function ResultView({ r, view, toM, toM2, project, onChange, onMove, onRemove, onCopy, onRotate, onAdded, fittings }: {
  r: Result; view: CadView; toM: (v: number) => number; toM2: (v: number) => number; project: Project; onChange: (next: Project, message: string) => void;
  onMove: () => void; onRemove: () => void; onCopy: () => void; onRotate: () => void; onAdded: () => void; fittings: TrayFitting[];
}) {
  if (r.kind === 'sketch' && r.it.cable) {
    const it = r.it, cable = r.it.cable;
    const f = project.feeders.find((x) => x.id === cable.feederId);
    return (
      <>
        <div><b>Cable route</b> <span className="m">drawn here · {it.layer}</span></div>
        <dl className="cad-props">
          <dt>Cable</dt><dd>{f ? cableLabel(project, f) : `${cable.feederId} (no longer in the design)`}</dd>
          <dt>Route</dt><dd>{m(toM(pathLength(it.pts)))}</dd>
          {f?.lengthM !== undefined && <><dt>Cable length</dt><dd>{f.lengthM} m</dd></>}
        </dl>
        <div className="cad-devform">
          <label>Cable<select aria-label="Cable of this route" value={cable.feederId} onChange={(e) => {
            const g = project.feeders.find((x) => x.id === e.target.value);
            if (g) onChange(updateSketch(project, view.file, { ...it, cable: { feederId: g.id } }), `Cable route now for ${cableLabel(project, g)} · ⌘Z to undo`);
          }}>{cablesOf(project).map((x) => <option key={x.id} value={x.id}>{cableLabel(project, x)}</option>)}</select></label>
        </div>
        <div className="cad-devbtns"><button className="chip" onClick={onMove}>Move</button><button className="chip" onClick={onCopy}>Copy</button><button className="chip" onClick={onRotate}>Rotate</button><button className="chip" onClick={onRemove}>Erase</button></div>
      </>
    );
  }
  if (r.kind === 'sketch' && r.it.tray) {
    const it = r.it, tray = r.it.tray;
    return (
      <>
        <div><b>Cable tray</b> <span className="m">drawn here · {it.layer}</span></div>
        <dl className="cad-props">
          <dt>Length</dt><dd>{m(toM(trayLength(it)))}</dd>
          <dt>Carries</dt><dd>{tray.service ?? 'not set'}</dd>
          <dt>Route</dt><dd>{tray.route ?? 'not assigned'}</dd>
        </dl>
        <div className="cad-devform">
          <TrayFields project={project} widthMm={tray.widthMm} service={tray.service ?? ''} route={tray.route ?? ''} onChange={(t) => {
            const next = { ...tray, ...t };
            const { route, service, ...rest } = next;
            onChange(updateSketch(project, view.file, { ...it, tray: { ...rest, ...(service ? { service } : {}), ...(route ? { route } : {}) } }), `Cable tray ${next.widthMm} mm${service ? ` ${service.toLowerCase()}` : ''}${route ? ` on route ${route}` : ', no route'} · ⌘Z to undo`);
          }} />
        </div>
        <Fittings fittings={fittings.filter((f) => f.runs.includes(it.id))} title="Fittings on this run" />
        <div className="cad-devbtns"><button className="chip" onClick={onMove}>Move</button><button className="chip" onClick={onCopy}>Copy</button><button className="chip" onClick={onRotate}>Rotate</button><button className="chip" onClick={onRemove}>Erase</button></div>
      </>
    );
  }
  if (r.kind === 'sketch') {
    const it = r.it;
    const len = segmentsOf(it).reduce((t, [a, b]) => t + distance(a, b), 0);
    const name = kindOf(it);
    const ellipseArea = it.kind === 'ellipse' && it.ax ? Math.PI * Math.hypot(it.ax[0], it.ax[1]) ** 2 * (it.ratio ?? 1) : 0;
    return (
      <>
        <div><b>{name}</b> <span className="m">drawn here · {it.layer}</span></div>
        <dl className="cad-props">
          {it.kind === 'text' && <><dt>Text</dt><dd>{it.text}</dd></>}
          {it.kind === 'mtext' && <><dt>Note</dt><dd>{plainText(it)}</dd></>}
          {it.kind === 'mleader' && <><dt>Multileader</dt><dd>{it.pts.length - 1} leader{it.pts.length === 2 ? '' : 's'}{plainText(it) ? `, “${plainText(it).replace(/\n/g, ' ')}”` : ''}</dd></>}
          {it.kind === 'dim' && <><dt>Measures</dt><dd>{m(toM(dimMeasure(it)))}</dd></>}
          {it.r !== undefined && <><dt>Radius</dt><dd>{m(toM(it.r))}</dd></>}
          {!it.infinite && it.kind !== 'text' && it.kind !== 'dim' && <><dt>{it.closed || it.kind === 'circle' || it.kind === 'ellipse' ? 'Perimeter' : 'Length'}</dt><dd>{m(toM(len))}</dd></>}
          {it.hatch ? <><dt>Area</dt><dd>{m2(toM2(hatchArea(it)))}</dd></> : it.closed && <><dt>Area</dt><dd>{m2(toM2(areaOf(it.pts).area))}</dd></>}
          {it.kind === 'ellipse' && <><dt>Area</dt><dd>{m2(toM2(ellipseArea))}</dd></>}
        </dl>
        <div className="cad-devbtns"><button className="chip" onClick={onMove}>Move</button><button className="chip" onClick={onCopy}>Copy</button><button className="chip" onClick={onRotate}>Rotate</button><button className="chip" onClick={onRemove}>Erase</button></div>
      </>
    );
  }
  if (r.kind === 'device') {
    const it = r.it;
    return (
      <>
        <div><b>{it.label}</b> <span className="m">{it.what === 'lv' ? 'LV point' : it.what === 'elv' ? 'ELV device' : it.what === 'acc' ? 'Accessory' : 'Board'}</span></div>
        <dl className="cad-props">
          {it.detail && <><dt>{it.what === 'lv' || it.what === 'acc' ? 'Circuit' : it.what === 'elv' ? 'System' : 'Name'}</dt><dd>{it.detail}</dd></>}
          <dt>Room</dt><dd>{it.room ?? '—'}</dd>
          <dt>Position</dt><dd>{it.x.toFixed(2)}, {it.y.toFixed(2)} m</dd>
        </dl>
        <div className="cad-devbtns"><button className="chip" onClick={onMove}>Move</button><button className="chip" onClick={onCopy}>Copy</button><button className="chip" onClick={onRemove}>Delete</button></div>
      </>
    );
  }
  if (r.kind === 'dist') {
    const d = distance(r.a, r.b);
    return <><div>Distance <b className="cad-big">{m(toM(d))}</b></div><div className="m">ΔX {m(toM(r.b[0] - r.a[0]))} · ΔY {m(toM(r.b[1] - r.a[1]))} · angle {angleDeg(r.a, r.b).toFixed(2)}°</div></>;
  }
  if (r.kind === 'area') {
    const { area, perimeter } = areaOf(r.points);
    return (
      <>
        <div>{r.how === 'room' || r.how === 'trace' ? 'Room area' : 'Area'} <b className="cad-big">{m2(toM2(area))}</b></div>
        <div className="m">Perimeter {m(toM(perimeter))}{r.how === 'object' ? ' · of the object picked' : ''}</div>
        <AddRoom key={`${area}:${r.name ?? ''}`} project={project} areaM2={toM2(area)} name={r.name ?? ''} file={view.file} level={planLevel(project, view.file).floor?.key} onChange={onChange}
          outline={r.points.map(([x, y]): Pt => [Math.round(toM(x) * 1000) / 1000, Math.round(toM(y) * 1000) / 1000])} startOpen={r.how === 'trace' || r.how === 'room'} onAdded={onAdded} />
      </>
    );
  }
  const o = r.o;
  const layer = view.info.layers[o.layer];
  return (
    <>
      <div><b>{o.kind}{o.block ? ` · ${o.block}` : ''}</b></div>
      <dl className="cad-props">
        <dt>Layer</dt><dd><i style={{ background: hex(layer?.rgb ?? 0) }} />{layer?.name ?? '—'}</dd>
        <dt>Handle</dt><dd>{o.handle}</dd>
        {o.text !== undefined && <><dt>Text</dt><dd>{o.text}</dd></>}
        {o.radius !== undefined && <><dt>Radius</dt><dd>{m(toM(o.radius))}</dd></>}
        {o.length !== undefined && <><dt>{o.closed ? 'Perimeter' : 'Length'}</dt><dd>{m(toM(o.length))}</dd></>}
        {o.area !== undefined && <><dt>Area</dt><dd>{m2(toM2(o.area))}</dd></>}
        {o.vertices !== undefined && <><dt>Vertices</dt><dd>{o.vertices}{o.closed ? ' · closed' : ''}</dd></>}
        {Object.entries(o.attrs ?? {}).map(([k, v]) => <><dt key={`k${k}`}>{k}</dt><dd key={`v${k}`}>{v || '—'}</dd></>)}
      </dl>
      <div className="cad-devbtns"><button className="chip" onClick={onRemove}>Erase</button></div>
    </>
  );
}

/** Tray fittings counted by kind and size ("2 × Bend 90° 300"). */
function Fittings({ fittings, title }: { fittings: TrayFitting[]; title: string }) {
  if (!fittings.length) return null;
  return (
    <dl className="cad-props" aria-label={title}>
      <dt>{title}</dt><dd>{fittingCounts(fittings).map(([label, n]) => `${n} × ${label}`).join(', ')}</dd>
    </dl>
  );
}

/** Width, service and tray route of a cable tray run: the route is optional (Not assigned), chosen from the project's
 * tray routes. */
function TrayFields({ project, widthMm, service, route, onChange }: { project: Project; widthMm: number; service: string; route: string; onChange: (t: { widthMm?: number; service?: string; route?: string }) => void }) {
  const routes = trayPlanOf(project).routes;
  return (
    <>
      <label>Width<select aria-label="Tray width" value={widthMm} onChange={(e) => onChange({ widthMm: Number(e.target.value) })}>
        {TRAY_WIDTHS.map((w) => <option key={w} value={w}>{w} mm</option>)}
      </select></label>
      <label>Carries<select aria-label="Tray service" value={service} onChange={(e) => onChange({ service: e.target.value })}>
        {!service && <option value="">Not set</option>}
        {TRAY_SERVICES.map((x) => <option key={x} value={x}>{x}</option>)}
      </select></label>
      <label>Route<select aria-label="Tray route" value={route} onChange={(e) => onChange({ route: e.target.value })}>
        <option value="">Not assigned</option>
        {routes.map((r) => <option key={r.id} value={r.name}>{r.name}{r.from || r.to ? ` · ${r.from ?? ''} → ${r.to ?? ''}` : ''}</option>)}
        {route && !routes.some((r) => r.name === route) && <option value={route}>{route}</option>}
      </select></label>
    </>
  );
}

/** Sends a measured area to Building information as a room on a level. */
function AddRoom({ project, areaM2, name: initial, file, level, outline, startOpen, onChange, onAdded }: {
  project: Project; areaM2: number; name: string; file: string; level?: string; outline: Pt[]; startOpen?: boolean; onChange: (next: Project, message: string) => void; onAdded: () => void;
}) {
  const floors = floorList(project.building).filter((f) => !f.ref.index);
  const [open, setOpen] = useState(!!startOpen);
  const [name, setName] = useState(initial);
  const [levelKey, setLevelKey] = useState(level ?? floors[0]?.key ?? '');
  const floor = floors.find((f) => f.key === levelKey);
  if (!open) return <button className="chip cad-addroom" onClick={() => setOpen(true)}>Add as room…</button>;
  if (!floors.length) return <p className="m">Add the building and its levels in Building information first; rooms are kept per level.</p>;
  return (
    <div className="cad-roomform">
      <label>Name<input value={name} placeholder="e.g. Majlis" onChange={(e) => setName(e.target.value)} /></label>
      <label>Level<select value={levelKey} onChange={(e) => setLevelKey(e.target.value)}>{floors.map((f) => <option key={f.key} value={f.key}>{floorLabel(project.building, f)}</option>)}</select></label>
      <button className="chip primary" disabled={!floor} onClick={() => {
        const room = pickedRoom(project, name.trim(), areaM2, file, floor!.ref, outline);
        const { project: next } = putRooms(project, [room], floor!.ref, []);
        onChange(next, `${room.name} · ${m2(room.areaM2)} added to ${floorLabel(project.building, floor!)} · ⌘Z to undo`);
        setOpen(false); onAdded();
      }}>Add</button>
    </div>
  );
}
