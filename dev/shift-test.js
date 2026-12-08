/* End-to-end check of the shifting labyrinth inside dev/foundry-mock.html.
 * In the browser console: await import('./shift-test.js').then((m) => m.run()) */
export async function run() {
  const api = game.modules.get('maze-generator').api;
  const R = { problems: [] };
  const sc = await api.createScene({
    cols: 14, rows: 10, seed: 'shift-test', shiftEnabled: true, shiftPhases: 3, shiftAmount: 'moderate',
    includeSolution: true, shiftResetFog: true, shiftSound: 'sounds/rumble.ogg', shiftEveryRounds: 2, roomCount: 2,
  });
  await tick();
  const st = sc.flags['maze-generator'].shifting;
  R.flagKB = Math.round(JSON.stringify(st).length / 1024);
  R.uploads = mockLog.filter((l) => l[0] === 'upload').map((l) => l[3]);
  R.tile = sc.tiles.map((t) => ({ src: t.texture.src, w: t.width, h: t.height, locked: t.locked, overhead: t.overhead, elevation: t.elevation }));
  R.controlsVisible = !!ui.controls.tools.find((t) => t.name === 'maze-shift')?.visible;
  R.texturesPreloaded = mockTextures.length;

  const key = (w) => w.c.map(Math.round).join(',') + '|' + w.door;
  const check = (label, k) => {
    const ph = st.phases[k];
    const want = new Set(ph.walls.map((w) => w.slice(0, 4).join(',') + '|' + w[4]));
    const have = sc.walls.filter((w) => w.flags?.['maze-generator']?.maze).map(key);
    if (have.length !== want.size || have.some((h) => !want.has(h))) R.problems.push(`${label}: walls differ ${have.length} vs ${want.size}`);
    const wl = new Set(ph.lights.map(([x, y, t]) => `${x},${y}|${st.lightTypes[t].flags['maze-generator'].kind}`));
    const hl = sc.lights.map((l) => `${l.x},${l.y}|${l.flags['maze-generator'].kind}`);
    if (hl.length !== wl.size || hl.some((h) => !wl.has(h))) R.problems.push(`${label}: lights differ ${hl.length} vs ${wl.size}`);
    if (sc.tiles[0].texture.src !== ph.img) R.problems.push(`${label}: tile image`);
    if (sc.flags['maze-generator'].shifting.current !== k) R.problems.push(`${label}: current`);
    const sol = sc.drawings.find((d) => d.flags['maze-generator'].kind === 'solution');
    if (ph.solution && JSON.stringify(sol.shape.points) !== JSON.stringify(ph.solution.shape.points)) R.problems.push(`${label}: solution`);
  };
  check('initial', 0);

  // An opened door, a GM-made wall and the torches should survive a shift.
  const door = sc.walls.find((w) => w.door === 1);
  await door.update({ ds: 1 });
  const gmWall = { c: [3, 3, 40, 3], door: 0, ds: 0, id: 'gmWall', flags: {} };
  sc.walls.push(gmWall);
  const torchIds = new Set(sc.lights.filter((l) => l.flags['maze-generator'].kind === 'torch').map((l) => l.id));
  mockLog.length = 0;
  mockStats.created = {};
  mockStats.deleted = {};
  sc.walls.splice(sc.walls.indexOf(gmWall), 1); // checked separately below
  await api.shift();
  check('shift 1', 1);
  R.shift1 = { created: { ...mockStats.created }, deleted: { ...mockStats.deleted }, calls: mockLog.map((l) => l[0]) };
  R.openDoorStillOpen = sc.walls.find((w) => w.id === door.id)?.ds === 1;
  R.torchesKept = `${sc.lights.filter((l) => torchIds.has(l.id)).length}/${torchIds.size}`;

  sc.walls.push(gmWall);
  await api.shift();
  R.gmWallKept = sc.walls.includes(gmWall);
  sc.walls.splice(sc.walls.indexOf(gmWall), 1);
  check('shift 2', 2);
  await api.shift();
  check('wrap to 1', 0);
  await api.shift({ to: 3 });
  check('to 3', 2);
  R.badTo = await api.shift({ to: 9 });

  // Combat: every 2 rounds -> shifts when round 3 and round 5 start; going back never shifts.
  const seen = [];
  for (const round of [2, 3, 4, 5]) {
    Hooks.callAll('updateCombat', { scene: sc }, { round }, { direction: 1 });
    await tick(30);
    seen.push(sc.flags['maze-generator'].shifting.current + 1);
  }
  Hooks.callAll('updateCombat', { scene: sc }, { round: 4 }, { direction: -1 });
  await tick(30);
  R.combatLayouts = { start: 3, afterRounds2to5: seen, afterGoingBack: sc.flags['maze-generator'].shifting.current + 1 };
  check('after combat', sc.flags['maze-generator'].shifting.current);
  // On-map panel
  const panel = () => document.getElementById('maze-generator-panel');
  const click = async (sel) => { panel().querySelector(sel).click(); await tick(60); };
  const P = {};
  P.shown = !!panel();
  P.layoutButtons = panel().querySelectorAll('[data-action="to"]').length;
  await click('[data-action="to"][data-to="2"]');
  P.afterClick2 = sc.flags['maze-generator'].shifting.current + 1;
  P.activeButton = panel().querySelector('button.active')?.textContent;
  await click('[data-action="random"]');
  P.randomMoved = sc.flags['maze-generator'].shifting.current + 1 !== 2;
  check('panel random', sc.flags['maze-generator'].shifting.current);
  // turn auto off -> combat rounds no longer shift
  const autoBox = panel().querySelector('[data-action="auto"]');
  autoBox.checked = false;
  autoBox.dispatchEvent(new Event('change', { bubbles: true }));
  await tick(30);
  P.autoFlag = sc.flags['maze-generator'].shifting.auto;
  const cur = sc.flags['maze-generator'].shifting.current;
  Hooks.callAll('updateCombat', { scene: sc }, { round: 7 }, { direction: 1 });
  await tick(30);
  P.noShiftWhenOff = sc.flags['maze-generator'].shifting.current === cur;
  // auto on, every 3 -> shifts at round 4
  const num = panel().querySelector('[data-action="every"]');
  num.value = '3';
  panel().querySelector('[data-action="auto"]').checked = true;
  num.dispatchEvent(new Event('change', { bubbles: true }));
  await tick(30);
  P.every = sc.flags['maze-generator'].shifting.everyRounds;
  game.combat = { started: true, round: 2, scene: sc };
  Hooks.callAll('updateCombat', game.combat, {}, {});
  await tick(30);
  P.note = panel().querySelector('.mg-panel-note')?.textContent;
  Hooks.callAll('updateCombat', { scene: sc }, { round: 4 }, { direction: 1 });
  await tick(60);
  P.shiftedAtRound4 = sc.flags['maze-generator'].shifting.current !== cur;
  delete game.combat;
  await click('[data-action="close"]');
  P.closed = !panel();
  ui.controls.tools.find((t) => t.name === 'maze-shift').onChange?.() ?? ui.controls.tools.find((t) => t.name === 'maze-shift').onClick?.();
  await tick(20);
  P.reopened = !!panel();
  R.panel = P;
  R.log = document.getElementById('log').textContent.split('\n').filter(Boolean).slice(-3);
  return R;
}

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
