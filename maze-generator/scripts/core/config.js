/* Shared form-values -> generator config conversion, defaults and helpers.
 * Used by both the standalone web app and the Foundry module.
 */
(function () {
  const MG = (window.MazeGen = window.MazeGen || {});

  MG.DEFAULT_VALUES = {
    name: 'The Labyrinth', seed: '', cols: 14, rows: 10, cellSquares: 2, margin: 1,
    algorithm: 'backtracker', braid: 15, entrances: 'openings',
    roomCount: 3, roomMin: 2, roomMax: 3, roomExits: 2, roomExitsMax: 3, roomDoors: true,
    corridorDoors: 4, secretChance: 10, lockedChance: 15, secretShortcuts: 1,
    theme: 'stone', wallThickness: 28, gridPx: 100, bakeGrid: false, drawSconces: true, drawTreasure: true,
    ambient: 'dim', darkness: 70, globalLight: false,
    lightPreset: 'torch', lightSpacing: 4, lightDim: 30, lightBright: 15,
    roomLights: true, roomColor: '#ffb85c', entranceLights: true, deadEndGlow: 20,
    version: 'v12', imageFolder: 'maze-maps', gridDistance: 5, gridUnits: 'ft', includeSolution: true,
  };

  /** Ambient presets: [darkness %, global light] */
  MG.AMBIENT = { black: [100, false], dim: [70, false], day: [0, true] };

  const WORDS_A = ['ashen', 'sunken', 'gilded', 'howling', 'forgotten', 'thorned', 'frozen', 'molten', 'silent', 'twisting', 'hollow', 'crimson'];
  const WORDS_B = ['vault', 'warren', 'labyrinth', 'catacomb', 'garden', 'depths', 'halls', 'tangle', 'crypt', 'passage', 'keep', 'maze'];
  MG.randomSeed = () => {
    const r = Math.random;
    return `${WORDS_A[(r() * WORDS_A.length) | 0]}-${WORDS_B[(r() * WORDS_B.length) | 0]}-${(r() * 1000) | 0}`;
  };

  MG.slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'maze';

  /** Reads every named control of a form into a plain object (checkboxes -> booleans). */
  MG.readForm = function (form) {
    const out = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      out[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    }
    return out;
  };

  /** Writes a values object back into a form's controls. */
  MG.writeForm = function (form, values) {
    for (const el of form.elements) {
      if (!el.name || !(el.name in values)) continue;
      if (el.type === 'checkbox') el.checked = !!values[el.name];
      else el.value = values[el.name];
    }
  };

  /** Converts raw form values (strings/booleans) into the generator config. */
  MG.cfgFromValues = function (raw) {
    const v = Object.assign({}, MG.DEFAULT_VALUES, raw);
    const num = (n) => {
      const x = parseFloat(v[n]);
      return Number.isFinite(x) ? x : parseFloat(MG.DEFAULT_VALUES[n]) || 0;
    };
    const int = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(num(n))));
    const pct = (n) => Math.max(0, Math.min(100, num(n))) / 100;
    const bool = (n) => v[n] === true || v[n] === 'true' || v[n] === 'on';
    const roomMin = int('roomMin', 1, 12);
    const gridDistance = Math.max(0.1, num('gridDistance'));
    const color = (c, d) => (/^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : d);
    return {
      name: String(v.name).trim() || 'Maze',
      seed: String(v.seed).trim() || 'maze',
      cols: int('cols', 3, 80),
      rows: int('rows', 3, 80),
      cellSquares: int('cellSquares', 1, 3),
      margin: int('margin', 0, 4),
      algorithm: MG.ALGORITHMS[v.algorithm] ? v.algorithm : 'backtracker',
      braid: pct('braid'),
      entrances: ['openings', 'stairs', 'none'].includes(v.entrances) ? v.entrances : 'openings',
      rooms: {
        count: int('roomCount', 0, 30), minSize: roomMin, maxSize: Math.max(roomMin, int('roomMax', 1, 12)),
        minExits: int('roomExits', 1, 8), maxExits: int('roomExitsMax', 1, 12),
      },
      doors: {
        roomDoors: bool('roomDoors'),
        corridorDoorChance: pct('corridorDoors'),
        secretChance: pct('secretChance'),
        lockedChance: pct('lockedChance'),
        secretShortcuts: int('secretShortcuts', 0, 20),
      },
      theme: MG.THEMES[v.theme] ? v.theme : 'stone',
      wallThickness: Math.max(0.05, Math.min(0.6, num('wallThickness') / 100)),
      gridPx: int('gridPx', 10, 300),
      bakeGrid: bool('bakeGrid'),
      drawSconces: bool('drawSconces'),
      drawTreasure: bool('drawTreasure'),
      darkness: pct('darkness'),
      globalLight: bool('globalLight'),
      lighting: {
        preset: MG.LIGHT_PRESETS[v.lightPreset] ? v.lightPreset : 'torch',
        spacing: int('lightSpacing', 0, 20),
        dim: Math.max(0, num('lightDim')),
        bright: Math.max(0, num('lightBright')),
        roomLights: bool('roomLights'),
        roomColor: color(v.roomColor, '#ffb85c'),
        entranceLights: bool('entranceLights'),
        deadEndGlow: pct('deadEndGlow'),
        gridDistance,
      },
      version: ['v11', 'v12', 'v13'].includes(v.version) ? v.version : 'v12',
      imageFolder: String(v.imageFolder || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''),
      gridDistance,
      gridUnits: String(v.gridUnits ?? '').trim(),
      includeSolution: bool('includeSolution'),
    };
  };

  /** Generates everything needed to paint/export a maze from a config. */
  MG.buildAll = function (cfg) {
    const maze = MG.generateMaze(cfg);
    const L = MG.computeLayout(maze, cfg);
    const tooBig = L.width > 16384 || L.height > 16384 || L.width * L.height > 16384 * 16384 * 0.9;
    const segs = MG.computeSegments(maze, L);
    const lights = MG.placeLights(maze, L, cfg, cfg.lighting, cfg.seed);
    return { cfg, maze, L, segs, lights, tooBig };
  };

  /** Foundry scene document data for a built maze. */
  MG.sceneData = function (built, imagePath) {
    const { cfg, maze, L, segs, lights } = built;
    return MG.buildFoundryScene(maze, L, segs, lights, {
      name: cfg.name, imagePath, version: cfg.version, darkness: cfg.darkness, globalLight: cfg.globalLight,
      gridDistance: cfg.gridDistance, gridUnits: cfg.gridUnits, gridAlpha: cfg.bakeGrid ? 0 : 0.2,
      backgroundColor: MG.THEMES[cfg.theme].outside, includeSolution: cfg.includeSolution,
      cfg: JSON.parse(JSON.stringify(cfg)),
    });
  };
})();
