/* Procedural map painter. Draws the maze into a canvas using a theme. */
(function () {
  const MG = (window.ShiftingLabyrinths = window.ShiftingLabyrinths || {});
  const { DR, DC } = MG;

  MG.THEMES = {
    stone: {
      label: 'Stone dungeon',
      outside: '#1c1a18', outsideNoise: 0.35,
      floor: '#8a8377', floorJitter: 14, floorStyle: 'flagstone', grout: 'rgba(20,16,12,0.55)',
      roomFloor: '#80674a', roomStyle: 'planks',
      wall: '#3a342e', wallEdge: '#6e655a', wallStyle: 'stone', shadow: 'rgba(0,0,0,0.7)',
      grid: 'rgba(0,0,0,0.28)', door: '#7b4a22', doorEdge: '#2e1a0a', stairs: '#6c665c',
    },
    hedge: {
      label: 'Hedge garden',
      outside: '#2f4d22', outsideNoise: 0.5,
      floor: '#c9b487', floorJitter: 6, floorStyle: 'gravel', grout: 'rgba(80,60,30,0.25)',
      roomFloor: '#6f9a45', roomStyle: 'grass',
      wall: '#24501b', wallEdge: '#3f7a2c', wallStyle: 'hedge', shadow: 'rgba(0,20,0,0.65)',
      grid: 'rgba(60,40,10,0.22)', door: '#8a5a2b', doorEdge: '#3b230e', stairs: '#a8977a',
    },
    cavern: {
      label: 'Ice cavern',
      outside: '#0d1824', outsideNoise: 0.35,
      floor: '#b8d3e3', floorJitter: 10, floorStyle: 'ice', grout: 'rgba(40,80,110,0.25)',
      roomFloor: '#d8ecf5', roomStyle: 'ice',
      wall: '#23425e', wallEdge: '#5d8db3', wallStyle: 'rock', shadow: 'rgba(0,10,30,0.7)',
      grid: 'rgba(20,50,80,0.22)', door: '#6b5a4a', doorEdge: '#2a2018', stairs: '#9fbfd1',
    },
    infernal: {
      label: 'Infernal forge',
      outside: '#140605', outsideNoise: 0.4,
      floor: '#4f3229', floorJitter: 12, floorStyle: 'tiles', grout: 'rgba(255,90,20,0.35)',
      roomFloor: '#3a2420', roomStyle: 'tiles',
      wall: '#1a100e', wallEdge: '#ff5a1f', wallStyle: 'infernal', shadow: 'rgba(255,60,0,0.55)',
      grid: 'rgba(0,0,0,0.3)', door: '#3d2a22', doorEdge: '#ff7a33', stairs: '#5a3a30',
    },
    crypt: {
      label: 'Bone crypt',
      outside: '#16151b', outsideNoise: 0.3,
      floor: '#5d5a63', floorJitter: 10, floorStyle: 'flagstone', grout: 'rgba(10,8,14,0.6)',
      roomFloor: '#6b6458', roomStyle: 'tiles',
      wall: '#2a2830', wallEdge: '#d9d0bd', wallStyle: 'stone', shadow: 'rgba(0,0,0,0.75)',
      grid: 'rgba(0,0,0,0.3)', door: '#4a3b30', doorEdge: '#1a120c', stairs: '#555259',
    },
    blueprint: {
      label: 'Blueprint',
      outside: '#183a6b', outsideNoise: 0.08,
      floor: '#20498a', floorJitter: 0, floorStyle: 'flat', grout: 'rgba(0,0,0,0)',
      roomFloor: '#2a5aa3', roomStyle: 'flat',
      wall: '#e8f1ff', wallEdge: '#e8f1ff', wallStyle: 'line', shadow: 'rgba(0,0,0,0)',
      grid: 'rgba(255,255,255,0.18)', door: '#20498a', doorEdge: '#e8f1ff', stairs: '#2a5aa3',
    },
  };

  // ---------- helpers ----------
  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function jitter(hex, amt, rng) {
    const [r, g, b] = hexToRgb(hex);
    const d = (rng() * 2 - 1) * amt;
    const cl = (v) => Math.max(0, Math.min(255, Math.round(v + d)));
    return `rgb(${cl(r)},${cl(g)},${cl(b)})`;
  }
  function shade(hex, f) {
    const [r, g, b] = hexToRgb(hex);
    const cl = (v) => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))));
    return `rgb(${cl(r)},${cl(g)},${cl(b)})`;
  }
  MG.shade = shade;

  function noisePattern(ctx, rng, strength, size = 256) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d');
    const img = x.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = rng() < 0.5 ? 0 : 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.floor(rng() * 60 * strength);
    }
    x.putImageData(img, 0, 0);
    return ctx.createPattern(c, 'repeat');
  }

  function blotches(ctx, rng, x, y, w, h, color, count, rMin, rMax, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      ctx.beginPath();
      ctx.arc(x + rng() * w, y + rng() * h, rng.range(rMin, rMax), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- floor ----------
  function paintFloorRect(ctx, rng, T, style, base, x, y, w, h, g) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = base;
    ctx.fillRect(x, y, w, h);
    switch (style) {
      case 'flagstone': {
        for (let sy = y; sy < y + h; sy += g)
          for (let sx = x; sx < x + w; sx += g) {
            const split = rng();
            const rects =
              split < 0.35 ? [[0, 0, 1, 1]]
              : split < 0.6 ? [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]]
              : split < 0.85 ? [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]]
              : [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
            for (const [a, b, c, d] of rects) {
              ctx.fillStyle = jitter(base, T.floorJitter, rng);
              ctx.fillRect(sx + a * g, sy + b * g, c * g, d * g);
              ctx.strokeStyle = T.grout;
              ctx.lineWidth = Math.max(1, g * 0.03);
              ctx.strokeRect(sx + a * g + 0.5, sy + b * g + 0.5, c * g - 1, d * g - 1);
            }
          }
        break;
      }
      case 'tiles': {
        const t = g / 2;
        for (let sy = y; sy < y + h; sy += t)
          for (let sx = x; sx < x + w; sx += t) {
            ctx.fillStyle = jitter(base, T.floorJitter, rng);
            ctx.fillRect(sx, sy, t, t);
          }
        ctx.strokeStyle = T.grout;
        ctx.lineWidth = Math.max(1, g * 0.025);
        ctx.beginPath();
        for (let sx = x; sx <= x + w; sx += t) { ctx.moveTo(sx, y); ctx.lineTo(sx, y + h); }
        for (let sy = y; sy <= y + h; sy += t) { ctx.moveTo(x, sy); ctx.lineTo(x + w, sy); }
        ctx.stroke();
        break;
      }
      case 'planks': {
        const ph = g / 4;
        for (let sy = y; sy < y + h; sy += ph) {
          let sx = x - rng() * g * 2;
          while (sx < x + w) {
            const len = g * rng.range(1.2, 3);
            ctx.fillStyle = jitter(base, 16, rng);
            ctx.fillRect(sx, sy, len, ph);
            ctx.strokeStyle = 'rgba(30,18,8,0.55)';
            ctx.lineWidth = Math.max(1, g * 0.015);
            ctx.strokeRect(sx, sy, len, ph);
            sx += len;
          }
        }
        break;
      }
      case 'gravel':
        blotches(ctx, rng, x, y, w, h, shade(base, -0.3), (w * h) / (g * g) * 60, g * 0.01, g * 0.035, 0.5);
        blotches(ctx, rng, x, y, w, h, shade(base, 0.35), (w * h) / (g * g) * 40, g * 0.01, g * 0.03, 0.5);
        break;
      case 'grass':
        blotches(ctx, rng, x, y, w, h, shade(base, -0.25), (w * h) / (g * g) * 6, g * 0.1, g * 0.35, 0.18);
        blotches(ctx, rng, x, y, w, h, shade(base, 0.2), (w * h) / (g * g) * 6, g * 0.08, g * 0.3, 0.15);
        break;
      case 'ice': {
        blotches(ctx, rng, x, y, w, h, '#ffffff', (w * h) / (g * g) * 3, g * 0.2, g * 0.6, 0.12);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = Math.max(1, g * 0.012);
        const n = (w * h) / (g * g) * 1.5;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          let px = x + rng() * w, py = y + rng() * h;
          ctx.moveTo(px, py);
          for (let k = 0; k < 3; k++) { px += rng.range(-0.4, 0.4) * g; py += rng.range(-0.4, 0.4) * g; ctx.lineTo(px, py); }
        }
        ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  // ---------- walls ----------
  function strokeSegs(ctx, segs, width, color, cap = 'square') {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = cap;
    ctx.beginPath();
    for (const s of segs) { ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); }
    ctx.stroke();
  }

  function alongSegs(segs, step, fn) {
    for (const s of segs) {
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      const ux = (s.x2 - s.x1) / len, uy = (s.y2 - s.y1) / len;
      for (let t = 0; t <= len; t += step) fn(s.x1 + ux * t, s.y1 + uy * t, -uy, ux);
    }
  }

  function paintWalls(ctx, rng, T, segs, W, g) {
    ctx.save();
    // Drop shadow
    if (T.wallStyle !== 'line') {
      ctx.save();
      ctx.shadowColor = T.shadow;
      ctx.shadowBlur = W * 1.2;
      ctx.shadowOffsetX = W * 0.15;
      ctx.shadowOffsetY = W * 0.25;
      strokeSegs(ctx, segs, W, T.wall);
      ctx.restore();
    }
    switch (T.wallStyle) {
      case 'stone': {
        strokeSegs(ctx, segs, W, T.wallEdge);
        strokeSegs(ctx, segs, W * 0.62, T.wall);
        // Mortar blocks along the wall
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = Math.max(1, W * 0.08);
        ctx.beginPath();
        alongSegs(segs, g * 0.33, (x, y, nx, ny) => {
          ctx.moveTo(x + nx * W * 0.5, y + ny * W * 0.5);
          ctx.lineTo(x - nx * W * 0.5, y - ny * W * 0.5);
        });
        ctx.stroke();
        break;
      }
      case 'hedge': {
        strokeSegs(ctx, segs, W, T.wall, 'round');
        const greens = [T.wall, T.wallEdge, shade(T.wallEdge, 0.15), shade(T.wall, -0.2), shade(T.wallEdge, -0.1)];
        alongSegs(segs, W * 0.28, (x, y, nx, ny) => {
          for (let k = 0; k < 2; k++) {
            const off = rng.range(-0.3, 0.3) * W;
            ctx.fillStyle = rng.pick(greens);
            ctx.beginPath();
            ctx.arc(x + nx * off, y + ny * off, W * rng.range(0.18, 0.34), 0, Math.PI * 2);
            ctx.fill();
          }
        });
        ctx.globalAlpha = 0.5;
        alongSegs(segs, W * 0.35, (x, y, nx, ny) => {
          const off = rng.range(-0.25, 0.1) * W;
          ctx.fillStyle = shade(T.wallEdge, 0.35);
          ctx.beginPath();
          ctx.arc(x + nx * off, y + ny * off, W * rng.range(0.05, 0.11), 0, Math.PI * 2);
          ctx.fill();
        });
        break;
      }
      case 'rock': {
        strokeSegs(ctx, segs, W, T.wall, 'round');
        alongSegs(segs, W * 0.45, (x, y, nx, ny) => {
          const off = rng.range(-0.35, 0.35) * W;
          const r = W * rng.range(0.3, 0.55);
          ctx.fillStyle = rng.chance(0.5) ? T.wall : shade(T.wall, rng.range(-0.15, 0.2));
          ctx.beginPath();
          const sides = rng.int(5, 7), rot = rng() * 6;
          for (let i = 0; i < sides; i++) {
            const a = rot + (i / sides) * Math.PI * 2, rr = r * rng.range(0.7, 1);
            ctx.lineTo(x + nx * off + Math.cos(a) * rr, y + ny * off + Math.sin(a) * rr);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = T.wallEdge;
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = Math.max(1, W * 0.05);
          ctx.stroke();
          ctx.globalAlpha = 1;
        });
        break;
      }
      case 'infernal': {
        ctx.save();
        ctx.shadowColor = T.wallEdge;
        ctx.shadowBlur = W * 0.8;
        strokeSegs(ctx, segs, W, shade(T.wallEdge, -0.4));
        ctx.restore();
        strokeSegs(ctx, segs, W * 0.8, T.wall);
        ctx.strokeStyle = 'rgba(255,120,40,0.6)';
        ctx.lineWidth = Math.max(1, W * 0.06);
        ctx.beginPath();
        alongSegs(segs, g * 0.25, (x, y, nx, ny) => {
          if (!rng.chance(0.35)) return;
          ctx.moveTo(x + nx * W * 0.35, y + ny * W * 0.35);
          ctx.lineTo(x + nx * W * rng.range(-0.2, 0.2) + ny * W * 0.2, y + ny * W * rng.range(-0.2, 0.2) - nx * W * 0.2);
        });
        ctx.stroke();
        break;
      }
      case 'line':
        strokeSegs(ctx, segs, W * 0.45, T.wall);
        break;
    }
    ctx.restore();
  }

  function paintDoor(ctx, T, d, W, g) {
    const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
    const thick = Math.max(W * 0.75, g * 0.16);
    const span = len - W;
    const cx = (d.x1 + d.x2) / 2, cy = (d.y1 + d.y2) / 2;
    ctx.save();
    ctx.translate(cx, cy);
    if (!d.horizontal) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = T.door;
    ctx.strokeStyle = T.doorEdge;
    ctx.lineWidth = Math.max(1.5, g * 0.03);
    ctx.fillRect(-span / 2, -thick / 2, span, thick);
    ctx.strokeRect(-span / 2, -thick / 2, span, thick);
    if (T.wallStyle !== 'line') {
      ctx.beginPath();
      const planks = Math.max(2, Math.round(span / (g * 0.22)));
      for (let i = 1; i < planks; i++) {
        const px = -span / 2 + (span * i) / planks;
        ctx.moveTo(px, -thick / 2);
        ctx.lineTo(px, thick / 2);
      }
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = Math.max(1, g * 0.015);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (d.locked) {
      ctx.fillStyle = '#d9b44a';
      ctx.strokeStyle = '#4a3a10';
      ctx.lineWidth = Math.max(1, g * 0.02);
      const s = thick * 0.75;
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.strokeRect(-s / 2, -s / 2, s, s);
      ctx.fillStyle = '#222';
      ctx.beginPath();
      ctx.arc(0, -s * 0.08, s * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function paintStairs(ctx, T, L, e, down) {
    const x = L.cellX(e.c), y = L.cellY(e.r), cp = L.cp;
    const inset = L.wallPx * 0.9 + cp * 0.06;
    const w = cp - inset * 2;
    const steps = Math.max(4, Math.round(cp / (L.g * 0.22)));
    ctx.save();
    ctx.translate(x + cp / 2, y + cp / 2);
    // Stairs descend away from the side the entrance faces
    ctx.rotate(((e.dir + 2) % 4) * (Math.PI / 2));
    for (let i = 0; i < steps; i++) {
      const f = i / steps;
      ctx.fillStyle = shade(T.stairs, down ? -f * 0.75 : -0.45 + f * 0.6);
      ctx.fillRect(-w / 2, -w / 2 + (w * i) / steps, w, w / steps + 0.5);
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = Math.max(1, L.g * 0.02);
    ctx.strokeRect(-w / 2, -w / 2, w, w);
    ctx.restore();
  }

  function paintSconce(ctx, l, L) {
    const w = l.wall;
    const r = Math.max(4, L.g * 0.11);
    const fx = w.x - DC[w.dir] * (L.wallPx / 2 + r * 0.6);
    const fy = w.y - DR[w.dir] * (L.wallPx / 2 + r * 0.6);
    ctx.save();
    const glow = ctx.createRadialGradient(fx, fy, 0, fx, fy, L.g * 0.7);
    glow.addColorStop(0, l.color + 'aa');
    glow.addColorStop(1, l.color + '00');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(fx, fy, L.g * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a2420';
    ctx.beginPath();
    ctx.arc(fx, fy, r * 0.9, 0, Math.PI * 2);
    ctx.fill();
    const flame = ctx.createRadialGradient(fx, fy, 0, fx, fy, r * 0.8);
    flame.addColorStop(0, '#fffbe0');
    flame.addColorStop(0.5, l.color);
    flame.addColorStop(1, l.color + '00');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.arc(fx, fy, r * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function paintChest(ctx, l, L, rng) {
    const s = L.g * 0.5;
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(rng.range(-0.5, 0.5));
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(-s / 2 + s * 0.08, -s * 0.35 + s * 0.1, s, s * 0.7);
    ctx.fillStyle = '#7a4a1e';
    ctx.strokeStyle = '#2e1a08';
    ctx.lineWidth = Math.max(1, L.g * 0.02);
    ctx.fillRect(-s / 2, -s * 0.35, s, s * 0.7);
    ctx.strokeRect(-s / 2, -s * 0.35, s, s * 0.7);
    ctx.fillStyle = '#c9a23a';
    ctx.fillRect(-s / 2, -s * 0.06, s, s * 0.12);
    ctx.fillRect(-s * 0.07, -s * 0.12, s * 0.14, s * 0.24);
    ctx.restore();
  }

  /**
   * Paints the full map. opts: {theme, bakeGrid, drawSconces, drawTreasure, entrances}
   */
  MG.renderMap = function (canvas, maze, L, segs, lights, opts, seed) {
    const T = MG.THEMES[opts.theme] || MG.THEMES.stone;
    const rng = MG.makeRng(seed + '-art');
    canvas.width = L.width;
    canvas.height = L.height;
    const ctx = canvas.getContext('2d');
    const g = L.g;

    // Outside
    ctx.fillStyle = T.outside;
    ctx.fillRect(0, 0, L.width, L.height);
    if (T.wallStyle === 'hedge') {
      blotches(ctx, rng, 0, 0, L.width, L.height, shade(T.outside, 0.15), (L.width * L.height) / (g * g) * 2, g * 0.2, g * 0.5, 0.25);
    }
    ctx.fillStyle = noisePattern(ctx, rng, T.outsideNoise);
    ctx.fillRect(0, 0, L.width, L.height);

    // Corridor floor: one rect per maze cell; rooms painted as a whole
    const mx = L.cellX(0), my = L.cellY(0), mw = maze.cols * L.cp, mh = maze.rows * L.cp;
    paintFloorRect(ctx, rng, T, T.floorStyle, T.floor, mx, my, mw, mh, g);
    for (const rm of maze.rooms) {
      paintFloorRect(ctx, rng, T, T.roomStyle, T.roomFloor, L.cellX(rm.x), L.cellY(rm.y), rm.w * L.cp, rm.h * L.cp, g);
    }
    // Floor grime
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = noisePattern(ctx, rng, 0.5);
    ctx.fillRect(mx, my, mw, mh);
    ctx.restore();

    if (opts.bakeGrid) {
      ctx.strokeStyle = T.grid;
      ctx.lineWidth = Math.max(1, g * 0.012);
      ctx.beginPath();
      for (let x = 0; x <= L.width; x += g) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, L.height); }
      for (let y = 0; y <= L.height; y += g) { ctx.moveTo(0, y + 0.5); ctx.lineTo(L.width, y + 0.5); }
      ctx.stroke();
    }

    if (opts.entrances === 'stairs') {
      if (maze.entrance) paintStairs(ctx, T, L, maze.entrance, false);
      if (maze.exit) paintStairs(ctx, T, L, maze.exit, true);
    }

    if (opts.drawTreasure) for (const l of lights) if (l.kind === 'glow') paintChest(ctx, l, L, rng);

    // Secret doors look like ordinary wall
    const wallSegs = segs.walls.concat(segs.doors.filter((d) => d.kind === 'secret'));
    paintWalls(ctx, rng, T, wallSegs, L.wallPx, g);
    for (const d of segs.doors) if (d.kind === 'door') paintDoor(ctx, T, d, L.wallPx, g);

    if (opts.drawSconces) for (const l of lights) if (l.wall) paintSconce(ctx, l, L);
  };
})();
