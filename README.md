# Blank World 0.8.1

Clean-slate world map for Foundry v14. No images.

- The scene's real grid is a **1 mile flat-top hex** (20 px each). Tokens snap to it and measure in miles. Zoom only changes what is drawn: **1 mile hexes -> 10 mile hexes -> 200 mile squares**. Tactical (5 ft squares) is a separate scene.
- Zoom limits (any screen size): World: zoom in until one square fills the screen top to bottom; Region: until 3.5 hexes fit; Local (deepest): 3.5 hexes fit. The Local tier's widest view is 20 hexes top to bottom (= 2 region hexes, where Region takes over).
- Tokens are one 1 mile hex. Zoomed out past 20 hexes top to bottom they stop shrinking and keep that size on screen (visual only, per person).
- The **top bar**: Rewind, World / Region / Local map buttons (zoom to that tier's widest view, centered on your selected token), date and time, Collapse (hides the info row), Travel stats (since last rest, time traveled, hexes crossed, rested at), Simple Quest (presses its key, J by default), Advance. Rewind/Advance open menus on hover (GM only).
- A **time bar** sits at the top (rewind/advance menus for the GM).
- Moving the **party token** makes game time pass using the 5e travel pace table: Fast 4 mph (32 mi per 8 h day), Normal 3 mph (24), Slow 2 mph (16).
- Terrain Regions apply and show at **every zoom level**. Each remembers the level it was added at; where Regions overlap, the most detailed level wins (a local road overrides coarse mountains). Time is charged **per mile** along the route. Cliffs and other blockers: draw Foundry walls, which Foundry enforces itself.
- Click the pace on the time bar (GM) to change it. Add the **Travel Terrain** behavior to a Region: speed 0.5 = difficult terrain; the optional pace limit caps pace (2024 rules).

## First test
1. Settings > Configure Settings > Blank World > **Create Scene** (or `game.modules.get("blank-world").api.createMasterScene()`).
2. Settings > Blank World > **Place Party**.
3. Zoom out and in: World squares, then region hexes (about 0.4x), then 1 mile hexes (about 4x). The bar shows the current tier and the cell under the cursor.
4. Drag the party token. Check the chat message and the clock.

Run the pure-logic tests with `node tests/math.test.mjs`.

## Who makes time pass (D&D 5e)
Every token on a flagged world scene counts: PCs, NPCs, Groups and Vehicles.
- **Group / no actor:** the world pace (Fast 4 / Normal 3 / Slow 2 mph).
- **PC / NPC:** sheet speed for the token's movement action (walk, fly, swim, climb, burrow; crawl is half walk; swim/climb without their own speed are half walk). 30 ft = Normal = 3 mph (speed / 10), and Fast/Slow scale it the same way.
- **Vehicle:** its travel speed in mph (or sheet speed / 10), no pace multiplier. Terrain still applies.
- **One visible token on the map:** time passes at once. **More than one:** every connected player must move or stay first. Time then runs to the end of the shortest move and pauses; that player moves again or stays; repeat until nothing is moving.

## Travel stats (per character)
Each move adds its miles (1 hex = 1 mile) and travel time to: the character whose token moved; every character in a Group when the Group token moves; every crew member and passenger when a Vehicle token moves. A **long rest** on the character sheet records the time as "Rested At" and resets Time Traveled and Hexes Crossed. The panel shows the selected character token, or your own character. If a character's own token and their Group's token both move, they are credited for both.

## If the top bar is missing
(0.8.1 fixed the main cause: Foundry draws each template part as a single element, and the bar's template had several top-level elements, so it never drew.)
Press F12 (browser console) and look for lines starting with `blank-world |`. A red error names the cause. You can redraw the bar with `game.modules.get("blank-world").api.drawHUD()`.

## Fog of war (players only)
Each player has their own fog. Everything is covered with dark fog at every zoom except the hexes their tokens have walked through and the hexes next to them; revealed hexes stay revealed. GMs see no fog.
- A move reveals every hex along its route plus the neighbors of each. A token placed on the map reveals the hex it stands on and its neighbors.
- Who gets the reveal: the token's player owners; for a Group or Vehicle token also the owners of the characters traveling in it; if neither applies (for example the "Party" token), every player.
- GM tools (console): `game.modules.get("blank-world").api.fog.revealAround({ radius: 3 })` reveals around the selected token for its players; `...fog.clearFog()` forgets everyone's exploration on this scene (pass `[userId]` to clear one player).
- Saved in each player's user flags (64 x 64 hex chunks). Very large explored areas (about 30,000 hexes) may draw slowly.

## Area maps (0.21.0, GM only)
- Turn on the Hex HUD, click a hex, then click the map button.
- With no link: New scene (named "Hex i, j" unless you change it; 40 x 30 squares of 5 ft, blank) or link an existing scene.
- With a link: click opens the scene for you only; right-click changes the link. The old scene is not deleted.
- Renaming a scene keeps the link. Links are stored on the world map scene.
