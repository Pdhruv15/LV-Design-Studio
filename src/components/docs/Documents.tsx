import { ask } from '../ConfirmDialog';
import { useMemo, useState } from 'react';
import { statusOfText } from '../../calc/statusText';
import type { Project } from '../../types';
import { cableSchedule, csvRows, equipmentSchedule, type Schedule } from '../../docs/schedules';
import { buildReportHtml, calcReportData } from '../../docs/calcReport';
import { issueCounts, validateReport } from '../../docs/reportValidation';
import { scheduleHtml } from '../../docs/sheetPdf';
import { saveCsv, savePdf, safeFileName } from '../../util/files';
import { ExportBar, FocusChip, Page } from '../ui';
import { revisionStamp } from '../../model/revisions';
import { PaperPreview } from '../PaperPreview';
import { subtree } from '../../calc/pfc';

function ScheduleTable({ schedule }: { schedule: Schedule }) {
  const cls = (v: unknown) => statusOfText(v);
  return (
    <div className="table-scroll">
      <table className="schedule">
        <thead>
          <tr>{schedule.headers.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {schedule.rows.map((r, i) => (
            <tr key={i} className={schedule.totalRows?.includes(i) ? 'total' : ''}>
              {r.map((c, j) => <td key={j} className={cls(c)}>{String(c)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Status = (msg: string) => void;

/** The export bar of a schedule. `blocked`: why it cannot be exported now (not calculated, or out of date), in words. */
function ScheduleExport({ name, schedule, onStatus, project, output, scope, blocked }: { name: string; schedule: Schedule; onStatus: Status; project: Project; output: 'cableSchedule' | 'equipmentSchedule'; scope: string; blocked?: string }) {
  return (
    <ExportBar scope={scope} revision={revisionStamp(project)} blocked={blocked}>
      <button className="chip" disabled={!!blocked} title={blocked} onClick={async () => { const m = await saveCsv(name, schedule.headers, csvRows(schedule), { output, project }); if (m) onStatus(m); }}>
        Export CSV (Excel)
      </button>
      <button className="chip primary" disabled={!!blocked} title={blocked} onClick={async () => { const m = await savePdf(`${safeFileName(name)}.pdf`, scheduleHtml(project, schedule, name), { pageSize: 'A4', landscape: true, cssPages: true }, { output, project }); if (m) onStatus(m); }}>
        Export PDF
      </button>
    </ExportBar>
  );
}

export function CableScheduleView({ project, onStatus, focus, onClearFocus, blocked }: { project: Project; blocked?: string; onStatus: Status; focus?: string | null; onClearFocus?: () => void }) {
  const schedule = useMemo(() => {
    const s = cableSchedule(project);
    if (!focus) return s;
    const ids = subtree(project, focus);
    return { ...s, rows: s.rows.filter((r) => ids.has(String(r[1]))) };
  }, [project, focus]);
  return (
    <Page title="Cable schedule" actions={<FocusChip id={focus} onClear={onClearFocus} />}>
      <ScheduleExport output="cableSchedule" project={project} name={`${project.name} cable schedule${focus ? ` ${focus}` : ''}`} scope={focus ? `${focus} and the boards below it` : 'Every cable in the installation'} schedule={schedule} onStatus={onStatus} blocked={blocked} />
      <ScheduleTable schedule={schedule} />
    </Page>
  );
}

export function EquipmentScheduleView({ project, onStatus, blocked }: { project: Project; blocked?: string; onStatus: Status }) {
  const schedule = useMemo(() => equipmentSchedule(project), [project]);
  return (
    <Page
      title="Equipment schedule"
      intro="Transformers and boards. Edit board equipment data in the board's properties panel (select the board in the diagram)."
    >
      <ScheduleExport output="equipmentSchedule" project={project} name={`${project.name} equipment schedule`} scope="Transformers and boards of the whole installation" schedule={schedule} onStatus={onStatus} blocked={blocked} />
      <ScheduleTable schedule={schedule} />
    </Page>
  );
}

export function ReportView({ project, onStatus, stale = false, docNo, onDocNo }: { project: Project; onStatus: Status; stale?: boolean; onRun?: () => void;
  /** The live document number (the report itself may show the last calculated project). */ docNo?: string; onDocNo?: (v: string) => void }) {
  // The calculation and its sections come from `project` itself: typing the document number rewrites only page 1.
  const html = useMemo(() => buildReportHtml({ ...project, calcReportDocNo: docNo }, project), [project, docNo]);
  const [busy, setBusy] = useState(false);
  // The same pre-export check as the study reports. Its document-data warnings are left out:
  // this report has no cover, and blank prepared / checked / approved are left for signing.
  const issues = useMemo(() => {
    const { data, scope, sections } = calcReportData(project);
    const prm = project.params ?? {};
    return validateReport({ project, meta: { title: 'Calculation report', docNo, preparedBy: prm.designedBy, checkedBy: prm.checkedBy, approvedBy: prm.approvedBy }, scope, sections, data, stale: [], designBasis: false, resultsSummary: false })
      .filter((x) => x.area !== 'Project data');
  }, [project, docNo]);
  const ic = issueCounts(issues);
  async function exportPdf() {
    if (ic.error && !(await ask(`The pre-export check found ${ic.error} error(s) and ${ic.warning} warning(s) — listed above the preview.\n\nExport anyway?`))) return;
    setBusy(true);
    try {
      // Landscape and the document's own header / page numbers (CSS @page boxes), as the BOQ.
      const m = await savePdf(`${safeFileName(project.name)}-calculation-report.pdf`, html, { pageSize: 'A4', landscape: true, cssPages: true, selfNumbered: true }, { output: 'calcReport', project });
      if (m) onStatus(m);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page
      title="Calculation report"
      intro="Results summary and design basis, then load assessment, transformer and generator sizing, cable and breaker sizing, load flow and voltage drop, short circuit, earth fault loop, discrimination, power factor correction, the cable schedule, and assumptions — the same sections and figures as the study reports, A4 landscape, black and white. Prepared / checked / approved come from Parameters; blank ones are left for signing."
    >
      <ExportBar scope="Whole installation · every section of the calculation report" revision={revisionStamp(project)}
        blocked={stale ? 'Run the calculations first (F5): the report would show out-of-date results.' : undefined}
        lead={onDocNo && <input className="chip" value={docNo ?? ''} placeholder="Doc no." aria-label="Document number" onChange={(e) => onDocNo(e.target.value)} />}>
        <button className="chip primary" disabled={busy || stale} onClick={exportPdf}>{busy ? 'Exporting…' : 'Export PDF'}</button>
      </ExportBar>
      <details className="card" open={ic.error > 0}>
        <summary>Pre-export check — {issues.length ? `${ic.error} error(s), ${ic.warning} warning(s), ${ic.info} note(s)` : 'no issues found'}</summary>
        {issues.length > 0 && <table className="schedule"><thead><tr><th>Level</th><th>Area</th><th>Issue</th></tr></thead><tbody>
          {issues.map((x, i) => <tr key={i}><td className={x.level === 'error' ? 'bad' : x.level === 'warning' ? 'warn' : 'm'}>{x.level.toUpperCase()}</td><td>{x.area}</td><td>{x.message}</td></tr>)}
        </tbody></table>}
      </details>
      <PaperPreview title="Report preview" html={html} />
    </Page>
  );
}
