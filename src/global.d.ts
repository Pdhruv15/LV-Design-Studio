/// <reference types="vite/client" />
export {};

declare global {
  /** App version, e.g. "1.2" (from package.json; raised with each release). */
  const __APP_VERSION__: string;
  interface Window {
    lvds: {
      settings: {
        get: () => Promise<{ projectsFolder: string; databaseFolder?: string; pythonPath?: string }>;
        chooseProjectsFolder: () => Promise<{ projectsFolder: string; databaseFolder?: string; pythonPath?: string }>;
        chooseDatabaseFolder: (reset?: boolean) => Promise<{ projectsFolder: string; databaseFolder?: string; pythonPath?: string }>;
        choosePython: () => Promise<{ projectsFolder: string; databaseFolder?: string; pythonPath?: string }>;
        /** Options → Folders: shows a folder in the file manager; '' when done, else why not (missing in older desktop builds). */
        showFolder?: (kind: 'projects' | 'recovery' | 'blocks', folder?: string) => Promise<string>;
      };
      projects: {
        list: () => Promise<import('./model/projectStore').ProjectMeta[]>;
        load: (file: string) => Promise<import('./types').Project>;
        /** The project and the stamp of the file it was read from (missing in older desktop builds). */
        read?: (file: string) => Promise<{ project: import('./types').Project; stamp: import('./model/saveSafety').FileStamp | null; plan?: Uint8Array }>;
        stat?: (file: string) => Promise<import('./model/saveSafety').FileStamp | null>;
        /** With `expected` (what the file was when opened or last saved) a changed file is a conflict, not overwritten, unless `force`.
         * `plan`: the drawn work as name.lvplan bytes, written beside it (model/planPackage). */
        save: (file: string | undefined, data: import('./types').Project, expected?: import('./model/saveSafety').FileStamp, force?: boolean, plan?: Uint8Array) => Promise<{ file: string; stamp?: import('./model/saveSafety').FileStamp | null; conflict?: boolean; disk?: import('./model/saveSafety').FileStamp | null }>;
        /** Moves the project to the trash (kept 30 days). */
        delete: (file: string) => Promise<boolean>;
        trashList?: () => Promise<import('./model/projectStore').TrashedProject[]>;
        restore?: (trashFile: string) => Promise<string>;
        emptyTrash?: () => Promise<number>;
        pick: () => Promise<{ file?: string; data?: unknown; from?: string; plan?: Uint8Array } | null>;
        /** The next project opened from Finder / Explorer (a .lvds double-clicked), as pick answers; null when there is none. */
        takePending?: () => Promise<{ file?: string; data?: unknown; from?: string; plan?: Uint8Array } | null>;
        /** A file dropped on the start screen: queued like one opened from Finder / Explorer; false when it is neither a project nor a drawing. */
        openDropped?: (file: File) => Promise<boolean>;
        /** Called when a project is opened from Finder / Explorer while the app runs; returns the unsubscribe. */
        onPending?: (cb: () => void) => () => void;
      };
      /** The error log file (src/util/errorLog.ts; missing in older desktop builds). */
      log?: { error: (text: string) => Promise<boolean> };
      /** Live link (MCP plan step 5, electron/liveLink.cjs): `lvds mcp` reads the open project while it is on.
       * Missing in older desktop builds. */
      liveLink?: {
        set: (on: boolean) => Promise<import('./model/liveLink').LiveStatus>;
        status: () => Promise<import('./model/liveLink').LiveStatus>;
        /** Copies the settings an AI program needs to start `lvds mcp` (missing in older desktop builds). */
        copyConfig?: (write: boolean) => Promise<void>;
        answer: (a: import('./model/liveLink').LiveAnswer) => Promise<void>;
        onRequest: (cb: (req: import('./model/liveLink').LiveRequest) => void) => () => void;
        /** A request the AI program stopped waiting for (a change card to take down); missing in older desktop builds. */
        onCancel?: (cb: (c: { id: number }) => void) => () => void;
        onStatus: (cb: (s: import('./model/liveLink').LiveStatus) => void) => () => void;
      };
      /** Recovery copy of unsaved work (missing in older desktop builds). */
      recovery?: {
        write: (r: import('./model/projectStore').Recovery) => Promise<boolean>;
        read: () => Promise<import('./model/projectStore').Recovery | null>;
        /** One recovery copy per project, newest first (missing in older desktop builds). */
        readAll?: () => Promise<import('./model/projectStore').Recovery[]>;
        clear: (projectId?: string) => Promise<boolean>;
      };
      database: {
        init: (seeds: Record<string, unknown[][]>) => Promise<import('./database/database').RawDatabase & { created: string[] }>;
        read: () => Promise<import('./database/database').RawDatabase>;
        /** Opens a workbook in Excel (or the folder when file is omitted). */
        open: (file?: string) => Promise<string>;
        onChange: (cb: (data: import('./database/database').RawDatabase) => void) => () => void;
        write: (bookId: string, rows: Record<string, string | number>[]) => Promise<{ file: string }>;
        readLibrary: () => Promise<Record<string, unknown>>;
        writeLibrary: (data: Record<string, unknown>) => Promise<boolean>;
      };
      /** The user's folder templates (electron/folderTemplates.cjs); built-in ones are in src/model/folderTemplateBuiltins.ts.
       * Missing in older desktop builds. */
      folderTemplates?: {
        list: () => Promise<FolderTemplatesState>;
        /** Saves a user template (id "user-…"); its version goes up by one. */
        save: (template: import('./model/folderTemplates').FolderTemplate) => Promise<FolderTemplatesState>;
        delete: (id: string) => Promise<FolderTemplatesState>;
        /** null: the app's default template. */
        setDefault: (id: string | null) => Promise<FolderTemplatesState>;
        /** Shows an open dialog; null when cancelled. Imported templates get new ids. */
        import: () => Promise<(FolderTemplatesState & { added: number }) | null>;
        /** Shows a save dialog; the saved path, or null when cancelled. */
        export: (templates: import('./model/folderTemplates').FolderTemplate[], defaultName?: string) => Promise<string | null>;
        /** Learn from folder: a folder dialog, then that folder's folder names (no file names); null when cancelled.
         * Missing in older desktop builds. */
        scanNames?: () => Promise<import('./model/folderLearn').FolderScan | null>;
      };
      /** A project's folders on disk (electron/projectFolders.cjs): only new, empty folders are made.
       * Missing in older desktop builds. */
      projectFolders?: {
        /** A folder dialog; null when cancelled. */
        chooseParent: (start?: string) => Promise<string | null>;
        create: (root: string, paths: string[]) => Promise<{ root: string; rootMade: boolean; created: number; existed: number; failed: { path: string; reason: string }[] }>;
        status: (root: string, paths: string[]) => Promise<{ root: string; exists: boolean; present: string[]; missing: string[]; looseFiles: string[]; looseCount: number }>;
        /** Files in each folder, subfolders included (counted only, never opened); -1 when the folder is not
         * there. Missing in older desktop builds. */
        fileCounts?: (root: string, paths: string[]) => Promise<number[]>;
        /** Shows the folder in the file manager; an error text, or null when it opened. */
        open: (root: string) => Promise<string | null>;
        /** Writes a copy of a saved project file (from the Projects folder) into a folder inside the project
         * folder, over an older copy of the same name only. Missing in older desktop builds. */
        saveCopy?: (args: { root: string; relDir: string; fileName: string; sourceFile: string }) => Promise<{ file: string }>;
      };
      engines: {
        probe: () => Promise<import('./engines/types').EngineProbe | { error: string }>;
        run: (request: import('./engines/external').EngineRequest) => Promise<import('./engines/types').StudyResults | { error: string }>;
      };
      /** Drawings (DWG / DXF) for Design CAD (electron/cadFile.cjs): the engine and drawing bytes. */
      cadFile?: {
        /** The CAD view's engine (WebAssembly) and drawing bytes, read in the window. */
        engine?: () => Promise<Uint8Array>;
        openBytes?: (opts?: { templates?: boolean }) => Promise<{ file: string; path: string; bytes: Uint8Array } | null>;
        readBytes?: (path: string) => Promise<{ file: string; path: string; bytes: Uint8Array } | null>;
        sampleBytes?: (name: string) => Promise<{ file: string; bytes: Uint8Array } | null>;
        /** The Blocks palette's library: a folder of DWG / DXF files chosen in a dialog (null when cancelled), or one listed again by its path (null when gone). */
        chooseBlockFolder?: () => Promise<{ folder: string; files: { file: string; path: string }[] } | null>;
        /** Plans from a folder: a folder chosen in a dialog and its drawings (null when cancelled). */
        choosePlanFolder?: () => Promise<{ folder: string; files: { file: string; path: string }[] } | null>;
        listFolder?: (folder: string) => Promise<{ folder: string; files: { file: string; path: string }[] } | null>;
        /** When a drawing file was last changed and its size; null when it is not there (references: Changed / Not found). */
        /** Shows a drawing in Finder / Explorer; false when it is not there. */
        showInFolder?: (path: string) => Promise<boolean>;
        stat?: (path: string) => Promise<{ mtimeMs: number; size: number } | null>;
        /** The next drawing opened from Finder / Explorer, read; null when there is none. */
        takePending?: () => Promise<{ file: string; path: string; bytes: Uint8Array } | null>;
        /** Called when a drawing is opened from Finder / Explorer while the app runs; returns the unsubscribe. */
        onPending?: (cb: () => void) => () => void;
      };
      files: {
        /** Shows a save dialog and writes the text; resolves to the saved path, or null if cancelled. */
        saveText: (opts: { defaultName: string; /** The dialog's starting folder (spec F2); the Projects folder when it is not a real folder. */ defaultDir?: string; content: string; filterName: string; extensions: string[] }) => Promise<string | null>;
        /** Shows a save dialog and writes the bytes; resolves to the saved path, or null if cancelled. Missing in older desktop builds. */
        saveBinary?: (opts: { defaultName: string; /** The dialog's starting folder (spec F2); the Projects folder when it is not a real folder. */ defaultDir?: string; bytes: Uint8Array; filterName: string; extensions: string[] }) => Promise<string | null>;
        /** Writes over a DWG / DXF chosen in a save dialog this session (Design CAD Save); `bak` keeps the previous copy. */
        overwriteBinary?: (opts: { file: string; bytes: Uint8Array; bak: boolean }) => Promise<string>;
        /** Shows a save dialog and renders the HTML to an A4 landscape PDF; resolves to the saved path, or null if cancelled. */
        /** Renders HTML to PDF bytes without a dialog (to merge parts). Missing in older desktop builds. */
        pdfBytes?: (opts: { html: string; pageSize?: 'A4' | 'A3' | 'A3 portrait' | 'A2' | 'A1'; landscape?: boolean; cssPages?: boolean }) => Promise<Uint8Array>;
        /** The printers this computer has (Design CAD → Output → Printers). Missing in older desktop builds. */
        printers?: () => Promise<{ name: string; displayName: string; isDefault: boolean }[]>;
        /** Prints HTML on a listed printer with no dialog (Output → Plot); rejects with the printer's reason. */
        printHtml?: (opts: { html: string; deviceName: string; copies: number; pageSize?: 'A4' | 'A3' | 'A3 portrait' | 'A2' | 'A1'; landscape?: boolean }) => Promise<boolean>;
        savePdf: (opts: { defaultName: string; /** The dialog's starting folder (spec F2); the Projects folder when it is not a real folder. */ defaultDir?: string; html: string; pageSize?: 'A4' | 'A3' | 'A3 portrait' | 'A2' | 'A1'; landscape?: boolean; cssPages?: boolean }) => Promise<string | null>;
      };
    };
  }
  /** What folder-templates.json holds; `skipped` counts templates that failed the checks, `error` a damaged file. */
  interface FolderTemplatesState {
    templates: import('./model/folderTemplates').FolderTemplate[];
    defaultId: string | null;
    skipped: number;
    error?: string;
  }
}
