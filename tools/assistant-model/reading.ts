import { readCommand as readWithOptions, type ReaderOptions, type Reading } from '../../src/assistant/reader';

/** The reader as the 15-class model sees it: the fixed delete / move / rename-building sentences stay refused until the
 * model is trained on them (plan step 4), so datasets, labels and scores keep their meaning. */
export function readCommand(text: string, opts?: ReaderOptions): Reading {
  return readWithOptions(text, { ...opts, changeCommands: false });
}

/** The reader as the app runs it, with the create and change commands on. The new-class datasets
 * (`generate-change.ts`, `fresh5`) are labelled with this one. */
export function readCommandAll(text: string, opts?: ReaderOptions): Reading {
  return readWithOptions(text, opts);
}
