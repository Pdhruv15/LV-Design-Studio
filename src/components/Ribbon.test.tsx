import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Ribbon, { CAPTIONS, normaliseCadPanelOrder, orderedCadGroups, placeCadPanel, tabForView, tipOf, viewForTab, type RibbonActions, type RibbonTab } from './Ribbon';

const noop = () => {};
const actions = (over: Partial<RibbonActions> = {}): RibbonActions => ({
  view: 'dashboard', onView: noop, tool: 'select', onTool: noop, boardId: 'MDB-1', selectedFeederId: null, selection: null,
  onAddFeeder: noop, onAddBoard: noop, onBoardProperties: noop, onEditSelected: noop, onDeleteSelected: noop, onExportDss: noop, onSettings: noop,
  onUndo: noop, onRedo: noop, canUndo: false, canRedo: false, onRun: noop, staleCount: 0,
  onNew: noop, onSave: noop, onSaveAs: noop, onAnonymizedSample: noop, onProfile: noop, onChooseFolder: noop, folderLabel: 'Folder: Projects',
  dirty: false, recent: [{ file: 'a.lvds', name: 'Villa', when: 'today' }], onOpenRecent: noop, dbIssues: 0, inboxCount: 0,
  onBom: noop, hasPriceList: false, stage: 'detailed', nextStage: 'ifc', ifcIssued: false, onAdvanceStage: noop, route: 'from-ifc', onRoute: noop, onConceptReport: noop,
  ...over
});
const render = (tab: RibbonTab, over: Partial<RibbonActions> = {}) => renderToStaticMarkup(<Ribbon tab={tab} onTab={noop} a={actions(over)} />);
const TABS = Object.keys(CAPTIONS) as RibbonTab[];

describe('Ribbon', () => {
  it('puts Project first, then the everyday work, one Stages tab, what comes out, and Standards at the far end', () => {
    const html = render('sld');
    const order = [...html.matchAll(/id="ribbon-tab-(\w+)"/g)].map((m) => m[1]);
    expect(order).toEqual(['home', 'schedule', 'sld', 'mv', 'cad', 'sheets', 'spec', 'stages', 'reports', 'cost', 'standards']);
    // Dividers between the kinds of tab, and Standards pushed to the far end.
    expect(html.split('class="tab-sep"').length - 1).toBe(3);
    expect(html).toMatch(/id="ribbon-tab-cost".*?<span class="sp"><\/span><button id="ribbon-tab-standards"/s);
    expect(html).toContain('Add load');
    expect(render('schedule')).toContain('Load schedule');
    expect(render('schedule')).toContain('Add load');
  });

  it('Project tab: File, This project, Set up, then You and this computer; the SLD and Design CAD are on their own tabs only', () => {
    const names = [...render('home').matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(names).toEqual(expect.arrayContaining(['New', 'Open', 'Save', 'Undo', 'Redo', 'Overview', 'Run', 'Project settings', 'Building', 'Title block', 'Parameters', 'Profile', 'Projects folder', 'Help']));
    for (const gone of ['SLD', 'Design CAD', 'Save as', 'Share sample']) expect(names, gone).not.toContain(gone);
    expect(CAPTIONS.home).toEqual(['File', 'This project', 'Set up', 'You and this computer']);
  });

  it('opens the Load schedule from its own tab and Overview from Project, with no second button on SLD, Documents or Concept', () => {
    const buttons = (tab: RibbonTab) => [...render(tab).matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(buttons('schedule')).toContain('Load schedule');
    for (const tab of ['sld', 'reports'] as const) { expect(buttons(tab), tab).not.toContain('Schedule'); expect(buttons(tab), tab).not.toContain('Load schedule'); }
    expect(buttons('reports')).toEqual(expect.arrayContaining(['Cable schedule', 'Cable trays', 'Equipment']));
    expect(buttons('home')).toContain('Overview');
    expect(buttons('concept')).not.toContain('Overview');
  });

  it('shows the four stages as sub-tabs of Stages, numbered in order, and no others', () => {
    const subTabs = (html: string) => [...(/role="tablist" aria-label="Stages">(.*?)<\/div>/s.exec(html)?.[1] ?? '').matchAll(/id="ribbon-tab-(\w+)"/g)].map((m) => m[1]);
    for (const stage of ['concept', 'schematic', 'detailed', 'issue'] as const) {
      const html = render(stage);
      expect(subTabs(html), stage).toEqual(['concept', 'schematic', 'detailed', 'issue']);
      expect(html, stage).toMatch(/id="ribbon-tab-stages"[^>]*aria-selected="true"/);
      expect(html, stage).toMatch(new RegExp(`id="ribbon-tab-${stage}"[^>]*aria-selected="true"`));
    }
    expect(render('detailed')).toMatch(/>1 Concept<.*>2 Schematic<.*>3 Detailed design<.*>4 Tender and IFC</s);
    for (const tab of ['home', 'schedule', 'sld', 'reports', 'cost', 'standards'] as const) expect(render(tab), tab).not.toContain('ribbon-subtabs');
    expect(render('cad')).not.toContain('aria-label="Stages"'); // Design CAD keeps its own sub-tabs
    expect(render('sld')).toMatch(/id="ribbon-tab-stages"[^>]*aria-selected="false"/);
  });

  it('gives Detailed design only its own tools; the SLD tools and More are on the SLD tab', () => {
    const detailed = render('detailed');
    for (const label of ['Run', 'Selection', 'Voltage drop', 'Earthing', 'Protection', 'Issue detailed']) expect(detailed, label).toContain(`>${label}<`);
    for (const label of ['SLD', 'Sheets', 'Select', 'Pan', 'Boards', 'Board', 'Enclosure', 'Add load', 'Edit', 'Delete', 'More']) expect(detailed, label).not.toContain(`<span>${label}</span>`);
    expect(detailed).not.toContain('ribbon-selected');
    const sld = render('sld');
    for (const label of ['Run', 'SLD', 'Sheets', 'Select', 'Pan', 'Boards', 'Board', 'Add load', 'Edit', 'Delete', 'More']) expect(sld, label).toContain(`<span>${label}</span>`);
    expect(sld).not.toContain('<span>Enclosure</span>'); // on the Load schedule tab
    expect(sld).toContain('ribbon-selected');
  });

  it('captions every group on every tab', () => {
    for (const tab of TABS) {
      const html = render(tab);
      const groups = (html.match(/class="ribbon-group( more)?"/g) ?? []).length;
      const captions = (html.match(/class="ribbon-caption( ribbon-caption-more)?"/g) ?? []).length; // a caption, or its ▾ of more tools
      expect(captions, tab).toBe(groups);
    }
  });

  it('uses icons, not Unicode glyphs, in its chrome', () => {
    for (const tab of TABS) expect(render(tab, { dirty: true, dbIssues: 2 }), tab).not.toMatch(/[▾●⚠✕✓▶]/);
  });

  it('shows unsaved changes and database issues in words', () => {
    expect(render('home', { dirty: true })).toContain('unsaved');
    expect(render('standards', { dbIssues: 2 })).toContain('2 to check');
  });

  it('has ELV systems and the inbox on the Schematic tab, with what is waiting in words', () => {
    const html = render('schematic', { inboxCount: 1 });
    expect(html).toContain('ELV systems');
    expect(html).toContain('1 to review');
    expect(render('schematic')).not.toContain('to review');
  });

  it('marks the current design stage with a badge, separate from the tab selected', () => {
    const html = render('home', { stage: 'schematic' });
    expect(html.split('class="stage-now"').length - 1).toBe(1);
    expect(html).toMatch(/id="ribbon-tab-stages"[^>]*aria-selected="false"[^>]*>.*?class="stage-now"/);
    expect(html).toMatch(/id="ribbon-tab-home"[^>]*aria-selected="true"/);
    // On a stage: on Stages and on the project's stage, whichever stage is showing.
    const other = render('concept', { stage: 'schematic' });
    expect(other.split('class="stage-now"').length - 1).toBe(2);
    expect(other).toMatch(/id="ribbon-tab-schematic"[^>]*aria-selected="false"[^>]*>2 Schematic<span class="stage-now"/);
    expect(other).toMatch(/id="ribbon-tab-concept"[^>]*aria-selected="true"[^>]*>1 Concept<\/button>/);
    // Tender and IFC are one sub-tab.
    for (const stage of ['tender', 'ifc'] as const) expect(render('issue', { stage }), stage).toMatch(/>4 Tender and IFC<span class="stage-now"/);
  });

  it('links the tabs to the tools they show', () => {
    expect(render('home').split('aria-controls="ribbon-tools"').length - 1).toBe(11);
    const html = render('detailed');
    expect(html.split('aria-controls="ribbon-tools"').length - 1).toBe(15); // with the four stages
    expect(html).toContain('id="ribbon-tools"');
    expect(html).toContain('aria-label="3 Detailed design tools"');
  });

  /** Design CAD's actions with a drawing open (or not), every action a no-op. */
  const cad = (over: Partial<NonNullable<RibbonActions['cad']>> = {}) => ({ hasDrawing: true, file: { plans: [], level: 'Ground', levelTitle: '', levels: [], unit: 'mm', unitTitle: '', units: [] }, onCopyLevels: () => {}, ...over }) as unknown as RibbonActions['cad'];
  const subTabs = (html: string) => [...(/role="tablist" aria-label="Design CAD">(.*?)<\/div>/s.exec(html)?.[1] ?? '').matchAll(/role="tab"[^>]*>([^<]+)</g)].map((m) => m[1]);
  const groupsOf = (html: string) => [...html.matchAll(/role="group" aria-label="([^"]+)"/g)].map((m) => m[1]);

  it('opens Design CAD on LVCAD, its panels in the order the user chose, Annotate beside it, with File beside the sub-tabs', () => {
    const html = render('cad', { view: 'cad', cad: cad() });
    expect(subTabs(html)).toEqual(['LVCAD', 'Annotate', 'Electrical, ELV &amp; sheets', 'Output']);
    expect(html).toMatch(/id="ribbon-cad-drafting"[^>]*aria-selected="true"/);
    expect(groupsOf(html)).toEqual(['Draw', 'Modify', 'Blocks', 'Layers', 'Properties', 'Measure and view']);
    // With labels every tool is named and needs about twice the room: the panels take five sub-tabs.
    const all = render('cad', { view: 'cad', cad: cad({ labels: true }) });
    expect(subTabs(all)).toEqual(['LVCAD', 'Annotate', 'Layers &amp; properties', 'Electrical &amp; ELV', 'Sheets', 'Layout', 'Output']);
    expect(groupsOf(all)).toEqual(['Draw', 'Modify', 'Blocks']);
    expect(html).toContain('title="Open, save and close drawings; the level and units of the drawing"'); // File, a menu
    expect(html).toMatch(/aria-haspopup="menu" aria-expanded="false" title="Open, save and close drawings/);
    expect(html).toContain('Show labels');
    expect(render('home')).not.toContain('ribbon-subtabs');
  });

  it('keeps a saved CAD panel order valid when panels are missing, added or on another sub-tab', () => {
    const saved = normaliseCadPanelOrder(['layers', 'draw', 'layers', 'removed-panel']);
    expect(saved.slice(0, 4)).toEqual(['layers', 'draw', 'modify', 'annotate']);
    expect(orderedCadGroups([0, 1, 3, 4, 5, 6], saved)).toEqual([4, 0, 1, 3, 5, 6]);
    const moved = placeCadPanel(undefined, 4, 3, false); // Layers before Blocks, without losing panels on other sub-tabs
    expect(orderedCadGroups([0, 1, 3, 4, 5, 6], moved)).toEqual([0, 1, 4, 3, 5, 6]);
    expect(moved).toHaveLength(CAPTIONS.cad.length);
  });

  it('puts the Level panel right after Devices in an order saved without it', () => {
    expect(normaliseCadPanelOrder().slice(12, 15)).toEqual(['devices', 'level', 'edit-devices']);
    const full = normaliseCadPanelOrder().filter((id) => id !== 'level'), moved = ['wiring', ...full.filter((id) => id !== 'wiring')]; // a saved order from before Level
    const next = normaliseCadPanelOrder(moved);
    expect(next[next.indexOf('devices') + 1]).toBe('level');
    expect(next).toHaveLength(CAPTIONS.cad.length);
    expect(normaliseCadPanelOrder(['layers', 'draw']).slice(2, 4)).toEqual(['modify', 'annotate']); // neither panel saved: the app's order
  });

  it('puts the Tags panel right after Leaders, Markup after it, in an order saved before Tags (v2.385)', () => {
    expect(normaliseCadPanelOrder().slice(-6)).toEqual(['dimensions', 'centre-lines', 'leaders', 'tags', 'tables', 'drawn-markup']);
    expect(CAPTIONS.cad.slice(-6)).toEqual(['Dimensions', 'Centre lines', 'Leaders', 'Tags', 'Tables', 'Markup']);
    const before = normaliseCadPanelOrder().filter((id) => id !== 'tags'), moved = ['drawn-markup', 'leaders', ...before.filter((id) => id !== 'drawn-markup' && id !== 'leaders')];
    const next = normaliseCadPanelOrder(moved);
    expect(next.slice(0, 3)).toEqual(['drawn-markup', 'leaders', 'tags']);
    expect(next).toHaveLength(CAPTIONS.cad.length);
    // Centre lines (v2.409): right after Dimensions in an order saved before it.
    const noCentre = normaliseCadPanelOrder(['leaders', 'dimensions'].concat(normaliseCadPanelOrder().filter((id) => id !== 'centre-lines' && id !== 'leaders' && id !== 'dimensions')));
    expect(noCentre.slice(0, 3)).toEqual(['leaders', 'dimensions', 'centre-lines']);
    // Tables (v2.416): right after Tags in an order saved before it.
    const noTables = normaliseCadPanelOrder(['tags', 'drawn-markup'].concat(normaliseCadPanelOrder().filter((id) => id !== 'tables' && id !== 'tags' && id !== 'drawn-markup')));
    expect(noTables.slice(0, 3)).toEqual(['tags', 'tables', 'drawn-markup']);
  });

  it('names the main tools under their icons and, on Drafting, the small ones beside theirs; Show labels names them all', () => {
    const shown = render('cad', { view: 'cad', cad: cad() });
    expect(shown).toContain('class="ribbon cad-named small-named"');
    expect(shown).toMatch(/aria-label="Line"[^>]*>.*?<span>Line<\/span>/s); // a main tool: its name under it
    expect(shown).toContain('aria-label="Offset"');
    expect(shown).toContain('<span>Offset</span>'); // a small tool on Drafting: its name beside its icon
    expect(shown).not.toContain('title="Line (L)'); // the tooltip is the app's own, not the browser's
    const all = render('cad', { view: 'cad', cad: cad({ labels: true }) });
    expect(all).toContain('<span>Line</span>');
    expect(all).toContain('<span>Offset</span>');
    expect(all).toContain('title="Line (L): click points');
    expect(all).not.toContain('cad-named');
    expect(all).toMatch(/<label class="ribbon-labels"[^>]*><input type="checkbox"[^>]*checked=""/);
    expect(render('sld')).toContain('<span>Add load</span>'); // the other tabs keep their names
  });

  it('lays Modify out in three rows, column by column, Layers under its current layer list, Match beside its lists', () => {
    const html = render('cad', { view: 'cad', cad: cad({ info: { blocks: [], layers: [{ name: 'E-LIGHTING', color: '#ff0000', on: true, freeze: false, lock: false }], current: 'E-LIGHTING', picked: 0, props: { lw: 0.35 } } }) });
    const panel = (name: string) => new RegExp(`aria-label="${name}"[^>]*>(.*?)</div><(?:div|button) class="ribbon-caption`, 's').exec(html)?.[1] ?? '';
    const cols = (body: string) => [...body.matchAll(/class="ribbon-stack">(.*?)<\/div>/gs)].map((m) => [...m[1].matchAll(/aria-label="([^"]+)"/g)].map((x) => x[1]).filter((n) => !n.endsWith('more options')));
    expect(cols(panel('Modify'))).toEqual([['Move', 'Copy', 'Stretch'], ['Rotate', 'Mirror', 'Scale'], ['Trim', 'Extend', 'Break'], ['Fillet', 'Chamfer', 'Join'], ['Offset', 'Array', 'Explode'], ['Erase']]);
    expect(cols(panel('Layers'))).toEqual([['Off', 'All on'], ['Freeze', 'Thaw all'], ['Lock', 'Unlock'], ['Isolate', 'Unisolate', 'Make current']]);
    expect(panel('Layers')).toMatch(/class="ribbon-layer".*?background:#ff0000.*?<span class="nm">E-LIGHTING<\/span>/s);
    expect(panel('Properties')).toContain('aria-label="Colour of new objects"');
    expect(panel('Properties')).toMatch(/aria-label="Lineweight of new objects"[^>]*>.*?<option value="0.35" selected="">0.35 mm<\/option>/s);
    expect(html).toMatch(/class="ribbon-launch"[^>]*aria-label="Properties palette"/);
    expect(html).toMatch(/class="ribbon-caption ribbon-caption-more" title="More modify tools: Quick select…, Draw order"/);
    expect(html).toMatch(/title="More layers tools: Layer roles, New layer, Layers panel"/);
  });

  it('sheets on the SLD tab keep the tab: Canvas and the sheet tools, no Design CAD sub-tabs or File menu', () => {
    const sheets = { tab: 'sheets', open: false, onTab: noop } as RibbonActions['sheets'];
    const html = render('sld', { view: 'drawings', cad: cad(), sheets });
    expect(groupsOf(html)).toEqual(['Canvas', 'Sheet set', 'Markup', 'On panels', 'Sheet', 'Publish']);
    expect(html).toMatch(/id="ribbon-tab-sld"[^>]*aria-selected="true"/);
    expect(html).not.toContain('id="ribbon-cad-elec"');
    expect(html).not.toContain('Show labels');
    for (const label of ['SLD', 'Sheets', 'All sheets', 'SLD layout']) expect(html, label).toContain(`aria-label="${label}"`);
    // The SLD page itself keeps the SLD tab's own tools.
    expect(groupsOf(render('sld', { view: 'design', cad: cad(), sheets }))).toContain('Boards');
  });

  it('tabForView keeps the tab the sheets are opened from; Design CAD lists the plan sheets', () => {
    expect(tabForView('drawings', 'sld')).toBe('sld');
    expect(tabForView('drawing-register', 'schematic')).toBe('sld'); // the SLD's sheets are on the SLD tab
    expect(tabForView('drawings', 'cad')).toBe('cad');
    expect(tabForView('drawings', 'reports')).toBe('cad'); // from Documents: Design CAD's plan sheets
    expect(viewForTab('cad', 'drawings')).toBe('drawings');
    expect(viewForTab('sld', 'cable-schedule')).toBe('design');
  });

  it('on the sheets pages shows every sheet tool on the sheets\' sub-tab; with labels, Annotate has the markup', () => {
    const sheets = { tab: 'layout', open: false, onTab: noop } as RibbonActions['sheets'];
    const html = render('cad', { view: 'drawings', cad: cad(), sheets });
    expect(html).toMatch(/id="ribbon-cad-elec"[^>]*aria-selected="true"/);
    expect(groupsOf(html)).toEqual(['Markup', 'On panels', 'Sheet', 'Sheet set']);
    for (const label of ['All sheets', 'Title block', 'Issues']) expect(html, label).toContain(`aria-label="${label}"`);
    expect(html).not.toContain('aria-label="SLD layout"'); // the SLD layout belongs to the SLD tab
    // With labels LVCAD has no sheet tools, so a sheets page opens on Sheets (the markup is on Annotate, RibbonDraw.test).
    const all = render('cad', { view: 'drawings', cad: cad({ labels: true }), sheets });
    expect(all).toMatch(/id="ribbon-cad-sheets"[^>]*aria-selected="true"/);
    expect(groupsOf(all)).toEqual(['Sheet', 'Sheet set']); // the sheet's view and the sheet set; Output plot and export
  });

  it('opens the sheets from the SLD tab, not from Schematic', () => {
    expect(render('sld')).toContain('opened here on this tab');
    expect(render('schematic')).not.toContain('opened here on this tab');
  });

  it('has Design CAD on its own tab, not on Concept', () => {
    expect(render('concept')).toContain('<span>Load assessment</span>');
    expect(render('concept')).not.toContain('<span>Design CAD</span>');
  });

  it('gives an icon-only tool a tooltip: its name and command in bold, then what it does', () => {
    expect(tipOf({ label: 'Offset', cmd: 'O', title: 'Offset (O): the distance on the right, click the object' })).toEqual({ head: 'Offset (O)', text: 'The distance on the right, click the object' });
    expect(tipOf({ label: 'Layer palette', cmd: 'LM', title: 'Layer palette (LM), docked beside the drawing' })).toEqual({ head: 'Layer palette (LM)', text: 'Docked beside the drawing' });
    expect(tipOf({ label: 'Erase', cmd: 'E', title: 'Erase the selected object (E or Delete)' })).toEqual({ head: 'Erase (E)', text: 'Erase the selected object (E or Delete)' });
    expect(tipOf({ label: 'Add device', cmd: 'DEV', title: 'Add device (DEV): place a device, then click', disabled: true, why: 'open a drawing first' })).toEqual({ head: 'Add device (DEV)', text: 'Not available: open a drawing first. Place a device, then click' });
    expect(tipOf({ label: 'Add device', title: 'Place a device', why: 'open a drawing first' }).text).toBe('Place a device'); // not greyed: no reason said
    expect(tipOf({ label: 'Colour', title: 'Colour of new markups', sub: 'Black' })).toEqual({ head: 'Colour · Black', text: 'Colour of new markups' });
  });
});

