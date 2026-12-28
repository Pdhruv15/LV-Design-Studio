import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { BookOpen, File, FileText, ImagePlus, Plus, Rows3, SlidersHorizontal, Trash2, Type } from 'lucide-react';
import type { Project } from '../../types';
import {
  addDetail, fieldUses, removeDetail, specFields, specRevisionRows, specSetup, withContents, withCover, withDetail, withInfo, withSetup, withTitle,
  SPEC_PAPER_MM, SPEC_PARTIES, SPEC_SETUP,
  type SpecDoc, type SpecLogoPlace, type SpecMargins, type SpecPaper, type SpecParam, type SpecSlots, type SpecStyle, type SpecView
} from '../../model/specDoc';
import { fontsHere, loadOfficeStyle, sameStyle, saveOfficeStyle, setStyle, specStyle, withStyle, STYLE_STANDARD } from '../../model/specStyle';
import { addParam, fieldClauses, paramNameError, removeParam, withParam, PARAM_NAMES, PROJECT_PARAMS } from '../../model/specParams';
import { Entry } from './SpecEntry';
import { SpecPreview } from './SpecPreview';
import { insertInSlot, SpecSlot } from './SpecSlot';

export type SpecTopic = 'document' | 'cover' | 'page' | 'header' | 'styles' | 'params';

const TOPICS: { id: SpecTopic; name: string; panelLabel: string; icon: typeof FileText }[] = [
  { id: 'document', name: 'Document', panelLabel: 'Document', icon: FileText },
  { id: 'cover', name: 'Cover and contents', panelLabel: 'Cover and contents', icon: BookOpen },
  { id: 'page', name: 'Page', panelLabel: 'Page', icon: File },
  { id: 'header', name: 'Header and footer', panelLabel: 'Header and footer', icon: Rows3 },
  { id: 'styles', name: 'Styles', panelLabel: 'Document styles', icon: Type },
  { id: 'params', name: 'Design parameters', panelLabel: 'Design parameters', icon: SlidersHorizontal }
];

const LOGO_PLACES: [SpecLogoPlace, string][] = [['none', 'Not shown'], ['header-left', 'Header, left'], ['header-right', 'Header, right'], ['footer-left', 'Footer, left'], ['footer-right', 'Footer, right']];
const SIDES = ['left', 'centre', 'right'] as const;
const SIDE_LABELS = ['Left', 'Centre', 'Right'] as const;
const STYLE_TEXT_PTS = [9, 9.5, 10, 10.5, 11, 12] as const;
const STYLE_LINES = [1.2, 1.3, 1.4, 1.45, 1.5, 1.6, 1.8, 2] as const;
const STYLE_HEAD_PTS = [10, 10.5, 11, 12, 13] as const;
const STYLE_NO_MMS = [12, 14, 15, 16, 18, 20, 25] as const;
const numOptions = (list: readonly number[], cur: number | undefined): number[] =>
  cur === undefined || list.includes(cur) ? [...list] : [...list, cur].sort((a, b) => a - b);

const SET_CSS = `
.spx-set.spx-setup {
  display: grid;
  grid-template-columns: 214px minmax(540px, 600px) minmax(0, 1fr);
  gap: 0;
  align-items: stretch;
  border: 1px solid var(--line);
  border-radius: var(--radius-md, 9px);
  background: var(--panel);
  color: var(--tx);
  min-width: 0;
  overflow: hidden;
  font-size: 12.5px;
}
.spx-set.spx-setup.spx-set-wide { grid-template-columns: 214px minmax(0, 1fr); }
.spx-set.spx-setup.spx-set-wide .spx-set-main { border-right: 0; }
.spx-set *, .spx-set *::before, .spx-set *::after { box-sizing: border-box; }

.spx-set-nav { display: flex; flex-direction: column; gap: 2px; padding: 10px 8px; border-right: 1px solid var(--line); background: var(--panel); min-width: 0; }
.spx-set-tab { display: flex; align-items: flex-start; gap: 9px; width: 100%; padding: 9px 10px; border: 0; border-radius: var(--radius-sm, 6px); background: transparent; color: var(--tx); font: inherit; text-align: left; cursor: pointer; position: relative; }
.spx-set-tab:hover { background: var(--p2); }
.spx-set-tab[aria-selected="true"] { background: var(--p2); box-shadow: inset 3px 0 0 var(--acc); }
.spx-set-tab:focus-visible, .spx-set .spx-set-btn:focus-visible, .spx-set-rm:focus-visible, .spx-set-field input:focus-visible, .spx-set-field select:focus-visible, .spx-set-sw:focus-visible, .spx-set-chip-x:focus-visible, .spx-set .spx-tick input:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
.spx-set-tab-ic { width: 15px; height: 15px; margin-top: 2px; flex: none; color: var(--mut); }
.spx-set-tab[aria-selected="true"] .spx-set-tab-ic { color: var(--acc); }
.spx-set-tab-tx { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.spx-set-tab-name { font-size: 12.5px; line-height: 1.25; color: var(--tx); }
.spx-set-tab[aria-selected="true"] .spx-set-tab-name { font-weight: 600; }
.spx-set-tab-sum { font-size: 11px; line-height: 1.3; color: var(--mut); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.spx-set-main { display: flex; flex-direction: column; gap: 12px; padding: 16px 20px; border-right: 1px solid var(--line); min-width: 0; }
.spx-set-head { display: flex; flex-direction: column; gap: 3px; }
.spx-set-head-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.spx-set-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--tx); }
.spx-set-hint { margin: 0; font-size: 11.5px; line-height: 1.4; color: var(--mut); }
.spx-set-hint[title] { text-decoration: underline dotted var(--line-strong); text-underline-offset: 3px; cursor: help; width: fit-content; }
.spx-set-subhead { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 8px; border-top: 1px solid var(--line); }
.spx-set-subhead h5 { margin: 0; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--mut); }

.spx-set-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
.spx-set-span2 { grid-column: 1 / -1; }
.spx-set-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.spx-set-field label, .spx-set-mcell label { font-size: 11.5px; color: var(--mut); line-height: 1.25; }
.spx-set-field input[type="text"], .spx-set-field input[type="number"], .spx-set-field select { width: 100%; height: var(--control-h, 32px); padding: 0 9px; border-radius: var(--radius-sm, 6px); border: 1px solid var(--field-line); background: var(--p2); color: var(--tx); font: inherit; font-size: 12.5px; min-width: 0; }
.spx-set-field input:hover, .spx-set-field select:hover { border-color: var(--field-line-hover); }
.spx-set-field input::placeholder { color: var(--mut); opacity: 0.85; }

.spx-set .spx-set-btn { display: inline-flex; align-items: center; gap: 6px; height: var(--control-h-sm, 26px); padding: 0 10px; border-radius: var(--radius-sm, 6px); border: 1px solid var(--line-strong); background: var(--p2); color: var(--tx); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }
.spx-set .spx-set-btn:hover:not(:disabled) { border-color: var(--field-line-hover); }
.spx-set .spx-set-btn:disabled { opacity: 0.45; cursor: default; }
.spx-set .spx-set-btn svg { width: 14px; height: 14px; flex: none; color: var(--mut); }
.spx-set-acts { display: flex; gap: 8px; margin-top: 6px; }

.spx-set-details { display: flex; flex-direction: column; gap: 8px; }
.spx-set-dethead { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr) 32px; gap: 8px; font-size: 11px; color: var(--mut); }
.spx-set-detitem { display: flex; flex-direction: column; gap: 3px; }
.spx-set-detrow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr) 32px; gap: 8px; align-items: center; }
.spx-set-detrow input { width: 100%; height: var(--control-h, 32px); padding: 0 9px; border-radius: var(--radius-sm, 6px); border: 1px solid var(--field-line); background: var(--p2); color: var(--tx); font: inherit; font-size: 12.5px; min-width: 0; }
.spx-set-detrow input:hover { border-color: var(--field-line-hover); }
.spx-set-detrow input:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
.spx-set-detrow input::placeholder { color: var(--mut); opacity: 0.85; }
.spx-set-detkey { font-size: 11px; color: var(--mut); }
.spx-set-rm { width: 32px; height: 32px; padding: 0; border-radius: var(--radius-sm, 6px); border: 1px solid var(--line); background: var(--p2); color: var(--mut); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.spx-set-rm:hover { color: var(--tx); border-color: var(--line-strong); }
.spx-set-rm svg { width: 15px; height: 15px; }

.spx-set-group { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border: 1px solid var(--line); border-radius: var(--radius-sm, 6px); background: var(--bg); }
.spx-set-sw-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.spx-set-sw-label { display: inline-flex; align-items: center; gap: 10px; font-size: 13px; font-weight: 600; color: var(--tx); cursor: pointer; }
.spx-set-sw-meta { font-size: 11px; color: var(--mut); }
.spx-set-sw { appearance: none; -webkit-appearance: none; width: 34px; height: 19px; margin: 0; border-radius: 10px; border: 1px solid var(--field-line); background: var(--p2); position: relative; cursor: pointer; flex: none; transition: background-color 0.15s ease, border-color 0.15s ease; }
.spx-set-sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; border-radius: 50%; background: var(--mut); transition: transform 0.15s ease, background-color 0.15s ease; }
.spx-set-sw:checked { background: var(--acc); border-color: var(--acc); }
.spx-set-sw:checked::after { transform: translateX(15px); background: var(--on-acc); }
.spx-set-group-body { display: flex; flex-direction: column; gap: 10px; padding-top: 8px; padding-left: 44px; border-top: 1px solid var(--line); }
.spx-set-ticks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 16px; }
.spx-set-ticks .spx-tick { min-height: 28px; cursor: pointer; }

.spx-set-margins { display: grid; grid-template-columns: 112px 144px 112px; grid-template-rows: auto auto auto; gap: 10px 14px; align-items: center; justify-content: center; padding: 16px 14px; border: 1px solid var(--line); border-radius: var(--radius-sm, 6px); background: var(--bg); }
.spx-set-mcell { display: flex; flex-direction: column; gap: 4px; align-items: center; }
.spx-set-mtop { grid-column: 2; grid-row: 1; }
.spx-set-mleft { grid-column: 1; grid-row: 2; }
.spx-set-mright { grid-column: 3; grid-row: 2; }
.spx-set-mbottom { grid-column: 2; grid-row: 3; }
.spx-set-mm { display: flex; align-items: center; width: 98px; height: var(--control-h, 32px); border-radius: var(--radius-sm, 6px); border: 1px solid var(--field-line); background: var(--p2); padding-right: 8px; }
.spx-set-mm:hover { border-color: var(--field-line-hover); }
.spx-set-mm:focus-within { border-color: var(--acc); outline: 2px solid var(--acc); outline-offset: 1px; }
.spx-set-mm input { width: 100%; height: 100%; border: 0; background: transparent; color: var(--tx); font: inherit; font-size: 12.5px; font-variant-numeric: tabular-nums; text-align: right; padding: 0 4px 0 8px; min-width: 0; }
.spx-set-mm input:focus { outline: none; }
.spx-set-mm span { font-size: 11px; color: var(--mut); flex: none; }
.spx-set-diagram { grid-column: 2; grid-row: 2; width: 104px; height: 132px; margin: 0 auto; border: 1px solid var(--line-strong); border-radius: 3px; background: var(--panel); padding: 12px 10px; display: flex; flex-direction: column; justify-content: space-between; }
.spx-set-diagram-land { width: 132px; height: 96px; padding: 9px 12px; }
.spx-set-diag-hf { height: 4px; border-bottom: 1px solid var(--line-strong); }
.spx-set-diag-hf-bot { border-bottom: 0; border-top: 1px solid var(--line-strong); }
.spx-set-diag-body { flex: 1; margin: 6px 0; border: 1px dashed var(--field-line); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 10.5px; color: var(--mut); text-align: center; }
.spx-set-diag-body b { color: var(--tx); font-weight: 600; font-size: 11px; }

.spx-set-hf-bar { display: flex; align-items: center; gap: 8px; }
.spx-set-hf-bar label { font-size: 11.5px; color: var(--mut); white-space: nowrap; }
.spx-set-hf-ins { height: var(--control-h-sm, 26px); padding: 0 8px; border-radius: var(--radius-sm, 6px); border: 1px solid var(--field-line); background: var(--p2); color: var(--tx); font: inherit; font-size: 12px; max-width: 210px; }
.spx-set-hf-ins:hover { border-color: var(--field-line-hover); }
.spx-set-hf-ins:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
.spx-set-hf-block { display: flex; flex-direction: column; gap: 5px; }
.spx-set-hf-rowtitle { font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--mut); }
.spx-set-hf-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.spx-set-hf-cell { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.spx-set-hf-cell label { font-size: 11px; color: var(--mut); }
.spx-set-slot { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 36px; padding: 4px 7px; border-radius: var(--radius-sm, 6px); border: 1px solid var(--field-line); background: var(--p2); font-size: 12px; color: var(--tx); cursor: text; }
.spx-set-slot:hover { border-color: var(--field-line-hover); }
.spx-set-slot-target { border-color: var(--acc); }
.spx-set-slot:focus-within { border-color: var(--acc); outline: 2px solid var(--acc); outline-offset: 1px; }
.spx-set-slot-in { flex: 1 1 4px; min-width: 4px; width: 4px; height: 22px; border: 0; padding: 0; background: transparent; color: var(--tx); font: inherit; font-size: 12px; }
.spx-set-slot-mid { flex: 0 0 auto; min-width: 6px; }
@supports (field-sizing: content) { .spx-set-slot .spx-set-slot-mid { width: auto !important; min-width: 6px; field-sizing: content; } }
.spx-set-slot-in:focus { outline: none; }
.spx-set-slot-in::placeholder { color: var(--mut); opacity: 0.75; }
.spx-set-slot-note { font-size: 11px; color: var(--mut); }
.spx-set-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 4px; border: 1px solid var(--line-strong); background: var(--panel); color: var(--tx); font-size: 11px; line-height: 1.3; white-space: nowrap; max-width: 100%; }
.spx-set-chip-x { display: inline-flex; align-items: center; justify-content: center; width: 13px; height: 13px; padding: 0; border: 0; border-radius: 3px; background: transparent; color: var(--mut); font-size: 12px; line-height: 1; cursor: pointer; }
.spx-set-chip-x:hover { color: var(--tx); background: var(--p2); }
.spx-set-logo-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: var(--control-h, 32px); padding: 4px 8px 4px 10px; border-radius: var(--radius-sm, 6px); border: 1px solid var(--line); background: var(--bg); }
.spx-set-logo-info { display: flex; align-items: center; gap: 8px; min-width: 0; }
.spx-set-logo-img { max-height: 26px; max-width: 72px; background: #fff; padding: 2px; border-radius: 3px; flex: none; }
.spx-set-logo-state { font-size: 12px; color: var(--mut); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* Design parameters tables */
.spx-par-cols { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 36px; align-items: start; }
@media (max-width: 1100px) { .spx-par-cols { grid-template-columns: 1fr; } }
.spx-par-col { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.spx-par-col h5 { margin: 0; font-size: 12.5px; color: var(--tx); }
.spx-par-tb { border-collapse: collapse; width: 100%; min-width: 0; font-size: 12.5px; }
.spx-par-tb th, .spx-par-tb td { border-bottom: 1px solid var(--line); padding: 6px 8px 6px 0; text-align: left; vertical-align: middle; height: auto; white-space: normal; }
.spx-par-tb th:last-child, .spx-par-tb td:last-child { padding-right: 0; }
.spx-par-tb th { color: var(--mut); font-weight: 600; font-size: 11.5px; letter-spacing: 0; background: transparent; }
.spx-par-tb .spx-par-num { text-align: right; color: var(--mut); width: 52px; padding-right: 10px; }
.spx-par-tb th:empty { width: 32px; }
.spx-par-bad { color: var(--bad); font-weight: 600; }
.spx-par-tb input { box-sizing: border-box; width: 100%; height: 32px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); font: inherit; font-size: 12.5px; }
.spx-par-tb input.spx-par-empty { border-color: var(--bad); }
.spx-par-val { width: 110px; }
.spx-par-unit { width: 76px; }
.spx-par-rm { width: 32px; height: 32px; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); display: flex; align-items: center; justify-content: center; cursor: pointer; }

/* Live black-and-white preview */
.spx-set-prev { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 14px 18px; background: var(--bg); min-width: 0; }
.spx-set-sheets { display: flex; align-items: flex-start; justify-content: center; gap: 18px; width: 100%; min-width: 0; }
.spx-set-sheet-wrap { display: flex; flex-direction: column; align-items: center; gap: 6px; flex: 0 1 316px; max-width: 316px; min-width: 0; }
.spx-set-sheet-cap { font-size: 11px; color: var(--mut); letter-spacing: 0.01em; }
.spx-set-sheet-wrap.spx-set-sheet-focus .spx-set-sheet-cap { color: var(--tx); font-weight: 600; }
/* The preview is paper: white and black in both themes, as the PDF. */
.spx-set-sheet { --pp-bg: #fff; --pp-ink: #000; --pp-tx: #1a1a1a; --pp-rule: #666; --pp-head: #d9d9d9; position: relative; width: 100%; background: var(--pp-bg); color: var(--pp-tx); box-shadow: var(--shadow-paper); border: 1px solid color-mix(in srgb, var(--pp-ink) 18%, var(--pp-bg)); overflow: hidden; }
.spx-set-sheet-focus .spx-set-sheet { outline: 2px solid var(--acc); outline-offset: 2px; }

.spx-set-p-wm { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; font-size: var(--p-wm, 36px); font-weight: 700; letter-spacing: 0.08em; color: var(--pp-ink); opacity: 0.1; transform: rotate(-40deg); white-space: nowrap; user-select: none; }
.spx-set-sheet .spx-set-p-head { position: absolute; top: 0; left: var(--m-left); right: var(--m-right); height: var(--m-top); display: grid; grid-template-columns: 1.3fr 0.6fr 1.1fr; align-items: flex-end; gap: 6px; padding: 0 0 3px; margin: 0; border-bottom: 0.8px solid var(--pp-ink); font-size: var(--p-hf, 5.8px); line-height: 1.2; color: var(--pp-ink); }
.spx-set-sheet .spx-set-p-foot { position: absolute; bottom: 0; left: var(--m-left); right: var(--m-right); height: var(--m-bottom); display: grid; grid-template-columns: 1fr 0.6fr 1fr; align-items: flex-start; gap: 6px; padding: 3px 0 0; margin: 0; border-top: 0.8px solid var(--pp-ink); font-size: var(--p-hf, 5.8px); line-height: 1.2; color: var(--pp-ink); }
.spx-set-sheet .spx-set-p-head span, .spx-set-sheet .spx-set-p-foot span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spx-set-sheet .spx-set-p-head span:nth-child(2), .spx-set-sheet .spx-set-p-foot span:nth-child(2) { text-align: center; }
.spx-set-sheet .spx-set-p-head span:nth-child(3), .spx-set-sheet .spx-set-p-foot span:nth-child(3) { text-align: right; }
.spx-set-p-logo-img { max-height: 12px; max-width: 56px; width: auto; height: auto; object-fit: contain; display: inline-block; vertical-align: middle; }

.spx-set-p-body { position: absolute; top: calc(var(--m-top) + 8px); right: var(--m-right); bottom: calc(var(--m-bottom) + 6px); left: var(--m-left); display: flex; flex-direction: column; gap: 4px; overflow: hidden; }
.spx-set-p-sec { margin: 0 0 2px; font-size: var(--p-sec, 9.5px); font-weight: 700; color: var(--pp-ink); line-height: 1.25; }
.spx-set-p-cap { display: grid; grid-template-columns: var(--p-no, 24px) 1fr; gap: 4px; text-transform: uppercase; letter-spacing: 0.03em; border-bottom: 0.8px solid var(--pp-ink); padding-bottom: 3px; }
.spx-set-p-h { display: grid; grid-template-columns: var(--p-no, 24px) 1fr; gap: 4px; font-weight: 700; font-size: var(--p-head, 7.6px); color: var(--pp-ink); margin-top: 2px; }
.spx-set-p-cl { display: grid; grid-template-columns: var(--p-no, 24px) 1fr; gap: 4px; color: var(--pp-tx); }

.spx-set-p-tb { width: 100%; min-width: 0; border-collapse: collapse; margin-top: 3px; font-size: var(--p-small, 6.5px); line-height: 1.3; }
.spx-set-p-tb th, .spx-set-p-tb td { height: auto; position: static; border: 0.6px solid var(--pp-ink); padding: 2px 4px; text-align: left; vertical-align: middle; color: var(--pp-ink); white-space: normal; letter-spacing: 0; }
.spx-set-p-tb th { text-align: center; font-size: var(--p-small, 6.5px); font-weight: 700; background: transparent; }
.spx-set-p-tb.spx-set-p-th-grey th { background: var(--pp-head); }
.spx-set-p-rev { margin-top: 6px; }
.spx-set-p-rev td:nth-child(1), .spx-set-p-rev td:nth-child(2) { text-align: center; white-space: nowrap; }

.spx-set-p-info { align-self: flex-start; width: auto; min-width: 0; border-collapse: collapse; margin: 4px 0 2px; font-size: var(--p-l2, 6.8px); line-height: 1.3; }
.spx-set-p-info td { height: auto; border: 0; padding: 1px 10px 1px 0; text-align: left; vertical-align: top; color: var(--pp-tx); white-space: normal; }
.spx-set-p-info td:first-child { font-weight: 700; color: var(--pp-ink); white-space: nowrap; }

.spx-set-p-toc { display: flex; flex-direction: column; gap: 3px; margin-top: 2px; }
.spx-set-p-toc-row { display: flex; align-items: baseline; gap: 4px; color: var(--pp-tx); }
.spx-set-p-toc-l2 { padding-left: 14px; font-size: var(--p-l2, 6.8px); }
.spx-set-p-toc-no { min-width: 14px; font-weight: 700; flex: none; color: var(--pp-ink); }
.spx-set-p-toc-t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.spx-set-p-toc-dots { flex: 1; min-width: 8px; border-bottom: 0.6px dotted var(--pp-rule); }
.spx-set-p-toc-pg { flex: none; font-variant-numeric: tabular-nums; color: var(--pp-ink); }

.spx-set-p-cover { position: absolute; top: var(--m-top); right: var(--m-right); bottom: var(--m-bottom); left: var(--m-left); display: flex; flex-direction: column; overflow: hidden; }
.spx-set-p-cov-top { display: flex; justify-content: space-between; align-items: flex-end; gap: 8px; min-height: 22px; padding-bottom: 4px; border-bottom: 1.2px solid var(--pp-ink); font-size: var(--p-cov-top, 7.8px); font-weight: 700; color: var(--pp-ink); flex: none; }
.spx-set-p-cov-img { max-height: 20px; max-width: 80px; width: auto; height: auto; object-fit: contain; object-position: left bottom; display: block; }
.spx-set-p-cov-mid { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 3px; }
.spx-set-p-cov-k { font-size: var(--p-cov-k, 6.4px); letter-spacing: 0.2em; text-transform: uppercase; color: var(--pp-tx); }
.spx-set-p-cov-title { margin: 2px 0 0; font-size: var(--p-cov-h1, 18px); font-weight: 700; line-height: 1.15; color: var(--pp-ink); }
.spx-set-p-cov-proj { margin: 0; font-size: var(--p-cov-pn, 10px); color: var(--pp-tx); line-height: 1.25; }
.spx-set-p-cov-no { font-size: var(--p-small, 6.5px); color: var(--pp-tx); }
.spx-set-p-cov-note { margin-top: 6px; font-size: var(--p-small, 6.5px); color: var(--pp-tx); }

.spx-set-p-first-h { border-bottom: 1.5px solid var(--pp-ink); padding-bottom: 4px; margin-bottom: 4px; }
.spx-set-p-h1 { margin: 0 0 2px; font-size: var(--p-h1, 12.8px); font-weight: 700; line-height: 1.2; color: var(--pp-ink); }
.spx-set-p-meta { font-size: var(--p-small, 6.5px); color: var(--pp-tx); }

.spx-set-p-guides { position: absolute; top: var(--m-top); right: var(--m-right); bottom: var(--m-bottom); left: var(--m-left); border: 0.9px dashed var(--pp-rule); pointer-events: none; }
.spx-set-p-dim { position: absolute; font-size: 6px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--pp-ink); background: var(--pp-bg); padding: 0 2px; pointer-events: none; }
.spx-set-p-dim-t { top: 2px; left: 50%; transform: translateX(-50%); }
.spx-set-p-dim-b { bottom: 2px; left: 50%; transform: translateX(-50%); }
.spx-set-p-dim-l { left: 2px; top: 50%; transform: translateY(-50%); }
.spx-set-p-dim-r { right: 2px; top: 50%; transform: translateY(-50%); }
.spx-set-prev-foot { font-size: 11px; color: var(--mut); text-align: center; }

@media (max-width: 1400px) {
  .spx-set.spx-setup { grid-template-columns: 196px minmax(480px, 560px) minmax(0, 1fr); }
  .spx-set.spx-setup.spx-set-wide { grid-template-columns: 196px minmax(0, 1fr); }
  .spx-set-main { padding: 14px 16px; }
  .spx-set-prev { padding: 14px 14px; }
  .spx-set-sheet-sub { display: none; }
  .spx-set-sheet-wrap { flex: 0 1 316px; max-width: 316px; }
}
@media (max-width: 1020px) {
  .spx-set.spx-setup, .spx-set.spx-setup.spx-set-wide { grid-template-columns: 1fr; }
  .spx-set-nav { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; border-right: 0; border-bottom: 1px solid var(--line); padding: 8px; }
  .spx-set-tab[aria-selected="true"] { box-shadow: inset 0 -2px 0 var(--acc); }
  .spx-set-main { border-right: 0; border-bottom: 1px solid var(--line); }
  .spx-set-sheet-wrap { flex: 0 1 310px; max-width: 310px; }
}
@media (max-width: 640px) {
  .spx-set-nav { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .spx-set-grid, .spx-set-hf-grid, .spx-set-ticks { grid-template-columns: 1fr; }
  .spx-set-group-body { padding-left: 0; }
  .spx-set-margins { grid-template-columns: 96px 116px 96px; gap: 8px; }
}
`;

export interface SpecSettingsProps {
  topic: SpecTopic;
  onTopic: (t: SpecTopic) => void;
  doc: SpecDoc;
  project: Project;
  view: SpecView;
  save: (next: SpecDoc) => void;
  onStatus?: (msg: string) => void;
  onChooseLogo: () => void;
}

/** One-panel settings for the Specification tab: topic list, active topic form, and live two-page preview. */
export function SpecSettings({ topic, onTopic, doc, project, view, save, onStatus, onChooseLogo }: SpecSettingsProps) {
  const setup = useMemo(() => specSetup(doc, project), [doc, project]);
  const docStyle = useMemo(() => specStyle(doc), [doc]);
  const fields = useMemo(() => specFields(project, doc), [project, doc]);
  const info = doc.info ?? {};

  const [officeStyle, setOfficeStyle] = useState<SpecStyle | undefined>(() => loadOfficeStyle());
  useEffect(() => { if (topic === 'styles') setOfficeStyle(loadOfficeStyle()); }, [topic]);

  // Remember which header/footer slot and character offset Insert field targets across blur.
  const [slotTarget, setSlotTarget] = useState<{ edge: 'header' | 'footer'; index: number; offset: number | null }>({ edge: 'header', index: 0, offset: null });
  const navRef = useRef<HTMLDivElement>(null);
  const paramsPanel = useRef<HTMLElement>(null);
  const focusParamId = useRef<string | null>(null);

  useEffect(() => {
    const id = focusParamId.current;
    if (!id || topic !== 'params') return;
    focusParamId.current = null;
    const input = paramsPanel.current?.querySelector<HTMLInputElement>(`input[aria-label="Parameter ${id} name"]`);
    input?.focus();
    input?.select();
  }, [doc.params, topic]);

  const setSlot = (edge: 'header' | 'footer', i: number, v: string) => {
    const next = [...setup[edge]] as SpecSlots;
    next[i] = v;
    save(withSetup(doc, { [edge]: next }));
  };
  const setMargin = (side: keyof SpecMargins, v: string) => {
    const n = Number(v);
    if (Number.isFinite(n)) save(withSetup(doc, { marginsMm: { ...setup.marginsMm, [side]: Math.min(60, Math.max(5, n)) } }));
  };
  const dropDetail = (id: string) => {
    const n = fieldUses(doc, `detail.${id}`);
    save(removeDetail(doc, id));
    if (n) onStatus?.(`Detail removed — ${n} clause${n === 1 ? '' : 's'} used it and now show DATA REQUIRED (undo to bring it back)`);
  };
  const addNewParam = () => {
    const next = addParam(doc);
    focusParamId.current = next.params![next.params!.length - 1].id;
    save(next);
  };
  const renameParam = (pr: SpecParam, raw: string): boolean | void => {
    const err = paramNameError(doc, pr.id, raw);
    if (err) { onStatus?.(err); return false; }
    const name = raw.trim();
    const hit = !pr.unit?.trim() ? PARAM_NAMES.find((x) => x.name.toLowerCase() === name.toLowerCase()) : undefined;
    if (name === pr.name && !hit) return false;
    save(withParam(doc, pr.id, { name, ...(hit ? { unit: hit.unit } : {}) }));
  };
  const dropParam = (id: string) => {
    const n = fieldClauses(doc, `param.${id}`);
    save(removeParam(doc, id));
    if (n) onStatus?.(`Parameter removed — ${n} clause${n === 1 ? '' : 's'} used it and now show DATA REQUIRED (undo to bring it back)`);
  };

  const insertSlotField = (key: string) => {
    if (!key) return;
    const cur = setup[slotTarget.edge][slotTarget.index];
    const res = insertInSlot(cur, key, slotTarget.offset);
    setSlot(slotTarget.edge, slotTarget.index, res.text);
    setSlotTarget({ ...slotTarget, offset: res.offset });
  };

  const isStandard = sameStyle(docStyle, {});
  const styleChoice = isStandard ? 'standard' : officeStyle !== undefined && sameStyle(docStyle, officeStyle) ? 'office' : 'custom';
  const paramCount = (doc.params ?? []).length;

  const summaries: Record<SpecTopic, string> = {
    document: info.number?.trim() || doc.title,
    cover: setup.cover.on && setup.contents.on ? 'Cover, contents' : setup.cover.on ? 'Cover only' : setup.contents.on ? 'Contents only' : 'None',
    page: `${setup.paper} ${setup.landscape ? 'landscape' : 'portrait'}`,
    header: `${setup.logo && setup.logoPlace !== 'none' ? 'Logo' : 'Text only'}${setup.watermark ? `, watermark ${setup.watermark}` : ''}`,
    styles: isStandard ? 'Standard' : styleChoice === 'office' ? 'My office style' : `${docStyle.font ?? STYLE_STANDARD.font} ${docStyle.textPt ?? STYLE_STANDARD.textPt} pt`,
    params: paramCount === 0 ? 'None yet' : `${paramCount} set`
  };

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowDown') nextIdx = (idx + 1) % TOPICS.length;
    else if (e.key === 'ArrowUp') nextIdx = (idx + TOPICS.length - 1) % TOPICS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TOPICS.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const next = TOPICS[nextIdx].id;
    onTopic(next);
    navRef.current?.querySelector<HTMLButtonElement>(`#spx-tab-${next}`)?.focus();
  };

  const activeTopic = TOPICS.find((t) => t.id === topic)!;
  const [rawW, rawH] = SPEC_PAPER_MM[setup.paper];
  const wMm = setup.landscape ? rawH : rawW;
  const hMm = setup.landscape ? rawW : rawH;
  const targetLabel = `${slotTarget.edge === 'header' ? 'Header' : 'Footer'} ${SIDES[slotTarget.index]}`;

  return (
    <div className={`spx-set spx-setup${topic === 'params' ? ' spx-set-wide' : ''}`}>
      <style>{SET_CSS}</style>
      <div ref={navRef} className="spx-set-nav" role="tablist" aria-label="Specification setup" aria-orientation="vertical">
        {TOPICS.map((t, i) => {
          const Icon = t.icon;
          const selected = topic === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className="spx-set-tab"
              role="tab"
              id={`spx-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`spx-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onTopic(t.id)}
              onKeyDown={(e) => onTabKey(e, i)}
            >
              <Icon className="spx-set-tab-ic" size={15} aria-hidden />
              <span className="spx-set-tab-tx">
                <span className="spx-set-tab-name">{t.name}</span>
                <span className="spx-set-tab-sum">{summaries[t.id]}</span>
              </span>
            </button>
          );
        })}
      </div>

      <section
        ref={topic === 'params' ? paramsPanel : undefined}
        className="spx-set-main"
        role="tabpanel"
        id={`spx-panel-${topic}`}
        aria-label={activeTopic.panelLabel}
      >
        {topic === 'document' && (
          <>
            <div className="spx-set-head">
              <h4 className="spx-set-title">Document</h4>
              <p className="spx-set-hint" title="A party left blank is read from the project information where the project has it. Each of these is a field you can put in a clause, the header or the footer. Details with a value print under the title on the first page, after the parties.">
                A party left blank is taken from the project.
              </p>
            </div>
            <div className="spx-set-grid">
              <div className="spx-set-field spx-set-span2">
                <label htmlFor="spx-doc-title">Document title</label>
                <Entry id="spx-doc-title" label="Document title" value={doc.title} onSave={(v) => save(withTitle(doc, v))} />
              </div>
              <div className="spx-set-field">
                <label htmlFor="spx-doc-number">Document number</label>
                <Entry id="spx-doc-number" label="Document number" value={info.number ?? ''} onSave={(v) => save(withInfo(doc, { number: v }))} />
              </div>
              <div className="spx-set-field">
                <label htmlFor="spx-doc-status">Status</label>
                <Entry id="spx-doc-status" label="Status" value={info.status ?? ''} placeholder="e.g. For tender" onSave={(v) => save(withInfo(doc, { status: v }))} />
              </div>
            </div>
            <div className="spx-set-subhead"><h5>Parties</h5></div>
            <div className="spx-set-grid">
              {SPEC_PARTIES.map((x) => {
                const from = x.from(project)?.trim();
                return (
                  <div key={x.key} className="spx-set-field">
                    <label htmlFor={`spx-doc-${x.key}`}>{x.label}</label>
                    <Entry
                      id={`spx-doc-${x.key}`}
                      label={x.label}
                      value={info[x.key] ?? ''}
                      placeholder={from ? `From the project: ${from}` : 'Not in the project yet'}
                      onSave={(v) => save(withInfo(doc, { [x.key]: v }))}
                    />
                  </div>
                );
              })}
            </div>
            <div className="spx-set-subhead">
              <h5 title="Details with a value print under the title on the first page, after the parties.">Additional details</h5>
              <button type="button" className="spx-set-btn" onClick={() => save(addDetail(doc))}>
                <Plus size={14} aria-hidden />
                <span>Add detail</span>
              </button>
            </div>
            {(info.details ?? []).length === 0 ? (
              <p className="spx-set-hint">None yet. For anything else the document needs, such as a plot or contract number.</p>
            ) : (
              <div className="spx-set-details">
                <div className="spx-set-dethead"><span>Name</span><span>Value</span><span /></div>
                {(info.details ?? []).map((d) => (
                  <div key={d.id} className="spx-set-detitem">
                    <div className="spx-set-detrow">
                      <Entry label={`Detail ${d.id} name`} value={d.name} placeholder="Name" onSave={(v) => save(withDetail(doc, d.id, { name: v }))} />
                      <Entry label={`Detail ${d.id} value`} value={d.value} placeholder="Value" onSave={(v) => save(withDetail(doc, d.id, { value: v }))} />
                      <button type="button" className="spx-set-rm" aria-label={`Remove detail ${d.name || d.id}`} title="Remove this detail" onClick={() => dropDetail(d.id)}>
                        <Trash2 size={15} aria-hidden />
                      </button>
                    </div>
                    <span className="spx-set-detkey">Field: {'{{'}detail.{d.id}{'}}'}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {topic === 'cover' && (
          <>
            <div className="spx-set-head">
              <h4 className="spx-set-title">Cover and contents</h4>
              <p className="spx-set-hint" title={`The cover shows the title, the project, the document number, status and revision, with no header or footer. The revision table lists the project’s issued revisions (${specRevisionRows(project).length || 'none yet'}) until the specification has revisions of its own. In the Word file the contents page numbers are Word fields: Word fills them in when the file is opened.`}>
                Cover prints without header or footer; revision table follows the project.
              </p>
            </div>
            <div className="spx-set-group">
              <div className="spx-set-sw-row">
                <label className="spx-set-sw-label" htmlFor="spx-cov-on">
                  <input id="spx-cov-on" className="spx-set-sw" type="checkbox" role="switch" checked={setup.cover.on} onChange={(e) => save(withCover(doc, { on: e.target.checked }))} />
                  <span>Cover page</span>
                </label>
                <span className="spx-set-sw-meta">Title, project, number, status, revision</span>
              </div>
              <div className="spx-set-group-body">
                <div className="spx-set-ticks">
                  {([['logo', 'Logo'], ['parties', 'Parties'], ['details', 'Additional details'], ['revisions', 'Revision table']] as const).map(([k, l]) => (
                    <label key={k} className="spx-tick" htmlFor={`spx-cov-${k}`}>
                      <input id={`spx-cov-${k}`} type="checkbox" disabled={!setup.cover.on} checked={setup.cover[k]} aria-label={`Cover: ${l}`} onChange={(e) => save(withCover(doc, { [k]: e.target.checked }))} /> {l}
                    </label>
                  ))}
                </div>
                <div className="spx-set-field">
                  <label htmlFor="spx-cov-note">Note on the cover</label>
                  <Entry id="spx-cov-note" label="Note on the cover" value={doc.setup?.cover?.note ?? ''} placeholder="Blank for none" onSave={(v) => save(withCover(doc, { note: v.trim() || undefined }))} />
                </div>
              </div>
            </div>
            <div className="spx-set-group">
              <div className="spx-set-sw-row">
                <label className="spx-set-sw-label" htmlFor="spx-toc-on">
                  <input id="spx-toc-on" className="spx-set-sw" type="checkbox" role="switch" checked={setup.contents.on} onChange={(e) => save(withContents(doc, { on: e.target.checked }))} />
                  <span>Contents page</span>
                </label>
                <span className="spx-set-sw-meta">Automatic section index</span>
              </div>
              <div className="spx-set-group-body">
                <div className="spx-set-ticks">
                  <label className="spx-tick" htmlFor="spx-toc-head">
                    <input id="spx-toc-head" type="checkbox" disabled={!setup.contents.on} checked={setup.contents.headings} onChange={(e) => save(withContents(doc, { headings: e.target.checked }))} /> List the clause headings
                  </label>
                  <label className="spx-tick" htmlFor="spx-toc-pg">
                    <input id="spx-toc-pg" type="checkbox" disabled={!setup.contents.on} checked={setup.contents.pageNumbers} onChange={(e) => save(withContents(doc, { pageNumbers: e.target.checked }))} /> Page numbers
                  </label>
                </div>
              </div>
            </div>
          </>
        )}

        {topic === 'page' && (
          <>
            <div className="spx-set-head">
              <h4 className="spx-set-title">Page</h4>
              <p className="spx-set-hint" title="Margins in the order top, right, bottom, left; each between 5 and 60 mm. The header and footer print inside the top and bottom margins.">
                Margins 5 to 60 mm; header and footer sit inside the top and bottom margins.
              </p>
            </div>
            <div className="spx-set-grid">
              <div className="spx-set-field">
                <label htmlFor="spx-pg-paper">Paper</label>
                <select id="spx-pg-paper" aria-label="Paper" value={setup.paper} onChange={(e) => save(withSetup(doc, { paper: e.target.value as SpecPaper }))}>
                  <option value="A4">A4</option>
                  <option value="A3">A3</option>
                </select>
              </div>
              <div className="spx-set-field">
                <label htmlFor="spx-pg-orient">Orientation</label>
                <select id="spx-pg-orient" aria-label="Orientation" value={setup.landscape ? 'landscape' : 'portrait'} onChange={(e) => save(withSetup(doc, { landscape: e.target.value === 'landscape' }))}>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </div>
            <div className="spx-set-subhead"><h5>Margins</h5></div>
            <div className="spx-set-margins" role="group" aria-label="Page margins in millimetres">
              {([['top', 'Top', 'spx-set-mtop'], ['left', 'Left', 'spx-set-mleft'], ['right', 'Right', 'spx-set-mright'], ['bottom', 'Bottom', 'spx-set-mbottom']] as const).map(([side, lbl, cls]) => (
                <div key={side} className={`spx-set-mcell ${cls}`}>
                  <label htmlFor={`spx-m-${side}`}>{lbl}</label>
                  <div className="spx-set-mm">
                    <Entry id={`spx-m-${side}`} type="number" label={`Margin ${side}`} value={String(setup.marginsMm[side])} onSave={(v) => setMargin(side, v)} />
                    <span>mm</span>
                  </div>
                </div>
              ))}
              <div className={`spx-set-diagram${setup.landscape ? ' spx-set-diagram-land' : ''}`} aria-hidden="true">
                <div className="spx-set-diag-hf" />
                <div className="spx-set-diag-body">
                  <b>{setup.paper}</b>
                  <span>{wMm} &times; {hMm}</span>
                </div>
                <div className="spx-set-diag-hf spx-set-diag-hf-bot" />
              </div>
            </div>
          </>
        )}

        {topic === 'header' && (
          <>
            <div className="spx-set-head">
              <div className="spx-set-head-row">
                <h4 className="spx-set-title">Header and footer</h4>
                <div className="spx-set-hf-bar">
                  <label htmlFor="spx-hf-insert">Insert field in {targetLabel}</label>
                  <select id="spx-hf-insert" className="spx-set-hf-ins" aria-label={`Insert field in ${targetLabel}`} value="" onChange={(e) => insertSlotField(e.target.value)}>
                    <option value="">Insert field…</option>
                    {[...new Set(fields.map((f) => f.group))].map((g) => (
                      <optgroup key={g} label={g}>
                        {fields.filter((f) => f.group === g).map((f) => (
                          <option key={f.key} value={f.key}>{f.label}{f.value === undefined ? ' — not set' : ` — ${f.value}`}</option>
                        ))}
                      </optgroup>
                    ))}
                    <optgroup label="Page">
                      <option value="page">Page number</option>
                      <option value="pages">Number of pages</option>
                    </optgroup>
                  </select>
                </div>
              </div>
              <p className="spx-set-hint" title={`Left, centre and right. Use any field, and {{page}} and {{pages}} for page numbers — the default footer is “${SPEC_SETUP.footer[2]}”. The logo takes the place of the text at its position. The watermark prints light grey behind the text of every page.`}>
                Logo replaces text in its slot; watermark prints light grey behind every page.
              </p>
            </div>
            {(['header', 'footer'] as const).map((edge) => (
              <div key={edge} className="spx-set-hf-block">
                <span className="spx-set-hf-rowtitle">{edge === 'header' ? 'Header' : 'Footer'}</span>
                <div className="spx-set-hf-grid">
                  {SIDES.map((side, i) => {
                    const inputId = `spx-${edge[0]}-${side}`;
                    const place = `${edge}-${['left', 'center', 'right'][i]}`;
                    return (
                      <div key={side} className="spx-set-hf-cell">
                        <label htmlFor={inputId}>{SIDE_LABELS[i]}</label>
                        <SpecSlot
                          inputId={inputId}
                          label={`${edge === 'header' ? 'Header' : 'Footer'} ${side}`}
                          value={setup[edge][i]}
                          fields={fields}
                          active={slotTarget.edge === edge && slotTarget.index === i}
                          logoHere={Boolean(setup.logo && setup.logoPlace === place)}
                          onSave={(v) => setSlot(edge, i, v)}
                          onCursor={(offset) => setSlotTarget({ edge, index: i, offset })}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="spx-set-subhead"><h5>Logo and watermark</h5></div>
            <div className="spx-set-grid">
              <div className="spx-set-field">
                <label htmlFor="spx-logo-btn">Logo</label>
                <div className="spx-set-logo-row">
                  <div className="spx-set-logo-info">
                    {setup.logo ? (
                      <>
                        <img className="spx-set-logo-img" src={setup.logo} alt="Logo" />
                        <span className="spx-set-logo-state">{doc.setup?.logo ? 'This specification’s own' : 'The project’s company logo'}</span>
                      </>
                    ) : (
                      <span className="spx-set-logo-state">No logo</span>
                    )}
                  </div>
                  <button id="spx-logo-btn" type="button" className="spx-set-btn" onClick={onChooseLogo}>
                    <ImagePlus size={14} aria-hidden />
                    <span>Choose logo</span>
                  </button>
                </div>
              </div>
              <div className="spx-set-field">
                <label htmlFor="spx-logo-pos">Logo position</label>
                <select id="spx-logo-pos" aria-label="Logo position" value={setup.logoPlace} onChange={(e) => save(withSetup(doc, { logoPlace: e.target.value as SpecLogoPlace }))}>
                  {LOGO_PLACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div className="spx-set-field spx-set-span2">
                <label htmlFor="spx-watermark">Watermark</label>
                <Entry id="spx-watermark" label="Watermark" value={doc.setup?.watermark ?? ''} placeholder="e.g. DRAFT — blank for none" onSave={(v) => save(withSetup(doc, { watermark: v.trim() || undefined }))} />
              </div>
            </div>
          </>
        )}

        {topic === 'styles' && (() => {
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
            <>
              <div className="spx-set-head">
                <h4 className="spx-set-title">Styles</h4>
                <p className="spx-set-hint" title="The look of the printed specification. The PDF and the Word file both follow it. An office style is kept on this computer and offered in every project.">
                  The PDF and the Word file both follow it.
                </p>
              </div>
              <div className="spx-set-grid">
                <div className="spx-set-field spx-set-span2">
                  <label htmlFor="spx-sty-preset">Style</label>
                  <select id="spx-sty-preset" aria-label="Style" value={styleChoice} onChange={(e) => { if (e.target.value === 'standard') save(setStyle(doc, undefined)); else if (e.target.value === 'office' && officeStyle !== undefined) save(setStyle(doc, officeStyle)); }}>
                    <option value="standard">Standard</option>
                    <option value="office" disabled={officeStyle === undefined}>My office style</option>
                    <option value="custom" disabled>This specification only</option>
                  </select>
                </div>
                <div className="spx-set-field">
                  <label htmlFor="spx-sty-font">Font</label>
                  <select id="spx-sty-font" aria-label="Font" value={curFont} onChange={(e) => save(withStyle(doc, { font: e.target.value }))}>
                    {hereFonts.map((f) => <option key={f} value={f}>{f}</option>)}
                    {missingFont && <option value={missingFont}>{`${missingFont} (not on this computer)`}</option>}
                  </select>
                </div>
                <div className="spx-set-field">
                  <label htmlFor="spx-sty-size">Text size</label>
                  <select id="spx-sty-size" aria-label="Text size" value={String(docStyle.textPt ?? STYLE_STANDARD.textPt)} onChange={(e) => save(withStyle(doc, { textPt: Number(e.target.value) }))}>
                    {numOptions(STYLE_TEXT_PTS, docStyle.textPt).map((v) => <option key={v} value={String(v)}>{`${v} pt`}</option>)}
                  </select>
                </div>
                <div className="spx-set-field">
                  <label htmlFor="spx-sty-line">Line spacing</label>
                  <select id="spx-sty-line" aria-label="Line spacing" value={String(docStyle.line ?? STYLE_STANDARD.line)} onChange={(e) => save(withStyle(doc, { line: Number(e.target.value) }))}>
                    {numOptions(STYLE_LINES, docStyle.line).map((v) => <option key={v} value={String(v)}>{String(v)}</option>)}
                  </select>
                </div>
                <div className="spx-set-field">
                  <label htmlFor="spx-sty-head">Clause headings</label>
                  <select id="spx-sty-head" aria-label="Clause headings" value={String(docStyle.headPt ?? STYLE_STANDARD.headPt)} onChange={(e) => save(withStyle(doc, { headPt: Number(e.target.value) }))}>
                    {numOptions(STYLE_HEAD_PTS, docStyle.headPt).map((v) => <option key={v} value={String(v)}>{`Bold, ${v} pt`}</option>)}
                  </select>
                </div>
                <div className="spx-set-field">
                  <label htmlFor="spx-sty-title">Section title</label>
                  <select id="spx-sty-title" aria-label="Section title" value={docStyle.title ?? ''} onChange={(e) => save(withStyle(doc, { title: e.target.value === 'capitals-line' ? 'capitals-line' : undefined }))}>
                    <option value="">Plain</option>
                    <option value="capitals-line">Capitals, line under</option>
                  </select>
                </div>
                <div className="spx-set-field">
                  <label htmlFor="spx-sty-th">Table heading</label>
                  <select id="spx-sty-th" aria-label="Table heading" value={docStyle.tableHead ?? ''} onChange={(e) => save(withStyle(doc, { tableHead: e.target.value === 'grey' ? 'grey' : undefined }))}>
                    <option value="">Plain</option>
                    <option value="grey">Grey</option>
                  </select>
                </div>
                <div className="spx-set-field">
                  <label htmlFor="spx-sty-no">Number column</label>
                  <select id="spx-sty-no" aria-label="Number column" value={docStyle.noMm !== undefined ? String(docStyle.noMm) : ''} onChange={(e) => save(withStyle(doc, { noMm: e.target.value ? Number(e.target.value) : undefined }))}>
                    <option value="">Standard</option>
                    {numOptions(STYLE_NO_MMS, docStyle.noMm).map((v) => <option key={v} value={String(v)}>{`${v} mm`}</option>)}
                  </select>
                </div>
              </div>
              {missingFont && <p className="spx-set-hint">{`The PDF prints in Arial on this computer. The Word file keeps ${missingFont}.`}</p>}
              <div className="spx-set-acts spx-blk-tools">
                <button type="button" className="spx-set-btn" onClick={saveOffice}>Save as my office style</button>
                <button type="button" className="spx-set-btn" disabled={isStandard} onClick={() => save(setStyle(doc, undefined))}>Standard (as today)</button>
              </div>
            </>
          );
        })()}

        {topic === 'params' && (() => {
          const projectRows = PROJECT_PARAMS.flatMap((key) => {
            const f = fields.find((x) => x.key === key);
            if (!f) return [];
            const uses = fieldClauses(doc, key);
            return f.value !== undefined || uses > 0 ? [{ key, label: f.label, value: f.value, uses }] : [];
          });
          const ownParams = doc.params ?? [];
          return (
            <>
              <div className="spx-set-head">
                <h4 className="spx-set-title">Design parameters</h4>
                <p className="spx-set-hint" title="Set these once, before writing. In a clause, choose one from Insert field on the Insert tab: every clause that uses it follows when the value changes.">
                  Set once and reuse in clauses via Insert field.
                </p>
              </div>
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
                  <div className="spx-set-acts spx-blk-tools">
                    <button type="button" className="spx-set-btn" onClick={addNewParam}>Add parameter</button>
                  </div>
                </div>
              </div>
            </>
          );
        })()}
      </section>

      {topic !== 'params' && <SpecPreview topic={topic} doc={doc} project={project} view={view} setup={setup} style={docStyle} />}
    </div>
  );
}
