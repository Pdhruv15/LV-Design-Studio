import type { Board } from '../types';

/** Board.generated of the boards made from the LV panels tab: this and their reference there (src/model/laBoards.ts). */
export const LA_LV = 'la:lv:';
export const isLaPanel = (b: Board): boolean => !!b.generated?.startsWith(LA_LV);
/** Board.generated of a DB made for a villa or flat type (src/model/typicalDbs.ts): this, the load group and the unit type. */
export const LA_DB = 'la:db:';
export const isLaDb = (b: Board): boolean => !!b.generated?.startsWith(LA_DB);
