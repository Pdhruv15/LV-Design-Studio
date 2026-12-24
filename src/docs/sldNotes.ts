/** Standard notes and abbreviations for the SLD sheets. */

export const ABBREVIATIONS: [string, string][] = [
  ['ACB', 'Air circuit breaker'],
  ['APFC', 'Automatic power factor correction'],
  ['ATS', 'Automatic transfer switch'],
  ['CT', 'Current transformer'],
  ['DB', 'Distribution board'],
  ['EDB', 'Emergency distribution board'],
  ['EFR', 'Earth fault relay'],
  ['ELR', 'Earth leakage relay'],
  ['FP', 'Fire pump / fire pump panel'],
  ['FR', 'Fire-rated cable'],
  ['G', 'Generator'],
  ['IL', 'Interlock'],
  ['Icu', 'Ultimate breaking capacity'],
  ['Ik', 'Prospective fault current'],
  ['Ir', 'Long-time (overload) setting'],
  ['ISO', 'Isolator'],
  ['kWh', 'Energy meter'],
  ['MCB', 'Miniature circuit breaker'],
  ['MCC', 'Motor control centre'],
  ['EMCC', 'Emergency motor control centre'],
  ['MCCB', 'Moulded case circuit breaker'],
  ['MDB', 'Main distribution board'],
  ['LV-MDB', 'Low-voltage main distribution board'],
  ['LV-ACB', 'Low-voltage ACB panel at the substation'],
  ['ESMDB', 'Emergency sub-main distribution board'],
  ['LV-EMDB', 'Low-voltage emergency main distribution board'],
  ['MET', 'Main earthing terminal'],
  ['MICC', 'Mineral insulated copper cable'],
  ['N/C', 'Normally closed'],
  ['N/O', 'Normally open'],
  ['NTS', 'Not to scale'],
  ['OVR', 'Over-voltage relay'],
  ['PF', 'Power factor'],
  ['PFR', 'Power factor relay'],
  ['RCD', 'Residual current device'],
  ['RMU', 'Ring main unit'],
  ['SMDB', 'Sub-main distribution board'],
  ['SPD', 'Surge protection device'],
  ['SWA', 'Steel wire armoured'],
  ['TOB', 'Tap-off box'],
  ['UPS', 'Uninterruptible power supply'],
  ['UVR', 'Under-voltage relay'],
  ['XLPE', 'Cross-linked polyethylene'],
  ['ΔV', 'Voltage drop']
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** The abbreviations that appear in the drawing's text (SVG markup). A drawing can give one its own meaning with
 * data-abbr="CT=Cable tray": on a containment layout CT is not a current transformer. */
export function abbreviationsIn(svg: string): [string, string][] {
  const texts = [...svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ').trim());
  const text = texts.join(' ') + ' NTS';
  const own = new Map([...svg.matchAll(/data-abbr="([^"=]+)=([^"]+)"/g)].map((m) => [m[1], m[2]]));
  // G is the generator's symbol only when it stands alone, not a ground floor or the G/Y of a cable.
  return ABBREVIATIONS.filter(([a]) => (a === 'G' ? texts.includes('G') : new RegExp(`(^|[^A-Za-z])${esc(a)}([^A-Za-z]|$)`).test(text))).map(([a, d]) => [a, own.get(a) ?? d]);
}

/** General notes typical of a DEWA / DM LV submission; edit them to suit. */
export const DEWA_GENERAL_NOTES = [
  'All works shall comply with the latest supply authority regulations for electrical installations and IEC 60364.',
  'System: {Voltage}, 3 phase + neutral, 50 Hz, TN-S earthing.',
  'All cables are XLPE/SWA/PVC copper unless noted otherwise; fire-rated cables where marked FR.',
  'Cable sizes are based on the installation method and derating stated in the cable schedule.',
  'Voltage drop is within 4 % from the transformer / utility intake to the final load.',
  'Breaking capacity of all devices is not less than the prospective fault level at their point of installation.',
  'All MCCBs / ACBs shall have adjustable thermal and magnetic settings; settings as shown.',
  'Earth leakage protection as per the supply authority: 30 mA for socket outlets, 100 mA for lighting.',
  'Contractor to verify loads and cable lengths on site before ordering equipment.',
  'Do not scale from this drawing.'
];
