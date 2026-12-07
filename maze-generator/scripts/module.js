/* Foundry VTT integration: sidebar button, generator dialog with live preview,
 * image upload and scene creation. Works on Foundry v11, v12 and v13.
 *
 * Macro API:
 *   const api = game.modules.get('maze-generator').api;
 *   api.open();                                   // show the dialog
 *   await api.createScene({ cols: 20, rows: 20, theme: 'hedge', seed: 'abc' }); // no dialog
 */
(() => {
  const MG = window.MazeGen;
  const MODULE_ID = 'maze-generator';
  const TITLE = 'Maze Generator';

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
    game.settings.register(MODULE_ID, 'presets', {
      scope: 'world', config: false, type: Object, default: {},
    });
  });

  const savedPresets = () => ({ ...(game.settings.get(MODULE_ID, 'presets') ?? {}) });

  Hooks.once('ready', () => {
    const mod = game.modules.get(MODULE_ID);
    if (mod) mod.api = { open: openGenerator, createScene: createMazeScene, MazeGen: MG };
  });

  // ---------------------------------------------------------------- sidebar button
  Hooks.on('renderSceneDirectory', (app, html) => {
    if (!game.user?.isGM) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector('.maze-generator-open')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'maze-generator-open';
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
      const built = MG.buildAll(cfg);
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
        `${s.doors.filter((d) => d.kind === 'door').length} doors · ${s.doors.filter((d) => d.kind === 'secret').length} secret · ${built.lights.length} lights`;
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
      if (!n || ['name', 'imageFolder', 'gridUnits', 'includeSolution', 'openScene', 'placeTokens'].includes(n)) return;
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
    form.addEventListener('change', (ev) => { if (ev.target.matches('.mg-ov-walls, .mg-ov-solution')) draw(); });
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
      wrapper.className = 'maze-generator-form';
      wrapper.innerHTML = content;
      return DialogV2.wait({
        window: { title: TITLE, icon: 'fas fa-dungeon', resizable: true },
        position: { width: 900, height: 'auto' },
        classes: ['maze-generator-dialog'],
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
          content: `<form class="maze-generator-form">${content}</form>`,
          buttons: {
            create: { icon: '<i class="fas fa-dungeon"></i>', label: 'Create Scene', callback: (html) => resolve(MG.readForm(html[0].querySelector('form'))) },
            cancel: { icon: '<i class="fas fa-times"></i>', label: 'Cancel', callback: () => resolve(null) },
          },
          default: 'create',
          render: (html) => wireDialog(html[0]),
          close: () => resolve(null),
        },
        { width: 900, classes: ['dialog', 'maze-generator-dialog'], resizable: true }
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

  /**
   * Generates a maze and creates a Scene. `values` uses the dialog's field names
   * (see MazeGen.DEFAULT_VALUES); anything omitted falls back to the defaults.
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
    const built = MG.buildAll(cfg);
    if (built.tooBig) throw new Error(`map would be ${built.L.width}×${built.L.height}px, too large for a browser canvas`);

    ui.notifications.info(`${TITLE}: painting "${cfg.name}"…`);
    const canvasEl = document.createElement('canvas');
    MG.renderMap(canvasEl, built.maze, built.L, built.segs, built.lights, cfg, cfg.seed);
    const { blob, ext } = await canvasToBlob(canvasEl);
    canvasEl.width = canvasEl.height = 0; // free memory

    const fileName = `${MG.slug(cfg.name)}-${MG.slug(cfg.seed)}.${ext}`;
    const file = new File([blob], fileName, { type: blob.type });
    const FP = filePicker();
    const source = uploadSource();
    await ensureDirectory(FP, source, cfg.imageFolder);
    const res = await FP.upload(source, cfg.imageFolder, file, {}, { notify: false });
    if (!res || res.status === 'error') throw new Error(`image upload failed${res?.message ? ': ' + res.message : ''}`);
    const imagePath = res.path ?? (cfg.imageFolder ? `${cfg.imageFolder}/${fileName}` : fileName);

    const data = MG.sceneData(built, imagePath);
    delete data._stats;
    for (const d of data.drawings) d.author = game.user.id;
    const wantTokens = values.placeTokens === undefined ? true : values.placeTokens === true || values.placeTokens === 'on';
    if (wantTokens) data.tokens = await partyTokens(built);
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
        (data.tokens.length ? `, and placed ${data.tokens.length} player token${data.tokens.length === 1 ? '' : 's'} at the entrance.` : '.')
    );
    return scene;
  }
})();
