# Changelog

## 2.0.0

- **New name: Shifting Labyrinths** (module id `shifting-labyrinths`, previously *Maze Generator*, `maze-generator`). Foundry sees it as a new module: install it from the new manifest URL, then disable Maze Generator.
- Scenes made with Maze Generator 1.x keep working, including shifting ones. World presets, the image folder and your last dialog settings are copied over automatically.
- Macros: use `game.modules.get('shifting-labyrinths').api`. The core is now `api.core` (was `api.MazeGen`), and new flags use the `shifting-labyrinths` scope.
- Shows a warning if the old Maze Generator module is still enabled.

## 1.3.0

- **Labyrinth panel on the map.** On a shifting scene the GM gets a small panel with a button for each layout, **Next**, **Random**, and an *Auto every N rounds* switch for combat, with the round of the next shift. No macros needed. Drag it anywhere, minimise it, or close it; the dungeon icon in the token controls shows it again.
- `api.shift({ random: true })` jumps to a random other layout.

## 1.2.0

- **Shifting labyrinth.** Tick *Walls shift during play* to make 2–6 layouts of the same maze. During play the GM presses **Shift the Labyrinth** in the token controls (or runs `api.shift()` from a macro), or the maze shifts on its own every N combat rounds. Walls, the map image, torches and the GM solution path all change together. Rooms, doors, the outer wall, the entrance and the exit never move, every layout is fully connected, and open doors stay open. Optional chat message, sound and fog-of-war reset.
- Generated walls are now tagged with `flags.maze-generator.maze`, so macros can tell them from walls you add yourself.

## 1.1.0

- **Presets.** Pick a built-in style (Classic dungeon, Horror crawl, Garden maze, Frozen caverns, Infernal forge, Blueprint) or save your own. Saved presets are stored in the world, so every GM in it can use them. A preset changes the style, not the maze's name, seed or size.
- **Party at the entrance.** The new scene can include a token for each player's assigned character, placed on open squares right by the entrance. On by default; turn it off with *Place player characters at the entrance*.
- **Entrance and exit on opposite sides.** The maze is now crossed from one wall to the opposite one, along its longer side. Seeds from 1.0.0 make different mazes from now on.
- Added an MIT license.

## 1.0.0

- First release: the Generate Maze dialog with a live preview, 4 layout styles, rooms, normal/locked/secret doors, 6 themes, dynamic lighting, a hidden GM solution drawing, and a macro API.
