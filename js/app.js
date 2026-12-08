/* UI glue: reads the form, regenerates, previews and exports. */
(function () {
  const MG = window.ShiftingLabyrinths;
  const $ = (id) => document.getElementById(id);
  const form = $('controls');
  const mapCanvas = $('map');
  const overlay = $('overlay');
  const viewport = $('viewport');

  let state = null; // {cfg, maze, L, segs, lights}
  let zoomMode = 'fit';

  // ---------- populate selects ----------
  const fill = (name, entries) => {
    const sel = form.elements[name];
    for (const [k, v] of Object.entries(entries)) sel.add(new Option(v.label, k));
  };
  fill('algorithm', MG.ALGORITHMS);
  fill('theme', MG.THEMES);
  fill('lightPreset', MG.LIGHT_PRESETS);

  const randomSeed = MG.randomSeed;
  form.elements.seed.value = randomSeed();

  // ---------- read config ----------
  const readCfg = () => MG.cfgFromValues(MG.readForm(form));

  function updateLabels() {
    const e = form.elements;
    const show = (n, txt) => { const el = form.querySelector(`.val[data-for="${n}"]`); if (el) el.textContent = txt; };
    show('braid', e.braid.value + '%');
    show('corridorDoors', e.corridorDoors.value + '%');
    show('secretChance', e.secretChance.value + '%');
    show('lockedChance', e.lockedChance.value + '%');
    show('wallThickness', (e.wallThickness.value / 100).toFixed(2) + ' sq');
    show('darkness', (e.darkness.value / 100).toFixed(2));
    show('deadEndGlow', e.deadEndGlow.value + '%');
  }

  // ---------- generate ----------
  function generate() {
    const cfg = readCfg();
    const warn = [];
    const built = MG.buildAll(cfg);
    const { maze, L, segs, lights } = built;
    if (built.tooBig) {
      $('warn').textContent = `Map would be ${L.width}×${L.height}px — too large for a browser canvas. Reduce size, corridor width or pixels per square.`;
      return;
    }
    if (L.width > 11000 || L.height > 11000)
      warn.push(`Image is ${L.width}×${L.height}px; the Universal Battlemap Importer downsizes maps over 11000px, and very large backgrounds can be slow in Foundry.`);
    MG.renderMap(mapCanvas, maze, L, segs, lights, cfg, cfg.seed);
    state = { cfg, maze, L, segs, lights };
    $('warn').textContent = warn.join(' ');
    $('stats').textContent =
      `${L.width}×${L.height}px · ${maze.cols * cfg.cellSquares + 2 * cfg.margin}×${maze.rows * cfg.cellSquares + 2 * cfg.margin} squares · ` +
      `${segs.walls.length} walls · ${segs.doors.filter((d) => d.kind === 'door').length} doors · ` +
      `${segs.doors.filter((d) => d.kind === 'secret').length} secret · ${lights.length} lights`;
    applyZoom();
  }

  let timer = 0;
  function schedule() {
    updateLabels();
    clearTimeout(timer);
    document.body.classList.add('busy');
    timer = setTimeout(() => {
      try { generate(); } catch (err) { console.error(err); $('warn').textContent = 'Error: ' + err.message; }
      document.body.classList.remove('busy');
    }, 200);
  }

  // ---------- preview / overlay ----------
  function applyZoom() {
    if (!state) return;
    const { L } = state;
    let s = 1;
    if (zoomMode === 'fit') {
      const vw = viewport.clientWidth - 32, vh = viewport.clientHeight - 32;
      s = Math.min(vw / L.width, vh / L.height, 1);
    }
    const w = Math.round(L.width * s), h = Math.round(L.height * s);
    for (const c of [mapCanvas, overlay]) { c.style.width = w + 'px'; c.style.height = h + 'px'; }
    const dpr = window.devicePixelRatio || 1;
    overlay.width = Math.min(Math.round(w * dpr), L.width);
    overlay.height = Math.min(Math.round(h * dpr), L.height);
    drawOverlay();
  }

  function raycastPolygon(lx, ly, R, segs) {
    const near = segs.filter((s) => {
      const minX = Math.min(s.x1, s.x2) - R, maxX = Math.max(s.x1, s.x2) + R;
      const minY = Math.min(s.y1, s.y2) - R, maxY = Math.max(s.y1, s.y2) + R;
      return lx >= minX && lx <= maxX && ly >= minY && ly <= maxY;
    });
    const angles = [];
    for (let i = 0; i < 64; i++) angles.push((i / 64) * Math.PI * 2 - Math.PI);
    for (const s of near)
      for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]]) {
        const a = Math.atan2(y - ly, x - lx);
        angles.push(a - 1e-4, a, a + 1e-4);
      }
    angles.sort((a, b) => a - b);
    const pts = [];
    for (const a of angles) {
      const dx = Math.cos(a), dy = Math.sin(a);
      let best = R;
      for (const s of near) {
        const sx = s.x2 - s.x1, sy = s.y2 - s.y1;
        const den = dx * sy - dy * sx;
        if (Math.abs(den) < 1e-9) continue;
        const qx = s.x1 - lx, qy = s.y1 - ly;
        const t = (qx * sy - qy * sx) / den;
        const u = (qx * dy - qy * dx) / den;
        if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
      }
      pts.push([lx + dx * best, ly + dy * best]);
    }
    return pts;
  }

  function drawOverlay() {
    if (!state) return;
    const { L, segs, lights, maze, cfg } = state;
    const ctx = overlay.getContext('2d');
    const s = overlay.width / L.width;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    const px = (dist) => (dist / cfg.gridDistance) * L.g;
    const occluders = segs.walls.concat(segs.doors);

    if ($('ovDark').checked) {
      const dark = cfg.globalLight ? 0 : cfg.darkness;
      const off = document.createElement('canvas');
      off.width = overlay.width; off.height = overlay.height;
      const o = off.getContext('2d');
      o.setTransform(s, 0, 0, s, 0, 0);
      o.fillStyle = `rgba(4,6,14,${0.92 * dark})`;
      o.fillRect(0, 0, L.width, L.height);
      o.globalCompositeOperation = 'destination-out';
      const polys = [];
      for (const l of lights) {
        const R = px(l.dim);
        if (R <= 0) continue;
        const poly = raycastPolygon(l.x, l.y, R, occluders);
        polys.push([l, poly, R]);
        o.save();
        o.beginPath();
        poly.forEach(([x, y], i) => (i ? o.lineTo(x, y) : o.moveTo(x, y)));
        o.closePath();
        o.clip();
        const g = o.createRadialGradient(l.x, l.y, 0, l.x, l.y, R);
        const b = Math.min(0.99, px(l.bright) / R);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(b, 'rgba(0,0,0,0.9)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        o.fillStyle = g;
        o.fillRect(l.x - R, l.y - R, R * 2, R * 2);
        o.restore();
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(off, 0, 0);
      ctx.restore();
      // Coloured tint of each light
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const [l, poly, R] of polys) {
        ctx.save();
        ctx.beginPath();
        poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.clip();
        const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, R);
        g.addColorStop(0, l.color + '66');
        g.addColorStop(1, l.color + '00');
        ctx.fillStyle = g;
        ctx.fillRect(l.x - R, l.y - R, R * 2, R * 2);
        ctx.restore();
      }
      ctx.restore();
    }

    const lw = Math.max(2 / s, L.g * 0.04);
    if ($('ovWalls').checked) {
      ctx.lineCap = 'round';
      ctx.lineWidth = lw;
      ctx.strokeStyle = '#ff3b3b';
      ctx.beginPath();
      for (const w of segs.walls) { ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); }
      ctx.stroke();
      for (const d of segs.doors) {
        ctx.strokeStyle = d.kind === 'secret' ? '#c86bff' : d.locked ? '#ffd23b' : '#3bb0ff';
        ctx.lineWidth = lw * 1.6;
        ctx.beginPath(); ctx.moveTo(d.x1, d.y1); ctx.lineTo(d.x2, d.y2); ctx.stroke();
      }
      ctx.fillStyle = '#ff3b3b';
      for (const w of segs.walls)
        for (const [x, y] of [[w.x1, w.y1], [w.x2, w.y2]]) { ctx.beginPath(); ctx.arc(x, y, lw * 1.2, 0, 7); ctx.fill(); }
    }

    if ($('ovLights').checked) {
      for (const l of lights) {
        ctx.strokeStyle = l.color;
        ctx.lineWidth = lw * 0.8;
        ctx.setLineDash([lw * 3, lw * 2]);
        ctx.beginPath(); ctx.arc(l.x, l.y, px(l.dim), 0, 7); ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(l.x, l.y, px(l.bright), 0, 7); ctx.stroke();
        ctx.fillStyle = l.color;
        ctx.beginPath(); ctx.arc(l.x, l.y, lw * 2.5, 0, 7); ctx.fill();
        ctx.strokeStyle = '#000'; ctx.lineWidth = lw * 0.5; ctx.stroke();
      }
    }

    if ($('ovSolution').checked && maze.solution.length > 1) {
      ctx.strokeStyle = 'rgba(255,51,102,0.85)';
      ctx.lineWidth = Math.max(3 / s, L.g * 0.1);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.beginPath();
      maze.solution.forEach(([r, c], i) => { const [x, y] = L.cellCenter(r, c); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    }
  }

  // ---------- export ----------
  const slug = MG.slug;

  function canvasBlob() {
    return new Promise((res) =>
      mapCanvas.toBlob((b) => {
        if (b && b.type === 'image/webp') return res({ blob: b, ext: 'webp' });
        mapCanvas.toBlob((p) => res({ blob: p, ext: 'png' }), 'image/png');
      }, 'image/webp', 0.9)
    );
  }

  function download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  function sceneFor(ext) {
    const { cfg } = state;
    const base = `${slug(cfg.name)}-${slug(cfg.seed)}`;
    const imageName = `${base}.${ext}`;
    const imagePath = cfg.imageFolder ? `${cfg.imageFolder}/${imageName}` : imageName;
    const scene = MG.sceneData(state, imagePath);
    return { base, imageName, imagePath, scene };
  }

  function readme(info) {
    const { cfg } = state;
    return [
      `${cfg.name} — generated by Shifting Labyrinths (seed: ${cfg.seed})`,
      '',
      'HOW TO IMPORT INTO FOUNDRY VTT',
      '',
      `1. Upload ${info.imageName} into your Foundry Data folder at:`,
      `     ${info.imagePath}`,
      `   (Foundry: Tile/Scene background File Picker -> "Data" -> create folder "${cfg.imageFolder || '(root)'}" -> Upload.`,
      `    Or copy it directly into <FoundryData>/Data/${cfg.imageFolder ? cfg.imageFolder + '/' : ''}.)`,
      '2. In the Scenes sidebar, click "Create Scene", give it any name, and close the config window.',
      '3. Right-click the new scene in the sidebar -> "Import Data" -> choose',
      `     ${info.base}.json`,
      '   and confirm. Walls, doors, lights and lighting settings are all included.',
      '4. Open the scene. If the background is missing, the image path above does not match',
      '   where you uploaded it: edit Scene Configuration -> Background Image.',
      '',
      'Secret doors are set up as Foundry secret doors (only GMs see them).',
      'Locked doors are set to the Locked state.',
      cfg.includeSolution ? 'A hidden GM-only drawing shows the solution path (Drawing tools layer).' : '',
    ].join('\r\n');
  }

  async function exportZip() {
    if (!state) return;
    const { blob, ext } = await canvasBlob();
    const info = sceneFor(ext);
    const enc = new TextEncoder();
    const zip = MG.makeZip([
      { name: info.imageName, data: new Uint8Array(await blob.arrayBuffer()) },
      { name: `${info.base}.json`, data: enc.encode(JSON.stringify(info.scene, null, 2)) },
      { name: 'HOW-TO-IMPORT.txt', data: enc.encode(readme(info)) },
    ]);
    download(zip, `${info.base}-foundry.zip`);
  }

  async function exportUvtt() {
    if (!state) return;
    const { cfg, maze, L, segs, lights } = state;
    const { blob } = await canvasBlob();
    const b64 = await new Promise((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(',')[1]);
      fr.readAsDataURL(blob);
    });
    const data = MG.buildUVTT(maze, L, segs, lights, b64, { globalLight: cfg.globalLight, gridDistance: cfg.gridDistance });
    download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `${slug(cfg.name)}-${slug(cfg.seed)}.dd2vtt`);
  }

  async function exportImage() {
    if (!state) return;
    const { blob, ext } = await canvasBlob();
    download(blob, sceneFor(ext).imageName);
  }

  async function exportJson() {
    if (!state) return;
    const { ext } = await canvasBlob();
    const info = sceneFor(ext);
    download(new Blob([JSON.stringify(info.scene, null, 2)], { type: 'application/json' }), `${info.base}.json`);
  }

  // ---------- presets (saved ones live in this browser's localStorage) ----------
  const PRESET_STORE = 'shifting-labyrinths-presets';
  // Bring over presets saved under the old "Maze Generator" name.
  if (localStorage.getItem(PRESET_STORE) === null && localStorage.getItem('maze-generator-presets') !== null) {
    localStorage.setItem(PRESET_STORE, localStorage.getItem('maze-generator-presets'));
  }
  const presetSel = $('presetSelect'), presetName = $('presetName');
  const savedPresets = () => { try { return JSON.parse(localStorage.getItem(PRESET_STORE)) || {}; } catch { return {}; } };
  const refreshPresets = (key = '') => { presetSel.innerHTML = MG.presetOptionsHTML(savedPresets()); presetSel.value = key; };
  presetSel.addEventListener('change', () => {
    const values = MG.presetByKey(presetSel.value, savedPresets());
    if (!values) return;
    MG.writeForm(form, MG.applyPreset(MG.readForm(form), values));
    if (presetSel.value.startsWith('saved:')) presetName.value = presetSel.value.slice(6);
    schedule();
  });
  const savePreset = () => {
    const name = presetName.value.trim();
    if (!name) { presetName.focus(); return; }
    const all = savedPresets();
    all[name] = MG.presetValues(MG.readForm(form));
    localStorage.setItem(PRESET_STORE, JSON.stringify(all));
    refreshPresets(`saved:${name}`);
  };
  $('presetSave').addEventListener('click', savePreset);
  presetName.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); savePreset(); } });
  $('presetDelete').addEventListener('click', () => {
    if (!presetSel.value.startsWith('saved:')) return;
    const all = savedPresets();
    delete all[presetSel.value.slice(6)];
    localStorage.setItem(PRESET_STORE, JSON.stringify(all));
    refreshPresets();
  });
  refreshPresets();

  // ---------- wiring ----------
  const AMBIENT = MG.AMBIENT;
  form.addEventListener('input', (ev) => {
    const n = ev.target.name;
    if (!n) return; // preset controls handle themselves
    if (n === 'ambient' && AMBIENT[ev.target.value]) {
      const [d, gl] = AMBIENT[ev.target.value];
      form.elements.darkness.value = d;
      form.elements.globalLight.checked = gl;
    } else if (n === 'darkness' || n === 'globalLight') {
      form.elements.ambient.value = 'custom';
    }
    if (n === 'name' || n === 'version' || n === 'imageFolder' || n === 'gridUnits' || n === 'includeSolution') {
      if (state) state.cfg = readCfg();
      return;
    }
    schedule();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('reroll').addEventListener('click', () => { form.elements.seed.value = randomSeed(); schedule(); });
  for (const id of ['ovWalls', 'ovLights', 'ovSolution', 'ovDark']) $(id).addEventListener('change', drawOverlay);
  $('zoomFit').addEventListener('click', () => { zoomMode = 'fit'; applyZoom(); });
  $('zoom100').addEventListener('click', () => { zoomMode = '100'; applyZoom(); });
  window.addEventListener('resize', () => zoomMode === 'fit' && applyZoom());
  $('dlZip').addEventListener('click', exportZip);
  $('dlUvtt').addEventListener('click', exportUvtt);
  $('dlImage').addEventListener('click', exportImage);
  $('dlJson').addEventListener('click', exportJson);

  // Expose for debugging/tests
  window.MazeApp = { generate, readCfg, get state() { return state; }, sceneFor, canvasBlob };

  updateLabels();
  generate();
})();
