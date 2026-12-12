import type { Scene } from '../scene';
import { AQUA_WAVES, BLISS_HILLS, BRYCE_VALLEY, CHROME_ORBS, CRYSTAL_GARDEN } from '../shaders';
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

/** every scene, in the order the auto-changer plays them */
export const SCENES: Scene[] = [
  BRYCE_VALLEY,
  CHROME_CHECKER,
  BLISS_HILLS,
  INSIDE_COMPUTER,
  ECO_CITY,
  FLOATING_ISLANDS,
  AQUA_WAVES,
  UNDERWATER,
  HARMONY_GLASS,
  BUBBLE_MEADOW,
  ZEN_GARDEN,
  DOLPHIN_BAY,
  CHROME_ORBS,
  AURORA_HILL,
  CRYSTAL_GARDEN,
];
