import type { Scene } from '../scene';
import { AQUA_WAVES, BRYCE_VALLEY, CHROME_ORBS, CRYSTAL_GARDEN } from '../shaders';
import { AURORA_HILL } from './aurora-hill';
import { BUBBLE_MEADOW } from './bubble-meadow';
import { CHROME_CHECKER } from './chrome-checker';
import { DOLPHIN_BAY } from './dolphin-bay';
import { ECO_CITY } from './eco-city';
import { FLOATING_ISLANDS } from './floating-islands';
import { HARMONY_GLASS } from './harmony-glass';
import { INSIDE_COMPUTER } from './inside-computer';
import { UNDERWATER } from './underwater';
import { ZEN_GARDEN } from './zen-garden';

/**
 * Every scene, in the order the auto-changer plays them. The order is the feature: neighbours differ
 * in composition (landscape / abstract / objects / underwater / sky) and alternate light and dark.
 */
export const SCENES: Scene[] = [
  BRYCE_VALLEY,
  HARMONY_GLASS,
  CHROME_CHECKER,
  UNDERWATER,
  FLOATING_ISLANDS,
  INSIDE_COMPUTER,
  AQUA_WAVES,
  ZEN_GARDEN,
  AURORA_HILL,
  DOLPHIN_BAY,
  CHROME_ORBS,
  ECO_CITY,
  CRYSTAL_GARDEN,
  BUBBLE_MEADOW,
];
