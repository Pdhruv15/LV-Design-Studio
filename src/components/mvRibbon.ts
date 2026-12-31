import { useEffect, useRef } from 'react';

/** What the MV side's ribbon tools can do on the grid on screen, published by value (like the Load schedule's). */
export interface MvRibbonTools {
  /** Label of the active row (substation / transformer / RMU / source / loop): what Edit and Delete act on. */
  row?: string;
  /** Why Edit / Delete can't act on the active row. */
  editBlock?: string; rowBlock?: string;
  /** The Add button: its label and title, and the items of the arrow beside it (`kind` goes to onAdd). */
  add: { label: string; title: string; menu?: { label: string; title: string; kind: string }[] };
  onAdd: (kind?: string) => void;
  onFillDown: () => void; onEditRow: () => void; onDeleteRow: () => void;
  onCopy: () => void; onPaste: () => void;
}
export type MvRibbonTab = 'subs' | 'tx' | 'rmus' | 'grid' | 'sync';
/** The MV side page's tools: the tab on screen with its view's tools. */
export type MvSideRibbon = MvRibbonTools & { tab: MvRibbonTab };

/** Publishes a view's tools to the ribbon. The handlers go through a ref, so what is sent changes only with what the ribbon
 * shows (publishing an object built every render would loop); unpublished when the view goes. */
export function useMvRibbon(publish: ((t: MvRibbonTools | undefined) => void) | undefined,
  shown: Pick<MvRibbonTools, 'row' | 'editBlock' | 'rowBlock' | 'add'>,
  handlers: Pick<MvRibbonTools, 'onAdd' | 'onFillDown' | 'onEditRow' | 'onDeleteRow' | 'onCopy' | 'onPaste'>) {
  const tools = useRef(handlers);
  tools.current = handlers;
  const pub = useRef(publish);
  pub.current = publish;
  const addKey = JSON.stringify(shown.add);
  useEffect(() => {
    pub.current?.({
      row: shown.row, editBlock: shown.editBlock, rowBlock: shown.rowBlock, add: JSON.parse(addKey),
      onAdd: (k) => tools.current.onAdd(k), onFillDown: () => tools.current.onFillDown(), onEditRow: () => tools.current.onEditRow(),
      onDeleteRow: () => tools.current.onDeleteRow(), onCopy: () => tools.current.onCopy(), onPaste: () => tools.current.onPaste()
    });
  }, [shown.row, shown.editBlock, shown.rowBlock, addKey]);
  useEffect(() => () => pub.current?.(undefined), []);
}
