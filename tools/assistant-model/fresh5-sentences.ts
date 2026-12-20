import type { ChangeRefusedSentence, ChangeSentence } from './change-types';

/** Unseen set for the create and change commands. Seed examples only; the full set is drafted separately. */
export const FRESH5_SENTENCES: readonly ChangeSentence[] = [
  { text: 'get rid of DB-91', cls: 'setup.deleteBoard', values: { PANEL: 'DB-91' }, loose: true },
];

export const FRESH5_REFUSED: readonly ChangeRefusedSentence[] = [{ text: 'delete DB-91 and DB-92' }];
