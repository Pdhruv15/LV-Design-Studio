import { z } from 'zod';
import type { Tool } from './tools';
import { askApp } from './live';

/** Live link tools (MCP plan step 5, read side): the project open in the desktop app, while Preferences → Appearance &
 * saving → "Let an AI program read the project open in this window" is on. None of them changes the project: the read
 * tools take "@open" as the project for its figures, and changes still go to saved files. */

export const LIVE_TOOLS: Tool[] = [
  {
    name: 'app_status',
    title: 'Open app status',
    description: 'Whether the desktop app has a project open over the live link: unsaved changes, whether it was saved to a file, studies whose results are older than the last change, panel and circuit counts. Then read it with the read tools and project "@open". Says how to turn the live link on when it is off.',
    input: {},
    run: (_a, ctx) => askApp('status', {}, ctx.appData)
  },
  {
    name: 'run_calculations',
    title: 'Run calculations in the app',
    description: 'Runs the calculations on the project open in the desktop app (as Run / F5 there), so its results are current: feeders calculated, failing, to check. Changes no input. Read the results after with project "@open".',
    input: {},
    run: (_a, ctx) => askApp('calculate', {}, ctx.appData)
  },
  {
    name: 'go_to',
    title: 'Open a view in the app',
    description: 'Shows a view, a panel or a circuit in the desktop app, for the engineer to look at: view schedule (load schedule), sld, cad, boq, documents (changes) or settings; panel and circuit by id as the read tools give them. Changes nothing.',
    input: {
      view: z.enum(['schedule', 'sld', 'cad', 'boq', 'documents', 'settings']).optional().describe('The view to open'),
      panel: z.string().max(200).optional().describe('Panel id, e.g. "SMDB-GF"'),
      circuit: z.string().max(200).optional().describe('Circuit id, as circuit_results gives it')
    },
    run: (a, ctx) => {
      if (!a.view && !a.panel && !a.circuit) throw new Error('Give a view, a panel or a circuit.');
      return askApp('goto', { view: a.view, panel: a.panel, circuit: a.circuit }, ctx.appData);
    }
  }
];
