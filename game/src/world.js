// The living run: player, the hunting Cinder Wisps, embers, the chart filling
// in, the clock and the step count. Pure simulation — input arrives as
// intents, drawing and sound read the state and the events it emits.

import { LEVELS, PLAYER, WISP, HEARTS, LANTERN, MAX_CHALK, WARP } from './config.js';
import { carveMaze, cellIndex, findPath, distancesFrom, pointInWall, isDeadEnd } from './maze.js';
import { scoreBreakdown, gradeFor } from './score.js';
import { makeRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_WIN = 'win';
export const SCREEN_FAILED = 'failed';
export const SCREEN_CAMPAIGN = 'campaign';

export function newGame(seedBase = 20261212) {
  const state = {
    screen: SCREEN_TITLE,
    seedBase,
    levelIndex: 0,
    unlocked: 1,
    best: {}, // levelIndex -> {seconds, steps, stars}
    soundOn: true,
    paused: false,
    helpOpen: false,
    events: [],
    message: '',
    messageUntil: 0,
  };
  startLevel(state, 0);
  state.screen = SCREEN_TITLE;
  return state;
}

export function startLevel(state, levelIndex) {
  const level = LEVELS[levelIndex];
  const maze = carveMaze(level, state.seedBase + levelIndex * 7919);
  const random = makeRandom(state.seedBase ^ (levelIndex * 104729 + 17));
  state.levelIndex = levelIndex;
  state.level = level;
  state.maze = maze;
  state.random = random;
  state.player = {
    x: maze.start.x + 0.5,
    y: maze.start.y + 0.5,
    cellX: maze.start.x,
    cellY: maze.start.y,
    facing: 1,
    moving: false,
    walkCycle: 0,
    stamina: 1,
    invulnerableUntil: 0,
  };
  state.checkpoint = { ...maze.start };
  state.charted = new Uint8Array(maze.cols * maze.rows); // 0 unseen, 1 glimpsed, 2 charted
  state.trail = [];
  state.chalk = new Set();
  state.seconds = 0;
  state.steps = 0;
  state.started = false;
  state.hearts = HEARTS;
  state.maxHearts = HEARTS;
  state.wispThreat = 0; // 0 calm .. 1 the wisp is on you (drives vignette + music)
  state.nearestWispCells = 99; // BFS cells to the nearest hunter
  state.embersTaken = 0;
  state.shardsTaken = 0;
  state.wispHits = 0;
  state.lanternUses = 0;
  state.warpsUsed = 0;
  state.gateOpen = false;
  state.lanternCharges = LANTERN.startCharges;
  state.hintPath = [];
  state.hintUntil = 0;
  state.walkPath = [];
  state.previewPath = [];
  state.portalCooldownUntil = 0;
  state.portalFlashUntil = 0;
  state.shakeUntil = 0;
  state.wispWarnedAt = -10;
  state.deadEndsSeen = new Set();
  state.paused = false;
  state.helpOpen = false;
  state.grade = '';
  state.finalScore = 0;
  state.wisps = maze.wispHomes.map((home, i) => ({
    x: home.x + 0.5, y: home.y + 0.5, cellX: home.x, cellY: home.y,
    home: { ...home }, path: [], phase: random() * 6.28,
    // Each hunter a touch different, all slower than the player's walk.
    speed: WISP.baseSpeed + levelIndex * WISP.speedPerDepth + i * 0.07,
    repathAt: 0, retreatUntil: 0, holdUntil: 0, hunting: false, cellsAway: 99,
    huntClock: i * 2.3, smoulderUntil: 0, smouldering: false,
    trail: [],
  }));
  state.wispGraceUntil = WISP.graceSeconds;
  state.particles = [];
  state.floaters = [];
  state.time = 0;
  state.wonAt = 0;
  state.stars = 0;
  state.lockedNoteAt = -10;
  revealAround(state, maze.start.x, maze.start.y, 1);
  markStepped(state, maze.start.x, maze.start.y);
  state.screen = SCREEN_PLAY;
  if (levelIndex === 0) {
    say(state, 'WASD or click to move. Gather 3 embers — and dodge the Cinder Wisp: it hunts you, and a touch costs 1 of your 3 hearts.', 5.5);
  } else {
    say(state, `Depth ${levelIndex + 1} — ${level.name}. Gather ${level.embers} embers. ${level.wisps} Cinder Wisp${level.wisps === 1 ? '' : 's'} hunt${level.wisps === 1 ? 's' : ''} you — guard your 3 hearts.`, 4.5);
  }
  return state;
}

export function say(state, text, seconds = 3.2) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

function revealAround(state, cx, cy, radius) {
  const { maze } = state;
  for (let y = cy - radius; y <= cy + radius; y += 1) {
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      const idx = cellIndex(maze, x, y);
      if (state.charted[idx] === 0) state.charted[idx] = 1;
    }
  }
}

function markStepped(state, cx, cy) {
  const idx = cellIndex(state.maze, cx, cy);
  state.charted[idx] = 2;
  if (state.trail[state.trail.length - 1] !== idx) state.trail.push(idx);
  revealAround(state, cx, cy, 1);
}

export function chartedShare(state) {
  let inked = 0;
  for (const value of state.charted) if (value > 0) inked += 1;
  return inked / state.charted.length;
}

/** Mouse: walk the shortest known route to a clicked cell. */
export function walkTo(state, cell) {
  if (state.screen !== SCREEN_PLAY) return;
  const from = { x: state.player.cellX, y: state.player.cellY };
  state.walkPath = findPath(state.maze, from, cell);
  if (state.walkPath.length > 0) state.events.push('walk-order');
}

/** Mouse: chalk an X on a cell to mark a dead end tried, or rub it out. */
export function toggleChalk(state, cell) {
  const idx = cellIndex(state.maze, cell.x, cell.y);
  if (state.chalk.has(idx)) {
    state.chalk.delete(idx);
  } else if (state.chalk.size < MAX_CHALK) {
    state.chalk.add(idx);
  } else {
    say(state, 'Out of chalk — right-click a mark to rub it out.');
    return;
  }
  state.events.push('chalk');
}

/** Lantern pulse: spend a charge to glimpse the way on — a trail of sparks
 * toward the nearest ember left (or the gate, once it stands open). */
export function useLantern(state) {
  if (state.screen !== SCREEN_PLAY) return;
  if (state.lanternCharges <= 0) {
    say(state, 'The lantern is spent — gather an ember to refill it.');
    state.events.push('denied');
    return;
  }
  const from = { x: state.player.cellX, y: state.player.cellY };
  let target = state.maze.gate;
  if (!state.gateOpen) {
    let bestDistance = Infinity;
    const distances = distancesFrom(state.maze, from);
    for (const ember of state.maze.embers) {
      if (ember.taken) continue;
      const d = distances[cellIndex(state.maze, ember.x, ember.y)];
      if (d < bestDistance) {
        bestDistance = d;
        target = ember;
      }
    }
  }
  state.lanternCharges -= 1;
  state.lanternUses += 1;
  state.hintPath = findPath(state.maze, from, target).slice(0, LANTERN.hintCells);
  state.hintUntil = state.time + LANTERN.hintSeconds;
  revealAround(state, from.x, from.y, 2);
  state.events.push('hint');
  say(state, state.gateOpen ? 'The lantern sparks toward the Dawn Gate.' : 'The lantern sparks toward the nearest ember.');
}

/** The warp brazier under the player's feet, if any. */
export function portalAt(state, cx, cy) {
  return state.maze.portals.find((portal) => portal.x === cx && portal.y === cy) || null;
}

/** Warp between the paired braziers (E, or the Warp button). Deliberate,
 * never automatic: walking over a brazier only prompts, so a click-to-walk
 * route is never hijacked. The cooldown stops bounce-warping. */
export function useWarp(state) {
  if (state.screen !== SCREEN_PLAY || state.paused) return false;
  const here = portalAt(state, state.player.cellX, state.player.cellY);
  if (!here) {
    say(state, 'Stand on a violet warp brazier, then press E to fold the maze.');
    state.events.push('denied');
    return false;
  }
  if (state.time < state.portalCooldownUntil) {
    say(state, 'The brazier is still cooling — a breath, then warp again.');
    state.events.push('denied');
    return false;
  }
  const other = state.maze.portals[here.pair];
  burst(state, here.x + 0.5, here.y + 0.5, '#b78cff', 26, 2.2);
  state.player.x = other.x + 0.5;
  state.player.y = other.y + 0.5;
  state.player.cellX = other.x;
  state.player.cellY = other.y;
  state.player.invulnerableUntil = Math.max(state.player.invulnerableUntil, state.time + 1.2);
  state.portalCooldownUntil = state.time + WARP.cooldownSeconds;
  state.portalFlashUntil = state.time + 0.7;
  state.warpsUsed += 1;
  state.walkPath = [];
  state.previewPath = [];
  state.steps += 1;
  markStepped(state, other.x, other.y);
  burst(state, other.x + 0.5, other.y + 0.5, '#b78cff', 26, 2.2);
  floater(state, other.x + 0.5, other.y + 0.1, 'WARP!', '#cdb2ff');
  say(state, 'The brazier folds the maze — you step out at its twin.');
  state.events.push('portal');
  onEnterCell(state, other.x, other.y);
  return true;
}

function burst(state, x, y, colour, count = 16, speed = 1.6) {
  for (let i = 0; i < count; i += 1) {
    const angle = state.random() * Math.PI * 2;
    const velocity = (0.3 + state.random() * 0.7) * speed;
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - 0.4,
      life: 0.55 + state.random() * 0.5,
      age: 0,
      colour,
      size: 0.035 + state.random() * 0.05,
    });
  }
}

function floater(state, x, y, text, colour = '#ffd97a') {
  state.floaters.push({ x, y, text, colour, age: 0, life: 1.5 });
}

function collides(state, px, py) {
  const r = PLAYER.radius;
  return (
    pointInWall(state.maze, px - r, py - r) ||
    pointInWall(state.maze, px + r, py - r) ||
    pointInWall(state.maze, px - r, py + r) ||
    pointInWall(state.maze, px + r, py + r) ||
    pointInWall(state.maze, px, py - r) ||
    pointInWall(state.maze, px, py + r) ||
    pointInWall(state.maze, px - r, py) ||
    pointInWall(state.maze, px + r, py)
  );
}

function movePlayer(state, intent, dt) {
  const player = state.player;
  let dx = intent.dx;
  let dy = intent.dy;
  if (dx !== 0 || dy !== 0) {
    state.walkPath = []; // hands on the keys override a clicked route
  } else if (state.walkPath.length > 0) {
    // Steer cell to cell: first line up with the corridor centre, then run
    // along it, so corners never wedge the cartographer against a wall post.
    const target = state.walkPath[0];
    if (player.cellX === target.x && player.cellY === target.y) {
      state.walkPath.shift();
    } else if (target.x !== player.cellX) {
      const align = player.cellY + 0.5 - player.y;
      if (Math.abs(align) > 0.04) dy = Math.max(-1, Math.min(1, align * 5));
      else dx = Math.sign(target.x - player.cellX);
    } else {
      const align = player.cellX + 0.5 - player.x;
      if (Math.abs(align) > 0.04) dx = Math.max(-1, Math.min(1, align * 5));
      else dy = Math.sign(target.y - player.cellY);
    }
  }
  const length = Math.hypot(dx, dy);
  player.moving = length > 0;
  if (!player.moving) {
    player.stamina = Math.min(1, player.stamina + dt * 0.35);
    return;
  }
  if (length > 1) {
    dx /= length;
    dy /= length;
  }
  const sprinting = intent.sprint && player.stamina > 0.02;
  if (sprinting) player.stamina = Math.max(0, player.stamina - dt * 0.45);
  else player.stamina = Math.min(1, player.stamina + dt * 0.22);
  const speed = sprinting ? PLAYER.sprintSpeed : PLAYER.speed;
  if (dx !== 0) player.facing = dx > 0 ? 1 : -1;
  player.walkCycle += dt * (sprinting ? 13 : 9);
  state.started = true;

  const nx = player.x + dx * speed * dt;
  if (!collides(state, nx, player.y)) player.x = nx;
  const ny = player.y + dy * speed * dt;
  if (!collides(state, player.x, ny)) player.y = ny;

  const cellX = Math.floor(player.x);
  const cellY = Math.floor(player.y);
  if (cellX !== player.cellX || cellY !== player.cellY) {
    player.cellX = cellX;
    player.cellY = cellY;
    state.steps += 1;
    markStepped(state, cellX, cellY);
    state.events.push('step');
    onEnterCell(state, cellX, cellY);
  }
}

function onEnterCell(state, cx, cy) {
  for (const shard of state.maze.shards) {
    if (!shard.taken && shard.x === cx && shard.y === cy) {
      shard.taken = true;
      state.shardsTaken += 1;
      burst(state, cx + 0.5, cy + 0.5, '#7fe7dc', 18, 1.9);
      floater(state, cx + 0.5, cy + 0.15, `Shard +150 (${state.shardsTaken}/${state.level.shards})`, '#7fe7dc');
      state.events.push('shard');
      if (state.shardsTaken >= state.level.shards) {
        say(state, 'Every cinder shard found — a perfect detour!', 4);
      }
    }
  }
  const brazier = portalAt(state, cx, cy);
  if (brazier && state.time >= state.portalCooldownUntil) {
    floater(state, cx + 0.5, cy + 0.05, 'Press E — WARP', '#cdb2ff');
    say(state, 'A warp brazier. Press E to step out at its violet twin.');
    state.events.push('brazier');
  }
  // A dead end you can feel: first arrival thuds and names itself, unless
  // something worth finding already claimed the cell.
  const idx = cellIndex(state.maze, cx, cy);
  const claimed = brazier
    || state.maze.embers.some((e) => e.x === cx && e.y === cy)
    || state.maze.shards.some((s) => s.x === cx && s.y === cy)
    || (cx === state.maze.gate.x && cy === state.maze.gate.y)
    || (cx === state.maze.start.x && cy === state.maze.start.y);
  if (!claimed && isDeadEnd(state.maze, cx, cy) && !state.deadEndsSeen.has(idx)) {
    state.deadEndsSeen.add(idx);
    floater(state, cx + 0.5, cy + 0.15, 'Dead end — chalk it?', '#9fb4c7');
    state.events.push('dead-end');
  }
  for (const ember of state.maze.embers) {
    if (!ember.taken && ember.x === cx && ember.y === cy) {
      ember.taken = true;
      state.embersTaken += 1;
      const mended = state.hearts < state.maxHearts;
      if (mended) state.hearts += 1; // an ember's warmth mends one heart
      state.checkpoint = { x: cx, y: cy };
      state.lanternCharges = Math.min(5, state.lanternCharges + 1);
      burst(state, cx + 0.5, cy + 0.5, '#ffb84d', 22, 2.0);
      floater(state, cx + 0.5, cy + 0.2, `Ember ${state.embersTaken}/${state.level.embers}${mended ? ' · +1 ♥' : ''}`);
      state.events.push('ember');
      if (state.embersTaken >= state.level.embers && !state.gateOpen) {
        state.gateOpen = true;
        burst(state, state.maze.gate.x + 0.5, state.maze.gate.y + 0.5, '#ffe08a', 34, 2.6);
        say(state, 'Every ember gathered — the Dawn Gate stands open!', 4);
        state.events.push('gate-open');
      } else {
        say(state, `Ember gathered (${state.embersTaken}/${state.level.embers}). Lantern refilled${mended ? ', a heart mended' : ''}.`);
      }
    }
  }
  if (cx === state.maze.gate.x && cy === state.maze.gate.y) {
    if (state.gateOpen) {
      winLevel(state);
    } else if (state.time - state.lockedNoteAt > 2.5) {
      state.lockedNoteAt = state.time;
      const left = state.level.embers - state.embersTaken;
      say(state, `The Dawn Gate is sealed — ${left} ember${left === 1 ? '' : 's'} still to find.`);
      floater(state, cx + 0.5, cy + 0.15, 'SEALED', '#9fb4c7');
      state.events.push('denied');
    }
  }
}

function winLevel(state) {
  state.screen = SCREEN_WIN;
  state.wonAt = state.time;
  const par = state.level.par;
  state.stars = state.seconds <= par ? 3 : state.seconds <= par * 1.6 ? 2 : 1;
  state.unlocked = Math.max(state.unlocked, Math.min(LEVELS.length, state.levelIndex + 2));
  const share = chartedShare(state);
  state.finalScore = scoreBreakdown(state, share).total;
  state.grade = gradeFor(state, share);
  const previous = state.best[state.levelIndex];
  if (!previous || state.seconds < previous.seconds) {
    state.best[state.levelIndex] = {
      seconds: state.seconds, steps: state.steps, stars: state.stars,
      score: Math.max(state.finalScore, previous?.score || 0), grade: state.grade,
    };
  } else if (state.finalScore > (previous.score || 0)) {
    previous.score = state.finalScore;
    previous.grade = state.grade;
  }
  burst(state, state.player.x, state.player.y, '#ffe08a', 46, 3.0);
  burst(state, state.maze.gate.x + 0.5, state.maze.gate.y + 0.5, '#ffb84d', 30, 2.2);
  state.events.push('win');
  say(state, 'Through the Dawn Gate!', 5);
}

/** The knockback a touch lands: shoved away from the wisp until a wall says
 * no, so a hit costs ground and a heart — never a teleport across the maze. */
function knockPlayerBack(state, wisp) {
  const player = state.player;
  let dx = player.x - wisp.x;
  let dy = player.y - wisp.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.01) { dx = -player.facing; dy = 0; } else { dx /= length; dy /= length; }
  for (let step = 0; step < 12; step += 1) {
    const nx = player.x + dx * 0.09;
    const ny = player.y + dy * 0.09;
    if (collides(state, nx, ny)) break;
    player.x = nx;
    player.y = ny;
  }
  const cellX = Math.floor(player.x);
  const cellY = Math.floor(player.y);
  if (cellX !== player.cellX || cellY !== player.cellY) {
    player.cellX = cellX;
    player.cellY = cellY;
    markStepped(state, cellX, cellY);
    onEnterCell(state, cellX, cellY);
  }
}

function failLevel(state) {
  state.screen = SCREEN_FAILED;
  state.wispThreat = 0;
  burst(state, state.player.x, state.player.y, '#ff5a3c', 40, 2.6);
  burst(state, state.player.x, state.player.y, '#ffb84d', 24, 1.8);
  say(state, 'The Cinder Wisp caught you — the chart goes dark.', 6);
  state.events.push('failed');
}

/** The Cinder Wisps hunt. Each one BFS-pathfinds the real corridors to the
 * player's cell (re-plotted a few times a second, so cutting a corner or
 * warping genuinely shakes it), patrols slowly until the lantern is within
 * smell range, and flees home after landing a touch. A touch costs one of
 * three hearts, knocks the cartographer back, and grants brief immunity;
 * the last heart ends the depth, retryable at once. */
function moveWisps(state, dt) {
  const player = state.player;
  const huntRange = WISP.huntRange + state.levelIndex * 2;
  // One BFS from the player prices every hunter's distance through the maze.
  const fromPlayer = distancesFrom(state.maze, { x: player.cellX, y: player.cellY });
  let nearestCells = 99;
  let anyHunting = false;

  for (const wisp of state.wisps) {
    const cellsAway = fromPlayer[cellIndex(state.maze, wisp.cellX, wisp.cellY)];
    wisp.cellsAway = cellsAway < 0 ? 99 : cellsAway;
    nearestCells = Math.min(nearestCells, wisp.cellsAway);
    const retreating = state.time < wisp.retreatUntil;
    const grace = !state.started || state.time < state.wispGraceUntil;
    // Hunt in bursts: after burning bright a while the wisp must smoulder —
    // slow, dim, scent lost — which is the player's window to break away.
    wisp.smouldering = state.time < wisp.smoulderUntil;
    wisp.hunting = !retreating && !grace && !wisp.smouldering && wisp.cellsAway <= huntRange;
    if (wisp.hunting) {
      wisp.huntClock += dt;
      if (wisp.huntClock >= WISP.huntBurstSeconds) {
        wisp.huntClock = 0;
        wisp.smoulderUntil = state.time + WISP.smoulderSeconds;
        wisp.smouldering = true;
        wisp.hunting = false;
        wisp.path = [];
        wisp.repathAt = 0;
        floater(state, wisp.x, wisp.y - 0.5, 'it smoulders… run!', '#ffb84d');
      }
    } else if (!retreating) {
      wisp.huntClock = Math.max(0, wisp.huntClock - dt * 0.5);
    }
    if (wisp.hunting) anyHunting = true;

    // Ember trail: where the hunter has just been, drawn as a fading wake.
    const lastTrail = wisp.trail[wisp.trail.length - 1];
    if (!lastTrail || Math.hypot(wisp.x - lastTrail.x, wisp.y - lastTrail.y) > 0.22) {
      wisp.trail.push({ x: wisp.x, y: wisp.y });
      if (wisp.trail.length > 14) wisp.trail.shift();
    }

    if (state.time >= wisp.holdUntil) {
      if (state.time >= wisp.repathAt || wisp.path.length === 0) {
        wisp.repathAt = state.time + WISP.repathSeconds;
        if (retreating) {
          wisp.path = findPath(state.maze, { x: wisp.cellX, y: wisp.cellY }, wisp.home);
        } else if (wisp.hunting) {
          wisp.path = findPath(state.maze, { x: wisp.cellX, y: wisp.cellY },
            { x: player.cellX, y: player.cellY });
        } else if (wisp.path.length === 0) {
          // Patrol: drift to a far cell until the lantern comes in range.
          const distances = distancesFrom(state.maze, { x: wisp.cellX, y: wisp.cellY });
          const far = state.maze.cells.filter(
            (cell) => distances[cellIndex(state.maze, cell.x, cell.y)] >= 9,
          );
          const target = far[Math.floor(state.random() * far.length)] ?? state.maze.gate;
          wisp.path = findPath(state.maze, { x: wisp.cellX, y: wisp.cellY }, target);
        }
      }
      // Steer cell centre to cell centre; in the player's own cell (or the
      // next one) lunge straight at the lantern.
      let tx;
      let ty;
      const next = wisp.path[0];
      if (next) { tx = next.x + 0.5; ty = next.y + 0.5; }
      else if (wisp.hunting) { tx = player.x; ty = player.y; }
      if (tx !== undefined) {
        const dx = tx - wisp.x;
        const dy = ty - wisp.y;
        const length = Math.hypot(dx, dy);
        const speed = retreating ? wisp.speed * 1.6
          : wisp.hunting ? wisp.speed
          : wisp.smouldering ? wisp.speed * 0.35 : wisp.speed * 0.55;
        if (length < 0.05) {
          if (next) { wisp.cellX = next.x; wisp.cellY = next.y; wisp.path.shift(); }
        } else {
          const step = Math.min(length, speed * dt);
          wisp.x += (dx / length) * step;
          wisp.y += (dy / length) * step;
          wisp.cellX = Math.floor(wisp.x);
          wisp.cellY = Math.floor(wisp.y);
        }
      }
    }

    // Cinder sparks shed as it flies.
    if (state.random() < dt * (wisp.hunting ? 14 : 6)) {
      state.particles.push({
        x: wisp.x + (state.random() - 0.5) * 0.3, y: wisp.y + 0.25,
        vx: (state.random() - 0.5) * 0.3, vy: 0.4,
        life: 0.65, age: 0, colour: wisp.hunting ? '#ff7a45' : '#c96a4a', size: 0.05,
      });
    }

    const gap = Math.hypot(wisp.x - player.x, wisp.y - player.y);
    // The warning: close through the corridors, not just through a wall.
    if (wisp.hunting && wisp.cellsAway <= WISP.warnCells && gap >= 0.55
        && state.time - state.wispWarnedAt > 2.8) {
      state.wispWarnedAt = state.time;
      floater(state, player.x, player.y - 0.6, 'CINDER WISP NEAR!', '#ff8a5c');
      say(state, 'The Cinder Wisp is near — run, or break its line through a turning!', 2.2);
      state.events.push('wisp-near');
    }

    const touching = gap < 0.46 && !wisp.smouldering;
    if (touching && state.started && state.time > player.invulnerableUntil
        && state.screen === SCREEN_PLAY) {
      state.hearts -= 1;
      state.wispHits += 1;
      state.shakeUntil = state.time + 0.45;
      player.invulnerableUntil = state.time + 2.2;
      // The hunter recoils home; its pack hangs back a beat. You get air.
      wisp.retreatUntil = state.time + WISP.retreatSeconds;
      wisp.path = [];
      wisp.repathAt = 0;
      for (const other of state.wisps) {
        if (other !== wisp) other.holdUntil = state.time + 1.0;
      }
      state.walkPath = [];
      burst(state, player.x, player.y, '#ff5a3c', 26, 2.1);
      burst(state, wisp.x, wisp.y, '#ffb84d', 14, 1.6);
      floater(state, player.x, player.y - 0.45,
        state.hearts > 0 ? `-1 ♥ · ${state.hearts} left` : '-1 ♥ · none left!', '#ff8a5c');
      state.events.push('wisp');
      knockPlayerBack(state, wisp);
      if (state.screen !== SCREEN_PLAY) return; // knocked through the gate
      if (state.hearts <= 0) { failLevel(state); return; }
      say(state, `The Cinder Wisp burns you! ${state.hearts} heart${state.hearts === 1 ? '' : 's'} left — it recoils, run!`, 3);
    }
  }

  state.nearestWispCells = nearestCells;
  state.wispThreat = anyHunting
    ? Math.max(0, Math.min(1, (8 - nearestCells) / 6))
    : 0;
}

/** Advance the run. Intent: {dx, dy, sprint} held this frame. */
export function update(state, intent, dt) {
  if (state.paused || state.helpOpen) return; // the clock and wisps hold still
  state.time += dt;
  for (const particle of state.particles) {
    particle.age += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += dt * 0.7;
  }
  state.particles = state.particles.filter((p) => p.age < p.life);
  for (const item of state.floaters) item.age += dt;
  state.floaters = state.floaters.filter((f) => f.age < f.life);

  if (state.screen !== SCREEN_PLAY) return;
  if (state.started) state.seconds += dt;
  movePlayer(state, intent, dt);
  if (state.screen === SCREEN_PLAY) moveWisps(state, dt);
}

export function formatTime(seconds) {
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  const tenths = Math.floor((seconds - whole) * 10);
  return `${minutes}:${String(rest).padStart(2, '0')}.${tenths}`;
}
