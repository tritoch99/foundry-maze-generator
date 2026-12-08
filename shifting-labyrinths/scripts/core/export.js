/* Exporters: native Foundry VTT scene JSON, Universal VTT (.dd2vtt), and a tiny ZIP writer. */
(function () {
  const MG = (window.ShiftingLabyrinths = window.ShiftingLabyrinths || {});

  const SENSE_NORMAL = 20; // CONST.WALL_SENSE_TYPES.NORMAL
  const MOVE_NORMAL = 20; // CONST.WALL_MOVEMENT_TYPES.NORMAL
  const DOOR = { none: 0, door: 1, secret: 2 }; // CONST.WALL_DOOR_TYPES
  const DS_CLOSED = 0, DS_LOCKED = 2; // CONST.WALL_DOOR_STATES

  const CORE_VERSIONS = { v11: '11.315', v12: '12.331', v13: '13.351' };

  function wallDoc(x1, y1, x2, y2, door = 0, ds = 0) {
    return {
      c: [x1, y1, x2, y2].map(Math.round),
      move: MOVE_NORMAL, light: SENSE_NORMAL, sight: SENSE_NORMAL, sound: SENSE_NORMAL,
      dir: 0, door, ds,
      flags: { 'shifting-labyrinths': { maze: true } },
    };
  }

  function lightDoc(l) {
    return {
      x: l.x, y: l.y, rotation: 0, walls: true, vision: false, hidden: false,
      config: {
        dim: l.dim, bright: l.bright, angle: 360, color: l.color, alpha: l.alpha,
        coloration: 1, attenuation: 0.5, luminosity: 0.5, saturation: 0, contrast: 0, shadows: 0,
        animation: { type: l.anim.type || null, speed: l.anim.speed || 5, intensity: l.anim.intensity || 5, reverse: false },
        darkness: { min: 0, max: 1 },
      },
      flags: { 'shifting-labyrinths': { kind: l.kind } },
    };
  }

  function solutionDrawing(maze, L) {
    if (!maze.solution || maze.solution.length < 2) return null;
    const pts = maze.solution.map(([r, c]) => L.cellCenter(r, c));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    return {
      x: x0, y: y0,
      shape: { type: 'p', width: Math.max(...xs) - x0, height: Math.max(...ys) - y0, points: pts.flatMap(([x, y]) => [x - x0, y - y0]) },
      strokeWidth: Math.max(4, Math.round(L.g * 0.08)), strokeColor: '#ff3366', strokeAlpha: 0.8,
      fillType: 0, hidden: true, locked: true, text: '',
      flags: { 'shifting-labyrinths': { kind: 'solution' } },
    };
  }

  MG.wallDoc = wallDoc;
  MG.lightDoc = lightDoc;
  MG.solutionDrawing = solutionDrawing;

  /**
   * Builds a Foundry VTT Scene document (as plain JSON) for "Import Data".
   * o: {name, imagePath, version:'v11'|'v12'|'v13', darkness, globalLight, gridDistance, gridUnits,
   *     gridAlpha, backgroundColor, includeSolution, cfg}
   */
  MG.buildFoundryScene = function (maze, L, segs, lights, o) {
    const walls = segs.walls.map((s) => wallDoc(s.x1, s.y1, s.x2, s.y2));
    for (const d of segs.doors) walls.push(wallDoc(d.x1, d.y1, d.x2, d.y2, DOOR[d.kind], d.locked ? DS_LOCKED : DS_CLOSED));

    const start = maze.entrance ? L.cellCenter(maze.entrance.r, maze.entrance.c) : [L.width / 2, L.height / 2];
    const drawings = [];
    if (o.includeSolution) {
      const d = solutionDrawing(maze, L);
      if (d) drawings.push(d);
    }

    const scene = {
      name: o.name,
      active: false,
      navigation: false,
      width: L.width,
      height: L.height,
      padding: 0,
      backgroundColor: o.backgroundColor,
      background: { src: o.imagePath, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotation: 0, tint: '#ffffff' },
      foregroundElevation: 20,
      grid: {
        type: 1, size: L.g, style: 'solidLines', thickness: 1, color: '#000000',
        alpha: o.gridAlpha, distance: o.gridDistance, units: o.gridUnits,
      },
      initial: { x: Math.round(start[0]), y: Math.round(start[1]), scale: 0.8 },
      tokenVision: true,
      walls,
      lights: lights.map(lightDoc),
      drawings,
      tokens: [], notes: [], sounds: [], templates: [], tiles: [],
      flags: { 'shifting-labyrinths': { seed: o.cfg.seed, settings: o.cfg } },
      _stats: { coreVersion: CORE_VERSIONS[o.version] || CORE_VERSIONS.v12 },
    };
    if (o.version === 'v11') {
      Object.assign(scene, { darkness: o.darkness, globalLight: o.globalLight, globalLightThreshold: null, fogExploration: true });
    } else {
      scene.environment = {
        darknessLevel: o.darkness,
        globalLight: { enabled: o.globalLight, alpha: 0.5, bright: false, color: null, coloration: 1, luminosity: 0, saturation: 0, contrast: 0, shadows: 0, darkness: { min: 0, max: 1 } },
        cycle: true,
      };
      scene.fog = { exploration: true, overlay: null, colors: { explored: null, unexplored: null } };
    }
    return scene;
  };

  /** Universal VTT (.dd2vtt / .uvtt) for the "Universal Battlemap Importer" module.
   *  Positions are in grid squares. Secret doors become plain walls (format has no secret doors). */
  MG.buildUVTT = function (maze, L, segs, lights, imageBase64, o) {
    const g = L.g;
    const pt = (x, y) => ({ x: x / g, y: y / g });
    const los = segs.walls.map((s) => [pt(s.x1, s.y1), pt(s.x2, s.y2)]);
    const portals = [];
    for (const d of segs.doors) {
      if (d.kind === 'secret') { los.push([pt(d.x1, d.y1), pt(d.x2, d.y2)]); continue; }
      portals.push({
        position: pt((d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2),
        bounds: [pt(d.x1, d.y1), pt(d.x2, d.y2)],
        rotation: d.horizontal ? 0 : Math.PI / 2,
        closed: true, freestanding: false,
      });
    }
    return {
      format: 0.3,
      resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: L.width / g, y: L.height / g }, pixels_per_grid: g },
      line_of_sight: los,
      objects_line_of_sight: [],
      portals,
      environment: { baked_lighting: false, ambient_light: o.globalLight ? 'ffffffff' : 'ff202030' },
      lights: lights.map((l) => ({
        position: pt(l.x, l.y),
        // Importer: dim = range * system grid distance, bright = dim / 2, alpha = 0.05 * intensity
        range: l.dim / o.gridDistance,
        intensity: Math.min(20, l.alpha / 0.05),
        color: 'ff' + l.color.replace('#', '').toLowerCase(),
        shadows: true,
      })),
      image: imageBase64,
    };
  };

  // ---------- Minimal ZIP (store, no compression) ----------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /** files: [{name, data: Uint8Array}] -> Blob */
  MG.makeZip = function (files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const f of files) {
      const name = enc.encode(f.name);
      const crc = crc32(f.data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true); // UTF-8 names
      local.setUint16(8, 0, true);
      local.setUint16(10, dosTime, true);
      local.setUint16(12, dosDate, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, f.data.length, true);
      local.setUint32(22, f.data.length, true);
      local.setUint16(26, name.length, true);
      local.setUint16(28, 0, true);
      parts.push(local, name, f.data);

      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(4, 20, true);
      cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true);
      cd.setUint16(10, 0, true);
      cd.setUint16(12, dosTime, true);
      cd.setUint16(14, dosDate, true);
      cd.setUint32(16, crc, true);
      cd.setUint32(20, f.data.length, true);
      cd.setUint32(24, f.data.length, true);
      cd.setUint16(28, name.length, true);
      cd.setUint32(42, offset, true);
      central.push(cd, name);
      offset += 30 + name.length + f.data.length;
    }
    const cdSize = central.reduce((n, p) => n + (p.byteLength ?? p.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end], { type: 'application/zip' });
  };
})();
