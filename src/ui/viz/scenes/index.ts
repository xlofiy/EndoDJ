import type { Scene } from '../scene';
import { AQUA_WAVES, BRYCE_VALLEY, CHROME_ORBS, CRYSTAL_GARDEN } from '../shaders';
import { AURORA_HILL } from './aurora-hill';
import { BLUE_MARBLE } from './blue-marble';
import { BUBBLE_MEADOW } from './bubble-meadow';
import { CHROME_CHECKER } from './chrome-checker';
import { CHROME_RIPPLE } from './chrome-ripple';
import { DEWDROP } from './dewdrop';
import { DOLPHIN_BAY } from './dolphin-bay';
import { ECO_CITY } from './eco-city';
import { FLOATING_ISLANDS } from './floating-islands';
import { GLASS_ECLIPSE } from './glass-eclipse';
import { GREEN_CORE } from './green-core';
import { HARMONY_GLASS } from './harmony-glass';
import { INSIDE_COMPUTER } from './inside-computer';
import { NEBULA_BURST } from './nebula-burst';
import { OCEANSCRAPER } from './oceanscraper';
import { SLICED_GLOBE } from './sliced-globe';
import { TOWER_ASCENT } from './tower-ascent';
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
  BLUE_MARBLE,
  FLOATING_ISLANDS,
  DEWDROP,
  INSIDE_COMPUTER,
  SLICED_GLOBE,
  AQUA_WAVES,
  NEBULA_BURST,
  ZEN_GARDEN,
  TOWER_ASCENT,
  CHROME_RIPPLE,
  AURORA_HILL,
  DOLPHIN_BAY,
  CHROME_ORBS,
  ECO_CITY,
  GLASS_ECLIPSE,
  CRYSTAL_GARDEN,
  OCEANSCRAPER,
  BUBBLE_MEADOW,
  GREEN_CORE,
];
