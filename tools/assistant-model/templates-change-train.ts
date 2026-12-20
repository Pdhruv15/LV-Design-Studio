import type { ChangeRefusal, ChangeTemplate } from './change-types';

/** Training templates for the create and change commands. Seed examples only; the full set is drafted separately. */
export const CHANGE_TRAIN_TEMPLATES: readonly ChangeTemplate[] = [
  {
    cls: 'setup.deleteBoard',
    text: 'delete {PANEL}',
    slots: { PANEL: ['DB-31', 'SMDB-32', 'EDB-33'] },
  },
];

export const CHANGE_TRAIN_REFUSALS: readonly ChangeRefusal[] = [
  { text: 'delete {PANEL} and {OTHER}', slots: { PANEL: ['DB-31', 'DB-34'], OTHER: ['DB-35', 'DB-36'] } },
];
