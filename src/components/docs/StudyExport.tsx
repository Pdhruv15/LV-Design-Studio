import { useState } from 'react';
import type { Project, StudyReportKind } from '../../types';
import { resultsBlocked, type CalcRun } from '../../calc/runs';
import { safeFileName, saveBinary, savePdf } from '../../util/files';
import { workbookBytes } from '../../docs/formWorkbook';
import { buildSection, buildStudyReportHtml, scopeOf, setupOf, studyInfo, type CalcData } from '../../docs/studyReport';
import type { ReportMeta } from '../../docs/reportFrame';
import { issueCounts, validateReport } from '../../docs/reportValidation';
import { buildStudyWorkbook } from '../../docs/studyWorkbook';
import { projectNumber } from '../../model/projectNumber';
import { revisionStamp } from '../../model/revisions';
import { ask } from '../ConfirmDialog';
import { ExportBar } from '../ui';

/** The export bar of a calculation page: its own study as the Study reports page makes it, from the last run, without the
 * SLD. `focus`: only this board and the boards below it, as the page shows. */
export default function StudyExport({ study, project, run, stale, focus, onStatus }: {
  study: StudyReportKind; project: Project; run?: CalcRun; stale: string[]; focus?: string | null; onStatus: (m: string) => void;
}) {
  const [busy, setBusy] = useState<'' | 'pdf' | 'xlsx'>('');
  const info = studyInfo(study);
  const noBoards = !project.boards.length;
  const blocked = noBoards ? 'No boards on the SLD yet' : resultsBlocked(run, stale);

  async function exportAs(kind: 'pdf' | 'xlsx') {
    if (!run || blocked) return;
    setBusy(kind);
    try {
      const p = run.project;
      const data: CalcData = { project: p, results: run.results, earthing: run.earthing, selectivity: run.selectivity };
      const scope = scopeOf(p, focus ? { mode: 'selected', boards: [focus], downstream: true } : { mode: 'all', boards: [], downstream: true });
      const section = buildSection(study, data, scope);
      const setup = setupOf(project);
      const meta: ReportMeta = { title: section.title, docNo: setup.docNo, projectNo: setup.projectNo || projectNumber(project) || undefined, preparedBy: setup.preparedBy, checkedBy: setup.checkedBy, approvedBy: setup.approvedBy, issueStatus: setup.issueStatus };
      const opts = { designBasis: setup.designBasis !== false, results: setup.resultsSummary !== false, data, calculatedAt: run.at, current: true };
      // Errors are never hidden: as on Study reports, exporting with any asks first.
      const ic = issueCounts(validateReport({ project: p, meta, scope, sections: [section], data, stale, designBasis: opts.designBasis, resultsSummary: opts.results }));
      if (ic.error && !(await ask(`The pre-export check found ${ic.error} error(s) and ${ic.warning} warning(s) — see Documents → Study reports → Pre-export check.\n\nExport anyway?`))) return;
      const name = safeFileName(`${project.name} - ${section.title}${focus ? ` ${focus}` : ''}`);
      const m = kind === 'pdf'
        ? await savePdf(`${name}.pdf`, buildStudyReportHtml(p, scope, [section], meta, {}, opts), { cssPages: true, selfNumbered: true }, { output: 'studyReport', project })
        : await saveBinary(`${name}.xlsx`, await workbookBytes(buildStudyWorkbook(p, scope, [section], meta)), 'Excel workbook', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { output: 'studyReport', project });
      if (m) onStatus(m);
    } catch (e) {
      onStatus(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy('');
    }
  }

  return (
    <ExportBar scope={`${focus ? `${focus} and the boards below it` : 'Whole installation'} · ${info.title}`} revision={revisionStamp(project)} blocked={blocked}>
      <button className="chip" disabled={!!blocked || !!busy} title={blocked ?? 'The result tables of this study'} onClick={() => exportAs('xlsx')}>{busy === 'xlsx' ? 'Exporting…' : 'Excel'}</button>
      <button className="chip primary" disabled={!!blocked || !!busy} title={blocked ?? `${info.title}: method, summary and tables`} onClick={() => exportAs('pdf')}>{busy === 'pdf' ? 'Exporting…' : 'Export PDF'}</button>
    </ExportBar>
  );
}
