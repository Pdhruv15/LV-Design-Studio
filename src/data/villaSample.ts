import type { Project } from '../types';
import text from '../../docs/samples/01-villa-load-schedule-and-sld.lvds?raw';

/** The project open at start-up and from Explore sample: the G+1 villa of docs/samples (built by model/villaSamples.ts). */
export const villaSample = JSON.parse(text) as Project;
