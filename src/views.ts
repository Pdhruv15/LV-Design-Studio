/** Main screens of the app, shared by the left menu and the ribbon. */
export type MainView =
  | 'projects' | 'help' | 'parameters' | 'titleblock' | 'dashboard' | 'building' | 'load-assessment' | 'design' | 'cad' | 'space-planning' | 'substation-area' | 'enclosure' | 'earth-schematic' | 'panels' | 'mv-side' | 'load-schedule'
  | 'calculators' | 'voltage-drop' | 'earthing' | 'selection' | 'coordination' | 'sizing' | 'pfc' | 'busbar' | 'ups' | 'solar' | 'lightning' | 'sheets' | 'specification' | 'engines'
  | 'drawings' | 'drawing-register' | 'cable-schedule' | 'cable-tray' | 'equipment' | 'study-reports' | 'boq' | 'report' | 'export-centre' | 'revisions' | 'modifications' | 'review' | 'received-docs' | 'submissions' | 'database' | 'design-references' | 'elv' | 'inbox';

export const STUDIES: [MainView, string][] = [
  ['voltage-drop', 'Voltage drop'],
  ['engines', 'Load flow (engines)'],
  ['earthing', 'Earthing'],
  ['coordination', 'Protection coordination'],
  ['selection', 'Breaker & cable selection'],
  ['sizing', 'Transformer & generator'],
  ['pfc', 'Power factor correction'],
  ['ups', 'UPS & battery'],
  ['solar', 'Solar PV']
];

export const DOCUMENTS: [MainView, string][] = [
  ['cable-schedule', 'Cable schedule'],
  ['cable-tray', 'Cable tray schedule'],
  ['equipment', 'Equipment schedule'],
  ['boq', 'Bill of quantities (BOQ)'],
  ['study-reports', 'Study reports (submission)'],
  ['report', 'Calculation report (PDF)'],
  ['export-centre', 'Export centre (all PDFs)'],
  ['drawings', 'Drawings (SLD sheets & register)'],
  ['revisions', 'Revisions'],
  ['submissions', 'Submissions']
];

/** Pages the ⌘K palette can open, named as on the ribbon. */
export const PALETTE_PAGES: [MainView, string][] = [
  ['design', 'Design (SLD)'], ['cad', 'Design CAD'], ['dashboard', 'Overview'], ['building', 'Building'], ['load-assessment', 'Load assessment'], ['load-schedule', 'Load schedule'], ['sheets', 'Sheets'], ['specification', 'Specification'], ['panels', 'Panels'], ['mv-side', 'MV side'],
  ['space-planning', 'Space plan'], ['substation-area', 'Substation area'], ['enclosure', 'Enclosure sizing'], ['earth-schematic', 'Earth pits'],
  ['busbar', 'Busbar riser'], ['calculators', 'Quick calcs'], ['voltage-drop', 'Voltage drop'], ['engines', 'Load flow'], ['earthing', 'Earthing'],
  ['coordination', 'Protection coordination'], ['selection', 'Breaker & cable selection'], ['sizing', 'Transformer & generator sizing'], ['pfc', 'Power factor'],
  ['ups', 'UPS & battery'], ['solar', 'Solar PV'], ['lightning', 'Lightning protection'], ['drawings', 'Drawings'], ['drawing-register', 'Drawing register'],
  ['cable-schedule', 'Cable schedule'], ['cable-tray', 'Cable trays'], ['equipment', 'Equipment schedule'], ['boq', 'Bill of quantities (BOQ)'],
  ['study-reports', 'Study reports'], ['report', 'Calculation report'], ['export-centre', 'Export centre'], ['revisions', 'Revisions'], ['modifications', 'Changes'], ['review', 'Review'],
  ['elv', 'ELV systems'], ['inbox', 'Inbox'],
  ['received-docs', 'Received documents'], ['submissions', 'Submissions'], ['parameters', 'Parameters'], ['titleblock', 'Title block'], ['database', 'Database'],
  ['design-references', 'Design references'], ['help', 'Help']
];

/** A page's name, as on the ribbon. */
export const viewName = (v: MainView): string => PALETTE_PAGES.find(([x]) => x === v)?.[1] ?? '';
