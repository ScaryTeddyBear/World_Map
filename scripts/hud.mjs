// hud.mjs - the time bar at the top of the screen (modeled on the idea of Ember's calendar bar, no images).
// NOTE: written against the v14 docs, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";
import { clockParts, formatClock, isDaytime, DAY } from "./time-math.mjs";
import { GridOverlay } from "./grid-overlay.mjs";
import { waitingNames, skipWaiting } from "./round.mjs";
import { zoomToTier, openSimpleQuest, questKeyLabel } from "./nav.mjs";
import { fitBarArt } from "./bar-art.mjs";
import { updateDial } from "./sky.mjs";
import { openArtDialog } from "./art.mjs";
import { statsRows } from "./stats.mjs";
import { tierScale, TIERS } from "./grid-math.mjs";
import { PACES, PACE_ORDER, paceSummary } from "./pace-math.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class BlankWorldHUD extends HandlebarsApplicationMixin(ApplicationV2) {
  /** @type {BlankWorldHUD|null} */
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: "blank-world-hud",
    classes: ["blank-world"],
    tag: "aside",
    window: { frame: false, positioned: false },
    actions: {
      changeTime: BlankWorldHUD.#onChangeTime,
      cyclePace: BlankWorldHUD.#onCyclePace,
      skipWaiting: () => skipWaiting(),
      goTier: (event, target) => zoomToTier(target.dataset.tier),
      toggleCollapse: BlankWorldHUD.#onToggleCollapse,
      toggleStats: BlankWorldHUD.#onToggleStats,
      openQuests: () => openSimpleQuest(),
      mapArt: () => openArtDialog(),
    },
  };

  static PARTS = {
    bar: { template: `modules/${MODULE_ID}/templates/hud.hbs` },
  };

  #cellText = "Move the cursor over the map";
  #statsOpen = false;

  constructor(options) {
    super(options);
    BlankWorldHUD.instance = this;
  }

  /** Mount at the top of the screen, like Ember's calendar bar. */
  _insertElement(element) {
    const parent = document.getElementById("ui-top");
    if (parent) parent.prepend(element);
    else {
      element.classList.add("bw-floating"); // no #ui-top: pin it to the top of the window instead
      document.body.append(element);
    }
  }

  async _prepareContext() {
    try {
      return await this.#buildContext();
    } catch (err) {
      console.error("blank-world | top bar data failed, showing a minimal bar", err);
      return {
        canAdvance: game.user?.isGM ?? false, collapsed: true, statsOpen: false, stats: null,
        timeLabel: formatClock(game.time?.worldTime ?? 0), icon: "fa-sun", tierLabel: "", paceLabel: "", paceNote: "",
        cellText: "", waiting: "", questTip: "Simple Quest",
      };
    }
  }

  async #buildContext() {
    const t = game.time.worldTime;
    const { hour } = clockParts(t);
    const tier = GridOverlay.current?.tier ?? TIERS[0];
    const pace = game.settings.get(MODULE_ID, "pace");
    return {
      canAdvance: game.user.isGM,
      collapsed: game.settings.get(MODULE_ID, "hudCollapsed"),
      statsOpen: this.#statsOpen,
      stats: this.#statsOpen ? this.#statsContext() : null,
      onWorld: tier.id === "world",
      onRegion: tier.id === "region",
      onLocal: tier.id === "local",
      questTip: questKeyLabel() ? `Open Simple Quest (${questKeyLabel()})` : "Simple Quest is not installed or not enabled",
      timeLabel: formatClock(t),
      icon: isDaytime(hour) ? "fa-sun" : "fa-moon",
      tierLabel: `${tier.label} \u2022 ${tierScale(tier)}`,
      paceLabel: paceSummary(pace),
      paceNote: `${PACES[pace].note}. ${game.user.isGM ? "Click to change pace." : ""}`,
      waiting: waitingNames(canvas.scene),
      cellText: this.#cellText,
    };
  }

  /** The character whose travel stats to show: the selected token's, else your own character. */
  #statsContext() {
    const actor = canvas.tokens?.controlled[0]?.actor ?? game.user.character;
    const rows = statsRows(actor);
    return rows ? { name: actor.name, rows } : null;
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    // Sit flush with the top of the page, whatever padding the surrounding UI has.
    this.element.style.marginTop = "0px";
    this.element.style.marginTop = `${-this.element.getBoundingClientRect().top}px`;
    this.element.style.position = "relative";
    updateDial();
    fitBarArt(this.element);
    this.#writeCell();
  }

  /** Update the hover text without re-rendering. */
  setCell(text) {
    this.#cellText = text;
    this.#writeCell();
  }

  #writeCell() {
    const el = this.element?.querySelector(".bw-cell");
    if (el) el.textContent = this.#cellText;
  }

  refresh() {
    if (this.rendered) this.render();
  }

  static async #onChangeTime(event, target) {
    if (!game.user.isGM) return;
    const d = target.dataset;
    const seconds = Number(d.day || 0) * DAY + Number(d.hour || 0) * 3600 + Number(d.minute || 0) * 60;
    if (seconds) await game.time.advance(seconds);
  }

  static async #onCyclePace() {
    if (!game.user.isGM) return;
    const cur = game.settings.get(MODULE_ID, "pace");
    const next = PACE_ORDER[(PACE_ORDER.indexOf(cur) + 1) % PACE_ORDER.length];
    await game.settings.set(MODULE_ID, "pace", next);
  }

  static async #onToggleCollapse() {
    await game.settings.set(MODULE_ID, "hudCollapsed", !game.settings.get(MODULE_ID, "hudCollapsed"));
    BlankWorldHUD.instance?.refresh();
  }

  static #onToggleStats() {
    const hud = BlankWorldHUD.instance;
    hud.#statsOpen = !hud.#statsOpen;
    hud.refresh();
  }
}
