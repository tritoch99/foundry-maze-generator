/* Converts a maze into pixel-space geometry: layout, merged wall segments, doors,
 * and light placements. Shared by the renderer and the exporters.
 */
(function () {
  const MG = (window.ShiftingLabyrinths = window.ShiftingLabyrinths || {});
  const { DR, DC } = MG;

  MG.computeLayout = function (maze, cfg) {
    const g = cfg.gridPx;
    const cp = cfg.cellSquares * g;
    const m = cfg.margin * g;
    return {
      g, cp, m,
      width: m * 2 + maze.cols * cp,
      height: m * 2 + maze.rows * cp,
      wallPx: Math.max(4, Math.round(g * cfg.wallThickness)),
      cellX: (c) => m + c * cp,
      cellY: (r) => m + r * cp,
      cellCenter: (r, c) => [m + c * cp + cp / 2, m + r * cp + cp / 2],
    };
  };

  function edgeCoords(key, L) {
    const [t, rs, cs] = key.split(':');
    const r = +rs, c = +cs;
    if (t === 'h') return [L.cellX(c), L.cellY(r), L.cellX(c + 1), L.cellY(r)];
    return [L.cellX(c), L.cellY(r), L.cellX(c), L.cellY(r + 1)];
  }
  MG.edgeCoords = edgeCoords;

  /** Returns {walls:[{x1,y1,x2,y2}], doors:[{x1,y1,x2,y2,kind,locked,horizontal}]}
   *  Plain walls are merged into maximal straight runs. */
  MG.computeSegments = function (maze, L) {
    const walls = [];
    // Horizontal runs
    for (let r = 0; r <= maze.rows; r++) {
      let start = -1;
      for (let c = 0; c <= maze.cols; c++) {
        const on = c < maze.cols && maze.h[r * maze.cols + c] === 1;
        if (on && start < 0) start = c;
        if (!on && start >= 0) {
          walls.push({ x1: L.cellX(start), y1: L.cellY(r), x2: L.cellX(c), y2: L.cellY(r) });
          start = -1;
        }
      }
    }
    // Vertical runs
    for (let c = 0; c <= maze.cols; c++) {
      let start = -1;
      for (let r = 0; r <= maze.rows; r++) {
        const on = r < maze.rows && maze.v[r * (maze.cols + 1) + c] === 1;
        if (on && start < 0) start = r;
        if (!on && start >= 0) {
          walls.push({ x1: L.cellX(c), y1: L.cellY(start), x2: L.cellX(c), y2: L.cellY(r) });
          start = -1;
        }
      }
    }
    const doors = [];
    for (const [key, d] of maze.doors) {
      const [x1, y1, x2, y2] = edgeCoords(key, L);
      doors.push({ x1, y1, x2, y2, kind: d.kind, locked: d.locked, horizontal: y1 === y2, key });
    }
    return { walls, doors };
  };

  /** Up to `count` grid squares (top-left pixel corners) nearest the entrance, walking outward
   *  through open passages only, so every square is reachable from the entrance. */
  MG.startSquares = function (maze, L, count) {
    const start = maze.entrance ?? { r: 0, c: 0 };
    const { dist } = maze.bfs(start.r, start.c);
    const cells = [];
    for (let i = 0; i < dist.length; i++) if (dist[i] >= 0) cells.push([dist[i], i]);
    cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = [];
    const per = L.cp / L.g; // squares per cell side
    for (const [, i] of cells) {
      const r = Math.floor(i / maze.cols), c = i % maze.cols;
      for (let dy = 0; dy < per && out.length < count; dy++)
        for (let dx = 0; dx < per && out.length < count; dx++)
          out.push([L.cellX(c) + dx * L.g, L.cellY(r) + dy * L.g]);
      if (out.length >= count) break;
    }
    return out;
  };

  // ---------- Lighting ----------
  MG.LIGHT_PRESETS = {
    torch:   { label: 'Torches (warm, flicker)', color: '#ff9b3d', anim: 'torch', speed: 3, intensity: 4, alpha: 0.45 },
    candle:  { label: 'Candles (soft, gentle)', color: '#ffc477', anim: 'flame', speed: 2, intensity: 2, alpha: 0.35 },
    magic:   { label: 'Arcane braziers (blue pulse)', color: '#6fa8ff', anim: 'pulse', speed: 2, intensity: 3, alpha: 0.5 },
    eerie:   { label: 'Eerie wisps (green ghostly)', color: '#7dff8a', anim: 'ghost', speed: 2, intensity: 4, alpha: 0.45 },
    hellfire:{ label: 'Hellfire (red flame)', color: '#ff4a1f', anim: 'flame', speed: 4, intensity: 6, alpha: 0.55 },
    lantern: { label: 'Lanterns (steady white)', color: '#fff1d6', anim: '', speed: 0, intensity: 0, alpha: 0.3 },
  };

  /**
   * lightCfg: {preset, spacing (cells, 0=none), dim, bright (distance units),
   *   roomLights, roomColor, entranceLights, deadEndGlow (0..1), gridDistance}
   * Returns [{x,y,dim,bright,color,alpha,anim:{type,speed,intensity},kind,wall:{x,y,dir}|null}]
   */
  MG.placeLights = function (maze, L, cfg, lc, seed, opts = {}) {
    // opts.base: the previous phase's lights (shifting labyrinth). Non-torch lights are kept as
    // they are, torches whose wall still stands are kept, and only displaced torches are re-placed.
    const base = opts.base || null;
    const rng = MG.makeRng(seed + '-lights' + (base ? `-p${opts.phase || 0}` : ''));
    const lights = [];
    const preset = MG.LIGHT_PRESETS[lc.preset] || MG.LIGHT_PRESETS.torch;
    const mk = (x, y, o) => ({
      x: Math.round(x), y: Math.round(y),
      dim: o.dim, bright: o.bright,
      color: o.color || preset.color,
      alpha: o.alpha ?? preset.alpha,
      anim: o.anim || { type: preset.anim, speed: preset.speed, intensity: preset.intensity },
      kind: o.kind, wall: o.wall || null, cell: o.cell || null,
    });
    const placeTorches = (lights, placed) => {
      const cells = [];
      for (let r = 0; r < maze.rows; r++) for (let c = 0; c < maze.cols; c++) if (!(lc.roomLights && inRoom(r, c))) cells.push([r, c]);
      rng.shuffle(cells);
      const minD2 = lc.spacing * lc.spacing;
      for (const [r, c] of cells) {
        if (placed.some(([pr, pc]) => (pr - r) ** 2 + (pc - c) ** 2 < minD2)) continue;
        const sides = [0, 1, 2, 3].filter((d) => maze.hasWall(r, c, d) && !maze.doors.has(maze.edgeKey(r, c, d)));
        if (!sides.length) continue;
        const d = rng.pick(sides);
        const [cx, cy] = L.cellCenter(r, c);
        // Mount on the wall face; the light sits slightly in front of it so walls don't clip it.
        const wallX = cx + DC[d] * (L.cp / 2), wallY = cy + DR[d] * (L.cp / 2);
        const inset = L.wallPx / 2 + L.g * 0.3;
        const lx = wallX - DC[d] * inset, ly = wallY - DR[d] * inset;
        placed.push([r, c]);
        lights.push(mk(lx, ly, { dim: lc.dim, bright: lc.bright, kind: 'torch', wall: { x: wallX, y: wallY, dir: d }, cell: { r, c, d } }));
      }
    };
    const inRoom = (r, c) => maze.roomOf[maze.idx(r, c)] >= 0;

    if (base) {
      const lights = base.filter((l) => l.kind !== 'torch').map((l) => ({ ...l }));
      const placed = [];
      for (const t of base.filter((l) => l.kind === 'torch')) {
        const { r, c, d } = t.cell;
        if (maze.hasWall(r, c, d) && !maze.doors.has(maze.edgeKey(r, c, d))) {
          lights.push({ ...t });
          placed.push([r, c]);
        }
      }
      if (lc.spacing > 0) placeTorches(lights, placed);
      return lights;
    }

    if (lc.roomLights) {
      for (const rm of maze.rooms) {
        const x = L.cellX(rm.x) + (rm.w * L.cp) / 2, y = L.cellY(rm.y) + (rm.h * L.cp) / 2;
        const radSq = (Math.max(rm.w, rm.h) * cfg.cellSquares) / 2 + 2;
        const dim = Math.round(radSq * lc.gridDistance);
        lights.push(mk(x, y, {
          dim, bright: Math.round(dim / 2), kind: 'room',
          color: lc.roomColor || preset.color,
          anim: { type: preset.anim === 'torch' ? 'flame' : preset.anim, speed: 2, intensity: 3 },
        }));
      }
    }

    if (lc.entranceLights) {
      for (const e of [maze.entrance, maze.exit]) {
        if (!e) continue;
        const [x, y] = L.cellCenter(e.r, e.c);
        lights.push(mk(x, y, { dim: lc.dim, bright: lc.bright, kind: e === maze.entrance ? 'entrance' : 'exit' }));
      }
    }

    if (lc.spacing > 0) placeTorches(lights, []);

    if (lc.deadEndGlow > 0) {
      for (let r = 0; r < maze.rows; r++)
        for (let c = 0; c < maze.cols; c++) {
          if (!maze.isDeadEnd(r, c) || !rng.chance(lc.deadEndGlow)) continue;
          const isEnd = [maze.entrance, maze.exit].some((e) => e && e.r === r && e.c === c);
          if (isEnd) continue;
          const [x, y] = L.cellCenter(r, c);
          lights.push(mk(x, y, {
            dim: Math.round(lc.gridDistance * 2), bright: Math.round(lc.gridDistance * 0.5),
            color: '#ffd84a', alpha: 0.5, kind: 'glow',
            anim: { type: 'sunburst', speed: 2, intensity: 3 },
          }));
        }
    }
    return lights;
  };
})();
