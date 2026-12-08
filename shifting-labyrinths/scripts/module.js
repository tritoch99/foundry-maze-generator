/* Foundry VTT integration: sidebar button, generator dialog with live preview,
 * image upload and scene creation. Works on Foundry v11, v12 and v13.
 *
 * Macro API:
 *   const api = game.modules.get('shifting-labyrinths').api;
 *   api.open();                                   // show the dialog
 *   await api.createScene({ cols: 20, rows: 20, theme: 'hedge', seed: 'abc' }); // no dialog
 *   await api.shift();                            // shifting labyrinth: next layout
 *   await api.shift({ to: 1 });                   // back to the original layout
 *   await api.shift({ random: true });            // a random other layout
 */
(() => {
  const MG = window.ShiftingLabyrinths;
  const MODULE_ID = 'shifting-labyrinths';
  const LEGACY_ID = 'maze-generator'; // this module's id before 2.0; its scenes and settings still work
  const TITLE = 'Shifting Labyrinths';

  const generation = () => game.release?.generation ?? parseInt(game.version ?? game.data?.version, 10);
  const versionKey = () => (generation() >= 13 ? 'v13' : generation() >= 12 ? 'v12' : 'v11');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function systemGrid() {
    const sys = game.system ?? {};
    return {
      distance: sys.grid?.distance ?? sys.gridDistance ?? sys.data?.gridDistance ?? 5,
      units: sys.grid?.units ?? sys.gridUnits ?? sys.data?.gridUnits ?? 'ft',
    };
  }

  function filePicker() {
    // v13+: namespaced. v11/v12: a top-level `class FilePicker` in Foundry's client script, which
    // is a global *lexical* binding, so it is NOT reachable as globalThis.FilePicker.
    const ns = foundry.applications?.apps?.FilePicker;
    const FP =
      ns?.implementation ??
      ns ??
      (typeof FilePicker !== 'undefined' ? FilePicker : undefined) ?? // eslint-disable-line no-undef
      (typeof CONFIG !== 'undefined' ? CONFIG.ux?.FilePicker : undefined); // eslint-disable-line no-undef
    if (typeof FP?.upload !== 'function') throw new Error('could not find Foundry\'s FilePicker to upload the map image');
    return FP;
  }

  function uploadSource() {
    if (typeof ForgeVTT !== 'undefined' && ForgeVTT.usingTheForge) return 'forgevtt';
    return 'data';
  }

  // ---------------------------------------------------------------- settings
  Hooks.once('init', () => {
    game.settings.register(MODULE_ID, 'lastValues', {
      scope: 'client', config: false, type: Object, default: {},
    });
    game.settings.register(MODULE_ID, 'imageFolder', {
      name: 'Image folder',
      hint: 'Folder inside the Data directory where generated maze images are uploaded.',
      scope: 'world', config: true, type: String, default: 'maze-maps',
    });
    game.settings.register(MODULE_ID, 'panelPos', {
      scope: 'client', config: false, type: Object, default: {},
    });
    game.settings.register(MODULE_ID, 'presets', {
      scope: 'world', config: false, type: Object, default: {},
    });
  });

  const savedPresets = () => ({ ...(game.settings.get(MODULE_ID, 'presets') ?? {}) });

  /** Copies settings saved by the module under its pre-2.0 id ("Maze Generator"), once. */
  async function migrateLegacySettings() {
    const parse = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return v; } };
    try {
      // client settings live in localStorage
      const last = parse(localStorage.getItem(`${LEGACY_ID}.lastValues`));
      if (last && typeof last === 'object' && !Object.keys(game.settings.get(MODULE_ID, 'lastValues') ?? {}).length) {
        await game.settings.set(MODULE_ID, 'lastValues', last);
      }
      if (!game.user?.isGM) return;
      const world = game.settings.storage?.get('world');
      const legacy = (key) => parse(world?.find?.((st) => st.key === `${LEGACY_ID}.${key}`)?.value);
      const presets = legacy('presets');
      if (presets && typeof presets === 'object' && !Object.keys(game.settings.get(MODULE_ID, 'presets') ?? {}).length) {
        await game.settings.set(MODULE_ID, 'presets', presets);
      }
      const folder = legacy('imageFolder');
      if (typeof folder === 'string' && folder && game.settings.get(MODULE_ID, 'imageFolder') === 'maze-maps') {
        await game.settings.set(MODULE_ID, 'imageFolder', folder);
      }
    } catch (e) {
      console.warn(`${MODULE_ID} | could not copy settings from Maze Generator`, e);
    }
  }

  Hooks.once('ready', () => {
    migrateLegacySettings();
    if (game.user?.isGM && game.modules.get(LEGACY_ID)?.active) {
      ui.notifications.warn(`${TITLE}: the old "Maze Generator" module is still enabled. Please disable it; Shifting Labyrinths replaces it and works with its scenes.`, { permanent: true });
    }
    const mod = game.modules.get(MODULE_ID);
    if (mod) mod.api = { open: openGenerator, createScene: createMazeScene, shift: (opts) => shiftLabyrinth(opts), core: MG };
  });

  // ---------------------------------------------------------------- sidebar button
  Hooks.on('renderSceneDirectory', (app, html) => {
    if (!game.user?.isGM) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector('.shifting-labyrinths-open')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shifting-labyrinths-open';
    btn.innerHTML = '<i class="fas fa-dungeon"></i> Generate Maze';
    btn.addEventListener('click', (ev) => { ev.preventDefault(); openGenerator(); });
    const target =
      root.querySelector('.header-actions') ??
      root.querySelector('.directory-header .action-buttons') ??
      root.querySelector('.directory-header') ??
      root.querySelector('header');
    if (target) target.append(btn);
    else root.prepend(btn);
  });

  // ---------------------------------------------------------------- form
  const opts = (entries, current) =>
    Object.entries(entries).map(([k, v]) => `<option value="${esc(k)}"${String(k) === String(current) ? ' selected' : ''}>${esc(v.label ?? v)}</option>`).join('');
  const field = {
    text: (v, n, label) => `<label>${label}<input type="text" name="${n}" value="${esc(v[n])}"></label>`,
    num: (v, n, label, min, max, step = 1) => `<label>${label}<input type="number" name="${n}" value="${esc(v[n])}" min="${min}" max="${max}" step="${step}"></label>`,
    sel: (v, n, label, entries) => `<label>${label}<select name="${n}">${opts(entries, v[n])}</select></label>`,
    chk: (v, n, label) => `<label class="mg-check"><input type="checkbox" name="${n}"${v[n] ? ' checked' : ''}> ${label}</label>`,
    range: (v, n, label, min, max) => `<label>${label} <span class="mg-val" data-for="${n}"></span><input type="range" name="${n}" value="${esc(v[n])}" min="${min}" max="${max}"></label>`,
    color: (v, n, label) => `<label>${label}<input type="color" name="${n}" value="${esc(v[n])}"></label>`,
  };

  function formHTML(v) {
    const f = field;
    return `
<div class="mg-layout">
  <div class="mg-controls">
    <fieldset class="mg-presets"><legend>Presets</legend>
      <span class="mg-row">
        <select class="mg-preset-select" aria-label="Preset">${MG.presetOptionsHTML(savedPresets())}</select>
        <button type="button" class="mg-preset-delete" title="Delete the selected saved preset"><i class="fas fa-trash"></i></button>
      </span>
      <span class="mg-row">
        <input type="text" class="mg-preset-name" placeholder="Save current settings as…" aria-label="Preset name">
        <button type="button" class="mg-preset-save" title="Save preset"><i class="fas fa-save"></i></button>
      </span>
    </fieldset>
    <fieldset><legend>Maze</legend>
      ${f.text(v, 'name', 'Scene name')}
      <label>Seed<span class="mg-row"><input type="text" name="seed" value="${esc(v.seed)}"><button type="button" class="mg-reroll" title="New random seed"><i class="fas fa-dice"></i></button></span></label>
      <div class="mg-grid2">${f.num(v, 'cols', 'Columns', 3, 80)}${f.num(v, 'rows', 'Rows', 3, 80)}</div>
      <div class="mg-grid2">
        ${f.sel(v, 'cellSquares', 'Corridor width', { 1: '1 square', 2: '2 squares', 3: '3 squares' })}
        ${f.num(v, 'margin', 'Border (squares)', 0, 4)}
      </div>
      ${f.sel(v, 'algorithm', 'Layout style', MG.ALGORITHMS)}
      ${f.range(v, 'braid', 'Loops', 0, 100)}
      ${f.sel(v, 'entrances', 'Entrance / exit', { openings: 'Openings in the outer wall', stairs: 'Stairs inside the maze', none: 'None' })}
    </fieldset>
    <fieldset><legend>Rooms &amp; doors</legend>
      <div class="mg-grid3">${f.num(v, 'roomCount', 'Rooms', 0, 30)}${f.num(v, 'roomMin', 'Min size', 1, 12)}${f.num(v, 'roomMax', 'Max size', 1, 12)}</div>
      <div class="mg-grid2">${f.num(v, 'roomExits', 'Min exits', 1, 8)}${f.num(v, 'roomExitsMax', 'Max exits', 1, 12)}</div>
      ${f.chk(v, 'roomDoors', 'Doors on room exits')}
      ${f.range(v, 'corridorDoors', 'Corridor doors', 0, 30)}
      ${f.range(v, 'secretChance', 'Secret doors', 0, 100)}
      ${f.range(v, 'lockedChance', 'Locked doors', 0, 100)}
      ${f.num(v, 'secretShortcuts', 'Secret shortcuts through walls', 0, 20)}
    </fieldset>
    <fieldset><legend>Look</legend>
      ${f.sel(v, 'theme', 'Theme', MG.THEMES)}
      ${f.range(v, 'wallThickness', 'Wall thickness', 8, 50)}
      ${f.num(v, 'gridPx', 'Pixels per grid square', 50, 300, 10)}
      ${f.chk(v, 'bakeGrid', 'Draw grid into the image')}
      ${f.chk(v, 'drawSconces', 'Draw torch sconces')}
      ${f.chk(v, 'drawTreasure', 'Draw treasure chests at glowing dead ends')}
    </fieldset>
    <fieldset><legend>Lighting</legend>
      ${f.sel(v, 'ambient', 'Ambient', { black: 'Pitch black (lights only)', dim: 'Gloomy', day: 'Fully lit', custom: 'Custom' })}
      ${f.range(v, 'darkness', 'Darkness level', 0, 100)}
      ${f.chk(v, 'globalLight', 'Global illumination')}
      ${f.sel(v, 'lightPreset', 'Light sources', MG.LIGHT_PRESETS)}
      ${f.num(v, 'lightSpacing', 'Wall light spacing (cells, 0 = none)', 0, 20)}
      <div class="mg-grid2">${f.num(v, 'lightDim', 'Dim radius', 0, 120)}${f.num(v, 'lightBright', 'Bright radius', 0, 120)}</div>
      ${f.chk(v, 'roomLights', 'Light each room')}
      ${f.color(v, 'roomColor', 'Room light colour')}
      ${f.chk(v, 'entranceLights', 'Light the entrance &amp; exit')}
      ${f.range(v, 'deadEndGlow', 'Glowing dead ends', 0, 100)}
    </fieldset>
    <fieldset class="mg-shifting"><legend>Shifting labyrinth</legend>
      ${f.chk(v, 'shiftEnabled', 'Walls shift during play')}
      <div class="mg-shift-opts">
        <div class="mg-grid2">${f.num(v, 'shiftPhases', 'Layouts', 2, 6)}${f.sel(v, 'shiftAmount', 'How much moves', MG.SHIFT_AMOUNTS)}</div>
        <div class="mg-grid2">
          ${f.sel(v, 'shiftOrder', 'Order', { cycle: 'In turn (1, 2, 3, 1…)', random: 'Random' })}
          ${f.num(v, 'shiftEveryRounds', 'Every N combat rounds (0 = off)', 0, 99)}
        </div>
        ${f.chk(v, 'shiftResetFog', 'Reset explored fog of war on each shift')}
        ${f.chk(v, 'shiftChat', 'Announce shifts in chat')}
        <label>Sound when the walls move (optional)<span class="mg-row"><input type="text" name="shiftSound" value="${esc(v.shiftSound)}" placeholder="path/to/sound.ogg"><button type="button" class="mg-sound-browse" title="Browse"><i class="fas fa-file-audio"></i></button></span></label>
      </div>
    </fieldset>
    <fieldset><legend>Scene</legend>
      ${f.text(v, 'imageFolder', 'Image folder (in Data)')}
      <div class="mg-grid2">${f.num(v, 'gridDistance', 'Grid distance', 0.1, 1000, 0.1)}${f.text(v, 'gridUnits', 'Units')}</div>
      ${f.chk(v, 'includeSolution', 'Hidden GM drawing of the solution path')}
      ${f.chk(v, 'placeTokens', 'Place player characters at the entrance')}
      ${f.chk(v, 'openScene', 'Open the scene when it is created')}
    </fieldset>
  </div>
  <div class="mg-side">
    <div class="mg-preview"></div>
    <div class="mg-overlays">
      <label class="mg-check"><input type="checkbox" class="mg-ov-walls"> Show walls &amp; doors</label>
      <label class="mg-check"><input type="checkbox" class="mg-ov-solution"> Show solution</label>
      <label class="mg-phase-wrap">Layout <select class="mg-phase"></select></label>
    </div>
    <p class="mg-stats"></p>
    <p class="mg-warn"></p>
  </div>
</div>`;
  }

  // ---------------------------------------------------------------- preview
  function wireDialog(root) {
    const form = root.querySelector('form') ?? root.closest('form') ?? root;
    const holder = root.querySelector('.mg-preview');
    if (!holder || holder.dataset.wired) return;
    holder.dataset.wired = '1';
    const canvas = document.createElement('canvas');
    holder.append(canvas);
    const els = form.elements;

    const labels = () => {
      const show = (n, txt) => { const el = root.querySelector(`.mg-val[data-for="${n}"]`); if (el) el.textContent = txt; };
      for (const n of ['braid', 'corridorDoors', 'secretChance', 'lockedChance', 'deadEndGlow']) show(n, els[n].value + '%');
      show('wallThickness', (els.wallThickness.value / 100).toFixed(2) + ' sq');
      show('darkness', (els.darkness.value / 100).toFixed(2));
    };

    const draw = () => {
      labels();
      const values = MG.readForm(form);
      const full = MG.cfgFromValues(values);
      const squaresW = full.cols * full.cellSquares + 2 * full.margin;
      const squaresH = full.rows * full.cellSquares + 2 * full.margin;
      // Paint the preview at a reduced resolution; geometry is identical in grid units.
      const previewPx = Math.max(12, Math.min(full.gridPx, Math.floor(1100 / Math.max(squaresW, squaresH))));
      const cfg = { ...full, gridPx: previewPx };
      const shifting = full.shifting.enabled;
      root.querySelector('.mg-shift-opts').hidden = !shifting;
      const phaseSel = root.querySelector('.mg-phase');
      phaseSel.closest('.mg-phase-wrap').hidden = !shifting;
      const count = shifting ? full.shifting.phases : 1;
      const want = Math.min(count - 1, Math.max(0, parseInt(phaseSel.value, 10) || 0));
      if (phaseSel.options.length !== count) {
        phaseSel.innerHTML = Array.from({ length: count }, (_, i) => `<option value="${i}">${i + 1} of ${count}</option>`).join('');
      }
      phaseSel.value = String(want);
      // Only build phases up to the one shown (each phase shifts the previous one).
      const built = shifting
        ? MG.buildPhases({ ...cfg, shifting: { ...full.shifting, phases: want + 1 } })[want]
        : MG.buildAll(cfg);
      MG.renderMap(canvas, built.maze, built.L, built.segs, built.lights, cfg, cfg.seed);
      const ctx = canvas.getContext('2d');
      if (root.querySelector('.mg-ov-walls')?.checked) {
        ctx.lineWidth = Math.max(2, previewPx * 0.06);
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#ff3b3b';
        ctx.beginPath();
        for (const w of built.segs.walls) { ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); }
        ctx.stroke();
        for (const d of built.segs.doors) {
          ctx.strokeStyle = d.kind === 'secret' ? '#c86bff' : d.locked ? '#ffd23b' : '#3bb0ff';
          ctx.beginPath(); ctx.moveTo(d.x1, d.y1); ctx.lineTo(d.x2, d.y2); ctx.stroke();
        }
      }
      if (root.querySelector('.mg-ov-solution')?.checked && built.maze.solution.length > 1) {
        ctx.strokeStyle = 'rgba(255,51,102,0.85)';
        ctx.lineWidth = Math.max(3, previewPx * 0.12);
        ctx.lineJoin = ctx.lineCap = 'round';
        ctx.beginPath();
        built.maze.solution.forEach(([r, c], i) => { const [x, y] = built.L.cellCenter(r, c); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.stroke();
      }
      const W = squaresW * full.gridPx, H = squaresH * full.gridPx;
      const s = built.segs;
      root.querySelector('.mg-stats').textContent =
        `${W}×${H}px · ${squaresW}×${squaresH} squares · ${s.walls.length} walls · ` +
        `${s.doors.filter((d) => d.kind === 'door').length} doors · ${s.doors.filter((d) => d.kind === 'secret').length} secret · ${built.lights.length} lights` +
        (shifting ? ` · ${count} layouts` : '');
      root.querySelector('.mg-warn').textContent =
        W > 16384 || H > 16384 ? 'Too large for a browser canvas: reduce the size, corridor width or pixels per square.'
        : W > 8192 || H > 8192 ? 'Large image: it may load slowly for players.' : '';
    };

    let timer = 0;
    const schedule = () => { clearTimeout(timer); timer = setTimeout(draw, 150); };
    form.addEventListener('input', (ev) => {
      const n = ev.target.name;
      if (n === 'ambient' && MG.AMBIENT[ev.target.value]) {
        const [d, gl] = MG.AMBIENT[ev.target.value];
        els.darkness.value = d;
        els.globalLight.checked = gl;
      } else if (n === 'darkness' || n === 'globalLight') {
        els.ambient.value = 'custom';
      }
      if (!n || ['name', 'imageFolder', 'gridUnits', 'includeSolution', 'openScene', 'placeTokens',
        'shiftOrder', 'shiftEveryRounds', 'shiftResetFog', 'shiftChat', 'shiftSound'].includes(n)) return;
      schedule();
    });

    // ---- presets
    const presetSel = root.querySelector('.mg-preset-select');
    const presetName = root.querySelector('.mg-preset-name');
    const refreshPresets = (selectKey = '') => {
      presetSel.innerHTML = MG.presetOptionsHTML(savedPresets());
      presetSel.value = selectKey;
    };
    presetSel.addEventListener('change', () => {
      const values = MG.presetByKey(presetSel.value, savedPresets());
      if (!values) return;
      MG.writeForm(form, MG.applyPreset(MG.readForm(form), values));
      if (presetSel.value.startsWith('saved:')) presetName.value = presetSel.value.slice(6);
      draw();
    });
    const savePreset = async () => {
      const name = presetName.value.trim();
      if (!name) return ui.notifications.warn(`${TITLE}: type a name for the preset first.`);
      const all = savedPresets();
      all[name] = MG.presetValues(MG.readForm(form));
      await game.settings.set(MODULE_ID, 'presets', all);
      refreshPresets(`saved:${name}`);
      ui.notifications.info(`${TITLE}: saved preset "${name}".`);
    };
    root.querySelector('.mg-preset-save').addEventListener('click', (ev) => { ev.preventDefault(); savePreset(); });
    presetName.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); savePreset(); }
    });
    root.querySelector('.mg-preset-delete').addEventListener('click', async (ev) => {
      ev.preventDefault();
      if (!presetSel.value.startsWith('saved:')) return ui.notifications.warn(`${TITLE}: only your saved presets can be deleted.`);
      const name = presetSel.value.slice(6);
      const all = savedPresets();
      delete all[name];
      await game.settings.set(MODULE_ID, 'presets', all);
      refreshPresets();
      ui.notifications.info(`${TITLE}: deleted preset "${name}".`);
    });
    form.addEventListener('change', (ev) => { if (ev.target.matches('.mg-ov-walls, .mg-ov-solution, .mg-phase')) draw(); });
    root.querySelector('.mg-sound-browse')?.addEventListener('click', (ev) => {
      ev.preventDefault();
      try {
        const FP = filePicker();
        new FP({ type: 'audio', current: els.shiftSound.value, callback: (path) => { els.shiftSound.value = path; } }).render(true);
      } catch (e) {
        ui.notifications.warn(`${TITLE}: ${e.message}`);
      }
    });
    root.querySelector('.mg-reroll')?.addEventListener('click', (ev) => {
      ev.preventDefault();
      els.seed.value = MG.randomSeed();
      draw();
    });
    draw();
  }

  // ---------------------------------------------------------------- dialog
  function showDialog(content) {
    const DialogV2 = foundry.applications?.api?.DialogV2;
    if (DialogV2) {
      const wrapper = document.createElement('div');
      wrapper.className = 'shifting-labyrinths-form';
      wrapper.innerHTML = content;
      return DialogV2.wait({
        window: { title: TITLE, icon: 'fas fa-dungeon', resizable: true },
        position: { width: 900, height: 'auto' },
        classes: ['shifting-labyrinths-dialog'],
        // v13 accepts an element (avoids HTML sanitising of the form); v12 wants a string.
        content: generation() >= 13 ? wrapper : wrapper.outerHTML,
        buttons: [
          { action: 'create', label: 'Create Scene', icon: 'fas fa-dungeon', default: true, callback: (ev, button) => MG.readForm(button.form) },
          { action: 'cancel', label: 'Cancel', icon: 'fas fa-times' },
        ],
        render: (ev, arg) => wireDialog(arg instanceof HTMLElement ? arg : arg?.element),
        rejectClose: false,
      }).then((r) => (r && typeof r === 'object' ? r : null));
    }
    // Foundry v11: classic Dialog
    return new Promise((resolve) => {
      new Dialog(
        {
          title: TITLE,
          content: `<form class="shifting-labyrinths-form">${content}</form>`,
          buttons: {
            create: { icon: '<i class="fas fa-dungeon"></i>', label: 'Create Scene', callback: (html) => resolve(MG.readForm(html[0].querySelector('form'))) },
            cancel: { icon: '<i class="fas fa-times"></i>', label: 'Cancel', callback: () => resolve(null) },
          },
          default: 'create',
          render: (html) => wireDialog(html[0]),
          close: () => resolve(null),
        },
        { width: 900, classes: ['dialog', 'shifting-labyrinths-dialog'], resizable: true }
      ).render(true);
    });
  }

  async function openGenerator() {
    if (!game.user?.isGM) return ui.notifications.warn(`${TITLE}: only a GM can generate scenes.`);
    const grid = systemGrid();
    const saved = game.settings.get(MODULE_ID, 'lastValues') ?? {};
    const values = {
      ...MG.DEFAULT_VALUES,
      gridDistance: grid.distance,
      gridUnits: grid.units,
      imageFolder: game.settings.get(MODULE_ID, 'imageFolder') || 'maze-maps',
      openScene: true,
      ...saved,
      seed: MG.randomSeed(),
    };
    const result = await showDialog(formHTML(values));
    if (!result) return null;
    const { seed, ...remember } = result;
    await game.settings.set(MODULE_ID, 'lastValues', remember);
    try {
      return await createMazeScene(result);
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      ui.notifications.error(`${TITLE}: ${err.message}`);
      return null;
    }
  }

  // ---------------------------------------------------------------- scene creation
  async function ensureDirectory(FP, source, folder) {
    if (!folder) return;
    let path = '';
    for (const part of folder.split('/').filter(Boolean)) {
      path = path ? `${path}/${part}` : part;
      try {
        await FP.browse(source, path);
      } catch {
        try { await FP.createDirectory(source, path, {}); } catch (e) { /* may already exist */ }
      }
    }
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve) =>
      canvas.toBlob((b) => {
        if (b && b.type === 'image/webp') return resolve({ blob: b, ext: 'webp' });
        canvas.toBlob((p) => resolve({ blob: p, ext: 'png' }), 'image/png');
      }, 'image/webp', 0.9)
    );
  }

  /** Token data for every player's assigned character, placed on open squares by the entrance. */
  async function partyTokens(built) {
    const actors = [];
    for (const user of game.users ?? []) {
      const actor = user.character;
      if (user.isGM || !actor || actors.some((a) => a.id === actor.id)) continue;
      actors.push(actor);
    }
    if (!actors.length) return [];
    const squares = MG.startSquares(built.maze, built.L, actors.length);
    const tokens = [];
    for (let i = 0; i < actors.length && i < squares.length; i++) {
      try {
        const [x, y] = squares[i];
        const doc = await actors[i].getTokenDocument({ x, y });
        tokens.push(doc.toObject());
      } catch (e) {
        console.warn(`${MODULE_ID} | could not place a token for ${actors[i].name}`, e);
      }
    }
    return tokens;
  }

  // ---------------------------------------------------------------- shifting labyrinth
  /** The full-size map image as a locked tile, so a shift can swap the picture without redrawing the canvas. */
  function mapTile(L, src) {
    const tile = {
      texture: { src }, x: 0, y: 0, width: L.width, height: L.height, rotation: 0, alpha: 1,
      hidden: false, locked: true, elevation: 0, sort: 0,
      flags: { [MODULE_ID]: { mazeImage: true } },
    };
    if (generation() < 12) { delete tile.elevation; delete tile.sort; tile.overhead = false; tile.z = 0; }
    return tile;
  }

  /** Compact per-layout data kept in the scene's flags: walls as arrays, lights as [x, y, type]. */
  function packPhases(datas, images) {
    const types = [], typeIndex = new Map();
    const phases = datas.map((data, i) => {
      const lights = data.lights.map((l) => {
        const { x, y, ...rest } = l;
        const key = JSON.stringify(rest);
        if (!typeIndex.has(key)) { typeIndex.set(key, types.length); types.push(rest); }
        return [Math.round(x), Math.round(y), typeIndex.get(key)];
      });
      const sol = data.drawings.find((d) => d.flags?.[MODULE_ID]?.kind === 'solution');
      return {
        img: images[i],
        walls: data.walls.map((w) => [...w.c, w.door, w.ds]),
        lights,
        solution: sol ? { x: sol.x, y: sol.y, shape: sol.shape } : null,
      };
    });
    return { lightTypes: types, phases };
  }

  // Our flags on a document, under the current id or the pre-2.0 one.
  const ourFlags = (doc) => doc?.flags?.[MODULE_ID] ?? doc?.flags?.[LEGACY_ID];
  const shiftState = (scene) => scene?.flags?.[MODULE_ID]?.shifting ?? scene?.flags?.[LEGACY_ID]?.shifting ?? null;
  /** Scene update for changed shifting settings. A pre-2.0 scene gets its whole state copied to the new id. */
  function shiftUpdate(scene, changes) {
    if (scene.flags?.[MODULE_ID]?.shifting) {
      return Object.fromEntries(Object.entries(changes).map(([k, v]) => [`flags.${MODULE_ID}.shifting.${k}`, v]));
    }
    return { [`flags.${MODULE_ID}.shifting`]: { ...shiftState(scene), ...changes } };
  }
  const isActiveGM = () => (game.users?.activeGM ? game.users.activeGM.isSelf : !!game.user?.isGM);
  const wallKey = (c, door) => `${c.map(Math.round).join(',')}|${door ?? 0}`;
  const lightKey = (x, y, kind) => `${Math.round(x)},${Math.round(y)}|${kind}`;
  let shiftBusy = false;

  /**
   * Moves a shifting labyrinth to its next layout (or to layout `to`, counting from 1).
   * Only walls the generator made are touched; doors, rooms and the outer wall never move.
   */
  async function shiftLabyrinth({ scene, to, random = false } = {}) {
    if (!game.user?.isGM) { ui.notifications.warn(`${TITLE}: only a GM can shift the labyrinth.`); return null; }
    scene ??= canvas?.scene;
    if (typeof scene === 'string') scene = game.scenes.get(scene) ?? game.scenes.getName(scene);
    const st = shiftState(scene);
    if (!st?.phases?.length) { ui.notifications.warn(`${TITLE}: this scene is not a shifting labyrinth.`); return null; }
    if (shiftBusy) return null;
    shiftBusy = true;
    try {
      const n = st.phases.length, cur = st.current ?? 0;
      let next;
      if (to !== undefined && to !== null) {
        next = Math.round(Number(to)) - 1;
        if (!(next >= 0 && next < n)) throw new Error(`layout ${to} does not exist (this labyrinth has ${n})`);
      } else if (random || st.order === 'random') {
        next = (cur + 1 + Math.floor(Math.random() * (n - 1))) % n;
      } else {
        next = (cur + 1) % n;
      }
      if (next === cur) return scene;
      const ph = st.phases[next];
      const types = st.lightTypes ?? [];

      // Walls: keep the ones that stay (door states survive), create the new ones, then delete the old.
      const wantWalls = new Map(ph.walls.map((w) => [wallKey(w.slice(0, 4), w[4]), w]));
      const delWalls = [];
      for (const w of scene.walls) {
        if (!ourFlags(w)?.maze) continue;
        const k = wallKey(w.c, w.door);
        if (wantWalls.has(k)) wantWalls.delete(k);
        else delWalls.push(w.id);
      }
      const newWalls = [...wantWalls.values()].map(([x1, y1, x2, y2, door, ds]) => MG.wallDoc(x1, y1, x2, y2, door, ds));

      // Lights: same idea, keyed by position and kind, so torches on walls that stayed are untouched.
      const wantLights = new Map();
      for (const [x, y, t] of ph.lights) {
        const type = types[t];
        if (type) wantLights.set(lightKey(x, y, ourFlags(type)?.kind), { ...foundry.utils.deepClone(type), x, y });
      }
      const delLights = [];
      for (const l of scene.lights) {
        const kind = ourFlags(l)?.kind;
        if (!kind) continue;
        const k = lightKey(l.x, l.y, kind);
        if (wantLights.has(k)) wantLights.delete(k);
        else delLights.push(l.id);
      }

      const tile = scene.tiles.find((t) => ourFlags(t)?.mazeImage);
      const sceneUpdate = shiftUpdate(scene, { current: next });
      if (!tile) sceneUpdate['background.src'] = ph.img;

      await Promise.all([
        newWalls.length ? scene.createEmbeddedDocuments('Wall', newWalls) : null,
        wantLights.size ? scene.createEmbeddedDocuments('AmbientLight', [...wantLights.values()]) : null,
        tile ? tile.update({ 'texture.src': ph.img }) : null,
      ]);
      const sol = scene.drawings.find((d) => ourFlags(d)?.kind === 'solution');
      await Promise.all([
        delWalls.length ? scene.deleteEmbeddedDocuments('Wall', delWalls) : null,
        delLights.length ? scene.deleteEmbeddedDocuments('AmbientLight', delLights) : null,
        sol && ph.solution ? sol.update({ x: ph.solution.x, y: ph.solution.y, shape: ph.solution.shape }) : null,
        scene.update(sceneUpdate),
      ]);

      if (st.resetFog && canvas?.scene?.id === scene.id) {
        try { await canvas.fog.reset(); } catch (e) { console.warn(`${MODULE_ID} | fog reset failed`, e); }
      }
      if (st.chat) {
        const CM = CONFIG.ChatMessage?.documentClass;
        await CM?.create({ content: '<p><em>The walls grind and shift… the labyrinth is no longer the same.</em></p>', speaker: { alias: scene.name } });
      }
      if (st.sound) {
        const AH = foundry.audio?.AudioHelper ?? (typeof AudioHelper !== 'undefined' ? AudioHelper : undefined); // eslint-disable-line no-undef
        try { AH?.play({ src: st.sound, volume: 0.8, autoplay: true, loop: false }, true); } catch (e) { console.warn(`${MODULE_ID} | sound failed`, e); }
      }
      ui.notifications.info(
        `${TITLE}: "${scene.name}" shifted to layout ${next + 1} of ${n} (${newWalls.length} walls added, ${delWalls.length} removed).`
      );
      return scene;
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      ui.notifications.error(`${TITLE}: shifting failed: ${err.message}`);
      return null;
    } finally {
      shiftBusy = false;
    }
  }

  // ---------------------------------------------------------------- on-map control panel (GM only)
  let panelEl = null;
  let panelHidden = false; // closed with ×; the dungeon button in the token controls brings it back
  let panelMin = false;

  const autoOn = (st) => (st.auto ?? (st.everyRounds ?? 0) > 0) && (st.everyRounds ?? 0) > 0;

  /** Round at which the next automatic shift happens, or null when no combat is running here. */
  function nextAutoRound(scene, st) {
    const combat = game.combat;
    if (!combat?.started) return null;
    const cs = combat.scene;
    if (cs && cs.id !== scene.id) return null;
    const every = st.everyRounds;
    let r = Math.max(2, (combat.round ?? 0) + 1);
    while ((r - 1) % every !== 0) r++;
    return r;
  }

  function renderPanel() {
    const scene = canvas?.scene;
    const st = shiftState(scene);
    if (!game.user?.isGM || !st?.phases?.length || panelHidden) {
      panelEl?.remove();
      panelEl = null;
      return;
    }
    if (!panelEl) panelEl = createPanel();
    const cur = st.current ?? 0;
    const every = Math.max(1, st.everyRounds || 2);
    const auto = autoOn(st);
    let note = '';
    if (auto) {
      const next = nextAutoRound(scene, st);
      note = next ? `Next automatic shift: round ${next}` : 'Shifts automatically once combat starts';
    }
    const layoutBtns = st.phases
      .map((_, i) => `<button type="button" data-action="to" data-to="${i + 1}" class="${i === cur ? 'active' : ''}" title="Switch to layout ${i + 1}">${i + 1}</button>`)
      .join('');
    panelEl.classList.toggle('min', panelMin);
    panelEl.querySelector('.mg-panel-body').innerHTML = `
      <div class="mg-panel-label">Layout</div>
      <div class="mg-panel-row">${layoutBtns}</div>
      <div class="mg-panel-row">
        <button type="button" data-action="next" title="Go to the next layout"><i class="fas fa-forward"></i> Next</button>
        <button type="button" data-action="random" title="Jump to a random other layout"><i class="fas fa-dice"></i> Random</button>
      </div>
      <label class="mg-panel-auto"><input type="checkbox" data-action="auto"${auto ? ' checked' : ''}> Auto every
        <input type="number" data-action="every" min="1" max="99" value="${every}"> rounds</label>
      ${note ? `<div class="mg-panel-note">${esc(note)}</div>` : ''}`;
  }

  function createPanel() {
    const el = document.createElement('section');
    el.id = 'shifting-labyrinths-panel';
    el.innerHTML = `
      <header class="mg-panel-head" title="Drag to move">
        <i class="fas fa-dungeon"></i><span>Labyrinth</span>
        <a data-action="min" title="Minimise"><i class="fas fa-minus"></i></a>
        <a data-action="close" title="Hide (the dungeon button in the token controls shows it again)"><i class="fas fa-times"></i></a>
      </header>
      <div class="mg-panel-body"></div>`;
    const pos = game.settings.get(MODULE_ID, 'panelPos') ?? {};
    if (Number.isFinite(pos.left) && Number.isFinite(pos.top)) {
      el.style.left = `${Math.min(pos.left, window.innerWidth - 80)}px`;
      el.style.top = `${Math.min(pos.top, window.innerHeight - 40)}px`;
    } else {
      el.style.right = '320px';
      el.style.top = '70px';
    }

    const run = async (opts) => {
      el.classList.add('busy');
      try { await shiftLabyrinth({ scene: canvas.scene, ...opts }); } finally { el.classList.remove('busy'); renderPanel(); }
    };
    el.addEventListener('click', (ev) => {
      const a = ev.target.closest('[data-action]');
      if (!a) return;
      const act = a.dataset.action;
      if (act === 'to') run({ to: Number(a.dataset.to) });
      else if (act === 'next') run({});
      else if (act === 'random') run({ random: true });
      else if (act === 'min') { panelMin = !panelMin; renderPanel(); }
      else if (act === 'close') { panelHidden = true; renderPanel(); }
    });
    el.addEventListener('change', (ev) => {
      const a = ev.target.closest('[data-action]');
      const scene = canvas?.scene;
      if (!a || !scene) return;
      const every = Math.max(1, Math.min(99, parseInt(el.querySelector('[data-action="every"]').value, 10) || 2));
      const auto = el.querySelector('[data-action="auto"]').checked;
      scene.update(shiftUpdate(scene, { everyRounds: every, auto }));
    });

    // Drag by the header; remember the spot for next time.
    const head = el.querySelector('.mg-panel-head');
    head.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('a') || ev.button !== 0) return;
      const r = el.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
      const move = (e) => {
        el.style.right = 'auto';
        el.style.left = `${Math.max(0, Math.min(window.innerWidth - 60, e.clientX - dx))}px`;
        el.style.top = `${Math.max(0, Math.min(window.innerHeight - 30, e.clientY - dy))}px`;
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        game.settings.set(MODULE_ID, 'panelPos', { left: parseFloat(el.style.left), top: parseFloat(el.style.top) });
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
    document.body.append(el);
    return el;
  }

  const togglePanel = () => { panelHidden = !panelHidden; panelMin = false; renderPanel(); };

  // Scene controls: a "Labyrinth controls" button in the token tools that shows or hides the panel.
  let controlsShowShift = false;
  Hooks.on('getSceneControlButtons', (controls) => {
    controlsShowShift = !!(game.user?.isGM && shiftState(canvas?.scene));
    const tool = { name: 'maze-shift', title: 'Labyrinth controls', icon: 'fas fa-dungeon', button: true, visible: controlsShowShift };
    if (Array.isArray(controls)) {
      // v11/v12: an array of control groups
      const group = controls.find((c) => c.name === 'token');
      group?.tools?.push({ ...tool, onClick: togglePanel });
    } else {
      // v13: an object of control groups, each with an object of tools
      const group = controls?.tokens ?? controls?.token;
      if (group?.tools) group.tools[tool.name] = { ...tool, order: Object.keys(group.tools).length, onChange: togglePanel };
    }
  });

  function refreshControls() {
    const want = !!(game.user?.isGM && shiftState(canvas?.scene));
    if (want === controlsShowShift || !ui.controls) return;
    if (generation() >= 13) ui.controls.render({ reset: true });
    else ui.controls.initialize();
  }

  Hooks.on('canvasReady', () => {
    const st = shiftState(canvas?.scene);
    if (st?.phases) {
      // Warm the texture cache so a shift swaps the picture instantly for everyone.
      const load = foundry.canvas?.loadTexture ?? (typeof loadTexture === 'function' ? loadTexture : null); // eslint-disable-line no-undef
      for (const p of st.phases) if (p.img && load) Promise.resolve(load(p.img)).catch(() => {});
    }
    panelHidden = false;
    refreshControls();
    renderPanel();
  });
  Hooks.on('updateScene', (scene) => { if (scene.id === canvas?.scene?.id) renderPanel(); });
  for (const h of ['createCombat', 'deleteCombat', 'combatStart']) Hooks.on(h, () => renderPanel());

  Hooks.on('updateCombat', (combat, changed, options) => {
    renderPanel();
    if (!('round' in (changed ?? {})) || options?.direction === -1 || !isActiveGM()) return;
    const scene = combat.scene ?? canvas?.scene;
    const st = shiftState(scene);
    if (!st || !autoOn(st)) return;
    const round = changed.round, every = st.everyRounds;
    if (round <= 1 || (round - 1) % every !== 0) return;
    shiftLabyrinth({ scene });
  });

  /**
   * Generates a maze and creates a Scene. `values` uses the dialog's field names
   * (see core.DEFAULT_VALUES); anything omitted falls back to the defaults.
   */
  async function createMazeScene(values = {}) {
    if (!game.user?.isGM) throw new Error('only a GM can generate scenes');
    const grid = systemGrid();
    const cfg = MG.cfgFromValues({
      gridDistance: grid.distance, gridUnits: grid.units,
      imageFolder: game.settings.get(MODULE_ID, 'imageFolder') || 'maze-maps',
      seed: MG.randomSeed(),
      ...values,
      version: versionKey(),
    });
    const phases = MG.buildPhases(cfg);
    const built = phases[0];
    if (built.tooBig) throw new Error(`map would be ${built.L.width}×${built.L.height}px, too large for a browser canvas`);
    const shifting = phases.length > 1;

    const FP = filePicker();
    const source = uploadSource();
    await ensureDirectory(FP, source, cfg.imageFolder);
    const images = [];
    for (let i = 0; i < phases.length; i++) {
      const p = phases[i];
      ui.notifications.info(`${TITLE}: painting "${cfg.name}"${shifting ? ` (layout ${i + 1} of ${phases.length})` : ''}…`);
      const canvasEl = document.createElement('canvas');
      MG.renderMap(canvasEl, p.maze, p.L, p.segs, p.lights, cfg, cfg.seed);
      const { blob, ext } = await canvasToBlob(canvasEl);
      canvasEl.width = canvasEl.height = 0; // free memory
      const fileName = `${MG.slug(cfg.name)}-${MG.slug(cfg.seed)}${shifting ? `-p${i + 1}` : ''}.${ext}`;
      const file = new File([blob], fileName, { type: blob.type });
      const res = await FP.upload(source, cfg.imageFolder, file, {}, { notify: false });
      if (!res || res.status === 'error') throw new Error(`image upload failed${res?.message ? ': ' + res.message : ''}`);
      images.push(res.path ?? (cfg.imageFolder ? `${cfg.imageFolder}/${fileName}` : fileName));
    }
    const imagePath = images[0];

    const data = MG.sceneData(built, imagePath);
    delete data._stats;
    for (const d of data.drawings) d.author = game.user.id;
    const wantTokens = values.placeTokens === undefined ? true : values.placeTokens === true || values.placeTokens === 'on';
    if (wantTokens) data.tokens = await partyTokens(built);
    if (shifting) {
      data.tiles = [mapTile(built.L, imagePath)];
      const { enabled, phases: _n, ...opts } = cfg.shifting;
      data.flags[MODULE_ID].shifting = {
        ...opts,
        auto: opts.everyRounds > 0,
        everyRounds: opts.everyRounds || 2,
        current: 0,
        ...packPhases(phases.map((p, i) => MG.sceneData(p, images[i])), images),
      };
    }
    const scene = await Scene.create(data);
    if (!scene) throw new Error('scene creation was cancelled');

    try {
      const thumb = await scene.createThumbnail({ img: imagePath });
      if (thumb?.thumb) await scene.update({ thumb: thumb.thumb });
    } catch (e) {
      console.warn(`${MODULE_ID} | thumbnail failed`, e);
    }
    const open = values.openScene === undefined ? true : values.openScene === true || values.openScene === 'on';
    if (open) await scene.view();
    ui.notifications.info(
      `${TITLE}: created "${scene.name}" with ${data.walls.length} walls and ${data.lights.length} lights` +
        (shifting ? ` (${phases.length} shifting layouts)` : '') +
        (data.tokens.length ? `, and placed ${data.tokens.length} player token${data.tokens.length === 1 ? '' : 's'} at the entrance.` : '.')
    );
    return scene;
  }
})();
