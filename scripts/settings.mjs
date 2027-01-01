import { MODULE_ID } from "./const.mjs";
import { BlankWorldHUD } from "./hud.mjs";
import { FogLayer } from "./fog.mjs";

export function registerSettings() {
  game.settings.register(MODULE_ID, "hudCollapsed", { scope: "client", config: false, type: Boolean, default: false });
  game.settings.register(MODULE_ID, "pace", {
    name: "Travel pace",
    hint: "Also changes from the pace button on the time bar.",
    scope: "world", config: true, type: String, default: "normal",
    choices: {
      fast: "Fast - 32 miles per day (-5 passive Perception)",
      normal: "Normal - 24 miles per day",
      slow: "Slow - 16 miles per day (can use stealth)",
    },
    onChange: () => BlankWorldHUD.instance?.refresh(),
  });
  game.settings.register(MODULE_ID, "fogEnabled", {
    name: "Fog of war",
    hint: "Players see dark fog everywhere except hexes their tokens have walked through and the hexes next to them. GMs never see fog.",
    scope: "world", config: true, type: Boolean, default: true,
    onChange: () => { if (canvas?.ready) FogLayer.attach(); },
  });
  game.settings.register(MODULE_ID, "announceTravel", {
    name: "Announce travel in chat",
    hint: "Post a chat message each time the party token moves and time passes.",
    scope: "world", config: true, type: Boolean, default: true,
  });
}
