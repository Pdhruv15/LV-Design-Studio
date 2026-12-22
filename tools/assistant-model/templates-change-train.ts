import type { ChangeRefusal, ChangeTemplate } from './change-types';

/**
 * Training templates for the create and change commands (Set A).
 * Disjoint pools: board tags 10..49, circuits from those tags (C1..C40),
 * buildings ending A..D or 1..9, new names from the Set A rename list,
 * and 40 Set A revision descriptions.
 */

const DB_A = ['DB-10', 'DB-11', 'DB-12', 'DB-13', 'DB-14', 'DB-15', 'DB-16', 'DB-17'] as const;
const DB_B = ['DB-18', 'DB-19', 'DB-20', 'DB-21', 'DB-22', 'DB-23', 'DB-24', 'DB-25'] as const;
const DB_C = ['DB-26', 'DB-27', 'DB-28', 'DB-29', 'DB-30', 'DB-31', 'DB-32', 'DB-33'] as const;
const DB_D = ['DB-34', 'DB-35', 'DB-36', 'DB-37', 'DB-38', 'DB-39', 'DB-40', 'DB-41'] as const;
const DB_E = ['DB-42', 'DB-43', 'DB-44', 'DB-45', 'DB-46', 'DB-47', 'DB-48', 'DB-49'] as const;

const EDB_A = ['EDB-10', 'EDB-12', 'EDB-14', 'EDB-16', 'EDB-18', 'EDB-20', 'EDB-22', 'EDB-24'] as const;
const EDB_B = ['EDB-26', 'EDB-28', 'EDB-30', 'EDB-32', 'EDB-34', 'EDB-36', 'EDB-38', 'EDB-40'] as const;

const SMDB_A = ['SMDB-10', 'SMDB-12', 'SMDB-14', 'SMDB-16', 'SMDB-18', 'SMDB-20', 'SMDB-22', 'SMDB-24'] as const;
const SMDB_B = ['SMDB-26', 'SMDB-28', 'SMDB-30', 'SMDB-32', 'SMDB-34', 'SMDB-36', 'SMDB-38', 'SMDB-40'] as const;
const ESMDB_A = ['ESMDB-11', 'ESMDB-15', 'ESMDB-19', 'ESMDB-23', 'ESMDB-27', 'ESMDB-31', 'ESMDB-35', 'ESMDB-39'] as const;

const MDB_A = ['MDB-10', 'MDB-11', 'MDB-12', 'MDB-13', 'MDB-14', 'MDB-15', 'MDB-16', 'MDB-17'] as const;
const EMDB_A = ['EMDB-10', 'EMDB-12', 'EMDB-14', 'EMDB-16', 'EMDB-18', 'EMDB-20'] as const;
const MCC_A = ['MCC-11', 'MCC-15', 'MCC-19', 'MCC-23', 'MCC-27', 'MCC-31', 'MCC-35', 'MCC-41'] as const;
const EMCC_A = ['EMCC-12', 'EMCC-16', 'EMCC-20', 'EMCC-24', 'EMCC-28', 'EMCC-32'] as const;

const BOARDS_1 = [...DB_A, ...EDB_A, ...MCC_A] as const;
const BOARDS_2 = [...DB_B, ...SMDB_A, ...ESMDB_A] as const;
const BOARDS_3 = [...DB_C, ...EDB_B, ...EMCC_A] as const;
const BOARDS_4 = [...DB_D, ...SMDB_B, ...MDB_A] as const;
const BOARDS_5 = [...DB_E, ...EMDB_A, ...MCC_A] as const;

const PARENTS_1 = [...MDB_A, ...SMDB_A] as const;
const PARENTS_2 = [...SMDB_B, ...ESMDB_A, ...EMDB_A] as const;
const PARENTS_ALL = [...MDB_A, ...EMDB_A, ...SMDB_A, ...SMDB_B, ...ESMDB_A] as const;

const COUNTS_NUM_A = ['2', '3', '4', '5', '6', '8', '10', '12'] as const;
const COUNTS_NUM_B = ['3', '4', '6', '9', '12', '15', '18', '20', '24'] as const;
const COUNTS_NUM_C = ['2', '5', '7', '11', '14', '16', '22', '24'] as const;
const COUNTS_WORDS_A = ['two', 'three', 'four', 'five', 'six', 'eight'] as const;
const COUNTS_WORDS_B = ['three', 'five', 'seven', 'nine', 'ten', 'eleven', 'twelve'] as const;

const CKTS_1 = [
  'DB-10-C1', 'DB-11-C2', 'DB-12-C3', 'DB-13-C4', 'DB-14-C5', 'DB-15-C6',
  'DB-16-C7', 'DB-17-C8', 'SMDB-10-C1', 'SMDB-12-C2', 'EDB-10-C3', 'MCC-11-C4',
] as const;
const CKTS_2 = [
  'DB-18-C9', 'DB-19-C10', 'DB-20-C11', 'DB-21-C12', 'DB-22-C13', 'DB-23-C14',
  'DB-24-C15', 'DB-25-C16', 'SMDB-14-C3', 'SMDB-16-C4', 'EDB-12-C5', 'MCC-15-C6',
] as const;
const CKTS_3 = [
  'DB-26-C17', 'DB-27-C18', 'DB-28-C19', 'DB-29-C20', 'DB-30-C21', 'DB-31-C22',
  'DB-32-C23', 'DB-33-C24', 'SMDB-18-C5', 'SMDB-20-C6', 'EDB-14-C7', 'ESMDB-11-C8',
] as const;
const CKTS_4 = [
  'DB-34-C25', 'DB-35-C26', 'DB-36-C27', 'DB-37-C28', 'DB-38-C29', 'DB-39-C30',
  'DB-40-C31', 'DB-41-C32', 'SMDB-22-C7', 'SMDB-24-C8', 'EDB-16-C9', 'EMCC-12-C10',
] as const;
const CKTS_5 = [
  'DB-42-C33', 'DB-43-C34', 'DB-44-C35', 'DB-45-C36', 'DB-46-C37', 'DB-47-C38',
  'DB-48-C39', 'DB-49-C40', 'SMDB-26-C9', 'SMDB-28-C10', 'EDB-18-C11', 'MDB-10-C12',
] as const;
const CKTS_6 = [
  'DB-12-C15', 'DB-15-C18', 'DB-20-C21', 'DB-24-C24', 'DB-28-C27', 'DB-32-C30',
  'DB-36-C33', 'DB-40-C36', 'SMDB-30-C11', 'SMDB-32-C12', 'EDB-20-C14', 'MCC-19-C16',
] as const;

const BLD_TOWERS = ['Tower A', 'Tower B', 'Tower C', 'Tower D', 'Tower 1', 'Tower 2', 'Tower 3', 'Tower 4'] as const;
const BLD_BLOCKS = ['Block A', 'Block B', 'Block C', 'Block D', 'Block 1', 'Block 2', 'Block 3', 'Block 4', 'Block 6', 'Block 7', 'Block 9'] as const;
const BLD_VILLAS = ['Villa 1', 'Villa 2', 'Villa 3', 'Villa 4', 'Villa 6', 'Villa 7', 'Villa 8', 'Villa 9'] as const;
const BLD_WINGS = ['Wing A', 'Wing B', 'Wing C', 'Wing D', 'Wing North', 'Wing 1', 'Podium 1', 'Podium 2', 'Podium 3'] as const;
const BLD_MAIN = ['Building A', 'Building B', 'Building C', 'Building D', 'Building 1', 'Building 2', 'Building 3', 'Building 4'] as const;
const BLD_ALL = [...BLD_TOWERS, ...BLD_BLOCKS, ...BLD_VILLAS, ...BLD_WINGS, ...BLD_MAIN] as const;

const BLD_NEW = [
  'Tower E', 'Tower F', 'Block 5', 'Block 8', 'Villa 21',
  'Annex 1', 'Wing West', 'North Block', 'Plaza One',
] as const;

const LEVELS_ALL = ['GF', '1F', '2F', '3F', '4F', 'RF', 'B1', 'B2'] as const;
const LEVELS_UPPER = ['1F', '2F', '3F', '4F', 'RF'] as const;
const LEVELS_LOW = ['B2', 'B1', 'GF', '1F', '2F'] as const;

const LEVEL_NAMES_A = [
  'Ground Floor', 'Main Lobby', 'Mezzanine Floor', 'Podium Level',
  'Main Concourse', 'Retail Floor', 'Transfer Floor', 'Roof Plant',
] as const;
const LEVEL_NAMES_B = [
  'Upper Basement', 'Lower Basement', 'Parking Level 1', 'Parking Level 2',
  'Service Floor', 'Office Level 1', 'Office Level 2', 'Sky Terrace',
] as const;
const LEVEL_NAMES_C = [
  'Plant Room', 'Mechanical Floor', 'Amenity Deck', 'Reception Level',
  'Car Park 1', 'Car Park 2', 'Penthouse Level', 'Roof Terrace',
] as const;

const REV_DESC_1 = [
  'tender issue', 'construction issue', 'owner review', 'authority submission',
  'coordination issue', 'site issue', 'pricing issue', 'preliminary design',
  'permit submission', 'landlord review',
] as const;
const REV_DESC_2 = [
  'consultant check', 'value engineering', 'final handover', 'as-built record',
  'workshop approval', 'procurement issue', 'switchgear inquiry', 'schematic update',
  'detailed design', 'concept design',
] as const;
const REV_DESC_3 = [
  'Rev A', 'Rev B', 'Rev C', 'Rev F', 'Rev G',
  'Rev 01', 'Rev 02', 'Rev 03', 'Rev 04', 'Rev 05',
] as const;
const REV_DESC_4 = [
  'stage 2 submission', 'stage 3 tender', 'stage 4 technical', 'added kitchen DBs',
  'updated riser layout', 'post-comment update', 'final tender issue', 'contractor review',
  'municipal approval', 'commissioning record',
] as const;

const BIG_CIRCUIT_COUNTS = ['25', '28', '30', '36', '40', '48', '50', '60'] as const;
const BIG_BOARD_COUNTS = ['55', '60', '70', '80', '100', '120'] as const;
const RATINGS_A = ['16', '20', '32', '63', '100', '160', '250', '400'] as const;
const CABLE_MM2 = ['2.5', '4', '6', '10', '16', '25', '35', '50', '70', '95'] as const;
const KW_VALS = ['5', '12', '25', '45', '80', '120', '250'] as const;

export const CHANGE_TRAIN_TEMPLATES: readonly ChangeTemplate[] = [
  // =========================================================================
  // 1. setup.addCircuits (45 templates: 28 clear, 17 loose; ~300 sentences)
  // =========================================================================
  // Clear - circuits/ways (14)
  { cls: 'setup.addCircuits', text: 'add {COUNT} circuits to {PANEL}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_1 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} new circuits to {PANEL}', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_2 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} more circuits to {PANEL}', slots: { COUNT: COUNTS_NUM_C, PANEL: BOARDS_3 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} extra circuits to {PANEL}', slots: { COUNT: COUNTS_WORDS_A, PANEL: BOARDS_4 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} ways to {PANEL}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_5 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} blank ways to {PANEL}', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_1 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} circuits on {PANEL}', slots: { COUNT: COUNTS_WORDS_B, PANEL: BOARDS_2 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} circuits in {PANEL}', slots: { COUNT: COUNTS_NUM_C, PANEL: BOARDS_3 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} extra ways on {PANEL}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_4 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} more ways in {PANEL}', slots: { COUNT: COUNTS_WORDS_A, PANEL: BOARDS_5 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'please add {COUNT} circuits to {PANEL}', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_1 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'please add {COUNT} new ways to {PANEL.sp}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_2 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} circuits to {PANEL.lc}', slots: { COUNT: COUNTS_WORDS_B, PANEL: BOARDS_3 }, take: 7 },
  { cls: 'setup.addCircuits', text: 'please add {COUNT} extra circuits on {PANEL.sp.lc}', slots: { COUNT: COUNTS_NUM_C, PANEL: BOARDS_4 }, take: 7 },

  // Clear - spare ways/spares (14)
  { cls: 'setup.addCircuits', text: 'add {COUNT} spare ways to {PANEL}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_1 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} spares to {PANEL}', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_2 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} extra spare ways to {PANEL}', slots: { COUNT: COUNTS_NUM_C, PANEL: BOARDS_3 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} more spare ways to {PANEL}', slots: { COUNT: COUNTS_WORDS_A, PANEL: BOARDS_4 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} new spare ways to {PANEL}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_5 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} blank spare ways to {PANEL}', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_1 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} spare ways on {PANEL}', slots: { COUNT: COUNTS_WORDS_B, PANEL: BOARDS_2 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} spare ways in {PANEL}', slots: { COUNT: COUNTS_NUM_C, PANEL: BOARDS_3 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} spares on {PANEL}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_4 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} extra spares in {PANEL}', slots: { COUNT: COUNTS_WORDS_A, PANEL: BOARDS_5 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'please add {COUNT} spare ways to {PANEL}', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_1 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'please add {COUNT} spares to {PANEL.sp}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_2 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'add {COUNT} spare ways to {PANEL.lc}', slots: { COUNT: COUNTS_WORDS_B, PANEL: BOARDS_3 }, spare: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'please add {COUNT} more spares on {PANEL.sp.lc}', slots: { COUNT: COUNTS_NUM_C, PANEL: BOARDS_4 }, spare: true, take: 7 },

  // Loose - addCircuits (17)
  { cls: 'setup.addCircuits', text: 'put {COUNT} more circuits on {PANEL}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_5 }, loose: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'give board {PANEL} {COUNT} extra circuits', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_1 }, loose: true, take: 7 },
  { cls: 'setup.addCircuits', text: 'can you add {COUNT} circuits to {PANEL}?', slots: { COUNT: COUNTS_WORDS_A, PANEL: BOARDS_2 }, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'pls add {COUNT} ways to {PANEL.lc}', slots: { COUNT: COUNTS_NUM_C, PANEL: BOARDS_3 }, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'I need {COUNT} additional circuits in {PANEL}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_4 }, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'stick {COUNT} new circuits onto {PANEL.sp}', slots: { COUNT: COUNTS_WORDS_B, PANEL: BOARDS_5 }, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'hey append {COUNT} circuits to board {PANEL}', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_1 }, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'top up {PANEL} with {COUNT} blank ways', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_2 }, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'quick one: {COUNT} more ways for {PANEL.sp.lc}', slots: { COUNT: COUNTS_NUM_C, PANEL: BOARDS_3 }, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'I need {COUNT} more spare ways on {PANEL}', slots: { COUNT: COUNTS_WORDS_A, PANEL: BOARDS_4 }, spare: true, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'can you put {COUNT} spares in {PANEL}?', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_5 }, spare: true, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'pls give {PANEL.lc} {COUNT} spare ways', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_1 }, spare: true, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'leave {COUNT} spare ways on board {PANEL}', slots: { COUNT: COUNTS_WORDS_B, PANEL: BOARDS_2 }, spare: true, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'reserve {COUNT} spares on {PANEL.sp}', slots: { COUNT: COUNTS_NUM_C, PANEL: BOARDS_3 }, spare: true, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'keep {COUNT} extra spare ways in {PANEL}', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_4 }, spare: true, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'throw {COUNT} spare ways onto {PANEL.lc}', slots: { COUNT: COUNTS_WORDS_A, PANEL: BOARDS_5 }, spare: true, loose: true, take: 6 },
  { cls: 'setup.addCircuits', text: 'ad {COUNT} circuits to {PANEL}', slots: { COUNT: COUNTS_NUM_B, PANEL: BOARDS_1 }, loose: true, take: 6 },

  // =========================================================================
  // 2. setup.copyBoard (45 templates: 28 clear, 17 loose; ~300 sentences)
  // =========================================================================
  // Clear (28)
  { cls: 'setup.copyBoard', text: 'copy {FROM} as {TO}', slots: { FROM: DB_A, TO: DB_B }, take: 7 },
  { cls: 'setup.copyBoard', text: 'copy {FROM} to {TO}', slots: { FROM: DB_B, TO: DB_C }, take: 7 },
  { cls: 'setup.copyBoard', text: 'copy {FROM} into {TO}', slots: { FROM: DB_C, TO: DB_D }, take: 7 },
  { cls: 'setup.copyBoard', text: 'copy {FROM} called {TO}', slots: { FROM: DB_D, TO: DB_E }, take: 7 },
  { cls: 'setup.copyBoard', text: 'copy {FROM.lc} named {TO.lc}', slots: { FROM: EDB_A, TO: EDB_B }, take: 7 },
  { cls: 'setup.copyBoard', text: 'duplicate {FROM} as {TO}', slots: { FROM: SMDB_A, TO: SMDB_B }, take: 7 },
  { cls: 'setup.copyBoard', text: 'duplicate {FROM} to {TO}', slots: { FROM: DB_A, TO: DB_C }, take: 7 },
  { cls: 'setup.copyBoard', text: 'duplicate {FROM.lc} into {TO.lc}', slots: { FROM: DB_B, TO: DB_D }, take: 7 },
  { cls: 'setup.copyBoard', text: 'duplicate {FROM} called {TO}', slots: { FROM: DB_C, TO: DB_E }, take: 7 },
  { cls: 'setup.copyBoard', text: 'duplicate {FROM} named {TO}', slots: { FROM: MCC_A, TO: EMCC_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'clone {FROM} as {TO}', slots: { FROM: DB_D, TO: DB_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'clone {FROM} to {TO}', slots: { FROM: DB_E, TO: DB_B }, take: 7 },
  { cls: 'setup.copyBoard', text: 'clone {FROM} into {TO}', slots: { FROM: EDB_B, TO: EDB_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'clone {FROM.lc} called {TO.lc}', slots: { FROM: SMDB_B, TO: SMDB_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'clone {FROM} named {TO}', slots: { FROM: MDB_A, TO: EMDB_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please copy {FROM} as {TO}', slots: { FROM: DB_A, TO: DB_D }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please copy {FROM} to {TO}', slots: { FROM: DB_B, TO: DB_E }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please copy {FROM} into {TO}', slots: { FROM: EDB_A, TO: DB_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please duplicate {FROM} as {TO}', slots: { FROM: SMDB_A, TO: ESMDB_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please duplicate {FROM.sp} to {TO.sp}', slots: { FROM: DB_C, TO: DB_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please duplicate {FROM} named {TO}', slots: { FROM: DB_D, TO: DB_B }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please clone {FROM} as {TO}', slots: { FROM: DB_E, TO: DB_C }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please clone {FROM.lc} into {TO.lc}', slots: { FROM: MCC_A, TO: DB_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'copy {FROM.sp} as {TO.sp}', slots: { FROM: DB_A, TO: DB_E }, take: 7 },
  { cls: 'setup.copyBoard', text: 'duplicate {FROM.lc} to {TO.lc}', slots: { FROM: DB_B, TO: DB_A }, take: 7 },
  { cls: 'setup.copyBoard', text: 'clone {FROM.sp.lc} as {TO.sp.lc}', slots: { FROM: SMDB_A, TO: SMDB_B }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please copy {FROM.lc} called {TO.lc}', slots: { FROM: EDB_A, TO: EDB_B }, take: 7 },
  { cls: 'setup.copyBoard', text: 'please clone {FROM.sp} named {TO.sp}', slots: { FROM: DB_C, TO: DB_B }, take: 7 },

  // Loose (17)
  { cls: 'setup.copyBoard', text: 'make a copy of {FROM} called {TO}', slots: { FROM: DB_A, TO: DB_B }, loose: true, take: 7 },
  { cls: 'setup.copyBoard', text: 'can you copy {FROM} as {TO}?', slots: { FROM: DB_B, TO: DB_C }, loose: true, take: 7 },
  { cls: 'setup.copyBoard', text: 'pls duplicate {FROM.lc} into {TO.lc}', slots: { FROM: DB_C, TO: DB_D }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'cut and paste {FROM} into {TO}', slots: { FROM: DB_D, TO: DB_E }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'create {TO} as a copy of {FROM}', slots: { FROM: EDB_A, TO: EDB_B }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'replicate board {FROM} as {TO}', slots: { FROM: SMDB_A, TO: SMDB_B }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'dup {FROM} to {TO}', slots: { FROM: DB_A, TO: DB_C }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'hey clone {FROM.sp} as {TO.sp}', slots: { FROM: DB_B, TO: DB_D }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'mirror panel {FROM} into {TO}', slots: { FROM: DB_C, TO: DB_E }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'make another board like {FROM} and call it {TO}', slots: { FROM: MCC_A, TO: EMCC_A }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'could you duplicate board {FROM} as {TO}?', slots: { FROM: DB_D, TO: DB_A }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'copy the {FROM} board into {TO}', slots: { FROM: DB_E, TO: DB_B }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'quick one: clone {FROM.lc} as {TO.lc}', slots: { FROM: SMDB_B, TO: SMDB_A }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'spin up {TO} from {FROM}', slots: { FROM: DB_A, TO: DB_D }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'coyp {FROM} as {TO}', slots: { FROM: DB_B, TO: DB_E }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'we need a duplicate of {FROM} named {TO}', slots: { FROM: EDB_B, TO: EDB_A }, loose: true, take: 6 },
  { cls: 'setup.copyBoard', text: 'build {TO} matching {FROM}', slots: { FROM: DB_C, TO: DB_A }, loose: true, take: 6 },

  // =========================================================================
  // 3. setup.addBoard (45 templates: 28 clear, 17 loose; ~300 sentences)
  // =========================================================================
  // Clear (28)
  { cls: 'setup.addBoard', text: 'add {NAME} under {UNDER}', slots: { NAME: DB_A, UNDER: SMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'add {NAME} below {UNDER}', slots: { NAME: DB_B, UNDER: SMDB_B }, take: 7 },
  { cls: 'setup.addBoard', text: 'add {NAME} fed from {UNDER}', slots: { NAME: DB_C, UNDER: SMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'add {NAME} fed by {UNDER}', slots: { NAME: DB_D, UNDER: SMDB_B }, take: 7 },
  { cls: 'setup.addBoard', text: 'add {NAME} from {UNDER}', slots: { NAME: DB_E, UNDER: MDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'add {NAME} on {UNDER}', slots: { NAME: EDB_A, UNDER: ESMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'add board {NAME} under {UNDER}', slots: { NAME: EDB_B, UNDER: EMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'add panel {NAME} under {UNDER}', slots: { NAME: SMDB_A, UNDER: MDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'add a board {NAME} fed from {UNDER}', slots: { NAME: SMDB_B, UNDER: MDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'add a panel {NAME} fed by {UNDER}', slots: { NAME: MCC_A, UNDER: MDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'add one board {NAME} below {UNDER}', slots: { NAME: EMCC_A, UNDER: EMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'create {NAME} under {UNDER}', slots: { NAME: DB_A, UNDER: SMDB_B }, take: 7 },
  { cls: 'setup.addBoard', text: 'create {NAME} below {UNDER}', slots: { NAME: DB_B, UNDER: SMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'create {NAME} fed from {UNDER}', slots: { NAME: DB_C, UNDER: MDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'create {NAME} fed by {UNDER}', slots: { NAME: DB_D, UNDER: SMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'create board {NAME} under {UNDER}', slots: { NAME: DB_E, UNDER: SMDB_B }, take: 7 },
  { cls: 'setup.addBoard', text: 'create panel {NAME} on {UNDER}', slots: { NAME: EDB_A, UNDER: EMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'create a panel {NAME} from {UNDER}', slots: { NAME: EDB_B, UNDER: ESMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'new {NAME} under {UNDER}', slots: { NAME: DB_A, UNDER: MDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'new board {NAME} under {UNDER}', slots: { NAME: DB_B, UNDER: MDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'new panel {NAME} fed from {UNDER}', slots: { NAME: DB_C, UNDER: SMDB_B }, take: 7 },
  { cls: 'setup.addBoard', text: 'new board {NAME} fed from {UNDER}', slots: { NAME: MCC_A, UNDER: SMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'please add {NAME} under {UNDER}', slots: { NAME: DB_D, UNDER: MDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'please create board {NAME} fed from {UNDER}', slots: { NAME: DB_E, UNDER: SMDB_A }, take: 7 },
  { cls: 'setup.addBoard', text: 'add {NAME.sp} under {UNDER.sp}', slots: { NAME: DB_A, UNDER: PARENTS_1 }, take: 7 },
  { cls: 'setup.addBoard', text: 'create {NAME.lc} fed from {UNDER.lc}', slots: { NAME: DB_B, UNDER: PARENTS_2 }, take: 7 },
  { cls: 'setup.addBoard', text: 'please add panel {NAME.sp.lc} on {UNDER.sp.lc}', slots: { NAME: EDB_A, UNDER: PARENTS_2 }, take: 7 },
  { cls: 'setup.addBoard', text: 'please new board {NAME} below {UNDER}', slots: { NAME: SMDB_A, UNDER: MDB_A }, take: 7 },

  // Loose (17)
  { cls: 'setup.addBoard', text: 'put a new board {NAME} under {UNDER}', slots: { NAME: DB_A, UNDER: SMDB_A }, loose: true, take: 7 },
  { cls: 'setup.addBoard', text: 'can you add {NAME} fed from {UNDER}?', slots: { NAME: DB_B, UNDER: SMDB_B }, loose: true, take: 7 },
  { cls: 'setup.addBoard', text: 'pls create panel {NAME.lc} under {UNDER.lc}', slots: { NAME: DB_C, UNDER: SMDB_A }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'hang new board {NAME} off {UNDER}', slots: { NAME: DB_D, UNDER: SMDB_B }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'connect a new {NAME} to {UNDER}', slots: { NAME: DB_E, UNDER: MDB_A }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'feed a new panel {NAME} from {UNDER}', slots: { NAME: EDB_A, UNDER: ESMDB_A }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'I need a new board {NAME} under {UNDER}', slots: { NAME: EDB_B, UNDER: EMDB_A }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'insert board {NAME} below {UNDER}', slots: { NAME: SMDB_A, UNDER: MDB_A }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'hook up new panel {NAME} on {UNDER}', slots: { NAME: MCC_A, UNDER: SMDB_A }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'stick a new {NAME.sp} under {UNDER.sp}', slots: { NAME: DB_A, UNDER: SMDB_B }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'hey add {NAME} supplied by {UNDER}', slots: { NAME: DB_B, UNDER: MDB_A }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'make a new board called {NAME} under {UNDER}', slots: { NAME: DB_C, UNDER: SMDB_B }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'set up panel {NAME} fed by {UNDER}', slots: { NAME: DB_D, UNDER: PARENTS_1 }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'quick one: new {NAME.lc} under {UNDER.lc}', slots: { NAME: DB_E, UNDER: PARENTS_2 }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'could you add {NAME} on {UNDER}?', slots: { NAME: EDB_A, UNDER: ESMDB_A }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'drop in a new {NAME} fed from {UNDER}', slots: { NAME: SMDB_B, UNDER: MDB_A }, loose: true, take: 6 },
  { cls: 'setup.addBoard', text: 'creat panel {NAME} under {UNDER}', slots: { NAME: DB_A, UNDER: SMDB_A }, loose: true, take: 6 },

  // =========================================================================
  // 4. setup.issueRevision (45 templates: 28 clear, 17 loose; ~300 sentences)
  // =========================================================================
  // Clear (28)
  { cls: 'setup.issueRevision', text: 'issue revision {DESC}', slots: { DESC: REV_DESC_1 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue rev {DESC}', slots: { DESC: REV_DESC_2 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue a revision {DESC}', slots: { DESC: REV_DESC_3 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue a rev {DESC}', slots: { DESC: REV_DESC_4 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue the revision {DESC}', slots: { DESC: REV_DESC_1 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue the rev {DESC}', slots: { DESC: REV_DESC_2 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue new revision {DESC}', slots: { DESC: REV_DESC_3 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue revision {DESC}.', slots: { DESC: REV_DESC_4 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue revision for {DESC}', slots: { DESC: REV_DESC_1 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue rev for {DESC}', slots: { DESC: REV_DESC_2 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue a revision for {DESC}', slots: { DESC: REV_DESC_4 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue rev {DESC}.', slots: { DESC: REV_DESC_1 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue the revision for {DESC}', slots: { DESC: REV_DESC_2 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue the rev {DESC}.', slots: { DESC: REV_DESC_4 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue new revision for {DESC}', slots: { DESC: REV_DESC_1 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue new rev for {DESC}', slots: { DESC: REV_DESC_2 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue revision: {DESC}', slots: { DESC: REV_DESC_3 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue rev for {DESC}.', slots: { DESC: REV_DESC_4 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue a revision: {DESC}', slots: { DESC: REV_DESC_1 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue the revision {DESC}!', slots: { DESC: REV_DESC_2 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'issue new rev for {DESC}.', slots: { DESC: REV_DESC_3 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'please issue revision {DESC}', slots: { DESC: REV_DESC_4 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'please issue rev {DESC}', slots: { DESC: REV_DESC_3 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'please issue a revision {DESC}', slots: { DESC: REV_DESC_1 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'please issue a revision for {DESC}', slots: { DESC: REV_DESC_2 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'please issue new revision for {DESC}', slots: { DESC: REV_DESC_4 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'please issue the rev for {DESC}', slots: { DESC: REV_DESC_1 }, take: 7 },
  { cls: 'setup.issueRevision', text: 'please issue revision: {DESC}', slots: { DESC: REV_DESC_3 }, take: 7 },

  // Loose (17)
  { cls: 'setup.issueRevision', text: 'cut a new revision for {DESC}', slots: { DESC: REV_DESC_1 }, loose: true, take: 7 },
  { cls: 'setup.issueRevision', text: 'log a new revision: {DESC}', slots: { DESC: REV_DESC_2 }, loose: true, take: 7 },
  { cls: 'setup.issueRevision', text: 'create revision {DESC}', slots: { DESC: REV_DESC_3 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'stamp new revision for {DESC}', slots: { DESC: REV_DESC_4 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'mark this issue as {DESC}', slots: { DESC: REV_DESC_3 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'can you issue a revision for {DESC}?', slots: { DESC: REV_DESC_1 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'pls issue rev {DESC}', slots: { DESC: REV_DESC_3 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'save a revision called {DESC}', slots: { DESC: REV_DESC_2 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'record revision for {DESC}', slots: { DESC: REV_DESC_4 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'freeze current design as {DESC}', slots: { DESC: REV_DESC_3 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'publish revision for {DESC}', slots: { DESC: REV_DESC_1 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'make a new revision - {DESC}', slots: { DESC: REV_DESC_2 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'hey issue a rev for {DESC}', slots: { DESC: REV_DESC_4 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'tag a revision for {DESC}', slots: { DESC: REV_DESC_1 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'bump the revision for {DESC}', slots: { DESC: REV_DESC_2 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'quick one: issue rev {DESC}', slots: { DESC: REV_DESC_3 }, loose: true, take: 6 },
  { cls: 'setup.issueRevision', text: 'isue revision for {DESC}', slots: { DESC: REV_DESC_4 }, loose: true, take: 6 },

  // =========================================================================
  // 5. setup.deleteBoard (45 templates: 28 clear, 17 loose; ~300 sentences)
  // =========================================================================
  // Clear (28)
  { cls: 'setup.deleteBoard', text: 'delete {PANEL}', slots: { PANEL: BOARDS_1 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'delete board {PANEL}', slots: { PANEL: BOARDS_2 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'delete panel {PANEL}', slots: { PANEL: BOARDS_3 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'delete the {PANEL}', slots: { PANEL: BOARDS_4 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'delete the board {PANEL}', slots: { PANEL: BOARDS_5 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'delete the panel {PANEL}', slots: { PANEL: BOARDS_1 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'remove {PANEL}', slots: { PANEL: BOARDS_2 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'remove board {PANEL}', slots: { PANEL: BOARDS_3 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'remove panel {PANEL}.', slots: { PANEL: BOARDS_4 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'remove the {PANEL}', slots: { PANEL: BOARDS_5 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'remove the board {PANEL}.', slots: { PANEL: BOARDS_1 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'remove the panel {PANEL}', slots: { PANEL: BOARDS_2 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'please delete {PANEL}', slots: { PANEL: BOARDS_3 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'please delete board {PANEL}', slots: { PANEL: BOARDS_4 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'please delete panel {PANEL}', slots: { PANEL: BOARDS_5 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'please remove {PANEL}', slots: { PANEL: BOARDS_1 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'please remove board {PANEL}', slots: { PANEL: BOARDS_2 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'please remove the panel {PANEL}', slots: { PANEL: BOARDS_3 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'pls delete {PANEL}', slots: { PANEL: BOARDS_4 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'pls remove {PANEL}.', slots: { PANEL: BOARDS_5 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'pls delete board {PANEL}', slots: { PANEL: BOARDS_1 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'pls remove panel {PANEL}', slots: { PANEL: BOARDS_2 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'can you delete {PANEL}?', slots: { PANEL: BOARDS_3 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'can you remove {PANEL}?', slots: { PANEL: BOARDS_4 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'can you delete board {PANEL}?', slots: { PANEL: BOARDS_5 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'delete {PANEL.sp}', slots: { PANEL: BOARDS_2 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'remove {PANEL.lc}', slots: { PANEL: BOARDS_3 }, take: 7 },
  { cls: 'setup.deleteBoard', text: 'please delete {PANEL.sp.lc}', slots: { PANEL: BOARDS_4 }, take: 7 },

  // Loose (17)
  { cls: 'setup.deleteBoard', text: 'get rid of {PANEL}', slots: { PANEL: BOARDS_1 }, loose: true, take: 7 },
  { cls: 'setup.deleteBoard', text: 'get rid of the {PANEL.sp.lc} board', slots: { PANEL: BOARDS_2 }, loose: true, take: 7 },
  { cls: 'setup.deleteBoard', text: 'drop panel {PANEL}', slots: { PANEL: BOARDS_3 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'scrap board {PANEL}', slots: { PANEL: BOARDS_4 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'bin panel {PANEL.lc}', slots: { PANEL: BOARDS_5 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'take out {PANEL.sp}', slots: { PANEL: BOARDS_1 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'kill board {PANEL}', slots: { PANEL: BOARDS_2 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'wipe {PANEL}', slots: { PANEL: BOARDS_3 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'delete the {PANEL} board', slots: { PANEL: BOARDS_4 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'remove the {PANEL.sp} panel', slots: { PANEL: BOARDS_5 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'could you delete {PANEL}?', slots: { PANEL: BOARDS_1 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'del {PANEL}', slots: { PANEL: BOARDS_2 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'rm {PANEL.lc}', slots: { PANEL: BOARDS_3 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'hey remove board {PANEL}', slots: { PANEL: BOARDS_4 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'we do not need {PANEL} anymore, delete it', slots: { PANEL: BOARDS_5 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'trash panel {PANEL}', slots: { PANEL: BOARDS_1 }, loose: true, take: 6 },
  { cls: 'setup.deleteBoard', text: 'dlete {PANEL}', slots: { PANEL: BOARDS_2 }, loose: true, take: 6 },

  // =========================================================================
  // 6. setup.deleteCircuit (45 templates: 24 clear, 21 loose; ~300 sentences)
  // =========================================================================
  // Clear (24)
  { cls: 'setup.deleteCircuit', text: 'delete circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_1 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'delete the circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_2 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'remove circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_3 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'remove the circuit {CIRCUIT}.', slots: { CIRCUIT: CKTS_4 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'please delete circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_5 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'please delete the circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_6 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'please remove circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_1 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'please remove the circuit {CIRCUIT}.', slots: { CIRCUIT: CKTS_2 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'pls delete circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_3 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'pls delete the circuit {CIRCUIT}.', slots: { CIRCUIT: CKTS_4 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'pls remove circuit {CIRCUIT}.', slots: { CIRCUIT: CKTS_5 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'pls remove the circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_6 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'can you delete circuit {CIRCUIT}?', slots: { CIRCUIT: CKTS_1 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'can you delete the circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_2 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'can you remove circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_3 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'can you remove the circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_4 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'delete circuit {CIRCUIT.lc}', slots: { CIRCUIT: CKTS_5 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'remove the circuit {CIRCUIT.lc}', slots: { CIRCUIT: CKTS_6 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'please delete circuit {CIRCUIT.lc}.', slots: { CIRCUIT: CKTS_2 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'please remove circuit {CIRCUIT.lc}', slots: { CIRCUIT: CKTS_3 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'pls delete circuit {CIRCUIT.lc}.', slots: { CIRCUIT: CKTS_1 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'pls remove circuit {CIRCUIT.lc}', slots: { CIRCUIT: CKTS_4 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'can you delete circuit {CIRCUIT.lc}', slots: { CIRCUIT: CKTS_5 }, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'can you remove circuit {CIRCUIT.lc}?', slots: { CIRCUIT: CKTS_6 }, take: 7 },

  // Loose (21)
  { cls: 'setup.deleteCircuit', text: 'bin circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_1 }, loose: true, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'drop ckt {CIRCUIT}', slots: { CIRCUIT: CKTS_2 }, loose: true, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'get rid of ckt {CIRCUIT}', slots: { CIRCUIT: CKTS_3 }, loose: true, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'scrap ckt {CIRCUIT}', slots: { CIRCUIT: CKTS_4 }, loose: true, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'kill circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_5 }, loose: true, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'wipe circuit {CIRCUIT.lc}', slots: { CIRCUIT: CKTS_6 }, loose: true, take: 7 },
  { cls: 'setup.deleteCircuit', text: 'del ckt {CIRCUIT}', slots: { CIRCUIT: CKTS_1 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'rm ckt {CIRCUIT.lc}', slots: { CIRCUIT: CKTS_2 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'delete ckt {CIRCUIT}', slots: { CIRCUIT: CKTS_3 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'remove ckt {CIRCUIT}', slots: { CIRCUIT: CKTS_4 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'clear circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_5 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'take out ckt {CIRCUIT}', slots: { CIRCUIT: CKTS_6 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'could you remove circuit {CIRCUIT}?', slots: { CIRCUIT: CKTS_1 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'hey delete circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_2 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'quick one: drop circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_3 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'delete {CIRCUIT} from the schedule', slots: { CIRCUIT: CKTS_4 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'strip out circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_5 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'trash circuit {CIRCUIT.lc}', slots: { CIRCUIT: CKTS_6 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'we do not need {CIRCUIT}, remove it', slots: { CIRCUIT: CKTS_1 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'dlete circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_2 }, loose: true, take: 6 },
  { cls: 'setup.deleteCircuit', text: 'erase circuit {CIRCUIT}', slots: { CIRCUIT: CKTS_3 }, loose: true, take: 6 },

  // =========================================================================
  // 7. setup.moveBoard (45 templates: 28 clear, 17 loose; ~300 sentences)
  // =========================================================================
  // Clear (28)
  { cls: 'setup.moveBoard', text: 'move {PANEL} under {TO}', slots: { PANEL: DB_A, TO: SMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'move {PANEL} below {TO}', slots: { PANEL: DB_B, TO: SMDB_B }, take: 7 },
  { cls: 'setup.moveBoard', text: 'move {PANEL} to {TO}', slots: { PANEL: DB_C, TO: SMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'move {PANEL} onto {TO}', slots: { PANEL: DB_D, TO: SMDB_B }, take: 7 },
  { cls: 'setup.moveBoard', text: 'reparent {PANEL} under {TO}', slots: { PANEL: DB_E, TO: MDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'reparent {PANEL} below {TO}', slots: { PANEL: EDB_A, TO: ESMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'reparent {PANEL} to {TO}.', slots: { PANEL: EDB_B, TO: EMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'reparent {PANEL} onto {TO}.', slots: { PANEL: SMDB_A, TO: MDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 're-parent {PANEL} under {TO}', slots: { PANEL: SMDB_B, TO: MDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 're-parent {PANEL} below {TO}.', slots: { PANEL: MCC_A, TO: SMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 're-parent {PANEL} to {TO}', slots: { PANEL: EMCC_A, TO: EMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 're-parent {PANEL} onto {TO}', slots: { PANEL: DB_A, TO: SMDB_B }, take: 7 },
  { cls: 'setup.moveBoard', text: 'please move {PANEL} under {TO}', slots: { PANEL: DB_B, TO: SMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'please move {PANEL} below {TO}', slots: { PANEL: DB_C, TO: MDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'please move {PANEL} to {TO}', slots: { PANEL: DB_D, TO: SMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'please move {PANEL} onto {TO}', slots: { PANEL: DB_E, TO: SMDB_B }, take: 7 },
  { cls: 'setup.moveBoard', text: 'please reparent {PANEL} under {TO}', slots: { PANEL: EDB_A, TO: EMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'please re-parent {PANEL} to {TO}', slots: { PANEL: EDB_B, TO: ESMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'pls move {PANEL} under {TO}', slots: { PANEL: DB_A, TO: MDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'pls move {PANEL} to {TO}', slots: { PANEL: DB_B, TO: MDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'pls reparent {PANEL} under {TO}.', slots: { PANEL: DB_C, TO: SMDB_B }, take: 7 },
  { cls: 'setup.moveBoard', text: 'can you move {PANEL} under {TO}?', slots: { PANEL: DB_D, TO: MDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'can you move {PANEL} to {TO}?', slots: { PANEL: DB_E, TO: SMDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'can you reparent {PANEL} onto {TO}?', slots: { PANEL: MCC_A, TO: MDB_A }, take: 7 },
  { cls: 'setup.moveBoard', text: 'move {PANEL.sp} under {TO.sp}', slots: { PANEL: DB_A, TO: PARENTS_1 }, take: 7 },
  { cls: 'setup.moveBoard', text: 'reparent {PANEL.lc} to {TO.lc}', slots: { PANEL: DB_B, TO: PARENTS_2 }, take: 7 },
  { cls: 'setup.moveBoard', text: 'please move {PANEL.sp.lc} onto {TO.sp.lc}', slots: { PANEL: EDB_A, TO: PARENTS_2 }, take: 7 },
  { cls: 'setup.moveBoard', text: 'pls re-parent {PANEL.lc} under {TO.lc}', slots: { PANEL: SMDB_A, TO: MDB_A }, take: 7 },

  // Loose (17)
  { cls: 'setup.moveBoard', text: 'put {PANEL} on {TO} instead', slots: { PANEL: DB_A, TO: SMDB_A }, loose: true, take: 7 },
  { cls: 'setup.moveBoard', text: 'shift {PANEL} under {TO}', slots: { PANEL: DB_B, TO: SMDB_B }, loose: true, take: 7 },
  { cls: 'setup.moveBoard', text: 'feed {PANEL} from {TO} instead', slots: { PANEL: DB_C, TO: SMDB_A }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'reconnect {PANEL} to {TO}', slots: { PANEL: DB_D, TO: SMDB_B }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'reassign {PANEL} under {TO}', slots: { PANEL: DB_E, TO: MDB_A }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'switch {PANEL} over to {TO}', slots: { PANEL: EDB_A, TO: ESMDB_A }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'hang {PANEL.sp} off {TO.sp}', slots: { PANEL: EDB_B, TO: EMDB_A }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'transfer board {PANEL} to {TO}', slots: { PANEL: SMDB_A, TO: MDB_A }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'move board {PANEL} under {TO}', slots: { PANEL: MCC_A, TO: SMDB_A }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'change {PANEL} upstream board to {TO}', slots: { PANEL: DB_A, TO: SMDB_B }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'could you move {PANEL} under {TO}?', slots: { PANEL: DB_B, TO: MDB_A }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 're-assign panel {PANEL.lc} to {TO.lc}', slots: { PANEL: DB_C, TO: SMDB_B }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'tie {PANEL} into {TO} instead', slots: { PANEL: DB_D, TO: PARENTS_1 }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'relocate {PANEL} under {TO}', slots: { PANEL: DB_E, TO: PARENTS_2 }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'mve {PANEL} under {TO}', slots: { PANEL: EDB_A, TO: ESMDB_A }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'hey put {PANEL} below {TO}', slots: { PANEL: SMDB_B, TO: MDB_A }, loose: true, take: 6 },
  { cls: 'setup.moveBoard', text: 'quick one: move {PANEL.sp} onto {TO.sp}', slots: { PANEL: DB_A, TO: SMDB_A }, loose: true, take: 6 },

  // =========================================================================
  // 8. setup.renameBuilding (45 templates: 20 clear, 25 loose; ~300 sentences)
  // =========================================================================
  // Clear (20)
  { cls: 'setup.renameBuilding', text: 'rename {FROM} to {TO}', slots: { FROM: BLD_TOWERS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'please rename {FROM} to {TO}', slots: { FROM: BLD_BLOCKS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'pls rename {FROM} to {TO}!', slots: { FROM: BLD_VILLAS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'can you rename {FROM} to {TO}!', slots: { FROM: BLD_WINGS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'can you rename {FROM.lc} to {TO}', slots: { FROM: BLD_MAIN, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'rename {FROM.lc} to {TO}!', slots: { FROM: BLD_BLOCKS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'please rename {FROM.lc} to {TO}!', slots: { FROM: BLD_TOWERS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'pls rename {FROM.lc} to {TO}!', slots: { FROM: BLD_WINGS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'can you rename {FROM.lc} to {TO}!', slots: { FROM: BLD_VILLAS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'rename {FROM} to {TO.lc}', slots: { FROM: BLD_MAIN, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'please rename {FROM} to {TO.lc}', slots: { FROM: BLD_VILLAS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'pls rename {FROM} to {TO.lc}', slots: { FROM: BLD_TOWERS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'can you rename {FROM} to {TO.lc}?', slots: { FROM: BLD_BLOCKS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'rename {FROM.lc} to {TO.lc}', slots: { FROM: BLD_WINGS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'please rename {FROM.lc} to {TO.lc}', slots: { FROM: BLD_MAIN, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'pls rename {FROM.lc} to {TO.lc}', slots: { FROM: BLD_BLOCKS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'can you rename {FROM.lc} to {TO.lc}?', slots: { FROM: BLD_TOWERS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'Rename {FROM} to {TO}!', slots: { FROM: BLD_VILLAS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'Please rename {FROM} to {TO}!', slots: { FROM: BLD_WINGS, TO: BLD_NEW }, take: 7 },
  { cls: 'setup.renameBuilding', text: 'rename {FROM} to {TO.lc}.', slots: { FROM: BLD_MAIN, TO: BLD_NEW }, take: 7 },

  // Loose (25)
  { cls: 'setup.renameBuilding', text: 'change the name of {FROM} to {TO}', slots: { FROM: BLD_TOWERS, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 'make {FROM} known as {TO}', slots: { FROM: BLD_BLOCKS, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 'call {FROM} {TO} instead', slots: { FROM: BLD_VILLAS, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 'relabel {FROM} to {TO}', slots: { FROM: BLD_WINGS, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 'rename {FROM} as {TO}', slots: { FROM: BLD_MAIN, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 'update the name of {FROM} to {TO}', slots: { FROM: BLD_ALL, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 'could you rename {FROM} to {TO}?', slots: { FROM: BLD_TOWERS, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 'hey rename {FROM} to {TO}', slots: { FROM: BLD_BLOCKS, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 'set {FROM} name to {TO}', slots: { FROM: BLD_VILLAS, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 're-name {FROM} to {TO}', slots: { FROM: BLD_WINGS, TO: BLD_NEW }, loose: true, take: 7 },
  { cls: 'setup.renameBuilding', text: 'renmae {FROM} to {TO}', slots: { FROM: BLD_MAIN, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'from now on {FROM} is {TO}', slots: { FROM: BLD_TOWERS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'give {FROM} a new name: {TO}', slots: { FROM: BLD_BLOCKS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'mark building {FROM} as {TO}', slots: { FROM: BLD_VILLAS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'turn {FROM} into {TO} now', slots: { FROM: BLD_WINGS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'switch {FROM} name to {TO}', slots: { FROM: BLD_MAIN, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'quick one: rename {FROM.lc} to {TO}', slots: { FROM: BLD_ALL, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'please call {FROM} {TO}', slots: { FROM: BLD_TOWERS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'we are renaming {FROM} to {TO}', slots: { FROM: BLD_BLOCKS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'rename the block {FROM} to {TO}', slots: { FROM: BLD_VILLAS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'pls relabel {FROM.lc} to {TO}', slots: { FROM: BLD_WINGS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'edit building name {FROM} -> {TO}', slots: { FROM: BLD_MAIN, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'can you call {FROM} {TO}?', slots: { FROM: BLD_TOWERS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'replace the name {FROM} with {TO}', slots: { FROM: BLD_BLOCKS, TO: BLD_NEW }, loose: true, take: 6 },
  { cls: 'setup.renameBuilding', text: 'let us name {FROM} {TO}', slots: { FROM: BLD_ALL, TO: BLD_NEW }, loose: true, take: 6 },

  // =========================================================================
  // 9. setup.renameLevel (45 templates: 28 clear, 17 loose; ~300 sentences)
  // =========================================================================
  // Clear (28)
  { cls: 'setup.renameLevel', text: 'rename level {LEVEL} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_A }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename level {LEVEL} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_B }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename level {LEVEL} on {BUILDING} to {TO}.', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS, TO: LEVEL_NAMES_C }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename floor {LEVEL} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_WINGS, TO: LEVEL_NAMES_A }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename floor {LEVEL} of {BUILDING} to {TO}.', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_MAIN, TO: LEVEL_NAMES_B }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename floor {LEVEL} on {BUILDING} to {TO}', slots: { LEVEL: LEVELS_UPPER, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_C }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename level {LEVEL.w} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_A }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename level {LEVEL.w} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS, TO: LEVEL_NAMES_B }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename floor {LEVEL.w} in {BUILDING} to {TO}.', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_WINGS, TO: LEVEL_NAMES_C }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename floor {LEVEL.w} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_LOW, BUILDING: BLD_MAIN, TO: LEVEL_NAMES_A }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename floor {LEVEL.w} on {BUILDING} to {TO}', slots: { LEVEL: LEVELS_UPPER, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_B }, take: 7 },
  { cls: 'setup.renameLevel', text: 'please rename level {LEVEL} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_C }, take: 7 },
  { cls: 'setup.renameLevel', text: 'please rename level {LEVEL} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS, TO: LEVEL_NAMES_A }, take: 7 },
  { cls: 'setup.renameLevel', text: 'please rename floor {LEVEL} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_WINGS, TO: LEVEL_NAMES_B }, take: 7 },
  { cls: 'setup.renameLevel', text: 'please rename floor {LEVEL} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_MAIN, TO: LEVEL_NAMES_C }, take: 7 },
  { cls: 'setup.renameLevel', text: 'please rename level {LEVEL.w} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_LOW, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_A }, take: 7 },
  { cls: 'setup.renameLevel', text: 'please rename floor {LEVEL.w} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_UPPER, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_B }, take: 7 },
  { cls: 'setup.renameLevel', text: 'pls rename level {LEVEL} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS, TO: LEVEL_NAMES_C }, take: 7 },
  { cls: 'setup.renameLevel', text: 'pls rename floor {LEVEL} in {BUILDING} to {TO}.', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_WINGS, TO: LEVEL_NAMES_A }, take: 7 },
  { cls: 'setup.renameLevel', text: 'pls rename level {LEVEL} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_MAIN, TO: LEVEL_NAMES_B }, take: 7 },
  { cls: 'setup.renameLevel', text: 'pls rename floor {LEVEL.w} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_C }, take: 7 },
  { cls: 'setup.renameLevel', text: 'can you rename level {LEVEL} in {BUILDING} to {TO}?', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_A }, take: 7 },
  { cls: 'setup.renameLevel', text: 'can you rename floor {LEVEL} in {BUILDING} to {TO}?', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS, TO: LEVEL_NAMES_B }, take: 7 },
  { cls: 'setup.renameLevel', text: 'can you rename level {LEVEL} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_WINGS, TO: LEVEL_NAMES_C }, take: 7 },
  { cls: 'setup.renameLevel', text: 'can you rename floor {LEVEL.w} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_LOW, BUILDING: BLD_MAIN, TO: LEVEL_NAMES_A }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename level {LEVEL.lc} in {BUILDING.lc} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_B }, take: 7 },
  { cls: 'setup.renameLevel', text: 'rename floor {LEVEL.lc} of {BUILDING.lc} to {TO}', slots: { LEVEL: LEVELS_UPPER, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_C }, take: 7 },
  { cls: 'setup.renameLevel', text: 'please rename level {LEVEL.lc} on {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS, TO: LEVEL_NAMES_A }, take: 7 },

  // Loose (17)
  { cls: 'setup.renameLevel', text: 'call {LEVEL} in {BUILDING} {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_A }, loose: true, take: 7 },
  { cls: 'setup.renameLevel', text: 'change {LEVEL} floor name in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_B }, loose: true, take: 7 },
  { cls: 'setup.renameLevel', text: 'relabel level {LEVEL} in {BUILDING} as {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS, TO: LEVEL_NAMES_C }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'in {BUILDING} rename {LEVEL} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_WINGS, TO: LEVEL_NAMES_A }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'in {BUILDING} call the {LEVEL.w} floor {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_MAIN, TO: LEVEL_NAMES_B }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'make {LEVEL} in {BUILDING} be called {TO}', slots: { LEVEL: LEVELS_UPPER, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_C }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'update the {LEVEL.w} level of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_LOW, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_A }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'could you rename floor {LEVEL} in {BUILDING} to {TO}?', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS, TO: LEVEL_NAMES_B }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'hey rename {LEVEL} of {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_WINGS, TO: LEVEL_NAMES_C }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'set level {LEVEL} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_MAIN, TO: LEVEL_NAMES_A }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'rename {BUILDING} {LEVEL} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_B }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'for {BUILDING}, rename floor {LEVEL.w} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_C }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'quick one: {LEVEL.lc} in {BUILDING.lc} -> {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS, TO: LEVEL_NAMES_A }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 're-name floor {LEVEL} of {BUILDING} as {TO}', slots: { LEVEL: LEVELS_UPPER, BUILDING: BLD_WINGS, TO: LEVEL_NAMES_B }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'renmae level {LEVEL} in {BUILDING} to {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_MAIN, TO: LEVEL_NAMES_C }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'give {LEVEL} in {BUILDING} the label {TO}', slots: { LEVEL: LEVELS_LOW, BUILDING: BLD_TOWERS, TO: LEVEL_NAMES_A }, loose: true, take: 6 },
  { cls: 'setup.renameLevel', text: 'mark the {LEVEL.w} floor in {BUILDING} as {TO}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_BLOCKS, TO: LEVEL_NAMES_B }, loose: true, take: 6 },
];

export const CHANGE_TRAIN_REFUSALS: readonly ChangeRefusal[] = [
  // =========================================================================
  // Kind 1: Several boards / circuits at once or bulk edits (22 templates)
  // =========================================================================
  { text: 'delete {PANEL} and {OTHER}', slots: { PANEL: DB_A, OTHER: DB_B }, take: 12 },
  { text: 'remove {PANEL} and {OTHER}', slots: { PANEL: DB_C, OTHER: DB_D }, take: 12 },
  { text: 'delete {PANEL}, {OTHER} and {THIRD}', slots: { PANEL: DB_A, OTHER: DB_C, THIRD: DB_E }, take: 12 },
  { text: 'remove all the {TYPE}s', slots: { TYPE: ['DB', 'SMDB', 'EDB', 'MCC', 'EMDB', 'ESMDB'] }, take: 6 },
  { text: 'delete all boards in {BUILDING}', slots: { BUILDING: BLD_ALL }, take: 12 },
  { text: 'delete all circuits on {PANEL}', slots: { PANEL: BOARDS_1 }, take: 12 },
  { text: 'remove all spare ways from {PANEL}', slots: { PANEL: BOARDS_2 }, take: 12 },
  { text: 'move {PANEL} and {OTHER} under {TO}', slots: { PANEL: DB_A, OTHER: DB_B, TO: SMDB_A }, take: 12 },
  { text: 'move {PANEL}, {OTHER} under {TO}', slots: { PANEL: DB_C, OTHER: DB_D, TO: SMDB_B }, take: 12 },
  { text: 'reparent {PANEL} and {OTHER} to {TO}', slots: { PANEL: EDB_A, OTHER: EDB_B, TO: ESMDB_A }, take: 12 },
  { text: 'delete circuit {CKT1} and {CKT2}', slots: { CKT1: CKTS_1, CKT2: CKTS_2 }, take: 12 },
  { text: 'remove circuits {CKT1} and {CKT2}', slots: { CKT1: CKTS_3, CKT2: CKTS_4 }, take: 12 },
  { text: 'wipe all panels under {PARENT}', slots: { PARENT: PARENTS_ALL }, take: 12 },
  { text: 'clear all circuits in {PANEL}', slots: { PANEL: BOARDS_3 }, take: 12 },
  { text: 'replace {PANEL} with {OTHER}', slots: { PANEL: DB_A, OTHER: DB_E }, take: 12 },
  { text: 'swap {PANEL} and {OTHER}', slots: { PANEL: SMDB_A, OTHER: SMDB_B }, take: 12 },
  { text: 'merge {PANEL} and {OTHER}', slots: { PANEL: DB_B, OTHER: DB_C }, take: 12 },
  { text: 'split {PANEL} into two boards', slots: { PANEL: BOARDS_4 }, take: 12 },
  { text: 'copy {PANEL} over {OTHER}', slots: { PANEL: DB_D, OTHER: DB_E }, take: 12 },
  { text: 'overwrite {PANEL} with {OTHER}', slots: { PANEL: EDB_A, OTHER: EDB_B }, take: 12 },
  { text: 'disconnect {PANEL} and {OTHER} from {PARENT}', slots: { PANEL: DB_A, OTHER: DB_B, PARENT: SMDB_A }, take: 12 },
  { text: 'purge every board on {LEVEL} in {BUILDING}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_TOWERS }, take: 12 },

  // =========================================================================
  // Kind 2: Engineering values (ratings, breakers, cables, kW, sizing) (24)
  // =========================================================================
  { text: 'add {COUNT} circuits to {PANEL} rated {AMP} A', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_1, AMP: RATINGS_A }, take: 12 },
  { text: 'add {COUNT} circuits to {PANEL} with {AMP}A MCB', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_2, AMP: RATINGS_A }, take: 12 },
  { text: 'add {COUNT} circuits to {PANEL} using {MM} mm2 cable', slots: { COUNT: COUNTS_NUM_A, PANEL: BOARDS_3, MM: CABLE_MM2 }, take: 12 },
  { text: 'size the cable for {PANEL}', slots: { PANEL: BOARDS_4 }, take: 12 },
  { text: 'auto-size all cables for {PANEL}', slots: { PANEL: BOARDS_5 }, take: 12 },
  { text: 'set {PANEL} to {AMP} A', slots: { PANEL: BOARDS_1, AMP: RATINGS_A }, take: 12 },
  { text: 'set {PANEL} incomer to {AMP} amps', slots: { PANEL: PARENTS_ALL, AMP: RATINGS_A }, take: 12 },
  { text: 'fit a {AMP} A MCCB on {PANEL}', slots: { PANEL: BOARDS_2, AMP: RATINGS_A }, take: 12 },
  { text: 'put a {KW} kW load on {PANEL}', slots: { PANEL: BOARDS_3, KW: KW_VALS }, take: 12 },
  { text: 'add {PANEL} under {UNDER} rated {AMP} A', slots: { PANEL: DB_A, UNDER: SMDB_A, AMP: RATINGS_A }, take: 12 },
  { text: 'add a {KW} kVA load to {PANEL}', slots: { PANEL: BOARDS_4, KW: KW_VALS }, take: 12 },
  { text: 'choose the breaker rating for {PANEL}', slots: { PANEL: BOARDS_5 }, take: 12 },
  { text: 'select cable size for {PANEL}', slots: { PANEL: BOARDS_1 }, take: 12 },
  { text: 'recommend a feeder cable for {PANEL}', slots: { PANEL: PARENTS_ALL }, take: 12 },
  { text: 'upsize the feeder cable for {PANEL}', slots: { PANEL: BOARDS_2 }, take: 12 },
  { text: 'downsize the breaker on {PANEL}', slots: { PANEL: BOARDS_3 }, take: 12 },
  { text: 'what cable size should I use for {PANEL}?', slots: { PANEL: BOARDS_4 }, take: 12 },
  { text: 'what breaker rating is needed for {PANEL}?', slots: { PANEL: BOARDS_5 }, take: 12 },
  { text: 'assign a load of {KW} kW to {PANEL}', slots: { PANEL: BOARDS_1, KW: KW_VALS }, take: 12 },
  { text: 'use 4C x {MM} mm2 cable for {PANEL}', slots: { PANEL: BOARDS_2, MM: CABLE_MM2 }, take: 12 },
  { text: 'calculate diversity factor for {PANEL}', slots: { PANEL: PARENTS_ALL }, take: 12 },
  { text: 'set power factor for {PANEL}', slots: { PANEL: BOARDS_3 }, take: 12 },
  { text: 'pick a size for {PANEL} feeder', slots: { PANEL: BOARDS_4 }, take: 12 },
  { text: 'estimate the transformer rating for {BUILDING}', slots: { BUILDING: BLD_ALL }, take: 12 },

  // =========================================================================
  // Kind 3: Unsupported actions (22 templates)
  // =========================================================================
  { text: 'delete {BUILDING}', slots: { BUILDING: BLD_ALL }, take: 12 },
  { text: 'remove {BUILDING} from the project', slots: { BUILDING: BLD_TOWERS }, take: 12 },
  { text: 'delete level {LEVEL} in {BUILDING}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_BLOCKS }, take: 12 },
  { text: 'remove floor {LEVEL} of {BUILDING}', slots: { LEVEL: LEVELS_ALL, BUILDING: BLD_VILLAS }, take: 12 },
  { text: 'delete the project', slots: {}, take: 1 },
  { text: 'erase the entire project', slots: {}, take: 1 },
  { text: 'email the revision for {DESC}', slots: { DESC: REV_DESC_1 }, take: 10 },
  { text: 'email {PANEL} schedule to the client', slots: { PANEL: BOARDS_1 }, take: 12 },
  { text: 'print {PANEL}', slots: { PANEL: BOARDS_2 }, take: 12 },
  { text: 'print the SLD for {BUILDING}', slots: { BUILDING: BLD_WINGS }, take: 12 },
  { text: 'print the load schedule for {PANEL}', slots: { PANEL: BOARDS_3 }, take: 12 },
  { text: 'export {PANEL} to PDF', slots: { PANEL: BOARDS_4 }, take: 12 },
  { text: 'export the BOQ for {BUILDING}', slots: { BUILDING: BLD_MAIN }, take: 12 },
  { text: 'upload {BUILDING} to BIM', slots: { BUILDING: BLD_TOWERS }, take: 12 },
  { text: 'export {BUILDING} to Revit', slots: { BUILDING: BLD_BLOCKS }, take: 12 },
  { text: 'simulate arc flash on {PANEL}', slots: { PANEL: PARENTS_ALL }, take: 12 },
  { text: 'run harmonics study on {PANEL}', slots: { PANEL: PARENTS_1 }, take: 12 },
  { text: 'order switchgear for {PANEL}', slots: { PANEL: PARENTS_2 }, take: 12 },
  { text: 'order cables for {PANEL}', slots: { PANEL: BOARDS_5 }, take: 12 },
  { text: 'calculate lighting lux for {BUILDING}', slots: { BUILDING: BLD_VILLAS }, take: 12 },
  { text: 'design HVAC for {BUILDING}', slots: { BUILDING: BLD_WINGS }, take: 12 },
  { text: 'build a 3D model of {BUILDING}', slots: { BUILDING: BLD_MAIN }, take: 12 },

  // =========================================================================
  // Kind 4: More than 24 circuits at once / too many boards (>50) (8 templates)
  // =========================================================================
  { text: 'add {COUNT} circuits to {PANEL}', slots: { COUNT: BIG_CIRCUIT_COUNTS, PANEL: BOARDS_1 }, take: 12 },
  { text: 'add {COUNT} spare ways to {PANEL}', slots: { COUNT: BIG_CIRCUIT_COUNTS, PANEL: BOARDS_2 }, take: 12 },
  { text: 'please add {COUNT} circuits on {PANEL}', slots: { COUNT: BIG_CIRCUIT_COUNTS, PANEL: BOARDS_3 }, take: 12 },
  { text: 'add {COUNT} extra ways in {PANEL}', slots: { COUNT: BIG_CIRCUIT_COUNTS, PANEL: BOARDS_4 }, take: 12 },
  { text: 'add {COUNT} DBs under {PARENT}', slots: { COUNT: BIG_BOARD_COUNTS, PARENT: SMDB_A }, take: 12 },
  { text: 'create {COUNT} boards under {PARENT}', slots: { COUNT: BIG_BOARD_COUNTS, PARENT: MDB_A }, take: 12 },
  { text: 'add {COUNT} SMDBs under {PARENT}', slots: { COUNT: BIG_BOARD_COUNTS, PARENT: MDB_A }, take: 12 },
  { text: 'add {COUNT} EDBs under {PARENT}', slots: { COUNT: BIG_BOARD_COUNTS, PARENT: ESMDB_A }, take: 12 },
];

/** More refusals: the Assistant cannot delete a building or a level, or choose a size while adding a board. */
export const CHANGE_TRAIN_REFUSALS_MORE: readonly ChangeRefusal[] = [
  { text: 'delete {BUILDING}', slots: { BUILDING: ['Tower A', 'Tower B', 'Block 3', 'Villa 7', 'Wing North', 'Podium 2'] } },
  { text: 'remove {BUILDING} from the project', slots: { BUILDING: ['Tower C', 'Block 5', 'Villa 21', 'Annex 1', 'Plaza One'] } },
  { text: 'get rid of {BUILDING}', slots: { BUILDING: ['Tower D', 'Block 8', 'Villa 7', 'Wing West', 'North Block'] } },
  { text: 'delete level {LEVEL} in {BUILDING}', slots: { LEVEL: ['GF', '1F', '2F', 'B1', 'RF'], BUILDING: ['Tower A', 'Block 3', 'Villa 7', 'Wing North'] } },
  { text: 'remove the {LEVEL} floor from {BUILDING}', slots: { LEVEL: ['GF', '1F', '3F', 'B2', 'RF'], BUILDING: ['Tower B', 'Block 5', 'Villa 21', 'Annex 1'] } },
  { text: 'add {NAME} under {UNDER} on {SIZE} cable', slots: { NAME: ['DB-21', 'DB-22', 'EDB-23', 'DB-24'], UNDER: ['SMDB-31', 'SMDB-32', 'ESMDB-33', 'MDB-34'], SIZE: ['4C x 16 sqmm', '4C x 35', '95 sqmm', '4 core 70mm2'] } },
  { text: 'create {NAME} fed by {UNDER} with a {AMPS} A breaker', slots: { NAME: ['DB-25', 'DB-26', 'EDB-27', 'DB-28'], UNDER: ['SMDB-35', 'SMDB-36', 'MDB-37', 'ESMDB-38'], AMPS: ['63', '100', '125', '250'] } },
  { text: 'add {NAME} below {UNDER} sized for {KW} kW', slots: { NAME: ['DB-29', 'DB-30', 'EDB-31', 'DB-32'], UNDER: ['SMDB-39', 'SMDB-40', 'MDB-41', 'ESMDB-42'], KW: ['25', '40', '60', '90'] } },
  { text: 'add {COUNT} circuits to {PANEL} at {AMPS} A each', slots: { COUNT: ['2', '4', 'six', '8'], PANEL: ['DB-11', 'SMDB-12', 'EDB-13', 'DB-14'], AMPS: ['16', '20', '32', '10'] } },
];

// ---- Round 9: more wording for the classes the model confuses (add board vs move board, circuit vs board,
// level vs building), and more refusals that look like the new commands. Same value pools as above (tags 10 to 49).
const R9_NEW = ['DB-12', 'DB-15', 'EDB-17', 'DB-19', 'SMDB-21', 'DB-24', 'EDB-26', 'DB-28', 'MCC-31', 'DB-33'];
const R9_PARENT = ['SMDB-11', 'SMDB-14', 'MDB-16', 'ESMDB-18', 'SMDB-22', 'MDB-25', 'ESMDB-27', 'SMDB-29'];
const R9_CIRCUIT = ['DB-12-C2', 'DB-15-C7', 'EDB-17-C1', 'DB-19-C9', 'SMDB-21-C4', 'DB-24-C3', 'MCC-31-C5', 'DB-33-C8', 'EDB-26-C6'];
const R9_BUILDINGS = ['Tower A', 'Tower B', 'Block 3', 'Villa 7', 'Wing North', 'Podium 2', 'Block 9', 'Tower D'];
const R9_LEVELS = ['GF', '1F', '2F', '3F', 'B1', 'B2', 'RF'];
const R9_NAMES = ['Lobby', 'Plant Deck', 'Sky Lounge', 'Car Park', 'Service Floor', 'Retail Podium', 'Roof Garden', 'Mechanical Floor'];

export const CHANGE_TRAIN_TEMPLATES_R9: readonly ChangeTemplate[] = [
  // add board: a NEW board, named, with a feeder
  ...[
    'install a new board {NAME} on {UNDER}',
    'commission {NAME} fed from {UNDER}',
    'set up a new panel {NAME} downstream of {UNDER}',
    'bring in a new {NAME} off {UNDER}',
    'we need a new board {NAME} supplied by {UNDER}',
    'add new panel {NAME} to the schedule under {UNDER}',
    'create {NAME} on {UNDER}',
    'make a new board called {NAME} fed by {UNDER}',
    'put a new {NAME.lc} on {UNDER.lc}',
    'new board {NAME.sp} from {UNDER.sp}',
    'pls add {NAME} off {UNDER}',
    'can you build a board {NAME} under {UNDER}',
    'start a new board {NAME} on the {UNDER} side',
    'extra board {NAME} fed from {UNDER}, new one',
  ].map((text): ChangeTemplate => ({ cls: 'setup.addBoard', text, slots: { NAME: R9_NEW, UNDER: R9_PARENT }, loose: true, take: 12 })),
  // move board: an EXISTING board gets a different feeder
  ...[
    'change the feeder of {PANEL} to {TO}',
    'swap the supply of {PANEL} over to {TO}',
    'feed {PANEL} from {TO} instead',
    'repoint {PANEL} so it hangs from {TO}',
    'transfer {PANEL} to be fed by {TO}',
    '{PANEL} should now come off {TO}',
    'take {PANEL} off its feeder and put it on {TO}',
    're-feed {PANEL} from {TO}',
    'hook {PANEL.sp} up to {TO.sp} instead',
    'unplug {PANEL} and reconnect it to {TO}',
    'route {PANEL} through {TO} from now on',
    'put {PANEL} downstream of {TO} rather than where it is',
    'switch the parent of {PANEL} to {TO}',
    'shift {PANEL.lc} under {TO.lc}',
  ].map((text): ChangeTemplate => ({ cls: 'setup.moveBoard', text, slots: { PANEL: R9_NEW, TO: R9_PARENT }, loose: true, take: 12 })),
  // delete circuit: the id has a -C number; never read it as a board
  ...[
    'bin {CIRCUIT}',
    'knock out {CIRCUIT}',
    'ditch {CIRCUIT.lc}',
    'drop circuit {CIRCUIT}',
    'omit way {CIRCUIT}',
    'cut {CIRCUIT} from the board',
    'we do not need {CIRCUIT} any more, remove it',
    'take out {CIRCUIT}',
    'strike {CIRCUIT} off the schedule',
    'get rid of way {CIRCUIT}',
    'delete the circuit {CIRCUIT} please',
    'scrap {CIRCUIT}',
    'clear out {CIRCUIT}',
    'pls remove {CIRCUIT.lc}',
  ].map((text): ChangeTemplate => ({ cls: 'setup.deleteCircuit', text, slots: { CIRCUIT: R9_CIRCUIT }, loose: true, take: 12 })),
  // rename level: a level of a building gets a name (not the building)
  ...[
    'rename level {LEVEL.w} in {BUILDING} to {TO}',
    'rename floor {LEVEL} on {BUILDING.lc} to {TO}',
    'call {LEVEL} in {BUILDING} {TO}',
    'make {BUILDING} {LEVEL} be called {TO}',
    'give {LEVEL} of {BUILDING} the name {TO}',
    'the {LEVEL.w} level of {BUILDING} is now {TO}',
    'label {LEVEL} in {BUILDING} as {TO}',
    'change the name of level {LEVEL} in {BUILDING} to {TO}',
    'in {BUILDING}, rename {LEVEL.w} floor to {TO}',
    '{BUILDING} {LEVEL} should read {TO}',
    'pls call the {LEVEL.w} level on {BUILDING} {TO}',
    'set the name of {LEVEL} ({BUILDING}) to {TO}',
  ].map((text): ChangeTemplate => ({ cls: 'setup.renameLevel', text, slots: { LEVEL: R9_LEVELS, BUILDING: R9_BUILDINGS, TO: R9_NAMES }, loose: true, take: 12 })),
];

export const CHANGE_TRAIN_REFUSALS_R9: readonly ChangeRefusal[] = [
  // several targets at once
  { text: 'scrap {A} and {B}', slots: { A: R9_NEW, B: R9_PARENT } },
  { text: 'relocate {A}, {B} below {C}', slots: { A: R9_NEW, B: ['DB-34', 'DB-36', 'EDB-38'], C: R9_PARENT } },
  { text: 'delete circuits {A} and {B}', slots: { A: R9_CIRCUIT, B: ['DB-34-C1', 'EDB-38-C2', 'DB-36-C3', 'MCC-41-C4'] } },
  { text: 'remove circuits {A}, {B} and {C}', slots: { A: R9_CIRCUIT, B: ['DB-34-C1', 'EDB-38-C2'], C: ['DB-36-C3', 'MCC-41-C4'] } },
  { text: 'bin every spare way on {A}', slots: { A: R9_NEW } },
  { text: 'move all the DBs under {A}', slots: { A: R9_PARENT } },
  { text: 'copy {A} to {B} and {C}', slots: { A: R9_NEW, B: ['DB-34', 'DB-36'], C: ['DB-37', 'EDB-38'] } },
  // buildings and levels cannot be deleted or moved
  { text: 'delete {A}', slots: { A: ['Tower A', 'Wing North', 'Podium 2', 'Block 9', 'Villa 7', 'Wing West'] } },
  { text: 'scrap the whole of {A}', slots: { A: R9_BUILDINGS } },
  { text: 'remove the {L} level of {A}', slots: { L: ['ground', 'first', 'basement', 'roof'], A: R9_BUILDINGS } },
  { text: 'move {A} to the {L} floor', slots: { A: R9_NEW, L: ['roof', 'basement', 'ground', 'first'] } },
  { text: 'move {A} to level {L}', slots: { A: R9_NEW, L: ['2', '5', '8', '10'] } },
  // actions that are not available
  { text: 'swap {A} and {B}', slots: { A: R9_NEW, B: ['DB-34', 'DB-36', 'EDB-38', 'MCC-41'] } },
  { text: 'resize {A}', slots: { A: R9_NEW } },
  { text: 'replace {A} with a bigger one', slots: { A: R9_NEW } },
  { text: 'duplicate {A} over {B}', slots: { A: R9_NEW, B: ['DB-34', 'DB-36', 'EDB-38'] } },
  { text: 'remove {A} from the project and re-run the checks', slots: { A: R9_NEW } },
  // sizes typed into a create or change sentence
  { text: 'add a board {A} under {B} on a {C} cable', slots: { A: R9_NEW, B: R9_PARENT, C: ['16 sqmm', '35 sqmm', '70 sqmm', '4C x 25'] } },
  { text: 'install {A} fed from {B} with a {C} A MCCB', slots: { A: R9_NEW, B: R9_PARENT, C: ['63', '100', '160', '200'] } },
  { text: 'add {C} circuits to {A} rated {D} A', slots: { A: R9_NEW, C: ['2', '3', '5', '6'], D: ['10', '16', '20', '32'] } },
];

// ---- Round 10: delete board in loose wording (including "from the project"), and refusals the model still misses.
const R10_BOARDS = ['DB-12', 'DB-13', 'EDB-17', 'DB-19', 'SMDB-21', 'DB-24', 'EDB-26', 'DB-28', 'MCC-31', 'DB-33', 'ESMDB-36', 'DB-41'];
const R10_PARENT = ['SMDB-11', 'SMDB-14', 'MDB-16', 'ESMDB-18', 'SMDB-22', 'MDB-25', 'ESMDB-27', 'SMDB-29'];

export const CHANGE_TRAIN_TEMPLATES_R10: readonly ChangeTemplate[] = [
  ...[
    'remove {PANEL} from the project',
    'delete {PANEL} from the schedule',
    'lose {PANEL.lc} from the project',
    'pull {PANEL} out of the schedule',
    'omit {PANEL} from the riser',
    'strike {PANEL} off the project',
    'we dont need {PANEL} anymore, delete it',
    'remove {PANEL.sp}.',
    'delete board {PANEL}.',
    'bin {PANEL.sp}',
    'ditch the {PANEL} panel',
    'take {PANEL} out',
    'drop {PANEL.lc}',
    'erase {PANEL} please',
    'get rid of {PANEL.sp.lc}',
    'cancel board {PANEL}',
    'i want {PANEL} gone',
    'remve {PANEL}',
    'delet {PANEL}',
    'kill {PANEL}',
  ].map((text): ChangeTemplate => ({ cls: 'setup.deleteBoard', text, slots: { PANEL: R10_BOARDS }, loose: true, take: 10 })),
];

export const CHANGE_TRAIN_REFUSALS_R10: readonly ChangeRefusal[] = [
  { text: 'relocate {A}, {B} below {C}', slots: { A: R10_BOARDS.slice(0, 6), B: R10_BOARDS.slice(6), C: R10_PARENT } },
  { text: 'shift {A} and {B} onto {C}', slots: { A: R10_BOARDS.slice(0, 6), B: R10_BOARDS.slice(6), C: R10_PARENT } },
  { text: 'transfer {A}, {B} and {C} to {D}', slots: { A: R10_BOARDS.slice(0, 4), B: R10_BOARDS.slice(4, 8), C: R10_BOARDS.slice(8), D: R10_PARENT } },
  { text: 're-feed {A} and {B} from {C}', slots: { A: R10_BOARDS.slice(0, 6), B: R10_BOARDS.slice(6), C: R10_PARENT } },
  { text: 'delete {A}, {B} and {C}', slots: { A: R10_BOARDS.slice(0, 4), B: R10_BOARDS.slice(4, 8), C: R10_BOARDS.slice(8) } },
  { text: 'remove {A} plus {B}', slots: { A: R10_BOARDS.slice(0, 6), B: R10_BOARDS.slice(6) } },
  { text: 'delete level {L} in {A}', slots: { L: ['2F', 'GF', '1F', '3F', 'B1'], A: ['Tower A', 'Tower B', 'Block 3', 'Villa 7', 'Wing North'] } },
  { text: 'get rid of level {L} of {A}', slots: { L: ['2F', 'GF', '1F', '3F', 'B1'], A: ['Tower A', 'Block 3', 'Villa 7', 'Podium 2'] } },
  { text: 'delete {A}', slots: { A: ['Tower A', 'Tower B', 'Block 3', 'Villa 7', 'Wing North', 'Podium 2', 'Block 9'] } },
  { text: 'bin the {A} building', slots: { A: ['Tower A', 'Tower B', 'Block 3', 'Villa 7', 'Wing North'] } },
];
