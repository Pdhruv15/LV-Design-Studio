import { loadTypeOf } from '../calc/summary';
import { mvPlan } from '../diagram/mvArrangement';
import { lvSupplied, type Project } from '../types';
import { specFields, type SpecClause, type SpecDoc, type SpecKind } from './specDoc';
import { transformersOf } from './specEquipment';

/** The starter wording of the specification: a section for each kind of equipment, in the parts General, Products and
 * Execution. Plain wording for the engineer to edit into the office's own, written for this app: not text of any
 * standard, and without test values, load steps or utility rules, which the engineer enters. */

/** The kinds of equipment a project may or may not have; a section on one is ticked when the project has it. */
export type SpecScopeKey = 'mv' | 'transformers' | 'generators' | 'ups' | 'pv' | 'pfc' | 'mcc' | 'busbar';

/** Which of these the project has. */
export function equipmentIn(p: Project): Record<SpecScopeKey, boolean> {
  return {
    mv: mvPlan(p).rings.some((r) => r.items.some((it) => it.kind === 'rmu')) || (p.gridSources ?? []).some((g) => g.mvSwbKa) || (p.mvSources ?? []).length > 0,
    transformers: transformersOf(p).length > 0,
    generators: p.boards.some((b) => b.standby || (!b.upstreamId && lvSupplied(b) && b.supply?.kind === 'generator')) || (p.mvSources ?? []).some((s) => s.kind === 'generator'),
    ups: p.boards.some((b) => b.kind === 'UPS' || b.upsKva) || (p.upsSystems ?? []).length > 0,
    pv: !!p.pv || p.feeders.some((f) => loadTypeOf(f) === 'pv') || p.boards.some((b) => b.supply?.kind === 'pv') || (p.mvSources ?? []).some((s) => s.kind === 'pv'),
    pfc: p.feeders.some((f) => f.loadType === 'capacitor'),
    mcc: p.boards.some((b) => b.kind === 'MCC' || b.kind === 'EMCC'),
    busbar: p.feeders.some((f) => f.busduct) || (p.busRisers ?? []).length > 0
  };
}

/** A line, and the field it is for: with a project that has no value for that field, the line is left out (an ATS
 * where the changeover is by breakers). A line without one stays, and shows DATA REQUIRED for a value not set. */
type Line = [kind: SpecKind, text: string, only?: string];
/** `on`: ticked always, never, or when the project has that equipment. */
interface Starter { title: string; on: boolean | SpecScopeKey; lines: Line[] }
const h = (text: string, only?: string): Line => ['heading', text, only];
const c = (text: string, only?: string): Line => ['clause', text, only];

const STARTER: Starter[] = [
  { title: 'General requirements', on: true, lines: [
    h('Scope'),
    c('This specification covers the electrical installation for {{project.name}}. It is to be read with the drawings, the schedules and the other sections of the contract documents.'),
    c('The installation shall be complete and working. Anything needed for that, whether or not it is named here, shall be included.'),
    c('Where the documents disagree, the contractor shall ask for a decision before ordering or starting the work.'),
    h('System'),
    c('The supply is {{project.voltage}}, three phase and neutral, {{project.frequency}}.'),
    c('Equipment shall be suitable for continuous use at an ambient temperature of {{project.ambient}}.', 'project.ambient'),
    c('The project standards are: {{project.standards}}.', 'project.standards'),
    h('Submissions'),
    c('Before ordering, the contractor shall submit for review the technical data, shop drawings and calculations for each item in this specification.'),
    c('Work shall not start on an item until its submission has been reviewed and returned.'),
    h('Materials and workmanship'),
    c('Equipment and materials shall be new, of a current design, and suitable for the conditions on site.'),
    c('Items of the same kind shall be of the same make throughout, so that parts can be exchanged.'),
    c('Equipment shall be delivered, stored and protected as its manufacturer instructs. Damaged items shall be replaced.')
  ] },
  { title: 'MV switchgear and RMUs', on: 'mv', lines: [
    h('General'),
    c('This section covers the design, manufacture, testing, delivery and installation of the MV switchgear for {{project.name}}.'),
    c('Number of ring main units: {{rmu.count}}.', 'rmu.count'),
    c('Before ordering, the contractor shall submit technical data, outline drawings, single line diagrams and protection settings for review.'),
    h('Products'),
    c('The MV system voltage is {{mv.voltage}}.'),
    c('The MV switchboard shall withstand a short-time current of {{mv.withstand}}.', 'mv.withstand'),
    c('Ring main units: arrangement {{rmu.type}}, rated {{rmu.rating}}, short-time withstand {{rmu.withstand}}.', 'rmu.count'),
    c('Each transformer tee-off shall be protected by: {{rmu.teeOff}}.', 'rmu.teeOff'),
    c('Switches and earthing switches shall be interlocked so that an earthing switch cannot be closed on to a live circuit by normal operation.'),
    c('Each unit shall have voltage indication on every cable way and provision for a padlock on every operating position.'),
    h('Execution'),
    c('The switchgear shall be set level on its base, fixed, and connected to the substation earth.'),
    c('Site tests shall be completed and recorded, and the protection set as the reviewed settings, before the switchgear is energised.')
  ] },
  { title: 'Distribution transformers', on: 'transformers', lines: [
    h('General'),
    c('This section covers the design, manufacture, testing, delivery and installation of the distribution transformers for {{project.name}}. Number of transformers: {{tx.count}}.'),
    c('Before ordering, the contractor shall submit technical data, outline drawings and routine test forms for review.'),
    h('Products'),
    c('Rating: {{tx.ratings}}. Ratio: {{tx.ratio}}. Vector group: {{tx.vector}}. Impedance: {{tx.impedance}}.'),
    c('Each transformer shall carry its rated load continuously at an ambient temperature of {{project.ambient}}.'),
    c('Each transformer shall have a rating plate, earthing terminals, lifting points and a means of adjusting the ratio.'),
    h('Execution'),
    c('Each transformer shall be set level, fixed, earthed and left with clear access for inspection.'),
    c('The star point shall be connected to earth with this conductor: {{earthing.txPe}}.', 'earthing.txPe'),
    c('Site tests shall be completed and recorded before a transformer is energised.')
  ] },
  { title: 'Standby generators and changeover', on: 'generators', lines: [
    h('General'),
    c('This section covers the design, manufacture, testing, delivery and installation of the generating sets for {{project.name}}, with their controls, fuel system, exhaust and changeover equipment.'),
    c('Before ordering, the contractor shall submit technical data, load calculations, layout drawings and control diagrams for review.'),
    h('Products'),
    c('Standby generators: {{gen.count}}. Rating: {{gen.ratings}}.', 'gen.count'),
    c('Generators as the supply: {{gen.supply}}.', 'gen.supply'),
    c('MV generators: {{gen.mv}}.', 'gen.mv'),
    c('Each rating shall be available at the site ambient temperature of {{project.ambient}}.'),
    c('The changeover between the mains and the generator shall be by {{gen.changeover}}, arranged so that the two supplies cannot be connected together by mistake.', 'gen.changeover'),
    c('Automatic transfer switches: rated {{gen.ats}}, {{gen.transition}}, utilisation category {{gen.category}}.', 'gen.transition'),
    c('Fuel storage shall be enough for the running time shown on the drawings.'),
    h('Execution'),
    c('Each set shall be mounted to limit vibration, with room to service it and with the air inlet, outlet and exhaust kept clear.'),
    c('The star point shall be connected to earth with this conductor: {{earthing.genPe}}.', 'earthing.genPe'),
    c('Each set shall be run on load on site, and the changeover and return shall be shown to work. The results shall be recorded.')
  ] },
  { title: 'UPS systems', on: 'ups', lines: [
    h('General'),
    c('This section covers the design, manufacture, testing, delivery and installation of the UPS systems for {{project.name}}, with their batteries and bypass. Number of UPS: {{ups.count}}.'),
    c('Before ordering, the contractor shall submit technical data, battery calculations, heat output and layout drawings for review.'),
    h('Products'),
    c('Rating: {{ups.ratings}}.'),
    c('Each UPS shall have an automatic static bypass and a separate maintenance bypass, so that it can be serviced without loss of supply to the load.'),
    c('The battery shall supply the design load for the time shown on the drawings.'),
    c('Alarms and status shall be shown on the unit and be available to a remote monitoring system.'),
    h('Execution'),
    c('The UPS and its batteries shall be installed in a ventilated space with the temperature kept within the manufacturer’s limits.'),
    c('The battery discharge time and the transfer to and from bypass shall be tested on site and recorded.')
  ] },
  { title: 'Solar PV', on: 'pv', lines: [
    h('General'),
    c('This section covers the design, supply, installation and testing of the solar PV system for {{project.name}}: modules, mounting structure, inverters, DC and AC cables, isolators and protection.'),
    c('Before ordering, the contractor shall submit technical data, string calculations, layout drawings and structural loads for review.'),
    h('Products'),
    c('Inverters shall suit the {{project.voltage}}, {{project.frequency}} supply and shall disconnect when the supply is lost.'),
    c('Modules, connectors and DC cables shall be suitable for outdoor use for the life of the system. Connectors joined together shall be of the same type and make.'),
    c('An isolator shall be provided on the DC side and on the AC side of each inverter.'),
    h('Execution'),
    c('Fixings through the roof shall be made watertight. Module frames and the mounting structure shall be bonded to earth.'),
    c('Warning labels shall be fixed wherever a circuit can be live from more than one supply.'),
    c('Each string shall be tested before it is connected, and the results shall be recorded.')
  ] },
  { title: 'Power factor correction', on: 'pfc', lines: [
    h('General'),
    c('This section covers the design, manufacture, testing, delivery and installation of the capacitor banks for {{project.name}}.'),
    c('Before ordering, the contractor shall submit technical data, outline drawings and control diagrams for review.'),
    h('Products'),
    c('Total rating of the capacitor banks: {{pfc.total}}.'),
    c('Switching: {{pfc.steps}}, by an automatic controller.', 'pfc.steps'),
    c('Detuning reactors: {{pfc.detuning}}.', 'pfc.detuning'),
    c('Each capacitor shall have a discharge device, and each step its own short-circuit protection.'),
    h('Execution'),
    c('Banks shall be installed with enough ventilation to keep the capacitors within their temperature limit.'),
    c('Each step and the controller shall be tested on site and the results recorded.')
  ] },
  { title: 'LV switchboards', on: true, lines: [
    h('General'),
    c('This section covers the design, manufacture, testing, delivery and installation of the main LV switchboard {{main.id}} and the other switchboards in the board schedule.'),
    c('Before manufacture, the contractor shall submit general arrangement drawings, single line and control diagrams, and technical data for review.'),
    h('Products'),
    c('The main switchboard shall be rated {{main.rated}} at {{project.voltage}}, {{project.frequency}}.'),
    c('The rated short-time withstand current shall be not less than {{main.icw}} for 1 s, to suit the fault level at the board.'),
    c('The degree of protection shall be {{main.ip}} and the busbars shall be {{main.busbar}}.'),
    c('Incomer of the main switchboard: {{main.incomer}}.', 'main.incomer'),
    c('The breaking capacity of the incomer shall be not less than {{main.icu}}.', 'main.icu'),
    c('Bus couplers: {{main.couplers}}.', 'main.couplers'),
    c('Surge protection of the main switchboard: {{main.spd}}.', 'main.spd'),
    c('Every device shall be labelled with its circuit reference, and live parts shall be guarded when a door is open.'),
    h('Execution'),
    c('Each switchboard shall be set level, fixed, and left with clear space for operation and cable entry.'),
    c('Each switchboard shall be tested at the works before delivery and again on site after installation. Test records shall be submitted.')
  ] },
  { title: 'Distribution boards', on: true, lines: [
    h('General'),
    c('Distribution boards shall be as the board schedule and the load schedules, {{boards.count}} boards in all including the main switchboard.'),
    h('Products'),
    c('Each board shall have the ratings, outgoing ways and spare ways in its load schedule, and shall suit the fault level at its position.'),
    c('Enclosures shall have a lockable door and a degree of protection to suit the location.'),
    h('Execution'),
    c('Each board shall have a circuit chart fixed inside the door, typed, and matching the as-built load schedule.'),
    c('Boards shall be fixed at a height that allows safe operation, with the circuits balanced across the phases as the load schedule.')
  ] },
  { title: 'Motor control centres', on: 'mcc', lines: [
    h('General'),
    c('This section covers the design, manufacture, testing, delivery and installation of the motor control centres in the board schedule.'),
    c('Before manufacture, the contractor shall submit general arrangement drawings, control diagrams and technical data for review, agreed with the supplier of the driven equipment.'),
    h('Products'),
    c('Each motor shall have short-circuit protection, overload protection and a starter of the type on the drawings, matched to the motor supplied.'),
    c('Each starter shall have running and fault indication and a means of isolation that can be locked off.'),
    c('Contacts for remote control and monitoring shall be wired to numbered terminals.'),
    h('Execution'),
    c('Overload settings shall be set to the rated current on the motor plate and recorded.'),
    c('Each starter shall be tested with its controls and interlocks, and the direction of rotation checked, before handover.')
  ] },
  { title: 'Busbar trunking', on: 'busbar', lines: [
    h('General'),
    c('This section covers the design, manufacture, testing, delivery and installation of the busbar trunking shown on the drawings, with its tap-off units, fittings and supports.'),
    c('Before manufacture, the contractor shall measure the route on site and submit layout drawings and technical data for review.'),
    h('Products'),
    c('Busbar trunking shall have the ratings on the drawings and shall suit the fault level at its supply end.'),
    c('Tap-off units shall be of the plug-in or bolted type shown, and shall be interlocked so that they cannot be removed on load.'),
    h('Execution'),
    c('Trunking shall be supported as its manufacturer instructs, with expansion units where the length or the building joints need them.'),
    c('Openings through fire-rated walls and floors shall be sealed to keep the rating of the wall or floor.'),
    c('Joints shall be tightened to the manufacturer’s torque and marked, and the insulation resistance tested before the trunking is energised.')
  ] },
  { title: 'Cables and wiring', on: true, lines: [
    h('General'),
    c('Cables shall be of the types and sizes in the cable schedule. Sizes are the minimum; the contractor shall confirm them for the routes and installation methods used.'),
    h('Products'),
    c('Cable types: {{cable.types}}.'),
    c('The voltage drop limit used in the design is {{project.vdLimit}}. A change of route that lengthens a cable shall be checked against it.', 'project.vdLimit'),
    h('Execution'),
    c('Each cable shall be in one length between its terminations, with no joints unless agreed in writing.'),
    c('Every cable shall be labelled at both ends with the reference in the cable schedule.'),
    c('Cables shall not be bent tighter than the manufacturer allows, and shall be ended in glands and lugs made for their type and size.'),
    c('Each cable shall be tested for continuity and insulation resistance before it is connected, and the results recorded.')
  ] },
  { title: 'Cable containment', on: true, lines: [
    h('General'),
    c('Cable trays, ladders and trunking shall be as the containment drawings and the tray schedule, with spare capacity as shown.'),
    h('Products'),
    c('Cable tray type: {{tray.type}}.', 'tray.type'),
    c('Spare capacity: not less than {{tray.spare}}.', 'tray.spare'),
    c('Bends, tees, reducers and covers shall be made by the maker of the straight lengths.'),
    h('Execution'),
    c('Supports shall be not more than {{tray.support}} apart.', 'tray.support'),
    c('Containment shall be earthed and electrically continuous along its length.'),
    c('Power and ELV cables shall be on separate containment or kept apart by a barrier.'),
    c('Cut edges shall be made smooth and their finish made good. Openings through fire-rated walls and floors shall be sealed.')
  ] },
  { title: 'Earthing and lightning protection', on: true, lines: [
    h('Earthing'),
    c('The earthing system shall be as the earthing schematic: {{earthing.system}}. Main earth conductors shall be {{earthing.conductor}} copper.'),
    c('Earth electrodes shall be {{earthing.electrode}} long, and longer where the measured resistance needs it.', 'earthing.electrode'),
    c('Earth riser conductor: {{earthing.riser}}.', 'earthing.riser'),
    c('Metal services, structural steel and cable containment shall be bonded to the main earth terminal.'),
    c('Each earth pit shall be tested, and its measured resistance recorded against its reference on the earthing schematic.'),
    h('Lightning protection'),
    c('The lightning protection system shall be {{lightning.class}}, with an air termination of this type: {{lightning.method}}.'),
    c('Down conductors, test joints and earth pits shall be as the lightning protection layout.'),
    c('Joints between different metals shall be made with fittings that prevent corrosion.')
  ] },
  { title: 'Lighting and emergency lighting', on: true, lines: [
    h('General'),
    c('Luminaires shall be as the luminaire schedule. Samples shall be submitted for review before ordering.'),
    h('Products'),
    c('Luminaires of one type shall match in light colour and appearance, and their light sources and drivers shall be replaceable.'),
    c('Emergency lighting shall light the escape routes, open areas and exit signs shown on the drawings.'),
    h('Execution'),
    c('Luminaires shall be fixed to the structure or to supports made for them, not to the ceiling tiles, and lined up as the drawings show.'),
    c('Light levels shall be measured after installation and recorded.'),
    c('Emergency lighting shall be tested for its full rated duration.')
  ] },
  { title: 'Fire alarm', on: false, lines: [
    h('General'),
    c('The fire alarm system shall be as the fire alarm schematic and device schedule, and shall be approved by the authority before handover.'),
    h('Products'),
    c('Panels, detectors, call points, sounders and interfaces shall be of one system and shown by their maker to work together.'),
    c('The system shall have its own standby battery supply.'),
    h('Execution'),
    c('Every device shall be labelled with its address and tested in place, with the interfaces to other systems. The results shall be recorded.')
  ] },
  { title: 'CCTV and access control', on: false, lines: [
    h('General'),
    c('CCTV cameras, recorders and access control devices shall be as the ELV schedules.'),
    h('Products'),
    c('Recorders shall have the capacity for the number of cameras and the recording time shown on the drawings.'),
    c('Doors on escape routes shall release when the fire alarm operates and when the power fails.'),
    h('Execution'),
    c('Camera views shall be agreed on site and recorded. Every door shall be tested, with its release.')
  ] },
  { title: 'Structured cabling', on: false, lines: [
    h('General'),
    c('Structured cabling shall be as the ELV schedules, tested end to end, with test results submitted.'),
    h('Products'),
    c('Cables, outlets, patch panels and cords shall be of one system and of the category in the schedules.'),
    h('Execution'),
    c('Every outlet, patch panel port and cable shall be labelled with one matching reference.'),
    c('Cables shall be kept apart from power cables and shall not be pulled or bent beyond the maker’s limits.')
  ] },
  { title: 'Testing, commissioning and handover', on: true, lines: [
    h('Testing'),
    c('The contractor shall submit a programme and method for the tests before they start, and shall give notice so that they can be witnessed.'),
    c('Before any part is energised it shall be inspected, and tested for continuity, polarity and insulation resistance.'),
    c('Once it is energised, the earth fault loop impedance and the operation of the residual current devices shall be tested.'),
    c('Protective devices shall be set as the reviewed settings, and the settings recorded.'),
    c('Test instruments shall have current calibration certificates. Work that fails a test shall be put right and tested again.'),
    h('Commissioning'),
    c('Each system shall be shown to work as a whole, with its controls, interlocks and alarms, including the loss and return of the supply.'),
    h('Handover'),
    c('Before handover the contractor shall submit as-built drawings and schedules, test records, operating and maintenance manuals, and a list of spare parts.'),
    c('The contractor shall show the operating staff how to run and maintain the installation.')
  ] }
];

/** The starter wording. With a project, the sections on equipment are ticked where the project has it, and a line on
 * something it does not have is left out; without one, the sections every project needs are ticked and every line is there. */
export function starterSpec(p?: Project): SpecDoc {
  const has = p && equipmentIn(p), set = p && new Set(specFields(p).filter((f) => f.value !== undefined).map((f) => f.key));
  let n = 0; // counted over every line, so a line has the same id in every project
  return {
    title: 'Electrical specification',
    sections: STARTER.map(({ title, on, lines }, i) => ({
      id: `S${i + 1}`, title, included: typeof on === 'boolean' ? on : !!has?.[on], ...(typeof on === 'string' ? { scopeKey: on } : {}),
      clauses: lines.flatMap(([kind, text, only]): SpecClause[] => { const id = `C${++n}`; return only && set && !set.has(only) ? [] : [{ id, kind, text }]; })
    }))
  };
}
