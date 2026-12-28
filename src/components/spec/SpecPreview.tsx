import type { CSSProperties } from 'react';
import { slotText, specContents, specFields, specRevisionRows, specStamp, SPEC_PAPER_MM, type SpecDoc, type SpecPage, type SpecStyle, type SpecView } from '../../model/specDoc';
import { headingPt, STYLE_STANDARD } from '../../model/specStyle';
import { specInfoRows } from '../../docs/specReport';
import { fmtDate } from '../../util/format';
import type { Project } from '../../types';
import type { SpecTopic } from './SpecSettings';

const PREVIEW_W = 316;
const TEXT_BOOST = 1.35;
const PT_MM = 25.4 / 72;
const DEFAULT_NO_MM = 12.17; // 46 px at 96 dpi, as specReport uses when noMm is unset

const pct = (mm: number, total: number): string => `${((mm / total) * 100).toFixed(2)}%`;

export interface SpecPreviewProps {
  topic: SpecTopic;
  doc: SpecDoc;
  project: Project;
  view: SpecView;
  setup: SpecPage;
  style: SpecStyle;
}

/** Live black-and-white two-page preview of the specification's page setup and styles. */
export function SpecPreview({ topic, doc, project, view, setup, style }: SpecPreviewProps) {
  const [rawW, rawH] = SPEC_PAPER_MM[setup.paper];
  const wMm = setup.landscape ? rawH : rawW;
  const hMm = setup.landscape ? rawW : rawH;
  const scale = PREVIEW_W / wMm;
  const ptPx = (pt: number) => `${(pt * PT_MM * scale * TEXT_BOOST).toFixed(2)}px`;
  const noPx = `${((style.noMm ?? DEFAULT_NO_MM) * scale * TEXT_BOOST).toFixed(2)}px`;
  const font = style.font ? `"${style.font}", Arial, Helvetica, sans-serif` : 'Arial, Helvetica, sans-serif';
  const textPt = style.textPt ?? STYLE_STANDARD.textPt;
  const line = style.line ?? STYLE_STANDARD.line;
  const headPt = headingPt(style) ?? STYLE_STANDARD.headPt;
  const m = setup.marginsMm;

  const baseSheet: CSSProperties = {
    aspectRatio: `${wMm} / ${hMm}`,
    fontFamily: font,
    fontSize: ptPx(textPt),
    lineHeight: String(line),
    '--p-sec': ptPx(textPt + 2.5),
    '--p-head': ptPx(headPt),
    '--p-small': ptPx(textPt - 1.5),
    '--p-l2': ptPx(textPt - 1),
    '--p-hf': ptPx(8),
    '--p-h1': ptPx(18),
    '--p-cov-h1': ptPx(26),
    '--p-cov-pn': ptPx(14),
    '--p-cov-k': ptPx(9),
    '--p-cov-top': ptPx(11),
    '--p-wm': `${(84 * PT_MM * scale).toFixed(2)}px`, // to scale: its reach over the page is what matters
    '--p-no': noPx
  } as CSSProperties;

  const normalStyle: CSSProperties = {
    ...baseSheet,
    '--m-top': pct(m.top, hMm),
    '--m-right': pct(m.right, wMm),
    '--m-bottom': pct(m.bottom, hMm),
    '--m-left': pct(m.left, wMm)
  } as CSSProperties;

  const coverStyle: CSSProperties = {
    ...baseSheet,
    '--m-top': pct(18, hMm),
    '--m-right': pct(18, wMm),
    '--m-bottom': pct(18, hMm),
    '--m-left': pct(18, wMm)
  } as CSSProperties;

  const fields = new Map(specFields(project, doc).map((f) => [f.key, f.value]));
  const stamp = specStamp(doc, project);
  const grey = style.tableHead === 'grey' ? ' spx-set-p-th-grey' : '';
  const entries = setup.contents.on ? specContents(view, setup.contents.headings) : [];

  const renderSlot = (edge: 'header' | 'footer', i: number) => {
    const place = `${edge}-${['left', 'center', 'right'][i]}`;
    if (setup.logo && setup.logoPlace === place) {
      return <span key={i}><img className="spx-set-p-logo-img" src={setup.logo} alt="Logo" /></span>;
    }
    return <span key={i}>{slotText(setup[edge][i], doc, project)}</span>;
  };

  const renderHeaderFooter = (isNormal: boolean) => (
    <>
      <div className={isNormal ? 'spx-set-p-head spx-head' : 'spx-set-p-head'}>
        {setup.header.map((_, i) => renderSlot('header', i))}
      </div>
      <div className={isNormal ? 'spx-set-p-foot spx-foot' : 'spx-set-p-foot'}>
        {setup.footer.map((_, i) => renderSlot('footer', i))}
      </div>
    </>
  );

  const renderWatermark = () => (setup.watermark ? <div className="spx-set-p-wm">{setup.watermark}</div> : null);

  const renderTocList = () => (
    <div className="spx-set-p-toc">
      {entries.map((e) => (
        <div key={e.id} className={`spx-set-p-toc-row${e.level === 2 ? ' spx-set-p-toc-l2' : ''}`}>
          <span className="spx-set-p-toc-no">{e.no}</span>
          <span className="spx-set-p-toc-t">{e.title}</span>
          {setup.contents.pageNumbers && (
            <>
              <span className="spx-set-p-toc-dots" />
              <span className="spx-set-p-toc-pg">&ndash;</span>
            </>
          )}
        </div>
      ))}
    </div>
  );

  const renderInfoTable = (rows: [string, string][]) => (
    rows.length > 0 ? (
      <table className="spx-set-p-info">
        <tbody>
          {rows.map(([k, v], i) => <tr key={i}><td>{k}</td><td>{v}</td></tr>)}
        </tbody>
      </table>
    ) : null
  );

  const focusFirst = topic === 'document' || topic === 'cover';
  // Without a cover the contents print on the first page, so the second sheet is a normal page.
  const showContents = topic === 'cover' && setup.cover.on && setup.contents.on;

  const renderFirstSheet = () => {
    if (setup.cover.on) {
      const c = setup.cover;
      const sub = [fields.get('doc.number'), stamp].filter(Boolean).join(' · ');
      const coverInfo = specInfoRows(doc, project, { number: false, parties: c.parties, details: c.details });
      const revs = c.revisions ? specRevisionRows(project, doc) : [];
      const consultant = fields.get('party.consultant') ?? '';
      const status = fields.get('doc.status');
      return (
        <div className="spx-set-sheet" style={coverStyle}>
          {renderWatermark()}
          <div className="spx-set-p-cover">
            <div className="spx-set-p-cov-top">
              {c.logo && setup.logo ? <img className="spx-set-p-cov-img" src={setup.logo} alt="Logo" /> : <span />}
              <span>{consultant}</span>
            </div>
            <div className="spx-set-p-cov-mid">
              {status && <span className="spx-set-p-cov-k">{status}</span>}
              <p className="spx-set-p-cov-title">{doc.title}</p>
              <p className="spx-set-p-cov-proj">{project.name}</p>
              <span className="spx-set-p-cov-no">{sub}</span>
            </div>
            {renderInfoTable(coverInfo)}
            {revs.length > 0 && (
              <table className={`spx-set-p-tb spx-set-p-rev${grey}`}>
                <thead><tr><th>Rev</th><th>Date</th><th>Description</th><th>By</th></tr></thead>
                <tbody>
                  {revs.map((r) => (
                    <tr key={r.id}>
                      <td>{r.id}</td>
                      <td>{fmtDate(r.date)}</td>
                      <td>{r.description}</td>
                      <td>{r.by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {c.note && <div className="spx-set-p-cov-note">{c.note}</div>}
          </div>
        </div>
      );
    }
    const firstInfo = specInfoRows(doc, project);
    return (
      <div className="spx-set-sheet" style={normalStyle}>
        {renderWatermark()}
        {renderHeaderFooter(false)}
        <div className="spx-set-p-body">
          <div className="spx-set-p-first-h">
            <p className="spx-set-p-h1">{doc.title}</p>
            <span className="spx-set-p-meta">{project.name} · {stamp}</span>
          </div>
          {renderInfoTable(firstInfo)}
          {entries.length > 0 && (
            <>
              <p className="spx-set-p-sec">Contents</p>
              {renderTocList()}
            </>
          )}
        </div>
      </div>
    );
  };

  const renderSecondSheet = () => {
    if (showContents) {
      return (
        <div className="spx-set-sheet" style={normalStyle}>
          {renderWatermark()}
          {renderHeaderFooter(false)}
          <div className="spx-set-p-body">
            <p className="spx-set-p-sec">Contents</p>
            {renderTocList()}
          </div>
        </div>
      );
    }
    return (
      <div className="spx-set-sheet" style={normalStyle}>
        {renderWatermark()}
        {topic === 'page' && (
          <>
            <div className="spx-set-p-guides" aria-hidden="true" />
            <span className="spx-set-p-dim spx-set-p-dim-t" aria-hidden="true">{m.top}</span>
            <span className="spx-set-p-dim spx-set-p-dim-r" aria-hidden="true">{m.right}</span>
            <span className="spx-set-p-dim spx-set-p-dim-b" aria-hidden="true">{m.bottom}</span>
            <span className="spx-set-p-dim spx-set-p-dim-l" aria-hidden="true">{m.left}</span>
          </>
        )}
        {renderHeaderFooter(true)}
        <div className="spx-set-p-body">
          {style.title === 'capitals-line'
            ? <p className="spx-set-p-sec spx-set-p-cap"><span>4</span><span>LV switchboards</span></p>
            : <p className="spx-set-p-sec">4 LV switchboards</p>}
          <div className="spx-set-p-h"><span>4.1</span><span>General</span></div>
          <div className="spx-set-p-cl"><span>4.1.1</span><span>Every device shall be labelled with its circuit reference, and live parts shall be guarded when a door is open.</span></div>
          <div className="spx-set-p-cl"><span>4.1.2</span><span>Busbars shall be high-conductivity copper, colour coded and rated for the prospective fault current.</span></div>
          <table className={`spx-set-p-tb${grey}`}>
            <thead><tr><th>Item</th><th>Required</th></tr></thead>
            <tbody>
              <tr><td>System voltage</td><td>415 V</td></tr>
              <tr><td>Frequency</td><td>50 Hz</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <aside className="spx-set-prev" aria-label="Page preview">
      <div className="spx-set-sheets">
        <div className={`spx-set-sheet-wrap ${focusFirst ? 'spx-set-sheet-main spx-set-sheet-focus' : 'spx-set-sheet-sub'}`}>
          <span className="spx-set-sheet-cap">{setup.cover.on ? 'Cover' : 'First page'}</span>
          {renderFirstSheet()}
        </div>
        <div className={`spx-set-sheet-wrap ${!focusFirst ? 'spx-set-sheet-main spx-set-sheet-focus' : 'spx-set-sheet-sub'}`}>
          <span className="spx-set-sheet-cap">{showContents ? 'Contents' : 'Normal page'}</span>
          {renderSecondSheet()}
        </div>
      </div>
      <span className="spx-set-prev-foot">
        {setup.paper} {setup.landscape ? 'landscape' : 'portrait'} · Margins {m.top} / {m.right} / {m.bottom} / {m.left} mm · Text drawn larger than it prints
      </span>
    </aside>
  );
}
