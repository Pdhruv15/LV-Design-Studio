import { describe, expect, it } from 'vitest';
import { CAD_COMMANDS, cadCommand, toolAlias } from './cadCommands';

// Every alias of the typed-command chain as it was before the registry, and what it started: a tool, or the page action.
const BEFORE: Record<string, string> = {
  OPEN: '!open', CLOSE: '!close', CLOSEALL: '!close', FIT: '!fit', ZE: '!fit', 'Z E': '!fit', 'ZOOM E': '!fit', 'ZOOM EXTENTS': '!fit',
  Z: 'zoom', ZOOM: 'zoom', 'Z W': 'zoomwin', 'ZOOM W': 'zoomwin', 'ZOOM WINDOW': 'zoomwin', 'Z P': '!zoomPrev', 'ZOOM P': '!zoomPrev', 'ZOOM PREVIOUS': '!zoomPrev',
  'Z S': 'zoomscale', 'ZOOM S': 'zoomscale', 'ZOOM SCALE': 'zoomscale', QSELECT: '!qselect', QS: '!qselect', SELECTSIMILAR: 'selsim',
  DRA: 'dimrad', DIMRADIUS: 'dimrad', DDI: 'dimdia', DIMDIAMETER: 'dimdia', DAN: 'dimang', DIMANGULAR: 'dimang', DAR: 'dimarc', DIMARC: 'dimarc', DJO: 'dimjog', DIMJOGGED: 'dimjog', JOG: 'dimjog', DOR: 'dimord', DIMORDINATE: 'dimord',
  DI: 'dist', DIST: 'dist', DISTANCE: 'dist', AREA: 'area', AA: 'area', RA: 'room', ROOM: 'room', ROOMAREA: 'room',
  ROOMS: '!addRooms', ADDROOMS: '!addRooms', TR: 'trim', TRACE: 'trace', PN: 'name', NAME: 'name', LI: 'none', LIST: 'none',
  DEV: 'dev', DEVICE: 'dev', INSERT: '!blocksPalette', I: '!blocksPalette', '-INSERT': 'insert', ATT: '!attDef', ATTDEF: '!attDef', ATE: 'attedit', ATTEDIT: 'attedit', EATTEDIT: 'attedit', ATTEXT: '!attExport', M: 'move', MOVE: 'move', CO: 'copy', CP: 'copy', COPY: 'copy',
  RO: 'rotate', ROTATE: 'rotate', L: 'line', LINE: 'line', PL: 'pline', PLINE: 'pline', POLYLINE: 'pline',
  CT: 'tray', TRAY: 'tray', CABLETRAY: 'tray', CR: 'cable', ROUTE: 'cable', CABLEROUTE: 'cable', LR: 'link', LINK: 'link',
  SCHED: '!schedules', SCHEDULES: '!schedules', UPDATE: '!schedules', FILL: 'fill', FR: 'fill', LUX: 'lux', LIGHTROOM: 'lux', SOCK: 'sockroom', SOCKETROOM: 'sockroom',
  EM: 'em', EMERGENCY: 'em', SEL: '!select', SELECT: '!select', ARL: 'arl', ARRAYLINE: 'arl', MA: 'match', MATCH: 'match', MATCHPROP: 'match',
  TRIM: 'trim', TM: 'trim', EX: 'extend', EXTEND: 'extend', O: 'offset', OFFSET: 'offset', F: 'fillet', FILLET: 'fillet',
  CHA: 'chamfer', CHAMFER: 'chamfer', BR: 'break', BREAK: 'break', J: 'join', JOIN: 'join', X: 'explode', EXPLODE: 'explode',
  MI: 'mirror', MIRROR: 'mirror', SC: 'scale', SCALE: 'scale', S: 'stretch', STRETCH: 'stretch', AR: 'array', ARRAY: 'array',
  MP: 'matchprop', PAINTER: 'matchprop', H: 'hatch', HATCH: 'hatch', BH: 'hatch', HE: 'hatchedit', HATCHEDIT: 'hatchedit', BO: 'boundary', BOUNDARY: 'boundary', BPOLY: 'boundary', LE: 'leader', LEADER: 'leader', QLEADER: 'leader',
  RT: 'rtag', ROOMTAG: 'rtag', NORTH: 'north',
  XR: '!xref', XREF: '!xref', XREFS: '!xref', ER: '!xref', EXTERNALREFERENCES: '!xref', XA: '!xattach', XATTACH: '!xattach',
  XCLIP: '!xclip', XC: '!xclip', CROP: 'crop', BCROP: 'crop', LM: '!layerManager', LAYERMANAGER: '!layerManager', LAYMAN: '!layerManager', LAS: '!layerStates', LAYERSTATE: '!layerStates',
  // Since the layer palette: LAYER opens it (as in current industrial 2D drafting products); LA opens it too, LAYERS shows the Layers panel.
  LAYER: '!layerManager', 'LAYER N': '!newLayer', 'LAYER NEW': '!newLayer', '-LAYER N': '!newLayer', CLAYER: '!clayer', LAYISO: '!layiso', LAYUNISO: '!layuniso',
  POL: 'polygon', POLYGON: 'polygon', EL: 'ellipse', ELLIPSE: 'ellipse', REVCLOUD: 'revcloud',
  LAYOFF: '!layoff', LAYFRZ: '!layfrz', LAYLCK: '!laylck', LAYULK: '!layulk', LAYMCUR: '!laymcur', LAYON: '!layon', LAYTHW: '!laythw',
  ALIGN: 'align', ALIGNV: '!alignDevices', SPACE: '!alignDevices', WC: '!wireAll', WIRE: '!wireAll', WIRECIRCUITS: '!wireAll', W1: 'wire', WIREONE: 'wire',
  TAGS: '!wireTags', COV: '!coverage', COVERAGE: '!coverage', REC: 'rect', RECTANG: 'rect', RECTANGLE: 'rect',
  C: 'circle', CIRCLE: 'circle', A: 'arc', ARC: 'arc', T: 'text', DT: 'text', TEXT: 'text', MT: 'mtext', MTEXT: 'mtext', DR: 'draworder', DRAWORDER: 'draworder', TEXTTOFRONT: 'texttofront', PO: 'point', POINT: 'point', DIV: 'divide', DIVIDE: 'divide', ME: 'measure', MEASURE: 'measure', PTYPE: '!pointStyle', DDPTYPE: '!pointStyle', B: '!blockDialog', BLOCK: '!blockDialog', '-BLOCK': 'block', ED: 'textedit', TEXTEDIT: 'textedit', DDEDIT: 'textedit',
  DIM: 'dim', DLI: 'dimlin', E: '!erase', ERASE: '!erase', DEL: '!erase', DELETE: '!erase', RESTOREDWG: '!restoreDwg',
  SAVE: '!save', SAVEDWG: '!saveDwg', DWGOUT: '!saveDwg',
  LA: '!layerManager', LAYERS: '!layers', OSNAP: '!osnap', GRID: '!grid', ORTHO: '!ortho', SNAP: '!snap',
  HELP: '!help', '?': '!help'
};
// Added since: the text and dimension styles (STYLE, DIMSTYLE).
const ADDED: Record<string, string> = {
  // Batch 7: typed names window and command files.
  ALIASEDIT: '!aliasEdit', SCRIPT: '!script', SCR: '!script',
  // Batch 7b: RECORD and STOP write a script file.
  RECORD: '!record', STOP: '!stopRecord',
  // Dimensions panel (v2.273): DIM takes its kind from what is clicked; Aligned has its own tool; DIMLAYER.
  CL: '!copyLevels', COPYLEVELS: '!copyLevels',
  DIMALIGNED: 'dimal', DAL: 'dimal', DIMLAYER: '!dimLayer', QDIM: 'qdim', DIMSPACE: 'dimspace', DIMBREAK: 'dimbreak', DIMTEDIT: 'dimtedit', DIMTED: 'dimtedit',
  ST: '!textStyle', STYLE: '!textStyle', D: '!dimStyle', DST: '!dimStyle', DIMSTY: '!dimStyle', DIMSTYLE: '!dimStyle', TBSAVE: '!tbSave',
  // Right-click menus, phase 1: the tools behind the blank-canvas, command and selection menus.
  P: 'pan', PAN: 'pan', UNDO: '!undo', REDO: '!redo', SELECTALL: '!selectAll', FIND: '!find', FINDREPLACE: '!find', CUTCLIP: '!cutClip', BE: '!bedit', BEDIT: '!bedit', BSAVE: '!bsave', BCLOSE: '!bclose', REFEDIT: '!refedit', REFCLOSE: '!refclose', XCOMPARE: '!xcompare', DETECTROOMS: '!detectRooms', ROOMSW: '!detectRooms', COUNT: '!count', ADDSELECTED: '!addSelected', QM: '!quickMeasure', QUICKMEASURE: '!quickMeasure',
  ISOLATEOBJECTS: '!isolateObjects', ISO: '!isolateObjects', HIDEOBJECTS: '!hideObjects', UNISOLATEOBJECTS: '!unisolateObjects', UNHIDE: '!unisolateObjects',
  // Right-click menus, stage 2: Invert selection and Zoom to selection.
  SELECTINVERT: '!selectInvert', INVERTSELECTION: '!selectInvert', 'Z O': '!zoomSel', 'ZOOM O': '!zoomSel', 'ZOOM OBJECT': '!zoomSel',
  // The File menu and Drafting settings: SAVEAS / DXFOUT open Save As (they were Save DXF), OS opens the Object snap tab
  // (it toggled object snap, as OSNAP and F3 still do).
  SAVEAS: '!saveAs', DXFOUT: '!saveAs', QSAVE: '!save', CLOSEOTHERS: '!closeOthers', EXPORT: '!export', EXPORTPDF: '!exportPdf', PNGOUT: '!pngOut',
  COPYCLIP: '!copyClip', COPYBASE: '!copyBase', PASTECLIP: '!pasteClip', PASTEORIG: '!pasteOrig',
  WBLOCK: '!wblock', W: '!wblock', PUBLISH: '!publish', DS: '!dsettings', DSETTINGS: '!dsettings', SE: '!dsettings', OS: '!osnapSettings',
  POLAR: '!polar', OTRACK: '!otrack', LWT: '!lwt', LWDISPLAY: '!lwt',
  // File → New: a blank drawing.
  NEW: '!new', QNEW: '!new',
  // Linear, continued and baseline dimensions (DLI was the aligned one until then).
  DIMLINEAR: 'dimlin', DCO: 'dimcont', DIMCONTINUE: 'dimcont', DBA: 'dimbase', DIMBASELINE: 'dimbase',
  // Text tools: justify and text height on the texts picked.
  TJ: 'tjust', TJUST: 'tjust', JUSTIFYTEXT: 'tjust', TH: 'th', TXTHEIGHT: 'th', TEXTHEIGHT: 'th',
  TA: 'talign', TALIGN: 'talign', TC: 'tcase', TCASE: 'tcase', TPREFIX: 'tprefix', TPRE: 'tprefix', TSUFFIX: 'tsuffix', TSUF: 'tsuffix',
  TORIENT: 'torient', TOR: 'torient', TCEN: 'tcen', TCENTRE: 'tcen', TCENTER: 'tcen', TCOPY: 'tcopy', TCP: 'tcopy', RTALL: 'rtall', ROOMTAGALL: 'rtall',
  TFRAME: 'tframe', TMASK: 'tmask', TCOUNT: 'tcount', TNUM: 'tcount', KN: 'keynote', KEYNOTE: 'keynote',
  // Batch 3 (2026-12-03): lengths and labels.
  LENSUM: 'lensum', LENTXT: 'lentxt', LABELLEN: 'lentxt', TRAYTAG: 'traytag', LBL: 'lbl', LINELABEL: 'lbl',
  // Batch 4 (2026-12-04): linked device tags.
  DTAG: 'dtag', DEVTAG: 'dtag',
  // Batch 6 (2026-12-06): layer tools, point and angle.
  LAYCUR: 'laycur', COPYTOLAYER: 'copytolayer', LAYMRG: 'laymrg', LAYWALK: 'laywalk', ID: 'idpoint', IDPOINT: 'idpoint', ANGLE: 'angle',
  // Batch 6, part 2: clean-up, text totals, jumps and switch links.
  OVERKILL: 'overkill', TSUM: 'tsum', TXT2MTXT: 'txt2mtxt', JUMP: 'jump', CROSSOVER: 'jump', SWLINK: 'swlink', CONTROL: 'swlink',
  // Batch 5 (2026-12-07): rescale annotation, check text sizes.
  RESCALE: 'rescale', ANNORESCALE: 'rescale', ANNOCHECK: 'annocheck', CHECKTEXT: 'annocheck',
  // Purge (S16): dialog (PU / PURGE) and command-line (-PURGE).
  PU: '!purge', PURGE: '!purge', '-PURGE': 'purge',
  // Project-data CAD tables (DTABLE / TABLEUPDATE).
  DTABLE: 'dtable', DTB: 'dtable', TABLEUPDATE: '!tableUpdate', TBU: '!tableUpdate',
  // Edit polyline, Lengthen and Reverse (S19).
  PE: 'pedit', PEDIT: 'pedit', LEN: 'lengthen', LENGTHEN: 'lengthen', REV: 'reverse', REVERSE: 'reverse',
  // Command aliases (2026-11-14): A and B of the proposal.
  N: '!new', AT: '!attDef', AE: 'attedit', '-I': 'insert', ISOLATE: '!isolateObjects', UNISOLATE: '!unisolateObjects', PT: 'point', RC: 'revcloud',
  BS: '!bsave', BC: '!bclose', '-B': 'block', SA: '!save', EXP: '!export', OR: '!ortho', SN: '!snap', AL: 'align', ALIGNH: '!alignDevices',
  // Infinite construction geometry (2026-11-16): the conventional AutoCAD-compatible names and shortcut.
  XL: 'xline', XLINE: 'xline', RAY: 'ray',
  // Coordinated one-room LV/ELV device template preview.
  RDT: 'roomtemplate', ROOMDEVICES: 'roomtemplate',
  // Level tree: the level's base point, and the level below in grey.
  PLANBASE: 'planbase', LEVELBELOW: '!levelBelow',
  // On-demand, bounded LV containment segment inspector.
  CC: 'containment', CONTAINMENTCHECK: 'containment',
  // Check level: one list of what is missing or over a limit on the level.
  CHK: 'check', CHECKLEVEL: 'check',
  // Multileaders (S12): draw, add and remove a leader, align, collect, and the style.
  MLD: 'mleader', MLEADER: 'mleader', MLEADERADD: 'mleaderadd', MLEADERREMOVE: 'mleaderremove', MLA: 'mleaderalign', MLEADERALIGN: 'mleaderalign', MLC: 'mleadercollect', MLEADERCOLLECT: 'mleadercollect', MLS: '!mleaderStyle', MLEADERSTYLE: '!mleaderStyle', MLEADERLAYER: '!mleaderLayer',
  // Annotate → Markup (v2.398): Mask.
  MASK: 'wipeout', WIPEOUT: 'wipeout', TABLE: 'table', TB: 'table',
  // Annotate → Centre lines (v2.409).
  CENTERMARK: 'centermark', CM: 'centermark', CENTERLINE: 'centerline',
  PLOT: '!plot', PP: '!plot', PRINT: '!plot', OP: '!options', OPTIONS: '!options', UN: '!unitsTab', UNITS: '!unitsTab',
  // F12 and F2 as typed commands (Options → Shortcuts & aliases).
  DYN: '!dyn', DYNMODE: '!dyn', HISTORY: '!history',
  // Step C6: MEASUREGEOM (MEA) and OOPS (OO).
  MEA: 'measuregeom', MEASUREGEOM: 'measuregeom', OO: '!oops', OOPS: '!oops',
  // Object property and linetype scale commands (v2.574).
  COLOR: '!color', COL: '!color', COLOUR: '!color',
  LINETYPE: '!linetype', LT: '!linetype', LTYPE: '!linetype',
  LWEIGHT: '!lweight', LW: '!lweight', LINEWEIGHT: '!lweight',
  LTSCALE: '!ltscale', LTS: '!ltscale',
  // DONUT, BASE and ATTDISP commands.
  DO: 'donut', DONUT: 'donut', BA: 'base', BASE: 'base', ATTDISP: '!attdisp', AD: '!attdisp',
  // Object groups (GROUP, UNGROUP, PICKSTYLE).
  G: 'group', GROUP: 'group', UNGROUP: 'ungroup', PICKSTYLE: '!pickstyle',
  // Block attribute sync and block editor Save As (ATTSYNC, BSAVEAS).
  ATTSYNC: 'attsync', BSAVEAS: '!bsaveas',
  PR: '!properties', PROPS: '!properties', PROPERTIES: '!properties', CH: '!properties', RE: '!regen', REGEN: '!regen', REA: '!regen', REGENALL: '!regen' };
const outcome = (c: string) => { const x = cadCommand(c); return x && ('tool' in x ? x.tool : `!${x.action}`); };

describe('Design CAD typed commands', () => {
  it('resolves every alias to the same tool or action as before, and no others', () => {
    for (const [c, was] of Object.entries({ ...BEFORE, ...ADDED })) expect(outcome(c), c).toBe(was);
    expect(CAD_COMMANDS.flatMap((x) => x.aliases).sort()).toEqual(Object.keys({ ...BEFORE, ...ADDED }).sort());
  });

  it('lists each alias once, upper case', () => {
    const all = CAD_COMMANDS.flatMap((x) => x.aliases);
    expect(new Set(all).size).toBe(all.length);
    for (const a of all) expect(a).toBe(a.toUpperCase());
  });

  it('has DYN, DYNMODE and HISTORY', () => {
    expect(outcome('DYN')).toBe('!dyn');
    expect(outcome('DYNMODE')).toBe('!dyn');
    expect(outcome('HISTORY')).toBe('!history');
  });

  it('is not a command for unknown or lower-case text', () => {
    expect(cadCommand('NOPE')).toBeUndefined();
    expect(cadCommand('line')).toBeUndefined();
  });

  it('shows the same alias beside each edit tool as before', () => {
    const shown = { trim: 'TRIM', extend: 'EX', offset: 'O', fillet: 'F', chamfer: 'CHA', break: 'BR', join: 'J', explode: 'X', mirror: 'MI', scale: 'SC', stretch: 'S', array: 'AR', align: 'AL' } as const;
    for (const [tool, a] of Object.entries(shown)) expect(toolAlias(tool as keyof typeof shown), tool).toBe(a);
  });
});
