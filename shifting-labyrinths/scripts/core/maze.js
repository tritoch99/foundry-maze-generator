/* Maze generation: grid of cells with thin walls on cell edges.
 * Pure logic, no DOM. Exposes window.ShiftingLabyrinths.{makeRng, generateMaze, ...}
 */
(function () {
  const MG = (window.ShiftingLabyrinths = window.ShiftingLabyrinths || {});

  // ---------- Seeded RNG ----------
  MG.makeRng = function (seed) {
    const s = String(seed);
    let h = 1779033703 ^ s.length;
    for (let i = 0; i < s.length; i++) {
      h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    let a = h >>> 0;
    const rng = () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    rng.int = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
    rng.range = (lo, hi) => lo + rng() * (hi - lo);
    rng.pick = (arr) => arr[Math.floor(rng() * arr.length)];
    rng.chance = (p) => rng() < p;
    rng.shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };
    return rng;
  };

  // Directions: 0=N 1=E 2=S 3=W
  const DR = [-1, 0, 1, 0];
  const DC = [0, 1, 0, -1];
  MG.DR = DR;
  MG.DC = DC;

  class Maze {
    constructor(cols, rows) {
      this.cols = cols;
      this.rows = rows;
      // h[r*cols+c]: wall on TOP edge of cell (r,c); r in 0..rows
      this.h = new Uint8Array((rows + 1) * cols).fill(1);
      // v[r*(cols+1)+c]: wall on LEFT edge of cell (r,c); c in 0..cols
      this.v = new Uint8Array(rows * (cols + 1)).fill(1);
      this.roomOf = new Int16Array(rows * cols).fill(-1);
      this.rooms = [];
      this.doors = new Map(); // edgeKey -> {kind:'door'|'secret', locked:bool}
      this.entrance = null;
      this.exit = null;
      this.solution = [];
    }
    inBounds(r, c) {
      return r >= 0 && c >= 0 && r < this.rows && c < this.cols;
    }
    idx(r, c) {
      return r * this.cols + c;
    }
    // Returns [array, index, key] for the edge on side `dir` of cell (r,c)
    edge(r, c, dir) {
      switch (dir) {
        case 0: return ['h', r * this.cols + c, `h:${r}:${c}`];
        case 2: return ['h', (r + 1) * this.cols + c, `h:${r + 1}:${c}`];
        case 3: return ['v', r * (this.cols + 1) + c, `v:${r}:${c}`];
        case 1: return ['v', r * (this.cols + 1) + c + 1, `v:${r}:${c + 1}`];
      }
    }
    hasWall(r, c, dir) {
      const [a, i] = this.edge(r, c, dir);
      return this[a][i] === 1;
    }
    setWall(r, c, dir, val) {
      const [a, i] = this.edge(r, c, dir);
      this[a][i] = val ? 1 : 0;
    }
    edgeKey(r, c, dir) {
      return this.edge(r, c, dir)[2];
    }
    wallCount(r, c) {
      let n = 0;
      for (let d = 0; d < 4; d++) n += this.hasWall(r, c, d) ? 1 : 0;
      return n;
    }
    isDeadEnd(r, c) {
      return this.roomOf[this.idx(r, c)] < 0 && this.wallCount(r, c) === 3;
    }
    // Neighbours reachable through open edges
    openNeighbours(r, c) {
      const out = [];
      for (let d = 0; d < 4; d++) {
        const nr = r + DR[d], nc = c + DC[d];
        if (this.inBounds(nr, nc) && !this.hasWall(r, c, d)) out.push([nr, nc, d]);
      }
      return out;
    }
    bfs(sr, sc) {
      const dist = new Int32Array(this.rows * this.cols).fill(-1);
      const prev = new Int32Array(this.rows * this.cols).fill(-1);
      const q = [this.idx(sr, sc)];
      dist[q[0]] = 0;
      for (let qi = 0; qi < q.length; qi++) {
        const i = q[qi];
        const r = Math.floor(i / this.cols), c = i % this.cols;
        for (const [nr, nc] of this.openNeighbours(r, c)) {
          const j = this.idx(nr, nc);
          if (dist[j] < 0) {
            dist[j] = dist[i] + 1;
            prev[j] = i;
            q.push(j);
          }
        }
      }
      return { dist, prev };
    }
  }
  MG.Maze = Maze;

  // ---------- Carving algorithms ----------
  function carve(m, r, c, d) {
    m.setWall(r, c, d, 0);
  }

  function backtracker(m, rng) {
    const seen = new Uint8Array(m.rows * m.cols);
    const stack = [[rng.int(0, m.rows - 1), rng.int(0, m.cols - 1)]];
    seen[m.idx(...stack[0])] = 1;
    while (stack.length) {
      const [r, c] = stack[stack.length - 1];
      const opts = [];
      for (let d = 0; d < 4; d++) {
        const nr = r + DR[d], nc = c + DC[d];
        if (m.inBounds(nr, nc) && !seen[m.idx(nr, nc)]) opts.push(d);
      }
      if (!opts.length) { stack.pop(); continue; }
      const d = rng.pick(opts);
      const nr = r + DR[d], nc = c + DC[d];
      carve(m, r, c, d);
      seen[m.idx(nr, nc)] = 1;
      stack.push([nr, nc]);
    }
  }

  function prim(m, rng) {
    const seen = new Uint8Array(m.rows * m.cols);
    const frontier = [];
    const add = (r, c) => {
      seen[m.idx(r, c)] = 1;
      for (let d = 0; d < 4; d++) {
        const nr = r + DR[d], nc = c + DC[d];
        if (m.inBounds(nr, nc) && !seen[m.idx(nr, nc)]) frontier.push([r, c, d]);
      }
    };
    add(rng.int(0, m.rows - 1), rng.int(0, m.cols - 1));
    while (frontier.length) {
      const k = Math.floor(rng() * frontier.length);
      const [r, c, d] = frontier[k];
      frontier[k] = frontier[frontier.length - 1];
      frontier.pop();
      const nr = r + DR[d], nc = c + DC[d];
      if (seen[m.idx(nr, nc)]) continue;
      carve(m, r, c, d);
      add(nr, nc);
    }
  }

  function kruskal(m, rng) {
    const parent = new Int32Array(m.rows * m.cols).map((_, i) => i);
    const find = (x) => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
    const edges = [];
    for (let r = 0; r < m.rows; r++)
      for (let c = 0; c < m.cols; c++) {
        if (c + 1 < m.cols) edges.push([r, c, 1]);
        if (r + 1 < m.rows) edges.push([r, c, 2]);
      }
    rng.shuffle(edges);
    for (const [r, c, d] of edges) {
      const a = find(m.idx(r, c)), b = find(m.idx(r + DR[d], c + DC[d]));
      if (a !== b) { parent[a] = b; carve(m, r, c, d); }
    }
  }

  function growingTree(m, rng) {
    const seen = new Uint8Array(m.rows * m.cols);
    const list = [[rng.int(0, m.rows - 1), rng.int(0, m.cols - 1)]];
    seen[m.idx(...list[0])] = 1;
    while (list.length) {
      const k = rng.chance(0.5) ? list.length - 1 : Math.floor(rng() * list.length);
      const [r, c] = list[k];
      const opts = [];
      for (let d = 0; d < 4; d++) {
        const nr = r + DR[d], nc = c + DC[d];
        if (m.inBounds(nr, nc) && !seen[m.idx(nr, nc)]) opts.push(d);
      }
      if (!opts.length) { list.splice(k, 1); continue; }
      const d = rng.pick(opts);
      const nr = r + DR[d], nc = c + DC[d];
      carve(m, r, c, d);
      seen[m.idx(nr, nc)] = 1;
      list.push([nr, nc]);
    }
  }

  MG.ALGORITHMS = {
    backtracker: { label: 'Winding (long corridors)', fn: backtracker },
    growingTree: { label: 'Balanced (growing tree)', fn: growingTree },
    prim: { label: 'Branchy (many short dead ends)', fn: prim },
    kruskal: { label: 'Chaotic (Kruskal)', fn: kruskal },
  };

  // ---------- Post-processing ----------
  function placeRooms(m, rng, cfg) {
    const { count, minSize, maxSize } = cfg;
    for (let attempt = 0; attempt < count * 40 && m.rooms.length < count; attempt++) {
      const w = rng.int(minSize, maxSize), h = rng.int(minSize, maxSize);
      if (w >= m.cols - 1 || h >= m.rows - 1) continue;
      const x = rng.int(1, m.cols - w - 1), y = rng.int(1, m.rows - h - 1);
      let ok = true;
      for (const rm of m.rooms) {
        if (x < rm.x + rm.w + 1 && x + w + 1 > rm.x && y < rm.y + rm.h + 1 && y + h + 1 > rm.y) { ok = false; break; }
      }
      if (!ok) continue;
      const id = m.rooms.length;
      m.rooms.push({ id, x, y, w, h });
      for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) m.roomOf[m.idx(r, c)] = id;
    }
  }

  function connectedCount(m) {
    const { dist } = m.bfs(0, 0);
    let n = 0;
    for (let i = 0; i < dist.length; i++) if (dist[i] >= 0) n++;
    return n;
  }

  function openRooms(m, rng, minExits, maxExits) {
    for (const rm of m.rooms) {
      // Remove interior walls
      for (let r = rm.y; r < rm.y + rm.h; r++)
        for (let c = rm.x; c < rm.x + rm.w; c++) {
          if (c + 1 < rm.x + rm.w) m.setWall(r, c, 1, 0);
          if (r + 1 < rm.y + rm.h) m.setWall(r, c, 2, 0);
        }
      // Gather perimeter edges
      const perim = [];
      for (let r = rm.y; r < rm.y + rm.h; r++)
        for (let c = rm.x; c < rm.x + rm.w; c++)
          for (let d = 0; d < 4; d++) {
            const nr = r + DR[d], nc = c + DC[d];
            if (!m.inBounds(nr, nc) || m.roomOf[m.idx(nr, nc)] === rm.id) continue;
            perim.push([r, c, d]);
          }
      let open = perim.filter(([r, c, d]) => !m.hasWall(r, c, d)).length;
      rng.shuffle(perim);
      for (const [r, c, d] of perim) {
        if (open >= minExits) break;
        if (m.hasWall(r, c, d)) { m.setWall(r, c, d, 0); open++; }
      }
      rm.perim = perim;
    }
    // Close surplus exits, but only where that keeps every cell reachable.
    const total = m.rows * m.cols;
    for (const rm of m.rooms) {
      let openList = rm.perim.filter(([r, c, d]) => !m.hasWall(r, c, d));
      for (const [r, c, d] of rng.shuffle(openList.slice())) {
        if (openList.length <= maxExits) break;
        m.setWall(r, c, d, 1);
        if (connectedCount(m) < total) m.setWall(r, c, d, 0);
        else openList = openList.filter((e) => !(e[0] === r && e[1] === c && e[2] === d));
      }
      rm.exits = openList;
      delete rm.perim;
    }
  }

  function braid(m, rng, p) {
    if (p <= 0) return;
    const cells = [];
    for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) cells.push([r, c]);
    rng.shuffle(cells);
    for (const [r, c] of cells) {
      if (!m.isDeadEnd(r, c) || !rng.chance(p)) continue;
      const opts = [];
      for (let d = 0; d < 4; d++) {
        const nr = r + DR[d], nc = c + DC[d];
        if (m.inBounds(nr, nc) && m.hasWall(r, c, d) && m.roomOf[m.idx(nr, nc)] < 0) opts.push([d, m.isDeadEnd(nr, nc)]);
      }
      if (!opts.length) continue;
      const pref = opts.filter((o) => o[1]);
      const [d] = rng.pick(pref.length ? pref : opts);
      m.setWall(r, c, d, 0);
    }
  }

  function placeEntrances(m, rng, mode) {
    if (mode === 'none') return;
    const border = [];
    for (let r = 0; r < m.rows; r++)
      for (let c = 0; c < m.cols; c++) {
        if (m.roomOf[m.idx(r, c)] >= 0) continue;
        const sides = [];
        if (r === 0) sides.push(0);
        if (c === m.cols - 1) sides.push(1);
        if (r === m.rows - 1) sides.push(2);
        if (c === 0) sides.push(3);
        if (sides.length) border.push([r, c, sides]);
      }
    if (!border.length) return;
    // Cross the maze along its longer axis: entrance on one wall, exit on the opposite wall,
    // at the point farthest (by walking distance) from the entrance.
    let inSide = m.cols >= m.rows ? 3 : 0; // west or north
    if (rng.chance(0.5)) inSide = (inSide + 2) % 4; // sometimes start from the east/south
    const outSide = (inSide + 2) % 4;
    const onSide = (side) => border.filter(([, , s]) => s.includes(side));
    const starts = onSide(inSide);
    const [er, ec, es] = rng.pick(starts.length ? starts : border);
    const { dist, prev } = m.bfs(er, ec);
    const ends = onSide(outSide).filter((b) => b[0] !== er || b[1] !== ec);
    let best = null, bestD = -1;
    for (const b of ends.length ? ends : border) {
      const d = dist[m.idx(b[0], b[1])];
      if (d > bestD) { bestD = d; best = b; }
    }
    const pickSide = (sides, pref) => (sides.includes(pref) ? pref : rng.pick(sides));
    m.entrance = { r: er, c: ec, dir: pickSide(es, inSide) };
    m.exit = { r: best[0], c: best[1], dir: pickSide(best[2], outSide) };
    if (mode === 'openings') {
      m.setWall(er, ec, m.entrance.dir, 0);
      m.setWall(best[0], best[1], m.exit.dir, 0);
    }
    // Solution path
    const path = [];
    for (let i = m.idx(best[0], best[1]); i >= 0; i = prev[i]) path.push([Math.floor(i / m.cols), i % m.cols]);
    m.solution = path.reverse();
  }

  function placeDoors(m, rng, cfg) {
    const addDoor = (key, kind) => {
      m.doors.set(key, { kind, locked: kind === 'door' && rng.chance(cfg.lockedChance) });
    };
    const isEntranceEdge = (key) =>
      (m.entrance && key === m.edgeKey(m.entrance.r, m.entrance.c, m.entrance.dir)) ||
      (m.exit && key === m.edgeKey(m.exit.r, m.exit.c, m.exit.dir));

    if (cfg.roomDoors) {
      for (const rm of m.rooms)
        for (const [r, c, d] of rm.exits) {
          const key = m.edgeKey(r, c, d);
          addDoor(key, rng.chance(cfg.secretChance) ? 'secret' : 'door');
        }
    }
    if (cfg.corridorDoorChance > 0) {
      for (let r = 0; r < m.rows; r++)
        for (let c = 0; c < m.cols; c++) {
          if (m.roomOf[m.idx(r, c)] >= 0) continue;
          for (const d of [1, 2]) {
            const nr = r + DR[d], nc = c + DC[d];
            if (!m.inBounds(nr, nc) || m.hasWall(r, c, d) || m.roomOf[m.idx(nr, nc)] >= 0) continue;
            // Only in straight corridor sections (walls on both flanks)
            const flank = d === 1 ? [0, 2] : [1, 3];
            if (!flank.every((f) => m.hasWall(r, c, f) && m.hasWall(nr, nc, f))) continue;
            const key = m.edgeKey(r, c, d);
            if (m.doors.has(key) || !rng.chance(cfg.corridorDoorChance)) continue;
            addDoor(key, rng.chance(cfg.secretChance) ? 'secret' : 'door');
          }
        }
    }
    // Secret shortcuts: knock through a wall between two distant cells and hide it
    if (cfg.secretShortcuts > 0) {
      const { dist } = m.bfs(0, 0);
      const cands = [];
      for (let r = 0; r < m.rows; r++)
        for (let c = 0; c < m.cols; c++)
          for (const d of [1, 2]) {
            const nr = r + DR[d], nc = c + DC[d];
            if (!m.inBounds(nr, nc) || !m.hasWall(r, c, d)) continue;
            const gap = Math.abs(dist[m.idx(r, c)] - dist[m.idx(nr, nc)]);
            if (gap > 8) cands.push([r, c, d, gap]);
          }
      cands.sort((a, b) => b[3] - a[3]);
      const top = rng.shuffle(cands.slice(0, Math.max(cfg.secretShortcuts * 4, 10)));
      for (const [r, c, d] of top.slice(0, cfg.secretShortcuts)) {
        m.setWall(r, c, d, 0);
        addDoor(m.edgeKey(r, c, d), 'secret');
      }
    }
    for (const key of [...m.doors.keys()]) if (isEntranceEdge(key)) m.doors.delete(key);
  }

  /**
   * cfg: {cols, rows, algorithm, seed, braid, rooms:{count,minSize,maxSize,minExits},
   *       doors:{roomDoors, corridorDoorChance, secretChance, lockedChance, secretShortcuts},
   *       entrances:'openings'|'stairs'|'none'}
   */
  MG.generateMaze = function (cfg) {
    const rng = MG.makeRng(cfg.seed);
    const m = new Maze(cfg.cols, cfg.rows);
    (MG.ALGORITHMS[cfg.algorithm] || MG.ALGORITHMS.backtracker).fn(m, rng);
    if (cfg.rooms.count > 0) {
      placeRooms(m, rng, cfg.rooms);
      openRooms(m, rng, cfg.rooms.minExits, Math.max(cfg.rooms.minExits, cfg.rooms.maxExits));
    }
    braid(m, rng, cfg.braid);
    placeEntrances(m, rng, cfg.entrances);
    placeDoors(m, rng, cfg.doors);
    return m;
  };

  // ---------- Shifting labyrinth ----------

  /** Deep copy of a maze (walls, rooms, doors, entrance/exit, solution). */
  MG.cloneMaze = function (m) {
    const c = new Maze(m.cols, m.rows);
    c.h.set(m.h);
    c.v.set(m.v);
    c.roomOf.set(m.roomOf);
    c.rooms = m.rooms.map((r) => ({ ...r, exits: (r.exits || []).map((e) => e.slice()) }));
    c.doors = new Map([...m.doors].map(([k, d]) => [k, { ...d }]));
    c.entrance = m.entrance && { ...m.entrance };
    c.exit = m.exit && { ...m.exit };
    c.solution = m.solution.map((p) => p.slice());
    return c;
  };

  /** Shortest path of cells from (sr,sc) to (gr,gc) through open edges, or null. */
  function cellPath(m, sr, sc, gr, gc) {
    const prev = new Int32Array(m.rows * m.cols).fill(-2);
    const s = m.idx(sr, sc), g = m.idx(gr, gc);
    prev[s] = -1;
    const q = [s];
    for (let qi = 0; qi < q.length && prev[g] === -2; qi++) {
      const i = q[qi];
      for (const [nr, nc] of m.openNeighbours(Math.floor(i / m.cols), i % m.cols)) {
        const j = m.idx(nr, nc);
        if (prev[j] === -2) { prev[j] = i; q.push(j); }
      }
    }
    if (prev[g] === -2) return null;
    const path = [];
    for (let i = g; i >= 0; i = prev[i]) path.push([Math.floor(i / m.cols), i % m.cols]);
    return path.reverse();
  }

  /** Recomputes the entrance→exit solution path after walls change. */
  MG.solveMaze = function (m) {
    m.solution = m.entrance && m.exit ? cellPath(m, m.entrance.r, m.entrance.c, m.exit.r, m.exit.c) || [] : [];
    return m.solution;
  };

  MG.SHIFT_AMOUNTS = {
    slight: { label: 'Slight (a few walls move)', fraction: 0.1 },
    moderate: { label: 'Moderate', fraction: 0.25 },
    drastic: { label: 'Drastic (much of the maze changes)', fraction: 0.5 },
  };

  /**
   * Returns a shifted copy of `m`. Each swap opens one inner wall, which closes a loop, then
   * closes a different passage on that loop, so every cell stays reachable. Rooms, room exits,
   * doors, the outer wall, and the entrance/exit never change.
   */
  MG.shiftMaze = function (m, rng, fraction) {
    const out = MG.cloneMaze(m);
    const { rows, cols, h, v } = out;
    const n = rows * cols;
    // Interior edges get ids: cell*2 = its right edge, cell*2+1 = its bottom edge.
    const edgeArr = (e) => {
      const cell = e >> 1, r = Math.floor(cell / cols), c = cell % cols;
      return e & 1 ? [h, (r + 1) * cols + c] : [v, r * (cols + 1) + c + 1];
    };
    const wallAt = (e) => { const [a, i] = edgeArr(e); return a[i] === 1; };
    const setAt = (e, val) => { const [a, i] = edgeArr(e); a[i] = val; };
    // Movable: both cells outside rooms and no door. Rooms and doors never change, so precompute.
    const movable = new Uint8Array(n * 2);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const cell = r * cols + c;
        if (out.roomOf[cell] >= 0) continue;
        if (c + 1 < cols && out.roomOf[cell + 1] < 0 && !out.doors.has(out.edgeKey(r, c, 1))) movable[cell * 2] = 1;
        if (r + 1 < rows && out.roomOf[cell + cols] < 0 && !out.doors.has(out.edgeKey(r, c, 2))) movable[cell * 2 + 1] = 1;
      }
    // Standing movable walls, with O(1) add/remove.
    const list = [], pos = new Int32Array(n * 2).fill(-1);
    const add = (e) => { pos[e] = list.length; list.push(e); };
    const remove = (e) => { const i = pos[e], last = list.pop(); if (last !== e) { list[i] = last; pos[last] = i; } pos[e] = -1; };
    for (let e = 0; e < n * 2; e++) if (movable[e] && wallAt(e)) add(e);

    const seen = new Int32Array(n), prev = new Int32Array(n), queue = new Int32Array(n);
    let stamp = 0;
    // Shortest open path between two cells; returns the movable edges along it, or null.
    const pathEdges = (s, g) => {
      stamp++;
      seen[s] = stamp; prev[s] = -1;
      let qh = 0, qt = 0;
      queue[qt++] = s;
      while (qh < qt && seen[g] !== stamp) {
        const i = queue[qh++], r = Math.floor(i / cols), c = i % cols;
        const visit = (j) => { if (seen[j] !== stamp) { seen[j] = stamp; prev[j] = i; queue[qt++] = j; } };
        if (r > 0 && h[r * cols + c] === 0) visit(i - cols);
        if (r + 1 < rows && h[(r + 1) * cols + c] === 0) visit(i + cols);
        if (c > 0 && v[r * (cols + 1) + c] === 0) visit(i - 1);
        if (c + 1 < cols && v[r * (cols + 1) + c + 1] === 0) visit(i + 1);
      }
      if (seen[g] !== stamp) return null;
      const edges = [];
      for (let j = g; prev[j] >= 0; j = prev[j]) {
        const i = prev[j], lo = Math.min(i, j), hi = Math.max(i, j);
        const e = hi - lo === 1 ? lo * 2 : lo * 2 + 1;
        if (movable[e]) edges.push(e);
      }
      return edges;
    };

    const target = Math.max(1, Math.round(fraction * list.length));
    let done = 0;
    for (let tries = 0; done < target && tries < target * 8 && list.length; tries++) {
      const e = rng.pick(list);
      const cell = e >> 1;
      const closable = pathEdges(cell, e & 1 ? cell + cols : cell + 1);
      if (!closable || !closable.length) continue;
      const close = rng.pick(closable);
      setAt(e, 0); remove(e);
      setAt(close, 1); add(close);
      done++;
    }
    MG.solveMaze(out);
    return out;
  };
})();
