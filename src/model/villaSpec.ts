import type { Feeder, PointType, Project } from '../types';
import { boardTotals } from '../calc/summary';
import { elcbGroups } from '../calc/loadSchedule';
import { sizePv } from '../calc/solar';
import type { SpecClause, SpecDoc } from './specDoc';

/** The electrical specification of the sample villa (villaSamples.ts). The ratings, sizes and counts are read from the villa when
 * the sample is built, so the wording agrees with its schedules. Plain wording written for this sample, to edit; the standards are
 * named, not quoted. */

type Line = [kind: 'h' | 'c' | 'a' | 'n', text: string] | [kind: 't', caption: string, rows: string[][]];
type Section = [title: string, lines: Line[], appendix?: true];
export interface SpecRoom { name: string; luxTarget: number; lux: number; count: number; light: string }

const kw = (v: number) => v.toFixed(2);
const size = (f: Feeder) => (f.cores === 4 ? `4C × ${f.cableCsaMm2} mm² armoured` : `2 × 1C × ${f.cableCsaMm2} mm² in conduit`);
const poles = (f: Feeder) => (f.cores === 4 ? 'TP+N' : 'SP');

export function villaSpec(p: Project, rooms: SpecRoom[]): SpecDoc {
  const board = (id: string) => p.boards.find((b) => b.id === id)!;
  const main = board('MDB-1'), supply = main.supply!, cable = supply.incomer!, pv = p.pv!, sun = sizePv(pv, p.voltageV);
  const ways = (id: string) => p.feeders.filter((f) => f.boardId === id);
  const points = (t: PointType) => p.feeders.reduce((n, f) => n + (f.points?.[t] ?? 0), 0);
  const rcds = ['DB-GF', 'DB-FF'].flatMap((id) => elcbGroups(p, board(id)).map((g) => ({ id, ways: g.ways.join(' and '), lighting: g.circuits.every((c) => c.loadType === 'lighting') })));
  const lights = [...new Set(rooms.map((r) => r.light))].map((x) => [x, String(rooms.filter((r) => r.light === x).reduce((n, r) => n + r.count, 0))]);
  const pvWay = p.feeders.find((f) => f.generation)!;
  const ac = ways('SMDB-RF'), heaters = p.feeders.filter((f) => f.points?.wh);

  const sections: Section[] = [
    ['General requirements', [
      ['h', 'Scope'],
      ['c', 'This specification covers the supply, installation, testing and handover of the electrical installation of a villa of ground and first floors with a roof. It is to be read with the single line diagram, the load schedules, the cable schedule, the floor plans and the bill of quantities.'],
      ['c', 'The work includes:'],
      ['a', 'the incoming cable from the supply point, the main distribution board and the other distribution boards;'],
      ['a', 'cables, wiring, conduit, trays and supports;'],
      ['a', 'luminaires, switches, socket-outlets and the connection of fixed equipment;'],
      ['a', 'earthing and bonding;'],
      ['a', 'the rooftop solar PV system, connected to the grid and without batteries;'],
      ['a', 'testing, commissioning, record drawings and manuals.'],
      ['c', 'The following are not part of this specification: electric vehicle charging, fire alarm, telephone and data, CCTV, home automation, and the supply of air conditioning units, water heaters, pumps and kitchen appliances. Their power connections are included where the load schedules show them.'],
      ['h', 'Order of documents'],
      ['c', 'Where the documents disagree, the contractor shall tell the engineer and wait for a written answer before ordering or installing the part affected.'],
      ['c', 'Drawings show the arrangement, not every fitting. The contractor shall allow for all parts needed for a complete and working installation.'],
      ['h', 'Workmanship'],
      ['c', 'The work shall be done by trained electricians under a supervisor holding the licence that the local rules ask for.'],
      ['c', 'Materials shall be new, undamaged and of a current design. Items of one kind shall come from one manufacturer.'],
      ['c', 'Positions of outlets and equipment shall be agreed with the architectural and mechanical drawings before chasing or fixing. Clashes shall be reported, not worked around.'],
      ['h', 'Spares and warranty'],
      ['c', 'The contractor shall leave two luminaires of each type, two socket-outlets, two switches and one MCB of each rating used.'],
      ['c', 'Defects in materials and workmanship shall be put right free of charge for 12 months from handover, or longer where the contract says so.']
    ]],
    ['Standards, approvals and submissions', [
      ['h', 'Standards'],
      ['c', 'The installation shall comply with the rules of the local authority and the supply utility, and with the standards in the table below in the editions in force at the date of tender. Where two requirements differ, the stricter one applies.'],
      ['t', 'Main standards', [
        ['Subject', 'Standard'],
        ['Low voltage installations; verification', 'IEC 60364; IEC 60364-6'],
        ['Boards', 'IEC 61439-1, -2 and -3'],
        ['MCCBs; MCBs; RCCBs', 'IEC 60947-2; IEC 60898-1; IEC 61008-1'],
        ['Isolators; degrees of protection', 'IEC 60947-3; IEC 60529'],
        ['Armoured XLPE cable; PVC single-core cable', 'BS 5467; BS EN 50525-2-31'],
        ['Conduit; cable tray', 'IEC 61386; IEC 61537'],
        ['13 A socket-outlets; 15 A socket-outlets', 'BS 1363-2; BS 546'],
        ['Luminaires', 'IEC 60598'],
        ['Earthing; lightning protection', 'BS 7430; IEC 62305'],
        ['Solar PV: installation; modules; inverters; testing', 'IEC 60364-7-712; IEC 61215 and IEC 61730; IEC 62109; IEC 62446-1']
      ]],
      ['h', 'Approvals'],
      ['c', 'The contractor shall prepare, submit and follow up all applications to the local authority and the supply utility, including those for the solar PV connection, and shall allow for their inspections.'],
      ['c', 'No equipment that needs approval shall be ordered before the approval is received.'],
      ['h', 'Submissions'],
      ['c', 'The following shall be submitted for review, in time for one resubmission before ordering:'],
      ['a', 'technical data and certificates of all equipment, cables and accessories;'],
      ['a', 'board drawings with dimensions, busbar ratings, device lists and circuit charts;'],
      ['a', 'shop drawings of conduit, tray, outlet and luminaire positions;'],
      ['a', 'calculations of voltage drop, fault level, protective device settings and lighting, updated for the products offered;'],
      ['a', 'samples of luminaires, switches and socket-outlets.'],
      ['c', 'A review by the engineer does not release the contractor from the requirements of this specification.']
    ]],
    ['Supply and design basis', [
      ['h', 'Supply'],
      ['c', `The supply is {{project.voltage}}, three phase and neutral, {{project.frequency}}. The incoming cable is ${cable.cores}C × ${cable.cableCsaMm2} mm² copper, XLPE insulated and armoured, about ${cable.lengthM} m long, ending at a ${supply.ratingA} A four-pole MCCB in {{main.id}}.`],
      ['c', 'The neutral and the protective conductor shall be separate throughout the villa.'],
      ['c', 'The contractor shall obtain the supply utility\'s written figures for the fault level, the earthing arrangement and the metering position, and give them to the engineer before the boards are made.'],
      ['h', 'Design figures'],
      ['t', 'Design basis', [
        ['Item', 'Value'],
        ['Connected load', `${kw(boardTotals(p, 'MDB-1').connectedKw)} kW`],
        ['Roof board (air conditioning)', `${kw(boardTotals(p, 'SMDB-RF').connectedKw)} kW`],
        ['Ground floor board', `${kw(boardTotals(p, 'DB-GF').connectedKw)} kW`],
        ['First floor board', `${kw(boardTotals(p, 'DB-FF').connectedKw)} kW`],
        ['Prospective fault current at the supply', `${supply.faultKa} kA (assumed, to be confirmed)`],
        ['Ambient temperature for cable ratings', `${p.ambientC} °C`],
        ['Largest voltage drop, supply to load', `${p.vdLimitPct} %`]
      ]],
      ['h', 'Design by the contractor'],
      ['c', 'The sizes on the drawings are minimum sizes. If the contractor offers other products, routes or lengths, the voltage drop, fault level, disconnection time and discrimination shall be calculated again and submitted.'],
      ['c', 'Single-phase circuits shall be connected to the phases shown in the load schedules. The measured phase currents shall be balanced as closely as practicable at handover.'],
      ['c', 'Equipment outdoors and on the roof shall be suitable for direct sun, dust, humidity and the highest site temperature. Ratings shall be reduced for temperature as the manufacturer directs.']
    ]],
    ['Distribution boards', [
      ['h', 'Boards required'],
      ['t', 'Distribution boards', [
        ['Board', 'Description', 'Location', 'Rating', 'Protection'],
        ...p.boards.map((b) => [b.id, b.name, b.location ?? '', `${b.ratedCurrentA} A`, b.ipRating ?? ''])
      ]],
      ['c', '{{main.id}} feeds the other boards directly: one feeder to the roof board and one to the board of each floor.'],
      ['h', 'Construction'],
      ['c', 'Boards shall be factory built and verified by design to IEC 61439, in sheet steel with a corrosion-resistant finish, a hinged lockable door and an inner cover that keeps live parts out of reach when the door is open.'],
      ['c', 'Busbars shall be tinned or bare hard-drawn copper, with a full-size neutral bar and an earth bar having one terminal for each circuit.'],
      ['c', `The assembled boards shall withstand the fault level at their position. {{main.id}} shall have a conditional short-circuit rating of not less than ${supply.faultKa} kA.`],
      ['c', 'The roof board shall be a weatherproof enclosure shaded from direct sun, with cable entry from below only.'],
      ['c', 'Spare ways shown in the load schedules shall be left with blanking plates fitted.'],
      ['h', 'Metering and indication'],
      ['c', '{{main.id}} shall have phase indicating lamps, a voltmeter and an ammeter with selector switches, and a three-phase energy meter. The supply utility\'s own meter shall be where the utility directs.'],
      ['h', 'Installation'],
      ['c', 'Boards shall be fixed plumb, with the top of the enclosure not more than 2.0 m above the finished floor and a clear working space of at least 1.0 m in front.'],
      ['c', 'Each board shall have an engraved label with its reference, voltage and the board that feeds it, a warning label, and a typed circuit chart inside the door that agrees with the as-built load schedule.'],
      ['c', 'Boards shall not be installed in bathrooms, under stairs used as stores, or behind doors that hide them when open.'],
      ['h', 'Works tests'],
      ['c', 'Each board shall have the routine verification of IEC 61439 at the works: wiring and operation, protective circuit continuity, and dielectric or insulation test. The records shall be delivered with the board.']
    ]],
    ['Protective devices', [
      ['h', 'Circuit breakers'],
      ['c', 'The incomer of {{main.id}} shall be a four-pole MCCB with thermal and magnetic protection. Outgoing breakers shall be MCBs of type C, unless the equipment manufacturer asks for another type.'],
      ['t', 'Feeders from the main board', [
        ['Feeder', 'Breaker', 'Breaking capacity', 'Cable'],
        ...ways('MDB-1').map((f) => [f.name, `${f.breakerRatingA} A ${poles(f)}`, `${f.breakerIcuKa} kA`, size(f)])
      ]],
      ['c', `The breaking capacity shall be not less than ${ways('MDB-1')[0].breakerIcuKa} kA for outgoing breakers in {{main.id}} and ${ways('DB-GF')[0].breakerIcuKa} kA in the other boards, and never less than the calculated fault level at the board.`],
      ['c', 'The contractor shall submit the manufacturer\'s discrimination table for the breakers in series. Pairs that discriminate only up to a limited fault current shall be listed with that limit for the engineer to accept.'],
      ['h', 'Residual current protection'],
      ['c', 'Final circuits of the floor boards shall be protected by four-pole RCCBs, one for each group of ways in the table. Lighting and power circuits shall not share an RCCB.'],
      ['t', 'RCCB groups', [
        ['Board', 'Ways', 'Circuits', 'Sensitivity'],
        ...rcds.map((g) => [g.id, g.ways, g.lighting ? 'Lighting' : 'Power', g.lighting ? '100 mA' : '30 mA'])
      ]],
      ['c', 'Every circuit that supplies a bathroom, or passes through its zones, shall have 30 mA protection, including lighting. Where a lighting group is shown at 100 mA, the contractor shall submit the way this is met before the board is made.'],
      ['c', 'RCCBs shall be type A where the connected equipment can give a direct current component. The neutral of each group shall be kept apart from the others.'],
      ['h', 'Surge protection'],
      ['c', 'The drawings do not show a surge protective device on the AC side. The contractor shall check the need for one to IEC 60364-4-44 and submit the result before {{main.id}} is ordered.']
    ]],
    ['Cables and wiring', [
      ['h', 'Cable types'],
      ['t', 'Cable types', [
        ['Use', 'Type', 'Sizes'],
        ['Incoming cable, feeders, air conditioning and solar PV AC cable', 'Copper, XLPE insulated, steel wire armoured, PVC sheathed, four-core, with a separate protective conductor', '4, 10, 25 and 50 mm²'],
        ['Final circuits', 'Copper, PVC insulated, single-core, in conduit, with a protective conductor of the same size', '2.5, 4 and 10 mm²']
      ]],
      ['c', 'The size of every cable is in the cable schedule. Lighting circuits shall be 2.5 mm² and socket-outlet and water heater circuits 4 mm², as minimum.'],
      ['c', 'Conductors shall be stranded or solid copper to IEC 60228. Aluminium conductors shall not be used.'],
      ['h', 'Installation'],
      ['c', 'Each cable and wire shall run in one length between terminations. Joints are not allowed, except in the terminals of accessories and approved junction boxes that stay accessible.'],
      ['c', 'Phase conductors shall be red, yellow and blue, the neutral black and the protective conductor green and yellow, unless the local rules ask for other colours. One colour code shall be used throughout.'],
      ['c', 'The live and neutral conductors of a circuit shall share the same conduit. Each circuit shall have its own neutral.'],
      ['c', 'Bends shall not be tighter than the manufacturer allows. Cables shall not be pulled with a force above the manufacturer\'s limit.'],
      ['c', 'Armoured cables shall end in brass compression glands with earth tags and shrouds; outdoors the glands shall be weatherproof. Conductors above 6 mm² shall have crimped lugs.'],
      ['c', 'Cables on the roof shall be shaded or resistant to ultraviolet light, and raised clear of the roof finish.'],
      ['c', 'Buried cables shall be at least 600 mm deep, bedded in sand, with cover tiles and warning tape. They shall pass under paved areas in ducts with a spare duct beside.'],
      ['h', 'Identification'],
      ['c', 'Each feeder and air conditioning cable shall have a permanent label at both ends with its reference from the cable schedule. Final circuit wires shall have ferrules with the way number at the board.'],
      ['h', 'Fire stopping'],
      ['c', 'Openings where cables pass through fire-rated walls and floors shall be sealed to the same fire rating with an approved system, after the cables are installed and tested.']
    ]],
    ['Conduit, trays and supports', [
      ['h', 'Conduit'],
      ['c', 'Wiring in walls, slabs and ceilings shall run in heavy-gauge rigid PVC conduit of not less than 20 mm diameter. Conduit exposed outdoors or open to damage shall be galvanised steel.'],
      ['c', 'Conduit shall be sized so that the wires do not fill more than 40 % of its inside area, and so that they can be withdrawn and replaced.'],
      ['c', 'There shall be not more than two right-angle bends between draw points. Bends shall be made with the correct former and no elbows shall be used in concealed runs.'],
      ['c', 'Conduits in slabs shall be laid between the layers of reinforcement, tied down, and capped until wired. They shall be inspected before the concrete is poured.'],
      ['c', 'Chases shall run vertically or horizontally from the accessory. Structural members shall not be cut or drilled without the written consent of the structural engineer.'],
      ['c', 'Flexible conduit may be used only for the last connection to luminaires, motors and air conditioning units, and not longer than 1.0 m.'],
      ['h', 'Boxes'],
      ['c', 'Accessory boxes shall be galvanised steel or heavy-gauge PVC, deep enough for the accessory and its wires, set flush with the finished wall and level within 2 mm.'],
      ['c', 'Junction and draw boxes shall have fixed covers and stay accessible. Boxes outdoors shall be to IP65.'],
      ['h', 'Trays'],
      ['c', 'Cable tray for the feeders and roof cables shall be perforated steel, hot-dip galvanised after manufacture, with covers where exposed to the sun.'],
      ['c', 'Supports shall be at not more than 1.2 m spacing and within 300 mm of each bend and end. Tray shall have 25 % spare width after all cables are installed.'],
      ['c', 'Cut edges shall be made smooth and treated with zinc-rich paint. Tray shall be electrically continuous and bonded to earth at both ends.'],
      ['h', 'Separation'],
      ['c', 'Power cables shall be kept at least 300 mm from telephone and data cables run in parallel, and at least 150 mm from water, gas and drainage pipes. They shall cross at right angles.'],
      ['c', 'Cables of the solar PV direct current circuits shall have a conduit or tray of their own, marked along its length.']
    ]],
    ['Lighting', [
      ['h', 'Luminaires'],
      ['t', 'Luminaires counted on the floor plans', [['Luminaire', 'Quantity'], ...lights]],
      ['c', 'The quantities follow the floor plans. A further six garden lights and three balcony lights are on the load schedules; their type and position shall be agreed with the engineer.'],
      ['c', 'Luminaires shall be LED with a colour temperature of 3000 K in living areas and bedrooms and 4000 K in the kitchen, laundry, garage and plant rooms, and a colour rendering index of not less than 80.'],
      ['c', 'The rated life shall be not less than 50,000 hours at 70 % of the initial light output, at the temperature in which the luminaire works. Drivers shall be replaceable and free of visible flicker.'],
      ['c', 'Luminaires in bathrooms shall suit the zone in which they are fixed and be not less than IP44. Garden and balcony lights shall be not less than IP65.'],
      ['h', 'Lighting levels'],
      ['c', 'The average maintained level in each room shall be not less than the target in Appendix A. The design uses a maintenance factor of 0.8 and an estimated utilisation factor.'],
      ['c', 'The contractor shall repeat the calculation with the photometric data of the luminaires offered, and change the quantity or type where a target is not met.'],
      ['h', 'Control'],
      ['c', 'Each room shall be switched at its door. The stair, both corridors and bedrooms with more than one entrance shall have two-way switching.'],
      ['c', 'Switches shall be rated 10 A for inductive loads and fixed 1.2 m above the finished floor. The switch shall break the phase conductor.'],
      ['c', 'Garden and balcony lights shall be controlled by a photocell and time switch with a manual override.'],
      ['c', 'Bathroom switches shall be outside the bathroom or of the ceiling pull-cord type. Exhaust fans shall be switched separately from the lights, or have an overrun timer.'],
      ['h', 'Installation'],
      ['c', 'Luminaires shall be set out to the reflected ceiling plan and supported from the structure or the ceiling grid, never by their wiring. Thermal insulation shall be kept clear as the manufacturer directs.'],
      ['c', 'Emergency lighting is not shown on the drawings. It shall be added if the local authority asks for it.']
    ]],
    ['Outlets and fixed equipment', [
      ['h', 'Socket-outlets'],
      ['c', `There shall be ${points('s13')} socket-outlets of 13 A and ${points('s15')} of 15 A, at the positions agreed on the shop drawings and on the circuits in the load schedules.`],
      ['c', 'Socket-outlets shall be switched and shuttered. Those outdoors, in the garage and in the laundry shall have covers to not less than IP54.'],
      ['c', 'Mounting heights to the centre of the accessory shall be 450 mm above the finished floor in general and 200 mm above the worktop in the kitchen. No socket-outlet shall be installed within 3.0 m of the edge of a bath or shower.'],
      ['c', 'Accessories shall be of one range and finish throughout, except in plant rooms, where they shall be metal-clad.'],
      ['h', 'Water heaters'],
      ['c', `There shall be ${heaters.length} water heaters: ${heaters.map((f) => `${f.name.replace(' water heater', '').toLowerCase()} (${f.loadKw.toFixed(1)} kW)`).join(', ')}. Each shall have its own ${heaters[0].breakerRatingA} A breaker and a ${heaters[0].cableCsaMm2} mm² circuit.`],
      ['c', 'Each heater shall have a 20 A double-pole switch with a neon indicator outside the bathroom, and a flex outlet beside the heater.'],
      ['c', 'Each heater shall have a thermostat, a separate high-temperature cut-out and a pressure relief valve. The metal casing and pipes shall be bonded.'],
      ['h', 'Kitchen and pump'],
      ['c', 'The cooker shall have its own 32 A circuit and a control unit within 2.0 m of the appliance, not above the hob.'],
      ['c', 'The water pump shall have its own circuit, a starter with overload and dry-running protection, and an isolator beside the pump.'],
      ['h', 'Air conditioning'],
      ['t', 'Air conditioning circuits from the roof board', [
        ['Unit', 'Load', 'Breaker and isolator', 'Cable'],
        ...ac.map((f) => [f.name, `${f.loadKw.toFixed(1)} kW`, `${f.breakerRatingA} A TP+N`, size(f)])
      ]],
      ['c', 'Each unit shall have a weatherproof lockable isolator within sight and reach. The loads are design figures; the breaker and cable shall be checked against the units bought.'],
      ['c', 'Wiring between indoor and outdoor units and to the thermostats shall follow the manufacturer\'s diagram, and be in conduit.']
    ]],
    ['Earthing, bonding and lightning protection', [
      ['h', 'Earth electrodes'],
      ['c', 'There shall be two earth pits, each with a copper-bonded rod 3 m long, an inspection chamber with a removable cover, and a test link. The rods shall be spaced apart by at least twice their length.'],
      ['c', 'The combined resistance shall be not more than the value the supply utility asks for. Rods shall be added or made deeper where the measured value is higher.'],
      ['c', 'The conductor from the main earth terminal to the pits shall be 50 mm² copper, PVC insulated, green and yellow, protected from damage above ground.'],
      ['h', 'Protective conductors'],
      ['c', 'The main earth terminal shall be a copper bar near {{main.id}} with a removable link for testing. Every board shall be connected to it.'],
      ['c', 'Every circuit shall have its own protective conductor. Conduit, tray and cable armour shall be earthed but shall not be the only protective conductor.'],
      ['c', 'Earth connections shall be made with crimped lugs and corrosion-resistant bolts, or by exothermic welding where buried. Each shall be labelled.'],
      ['h', 'Bonding'],
      ['c', 'Main bonding conductors shall connect the main earth terminal to:'],
      ['a', 'metal water and gas pipes at their entry to the building;'],
      ['a', 'metal air conditioning ducts and pipework;'],
      ['a', 'accessible structural steel;'],
      ['a', 'the frames of the solar PV array.'],
      ['c', 'Bathrooms shall have local supplementary bonding of metal pipes and other conductive parts, unless the conditions in IEC 60364-7-701 for leaving it out are met and recorded.'],
      ['h', 'Lightning protection'],
      ['c', 'The preliminary risk assessment for this villa is below the tolerable risk, so a lightning protection system is not part of this specification. It covers physical damage from a direct strike only.'],
      ['c', 'A qualified engineer shall verify the factors of that assessment. It shall be repeated once the solar PV array, masts or other tall parts on the roof are fixed.'],
      ['c', 'If a system is then needed, it shall be designed to IEC 62305 and bonded to the main earth terminal.']
    ]],
    ['Solar PV system', [
      ['h', 'System'],
      ['t', 'Solar PV system', [
        ['Item', 'Requirement'],
        ['Connection', 'On grid, without batteries'],
        ['Array', `${sun.kwp.toFixed(1)} kWp: ${sun.panels} modules of ${pv.panel.pmaxW} W in ${sun.strings} strings of ${sun.perString}`],
        ['Inverter', `${sun.inverters} × ${sun.inverterKw} kW, three phase, ${pv.inverter.mppts} MPPT inputs`],
        ['Largest DC voltage of a string', `${Math.round(sun.vocColdV * sun.perString)} V at ${pv.tMinC} °C, on a ${pv.inverter.maxDcV} V system`],
        ['Connection to the villa', `${pvWay.breakerRatingA} A TP+N breaker in ${pvWay.boardId}, ${size(pvWay)}`],
        ['Expected energy', `About ${(Math.round(sun.annualKwh / 100) * 100).toLocaleString('en-US')} kWh a year`]
      ]],
      ['c', `The array is sized for ${pv.roofUsePct} % of the ${pv.roofAreaM2} m² upper roof. The rest is kept for the air conditioning units, water tank, access and shading.`],
      ['c', 'The capacity, the interface protection, the metering and the connection are subject to the approval of the supply utility. No PV equipment shall be ordered before that approval is received.'],
      ['h', 'Modules and structure'],
      ['c', 'Modules shall be certified to IEC 61215 and IEC 61730 and suited to dust and high temperature. The manufacturer shall warrant the product for at least 12 years and the output for at least 25 years.'],
      ['c', 'The mounting structure shall be aluminium or hot-dip galvanised steel with stainless steel fixings. The contractor shall submit wind load and roof load calculations signed by a structural engineer.'],
      ['c', 'Roof fixings shall not damage the waterproofing. Walkways of at least 600 mm shall be left for cleaning and for access to the air conditioning units.'],
      ['h', 'Inverter and protection'],
      ['c', 'The inverter shall disconnect by itself when the grid supply is lost, and reconnect only after the time the utility asks for. It shall be tested for anti-islanding to IEC 62116.'],
      ['c', 'Each MPPT input in use shall have a DC switch-disconnector. The DC side shall have a type 2 surge protective device and insulation monitoring.'],
      ['c', 'The need for a residual current device on the AC side, and its type, shall follow the inverter manufacturer\'s written instructions.'],
      ['h', 'DC cables and labels'],
      ['c', 'DC cables shall be single-core, double insulated, to EN 50618. Connectors joined together shall be of the same make and type. Positive and negative cables shall run close together to keep the loop small.'],
      ['c', 'Labels shall warn of two sources of supply at {{main.id}}, at the utility meter and at the inverter, and of live DC cables in daylight. The shutdown procedure shall be displayed beside the inverter.']
    ]],
    ['Testing, commissioning and handover', [
      ['h', 'General'],
      ['c', 'The contractor shall provide the instruments, labour and records for all tests. Instruments shall have valid calibration certificates. The engineer shall have seven days\' notice of each test.'],
      ['c', 'Work that will be hidden shall be inspected and tested before it is covered.'],
      ['h', 'Tests of the installation'],
      ['c', 'The tests of IEC 60364-6 shall be done and recorded for every circuit, with the dead tests completed before the supply is connected.'],
      ['t', 'Tests and acceptance', [
        ['Test', 'Acceptance'],
        ['Continuity of protective and bonding conductors', 'Continuous; value recorded'],
        ['Insulation resistance at 500 V DC', 'Not less than 1 MΩ'],
        ['Polarity and phase sequence', 'Correct at every point'],
        ['Earth electrode resistance', 'Not more than the utility\'s value'],
        ['Earth fault loop impedance', 'Within the limit for the protective device'],
        ['RCCB trip time and current', 'Within IEC 61008-1; test button works'],
        ['Voltage drop at the longest circuits', `Not more than ${p.vdLimitPct} %`],
        ['Phase currents at full available load', 'Recorded, and balanced as closely as practicable'],
        ['Lighting level in each room', 'Not less than the target in Appendix A'],
        ['Solar PV system', 'All tests of IEC 62446-1, category 1']
      ]],
      ['c', 'A part that fails shall be put right and tested again, together with any test the fault may have affected.'],
      ['h', 'Commissioning'],
      ['c', 'Each circuit shall be operated under its normal load. Isolators, controls, timers and interlocks shall be shown to work.'],
      ['c', 'Loss of the grid supply shall be simulated to show that the solar PV inverter disconnects and later reconnects as specified.'],
      ['h', 'Handover documents'],
      ['c', 'Before completion the contractor shall hand over, in print and as electronic files:'],
      ['a', 'as-built single line diagram, load schedules, cable schedule and floor plans;'],
      ['a', 'test records and the approvals of the authority and the utility;'],
      ['a', 'operation and maintenance manuals with the manufacturers\' data, warranties and spare parts lists;'],
      ['a', 'the solar PV documents of IEC 62446-1, with access to its monitoring.'],
      ['c', 'The contractor shall show the owner how to operate the installation, test the RCCBs and shut down the solar PV system.']
    ]],
    ['Lighting levels by room', [
      ['t', 'Target and calculated lighting levels', [
        ['Room', 'Target (lux)', 'Calculated (lux)', 'Quantity and luminaire'],
        ...rooms.map((r) => [r.name, String(r.luxTarget), String(Math.round(r.lux)), `${r.count} × ${r.light}`])
      ]],
      ['n', 'The calculated values use an estimated utilisation factor. They shall be replaced by a calculation with the luminaires offered.']
    ], true]
  ];

  let c = 0;
  const clause = (l: Line): SpecClause => {
    const id = `C${++c}`;
    if (l[0] === 't') return { id, kind: 'table', text: l[1], table: { rows: l[2] } };
    return { id, kind: l[0] === 'h' ? 'heading' : l[0] === 'n' ? 'note' : 'clause', text: l[1], ...(l[0] === 'a' ? { level: 1 } : {}) };
  };
  return {
    title: 'Electrical specification',
    info: { number: 'SPEC-E-001', status: 'Sample, to be edited' },
    sections: sections.map(([title, lines, appendix], i) => ({ id: `S${i + 1}`, title, included: true, clauses: lines.map(clause), ...(appendix ? { appendix } : {}) }))
  };
}
