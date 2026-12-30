/** What each release added, in plain words, for the What's new window shown once after an update (and from Help).
 * `npm run release:prepare` adds the new version at the top of RELEASES from the notes in release-notes/, one line per feature. */
import { SEEN_KEY } from './whatsNewSeen';

export { markSeen } from './whatsNewSeen';

export type WhatsNewAction = 'cad' | 'sheets' | 'floor-plan' | 'floor-plan-lengths' | 'floor-plan-trays' | 'floor-plan-boards';

export interface WhatsNewItem {
  title: string;
  text: string;
  /** What the item's button opens; no button without one. */
  action?: WhatsNewAction;
  actionLabel?: string;
}

export interface Release { version: string; date: string; items: WhatsNewItem[] }

export const RELEASES: Release[] = [
  {
    version: '2.721', date: '2026-12-30',
    items: [
      { title: 'Specification: better tables', text: 'Click a table to edit it: drag a column edge to set its width, pick cells with Shift+click or by dragging, then align them, make them bold, or merge and split them. Note row adds a note at the foot of the table. The page, the PDF and the Word file all follow.' },
      { title: 'Specification: wide tables on a landscape page', text: 'Landscape page on the Insert tab puts a table, or a live schedule such as the cable schedule, on its own landscape page. The rest of the specification stays portrait.' }
    ]
  },
  {
    version: '2.720', date: '2026-12-29',
    items: [
      { title: 'Building information in tabs', text: 'Levels show with the roof at the top beside a section sketch. Rooms, flats, room types and checks each have their own tab, and Checks shows how many items need a look.' },
      { title: 'Building types', text: 'Choose villa, tower, school, warehouse and others to start with the usual levels and room types, or add your own with + New type. Your types are kept in BuildingTypes.xlsx for every project.' },
      { title: 'Busbar riser to basements calculated correctly', text: 'A busbar feeding floors below its panel now takes their real depth, with the run going down apart from the run going up. Voltage drop, fault level, earth loop and busbar length change for these risers: check any figures already issued.' },
      { title: 'Fault at the end of a busbar tap-off cable corrected', text: 'For a panel fed from a busbar riser, the busway up to the tap-off was counted twice, so the fault at the end of its cable was too low. It now equals the fault level of the panel: check any figures already issued.' },
      { title: 'Sheets: Check sheet', text: 'On the Electrical tab of Sheets, for a sheet linked to a DB: lists the circuits that fail or need a check, the phase imbalance and missing data. Click a line to go to its cell, or step with Next problem and Next board.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'SLD sheets issued before take the new layout', text: 'Sheets you had already issued now use the same layouts as new sheets: separate boards, a DB with one way as a symbol, the busbar riser going up, and a long busbar in rows. Each sheet that draws differently is listed in the drawing checks and asks for a new revision, like a design change. If you drew markups on such a sheet, check that they are still in place. To keep the boards of a sheet joined, set Boards to “Joined by their feeders” on that sheet.' },
      { title: 'Cleaner demand factors in the space plan', text: 'A demand factor taken from the load assessment now shows as 0.7, not 0.6999999999999998.' },
      { title: 'Substation area form: notes reworded, space for the undertaking', text: 'The notes on the form say the same requirements in our own words. The undertaking is now an empty box for the wording of the authority’s current form.' },
      { title: 'Short circuit on single-phase circuits counts the upstream neutral', text: 'A fault at the end of a 2-core circuit now counts the neutral of every cable back to the transformer, not only its own. These fault currents become lower, typically by 6 to 9 %, and the short circuit report shows one value for each fault: check any figures already issued.' }
    ]
  },
  {
    version: '2.719', date: '2026-12-28',
    items: [
      { title: 'Fence, polygon, previous and last selection', text: 'At any Select objects prompt, type F for a fence, WP or CP for a window or crossing polygon, P for the previous selection or L for the last drawn object.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.718', date: '2026-12-28',
    items: [
      { title: 'OVERKILL cleans up arcs too', text: 'OVERKILL now removes duplicate arcs and arcs lying on a circle, merges overlapping or touching arcs, and handles curved polyline segments.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.717', date: '2026-12-28',
    items: [
      { title: 'Sheets: Compare with project', text: 'The new Review tab lists every value you typed beside the project value, with what it does to the circuit. Tick the lines to apply or discard. A typed length or load is now checked before you apply it too.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.716', date: '2026-12-28',
    items: [
      { title: 'Overview in three columns, like the start screen', text: 'The design stage and its checklist are at the left, the next step, figures and To do in the middle, and the status and load charts at the right. Scope and deliverables, Project folder and More figures open from buttons under To do.' }
    ]
  },
  {
    version: '2.715', date: '2026-12-28',
    items: [
      { title: 'MV mesh: cable links between any two RMUs', text: 'Enter a mesh fed from two or more intakes as a list of links (Grid & generators, MV LINKS; it appears once an RMU has a breaker way V, such as VVT). The app gives the current in every link, the worst with one link or one intake out, the voltage and the maximum and minimum fault level at every RMU, and checks RMU and intake switchboard ratings.' },
      { title: 'LV studies behind a mesh RMU', text: 'Fault levels, earth faults and breaker checks use the mesh level at that RMU, maximum and minimum. The system diagram draws the mesh, and a sample is in docs/samples/mv-networks (06-mesh).' }
    ]
  },
  {
    version: '2.714', date: '2026-12-28',
    items: [
      { title: 'Busbar riser drawing: busbar and cable feeders on typical floors', text: 'In a building of more than 14 floors, the floors fed by busbar and the floors fed by cable from the same panel are now counted apart, and a floor with another cable size or board rating has its own symbol. Before, the cable feeders of typical floors could be left out and their floors counted on the busbar, and board names were drawn over each other. Check Busbar riser sheets of tall buildings already issued.' },
      { title: 'Riser drawings: a busbar to the basements', text: 'On the Busbar riser and Individual feeders drawings, a busbar that goes down, or both up and down, now joins its panel and every tap-off. The load box of a riser no longer covers a cable-fed board above it.' }
    ]
  },
  {
    version: '2.713', date: '2026-12-28',
    items: [
      { title: 'Specification settings in one panel', text: 'On the Specification tab, choose a topic at the left: document, cover and contents, page, header and footer, styles or design parameters. The pages at the right show each change as you make it. Header and footer boxes now show the names of their fields, with Insert field to add more.' }
    ]
  },
  {
    version: '2.712', date: '2026-12-28',
    items: [
      { title: 'Dimensions saved as real dimensions', text: 'DWG and DXF files now carry dimensions drawn in Design CAD as dimension objects, not loose lines and text. Arc length and jogged radius stay as lines.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.711', date: '2026-12-28',
    items: [
      { title: 'Copy and reference for Rotate and Scale, Break on circles', text: 'ROTATE and SCALE now offer Copy and Reference at their prompt. BREAK also works on drawn circles and arcs.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.710', date: '2026-12-28',
    items: [
      { title: 'Revision cloud from an object, and reversed arcs', text: 'REVCLOUD can turn a drawn rectangle, closed polyline, circle or ellipse into a revision cloud (Object), and asks whether to reverse the arcs inward.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.709', date: '2026-12-28',
    items: [
      { title: 'Standby transformer on the main LV panel', text: 'Right-click a transformer on the SLD, Add, Standby transformer. It has no board of its own: it stands in the same panel with a normally open, interlocked breaker to each busbar section, and is counted in the BOQ, the RMU and the transformer schedule. Click it to change its size or remove it. Scenario, Transformer of … failed shows it feeding the section, with its load.' }
    ]
  },
  {
    version: '2.708', date: '2026-12-28',
    items: [
      { title: 'More snaps on the objects you draw', text: 'Objects drawn in Design CAD now snap at arc middles, quadrants, intersections, perpendicular and nearest points, following your object snap settings.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.707', date: '2026-12-27',
    items: [
      { title: 'Specification: document styles', text: 'Document styles on the Specification tab sets the font, text size, line spacing, section title, clause headings, number column and table heading, with a sample beside them. The PDF and the Word file both follow. Save the look as your office style and choose it in any project. A specification without a style prints as before.' }
    ]
  },
  {
    version: '2.706', date: '2026-12-28',
    items: [
      { title: 'Leaders, tables and wipeouts of opened drawings', text: 'A DWG or DXF now shows its leaders, multileaders, tables and wipeout outlines. They are shown only; saving keeps the originals as they were.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.705', date: '2026-12-27',
    items: [
      { title: 'Update block attributes and save a block as new', text: 'ATTSYNC brings every placed copy of a block up to its current attribute definitions and keeps the typed values. In the block editor, BSAVEAS saves the objects as a new block and leaves the original as it was.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.704', date: '2026-12-27',
    items: [
      { title: 'System diagram: slimmer symbols and a dotted panel frame', text: 'Every SLD sheet now has the look of the busbar riser sheet: thin lines, smaller load and board symbols, a dotted frame round each panel, and the transformer as large as the generator. A busbar riser on a joined SLD is drawn as slim trunking with its tap-off units.' },
      { title: 'Incomer trips and meters as symbols', text: 'OC, SC, EF, the check meter and the power meter of a main panel incomer are drawn as symbols on its CT line, not as text. The riser diagrams take their transformer, generator and changeover switch from the same symbol library.' }
    ]
  },
  {
    version: '2.703', date: '2026-12-27',
    items: [
      { title: 'MV switchboard rating counts the coupler closed', text: 'With the coupler open and a source on section B, the switchboard rating is now also checked at the fault level with the coupler closed, and the design report lists those cases. A switchboard that passed before can now show an error.' }
    ]
  },
  {
    version: '2.702', date: '2026-12-27',
    items: [
      { title: 'System diagram: Incomer details on or off', text: 'One switch beside Values on the SLD ribbon, also in Drawings, Drawing style: ammeters, lamps, protection, check meter, power meter, voltmeter and surge device at the main panel incomers. Off leaves the breaker with its rating and setting, and the interlock, on the screen, the sheets and the PDF. The BOQ keeps counting what the panel has. Issued sheets keep the setting they were issued with.' },
      { title: 'Panels: choose what each incomer shows', text: 'A panel\'s On the SLD group has a tick for each item, with the CT ratio, the surge device type and the breaker setting beside theirs. The ammeters, voltmeter and lamps are now separate ticks, and the BOQ counts each on its own.' }
    ]
  },
  {
    version: '2.701', date: '2026-12-27',
    items: [
      { title: 'A new start screen', text: 'Recent projects are at the left, with a pin to keep one at the top, a search, and a list or card layout. Continue, New project, Open project and the sample are in the middle. The full project list, with archive and trash, is behind All projects.' },
      { title: 'Start screen: quick studies and tools in one press', text: 'Short circuit, Voltage drop and Motor starting each open the quick study on that study. Quick calcs, Design CAD and Database open from there too; Design CAD starts a blank project when none is open.' },
      { title: 'Start screen: drop a file to open it', text: 'Drop a project (.lvds), or a DWG / DXF floor plan, anywhere on the start screen. A plan opens in Design CAD.' }
    ]
  },
  {
    version: '2.700', date: '2026-12-27',
    items: [
      { title: 'Specification and Sheets: the full width of the window', text: 'The Panels list is no longer shown beside these two pages, which do not use it. It is back, with the same board picked, on the pages that work on a board.' }
    ]
  },
  {
    version: '2.699', date: '2026-12-27',
    items: [
      { title: 'System diagram: the bus coupler has a section of its own', text: 'Main boards joined by a bus coupler stand in one plain dashed frame, and the coupler has its own section in it with a dashed line on each side. Each board’s MET is at the left end of its section, with its earth pits under the frame. Test links are numbered through the panel.' }
    ]
  },
  {
    version: '2.698', date: '2026-12-27',
    items: [
      { title: 'Design CAD: layer settings are saved', text: 'Save and WBLOCK now write your layer colour, linetype, lineweight, off, frozen, locked and no-plot settings to DXF / DWG.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.697', date: '2026-12-27',
    items: [
      { title: 'Design CAD: a new plan revision keeps your work', text: "Replacing a level's plan now moves your blocks, layouts, references and plan units to the new drawing.", action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.696', date: '2026-12-27',
    items: [
      { title: 'Design CAD: STRETCH and OFFSET layers', text: 'STRETCH no longer moves objects on locked or hidden layers. OFFSET with Layer = Current uses the current layer.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.694', date: '2026-12-27',
    items: [
      { title: 'Specification: design parameters', text: 'Design parameters on the Specification tab keeps the values you set once, such as the outdoor temperature, with their units. Put one in a clause from Insert field on the Insert tab: every clause that uses it follows when the value changes. The voltage, frequency, ambient temperature and other values of the project are listed beside them and stay read only. A parameter with no value prints DATA REQUIRED.' }
    ]
  },
  {
    version: '2.693', date: '2026-12-27',
    items: [
      { title: 'RMU rating: section A counts the coupler closed', text: 'With the MV switchboard coupler open, the RMUs on section A are now checked at the fault level with the coupler closed, as those on section B are. An RMU that passed before can now show an error.' }
    ]
  },
  {
    version: '2.692', date: '2026-12-27',
    items: [
      { title: 'System diagram: the generator stands beside the mains', text: 'On a board with interlocked mains and generator breakers, the generator incomer stands next to the mains incomer with the interlock between them, instead of at the far end of the busbar. The busbar runs the full width of its panel.' },
      { title: 'SLD sheets: more room between rows of boards', text: 'Boards drawn below the one that feeds them stand clear of its loads and results.' },
      { title: 'SLD sheets: fire-rated ways to emergency boards', text: 'A way to an emergency board drawn elsewhere prints its fire-rated cable. It printed as an ordinary cable when the cable type was on automatic.' }
    ]
  },
  {
    version: '2.691', date: '2026-12-27',
    items: [
      { title: 'System diagram: main boards with a bus coupler are one panel', text: 'Main boards side by side with a bus coupler between them share one dashed frame, with the coupler and its label inside it. Their earth pits stay outside the frame.' },
      { title: 'System diagram: clearer earth pits and RMU tag', text: 'The heading over a main board’s earth pits no longer runs into the panel’s name box. With three transformers on one RMU, its tag stands over the middle one, whose cable drops straight down, and there is more room under the tag for the cables to turn.' }
    ]
  },
  {
    version: '2.690', date: '2026-12-27',
    items: [
      { title: 'SLD sheets: a long busbar goes on in a second row', text: 'The sheet of one board whose ways do not fit its paper in one row (A3 on Auto) draws the busbar in rows, joined by a dashed link that names the ways it goes on to. Its supply stands on the centre of the busbar. Boards that fit keep one row, and sheets already issued keep their drawing.' },
      { title: 'System diagram: a new ATS symbol', text: 'Two switches with a mechanical interlock in a dotted box, marked NORMAL SUPPLY and EMERGENCY SUPPLY in full. It comes from the symbol library, so every SLD and legend shows it.' },
      { title: 'System diagram: larger generator', text: 'The generator is drawn at the size of a source, and on a board fed from another sheet it stands level with the feed flag. The black block behind the ATS on printed sheets is gone.' }
    ]
  },
  {
    version: '2.686', date: '2026-12-27',
    items: [
      { title: 'Design CAD: block attributes are saved', text: 'Save and WBLOCK now write the attribute values of inserted blocks, turned with the block.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.682', date: '2026-12-27',
    items: [
      { title: 'Design CAD: Group and Ungroup', text: 'G groups drawn objects so that picking one picks them all; UNGROUP releases them. PICKSTYLE 0 picks a single member. Groups are saved in the project and in DXF / DWG.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.681', date: '2026-12-27',
    items: [
      { title: 'SLD sheets: a busbar riser goes up through the floors', text: 'The sheet of a panel that feeds a busbar riser has the panel at the foot and the riser going up from it, floor by floor, with levels, fire barriers, tap-off units and floor boards. When the height is used it goes on in the next column, joined by a dashed link. About 20 floors fit on A3 and 30 on A2. The devices come from the symbol library. A sheet that also draws another board in full, and sheets issued before, keep their drawing.' },
      { title: 'SLD sheets: riser load beside the drawing', text: 'The side column of a busbar riser sheet lists its connected load, diversity, maximum demand, current and busway loading.' }
    ]
  },
  {
    version: '2.680', date: '2026-12-27',
    items: [
      { title: 'Specification: clause references', text: 'The References tab beside Sections, or Clause reference on the Insert tab, puts in “clause 4.2.1”, “Table 1” or “section 4”, and the number follows when clauses move, on the page, in the PDF and in the Word file. Find the clause by its number or words. If the clause is deleted or its section is not included, the place prints REFERENCE REQUIRED and Check specification lists it. Export Word and Export PDF are now on the File, Specification and Review tabs only.' }
    ]
  },
  {
    version: '2.679', date: '2026-12-27',
    items: [
      { title: 'System diagram: one RMU tag for its transformers', text: 'On the LV tab, transformers standing side by side on the same RMU share one “From RMU” tag, each on its own cable from the tag. Each had a tag of its own before.' },
      { title: 'System diagram: the busbar runs the full width of its panel', text: 'It stopped short of the frame on the right, where its rating ends. It now ends as close to the frame on the right as on the left.' },
      { title: 'System diagram: clearer earthing at a main board with no outgoing ways', text: 'The earth pits stand further from the board’s dashed frame, and the main earthing terminal (MET) is a shorter bar, clear of the incomer, so it no longer looks like a cut busbar.' }
    ]
  },
  {
    version: '2.678', date: '2026-12-26',
    items: [
      { title: 'SLD sheets: long drawing numbers print in full', text: 'The flag over a board fed from another sheet grows with the drawing number, and a long number breaks after a hyphen onto more lines. The sheet number under an outgoing board does the same, instead of being squeezed.' },
      { title: 'SLD sheets: a DB with one outgoing way is one symbol', text: 'Its way is written under the symbol: the load, the breaker and the cable. A DB with a surge device, or whose way has a starter, a meter or a local isolator, is still drawn in full, and so is every DB on the System diagram page. Sheets issued before keep their drawing.' }
    ]
  },
  {
    version: '2.677', date: '2026-12-26',
    items: [
      { title: 'SLD sheets: arrows end on the board', text: 'An arrow on a board drawn in full ends on its incoming line, or on its busbar when it comes from the right. It stopped short of the line before.' },
      { title: 'Earthing riser: legend symbols clear of the text', text: 'In the sheet\u2019s column the earth bar and the cable line ran into their descriptions.' }
    ]
  },
  {
    version: '2.676', date: '2026-12-26',
    items: [
      { title: 'Specification: compliance sheet in Excel', text: 'Compliance sheet on the Review tab makes an Excel file for a submittal. Tick the sections it covers: the contractor answers each clause with Comply or Deviate and the offered value, and the consultant comments and decides. A summary sheet counts the answers and has the sign-off. The clause text is locked, without a password.' }
    ]
  },
  {
    version: '2.675', date: '2026-12-26',
    items: [
      { title: 'Specification: Clause library', text: 'Your saved clauses and sections are now listed beside the page. Click a name to read the wording, press Insert to put it after the clause you are on, and use Save this clause to keep one for other projects. Clause library on the Insert tab goes to the list.' },
      { title: 'Specification: Word import keeps the formatting', text: 'A Word document read into the specification now keeps its bold, italic, underlined and justified text, and its bulleted lists as bullets.' }
    ]
  },
  {
    version: '2.674', date: '2026-12-26',
    items: [
      { title: 'Specification: the Home tools work', text: 'Bold, italic, underline, justify, clear format, bullets, cut, copy, paste and copy format now work on the Home tab, and print the same in PDF and Word. A bullet takes no number, so the clause numbers after it stay. A change of format alone is listed as (format only) in the revision.' },
      { title: 'Specification: Find and replace', text: 'Find and replace on the Home tab looks in headings, clauses, notes, captions and typed tables, in one section or the whole specification. Project values are never changed by a replace, and one Undo takes back Replace all.' }
    ]
  },
  {
    version: '2.673', date: '2026-12-25',
    items: [
      { title: 'Circuits: standby units and loads that run only in a fire', text: 'Runs, on the circuit form, says Always, Standby unit or Only in a fire. The last two are connected load but not in the normal demand. Fire loads count in full on the generator, and Transformer & generator checks the supply with them running. Cables and breakers are always sized for the full current.' },
      { title: 'Check: circuits already marked as standby units', text: 'They were counted in the demand until now, so the demand of their boards goes down. Set a demand factor of 0 typed on one back to its normal value: it is no longer needed.' }
    ]
  },
  {
    version: '2.672', date: '2026-12-25',
    items: [
      { title: 'Load assessment: typed cells fill the grid', text: 'On the Summary, load group and Transformers tabs you type straight into the grid cell; the rounded box inside each cell is gone. The Copy as Excel buttons are removed.' }
    ]
  },
  {
    version: '2.671', date: '2026-12-25',
    items: [
      { title: 'Circuits: other cables touching this one', text: 'On the cable tab of the circuit form, type how many loaded cables of other circuits lie against this one. The cable rating, the checks and automatic sizing use the grouping factor shown under the field. A circuit on a cable tray route keeps the factor of its route.' }
    ]
  },
  {
    version: '2.668', date: '2026-12-26',
    items: [
      { title: 'Specification: Check specification', text: 'Check specification on the Review tab lists what to look at in one place: ratings typed in the wording that no equipment in the project has, project values that are not set, and sections that do not match the project. Click a row to open its clause. A typed rating can be replaced by the project value with one click, and Undo takes it back. Nothing is changed by itself.' }
    ]
  },
  {
    version: '2.667', date: '2026-12-26',
    items: [
      { title: 'Specification: Match project', text: 'Match project on the Review tab compares the sections with the project. It lists equipment that has no section, such as transformers or motor control centres, and sections with no such equipment in the project. Tick what you want and press Apply. A section taken out is only unticked, so its wording stays, and one Undo takes it all back.' }
    ]
  },
  {
    version: '2.666', date: '2026-12-26',
    items: [
      { title: 'Specification: fuller starter wording', text: 'The starter wording now has 19 sections in the parts General, Products and Execution, with one each for MV switchgear, transformers, generators, UPS, solar PV, power factor correction, motor control centres, busbar trunking, and testing and handover. A section on equipment is ticked when the project has it. A specification you have already edited is not changed; Starter wording on the File tab brings the new text in.' }
    ]
  },
  {
    version: '2.665', date: '2026-12-26',
    items: [
      { title: 'MCP: let your AI program change the open project', text: 'Profile & preferences → Appearance & saving has a second switch under the live link, off at first: Let it change the open project too. Then a panel at the bottom right sets, for each project, how changes are taken. Ask each time: each change is a card, one press to create, two to change what is there. Auto: the AI program creates and renames panels and changes circuits without asking; a copy of the project is saved when Auto begins. A delete always asks (Delete or Keep it), cable and breaker sizes come only from the app\'s own calculation as proposals for your check, every step is listed, Undo last step takes back one step at a time and Undo all goes back to before.' }
    ]
  },
  {
    version: '2.664', date: '2026-12-26',
    items: [
      { title: 'Load assessment: villa and apartment templates', text: '+ Add from template on Load groups lists villas of 1 to 7 bedrooms and apartments from studio to 5 bedrooms, one row per load type. Pick one, untick what it does not need, set the quantity and add it. It is then an ordinary group: type your own areas, change any value or add items.' },
      { title: 'Load assessment: 0.8 demand factor for all, or individual', text: 'Every assessment opens with an individual demand factor for each load. The switch above the group sheets puts 0.8 on the whole assessment; any single item can still have its own, and Individual brings the earlier factors back.' }
    ]
  },
  {
    version: '2.661', date: '2026-12-26',
    items: [
      { title: 'SLD: full board details where there is room', text: 'A board that feeds no other board shows its TCL, MDL and location again when its box has room left of the incoming line. With one outgoing way the box stands beside the incomer, so it stays short.' },
      { title: 'SLD sheets: outgoing boards named once', text: 'A way to a board drawn elsewhere shows that board\'s own reference and name, without the feeding board in front. The circuit reference stays on the load schedule and the cable schedule.' }
    ]
  },
  {
    version: '2.660', date: '2026-12-26',
    items: [
      { title: 'Specification: live schedules on the Insert tab', text: 'The Insert tab now works. It puts a board, cable or transformer schedule, a load summary or a table that follows one of your sheets in the text. The rows come from the project each time, so they follow the design; you can choose the boards, or change one to a table you can edit. After a revision is issued, a schedule whose rows changed is listed as Value changed.' },
      { title: 'Specification: tables and pictures moved to Insert', text: 'Add table, Paste cells, Table from sheet and Add picture are now on the Insert tab instead of Home.' }
    ]
  },
  {
    version: '2.659', date: '2026-12-26',
    items: [
      { title: 'SLD sheets: separate boards when a diagram gets too wide', text: 'When a sheet would need larger paper or print small text while its top and bottom stay empty, the main board is now drawn alone, with its outgoing boards as symbols, and the boards it feeds stand in rows below it, each row in the middle. Sheet → Boards sets it by hand: Automatic, Joined by their feeders, or Separate boards. Sheets already issued keep their layout.' },
      { title: 'SLD: a flag names the supply of a board drawn apart', text: 'A board fed from another sheet, or from the board above it, has a flag on its incoming line with the feeding board, the way and the sheet number, and the circuit, breaker and cable beside it.' },
      { title: 'SLD: larger surge device, clear of the busbar rating', text: 'The surge device and its text are larger and stand apart from the busbar rating, also on boards with one or two outgoing ways.' },
      { title: 'SLD: panel frames in a row start and end on the same lines', text: 'Panels side by side share the deepest frame, and their loads stand on one line.' }
    ]
  },
  {
    version: '2.658', date: '2026-12-26',
    items: [
      { title: 'MV primary selective', text: 'An RMU on a radial feeder can take a second radial feeder as its alternate (MV side → RMUs, ALTERNATE FEEDER), and a feeder can run the substations in reverse order (ORDER). Feeder currents, ratings and fault levels include the changeover (an RMU its normal feeder cannot supply counts on the alternate), and the diagram draws the two feeders together, with a jumper where lines cross. A sample is in docs/samples/mv-networks.' },
      { title: 'RMUs on MV bus section B', text: 'With the bus coupler open, an RMU fed from section B is now checked against the fault level with the coupler closed (the grid and the sources on both sections), since it can be closed again.' }
    ]
  },
  {
    version: '2.657', date: '2026-12-25',
    items: [
      { title: 'Board sheets: the load schedule prints in full', text: 'On a board with an RCBO on every circuit, the last ways and the total rows of the load schedule were cut off at the title block. The sheet now leaves the room that the wrapped device text needs.' },
      { title: 'Single line diagram: transformer earth labels clear of the panel frame', text: 'When the panel frame reaches up to the N EARTH and BODY EARTH labels, they now stand beside their earth symbols, so the dashed line no longer crosses them.' }
    ]
  },
  {
    version: '2.656', date: '2026-12-25',
    items: [
      { title: 'Specification: 51 more project values', text: 'Insert field on the Specification page now also offers project information, the main switchboard’s incomer, transformers, the MV network and RMUs, generators and changeover, UPS, power factor correction, cable types, cable trays and earthing conductors. They read as the drawings do and follow the design. When one item of a kind has no value, the field shows DATA REQUIRED instead of a list that looks complete.' }
    ]
  },
  {
    version: '2.655', date: '2026-12-25',
    items: [
      { title: 'System diagram: board name clear of the incoming line', text: 'On a board with one outgoing way, the box with its name stands just right of the incoming line and no longer covers it. Boards with room on the left keep it there.' },
      { title: 'System diagram: shorter box on end boards', text: 'A board that feeds no other board shows only its name and Isc. Its TCL, MDL and location are on its own single line diagram; the location also shows here while Level and room is on.' }
    ]
  },
  {
    version: '2.654', date: '2026-12-25',
    items: [
      { title: 'System diagram: one drawing style', text: 'The SLD always uses IEC symbols with the panel frames, summary boxes and way numbers, so its IEC / Icons and DEWA buttons are gone. A project saved with simple icons or without the frames opens in this style.' },
      { title: 'System diagram: breaker symbols always drawn', text: 'A breaker or isolator keeps its symbol when the project has fault marks and its Icm is blank. After a study is turned into a full project, a small ? stands beside each device still to be chosen, until its rating or Icu is typed.' }
    ]
  },
  {
    version: '2.653', date: '2026-12-25',
    items: [
      { title: 'Floor earthing: one sheet and one table for equal floors', text: 'Floors with the same earthing now share one sheet and one short table, with xx for the level number, even when a different floor lies between them. The drawing set check says when a set has a floor earthing sheet too many. The earth conductors of the panels no longer cross each other below the bar.' }
    ]
  },
  {
    version: '2.652', date: '2026-12-25',
    items: [
      { title: 'Design CAD: DONUT, BASE and ATTDISP', text: 'DO draws a filled ring or solid dot for junctions and earth points. BA sets the base point used when the drawing is inserted or attached. ATTDISP shows block attributes as normal, all on or all off; attributes marked invisible in an opened drawing are now hidden unless it is ON.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.651', date: '2026-12-25',
    items: [
      { title: 'Design CAD: LAYERSTATE command', text: 'Type LAS or LAYERSTATE to open the layer palette with its saved layer states, ready to save or restore one.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.650', date: '2026-12-25',
    items: [
      { title: 'Project settings in six small tabs', text: 'Project settings is now a small window with six tabs: General, Cables, Faults & motors, Sizing, Forms and Load schedule. It keeps one size on every tab, and Save is always in view. Before, the tab bar could disappear and hide the sizing, form and load schedule settings.' }
    ]
  },
  {
    version: '2.649', date: '2026-12-25',
    items: [
      { title: 'MV ring cable sections', text: 'MV side → Grid & generators has a RING SECTIONS grid under the loops: the length, cable and rating between each pair of RMUs, the current in each section and the worst case with one section out. A closed ring now shows its current each way, and when every section has a rating they take the place of the loop\'s overload check. Loops with a length and a clear cable text are calculated without typing anything.' },
      { title: 'Fault level at each RMU', text: 'The RMUs tab has a new column, kA AT RMU: the level through the ring cables in normal running, from the grid supply only. The rating check still uses the level at the supply busbar.' }
    ]
  },
  {
    version: '2.648', date: '2026-12-25',
    items: [
      { title: 'Specification: sections in groups', text: 'The section list is now in groups (General, Supply and MV, LV distribution and so on), one open at a time, so a long specification needs no scrolling to find a section. Each group shows how many of its sections are included and how many project values are missing. Find a section by its title, or go to the previous or next one under the page. The groups do not print and change no numbers.' }
    ]
  },
  {
    version: '2.647', date: '2026-12-25',
    items: [
      { title: 'Reports: numbers in the middle of their column', text: 'The number columns of the PDF reports and schedules stand in the middle, with the decimal points in one line. Amounts in the BOQ and the variation orders stay on the right.' }
    ]
  },
  {
    version: '2.641', date: '2026-12-25',
    items: [
      { title: 'Load schedule forms: no stray boxes in the PDF', text: 'The heading and foot of the load distribution schedule and the MD, riser and TCL forms print only the lines the Excel form has. The empty boxes along the PROJECT row are gone.' }
    ]
  },
  {
    version: '2.637', date: '2026-12-25',
    items: [
      { title: 'Panel tree: three buttons and a fixed width', text: 'The top of the panel tree keeps Add a board, Collapse all / Expand all in one button, and Hide the panel tree, which was cut off before. Indent, Outdent, Move up and Move down are in the right-click menu of a board; their shortcuts and dragging a board work as before. The tree is 175 px wide; a long name ends in … and shows in full when you point at it.' },
      { title: 'Panel tree: a dot only where a circuit needs attention', text: 'An amber dot after the board name means some circuits need checking, a red one that some fail. Boards that pass or have no results yet show no dot; point at a board to read its status.' },
      { title: 'MV side: the tree on the left at the same width', text: 'The MV tree is 175 px wide too, and its top keeps Add a substation and Collapse all / Expand all. Edit, move and delete a substation from its right-click menu, or with F2 and Alt+↑ / Alt+↓. A substation shows a dot only when it needs attention, amber or red; point at it to read why.' }
    ]
  },
  {
    version: '2.628', date: '2026-12-25',
    items: [
      { title: 'Single board diagram: spare ways counted', text: 'The final circuits box of a DB now counts its spares and spaces in the number of ways, on the Board tab and on the printed board sheet. The circuits and their load are counted as before, without them.' }
    ]
  },
  {
    version: '2.627', date: '2026-12-25',
    items: [
      { title: 'Floor earthing sheet: fire-rated feeders marked FR', text: 'The panel earthing schedule and the drawing above it now mark a fire-rated feeder and its earth conductor FR, as the feeder schedule does, with a note on the sheet.' }
    ]
  },
  {
    version: '2.626', date: '2026-12-25',
    items: [
      { title: 'SLD: no Icu on isolators and non-automatic incomers', text: 'On the SLD, an isolator or a non-automatic MCCB as a board’s incomer no longer prints a breaking capacity (Icu): it has no trip and does not break a fault. An MCCB or ACB that trips keeps it.' }
    ]
  },
  {
    version: '2.625', date: '2026-12-25',
    items: [
      { title: 'Load assessment: number of substations', text: 'A Substations tab after Transformers spreads the duty transformers over one or more rooms, checks the units per room and the fault level against the LV board rating, and shares each load group between the substations with the loading of each. The standby units chosen there count in the transformer total.' }
    ]
  },
  {
    version: '2.624', date: '2026-12-25',
    items: [
      { title: 'RMU rating check counts every MV source', text: 'The kA rating of each RMU is checked against the highest fault level of the MV supply, with the generators, PV, wind and batteries on the MV side. Before, only the grid was counted. Check the RMUs of projects that have such sources.' }
    ]
  },
  {
    version: '2.620', date: '2026-12-25',
    items: [
      { title: 'Earthing schematic: protective conductors drawn', text: 'The conductor from each transformer and generator star point to its board is drawn with its own size, sized for the earth fault current for 1 s. Type a size under Transformer PE or Generator PE in the earthing settings; one that is too small is listed under Checks. An emergency main board now has its own main earth bar.' },
      { title: 'One name for the main earth bar', text: 'The earthing schematic, the earth riser and the board sheets all call it MET and the board name, for example MET-MDB-1.' }
    ]
  },
  {
    version: '2.610', date: '2026-12-25',
    items: [
      { title: 'DB riser: fire-rated cables marked in the riser table', text: 'The Type column of the riser table prints FR for a fire-rated cable, as the feeder schedule below it does.' }
    ]
  },
  {
    version: '2.609', date: '2026-12-25',
    items: [
      { title: 'Motor circuits: breaker against the starting current', text: 'The circuit checks now mark a motor whose starting current can trip its breaker at once, and Quick fix offers the next breaker that holds it. The start multiple comes from the motor or its starter; an adjustable breaker uses its magnetic setting less 20 %.' }
    ]
  },
  {
    version: '2.608', date: '2026-12-24',
    items: [
      { title: 'Groundwork for source links, earth electrodes and chiller plant', text: 'Calculations for a generator or transformer link, the resistance of earth rods and the number of chillers are ready. No screen uses them yet; the screens follow once approved.' }
    ]
  },
  {
    version: '2.607', date: '2026-12-24',
    items: [
      { title: 'Main panel size: one breaker per busbar riser, and the couplers', text: 'The panel size counted from the diagram takes the one breaker that feeds a busbar riser instead of every floor\'s tap-off, and adds a cubicle for a bus coupler in the first of the two panels it joins.' }
    ]
  },
  {
    version: '2.606', date: '2026-12-24',
    items: [
      { title: 'Automatic sizing covers the earth fault', text: 'Sizing now also raises the cable until the breaker disconnects in time for an earth fault at the far end, and the earth conductor until it carries that fault. When no cable size is enough, the note asks for earth leakage protection.' }
    ]
  },
  {
    version: '2.605', date: '2026-12-24',
    items: [
      { title: 'Drawing sheets: legend, abbreviations and cables of the sheet', text: 'Each sheet\'s cable schedule lists only its own cables. The legend shows the air circuit breaker when an incomer is one, the abbreviations explain MET and list the generator only where one is drawn, and the DB riser names the last board of a typical group and the rating of the changeover breakers.' }
    ]
  },
  {
    version: '2.604', date: '2026-12-24',
    items: [
      { title: 'Command line: the drawing set as PDF', text: 'lvds drawings-pdf saves the sheets of Reports → Drawings as one PDF, the whole set with its register or only the sheets you choose.' }
    ]
  },
  {
    version: '2.603', date: '2026-12-24',
    items: [
      { title: 'Reports: tidier tables', text: 'In every PDF report the headings are centred, numbers line up on the right, short codes such as phase, revision and result are centred, and each entry sits in the middle of its row. Column widths are reset so sizes, references and dates stay on one line.' },
      { title: 'Load schedule forms: headings', text: 'On the DB form the point headings are turned so no word is cut, and the heading rows repeat on every page of the PDF. The Excel forms have the same widths and turned headings.' }
    ]
  },
  {
    version: '2.602', date: '2026-12-24',
    items: [
      { title: 'Printed sheets: labels and references you can read', text: 'Current, volt drop and fault labels print in black, the number of the sheet a way goes to is shown in full, and small earth bar names stay clear of the lines behind them.' },
      { title: 'Printed sheets: one name, one revision', text: 'A transformer has the same name on the single line diagram, the risers and the equipment schedule. The revision table agrees with the title block, and the drawing register is titled for every kind of drawing. Board diagrams print without the loading bars and draw an RCBO where the circuit has one.' }
    ]
  },
  {
    version: '2.601', date: '2026-12-24',
    items: [
      { title: 'BOQ quantities agree with the drawings', text: 'The bill of quantities now lists the incomer of every sub-board, the motor starters and the breaker that feeds each busbar riser. Riser floor breakers are counted once, in the tap-off units; single-phase and three-phase boards have separate lines; EV chargers listed on a circuit are counted one by one; the power factor relay is not billed twice; and fire-rated cables get fire-rated earth conductors.' }
    ]
  },
  {
    version: '2.600', date: '2026-12-24',
    items: [
      { title: 'No authority limits until one is chosen', text: 'A project with no design reference is now sized to IEC 60364 only. The cable and breaker limits of an authority apply once its reference is chosen under Standards → Design references.' }
    ]
  },
  {
    version: '2.599', date: '2026-12-24',
    items: [
      { title: 'One demand from the flat to the transformer', text: 'With panel diversity counted in the incomer current, the maximum demand forms, the busbar riser and the network now give the same demand. A board\'s factor reduces its loads, not its capacitor bank, and a riser tap-off breaker is checked against the fault level at its own floor.' }
    ]
  },
  {
    version: '2.598', date: '2026-12-24',
    items: [
      { title: 'Load assessment to main boards', text: 'Create MDB + feeders now uses the transformers picked in the Use column. Fire and life safety loads from the group sheets get essential feeders at full demand with their own load type, and generator-only load is left out of the site\'s demanded kVA.' }
    ]
  },
  {
    version: '2.597', date: '2026-12-24',
    items: [
      { title: 'Drawing sheets: figures from the whole project', text: 'A sheet that draws part of the network now prints the fault level, busbar riser rating, breaker and load, earth pit numbers and earth lead size of the whole project. Check sheets already issued: the fault level of a panel fed from another sheet could be wrong before.' },
      { title: 'Load schedule: single-phase boards', text: 'A board on a single-phase supply prints as 1-phase with its phase voltage and without a phase imbalance, and the maximum demand includes the board\'s own diversity when the project applies it.' },
      { title: 'Parallel cables: earth conductors', text: 'Each parallel run prints its own protective conductor, and the floor earthing sheet shows the number of runs.' }
    ]
  },
  {
    version: '2.596', date: '2026-12-24',
    items: [
      { title: 'Load assessment: group sheets stay when the building type changes', text: 'Picking another building type used to replace your group sheets with one starting group. Now only the type name and its typical VA/m² change.' }
    ]
  },
  {
    version: '2.595', date: '2026-12-24',
    items: [
      { title: 'Ribbon: fewer repeated buttons', text: 'Design CAD is off Stages, Concept: use the Design CAD tab. Sheets is off Stages, Schematic: use the SLD tab. Enclosure is off the SLD tab: use the Load schedule tab, or Enclosure sizing in the board panel. The pages are unchanged.' }
    ]
  },
  {
    version: '2.594', date: '2026-12-24',
    items: [
      { title: 'Load assessment: note on Building type', text: 'For an assessment on group sheets, the Building type tab now says that the density standard, On generator %, floors and car park do not change the load.' }
    ]
  },
  {
    version: '2.593', date: '2026-12-24',
    items: [
      { title: 'MV loops: Open ring, Radial or Closed ring', text: 'MV side, Grid & generators: the loop table has a TYPE column. A radial feeder no longer asks for a normally open point, and one that cuts off RMUs is an error. A closed ring shows that its ring breakers and protection are designed separately. Open rings, the default, are unchanged.' }
    ]
  },
  {
    version: '2.592', date: '2026-12-24',
    items: [
      { title: 'Load schedule on board sheets: clearer layout', text: 'The board details are in a ruled block, Watt per unit is a row in the table, point columns have vertical headings, total labels are no longer cut off, and long room names and remarks go to a second line.' },
      { title: 'Drawing sheets: more room for the drawing', text: 'The title block is lower. Board and earthing sheets use the full width, with the abbreviations in a corner box, and riser sheets have a narrower legend column.' }
    ]
  },
  {
    version: '2.591', date: '2026-12-24',
    items: [
      { title: 'Load assessment: shorter Summary', text: 'The Summary of the load groups is now a short table with diversified kW and essential %, kVA and kW per group. A separate Project maximum demand table below it shows the spare load, maximum demand, rated current, essential load and generator.' },
      { title: 'Load assessment: group totals in kW and Excel', text: 'A group sheet now gives its totals and essential load in kW as well as kVA, and Export Excel saves the group with one sheet per unit type.' },
      { title: 'Load assessment: result figures on one tab', text: 'The six result figures are now only on Maximum demand & supply. Start load assessment on the Building page opens on group sheets.' }
    ]
  },
  {
    version: '2.590', date: '2026-12-24',
    items: [
      { title: 'Earthing schematic: long notes go to the next line', text: 'Long notes and legend labels on the earthing schematic now continue on the next line instead of running past their box or the drawing frame. On drawing sheets, a long abbreviation such as LV-MDB no longer touches its description.' }
    ]
  },
  {
    version: '2.589', date: '2026-12-24',
    items: [
      { title: 'Board sheets: one ELCB cell for its circuits', text: 'In the load schedule printed on a board sheet, each ELCB is now one cell spanning all the circuits it feeds, with its name and rating centred on two lines. The same applies to PDF, DXF and DWG, including a group that continues on the next sheet.' }
    ]
  },
  {
    version: '2.588', date: '2026-12-24',
    items: [
      { title: 'Sample villa: only its own floor plans', text: 'Design CAD no longer offers the plans of an older test villa inside the sample project. Opening one drew the ground floor lights of the sample on the wrong building. The sample now lists its own ground and first floor plans only.' }
    ]
  },
  {
    version: '2.587', date: '2026-12-24',
    items: [
      { title: 'MCP button on every project page', text: 'MCP and its copy button are now in the top bar, after Assistant, on every page of a project. In Design CAD they moved from the command line to the status bar, after Drafting settings. They work as before: desktop app only, off until you turn it on.' }
    ]
  },
  {
    version: '2.586', date: '2026-12-23',
    items: [
      { title: 'Assistant: list the boards fed from a board', text: 'Ask the Project Assistant "which boards are fed from MDB-1" or "show all DBs supplied by SMDB-2" and it lists the boards below that board. "What feeds DB-3" still shows the supply chain above it.' }
    ]
  },
  {
    version: '2.585', date: '2026-12-23',
    items: [
      { title: 'Assistant: name a revision in your own words', text: 'The Project Assistant now reads more ways to issue a revision, such as "bump the rev for IFC stage 2", "cut a tender revision called Package 3" or "issue Rev 02 for construction", and keeps your wording exactly. You still confirm before the revision is made.' }
    ]
  },
  {
    version: '2.584', date: '2026-12-23',
    items: [
      { title: 'Assistant: the right reason when it cannot help', text: 'Requests on MV equipment, unit conversion and letter writing now get "not supported", and a request to change a rating, load or power factor gets the note on engineering values, instead of a message about renaming panels.' }
    ]
  },
  {
    version: '2.583', date: '2026-12-23',
    items: [
      { title: 'Assistant: opens the Load schedule and the SLD directly', text: 'Asking the Project Assistant for "the load schedule" or "the SLD" now opens that page at once instead of offering a list. The cable and equipment schedules open by their own names.' }
    ]
  },
  {
    version: '2.582', date: '2026-12-23',
    items: [
      { title: 'Assistant: more ways to ask for a board move', text: 'Sentences such as "re-route DB-12 so it is fed from SMDB-3" or "shift DB-12 onto the SMDB-3 riser" are now read as a move of one board. The two confirmations before the change are the same.' }
    ]
  },
  {
    version: '2.581', date: '2026-12-23',
    items: [
      { title: 'Assistant: open screens by their everyday names', text: 'The Project Assistant now understands names such as "circuit schedule", "one-line drawing", "2D CAD drawing", "BOQ takeoff" and "design defaults", with lead-ins such as "switch to" or "pull up".' }
    ]
  },
  {
    version: '2.580', date: '2026-12-24',
    items: [
      { title: 'Design CAD: load .lin linetype files', text: 'Type LINETYPE (or LT) then L to load simple dash, gap and dot linetypes from a .lin file offline (linetypes containing text or shapes are skipped and reported by name). Loaded linetypes save with the project in one undo step, keep built-in names untouched, replace their pattern when reloaded, and appear after the built-ins in LINETYPE, ?, Properties, the ribbon and the Layer manager. They work on screen (with LTSCALE), on layers and objects, in Match properties, copy and paste between projects, plan sheets, layouts and PDFs, saved DXF and DWG copies, Purge, and when opening drawings with matching linetype names.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.579', date: '2026-12-23',
    items: [
      { title: 'Design CAD: COLOR, LINETYPE, LWEIGHT and LTSCALE commands', text: 'You can now set object colour, linetype and lineweight from the command line: COLOR (COL, COLOUR) accepts BYLAYER, a colour index 1–255, standard colour names or R,G,B; LINETYPE (LT, LTYPE) accepts BYLAYER or any of the app\'s linetypes (? lists them); LWEIGHT (LW, LINEWEIGHT) accepts BYLAYER or a width in mm snapped to the app\'s list. LTSCALE (LTS) sets a positive linetype scale per drawing file (default 1), scaling drawn dashes on screen, on plan sheets and layouts (PDF), and in saved DXF and DWG copies without rescaling an opened drawing\'s own linetypes.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.578', date: '2026-12-23',
    items: [
      { title: 'System diagram: links between LV and MV', text: 'On the LV tab, click the tag over a transformer to open the MV tab at the RMU that feeds it. On the MV tab, double-click a main board to open it on the LV tab. Edit a main board from MV with F2 or its right-click menu.' }
    ]
  },
  {
    version: '2.577', date: '2026-12-23',
    items: [
      { title: 'System diagram: LV and MV tabs', text: 'The System diagram is now an LV tab (the default) and an MV tab. LV draws the transformers and every board, with a tag over each transformer naming the RMU and substation that feed it; MV draws the sources, ring, RMUs and transformers. Projects with an MV side also get an Entire network tab with both. Voltage drop, Motor starting and Short circuit keep their circuits after the MV side was shown.' }
    ]
  },
  {
    version: '2.576', date: '2026-12-23',
    items: [
      { title: 'New sample villa', text: 'Explore sample now opens a G+1 villa: one MDB, a roof SMDB for the air conditioning and one DB per floor. The load schedule, SLD, voltage drop, short circuit, cable schedule, BOQ, lightning assessment, rooftop solar PV, two floor plans, the lighting layout and a 15-page specification all read the same panels, cables and rooms. The old demonstration project is gone.' }
    ]
  },
  {
    version: '2.575', date: '2026-12-23',
    items: [
      { title: 'Design CAD: MCP button on the command line', text: 'MCP, beside the command input, turns connections from your own AI program on or off: while on, it can read the project open in the app, run the calculations and open a view (the same switch as in Preferences). The copy button next to it copies the connection details to paste into that program: read only, or read and change saved projects after a preview. Desktop app only; off until you turn it on.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.574', date: '2026-12-23',
    items: [
      { title: 'Overview: the next step first', text: 'The Overview now starts with one next step worked out from your stage checklist and to-do list, then the design stage, five key figures, the to-do list and the charts. Click a stage to see its checklist. Scope, project folder and more figures (studies, connected load, capacitors, cables, load per level) are folded to one line each; what you open stays open on this computer. A project with no loads yet offers three ways to start instead of empty charts.' },
      { title: 'Project tab: four groups', text: 'File, This project, Set up, and You and this computer. Save as, Export JSON and Share sample are under the arrow of Save; Undo and Redo are small, beside it. The SLD and Design CAD open from their own tabs. A project now opens on the Project tab, with its Overview.' }
    ]
  },
  {
    version: '2.573', date: '2026-12-23',
    items: [
      { title: 'Load assessment: three tabs', text: 'Building type, Load groups and Maximum demand & supply are now tabs, each using the full page width, so the group Summary table shows every column. The six result figures stay above the tabs.' }
    ]
  },
  {
    version: '2.570', date: '2026-12-23',
    items: [
      { title: 'Load schedule and Overview: one button each', text: 'The Load schedule opens from its own tab; the extra buttons on the SLD tab (Boards) and the Documents tab are gone. On the SLD, right-click a board to open its load schedule. Overview is on the Project tab only, no longer on Stages, Concept.' }
    ]
  },
  {
    version: '2.565', date: '2026-12-23',
    items: [
      { title: 'Load assessment: transformer selection', text: 'A new Transformers tab on the load assessment compares one to six duty transformers for the site maximum demand: size on the list, loading, loading with one unit out, rated current, impedance and fault level. You pick the row in the Use column; the basis (maximum loading, largest size, size list, voltage, vector group, type) is a table above it. Copy as Excel pastes the options table into a spreadsheet.' }
    ]
  },
  {
    version: '2.564', date: '2026-12-23',
    items: [
      { title: 'Assistant: clear answer when asked to add a transformer', text: 'The Project Assistant cannot add transformers. It now says so, instead of possibly reading the request as another command.' }
    ]
  },
  {
    version: '2.563', date: '2026-12-23',
    items: [
      { title: 'Design CAD: Edit polyline (PE), Lengthen (LEN) and Reverse (REV)', text: 'PEDIT (PE) converts lines or arcs to polylines and edits Close/Open, Join, Width, Fit, Decurve and Reverse. LENGTHEN (LEN) queries or sets the length of lines, open polylines, cable routes and arcs by Delta, Percent or Total. REVERSE (REV) reverses vertex direction while keeping tray and cable route metadata.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.562', date: '2026-12-23',
    items: [
      { title: 'Design CAD: Project-data tables (TABLE, DTABLE, TABLEUPDATE)', text: 'TABLE now lets you choose a live project data source — Luminaire schedule, DB load summary, Cable schedule, Tray schedule or Room schedule — in addition to a blank manual table. Or type DTABLE (DTB) on the command line, and run TABLEUPDATE (TBU) anytime to refresh placed tables in place in one undo step.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.561', date: '2026-12-23',
    items: [
      { title: 'Design CAD: Purge unused items (PU, -PURGE)', text: 'Remove unused user blocks (including nested blocks), empty drawn layers and unused text, dimension and multileader styles from the open drawing in one undo step. Open from File → Purge… or type PU / PURGE (or -PURGE on the command line).', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.560', date: '2026-12-22',
    items: [
      { title: 'Assistant: connected load and power factor questions', text: 'The Assistant can now be asked for the total connected load or the power factor of a board, a level or a kind of board, and for the power factor of the whole project. The figures come from the same calculation as the board summary. Setting or improving any of these values is still left to you.' }
    ]
  },
  {
    version: '2.559', date: '2026-12-22',
    items: [
      { title: 'Load assessment: site load summary', text: 'The Summary tab of the group sheets is now one full table: every group with quantity, kW, power factor, kVA, demand and diversity factors, essential share and share of the site, then the site coincidence and spare (typed) and the site maximum demand in kVA and kW, rated current and generator basis. Copy as Excel pastes it into a spreadsheet.' }
    ]
  },
  {
    version: '2.558', date: '2026-12-22',
    items: [
      { title: 'Assistant: fewer wrong readings', text: 'The Assistant now leaves loose wording to the model instead of guessing: a go-to with extra words, a question about the demand of a level or a ranking, and look-alike sentences are no longer read as the wrong command. A demand question about one board opens that board. Questions such as "ckts above 100 A in DB-11" and "chk EDB 59 feeders above 85 %" now stay on the board named. MV equipment and CSV or PDF dump requests get the "not supported" answer.' }
    ]
  },
  {
    version: '2.557', date: '2026-12-22',
    items: [
      { title: 'Assistant: fewer wrongly refused requests', text: 'The Assistant now lets plain questions about a calculated figure (kVA, kW, demand, diversity) through instead of refusing them, treats "IFC stage 2" as a revision name, and passes a loose one-board delete or move (such as "scrap DB-65") on for reading. Any change still asks twice and can be undone. Several boards at once, level moves and requests to choose or set a value are still refused.' }
    ]
  },
  {
    version: '2.556', date: '2026-12-22',
    items: [
      { title: 'Assistant: ask for maximum demand', text: 'The Project Assistant can now answer read-only questions on maximum demand and demand factors by level or board type, using the calculated figures. It never sets or changes a load.' }
    ]
  },
  {
    version: '2.555', date: '2026-12-20',
    items: [
      { title: 'MV side: manage substations from the tree', text: 'The MV tree header now has + to add a substation (on the selected loop), and edit, move up, move down and delete buttons for the selected substation, like the panel tree.' }
    ]
  },
  {
    version: '2.554', date: '2026-12-20',
    items: [
      { title: 'MV relay grading: suggest settings', text: 'Each grading chain on the MV side tab has a Suggest settings… button. It proposes the lowest pick-up and TMS (or time) for the tee-off relay and the MV incomer relay that meet the inrush, LV breaker, grading and earth fault checks, grading below the grid upstream relay. Fuses and the network operator\'s upstream relay are never changed, and nothing changes until you press Apply.' }
    ]
  },
  {
    version: '2.553', date: '2026-12-21',
    items: [
      { title: 'Load assessment on group sheets', text: 'Load assessment now works in groups: villas, back of house, high-rise flats, common services. Each group sets a power factor, demand factor and diversity factor for its items, and any item can use its own. Unit types (2-, 3-, 4-bed) share a group, items can be marked as essential load for the generator, and columns you do not need can be hidden. A Summary tab adds the groups up. Open an existing assessment and press Switch to group sheets: the figures carry over unchanged.' }
    ]
  },
  {
    version: '2.552', date: '2026-12-21',
    items: [
      { title: 'Design CAD: MEASUREGEOM and OOPS', text: 'Design CAD: MEASUREGEOM (MEA) measures a distance, radius, angle or area; OOPS (OO) brings back what the last Erase removed.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.549', date: '2026-12-20',
    items: [
      { title: 'Reports: shorter, with appendices', text: 'Each study in the calculation and design reports now shows its basis, governing values and every failure; full listings move to an appendix per study, and repeated warnings are counted per board. The calculation report drops from 28 to 18 pages.' }
    ]
  },
  {
    version: '2.548', date: '2026-12-20',
    items: [
      { title: 'Reports: one cover page', text: 'Calculation reports, design reports and issue packages open with one cover page: project details, revision history and sign-off. The calculation record moves to the last appendix, and a single study prints on its own without the report wrapper.' }
    ]
  },
  {
    version: '2.547', date: '2026-12-20',
    items: [
      { title: 'Reports: consistent numbers and status words', text: 'PDF reports round currents, powers, fault levels and voltage drops the same way everywhere, give units once in the column heading, and use five status words: PASS, WARNING, FAIL, NOT CHECKED and DATA REQUIRED.' }
    ]
  },
  {
    version: '2.546', date: '2026-12-20',
    items: [
      { title: 'MV relay grading curves', text: 'Each RMU → transformer → main board chain on the MV side tab now shows its grading curves under the grading checks: a log-log time-current chart with the LV main breaker (referred to MV), the tee-off relay or fuse, the MV incomer and the upstream relay, the transformer inrush and 2 s withstand points and the LV and MV fault levels. The same chart prints in black and white in the Protection discrimination study after the MV grading tables.' }
    ]
  },
  {
    version: '2.545', date: '2026-12-20',
    items: [
      { title: 'Cleaner PDF reports', text: 'PDF reports share one header and footer with document number, revision, date and Page X of Y. Software labels, menu hints, empty columns and empty sections are left out, and tables no longer break badly across pages.' }
    ]
  },
  {
    version: '2.544', date: '2026-12-19',
    items: [
      { title: 'Excel load schedules: long text wraps', text: 'Room and remarks text on exported schedules now wraps and the row grows to fit, and single-row RCBO and No-RCD labels stay level instead of being cut off.' }
    ]
  },
  {
    version: '2.543', date: '2026-12-19',
    items: [
      { title: 'SLD exports: cable schedule and drawing register', text: 'A single SLD saved as PDF now includes the cable schedule when cable reference numbers are shown. The drawing register lists each sheet\'s real paper size, and title-block revisions match between PDF and DXF.' }
    ]
  },
  {
    version: '2.542', date: '2026-12-19',
    items: [
      { title: 'SLD sheets: nothing cut off', text: 'Load schedule rows, cables, abbreviations and notes that do not fit on an SLD sheet PDF now continue on extra sheets (numbered -C1, -C2) with the same title block, instead of being cut off.' }
    ]
  },
  {
    version: '2.541', date: '2026-12-19',
    items: [
      { title: 'Voltage drop results corrected', text: 'Voltage drop reports now check final circuits too, show solar and battery circuits as voltage rise instead of load, keep part-metre cable lengths, name busducts, in-line transformers and aluminium cables correctly, and show DATA REQUIRED instead of NaN.' }
    ]
  },
  {
    version: '2.540', date: '2026-12-19',
    items: [
      { title: 'MV side: row tools on the ribbon', text: 'The MV side ribbon tab now has the load schedule\'s row tools. Add (Add substation, Add transformer, Add RMU or Add source, with the arrow beside it for the other kinds), Fill down, Edit and Delete act on the active row of the table on screen, and Copy, Paste, Undo and Redo sit beside them. Edit opens the row\'s Edit window and Delete asks first, the same as the right-click menu; a row that cannot be deleted says why. The tools are greyed on the other pages.' }
    ]
  },
  {
    version: '2.539', date: '2026-12-19',
    items: [
      { title: 'MV side: Grid & generators as two tables', text: 'The Grid & generators tab now shows the MV sources and the MV loops as two tables in the load schedule\'s style. The first has the grid supply, the generators on the sync panel with their rated and firm kVA, and the PV, battery and wind sources: edit the name, kind, section, sets, kVA each, N+1, X″d or fault level and in service in the cells; rated and firm kVA and the status are worked out. The second has one row per loop: edit the feed, section, kV, cable, rated A and length; RMUs, substations, demand, the ring currents, the normally open point and the status are worked out. Type a name in a blank row to add a PV source or a loop, and double-click a source for Edit generator (step-up transformer). Relays, intake transformers, grid-forming, kWh and the checks stay in the cards below.' }
    ]
  },
  {
    version: '2.538', date: '2026-12-19',
    items: [
      { title: 'Assistant: delete, move and rename, asked twice', text: 'The Project Assistant now reads: delete DB-12, delete circuit DB-12-C3, move DB-14 under SMDB-02, rename Tower A to Block A and rename level GF in Tower A to Lobby. A change to what is already there asks twice (Continue, then a named button such as Delete DB-12) and can be undone, circuits included. Requests that name more than one board are still declined.' }
    ]
  },
  {
    version: '2.537', date: '2026-12-19',
    items: [
      { title: 'Report: MV relay grading in the Protection discrimination study', text: 'When MV protection is entered on the MV side tab, the Protection discrimination study adds an MV protection settings table (tee-off relays or fuses, MV incomer and upstream relay, with only the columns in use) and one MV grading checks table per RMU → transformer → main board, giving each check with its device, current, value, limit and result. Projects without MV protection print as before.' }
    ]
  },
  {
    version: '2.536', date: '2026-12-19',
    items: [
      { title: 'SLD printouts in black and white', text: 'Current, fault and power-factor labels, R/Y/B phase tags, pass/warning/fail colours and sheet markups now print black on SLD PDFs, so every mark reads clearly on white paper. The screen keeps its colours.' }
    ]
  },
  {
    version: '2.535', date: '2026-12-19',
    items: [
      { title: 'DWG and DXF sheets: units, zoom extents and headings', text: 'SLD sheets in DXF and DWG are now set in millimetres and zoom to their full extent. Title block values stay inside their cells, and long table headings wrap onto a taller header row.' }
    ]
  },
  {
    version: '2.534', date: '2026-12-19',
    items: [
      { title: 'Cleaner SLD sheet and report PDF layout', text: 'Notes above the title block get their own space, clear of the legend column and the diagram. The standard title block keeps a fixed height with wrapped and clamped cell text, preventing 6–8 revision rows or long project names and drawing numbers from overflowing cells or overlapping the drawing on sheets and study report SLD pages.' }
    ]
  },
  {
    version: '2.533', date: '2026-12-19',
    items: [
      { title: 'Cleaner print setup for Excel exports', text: 'Excel load schedules, custom sheets, filled Excel templates and study workbooks now print cleanly with landscape fit-to-width paging (A3 for wide DB load schedules), repeated header rows on multi-page schedules, wrapped columns and print areas matched to the used rows.' }
    ]
  },
  {
    version: '2.532', date: '2026-12-19',
    items: [
      { title: 'DWG and DXF: board sheets with a long load schedule', text: 'A board sheet whose load schedule is taller than the drawing area no longer stops the DXF or DWG export: the schedule continues on continuation sheets with its headings repeated. The continuation note, legend strip and schedule no longer overlap.' }
    ]
  },
  {
    version: '2.531', date: '2026-12-19',
    items: [
      { title: 'PDF pages keep their size and margins', text: 'Single-sheet SLD PDFs (including A4 and A3 portrait) and calculation, schedule and summary PDFs from the Export centre and their own pages now use each document\'s own page size, orientation and margins, so A4 drawing sheets stay on one page, A3 portrait sheets keep portrait, and the Cable tray schedule prints landscape.' }
    ]
  },
  {
    version: '2.530', date: '2026-12-19',
    items: [
      { title: 'MV side: RMUs as one table', text: 'The MV side RMUs tab is now one table in the load schedule\'s style, one section per loop with the RMUs in ring order. Edit the configuration, kV, busbar A, kA · s, insulation, normally open point, tee-off device, fuse and owner in the cells; ring in and out, tee-offs used, fault level and status are worked out. Type a name in the blank row to add an RMU, and use Same ratings for all RMUs to copy one RMU\'s ratings to the rest. Double-click a row for Edit RMU.' }
    ]
  },
  {
    version: '2.529', date: '2026-12-19',
    items: [
      { title: 'MCP: an AI program can read the project open in the app', text: 'Profile & preferences → Appearance & saving has a new switch, off by default: Let an AI program read the project open in this window (live link). When on, an AI program you connected with lvds mcp can see the open project, unsaved changes included, run the calculations and open a board or view here (app_status, run_calculations, go_to, and the read tools with project @open). It cannot change the project, project and client names stay hidden, and the link works on this computer only. Desktop app only.' }
    ]
  },
  {
    version: '2.528', date: '2026-12-19',
    items: [
      { title: 'Busway PE resistance in Busbar.xlsx', text: 'The busbar catalogue (LV Database → Busbar.xlsx) has a new optional column, PE R (mΩ/m): the manufacturer\'s protective conductor (housing) resistance, used in the earth fault loop to each tap-off board. Blank keeps the phase R as the typical value. Older files without the column still load.' }
    ]
  },
  {
    version: '2.527', date: '2026-12-19',
    items: [
      { title: 'MV side: Transformers in the load schedule\'s form', text: 'MV side → Transformers is now one table of every transformer in the project (step-down, step-up and intake), with the rating, vector group, impedance, X/R and tap edited in the cells, and the size needed and the LV fault level beside them. Size all transformers and Same rating in substation are in the tool row.' }
    ]
  },
  {
    version: '2.526', date: '2026-12-19',
    items: [
      { title: 'MV side: Substations in the load schedule\'s form', text: 'MV side → Substations is now the same table as the load schedule\'s Connected load & MD form: the project header, a tab row with a button for each loop, a section and total row for each loop, and lists with their arrow, copy, paste and fill down in the cells. The totals moved under the table.' }
    ]
  },
  {
    version: '2.523', date: '2026-12-19',
    items: [
      { title: 'Earth fault loop on a busway without integral PE', text: 'For a busbar riser marked Busway PE → None (separate), the earth fault loop to each tap-off board now runs back through the earth riser cable (its typed size, 95 mm² when none is readable) instead of the busway housing. Phase faults are unchanged.' }
    ]
  },
  {
    version: '2.520', date: '2026-12-19',
    items: [
      { title: 'MV relay grading', text: 'MV supply and RMUs (MV side tab) takes the protection settings: relay (CT, curve, I>, TMS, I>>, earth) or fuse (rating and points from the maker\'s curve) on each RMU tee-off, the grid\'s upstream relay and MV earth fault current, and the MV incomer relay. For each RMU → transformer → main board chain it checks transformer inrush, through-fault clearing, grading against the LV main breaker and between MV relays, pick-up, fuse rating and earth fault. Margins and inrush are set in Project settings.' }
    ]
  },
  {
    version: '2.518', date: '2026-12-19',
    items: [
      { title: 'Design CAD: Record a script (RECORD)', text: 'RECORD keeps what you type and the points you click; STOP saves it as a script file that SCRIPT plays back. Picks of objects are left for you to make again when the script reaches them.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.513', date: '2026-12-18',
    items: [
      { title: 'Assistant: more things you can ask it to add', text: 'The Project Assistant now reads: add 3F to Tower A, add 6 spare ways to DB-12, add 4 circuits to DB-12, copy DB-12 as DB-13, add SMDB-05 under MDB-01 and issue Rev B. Each shows what it will do and waits for your Create button. New circuits start blank and the app sizes the incomer of a new board; you set the loads.' }
    ]
  },
  {
    version: '2.512', date: '2026-12-18',
    items: [
      { title: 'MV side: the left tree', text: 'MV side: the left tree shows the grid, loops, substations, RMUs and transformers. Click to find a substation in the grid, double-click to edit, right-click for its menu, drag a substation to another loop or place in the ring.' }
    ]
  },
  {
    version: '2.511', date: '2026-12-18',
    items: [
      { title: 'Assistant: go-to ignores filler words', text: 'Typing "pull up DB-33 schedule" or "pls take me to DB-19 sld" now opens the board straight away. Polite and conversational words such as pull up, switch to, can you, pls and layout are no longer treated as part of the name you are looking for.' }
    ]
  },
  {
    version: '2.510', date: '2026-12-18',
    items: [
      { title: 'MV generation in the study report', text: 'With MV sources in the project, the study report adds MV sources and MV generation checks (Transformer and standby generator sizing) and Fault levels at the MV switchboard (Short circuit), with the grid on, in an island and with bus B alone. New checks: export limit, MV switchgear rating, genset minimum load, step-up transformer loading and battery hours. Only what applies to the project\'s generation is shown: a genset-only project gets no battery, PV or step-up rows.' }
    ]
  },
  {
    version: '2.509', date: '2026-12-18',
    items: [
      { title: 'Results go out of date after MV changes', text: 'Adding, removing or switching off an MV source (gensets, solar PV, battery, wind), or changing the grid source or an RMU, now marks the fault level, cable checks, earthing, protection and sizing results as out of date, so they are run again. Before, they could still show as current with the old fault levels.' }
    ]
  },
  {
    version: '2.508', date: '2026-12-18',
    items: [
      { title: 'MV side: right-click menus and edit windows', text: 'On MV side, right-click any substation, transformer, RMU or generator for a menu of what you can do with it (edit, insert, duplicate, open its load schedule, show it on the SLD, remove). Double-click one to open its edit window, like the Load schedule: change every field, then Save as one undo step, or Esc to leave it as it was. Press F2 or Enter on a grid cell to keep editing it in place.' }
    ]
  },
  {
    version: '2.507', date: '2026-12-18',
    items: [
      { title: 'Assistant: two steps to rename, and Undo for each action', text: 'Renaming panels in the Assistant now asks twice (Step 1 of 2, Step 2 of 2) before anything changes. Each approved action keeps its own Undo, in order, with Redo after an Undo. You can also type "undo that".' },
    ]
  },
  {
    version: '2.502', date: '2026-12-17',
    items: [
      { title: 'MCP: project pages to read', text: 'lvds mcp now offers read-only resources an AI program can list and attach: the project list, and for each project its summary, panels, open checks and change log. They give the same answers as the read tools, with names hidden in the same way, and never change a project.' }
    ]
  },
  {
    version: '2.497', date: '2026-12-17',
    items: [
      { title: 'Design CAD: Command files (SCRIPT)', text: 'SCRIPT plays a text file of commands, one per line, as if you typed them: set up an office\'s layers, text heights and standard notes in one go. It stops at the first line that fails and leaves the drawing as it was; one ⌘Z undoes a whole run. LAYER N now takes a name (LAYER N E-LIGHT), and ALIASEDIT opens your own typed names in Options.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.496', date: '2026-12-17',
    items: [
      { title: 'Busway PE and the earth riser cable', text: 'Boards fed from a busbar riser\'s tap-off no longer set the size of the earth riser cable: the busway\'s own PE (its housing) carries their earth faults. A busway without an integral PE can be marked on the Busbar riser page (Busway PE → None (separate)); its tap-off boards then count in the earth riser cable size by the adiabatic check.' },
    ]
  },
  {
    version: '2.495', date: '2026-12-17',
    items: [
      { title: 'MV generation checks', text: 'MV supply and RMUs (MV side tab) now checks the MV sources of each grid source against the demand of the main boards it feeds: N−1 capacity (gensets with the largest set out, batteries and grid-forming PV or wind, against the demand), generation share (PV, wind and battery as a percentage of the demand), reverse power (generation above the demand: export to the grid, or sources must curtail in an island) and, with the grid off, which sources hold the island.' }
    ]
  },
  {
    version: '2.494', date: '2026-12-17',
    items: [
      { title: 'Transformer size list in Project settings', text: 'Project settings, Sizing targets: pick the project\'s transformer size list (DEWA, Market standard or My catalogue). It is the same list as Tx & Gen sizing, so both stay in step, and the MV side Transformers tab offers its sizes and names it. Existing projects keep the list they had.' }
    ]
  },
  {
    version: '2.493', date: '2026-12-17',
    items: [
      { title: 'Transformer kVA picked from the size list', text: 'The transformer rating in the board form (Supply) and in the in-line transformer fields is now a dropdown of the project\'s size list, with Other… to type any rating. A new size moves the impedance to the typical value for that size, unless you typed your own impedance.' }
    ]
  },
  {
    version: '2.492', date: '2026-12-17',
    items: [
      { title: 'Add an HV/MV or MV/MV transformer to a grid source', text: 'MV side, under the grid sources: pick an intake transformer (HV/MV or MV/MV) for a grid source. It starts at 132 kV (HV/MV) or 33 kV (MV/MV), sized at the next rating above the transformers it feeds, with the typical impedance; change the HV kV, kVA, uk %, units or X/R as needed. The fault level above is then the one at its HV side, and the Ik″ column shows the level at the MV bus. The SLD names it, for example 132/11 kV 40 MVA.' }
    ]
  },
  {
    version: '2.491', date: '2026-12-17',
    items: [
      { title: 'HV/MV and MV/MV intake transformers in the fault calculations', text: 'A grid source on the MV side can now carry an HV/MV or MV/MV transformer, with the fault level entered at its HV side. Fault levels, RMU checks, load flow and the SLD short circuit then use the level at the MV bus through that transformer, and the report names it. Intake ratings run from 3.15 to 100 MVA, and the typical impedance bands now continue above 6.3 MVA. The fields to add one on the MV side are not in a form yet; that change waits for approval.' }
    ]
  },
  {
    version: '2.490', date: '2026-12-17',
    items: [
      { title: 'MV side has tabs and a Substations grid', text: 'MV side has tabs: Substations, Transformers, RMUs, Grid & generators. The Substations tab lists one row per transformer under merged substation, loop and RMU cells; edit names, loop, RMU configuration and kVA in place; Ctrl+Enter inserts a transformer below.' }
    ]
  },
  {
    version: '2.489', date: '2026-12-17',
    items: [
      { title: 'Step-up transformers sized from the source', text: 'When you first enter a step-up transformer for a generator, PV, battery or wind source on the MV side, it now starts at the next standard size at or above the source\'s rated kVA (all its sets together), with the typical impedance for that size (from your Transformers catalogue when it has one), instead of the source\'s exact kVA at 6 %. A step-up is sized from what the source puts out, not from load. Step-ups already entered stay as they are. The fault level, load flow and SLD short-circuit paths now share one check of when a step-up is complete.' }
    ]
  },
  {
    version: '2.487', date: '2026-12-17',
    items: [
      { title: 'One typical impedance for every new transformer', text: 'A transformer added on the SLD, by Fed from → transformer, from the Space plan, as a TCL summary row or in line on a cable now gets its impedance from the same place: your Transformers catalogue, else the typical value for its rating (4 % up to 630 kVA, 5 % up to 1,250, 6 % up to 2,500, 7 % above). A 1,000 kVA transformer dropped on the SLD now starts at 5 % instead of 6 %, and a Space plan transformer up to 630 kVA at 4 % instead of 5 %. Impedances already stored on a project\'s transformers stay as they are.' }
    ]
  },
  {
    version: '2.486', date: '2026-12-17',
    items: [
      { title: 'MV side transformers use the project\'s size list', text: 'The kVA lists in MV side → Transformers (adding transformers and each transformer card) now offer the sizes of the list chosen in Tx & Gen sizing (DEWA, market standard or your catalogue), the same list the "Size needed" figure comes from. DEWA stays the default, so a project that never changed it sees the same 500, 1,000 and 1,500 kVA choices. A rating already on a transformer stays in its list.' }
    ]
  },
  {
    version: '2.485', date: '2026-12-16',
    items: [
      { title: 'Transformer sizes from one list, and 7 % impedance above 2,500 kVA', text: 'The spreadsheet TXSIZE function, the Quick calcs transformer table and the Database template now take their sizes from the same market standard list as Tx & Gen sizing, Load assessment and Space plan (or from your Transformers catalogue), so TXSIZE can now return 1,500 kVA. The typical impedance for a transformer above 2,500 kVA, such as 3,150 kVA, is now 7 % instead of 6 % when the catalogue gives none. Impedances already stored on a project\'s transformers stay as they are.' }
    ]
  },
  {
    version: '2.482', date: '2026-12-16',
    items: [
      { title: 'Assistant commands on the command line and MCP', text: 'lvds run_command takes the Project Assistant\'s commands (create boards, a building with its levels, project details, rename panels) with the same checks and preview as the Assistant panel, and never sets ratings, cable sizes, breakers or loads. A change to what is already in the project needs the preview\'s summary typed back as a second confirmation. check_command checks a command without a project, and mv_schedule gives the MV side substation schedule.' },
    ]
  },
  {
    version: '2.481', date: '2026-12-16',
    items: [
      { title: 'MV side tab', text: 'A new MV side tab next to the SLD holds everything above the LV main boards: a substation schedule (RMUs, transformers, installed and firm N−1 kVA, demand, loading and MV current per substation, with a total row), the grid supply settings in groups, the generators and their sync panel, transformer cards with their loading and the size needed, and the substations. RMUs are listed in a side panel and edit there with the same form as Edit RMU on the SLD. Panels → Transformers has moved here; the LV side stays on the SLD and the load schedules.' },
    ]
  },
  {
    version: '2.479', date: '2026-12-16',
    items: [
      { title: 'MV switchboard and source menus on the SLD', text: 'SLD: right-click the MV switchboard to add generator sets (in parallel on a synchronising panel), solar PV, battery or wind, open or close the coupler, or switch the grid off; right-click a source to change its sets, N+1, Off or remove it. MV sources can also be dropped from the equipment strip.' }
    ]
  },
  {
    version: '2.478', date: '2026-12-16',
    items: [
      { title: 'Assistant refuses unsafe requests before reading them', text: 'The Assistant now checks every sentence first. Requests to choose ratings, cable sizes or breakers, to delete or move boards, or to add too many boards are refused, even when mixed with a normal request.' },
    ]
  },
  {
    version: '2.477', date: '2026-12-15',
    items: [
      { title: 'Edit an RMU on the SLD', text: 'Right-click an RMU on the system SLD and choose Edit RMU… (or double-click it, or press F2) to change its name, configuration, ratings (kV, A, kA for 1 or 3 s), insulation, tee-off fuse or breaker, owner, substation, loop and normally open switch in one window. A new name is carried to its transformers, fault points and earthing. The same values are still in Panels → Transformers → MV supply and RMUs.' }
    ]
  },
  {
    version: '2.476', date: '2026-12-15',
    items: [
      { title: 'MV loops for RMUs', text: 'RMUs can be grouped into MV loops (Panels → Transformers → MV supply and RMUs), each with its own feed (grid, MV switchboard, MV source or transformer), cable and rating. The SLD draws each loop as its own ring, right-click an RMU for Loop ▸, and View → Show can show one loop. The check keeps one normally open point per loop and tests each loop with the full load on one leg.' }
    ]
  },
  {
    version: '2.475', date: '2026-12-11',
    items: [
      { title: 'MV switchboard and sources on the SLD', text: 'When MV sources are entered (Panels → Transformers → MV supply and RMUs), the system SLD draws the MV switchboard between the grid source and the RMU ring: bus A, and bus B with the bus coupler (closed or open) when a source is on section B. Above the bus each source has its own column: genset (sets and N+1), solar PV, wind, battery or other, its step-up transformer and its breaker. Each bus shows its Ik″ max / min. With the grid off, the incomer is drawn open with an OFF mark and the bus levels are those of the island. Off sources are drawn dashed. The print is black and white like the rest of the sheet. Projects without MV sources draw as before.' }
    ]
  },
  {
    version: '2.474', date: '2026-12-11',
    items: [
      { title: 'MV sources on the MV switchboard', text: 'Panels → Transformers → MV supply and RMUs has a new MV sources table: gensets, solar PV, wind, battery (BESS) or other sources on the MV switchboard, each with its section (A or B), kVA per set, number of sets, N+1, X″d or fault multiple (× In), grid-forming tick and step-up transformer. Each grid source takes Off (the island case) and Coupler open ticks. Below the table the card gives the total generation, the firm (N−1) capacity and which sources hold the island.' },
      { title: 'Grid-forming solar PV and wind', text: 'Solar PV and wind on the MV switchboard take a Grid-forming tick. A ticked plant can hold the island alone, as a battery does. Unticked PV and wind follow the grid, a genset or a battery: with the grid off and nothing else to hold the island, they give no fault level instead of an overstated one.' }
    ]
  },
  {
    version: '2.473', date: '2026-12-11',
    items: [
      { title: 'Busbar riser as one outgoing way on its source board', text: 'A busbar riser now appears as a single outgoing way (feeding ACB/MCCB, busway rating and length, combined phase kW, TCL, MD and Ib) on its source board\'s Connected load & MD form, PDF/Excel export and system SLD, keeping all board totals and transformer sizing unchanged. On screen the riser row starts collapsed and expands read-only indented tap-off sub-rows; PDF and Excel print one riser line with a Note listing the tap-offs; the SLD draws one outgoing breaker feeding a busway trunk with individual tap-off units to each floor board.' }
    ]
  },
  {
    version: '2.472', date: '2026-12-10',
    items: [
      { title: 'Earth riser sheet conductors, vertical length and BOQ earthing items', text: 'The earthing riser diagram now adds a Panel conductors column to the floor earth bar schedule (showing each bar\'s incoming protective conductor sizes) and states the riser cable\'s vertical length from the level heights in the notes. BOQ section I (Earthing) now includes floor earth bars with two test links, the earth riser cable (vertical length plus an editable allowance per bar, default 0.5 m, in the Earthing settings drawer), the LV room earth cable and panel earth conductors grouped by size.' }
    ]
  },
  {
    version: '2.471', date: '2026-12-10',
    items: [
      { title: 'Fault levels: MV sources in every project', text: 'MV generator sets, solar PV, battery storage and wind on the MV switchboard now count in the fault levels of full projects too (board by board), including the grid-off island case and MV fault points.' }
    ]
  },
  {
    version: '2.470', date: '2026-12-10',
    items: [
      { title: 'Boards by level sheet: SMDB branches, grouping and cable feeder schedule', text: 'The Boards by level riser sheet now shows each SMDB outgoing and floor feeder with its own breaker and cable label plus panel rating, groups floors or panels only when kind, breaker and cable all match (giving an upsized floor its own row), adds a feeder schedule under cable risers (floor, board, breaker, cable, length, voltage drop and fault level at the board), and references the panel schedule sheets and earth riser sheet in the notes.' }
    ]
  },
  {
    version: '2.469', date: '2026-12-10',
    items: [
      { title: 'Short circuit: MV sources', text: 'Short circuit: MV sources (generator sets on a sync panel, solar PV, battery storage, wind) on the MV switchboard, with the grid-off island case and an open MV bus coupler (calculation groundwork; the drawing follows).' }
    ]
  },
  {
    version: '2.467', date: '2026-12-10',
    items: [
      { title: 'Busbar riser stacks, downstream panels and tap-off details', text: 'On the Busbar riser drawing, panels fed by an SMDB on its own floor now stack vertically on one branch with non-overlapping cable labels, growing only the rows that hold a stack. The Busbar riser page adds a Boards on this riser card naming the panels behind each tap-off and its floor MD, plus an editable tap-off cable warning length (default 15 m). Voltage drop board rows split upstream, busway and own cable drops in their tooltip, and Board properties → Supply shows the tap-off riser, floor, cable and long-cable warning.' }
    ]
  },
  {
    version: '2.466', date: '2026-12-10',
    items: [
      { title: 'Busbar riser sheet: tap-off schedule and load box', text: 'The busbar riser sheet now prints a load box at the top of each riser (TCL, DF, MD and Ib, the feeding breaker and the busway) and a tap-off schedule under the drawing: each floor\'s board with the panels it feeds, TCL, DF, MD, tap-off unit, MCCB, the fault level at the tap-off and the voltage drop at the board. The main panel shows its TCL, DF and MDL.' }
    ]
  },
  {
    version: '2.465', date: '2026-12-10',
    items: [
      { title: 'Earth riser cables are checked', text: 'Earth pits → Checks now lists an Earth riser group. The riser cable is checked against the most onerous panel above the LV room floor, and the LV room cable against every panel on the riser (IEC 60364-5-54: the larger of Table 54.2 and the adiabatic size, with k from the cable\'s insulation and the project ambient). A cable that is too small shows "needs … mm²" in the settings drawer with a Use button, and a to-do on the Dashboard.' }
    ]
  },
  {
    version: '2.464', date: '2026-12-10',
    items: [
      { title: 'Design CAD → Sheets shows plan sheets only', text: 'The Design CAD sheet manager now lists, counts, filters and exports the plan sheets (lighting, power, ELV and containment layouts). SLD, riser and earthing sheets stay in SLD → Sheets, with a link at the foot of the list.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.463', date: '2026-12-10',
    items: [
      { title: 'Cable sizing uses aluminium data for voltage drop', text: 'Fix and recommended sizes now check voltage drop with the cable\'s own data (aluminium, single-core, busduct) on every circuit, not copper; a motor\'s suggested size also keeps the starting drop within its limit. Copper circuits size as before. Bad numbers (negative load or length, a power factor outside 0 to 1, a missing voltage) now show as an error instead of a plausible result.' }
    ]
  },
  {
    version: '2.462', date: '2026-12-10',
    items: [
      { title: 'The assistant renames panels', text: 'Type "rename panels by level" (or "rename SMDBs on L1 by level"), "renumber SMDBs from 5" or "rename DB-03 to DB-KITCHEN". The assistant lists every old and new name first and stops on a name that is already taken; Rename applies it as one Undo step, and feeders, sheets and earthing follow the new names as they do on the Panels page. Delete and move stay on the board\'s menu.' }
    ]
  },
  {
    version: '2.461', date: '2026-12-10',
    items: [
      { title: 'PV rise case: busbar risers and in-line transformers count the export', text: 'In the rise case of the Voltage drop tab, the export of PV, battery and wind now also lowers the drop on a busbar riser, section by section with the export of every floor tapped at or above it, and through an in-line transformer. Before, only the cables on the path were corrected, so boards on a riser or below an in-line transformer showed less rise than they get.' }
    ]
  },
  {
    version: '2.460', date: '2026-12-10',
    items: [
      { title: 'The specification change list shows a clause whose project value changed since the issue as Value changed, with the old and new value', text: 'Issuing a specification revision records the project values filling its clauses, so when a linked project value changes later, the clause gets a revision mark and appears in the change list as Value changed with the old and new value.' }
    ]
  },
  {
    version: '2.459', date: '2026-12-10',
    items: [
      { title: 'The assistant shows new boards faded on the SLD before you create them', text: 'While the Assistant shows "Create N boards", the single-line diagram draws the result with the new boards and their incomers faded and a "Preview · N boards · not created yet" label. Nothing is added until you press Create; Cancel, a new command or closing the panel clears the preview. The preview is never exported or printed.' }
    ]
  },
  {
    version: '2.458', date: '2026-12-10',
    items: [
      { title: 'Transformer sizing counts only the capacitor steps that switch in', text: 'With power factor correction included, transformer sizing now takes off the kvar the automatic capacitor banks actually switch in at the design load, not their full installed rating. On small boards, where a step would make the board leading, the transformer is no longer sized as if the correction were there.' }
    ]
  },
  {
    version: '2.457', date: '2026-12-10',
    items: [
      { title: 'Board demand and phase balance: PV, battery and wind are no longer counted as load', text: 'A board\'s demand kW, the R / Y / B demand totals on load schedules and the SLD, and the phase currents and neutral current of the phase balance now leave generation circuits out, as the board totals and transformer sizing already did. This changes the board rows of the Voltage drop table, the per-board kW in the revision comparison and the total in the OpenDSS export on projects with PV. A generation circuit\'s own row still shows its kW.' }
    ]
  },
  {
    version: '2.456', date: '2026-12-10',
    items: [
      { title: 'The specification change list shows a clause moved to another place as Moved, with the number it had', text: 'A clause moved to another section or reordered within its section is marked as Moved with its previous clause number; a clause that was both moved and reworded stays Changed and notes where it moved from.' }
    ]
  },
  {
    version: '2.455', date: '2026-12-10',
    items: [
      { title: 'Power factor calculations ignore bad numbers instead of giving odd results', text: 'Negative or empty kW, kVA, kWh, kvar and step values from Excel imports or the command-line tools now count as zero, an invalid power factor falls back to the default, and a board that needs no capacitor bank shows exactly 0 kvar. Valid inputs give the same results as before.' }
    ]
  },
  {
    version: '2.454', date: '2026-12-10',
    items: [
      { title: 'Load flow: PV, battery and wind are no longer counted as load', text: 'The per-phase load flow now works each board at full load with the generation off, as the voltage drop study does. Before, a PV, battery or wind circuit\'s kW was added to the load, which overstated the drop, the neutral current and the unbalance.' }
    ]
  },
  {
    version: '2.453', date: '2026-12-10',
    items: [
      { title: 'Project Assistant: set up boards and ask about the project by typing', text: 'Press Assistant in the top bar and type, for example, "1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02" or "Building A with ground, 1st to 3rd floor and roof". It shows what it would add and changes nothing until you press Create; one Undo removes it. You can also ask "What is failing?" or "What feeds DB-03?" and click a row to go there. It runs on this computer and reads only what you type. In Search ⌘K, "Ask the assistant" sends your text to it.' }
    ]
  },
  {
    version: '2.452', date: '2026-12-10',
    items: [
      { title: 'The power factor study no longer over-corrects small boards', text: 'When one capacitor step is bigger than the board needs, the study now counts only the steps the automatic bank would really switch in without going leading, as the board totals already do. PF, kVA and released capacity after correction follow that, and the row warns and suggests a smaller step.' }
    ]
  },
  {
    version: '2.451', date: '2026-12-10',
    items: [
      { title: 'Opening a Word specification reads symbols, merged table cells and tracked moves correctly', text: 'Word import now maps common electrical Symbol characters to Unicode, aligns horizontally merged table cells, omits tracked moved-from text, and keeps lines starting with a value and unit as clauses.' }
    ]
  },
  {
    version: '2.450', date: '2026-12-10',
    items: [
      { title: 'Command-line tools can check and export the specification', text: 'Headless CLI and MCP tools now include spec_check (included sections, missing project values, revisions and changes) and export_spec_docx (Word export of the specification).' }
    ]
  },
  {
    version: '2.449', date: '2026-12-09',
    items: [
      { title: 'Voltage drop: PV, battery and wind are no longer counted as load', text: 'The voltage drop of a cable above a PV, battery or wind circuit is now worked at full load with the generation off, as it is at night. Before, the generation circuit\'s kW was added to the load, which overstated the drop on projects with PV. The design current used for cable sizing still counts it.' }
    ]
  },
  {
    version: '2.448', date: '2026-12-09',
    items: [
      { title: 'Sheets on the SLD tab', text: 'SLD, riser and earthing sheets open and print without leaving the SLD tab; plan sheets stay in Design CAD → Sheets.' }
    ]
  },
  {
    version: '2.447', date: '2026-12-09',
    items: [
      { title: 'Board sheets: fewer settings', text: 'Board sheets no longer show Cable text and Values printed, which do not change them.' }
    ]
  },
  {
    version: '2.446', date: '2026-12-09',
    items: [
      { title: 'Plan sheets apart from the SLD', text: 'On a plan sheet Side by side is off (it showed the one-line diagram), the Cable text and Values printed settings are hidden where they change nothing (plan, riser, earthing and legend sheets), and the + New sheet menu now has SLD, Riser, Earthing and Plans headings.' }
    ]
  },
  {
    version: '2.445', date: '2026-12-09',
    items: [
      { title: 'PV rise case on the Voltage drop tab', text: 'When a PV, battery or wind circuit is drawn, a small table under the Voltage drop table gives two cases: the drop with full load and the generation off, and the rise with light load (10 % of full by default, editable there) and every generation circuit at full output. Rise shows as +x.xx, drop as −x.xx, to each busbar and at the generation circuit. The generation circuit carries a small rise case note on the drawing.' },
      { title: 'Voltage rise limit on the Source', text: 'A free figure on the first board\'s Source (Voltage rise limit, %), also typed from the table. With none set the table says no limit set and shows no tick or cross.' }
    ]
  },
  {
    version: '2.444', date: '2026-12-09',
    items: [
      { title: 'Short circuit tab: only what a fault study needs', text: 'The Short circuit tab of the SLD now leaves out the earth pits, the TCL, MDL and location lines of the board box, the demand of the loads (motors and generation keep their kW), the current, voltage, ΔV, PF and loading figures whatever layers are on, the earth loop figures, the status dots, and the legend entries for breakers, isolators, meters and instruments it does not draw. Ik″, Isc, the fault marks and the cable labels stay. Nothing is taken out of the project: the System diagram tab draws all of it as before.' }
    ]
  },
  {
    version: '2.443', date: '2026-12-09',
    items: [
      { title: 'Automatic SLD sets keep your other sheets', text: 'Splitting panels into sheets, or making an automatic SLD set, now keeps your plan, riser, earthing and legend sheets — only the SLD sheets are replaced.' }
    ]
  },
  {
    version: '2.442', date: '2026-12-09',
    items: [
      { title: 'Short circuit: Fed by on a cable fault', text: 'The Fed by shares of a fault point on a cable now split the fault current between the two ends of the cable: the board it leaves (its supply, generators and the other circuits\' sources) and what lies beyond the cable (a motor on it, or the sources below the board it feeds). The share from the far end grows as the fault moves along the cable towards it, and the shares add up to Ik″.' }
    ]
  },
  {
    version: '2.441', date: '2026-12-09',
    items: [
      { title: 'Short circuit: a fault on a cable is fed from both ends', text: 'A fault point on a cable now counts the running motors, generators and wind machines beyond it feeding in from the far end of the cable, not back through the board it leaves. The fault points table and the network solver now agree on every cable (before, a fault on the cable to a board with a large motor read up to 1.5 % low).' }
    ]
  },
  {
    version: '2.440', date: '2026-12-08',
    items: [
      { title: 'Motor starting tab on the SLD', text: 'A seventh SLD tab (⌘8) draws the sources, transformers, generators, busbars, the cables to the motors, the motors with their starters and the other load, with no switchgear. It shows the start current of each motor and the voltage dip when it starts: at its terminals (can it start) and at the busbars (what the other loads see). The dip is worked from the impedances of the source and transformer, or of the generator on its transient reactance X′d, the cables, and the motor at standstill at its start power factor. Each motor starts alone with the others running; Start on switches between the grid and the generator alone when a generator is drawn. A Motor starting table under the diagram lists each motor on each source, worst first, and the inspector of a motor sets its starter, its start current (× Ir) and its start power factor. Limits: 15 % at the terminals and 10 % at the busbar, both in Project settings.' },
      { title: 'Suggest starters', text: 'For each motor that does not start within the limits and has no starter typed, Suggest starters marks the first of direct on line, star-delta, soft starter and drive that passes on every source. It is marked as suggested until you choose the starter yourself; a starter you typed is never changed. One undo step.' },
      { title: 'Quick study: Motor starting', text: 'The Quick study dialog now offers Motor starting beside Short circuit and Voltage drop. It opens on the Motor starting tab with the transformer, generator, boards, cable, motor and a new Other load item (kW, power factor) on the strip. Turn into full project brings every tab back, and Recent shows a Motor starting study badge.' }
    ]
  },
  {
    version: '2.439', date: '2026-12-08',
    items: [
      { title: 'Voltage drop tab on the SLD', text: 'A sixth SLD tab draws the network for a voltage drop check: each cable to a board shows its size, length, design current and own drop, each board shows its drop from the transformer terminals, and each board\'s worst final circuit hangs under it with its total against the limit. A Voltage drop table under the diagram lists the worst path first; a selected board shows the path, the room left for final circuits, and Suggest cable sizes marks the smallest size that meets the limit, never changing a size you typed. Nothing in the project changes.' },
      { title: 'Quick study: Voltage drop', text: 'The Quick study dialog now offers Voltage drop beside Short circuit. It opens on the Voltage drop tab with the transformer, boards, cable and a new Load point item (kW, power factor, cable size, length). Turn into full project brings every tab back, and Recent shows a Voltage drop study badge.' }
    ]
  },
  {
    version: '2.438', date: '2026-12-08',
    items: [
      { title: 'Short circuit: PV, battery and wind add fault current', text: 'A generation circuit (Solar PV, Battery, or a wind turbine) now feeds a fault on its board as an inverter: about 1.2 times its rated current, behind its own cable. Set the kind, the inverter kVA and the fault multiple on the circuit. Each board with such circuits gets a running case tick, and the Fed by column lists them. With the supply off, an island on inverters alone is flagged under the fault table.' }
    ]
  },
  {
    version: '2.437', date: '2026-12-08',
    items: [
      { title: 'Short circuit: running cases', text: 'The fault points table now takes Ik″ max from the strongest running case and Ik min from the weakest, each with the case name. A row of chips above the table lists the cases (All sources and Weakest supply alone to start with); click one to tick which supplies, generators and motors run, or use + Add case, for example Generator only (island).' }
    ]
  },
  {
    version: '2.436', date: '2026-12-08',
    items: [
      { title: 'Short circuit: devices still to choose', text: 'After a study is turned into a full project, each breaker or isolator still to be chosen shows as a dashed ? on the System diagram tab, with the duty it must meet (for example MCCB, Icu 35.9 kA, Icm 86.6 kA) as its tooltip, and as a line in the project to-do list. Click it to open the circuit or board as before; typing the Icu or Icm of a suggested breaker accepts it.' }
    ]
  },
  {
    version: '2.435', date: '2026-12-08',
    items: [
      { title: 'Short circuit: Turn into full project', text: 'Turn into full project (SLD ribbon, Project group, or Project settings) now opens a preview first: what stays as drawn, which tabs and fields come back, and what is left as to-do. A fault-duty table lists the Icu, Icm and Icw each incomer and outgoing breaker must meet (an isolator is checked on Icw, never Icu). Optionally suggest breakers from the fault level, marked suggested, and keep a copy of the study. Undo turns it back.' }
    ]
  },
  {
    version: '2.434', date: '2026-12-08',
    items: [
      { title: 'Short circuit tab on the SLD', text: 'A fifth SLD tab draws the network for a fault study: sources, transformers, busbars, cables and fault points, without breakers, isolators or ratings. Nothing in the project changes.' }
    ]
  },
  {
    version: '2.433', date: '2026-12-08',
    items: [
      { title: 'Projects: Quick study', text: 'A Quick study button on Projects home starts a short circuit study without project setup: name, LV voltage, then the grid, transformer and main board, an LV supply with its fault level, or a copy of the sources, transformers, boards and cables of another project. It opens on the SLD, and the Recent card is marked Short circuit study.' }
    ]
  },
  {
    version: '2.432', date: '2026-12-07',
    items: [
      { title: 'Short circuit: what feeds each fault', text: 'The fault points table has a new Fed by column: the transformer, generator and motors, each with its share of the fault current, in kA. Generators and motors at the LV board now also add to a fault on the MV side, through the transformer.' },
      { title: 'Short circuit: motors and minimum fault', text: 'Running motors now count in a short circuit study unless you switch them off in the project settings. The minimum fault current is worked out the same way on every network: motors off, a generator in parallel with the supply off.' }
    ]
  },
  {
    version: '2.431', date: '2026-12-07',
    items: [
      { title: 'SLD: a clearer fault point mark', text: 'A fault point is now a small solid bolt at the place of the fault, with its number and Ik″ on one line beside it ("F2 35.9 kA"), no box. On a cable it leans left so the cable text stays clear.' }
    ]
  },
  {
    version: '2.429', date: '2026-12-07',
    items: [
      { title: 'Design CAD: Rescale annotation (RESCALE)', text: 'Moving a plan from 1:100 to 1:200? RESCALE resizes the texts, notes, dimensions, leaders, tags, keynotes and clouds already drawn so they print the same size, and sets the new annotation scale. Walls, trays and devices are left as they are.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Check text sizes (ANNOCHECK)', text: 'ANNOCHECK checks every layout, or a paper and scale you type, for texts that would print below 1.8 mm (or 2.5 mm), heights outside the ISO series, mixed heights on a layer, overlapping texts and dimensions typed over. Step through them, pick them all, or fix the small ones in one go.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.428', date: '2026-12-07',
    items: [
      { title: 'Design CAD: Tables panel', text: 'Annotate has a Tables panel after Tags. Table (TABLE, TB) asks for the rows, columns and a heading, then where its top left corner goes; it is drawn as lines and texts on LV-ANNO at the annotation text height, so it prints and saves to DXF and DWG as any line and text. Edit a cell with ED or a double-click. Count (COUNT) and Lengths (LENSUM) are beside it, working as before. Tables made from project data come next.' }
    ]
  },
  {
    version: '2.427', date: '2026-12-07',
    items: [
      { title: 'SLD: your transformer name', text: 'A transformer\'s name on the single line diagram is now the reference typed on its summary row (for example T1). Blank keeps TX-1, TX-2 and so on.' },
      { title: 'SLD: fault marks on end boards and their circuits', text: 'Fault points on a distribution board drawn as an end symbol (F4A, F4B…) and on the final circuits inside it (F5…) now appear beside the symbol, with their fault level when the study is on.' },
      { title: 'SLD: labels below end boards no longer collide', text: 'The TCL and MDL under neighbouring end boards are now on two lines, so they stay inside their own column.' }
    ]
  },
  {
    version: '2.426', date: '2026-12-07',
    items: [
      { title: 'Cable data saved in the project', text: 'A project file can now carry its own cable rows (R, X and current ratings per size). They are used before Cables.xlsx, so the project gives the same results on any machine. Projects without them are unchanged.' }
    ]
  },
  {
    version: '2.425', date: '2026-12-07',
    items: [
      { title: 'Panel diversity in the incomer current (option)', text: 'A new project setting, off by default, lets each panel\'s diversity factor reduce the demand it passes up: the design current of its incomer cable and breaker and the totals of the boards above. Projects keep their results until it is switched on.' }
    ]
  },
  {
    version: '2.424', date: '2026-12-06',
    items: [
      { title: 'Short circuit study follows a generator to the LV board', text: 'The board study now follows a generator set through its step-up transformer, a busduct and an 11 kV cable to the LV board (the island sample matches its hand calculation at F1). The earth fault loop below an in-line transformer now counts the source above it, so Ze may read higher.' }
    ]
  },
  {
    version: '2.423', date: '2026-12-07',
    items: [
      { title: 'Equipment library first', text: 'The SLD\'s right-hand panel now opens on the equipment library. Pick a board, a circuit or a busbar and it shows its properties; click the empty drawing, on the system diagram or the Board tab, and the library comes back.' }
    ]
  },
  {
    version: '2.417', date: '2026-12-06',
    items: [
      { title: 'Capacitor ratings above 690 V', text: 'Power factor correction now picks an 800 V or 880 V capacitor rating when a 690 V system or its detuning reactor needs more than 690 V, instead of a rating below the requirement.' }
    ]
  },
  {
    version: '2.415', date: '2026-12-06',
    items: [
      { title: 'Busbar riser: each floor at its own height', text: 'A busbar riser now takes each tap-off\'s height from its level in Building information, so a taller ground floor or podium lengthens the busway above it. Projects with busbar riser floors on levels get new busway lengths, voltage drop and fault figures. "One height" on the Busbar riser page keeps the single floor-to-floor height.' }
    ]
  },
  {
    version: '2.414', date: '2026-12-06',
    items: [
      { title: 'Equipment library in the right-hand panel', text: 'On the SLD the equipment library is now the Equipment tab beside Properties, full width with category tabs, search and favourites. Click the empty drawing and it shows the library; pick a board or a circuit and it shows its properties. The thin strip is gone, so the drawing is wider (it comes back if you hide the panel, and in the SLD window).' }
    ]
  },
  {
    version: '2.413', date: '2026-12-06',
    items: [
      { title: 'Let-through energy on the protective conductor', text: 'When a breaker trips instantaneously and its let-through I²t is typed, the protective conductor also passes the earth fault check when k²S² is at least that I²t.' }
    ]
  },
  {
    version: '2.412', date: '2026-12-06',
    items: [
      { title: 'More calculation checks', text: 'More regression tests now check protection curves, transformer checks, motor starting, busbar factors, power factor correction and transformers in parallel against hand calculations.' }
    ]
  },
  {
    version: '2.410', date: '2026-12-06',
    items: [
      { title: 'Earth fault trip margin for new projects', text: 'New projects start with an earth fault trip margin of 1.2: instantaneous tripping needs a fault current of at least 1.2 times the trip current. Existing projects keep their setting; change it in the project settings.' }
    ]
  },
  {
    version: '2.409', date: '2026-12-06',
    items: [
      { title: 'Design CAD: Centre lines panel', text: 'Annotate has a Centre lines panel. Centre mark (CENTERMARK, CM): click a circle or arc for a horizontal and a vertical centre line through its centre. Centre line (CENTERLINE): click two lines for a centre line midway between them. Both are lines in the Center linetype on LV-ANNO, 3 mm on paper past what they mark; they work on the drawing opened too.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.407', date: '2026-12-06',
    items: [
      { title: 'Busduct as a feeder conductor', text: 'A feeder can now be a busduct instead of a cable: tick Busduct in the circuit form and enter R and X per metre, the PE resistance and the rating. The fault levels, earth loop and voltage drop use its length times those values, and it is not listed as a cable.' }
    ]
  },
  {
    version: '2.403', date: '2026-12-06',
    items: [
      { title: 'Protection checks in the fault study', text: 'A phase-neutral fault (maximum and minimum) through each cable\'s neutral in the short circuit report. Optional breaker data: making capacity Icm (checked against the peak current), clearing time and let-through I²t (a phase conductor adiabatic check at the maximum fault), and the incomer\'s Icu, Icm, Isd, tsd and Ii (or off). An optional margin on the earth fault trip check (1.2 is usual). Blank fields keep the results as before.' }
    ]
  },
  {
    version: '2.400', date: '2026-12-06',
    items: [
      { title: 'Design CAD: Clean-up and text tools', text: 'OVERKILL removes duplicate and overlapping lines after tracing (trays and routes are never touched). TSUM totals the loads or lengths in picked texts; TXT2MTXT joins single-line texts into one note. JUMP draws half-circles where wires cross.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Switch control lines (SWLINK)', text: 'Pick a switch and the lights it controls: SWLINK draws a dashed line from the switch to each light. It follows when they move and shows red on screen when one is erased.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.398', date: '2026-12-06',
    items: [
      { title: 'Design CAD: Mask and the Markup panel', text: 'Annotate → Markup has Mask (MASK or WIPEOUT): two corners, or P and its points, cover what is under it in the paper colour, to keep tags readable over trays and the underlay. Its outline shows only when picked; it prints white and saves to DXF and DWG as a solid hatch on LV-MASK. Revision cloud sits beside it, with North arrow.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.395', date: '2026-12-06',
    items: [
      { title: 'Missing cable lengths flagged', text: 'A negative or blank cable length no longer gives a voltage drop, fault level or earth loop figure; the circuit fails its checks until a length is entered.' }
    ]
  },
  {
    version: '2.394', date: '2026-12-06',
    items: [
      { title: 'The busway in the voltage drop and fault calculations', text: 'A board on a busbar riser tap-off is now fed through the busway up to its floor and then its own cable, so projects with busbar risers get new voltage drop, fault level and earth fault loop figures. The tap-off breaker is checked against the fault at its tap-off.' }
    ]
  },
  {
    version: '2.393', date: '2026-12-06',
    items: [
      { title: 'Design CAD: Leaders and Tags panels', text: 'Annotate now has a Leaders panel and a Tags panel. Leaders: Multileader, the multileader style list, a layer list for new multileaders (LV-ANNO as before, the current layer, or a layer you choose; MLEADERLAYER), and Add leader, Remove leader, Align and Collect. Tags: Room tag, Tag all rooms and Keynote.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.391', date: '2026-12-06',
    items: [
      { title: 'Design CAD: Layer tools', text: 'LAYCUR moves what is picked to the current layer, COPYTOLAYER copies it to another, LAYMRG merges one drawn layer into another and LAYWALK shows the layers one at a time (Esc puts them back). Trays and cable routes stay on their own layers. Also in the right-click Layer menu.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: ID and ANGLE', text: 'ID gives a point\'s coordinates in metres; ANGLE gives the angle between two lines.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.382', date: '2026-12-06',
    items: [
      { title: 'More calculation checks', text: 'More regression tests now check cable sizing, voltage drop, short circuit and earth fault loop results against hand calculations.' }
    ]
  },
  {
    version: '2.381', date: '2026-12-06',
    items: [
      { title: 'In-line transformer feeders and the authority table', text: 'The cable–breaker table and the DB feeder minimum no longer apply to a feeder through an in-line transformer, whose breaker and cable are on different voltages; the normal checks still apply.' }
    ]
  },
  {
    version: '2.380', date: '2026-12-06',
    items: [
      { title: 'Each board\'s voltage shown everywhere', text: 'The single line diagram, sheets, reports and exports now use each board\'s own voltage, and show the breaker current on its own side of an in-line transformer.' }
    ]
  },
  {
    version: '2.379', date: '2026-12-06',
    items: [
      { title: 'BCF issues with BIM teams', text: 'Review comments go out as a BCF 2.1 file for BIM coordination tools, and BCF files coming back add new topics as review comments and replies to the history of the comment they answer. A BCF status never closes a comment; the reviewer does. From the headless tools for now.' }
    ]
  },
  {
    version: '2.378', date: '2026-12-06',
    items: [
      { title: 'Rooms and levels from IFC models', text: 'Open an .ifc model in the Inbox to bring in its spaces as rooms with their floor areas. A later revision of the same model updates the rooms by GlobalId. The headless tools can also add the model\'s storeys as levels, with floor-to-floor heights from their elevations.' }
    ]
  },
  {
    version: '2.377', date: '2026-12-06',
    items: [
      { title: 'Load schedule', text: 'Emergency tab keeps EMDB → ESMDB → EDB order' }
    ]
  },
  {
    version: '2.374', date: '2026-12-06',
    items: [
      { title: 'Design CAD: Linked device tags (DTAG)', text: 'Pick devices or boards and DTAG writes a tag beside each one: its circuit, load, type, room or all of them, beside it, on a leader or in a box. Each tag remembers its device: when the circuit or room changes, the tag turns amber on screen, and DTAG U brings every tag up to date. Printed sheets show plain text. Also in the device right-click menu.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.372', date: '2026-12-06',
    items: [
      { title: 'DXF equipment tags written up', text: 'contracts/lvds-dxf-tags.md describes the LVDS tags in DXF and DWG files (board, circuit, cable route, tray, board position), so other CAD and BIM programs can read them or write cable routes the app measures.' }
    ]
  },
  {
    version: '2.369', date: '2026-12-06',
    items: [
      { title: 'Breaker before an in-line transformer', text: 'The breaker on the board above an in-line transformer is now checked against the current on its own side of the transformer, not the cable current behind it.' }
    ]
  },
  {
    version: '2.368', date: '2026-12-05',
    items: [
      { title: 'Transformer load loss Pk', text: 'A Pk (kW) field on a transformer, main or in-line, gives its resistance per IEC 60909-0, at 20 °C for maximum fault currents and 75 °C for minimum. Leave it blank to keep the X/R.' }
    ]
  },
  {
    version: '2.367', date: '2026-12-05',
    items: [
      { title: 'Generator fault current: KG and Ra', text: 'The maximum fault current of a generator now applies the IEC 60909-0 correction factor KG (about 4 % higher for X″d 15 %). A new Ra (%) field on the generator supply and on the standby set takes the armature resistance; leave it blank to keep the X/R.' }
    ]
  },
  {
    version: '2.364', date: '2026-12-04',
    items: [
      { title: 'Grips on a block\'s attribute texts', text: 'Design CAD: a picked block shows a grip on each of its attribute texts; drag one to move just that text.' }
    ]
  },
  {
    version: '2.363', date: '2026-12-04',
    items: [
      { title: 'Load schedule: Filter for many panels', text: 'When a tab has more panels than fit on the row, a Filter button (Floor, Fed from, Status) and a searchable "+ n more" list take over. Panels now follow number order (DB-1, DB-2 … DB-83), including the ribbon\'s previous / next.' }
    ]
  },
  {
    version: '2.362', date: '2026-12-04',
    items: [
      { title: 'Transformer in line, in any project', text: 'Drop an in-line transformer on a circuit between two boards in a full project too: the fault levels, earth loop and voltage drop at the board below now include it (a delta winding starts a new earth loop). A short circuit study with several voltages can turn into a full project.' }
    ]
  },
  {
    version: '2.361', date: '2026-12-04',
    items: [
      { title: 'Move the whole Design CAD page from a tab', text: 'Right-click a drawing tab in the main window: below Move to new window (that drawing only) is Move Design CAD to new window, which moves the whole page, as the button at the end of the tab row does.' }
    ]
  },
  {
    version: '2.360', date: '2026-12-04',
    items: [
      { title: 'Boards at their own voltage', text: 'A board with its own voltage now uses it for its currents, voltage drop, earth loop and fault levels; projects with one voltage give the same results as before.' }
    ]
  },
  {
    version: '2.359', date: '2026-12-04',
    items: [
      { title: 'Drag a tab out to its own window', text: 'Drag a drawing tab in Design CAD, or an SLD tab, out of the window to give it a window of its own. Drag it back onto the tab row of the main window to put it back.' }
    ]
  },
  {
    version: '2.358', date: '2026-12-03',
    items: [
      { title: 'In-line transformer in a short circuit study', text: 'Drop an In-line transformer on the cable to a board: the board below takes its secondary voltage, and the fault table, marks and board labels read the whole network at each voltage level.' },
      { title: 'Short circuit reference drawing', text: 'A sample project in docs/samples/short-circuit-study: source, RMU, transformers, generator and cables with fault points F1 to F4.' }
    ]
  },
  {
    version: '2.357', date: '2026-12-04',
    items: [
      { title: 'A drawing in its own window', text: 'Right-click a drawing\'s tab in Design CAD and choose Move to new window: that drawing opens in a window of its own, so two plans can sit side by side. Close the window, or choose Move to main window on its tab, to bring it back.' }
    ]
  },
  {
    version: '2.356', date: '2026-12-04',
    items: [
      { title: 'Minimum MV fault level', text: 'Each grid source under MV supply and RMUs takes a minimum fault level (Min MVA or kA) beside the maximum. The minimum fault currents per board, the earth fault loops and the network fault study use it, so a weak MV supply no longer gives an overstated minimum. Left blank, the maximum is used as before.' }
    ]
  },
  {
    version: '2.355', date: '2026-12-04',
    items: [
      { title: 'Minimum fault current per board', text: 'The short circuit report and the fault point table now give Ik min beside Ik″ max: c min 0.95, cables at 80 °C, a generator source on its sustained current or X′d, an LV supply on its minimum fault level when typed, and no running motors. An MV source is taken at its fault level, as there is no minimum to type for it yet.' }
    ]
  },
  {
    version: '2.354', date: '2026-12-04',
    items: [
      { title: 'Minimum fault current: cables at 80 °C', text: 'The network fault study now takes cable resistance at 80 °C (1.24 × the 20 °C value) for the minimum fault current, as IEC 60909-0 gives, so the minimum at boards fed by long cables is no longer overstated. The maximum still uses 20 °C.' }
    ]
  },
  {
    version: '2.353', date: '2026-12-03',
    items: [
      { title: 'Design CAD and SLD windows open where they were', text: 'A Design CAD or SLD window that you moved to its own window opens in the same place and size as last time, on this computer. If that screen is not connected, it opens on the main window\'s screen.' }
    ]
  },
  {
    version: '2.352', date: '2026-12-03',
    items: [
      { title: 'Short circuit study: fault table and labels', text: 'Each board shows Ik″ and ip beside its name, and each fault mark shows its Ik″. A Fault points table under the SLD lists every mark live from the drawing; click a row to pick its mark. The report and the SLD sheet print the marks with their Ik″.' }
    ]
  },
  {
    version: '2.351', date: '2026-12-03',
    items: [
      { title: 'An SLD tab in its own window', text: 'A tab of the SLD page (System diagram, Board, Earthing or Riser) can move to a window of its own: right-click the tab, or use the button at the end of the tab row. Picking a board in one window shows it in the other. Put back, or close the window, to return the tab.' }
    ]
  },
  {
    version: '2.350', date: '2026-12-03',
    items: [
      { title: 'Design CAD level tree: devices and boards', text: 'Under a level, the counts line now gives one Devices total, and a Devices list splits it into Lighting, Power and ELV. Each board says whether it is placed on the plan.' }
    ]
  },
  {
    version: '2.349', date: '2026-12-03',
    items: [
      { title: 'Short circuit study: fewer tabs and tools', text: 'In a short circuit study the ribbon shows only Project, SLD and Short circuit (the study reports and the report), and the equipment strip lists only the transformer, generator, board, cable and motor.' },
      { title: 'Turn into a full project', text: 'In Project settings, a short circuit study can be turned into a full project. Everything drawn stays and the hidden tabs, fields and tools come back. It works for one voltage level.' }
    ]
  },
  {
    version: '2.348', date: '2026-12-03',
    items: [
      { title: 'Generator minimum fault current', text: 'With a sustained fault current typed for a generator, the minimum fault current downstream of the set is now taken on a reactance, so it is no longer overstated. The set\'s own terminal current is c min × the typed multiple × rated.' },
    ]
  },
  {
    version: '2.347', date: '2026-12-03',
    items: [
      { title: 'Fault point tool on an RMU and a transformer', text: 'The Fault point tool on the SLD ribbon now also marks an RMU, or a transformer\'s MV primary: click the RMU or the transformer. It gives the same mark as the right-click Fault point.' },
      { title: 'Standby generator alone: minimum fault current', text: 'On a board with a standby set, the Earthing study and its report now also list the circuits on that board and below it with the set running alone, using its X′d (25 % when blank). Projects without a standby set show nothing new.' }
    ]
  },
  {
    version: '2.346', date: '2026-12-03',
    items: [
      { title: 'Short circuit study start', text: 'New project has a seventh start, Short circuit study. Give it a name and press Create: no parties, scope, deliverables or project folder steps. It starts with a Source, an RMU, one transformer and its board.' },
      { title: 'Only the fault data in a study', text: 'In a short circuit study the board, source and feeder forms show only what a fault level needs (source, transformer, generator X″d and X′d, cable size, length and runs). Ratings, breakers, relays, enclosure, loads and circuits are left out, and so are their to-do lines.' }
    ]
  },
  {
    version: '2.345', date: '2026-12-03',
    items: [
      { title: 'Design CAD in its own window', text: 'Right-click a drawing tab and choose Move to new window, or use the button at the end of the tab row. The window holds the Design CAD tools and the drawing, so it can go on a second screen. Put back in main window, or closing the window, brings it back. Show on plan from the SLD brings the window forward.' },
    ]
  },
  {
    version: '2.343', date: '2026-12-03',
    items: [
      { title: 'Design CAD: blocks with moved attribute text show one grip', text: 'A block of the opened drawing whose attribute text was moved now also shows one grip at its base point; the text stays where it was.' }
    ]
  },
  {
    version: '2.339', date: '2026-12-03',
    items: [
      { title: 'Design CAD: Tray tags (TRAYTAG)', text: 'Pick trays and TRAYTAG repeats each tray\'s label along it at the spacing you type (6 m first), keeping clear of the label at its middle and of bends. Also in the right-click Tray tools.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Count names devices and makes tables', text: 'COUNT now names devices as the device library does (Light, Twin socket), then counts by layer, draws the count as a table on the plan, or copies it for Sheets or Excel.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.338', date: '2026-12-03',
    items: [
      { title: 'Design CAD: Sum lengths (LENSUM)', text: 'Pick trays, cable routes, lines or polylines and LENSUM totals them by tray, route and layer in the command line. Each route also shows the cable length the cable schedule takes from the plan (with the rise, terminations and waste). Write the totals as a table on the plan, or copy them for Sheets or Excel.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Length labels and line labels', text: 'LENTXT writes each run\'s length beside its label; LBL writes text along a line, with the cable of a route or the size of a tray offered first. Both are also in the right-click menu of trays, routes, lines and polylines.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.337', date: '2026-12-03',
    items: [
      { title: 'Standby generator: X″d and X′d', text: 'On a board with a standby generator, type its X″d and X′d (%). A set running in parallel, the generator scenario and the changeover breaking capacity use your X″d; blank keeps 15 % and 25 %, so existing projects give the same numbers.' },
      { title: 'Fault points on an RMU and a transformer primary', text: 'Right-click an RMU or a transformer → Fault point to mark the MV side. The short circuit report gives the MV source fault level there, with the RMU checked against its rated short-time current.' }
    ]
  },
  {
    version: '2.336', date: '2026-12-03',
    items: [
      { title: 'Design CAD: base point and Show level below', text: 'PLANBASE sets a level\'s base point, and Show level below draws the level below in grey, lined up by the base points, to place risers and shafts.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.335', date: '2026-12-03',
    items: [
      { title: 'Design CAD: Plans from a folder', text: 'Plans from a folder… matches a folder of level drawings to the levels by their names; the level tree marks a level whose folder holds a newer revision.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.333', date: '2026-12-03',
    items: [
      { title: 'Short circuit sketch page removed', text: 'The SC sketch page is gone. A short-circuit-only project on the SLD is planned instead.' }
    ]
  },
  {
    version: '2.329', date: '2026-12-02',
    items: [
      { title: 'Design CAD: the Plans list is now a level tree', text: 'Buildings, levels with elevation and plan file, and each level\'s rooms, boards, devices and sheets. Right-click a level to open, replace, locate or remove its plan.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.326', date: '2026-11-26',
    items: [
      { title: 'Design CAD: a drawing\'s block moves as one block', text: 'A block of the opened drawing now shows one grip at its base point; drag it to move the whole block, which stays a block when you edit it. Blocks the app cannot show exactly (mirrored, unevenly scaled, arrays) are still taken over as their separate objects.' }
    ]
  },
  {
    version: '2.325', date: '2026-11-26',
    items: [
      { title: 'Short circuit sketch', text: 'A new page, SC sketch on the Detailed tab: draw a simple network of sources, transformers, cables, generators and motors with fault data only, and read the fault level at each point. No panel names, breakers or circuits are needed. Sketches are saved with the project.' }
    ]
  },
  {
    version: '2.324', date: '2026-11-26',
    items: [
      { title: 'Annotate: the Text panel', text: 'Text now keeps Text or Notes, whichever you used last (its arrow has both). Beside it: the text style list (choose one to make it current), a Find box (type words, Enter: find and replace them) and the height box (new text\'s height on paper, or the texts picked; varies when they differ). The text tools (Numbered text, Justify, Height, Align, Case, Frame, Mask, Copy words, Find and replace) are under the panel\'s name; its corner button opens Text style.', action: 'cad', actionLabel: 'Open Design CAD' },
    ]
  },
  {
    version: '2.323', date: '2026-11-26',
    items: [
      { title: 'Transformer primary voltage and tap', text: 'On the board form of a main board with a transformer, Primary voltage and Tap now sit beside Vector group. Pick the primary voltage from the usual list (it shows on the SLD and schedules), and a tap of −5 to +5 %. A minus tap raises the secondary voltage, so the voltage drop at every board is lower by that amount (tap −2.5 % gives +2.56 %); a plus tap does the opposite. Nothing changes until a tap is set.' },
      { title: 'Voltage lists', text: 'The system voltage box in Project settings now offers more of the usual voltages, and the Vector group box suggests the usual groups. Typing another vector group still works.' }
    ]
  },
  {
    version: '2.322', date: '2026-11-26',
    items: [
      { title: 'Generator in parallel with the supply', text: 'A board with a standby generator has a new tick box, Runs in parallel with the supply. Tick it for a set that is synchronised with the supply: its fault current then adds to the supply\'s at that board, and reaches the boards above and below through the cables. Left unticked (a set behind a changeover) nothing changes.' },
      { title: 'Motor contribution to fault levels', text: 'Project settings has a new switch, Fault levels: include the contribution of running motors. With it on, each motor adds 5 × its rated current, behind its own cable, to the fault level at its board and, through the cables, at the other boards. Motors on a variable speed drive are left out. It is off unless you turn it on, so existing projects keep their numbers. Both additions show as rows in the per-unit table of the short circuit report.' }
    ]
  },
  {
    version: '2.321', date: '2026-11-26',
    items: [
      { title: 'Load schedule: New ELCBs says what new circuits get', text: 'The New ELCBs list in the board bar now has RCBO on every circuit: circuits you add from then on get an RCBO, and the ones already on the DB keep their device. On a DB with one ELCB at the incomer the list shows ELCB-1 at the incomer and greys the sizes, because that ELCB already covers every way; RCBO on every circuit still works there, below it.' }
    ]
  },
  {
    version: '2.320', date: '2026-11-26',
    items: [
      { title: 'Design CAD: ELV devices in a colour of their own', text: 'ELV devices on the plan, their Coverage circles and the ELV items of the device palette and gallery are now rose: lighter on the dark themes, deeper on the light ones. Before, they took the accent colour, so on Graphite they looked like LV devices and on Blueprint like selected objects. Plots and PDFs stay black-and-white.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.317', date: '2026-11-26',
    items: [
      { title: 'Dimensions: Arc length, Jogged radius and Ordinate', text: 'Under Linear\'s arrow (Annotate → Dimensions): Arc length (DAR) measures along an arc, with the arc sign over its text; Jogged radius (DJO) dimensions a large arc or circle from a centre you place, with a jog in its line; Ordinate (DOR) writes a point\'s x or y from a datum (D sets the datum for the drawing; X or Y forces which).', action: 'cad' }
    ]
  },
  {
    version: '2.316', date: '2026-11-26',
    items: [
      { title: 'Dimensions: Dimension break', text: 'Annotate → Dimensions → Dimension break (DIMBREAK, beside the style list): pick dimensions, Enter, then Enter again for a gap wherever a line crosses them: walls, other dimensions, the opened drawing. Or click the objects to break at first, then Enter. R takes the gaps off. The gaps stay where they are when the lines move: break again.', action: 'cad' },
      { title: 'Dimensions: Text position', text: 'Text position (DIMTEDIT, beside the layer list): click a dimension, then where its text goes. Or type L or R for next to an extension line, C for centred, H for where its style puts it, or A and an angle to turn it. A text moved this way goes with the dimension when you move, copy or turn it.', action: 'cad' }
    ]
  },
  {
    version: '2.314', date: '2026-11-26',
    items: [
      { title: 'Cable data by type: ratings built in', text: 'With Cable data by type on, PVC, aluminium and single-core cables now have built-in current ratings for the default installation method (free air / on a tray): industry-standard values, shown as reference values like the copper ones. These cables no longer show DATA REQUIRED there. Single cores smaller than 25 mm² take the multicore rating, which is the lower one. A row in Cables.xlsx still replaces a built-in value, and other installation methods still need their rating from your datasheet.' }
    ]
  },
  {
    version: '2.312', date: '2026-11-26',
    items: [
      { title: 'Design CAD: Copy to levels', text: 'Level → Copy to levels (CL) now opens a window: tick what to copy (lights, sockets and equipment; switches and boxes; each ELV system) and the levels to copy to. For each board of this level choose the board on the other level: a light or socket goes on the same way of that board and counts on that circuit, as placing it by hand does. Where the way is missing, its devices are listed and left out. Replace first takes off what those levels already hold. One undo step for all levels. A typical level is one plan: the boards of its other floors are not changed.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.310', date: '2026-11-25',
    items: [
      { title: 'Design CAD: Socket room', text: 'Devices → Socket room (SOCK): point at a room to see sockets along its walls at the spacing you set, each turned to face into the room. Click a wall to leave it out, click a socket to take it off, then Place. The panel shows the circuits used before placing: 13 A sockets go on to the next circuit with room at the most the Rules sheet allows. Also on a room\'s right-click list.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.309', date: '2026-11-25',
    items: [
      { title: 'Room devices: all rooms like this', text: 'Room devices now has Rooms too: This room, Same type, Whole level. One approval places the template in every room of the choice: each room\'s lights on one lighting circuit (going on to the next with room), its twin sockets on the power circuit, and the ELV devices. Rooms that cannot be done are listed and left out. One undo step; up to 40 rooms and 400 devices a run.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.308', date: '2026-11-25',
    items: [
      { title: 'Fill room and Light room: all rooms like this', text: "Both tools now have Rooms: This room, Same type, Whole level. Fill room then places the ELV device in every room of that type on the level, or in every room, with one click; Light room works out each room for its own outline and puts each room's lights on one circuit, going on to the next lighting circuit with room when one is full. Rooms that fit on no circuit are listed and left out. One undo step; up to 40 rooms and 400 ELV devices a run.", action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.307', date: '2026-11-25',
    items: [
      { title: 'Design CAD: Check level', text: 'Level → Check level (CHK) lists what to look at on the level showing: rooms short of lights by the lumen method or with none, rooms with no socket, circuits over the most the Rules sheet allows, devices on a removed circuit or outside every room, ELV coverage gaps by system and boards not yet on the plan, with the counts by type. Click a line to go there; some lines open Light room or Coverage. It is worked out when you ask, and Check again repeats it.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.305', date: '2026-11-25',
    items: [
      { title: 'Design CAD: Quick dimension', text: 'Annotate → Dimensions → Quick (QDIM): pick lines, polylines, arcs and circles, drawn or of the opened drawing (a window too), press Enter, then click where the row goes. It draws one dimension between each pair of points in one go: horizontal above or below them, vertical beside them. Type C or B first for Continuous (a chain) or Baseline (each from the first); the choice is kept.', action: 'cad' },
      { title: 'Dimensions: Adjust space', text: 'Adjust space (DIMSPACE, beside the style list): click the base dimension, then the ones to space, Enter, then the gap in metres. Enter alone spaces them twice the text apart; 0 lines them up with the base. Dimensions in one chain stay in one row. Update has moved beside the layer list.', action: 'cad' }
    ]
  },
  {
    version: '2.304', date: '2026-11-25',
    items: [
      { title: 'Load schedule: one ELCB at the incomer, or an RCBO on every circuit', text: 'Re-group all ELCBs now also offers two whole-board schemes. One ELCB at the incomer covers every circuit of the DB, ways added later too, rated at least as the incomer; it is time-delayed (S-type) when 30 mA RCBOs sit below it, which you can change in its dialog. RCBO on every circuit gives each circuit an RCBO, and new circuits get one too until you choose a New ELCBs size. No circuit moves in either scheme.' }
    ]
  },
  {
    version: '2.303', date: '2026-11-25',
    items: [
      { title: 'Load schedule: RCD type AC / A / F / B', text: 'Every ELCB and RCBO now has an RCD type. Auto picks Type B when a circuit\'s remarks name an EV charger, a 3-phase drive or PV, Type F for a 1-phase drive, else Type A. Choose a type for the whole DB in the board bar (RCD type), or for one ELCB or RCBO in its dialog. The schedule, PDF, Excel and BOQ show it only when it is not Type A.' }
    ]
  },
  {
    version: '2.298', date: '2026-11-25',
    items: [
      { title: 'Fault points on the SLD', text: 'The SLD tab has a new tool, Fault point, beside Values. Click it, then click a busbar or a cable: a numbered mark (F1, F2…) appears there. A mark on a cable starts at its far end; right-click the circuit → Fault point to move it to the board, a quarter, half or three quarters of the way, or to remove it. Right-click a board → Fault point does the same for its busbar. The marks print on the SLD sheet and go out with the PDF, DXF and DWG.' },
      { title: 'Fault points table in the short circuit report', text: 'The short circuit study report lists every fault point: where it is, the path impedance in per unit, X/R, Ik″, the peak current, the minimum line-to-earth current and the breaking capacity of the breaker that must clear it. The per-unit base now prints as a plain number (100 MVA).' }
    ]
  },
  {
    version: '2.297', date: '2026-11-25',
    items: [
      { title: 'Detect rooms from walls', text: 'In Design CAD, type DETECTROOMS (or ROOMSW), or right-click a reference drawing and choose Detect rooms from walls. Every room with its name written inside is found at once from the wall lines round it, doors up to 1.2 m bridged as Room area (RA) does for one click, and added to the level with its outline and area, named by that text. A room with two texts in it is added once, and running it again updates the rooms rather than adding them twice. No room-outline layer is needed.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.296', date: '2026-11-25',
    items: [
      { title: 'No earth pits for a board fed from outside', text: 'A first board that is fed from a board outside the project no longer gets earth pits, a main earth terminal or pit lines in the earthing layout, the SLD and the BOQ, because its earth is at the board that feeds it. Tick Earth pit detail on the board to add them.' },
      { title: 'Spare RMUs are priced', text: 'An RMU that no board uses yet is now in the BOQ as a ring main unit of its type, with no transformer or cable lines for it.' }
    ]
  },
  {
    version: '2.295', date: '2026-11-25',
    items: [
      { title: 'Default texts no longer name one supply authority', text: 'Hints, placeholders, default report and drawing notes, the BOQ inspection line and similar texts now say "utility" or "authority" instead of one authority\'s name. Type the real name where you want it. Authority rule sets and forms keep their own names.' }
    ]
  },
  {
    version: '2.294', date: '2026-11-25',
    items: [
      { title: 'Forms: calculated source fault level', text: 'The TCL summary and the maximum-demand form now print the fault level calculated from a generator or inverter source rating when none is typed, marked "(calc.)", with its basis in the remarks of the incomer line of the maximum-demand form.' }
    ]
  },
  {
    version: '2.291', date: '2026-11-25',
    items: [
      { title: 'Add device: the circuit list shows the room left', text: 'In the Add device panel the Circuit field now opens a list: the boards of this level first, each circuit with its points against the most the Rules sheet allows ("7 / 10"), full circuits marked, and a Find box. Lighting points and 13 A sockets have a limit; other circuits show their points.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'A full circuit offers the next one', text: 'Placing a light or a 13 A socket now says how full its circuit is ("7 of 10 on the circuit"). When the circuit is full, the command line names the next circuit with room: press Tab to go on with it, or pick another. It is a warning, not a stop.' }
    ]
  },
  {
    version: '2.289', date: '2026-11-25',
    items: [
      { title: 'Compare a reference with its new revision', text: 'In Design CAD, right-click a reference drawing and choose Compare with new revision… (or type XCOMPARE), then pick the new file from the architect. The two are compared where the reference sits: lines added in the new revision show in green, lines taken out in red, and the command line says how many and in how many areas. Next zooms to each area in turn, Clouds draws a revision cloud round every area, Accept switches the reference to the new file, and Exit (or Esc) leaves it as it was.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.288', date: '2026-11-25',
    items: [
      { title: 'Load schedule: AFDD + RCBO', text: 'ELCB / RCD → AFDD + RCBO gives a 1-phase circuit an RCBO with arc fault detection (IEC 62606) in place of its MCB. It prints "+ AFDD" after the RCBO and has its own BOQ line and enclosure device.' },
      { title: 'Load schedule: MCB + RCD add-on block', text: 'ELCB / RCD → MCB + RCD add-on block keeps the circuit\'s MCB and clips an RCD block to it, for ratings or curves with no RCBO. It shows as RCD-1, 2 … and the BOQ and enclosure count the MCB and the block.' }
    ]
  },
  {
    version: '2.287', date: '2026-11-24',
    items: [
      { title: 'Load schedule: 4P RCBO for a 3-phase circuit', text: 'Select a 3-phase circuit and choose ELCB / RCD → RCBO for it: one 4P RCBO in place of its MCB, so it leaves the ELCB of its ways. It prints 4P and is counted TP+N in the BOQ.' },
      { title: 'Load schedule: No RCD for one circuit', text: 'ELCB / RCD → No RCD… takes a circuit off its ELCB on purpose (for example a fire alarm panel) and asks why. The reason prints in the ELCB column, no earth leakage device is counted, and the earth fault check rests on the MCB alone. Put back on its ELCB undoes it.' }
    ]
  },
  {
    version: '2.286', date: '2026-11-24',
    items: [
      { title: 'Short circuit report in per unit', text: 'The short circuit study report has two new tables. Impedance data in per unit lists every source, transformer and cable between boards with its R, X and Z on a common base power, and how each was worked. Fault at the busbars in per unit gives the path impedance, X/R, Ik″ and the peak current ip at every board. The currents are the same as before: per unit is another way of writing the same calculation. The base power is 100 MVA; change it in Project settings → Sizing targets → Per-unit base power.' }
    ]
  },
  {
    version: '2.285', date: '2026-11-24',
    items: [
      { title: 'Generator: minimum fault current from X′d', text: 'A board on a generator source has two new values beside X″d: X′d (25 % when not typed) and Sustained fault (× rated). The earth fault loop study now takes the generator\'s minimum fault current from X′d, or from the sustained current when you type it, in place of the sub-transient level. Breaking capacity still uses X″d. A pass that rests on the assumed 25 % shows as not verified until you type X′d, the sustained current or the minimum fault level. Earth loop results of projects on a generator source change: the fault current is lower than before.' }
    ]
  },
  {
    version: '2.284', date: '2026-11-24',
    items: [
      { title: 'Load schedule: Make RCBO for the one odd circuit', text: 'When one power circuit sits on a lighting ELCB (or one lighting circuit on a power ELCB), its Check cell offers Make RCBO: the circuit gets an RCBO in place of its MCB and the ELCB keeps one kind, e.g. 100 mA for lighting.' },
      { title: 'New ELCBs keep lighting and power apart', text: 'Once you change an ELCB on a DB, the ELCBs for new ways end where lighting and power circuits meet, so they never mix them. Re-group all ELCBs… turns this on or off with "Keep lighting and power circuits apart".' }
    ]
  },
  {
    version: '2.281', date: '2026-11-24',
    items: [
      { title: 'Cable data by type', text: 'Project settings has a new switch, Cable data by type (on in new projects, off in older ones). With it on, each cable is calculated with the data of its own type: copper or aluminium, XLPE or PVC, single-core or multicore. Voltage drop, fault levels, the earth loop and the cable rating all follow. The cable type list has three new types: Cu/XLPE single-core laid flat, Al/XLPE/SWA/PVC and Al/XLPE single-core. Cables.xlsx has three new columns in front (Conductor, Insulation, Form); left blank a row is copper / XLPE / multicore as before. The app has the resistance and reactance of the new families, but not their current ratings: add those rows from your datasheet, or the circuit shows DATA REQUIRED.' }
    ]
  },
  {
    version: '2.280', date: '2026-11-24',
    items: [
      { title: 'Options: what the mouse does in Design CAD', text: 'Options (OP) → General → Mouse: a right-click in the drawing can repeat the last command, as Space does, in place of opening the menu (Shift + right-click then opens it, and a click on an object still opens its menu). The wheel\'s zoom step can be set from 5 to 50 % (15 % as before), and its direction reversed. Both apply in a layout too, where a notch was 20 % before.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Options: what a new layout starts with', text: 'Options (OP) → Plot & publish → A new layout starts with: choose the paper and whether it is landscape or portrait, in place of always A3 landscape, and whether Page setup opens as soon as the layout is made.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.279', date: '2026-11-24',
    items: [
      { title: 'Options: your settings in one file', text: 'Design CAD → Options (OP) → General → Your settings: Export… writes one file with the options, your typed names and keys, the ribbon\'s panel order and the libraries of this computer (layer templates, layout templates, page setups with their pen tables, hatch patterns). Import… on another computer reads it: the amber dots show what it changes, OK keeps it and Cancel leaves everything as it was. Reset all puts every setting back to its default.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.278', date: '2026-11-24',
    items: [
      { title: 'Options: typed names and keys of your own', text: 'Design CAD → Options (OP) → Shortcuts & aliases lists every command. On Typed names, + adds a name of your own to a command, for example DUP for Copy; on Keys, + then a key press gives it a key: F1 to F12 alone or with Ctrl, Alt or Shift, or Ctrl with a digit. The standard names and keys stay. One already in use is refused, and the command that has it is named.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: DYN and HISTORY can be typed', text: 'DYN turns dynamic input on or off, as F12 does, and HISTORY opens the command history, as F2 does.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.277', date: '2026-11-24',
    items: [
      { title: 'Options: a preview on Display and Selection', text: 'Design CAD → Options (OP) → Display and Selection now show a small preview beside the settings: the crosshair and pick box at their real size and colour, line widths, the look of a picked object, its grips, the highlight under the pick box and the selection window. It follows each value as you change it, before OK.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.276', date: '2026-11-23',
    items: [
      { title: 'Design CAD: one Options window', text: 'Type OP (or right-click → Options…) for every Design CAD setting in one window: General, Files & saving, Display, Drafting, Selection, Plot & publish and This drawing. Drafting settings (DS) is now its Drafting page, with Snap & grid, Polar tracking, Object snap and Dynamic input as tabs; the Cursor settings are on Display and Object snap, and Saving is on Files & saving. Colour theme, palette, the ribbon\'s tool names, the folders and the printer can be set here too. Nothing changes its meaning or its default.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Options: find a setting, and see what you changed', text: 'Options opens with the cursor in "Find a setting": type a few letters and every matching setting shows, ready to change (Ctrl+F comes back to the box, Esc closes the window). An amber dot marks a setting that is not at its default, a number beside each page counts them, and "Changed" lists them all. The arrow beside a changed setting puts it back; Reset page does the same for the page.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.275', date: '2026-11-23',
    items: [
      { title: 'Design CAD: Devices and Level panels, every tool named', text: 'On Electrical, ELV & sheets the Devices panel now shows the name of each of its tools: Add device, Fill room, Light room, Room devices and Emergency. Coverage and Copy to level moved beside it to a new Level panel, for the tools that act on the whole level. A greyed tool of these panels says why in its tooltip.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Add device: every device on its arrow', text: 'The arrow beside Add device shows every device with its plan symbol, a Find box and the six devices placed last on this computer. Click one to place it. The list in the side panel stays as it was.' },
      { title: 'Fill room and Coverage keep their own choice', text: 'The arrow beside Fill room chooses the ELV device it fills with (smoke detector, heat detector, Wi-Fi access point or ceiling speaker, each with its spacing). It starts on the smoke detector, so FILL no longer asks for a device first. The arrow beside Coverage chooses the system shown: fire alarm, CCTV, data and Wi-Fi or public address. Neither follows the device chosen in the side panel any more.' }
    ]
  },
  {
    version: '2.274', date: '2026-11-23',
    items: [
      { title: 'Design CAD: Text style and Multileader style match Dimension style', text: 'Annotate → Text style and Multileader style open in the same wider layout as Dim style: the styles beside the preview, with New, Delete and Set current under them. Text style now shows a sample of its text on paper, its height marked at the left. In both, the part the value you are setting changes shows in gold, named under the preview, and Multileader style has a swatch beside its arrowhead list.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.273', date: '2026-11-23',
    items: [
      { title: 'Design CAD: Dimension picks its kind from what you click', text: 'Annotate → Dimensions → Dimension (DIM): click a line for its length, an arc for its radius or a circle for its diameter, or two points as before; then click where the dimension goes. Two points or a line give a horizontal or vertical dimension by where you drag, and one along a sloping line beside it. Aligned is now DAL (Linear\'s arrow).', action: 'cad' },
      { title: 'Dimensions: style and layer lists, and Update', text: 'The Dimensions panel shows the dimension style (with dimensions picked, theirs: choose another to change them) and the layer new dimensions go on: LV-ANNO as before, the current layer, or a layer you choose (DIMLAYER). Update (DIMSTYLE A) gives the dimensions picked the current style. The corner button opens Dimension style.', action: 'cad' },
      { title: 'Dimensions: Linear and Continue keep the form you used last', text: 'Linear\'s arrow holds Linear, Aligned, Angular, Radius and Diameter; Continue\'s holds Continue and Baseline. Each button shows the form used last, ticked in its list.', action: 'cad' }
    ]
  },
  {
    version: '2.272', date: '2026-11-23',
    items: [
      { title: 'Load schedule: every ELCB is its own device', text: 'Click an ELCB on the DB schedule and choose 3, 6, 9 or 12 circuits: only that ELCB and the one next to it change. Edit and Remove are on the same menu, and on ELCB / RCD with a circuit selected.' },
      { title: 'New ELCBs and Re-group all ELCBs', text: '"ELCB per" is now "New ELCBs" (3, 6, 9 or 12 circuits): the size for ways that have no ELCB yet, so changing it no longer changes every ELCB on the DB. Re-group all ELCBs… cuts the whole DB again after showing before and after, keeping lighting and power apart if you ask.' },
      { title: 'Balance phases keeps each ELCB', text: 'Balance phases now moves 1-phase circuits only inside their own ELCB, so every ELCB keeps its circuits and its size.' },
      { title: 'Excel sheet shows the ELCBs of a new DB', text: 'A DB whose ELCB size was never changed printed an empty ELCB column on its Excel sheet; it now shows the same ELCBs as the schedule and the PDF.' }
    ]
  },
  {
    version: '2.271', date: '2026-11-23',
    items: [
      { title: 'A click on empty space no longer picks a whole plan', text: 'In Design CAD, a click that landed on no line but inside a block picked that block, however large: on a drawing with a frame or a plan kept as one block, a near miss picked everything. A click inside a block now picks it only while the block is symbol-sized on screen (a board, a fitting); on its lines it is picked as before.' }
    ]
  },
  {
    version: '2.270', date: '2026-11-23',
    items: [
      { title: 'Design CAD: dimension text no longer crosses its line', text: 'With the text Outside (the usual place, and every dimension drawn before dimension styles), a dimension drawn below what it measures, or to the right of it with the text reading upwards, had its text across its own line. The text now sits fully on the side away from what is measured, the same distance off the line as above it. Dimensions already drawn that way show their text moved out, on the plan, on the sheets and in Save DXF / DWG.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.268', date: '2026-11-23',
    items: [
      { title: 'Design CAD: a clearer Dimension style dialog', text: 'Annotate → Dimensions → Dim style (D) opens a wider dialog, so no name breaks over two lines. The styles sit beside the preview, with New, Delete, Set current and Import DXF… under them. The preview is drawn black on white as on the sheets, with a horizontal and a vertical dimension, and the part the value you are setting changes shows in gold, named under it. A swatch beside each arrow list shows the arrow chosen. The tabs keep one height, so Cancel and OK stay put. Two names are clearer: Extend beyond dimension line, and Extend past extension lines.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.267', date: '2026-11-23',
    items: [
      { title: 'The command line and AI connection read the drawing file too', text: 'lvds (the command line, the MCP server for your own AI assistant and the local API) now opens a project with its Name.lvplan drawing file, as the app does, so exports, ELV schedules and the floor plan tools see the drawn work and the drawing units you chose. A change made through lvds keeps the drawing file as it is, and a change is refused if the drawing file was changed by someone else in the meantime.' },
    ]
  },
  {
    version: '2.266', date: '2026-11-23',
    items: [
      { title: 'Design CAD: the Hatch strip', text: 'While you hatch (H) or edit a hatch (HE), a strip takes the ribbon\'s place instead of the side panel: Boundary, Pattern, Properties, Origin, Options and a Done button. Pattern swatches show the real pattern with a plain name (Diagonal, Cross, Brick), and All patterns lists your own and imports or exports a pattern file.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Hatch: Select, Set point, Match and Outline', text: 'New hatches can be made by clicking a closed polyline, rectangle or circle (Select), take their pattern origin from a click or from the corner or centre of the boundary (Set point), or copy another hatch (Match). Outline draws a polyline along the edge of the hatch being edited.' },
    ]
  },
  {
    version: '2.265', date: '2026-11-23',
    items: [
      { title: 'Drawings are kept in their own file beside the project', text: 'What you draw in Design CAD (drawn objects, the drawing\'s own blocks, erased objects, layouts, layer settings, units and drawing styles) is now saved in a second file beside the project, Name.lvplan, and the project file links to it. A project with a lot of drawn work is about 12 times smaller, and a save writes the drawing file only when the drawn work changed. Keep the two files together when you copy, send or back up a project. An older project moves its drawings to the new file at its next save; earlier versions of the app then open it read-only. If the drawing file is missing or does not match, the project opens without its drawings, read-only, and nothing is saved over them.' },
    ]
  },
  {
    version: '2.264', date: '2026-11-23',
    items: [
      { title: 'Sample projects for every SLD start level', text: 'Eight ready-made projects, one for each way a new project can start (a final DB, a sub-main board, a main board on an LV source, a transformer, an RMU with one or two transformers, an 11 kV ring, and a generator with solar), are in the docs/samples/start-levels folder. Open one with File → Open, then Save as under a new name to keep the sample unchanged.' },
    ]
  },
  {
    version: '2.263', date: '2026-11-23',
    items: [
      { title: 'Design CAD no longer stops on a very large selection', text: 'Picking a very large number of objects at once (Select all on a dense drawing, for example) could stop the page with "Maximum call stack size exceeded". The selection toolbar, zoom to objects, the right-click menu from the keyboard and the block dialog now handle any number of picked objects.' }
    ]
  },
  {
    version: '2.262', date: '2026-11-22',
    items: [
      { title: 'The incoming cable counts in an assumed fault level', text: 'A first board with an incoming cable typed on its Supply tab and no fault level given used to take the assumed source level (about 25 kA at 415 V) at its busbar, ignoring the cable. The cable is now counted, as it already is when a fault level is given, so the level at the board is lower. The level is still marked assumed and its checks stay not verified until a fault level or a source rating is typed.' },
    ]
  },
  {
    version: '2.261', date: '2026-11-22',
    items: [
      { title: 'A generator or inverter source gives a calculated fault level', text: 'On the Supply tab of a first board fed by an LV source, type the rating (kVA) of a diesel generator, solar PV, wind or battery source and the fault level is calculated: a generator from its rating and X″d (default 15 %), an inverter source from a multiple of its rated current (default 1.2 ×). The system diagram says "calculated", the breaking capacity and busbar checks run on it, and the earth loop and the allowed load follow. A fault level you type still wins; with no rating the level stays assumed, as before. A generator with no minimum fault level typed is marked not verified for earth-fault disconnection, and a fault current at or below the breaker rating now fails it.' }
    ]
  },
  {
    version: '2.260', date: '2026-11-22',
    items: [
      { title: 'RMUs that feed nothing yet are drawn', text: 'A grid source and an RMU record with no transformer yet are now drawn on the 11 kV side of the system diagram and in the MV overview, with every tee-off marked SPARE. They stand in their substation, after the RMUs that feed transformers, and the Substations card and the schedules list them as before.' },
      { title: 'Add transformer and main board, from the RMU', text: 'Right-click an RMU (or a spare tee-off) and choose Add transformer and main board: a new main board with a 1000 kVA transformer is put on the RMU, in its substation, as one undo step. When the RMU is full it asks first, and offers to change RRT to RRTT or RRTT to RRTTT. Right-click the empty drawing, Add ▸ RMU adds an RMU that feeds nothing yet; Remove RMU-x on the menu of an RMU that feeds nothing takes it away again.' },
      { title: 'An RMU entered earlier now shows', text: 'An RMU you entered earlier that feeds nothing now appears on the drawing, in the MV overview and on the sheets that draw the ring (those sheets show as changed). The RMU box is drawn without a fill colour.' }
    ]
  },
  {
    version: '2.259', date: '2026-11-22',
    items: [
      { title: 'Add upstream board…: grow the project upward', text: 'Right-click a first board on the system diagram (or on its Board tab) and choose Add upstream board…. A DB gets an SMDB above it, an SMDB an MDB, and an MDB a transformer. The incoming cable you typed becomes the way from the new board, everything you typed for the supply (the given values, source name, meter, reference) and the earth pits move up to the new first board, and the values at the old board are calculated from then on. The way gets its breaking capacity from the fault level; a device typed as an isolator is replaced by a breaker of that rating, to set. An existing board stays existing. On the Board tab the view stays on the board. One undo step, nothing to re-enter.' },
      { title: 'Connect to…: join a first board to a board in the project', text: 'Right-click a first board on the system diagram and choose Connect to… to pick a board already in the project. The typed incoming cable becomes the way from that board (a default way, marked to check, when none was typed). It asks first only when something you typed for the supply would be removed, and names it. Moving a first board in the panel tree does the same.' }
    ]
  },
  {
    version: '2.258', date: '2026-11-22',
    items: [
      { title: 'New project: choose where the SLD starts', text: 'The New project wizard has a new second step, SLD start, with six pictures: a final DB, a sub-main board, a main board on an LV source, a transformer and main board (the default), an RMU with one or two transformers, or an 11 kV ring with two substations. The project is made with the first board or boards of that start; the two 11 kV starts open the MV supply and RMUs card straight after. Quick create keeps the transformer start. The choice can be changed afterwards on the board\'s Supply tab.' },
      { title: 'Any board can be the first board on the empty canvas', text: 'On the system diagram every board type can now be dropped on the empty canvas. Main boards (MDB, LV-MDB, LV-ACB) and meter cabinets are made as before; any other board starts as a first board fed from a board outside the project. Set its supply on the Supply tab. The busbar rules are unchanged.' }
    ]
  },
  {
    version: '2.257', date: '2026-11-22',
    items: [
      { title: 'The Supply tab of a first board starts with Fed from', text: 'Select a first board and open its Supply tab (or double-click the board and open Supply): it now starts with Fed from, four choices: a transformer, an LV source (a utility, a supplier or your own generation), a board outside this project, or not set yet. A transformer shows its rating, impedance, X/R and vector group as before. A source shows its Kind (utility, diesel generator, solar PV, wind, battery storage or other), its Name and a Reference. A board outside the project shows the Feeding board and a Reference. Both then take the values given from upstream (fault level, X/R, minimum fault level, drop already used, earth loop impedance, allowed load), the upstream device and the incoming cable, which is checked like a feeder. Changing the choice asks first when it would remove values you typed. Supplied from, the supply chain line and Related equipment now say what feeds the board.' },
      { title: 'The grid source operator is free text', text: 'In Panels → Transformers the Operator of an MV grid source is now typed (it suggests the authority of the applied design reference and the operators already on the project), and a new grid source starts with no operator.' }
    ]
  },
  {
    version: '2.256', date: '2026-11-22',
    items: [
      { title: 'A first board without a transformer shows its supply', text: 'On the system diagram, the Board tab and the printed board sheet, a first board with no transformer now draws where it is fed from: a source (a utility with its meter; a generator, solar, wind or battery source without a meter cabinet unless a meter type is entered), a continuation marker "From <name>" for a board outside the project, or a dashed "Supply not set" stub when nothing is entered. With no name typed it says "Source", never a supplier name (the feeder riser drawing too); on the printed sheet the name keeps the case you typed, and the lists that group these boards say "LV source"; a new first board is named only when a design reference is applied. Each source kind has its own symbol (utility, generator, solar PV, wind, battery, other); for now the kind is set with the set-supply command (--kind), and the Supply tab follows.' }
    ]
  },
  {
    version: '2.255', date: '2026-11-22',
    items: [
      { title: 'Values given from upstream are used in the calculations', text: 'For a first board that is not fed by its own transformer, the calculations now take the fault level with its X/R, the voltage drop already used upstream, the earth loop impedance, the incoming cable from the supply point (checked as an incomer), the upstream device (compared with the outgoing breakers) and the load the supply can give. The Overview lists what fails. For now they are set through the command-line and assistant tools (set_supply); the Supply tab follows.' },
    ]
  },
  {
    version: '2.254', date: '2026-11-22',
    items: [
      { title: 'A source with no data is marked as assumed', text: 'When the first board has no transformer data and no supply fault level, the fault levels below it rest on a placeholder. They are now marked as assumed, and the breaking capacity and busbar Icw checks that use them say "not verified: source fault level assumed" instead of passing or failing.' },
      { title: 'A board on an LV supply is checked from its supply', text: 'A first board with a supply fault level and no transformer now has its earth fault loop checked from that fault level (Ze shown with ≈), is loaded against its supply rating, is energised in the OpenDSS export and is no longer listed for transformer sizing.' },
      { title: 'A project can start at an SMDB or a DB', text: 'A project whose first board is an SMDB or a DB can now complete the "Main boards entered" item of the design-stage checklist.' },
    ]
  },
  {
    version: '2.253', date: '2026-11-22',
    items: [
      { title: 'Design CAD: larger drawings shown in full, and quick when zoomed out', text: 'Design CAD now shows drawings of up to 8 million line pieces in full (3 million before), so a typical 3 MB DWG opens complete. Zoomed out, a large drawing is drawn with fewer corners on its curves, which you cannot see at that size, so panning and zooming stay quick; snaps and picks still use the full drawing. A drawing larger still says how much of it is shown.', action: 'cad', actionLabel: 'Open Design CAD' },
    ]
  },
  {
    version: '2.252', date: '2026-11-21',
    items: [
      { title: 'Design CAD: large drawings open up to 3 times faster', text: 'Opening a drawing in Design CAD is faster: a 1 MB DWG now opens in about a quarter of the time, a 3 MB DWG in about a third and a 10 MB DWG in a little over half. Nothing changes in how the drawing looks or snaps.', action: 'cad', actionLabel: 'Open Design CAD' },
    ]
  },
  {
    version: '2.251', date: '2026-11-21',
    items: [
      { title: 'Design CAD: Save As starts with DWG', text: 'Design CAD → Drafting settings (DS) → Saving: "Save As format" is now DWG unless you choose otherwise, also for a drawing received as DXF. A format you chose before is kept, and a drawing saved before still starts with the format of its last copy.', action: 'cad', actionLabel: 'Open Design CAD' },
    ]
  },
  {
    version: '2.250', date: '2026-11-21',
    items: [
      { title: 'Tx & Gen sizing shows the load assessment and the space plan beside the study', text: 'Concept → Tx & Gen sizing now starts with a strip that lists future growth, max transformer loading, the size list and the generator margin as the load assessment, the space plan and this study have them, with what differs marked. It is for information: the concept figures and the design figures may differ on purpose, so nothing is changed for you, and "Keep my settings" hides the notice until one of them changes. The "Transformers: concept to design" table is on this page too, with a row for this study (network demand with growth, at the loading limit), and the transformers table has an "In the plan" column with the size and loading the space plan gives each board.' },
      { title: 'Generator: the assessment, the study and the network side by side', text: 'Tx & Gen sizing has a "Generator: concept to design" table: the essential kW, the kVA needed and the set as the load assessment gives them and as this study sizes them, and the set on the network. A line says how much of the essential load is still stand-in feeders made from the load assessment or the space plan. When no generator is on the SLD, "Add emergency boards with a … kVA set…" opens Panels with the emergency boards switched on and the generator filled in. The Standby generator field of the emergency boards now starts with this study\'s set, or else the load assessment\'s; it started blank.' }
    ]
  },
  {
    version: '2.249', date: '2026-11-21',
    items: [
      { title: 'One set of transformer and generator size lists on the three concept pages', text: 'Load assessment, Space plan and Tx & Gen sizing now pick transformer sizes from the same three lists: "DEWA — 500, 1,000, 1,500 kVA", "Market standard — 100 to 3,150 kVA" (16 sizes, with both 200 and 1,500 kVA) and "My catalogue" (your Transformers catalogue, offered when it has sizes). Before, each page had its own lists and the same name meant different sizes. What changes: on Space plan the DEWA list now has 500 kVA, so a plan under about 400 kVA takes one 500 kVA and not one 1,000 kVA. On Tx & Gen sizing the "IEC standard" choice is now "Market standard" or "My catalogue", whichever it was reading. On Load assessment the Supply settings have a "Transformer sizes" list (with "A list I type" for your own sizes); with no catalogue it now starts from the market standard sizes, so a small building can get a transformer below 500 kVA. Generators: Load assessment now picks from the same sizes as Tx & Gen sizing, your Generators catalogue or else 22 standard sizes from 20 to 2,500 kVA; it had 11 sizes, so a set can come out one step smaller (800 kVA where it gave 1,000 kVA).' }
    ]
  },
  {
    version: '2.248', date: '2026-11-21',
    items: [
      { title: 'Space plan: Create / Update supply keeps the loads on the standby generator', text: 'Rows taken from the load assessment now carry their share on the standby generator, and "Create / Update supply" marks that share as essential in the network: a row fully on the generator (lighting, lifts) becomes one essential feeder, a row partly on it (small power, HVAC, pumps) becomes a normal feeder and an essential one, and fire and life safety runs at full load on the generator. The generator sizing on Tx & Gen sizing then sees the same essential load as the load assessment. From v2.242 until now these feeders were made with no essential mark, so the generator came out too small after Create / Update supply. Press "Take loads from the assessment…" and "Create / Update supply" again to bring a plan made since then up to date.' }
    ]
  },
  {
    version: '2.247', date: '2026-11-21',
    items: [
      { title: 'Design CAD: Drafting settings in pages', text: 'The Drafting settings pages are now a list on the left, and Units & level is now two pages: Drawing (the level and units of this drawing) and Saving (Save As format, the .bak copy and the recovery copy, kept on this computer). Labels no longer run into the next row.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.245', date: '2026-11-21',
    items: [
      { title: 'Folder templates: start from a layout', text: 'Preferences → Folder templates → + New now starts from one of six layouts: Discipline-first, Stage-first (Concept, Schematic, Detailed, IFC, each with Calcs and Drawings), Building / phase-first, ISO 19650 containers, Flat & simple, or Blank. Building / phase-first asks what the folders repeat for (the buildings in Building information, or phases you type), the folder name pattern ({BuildingCode}_{BuildingName}) and the shared folders kept once at the top, with a preview for two buildings. Create and edit opens the template in the editor.' },
      { title: 'Project folder: a set of folders per building', text: 'With a building-first template, a board\'s load schedule saves into the folder of the board\'s building (from its floor in Building information); schedules of every board and other outputs of the whole project save into the shared folder (00_Common). Customise… shows each building: a building added later is offered with its folders, and a renamed building gets new folders while its old folder is listed with its file count and left as it is.' }
    ]
  },
  {
    version: '2.243', date: '2026-11-21',
    items: [
      { title: 'Transformers: the assessment, the space plan and the network side by side', text: 'Concept → Space plan and Panels → Transformers now show one table with the transformers as the load assessment gives them, as the space plan arranges them (with its RMUs) and as the network has them: sizes, maximum demand in kVA and loading, with a bar each. A figure that is not the assessment\'s is marked. Before, the transformers were sized in these three places and never shown together. The table appears once two of the three exist.' },
      { title: 'Substation area: a notice when the plan changed', text: 'Concept → Substation area now shows a notice when the space plan (or the SLD) gives other substations, transformer counts or sizes than the ones filled on the page, with "Update from the plan…" (it asks first, as Fill from project does) and "Keep mine", which hides the notice until the plan changes again.' }
    ]
  },
  {
    version: '2.242', date: '2026-11-21',
    items: [
      { title: 'Space plan: "Create / Update supply" keeps what you designed', text: 'The "Create SLD" button on Concept → Space plan is now "Create / Update supply". It makes the plan\'s transformer switchboards, MDBs and SMDBs with one load feeder per row, or brings them up to date when they are already there, and sizes only those incomers and load feeders. Every other board and feeder of the project is kept; before, Create SLD replaced the whole network. The load assessment\'s own MDBs and lump feeders are removed, because the plan\'s rows now carry those loads, so there is one start instead of two. A board the plan no longer has is removed when nothing of yours is on it, and left in place (and named in the status line) when it still feeds your boards. The load feeders of rows taken from the assessment shrink as real DBs and services are designed, the same way the assessment\'s feeders do: the ticked box in Common services… and Generate DBs… covers them too. Load assessment shows a note when the supply is planned in Space plan.' }
    ]
  },
  {
    version: '2.241', date: '2026-11-21',
    items: [
      { title: 'Space plan takes its loads and settings from the load assessment', text: 'Concept → Space plan now starts with a strip that shows the load assessment beside the plan: maximum demand, transformers, transformer sizes and settings, with what differs marked. "Take loads from the assessment…" shows the result first and then fills the plan with one row per building and load category (lighting, small power, HVAC, water heating, cooking, lifts, pumps, EV, special, fire and life safety, your custom loads), each with its diversity; a category is shared between the buildings by their floor area. Rows taken from the rooms or taken before are replaced; rows you typed and the panels already given are kept. "Use the assessment\'s settings" takes its max loading, power factor, spare and coincidence. With both, the plan\'s maximum demand equals the assessment\'s. "Keep my figures" hides the notice until the assessment changes. Nothing moves on its own. The areas grid has a FROM column (assessment, rooms or blank for typed rows), the settings have a Coincidence, and "Use types from my density standard" fills the use types from the density standard in place of a table typed by hand.' }
    ]
  },
  {
    version: '2.240', date: '2026-11-21',
    items: [
      { title: 'Space plan: pick the transformer sizes from a list, with a new market standard list', text: 'Concept → Space plan has a "Size list" setting: "1,000 / 1,500 kVA" (as before, the default), "Market standard" (100, 160, 250, 315, 400, 500, 630, 800, 1,000, 1,250, 1,500, 1,600, 2,000, 2,500 and 3,150 kVA) or "My catalogue" (the sizes in your Transformers catalogue). With the market or catalogue list, "Largest size" sets the biggest transformer the plan may use (1,500 kVA to start with). "Automatic" then picks the smallest size that needs the fewest units, and the Transformer size list and the Size column of each transformer offer the same sizes. Saved plans are unchanged. Concept → Load assessment → Supply settings has a "Market standard sizes" button that fills its Transformer sizes with the same list.' }
    ]
  },
  {
    version: '2.239', date: '2026-11-21',
    items: [
      { title: 'Space plan: "Take areas from the rooms" counts the flats', text: 'Concept → Space plan → "Take areas from the rooms" now adds one area for each flat layout placed on a level (for example "2BR apartment ×160"), with the W/m² and demand factor of its rooms together. Before, only the rooms typed on the levels were taken and the flats were left out, so a tower made of flats gave almost no load. Press the button again to bring an existing plan up to date; the panels already given to areas are kept.' }
    ]
  },
  {
    version: '2.238', date: '2026-11-21',
    items: [
      { title: 'Building: choose which assessment space a room type counts as', text: 'Concept → Building → Room types has two new columns. "Assessment space" sets which space of the load assessment the rooms of that type count as: a space of your density standard, "Basement car park", or "By name" (the same Id or name, as before). Beside it you see that space\'s lighting, power and cooling W/m². The load assessment\'s "Update from Building…" and its Building m² column follow this choice, so the space mix no longer depends on names matching. A room type set to the car park counts in the car park area. "Save as my library" writes the choice to RoomTypes.xlsx in a new Assessment space column.' }
    ]
  },
  {
    version: '2.237', date: '2026-11-21',
    items: [
      { title: 'Your own density standards, kept in the LV Database folder', text: 'A new workbook, SpaceDensities.xlsx, holds your standard values of lighting, power and cooling W/m²: one row per space and location (indoor seating and outdoor seating are two rows), with a Reference for where each value comes from and whether the A/C figure is a cooling load or an electrical load. Rows with the same Standard name are one standard, so you can keep several (company, client, authority). Edit it on the Database page (Space densities tab) or in Excel; the previous file is kept in Backups. Concept → Load assessment has a "Density standard" list beside the building type and an "Edit standards…" button that opens the Database page. A starting type takes the standard\'s figures; a type of your own keeps the figures it was saved with. In the area schedule, a space whose figures differ from the standard is marked "edited" with Reset. "+ Space from my standard…" adds a space from it, and "Add these values to my standard…" writes the assessment\'s spaces back (it replaces "Save densities as my library"). The library kept on this computer is still there, as the first standard in the list. A project keeps its own copy: changing a standard later does not move a project.' }
    ]
  },
  {
    version: '2.236', date: '2026-11-21',
    items: [
      { title: 'Building: Common services start from the load assessment', text: 'Concept → Building → Common services… now starts from the load assessment where it has the figure: the lift count and kW, EV chargers from the share of parking bays, pool, façade lighting, fire and jockey pumps, stair fans, booster and transfer pumps and car park fans. A new column says where each starting value comes from; every quantity stays editable. With no assessment, or for a building the assessment does not count, the list starts as before.' },
      { title: 'No double counting: the assessment\'s lump feeders shrink as loads are designed', text: 'The feeders made by Load assessment → "Create MDB + feeders" stand in for loads that are not designed yet. Common services… and Generate DBs… now have a ticked box that reduces those lump feeders by what is being designed (lifts, pumps, EV, lighting, sockets, A/C, water heaters, cookers), and removes a lump when nothing is left of it. "Create / Update MDB feeders" does the same and says how many kW were left out. Before, the real DBs and services were added on top, so the MDB counted the load twice until the lump feeders were deleted by hand. Loads made by hand as a motor or a general load cannot be told apart and are not taken off. On Load assessment, the notice above the button also shows when loads designed since then have put the feeders out of step.' }
    ]
  },
  {
    version: '2.235', date: '2026-11-21',
    items: [
      { title: 'Load assessment: type your A/C figures as a cooling load or as an electrical load', text: 'Concept → Load assessment → Area schedule has an "A/C figures" switch. "Cooling load" is as before: thermal W/m², turned into electrical kW by the cooling system\'s factor. "Electrical load" is for a standard that gives the A/C load as electrical W/m²: the figures are used as typed and the system factor is not applied. Switching converts the figures with the factor of the cooling system in use, so the load stays the same until you type your own. A type saved as "my type", your space library and the reports remember which of the two the figures are.' }
    ]
  },
  {
    version: '2.234', date: '2026-11-21',
    items: [
      { title: 'Load assessment: the building type is one list', text: 'Concept → Load assessment: the row of building type buttons is now one list. It shows the starting types and then your own types in a group, each with its typical VA/m², and ends with "+ Save the current set-up as a new type…", which does what the "+ Custom type" button did. Picking another type still asks before it replaces the area schedule, services and diversities.' }
    ]
  },
  {
    version: '2.233', date: '2026-11-21',
    items: [
      { title: 'Load assessment: a Location for each space (indoor, not cooled, outdoor)', text: 'Concept → Load assessment → Area schedule has a Location column: Indoor cooled, Indoor not cooled, Outdoor covered or Outdoor open. Lighting and power W/m² are typed per row, so the same space can be listed twice with its own values, for example indoor seating and outdoor seating. A space that is not cooled or is outdoors carries no cooling load: its Cooling cell reads "none". An outdoor space is outside the GFA, so it is shown beside the total and not in it. Plant rooms and stores now start as not cooled. The Design Basis and concept reports name the location of such spaces. Saved assessments are unchanged: a space with no location is indoor and cooled, as before.' }
    ]
  },
  {
    version: '2.232', date: '2026-11-21',
    items: [
      { title: 'Concept to design: the assessment, the rooms and the load schedules side by side', text: 'Concept → Load assessment and Concept → Building now show one table with three figures: the assessment (maximum demand at the transformer), the rooms (the sum of the room types of Building, with no diversity between flats and no lifts, pumps or EV), and what the load schedules add up to so far, with the DBs made out of those planned. "Per building" opens the rows per building. The rooms figure is not meant to equal the assessment: the table shows how far apart they are. The table replaces the "Designed so far" line, and it no longer counts the assessment\'s own feeders as designed load.' },
      { title: 'Load assessment: a notice when the MDB feeders are older than the assessment', text: 'After "Create MDB + feeders", a change to the assessment (or to its transformers) now shows a notice above the button with the two demand figures, until "Update MDB feeders" brings the feeders in step.' }
    ]
  },
  {
    version: '2.231', date: '2026-11-21',
    items: [
      { title: 'Load assessment and Building are linked both ways', text: 'Concept → Load assessment now starts with a strip that shows Building information beside the assessment: GFA above ground, floors, car park and the space mix, with what differs marked, and tick boxes for the buildings counted. "Update from Building…" shows the result first (maximum demand, VA/m², lifts, transformers, generator) and then takes the figures, the area schedule or both as one undo step; your own W/m², services and diversities are kept. "Keep my figures" hides the notice until Building changes again. Nothing moves on its own. The area schedule has a Building m² column beside each space. The strip replaces the "GFA from Building" and "From Building rooms" buttons. Concept → Building shows the assessment on its own line (maximum demand, transformers, generator, VA/m²) with "Update the assessment…" and "Open load assessment", or "Start load assessment" when there is none yet.' }
    ]
  },
  {
    version: '2.230', date: '2026-11-21',
    items: [
      { title: 'Load assessment and Building: every building and the flats are counted', text: 'Concept → Load assessment: "GFA from Building" now adds up every building (GFA and car park; floors of the tallest one), and "From Building rooms" counts the flats placed on the levels as well as the rooms. Before, only the first building was read and the flats were left out. The rooms of a flat (living, bedroom, kitchen, bathroom) go into one Apartment row marked as a dwelling, so water heating and cooking are included; a toilet or pantry counts as back of house. Car park rooms on a repeated basement level count once per floor, and with no Car park rooms the basements\' gross area is used. Concept → Building: the Load and Rooms figures, the load per level and a busbar riser taken from the building now include the flats, so these figures rise for a building with flats. Press the two buttons again to bring an existing assessment up to date.' }
    ]
  },
  {
    version: '2.229', date: '2026-11-20',
    items: [
      { title: 'BOQ: each RMU as you entered it', text: 'The BOQ\'s RMU line now follows the RMU\'s details in Panels → Transformers: its ring switches and tee-offs from the configuration (RT, RRT, RRTT, RRRT, RRTTT), a switch-fuse or circuit breaker tee-off, and the insulation. With no configuration entered it has two ring switches and a tee-off for each transformer on it, as the SLD draws it. Before, every RMU had one switch-fuse tee-off, so an RMU feeding two transformers was listed one short. A standard RMU (two ring switches, one switch-fuse tee-off, no insulation entered) keeps its BOQ line and item number; any other gets a line of its own. An RMU with no name no longer shows its transformer twice in the Location column.' }
    ]
  },
  {
    version: '2.228', date: '2026-11-20',
    items: [
      { title: 'Printed SLD: MV cables black, RMU box white', text: 'On PDF sheets and SLD exports, the MV lines (the ring, the cables into each RMU and down to the transformers) now print solid black like every other cable. They printed grey and could look blurred when zoomed in. The RMU box now prints white; it printed as a dark fill that hid the switches drawn inside it. The drawing on screen is unchanged.' }
    ]
  },
  {
    version: '2.227', date: '2026-11-20',
    items: [
      { title: 'Design CAD: the Block definition dialog is laid out as a form', text: 'The Block definition dialog (BLOCK, B) is wider and each row fits what it holds: Pick point with the X and Y boxes on the Base point row, Select objects with the count beside it, then Retain, Convert to block and Delete on one line. Before, these overlapped. A click on the words Base point or Objects no longer starts picking; only the buttons do.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Point style and Attribute definition dialogs', text: 'In Point style (PTYPE), the two Size options, Relative to screen and In absolute units, are on a line each; before, their words ran over Cancel and OK. In Attribute definition (ATTDEF), Pick on plan has a row of its own and the X and Y boxes below it are wide enough to read; before, the button overlapped the rows and the boxes were too narrow to use.' }
    ]
  },
  {
    version: '2.226', date: '2026-11-20',
    items: [
      { title: 'Design CAD: Trim cuts circles and arcs', text: 'Trim (TR) now works on a drawn circle or arc: click the part to cut away and it is cut at the nearest crossings on either side of the click, as a line is. A circle needs two crossings and becomes the arc that is left; an arc loses an end, or its middle and becomes two arcs. The part to go shows dashed before the click. A line trimmed or extended to a circle or arc now ends on the curve itself; before, it ended on a chord of it, a little off the curve.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.225', date: '2026-11-20',
    items: [
      { title: 'Panel tree: the Group switch before substations are named', text: 'The panel tree\'s Group switch (Boards | Substations) now shows in every project with a main board fed from the MV side, not only once substations are named. Substations stays greyed until a main board names its substation or RMU, and its tooltip says where: Panels → Transformers. A project with only meter cabinets on an authority LV supply has no switch, as before.' }
    ]
  },
  {
    version: '2.224', date: '2026-11-20',
    items: [
      { title: 'Sheets menu on the SLD page', text: 'A Sheets menu now follows the System diagram, Board, Earthing and Riser tabs (⌘5 / Ctrl+5). It lists the sheets of the view on screen, then All sheets, Sheet setup, Title block and numbering, and Issues and transmittals, and each item opens that sheet or tab in Design CAD → Sheets. On the board view, Make a sheet of … on its own adds the board\'s circuit-diagram sheet and opens it.' }
    ]
  },
  {
    version: '2.223', date: '2026-11-20',
    items: [
      { title: 'MV voltage from the grid source', text: 'Each transformer\'s ratio on the SLD, the MV overview sheet\'s transformer schedule, a main board\'s incoming supply on the Board view, the equipment schedule and the BOQ\'s transformer and RMU lines now give the voltage of the grid source feeding the transformer: its RMU\'s source, else the first one in the MV supply and RMUs card (Panels → Transformers). Before, they said 11 kV whatever the source. The BOQ\'s transformer line also takes the project\'s LV voltage, as the SLD does. At 11 kV and 415 V nothing changes, and the BOQ keeps its item numbers.' }
    ]
  },
  {
    version: '2.222', date: '2026-11-20',
    items: [
      { title: 'Sheets: one sheet per substation', text: 'Design CAD → Sheets → Make the sheets automatically has a fourth button, One sheet per substation, once a main board names its substation or RMU. It makes an MV overview sheet, then one sheet per substation in ring order with its main boards and everything they feed (a bus coupler between them stays on the sheet), then a sheet for each RMU or transformer in no substation and each board on an authority LV supply. One sheet per MDB stays as it was.' },
      { title: 'Sheets: the MV overview', text: 'The MV overview sheet draws the source, the ring, the substations with their RMUs and transformers, and each main board as its name with the sheet it is drawn on. Under the drawing, an RMU schedule (substation, ways, ratings, tee-off protection, what each tee-off feeds and the normally open switch) and a transformer schedule (kVA, Z %, group, ratio, substation, RMU way, main board and sheet) stand side by side, in the PDF and in DXF.' }
    ]
  },
  {
    version: '2.221', date: '2026-11-20',
    items: [
      { title: 'Substations card', text: 'Panels → Transformers has a new Substations card, one row per substation in ring order: its DM-D-013 type and location (the same record as the Substation area page), its RMUs with their configuration, its transformers and spare tee-offs, the owner of its RMUs and its checks. The SLD draws the substations left to right in this order; ▲ ▼ change it. + Substation adds one, + RMU adds an RMU to a substation before it feeds a transformer. The checks show a POCKET type or open roof substation with too many transformers, an RMU with more transformers than tee-offs or feeding two substations, and two normally open points on one ring.' },
      { title: 'SLD: right-click Substation, RMU, Configuration and Normally open', text: 'Right-click a transformer on the SLD for Substation ▸ (the substations in ring order, or a new one) and RMU ▸ (each RMU with its free tee-offs, or a new one, which starts as RRT). Right-click an RMU for Configuration ▸ and Normally open ▸ (R1, R2 or none). The normally open ring switch is marked N/O on the SLD, on sheets and in DXF.' },
      { title: 'Transformer table: RMU tee-offs', text: 'The RMU column of the transformer table lists each RMU with its configuration and free tee-offs. A full RRT or RRTT unit is offered as RRTT or RRTTT, a transformer put on an RMU joins its substation, and a new RMU starts as RRT.' }
    ]
  },
  {
    version: '2.220', date: '2026-11-20',
    items: [
      { title: 'Search opens the drawing sheet', text: 'Picking a sheet under Drawing sheets in Search (⌘K / Ctrl+K) now opens that sheet in Design CAD → Sheets. Before, it showed the SLD instead.' }
    ]
  },
  {
    version: '2.219', date: '2026-11-19',
    items: [
      { title: 'Project folder: customise for this project', text: 'Overview → Project folder → Customise… shows this project\'s folders with what is on disk (present, to create, hidden here, renamed here). Add folders, rename, hide a template folder or move a role for this project only: the changes are saved in the project, and the office template is not changed unless you choose Save these changes back to the template…. A rename makes the new folder and lists the old one, with its file count; nothing is moved. Reset to template undoes the project\'s changes.' },
      { title: 'Project folder: change template', text: 'Change template… compares the project\'s folders with another template before anything is done: folders to create, kept (and roles that move), and those not in the new template, which are left as they are with their file count. Show where old files would go lists each output\'s old and new folder. Apply only creates folders, switches the template and lists the project changes that no longer apply.' }
    ]
  },
  {
    version: '2.218', date: '2026-11-19',
    items: [
      { title: 'Sheets: ELV formulas', text: 'Formulas in Sheets can now size ELV systems with the methods of the ELV estimate: FABATT(quiescent mA, alarm mA) for the fire alarm battery in Ah (24 h standby, 30 min alarm, × 1.25 unless given), FACHARGE(Ah) for the charger current, POESWITCH(devices, W each, ports, PoE budget W) for the PoE switches, CAMRANGE(field of view °, pixels, "R") for how far a camera can detect, observe, recognise or identify ("D", "O", "R", "I"), PAWATTS(speaker taps W) for the PA amplifier power, NVRTB(cameras, Mbps, days) for the recording storage in TB, and VDDC(mA, length m, mm²) for the voltage drop of a 24 V loop or sounder circuit.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.217', date: '2026-11-19',
    items: [
      { title: 'Sheets: electrical formulas', text: 'Formulas in Sheets can now use the app\'s own electrical functions, worked out with its cable and breaker data: AMPS(kW, pf) for the current, KW(A, pf) for the power, VD(A, length m, mm², pf) for the voltage drop %, BREAKER(A) for the next breaker rating, CABLESIZE(A, length m, pf, ambient °C, VD limit %) for the cable, DERATE(ambient °C) for the rating factor, CPC(mm²) for the earth conductor, TXSIZE(kVA) for the transformer, FAULTKA(kVA, Z %) for the fault level and KVAR(kW, pf now, pf target) for the capacitors. Phases (3 or 1) and the voltage can follow; 400 V or 230 V is used without one. Excel does not have these functions, so a saved Excel file gets their values, with the formula in the cell\'s note; Sheets reads the formula back when it opens the file.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.214', date: '2026-11-19',
    items: [
      { title: 'Panel tree: Group by substation', text: 'Once a main board names its RMU or substation (Panels → Transformers), the panel tree has a Group switch: Boards, as before, or Substations. Substations lists each substation, its RMUs and their main boards with the transformer\'s kVA (and its number, e.g. TX-1, when the tree is wide enough), then the boards below. Main boards in no substation go under "No substation", meter cabinets under "Authority supply". On the SLD page a click on a substation or RMU shows it on the drawing; on other pages a double-click does. Find a board… also finds a substation or RMU by name.' }
    ]
  },
  {
    version: '2.212', date: '2026-11-19',
    items: [
      { title: 'SLD: Show one substation, RMU or transformer', text: 'SLD ribbon → View → Show lists the whole network, the MV overview, then each substation with its RMUs and their transformers (with kVA, main board and the boards each holds) and the boards on an authority LV supply. Pick one to draw only that part, with everything its main boards feed. The ring, an RMU\'s other tee-offs and a bus coupler to a board not drawn become stubs, e.g. "BC-1 to MDB-1 (TX-1)". Only the view changes: results, checks and fault levels stay those of the whole network.' },
      { title: 'SLD: the MV overview', text: 'Show → MV overview draws only the MV side: the source, the ring, the substations with their RMUs and transformers, and each main board as its name. Double-click a substation frame there to show that substation.' },
      { title: 'SLD: the Showing chip', text: 'While a part is shown, a chip at the drawing\'s top left names it and what it holds, with ◀ ▶ for the previous or next substation, RMU or transformer, and Show all. Selecting a board outside the part (panel tree, Check, Find) shows that board\'s part.' },
      { title: 'SLD: right-click Show … only', text: 'Right-click an RMU, a substation frame or a transformer on the SLD → Show … only; the empty drawing\'s menu has Show all while a part is shown. Export… exports what is shown, titled with it, e.g. "SINGLE LINE DIAGRAM — SS-1".' }
    ]
  },
  {
    version: '2.211', date: '2026-11-19',
    items: [
      { title: 'Cable type: Auto names the cable it gives', text: 'In the SLD cable editor (click the cable text of a way) and on the Cable tab of the feeder form, the Auto choice now names the cable a way gets when no type is chosen: the default armoured cable, or fire-rated cable for a life safety circuit. Before, it repeated the type chosen by hand.' }
    ]
  },
  {
    version: '2.210', date: '2026-11-19',
    items: [
      { title: 'SLD PDF: feeder lines, breakers and way numbers print black', text: 'On printed SLD sheets, feeder lines, breaker symbols and load boxes now print black, not grey, and the way numbers print solid black and sharp instead of faded. Secondary texts such as the breaking capacity and the dashed panel frames stay grey.' },
      { title: 'SLD DXF / DWG: panel frames grey with closer dashes', text: 'The dashed frame round a panel goes on its own grey layer, E-PANEL, instead of the cable layer, and is drawn with half the gap between dashes (3 mm dash, 0.75 mm gap).' }
    ]
  },
  {
    version: '2.209', date: '2026-11-19',
    items: [
      { title: 'MV, not HV, for the 11 kV side', text: 'The 11 kV supply is now called MV (medium voltage) throughout the app: the MV supply and RMUs card in Panels → Transformers and its item in the SLD ribbon\'s Supply menu, the Shared MV body earth earthing system and the MV BODY note on the earthing schematic, the MV supply row of the revision compare, and the MV network line in the reports. Projects open as before; only the names changed. The DEWA forms keep DEWA\'s own wording, LV/HV-CT.' }
    ]
  },
  {
    version: '2.208', date: '2026-11-19',
    items: [
      { title: 'SLD: the 11 kV ring by substation and RMU', text: 'When a main board names its RMU or its substation (Panels → Transformers), the SLD draws the 11 kV ring from the grid source through each RMU: its ring switches, its tee-offs (switch-fuse with its fuse rating, or breaker with 50/51, 50N/51N) and SPARE for a tee-off with no transformer. Each transformer stands under its tee-off. Each substation gets a dash-dot frame round its RMUs and transformers, titled with its type and building from the Substation area page. Main boards stand by substation, then by RMU. Each grid source has its own ring. The sheets and the DXF / DWG export show the same.' },
      { title: 'SLD sheets: the rest of the ring as stubs', text: 'A sheet or study report that draws only some main boards shows an RMU\'s other tee-offs, and the ring\'s ends, as stubs naming the transformer or RMU drawn elsewhere, never as spares. Each transformer keeps its number from the whole project: on its own sheet, TX-2 was labelled TX-1 before. A sheet issued from now on is marked as changed when what it shows of the ring changes.' },
      { title: 'SLD: meter cabinet off the 11 kV line', text: 'A main board on an authority LV supply has its own source symbol and stands after the transformers, so the 11 kV line no longer runs across its meter cabinet.' },
      { title: 'Transformers: RMU limit from its tee-offs', text: 'In Panels → Transformers an RMU takes as many transformers as its configuration has tee-offs (RT and RRT 1, RRTT 2, RRTTT 3), not 2 for every RMU. With no configuration entered it stays at 2.' },
      { title: 'Substation area: Fill from project by substation', text: 'Fill from project makes one substation for each substation name on the main boards, so a substation with two RMUs is one substation, not two. Main boards with no substation name are grouped by RMU, as before.' }
    ]
  },
  {
    version: '2.207', date: '2026-11-18',
    items: [
      { title: 'SLD: Show this branch only', text: 'Right-click a board and choose Show this branch only: everything not fed from that board is dimmed. Esc, or Show everything on the empty drawing, ends it. The dimming is on screen only; exports are unchanged.' },
      { title: 'Board tab: right-click menus', text: 'The Board tab has the right-click menus too, for its ways and its sub-boards (Shift+F10 opens the menu of the selected way). The view stays on that board.' }
    ]
  },
  {
    version: '2.206', date: '2026-11-18',
    items: [
      { title: 'SLD: pick several', text: 'Shift+click loads and boards, or Shift+drag a window on the empty drawing (a plain drag still pans). A right-click on any of them opens one menu for all: Edit together, Change, Copy, Duplicate, Move to board, Delete and Zoom to. Esc clears.' },
      { title: 'SLD: select tools', text: 'Select similar on a load (same load type on its board or everywhere, or every failing circuit), Select everything below on a board, and Select on the empty drawing (all loads, failing circuits, circuits to check, boards of one kind).' }
    ]
  },
  {
    version: '2.205', date: '2026-11-18',
    items: [
      { title: 'SLD: Move (M)', text: 'Choose Move on a board or a load (or press M), then click the busbar or the load it goes to. The place lights up, or the label says why it can\'t go there. Esc or a right-click cancels.' },
      { title: 'SLD: Supply from… and Move to board…', text: 'A list of boards for a board or a load whose new place is off screen. A board moved on the drawing now gets its incomer flagged for a length check, shown as len? under its values on the drawing.' }
    ]
  },
  {
    version: '2.204', date: '2026-11-18',
    items: [
      { title: 'SLD: right-click menus', text: 'Right-click a board, a load, a transformer, a bus coupler or the empty drawing on the SLD for its menu (Shift+F10, or the menu key, opens it for the selection). Each menu lists what you can do there: edit, load schedule, add, copy and paste, rename, delete, show on plan, properties, and the drawing\'s view settings on the empty drawing.' },
      { title: 'New on the SLD', text: 'Zoom to (Z), Order a way or a board on its busbar (Alt+Left / Alt+Right, first, last), Copy and Duplicate a load (Ctrl+D), Duplicate a board, Rename a board, a Quick fix list for a failing circuit, and Change on a load: switching device, earth leakage, kWh meter, phase, cable type, essential, existing and local isolator.' }
    ]
  },
  {
    version: '2.203', date: '2026-11-18',
    items: [
      { title: 'SLD: kWh meter clear of the cable text', text: 'A kWh meter on a way now has its own row inside the panel, like the ELCB, so it no longer sits on the cable text. On a way with both, the meter is under the ELCB. The meter is drawn a little larger, so "kWh" fits its box. The same applies in the DXF / DWG export.' }
    ]
  },
  {
    version: '2.202', date: '2026-11-18',
    items: [
      { title: 'Design CAD: symbol letters at their size', text: 'The letters in the device palette\'s symbols (F, EF, FL, C, 15 and others) drew far too large, over the buttons. They now draw at symbol size. The same fix keeps texts at their size and black in the block previews of the Blocks palette and in the Multileader and Dimension style previews.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.201', date: '2026-11-18',
    items: [
      { title: 'Load schedule: ELCB and RCBO placed by hand', text: 'Add → ELCB / RCD puts a 3-phase ELCB (4-pole, or 3-pole) over chosen ways or over one 3-phase circuit, or an RCBO in place of a 1-phase circuit\'s MCB. A circuit has an ELCB or an RCBO, never both. They print in the ELCB column and count in the BOQ, the enclosure and the earth-fault check.' }
    ]
  },
  {
    version: '2.200', date: '2026-11-18',
    items: [
      { title: 'Load schedule: a shorter page header', text: 'The Load schedule page header now takes two rows instead of five. The help text is behind the i beside the title, the supply chain (for example TX-1 → MDB-1 → SMDB-GF → DB-GF1) sits on the title row, and the schedule tabs and board buttons share one row. A board\'s rooms check is a short chip at the end of that row, with the full text when you point at it. More circuit rows fit on the screen.' },
      { title: 'Load schedule: add buttons above the schedule', text: 'Right above a DB\'s load schedule: 1-phase circuit, 3-phase circuit, Spare 1-phase (20 A breaker), Spare 3-phase (32 A breaker), Space (1-phase or 3-phase) and Balance phases. New rows go in the next free way. The ribbon keeps the same buttons.' }
    ]
  },
  {
    version: '2.199', date: '2026-11-18',
    items: [
      { title: 'Project folders: exports save into the right folder', text: 'When a project has a project folder on this computer, each save dialog now opens in the folder for that output: the voltage drop report in the voltage drop folder, the BOQ in the BOQ folder, transmittals in their TR folder, issued drawings in their stage and revision folder, and so on. The suggested file name follows the folder template\'s naming rule, for example P2611-E-CAL-004-B.pdf. A folder that is missing is made first. If you save somewhere else, that folder is remembered for this project and kind of output on this computer. Projects without a project folder save as before.' },
      { title: 'Project folders: a copy of the project file', text: 'Each time you save a project that has a project folder, a copy of the project file is also written into the project folder\'s Project file folder, replacing the older copy. The working file stays in the Projects folder as before. If the copy cannot be made, the status line says so once; the project itself is still saved.' }
    ]
  },
  {
    version: '2.198', date: '2026-11-18',
    items: [
      { title: 'Project scope: fire, ELV, tender and supervision', text: 'The Scope step of the project brief has four new items: Fire alarm / Civil Defence, ELV systems, Tender stage and Site supervision. All are off by default. Ticking one switches on the matching project folders (scope:fire, scope:elv, stage:tender, service:supervision) on the Project folder step. They do not change readiness, deliverables or to-do lists, and existing projects are unchanged.' }
    ]
  },
  {
    version: '2.197', date: '2026-11-18',
    items: [
      { title: 'Project number', text: 'A project now has its own project number. Type it on the first step of New project or in Project settings, under Submission forms. It is used in the project folder name (for example P2611_Villa Jumeirah) and in study reports whose own Project no. field is empty. Existing projects keep working: a number typed in Study reports is still used until you give the project its own.' }
    ]
  },
  {
    version: '2.196', date: '2026-11-18',
    items: [
      { title: 'Design CAD: less work for dense drawings', text: 'Design CAD does less work to get a drawing with millions of line pieces ready to show, and lists and counts layers faster in drawings with thousands of them.' }
    ]
  },

  {
    version: '2.195', date: '2026-11-18',
    items: [
      { title: 'Folder templates: learn from a job folder', text: 'Profile & preferences → Folder templates has Learn from folder…. Choose one of your old job folders and the app reads its folder names (never your files, and nothing in the folder is changed), suggests which output saves to which folder, leaves revision and date folders out, and keeps your numbering. Check the suggestions, name the template and it opens in the editor to finish.' }
    ]
  },
  {
    version: '2.190', date: '2026-11-18',
    items: [
      { title: 'Design CAD opens drawings with a damaged record', text: 'A DWG or DXF with a few records that cannot be read, such as an object another program wrote short, no longer stops with "could not be read". The drawing opens without those records; a file with nothing readable still shows the message.' }
    ]
  },
  {
    version: '2.189', date: '2026-11-17',
    items: [
      { title: 'Design CAD: multileader', text: 'One note with several arrows. Annotate → Leaders and tags → Multileader (MLD): click the arrowhead, then the landing, then type the words. It has its own styles (arrowhead, landing, text height, frame; MLS), Add leader and Remove leader, Align and Collect, and a style can fill in the circuit of the device at the arrowhead.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Annotate in four panels', text: 'The Annotate sub-tab now has Text, Dimensions, Leaders and tags (with Room tag, Tag all rooms and Keynote) and Markup (revision cloud and north arrow).' },
      { title: 'Design CAD: leader arrowheads in Save DXF / DWG', text: 'A leader\'s arrowhead is now written to the DXF or DWG, as it shows on the screen and the plan sheets.' }
    ]
  },
  {
    version: '2.187', date: '2026-11-17',
    items: [
      { title: 'Excel in my format', text: 'Load schedule → Export has Excel: my format and Excel: my format, all panels: the schedule as an Excel file in your own format, filled from the project, one sheet per panel. The file opens with the paper of the format, fitted to the page width, and its heading rows repeat on every printed page.' }
    ]
  },
  {
    version: '2.185', date: '2026-11-17',
    items: [
      { title: 'PDF in my format: choose the paper', text: 'A schedule in your own format can print on A4 or A3, landscape or portrait. Choose it under PDF paper in Sheets → Link columns; it is saved with the format. A PDF of all panels gives each panel the paper of its format.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.184', date: '2026-11-17',
    items: [
      { title: 'Design CAD: boards drawn by their kind', text: 'A board placed on a plan is now drawn with its SLD pattern: a diagonal for a DB, half filled for an SMDB, a cross for an emergency board, a double frame for a main board, and so on, with its tag beside it. Plan sheets print the same symbols and their legend lists each kind shown. Saved DXF and DWG files keep the filled parts solid.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Boards: ESMDB type', text: 'A board can now be set to ESMDB, an emergency sub-main distribution board. It is drawn as a cross with its left and right parts filled, and it counts as emergency supply wherever it is fed from. A sub-main below an EMDB still shows as an ESMDB without changing its type.' }
    ]
  },
  {
    version: '2.183', date: '2026-11-17',
    items: [
      { title: 'Project folders: make a job folder from a template', text: 'New project has a Project folder step: choose a folder template, where the folder goes and its name, untick the folders this job does not need, and the app makes the empty folders. Skip folders keeps things as before. The Overview has a Project folder card that opens the folder, shows which folders are present or missing and makes the missing ones. Only new, empty folders are made: nothing is moved, renamed or deleted. The web version gives the folders as a ZIP file. Project files and exports are still saved where they were.' }
    ]
  },
  {
    version: '2.182', date: '2026-11-17',
    items: [
      { title: 'Folder templates: roles and file naming', text: 'The folder template editor has two more tabs. Roles lists every output the app makes with the folder it saves to: pick a folder, or let Auto-assign match folders to outputs by name. File naming builds the file name from fields such as the project number, document type, number and revision, with a preview for each document type and your own pattern for a type where you need one. Saving files into these folders with these names comes with the project folder step.' }
    ]
  },
  {
    version: '2.181', date: '2026-11-17',
    items: [
      { title: 'Folder templates: library and editor', text: 'Profile & preferences has a new Folder templates tab. It lists the built-in folder templates (locked) and your own. Duplicate one, then add, rename, delete, drag, indent and renumber its folders, and choose which outputs each folder is for. Problems such as a character Windows does not allow are shown as you type. Templates are kept on this computer and can be shared as a file. Nothing is created on disk yet: making a project\'s folders from a template comes next.' }
    ]
  },
  {
    version: '2.180', date: '2026-11-17',
    items: [
      { title: 'PDF in my format: headings on every page', text: 'A schedule in your own format that runs over one page now has its column headings again at the top of each following page (Load schedule → Export → PDF: my format). The headings are the rows directly above the first circuit row; the title and the panel\'s details stay on the first page.' }
    ]
  },
  {
    version: '2.179', date: '2026-11-17',
    items: [
      { title: 'Design CAD: compact colour dialog', text: 'A layer or object colour now opens in a compact dialog that stays inside the window. Index colour has every number from 1 to 255 and a number field; True colour has a colour well, Hex and RGB fields. OK applies it, Cancel or Esc leaves it alone.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: ribbon panels in your order', text: 'Drag a panel by its caption, or use its left and right arrows, to put Layers, Properties and the other panels where you prefer. The order is kept on this computer and works with Show labels; Reset order puts every panel back.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.178', date: '2026-11-17',
    items: [
      { title: 'Design CAD: typed points in Mirror, Scale and Stretch', text: 'Mirror\'s two points, Scale\'s base point and Stretch\'s base and second points can now be typed as coordinates (x,y), relative (@x,y), polar (@distance<angle) or a distance along the cursor, as in Move and Rotate. They used to give "Unknown command".', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.177', date: '2026-11-17',
    items: [
      { title: 'Design CAD: Space twice repeats the last command', text: 'When a command ends, the command line now says which one Space starts again, for example "Space repeats TRIM". In a command that keeps going, such as Trim or Offset, the first Space or Enter ends it and the second starts it again. Enter with nothing picked now also ends Mirror, Scale, Align, Array, Join, Draw order, Move, Rotate and the text tools, as it ends the other commands.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.176', date: '2026-11-17',
    items: [
      { title: 'Design CAD: Move, Copy, Rotate, Mirror, Scale and Stretch show the result before the click', text: 'After the base point, every object picked follows the cursor dashed, and each device as its own symbol, faded, so you see where they go before you click. Mirror shows the mirrored copies along the mirror line, and Scale shows the objects at the factor while you type it. After the Stretch window, the drawn objects it caught look picked, with a square on each point that will move. Up to 2,000 objects show; above that, only the rubber line.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: rotate several objects at once', text: 'Rotate now works on several objects picked together. Drawn objects turn about the base point, devices move round it, and cameras and speakers also turn by the angle. Click the angle or type it in degrees.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.175', date: '2026-11-17',
    items: [
      { title: 'SLD: end boards side by side keep their frames apart', text: 'In DEWA style, two boards with no outgoing ways on neighbouring ways (a UPS board and a fire pump panel, say) no longer draw their dashed frames and text over each other: the second one moves right until its frame is clear, and so does a panel beside one. Drawings whose frames were already clear keep their places.' }
    ]
  },
  {
    version: '2.174', date: '2026-11-17',
    items: [
      { title: 'Design CAD: Trim and Extend show the result before the click', text: 'In Trim, the part a click would cut away fades and turns dashed as the cursor passes over a line, so you see what goes before you click. In Extend, the new length shows dashed up to the line it will reach, with a small cross where it meets it. Hold Shift to see the other one, as a Shift-click does. Both commands keep the pick box between clicks and mark only drawn lines, and are quicker on large drawings.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.173', date: '2026-11-17',
    items: [
      { title: 'SLD: Colour by → Supply', text: 'A new Supply choice under Colour by shows on screen which boards and cables are on emergency supply (red: on or below an emergency board or a board with a standby generator), on a UPS (blue) or existing (grey). Printed sheets, PDF and DXF stay black and white.' }
    ]
  },
  {
    version: '2.172', date: '2026-11-17',
    items: [
      { title: 'SLD: board symbols that show the kind of board', text: 'A board at the end of a feeder is now drawn as a 2:1 symbol whose pattern tells its kind: a diagonal for a DB, half filled for an SMDB, a cross for an emergency board, the top half filled for an MCC and a second frame for a main board. The risers, the Board tab, the legend and the equipment strip use the same symbols, existing boards are drawn dashed, and printed sheets no longer show the green check dot.' }
    ]
  },
  {
    version: '2.170', date: '2026-11-17',
    items: [
      { title: 'SLD: earth leakage drawn as on submission drawings', text: 'An ELCB is now drawn as its core-balance CT on the cable, wired to an ELCB box with the sensitivity above it, on its own row under the breaker. RCCB and ELR written in the remarks use the same box with their own word. Only an RCBO stays in the breaker symbol, with its toroid inside it. The breaker text names the device that is drawn (RCBO, ISOLATOR) and no longer repeats the mA.' },
      { title: 'SLD: larger breakers', text: 'Breakers and switches on the System diagram are drawn 1.5 times larger, so the × and the contacts read clearly; the text stays where it was.' }
    ]
  },
  {
    version: '2.166', date: '2026-11-17',
    items: [
      { title: 'Design CAD: taken-over notes, ellipses, hatches and dimensions stay themselves', text: 'When an object of an opened drawing is taken over for editing, its paragraph text becomes a note, an ellipse an ellipse, a patterned hatch keeps its pattern, and a dimension becomes a drawn dimension. Splines become polylines, and the command line says so.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.165', date: '2026-11-16',
    items: [
      { title: 'Design CAD: edit the objects of an opened drawing', text: 'The first edit of an object of the drawing you opened (Move, Rotate, Scale, Offset, Trim, a grip drag, a property…) takes it over as a drawn object with the same layer, colour, linetype, lineweight and arcs; one ⌘Z undoes both the take-over and the edit. Copy keeps the original and adds a drawn copy. An object on a locked layer is refused. The drawing file itself changes only when you save.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: window and crossing picks find the drawing\'s objects', text: 'A window or crossing now picks the objects of the opened drawing as well as the ones drawn here, and Select similar finds the drawing\'s objects of the same kind and layer. Their right-click menu, floating toolbar, grips and Properties work as for drawn objects.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: polylines with arcs', text: 'Polylines with arc segments are drawn, snapped, measured, mirrored and saved with their arcs; Explode gives lines and arcs. Offset, Trim, Extend, Break, Fillet, Chamfer and Join ask you to explode them first.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: saved objects keep their own colour, linetype and lineweight', text: 'Save DXF and Save DWG write each drawn object\'s own colour, linetype and lineweight, not only its layer\'s.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.164', date: '2026-11-16',
    items: [
      { title: 'Design CAD: right-click menus with icons and one order', text: 'Every right-click menu now shows the ribbon\'s icon for each tool, its shortcut or typed command on the right, and a header naming what is picked. Picked objects get one order everywhere: the object\'s own tools, clipboard and undo, modify, view, select, then Properties and Options. A line\'s own tools are under Line tools, electrical tools show in amber, and Copy (CO) is now Copy selection.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Invert selection and Zoom to selection', text: 'SELECTINVERT picks everything that was not picked and drops what was. Z O zooms to the objects picked. Both are also on the right-click menu.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Undo says what it undoes', text: 'The right-click menu names the step, for example Undo Offset or Redo Move.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: right-click menus from the keyboard', text: 'Up and Down move over the rows, Right opens a list, Left closes it, Enter runs the row, Esc closes the list and then the menu, and a letter jumps to the next row that starts with it. Shift+F10 or the menu key opens the menu at the objects picked.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.163', date: '2026-11-16',
    items: [
      { title: 'Design CAD: right-click menus stay inside the drawing', text: 'A right-click near the bottom or right edge of the drawing now opens the menu upward or to the left, so every entry can be reached; a menu taller than the drawing scrolls. A list opens beside its row, and to the left at the right edge.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.162', date: '2026-11-16',
    items: [
      { title: 'Design CAD: adjust a revision cloud\'s arcs', text: 'REVCLOUD now has an Arc option: choose it, type the arc length in drawing units, then draw the cloud. To change a cloud already drawn, pick it and edit Geometry → Arc length in Properties.', action: 'cad' }
    ]
  },
  {
    version: '2.161', date: '2026-11-16',
    items: [
      { title: 'Design CAD: clip a viewport to an outline', text: 'A viewport on a layout can now have any outline, not only a rectangle. Pick the viewport, then Output → Layout viewports → Clip (VPCLIP) and click the corners of the outline on the paper; Enter closes it, U takes the last corner back, Esc cancels. The plan is cut at the outline on screen, in the plot and in the PDF, and the outline is what prints as the frame when Frame prints is on. Remove the outline (VPCLIP D) makes it a rectangle again. It works on plan sheets and on layouts made with +, from the ribbon, the viewport\'s right-click menu and its properties, and a layout template keeps it.', action: 'cad' }
    ]
  },
  {
    version: '2.160', date: '2026-11-16',
    items: [
      { title: 'Design CAD: picked objects show on any colour', text: 'A picked drawn object is drawn dashed in its own colour over a blue halo, so it shows on any layer colour. The same for the objects of an opened drawing, and a picked text of an opened drawing now gets a box.' },
      { title: 'Design CAD: grips that suit the object', text: 'Squares for points, bars for the middle of a side, diamonds for sizes. A circle shows its centre and four quadrants, an arc its centre, ends and middle. Grips show on every picked object, up to 100.' },
      { title: 'Design CAD: Mirror from a hot grip', text: 'Click a grip, then right-click it: Mirror through this point, next to Move, Copy and Rotate.' },
      { title: 'Drafting settings: picked look and grip limit', text: 'Drafting settings → Selection: the look of picked objects, the selection colour, and how many picked objects show grips.' }
    ]
  },
  {
    version: '2.159', date: '2026-11-15',
    items: [
      { title: 'Busbar riser: one maximum demand', text: 'The busway, its breaker and the Load schedule\'s Busbar riser form now use the same maximum demand: each tap-off board\'s MD from its MD form (TCL × DF). Risers whose floors are boards may get a bigger busway and breaker; check them.' },
      { title: 'Busbar riser: diversity you choose', text: 'Choose the riser diversity: same as the MD forms (1.0, the default when every floor is a board), IEC 61439 by tap-offs (the default for loads entered on the page), or typed. A diversity below 1.0 shows as its own row on the Busbar riser form.' },
      { title: 'Busbar riser: D.F check', text: 'When a board\'s circuits draw more than its MD form shows, the riser names that board in its notes, so you can check the D.F on its form.' },
      { title: 'Busbar riser: tap-off unit at least its MCCB', text: 'A tap-off unit is never smaller than the breaker inside it.' },
      { title: 'Boards by level: busway breaker', text: 'The busway\'s breaker now shows the feeding breaker. It showed the busway rating.' },
      { title: 'G+10 mock-up: tap-off breakers', text: 'The mock-up\'s tap-off breakers are sized to each floor.' }
    ]
  },
  {
    version: '2.158', date: '2026-11-15',
    items: [
      { title: 'SLD: equipment on the Board tab', text: 'The equipment strip is now on the Board tab too. Drop an item on the board\'s busbar for a new way, where the marker shows, or on one of its ways for a breaker, meter, RCD, isolator, cable type or starter. The lists show only what that board can take, and the view stays on the board after a drop, also when you add a sub-board. Supply and Devices on the ribbon place on the Board tab as well.' }
    ]
  },
  {
    version: '2.157', date: '2026-11-15',
    items: [
      { title: 'SLD: the equipment library is a thin strip', text: 'The equipment library is now a thin strip at the edge of the drawing instead of the side panel\'s Equipment tab: search, your favourites and recent items, then one symbol per category. Click a symbol for its list, then click an item and click the drawing, or drag it. The list closes after a pick; its pin keeps it open. The button at the foot of the strip moves it to the other side. The side panel shows the panels again.' }
    ]
  },
  {
    version: '2.155', date: '2026-11-15',
    items: [
      { title: 'The authority stays with the project', text: 'The authority is chosen when a project starts. On Standards → Design references, a rule set of another authority now shows Change authority…: it names the authority the project is under and needs a tick before it is applied. Rule sets of the same authority apply as before.' }
    ]
  },
  {
    version: '2.154', date: '2026-11-15',
    items: [
      { title: 'Sheets: push a panel schedule to the load schedule', text: 'Push to load schedule now works for a panel schedule (MDB, SMDB, MCC) as well as a DB schedule. A row that names a panel (SMDB-1, DB-GF) makes that panel under it, other rows become feeders, and SPARE and SPACE rows become spares. An INCOMER row sets the panel\'s incomer. A panel\'s load comes from its own schedule, so push those sheets too.', action: 'sheets' },
      { title: 'Sheets: SPARE and SPACE rows of a DB schedule', text: 'A row of a DB schedule that reads SPARE or SPACE and has no load now becomes a spare way or a space at its circuit reference, as in the DB\'s own schedule, not a circuit named SPARE. Pushing the sheet again updates it.', action: 'sheets' }
    ]
  },
  {
    version: '2.151', date: '2026-11-15',
    items: [
      { title: 'Bring your own AI: the MCP connection comes with the installed app', text: 'The installed app now carries its command line (lvds) and its MCP server, so your own AI program (any MCP client, or a free local model through one) can read and check your projects on this computer. The app has no AI of its own and holds no account or key. To connect, run lvds mcp-config from the app\'s resources folder (the README gives the command for macOS and Windows) and paste what it prints into the MCP settings of your AI program. It is read only unless you add --write, and then every change is previewed first.' },
      { title: 'Command line without Node', text: 'The lvds command of the installed app is run by the app itself, with no window: nothing else needs installing. Its PDF reports and drawing sheets are made by that same app, wherever you installed it.' }
    ]
  },
  {
    version: '2.150', date: '2026-11-15',
    items: [
      { title: 'Projects: saved as .lvds files', text: 'Projects are now saved as .lvds files, with the same content as before. Older .json projects still open; their next save writes a .lvds and keeps the .json as its backup (name.lvds.bak). Double-click a .lvds to open it in the app.' },
      { title: 'Project tab: Export JSON', text: 'Export JSON saves the open project as a plain .json file, for scripts and other programs. From the command line: lvds project-json <project>.' },
      { title: 'Beta downloads for Windows and Mac', text: 'The About page of the LV Design Studio website now shows screenshots of the app, and its Download page offers unsigned beta installers for Windows x64 and Apple-silicon Macs. A beta build tells you when a newer beta is out; it never downloads or installs one itself.' }
    ]
  },
  {
    version: '2.149', date: '2026-11-15',
    items: [
      { title: 'Design CAD: Layout manager', text: 'Output → Layout → Layout manager (LAYOUTMANAGER) lists every layout of the drawing in one place: the drawing file\'s own, the ones made with + and the level\'s plan sheets, each with its paper, what it shows and its page setup. Tick layouts to copy or delete several at once, rename one, move it up or down, or give a named page setup to several plan sheets together. A double-click opens a layout. It is also on a layout tab\'s right-click menu.', action: 'cad' },
      { title: 'Pen tables: named plot styles (STB)', text: 'Pen tables → Import CTB / STB… now takes an STB file as well. Its named styles come in with the table, and a new Plot style column gives one to each kind of line: the line takes that style\'s width and screening.' },
      { title: 'Pen tables: screening from a CTB file', text: 'Importing a CTB file now reads each colour\'s screening as CAD programs write it. Before, the screening was missed and every colour came in at full black. A width that is not in the usual list (0.09, 0.30, 0.53 mm) now shows in the table too. Import the file again to get its screening.' }
    ]
  },
  {
    version: '2.147', date: '2026-11-15',
    items: [
      { title: 'Design CAD: your design on the drawing\'s layouts', text: 'A layout of the drawing — one made with + or the drawing file\'s own — now shows what you made in the app through its viewports, as the Model tab does: devices, DBs, wiring and home runs, cable trays and routes with their tags, and the lines, text, dimensions and hatches you drew. Before, it showed the drawing file\'s own lines and text only. Plot prints the same. Symbols and tags keep their size on the paper at any viewport scale, as on a plan sheet; a small key plan viewport leaves the tags out.', action: 'cad' },
      { title: 'Design CAD: layouts from a drawing template', text: 'New layout → From another drawing… now takes a drawing template (DWT) as well as a DWG or DXF.', action: 'cad' },
      { title: 'Design CAD: key plan at the right scale', text: 'Arrange → Plan and key plan on a layout made with + now sets the key plan from the plan\'s scale (a plan at 1:75 gets a key plan at 1:500). It used to come out far too small.', action: 'cad' }
    ]
  },
  {
    version: '2.146', date: '2026-11-14',
    items: [
      { title: 'Design CAD: dimension text centred in saved files', text: 'In a DXF or DWG saved from Design CAD, the text of a dimension you drew is now centred where the app and the sheets show it. Other CAD programs used to show it starting at that point, half its width to one side.' }
    ]
  },
  {
    version: '2.145', date: '2026-11-14',
    items: [
      { title: 'Design CAD: your own text at its real height', text: 'Text, notes, dimensions and tray, cable and fitting labels drawn in Design CAD now have their capitals at the height you set, as other CAD programs show them in the DXF or DWG you save. Before, their capitals came out at about 0.7 of it, so text already in a drawing now shows about 1.4 times taller: check for labels that run into something.', action: 'cad' },
      { title: 'Plan sheets: text at its real height', text: 'On the plan sheets and their PDF, text 2.5 mm high prints with capitals 2.5 mm high, as the ISO text heights mean. Tray and cable labels print with 2.5 mm capitals too, and stacked cable tags are spaced to match.' }
    ]
  },
  {
    version: '2.144', date: '2026-11-14',
    items: [
      { title: 'Design CAD: typed shortcuts as in other CAD programs', text: 'TR is now Trim and LA opens the layer palette; Trace a room is TRACE and the side Layers list is LAYERS. AL or ALIGN moves, turns and, if you choose, scales the drawn objects picked by one or two pairs of points (lining up devices is ALIGNH, ALIGNV and SPACE). MA matches a device, or the properties of a drawn object clicked first. New short names: PT, RC, N, SA, OR, SN, EXP, AE, AT, BC, BS, -B, -I, ISOLATE and UNISOLATE; PR or CH open the properties palette, PP or PRINT plot, OP opens the Drafting settings and UN its Units tab, and RE or REGEN are accepted.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.143', date: '2026-11-14',
    items: [
      { title: 'Design CAD: viewports on a layout made with +', text: 'On a layout made with +, a viewport is picked by its frame: drag the frame to move it, drag a corner to resize it. Viewport (MV) makes a new one from two corners; Esc stops it. A double-click inside works in it: the wheel and a drag then move its view, and a double-click outside goes back to the paper (MS and PS, or the PAPER / MODEL button on the status bar). Scale, Lock, Fit, Copy, Align, Maximise and Frame prints act on the viewport picked; its properties show in the palette, and the same entries are on its right-click menu.', action: 'cad' },
      { title: 'Design CAD: layouts from another drawing', text: 'Output → Layout → New layout → From another drawing… (LAYOUT I) lists the layouts of a DWG or DXF file. The ones you tick are added to this drawing with their paper and their viewport frames at their scales; the viewports show this drawing. They can be kept as layout templates too. It is also on a layout tab\'s right-click menu.', action: 'cad' },
      { title: 'Design CAD: plot any layout', text: 'Plot now works on a layout made with + and on the drawing file\'s own layouts: a PDF on the layout\'s own paper (A4 to A0, either way up) or a printer (A4 to A1), black on white, with a preview first. A viewport\'s frame prints only where Frame prints is on. Plot is on the Output tab, the layout tab\'s right-click menu and the paper\'s.', action: 'cad' },
      { title: 'Design CAD: layers on layouts', text: 'A layer of the drawing turned off or frozen in the app is now hidden on the drawing\'s layouts and on their plots too, as it is on the Model tab.', action: 'cad' }
    ]
  },
  {
    version: '2.142', date: '2026-11-14',
    items: [
      { title: 'Design CAD: text at its real height', text: 'Text in an opened drawing is drawn with its capitals at the height the drawing gives, as other CAD programs show it. Text fitted to a width, as in drawings exported from the SLD, no longer looks squashed, and it keeps its shape when you zoom in close.' },
      { title: 'Design CAD: text stays visible zoomed out', text: 'Text too small to read when you zoom out shows as a faint bar where its words are, as in other CAD programs, instead of disappearing. This covers the opened drawing, your own text and notes, and a file\'s layouts.' }
    ]
  },
  {
    version: '2.140', date: '2026-11-14',
    items: [
      { title: 'Sheets: push an existing schedule to the load schedule', text: 'Open an existing Excel DB schedule in Sheets and link its columns: Link columns then says how many rows of its own the sheet has and offers Push to load schedule. Push makes the panel under its Fed from board (and that board too, when it is not in the project) and one circuit for each row, so the Load schedule tab and the SLD follow. A circuit number such as R1 or Y2 sets the phase and way; a size left blank is sized by the rules and a typed one is kept; pushing the same schedule again updates its circuits. Use as a template only keeps just the layout.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.139', date: '2026-11-14',
    items: [
      { title: 'Load schedule: PDF in your own format', text: 'Export on the Load schedule tab has PDF: my format for the panel on screen, and PDF: my format, all panels for every panel that has a format of yours, one page each in one file. The page is your template as you laid it out, filled from the project, in black and white with its own borders and merged headings, on A4 landscape fitted to the page width.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.138', date: '2026-11-14',
    items: [
      { title: 'Sheets: the sheet tabs stay on one row', text: 'With many sheets the row of sheet names under the grid no longer grows line after line: it stays one row that scrolls sideways and keeps the shown sheet in view, a long name is shortened, and with more than eight sheets a list beside it jumps straight to one.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.137', date: '2026-11-14',
    items: [
      { title: 'Sheets: your own schedules for MDB, SMDB and MCC', text: 'Link columns now asks whether a sheet is a DB schedule or a panel schedule. A panel schedule has one row per outgoing feeder: name, device, rating, cable, load per phase, TCL and MDL fill from the project, and what you type — or a new feeder row — goes back with Apply to project. My formats keeps panel layouts too, and a project can use a different format for its DBs, SMDBs, MDBs and MCCs, chosen with the new project or in My formats. Export → Open in my format works on a panel\'s form as well.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.136', date: '2026-11-14',
    items: [
      { title: 'Design CAD: layout tools on Output', text: 'Output now reads Layout · Layout viewports · Plot · Publish · Export, with every tool named. New layout lists a layout of the drawing, one from a template, and the four plan sheets; Page setup and Save as template are beside it. The viewport tools show on a layout tab. With Show labels on, the two layout panels have a Layout sub-tab of their own beside Output.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: arrange viewports', text: 'Arrange (VPORTS) lays a layout\'s viewports out as one, two side by side or stacked, three with a large one, four equal, or a plan with a key plan, with a 5 mm gap. Viewports already there keep their scale and view. It works on plan sheets and on layouts made with +, and is on the paper\'s right-click menu too.', action: 'cad' },
      { title: 'Design CAD: more viewport tools', text: 'Fit shows the whole level at the nearest scale of the list; Copy puts a copy beside the viewport; Align lines its view up with Viewport 1; Maximise shows its area on the Model tab (VPMIN or the layout\'s tab comes back); Frame prints switches its frame on the print. Scale list… (SCALELISTEDIT) adds scales such as 1:25, 1:75 and 1:150, or your own, to this project.', action: 'cad' },
      { title: 'Design CAD: paper for a layout made with +', text: 'Page setup on a layout made with + sets its paper, A4 to A0, landscape or portrait. Its viewports keep their place and scale. It is on the Layout panel, the layout tab\'s right-click menu and the paper\'s.', action: 'cad' },
      { title: 'Design CAD: layout templates', text: 'Save as template keeps a layout\'s paper, where its viewports sit, their scales and a plan sheet\'s legend and notes tables in your library, for every project. New layout → From template… makes a layout of the drawing or a plan sheet of the level from one. Templates can be exported to a file and imported from one. A drawing file\'s own layout can be saved as a template too.', action: 'cad' },
      { title: 'Page setups: import, export and a library', text: 'Output → Page setups has Import… (a page-setup file, or another project file), Export…, Save to library and Add from library. A page setup brings its pen table with it; one whose name is already in the project is left as it is.', action: 'cad' }
    ]
  },
  {
    version: '2.134', date: '2026-11-14',
    items: [
      { title: 'Your DB schedule format, chosen with the project', text: 'A new project can start with one of your formats for its DB schedules, beside the authority and rule set; an open project takes one in Sheets → My formats → Use for this project. On the Load schedule tab, Export → Open in my format then shows the DB as a sheet in that layout, making the sheet when there is none. The project keeps its own copy of the format, so a later change in My formats reaches it only when you update the copy.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.133', date: '2026-11-14',
    items: [
      { title: 'Sheets: save your layout as a format', text: 'In Link columns, Save as my format keeps a linked layout in your office library. On the Electrical tab, My formats adds a sheet in that layout for any board, or for every DB that has none, in this and in every other project. Formats travel with Library.json like your other libraries, and can be renamed or deleted there.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.132', date: '2026-11-14',
    items: [
      { title: 'Sheets: schedule in your own sheet', text: 'In a sheet linked to a DB you can now type the description, load, points, MCB, cable, length and remarks. Typed values are marked and kept until you press Apply to project on the Electrical tab; the project, the Load schedule tab and the SLD then follow. Add circuit adds a row for a new circuit: with the MCB and cable left blank, the app sizes them by the rules. A typed size that fails its check is marked before you apply. Refresh from project drops what was not applied.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.131', date: '2026-11-14',
    items: [
      { title: 'Sheets: link your own schedule to a DB', text: 'On the Electrical tab, Link columns says which cell of your sheet holds the panel number and Fed from, and which column holds the circuit reference, load, MCB, cable and so on; Suggest links reads them from your headings. Choose a board and the sheet fills from the project, one row per circuit, and stays up to date. A column of your own keeps its text with each circuit. One click adds a sheet for every other DB. Linked cells are read only for now; typing in them comes with Apply to project.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.130', date: '2026-11-14',
    items: [
      { title: 'Sheets: merged cells and borders', text: 'An Excel file opened in Sheets keeps its merged cells and its borders (thin or thick), shows them in the grid and has them again when saved. Merge cells and Borders on the Home tab now work. Border colours and dash patterns are not kept.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.129', date: '2026-11-14',
    items: [
      { title: 'Load schedule: forms name the project\'s authority', text: 'A new main board, and a supply with no Fed from of its own, now take the authority the project started with (ADDC, EtihadWE …) on the Connected load & MD form, the TCL summary and the Excel forms, in place of the fixed word DEWA. A project with no authority set keeps DEWA. The two point-column sets are named Villa and Standard.' }
    ]
  },
  {
    version: '2.128', date: '2026-11-14',
    items: [
      { title: 'Design CAD: Annotate has its own sub-tab', text: 'Text, Dimension, Leader, Room tag, Keynote, North arrow, Revision cloud, Text style and Dim style moved from LVCAD to Annotate, the sub-tab beside it. On a layout\'s paper, and on a sheet with Show labels on, Annotate has the markup tools. Typing an annotation command, such as T or DIM, opens Annotate.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: tool names no longer overlap', text: 'When the window is too narrow for a Design CAD row, its last panels fold into one button each, with their tools in its list, instead of the tool names running into each other.', action: 'cad' }
    ]
  },
  {
    version: '2.127', date: '2026-11-13',
    items: [
      { title: 'SLD CAD export: symbols as blocks', text: 'Breakers, switches and the other library symbols in exported DXF and DWG drawings are now blocks, one definition per symbol inserted wherever it is used, so they can be selected, counted and replaced in CAD.' }
    ]
  },
  {
    version: '2.126', date: '2026-11-13',
    items: [
      { title: 'SLD CAD export: notes and title block as printed', text: 'In exported DXF and DWG sheets, notes, schedules and title block text now have the same size and line spacing as the PDF, so the lines no longer crowd each other.' }
    ]
  },
  {
    version: '2.125', date: '2026-11-14',
    items: [
      { title: 'Design CAD: edit a hatch', text: 'HE (or a double-click on a hatch) edits it: pattern, spacing, angle, the pattern\'s origin and its islands, each change one undo step. The Hatch arrow on the Draw panel has Edit hatch and Boundary.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: islands', text: 'A hatch leaves the closed objects inside it clear. Turn Find islands off on the Hatch panel to fill the whole outline; Add islands and Remove islands change them later. Its area is the net area.', action: 'cad' },
      { title: 'Design CAD: associative hatches', text: 'A hatch made from a drawn object follows it when you move, stretch or reshape it, and lets go (keeping its shape) when the object is erased or opened. Right-click → Recreate boundary ties one to new outlines.', action: 'cad' },
      { title: 'Design CAD: set the pattern\'s origin', text: 'Right-click a hatch → Set origin, or Pick… in the Edit hatch panel, starts the pattern at a point you click. Moving, rotating, scaling or mirroring a hatch keeps its pattern with it.', action: 'cad' },
      { title: 'Design CAD: Boundary', text: 'BO draws a closed polyline round the area you click (a circle stays a circle), with one for each island. Areas closed by drawn lines work too, and Hatch finds them as well.', action: 'cad' },
      { title: 'Design CAD: pattern swatch, Export .pat and patterns on this computer', text: 'The Hatch panel shows a small swatch of the pattern chosen, Export .pat… saves every pattern in the list, and a tick keeps imported patterns on this computer for every project.', action: 'cad' },
      { title: 'DWG and DXF: hatches keep their pattern name', text: 'A saved hatch carries its real pattern name (ANSI31, BRICK…), angle and scale, its islands as separate boundaries, and, when associative, a link to the polyline it was made from.' }
    ]
  },
  {
    version: '2.124', date: '2026-11-14',
    items: [
      { title: 'Design CAD: no streaks along the bottom', text: 'After the drawing area got shorter, for example when the command line grew under it, zooming or panning could leave blue and green streaks along the bottom edge of the drawing that were not part of it. They no longer appear.' }
    ]
  },
  {
    version: '2.122', date: '2026-11-13',
    items: [
      { title: 'SLD CAD export: real dashed lines', text: 'Dashed frames and lines in exported DXF and DWG drawings are now single lines with a dashed linetype, not hundreds of short pieces, and rounded corners stay rounded.' }
    ]
  },
  {
    version: '2.120', date: '2026-11-13',
    items: [
      { title: 'Design CAD: fitted text in its place', text: 'Text fitted between two points, as in SLD drawings exported from the app, now opens in Design CAD at its own place and width instead of half its length to the right.' }
    ]
  },
  {
    version: '2.119', date: '2026-11-13',
    items: [
      { title: 'SLD CAD export: cable labels clear', text: 'In DXF and DWG drawings exported with cable references, the two lines of a DEWA cable label no longer run into each other.' }
    ]
  },
  {
    version: '2.118', date: '2026-11-13',
    items: [
      { title: 'Design CAD: cursor settings', text: 'Drafting settings (DS) → Cursor: choose the crosshair colour (Drawing ink, Accent or Cyan) and turn the outline under the cursor on or off. Selection: turn off the outline on what is under the pick box, or turn on a name tag that shows the object\'s kind and layer (a device\'s name) once the cursor rests on it for half a second.' }
    ]
  },
  {
    version: '2.117', date: '2026-11-13',
    items: [
      { title: 'Design CAD: window and crossing told apart', text: 'Dragging a selection window from left to right now draws it in blue with a solid edge and "Window" beside the cursor: it picks what is fully inside. From right to left it is green and dashed, with "Crossing": it also picks what it touches.' },
      { title: 'Design CAD: Shift shows + or −', text: 'With no command running, hold Shift over an object: a small + at the pick box means a click adds it to what is picked, a − means the click takes it off.' },
      { title: 'Design CAD: a hand while panning', text: 'While Space is held or the Pan tool is on, the cursor is an open hand; it closes while you drag. The middle mouse button shows the closed hand as it pans.' }
    ]
  },
  {
    version: '2.116', date: '2026-11-13',
    items: [
      { title: 'Design CAD: see what a click will pick', text: 'Before you click, the object under the pick box is marked with an amber outline: a line or other object of the drawing, something you drew, or a device. It is the object the click would pick; objects already picked stay green and are not marked. A grip under the pick box turns yellow and the box locks onto it, so you can see which grip you are about to take.' }
    ]
  },
  {
    version: '2.115', date: '2026-11-13',
    items: [
      { title: 'Design CAD: a clearer cursor', text: 'The cursor now shows what the drawing is waiting for. With no command running you see the crosshair and the pick box; while a command asks for a point, only the crosshair; while it asks you to select objects, only the pick box. The crosshair, the pick box and the snap markers have a thin outline in the background colour, so they stay visible over lines of any colour, and the crosshair stops just outside the pick box so you can see what you are about to pick.' },
      { title: 'Design CAD: the pick box is the click area', text: 'A click now picks what is inside the pick box. Before, the box was drawn 9 px wide while clicks reached 12 px. The box is now 12 px by default, so clicks reach as far as before. Change it in Drafting settings → Selection → Pick box size; the size you set changes both the box and the click area.' }
    ]
  },
  {
    version: '2.114', date: '2026-11-13',
    items: [
      { title: 'Ribbon no longer covers the page on a short window', text: 'In Design CAD the top of the Properties palette, and on the SLD page the tabs and bar above the drawing, could slide under the ribbon when the window was not very tall. Both pages now fit the room under the ribbon: the drawing area gets a little shorter instead.' },
    ]
  },
  {
    version: '2.113', date: '2026-11-13',
    items: [
      { title: 'Load schedule tools on MDB, SMDB and transformer forms', text: 'The Load schedule tab\'s ribbon now works on more than a DB\'s schedule. On the Connected load & MD form of an MDB, SMDB or MCC it adds feeders (and boards fed from the panel), 3-phase or 1-phase spares and spaces, fills down, copies, pastes, and edits, deletes or duplicates the selected row. On the TCL summary it adds transformers and substations, and edits or removes the selected transformer. Form details… is also under Export, and Edit on the Busbar riser opens the riser. The buttons on the pages themselves stay as they were.' }
    ]
  },
  {
    version: '2.112', date: '2026-11-12',
    items: [
      { title: 'Edit a block in place', text: 'In Design CAD, right-click a block you drew and choose Edit block in place (or pick it and type REFEDIT). Its objects come apart where the block stands, and the rest of the drawing fades and is locked, so you edit the block among what is around it. Draw, erase or change its objects; whatever you draw joins it. REFCLOSE then asks Save or Discard: Save redefines the block, and every insert of it shows the change; Discard puts it back as it was. Right-click empty space for Save back to the block or Discard changes. The drawing is not saved or exported until the edit is closed.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.111', date: '2026-11-12',
    items: [
      { title: 'Block editor', text: 'In Design CAD, right-click a block you drew and choose Open block editor, or type BEDIT and its name. The block opens as a drawing of its own, its base point at 0, 0 (marked on BE-REF, which is not part of the block): draw, erase and edit it with every tool, new objects going on layer 0 so each insert colours them by its own layer. BSAVE (or SAVE) saves it into the block, and every insert of it shows the change; BCLOSE closes the editor, asking first if there are changes not saved. Blocks inside the block show and can be inserted. An architect\'s block: right-click it and Copy as a block of this drawing first.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.110', date: '2026-11-12',
    items: [
      { title: 'Show on plan', text: 'Select a board or a circuit on the SLD and press Show on plan, after Delete in the Selection group. Design CAD opens that level\'s drawing, zooms to it and picks it: the board\'s symbol, the devices of the circuit, or its drawn cable route. A circuit with no route or devices shows the board it feeds when that is placed; otherwise the status line says what is missing.' },
      { title: 'Level and room on the SLD', text: 'The Values menu has a new tick, Level and room. It prints the level and room, for example Level 2 · Elec. room 2.01, under each DB and under each board drawn as a symbol, and in the standard style under the name box of a panel. DEWA-style panels already show them in their LOC row. A board with neither shows Not on a plan on the screen, and nothing on a sheet. Each drawing sheet has the same tick, off until you turn it on.' }
    ]
  },
  {
    version: '2.109', date: '2026-11-12',
    items: [
      { title: 'Load schedule ribbon: circuits, rows, balance, copy and export on the row', text: 'The Load schedule tab now holds the schedule commands that sat above the table and in the page header. Add circuit (the arrow beside it for a 3-phase circuit), Spare (with Space and the 3-phase ones) and Add load make up Circuits and loads. Rows has Fill down, Duplicate, Edit and Delete for the circuit you last clicked. Check, beside Run, goes to the next circuit that fails or needs checking, shows why with the fixes to apply, and moves on to the next board with a problem when this one is clean. Boards adds a panel, and Previous and Next board step through the panels in the schedule\'s order. Balance phases shows how far apart the phases are. Copy, Paste, Undo and Redo, and Export (Excel, PDF, CSV, the submission pack and your own Excel template) follow. Run shows how many studies are out of date, and on a narrow window the last groups wait under More. Documents → Load schedule now opens the Load schedule tab.' }
    ]
  },
  {
    version: '2.108', date: '2026-11-12',
    items: [
      { title: 'SLD ribbon: checks, supply, results, copy and export on the row', text: 'The SLD tab now holds the commands that sat elsewhere. Check, beside Run, counts the circuits that fail or need checking and goes to the next one; Run shows how many studies are out of date. Supply and Devices choose a transformer, generator, meter cabinet, breaker, meter or capacitor bank from the equipment library: pick one, then click the drawing. Results has Values, Colour by and Scenario with the setting in use beside each; they have moved up from the bar above the drawing, and so has Export. Copy, Paste, Undo, Redo and Fit are buttons too. On a narrow window the groups that do not fit wait under More.' }
    ]
  },
  {
    version: '2.107', date: '2026-11-12',
    items: [
      { title: 'HV supply and RMUs', text: 'In Panels → Transformers, enter the grid source from the authority (operator, voltage, fault level in MVA or kA, X/R) and each RMU’s ways, rated voltage, short-time rating, insulation, tee-off and owner. The grid fault level now lowers the LV fault levels and earth fault loop behind each transformer (before, the MV network was taken as infinite). Each RMU is checked for enough tee-off ways and for its rated voltage and short-time rating against the grid. The SLD shows the operator and fault level at the utility and the ways on the RMU box.' }
    ]
  },
  {
    version: '2.106', date: '2026-11-12',
    items: [
      { title: 'Right-click Object snap or Polar for their list', text: 'On the Design CAD status bar, right-click on Object snap now opens the list of running snaps, and on Polar tracking the list of angles, as the ▾ beside them does; each list ends with its settings. The other switches still open their Drafting settings tab.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.105', date: '2026-11-12',
    items: [
      { title: 'Right-click menus checked and completed', text: 'In Design CAD, the right-click menus were checked against the proposal. Right-click now works inside a layout of the drawing itself (its own Layout1, and those made with +): Show on the Model tab, Viewport scale, New layout, Rename, Copy and Delete. A layout tab\'s menu has New layout and, on plan sheets, Plot. Menus of drawn objects start with Repeat and end with Properties, and Clipboard has Cut (Ctrl+X, new command CUTCLIP). Dimension style now shows on a dimension\'s menu, Filter shows how many of each kind, ELV devices have Rotate, and a reference\'s Properties opens the References palette.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.104', date: '2026-11-11',
    items: [
      { title: 'Drawn objects stay true when you zoom', text: 'In Design CAD, the second and later objects you draw (lines, circles, arcs, polylines…) were drawn at a fixed size on the screen, with lines that grew thicker as you zoomed out. They now zoom with the drawing at their thin line, as the first one did.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.103', date: '2026-11-11',
    items: [
      { title: 'Right-click menus for texts, dimensions, hatches, polylines and grips, and Find and replace', text: 'In Design CAD, right-click a text for Find and replace, Justify, Text height, Case, Frame and Background mask; a dimension for Dimension style, Precision, Text position and Remove text override; a hatch for Hatch scale, Hatch angle and Recreate boundary; a polyline for Close / Open, Reverse direction, Explode, Use as room boundary, Convert to cable route, Join and Chamfer. Click a grip without dragging it and it turns hot: right-click then for Move, Copy or Rotate from that point, Add vertex, Remove vertex and Close / Open. New command FIND replaces words in every text, note, attribute and dimension text drawn here, any case, in one undo step.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.102', date: '2026-11-11',
    items: [
      { title: 'Right-click menus for blocks, references and layouts', text: 'In Design CAD, right-click a block you drew for Count instances, Replace with another block (the attribute values it shares are kept), Reset attributes and Explode. Right-click a block of the opened drawing for Count instances, Explode into drawn objects, Copy as a block of this drawing and Crop. Right-click a reference drawing\'s lines for Open reference, Clip, Fade, Reload, Unload, Detach, Bind, Print on sheets and its layers. On a layout, right-click inside a viewport for Activate, Show on the Model tab, Viewport scale, Lock display, Frame prints, Viewport layers and Erase viewport; right-click the paper for New viewport, Legend and Notes tables, the sheet\'s Issue status, Sheet list, Plot and Page setup.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.101', date: '2026-11-11',
    items: [
      { title: 'Right-click menus for devices, boards, rooms, trays and cable routes', text: 'In Design CAD, right-click a light or socket for Circuit (with Draw home-run), Swap device type, Select same circuit or type, Show in load schedule and Show in SLD. Right-click a board for Open board, Load schedule, Show in SLD or riser, Select all fed devices, Draw home-runs (its circuits on this level), Rename and Feeder cables. ELV devices offer Swap device, Select same type and Show in ELV schedule. Right-click inside a room with an outline for Room ▸: Light room, Lux check (lights placed against those needed), Emergency lighting, Fill with an ELV device, Select devices in room, Room loads (W/m² × area and demand), Area, Rename room and Room type. A cable tray offers Size tray from cables, Fill ratio check and Cables in this route; a cable route offers Trace circuit and Show in SLD; both can be reversed.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.100', date: '2026-11-11',
    items: [
      { title: 'A short breaker list in the load schedule', text: 'Clicking an MCB rating in the load schedule (circuits and spare ways) now opens a small grid of ratings under the cell, four to a row, instead of a tall list that ran up the screen. Arrow keys move, Enter picks and Esc closes without a change. You can still click the cell and type a rating, and copy, paste and fill-down work as before.' }
    ]
  },
  {
    version: '2.099', date: '2026-11-11',
    items: [
      { title: 'Right-click menus that fit what you click', text: 'In Design CAD, right-clicking empty space now opens a full menu: Repeat and Recent commands, Paste, Undo and Redo, Isolate, Pan, Zoom, Select all, Quick select, Count, Place device, Cable route and tray, Properties and Options. While a command runs, Shift+right-click (or right-click when the prompt has options) adds Recent input, Snap overrides for the next point (endpoint, midpoint, centre…), and the Ortho, Polar and Object snap switches. Objects picked add Isolate (show only these, hide these, end isolation), Add selected, Quick measure, Count and Deselect all. New commands behind them: PAN, UNDO, REDO, SELECTALL (Ctrl+A), COUNT, ISOLATEOBJECTS, HIDEOBJECTS, UNISOLATEOBJECTS, ADDSELECTED and QUICKMEASURE.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.098', date: '2026-11-11',
    items: [
      { title: '+ under a drawing makes a layout of it, as in other CAD work', text: 'In Design CAD, + beside the layout tabs now makes Layout2, Layout3… straight away: A3 paper with one viewport showing the whole drawing at a standard scale. No level is needed. Right-click a layout to rename, copy, move or delete it. The plan sheets of a level (Lighting E-LTG, Power E-PWR, ELV, Containment) are made from the right-click menu of any tab, or LAYOUT L / P / E / C.' }
    ]
  },
  {
    version: '2.097', date: '2026-11-11',
    items: [
      { title: 'Cable and breaker limits you can change', text: 'Standards → Design references now shows the cable / breaker limit tables (DEWA Appendix 5, Tables 1–3) under Rule rows. Duplicate DEWA, or use a reference built on it, to change any row, the DB feeder minimum, the cable types a table covers, or add tables of your own. Choose to size cables up, warn only, or switch the limits off. Apply the reference to use them in the project.' }
    ]
  },
  {
    version: '2.096', date: '2026-11-11',
    items: [
      { title: 'A drawing\'s own layouts now show their paper; + on every drawing', text: 'Opening a layout saved in the drawing file (Layout1…) showed an empty screen: its paper, printable area and viewports now show. The + for a new layout is there on every drawing; in a project with no levels yet it says to add them in Building information first, as each layout is a plan sheet of a level.' }
    ]
  },
  {
    version: '2.095', date: '2026-11-11',
    items: [
      { title: 'DEWA cable and breaker limits (Appendix 5, Tables 1–3)', text: 'On DEWA projects, automatic sizing now also meets the DEWA cable selection tables: each size has a largest breaker and load. Table 3 for armoured XLPE cable (for example 25 mm² up to 80 A, 35 mm² up to 100 A), Table 2 for armoured PVC (new cable type PVC/SWA/PVC) and Table 1 for single-core PVC wires in conduit (new cable type PVC 1C; DB load schedule circuits use it unless another type is set, for example a 40 A single-phase circuit needs 10 mm²). 2.5 mm² may carry 16 A. Parallel runs count as runs × the table value. When a table, not the calculation, sets the size, the circuit gets a remark such as "DEWA Table 3: 35 mm² for 100 A (25 mm² max 80 A)"; your own remarks are kept. A feeder to a DB is at least 10 mm² on a 40 A breaker. A size set by hand that breaks a table fails the checks, with fixes offered. The sample project is resized to meet the tables.' }
    ]
  },
  {
    version: '2.094', date: '2026-11-11',
    items: [
      { title: 'Status bar switches as icons, with snap modes and polar angle a click away', text: 'At the bottom of Design CAD, grid, snap, ortho, polar tracking, object snap, object snap tracking, dynamic input and lineweights are now icons in groups, lit when on; the tooltip gives the name and function key. The small ▾ beside object snap lists the running snaps (endpoint, midpoint, centre…) to tick on or off at once, and the ▾ beside polar picks the tracking angle (90°, 45°, 30°…). Right-click still opens each one\'s Drafting settings.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.093', date: '2026-11-11',
    items: [
      { title: 'Model and layout tabs on every drawing, with the drawing\'s own layouts', text: 'Every drawing opened in Design CAD now has the Model tab and a tab for each layout saved in the file itself (Layout1, A1 Lighting…), as in other CAD work, whether or not it is tied to a level. A layout tab shows its paper with the printable area from its page setup, trim marks, what is drawn on the paper (title block, notes) and the model through each viewport at its scale, in black on white; the status bar gives the paper size and viewport scales. The wheel zooms, a drag pans. These layouts are shown as saved; to change them, use the project\'s plan sheets, still in the same tab strip (marked sheet). Saving the drawing keeps its layouts.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.091', date: '2026-11-11',
    items: [
      { title: 'Layout paper shows its printable area and trim marks; command bar above the tabs', text: 'On a layout tab in Design CAD, the paper now shows a dashed line 5 mm in from its edge where a printer can print, and trim marks outside its four corners. Both are on screen only and never plotted. The command bar now sits directly above the Model and layout tabs, with the status bar at the very bottom, as in other CAD work.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.089', date: '2026-11-11',
    items: [
      { title: 'Revision cloud and callout text shows at its true size', text: 'On Electrical, ELV and SLD sheets, the revision letter in a cloud’s triangle and the text of a callout or note now show on screen at their set letter height and markup colour, inside the triangle and the callout box, the same as on the printed sheet. Before, they showed too large and grey, and spilled out of the triangle and box.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.088', date: '2026-11-11',
    items: [
      { title: 'Earthing schematic prints larger, and continues on more sheets when it must', text: 'The printed earthing schematic now also tries narrower substation rows (a wide substation on two rows), which lets more columns fit: a big site prints up to about a third larger. When even that would print labels under 2 mm, the schematic continues over several sheets of whole rows, each its own numbered sheet in the drawing set (E-ERT-001, -002 …) with "continued on" notes; a link to a pit on another sheet names that sheet, and the pit schedule goes on the last sheet. Auto paper goes up to A1 before adding sheets. Add earthing schematic in Drawings adds any missing sheets, and the set checks say when the count changed.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.087', date: '2026-11-10',
    items: [
      { title: 'Earthing schematic fills the sheet', text: 'On the printed earthing schematic (PDF, DXF and Design CAD → Sheets), the substation bands no longer stand in one tall column. Whole bands flow into side-by-side columns, and a long earth pit schedule gets a column of its own, whichever prints largest on a landscape sheet. A site with many substations prints about twice the size. The drawing inside each band is unchanged, and so is the on-screen Earthing view.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.086', date: '2026-11-10',
    items: [
      { title: 'Boards with no outgoing ways drawn as a board symbol', text: 'On the SLD, a board with nothing below it yet now ends its incoming line on a board symbol (busbar and ways inside; one way for a DB, control rows for a package panel), with its name, kind and loading beside it and "NO OUTGOING WAYS" or its load-schedule circuits underneath, inside a dashed panel frame in DEWA style like the other panels. No more line running past the box.' },
      { title: 'Tidier earthing with several transformers', text: 'Each transformer\'s LV earth-pit detail now stands next to its own incomer: the electrode note is on two lines, the test link sits by the incomer, and the MET no longer runs through the "415 V" label. SLDs with many transformers are narrower.' }
    ]
  },
  {
    version: '2.085', date: '2026-11-10',
    items: [
      { title: 'New drawing in Design CAD', text: 'File → New (NEW) opens a blank drawing in millimetres in a tab of its own, Drawing1.dxf, Drawing2.dxf… — also from the page with no drawing open. Save As names it the first time.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Grid on from the start', text: 'Design CAD opens with the grid showing (F7 still steps lines → dots → off).' }
    ]
  },
  {
    version: '2.084', date: '2026-11-10',
    items: [
      { title: 'Approved makes, specification references and preambles in the BOQ', text: 'BOQ → Makes & preambles: up to three approved makes and a specification clause per equipment category (MCCB, cables, tray, luminaires…), and a preamble for the bill and each section. Save it as an office list and load it on other projects; a line can have its own makes in its pencil dialog. The Excel BOQ gains Spec ref. and Approved makes columns after Location, and the PDF prints them under each description.' }
    ]
  },
  {
    version: '2.083', date: '2026-11-10',
    items: [
      { title: 'Block attributes: tags you fill in on insert and edit with a double-click', text: 'ATT (ATTDEF), or Attribute on the Blocks panel, draws an attribute definition: a tag, the prompt and a default, with the text\'s justify, style, height and rotation, and its modes (invisible, constant, verify, preset, lock position, multiple lines). Make a block with it among the objects: inserting the block then asks each prompt on the command line with its default (or in one dialog, when Drafting settings → Dynamic input has Attribute prompts in a dialog ticked), and the values show where the tags sat. A double-click on such a block, ATE / EATTEDIT, or Edit attributes on its right-click menu opens the Edit attributes dialog: the values, the text options and the block\'s layer and colour; OK, Cancel, Apply. The Properties palette lists the values too. ATTEXT, or File → Export → Block attributes, writes every attribute of every block as a table (Excel or CSV): block, tag, value, layer, position, and the feeder a CIRCUIT value names. Attributes save to DXF and DWG as ATTDEF and ATTRIB entities.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.082', date: '2026-11-10',
    items: [
      { title: 'Insert blocks: the Blocks palette (I)', text: 'I (INSERT), or Insert on the Blocks panel, opens the Blocks palette beside the drawing: Current drawing (this drawing\'s blocks, and the architect\'s), Recent (the twelve inserted lately) and Library (Folder… chooses a folder of DWG / DXF files, each one block). Search, pick a block, then click where it goes, or drag it onto the drawing; set its scale and rotation, Repeat placement for several, Explode to place its objects instead. Insert\'s arrow lists the drawing\'s blocks by name; -INSERT takes the name on the command line, with Scale and Rotate. DIVIDE and MEASURE now take Block: a block at each point, aligned with the object or not. INSERT and I no longer add a device: DEV and DEVICE do, as the ribbon\'s device buttons always did.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.081', date: '2026-11-10',
    items: [
      { title: 'Your own blocks in Design CAD (B)', text: 'B (BLOCK), Create on the new Blocks panel, or Make block… on the right-click menu of drawn objects: name the block, pick its base point and its objects, and choose whether the objects stay, become one block (the default) or go. -BLOCK does the same on the command line. A block shows as the objects it was made of; it moves, copies, rotates and scales as one, explodes back into its objects, prints on the plan sheets and saves to DXF and DWG as a block with its inserts. Inserting a block again, with the Blocks palette, comes next.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.080', date: '2026-11-10',
    items: [
      { title: 'Points, Divide and Measure out in Design CAD', text: 'PO (POINT) draws a point at each click until Enter. DIV (DIVIDE) picks a line, polyline, arc, circle or ellipse and the number of parts: a point at each division. ME (MEASURE) picks an object and a length in metres: a point every length from the end nearer the click. Points snap with Node, move and copy like other drawn objects, print on the plan sheets and save to DXF and DWG as POINT entities. PTYPE opens the Point style dialog: twenty shapes (dot, plus, cross, tick, in a circle or square) and a size relative to the screen or in drawing units. All four are under Draw ▾.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.079', date: '2026-11-10',
    items: [
      { title: 'Draw order in Design CAD (DR)', text: 'DR (DRAWORDER), or Draw order under Modify ▾: pick the drawn objects, Enter, then Front, Back, Above or Under (Above and Under then ask for the reference object). The order is the paint order, so a solid hatch sent to the back no longer hides the symbols and texts over it, on the screen, on the plan sheets and in the DXF and DWG saved. TEXTTOFRONT brings the texts, dimensions or leaders over everything else. With drawn objects picked, the right-click menu has Draw order ▸.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.078', date: '2026-11-10',
    items: [
      { title: 'Notes in Design CAD: paragraphs in a box (MT)', text: 'MT (MTEXT), or Notes under the Text arrow: click two corners for the box, then type in it. Enter starts a new line and the lines wrap to the box\'s width. The small bar above the box has B and U for bold and underlined words, the height on paper, the justification (top left … bottom right) and OK; Ctrl/⌘+Enter or OK keeps the note, Esc leaves it as it was. Drag the grip at the box\'s right edge to change its width. A double-click on a note opens it again (ED works too); its right-click menu has Edit text, Width… and Justify. Notes move, copy, rotate, scale and mirror with the other drawn objects, show in the Properties palette (contents, height, width, rotation, justify), explode into one text per line, print on the plan sheets and save to DXF and DWG as a multiline text with its box.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.077', date: '2026-11-10',
    items: [
      { title: 'Double-click a text or dimension to edit it in place', text: 'In Design CAD, a double-click on a drawn text, a leader\'s text or a dimension opens a box over it, at its height and angle, with the text selected: type, then Enter keeps it (one undo step), Esc leaves it as it was, a click outside keeps it. ED (TEXTEDIT, DDEDIT) asks for the object instead, and stays for the next one; Edit text is on the right-click menu of a text or dimension. A dimension\'s typed text is its override: <> in it stands for the measured value ("<> mm" keeps measuring as the points move), and blank gives the measure back. A text on a locked layer is refused.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.076', date: '2026-11-10',
    items: [
      { title: 'Zoom Window, Previous and Scale in Design CAD', text: 'Z (ZOOM) asks Window, Previous, Scale or Extents. Z W: two corners (or drag a box) fill the view. Z P steps back through the last 20 views of the drawing, a wheel zoom or pan counting once it rests. Z S: a factor — 2 or 0.5 of the whole drawing, 2x of the view now. The zoom chip at the bottom right has a ▾ (or a right-click) with the same four, and a right-click on the drawing with nothing picked offers Zoom window, previous and extents.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Quick select and Select similar', text: 'QS (QSELECT, also under Modify ▾) opens a dialog: apply to the whole drawing or the selection, the kind of object, a property (layer, colour, linetype, lineweight, or the geometry and text of that kind), how its value compares (=, ≠, >, <, * wildcards, or all of the kind), include or exclude, and add to the current selection; it says how many it found before OK. SELECTSIMILAR (also on the right-click menu of a selection) picks every drawn object of the same kind and layer as those picked — a tray its width and service, a cable route its feeder; S adds colour or linetype to what must match.' },
      { title: 'Radius, diameter and angular dimensions', text: 'Annotate → Dimension ▾ gains Radius (DRA), Diameter (DDI) and Angular (DAN), in the current dimension style. DRA and DDI: click an arc or circle (drawn, or the architect\'s), then where the text goes: R1.25, Ø2.50 along the radius, the line running out to the text when it lies outside. DAN: two lines (the angle at their crossing, towards the ends clicked), an arc, or Enter for a vertex and two points, then where the arc goes — the side you click sets which angle, 90° or 270°, with the style\'s decimals. They move, turn, mirror and grip like other dimensions, show their measure in Properties, print on the sheets and save to DXF / DWG.' }
    ]
  },
  {
    version: '2.075', date: '2026-11-10',
    items: [
      { title: 'Output tab works in model space', text: 'Design CAD → Output no longer waits for a layout or sheet. With a drawing open in model space, Plot and PDF save the drawing\'s view as a black-and-white PDF, DXF and DWG open Save As, and Publish publishes the drawing\'s layouts. Pen tables opens from anywhere. On a layout tab, Plot opens the Plot dialog with its page setup. Preview still needs a layout or sheet.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.074', date: '2026-11-10',
    items: [
      { title: 'Drafting ribbon: every tool named, more tools on it', text: 'Design CAD → Drafting now uses the whole row: the small tools show their names, and tools you could only type before have buttons: Polygon, Extend, Chamfer, Break, Join, Keynote, Text style and Dim style. Text ▾ has numbered text and the text tools (justify, height, align, case, frame, mask, copy words). Measure and view has Distance, Area, Room area, Inspect, Zoom extents and Drafting settings.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.073', date: '2026-11-10',
    items: [
      { title: 'Luminaires by type in the BOQ', text: 'Lights placed with Light room (LUX) now keep their luminaire. The BOQ lists them in section J by type (L1, L2…), with emergency lights and exit / direction signs as EM1, EX1 and DS1, counted on the plans. The lighting point itself stays a load schedule point.' },
      { title: 'Luminaire schedule in the BOQ workbook', text: 'The BOQ Excel export adds a Luminaire schedule sheet when the plans have typed lights: type, description, manufacturer, watts, lumens, quantity, boards and levels, with total watts.' }
    ]
  },
  {
    version: '2.072', date: '2026-11-10',
    items: [
      { title: 'Solar PV in the BOQ', text: 'Your Solar PV sizing now reaches the BOQ under Power equipment: modules, mounting, string inverters, DC solar cable per string, connectors, DC switch-disconnectors and DC surge protection. An AC isolator is added only when no PV way is drawn on the SLD.' },
      { title: 'EV chargers in the BOQ', text: 'Each new EV charging circuit adds the charger itself (kW, single- or three-phase, Type 2, 6 mA DC fault detection) next to its breaker and cable.' }
    ]
  },
  {
    version: '2.071', date: '2026-11-10',
    items: [
      { title: 'Legend and notes tables placed on a layout', text: 'On a layout tab in Design CAD, LEGEND (LG) or Electrical → Legend places a legend table where you click: its rows are the symbols, trays, routes and references on the sheet, kept in step with the plan, at 2.5 mm in one or two columns, 92 mm wide unless you choose another width; pick its frame to move it or set its width, text height, columns, title, the rows hidden and rows of your own. NOTES places the sheet\'s notes the same way. A sheet with a legend table prints no legend in its column, one with a notes table no notes box; both go to PDF and DWG (lines and text on E-LEGEND / E-NOTES) at their place.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.070', date: '2026-11-10',
    items: [
      { title: 'A logo area in a drawn title block', text: 'A title block imported from CAD or drawn in Design CAD can hold the project\'s logo: tick Logo area in Project → Title block and set the area, or place the {Logo} field from the Properties palette in Design CAD (a dashed rectangle; stretch it to size, TBSAVE keeps it). The logo (Project → Drawing) prints inside it, centred and in proportion; a rectangle on a layer named LOGO in an imported block becomes the area. DWG / DXF carry no image, so the block\'s LOGO attribute shows the company name there for the CAD team to put their logo over.' }
    ]
  },
  {
    version: '2.069', date: '2026-11-10',
    items: [
      { title: 'Your company\'s whole sheet border', text: 'A title block imported from a DWG / DXF (or drawn in Design CAD) that is the size of a paper, A3 to A1, can be that paper\'s whole border: Project → Title block → Whole border, then Use on A3 sheets. Its sheets then print your frame, zone references and title strip in place of the app\'s, with the fields filled as before, and the drawing, legend column and notes inside the border\'s drawing area (found from its lines, shown dashed, movable in the designer or in Design CAD on TB-REF). Revision rows of its own fill from the issues through {Rev1} {RevDate1} {RevText1} {RevBy1} …, newest first; a border without them keeps the app\'s revision table in the column. Papers without a border keep the app\'s frame. DWG / DXF: one block with attributes at the paper\'s origin.' },
      { title: 'Design CAD: the title block drawing\'s tab', text: 'A title block open in Design CAD now says "Title block" in its tab, not "Level?".', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.068', date: '2026-11-10',
    items: [
      { title: 'Copy and paste drawn objects between drawings', text: 'Design CAD: pick drawn objects and press Ctrl+C (COPYCLIP), or Ctrl+Shift+C (COPYBASE) to click a base point first. Ctrl+V (PASTECLIP) brings them in another drawing tab or level, following the cursor to the point you click; PASTEORIG puts them at the same coordinates in another drawing, for a typical floor on the next level. Lengths are converted between mm and m drawings, a layer the drawing lacks is added with its colour, linetype and lineweight, and each paste is one undo step. Right-click → Clipboard ▸ has the same four. Trays and cable routes keep their data only in their own drawing; elsewhere they paste as polylines. Devices are not copied.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.067', date: '2026-11-10',
    items: [
      { title: 'Draw your title block in Design CAD', text: 'Project → Title block → Edit in CAD opens the block as a drawing of its own at 1 : 1 mm, inside an A3 frame for reference: its lines on TB-FRAME and TB-GRID, its texts on TB-TEXT and its fields on TB-FIELD, all the app\'s own objects, so Line, Rectangle, Circle, Text, Move, Trim, Offset and the other tools work on them. The standard block or a grid block opens as a drawn copy. With nothing picked, the Properties palette lists the fields: click one ({SheetNo}, {Rev}, {Project} …), then where it goes. TBSAVE, or Save as template on the palette, turns the drawing back into the template, which then prints on the sheets that use it and goes to DWG as a block with attributes.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.066', date: '2026-11-10',
    items: [
      { title: 'Your company\'s title block from a DWG or DXF', text: 'Project → Title block → Import DWG / DXF… reads a company title block drawn in CAD: the whole drawing, or one of its inserted blocks. Its lines and texts become a template; its attributes and placeholders (DWG_NO, TITLE, REV, DATE, DRN, CHK, APP, SCALE, SHEET …) become fields filled from the project and the sheet, and any text can be mapped to a field in the Texts and fields list. The block prints on every sheet in the PDF as drawn, and goes to DXF and DWG as a block with attributes, so a CAD program keeps its values editable. Grid templates and the standard block are unchanged.' }
    ]
  },
  {
    version: '2.065', date: '2026-11-10',
    items: [
      { title: 'Legend sheet', text: 'Design CAD → Sheets → + New sheet → Legend, abbreviations and notes adds one sheet, numbered before the SLDs (E-SLD-000), with every symbol of the project\'s SLD across the sheet, the abbreviations of the whole SLD and the general notes. The SLD and board sheets then carry no legend or abbreviations of their own: their notes say "LEGEND AND ABBREVIATIONS: SEE E-SLD-000" and the drawing takes the whole width. Riser and earthing sheets keep their own legends.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Board sheet with schedule', text: '+ New sheet → Board sheet with schedule adds, for the picked DB or every DB with circuits, a sheet with the DB\'s circuit diagram and its load distribution schedule under it: Sl., circuit, ELCB group, MCB, wire and ECC sizes, room, points, R / Y / B watts and remarks, with the totals and maximum demand, the incomer, location and watt per unit above. A board sheet\'s settings have a Load schedule under the diagram switch. The schedule prints in the PDF and the DXF / DWG and counts in the sheet\'s fingerprint.' }
    ]
  },
  {
    version: '2.064', date: '2026-11-09',
    items: [
      { title: 'Numbered texts and keynotes in Design CAD', text: 'TCOUNT (TNUM): type a prefix, the start number (01 keeps two digits), the step and a suffix, then click where each numbered text goes (L01, L02 …, centred on the click); U takes the last one back, S renumbers the texts picked in the order picked. KN (KEYNOTE): the number, where it goes and its note; it draws a numbered hexagon and a line in a KEYNOTES legend (the first time it asks where the legend starts; the next lines follow under it).', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Frames and masks round texts', text: 'TFRAME puts a circle, box or hexagon round the texts picked, sized from their height, moving and scaling with them (None takes it off). TMASK fills the box under a text in the paper colour so it reads over hatches, trays and underlays. Both are in the Properties palette too, and save to DXF and DWG (the mask as a solid hatch on LV-MASK).' }
    ]
  },
  {
    version: '2.063', date: '2026-11-09',
    items: [
      { title: 'Sheet furniture: revision rows, legend strip, a block per sheet kind', text: 'Sheet furniture (Design CAD → Sheets → Title block & numbering, and each sheet\'s settings) has more choices: a revision table of 6 or 8 lines, blank ones ruled, beside the title block; the legend in a strip along the foot of the drawing area, or in two columns of the right column (on A2 and A1 when it is long, or always); and, for riser and earthing sheets, the legend and notes in the sheet\'s column instead of inside the drawing, their schedules staying where they are. Title block & numbering can also give the riser and earthing sheets, the plan sheets or the report pages a title block of their own. As before, nothing changes until a value is chosen, and PDF and DXF / DWG agree.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.062', date: '2026-11-09',
    items: [
      { title: 'Sheet furniture', text: 'Design CAD → Sheets → Title block & numbering has a Sheet furniture section for what prints around the drawing on every sheet: zone references in the margin (off, on A2 and A1, or on every paper), centring marks, the legend column\'s text height (2.5 or 3.5 mm), the notes above the title block or in the legend column and the width of the notes box, and the smallest height the drawing\'s text may print at before a sheet counts as crowded (1.8 mm as before, 2.5 or 3.5). Each open sheet has the same choices in its settings, blank meaning as the set. Left alone, the sheets print as before. The PDF and the DXF / DWG files follow the same choices.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.061', date: '2026-11-09',
    items: [
      { title: 'Text tools in Design CAD', text: 'Pick texts, type the command, Enter, then the value. TA (TALIGN) lines them up Left, Right, Centre, Top or Bottom on a text or point you click, or Spacing sets them evenly down the page a gap apart on paper. TC (TCASE): Upper, Lower, Title or Sentence. TPREFIX and TSUFFIX add words before or after each. TOR (TORIENT) turns each about its centre to read from the bottom or the right. TCEN centres one text between two points. TCOPY gives the texts picked the words of another text you click. Each is one undo step.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Tag all rooms', text: 'RTALL (ROOMTAGALL) places a room tag (name and area) in every room of the level that has none yet; A tags them all again.' }
    ]
  },
  {
    version: '2.060', date: '2026-11-09',
    items: [
      { title: 'Justify text and set its height in Design CAD', text: 'Pick texts and type TJ (TJUST): Left, Centre, Right or TL … BR moves each text\'s anchor on its box without moving the text on the plan, and the Properties palette has a Justify row. TH (TXTHEIGHT) sets the height on paper (mm) of the texts and dimensions picked, keeping their anchor, with the ISO series 1.8 · 2.5 · 3.5 · 5 · 7 · 10 offered; with nothing picked it sets the height for new text. Justified texts save with their alignment in DXF and DWG, and texts read from a drawing with another alignment now sit where that drawing put them.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.059', date: '2026-11-09',
    items: [
      { title: 'Legends print at 2.5 mm', text: 'The legend on every drawing sheet (SLD, risers, DB riser) is drawn for its column, so its labels print at 2.5 mm, the ISO minimum, whatever the labels say: a long label takes two lines instead of making the whole legend smaller. The cable schedule, abbreviations, notes, board summary and the revision table print at 2.5 mm too (they were about 2 mm), on the PDF and in the DXF and DWG files. A sheet whose legend column is now too full for its paper says so in Publish; choose a larger paper for it.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.058', date: '2026-11-09',
    items: [
      { title: 'Output tab in Design CAD', text: 'Design CAD has a new Output sub-tab with everything that gets a drawing onto paper or out of the app: Plot, Preview, Page setups, Pen tables and Printers; Publish and Batch plot; and PDF, DXF, DWG and Register. Plot, Publish and export are no longer on Electrical, ELV & sheets.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Plot to a printer', text: 'Output → Plot sends the open layout or sheet to PDF or to a printer installed on this computer, with copies, a named page setup or its own paper, scale and pens. Tick Keep to save the settings as the sheet\'s page setup. Output → Printers chooses where plots go. Printing stays black-and-white.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Named page setups', text: 'Output → Page setups keeps page setups by name (for example "A1 1:100 PDF"): paper, scale for plans, pen table, lineweights, plot stamp and printer. Apply to… gives one to many sheets at once, and editing it later changes every sheet that uses it.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Batch plot', text: 'Output → Batch plot plots many layouts and sheets in one run, in the order you set, each with its own page setup for that run, to one PDF, a PDF each or a printer. Save the list with the project and run it again later.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Register to Excel', text: 'Output → Register saves the sheet register as an Excel workbook.' }
    ]
  },
  {
    version: '2.057', date: '2026-11-08',
    items: [
      { title: 'Properties on the left in Design CAD', text: 'Design CAD shows the Properties palette where the Panels list was (Panels stays on SLD, the load schedule and the other pages), and the column on the right is gone, so the drawing is wider. Pick anything and the palette shows it: a line\'s layer, colour and geometry, a device\'s circuit, room and position, a tray\'s width and route, or the architect\'s object with its layer and size. With nothing picked: the defaults for new objects and the drawing. The tool you are using, the plans and the layers follow below. Drag its edge to widen it, ⇄ docks it on the right, « or Ctrl/Cmd+1 folds it to a strip.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'LVCAD', text: 'Design CAD\'s first sub-tab is now called LVCAD (it was Drafting).' }
    ]
  },
  {
    version: '2.056', date: '2026-11-08',
    items: [
      { title: 'Design CAD File menu', text: 'File has Open, Close, Save, Save As, Export and Publish. Open lists a drawing file, the drawing open last and the plan of each level; Close closes this drawing, all, or all but this one. Save writes again to the copy you saved last (keeping the one before as .bak); the first time it is Save As, where you name the copy, choose DWG or DXF and its version (back to 2000, or DXF R12), and what goes in. The architect\'s drawing is never changed. A drawing changed since it was saved shows ● on its tab, and Close asks first.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Export and Publish from Design CAD', text: 'File → Export: a PDF of the view (black on white) or of the layout, an image, the objects picked as a DXF of their own (WBLOCK), and the device list and cable route lengths of the plan as Excel. File → Publish opens Publish with this drawing\'s layouts ticked.' },
      { title: 'Drafting settings', text: 'Type DS, click ⚙ on the status bar, or right-click a status-bar toggle: snap and grid spacing, polar tracking (F10) and its angles, object snap tracking (F11), the snap modes (now with Nearest and Perpendicular), dynamic input, selection window and grips, crosshair, aperture and marker sizes, lineweights (LWT), and the drawing\'s level and units (moved here from File).' }
    ]
  },
  {
    version: '2.055', date: '2026-11-08',
    items: [
      { title: 'More ways to draw', text: 'Draw has Ellipse (EL): its centre, the end of one axis, then the other axis, or A for the two ends of an axis. Polygon (POL) is under Rectangle\'s arrow: type the number of sides, then the centre and the radius (I: corners on it, C: sides touching it). Circle\'s arrow draws one by its diameter, two points or three points (or type 2P, 3P, or D after the centre); Arc\'s draws one by its start, centre and end.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Revision clouds', text: 'Annotate → Revision cloud (REVCLOUD): two corners round the change, or P and its points. The arcs are 15 mm long on paper at the annotation scale, or type a length first. Clouds and ellipses are saved as such in DXF and DWG, print on the plan sheets, and can be moved, copied, rotated, mirrored and scaled; drag a cloud\'s corner to reshape it.' }
    ]
  },
  {
    version: '2.054', date: '2026-11-08',
    items: [
      { title: 'Design CAD: the Drafting tab', text: 'Design CAD opens on Drafting: Draw, Modify, Annotate, Layers, Properties and Measure in one tab, laid out as drafting programs usually are. The main tools carry their name under the icon; the others are small icons with their name, typed command and what they do on hover. Electrical, ELV & sheets has the rooms, trays and cable routes, devices, wiring, references, the sheet set and layouts, and on the sheets pages every sheet tool. Show labels names every tool; the tools then take four sub-tabs.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Layers from the ribbon', text: 'The current layer is on the ribbon, with a list of the drawn layers to make another current. Pick objects, then Layer off, Freeze, Lock, Unlock or Make current act on their layers (LAYOFF, LAYFRZ, LAYLCK, LAYULK, LAYMCUR); All on and Thaw all act on every layer (LAYON, LAYTHW).' },
      { title: 'Colour, linetype and lineweight of new objects', text: 'The three lists beside Match properties change the drawn objects picked or, with nothing picked, the lines, polylines, rectangles, circles and arcs you draw next. The properties palette shows and sets the same while nothing is picked. The ↘ beside Properties shows the palette.' },
      { title: 'Fit on the status bar, and narrow windows', text: 'Fit is on the status bar under the drawing, beside SNAP, OSNAP, ORTHO, GRID and DYN. When the window is too narrow, the right-most panels fold to one tool each, named for the panel; New layout, viewport Scale and Copy to level work from a folded panel too.' }
    ]
  },
  {
    version: '2.053', date: '2026-11-08',
    items: [
      { title: 'Design CAD: tools grouped by use', text: 'Design CAD\'s sub-tabs follow what you are doing: Draw (the tools that create geometry), Modify (the tools that change it), Annotate, Insert, Layers, View, Page setup, Tools, and Electrical & ELV for rooms, trays, cable routes, devices and wiring. Plan and Sheets are gone: their tools are on these sub-tabs, and the sheet set opens from Page setup → Sheet set. File, left of the sub-tabs, opens, saves and closes drawings and sets the level and units. Design CAD opens on the sub-tab you used last.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Icons only, the name on hover', text: 'Each Design CAD tool shows its icon only, so every tool fits. Rest the cursor on one for its name, typed command and what it does, or tick Show labels (also in Preferences → App) to see the names. Tools that worked only as typed commands are now buttons too: Extend, Chamfer, Text style, Dimension style, Attach and Clip a reference, New layer, Isolate and Unisolate, the properties palette, the command history, and the snap and grid toggles.' }
    ]
  },
  {
    version: '2.052', date: '2026-11-08',
    items: [
      { title: 'Design CAD: layer palette', text: 'The layer manager is now a palette docked beside the drawing (LM or LAYER; LA still shows the Layers list). Each layer has On, Freeze, Lock, Print, colour, linetype and lineweight, with New, Delete and rename (double-click or F2). Double-click the first column, or type CLAYER and a name, to make a layer current; LAYISO keeps only the layers of what you pick and LAYUNISO brings the others back; layer states save and restore a set. A layer of the architect\'s plan turned off now stays off when the drawing opens again; the drawing file is not changed.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: properties palette', text: 'Pick objects and their properties show in a palette beside the drawing (Ctrl+1 or ⌘1 shows or hides it): layer, colour, linetype and lineweight, then the shape: start and end, length and angle, centre and radius, vertices, text, height and rotation, and a dimension\'s text override. With several objects picked it shows the values they share and lets you narrow them to one kind; a value typed changes them all in one undo step.' },
      { title: 'Index colours', text: 'Layers and objects take index colours 1–255 as well as the named colours: pick one from the grid, or type 8 or "colour 8". A true colour can be typed as #rrggbb or r,g,b. Colours show on screen only; sheets still print black and white.' },
      { title: 'Command line', text: 'Up and Down bring back the commands typed before; F2 shows a taller history and F1 the list of commands. Enter, or a tap of Space, ends a step, and with no tool running repeats the last command (holding Space to pan does not). Right-click the drawing for Enter and the options of the step, or, with no tool, Repeat and the recent commands.' },
      { title: 'Lengths and angles at the cursor', text: 'While Line, Polyline, Move, Copy, a tray or cable route and the other point tools run, boxes beside the cursor take the length and angle of the next point: type a number, Tab to the next box, Enter to place the point. ↓ in a box lists the options of the step. F12 turns the boxes off and on.' },
      { title: 'Edit dialogs, text and dimension styles', text: 'Offset, Fillet, Chamfer, Scale, Mirror and Array have a small settings dialog: its values apply as you type, and Esc or Cancel takes back only what you changed in it. Text style (ST) keeps named styles with their height on paper. Dimension style (D) sets the arrows, sizes, unit and decimals of new dimensions, whose text is measured from their lines, so it stays right after you edit or scale them. With the Standard style unchanged, dimensions draw as before.' },
      { title: 'Permanent ids for boards and circuits', text: 'Each board and circuit now keeps a permanent id, so links to it survive a rename or a copy, and renaming a panel keeps its floor plan links (its place and its cable routes). Project files are saved as version 2: an older version of the app opens them read-only.' },
      { title: 'Design data for AI and add-ins', text: 'An AI assistant connected to the app (MCP) or a script can export the electrical design as one JSON file in a published format: boards, circuits with breaker, cable, length and load, ELV devices, and the results of a calculation made then (voltage drop, fault levels, Zs, pass or fail). Each change, proposal and export made this way is recorded with the name of the AI client.' }
    ]
  },
  {
    version: '2.051', date: '2026-11-07',
    items: [
      { title: 'Web version: no false "New version"', text: 'Right after an update, the browser version could show "New version 2.043 — reload" while it was already running the newest version: it took the older copy kept for offline use for a newer one. It now offers Reload only for a later version, and the button goes away once the page is current.' }
    ]
  },
  {
    version: '2.050', date: '2026-11-07',
    items: [
      { title: 'Design CAD: model and layouts', text: 'As in industry CAD, you draw once in Model and each sheet is a layout. Tabs under the drawing: Model, one tab per layout of the level (its sheet number), and + for a new one; right-click a layout for Rename, Copy, Move, Page setup and Delete. A layout is the sheet\'s paper with its title block and viewports onto the model: MV adds a viewport, VPSCALE and VPLOCK set its scale and lock, and a double-click inside works in the model through it (MS; PS or a double-click outside goes back). Your plan sheets are layouts already, nothing to convert.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Viewports print as placed', text: 'Each viewport can show another plan type (a power key plan on a lighting sheet), freeze layers for itself only (Layer manager → This viewport) and hide references; its frame does not print unless you tick Frame prints. Notes, callouts, clouds, lines and boxes go on the paper from the command line (T, LE, CLOUD, L, REC) with the Sheets markup tools. Sheets stay black and white.' }
    ]
  },
  {
    version: '2.049', date: '2026-11-07',
    items: [
      { title: 'Bind keeps texts and hatches', text: 'Save DXF / DWG with Bind now copies a reference\'s texts and hatches into the saved copy too, not only its lines: grid labels, column marks and filled walls, on NAME$0$LAYER layers. Pattern hatches keep their pattern, scaled and turned with the reference. With a clip, a text is kept when it starts inside, a hatch when it is all inside.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.048', date: '2026-11-07',
    items: [
      { title: 'Plan sheets read their references', text: 'In the desktop app, a plan sheet now reads the references (Xref) it prints from where they were found on this computer, so you no longer need to open the plan in Design CAD first. A reference that cannot be read is still named in the sheet\'s notes as not printed.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.047', date: '2026-11-07',
    items: [
      { title: 'Design CAD: references (Xref)', text: 'Show another drawing under a level\'s plan without copying it in: the structure, other services or a site plan. File → References (XR) attaches one (XA) at the same origin or a picked point, with its scale worked out from the units, a rotation and a fade. The manager shows each one as Loaded, Changed — reload, Unloaded or Not found, with Reload, Unload, Detach, Repath, Clip and Bind. References found inside the architect\'s DWG are listed so a missing one can be found. You can snap to a reference but not edit it, and the file is never changed.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'References on the plan sheets', text: 'A reference prints grey with the new References pen (Plot → Pens); structure drawings print by default, other services do not. Each reference and each of its layers (NAME|LAYER) has its own Print tick. Bind saves a copy of the plan with the references\' lines on NAME$0$LAYER layers.' },
      { title: 'Design CAD finds the references inside a plan', text: 'When you open an architect\'s DWG or DXF that names other drawings (external references), the desktop app now looks for each one: at the path saved in the drawing, from the plan\'s folder, beside the plan, and in a folder next to it named like the saved one (for example Xref). Those found are shown under the plan where the drawing places them, and ⌘Z undoes it. Those not found are named in the command line; References → Repath… finds them. One you detach is not looked for again on this computer.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.046', date: '2026-11-07',
    items: [
      { title: 'SLD: earth pits clear of the incomer', text: 'A main board with no outgoing panels (as in a new project) draws its LV earth pits, test link, notes and MET in their own band left of the incoming line. They no longer run into the incomer breaker, its label or the board\'s voltage and loading figures.' }
    ]
  },
  {
    version: '2.045', date: '2026-11-07',
    items: [
      { title: 'Plan sheets print what you draw', text: 'Lines, arcs, circles, hatches, text, dimensions, leaders and room tags drawn in Design CAD now print on the level\'s plan sheets, black and white, with their linetypes and lineweights. Hatches print with the new Hatch pen (Solid in light grey); lines without a lineweight use the new "Your drawn lines" pen (Plot → Pens).', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'Choose what prints', text: 'Layer manager has a Print column: untick it to keep a layer on screen but off the sheets. Page setup has "Print drawn work" per sheet, and warns when the sheet\'s scale is not the scale the text was drawn for.' }
    ]
  },
  {
    version: '2.044', date: '2026-11-07',
    items: [
      { title: 'Design CAD: the Draw ribbon fits the screen', text: 'The Draw sub-tab is laid out in the panels CAD users know: File, Draw, Modify, Annotation, Layers and Properties. Modify is a 3 × 4 grid of small buttons: Move Rotate Trim Erase / Copy Mirror Fillet Explode / Stretch Scale Array Offset. Extend is under Trim\'s arrow, Chamfer under Fillet\'s, and Break and Join under Modify ▾. On a narrow window the File panel (then Layers) folds into one button instead of the ribbon scrolling sideways.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.043', date: '2026-11-07',
    items: [
      { title: 'Design CAD: Hatch', text: 'Draw → Hatch (H): choose Solid, ANSI31, ANSI37, Net or Dots with its spacing (paper mm) and angle, then click inside a closed drawn object or a room. Use it for plant rooms, riser shafts and no-go zones.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: leader, room tag, north arrow and text height', text: 'Annotate has Leader (LE: an arrowed line and its text), Room tag (RT: the room\'s name and area) and North arrow. Text height is set in paper mm at the plan scale (2.5 mm at 1:100), for Text, Dimension and these tools.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.042', date: '2026-11-07',
    items: [
      { title: 'Design CAD: layer manager', text: 'View → Layer manager (LM) lists the layers drawn in the app, each with on, lock, colour, linetype and lineweight, and the architect\'s layers with on and a colour of their own on screen. Objects on a locked layer can be seen and snapped to, but not picked or edited.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: object properties and Match properties', text: 'Pick drawn objects to set their layer, colour, linetype (dashed, hidden, center, dot…) and lineweight in the side panel; blank is ByLayer. Match properties (MP) copies them from one object to others; trays and cable routes keep their own layers.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.041', date: '2026-11-07',
    items: [
      { title: 'Sheets: page setup and pen tables', text: 'Design CAD → Sheets → Plot has Page setup and Pens. Page setup sets each sheet\'s paper, scale (plan sheets), pen table, lineweights and an optional plot stamp, or saves them as the set\'s default. A pen table gives each kind of line its width and black or grey ink: frame, title block, architect\'s plan, devices, trays, cable routes, SLD lines and busbars. The default prints exactly as before.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'Import a CTB plot style table', text: 'Pens → Import CTB… reads a .ctb from your CAD program\'s plot styles folder. Each kind of line takes the width and screening of the colour its DXF layer uses: frame, title and cables 7, devices and trays 3, busbars 1, the architect\'s plan 8.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'Publish chosen sheets', text: 'Publish now prints this sheet, the ones you tick (shown by kind), or all of them. The output is one PDF, one PDF per sheet, or DXF or DWG per sheet, each with its own page setup.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.040', date: '2026-11-06',
    items: [
      { title: 'Design CAD: Trim, Extend, Offset, Fillet', text: 'Draw → Edit has Trim (TRIM) and Extend (EX). Click the part to cut away or the end to lengthen: it stops at the nearest line, drawn or the architect\'s, and the architect\'s drawing is never changed. Offset (O) copies a line, tray or circle at a distance. A tray stays a tray of the same width and route. Fillet (F) and Chamfer (CHA) join two lines at their corner; two trays meet in a bend.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Break, Join, Explode, Mirror, Scale, Stretch, Array', text: 'Break (BR) splits a line or takes a part out. Join (J) makes lines that meet end to end one polyline. Explode (X) splits a polyline into lines. Mirror (MI), Scale (SC) and Stretch (S) are in Modify; Stretch makes a tray run longer while its far end stays. Array (AR) copies in rows and columns or round a centre.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: grips and a toolbar for drawn objects', text: 'Click a drawn line, tray or route: square grips show at its ends and middles. Drag one to change it. A toolbar beside it has the edits that suit it, and right-click gives the same as a menu. A window or Shift-click picks several drawn objects and devices together.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.039', date: '2026-11-06',
    items: [
      { title: 'Design CAD: edit several devices at once', text: 'Click a device, Shift-click to add or remove one, or drag a window round devices (Plan → Edit devices → Select). Left to right picks what is inside; right to left also picks what it crosses. A toolbar opens beside them with what suits them: Align row or column, Space equally, Replace, Circuit, Match, Move, Copy and Delete. The circuit list shows each circuit\'s points after the change and warns above the Rules limit. Right-click a device for the same as a menu.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Design CAD: Array on line and Match', text: 'Array on line (ARL) places devices evenly along a line you click, by number or spacing, half a spacing from each end or on the ends. Match (MA) gives each device you click the circuit of the first one, and its type if ticked.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.038', date: '2026-11-03',
    items: [
      { title: 'Busbar rating on board sheets', text: 'A board\'s busbar now reads like "200 A, 3φ 4W, 50 Hz CU BUSBAR". Enter the busbar Icw (kA for 1 s, from the panel builder) in the board\'s properties and it is printed too, with "Isc ≤ Icw" beside the fault level and a BUSBAR Icw line in the panel summary. When the Icw is below the fault level at the board, it goes on the to-do list. Nothing is assumed when it is left blank.' },
      { title: 'Panel sections', text: 'In a board\'s properties, under On the SLD, tick Fire alarm interface, Control section, BMS section or Metering section. Each is drawn as a labelled strip at the end of the busbar on the board sheet (PDF and DXF) and listed in the panel summary.' },
      { title: 'Busway tap-off supply', text: 'A board on a busway riser now shows "FROM <riser> (TAP-OFF)" on its board sheet, with the riser\'s source board below it, instead of only the board above.' }
    ]
  },
  {
    version: '2.037', date: '2026-11-03',
    items: [
      { title: 'Design CAD: Emergency lighting', text: 'Plan → Devices → Emergency (EM), after BS 5266-1 and EN 1838. Draw each escape route from the far end to the exit (Enter to finish), click rooms for open-area lighting, and mark points of emphasis such as call points, extinguishers, exit doors and stairs. Fittings go at the ends, at each change of direction and at each point of emphasis, with the gaps split to the fitting\'s spacing. Exit and direction signs are added, and the panel warns when a sign is too far to be seen. Place puts the fittings and signs on an unswitched lighting circuit.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Emergency lights on the Lighting layout', text: 'Emergency lights, exit signs and direction signs have their own symbols (E, EX, DS) on the plan and on the Lighting layout sheet, each with its own line and count in the legend. On the load schedule they count as lighting points on their circuit.' }
    ]
  },
  {
    version: '2.036', date: '2026-11-03',
    items: [
      { title: 'Design CAD: Light room', text: 'Plan → Devices → Light room (LUX): point at a room to see its lights, worked out by the lumen method for the room\'s own outline (L-shaped and angled rooms too). Click to keep them. Then set the target lux, ceiling, luminaire, maintenance factor and circuit, and Place puts them on the circuit. Warnings show when the room is below target, the spacing is too wide for the luminaire, or the W/m² is over the room type\'s limit. This is the average lux only; use DIALux or Relux for uniformity.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Luminaires in the database', text: 'A new Luminaires sheet in the database (Luminaires.xlsx) lists the luminaires Light room offers: name, lumens, watts, the largest spacing-to-height ratio and the manufacturer. It starts with three typical LED fittings; replace them with your suppliers\' data, in Excel or on the Database page.' }
    ]
  },
  {
    version: '2.035', date: '2026-11-03',
    items: [
      { title: 'Edit circuit in tabs', text: 'Double-clicking a load schedule circuit opens its edit window in three tabs: Loads, Protection & wiring and General. It opens on the tab of the cell you double-clicked. A line at the top shows the circuit\'s load, MCB, wire size and PASS / FAIL, and updates as you type, before you save.' },
      { title: 'Calculated results while you edit', text: 'Protection & wiring now shows the design current, cable rating, Ib ≤ In ≤ Iz, voltage drop, earth-fault disconnection and the circuit\'s ELCB, for the circuit as it will be after Save.' },
      { title: 'Less typing on circuits', text: 'Only the point columns that fit the circuit are shown (lighting or power); More columns… shows the rest. A room name offers its usual points in one click (Bedroom, Kitchen, Bathroom…, or the same room on another DB). These are starting values, so check them. Same as… copies the points of another circuit on the DB. A circuit wired in Design CAD takes its length from the plan.' }
    ]
  },
  {
    version: '2.034', date: '2026-11-03',
    items: [
      { title: 'A test link for each earth pit', text: 'On the DEWA-style SLD, a main board\'s LV earth pits now each have their own conductor and test link (TL1, TL2 …), so one pit can be tested while the others keep the board earthed. The MET is a short vertical bar inside the panel under the name box, the conductors leave the panel evenly spaced along it, and the pits stand side by side outside the panel with the minimum spacing drawn between them. On screen and in PDF, DXF and DWG.' }
    ]
  },
  {
    version: '2.033', date: '2026-11-02',
    items: [
      { title: 'Earth pits no longer overlap the transformer', text: 'On the standard-style SLD, a main board with its own transformer drew the LV earth-pit detail across the transformer symbol: the pits sat on the body-earth boundary, the spacing arrow crossed the cable note, the electrode note ran through the voltage tag, and MET collided with the result rows. The supply head is now taller and the detail has its own band below the transformer, with the earth conductor dropping clear of every label. The DEWA style is unchanged. On screen and in PDF, DXF and DWG.' }
    ]
  },
  {
    version: '2.032', date: '2026-11-02',
    items: [
      { title: 'Two new colour themes', text: 'The app now has two palettes, each in dark and light: Graphite, neutral charcoal and warm drafting paper with the amber accent, and Blueprint, deep ink blue and blueprint paper with a blue accent. Graphite dark is the new default and replaces the navy look. Pick the palette and mode under Preferences → Appearance & saving. Drawings, PDF and DXF exports are unchanged: always black on white.' }
    ]
  },
  {
    version: '2.031', date: '2026-11-02',
    items: [
      { title: 'SLD labels stay inside their panel', text: 'On the SLD in the DEWA style, the breaker and cable text of a panel\'s last way ran across the dashed frame into the panel beside it. Each frame is now as wide as its labels, and the next panel moves along to keep a gap between them. On screen, on sheets, in PDF and in DWG. The standard style is unchanged.' },
      { title: 'A clearer DOL starter', text: 'The DOL and star-delta starter box is wider, so its letters no longer touch the box, and it now sits below the breaker, joined to the cable under it instead of across the breaker.' },
      { title: 'Title block lines that meet', text: 'On drawing sheets the revision table and the title block now share one band: each line of one runs on into the other, the legend column\'s edge comes down onto the band, and the bottom and right edges are one frame line instead of a thin line beside a thick one. The same in PDF, DXF and DWG.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.030', date: '2026-11-02',
    items: [
      { title: 'Quicker load schedule on large projects', text: 'Adding, deleting and typing in the load schedule are quicker on large projects: with 200 panels, a typed number or a new circuit shows in about a quarter of the time it took before. Small projects were already quick. Editing the schedule does not recalculate the SLD; the studies wait for Run (F5) unless Auto-run is on. Results do not change. One small difference: after you undo back to what was saved, the ● unsaved mark clears a moment later.' }
    ]
  },
  {
    version: '2.029', date: '2026-11-02',
    items: [
      { title: 'A message instead of a dead window', text: 'An error while drawing a screen used to blank the whole window, and nothing could be clicked. Now only that page shows a message with Try again, and the rest of the app keeps working, so you can go to another page and save.' },
      { title: 'Unsaved work kept when the whole app has to stop', text: 'If the whole app does have to stop, it first keeps your unsaved project as a recovery copy and tells you so. Press Reload, then Restore it in the bar at the top. What you drew in Design CAD is part of the project, so it is kept too; open the drawings again afterwards.' },
      { title: 'Desktop app: a window that stops or hangs', text: 'If the window itself stops or stops responding, the app now asks what to do, Reload or Keep waiting, instead of leaving it frozen. After a reload, any recovery copy is offered as usual.' },
      { title: 'An error log, on this computer only', text: 'Errors are now recorded so that a problem can be traced afterwards. When there are any, Help shows how many, with Copy error log to pass them on. Nothing is sent anywhere.' }
    ]
  },
  {
    version: '2.028', date: '2026-11-01',
    items: [
      { title: 'Web version: a new version no longer stops the app', text: 'If a new version went live while the web version was open, opening a page not yet loaded could blank the whole app, and nothing could be clicked. The open copy now keeps working until you press New version — reload. If a page cannot be loaded at all, that page says so with a Reload button, and the rest of the app keeps working. The desktop app was not affected.' }
    ]
  },
  {
    version: '2.027', date: '2026-11-01',
    items: [
      { title: 'A tidier ribbon', text: 'Project now comes first, then Load schedule, SLD and Design CAD, then one Stages tab, then Documents and BOM / Cost, with Standards at the far end. The row now fits a 1,280 px screen. Before, the last tabs went out of sight until you scrolled the row sideways.' },
      { title: 'The Stages tab', text: 'Concept, Schematic, Detailed design and Tender and IFC are now sub-tabs of Stages, the way Plan, Draw and Sheets are of Design CAD. Stages opens on the stage the project is at, marked Now, and a project still opens on its stage.' },
      { title: 'Detailed design shows its own tools', text: 'Detailed design now has Run, Selection, Voltage drop, Earthing, Protection and Issue detailed. The SLD tools it repeated are on the SLD tab, and so is More (Load flow, Quick calcs and the rest). No tool has been removed from the app.' }
    ]
  },
  {
    version: '2.026', date: '2026-11-01',
    items: [
      { title: 'Containment layout sheets', text: 'Design CAD → Sheets → + New sheet → Containment layouts: a sheet for every level with cable trays or cable routes drawn, numbered E-CNT-. Each tray is a single line labelled like "CT 300 POWER", each cable route is dashed and tagged with its cable and size, and the legend lists the tray lengths and fittings on the sheet.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'Plan sheets show when the design changes', text: 'A lighting, power, ELV or containment sheet issued from now on is flagged as changed when what it draws changes, such as a moved light or tray. Before, plan sheets were never flagged. Sheets already issued need one more issue.' },
      { title: 'North arrow back on plan sheet PDFs', text: 'On the PDF of a plan sheet the notes box covered the north arrow. The arrow now sits beside the scale bar, clear of the notes.' }
    ]
  },
  {
    version: '2.025', date: '2026-11-01',
    items: [
      { title: 'File tabs in Design CAD', text: 'Each drawing you open now has its own tab above the plan, with its level and file name. Click a tab to switch: the file is not read again, and the drawing keeps its zoom and layers. + opens another.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Close a drawing', text: 'Use × on the tab, Close in the File group, or the CLOSE and CLOSEALL commands. Right-click a tab for Close, Close others and Close all. Closing never asks to save: what you drew, rooms and devices stay in the project and come back when the file opens again.' },
      { title: 'Another project closes the last one\'s drawings', text: 'Opening another project now closes the drawings of the last one. Before, the old drawing stayed on screen in Design CAD, and rooms or devices added on it went into the new project.' }
    ]
  },
  {
    version: '2.024', date: '2026-11-01',
    items: [
      { title: 'Licence notices in the Mac app', text: "The Mac app now carries Electron's and Chromium's licence texts, as the Windows and Linux versions already do. The app grows by about 2 MB. Nothing else changes." }
    ]
  },
  {
    version: '2.023', date: '2026-11-01',
    items: [
      { title: 'Screens follow the same number formats', text: 'Pages now write values the way the reports do, so the page and the printout match: 20,558.80 kW, 13,073.2 A, 10.70 kA and 55.6 %. The cost table writes 12,345.00. Times use the 24-hour clock and dates read 1 Nov 2026 on every computer. Large headline figures stay whole so they fit, and the boxes you type in do not change. The calculated results are unchanged.' }
    ]
  },
  {
    version: '2.022', date: '2026-11-01',
    items: [
      { title: 'Drawings follow the same number formats', text: 'SLDs, board sheets and risers now write large values with a comma, such as TCL : 1,800.00 kW, 2,504 A and 2,064% loaded, and keep their short decimals so the labels still fit. A DEWA board label now reads TCL 1,518.80 · MDL 1,215.04 kW, to match the circuit labels. Title blocks write dates as 15 Oct 2026. DXF and DWG geometry does not move, and the calculated results are unchanged.' }
    ]
  },
  {
    version: '2.021', date: '2026-11-01',
    items: [
      { title: 'Schedules and forms follow the same number formats', text: 'Cable, equipment and tray schedules, DEWA load forms, DB load schedules, DM-D-013 and the building summary now write numbers the same way as the reports, such as 13,073.2 A and 16,447.04 kW. Registers and the BOQ write dates as 1 Nov 2026. In Excel, loads on the forms are now real numbers and register dates are real dates, so columns add up and sort. The calculated results are unchanged.' }
    ]
  },
  {
    version: '2.020', date: '2026-11-01',
    items: [
      { title: 'Reports write every number the same way', text: 'Calculation, study, voltage drop, power factor, UPS, solar and concept reports now use one format for each kind of value, such as 20,558.80 kW, 13,073.2 A and 15 Oct 2026, so the same load reads the same in every report. Ratings stay as 1600 A and 1000 kVA, Excel cells stay real numbers, and the calculated results are unchanged. A report changes only when you print or issue it again. Schedules, drawings and screens follow in later updates.' }
    ]
  },
  {
    version: '2.019', date: '2026-11-01',
    items: [
      { title: 'Large drawings open without freezing the app', text: 'Design CAD now reads DWG and DXF files in the background, so the app stays usable while a large drawing opens. When you open another drawing, the memory the last one used is given back at once, without restarting the app.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.018', date: '2026-11-01',
    items: [
      { title: 'Quicker edits with many revisions', text: 'On a large project with many issued revisions, each edit no longer re-reads every revision copy to check for unsaved changes. Nothing else changes.' }
    ]
  },
  {
    version: '2.017', date: '2026-11-01',
    items: [
      { title: 'Smoother zoom on large SLDs', text: 'On a large project, zooming and panning the SLD with much of the drawing in view no longer rebuilds the whole drawing at every step. Zooming in gains the most. The drawing itself has not changed.' }
    ]
  },
  {
    version: '2.016', date: '2026-11-01',
    items: [
      { title: 'SLD export holds the whole drawing', text: 'Export… on the SLD page could leave out boards and circuits if you were zoomed in, with no warning. The PDF, DXF, DWG and SVG now always hold the whole drawing. Please check any SLD you issued from this button since 3 October, and reissue it if parts are missing. Sheets from Design CAD → Sheets were not affected.' }
    ]
  },
  {
    version: '2.015', date: '2026-11-01',
    items: [
      { title: 'Much faster on large projects', text: 'The cable schedule and calculation report now take about a second or less, even on a 500-board tower, where they could take minutes. Typing stays quick as the project grows, and SLD sheets with cable reference labels draw faster. The calculated results are the same as before.' }
    ]
  },
  {
    version: '2.014', date: '2026-10-31',
    items: [
      { title: 'Standard paper for sheets', text: 'Auto paper now keeps every sheet on A3 landscape, or A3 portrait for a tall drawing, and goes to A2 or A1 only when A3 would be unreadable. A small drawing no longer drops to A4; you can still choose A4 on the sheet. A3 portrait is a new paper choice.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'DB riser for tall buildings', text: 'From G+2 up, a new Boards by level riser shows the DB references on each level, a tap-off box for each tap-off on a busbar riser, generator and transformer feeds with their changeover, and bus couplers. Identical floors share one row, and a board summary sits above the title block. On the SLD Riser tab, Add to sheet puts it in Design CAD → Sheets with its title block, drawing number and legend.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'Risers that continue over sheets', text: 'A tall riser continues on the next sheet at a match line, with lettered flags and the sheet numbers. Several busbar risers and cable outgoings keep their own columns on every sheet. You can choose where a new sheet starts in the sheet\'s Building section.' }
    ]
  },
  {
    version: '2.013', date: '2026-10-30',
    items: [
      { title: 'Reload for a new version (browser)', text: 'The browser version notices when a newer version is out, also in an installed app left open, and shows New version — reload in the top strip. The browser asks first if a project has unsaved changes.' }
    ]
  },
  {
    version: '2.012', date: '2026-10-30',
    items: [
      { title: 'Cloud the changes', text: 'An SLD sheet now remembers each panel and circuit when it is issued. Afterwards, Revision clouds → Cloud the changes lists what changed since that issue (for example "Cable (mm²) 35 → 50"); untick any you don\'t want, and each ticked panel or circuit gets a cloud with the next revision.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'Clouds round one circuit', text: 'A revision cloud can go round a single circuit\'s breaker and cable instead of the whole panel. It prints on the PDF and DXF like panel clouds.' },
      { title: 'Sheets issued before this version', text: 'Issue them once more: from then on their changes can be clouded.' }
    ]
  },
  {
    version: '2.011', date: '2026-10-30',
    items: [
      { title: 'Three-digit version numbers', text: 'The version now shows three digits after the dot: this is 2.011, then 2.012, 2.013 and on. Reports, issue stamps and backups show it the same way.' }
    ]
  },
  {
    version: '2.10', date: '2026-10-30',
    items: [
      { title: 'Plan sheets', text: 'Design CAD → Sheets → + New sheet: Lighting, Power or ELV layouts for all levels, at 1:100 on the smallest paper that holds the level. The architect\'s plan prints grey and the design black: devices, DBs, wiring, home runs and circuit tags, with a legend of the symbols used, scale bar and north arrow. Numbered E-LTG-, E-PWR- and E-ELV-, grouped under Plans.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'Large levels over several sheets', text: 'A level too big for A1 at 1:100 is split into parts, each sheet with a key plan of the level (its part shaded) and match lines naming the next sheet.' },
      { title: 'Plans in PDF, DXF and DWG', text: 'Plan sheets print and export with the rest of the set, at their scale. Set 1:50 or 1:200 in the sheet\'s scale to change it.' }
    ]
  },
  {
    version: '2.9', date: '2026-10-30',
    items: [
      { title: 'Title block at its standard size', text: 'Sheets keep the title block 180 mm wide with 2.5 mm text on A3, A2 and A1, instead of growing with the paper and the drawing (it reached almost half the width of an A1 sheet). A4 shrinks it only as far as it must. The revision table, notes and cable schedule follow, so more fits on each sheet.', action: 'sheets', actionLabel: 'Open Sheets' }
    ]
  },
  {
    version: '2.8', date: '2026-10-30',
    items: [
      { title: 'Cable trays as a single line', text: 'Design CAD → Plan: a cable tray run is now one line with its label in the line, like "CT 300 POWER" (and its route once assigned), the way design-stage layouts show it. DXF and DWG are written the same way.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'What a tray carries', text: 'Each tray run has Carries beside its width: Power, Lighting, ELV, Data or Fire alarm. New runs start as Power.' }
    ]
  },
  {
    version: '2.7', date: '2026-10-30',
    items: [
      { title: 'Circuit wiring on the plan', text: 'Design CAD → Plan → Wiring: Wire circuits joins every circuit\'s devices on the level with wiring arcs and a home run to its DB, tagged like "DB-GF1/L3 · 2C × 1.5 mm² · 23 m". Wire one does a single circuit (click it again to take it off), and Tags shows or hides the tags.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Wiring lengths in the cable schedule', text: 'Update schedules gives each wired circuit its length: along the arcs and home run, plus 1.5 m drop per device and 10 % allowance, rounded up. A cable route drawn for the circuit still comes first.' },
      { title: 'Wiring in DXF and DWG', text: 'Save DXF / Save DWG write the wiring on E-LV-WIRING and the tags on E-LV-TAGS.' }
    ]
  },
  {
    version: '2.6', date: '2026-10-29',
    items: [
      { title: 'The same view controls everywhere', text: 'The SLD, Design CAD and Sheets zoom, pan and fit the same way: the wheel or a pinch zooms at the cursor, two fingers on a trackpad pan, press the wheel (or hold Space) and drag to pan, double-click the wheel or press F to fit, + and − zoom, arrow keys pan.' },
      { title: 'Zoom in the corner', text: 'Every drawing shows its zoom in the bottom-right corner (100 % = all in view); click it to fit.' },
      { title: 'Grid dots in Design CAD', text: 'GRID (F7) steps lines → dots → off, as G does on the SLD.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.5', date: '2026-10-29',
    items: [
      { title: 'Sheet tools on the ribbon', text: 'With a sheet open in Design CAD → Sheets, the ribbon has its tools: Markup (Select, Cloud, Note, Callout, Arrow, Box, Line), On panels, Style (colour, text height, Delete), View (Fit, zoom, Legend, Side by side) and Issue and export. The sheet gets the whole page; the keys are the same.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'Black markups', text: 'New clouds, notes and callouts are black, like the printed sheets; red and blue are still in Style → Colour.' },
      { title: 'One sheet as DWG', text: 'Issue and export → DWG (or right-click a sheet) saves that sheet as a 2018-format DWG.' }
    ]
  },
  {
    version: '2.4', date: '2026-10-29',
    items: [
      { title: 'Sheets in Design CAD', text: 'Every submission sheet is in Design CAD → Sheets: SLDs, risers, the earthing schematic, earth riser and floor earthing, with the register (layout, title block and numbering, issues, export). The SLD and earthing screens keep the design; their Sheets button opens the sheet.', action: 'sheets', actionLabel: 'Open Sheets' },
      { title: 'Clouds and notes on earthing sheets', text: 'The earthing schematic, earth riser and floor earthing sheets get the Markup tools too: revision clouds, notes, callouts, arrows, boxes and lines, printed on the PDF and DXF.' },
      { title: 'New sheet from any panel', text: 'Panel and its branch asks which panel when none is picked; Side by side shows the design with each sheet\'s panels outlined, to move a panel to another sheet.' }
    ]
  },
  {
    version: '2.3', date: '2026-10-29',
    items: [
      { title: 'One drawing background', text: 'Design CAD now draws on the same background and grid as the SLD, riser, earthing and lux plans, in the dark and light themes. Switching theme redraws the CAD plan straight away.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'DWG colours you can read', text: 'Layer colours too faint on the background are shown lighter or darker with the same hue: yellow shows as gold on the light theme, blue lighter on the dark one. Saved DWG, DXF and PDF keep the original colours.' },
      { title: 'Black revision clouds on the PDF', text: 'Revision clouds and cable reference circles print black, like the rest of the drawing; riser busbar trunking prints black and shows in the busbar colour on screen.' },
      { title: 'SLD as DWG', text: 'Export SLD drawing → DWG saves the SLD sheets as a 2018-format DWG, with the same layers and title block as the DXF; continuation sheets come in a ZIP. Made by the Design CAD engine.' }
    ]
  },
  {
    version: '2.2', date: '2026-10-29',
    items: [
      { title: 'Design CAD: Save DWG', text: 'File → Save DWG (SAVEDWG) saves the plan as a DWG — in the version it came in, else the 2018 format — with what you drew, the trays and routes, and the devices placed, as a new file. The architect\'s drawing is not changed. Open it once in your CAD program to check before you send it.', action: 'cad', actionLabel: 'Open Design CAD' }
    ]
  },
  {
    version: '2.1', date: '2026-10-29',
    items: [
      { title: 'Design CAD: linetypes', text: 'Dashed, centre, hidden and other linetypes are drawn as in the drawing (with its LTSCALE and each object\'s scale); too fine to see at the zoom, they show continuous, as in CAD.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Hatches', text: 'Solid hatches and 2D solids are filled; pattern hatches (ANSI31, brick…) show their pattern lines inside the boundary, or a light fill when zoomed out.' },
      { title: 'Faster on big drawings', text: 'The drawing is kept in tiles and only what is on screen is drawn while you pan and zoom.' }
    ]
  },
  {
    version: '2.0', date: '2026-10-29',
    items: [
      { title: 'Loads from CAD reads Design CAD', text: 'Loads from CAD floor plan now counts the fixture blocks (with their CCT circuit) on the drawing open in Design CAD — no other CAD program needed.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'External CAD program link removed', text: 'Everything it did is built in: open, measure, rooms, devices, trays, routes and lengths in Design CAD. The SLD still exports as DXF for any CAD program.' }
    ]
  },
  {
    version: '1.99', date: '2026-10-29',
    items: [
      { title: 'One place for plans: Design CAD', text: 'Floor plan and CAD are now one page, Design CAD. Its ribbon has two sub-tabs over the same drawing: Plan (File, Rooms, Cables and boards, Devices, Measure) and Draw (Draw, Modify, Annotate). The Floor plan tab is gone; everything it did is in Design CAD.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Open with LV Design Studio', text: 'A DWG / DXF opened from Finder or Explorer now opens in Design CAD.' },
      { title: 'Turn cameras and speakers', text: 'Rotate (RO) on a camera or speaker: click where it faces, or type the angle; its coverage turns with it.' }
    ]
  },
  {
    version: '1.98', date: '2026-10-29',
    items: [
      { title: 'Design CAD: Fill room', text: 'Devices → Fill room (FILL): choose an ELV device (detector, speaker, data outlet…), point at a room to see them at their coverage spacing, click to place them all.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Coverage', text: 'Devices → Coverage (COV): what the chosen device\'s system covers, cut at each room, and the squares not covered; the panel says how many rooms are not fully covered.' },
      { title: 'Copy to level', text: 'Devices → Copy to level: this level\'s devices of that system to another level, at the same positions.' }
    ]
  },
  {
    version: '1.97', date: '2026-10-29',
    items: [
      { title: 'Design CAD: cable routes', text: 'Cables and boards → Cable route (CR): choose the cable, click its route. Or Link route (LR): click a line already on the drawing (a cable layer). Routes are dashed, with the cable\'s name along them.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Update schedules', text: 'One click (SCHED) takes every level\'s plan into the schedules: each tray route\'s length and fittings (bends, tees, reducers) for the tray schedule and BOQ, each cable\'s length (route + vertical + terminations + waste), and the tray routes it runs along. One undo step.' },
      { title: 'Place board', text: 'Place board is now in Cables and boards too: its room, level and position on the plan.' }
    ]
  },
  {
    version: '1.96', date: '2026-10-29',
    items: [
      { title: 'Design CAD: draw cable trays', text: 'Cables → Cable tray (CT): click the run\'s points, Enter to finish. It is drawn at its width (50–900 mm) with both edges and a "CT 300" label. The tray route is optional: leave it Not assigned and choose it later from the tray\'s panel.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Tray runs like any drawn object', text: 'Click a run to see its length; change its width or route; Move, Copy, Rotate and Erase it. Save DXF writes it on E-TRAY.' },
      { title: 'Tray fittings found as you draw', text: 'Bends where a run turns, a tee where a run ends on another tray (300 × 150 for a narrower branch), a cross where four meet, a reducer where widths change in line. Shown on the plan, counted in the tray panel, written into the DXF.' }
    ]
  },
  {
    version: '1.95', date: '2026-10-29',
    items: [
      { title: 'Design CAD: rooms', text: 'A new Rooms group. Add found (ROOMS) adds every room the plan outlines, named by the text inside, to Building information on the plan\'s level; adding again updates them. Click inside (RA) and Trace (TR) open the room form straight away, and the room keeps its outline.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Pick name', text: 'Pick name (PN): click the room name on the drawing. It names the room you just found, or renames the room the text is in.' },
      { title: 'Layer roles guess room outlines', text: 'Layers holding closed outlines or hatches with ROOM / AREA / SPACE in the name are now guessed as Room outline.' }
    ]
  },
  {
    version: '1.94', date: '2026-10-29',
    items: [
      { title: 'Design CAD', text: 'The CAD tab is now Design CAD, right after Project.', action: 'cad', actionLabel: 'Open Design CAD' },
      { title: 'Plans of each level', text: 'File → Plans: the drawing of each level of the project. Open one, open a drawing for a level without one, or replace a level\'s plan with the next revision — what you drew moves to it, devices stay.' },
      { title: 'Level, units and layer roles', text: 'File → Level says which level the drawing is (rooms and devices go to it); Units sets mm / m when the drawing does not say; Layer roles marks walls, room outlines and names, trays — Room area uses the walls.' }
    ]
  },
  {
    version: '1.93', date: '2026-10-28',
    items: [
      { title: 'CAD: draw', text: 'Line (L), Polyline (PL), Rectangle (REC), Circle (C), Arc (A) — with snaps, ORTHO, and typed input: a length, x,y, @dx,dy or @length<angle.', action: 'cad', actionLabel: 'Open CAD' },
      { title: 'CAD: modify', text: 'Move (M), Copy (CO), Rotate (RO) and Erase (E) for what you drew and the devices you placed; a copied light or socket counts on its circuit. The architect\'s drawing stays as received.' },
      { title: 'CAD: annotate', text: 'Text (T) and Dimension (DIM, in metres); all saved into the DXF on LV-SKETCH / LV-ANNO.' },
      { title: 'CAD: grid as lines', text: 'GRID (F7) now draws lines, with a stronger line every fifth.' }
    ]
  },
  {
    version: '1.92', date: '2026-10-28',
    items: [
      { title: 'CAD: add devices on the plan', text: 'Add device (DEV): lights, sockets, fans, A/C, water heaters on a circuit — counted on that circuit — a DB at its place, or ELV devices (detectors, cameras, data, speakers). Click a device to see it; Move (M) and Delete (E) as in CAD.', action: 'cad', actionLabel: 'Open CAD' },
      { title: 'CAD: save DXF with your devices', text: 'Save DXF writes the architect\'s drawing with the devices you placed on their own layers (E-LV-POINTS, E-ELV-DEVICES, E-BOARDS).' }
    ]
  },
  {
    version: '1.91', date: '2026-10-28',
    items: [
      { title: 'CAD: measure distances', text: 'Distance (DI): click two snapped points for the length, ΔX, ΔY and angle; ORTHO keeps it straight.', action: 'cad', actionLabel: 'Open CAD' },
      { title: 'CAD: areas and room areas', text: 'Area by corners or a closed object (AREA, O), or Room area: click inside a room, its outline comes from the walls. Add as room… puts it in Building information.', action: 'cad', actionLabel: 'Show me' },
      { title: 'CAD: click an object to see what it is', text: 'Its type, layer, handle, block name and attributes, length or area — shown in the Result panel and highlighted on the drawing.' }
    ]
  },
  {
    version: '1.90', date: '2026-10-28',
    items: [
      { title: 'CAD view: open drawings natively', text: 'A new CAD tab opens DWG / DXF the way a CAD program does: model space, crosshair, snaps (endpoint, midpoint, centre, intersection), layers on / off, blocks drawn as drawn, a command line and SNAP · OSNAP · ORTHO · GRID. Measuring and devices come next.', action: 'cad', actionLabel: 'Open CAD' }
    ]
  },
  {
    version: '1.89', date: '2026-10-28',
    items: [
      { title: 'Floor plan in the web version', text: 'The web version opens DWG / DXF plans too: the same reader runs in the browser, plans are chosen with the file picker and never leave your computer. The sample villa is there as well.', action: 'floor-plan', actionLabel: 'Open Floor plan' }
    ]
  },
  {
    version: '1.88', date: '2026-10-28',
    items: [
      { title: 'Sample G+1 villa plan for testing', text: 'The Floor plan page shows a sample villa (ground and first floor) while no plan is open: rooms with and without outlines, doors, boards, lights, cable routes and trays. Open plan replaces it with yours.', action: 'floor-plan', actionLabel: 'Open Floor plan' }
    ]
  },
  {
    version: '1.87', date: '2026-10-28',
    items: [
      { title: 'ELV schedules', text: 'The ELV page lists devices per room and floor, fire alarm loops and zones, switch ports, door controllers and PA zones, and an ELV BOQ. Type remarks on any row; export to Excel or a black-and-white PDF.' },
      { title: 'ELV plan sheets and DXF', text: 'One A3 sheet per level with all ELV systems in your title block; a typical level names its floors (L05–L09). DXF for CAD puts the devices on the architect plan in its own units.' },
      { title: 'ELV in the project BOQ, when you choose', text: 'Add to project BOQ… adds the ELV systems you tick to section P. Nothing is added by default, and the page tells you when the BOQ copy is out of date.' },
      { title: 'Choose the units of a floor plan', text: 'The Floor plan page shows the units the drawing is in and lets you change them; areas, positions and lengths follow. A drawing that does not say asks you first.', action: 'floor-plan', actionLabel: 'Open Floor plan' },
      { title: 'Opens faster', text: 'Pages and dialogs load when you first open them, and the app starts without loading spreadsheet code it does not need yet.' }
    ]
  },
  {
    version: '1.86', date: '2026-10-28',
    items: [
      { title: 'Design ELV on the floor plan', text: 'New ELV group on the Floor plan tab: pick fire alarm, CCTV, access control, data or PA, then place devices with a click or fill a room on a grid. Move, turn and delete them with Select.', action: 'floor-plan', actionLabel: 'Open Floor plan' },
      { title: 'Coverage, loops and quantities as you place', text: 'Detector, Wi-Fi and speaker coverage is checked over each room, with what is not covered shaded. The ELV tab shows devices per room, loops and zones, switch ports and PA amplifiers.', action: 'floor-plan', actionLabel: 'Show me' },
      { title: 'ELV fire alarm loops with 20 % spare', text: 'The ELV estimate now fills each loop to 80 % of 125 devices and checks its current in alarm, so some projects show more loops. Every limit is a project rule.' },
      { title: 'Rooms from the plan keep their shape', text: 'Rooms taken from a floor plan now remember their outline, ready for placing ELV devices on the plan.', action: 'floor-plan', actionLabel: 'Open Floor plan' },
      { title: 'Command line: ELV devices and schedules', text: 'elv-place-devices puts ELV devices on a level; elv-schedules gives the detection zones, loops with addresses, switch ports, door controllers and PA zones.' }
    ]
  },
  {
    version: '1.85', date: '2026-10-28',
    items: [
      { title: 'Floor plan is now a page beside the SLD', text: 'No pop-up window: the plan opens in the page canvas, and every tool is on the new Floor plan ribbon tab.', action: 'floor-plan', actionLabel: 'Open Floor plan' },
      { title: 'Picks go straight into the model', text: 'Click inside a room, trace it or pick its name, link a route or a tray run, place a board — each is added at once (⌘Z undoes it). The panel shows what is in the model.', action: 'floor-plan', actionLabel: 'Show me' },
      { title: 'The plan stays open', text: 'Move between pages and come back; next time the project offers to reopen the same plan.' }
    ]
  },
  {
    version: '1.84', date: '2026-10-28',
    items: [
      { title: 'Floor plan: open DWG / DXF in the app', text: 'No CAD program needed. Floor plan button on the Home and 1 Concept tabs; or in Finder right-click a drawing → Open with → LV Design Studio.', action: 'floor-plan', actionLabel: 'Open Floor plan' },
      { title: 'Rooms and areas from the plan', text: 'Found automatically, or click inside a room and click its name. They go to Building information, and the Load assessment follows.', action: 'floor-plan', actionLabel: 'Show me' },
      { title: 'Cable lengths from the plan', text: 'Routes on the cable route layers link themselves; choose a feeder and click its lines for the rest. Review and apply.', action: 'floor-plan-lengths', actionLabel: 'Show me' },
      { title: 'Tray routes and board locations', text: 'Name tray runs and place boards by clicking them on the plan; trays per feeder, tray lengths and board rooms are reviewed and applied.', action: 'floor-plan-trays', actionLabel: 'Show me' },
      { title: 'Command line: cad-plan and rooms-from-cad', text: 'Read a floor plan and take its rooms into a project without opening the app.' }
    ]
  }
];

/** "1.84" < "1.9"? Compared part by part as numbers. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** The releases to show on this computer: those after the version last seen, up to the running one. When none was seen
 * yet, the running version's own items for an app used before (an update), and nothing for a new install. */
export function unseenReleases(lastSeen: string | undefined, current: string, usedBefore: boolean, releases: Release[] = RELEASES): Release[] {
  const upTo = releases.filter((r) => compareVersions(r.version, current) <= 0);
  if (!lastSeen) return usedBefore ? upTo.filter((r) => r.version === current) : [];
  return upTo.filter((r) => compareVersions(r.version, lastSeen) > 0);
}


/** The releases this computer has not seen yet (localStorage; an app with other saved settings was used before). */
export function pendingReleases(current: string): Release[] {
  try {
    const seen = localStorage.getItem(SEEN_KEY) ?? undefined;
    const usedBefore = Object.keys(localStorage).some((k) => k.startsWith('lvds.') && k !== SEEN_KEY);
    const out = unseenReleases(seen, current, usedBefore);
    if (!seen && !out.length) localStorage.setItem(SEEN_KEY, current); // a new install starts as seen
    return out;
  } catch {
    return [];
  }
}

