import type { Board, Feeder, Project } from '../types';

/** What kind of change an edit is, so "has the design changed?" can be answered honestly:
 *  - engineering: values the calculations and equipment selection depend on
 *  - drawing: names, labels, sheets, title blocks, schedules' presentation, documents
 *  - commercial: BOQ lines and rates — pricing never changes the electrical baseline
 *  - admin: project details (owner, plot, status, brief, notes)
 *  - bookkeeping: identifiers, dates and numbers the app assigns by itself (never shown as a change)
 *
 * The three tables below list EVERY persisted field of the project, boards and circuits. They are typed
 * as complete records, so adding a field to the model without classifying it here fails the type check. */
export type ChangeClass = 'engineering' | 'drawing' | 'commercial' | 'admin' | 'bookkeeping';

export const CLASS_LABEL: Record<ChangeClass, string> = {
  engineering: 'Engineering', drawing: 'Drawings and documents', commercial: 'Commercial (BOQ, rates)', admin: 'Project details', bookkeeping: 'Automatic bookkeeping'
};

const E = 'engineering', D = 'drawing', C = 'commercial', A = 'admin', B = 'bookkeeping';

export const FEEDER_CLASS: Record<keyof Feeder, ChangeClass> = {
  id: E, uid: B, boardId: E, name: D, loadKw: E, demandFactor: E, powerFactor: E, lengthM: E, cableCsaMm2: E, parallel: E, busduct: E, cores: E, breakerRatingA: E, breakerIcuKa: E,
  generation: E, inverterKva: E, faultMultiple: E, genKind: E, surgeMultiple: E, surgeS: E, gridForming: E, xdPct: E, existing: E, loadType: E, breakerType: E, breakerImMultiple: E, breakerIcmKa: E, breakerSuggested: B, breakerToChoose: B, cableSuggested: B, starterSuggested: B, startMultiple: E, startPf: E, breakerClearingS: E, breakerI2tA2s: E, cpcMm2: E, installMethod: E, touchingCables: E, componentId: E, componentValues: E, standbyUnit: E, fireOnly: E, fromRoom: D, essential: E, phase: E, way: E,
  room: D, points: E, loadItems: E, remarks: D, manualSize: E, starter: E, kvar: E, device: E, cableType: E, kwhMeter: E, circuitPurpose: E, rcdMa: E, localIsolator: E, rcbo: E, rcboKind: E, rcdType: E, noRcd: E, capSteps: E,
  detunedPct: E, trayRoute: E, cadVerticalM: E, lengthToCheck: B, sizingPending: B, elvLoad: B, feedsBoardId: E, inlineTx: E
};

export const BOARD_CLASS: Record<keyof Board, ChangeClass> = {
  id: E, uid: B, name: D, upstreamId: E, supplyOff: B, voltageV: E, sourceKva: E, sourceImpedancePct: E, sourceXr: E, riseLimitPct: E, sourcePkKw: E, vectorGroup: E, sourcePrimaryKv: E, sourceTapPct: E, sourceLink: E, kind: E, ratedCurrentA: E, busbarMaterial: E, busbarIcwKa: E, sections: D, ipRating: E, location: D, level: D, planPoint: D, earthRiser: D,
  manufacturer: E, model: E, standby: E, protection: E, instruments: D, incomerShows: D, incomerDevice: D, incomerBreaker: E, incomerToChoose: B, earthing: D, rmu: E, upsKva: E, spd: E, pmu: E, existing: E, supply: E, generated: B, enclosure: E, form4: E, substation: E, mdDemandFactor: E, aggregateFactor: E, laDetailed: B, typical: B,
  txRef: D, summaryLoad: E, summaryMeters: E, pointWatts: E, pointItems: D, spareNames: D, spareWays: E, elcbs: E, elcbGroupSize: E, elcbKeepApart: E, rcboEveryCircuit: E, elcbRatingA: E, elcbSensitivityMa: E, rcdType: E, mountingHeightM: D
};

export const PROJECT_CLASS: Record<keyof Project, ChangeClass> = {
  id: B, schemaVersion: B, createdAt: B, archivedAt: A, tags: A, notes: A, brief: A, baseline: B, modifications: A, exchange: A, elv: E, elvDevices: E, elvRoutes: E, elvDeviceSeq: B, elvRouteSeq: B, elvRemarks: D, elvBoq: C, folder: A, reviewComments: A, reviewReport: A, receivedDocs: A, origin: B, name: A, voltageV: E, frequencyHz: E, ambientC: E, vdLimitPct: E,
  strictFinalDisconnection: E, panelDiversityInIb: E, sensitivityMargin: E, strictCableData: E, cableDataByType: E, cableRows: E, baseMva: E, faultPoints: E, runningCases: E, motorContribution: E, motorStartTerminalLimitPct: E, vdRiseLightLoadPct: E, motorStartBusbarLimitPct: E, invertersOff: B, fireMode: B, purpose: A, groundTempC: E, soilResistivityKmW: E, panelPrefixes: D, vdTempC: E, vdFinalCircuits: E, vdSelection: A, pointTemplate: D, info: A, mvReport: A, revisions: B, drawing: D, ties: E, standbyTxs: E, earthingPlan: E,
  earthPitIds: B, spacePlan: E, upsSystems: E, feederPresets: A, pv: E, lightning: E, sheets: E, scheduleFormats: D, spec: E, trays: E, cadBlocks: A, cadLength: E, cadPlanUnits: E, cadRoomLayer: A, cadLayers: A, cadRoomTypes: A, cadPlanLinks: A, cadSketch: D, cadLayerStyle: D, cadLayerFile: D, cadAnno: D, cadTextStyles: D, cadDimStyles: D, cadMleaderStyles: D, cadPointStyle: D, cadBlockDefs: D, cadGroups: D, cadPatterns: D, cadLinetypes: D, cadPlans: A, cadRefs: D, cadLayouts: D, cadErased: D, cadRefEdit: B, lvPoints: E, cadAccessories: E, lvPointSeq: B, cadAccessorySeq: B, cadWiring: D, substations: E, substationsKept: B, roomStandards: B, studyReport: D, calcReportDocNo: D, vdReportDocNo: D, studyReportPresets: A, calc: A, studySettings: E, designReference: E, designRules: E, standards: D, params: D,
  titleTemplates: D, drawingSet: D, plot: D, cableRefs: B, components: E, building: E, loadAssessment: E, boq: C, boqRevisions: B, variations: B, submissions: B, submissionDays: B, priceList: C, pfcCalc: E, containmentCalc: E, busRisers: E, busbarData: E, tapOffCableWarnM: E, singlePhaseLimitA: E, earthRiserAllowanceM: E, txGen: E, pfc: E, gridSources: E, mvSources: E, mvSyncPanels: E, mvLoops: E, rmus: E, mvLinks: E, mvLinksParallel: E,
  status: A, stage: A, createdBy: B, updatedBy: B, boards: E, feeders: E, updatedAt: B
};

/** Project header details that are engineering inputs although the rest of `info` is administrative. */
export const INFO_ENGINEERING: (keyof NonNullable<Project['info']>)[] = ['mdDemandFactor', 'builtUpAreaM2'];

/** Whether a change of this class means "the design changed since the baseline" (commercial and admin do not). */
export const DESIGN_CLASSES: ChangeClass[] = ['engineering', 'drawing'];
