# M02 - Single Line Diagram (SLD)

<a id="SLD-010"></a>
## Purpose and data flow

Use the SLD workspace to build and review the electrical supply network from the
source through main boards, sub-main boards, DBs, and major equipment.

The SLD is not a separate drawing database. It displays the same boards, feeders,
loads, breakers, cables, and calculations used by schedules, studies, reports,
and the BOQ.

<a id="SLD-020"></a>
## Before starting

Confirm:

1. The project voltage, frequency, ambient conditions, and calculation limits.
2. The transformer or supply arrangement.
3. Required panel IDs, types, ratings, levels, and locations.
4. Available cable lengths or preliminary estimates.
5. The normal and standby supply concept.
6. Title-block and project information needed for drawing issue.

<a id="SLD-030"></a>
## Interface overview

Select the **SLD** tab, the third tab in the ribbon. **Stages > 2 Schematic > SLD** opens the same canvas. The SLD work area contains:

1. The panel tree on the left.
2. System, board, earthing, and riser view tabs, and the **Sheets** menu after them.
3. The interactive drawing canvas.
4. Drawing and zoom controls.
5. Board properties or circuit results on the right.
6. System, bus, and feeder results below the SLD.

The drawing sheets are in **Design CAD > Sheets**. The **Sheets** button on the
ribbon opens them. The **Sheets** menu after the view tabs (**Ctrl/Command+5**)
lists the sheets of the view on screen, then **All sheets**, **Sheet setup**,
**Title block and numbering**, and **Issues and transmittals**. Each item opens
that sheet or tab in **Design CAD > Sheets**. On the board view, **Make a sheet of
… on its own** adds the board's circuit-diagram sheet and opens it.

<a id="SLD-040"></a>
## Navigate the drawing

- Press **V** for the Select tool.
- Press **H** for the Pan tool.
- Scroll the mouse wheel, or pinch on a trackpad, to zoom at the pointer; two fingers on a trackpad pan.
- Press the wheel and drag, or hold **Space** and drag, to pan with any tool.
- Press **+** or **-** to zoom.
- Press **F** or **0** (or double-click the wheel) to fit the whole system diagram.
- Press **G** to change the grid: lines, dots, or none.
- Use the arrow keys to pan after focusing the drawing.
- The zoom is shown in the bottom-right corner; select it to fit. Design CAD and
  its Sheets use the same controls (in Design CAD, F7 changes the grid and FIT or
  ZE fits, because letters go to the command line).
- Use **Text: Auto** for zoom-dependent detail or **Text: All** for all labels.
- Use the full-screen control when reviewing a large network.

Click a board or feeder to select it. Double-click it, or press **F2** when
focused, to edit it.

Right-click a board, a load, a transformer, a bus coupler or the empty drawing
for its menu, or press **Shift+F10** (or the menu key) for the selection. The
menu lists what can be done there: edit, load schedule, add, copy, paste,
duplicate, order on the busbar, change a load's switching device, earth leakage,
kWh meter, phase or cable type, rename a board, delete, show on plan, zoom to
and properties. On the empty drawing it holds undo, add, fit, grid, text, values,
colour by, scenario and export. Keys on the drawing: **Z** zooms to the selection,
**Alt+Left** and **Alt+Right** move it along its busbar, **Ctrl+D** duplicates it.
**Move** (**M**) moves a board or a load: click the busbar to put it on, or a load to
place it before that one; Esc or a right-click cancels. **Supply from…** and
**Move to board…** pick the board from a list instead. A board moved to another source
gets **len?** under its values until its incomer length is checked.
On a first board (one with no board above it, no transformer and not a meter cabinet), **Add upstream board…** makes the board that feeds it (a DB gets an SMDB, an SMDB an MDB, an MDB a transformer): the incoming cable you typed becomes the way to it and the values given from upstream move to the new board. **Connect to…** joins it to a board already in the project instead; both are one undo step.
**Show this branch only** (on a board) dims everything not fed from it, on screen only;
**Esc**, or **Show everything** on the empty drawing, ends it. The Board tab has the same
right-click menus for its ways and sub-boards, without the tools that need the whole
drawing (Move, Supply from…, Zoom to, Select similar); the view stays on that board.

To work on several at once, **Shift+click** loads and boards, or **Shift+drag** a window on
the empty drawing (a plain drag still pans); **Esc** clears. A right-click on any picked
item opens one menu for all of them. **Edit together…** sets one field on every picked
load, with a before and after list and a warning for anything that would start failing,
as one undo step. **Select similar**, **Select everything below** and **Select** on the
empty drawing pick by load type, branch, failing circuits or board kind.

<a id="SLD-050"></a>
## Build the panel hierarchy

1. Select the board that will supply the new board.
2. Select **Boards**.
3. Enter the new board ID, name, type, and rating.
4. Confirm the supplying board.
5. Enter the incomer circuit ID, cable length, cores, size, breaker rating, and Icu.
6. Select **Add board**.

The app creates the downstream board and its incomer feeder together. Use
**Build hierarchy** to create several panels and connections in a batch.

To change an existing board's source, drag it onto the new parent in the panel
tree. Confirm the move, then check the incomer cable length.

<a id="SLD-060"></a>
## Add feeders and equipment

1. Select the supplying board.
2. Select **Add load** or choose a motor, solar PV, EV charger, or feeder cable
   from its menu.
3. Complete **General & load** with the circuit ID, name, type, connected load,
   demand factor, and power factor.
4. Identify essential, existing, standby, or generation equipment when applicable.
5. Complete **Cable** with length, cores, size, runs, installation method, type,
   and protective conductor.
6. Use **Suggest cable size** when automatic guidance is required.
7. Complete **Protection** and **Metering** as applicable.
8. Save the feeder.

The feeder summary shows design current, cable, protection, and total voltage
drop while editing.

<a id="SLD-070"></a>
## Edit and reconnect items

- Drag equipment from the equipment strip at the edge of the drawing onto a valid busbar or feeder target, or click it and then click the target. A category symbol opens its list; the pin keeps the list open.
- On the **Board** tab the same strip places items on that board: on its busbar for a new way, or on one of its ways. Its lists show only what the board can take.
- Or choose it on the ribbon: **Supply** (transformer, meter cabinet, generator, bus
  coupler) and **Devices** (protection, metering, capacitor bank) pick the same
  library items. Then click the target on the drawing.
- Any board type can be dropped on the empty canvas as a first board. Main boards (MDB, LV-MDB, LV-ACB) and meter cabinets are made as before; any other board starts as a first board fed from a board outside the project. Set its supply on the **Supply** tab. The busbar rules do not change.
- Drag an existing board, load, or incomer to another valid target to reconnect it.
- Use **Edit** or **F2** to change the selected item.
- Use **Delete** to remove the selected item after reviewing the confirmation.
- Use **Show on plan** (beside **Delete**) to see the selected board or circuit on its floor
  plan: Design CAD opens that level's drawing, zooms to it and picks the board's symbol,
  the circuit's devices or its drawn cable route. If it is not on a plan, the status line
  says what is missing.
- Use **Ctrl/Command+C** and **Ctrl/Command+V** to copy a board with everything
  below it and paste the branch under another board. **Copy** and **Paste** on the
  ribbon do the same.

Deleting a board also removes its downstream network.

<a id="SLD-080"></a>
## Board properties

Use the right-side tabs to review:

- **General**: identity, type, rating, busbar, and SLD display options.
- **Supply**: for a first board, what feeds it (a transformer, an LV source, a board outside the project, or not set) with the values that choice needs (a source's kind and name, the rating of a generator, solar PV, wind or battery source (kVA, with X″d for a generator and the fault current multiple for an inverter) which gives a calculated fault level when none is typed, the given fault level, drop already used, upstream device and incoming cable); for other boards, the upstream chain, incomer, fault level, and voltage drop.
- A new project asks where the SLD starts (step 2, **SLD start**): a final DB, a sub-main board, a main board on an LV source, a transformer and main board (the default), an RMU with one or two transformers, or an 11 kV ring with two substations. The two 11 kV starts open the MV supply and RMUs card after the project is made. Quick create keeps the transformer start, and the choice can be changed later on the board's **Supply** tab.
- On the 11 kV side, an RMU that feeds no transformer yet is drawn with its tee-offs marked **SPARE**. Right-click the RMU, or a spare tee-off, and choose **Add transformer and main board**: a new main board with a 1000 kVA transformer is put on the RMU, in its substation (set the kVA and impedance on its Supply tab). When the RMU is full the app asks first and offers to change RRT to RRTT, or RRTT to RRTTT. **Add ▸ RMU** on the empty drawing (whole network or MV overview) adds an RMU that feeds nothing yet, and **Remove RMU-x** on the menu of such an RMU takes it away.
- Each MV loop has a type (MV side → Grid & generators, **TYPE**). **Open ring**, the default, has one normally open point. A **Radial** feeder has none: nothing can back-feed it, and an open switch that cuts off RMUs is reported as an error. A **Closed ring** has every switch closed, and it needs a circuit breaker at every ring switch with directional or differential relays, designed separately. An RT unit part way along a feeder or ring is not checked.
- **Primary selective** (two MV feeders, each RMU using one at a time): make two loops of **TYPE** Radial, put each RMU on its normal feeder, then choose its **ALTERNATE FEEDER** on the RMUs tab. Set **ORDER** to **Reverse order** on a feeder whose cable arrives from the far end. The N/O column then reads the alternate feeder's switch. Both cables of a feeder land on one switch terminal, and the two switches are interlocked; check this with the RMU maker.
- **Mesh** (RMUs joined by several cables, one or more intakes): on the RMUs tab give each RMU a **CONFIG** with **V** breaker ways (VVT, VVVT, VVVVT). On Grid & generators choose **MV link** in the ribbon's **Add source** menu, or press **+ Add link** under **MV LINKS**, and pick **FROM** and **TO** (an intake or an RMU on no loop), type **LENGTH m** and **RATED A**, pick **CABLE** and **ENDS**; **STATE** sets a link normally open. Tick **Intakes may run in parallel** only when the network operator has confirmed it; until then results say "parallel running not confirmed". The same grid gives the current in each link, normal and with one link or intake out; the RMUs tab lists **MESH RMUs** with voltage and fault level. Protection is not checked: line differential covers the cable only.
  - **CURRENT A** is normal running. **WORST A** (and **ONE LEG OUT**) is the worst of one other feeder out, or one other supply out (a bus section is a supply while the coupler is open); **STATUS** names the case.
  - **kA AT RMU** reads normal / alternate feeder. The RMU rating is checked against the stronger supply. On LV boards the maximum fault level comes from the supply that gives the higher current (PV and batteries included) and the minimum (and motor starting) from the weaker; transformers joined by closed couplers are tried on their supplies together. An RMU that its normal feeder cannot supply (open switch before it, or supply off with no generator to hold it) is counted on the alternate all the time: the RMU's STATUS says so and the alternate feeder's row names it. A supply that is off but held by its own generators is still live: both supplies are used for fault levels, and both feeders count the RMU's load. The generator N−1 capacity check does not include load that changes over: check that yourself.
  - On the diagram the two feeders run across the top, the first solid and the others dashed; a small arc (jumper) is a line passing over another without joining it. A feeder behind an MV switchboard with MV sources is drawn on its own, as before.
  - An alternate is not counted while either feeder is not Radial, the two are at different kV, or the alternate supply is off with no generator to hold it; the RMU's STATUS says which.
  - With more than 256 ways to share the changeover transformers joined by closed couplers (for example nine of eight different types), the fault levels of the boards are a bound on the safe side (the maximum too high, the minimum too low). A short circuit study that needs its network solver searches the arrangements instead and says "Too many supply arrangements: maximum may be low" under the fault table and in the report.
- **RING SECTIONS** (FEEDER SECTIONS for a radial feeder), under the loop table, shows the cable between each pair of neighbouring points of the loop picked above (the first loop to begin with). Type **LENGTH m** where it is known: a blank section takes an equal share of what is left of the loop's LENGTH m. **CABLE** and **RATED A** default to the loop's own (the cable only when its text names one size and one metal, such as `3C × 240 mm² Cu`); a section with another cable needs its own rating. **R** and **X** come from the size and metal and may be typed over; X is a typical value for three-core 11 kV XLPE, so check it with the manufacturer. A length belongs to its two ends: when RMUs are moved, added or removed, a new pair starts blank.
- **CURRENT A** is normal running (a closed ring splits by the cable impedances, an open ring at its normally open point); **WORST A** is the highest current with any one other section out; **% OF RATED** above 80 is "near rating" and above 100 "over rating". These ratings are checked even when the cable or a length is missing, since the worst current needs neither. The loop's own overload check is left out only when every section was compared with a rating; until then, once something is typed on the sections, it compares the loop's RATED A with the most that the sections not yet compared carry. A closed ring's BOTH LEGS shows its two end currents.
- Changing a section's cable clears the **RATED A**, **R** and **X** typed on it. Changing the loop's **CABLE** clears them on the sections that use the loop cable.
- **kA AT RMU** on the RMUs tab is the maximum fault level at the RMU through the loop's cables, in normal running, from the grid supply only: MV sources, generators and motors are not included. **FAULT kA** and the RMU rating check are unchanged and use the level at the supply busbar. With an end section out the level at the far RMU drops a lot, which matters for relay settings. **kA AT RMU** shows "—" when:
  - the RMU is on no named loop, or its loop has no voltage;
  - the loop is fed from a transformer or an MV source, not from the grid;
  - the grid source is switched off, or has no fault level;
  - a section has no clear cable size and metal;
  - a section length is missing and the loop has no **LENGTH m**, or nothing of it is left for the blank sections;
  - a closed ring has a normally open point set, or all its sections have zero length;
  - an open ring does not have exactly one normally open point;
  - the RMU on a radial feeder is beyond an open switch.
- Not covered: LV fault levels and fault points placed on an RMU leave out the MV cables; relay settings and direction; cable charging current, losses, MV voltage drop and cable heating; more than one section out at a time; minimum and earth faults on the MV cables.
- **Electrical**: voltage, fault level, power factor, and source.
- **Protection**: incomer device and protection checks.
- **Location**: building level, room, manufacturer, and installation information.

The loading section shows connected load, demand load, demand current, and the
percentage of the board rating in use.

<a id="SLD-090"></a>
## Run and review calculations

After changing electrical data, select **Run** or press **F5**.

Review:

- design current against breaker and cable capacity;
- total voltage drop;
- breaker Icu against calculated fault level;
- earth-fault performance and disconnection time;
- board and phase loading; and
- warnings or failed circuits in the results drawer.

Use **System summary**, **Bus voltages & loading**, and **Feeders on _panel_** to
review results. Correct the source data, then run calculations again.

<a id="SLD-100"></a>
## Operating and display controls

The diagram uses IEC symbols with a frame and a summary box for each panel. It can
show cable reference numbers, result layers, and different text detail levels.

Choose what the system diagram shows in the ribbon's **Results** group: **Values**
(current, bus voltage, voltage drop, fault current, power factor, loading),
**Colour by**, and **Scenario** (normal supply, on generator, or one transformer
out). The setting in use shows beside each name. **Check**, beside **Run**, counts
the circuits that fail or need checking and goes to the next one. On a narrow
window the ribbon groups that do not fit are under **More**.

Tick **Level and room** in **Values** to print the level and room under each DB and under
each board drawn as a symbol, and in the standard style under the name box of a panel.
DEWA-style panels already show them in their LOC row. A board with neither shows "Not on
a plan" on the screen; a drawing sheet prints the line only when its own **Level and room**
tick is on.

Display choices help prepare and review drawings but do not replace electrical
validation. If the diagram shows calculated labels, run calculations before export.

<a id="SLD-110"></a>
## Create drawing sheets

The SLD is the full editable network. The controlled drawing sheets are in
**Design CAD > Sheets**: SLDs, risers, and the earthing schematic, earth riser, and
floor earthing sheets.

1. Select **Sheets** on the ribbon, the **Sheets** menu after the view tabs, or
   **Design CAD > Sheets**.
2. Select **+ New sheet** above the sheet list.
3. Choose **Panel and its branch** (pick the panel), **Empty sheet**, a riser or
   earthing option, or **Split all panels into sheets**.
4. Check the sheet title, number, paper size, panel allocation, cable labels,
   printed result layers, status, and revision.
5. Use **Side by side** to see the design with each sheet's panels outlined. Drag
   a panel onto another outline to move it to that sheet.

Right-click a sheet in the list to rename, renumber, duplicate, move, revise,
export, or delete it. Add clouds, notes, and callouts with the **Markup** tools on
the ribbon; new markups are black. Publish and export the open sheet from the
ribbon's **Issue and export** group.

<a id="SLD-120"></a>
## Export drawings

For a quick export of the complete system diagram, select **Export** on the ribbon,
complete the title-block details, and export SVG, DXF, or PDF.

For a controlled drawing set, open **Documents > Drawings**. Preview the sheets and
export a combined PDF, PDF per sheet, DXF per sheet, a ZIP package, or the drawing
register.

<a id="SLD-130"></a>
## Validation and review

Before issuing drawings, confirm:

- every panel has the correct upstream source;
- panel and circuit IDs are unique and meaningful;
- incomer and feeder lengths are credible;
- load schedules and MD forms are complete;
- calculations are current;
- failed and warning checks have been resolved or documented;
- panels are allocated to the correct sheets;
- drawing numbers, titles, revisions, statuses, and title blocks are complete; and
- the exported files have been previewed.

<a id="SLD-140"></a>
## Troubleshooting

### Results are marked out of date

Press **F5** after the latest design change.

### A board is supplied from the wrong panel

Drag it to the correct parent in the panel tree, then review its incomer length.

### Detail disappears when zoomed out

Zoom in or switch from **Text: Auto** to **Text: All**.

### A drawing sheet is empty

Edit the sheet's panel selection or recreate it from **Panel and its branch** in **Design CAD > Sheets**.

### A DB's final circuits are not drawn individually

Open its load schedule. The system SLD represents DB final circuits with a summary;
use a DB circuit diagram sheet when individual circuits must be shown.

<a id="SLD-150"></a>
## Completion checklist

- [ ] Supply hierarchy complete
- [ ] Board properties complete
- [ ] Feeders and major equipment complete
- [ ] Cable and protection information reviewed
- [ ] Load schedules complete
- [ ] Calculations run and reviewed
- [ ] Drawing sheets allocated and previewed
- [ ] Drawing metadata complete
- [ ] Project saved
- [ ] Required drawing outputs generated

