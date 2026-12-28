import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import {
  AlignJustify, AlignLeft, ArrowDown, ArrowUp, Bold, Braces, Cable, ClipboardCheck, ClipboardPaste, Copy, FilePlus2, FileSpreadsheet, FileText, FileType, FolderOpen, Heading1, Heading2, Italic, List, ListOrdered, Paintbrush, RemoveFormatting,
  BookmarkPlus, BookOpen, ChevronDown, ChevronRight, Link, Link2, Cloud, Highlighter as MarkIcon, ListChecks, SlidersHorizontal, Stamp, Strikethrough, Triangle, Type, Undo as WithdrawIcon, LibraryBig, Save, Columns3, Image as ImageIcon, Rows3, Table as TableIcon, ImageMinus, ImagePlus, IndentDecrease, IndentIncrease, ListPlus, Paperclip, SeparatorHorizontal, TableOfContents, Pencil, Pilcrow, Plus, RotateCcw, Scissors, Search, StickyNote, Trash2, Underline, Undo2, Zap
} from 'lucide-react';
import type { Project } from '../../types';
import {
  addClause, addDetail, addSection, fieldUses, indentClause, lineText, maxLevel, missingText, withAppendix, moveClause, moveSection, removeClause, removeDetail, removeSection, slotText, specFields, specRevisionRows, specSetup, specView, withClause, withContents, withCover, withDetail,
  withInfo, withSectionIncluded, withSectionTitle, withSetup, withTitle, fieldKeys, captionText, SPEC_PARTIES, SPEC_SETUP, type SpecBlock, type SpecClause, type SpecDoc, type SpecKind, type SpecLine, type SpecLogoPlace, type SpecMargins, type SpecMark, type SpecPaper, type SpecParam, type SpecRun, type SpecSchedule, type SpecSetup, type SpecSlots, type SpecStyle
} from '../../model/specDoc';
import { fontsHere, headingPt, loadOfficeStyle, sameStyle, saveOfficeStyle, setStyle, specStyle, withStyle, STYLE_STANDARD } from '../../model/specStyle';
import { addParam, fieldClauses, paramNameError, removeParam, withParam, PARAM_NAMES, PROJECT_PARAMS } from '../../model/specParams';
import { refKey, refTarget, refUses, usedIds } from '../../model/specRefs';
import { cleanMarks, clearFormat, formatOf, hasMark, moveMarks, replaceRange, toggleMark, withFormat, type ClauseFormat, type MarkKey, type TextRange } from '../../model/specFormat';
import { findInSpec, replaceHits, type SpecHit } from '../../model/specSearch';
import { starterSpec } from '../../model/specStarter';
import { addCol, addRow, deleteCol, deleteRow, imageFromDataUrl, setCell, tableFromSheet, tableFromText, tableSize, IMAGE_MAX_BYTES } from '../../model/specBlocks';
import { Big, Group, Icons, IconTool, PageRibbon, RIBBON_CSS, Rows, Small } from '../pageRibbon';
import { buildSpecHtml, specPdfPage } from '../../docs/specReport';
import { safeFileName, saveBinary, savePdf, saveText } from '../../util/files';
import { groupOf, specGroups, type SpecGroupId } from '../../model/specGroups';
import { picksBoards, scheduleRows, typedTable, SCHEDULE_NAMES } from '../../model/specSchedules';
import { linkFields, linkSuggestions } from '../../model/specLink';
import { specCheck, type CheckItem, type CheckKind } from '../../model/specCheck';
import { applyMatch, matchProject, type MatchKey, type MatchRow } from '../../model/specScope';
import { changeRows, changedSinceIssue, issueRevision, marksOf, nextRevisionId, revisionIdError, specChanges, withdrawLast, withMarks } from '../../model/specRevisions';
import { fmtDate } from '../../util/format';
import {
  applyTemplate, loadTemplates, removeTemplate, saveTemplates, specFileText, specFromFileText, templateNameError, templateOf, templateSummary, withTemplate,
  SPEC_FILE_EXT, TEMPLATE_KINDS, TEMPLATE_MAX_CHARS, type SpecTemplate, type SpecTemplateKind
} from '../../model/specTemplates';

/** Specification: the project specification as sections of numbered clauses whose values come from the project.
 * It has the section list, the page with clause editing, the File, Home, Specification, Insert and Review tabs of the ribbon (Specification: document information, parties, page setup, header, footer, logo and watermark), and export to Word and PDF; the clause library and the office template follow (docs/notes/Future development, Specification writer). */

const CSS = `${RIBBON_CSS}
.spx { display: flex; flex-direction: column; gap: 12px; color: var(--tx); min-width: 0; padding: var(--space-3) var(--gutter); }
.spx h3 { margin: 0; font-size: 18px; }
.spx-note { font-size: 12px; color: var(--mut); margin: 0; }
.spx-strip { display: flex; flex-wrap: wrap; gap: 8px 20px; border: 1px solid var(--line); border-radius: 6px; background: var(--p2); padding: 10px 12px; font-size: 12px; color: var(--mut); }
.spx-strip b { color: var(--tx); font-weight: 600; }
.spx-strip .bad { color: var(--bad); font-weight: 600; }
.spx-cols { display: grid; grid-template-columns: minmax(220px, 280px) minmax(0, 1fr) minmax(220px, 280px); gap: 14px; align-items: start; }
@media (max-width: 1100px) { .spx-cols { grid-template-columns: 1fr; } }
.spx-card { border: 1px solid var(--line); border-radius: 9px; background: var(--panel); padding: 14px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.spx-card h4 { margin: 0; font-size: 13px; }
.spx-sec { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 8px; border-radius: 6px; font-size: 12.5px; color: var(--mut); cursor: pointer; }
.spx-sec.on { background: var(--p2); }
.spx-sec.in { color: var(--tx); }
.spx-sec.on .spx-sec-t { font-weight: 600; }
.spx-sec input { width: 16px; height: 16px; accent-color: var(--acc); flex: none; }
.spx-sec button { flex: 1; min-width: 0; text-align: left; border: 0; background: transparent; color: inherit; font: inherit; padding: 6px 0; cursor: pointer; display: flex; gap: 8px; }
.spx-sec-n { width: 20px; color: var(--mut); flex: none; }
.spx-secs { gap: 0; position: sticky; top: 0; max-height: calc(100vh - 150px); overflow-y: auto; }
@media (max-width: 1100px) { .spx-secs { position: static; max-height: none; } }
.spx-tabs { display: flex; flex: none; margin: -14px -14px 12px; border-bottom: 1px solid var(--line); }
.spx-tabs button { flex: 1; height: 40px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--mut); font: inherit; font-size: 12.5px; cursor: pointer; }
.spx-tabs button[aria-selected="true"] { color: var(--tx); font-weight: 600; border-bottom-color: var(--acc); }
.spx-secs .spx-note { margin-top: 10px; }
.spx-find { box-sizing: border-box; width: 100%; height: 32px; flex: none; padding: 0 10px; margin-bottom: 10px; border: 1px solid var(--field-line); border-radius: 6px; background: var(--p2); color: var(--tx); font: inherit; font-size: 12.5px; }
.spx-grp { border-top: 1px solid var(--line); flex: none; } .spx-grp.open { padding-bottom: 8px; } .spx-grp .spx-sec { margin-left: 8px; }
.spx-grp-h { width: 100%; min-height: 38px; display: flex; align-items: center; gap: 8px; padding: 0 6px; border: 0; background: transparent; color: var(--tx); font: inherit; font-size: 12.5px; text-align: left; cursor: pointer; }
.spx-grp-h svg, .spx-grp-c { color: var(--mut); flex: none; } .spx-grp-c { font-size: 11px; font-weight: 400; } .spx-grp-n { flex: 1; min-width: 0; } .spx-grp.open .spx-grp-n { font-weight: 600; }
.spx-grp-b { min-width: 18px; height: 18px; box-sizing: border-box; padding: 0 5px; border-radius: 9px; background: var(--bad); color: var(--panel); font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; flex: none; }
.spx-pn { display: flex; justify-content: space-between; gap: 12px; border-top: 1px solid; padding-top: 8px; margin-top: 14px; opacity: .75; }
.spx-pn button { border: 0; padding: 4px 0; background: transparent; color: inherit; font: inherit; font-size: 12px; cursor: pointer; } .spx-pn button:hover { text-decoration: underline; }
.spx-paper { background: #fff; color: #1a1a1a; border: 1px solid var(--line); padding: 40px 48px; font-family: var(--spx-font, Arial, Helvetica, sans-serif); font-size: var(--spx-text, 13px); line-height: var(--spx-line, 1.55); display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.spx-head { display: flex; justify-content: space-between; gap: 12px; border-bottom: 2px solid #1a1a1a; padding-bottom: 6px; font-size: 11px; }
.spx-paper h5 { margin: 6px 0 2px; font-size: var(--spx-sec, 17px); }
.spx-line { display: grid; grid-template-columns: var(--spx-no, 52px) 1fr; gap: 6px; padding: 3px 4px; border-radius: 3px; cursor: text; border: 1px solid transparent; }
.spx-line.h { font-weight: 700; font-size: var(--spx-head, 13.5px); margin-top: 6px; }
.spx-line.n { font-style: italic; color: #444; }
.spx-line.l1 { margin-left: var(--spx-no, 52px); grid-template-columns: 30px 1fr; } .spx-line.l2 { margin-left: calc(var(--spx-no, 52px) + 30px); grid-template-columns: 30px 1fr; }
.spx-line.h.l1 { margin-left: 0; grid-template-columns: var(--spx-no, 52px) 1fr; font-size: var(--spx-head1, 13px); }
.spx-line.brk { margin-top: 22px; position: relative; }
.spx-line.brk::before { content: "Page break"; position: absolute; left: 0; right: 0; top: -18px; border-top: 1px dashed #999; font-size: 10px; font-weight: 400; font-style: normal; color: #666; text-align: center; }
.spx-line.blk { display: block; margin-left: var(--spx-no, 52px); cursor: pointer; }
.spx-cap { font-size: var(--spx-small, 12px); font-weight: 700; margin: 2px 0 4px; }
.spx-tb { border-collapse: collapse; width: 100%; font-size: var(--spx-small, 12px); } .spx-tb th, .spx-tb td { border: 1px solid currentColor; padding: 3px 6px; text-align: left; vertical-align: top; }
.spx-tb-w { overflow-x: auto; }
.spx-live { font-weight: 400; font-size: 11px; border: 1px solid currentColor; border-radius: 3px; padding: 0 6px; } .spx-cap .spx-live { margin-left: 8px; }
.spx-boards { display: flex; flex-wrap: wrap; gap: 4px 14px; max-height: 160px; overflow-y: auto; margin-top: 6px; font-size: 12px; } .spx-boards label { display: flex; gap: 6px; align-items: center; cursor: pointer; }
.spx-blk-tools button[aria-pressed="true"] { font-weight: 700; }
.spx-tb input, .spx-capin { box-sizing: border-box; width: 100%; border: 0; padding: 2px 0; font: inherit; color: inherit; background: transparent; }
.spx-tb input:focus, .spx-capin:focus { outline: 2px solid var(--acc); outline-offset: 1px; }
.spx-capin { border-bottom: 1px dashed currentColor; margin-bottom: 6px; font-weight: 700; }
.spx-blk-tools { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 6px; font-size: 11.5px; }
.spx-blk-tools button, .spx-blk-tools select { height: 28px; padding: 0 8px; border: 1px solid currentColor; border-radius: 4px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.spx-blk-tools button:disabled { opacity: .45; cursor: default; }
.spx-line.rvc { background: rgba(0, 0, 0, .1); position: relative; padding-right: 34px; }
.spx-line.rvc::after { content: "△" attr(data-rev); position: absolute; right: 4px; top: 2px; font-size: 10px; font-weight: 700; font-style: normal; }
.spx-revs { border-collapse: collapse; width: 100%; font-size: 12.5px; } .spx-revs th, .spx-revs td { border: 1px solid var(--line); padding: 6px 8px; text-align: left; vertical-align: top; }
.spx-revs th { color: var(--mut); font-weight: 600; } .spx-revs tr.go { cursor: pointer; } .spx-revs tr.go:hover td { background: var(--p2); }
.prb-big[aria-pressed="true"] { outline: 1px solid var(--acc); }
.spx-link { border: 0; padding: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; text-align: left; } .spx-link:hover { text-decoration: underline; }
.spx-fix { height: 26px; padding: 0 8px; border: 1px solid var(--line-strong); border-radius: 4px; background: transparent; color: inherit; font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }
.spx-tpl { display: grid; grid-template-columns: minmax(0, 1fr) auto 36px; gap: 10px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line); font-size: 12.5px; }
.spx-tpl button { height: 34px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); font: inherit; font-size: 12px; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.spx-pic { display: block; max-width: 100%; height: auto; }
.spx-line.sel { border-color: #b8860b; background: #fffbea; }
.spx-line textarea { box-sizing: border-box; width: 100%; min-height: 64px; border: 1px solid #999; padding: 4px 6px; font: inherit; font-weight: 400; font-style: normal; color: #1a1a1a; background: #fff; resize: vertical; }
.spx-f { background: #fff2cc; border-bottom: 1px solid #b8860b; padding: 0 3px; }
.spx-r { background: #e8f5e9; border-bottom: 1px dotted #2e7d32; padding: 0 3px; }
.spx-m { background: #fde2e0; border-bottom: 1px solid #b42318; padding: 0 3px; color: #7a1410; font-weight: 700; }
.spx-off { color: #7a1410; font-size: 12px; }
.spx-field { display: grid; grid-template-columns: 1fr auto; gap: 8px; font-size: 12.5px; min-height: 26px; align-items: center; color: var(--mut); }
.spx-field b { color: var(--tx); font-weight: 400; }
.spx-field .bad { color: var(--bad); font-weight: 600; }
.spx-foot { display: flex; justify-content: space-between; gap: 12px; border-top: 1px solid #1a1a1a; padding-top: 6px; margin-top: 14px; font-size: 11px; }
.spx-head span, .spx-foot span { flex: 1; } .spx-head span:nth-child(2), .spx-foot span:nth-child(2) { text-align: center; } .spx-head span:nth-child(3), .spx-foot span:nth-child(3) { text-align: right; }
.spx-setup { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; align-items: start; }
.spx-form { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 10px 12px; align-items: center; font-size: 12.5px; }
.spx-form label { color: var(--mut); }
.spx-form input, .spx-form select, .spx-det input { box-sizing: border-box; width: 100%; height: 36px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); font: inherit; font-size: 12.5px; }
.spx-det { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) 36px; gap: 8px; align-items: center; }
.spx-det button { width: 36px; height: 36px; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); display: flex; align-items: center; justify-content: center; cursor: pointer; }
.spx-key { grid-column: 1 / -1; font-size: 11px; color: var(--mut); margin-top: -4px; }
.spx-tick { display: flex; align-items: center; gap: 10px; min-height: 30px; font-size: 12.5px; }
.spx-tick input { width: 16px; height: 16px; accent-color: var(--acc); flex: none; }
.spx-sub { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 12px; padding-left: 26px; }
.spx-three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.spx-four { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.spx-logo { max-height: 40px; max-width: 160px; background: #fff; padding: 4px; border-radius: 4px; }
.spx-insert { box-sizing: border-box; height: 40px; max-width: 220px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); font: inherit; font-size: 12.5px; }
.spx-line.j > span:last-child, .spx-line.j .spx-prev { text-align: justify; }
.spx-prev { margin-top: 4px; font-size: 12.5px; opacity: .85; }
.spx-hit { background: rgba(0, 0, 0, .14); color: inherit; border-radius: 2px; }
.spx-hit.cur { background: rgba(0, 0, 0, .28); outline: 1px solid rgba(0, 0, 0, .55); }
.spx-find-row { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; }
.spx-side { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.spx-lib .spx-find { margin-bottom: 2px; }
.spx-lib-list { display: flex; flex-direction: column; max-height: 420px; overflow-y: auto; }
.spx-lib-row { padding: 7px 0; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 4px; }
.spx-lib-row:first-child { border-top: 0; padding-top: 2px; }
.spx-lib-top { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: start; }
.spx-lib-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.spx-lib-name { border: 0; padding: 0; background: transparent; color: var(--tx); font: inherit; font-size: 12.5px; text-align: left; cursor: pointer; word-break: break-word; }
.spx-lib-name:hover b { text-decoration: underline; }
.spx-lib-prev { margin: 2px 0 0; padding: 6px 8px; border-left: 2px solid var(--line); background: var(--p2); border-radius: 4px; font-size: 11.5px; color: var(--tx); display: flex; flex-direction: column; gap: 3px; word-break: break-word; }
.spx-lib-foot { border-top: 1px solid var(--line); padding-top: 8px; display: flex; }
.spx-lib-foot button { width: 100%; height: 32px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); font: inherit; font-size: 12px; cursor: pointer; }
.spx-lib-foot button:disabled { opacity: .45; cursor: default; }
.spx-comp-row { grid-template-columns: auto 200px auto minmax(0, 1fr); max-width: 900px; }
@media (max-width: 720px) { .spx-comp-row { grid-template-columns: 1fr; } }
.spx-comp-cols { columns: 4 260px; column-gap: 18px; }
.spx-comp-grp { break-inside: avoid; margin-bottom: 10px; }
.spx-comp-gh { font-size: 12px; font-weight: 600; margin-bottom: 2px; }
.spx-comp-c { font-size: 11px; color: var(--mut); white-space: nowrap; }
.spx-ref-list { display: flex; flex-direction: column; flex: 0 1 auto; min-height: 150px; max-height: 430px; overflow-y: auto; border: 1px solid var(--line); border-radius: 6px; background: var(--p2); }
.spx-ref-list .spx-note { padding: 8px 10px; }
.spx-ref-row { display: flex; flex: none; gap: 8px; align-items: baseline; width: 100%; border: 0; border-top: 1px solid var(--line); padding: 6px 10px; background: transparent; color: var(--tx); font: inherit; font-size: 12.5px; text-align: left; cursor: pointer; }
.spx-ref-row:first-child { border-top: 0; }
.spx-ref-row:hover { background: var(--panel); }
.spx-ref-row.on { background: var(--panel); outline: 1px solid var(--acc); outline-offset: -1px; }
.spx-ref-row b { flex: none; min-width: 46px; }
.spx-ref-row span { min-width: 0; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.4; color: var(--mut); }
.spx-secs .spx-ref-note { flex: none; margin: 0 0 8px; }
.spx-ref-go { flex: none; gap: 8px; border-top: 0; padding: 0 0 10px; }
.spx-ref-go button { flex: 1 1 auto; width: auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .spx-ref-go button:last-child { flex: none; }
.spx-par-cols { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 36px; align-items: start; }
@media (max-width: 1100px) { .spx-par-cols { grid-template-columns: 1fr; } }
.spx-par-col { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.spx-par h5 { margin: 0; font-size: 12.5px; color: var(--tx); }
.spx-par-tb { border-collapse: collapse; width: 100%; min-width: 0; font-size: 12.5px; }
.spx-par-tb th, .spx-par-tb td { border-bottom: 1px solid var(--line); padding: 6px 8px 6px 0; text-align: left; vertical-align: middle; }
.spx-par-tb th:last-child, .spx-par-tb td:last-child { padding-right: 0; }
.spx-par-tb th { color: var(--mut); font-weight: 600; font-size: 11.5px; }
.spx-par-tb .spx-par-num { text-align: right; color: var(--mut); width: 52px; padding-right: 10px; }
.spx-par-tb th:empty { width: 32px; }
.spx-par-bad { color: var(--bad); font-weight: 600; }
.spx-par-tb input { box-sizing: border-box; width: 100%; height: 32px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); font: inherit; font-size: 12.5px; }
.spx-par-tb input.spx-par-empty { border-color: var(--bad); }
.spx-par-val { width: 110px; }
.spx-par-unit { width: 76px; }
.spx-par-rm { width: 32px; height: 32px; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); display: flex; align-items: center; justify-content: center; cursor: pointer; }
.spx-sty-cols { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 36px; align-items: start; }
@media (max-width: 1100px) { .spx-sty-cols { grid-template-columns: 1fr; } }
.spx-sty-col { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.spx-sty-sample { padding: 24px 28px; }
.spx-sty-sample .spx-line { cursor: default; } .spx-sty-sample .spx-tb th, .spx-paper.spx-sty-th .spx-tb th { color: inherit; }
.spx-paper.spx-sty-cap h5 { text-transform: uppercase; letter-spacing: .03em; border-bottom: 1px solid currentColor; padding-bottom: 5px; margin-bottom: 8px; }
.spx-paper h5.spx-sty-sn { display: grid; grid-template-columns: var(--spx-no, 52px) 1fr; gap: 6px; padding-left: 4px; }
.spx-paper.spx-sty-th .spx-tb th { background: color-mix(in srgb, currentColor 15%, transparent); }
`;

type Tab = 'file' | 'home' | 'setup' | 'insert' | 'review';
const LOGO_PLACES: [SpecLogoPlace, string][] = [['none', 'Not shown'], ['header-left', 'Header, left'], ['header-right', 'Header, right'], ['footer-left', 'Footer, left'], ['footer-right', 'Footer, right']];
const LOGO_MAX = 400_000; // bytes: the logo is kept in the project file
const SIDES = ['left', 'centre', 'right'] as const;
const MARGINS: (keyof SpecMargins)[] = ['top', 'right', 'bottom', 'left'];
const STYLE_TEXT_PTS = [9, 9.5, 10, 10.5, 11, 12] as const;
const STYLE_LINES = [1.2, 1.3, 1.4, 1.45, 1.5, 1.6, 1.8, 2] as const;
const STYLE_HEAD_PTS = [10, 10.5, 11, 12, 13] as const;
const STYLE_NO_MMS = [12, 14, 15, 16, 18, 20, 25] as const;
const numOptions = (list: readonly number[], cur: number | undefined): number[] =>
  cur === undefined || list.includes(cur) ? [...list] : [...list, cur].sort((a, b) => a - b);
const PX_PER_PT = 13 / 10.5, PX_PER_MM = 52 / 12.17;
const px = (v: number) => `${Number(v.toFixed(1))}px`;

/** Style attribute and classes for every `.spx-paper` box; adds nothing when no style is set. */
function paperStyle(s: SpecStyle): { className: string; style?: CSSProperties } {
  const vars: Record<string, string> = {};
  if (s.font) vars['--spx-font'] = `"${s.font}", Arial, Helvetica, sans-serif`;
  if (s.textPt !== undefined) {
    vars['--spx-text'] = px(s.textPt * PX_PER_PT);
    vars['--spx-sec'] = px((s.textPt + 2.5) * PX_PER_PT);
    vars['--spx-small'] = px((s.textPt - 1.5) * PX_PER_PT);
  }
  if (s.line !== undefined) vars['--spx-line'] = String(s.line);
  const head = headingPt(s);
  if (head !== undefined) {
    vars['--spx-head'] = px(head * PX_PER_PT);
    vars['--spx-head1'] = px((head - 0.5) * PX_PER_PT);
  }
  if (s.noMm !== undefined) vars['--spx-no'] = px(s.noMm * PX_PER_MM);
  const cls = `spx-paper${s.title === 'capitals-line' ? ' spx-sty-cap' : ''}${s.tableHead === 'grey' ? ' spx-sty-th' : ''}`;
  return Object.keys(vars).length ? { className: cls, style: vars as CSSProperties } : { className: cls };
}

/** A text box that saves when left (or on Enter), so one change is one undo step. */
function Entry({ label, value, placeholder, onSave, type, list, className }: { label: string; value: string; placeholder?: string; onSave: (v: string) => boolean | void; type?: 'number'; list?: string; className?: string }) {
  return <input key={value} type={type ?? 'text'} aria-label={label} defaultValue={value} placeholder={placeholder} list={list} className={className} {...(type === 'number' ? { min: 5, max: 60, step: 1 } : {})}
    onBlur={(e) => { if (e.currentTarget.value !== value && onSave(e.currentTarget.value) === false) e.currentTarget.value = value; }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}
const KIND_CLASS: Record<SpecKind, string> = { heading: 'h', clause: '', note: 'n', table: 'blk', image: 'blk' };
const FIELD_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
/** Ribbon buttons that work on the edit box: a press leaves the cursor in it, so unsaved typing stays there and goes in
 * with the change, in one undo step. */
const KEEP_EDIT = new Set(['Bold', 'Italic', 'Underline', 'Align left', 'Justify', 'Clear format', 'Cut', 'Copy', 'Copy format', 'Bullets']);

const wrapStyle = (node: ReactNode, s: { b?: true; i?: true; u?: true }): ReactNode => {
  let out = node;
  if (s.u) out = <u>{out}</u>;
  if (s.i) out = <i>{out}</i>;
  if (s.b) out = <b>{out}</b>;
  return out;
};
const renderFieldRun = (r: Extract<SpecRun, { field: string }>, key: string | number): ReactNode => (
  r.value !== undefined
    ? <span key={key} className={r.ref ? 'spx-r' : 'spx-f'} title={r.ref ? 'Reference: follows the clause number' : `Project value: ${r.label}`}>{wrapStyle(r.value, r)}</span>
    : <span key={key} className="spx-m" title={r.ref ? 'The clause it refers to was deleted or is not included' : `The project has no value for: ${r.label}`}>{missingText(r)}</span>
);
const renderRuns = (runs: SpecRun[]): ReactNode => runs.map((r, i) => (
  'text' in r ? <span key={i}>{wrapStyle(r.text, r)}</span> : renderFieldRun(r, i)
));
const renderTextSpan = (text: string, from: number, to: number, marks: SpecMark[] | undefined, keyPrefix: string): ReactNode[] => {
  if (to <= from) return [];
  if (!marks?.length) return [<span key={keyPrefix}>{text.slice(from, to)}</span>];
  const out: ReactNode[] = [];
  let pos = from, idx = 0;
  for (const m of marks) {
    if (m.end <= pos) continue;
    if (m.start >= to) break;
    if (m.start > pos) { out.push(<span key={`${keyPrefix}-${idx++}`}>{text.slice(pos, m.start)}</span>); pos = m.start; }
    const end = Math.min(to, m.end);
    out.push(<span key={`${keyPrefix}-${idx++}`}>{wrapStyle(text.slice(pos, end), m)}</span>);
    pos = end;
    if (pos >= to) return out;
  }
  if (pos < to) out.push(<span key={`${keyPrefix}-${idx++}`}>{text.slice(pos, to)}</span>);
  return out;
};
const renderHitsInText = (text: string, from: number, to: number, marks: SpecMark[] | undefined, hitsIn: { start: number; end: number; cur: boolean }[], keyPrefix: string): ReactNode[] => {
  const out: ReactNode[] = [];
  let pos = from, idx = 0;
  for (const h of hitsIn) {
    if (h.end <= pos || h.start >= to) continue;
    const hs = Math.max(pos, h.start), he = Math.min(to, h.end);
    if (hs > pos) out.push(...renderTextSpan(text, pos, hs, marks, `${keyPrefix}p${idx++}`));
    out.push(<mark key={`${keyPrefix}h${idx++}`} className={h.cur ? 'spx-hit cur' : 'spx-hit'}>{renderTextSpan(text, hs, he, marks, `${keyPrefix}m${idx}`)}</mark>);
    pos = he;
  }
  if (pos < to) out.push(...renderTextSpan(text, pos, to, marks, `${keyPrefix}t${idx++}`));
  return out;
};
const renderLineContent = (c: SpecClause, l: SpecLine, hitsIn: { start: number; end: number; cur: boolean }[]): ReactNode => {
  if (!hitsIn.length) return renderRuns(l.runs);
  const clean = cleanMarks(c.text, c.marks);
  const fieldRuns = l.runs.filter((r): r is Extract<SpecRun, { field: string }> => 'field' in r);
  const out: ReactNode[] = [];
  let at = 0, fi = 0;
  for (const m of c.text.matchAll(FIELD_RE)) {
    if (m.index! > at) out.push(...renderHitsInText(c.text, at, m.index!, clean, hitsIn, `s${fi}`));
    const r = fieldRuns[fi++];
    if (r) out.push(renderFieldRun(r, `f${fi}`));
    at = m.index! + m[0].length;
  }
  if (at < c.text.length) out.push(...renderHitsInText(c.text, at, c.text.length, clean, hitsIn, `e${fi}`));
  return out;
};
const hitOrder = (d: SpecDoc, h: SpecHit): [number, number, number, number, number] => {
  const si = d.sections.findIndex((s) => s.id === h.sectionId);
  const ci = si >= 0 ? d.sections[si].clauses.findIndex((c) => c.id === h.clauseId) : -1;
  return [si, ci, h.cell ? h.cell[0] : -1, h.cell ? h.cell[1] : -1, h.start];
};
const cmpTuple = (a: number[], b: number[]): number => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
const cloneClause = (doc: SpecDoc, src: SpecClause, keepId = false): SpecClause => {
  const existing = new Set(doc.sections.flatMap((s) => [s.id, ...s.clauses.map((c) => c.id)]));
  let id: string;
  if (keepId && !existing.has(src.id)) {
    id = src.id;
  } else {
    const used = usedIds(doc);
    let i = used.size + 1;
    while (used.has(`C${i}`)) i++;
    id = `C${i}`;
  }
  return {
    ...src, id,
    ...(src.marks ? { marks: src.marks.map((m) => ({ ...m })) } : {}),
    ...(src.table ? { table: { ...src.table, rows: src.table.rows.map((r) => [...r]) } } : {}),
    ...(src.schedule ? { schedule: { ...src.schedule, ...(src.schedule.boardIds ? { boardIds: [...src.schedule.boardIds] } : {}) } } : {}),
    ...(src.image ? { image: { ...src.image } } : {})
  };
};

export default function SpecPage({ project, onChange, onStatus, onUndo }: { project: Project; onChange: (p: Project, step?: boolean) => void; onStatus?: (m: string) => void; onUndo?: () => void }) {
  const doc: SpecDoc = useMemo(() => project.spec ?? starterSpec(project), [project]);
  const [tab, setTab] = useState<Tab>('home');
  const [sectionId, setSectionId] = useState(doc.sections[0]?.id ?? '');
  const [clauseId, setClauseId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  /** Where the cursor or selection last was in the clause being edited, kept across ribbon clicks. */
  const caret = useRef<number | null>(null);
  const selRef = useRef<TextRange | null>(null);
  const restoreSel = useRef<TextRange | null>(null);
  const [selRange, setSelRange] = useState<TextRange | null>(null);
  const [selTick, setSelTick] = useState(0);
  const [copiedFmt, setCopiedFmt] = useState<ClauseFormat | null>(null);
  /** What Copy or Cut took last: a whole line, or only words (no `clause`). Paste uses it where the clipboard cannot be read. */
  const copiedLine = useRef<{ clause?: SpecClause; text: string; cut?: boolean; projectId?: string } | null>(null);

  const section = doc.sections.find((s) => s.id === sectionId) ?? doc.sections[0];
  const clause = section?.clauses.find((c) => c.id === clauseId);
  const view = useMemo(() => specView(doc, project), [doc, project]);
  const matchRows = useMemo(() => matchProject(doc, project), [doc, project]);
  const checkItems = useMemo(() => specCheck(doc, project, view, matchRows), [doc, project, view, matchRows]);
  const diffCount = checkItems.filter((x) => x.kind === 'different').length;
  const fields = useMemo(() => specFields(project), [project]);
  // The section on the page: as numbered in the specification when included, else on its own so it can still be edited.
  const block = useMemo(() => {
    if (!section) return undefined;
    return view.blocks.find((b) => b.id === section.id) ?? specView({ ...doc, sections: [{ ...section, included: true }] }, project, view.refs).blocks[0];
  }, [view, section, doc, project]);
  // The section list in groups, one open at a time; going to a section, from anywhere, opens the group it is in.
  const groups = useMemo(() => specGroups(doc), [doc]);
  const inGroup = section && groupOf(section), at = `${section?.id}:${inGroup}`;
  const [open, setOpen] = useState<SpecGroupId | undefined>(inGroup);
  const [shownAt, setShownAt] = useState(at);
  if (shownAt !== at) { setShownAt(at); setOpen(inGroup); }
  const [find, setFind] = useState('');
  const wanted = find.trim().toLowerCase();
  const paper = useRef<HTMLDivElement>(null), toTop = useRef(false);
  useEffect(() => { if (toTop.current) { toTop.current = false; paper.current?.scrollIntoView?.({ block: 'start' }); } }, [section?.id]);
  const used = useMemo(() => [...new Set((section?.clauses ?? []).flatMap((c) => fieldKeys(c.text)).filter((k) => !refTarget(k)))], [section]);

  const save = (next: SpecDoc) => onChange({ ...project, spec: next }, true);
  const included = doc.sections.filter((s) => s.included).length;
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<null | 'save' | 'library' | 'link' | 'match' | 'check' | 'find' | 'compliance' | 'params' | 'styles'>(null);
  const docStyle = useMemo(() => specStyle(doc), [doc]);
  const paperSty = useMemo(() => paperStyle(docStyle), [docStyle]);
  const [officeStyle, setOfficeStyle] = useState<SpecStyle | undefined>(() => loadOfficeStyle());
  useEffect(() => { if (panel === 'styles') setOfficeStyle(loadOfficeStyle()); }, [panel]);
  const hasPageSetup = Boolean(doc.setup && Object.entries(doc.setup).some(([k, v]) => k !== 'logo' && k !== 'style' && v !== undefined));
  const resetPageSetup = () => {
    const kept: SpecSetup = { ...(doc.setup?.logo ? { logo: doc.setup.logo } : {}), ...(doc.setup?.style ? { style: doc.setup.style } : {}) };
    if (Object.keys(kept).length) save({ ...doc, setup: kept });
    else { const { setup: _s, ...rest } = doc; save(rest); }
  };
  const paramsCard = useRef<HTMLElement>(null);
  const focusParamId = useRef<string | null>(null);
  useEffect(() => {
    const id = focusParamId.current;
    if (!id || panel !== 'params' || tab !== 'setup') return;
    focusParamId.current = null;
    const input = paramsCard.current?.querySelector<HTMLInputElement>(`input[aria-label="Parameter ${id} name"]`);
    input?.focus();
    input?.select();
  }, [doc.params, panel, tab]);
  /** The tab of the left panel. */
  const [side, setSide] = useState<'sections' | 'refs'>('sections');
  const [refQuery, setRefQuery] = useState('');
  const [refPickId, setRefPickId] = useState<string | null>(null);
  const refCard = useRef<HTMLElement>(null);
  /** The cursor went from the edit box to the left panel: saving the typing must not take it back. */
  const toRefCard = useRef(false);
  useEffect(() => { if (refPickId) refCard.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [refPickId]);
  const [compIds, setCompIds] = useState<Set<string>>(() => new Set());
  const [compNo, setCompNo] = useState('');
  const [compTitle, setCompTitle] = useState('');
  useEffect(() => { setCompIds(new Set()); setCompNo(''); setCompTitle(''); }, [project.id]); // a submittal belongs to its project
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(true);
  const [thisSectionOnly, setThisSectionOnly] = useState(true);
  const [hitIndex, setHitIndex] = useState(0);
  const scrollHit = useRef(false);
  const [scrollTick, setScrollTick] = useState(0);
  const findOpen = panel === 'find' && tab !== 'setup' && tab !== 'review';
  const refOpen = side === 'refs' && tab !== 'setup' && tab !== 'review';
  const refRows = useMemo(() => {
    if (!refOpen) return [];
    const out: { id: string; num: string; text: string; ref: { text: string; no: string } }[] = [];
    for (const b of view.blocks) {
      const secRef = view.refs.get(b.id);
      if (secRef) out.push({ id: b.id, num: b.appendix ? `Appendix ${b.no}` : b.no, text: b.title, ref: secRef });
      for (const l of b.lines) {
        if (l.id === clause?.id) continue;
        const lineRef = view.refs.get(l.id);
        if (!lineRef) continue;
        out.push({ id: l.id, num: l.label ?? l.ref, text: lineText(l).trim(), ref: lineRef });
      }
    }
    const words = refQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return out;
    return out.filter((row) => {
      const hay = `${row.num} ${row.text}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [refOpen, view, clause?.id, refQuery]);
  const hits = useMemo(() => (findOpen ? findInSpec(doc, findQuery, { matchCase, wholeWord, sectionId: thisSectionOnly ? section?.id : undefined }) : []), [findOpen, doc, findQuery, matchCase, wholeWord, thisSectionOnly, section?.id]);
  const curHitIdx = hits.length ? Math.min(hitIndex, hits.length - 1) : 0;
  const curHit = hits[curHitIdx];

  useLayoutEffect(() => {
    const el = editor.current, r = restoreSel.current;
    if (!el || !r) return;
    restoreSel.current = null;
    const s = Math.min(el.value.length, r.start), e = Math.min(el.value.length, r.end);
    el.focus();
    el.setSelectionRange(s, e);
    const next = e > s ? { start: s, end: e } : null;
    selRef.current = next;
    caret.current = s;
    setSelRange(next);
  }, [clauseId, clause?.text, clause?.marks, selTick]);
  useEffect(() => { setCopiedFmt(null); }, [section?.id]);
  useEffect(() => {
    if (!copiedFmt) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCopiedFmt(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [copiedFmt]);
  useEffect(() => {
    if (!scrollHit.current) return;
    scrollHit.current = false;
    paper.current?.querySelector<HTMLElement>('mark.spx-hit.cur')?.scrollIntoView?.({ block: 'center' });
  }, [section?.id, scrollTick]);
  const [checkKind, setCheckKind] = useState<'all' | CheckKind>('all');
  const activeCheckKind: 'all' | CheckKind = checkKind === 'all' || checkItems.some((x) => x.kind === checkKind) ? checkKind : 'all';
  if (activeCheckKind !== checkKind) setCheckKind(activeCheckKind);
  const openCheckItem = (it: CheckItem) => { if (!it.sectionId) return; setSectionId(it.sectionId); setClauseId(it.clauseId ?? null); setTab('home'); };
  const applyCheckFix = (it: CheckItem) => {
    if (!it.fix) return;
    const next = it.fix.apply(doc);
    if (next === doc) return;
    save(next);
    const where = it.kind === 'section'
      ? (doc.sections.find((s) => s.id === it.sectionId)?.title ?? next.sections.find((s) => !doc.sections.some((x) => x.id === s.id))?.title ?? it.ref)
      : it.ref;
    onStatus?.(`${it.fix.label}: done in ${where} (undo to return)`);
  };
  const [linkOff, setLinkOff] = useState<Set<string>>(new Set()); // the suggested values the engineer has unticked
  const [matchPick, setMatchPick] = useState<Map<MatchKey, boolean>>(() => new Map()); // user overrides only, so new rows keep their default tick
  const matchChecked = (r: MatchRow) => matchPick.get(r.key) ?? (r.action !== 'untick');
  const toggleMatch = () => { if (panel === 'match') { setPanel(null); return; } setMatchPick(new Map()); setPanel('match'); };
  const applyMatches = () => {
    const keys = new Set(matchRows.filter(matchChecked).map((r) => r.key));
    if (!keys.size) return;
    const r = applyMatch(doc, project, keys);
    if (r.doc === doc) return;
    save(r.doc);
    setMatchPick(new Map());
    const parts = [r.added.length && `${r.added.length} added`, r.ticked.length && `${r.ticked.length} ticked`, r.unticked.length && `${r.unticked.length} unticked`].filter(Boolean);
    onStatus?.(`Sections matched to the project: ${parts.join(', ')} (undo to return)`);
  };
  const wordFile = useRef<HTMLInputElement>(null);
  const [templates, setTemplates] = useState<SpecTemplate[]>(loadTemplates);
  const [tplName, setTplName] = useState('');
  const [tplKind, setTplKind] = useState<SpecTemplateKind>('section');
  const libCard = useRef<HTMLElement>(null);
  /** Save this clause was pressed beside the page: the panel opens above it, so the cursor goes to its name box. */
  const toSaveName = useRef(false), saveName = useRef<HTMLInputElement>(null);
  useEffect(() => { if (toSaveName.current) { toSaveName.current = false; saveName.current?.focus(); } });
  const [libFind, setLibFind] = useState('');
  const [libOpen, setLibOpen] = useState<Set<string>>(() => new Set());
  const fieldLabels = useMemo(() => new Map(fields.map((f) => [f.key, f.label])), [fields]);
  const libTemplates = useMemo(
    () => templates.filter((t) => t.kind !== 'spec').sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) : a.kind === 'clauses' ? -1 : 1)),
    [templates]
  );
  const libWanted = libTemplates.length > 5 ? libFind.trim().toLowerCase() : '';
  const libShown = useMemo(() => {
    if (!libWanted) return libTemplates;
    return libTemplates.filter((t) =>
      t.name.toLowerCase().includes(libWanted)
      || t.sections.some((s) => s.title.toLowerCase().includes(libWanted)
        || s.clauses.some((c) => c.text.toLowerCase().includes(libWanted)
          || (c.table?.rows.some((r) => r.some((v) => v.toLowerCase().includes(libWanted))) ?? false)))
    );
  }, [libTemplates, libWanted]);
  const toggleLibOpen = (id: string) => setLibOpen((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
  const focusLibrary = () => {
    const el = libCard.current;
    if (!el) return;
    el.scrollIntoView?.({ block: 'nearest' });
    el.querySelector<HTMLElement>('input[type="search"], button')?.focus();
  };
  const previewLines = (t: SpecTemplate): string[] => {
    const tDetails = new Map((t.details ?? []).map((d) => [`detail.${d.id}`, d.name]));
    const plain = (s: string) => s.replace(FIELD_RE, (_, k: string) => (refTarget(k) ? '[reference]' : `[${tDetails.get(k) ?? (k.startsWith('param.') ? t.params?.find((x) => `param.${x.id}` === k)?.name ?? 'design parameter' : fieldLabels.get(k) ?? k)}]`));
    return t.sections.flatMap((s) => s.clauses.map((c) => {
      if (c.kind === 'table') return c.text.trim() ? `Table — ${plain(c.text)}` : (c.schedule ? (c.schedule.sheetName ?? SCHEDULE_NAMES[c.schedule.kind]) : 'Table');
      if (c.kind === 'image') return c.text.trim() ? `Figure — ${plain(c.text)}` : 'Picture';
      return plain(c.text);
    }));
  };
  const specFile = useRef<HTMLInputElement>(null);
  async function exportAs(kind: 'docx' | 'pdf') {
    setBusy(true);
    try {
      const name = `${safeFileName(project.name)} - ${safeFileName(doc.title)}`;
      const m = kind === 'pdf'
        ? await savePdf(`${name}.pdf`, buildSpecHtml(project, doc), specPdfPage(project, doc), { output: 'specDoc', project })
        : await saveBinary(`${name}.docx`, await (await import('../../docs/specWord')).specDocxBytes(project, doc), 'Word document', 'docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', { output: 'specDoc', project });
      if (m) onStatus?.(view.missing.length ? `${m} — ${view.missing.length} value${view.missing.length === 1 ? '' : 's'} in it are DATA REQUIRED` : m);
    } finally {
      setBusy(false);
    }
  }
  const blockClauses = (b: SpecBlock): number => b.lines.filter((l) => l.kind === 'clause' && lineText(l).trim().length > 0).length;
  async function exportCompliance() {
    const picked = view.blocks.filter((b) => compIds.has(b.id));
    if (!picked.length) return;
    setBusy(true);
    try {
      const no = compNo.trim(), title = compTitle.trim();
      const { buildComplianceWorkbook } = await import('../../docs/specCompliance');
      const wb = buildComplianceWorkbook(project, doc, { sectionIds: picked.map((b) => b.id), ...(no ? { submittalNo: no } : {}), ...(title ? { submittalTitle: title } : {}) });
      const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
      const name = `${safeFileName(project.name)} - Compliance sheet${no ? ` - ${safeFileName(no)}` : ''}.xlsx`;
      const m = await saveBinary(name, bytes, 'Excel workbook', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { output: 'specCompliance', project });
      if (m) {
        const chosenNos = new Set(picked.map((b) => b.no));
        const miss = view.missing.filter((x) => chosenNos.has(x.sectionNo) && !x.key.startsWith('schedule.')).length; // a live table is not in the sheet
        onStatus?.(miss ? `${m} — ${miss} value${miss === 1 ? '' : 's'} in it are DATA REQUIRED` : m);
      }
    } catch (e) {
      onStatus?.(`Save failed: ${String((e as Error)?.message ?? e)}`);
    } finally {
      setBusy(false);
    }
  }
  const setup = useMemo(() => specSetup(doc, project), [doc, project]);
  const logoFile = useRef<HTMLInputElement>(null);
  const picFile = useRef<HTMLInputElement>(null);
  const [choosing, setChoosing] = useState(false); // the boards of the live schedule being edited are being chosen
  const [cell, setCell_] = useState<[number, number] | null>(null); // the table cell last clicked, for row and column tools
  /** Puts a table (typed or live) or a picture after the clause being edited (at the end of the section when none) and selects it. */
  const addBlock = (kind: 'table' | 'image', block: Pick<SpecClause, 'table' | 'image' | 'schedule'>, what: string, caption = '') => {
    const next = addClause(doc, section!.id, kind, caption, clause?.id, block);
    const before = new Set(section!.clauses.map((c) => c.id));
    save(next);
    setClauseId(next.sections.find((x) => x.id === section!.id)!.clauses.find((c) => !before.has(c.id))!.id); setCell_(null);
    onStatus?.(what);
  };
  const addCells = (text: string, from: string): boolean => {
    const rows = tableFromText(text);
    if (!rows) return false;
    addBlock('table', { table: { rows } }, `Table added from ${from}: ${rows.length} row${rows.length === 1 ? '' : 's'} × ${rows[0].length} column${rows[0].length === 1 ? '' : 's'}`);
    return true;
  };
  const addPicture = (file: File | undefined | null) => {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) { onStatus?.('Picture: choose a PNG or JPEG picture'); return; }
    if (file.size > IMAGE_MAX_BYTES) { onStatus?.(`Picture: the file is ${Math.round(file.size / 1000)} kB; use one under ${IMAGE_MAX_BYTES / 1000} kB (it is kept in the project file)`); return; }
    const r = new FileReader();
    r.onload = () => { const image = imageFromDataUrl(String(r.result)); if (image) addBlock('image', { image }, `Picture added: ${image.w} × ${image.h} pixels`); else onStatus?.('Picture: the file could not be read as a PNG or JPEG picture'); };
    r.readAsDataURL(file);
  };
  /** Paste on the page: copied cells (Sheets, Excel) become a table, a copied picture a picture; plain text is left
   * to the text box it is pasted into. */
  const onPaste = (e: ClipboardEvent) => {
    const pic = [...(e.clipboardData?.files ?? [])].find((f) => /^image\/(png|jpeg)$/.test(f.type));
    if (e.target instanceof HTMLInputElement) return; // a table cell or a caption: paste as text
    if (addCells(e.clipboardData?.getData('text/plain') ?? '', 'the copied cells')) { e.preventDefault(); return; }
    if (pic) { e.preventDefault(); addPicture(pic); }
  };
  const pasteCells = () => {
    const read = navigator.clipboard?.readText?.();
    if (!read) { onStatus?.('Paste cells: click the page and press Ctrl+V'); return; }
    void read.then((text) => { if (!addCells(text, 'the copied cells')) onStatus?.('Paste cells: nothing copied from a sheet — copy two or more cells in Sheets or Excel first'); }).catch(() => onStatus?.('Paste cells: click the page and press Ctrl+V'));
  };
  const fromSheet = (id: string) => {
    const sheet = project.sheets?.sheets.find((x) => x.id === id), rows = sheet && tableFromSheet(sheet);
    if (!sheet) return;
    if (!rows) { onStatus?.(`Table from sheet: ${sheet.name} is empty`); return; }
    addBlock('table', { table: { rows } }, `Table added from sheet ${sheet.name}: ${rows.length} × ${rows[0].length} (a copy — it does not follow the sheet)`);
  };
  const sheets = project.sheets?.sheets ?? [];
  /** Puts a live schedule in: a table that reads the project each time it is shown or exported. */
  const addSchedule = (schedule: SpecSchedule) => {
    const name = schedule.sheetName ?? SCHEDULE_NAMES[schedule.kind], r = scheduleRows(project, schedule);
    addBlock('table', { schedule }, r.missing !== undefined ? `${name} added: DATA REQUIRED, ${r.missing}` : `${name} added: ${r.rows.length - 1} row${r.rows.length === 2 ? '' : 's'}, live: it follows the ${schedule.kind === 'sheet' ? 'sheet' : 'project'}`, name);
    setChoosing(false);
  };
  const setSchedule = (c: SpecClause, schedule: SpecSchedule) => save(withClause(doc, section!.id, c.id, { schedule }));
  /** Ticks a board in or out of a schedule; with every board ticked it shows all, later ones too. The last stays. */
  const tickBoard = (c: SpecClause, id: string) => {
    const s = c.schedule!, all = project.boards.map((b) => b.id), on = new Set(s.boardIds ?? all);
    if (!on.delete(id)) on.add(id);
    const boardIds = all.filter((x) => on.has(x));
    if (!boardIds.length) { onStatus?.('Choose boards: keep at least one board, or delete the table'); return; }
    const { boardIds: _was, ...rest } = s;
    setSchedule(c, boardIds.length === all.length ? rest : { ...rest, boardIds });
  };
  const toTyped = (c: SpecClause) => {
    const r = typedTable(project, c.schedule!);
    if ('error' in r) { onStatus?.(`Not changed to a typed table: ${r.error}`); return; }
    save(withClause(doc, section!.id, c.id, { table: r.table, schedule: undefined })); setCell_(null);
    onStatus?.('Changed to a table you can edit: it no longer follows the project (undo to return)');
  };
  // ---- templates and the specification's own file
  const keepTemplates = (list: SpecTemplate[]): boolean => {
    if (!saveTemplates(list)) { onStatus?.('Templates: this computer’s storage did not take the library (it may be full)'); return false; }
    setTemplates(list);
    return true;
  };
  const tplError = templateNameError(tplName) ?? (tplKind === 'clauses' && !clause ? 'Click the heading or clause to save first.' : undefined);
  const saveTemplate = () => {
    const t = tplError ? undefined : templateOf(doc, tplKind, tplName, { sectionId: section!.id, clauseId: clause?.id });
    if (!t) return;
    if (JSON.stringify(t).length > TEMPLATE_MAX_CHARS) { onStatus?.('Template not saved: it is too large for the library (its pictures) — remove or shrink the pictures, or use Save specification as'); return; }
    const next = withTemplate(templates, t);
    if (!keepTemplates(next.list)) return;
    onStatus?.(`Template ${next.updated ? 'updated' : 'saved'}: ${t.name} (${TEMPLATE_KINDS[t.kind].toLowerCase()}, ${templateSummary(t)})`);
    setTplName(''); setPanel('library');
  };
  const putTemplate = (t: SpecTemplate) => {
    const r = applyTemplate(doc, t, { sectionId: section!.id, clauseId: clause?.id });
    save(r.doc);
    if (t.kind === 'clauses') setClauseId(null); else { setSectionId(r.added[0]); setClauseId(null); }
    onStatus?.(t.kind === 'spec' ? `Specification replaced by the template ${t.name} (undo to return to yours)` : `Template added: ${t.name} (${templateSummary(t)})`);
  };
  const saveSpecFile = async () => {
    const name = `${safeFileName(project.name)} — ${safeFileName(doc.title)}.${SPEC_FILE_EXT}`;
    try { const path = await saveText(name, specFileText(doc), 'LV Design Studio specification', SPEC_FILE_EXT, { output: 'specFile' }); if (path !== null) onStatus?.(`Specification saved as a file: ${path || name}`); }
    catch (e) { onStatus?.(`Save failed: ${String((e as Error)?.message ?? e)}`); }
  };
  const openSpecFile = async (file: File | undefined) => {
    if (!file) return;
    const next = specFromFileText(await file.text());
    if (!next) { onStatus?.(`${file.name}: not a specification saved by LV Design Studio`); return; }
    save(next); setSectionId(next.sections[0].id); setClauseId(null);
    onStatus?.(`Specification opened from ${file.name}: ${next.sections.length} section${next.sections.length === 1 ? '' : 's'} (undo to return to the one before)`);
  };
  // ---- a Word document, and linking typed values to the project
  const openWord = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { readSpecDocx, wordReadText } = await import('../../docs/specWordRead');
      const { doc: read, report } = await readSpecDocx(await file.arrayBuffer());
      // The wording comes from the file; the document's own information and page setup stay.
      const next: SpecDoc = { ...read, ...(doc.info ? { info: doc.info } : {}), ...(doc.setup ? { setup: doc.setup } : {}), ...(doc.revisions ? { revisions: doc.revisions } : {}), ...(doc.marks ? { marks: doc.marks } : {}) };
      save(next); setSectionId(next.sections[0].id); setClauseId(null);
      const found = linkSuggestions(next, specFields(project, next)).length;
      setLinkOff(new Set()); setPanel(found ? 'link' : null);
      onStatus?.(`Word document opened — ${file.name}: ${wordReadText(report)}${found ? `. ${found} project value${found === 1 ? '' : 's'} found in the wording: choose which to link` : ''} (undo to return to the specification before)`);
    } catch (e) { onStatus?.(`${file.name}: ${String((e as Error)?.message ?? e)}`); }
  };
  const suggestions = useMemo(() => (panel === 'link' ? linkSuggestions(doc, fields) : []), [panel, doc, fields]);
  const linkChosen = () => {
    const r = linkFields(doc, suggestions.filter((x) => !linkOff.has(x.key)).map((x) => x.key), fields);
    if (r.replaced) save(r.doc);
    onStatus?.(r.replaced ? `Linked to the project: ${r.replaced} place${r.replaced === 1 ? '' : 's'} now follow${r.replaced === 1 ? 's' : ''} the project values` : 'Nothing was chosen to link');
    setPanel(null);
  };
  // ---- the specification's own revisions
  const changes = useMemo(() => specChanges(doc, project), [doc, project]);
  const marks = marksOf(doc), revs = doc.revisions ?? [], lastRev = revs[revs.length - 1];
  const changeList = useMemo(() => changeRows(doc, view, changes, project), [doc, view, changes, project]);
  const [revId, setRevId] = useState(''), [revNote, setRevNote] = useState(''), [revBy, setRevBy] = useState('');
  const idToIssue = revId.trim() || nextRevisionId(revs);
  const issueError = revisionIdError(doc, idToIssue) ?? (!revNote.trim() ? 'Say what this revision is (e.g. Issued for tender).' : !changedSinceIssue(doc, project) ? `Nothing has changed since revision ${lastRev?.id}.` : !included ? 'Include a section first.' : undefined);
  const issue = () => {
    if (issueError) return;
    save(issueRevision(doc, { id: idToIssue, description: revNote, by: revBy }, new Date(), project));
    onStatus?.(`Specification revision ${idToIssue} issued${changes.base ? ` — ${changes.count} change${changes.count === 1 ? '' : 's'} against revision ${changes.base}` : ''}`);
    setRevId(''); setRevNote('');
  };
  const withdraw = () => { if (!lastRev) return; save(withdrawLast(doc)); onStatus?.(`Revision ${lastRev.id} withdrawn — the wording is unchanged (undo to bring it back)`); };
  /** The revision a line's change belongs to, when changes are shown at all (any of the marks on). */
  const lineMark = (id: string): string | undefined => (changes.base && (marks.highlight || marks.cloud || marks.triangle) && (changes.lines.has(id) || changes.newSections.has(section!.id)) ? changes.rev : undefined);
  const isBlock = clause?.kind === 'table' || clause?.kind === 'image';
  const setTable = (c: SpecClause, table: NonNullable<SpecClause['table']>) => save(withClause(doc, section!.id, c.id, { table }));
  const info = doc.info ?? {};
  const setSlot = (edge: 'header' | 'footer', i: number, v: string) => { const next = [...setup[edge]] as SpecSlots; next[i] = v; save(withSetup(doc, { [edge]: next })); };
  const setMargin = (side: keyof SpecMargins, v: string) => { const n = Number(v); if (Number.isFinite(n)) save(withSetup(doc, { marginsMm: { ...setup.marginsMm, [side]: Math.min(60, Math.max(5, n)) } })); };
  const readLogo = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) { onStatus?.('Logo: choose a PNG or JPEG picture'); return; }
    if (file.size > LOGO_MAX) { onStatus?.(`Logo: the picture is ${Math.round(file.size / 1000)} kB; use one under ${LOGO_MAX / 1000} kB`); return; }
    const r = new FileReader();
    r.onload = () => { save(withSetup(doc, { logo: String(r.result), ...(setup.logoPlace === 'none' ? { logoPlace: 'header-left' as const } : {}) })); onStatus?.('Logo: set for this specification'); };
    r.readAsDataURL(file);
  };
  const dropDetail = (id: string) => { const n = fieldUses(doc, `detail.${id}`); save(removeDetail(doc, id)); if (n) onStatus?.(`Detail removed — ${n} clause${n === 1 ? '' : 's'} used it and now show DATA REQUIRED (undo to bring it back)`); };
  const addNewParam = () => { const next = addParam(doc); focusParamId.current = next.params![next.params!.length - 1].id; save(next); };
  const renameParam = (pr: SpecParam, raw: string): boolean | void => {
    const err = paramNameError(doc, pr.id, raw);
    if (err) { onStatus?.(err); return false; }
    const name = raw.trim();
    const hit = !pr.unit?.trim() ? PARAM_NAMES.find((x) => x.name.toLowerCase() === name.toLowerCase()) : undefined;
    if (name === pr.name && !hit) return false;
    save(withParam(doc, pr.id, { name, ...(hit ? { unit: hit.unit } : {}) }));
  };
  const dropParam = (id: string) => { const n = fieldClauses(doc, `param.${id}`); save(removeParam(doc, id)); if (n) onStatus?.(`Parameter removed — ${n} clause${n === 1 ? '' : 's'} used it and now show DATA REQUIRED (undo to bring it back)`); };
  const pick = (id: string | null) => { toRefCard.current = false; setClauseId(id); setChoosing(false); caret.current = null; selRef.current = null; restoreSel.current = null; setSelRange(null); };
  const commitText = (id: string, text: string) => { const c = section.clauses.find((x) => x.id === id); if (c && c.text !== text) save(withClause(doc, section.id, id, { text })); };
  const add = (kind: SpecKind) => {
    const text = kind === 'heading' ? 'New heading' : kind === 'note' ? 'Note: ' : 'New clause.';
    const next = addClause(doc, section.id, kind, text, clause?.id);
    const before = new Set(section.clauses.map((c) => c.id));
    save(next);
    pick(next.sections.find((s) => s.id === section.id)!.clauses.find((c) => !before.has(c.id))!.id);
  };
  const currentRange = (): TextRange | undefined => {
    const el = editor.current;
    if (el) {
      if (el.selectionEnd > el.selectionStart) return { start: el.selectionStart, end: el.selectionEnd };
      if (document.activeElement === el) return undefined;
    }
    return selRef.current ?? undefined;
  };
  const draftOf = (c: SpecClause): SpecClause => {
    const now = editor.current?.value;
    if (now === undefined || now === c.text) return c;
    const nextMarks = moveMarks(c.text, now, c.marks);
    const { marks: _m, ...rest } = c;
    return nextMarks ? { ...rest, text: now, marks: nextMarks } : { ...rest, text: now };
  };
  const keepRange = (r: TextRange | undefined) => {
    const el = editor.current, at = r ?? (el && document.activeElement === el ? { start: el.selectionStart, end: el.selectionStart } : undefined);
    if (!at) return;
    restoreSel.current = at; setSelTick((n) => n + 1);
  };
  const stayInEditor = (e: ReactMouseEvent) => {
    const b = (e.target as HTMLElement).closest?.('.prb button'), label = b?.getAttribute('aria-label') ?? b?.textContent?.trim();
    if (label && KEEP_EDIT.has(label) && editor.current && document.activeElement === editor.current) e.preventDefault();
  };
  const setKind = (kind: SpecKind) => {
    if (!clause || clause.kind === kind) return;
    const base = draftOf(clause);
    save(withClause(doc, section.id, clause.id, { ...(base.text !== clause.text ? { text: base.text, marks: base.marks } : {}), kind }));
  };
  const insertField = (key: string) => {
    if (!clause || !key) return;
    const base = draftOf(clause), at = caret.current ?? base.text.length;
    const next = replaceRange(base, at, at, `{{${key}}}`);
    const pos = at + key.length + 4;
    caret.current = pos;
    restoreSel.current = { start: pos, end: pos };
    save(withClause(doc, section.id, clause.id, { text: next.text, marks: next.marks }));
  };
  const toggleFormat = (key: MarkKey) => {
    if (!clause || isBlock) return;
    if ((key === 'b' && clause.kind === 'heading') || (key === 'i' && clause.kind === 'note')) return;
    const r = currentRange(), base = draftOf(clause), next = toggleMark(base, key, r);
    save(withClause(doc, section.id, clause.id, { text: next.text, marks: next.marks }));
    keepRange(r);
  };
  const setAlign = (align: 'justify' | undefined) => {
    if (!clause || isBlock || clause.kind === 'heading') return;
    const base = draftOf(clause);
    if (base.text === clause.text && base.align === align) return;
    const r = currentRange();
    save(withClause(doc, section.id, clause.id, { ...(base.text !== clause.text ? { text: base.text, marks: base.marks } : {}), align }));
    keepRange(r);
  };
  const clearClauseFormat = () => {
    if (!clause || isBlock) return;
    const r = currentRange(), base = draftOf(clause), next = clearFormat(base, r);
    if (next.text === clause.text && next.align === clause.align && JSON.stringify(next.marks) === JSON.stringify(clause.marks)) return;
    save(withClause(doc, section.id, clause.id, { text: next.text, marks: next.marks, align: next.align }));
    keepRange(r);
  };
  const toggleBullet = () => {
    if (!clause || clause.kind !== 'clause') return;
    const base = draftOf(clause), r = currentRange();
    save(withClause(doc, section.id, clause.id, { ...(base.text !== clause.text ? { text: base.text, marks: base.marks } : {}), bullet: !clause.bullet }));
    keepRange(r);
  };
  const copyFormat = () => {
    if (copiedFmt) { setCopiedFmt(null); return; }
    if (!clause || isBlock) return;
    const base = draftOf(clause);
    if (base.text !== clause.text) save(withClause(doc, section.id, clause.id, { text: base.text, marks: base.marks }));
    const fmt = formatOf(base);
    if (!fmt) return;
    setCopiedFmt(fmt);
    onStatus?.('Format copied: click the clause that takes it');
  };
  const applyCopiedFormat = (target: SpecClause) => {
    if (!copiedFmt || target.kind === 'table' || target.kind === 'image') return;
    const next = withFormat(target, copiedFmt);
    save({ ...doc, sections: doc.sections.map((s) => (s.id === section.id ? { ...s, clauses: s.clauses.map((c) => (c.id === target.id ? next : c)) } : s)) });
    setCopiedFmt(null);
    pick(target.id);
  };
  const insertClonedLine = (baseDoc: SpecDoc, src: SpecClause, afterId?: string, keepId = false) => {
    const copy = cloneClause(baseDoc, src, keepId);
    const next: SpecDoc = {
      ...baseDoc,
      sections: baseDoc.sections.map((s) => {
        if (s.id !== section.id) return s;
        const idx = afterId ? s.clauses.findIndex((c) => c.id === afterId) : -1;
        const clauses = [...s.clauses];
        clauses.splice(idx < 0 ? clauses.length : idx + 1, 0, copy);
        return { ...s, clauses };
      })
    };
    save(next);
    pick(copy.id);
  };
  const copyOrCut = (cut: boolean) => {
    if (!clause) return;
    const r = !isBlock ? currentRange() : undefined;
    const write = (t: string) => { try { void navigator.clipboard?.writeText?.(t)?.catch?.(() => {}); } catch { /* clipboard unavailable */ } };
    if (r && !isBlock) {
      const base = draftOf(clause), selected = base.text.slice(r.start, r.end);
      copiedLine.current = { text: selected };
      write(selected);
      if (cut) {
        const next = replaceRange(base, r.start, r.end, '');
        save(withClause(doc, section.id, clause.id, { text: next.text, marks: next.marks }));
        keepRange({ start: r.start, end: r.start });
      }
      return;
    }
    const base = isBlock ? clause : draftOf(clause);
    const line = block?.lines.find((x) => x.id === clause.id);
    const plain = base.kind === 'table'
      ? (line?.table ? [captionText(line), ...line.table.rows.map((row) => row.join('\t'))].join('\n') : base.text)
      : base.kind === 'image' ? (line ? captionText(line) : base.text)
      : base.text === clause.text && line ? lineText(line) : base.text;
    copiedLine.current = { clause: base, text: plain, cut, projectId: project.id };
    write(plain);
    if (cut) { save(removeClause(doc, section.id, clause.id)); pick(null); }
  };
  const pasteFromClipboard = () => {
    const applyText = (clipText: string) => {
      const curDoc = clause && !isBlock && editor.current && editor.current.value !== clause.text
        ? withClause(doc, section.id, clause.id, { text: editor.current.value })
        : doc;
      if (copiedLine.current?.clause && clipText === copiedLine.current.text) {
        const keepId = Boolean(copiedLine.current.cut && copiedLine.current.projectId === project.id);
        insertClonedLine(curDoc, copiedLine.current.clause, clause?.id, keepId);
        return;
      }
      if (addCells(clipText, 'the copied cells')) return;
      if (clause && !isBlock) {
        const clean = clipText.replace(/\r?\n/g, ' ');
        if (!clean) return;
        const base = draftOf(clause), r = currentRange();
        const start = r ? r.start : (editor.current ? editor.current.selectionStart : (caret.current ?? base.text.length));
        const end = r ? r.end : start;
        const next = replaceRange(base, start, end, clean);
        save(withClause(doc, section.id, clause.id, { text: next.text, marks: next.marks }));
        const pos = start + clean.length;
        caret.current = pos;
        keepRange({ start: pos, end: pos });
        return;
      }
      const lines = clipText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (!lines.length) return;
      let next = curDoc, after = clause?.id;
      for (const text of lines) {
        const prevIds = new Set(next.sections.find((s) => s.id === section.id)!.clauses.map((c) => c.id));
        next = addClause(next, section.id, 'clause', text, after);
        after = next.sections.find((s) => s.id === section.id)!.clauses.find((c) => !prevIds.has(c.id))!.id;
      }
      save(next);
    };
    const fallback = () => {
      if (copiedLine.current) { applyText(copiedLine.current.text); onStatus?.('Pasted what was last copied on this page. For anything copied elsewhere, click the page and press Ctrl+V'); }
      else onStatus?.('The clipboard cannot be read here: click the page and press Ctrl+V');
    };
    const read = navigator.clipboard?.readText?.();
    if (!read) { fallback(); return; }
    void read.then(applyText).catch(fallback);
  };
  const stepHit = (dir: -1 | 1) => {
    if (!hits.length) return;
    const nextIdx = curHit && curHit.sectionId !== section.id ? curHitIdx : (curHitIdx + dir + hits.length) % hits.length;
    const target = hits[nextIdx];
    setHitIndex(nextIdx);
    if (target.sectionId !== section.id) setSectionId(target.sectionId);
    pick(null);
    scrollHit.current = true;
    setScrollTick((n) => n + 1);
  };
  const replaceCurrent = () => {
    if (!curHit) return;
    const nextDoc = replaceHits(doc, [curHit], replaceText);
    if (nextDoc === doc) return;
    const nextHits = findInSpec(nextDoc, findQuery, { matchCase, wholeWord, sectionId: thisSectionOnly ? section.id : undefined });
    const anchor = hitOrder(nextDoc, { ...curHit, start: curHit.start + replaceText.length });
    const idx = nextHits.findIndex((h) => cmpTuple(hitOrder(nextDoc, h), anchor) >= 0);
    const nextIdx = nextHits.length ? (idx >= 0 ? idx : 0) : 0;
    save(nextDoc);
    pick(null);
    setHitIndex(nextIdx);
    if (nextHits[nextIdx]) {
      if (nextHits[nextIdx].sectionId !== section.id) setSectionId(nextHits[nextIdx].sectionId);
      scrollHit.current = true;
      setScrollTick((n) => n + 1);
    }
  };
  const replaceAllHits = () => {
    if (!hits.length) return;
    const count = hits.length, nextDoc = replaceHits(doc, hits, replaceText);
    if (nextDoc === doc) return;
    save(nextDoc);
    pick(null);
    setHitIndex(0);
    onStatus?.(`${count} replaced (undo to return)`);
  };
  const addNewSection = () => {
    const into = open ?? inGroup;
    const next = addSection(doc, 'New section', into === 'appendices' || into === 'other' ? undefined : into);
    save(next); setFind('');
    setSectionId(next.sections[next.sections.length - 1].id); pick(null); setSide('sections'); setRenaming(true);
  };
  const refWarnMsg = (what: 'Clause' | 'Section', n: number) => `${what} deleted — ${n} reference${n === 1 ? '' : 's'} to it now show${n === 1 ? 's' : ''} REFERENCE REQUIRED (undo to return)`;
  const dropClause = () => {
    if (!clause) return;
    const n = refUses(doc, new Set([clause.id]));
    save(removeClause(doc, section.id, clause.id));
    pick(null);
    if (n) onStatus?.(refWarnMsg('Clause', n));
  };
  const dropSection = () => {
    if (doc.sections.length < 2) return;
    const n = refUses(doc, new Set([section.id, ...section.clauses.map((c) => c.id)]));
    const rest = removeSection(doc, section.id);
    save(rest);
    setSectionId(rest.sections[0].id); pick(null);
    if (n) onStatus?.(refWarnMsg('Section', n));
  };
  const rename = (v: string) => { setRenaming(false); if (v.trim() && v.trim() !== section.title) save(withSectionTitle(doc, section.id, v)); };
  const startOver = () => { save(starterSpec(project)); setSectionId('S1'); pick(null); onStatus?.('Specification: the starter wording is back (undo to return to yours)'); };

  if (!section || !block) return <div className="spx"><style>{CSS}</style><h3>Specification</h3><p className="spx-note">No sections.</p></div>;
  const numberOf = (id: string) => view.blocks.find((b) => b.id === id)?.no ?? '–';
  const goTo = (id: string) => { setSectionId(id); pick(null); setRenaming(false); setFind(''); };
  const listed = groups.map((g) => ({ ...g, show: wanted ? g.sections.filter((s) => s.title.toLowerCase().includes(wanted)) : g.id === open ? g.sections : [] })).filter((g) => !wanted || g.show.length > 0);
  // Previous and next as printed: the included sections (and the one on the page), the appendices last.
  const inOrder = [...doc.sections.filter((s) => !s.appendix), ...doc.sections.filter((s) => s.appendix)].filter((s) => s.included || s.id === section.id);
  const here = inOrder.findIndex((s) => s.id === section.id), before = inOrder[here - 1], after = inOrder[here + 1];
  const nameOf = (s: { id: string; title: string }) => `${numberOf(s.id)} ${s.title}`;
  const step = (id: string) => { toTop.current = true; goTo(id); };
  const fieldPicker = (
    <select className="spx-insert" aria-label="Insert field" value="" disabled={!clause || isBlock} title={clause ? 'Put a project value in the clause being edited' : 'Click a clause first'} onChange={(e) => insertField(e.target.value)}>
      <option value="">Insert field…</option>
      {[...new Set(fields.map((f) => f.group))].map((g) => <optgroup key={g} label={g}>{fields.filter((f) => f.group === g).map((f) => <option key={f.key} value={f.key}>{f.label}{f.value === undefined ? ' — not set' : ` — ${f.value}`}</option>)}</optgroup>)}
    </select>
  );
  const keep = (e: { currentTarget: HTMLTextAreaElement }) => {
    const { selectionStart: start, selectionEnd: end } = e.currentTarget;
    caret.current = start;
    const next = end > start ? { start, end } : null;
    selRef.current = next;
    setSelRange((prev) => (prev?.start === next?.start && prev?.end === next?.end ? prev : next));
  };
  const shownLevel = clause ? (clause.kind === 'clause' && clause.bullet ? Math.max(1, clause.level ?? 0) : (clause.level ?? 0)) : 0;
  const minLevel = clause && clause.kind === 'clause' && clause.bullet ? 1 : 0;
  const hitsFor = (cId: string, cellPos?: [number, number]): { start: number; end: number; cur: boolean }[] => {
    if (!hits.length) return [];
    const out: { start: number; end: number; cur: boolean }[] = [];
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (h.sectionId !== section.id || h.clauseId !== cId) continue;
      if (cellPos ? (!h.cell || h.cell[0] !== cellPos[0] || h.cell[1] !== cellPos[1]) : !!h.cell) continue;
      out.push({ start: h.start, end: h.end, cur: i === curHitIdx });
    }
    return out;
  };
  const renderCaption = (c: SpecClause, l: SpecLine): ReactNode => {
    const capHits = hitsFor(c.id);
    if (!capHits.length) return captionText(l);
    const hasText = lineText(l).trim().length > 0;
    return <>{l.label}{hasText ? <> — {renderLineContent(c, l, capHits)}</> : null}</>;
  };

  return (
    <div className="spx" onMouseDown={stayInEditor}>
      <style>{CSS}</style>
      <h3>Specification</h3>
      <p className="spx-note">The project specification, electrical and ELV. Tick the sections, edit the clauses in your own wording, and put project values in a clause as fields — they follow the design. The starter text is plain wording to edit, not text of any standard. Export Word gives a file to finish in Word; Export PDF a black-and-white document.</p>

      <PageRibbon label="Specification tools" tab={tab} onTab={setTab} tabs={[{ id: 'file', name: 'File' }, { id: 'home', name: 'Home' }, { id: 'setup', name: 'Specification' }, { id: 'insert', name: 'Insert' }, { id: 'review', name: 'Review' }]}>
        {tab === 'file' ? (
          <>
            <Group name="Specification">
              <Big icon={FilePlus2} label="Starter wording" onClick={startOver} />
              <Rows>
                <Small icon={FolderOpen} label="Open specification" onClick={() => specFile.current?.click()} />
                <Small icon={Save} label="Save specification as" onClick={() => void saveSpecFile()} />
                <Small icon={FileText} label="Open Word document" onClick={() => wordFile.current?.click()} />
              </Rows>
            </Group>
            <Group name="Templates">
              <Big icon={LibraryBig} label="Templates" onClick={() => setPanel(panel === 'library' ? null : 'library')} />
              <Big icon={BookmarkPlus} label="Save as template" onClick={() => { setTplKind(clause ? 'clauses' : 'section'); setPanel(panel === 'save' ? null : 'save'); }} />
            </Group>
            <Group name="Sections">
              <Big icon={Plus} label="Add section" onClick={addNewSection} />
              <Rows>
                <Small icon={Pencil} label="Rename section" onClick={() => { setFind(''); setOpen(inGroup); setSide('sections'); setRenaming(true); }} />
                <Small icon={Trash2} label="Delete section" onClick={dropSection} disabled={doc.sections.length < 2} />
                <Small icon={ArrowUp} label="Move section up" onClick={() => save(moveSection(doc, section.id, -1))} disabled={doc.sections[0].id === section.id} />
                <Small icon={ArrowDown} label="Move section down" onClick={() => save(moveSection(doc, section.id, 1))} disabled={doc.sections[doc.sections.length - 1].id === section.id} />
                <Small icon={Paperclip} label="Appendix" onClick={() => save(withAppendix(doc, section.id, !section.appendix))} pressed={!!section.appendix} />
              </Rows>
            </Group>
            <Group name="Output">
              <Big icon={FileText} label="Export Word" onClick={() => void exportAs('docx')} disabled={busy || !included} />
              <Big icon={FileType} label="Export PDF" onClick={() => void exportAs('pdf')} disabled={busy || !included} />
            </Group>
          </>
        ) : tab === 'review' ? (
          <>
            <Group name="Revision">
              <Big icon={Stamp} label="Issue revision" onClick={issue} disabled={!!issueError} />
              <Rows><Small icon={WithdrawIcon} label="Withdraw last" onClick={withdraw} disabled={!lastRev} /></Rows>
            </Group>
            <Group name="Show changes">
              <Rows>
                <Small icon={MarkIcon} label="Highlight" onClick={() => save(withMarks(doc, { highlight: !marks.highlight }))} pressed={marks.highlight} />
                <Small icon={Cloud} label="Revision cloud" onClick={() => save(withMarks(doc, { cloud: !marks.cloud }))} pressed={marks.cloud} />
                <Small icon={Triangle} label="Revision mark" onClick={() => save(withMarks(doc, { triangle: !marks.triangle }))} pressed={marks.triangle} />
              </Rows>
              <Rows>
                <Small icon={Strikethrough} label="Deleted text" onClick={() => save(withMarks(doc, { deleted: !marks.deleted }))} pressed={marks.deleted} />
                <Small icon={ListChecks} label="Change list page" onClick={() => save(withMarks(doc, { list: !marks.list }))} pressed={marks.list} />
              </Rows>
            </Group>
            <Group name="Compare">
              <select className="spx-insert" aria-label="Compare with" value={doc.marks?.against && revs.some((r) => r.id === doc.marks!.against) ? doc.marks.against : ''} disabled={revs.length === 0} onChange={(e) => save(withMarks(doc, { against: e.target.value || undefined }))}>
                <option value="">Compare with the revision before</option>
                {revs.filter((r) => !(changes.issued && r === lastRev)).map((r) => <option key={r.id} value={r.id}>Revision {r.id} — {fmtDate(r.date)}</option>)}
              </select>
            </Group>
            <Group name="Check">
              <button type="button" className="prb-big" onClick={() => setPanel(panel === 'check' ? null : 'check')} aria-pressed={panel === 'check'} title="Check specification"><ClipboardCheck size={26} aria-hidden /><span>Check specification</span></button>
              <Rows>
                <Small icon={ListChecks} label="Match project" onClick={toggleMatch} pressed={panel === 'match'} />
                <Small icon={FileSpreadsheet} label="Compliance sheet" onClick={() => setPanel(panel === 'compliance' ? null : 'compliance')} pressed={panel === 'compliance'} />
              </Rows>
            </Group>
            <Group name="Output">
              <Big icon={FileText} label="Export Word" onClick={() => void exportAs('docx')} disabled={busy || !included} />
              <Big icon={FileType} label="Export PDF" onClick={() => void exportAs('pdf')} disabled={busy || !included} />
            </Group>
          </>
        ) : tab === 'setup' ? (
          <>
            <Group name="Design">
              <button type="button" className="prb-big" onClick={() => setPanel(panel === 'params' ? null : 'params')} aria-pressed={panel === 'params'} title="Design parameters"><SlidersHorizontal size={26} aria-hidden /><span>Design parameters</span></button>
            </Group>
            <Group name="Information">
              <Big icon={ListPlus} label="Add detail" onClick={() => save(addDetail(doc))} />
            </Group>
            <Group name="Logo">
              <Big icon={ImagePlus} label="Choose logo" onClick={() => logoFile.current?.click()} />
              <Big icon={ImageMinus} label="Use project logo" onClick={() => save(withSetup(doc, { logo: undefined }))} disabled={!doc.setup?.logo} />
            </Group>
            <Group name="Pages">
              <Rows>
                <Small icon={BookOpen} label="Cover page" onClick={() => save(withCover(doc, { on: !setup.cover.on }))} pressed={setup.cover.on} />
                <Small icon={TableOfContents} label="Contents page" onClick={() => save(withContents(doc, { on: !setup.contents.on }))} pressed={setup.contents.on} />
              </Rows>
            </Group>
            <Group name="Page">
              <button type="button" className="prb-big" onClick={() => setPanel(panel === 'styles' ? null : 'styles')} aria-pressed={panel === 'styles'} title="Document styles"><Type size={26} aria-hidden /><span>Document styles</span></button>
              <Big icon={RotateCcw} label="Default page setup" onClick={resetPageSetup} disabled={!hasPageSetup} />
            </Group>
            <Group name="Output">
              <Big icon={FileText} label="Export Word" onClick={() => void exportAs('docx')} disabled={busy || !included} />
              <Big icon={FileType} label="Export PDF" onClick={() => void exportAs('pdf')} disabled={busy || !included} />
            </Group>
          </>
        ) : tab === 'insert' ? (
          <>
            <Group name="References">
              <button type="button" className="prb-big" onClick={() => setSide(refOpen ? 'sections' : 'refs')} aria-pressed={refOpen} title="Clause reference"><Link size={26} aria-hidden /><span>Clause reference</span></button>
            </Group>
            <Group name="Tables">
              <Big icon={TableIcon} label="Add table" onClick={() => addBlock('table', { table: { rows: [['', '', ''], ['', '', ''], ['', '', '']] } }, 'Table added: 3 × 3')} />
              <Rows><Small icon={ClipboardPaste} label="Paste cells" onClick={pasteCells} /></Rows>
              {sheets.length > 0 && (
                <select className="spx-insert" aria-label="Table from sheet" value="" title="Copy one of the project's sheets into the text as a table" onChange={(e) => fromSheet(e.target.value)}>
                  <option value="">Table from sheet…</option>
                  {sheets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              )}
            </Group>
            <Group name="Live schedules">
              <Rows>
                <Small icon={Rows3} label="Board schedule" onClick={() => addSchedule({ kind: 'boards' })} />
                <Small icon={Cable} label="Cable schedule" onClick={() => addSchedule({ kind: 'cables' })} />
                <Small icon={Zap} label="Transformer schedule" onClick={() => addSchedule({ kind: 'transformers' })} />
                <Small icon={ListOrdered} label="Load summary" onClick={() => addSchedule({ kind: 'loads' })} />
              </Rows>
              {sheets.length > 0 && (
                <select className="spx-insert" aria-label="Live table from sheet" value="" title="A table that follows one of the project's sheets" onChange={(e) => { const x = sheets.find((y) => y.id === e.target.value); if (x) addSchedule({ kind: 'sheet', sheetId: x.id, sheetName: x.name }); }}>
                  <option value="">Live table from sheet…</option>
                  {sheets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              )}
            </Group>
            <Group name="Picture and page">
              <Big icon={ImageIcon} label="Add picture" onClick={() => picFile.current?.click()} />
              <Rows><Small icon={SeparatorHorizontal} label="Page break" onClick={() => { if (clause) save(withClause(doc, section.id, clause.id, { breakBefore: !clause.breakBefore })); }} disabled={!clause} pressed={!!clause?.breakBefore} /></Rows>
            </Group>
            <Group name="Project data">
              {fieldPicker}
              <Big icon={LibraryBig} label="Clause library" onClick={focusLibrary} />
            </Group>
          </>
        ) : (
          <>
            <Group name="Clipboard">
              <Big icon={ClipboardPaste} label="Paste" onClick={pasteFromClipboard} />
              <Rows>
                <Small icon={Scissors} label="Cut" onClick={() => copyOrCut(true)} disabled={!clause} />
                <Small icon={Copy} label="Copy" onClick={() => copyOrCut(false)} disabled={!clause} />
                <Small icon={Paintbrush} label="Copy format" onClick={copyFormat} disabled={!copiedFmt && (!clause || isBlock)} pressed={!!copiedFmt} />
              </Rows>
            </Group>
            <Group name="Font">
              <Icons>
                <IconTool icon={Bold} label="Bold" onClick={() => toggleFormat('b')} disabled={!clause || isBlock || clause.kind === 'heading'} pressed={!!clause && !isBlock && hasMark(clause, 'b', selRange ?? undefined)} />
                <IconTool icon={Italic} label="Italic" onClick={() => toggleFormat('i')} disabled={!clause || isBlock || clause.kind === 'note'} pressed={!!clause && !isBlock && hasMark(clause, 'i', selRange ?? undefined)} />
                <IconTool icon={Underline} label="Underline" onClick={() => toggleFormat('u')} disabled={!clause || isBlock} pressed={!!clause && !isBlock && hasMark(clause, 'u', selRange ?? undefined)} />
                <IconTool icon={AlignLeft} label="Align left" onClick={() => setAlign(undefined)} disabled={!clause || isBlock || clause.kind === 'heading'} pressed={!!clause && !isBlock && clause.kind !== 'heading' && clause.align !== 'justify'} />
                <IconTool icon={AlignJustify} label="Justify" onClick={() => setAlign('justify')} disabled={!clause || isBlock || clause.kind === 'heading'} pressed={!!clause && !isBlock && clause.kind !== 'heading' && clause.align === 'justify'} />
                <IconTool icon={RemoveFormatting} label="Clear format" onClick={clearClauseFormat} disabled={!clause || isBlock} />
              </Icons>
            </Group>
            <Group name="Editing">
              <Rows>
                <Small icon={Search} label="Find and replace" onClick={() => setPanel(panel === 'find' ? null : 'find')} pressed={panel === 'find'} />
                <Small icon={Undo2} label="Undo" onClick={onUndo} />
              </Rows>
            </Group>
            <Group name="Project data">
              <Rows><Small icon={Link2} label="Link values" onClick={() => { setLinkOff(new Set()); setPanel(panel === 'link' ? null : 'link'); }} pressed={panel === 'link'} /></Rows>
              <Braces size={26} aria-hidden style={{ color: 'var(--acc)' }} />
              {fieldPicker}
            </Group>
            <Group name="Clauses">
              <Big icon={ListOrdered} label="Add clause" onClick={() => add('clause')} />
              <Rows>
                <Small icon={Heading2} label="Add heading" onClick={() => add('heading')} />
                <Small icon={StickyNote} label="Add note" onClick={() => add('note')} />
                <Small icon={ArrowUp} label="Move up" onClick={() => { if (clause) save(moveClause(doc, section.id, clause.id, -1)); }} disabled={!clause || section.clauses[0].id === clause.id} />
                <Small icon={ArrowDown} label="Move down" onClick={() => { if (clause) save(moveClause(doc, section.id, clause.id, 1)); }} disabled={!clause || section.clauses[section.clauses.length - 1].id === clause.id} />
                <Small icon={Trash2} label="Delete clause" onClick={dropClause} disabled={!clause} />
                <Small icon={IndentIncrease} label="Indent" onClick={() => { if (clause) save(indentClause(doc, section.id, clause.id, 1)); }} disabled={!clause || shownLevel >= maxLevel(clause.kind)} />
                <Small icon={IndentDecrease} label="Outdent" onClick={() => { if (clause) save(indentClause(doc, section.id, clause.id, -1)); }} disabled={!clause || shownLevel <= minLevel} />
                <Small icon={SeparatorHorizontal} label="Page break" onClick={() => { if (clause) save(withClause(doc, section.id, clause.id, { breakBefore: !clause.breakBefore })); }} disabled={!clause} pressed={!!clause?.breakBefore} />
                <Small icon={List} label="Bullets" onClick={toggleBullet} disabled={!clause || clause.kind !== 'clause'} pressed={!!clause && clause.kind === 'clause' && !!clause.bullet} />
              </Rows>
            </Group>
            <Group name="Styles">
              <Rows>
                <Small icon={Heading1} label="Clause heading" onClick={() => { if (clause && !isBlock) setKind('heading'); }} disabled={!clause || isBlock} pressed={clause?.kind === 'heading'} />
                <Small icon={Pilcrow} label="Clause" onClick={() => { if (clause && !isBlock) setKind('clause'); }} disabled={!clause || isBlock} pressed={clause?.kind === 'clause'} />
                <Small icon={StickyNote} label="Note" onClick={() => { if (clause && !isBlock) setKind('note'); }} disabled={!clause || isBlock} pressed={clause?.kind === 'note'} />
              </Rows>
            </Group>
          </>
        )}
      </PageRibbon>

      <div className="spx-strip">
        <span>Document: <b>{doc.title}</b>{info.number?.trim() ? <> · {info.number.trim()}</> : null}{info.status?.trim() ? <> · {info.status.trim()}</> : null}</span>
        <span>{setup.cover.on ? 'Cover page' : 'No cover page'} · {setup.contents.on ? 'contents page' : 'no contents page'}</span>
        <span>{setup.paper} {setup.landscape ? 'landscape' : 'portrait'}{setup.watermark ? <> · watermark <b>{setup.watermark}</b></> : null}</span>
        <span>{lastRev ? (changes.issued ? <>Revision <b>{lastRev.id}</b> issued {fmtDate(lastRev.date)}</> : <>Draft of revision <b>{changes.rev}</b> · {changes.count} change{changes.count === 1 ? '' : 's'} since {changes.base}</>) : 'No revision issued yet'}</span>
        <span>{included} of {doc.sections.length} sections included</span>
        <span>{view.blocks.reduce((n, b) => n + b.lines.reduce((m, l) => m + l.runs.filter((r) => 'field' in r && !r.ref).length, 0), 0)} project values</span>
        {view.missing.length ? <span className="bad">{view.missing.length} missing: {[...new Set(view.missing.map((m) => m.label))].join(', ')}</span> : <span>None missing</span>}
        {view.broken.length > 0 && <span className="bad">{view.broken.length} reference{view.broken.length === 1 ? '' : 's'} to look at</span>}
        {diffCount > 0 && <span>{diffCount} typed value{diffCount === 1 ? ' differs' : 's differ'} from the project</span>}
        {matchRows.length > 0 && <span>Match project: {matchRows.length} to look at</span>}
      </div>

      <input ref={picFile} type="file" accept="image/png,image/jpeg" aria-label="Picture file" hidden onChange={(e) => { addPicture(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      <input ref={logoFile} type="file" accept="image/png,image/jpeg" aria-label="Logo picture" hidden onChange={(e) => { readLogo(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      <input ref={specFile} type="file" accept={`.${SPEC_FILE_EXT},application/json`} aria-label="Specification file" hidden onChange={(e) => { void openSpecFile(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      {findOpen && (
        <section className="spx-card" aria-label="Find and replace" onKeyDown={(e) => { if (e.key === 'Escape') setPanel(null); }}>
          <h4>Find and replace</h4>
          <div className="spx-form" style={{ maxWidth: 900, gridTemplateColumns: 'auto minmax(0, 1fr) auto minmax(0, 1fr)' }}>
            <label>Find</label>
            <input aria-label="Find" value={findQuery} placeholder="Text to find" onChange={(e) => { setFindQuery(e.target.value); setHitIndex(0); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); stepHit(1); } else if (e.key === 'Escape') setPanel(null); }} />
            <label>Replace with</label>
            <input aria-label="Replace with" value={replaceText} placeholder="Replacement text" onChange={(e) => setReplaceText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setPanel(null); }} />
          </div>
          <div className="spx-find-row">
            <label className="spx-tick"><input type="checkbox" checked={matchCase} onChange={(e) => { setMatchCase(e.target.checked); setHitIndex(0); }} /> Match case</label>
            <label className="spx-tick"><input type="checkbox" checked={wholeWord} onChange={(e) => { setWholeWord(e.target.checked); setHitIndex(0); }} /> Whole word</label>
            <label className="spx-tick"><input type="checkbox" checked={thisSectionOnly} onChange={(e) => { setThisSectionOnly(e.target.checked); setHitIndex(0); }} /> This section only</label>
          </div>
          <div className="spx-blk-tools">
            <button type="button" onClick={() => stepHit(-1)} disabled={!hits.length}>Previous</button>
            <button type="button" onClick={() => stepHit(1)} disabled={!hits.length}>Next</button>
            <button type="button" onClick={replaceCurrent} disabled={!hits.length}>Replace</button>
            <button type="button" onClick={replaceAllHits} disabled={!hits.length}>Replace all</button>
            <button type="button" onClick={() => setPanel(null)}>Close</button>
            <span className="spx-note">{hits.length ? `Match ${curHitIdx + 1} of ${hits.length}. Project values are never changed by a replace.` : 'No match. Project values are never changed by a replace.'}</span>
          </div>
        </section>
      )}
      {panel === 'save' && tab !== 'setup' && tab !== 'review' && (
        <section className="spx-card" aria-label="Save as template">
          <h4>Save as template</h4>
          <div className="spx-form" style={{ maxWidth: 640 }}>
            <label>What to save</label>
            <select aria-label="What to save" value={tplKind} onChange={(e) => setTplKind(e.target.value as SpecTemplateKind)}>
              <option value="clauses">{clause ? (clause.kind === 'heading' ? 'The selected heading with its clauses' : 'The selected line') : 'A heading with its clauses (click one first)'}</option>
              <option value="section">This section — {section.title}</option>
              <option value="spec">The whole specification, with its page setup</option>
            </select>
            <label>Template name</label>
            <input ref={saveName} aria-label="Template name" value={tplName} placeholder="e.g. MCCB — moulded case circuit breakers" onChange={(e) => setTplName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveTemplate(); }} />
          </div>
          <div className="spx-blk-tools">
            <button type="button" onClick={saveTemplate} disabled={!!tplError}>Save template</button>
            <button type="button" onClick={() => setPanel(null)}>Close</button>
            <span>{tplName && tplError ? tplError : 'Fields stay fields: the template fills in from the project it is used in. A template of the same name and kind is replaced.'}</span>
          </div>
        </section>
      )}
      <input ref={wordFile} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" aria-label="Word document" hidden onChange={(e) => { void openWord(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      {panel === 'link' && tab !== 'setup' && tab !== 'review' && (
        <section className="spx-card" aria-label="Link values to the project">
          <h4>Link values to the project</h4>
          {suggestions.length === 0 && <p className="spx-note">No project value is typed in the wording. Where a clause should follow the project, click it and use Insert field.</p>}
          {suggestions.map((x) => (
            <label key={x.key} className="spx-tick">
              <input type="checkbox" aria-label={`Link ${x.label}`} checked={!linkOff.has(x.key)} onChange={(e) => { const next = new Set(linkOff); if (e.target.checked) next.delete(x.key); else next.add(x.key); setLinkOff(next); }} />
              <span><b>{x.value}</b> → {x.label} <span className="spx-note">· typed in {x.count} place{x.count === 1 ? '' : 's'}</span></span>
            </label>
          ))}
          <p className="spx-note">A linked value becomes a field: it then changes with the project, and shows DATA REQUIRED if the project loses it. Untick a value that only happens to be the same (a rating that is not this board’s). Whole words only; fields already in the text are left alone.</p>
          <div className="spx-blk-tools">
            <button type="button" onClick={linkChosen} disabled={suggestions.every((x) => linkOff.has(x.key))}>Link the ticked values</button>
            <button type="button" onClick={() => setPanel(null)}>Close</button>
          </div>
        </section>
      )}
      {panel === 'library' && tab !== 'setup' && tab !== 'review' && (
        <section className="spx-card" aria-label="Templates">
          <h4>Templates</h4>
          {templates.length === 0 && <p className="spx-note">No templates yet. Write a product specification once — a heading with its clauses, a section or the whole document — then use Save as template.</p>}
          {templates.map((t) => (
            <div key={t.id} className="spx-tpl">
              <span><b>{t.name}</b><br /><span className="spx-note">{TEMPLATE_KINDS[t.kind]} · {templateSummary(t)} · saved {t.updatedAt}</span></span>
              <button type="button" aria-label={`Use template ${t.name}`} onClick={() => putTemplate(t)}>{t.kind === 'spec' ? 'Replace specification' : t.kind === 'section' ? 'Add after this section' : 'Add here'}</button>
              <button type="button" aria-label={`Delete template ${t.name}`} title="Delete this template from the library" onClick={() => { if (keepTemplates(removeTemplate(templates, t.id))) onStatus?.(`Template deleted: ${t.name}`); }}><Trash2 size={15} aria-hidden /></button>
            </div>
          ))}
          <p className="spx-note">Clauses go in after the clause being edited (at the end of the section when none). The library is kept on this computer and synced with your LV Database library file.</p>
          <div className="spx-blk-tools"><button type="button" onClick={() => setPanel(null)}>Close</button></div>
        </section>
      )}
      {tab === 'review' ? (
        panel === 'match' ? (() => {
          const addOrTick = matchRows.filter((r) => r.action !== 'untick');
          const toUntick = matchRows.filter((r) => r.action === 'untick');
          const chosenCount = matchRows.filter(matchChecked).length;
          const setChoice = (key: MatchKey, on: boolean) => { const next = new Map(matchPick); next.set(key, on); setMatchPick(next); };
          const renderRow = (r: MatchRow) => {
            const label = r.action === 'untick' ? (view.blocks.find((b) => b.id === r.sectionId)?.heading ?? r.title) : r.title;
            return (
              <tr key={r.sectionId ? `${r.key}:${r.sectionId}` : r.key}>
                <td><input type="checkbox" aria-label={`Match ${r.title}`} checked={matchChecked(r)} onChange={(e) => setChoice(r.key, e.target.checked)} /></td>
                <td>{label}</td>
                <td>{r.found}</td>
                <td>{r.what}</td>
              </tr>
            );
          };
          return (
            <section className="spx-card" aria-label="Match the sections to the project">
              <h4>Match the sections to the project</h4>
              <p className="spx-note">Nothing is changed until you press Apply. Your own wording is never deleted: a section taken out is only unticked.</p>
              {matchRows.length === 0 ? (
                <p className="spx-note">The sections match the project.</p>
              ) : (
                <table className="spx-revs"><tbody>
                  <tr><th /><th>Section</th><th>Found in the project</th><th>What Apply does</th></tr>
                  {addOrTick.length > 0 && <tr><th colSpan={4}>In the project, not in the specification</th></tr>}
                  {addOrTick.map(renderRow)}
                  {toUntick.length > 0 && <tr><th colSpan={4}>In the specification, not found in the project</th></tr>}
                  {toUntick.map(renderRow)}
                </tbody></table>
              )}
              <div className="spx-blk-tools">
                <button type="button" onClick={applyMatches} disabled={chosenCount === 0}>Apply {chosenCount} change{chosenCount === 1 ? '' : 's'}</button>
                <button type="button" onClick={() => setPanel(null)}>Close</button>
              </div>
            </section>
          );
        })() : (
        <>
          {panel === 'check' && (() => {
            const missCount = checkItems.filter((x) => x.kind === 'missing').length;
            const refCount = checkItems.filter((x) => x.kind === 'reference').length;
            const secCount = checkItems.filter((x) => x.kind === 'section').length;
            const shownItems = activeCheckKind === 'all' ? checkItems : checkItems.filter((x) => x.kind === activeCheckKind);
            const kindLabel: Record<CheckKind, string> = { different: 'Different value', missing: 'Missing data', reference: 'Reference', section: 'Section' };
            return (
              <section className="spx-card" aria-label="Check of the specification">
                <h4>Check of the specification</h4>
                <div className="spx-blk-tools">
                  <button type="button" aria-pressed={activeCheckKind === 'all'} onClick={() => setCheckKind('all')}>All {checkItems.length}</button>
                  <button type="button" aria-pressed={activeCheckKind === 'different'} onClick={() => setCheckKind('different')}>Different value {diffCount}</button>
                  <button type="button" aria-pressed={activeCheckKind === 'missing'} onClick={() => setCheckKind('missing')}>Missing data {missCount}</button>
                  <button type="button" aria-pressed={activeCheckKind === 'reference'} onClick={() => setCheckKind('reference')}>References {refCount}</button>
                  <button type="button" aria-pressed={activeCheckKind === 'section'} onClick={() => setCheckKind('section')}>Sections {secCount}</button>
                  <span className="spx-note">Click a row to open its clause. Nothing here is printed.</span>
                  <button type="button" onClick={() => setPanel(null)}>Close</button>
                </div>
                {checkItems.length === 0 ? (
                  <p className="spx-note">Nothing to look at: no missing data, every typed rating found in the project, and the sections match.</p>
                ) : (
                  <table className="spx-revs"><tbody>
                    <tr><th>Clause</th><th>Kind</th><th>What was found</th><th>Fix</th></tr>
                    {shownItems.map((it) => {
                      const canOpen = !!it.sectionId;
                      const openLabel = it.clauseId ? `Open clause ${it.ref}` : `Open section ${it.ref === 'None' ? doc.sections.find((s) => s.id === it.sectionId)?.title ?? '' : it.ref}`;
                      return (
                        <tr key={it.id} className={canOpen ? 'go' : ''} onClick={canOpen ? () => openCheckItem(it) : undefined}>
                          <td>{canOpen ? <button type="button" className="spx-link" aria-label={openLabel} onClick={(e) => { e.stopPropagation(); openCheckItem(it); }}>{it.ref}</button> : it.ref}</td>
                          <td>{kindLabel[it.kind]}</td>
                          <td>{it.found}</td>
                          <td>{it.fix ? <button type="button" className="spx-fix" onClick={(e) => { e.stopPropagation(); applyCheckFix(it); }}>{it.fix.label}</button> : it.kind === 'missing' ? 'Set it in the project' : ''}</td>
                        </tr>
                      );
                    })}
                  </tbody></table>
                )}
              </section>
            );
          })()}
          {panel === 'compliance' && (() => {
            const byId = new Map(view.blocks.map((b) => [b.id, b]));
            const picked = view.blocks.filter((b) => compIds.has(b.id));
            const pickedClauses = picked.reduce((sum, b) => sum + blockClauses(b), 0);
            const shownGroups = groups.filter((g) => g.included > 0);
            return (
              <section className="spx-card" aria-label="Specification compliance sheet">
                <h4>Specification compliance sheet</h4>
                <p className="spx-note">An Excel file for the contractor to answer clause by clause. Tick the sections of this submittal; only sections included in the specification are listed.</p>
                <div className="spx-form spx-comp-row">
                  <label htmlFor="spx-comp-no">Submittal no.</label>
                  <input id="spx-comp-no" type="text" aria-label="Submittal no." value={compNo} placeholder="e.g. MS-012" onChange={(e) => setCompNo(e.target.value)} />
                  <label htmlFor="spx-comp-title">Submittal title</label>
                  <input id="spx-comp-title" type="text" aria-label="Submittal title" value={compTitle} placeholder="e.g. LV switchboards and distribution boards" onChange={(e) => setCompTitle(e.target.value)} />
                </div>
                <div className="spx-blk-tools">
                  <button type="button" onClick={() => setCompIds(new Set(view.blocks.map((b) => b.id)))}>All</button>
                  <button type="button" onClick={() => setCompIds(new Set())}>None</button>
                </div>
                <div className="spx-comp-cols">
                  {shownGroups.map((g) => (
                    <div key={g.id} className="spx-comp-grp">
                      <div className="spx-comp-gh">{g.name}</div>
                      {g.sections.filter((s) => s.included).map((s) => {
                        const b = byId.get(s.id);
                        if (!b) return null;
                        const n = blockClauses(b);
                        return (
                          <label key={s.id} className="spx-tick">
                            <input
                              type="checkbox"
                              checked={compIds.has(s.id)}
                              onChange={(e) => setCompIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(s.id); else next.delete(s.id);
                                return next;
                              })}
                            />
                            <span>{b.no} {b.title}</span>
                            <span className="spx-comp-c">{n} clause{n === 1 ? '' : 's'}</span>
                          </label>
                        );
                      })}
                    </div>
                  ))}
                </div>
                <div className="spx-blk-tools">
                  <button type="button" onClick={() => void exportCompliance()} disabled={busy || picked.length === 0 || pickedClauses === 0}>
                    Export {picked.length} section{picked.length === 1 ? '' : 's'} to Excel
                  </button>
                  <button type="button" onClick={() => setPanel(null)}>Close</button>
                  <span className="spx-note">{picked.length === 0 ? 'Tick at least one section.' : `${pickedClauses} clause${pickedClauses === 1 ? '' : 's'} to answer.`}</span>
                </div>
              </section>
            );
          })()}
        <div className="spx-setup">
          <section className="spx-card" aria-label="Revisions">
            <h4>Revisions of this specification</h4>
            {revs.length === 0 && <p className="spx-note">None issued yet. The specification has revisions of its own, apart from the project’s: issue one when the wording goes out, and the next changes are tracked against it.</p>}
            {revs.length > 0 && (
              <table className="spx-revs"><tbody>
                <tr><th>Rev</th><th>Date</th><th>Description</th><th>By</th></tr>
                {revs.map((r) => <tr key={r.id}><td>{r.id}</td><td>{fmtDate(r.date)}</td><td>{r.description}</td><td>{r.by ?? ''}</td></tr>)}
              </tbody></table>
            )}
            <div className="spx-form" style={{ marginTop: 12 }}>
              <label>Next revision</label>
              <input aria-label="Revision id" value={revId} placeholder={nextRevisionId(revs)} onChange={(e) => setRevId(e.target.value)} />
              <label>Description</label>
              <input aria-label="Revision description" value={revNote} placeholder="e.g. Issued for tender" onChange={(e) => setRevNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') issue(); }} />
              <label>By</label>
              <input aria-label="Revision by" value={revBy} placeholder="Initials" onChange={(e) => setRevBy(e.target.value)} />
            </div>
            <div className="spx-blk-tools">
              <button type="button" onClick={issue} disabled={!!issueError}>Issue revision {idToIssue}</button>
              <span>{issueError ?? 'Issuing keeps the wording as it stands; later edits show as changes against it.'}</span>
            </div>
            <p className="spx-note">Once issued, the revision table on the cover and the “Revision and date” field follow these revisions instead of the project’s.</p>
          </section>

          <section className="spx-card" aria-label="Changes">
            <h4>{changes.base ? `Changes in revision ${changes.rev}${changes.issued ? '' : ' (draft)'} — against revision ${changes.base}` : 'Changes'}</h4>
            {!changes.base && <p className="spx-note">{revs.length === 0 ? 'Changes are listed once a revision is issued and the wording is edited.' : `Revision ${lastRev!.id} is the first: there is no earlier revision to compare it with. Edit the wording and the changes since ${lastRev!.id} are listed here.`}</p>}
            {changes.base && changeList.length === 0 && <p className="spx-note">No changes.</p>}
            {changeList.length > 0 && (
              <table className="spx-revs"><tbody>
                <tr><th>Clause</th><th>Change</th><th>Text</th></tr>
                {changeList.map((r, i) => (
                  <tr key={i} className={r.sectionId ? 'go' : ''} onClick={r.sectionId ? () => { setSectionId(r.sectionId!); setClauseId(null); setTab('home'); } : undefined} title={r.sectionId ? 'Open this section' : undefined}>
                    <td>{r.ref}</td><td>{r.what}</td><td>{r.text}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
            <p className="spx-note">Show changes sets how these print: a grey highlight, a revision cloud round the line (a box in the Word file), a revision mark △{changes.rev}, the deleted words struck through, and this list as a page after the contents. A clause that was moved, a project value that changed in a field and a live schedule whose rows changed are listed too.</p>
          </section>
        </div>
        </>
        )
      ) : tab === 'setup' ? (
        <>
        {panel === 'styles' && (() => {
          const isStandard = sameStyle(docStyle, {});
          const styleChoice = isStandard ? 'standard' : officeStyle !== undefined && sameStyle(docStyle, officeStyle) ? 'office' : 'custom';
          const hereFonts = fontsHere();
          const curFont = docStyle.font ?? STYLE_STANDARD.font;
          const missingFont = docStyle.font && !hereFonts.includes(docStyle.font) ? docStyle.font : undefined;
          const saveOffice = () => {
            if (saveOfficeStyle(docStyle)) {
              setOfficeStyle(docStyle);
              onStatus?.('Saved as your office style — choose it under Style in any project');
            } else {
              onStatus?.('Office style: this computer’s storage did not take it (it may be full)');
            }
          };
          return (
            <section className="spx-card spx-sty" aria-label="Document styles" onKeyDown={(e) => { if (e.key === 'Escape') setPanel(null); }}>
              <h4>Document styles</h4>
              <p className="spx-note">The look of the printed specification. The PDF and the Word file both follow it.</p>
              <div className="spx-sty-cols">
                <div className="spx-sty-col">
                  <div className="spx-form">
                    <label>Style</label>
                    <select aria-label="Style" value={styleChoice} onChange={(e) => { if (e.target.value === 'standard') save(setStyle(doc, undefined)); else if (e.target.value === 'office' && officeStyle !== undefined) save(setStyle(doc, officeStyle)); }}>
                      <option value="standard">Standard</option>
                      <option value="office" disabled={officeStyle === undefined}>My office style</option>
                      <option value="custom" disabled>This specification only</option>
                    </select>
                    <label>Font</label>
                    <select aria-label="Font" value={curFont} onChange={(e) => save(withStyle(doc, { font: e.target.value }))}>
                      {hereFonts.map((f) => <option key={f} value={f}>{f}</option>)}
                      {missingFont && <option value={missingFont}>{`${missingFont} (not on this computer)`}</option>}
                    </select>
                    <label>Text size</label>
                    <select aria-label="Text size" value={String(docStyle.textPt ?? STYLE_STANDARD.textPt)} onChange={(e) => save(withStyle(doc, { textPt: Number(e.target.value) }))}>
                      {numOptions(STYLE_TEXT_PTS, docStyle.textPt).map((v) => <option key={v} value={String(v)}>{`${v} pt`}</option>)}
                    </select>
                    <label>Line spacing</label>
                    <select aria-label="Line spacing" value={String(docStyle.line ?? STYLE_STANDARD.line)} onChange={(e) => save(withStyle(doc, { line: Number(e.target.value) }))}>
                      {numOptions(STYLE_LINES, docStyle.line).map((v) => <option key={v} value={String(v)}>{String(v)}</option>)}
                    </select>
                    <label>Section title</label>
                    <select aria-label="Section title" value={docStyle.title ?? ''} onChange={(e) => save(withStyle(doc, { title: e.target.value === 'capitals-line' ? 'capitals-line' : undefined }))}>
                      <option value="">Plain</option>
                      <option value="capitals-line">Capitals, line under</option>
                    </select>
                    <label>Clause headings</label>
                    <select aria-label="Clause headings" value={String(docStyle.headPt ?? STYLE_STANDARD.headPt)} onChange={(e) => save(withStyle(doc, { headPt: Number(e.target.value) }))}>
                      {numOptions(STYLE_HEAD_PTS, docStyle.headPt).map((v) => <option key={v} value={String(v)}>{`Bold, ${v} pt`}</option>)}
                    </select>
                    <label>Number column</label>
                    <select aria-label="Number column" value={docStyle.noMm !== undefined ? String(docStyle.noMm) : ''} onChange={(e) => save(withStyle(doc, { noMm: e.target.value ? Number(e.target.value) : undefined }))}>
                      <option value="">Standard</option>
                      {numOptions(STYLE_NO_MMS, docStyle.noMm).map((v) => <option key={v} value={String(v)}>{`${v} mm`}</option>)}
                    </select>
                    <label>Table heading</label>
                    <select aria-label="Table heading" value={docStyle.tableHead ?? ''} onChange={(e) => save(withStyle(doc, { tableHead: e.target.value === 'grey' ? 'grey' : undefined }))}>
                      <option value="">Plain</option>
                      <option value="grey">Grey</option>
                    </select>
                  </div>
                  {missingFont && <p className="spx-note">{`The PDF prints in Arial on this computer. The Word file keeps ${missingFont}.`}</p>}
                </div>
                <div className="spx-sty-col">
                <div className={`${paperSty.className} spx-sty-sample`} aria-label="Sample of the style" style={paperSty.style}>
                  {docStyle.title === 'capitals-line' ? <h5 className="spx-sty-sn"><span>4</span><span>LV switchboards</span></h5> : <h5>4 LV switchboards</h5>}
                  <div className="spx-line h"><span>4.1</span><span>General</span></div>
                  <div className="spx-line"><span>4.1.1</span><span>Every device shall be labelled with its circuit reference, and live parts shall be guarded when a door is open.</span></div>
                  <div className="spx-line blk">
                    <table className="spx-tb">
                      <thead><tr><th>Item</th><th>Required</th></tr></thead>
                      <tbody><tr><td>Frequency</td><td>50 Hz</td></tr></tbody>
                    </table>
                  </div>
                </div>
                  <div className="spx-blk-tools">
                    <button type="button" onClick={saveOffice}>Save as my office style</button>
                    <button type="button" disabled={isStandard} onClick={() => save(setStyle(doc, undefined))}>Standard (as today)</button>
                    <button type="button" onClick={() => setPanel(null)}>Close</button>
                  </div>
                  <p className="spx-note">An office style is kept on this computer and offered in every project.</p>
                </div>
              </div>
            </section>
          );
        })()}
        {panel === 'params' && (() => {
          const projectRows = PROJECT_PARAMS.flatMap((key) => {
            const f = fields.find((x) => x.key === key);
            if (!f) return [];
            const uses = fieldClauses(doc, key);
            return f.value !== undefined || uses > 0 ? [{ key, label: f.label, value: f.value, uses }] : [];
          });
          const ownParams = doc.params ?? [];
          return (
            <section ref={paramsCard} className="spx-card spx-par" aria-label="Design parameters" onKeyDown={(e) => { if (e.key === 'Escape') setPanel(null); }}>
              <h4>Design parameters</h4>
              <p className="spx-note">Set these once, before writing. In a clause, choose one from Insert field on the Insert tab: every clause that uses it follows when the value changes.</p>
              <div className="spx-par-cols">
                <div className="spx-par-col">
                  <h5>From the project settings</h5>
                  <table className="spx-par-tb">
                    <thead><tr><th>Parameter</th><th>Value</th><th className="spx-par-num">Clauses</th></tr></thead>
                    <tbody>
                      {projectRows.map((row) => (
                        <tr key={row.key}>
                          <td>{row.label}</td>
                          <td>{row.value !== undefined ? row.value : <span className="spx-par-bad">Not set</span>}</td>
                          <td className="spx-par-num">{row.uses}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="spx-note">Read only here. Change them in the project settings, so the specification and the calculations always agree.</p>
                </div>
                <div className="spx-par-col">
                  <h5>Set for this specification</h5>
                  {ownParams.length === 0 ? (
                    <p className="spx-note">None yet. Use Add parameter for a value the project does not hold, such as the outdoor temperature.</p>
                  ) : (
                    <table className="spx-par-tb">
                      <thead><tr><th>Parameter</th><th className="spx-par-val">Value</th><th className="spx-par-unit">Unit</th><th className="spx-par-num">Clauses</th><th /></tr></thead>
                      <tbody>
                        {ownParams.map((pr) => (
                          <tr key={pr.id}>
                            <td><Entry label={`Parameter ${pr.id} name`} value={pr.name} list="spx-par-names" onSave={(v) => renameParam(pr, v)} /></td>
                            <td className="spx-par-val"><Entry label={`Parameter ${pr.id} value`} value={pr.value} placeholder="Not set" className={pr.value.trim() ? undefined : 'spx-par-empty'} onSave={(v) => save(withParam(doc, pr.id, { value: v }))} /></td>
                            <td className="spx-par-unit"><Entry label={`Parameter ${pr.id} unit`} value={pr.unit ?? ''} onSave={(v) => save(withParam(doc, pr.id, { unit: v }))} /></td>
                            <td className="spx-par-num">{fieldClauses(doc, `param.${pr.id}`)}</td>
                            <td><button type="button" className="spx-par-rm" aria-label={`Remove parameter ${pr.name || pr.id}`} title="Remove this parameter" onClick={() => dropParam(pr.id)}><Trash2 size={16} aria-hidden /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <datalist id="spx-par-names">{PARAM_NAMES.map((x) => <option key={x.name} value={x.name} />)}</datalist>
                  <div className="spx-blk-tools">
                    <button type="button" onClick={addNewParam}>Add parameter</button>
                    <button type="button" onClick={() => setPanel(null)}>Close</button>
                  </div>
                </div>
              </div>
            </section>
          );
        })()}
        <div className="spx-setup">
          <section className="spx-card" aria-label="Document and parties">
            <h4>Document and parties</h4>
            <div className="spx-form">
              <label>Document title</label><Entry label="Document title" value={doc.title} onSave={(v) => save(withTitle(doc, v))} />
              <label>Document number</label><Entry label="Document number" value={info.number ?? ''} onSave={(v) => save(withInfo(doc, { number: v }))} />
              <label>Status</label><Entry label="Status" value={info.status ?? ''} placeholder="e.g. For tender" onSave={(v) => save(withInfo(doc, { status: v }))} />
              {SPEC_PARTIES.map((x) => { const from = x.from(project)?.trim(); return [<label key={`${x.key}l`}>{x.label}</label>, <Entry key={x.key} label={x.label} value={info[x.key] ?? ''} placeholder={from ? `From the project: ${from}` : undefined} onSave={(v) => save(withInfo(doc, { [x.key]: v }))} />]; })}
            </div>
            <p className="spx-note">A party left blank is read from the project information where the project has it. Each of these is a field you can put in a clause, the header or the footer.</p>
          </section>

          <section className="spx-card" aria-label="Additional details">
            <h4>Additional details</h4>
            {(info.details ?? []).length === 0 && <p className="spx-note">None yet. Use Add detail for anything else the document needs — plot number, contract number, authority, a second consultant.</p>}
            {(info.details ?? []).map((d) => (
              <div key={d.id} className="spx-det">
                <Entry label={`Detail ${d.id} name`} value={d.name} placeholder="Name" onSave={(v) => save(withDetail(doc, d.id, { name: v }))} />
                <Entry label={`Detail ${d.id} value`} value={d.value} placeholder="Value" onSave={(v) => save(withDetail(doc, d.id, { value: v }))} />
                <button type="button" aria-label={`Remove detail ${d.name || d.id}`} title="Remove this detail" onClick={() => dropDetail(d.id)}><Trash2 size={16} aria-hidden /></button>
                <span className="spx-key">Field: {'{{'}detail.{d.id}{'}}'}</span>
              </div>
            ))}
            <p className="spx-note">Details with a value print under the title on the first page, after the parties.</p>
          </section>

          <section className="spx-card" aria-label="Cover page and contents page">
            <h4>Cover page and contents page</h4>
            <label className="spx-tick"><input type="checkbox" checked={setup.cover.on} onChange={(e) => save(withCover(doc, { on: e.target.checked }))} /> Cover page</label>
            <div className="spx-sub">
              {([['logo', 'Logo'], ['parties', 'Parties'], ['details', 'Additional details'], ['revisions', 'Revision table']] as const).map(([k, l]) => (
                <label key={k} className="spx-tick"><input type="checkbox" disabled={!setup.cover.on} checked={setup.cover[k]} aria-label={`Cover: ${l}`} onChange={(e) => save(withCover(doc, { [k]: e.target.checked }))} /> {l}</label>
              ))}
            </div>
            <div className="spx-form"><label>Note on the cover</label><Entry label="Note on the cover" value={doc.setup?.cover?.note ?? ''} placeholder="Blank for none" onSave={(v) => save(withCover(doc, { note: v.trim() || undefined }))} /></div>
            <label className="spx-tick"><input type="checkbox" checked={setup.contents.on} onChange={(e) => save(withContents(doc, { on: e.target.checked }))} /> Contents page</label>
            <div className="spx-sub">
              <label className="spx-tick"><input type="checkbox" disabled={!setup.contents.on} checked={setup.contents.headings} onChange={(e) => save(withContents(doc, { headings: e.target.checked }))} /> List the clause headings</label>
              <label className="spx-tick"><input type="checkbox" disabled={!setup.contents.on} checked={setup.contents.pageNumbers} onChange={(e) => save(withContents(doc, { pageNumbers: e.target.checked }))} /> Page numbers</label>
            </div>
            <p className="spx-note">The cover shows the title, the project, the document number, status and revision, with no header or footer. The revision table lists the project’s issued revisions ({specRevisionRows(project).length || 'none yet'}) until the specification has revisions of its own. In the Word file the contents page numbers are Word fields: Word fills them in when the file is opened.</p>
          </section>

          <section className="spx-card" aria-label="Page setup">
            <h4>Page setup</h4>
            <div className="spx-form">
              <label>Paper</label>
              <select aria-label="Paper" value={setup.paper} onChange={(e) => save(withSetup(doc, { paper: e.target.value as SpecPaper }))}><option value="A4">A4</option><option value="A3">A3</option></select>
              <label>Orientation</label>
              <select aria-label="Orientation" value={setup.landscape ? 'landscape' : 'portrait'} onChange={(e) => save(withSetup(doc, { landscape: e.target.value === 'landscape' }))}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select>
              <label>Margins, mm</label>
              <div className="spx-four">{MARGINS.map((m) => <Entry key={m} type="number" label={`Margin ${m}`} value={String(setup.marginsMm[m])} onSave={(v) => setMargin(m, v)} />)}</div>
            </div>
            <p className="spx-note">Margins in the order top, right, bottom, left; each between 5 and 60 mm. The header and footer print inside the top and bottom margins.</p>
          </section>

          <section className="spx-card" aria-label="Header, footer, logo and watermark">
            <h4>Header, footer, logo and watermark</h4>
            <div className="spx-form">
              <label>Header</label>
              <div className="spx-three">{SIDES.map((side, i) => <Entry key={side} label={`Header ${side}`} value={setup.header[i]} placeholder={side} onSave={(v) => setSlot('header', i, v)} />)}</div>
              <label>Footer</label>
              <div className="spx-three">{SIDES.map((side, i) => <Entry key={side} label={`Footer ${side}`} value={setup.footer[i]} placeholder={side} onSave={(v) => setSlot('footer', i, v)} />)}</div>
              <label>Logo</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}>
                {setup.logo ? <img className="spx-logo" src={setup.logo} alt="Logo" /> : <span className="spx-note">No logo — use Choose logo</span>}
                {setup.logo && <span className="spx-note">{doc.setup?.logo ? 'This specification’s own' : 'The project’s company logo'}</span>}
              </div>
              <label>Logo position</label>
              <select aria-label="Logo position" value={setup.logoPlace} onChange={(e) => save(withSetup(doc, { logoPlace: e.target.value as SpecLogoPlace }))}>{LOGO_PLACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <label>Watermark</label><Entry label="Watermark" value={doc.setup?.watermark ?? ''} placeholder="e.g. DRAFT — blank for none" onSave={(v) => save(withSetup(doc, { watermark: v.trim() || undefined }))} />
            </div>
            <p className="spx-note">Left, centre and right. Use any field, and {'{{'}page{'}}'} and {'{{'}pages{'}}'} for page numbers — the default footer is “{SPEC_SETUP.footer[2]}”. The logo takes the place of the text at its position. The watermark prints light grey behind the text of every page.</p>
            <div className={paperSty.className} aria-label="Header and footer as printed" style={paperSty.style ? { ...paperSty.style, padding: '14px 18px' } : { padding: '14px 18px' }}>
              <div className="spx-head">{setup.header.map((x, i) => <span key={i}>{setup.logo && setup.logoPlace === `header-${['left', 'center', 'right'][i]}` ? '[logo]' : slotText(x, doc, project)}</span>)}</div>
              <div className="spx-foot" style={{ marginTop: 6 }}>{setup.footer.map((x, i) => <span key={i}>{setup.logo && setup.logoPlace === `footer-${['left', 'center', 'right'][i]}` ? '[logo]' : slotText(x, doc, project)}</span>)}</div>
            </div>
          </section>
        </div>
        </>
      ) : (
      <div className="spx-cols">
        <section ref={refCard} className="spx-card spx-secs" aria-label={refOpen ? 'Clause reference' : 'Sections'} onKeyDown={(e) => { if (refOpen && e.key === 'Escape') setSide('sections'); }}>
          <div className="spx-tabs" role="tablist" aria-label="Left panel">
            <button type="button" role="tab" aria-selected={!refOpen} onClick={() => setSide('sections')}>Sections</button>
            <button type="button" role="tab" aria-selected={refOpen} onClick={() => setSide('refs')}>References</button>
          </div>
          {refOpen && (() => {
            const shownRefRows = refRows.slice(0, 60);
            const pickedIdx = shownRefRows.findIndex((r) => r.id === refPickId);
            const activeIdx = pickedIdx >= 0 ? pickedIdx : (shownRefRows.length ? 0 : -1);
            const chosenRef = activeIdx >= 0 ? shownRefRows[activeIdx] : undefined;
            const canInsert = Boolean(clause && !isBlock && chosenRef);
            const hereRef = clause && !isBlock ? view.refs.get(clause.id)?.text : undefined;
            return (
              <>
                <p className="spx-note spx-ref-note">
                  {clause && !isBlock
                    ? `Goes in where the cursor is, and follows the clause when the numbers change.${hereRef ? ` Now in ${hereRef}.` : ''}`
                    : 'Click the clause it goes in first.'}
                </p>
                <input type="search" aria-label="Find a clause" className="spx-find" placeholder="Number or words" value={refQuery}
                  onChange={(e) => setRefQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' && shownRefRows.length) { e.preventDefault(); setRefPickId(shownRefRows[Math.min(shownRefRows.length - 1, activeIdx + 1)].id); }
                    else if (e.key === 'ArrowUp' && shownRefRows.length) { e.preventDefault(); setRefPickId(shownRefRows[Math.max(0, activeIdx - 1)].id); }
                    else if (e.key === 'Enter') { e.preventDefault(); if (canInsert && chosenRef) insertField(refKey(chosenRef.id)); }
                  }} />
                <div className="spx-lib-foot spx-ref-go">
                  <button type="button" disabled={!canInsert} onClick={() => { if (chosenRef) insertField(refKey(chosenRef.id)); }}>{chosenRef ? `Insert “${chosenRef.ref.text}”` : 'Insert'}</button>
                  <button type="button" disabled={!canInsert} onClick={() => { if (chosenRef) insertField(refKey(chosenRef.id, true)); }}>Number only</button>
                </div>
                <div className="spx-ref-list" role="listbox" aria-label="Clauses">
                  {shownRefRows.length > 0 ? shownRefRows.map((row) => {
                    const on = chosenRef?.id === row.id;
                    return (
                      <button key={row.id} type="button" role="option" aria-selected={on} className={`spx-ref-row${on ? ' on' : ''}`}
                        onClick={() => setRefPickId(row.id)}
                        onDoubleClick={() => { setRefPickId(row.id); if (clause && !isBlock) insertField(refKey(row.id)); }}>
                        <b>{row.num}</b><span>{row.text}</span>
                      </button>
                    );
                  }) : <p className="spx-note">No clause found.</p>}
                </div>
                {refRows.length > 60 && <p className="spx-note">{`60 of ${refRows.length} shown: type more to find it.`}</p>}
              </>
            );
          })()}
          {!refOpen && <>
          <input type="search" className="spx-find" aria-label="Find a section" placeholder="Find a section" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setFind(''); }} />
          {listed.length === 0 && <p className="spx-note">No section has “{find.trim()}” in its title.</p>}
          {listed.map((g) => { const isOpen = g.show.length > 0, ids = new Set(g.sections.map((s) => s.id)), miss = checkItems.filter((x) => x.kind === 'missing' && x.sectionId && ids.has(x.sectionId)).length, other = checkItems.filter((x) => x.sectionId && ids.has(x.sectionId) && (x.kind === 'different' || (x.kind === 'section' && x.ref !== 'None'))).length, bad = miss + other; return (
          <div key={g.id} className={`spx-grp${isOpen ? ' open' : ''}`}>
            <button type="button" className="spx-grp-h" aria-expanded={isOpen} onClick={() => { setFind(''); setOpen(isOpen && !wanted ? undefined : g.id); }}>
              {isOpen ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
              <span className="spx-grp-n">{g.name}</span>
              {bad > 0 && <span className="spx-grp-b" title={other > 0 ? `${bad} to look at` : `${bad} missing project value${bad === 1 ? '' : 's'}`} aria-label={other > 0 ? `${bad} to look at` : `${bad} missing`}>{bad}</span>}
              <span className="spx-grp-c" title="Sections included">{g.included} of {g.sections.length}</span>
            </button>
          {g.show.map((s) => (
            <div key={s.id} className={`spx-sec${s.id === section.id ? ' on' : ''}${s.included ? ' in' : ''}`}>
              <input type="checkbox" checked={s.included} aria-label={`Include ${s.title}`} onChange={(e) => save(withSectionIncluded(doc, s.id, e.target.checked))} />
              {renaming && s.id === section.id
                ? <input type="text" aria-label="Section title" autoFocus defaultValue={s.title} style={{ flex: 1, minWidth: 0, width: 'auto', height: 28 }}
                    onKeyDown={(e) => { if (e.key === 'Enter') rename(e.currentTarget.value); else if (e.key === 'Escape') setRenaming(false); }} onBlur={(e) => rename(e.currentTarget.value)} />
                : <button type="button" aria-current={s.id === section.id} onClick={() => goTo(s.id)}><span className="spx-sec-n">{numberOf(s.id)}</span><span className="spx-sec-t">{s.title}</span></button>}
            </div>
          ))}
          </div>
          ); })}
          <p className="spx-note">Tick a section to include it. Clauses renumber by themselves. An appendix is lettered and goes after the numbered sections.</p>
          </>}
        </section>

        <div ref={paper} className={paperSty.className} style={paperSty.style} aria-label={`Section ${section.title}`} tabIndex={0} onPaste={onPaste}>
          <div className="spx-head">{setup.header.map((x, i) => <span key={i}>{setup.logo && setup.logoPlace === `header-${['left', 'center', 'right'][i]}` ? '[logo]' : slotText(x, doc, project)}</span>)}</div>
          {docStyle.title === 'capitals-line' && !block.appendix ? <h5 className="spx-sty-sn"><span>{block.no}</span><span>{block.title}</span></h5> : <h5>{block.heading}</h5>}
          {!section.included && <p className="spx-off">This section is not included in the specification. Tick it in the list to include it.</p>}
          {block.lines.length === 0 && <p className="spx-off">No clauses yet. Use Add clause.</p>}
          {block.lines.map((l) => {
            const c = section.clauses.find((x) => x.id === l.id)!;
            const sel = l.id === clauseId;
            if (l.table || l.image) {
              const t = c.table, [nr, nc] = t ? tableSize(t) : [0, 0], at = sel ? cell : null;
              return (
                <div key={l.id} data-clause={l.id} className={`spx-line blk${sel ? ' sel' : ''}${l.breakBefore ? ' brk' : ''}${lineMark(l.id) ? ' rvc' : ''}`} data-rev={lineMark(l.id)} onClick={() => { if (!sel) { pick(l.id); setCell_(null); } }}>
                  {sel
                    ? <input key={`${c.id}:${c.text}`} className="spx-capin" aria-label={`${l.label} caption`} defaultValue={c.text} placeholder={`${l.label} — caption (optional)`} onBlur={(e) => commitText(c.id, e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
                    : l.table && <div className="spx-cap">{renderCaption(c, l)}{l.live && <span className="spx-live">Live: follows {l.live.kind === 'sheet' ? 'a sheet' : 'the project'}</span>}</div>}
                  {l.live && l.table && (
                    <div className="spx-tb-w">
                      <table className="spx-tb" aria-label={l.label}><tbody>
                        {l.live.missing
                          ? <tr><td><span className="spx-m">{l.table.rows[0][0]}</span></td></tr>
                          : l.table.rows.map((row, r) => <tr key={r}>{row.map((v, k) => (r ? <td key={k}>{v}</td> : <th key={k}>{v}</th>))}</tr>)}
                      </tbody></table>
                    </div>
                  )}
                  {sel && l.live && c.schedule && (
                    <div className="spx-blk-tools" aria-label="Live schedule tools">
                      <span className="spx-live">Live: follows {l.live.kind === 'sheet' ? 'a sheet' : 'the project'}</span>
                      {picksBoards(c.schedule) && <>
                        <span>Boards:</span>
                        <button type="button" aria-pressed={!c.schedule.boardIds} onClick={() => { const { boardIds: _b, ...rest } = c.schedule!; setSchedule(c, rest); setChoosing(false); }}>All boards</button>
                        <button type="button" aria-pressed={choosing} disabled={!project.boards.length} onClick={() => setChoosing(!choosing)}>Choose boards…</button>
                      </>}
                      <button type="button" disabled={l.live.missing} onClick={() => toTyped(c)}>Change to a table I can edit</button>
                    </div>
                  )}
                  {sel && l.live && c.schedule && choosing && (
                    <div className="spx-boards" role="group" aria-label="Boards in this schedule">
                      {project.boards.map((b) => <label key={b.id}><input type="checkbox" checked={!c.schedule!.boardIds || c.schedule!.boardIds.includes(b.id)} onChange={() => tickBoard(c, b.id)} /> {b.id}</label>)}
                    </div>
                  )}
                  {!l.live && l.table && t && (
                    <table className="spx-tb" aria-label={l.label}>
                      <tbody>
                        {t.rows.map((row, r) => (
                          <tr key={r}>{row.map((v, k) => {
                            const Tag = l.table!.header && r === 0 ? 'th' : 'td';
                            const cellHits = sel ? [] : hitsFor(c.id, [r, k]);
                            return <Tag key={k}>{sel ? <input key={`${r}:${k}:${v}`} aria-label={`${l.label} row ${r + 1} column ${k + 1}`} defaultValue={v} onFocus={() => setCell_([r, k])} onBlur={(e) => { if (e.currentTarget.value !== v) setTable(c, setCell(t, r, k, e.currentTarget.value)); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /> : cellHits.length ? renderHitsInText(v, 0, v.length, undefined, cellHits, `c${r}_${k}`) : v}</Tag>;
                          })}</tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {l.image && <img className="spx-pic" src={l.image.src} alt={captionText(l)} style={{ width: `${l.image.widthPct}%` }} />}
                  {!sel && l.image && <div className="spx-cap">{renderCaption(c, l)}</div>}
                  {sel && !l.live && t && (
                    <div className="spx-blk-tools" aria-label="Table tools">
                      <button type="button" onClick={() => setTable(c, addRow(t, at?.[0]))}><Rows3 size={13} aria-hidden /> Add row</button>
                      <button type="button" onClick={() => setTable(c, addCol(t, at?.[1]))}><Columns3 size={13} aria-hidden /> Add column</button>
                      <button type="button" disabled={!at || nr <= 1} onClick={() => { setTable(c, deleteRow(t, at![0])); setCell_(null); }}>Delete row</button>
                      <button type="button" disabled={!at || nc <= 1} onClick={() => { setTable(c, deleteCol(t, at![1])); setCell_(null); }}>Delete column</button>
                      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={l.table!.header} onChange={(e) => setTable(c, { ...t, header: e.target.checked })} /> Header row</label>
                      <span>{nr} × {nc}{at ? ` · row ${at[0] + 1}, column ${at[1] + 1}` : ' · click a cell for row and column tools'}</span>
                    </div>
                  )}
                  {sel && c.image && (
                    <div className="spx-blk-tools" aria-label="Picture tools">
                      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Width
                        <select aria-label="Picture width" value={l.image!.widthPct} onChange={(e) => save(withClause(doc, section.id, c.id, { image: { ...c.image!, widthPct: Number(e.target.value) } }))}>
                          {[25, 40, 50, 60, 75, 100].map((w) => <option key={w} value={w}>{w} % of the text width</option>)}
                        </select>
                      </label>
                      <span>{c.image.w} × {c.image.h} pixels</span>
                    </div>
                  )}
                </div>
              );
            }
            return (
              <div key={l.id} data-clause={l.id} className={`spx-line ${KIND_CLASS[l.kind]}${sel ? ' sel' : ''}${l.level ? ` l${l.level}` : ''}${l.justify ? ' j' : ''}${l.breakBefore ? ' brk' : ''}${lineMark(l.id) ? ' rvc' : ''}`} data-rev={lineMark(l.id)} onClick={() => { if (copiedFmt) { applyCopiedFormat(c); return; } if (!sel) pick(l.id); }}>
                <span>{l.no}</span>
                {sel
                  ? <div>
                      <textarea ref={editor} key={`${c.id}:${c.text}`} aria-label={`Edit clause ${l.no}`} defaultValue={c.text} autoFocus={!toRefCard.current} spellCheck
                        onFocus={() => { toRefCard.current = false; }}
                        onSelect={keep} onKeyUp={keep} onClick={keep} onBlur={(e) => { toRefCard.current = !!refCard.current?.contains(e.relatedTarget); keep(e); commitText(c.id, e.currentTarget.value); }}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                            const k = e.key.toLowerCase();
                            if (k === 'b' || k === 'i' || k === 'u') { e.preventDefault(); keep(e); toggleFormat(k); return; }
                          }
                          if (e.key === 'Escape') { if (copiedFmt) setCopiedFmt(null); e.currentTarget.value = c.text; pick(null); }
                        }} />
                      {c.marks?.length ? <div className="spx-prev" aria-label="How it prints">{renderRuns(l.runs)}</div> : null}
                    </div>
                  : <span>{renderLineContent(c, l, hitsFor(c.id))}</span>}
              </div>
            );
          })}
          {(before || after) && (
            <div className="spx-pn">
              {before ? <button type="button" aria-label={`Previous section: ${nameOf(before)}`} onClick={() => step(before.id)}>‹ {nameOf(before)}</button> : <span />}
              {after && <button type="button" aria-label={`Next section: ${nameOf(after)}`} onClick={() => step(after.id)}>{nameOf(after)} ›</button>}
            </div>
          )}
        </div>

        <div className="spx-side">
          <section className="spx-card" aria-label="Project fields in this section">
            <h4>Project fields in this section</h4>
            {used.length === 0 && <p className="spx-note">No project values in this section yet. Click a clause, then Insert field.</p>}
            {used.map((k) => { const f = fields.find((x) => x.key === k); return <div key={k} className="spx-field"><span>{f?.label ?? (k.startsWith('param.') ? 'design parameter' : k)}</span>{f?.value !== undefined ? <b>{f.value}</b> : <span className="bad">Not set</span>}</div>; })}
            <p className="spx-note">A value that is not set shows as DATA REQUIRED on the page. Set it in the project, or in Design parameters on the Specification tab, and it fills in here. In a clause, a field is written as {'{{'}key{'}}'}.</p>
          </section>

          <section ref={libCard} className="spx-card spx-lib" aria-label="Clause library">
            <h4>Clause library</h4>
            {libTemplates.length > 5 && (
              <input type="search" className="spx-find" aria-label="Find in the library" placeholder="Find a clause" value={libFind} onChange={(e) => setLibFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setLibFind(''); }} />
            )}
            {libTemplates.length === 0 ? (
              <p className="spx-note">Nothing saved yet. Select a heading and use Save as template on the File tab: it can then be put in any project from here.</p>
            ) : libShown.length === 0 ? (
              <p className="spx-note">No clause has “{libFind.trim()}”.</p>
            ) : (
              <div className="spx-lib-list">
                {libShown.map((t) => {
                  const isOpen = libOpen.has(t.id);
                  const allLines = isOpen ? previewLines(t) : [];
                  const more = allLines.length - 12;
                  return (
                    <div key={t.id} className="spx-lib-row">
                      <div className="spx-lib-top">
                        <div className="spx-lib-meta">
                          <button type="button" className="spx-lib-name" aria-expanded={isOpen} onClick={() => toggleLibOpen(t.id)}><b>{t.name}</b></button>
                          <span className="spx-note">{TEMPLATE_KINDS[t.kind]} · {templateSummary(t)}</span>
                        </div>
                        <button type="button" className="spx-fix" aria-label={`Insert ${t.name}`} onClick={() => putTemplate(t)}>Insert</button>
                      </div>
                      {isOpen && (
                        <div className="spx-lib-prev">
                          {allLines.slice(0, 12).map((line, i) => <span key={i}>{line}</span>)}
                          {more > 0 && <span className="spx-note">and {more} more line{more === 1 ? '' : 's'}</span>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="spx-lib-foot">
              <button type="button" disabled={!clause} onClick={() => { toSaveName.current = true; setTplKind('clauses'); setPanel('save'); if (panel === 'save') saveName.current?.focus(); }}>Save this clause…</button>
            </div>
          </section>
        </div>
      </div>
      )}
      <p className="spx-note">Click a clause to edit it; click elsewhere to finish, Esc to cancel. Copy cells in Sheets or Excel, click the page and press Ctrl+V to put them in as a table; a copied picture goes in the same way.</p>
    </div>
  );
}
