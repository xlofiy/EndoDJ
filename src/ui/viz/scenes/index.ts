import type { Scene } from '../scene';
import { AQUA_WAVES, BRYCE_VALLEY, CHROME_ORBS, CRYSTAL_GARDEN } from '../shaders';
import { ALPINE_MIRROR } from './alpine-mirror';
import { ARCHIPELAGO } from './archipelago';
import { AURORA_CITY } from './aurora-city';
import { AURORA_HILL } from './aurora-hill';
import { BLUE_MARBLE } from './blue-marble';
import { BUBBLE_LIFT } from './bubble-lift';
import { BUBBLE_MEADOW } from './bubble-meadow';
import { AERO_HOME } from './aero-home';
import { CANDY_CHROME } from './candy-chrome';
import { CHROME_CHECKER } from './chrome-checker';
import { CHROME_RIPPLE } from './chrome-ripple';
import { CHROME_SUN } from './chrome-sun';
import { CLOUD_SEA } from './cloud-sea';
import { DEWDROP } from './dewdrop';
import { DOLPHIN_BAY } from './dolphin-bay';
import { ECO_CITY } from './eco-city';
import { FLOATING_ISLANDS } from './floating-islands';
import { GLASS_AQUARIUM } from './glass-aquarium';
import { GLASS_CANYON } from './glass-canyon';
import { GLASS_ECLIPSE } from './glass-eclipse';
import { GLITTER_WINGS } from './glitter-wings';
import { GREEN_CORE } from './green-core';
import { HEART_TUNNEL } from './heart-tunnel';
import { HARMONY_GLASS } from './harmony-glass';
import { INSIDE_COMPUTER } from './inside-computer';
import { MESA_POOL } from './mesa-pool';
import { NEBULA_BURST } from './nebula-burst';
import { OCEANSCRAPER } from './oceanscraper';
import { PRIMITIVE_SHORE } from './primitive-shore';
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
  PRIMITIVE_SHORE,
  UNDERWATER,
  BLUE_MARBLE,
  ALPINE_MIRROR,
  DEWDROP,
  INSIDE_COMPUTER,
  ARCHIPELAGO,
  SLICED_GLOBE,
  FLOATING_ISLANDS,
  NEBULA_BURST,
  CHROME_SUN,
  MESA_POOL,
  CHROME_CHECKER,
  AURORA_CITY,
  HEART_TUNNEL,
  AQUA_WAVES,
  TOWER_ASCENT,
  CLOUD_SEA,
  CHROME_RIPPLE,
  CANDY_CHROME,
  GLASS_AQUARIUM,
  ZEN_GARDEN,
  GLASS_ECLIPSE,
  BUBBLE_LIFT,
  GLASS_CANYON,
  DOLPHIN_BAY,
  GLITTER_WINGS,
  AURORA_HILL,
  CHROME_ORBS,
  ECO_CITY,
  CRYSTAL_GARDEN,
  OCEANSCRAPER,
  BUBBLE_MEADOW,
  GREEN_CORE,
  AERO_HOME,
];
