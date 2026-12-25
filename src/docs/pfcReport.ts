import type { Project } from '../types';
import { calcPfc, pfText, phasorSvg, powerTriangleSvg, type PfcCalcInput, type PfcCalcResult } from '../calc/pfcCalc';
import { rule } from '../database/catalog';
import { docFooter, printDoc } from './printDoc';
import { esc, fig } from './report';

/** Power factor correction report: inputs and method, the power triangle
 * (before / after, to scale), the current phasors, the step chart, the bank
 * selection and the before / after table. */

const MODE: Record<PfcCalcInput['mode'], string> = {
  'kw-pf': 'Measured kW and power factor', 'kva-pf': 'Measured kVA and power factor', 'vi-pf': 'Measured voltage, current and power factor',
  bill: 'Utility bill (kWh and kvarh)', loads: 'List of loads'
};

export function pfcReportHtml(project: Project, input: PfcCalcInput, r: PfcCalcResult = calcPfc(input)): string {
  const rows: [string, string, string][] = [
    ['Active power P (kW)', String(fig.power(r.p)), String(fig.power(r.p))],
    ['Reactive power Q (kvar)', String(fig.power(r.q1)), String(fig.power(r.q2))],
    ['Apparent power S (kVA)', String(fig.power(r.s1)), String(fig.power(r.s2))],
    ['Power factor', pfText(r.pf1, r.leading1), pfText(r.pf2, r.leading2)],
    ['Phase angle φ = atan2(Q, P) (°)', String(fig.fixed(r.phi1Deg, 1)), String(fig.fixed(r.phi2Deg, 1))],
    [`Current at ${input.voltageV} V (A)`, String(fig.current(r.i1)), String(fig.current(r.i2))],
    ...(r.transformer ? [[`Transformer loading (${r.transformer.kva} kVA) (%)`, String(fig.loading(r.transformer.before)), String(fig.loading(r.transformer.after))] as [string, string, string]] : [])
  ];
  const inputs: [string, string][] = [['Input', MODE[input.mode]], ['System', `${input.voltageV} V, 3-phase, 50 Hz`], ['Target PF', String(input.targetPf)], ['Step size', `${input.stepKvar} kvar`],
    ['Harmonics', input.thdIPct !== undefined ? `Current THD ${input.thdIPct} %` : input.harmonics === 'none' ? 'No significant non-linear load' : input.harmonics === 'some' ? 'Some non-linear load (VFDs, UPS, LED)' : 'High non-linear load']];
  if (input.mode === 'loads') inputs.push(['Loads', (input.loads ?? []).map((l) => `${l.qty} × ${esc(l.name)} ${l.kw} kW PF ${l.pf}`).join('; ')]);
  const body = `<style>
  h1 { font-size: 14pt; margin: 0 0 2mm; } h2 { font-size: 10pt; margin: 4mm 0 1.5mm; color: #000; border-bottom: 0.8pt solid #000; text-transform: none; letter-spacing: 0; } .m { color: #444; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 2mm; } th, td { border: 0.3pt solid #999; padding: 1mm 1.8mm; text-align: left; } thead th { background: #f2f2f2; color: #000; } th.k { background: #f2f2f2; width: 30%; text-transform: none; letter-spacing: normal; color: #000; }
  .pfc-grid { display: grid; grid-template-columns: 1.7fr 1fr; gap: 10px; align-items: start; } svg { width: 100%; height: auto; color: #000; }
  .big { font-size: 11.5pt; font-weight: 700; } .warn { color: #000; font-weight: 700; } .keep { break-inside: avoid; } code { font-family: Menlo, Consolas, monospace; font-size: 8pt; }
  </style>
  <h1>Power factor correction${input.title ? ` — ${esc(input.title)}` : ''}</h1>
  <p class="big">Capacitor bank ${r.bankKvar ? `${r.bankKvar} kvar installed = ${r.steps} × ${r.stepKvar} kvar${r.detunedPct ? `, ${r.detunedPct} % detuned` : ''} — at this load ${r.activeSteps} step${r.activeSteps === 1 ? '' : 's'} (${r.activeKvar} kvar) switched in: PF ${pfText(r.pf1, r.leading1, 2)} → ${pfText(r.pf2, r.leading2)}` : r.leading1 ? `not applicable — the load is leading (PF ${pfText(r.pf1, true)}); capacitors cannot correct it` : 'not needed'}</p>
  ${r.bankKvar && !r.targetReached ? `<p class="warn"><b>Target ${r.targetPf} not achievable with ${r.stepKvar} kvar steps without going leading.</b>${r.suggestedStepKvar ? ` A ${r.suggestedStepKvar} kvar step would reach it (the configured step is unchanged here).` : ''}</p>` : ''}
  <h2>Input data</h2><table><tbody>${inputs.map(([k, v]) => `<tr><th class="k">${esc(k)}</th><td>${v}</td></tr>`).join('')}</tbody></table>
  <h2>Method</h2><p>${r.derivation.map((d) => `<code>${esc(d)}</code>`).join('<br>')}<br><code>Bank: next standard size in whole ${r.stepKvar} kvar steps = ${r.bankKvar} kvar installed; the relay switches whole steps — the fewest that reach the target without going leading (else the most that stay lagging): ${r.activeSteps} × ${r.stepKvar} = ${r.activeKvar} kvar → Q2 = Q1 − ${r.activeKvar} = ${fig.power(r.q2)} kvar, PF2 = P ÷ √(P² + Q2²) = ${pfText(r.pf2, r.leading2)}. All after-values below are for this switching state.</code></p>
  <div class="keep"><h2>Power triangle — before (dashed) and after (solid), to scale</h2><div class="pfc-grid"><div>${powerTriangleSvg(r, true)}</div><div>${phasorSvg(r, input.voltageV, true)}</div></div></div>
  <div class="keep"><h2>Before and after</h2><table><thead><tr><th></th><th class="n">Before</th><th class="n">After</th></tr></thead><tbody>${rows.map(([k, a, b]) => `<tr><td>${esc(k)}</td><td class="n">${a}</td><td class="n">${b}</td></tr>`).join('')}</tbody></table>
  <p>kVA released <b>${fig.power(r.releasedKva)} kVA</b> · current down <b>${fig.loading(r.currentReductionPct)} %</b> · I²R losses down <b>${fig.loading(r.lossReductionPct)} %</b>${r.lossSavedKw !== undefined ? ` (${fig.power(r.lossSavedKw)} kW)` : ''}</p></div>
  <div class="keep"><h2>Bank selection</h2><table><tbody>
    <tr><th class="k">Required</th><td>${fig.power(r.requiredKvar)} kvar</td></tr>
    <tr><th class="k">Selected (installed)</th><td>${r.bankKvar} kvar, automatic, ${r.steps} steps × ${r.stepKvar} kvar, with power factor relay (CT on the incomer)</td></tr>
    <tr><th class="k">Switched in at this load</th><td>${r.activeSteps} step${r.activeSteps === 1 ? '' : 's'} = ${r.activeKvar} kvar → PF ${r.pf2.toFixed(3)}${r.bankKvar && !r.targetReached ? ' — <span class="warn">target not reached</span>' : ''}</td></tr>
    <tr><th class="k">Detuning</th><td>${esc(r.detuneReason)}</td></tr>
    <tr><th class="k">Capacitor rated voltage</th><td>${r.capVoltageV} V</td></tr>
    <tr><th class="k">Bank current</th><td>${fig.current(r.bankCurrentA)} A</td></tr>
    <tr><th class="k">Breaker</th><td>${r.breakerA ? `${r.breakerA} A MCCB (≥ 1.43 × bank current, IEC 60831)` : '—'}</td></tr>
  </tbody></table></div>
  <h2>Other targets</h2><table><thead><tr><th class="n">Target PF</th><th class="n">Required (kvar)</th><th class="n">Standard bank (kvar)</th><th class="n">Switched in · PF achieved with ${r.stepKvar} kvar steps</th></tr></thead><tbody>${r.compare.map((c) => `<tr><td class="n">${fig.ratio(c.pf)}</td><td class="n">${fig.power(c.kvar)}</td><td class="n">${fig.plain(c.bank)}</td><td class="n">${c.activeKvar} kvar · ${fig.pf3(c.achievedPf)}${c.reached ? '' : ' <span class="warn">(not reached)</span>'}</td></tr>`).join('')}</tbody></table>
  ${r.warnings.length ? `<h2>Notes</h2><ul>${r.warnings.map((w) => `<li class="warn">${esc(w)}</li>`).join('')}</ul>` : ''}
  <p class="m">Minimum power factor required: ${rule('pfMinimum').toFixed(2)}. Detuning recommendations are indicative — confirm with a harmonic survey where VFDs, UPS or large LED loads are present.</p>`;
  return printDoc(project, { title: `${project.name} — power factor correction`, headRight: 'Power factor correction', footer: docFooter(project), body });
}
