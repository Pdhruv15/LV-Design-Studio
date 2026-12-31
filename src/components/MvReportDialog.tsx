import { useState } from 'react';
import { Modal } from './ui';
import type { Project, ReportIssueStatus } from '../types';

const STATUSES: ReportIssueStatus[] = ['For information', 'For review', 'For approval', 'For construction', 'As built'];
const FIELDS = [
  ['projectNo', 'Project no.'], ['owner', 'Client'], ['consultant', 'Consultant'], ['plotNo', 'Plot no.'], ['area', 'Area'],
  ['docNo', 'Document no.'], ['revision', 'Revision'], ['dropLimitPct', 'Voltage drop limit %'],
  ['designedBy', 'Prepared by'], ['checkedBy', 'Checked by'], ['approvedBy', 'Approved by'], ['notes', 'Extra note']
] as const;
type Key = (typeof FIELDS)[number][0] | 'issueStatus';

/** What the design report prints besides the network itself; saved in the project. */
export function MvReportDialog({ project, onClose, onApply }: { project: Project; onClose: () => void; onApply: (next: Project) => void }) {
  const { info = {}, params = {}, mvReport = {} } = project;
  const [v, setV] = useState<Record<Key, string>>(() => ({
    projectNo: info.projectNo ?? '', owner: info.owner ?? '', consultant: info.consultant ?? '', plotNo: info.plotNo ?? '', area: info.area ?? '',
    docNo: mvReport.docNo ?? '', revision: mvReport.revision ?? '0', dropLimitPct: String(mvReport.dropLimitPct ?? 3),
    designedBy: params.designedBy ?? '', checkedBy: params.checkedBy ?? '', approvedBy: params.approvedBy ?? '', notes: mvReport.notes ?? '',
    issueStatus: mvReport.issueStatus ?? 'For review'
  }));
  const set = (k: Key, value: string) => setV((cur) => ({ ...cur, [k]: value }));
  const s = (k: Key) => v[k].trim() || undefined;
  const limit = Number(v.dropLimitPct);
  const apply = () => onApply({
    ...project,
    info: { ...info, projectNo: s('projectNo'), owner: s('owner'), consultant: s('consultant'), plotNo: s('plotNo'), area: s('area') },
    params: { ...params, designedBy: s('designedBy'), checkedBy: s('checkedBy'), approvedBy: s('approvedBy') },
    mvReport: { docNo: s('docNo'), revision: s('revision'), issueStatus: v.issueStatus as ReportIssueStatus, dropLimitPct: limit, notes: s('notes') }
  });
  return (
    <Modal onClose={onClose} onSubmit={apply} label="Report details" closeOnBackdrop={false}>
      <h3>Report details</h3>
      <div className="form-kv">
        {FIELDS.map(([k, label]) => <label key={k}>{label}<input value={v[k]} onChange={(e) => set(k, e.target.value)} /></label>)}
        <label>Status<select value={v.issueStatus} onChange={(e) => set('issueStatus', e.target.value)}>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select></label>
      </div>
      <div className="modal-actions">
        <button type="button" className="chip" onClick={onClose}>Cancel</button>
        <button type="submit" className="chip primary" disabled={!(limit > 0)}>Save</button>
      </div>
    </Modal>
  );
}
