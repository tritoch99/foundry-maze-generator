# Shifting Labyrinths for Foundry VTT

**Mazes whose walls move.** Generate a complete, ready-to-play maze scene in one click: a painted map, walls, doors (including locked and secret ones) and atmospheric lighting. Then let the labyrinth rearrange itself mid-game. Press a button, or let it shift on its own every few combat rounds, and the corridors your players mapped are gone.

**Works with Foundry VTT v11, v12 and v13.** It works with any game system.

![A generated stone-dungeon maze with three wooden-floored rooms, doors, wall torches and treasure chests](docs/images/hero.webp)

---

## 📦 Install

Copy this **manifest URL**:

```
https://github.com/tritoch99/foundry-shifting-labyrinths/releases/latest/download/module.json
```

1. In Foundry's setup screen, open **Add-on Modules** → **Install Module**.
2. Paste the URL into **Manifest URL** at the bottom, then click **Install**.
3. Launch your world and go to **Game Settings** → **Manage Modules**. Enable **Shifting Labyrinths**.

Foundry will tell you when an update is available, and you can update from the same Add-on Modules screen.

<details>
<summary>Manual install (without the manifest URL)</summary>

1. Download `shifting-labyrinths.zip` from the [latest release](https://github.com/tritoch99/foundry-shifting-labyrinths/releases/latest).
2. Unzip it into a folder called `shifting-labyrinths` inside your Foundry user data's `Data/modules/` folder. To find your user data folder, look at *Setup → Configuration → User Data Path*.
3. Restart Foundry and enable the module in your world.
</details>

<details>
<summary>Coming from "Maze Generator" (version 1.x)?</summary>

This module used to be called **Maze Generator**. Version 2.0 is the same module under a new name, so Foundry sees it as a new module and won't update the old one by itself:

1. Install **Shifting Labyrinths** with the manifest URL above.
2. In your world, enable **Shifting Labyrinths** and disable **Maze Generator**. You can then uninstall Maze Generator.

Your maze scenes (including shifting ones), saved presets and settings carry over automatically.
</details>

---

## 🧭 How to use

1. As the **GM**, open the **Scenes** tab in the sidebar.
2. Click **Generate Maze**.
3. Adjust the settings. The preview updates as you go. Click 🎲 to roll a new random maze.
4. Click **Create Scene**.

<p align="center">
  <img src="docs/images/screenshots/dialog-box1.png" alt="The Shifting Labyrinths generator window in Foundry: settings on the left, a live preview of the maze on the right" width="800">
  <br><sub><i>The generator window: settings on the left, a live preview on the right.</i></sub>
</p>

The new scene opens with everything in place. The map image is saved in your `Data/maze-maps/` folder; you can change the folder in the dialog or in the module settings.

<table>
  <tr>
    <td width="42%"><img src="docs/images/screenshots/maze-options.png" alt="The preview with the solution path overlay switched on"></td>
    <td width="58%"><img src="docs/images/screenshots/example-maze.png" alt="The finished maze scene in Foundry: dark corridors lit by wall torches and lit rooms, with walls casting shadows"></td>
  </tr>
  <tr>
    <td align="center"><b>Check the route before you commit</b><br><sub>preview with <i>Show solution</i> switched on</sub></td>
    <td align="center"><b>The finished scene in Foundry</b><br><sub>dynamic lights, doors and shadows, ready to play</sub></td>
  </tr>
</table>

> **Tip:** each maze comes from a *seed*, a short phrase like `howling-vault-417`. Type the same seed again to get the same maze. The dialog remembers the rest of your settings for next time.

**Presets:** pick a ready-made style from the **Presets** menu at the top of the dialog: *Classic dungeon*, *Horror crawl*, *Garden maze*, *Frozen caverns*, *Infernal forge* or *Blueprint*. To keep your own setup, type a name under the menu and click 💾. Saved presets belong to the world, so every GM in it can use them. A preset changes the maze's style, never its name, seed or size.

**The party is ready to go:** each player's assigned character gets a token right by the entrance, and the entrance and exit are on opposite walls. To skip the tokens, untick *Place player characters at the entrance*.

---

## 🌀 Shifting labyrinths

Tick *Walls shift during play* in the **Shifting labyrinth** section of the dialog, choose how many layouts to make (2–6) and how much changes each time, then create the scene. In play, the GM gets a small **Labyrinth** panel on the map, so no macros are needed:

- **1 · 2 · 3 …** jump straight to a layout (the current one is highlighted).
- **Next** and **Random** move to the next layout or a random other one.
- **Auto every N rounds** shifts the maze by itself during combat. The panel shows the round of the next shift.

Drag the panel by its title bar, or minimise it. If you close it, the dungeon icon in the token controls brings it back. Players never see it. The scene's walls, map image, torches and solution path all change together, and the preview's *Layout* menu shows each layout before you create the scene.

What never moves: rooms, doors, the outer wall, the entrance and the exit. Every layout can still be crossed from entrance to exit, no square is ever sealed off, and doors you've opened stay open. You can also have each shift announced in chat, play a sound, or reset the players' explored fog of war.

---

## ⚙️ What you can set

| Section | Options |
|---|---|
| **Maze** | Size (columns × rows), corridor width (1–3 squares), border, layout style, loops, entrance and exit |
| **Rooms & doors** | Number and size of rooms, exits per room, doors on room exits and in corridors, % secret, % locked, secret shortcuts through walls |
| **Look** | 6 themes, wall thickness, image resolution, baked-in grid, torch sconces, treasure chests |
| **Lighting** | Darkness level or a preset (pitch black / gloomy / fully lit), global illumination, wall lights (torch, candle, arcane, eerie, hellfire, lantern) with spacing and radius, room lights, entrance and exit lights, glowing treasure dead ends |
| **Shifting labyrinth** | Number of layouts, how much moves, order (in turn or random), automatic shift every N combat rounds, fog of war reset, chat message, sound |
| **Scene** | Image folder, grid distance and units (taken from your game system), a hidden GM-only drawing of the solution path, player tokens at the entrance, whether to open the scene when done |

<details>
<summary>📸 See the Lighting and Scene options</summary>
<br>
<img src="docs/images/screenshots/dialog-box2.png" alt="Lighting and Scene options: darkness level, global illumination, light sources, spacing, radii, room lights, entrance lights, glowing dead ends, image folder, grid distance and units, solution drawing, open scene when created" width="380">
</details>

**Layout styles**
- **Winding:** long, twisting corridors.
- **Balanced:** a mix of long and short passages.
- **Branchy:** lots of short dead ends.
- **Chaotic:** an irregular, unpredictable layout.

**Themes:** stone dungeon, hedge garden, ice cavern, infernal forge, bone crypt and blueprint.

![The same maze painted in all six themes: stone dungeon, hedge garden, ice cavern, infernal forge, bone crypt and blueprint](docs/images/themes.webp)

**What ends up in the scene**

<table>
  <tr>
    <td width="50%"><img src="docs/images/walls.webp" alt="Hedge maze with its Foundry walls shown in red and doors in blue"></td>
    <td width="50%"><img src="docs/images/lighting.webp" alt="Pitch-black dungeon lit only by wall torches, with shadows cast by the walls"></td>
  </tr>
  <tr>
    <td align="center"><b>Walls and doors are placed for you</b><br><sub>red = walls · blue = doors · yellow = locked · purple = secret</sub></td>
    <td align="center"><b>Lights are shaded by the walls</b><br><sub>pitch-black ambient with wall torches and glowing treasure</sub></td>
  </tr>
</table>

- **Walls** block movement, sight, light and sound.
- **Doors** are real Foundry doors. Locked doors start locked, and secret doors look like plain wall to players.
- **Lights** cast shadows off the walls and use Foundry's flicker and pulse animations.
- **Fog of war** and token vision are switched on.

---

## 💡 Tips

- **Open-air hedge maze:** use the *Hedge garden* theme, *Fully lit* ambient and *Openings in the outer wall*.
- **Horror crawl:** use *Pitch black* ambient, *Eerie wisps* lights and a light spacing of 6 or more.
- **Map size:** the image is (columns × corridor width + 2 × border) × pixels per square. The default 14 × 10 maze is 3000 × 2200 px. Very large maps (over about 8000 px) load slowly for players, so lower *Pixels per grid square* for huge mazes.
- **Finding the way:** turn on *Hidden GM drawing of the solution path*. Only GMs can see it, on the Drawings layer.

  <img src="docs/images/solution.webp" alt="Hedge maze with the solution path from entrance to exit drawn in pink" width="600">

  *The pink line is the solution path, visible to the GM only.*

---

## 🧙 Macros

You can open the generator or create scenes from a macro:

```js
const api = game.modules.get('shifting-labyrinths').api;

api.open(); // open the generator window

// or create a scene directly, without the dialog:
await api.createScene({
  name: 'Hedge Maze', theme: 'hedge', cols: 20, rows: 16,
  ambient: 'day', darkness: 0, globalLight: true, openScene: false,
});
```

Shifting labyrinths can be moved from a macro too, for example on a timer or a trap trigger:

```js
await api.shift();            // next layout, on the scene you're viewing
await api.shift({ to: 1 });   // back to the original layout
await api.shift({ random: true }); // a random other layout
await api.shift({ scene: 'The Labyrinth', to: 3 }); // a scene by name or id
```

Anything you leave out uses the default. The option names match the dialog's fields; see `DEFAULT_VALUES` in [`config.js`](shifting-labyrinths/scripts/core/config.js) for the full list. Each generated light is tagged with `flags.shifting-labyrinths.kind` (`torch`, `room`, `entrance`, `exit` or `glow`), so a macro can find and change them later.

---

## 🌐 No Foundry handy? The standalone web page

`index.html` in this repository runs the same generator in any browser, with no install. Download or clone the repo and open the file. Then:

- **⬇ Foundry scene (.zip):** contains the map image and a scene file.
  1. Upload the image to your Foundry `Data/maze-maps/` folder.
  2. Create an empty scene.
  3. Right-click it → **Import Data** → pick the `.json` file.
- **⬇ Universal VTT (.dd2vtt):** one file with the image built in, for the [Universal Battlemap Importer](https://foundryvtt.com/packages/dd-import) module. This format has no secret doors, and the importer ignores darkness settings.

The web page makes fixed mazes only; shifting labyrinths need the module. The web page also has a darkness preview that shows how each light is blocked by the walls.

---

## 📜 License and changes

Free to use and modify under the [MIT License](LICENSE). See [CHANGELOG.md](CHANGELOG.md) for what's new in each version.

---

## 🐞 Problems or ideas?

Please [open an issue](https://github.com/tritoch99/foundry-shifting-labyrinths/issues). Mention your Foundry version, and any red error message or error from the browser console (F12).

---

## 🛠️ For developers

```
shifting-labyrinths/            the Foundry module (also holds the generator core)
  module.json                   manifest
  scripts/core/                 maze algorithms, geometry & lights, painter, exporters, config
  scripts/module.js             Foundry hooks, dialog, upload, scene creation, macro API
  styles/shifting-labyrinths.css
index.html, css/, js/app.js     standalone web page (loads the same core scripts)
dev/foundry-mock.html           test harness that fakes the Foundry v11/v12/v13 APIs (?gen=11|12|13)
dev/shift-test.js               end-to-end check of shifting, run inside the harness
tools/package_module.py         builds dist/module.json + dist/shifting-labyrinths.zip
.github/workflows/release.yml   attaches those two files to each GitHub release
```

**Releasing a new version**

1. On GitHub, go to **Releases** → **Draft a new release**.
2. Create a tag like `v1.1.0`, then click **Publish**.

The *Release module* workflow builds the module for that version and attaches `module.json` and `shifting-labyrinths.zip` to the release. The manifest URL above always points at the latest release, so Foundry users get the update automatically. You don't need to edit the version in `module.json` by hand. Add a line to `CHANGELOG.md` for each release.

**Listing on foundryvtt.com** (so people can find it in Foundry's own module browser)

1. Sign in at [foundryvtt.com](https://foundryvtt.com) and submit a new package with the id `shifting-labyrinths`.
2. Once Foundry staff approve it, open the package's admin page and add a version: paste the release's `module.json` link, for example `https://github.com/tritoch99/foundry-shifting-labyrinths/releases/download/v2.0.0/module.json`.
3. Repeat step 2 for each new release.

Foundry's own *Package Submission* guide has the current details.

**Local testing**
- Run `python3 -m http.server 8765` in the repo, then open `http://localhost:8765/dev/foundry-mock.html?gen=13` (or `11` / `12`).
- To test shifting there, run `await import('./shift-test.js').then((m) => m.run())` in the browser console; `problems` should be empty.
- To try it in a real Foundry, symlink `shifting-labyrinths/` into `Data/modules/`.
