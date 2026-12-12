import type { Scene } from '../scene';
import { AQUA_WAVES, BLISS_HILLS, BRYCE_VALLEY, CHROME_ORBS, CRYSTAL_GARDEN } from '../shaders';
import { BUBBLE_MEADOW } from './bubble-meadow';
import { CHROME_CHECKER } from './chrome-checker';
import { ECO_CITY } from './eco-city';

/** every scene, in the order the auto-changer plays them */
export const SCENES: Scene[] = [BRYCE_VALLEY, CHROME_CHECKER, BLISS_HILLS, ECO_CITY, AQUA_WAVES, BUBBLE_MEADOW, CHROME_ORBS, CRYSTAL_GARDEN];
