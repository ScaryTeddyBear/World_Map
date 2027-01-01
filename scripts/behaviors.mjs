// behaviors.mjs - a Region behavior that applies a terrain preset to travel time.
import { MODULE_ID } from "./const.mjs";

export const TERRAIN = `${MODULE_ID}.travelTerrain`;

export class TravelTerrainBehavior extends foundry.data.regionBehaviors.RegionBehaviorType {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    return {
      preset: new f.StringField({
        required: true, blank: true, initial: "", label: "Terrain preset",
        hint: "Presets are edited from the Hex HUD (Edit list). Changing a preset updates every Region that uses it.",
        choices: () => Object.fromEntries((game.settings.get(MODULE_ID, "terrains") ?? []).map((t) => [t.id, t.name])),
      }),
    };
  }
}

export function registerBehaviors() {
  CONFIG.RegionBehavior.dataModels[TERRAIN] = TravelTerrainBehavior;
  CONFIG.RegionBehavior.typeIcons[TERRAIN] = "fa-solid fa-mountain";
}
