// Screenshot scenes behind ?shot=cover|play|gate|win. Each one plays the real
// rules forward with an autopilot (shortest routes to the embers, then the
// gate) at a fixed step, so the frame is what a real run looks like and the
// same seed always gives the same frame. Nothing is staged or composited.

import { startLevel, update, walkTo, toggleChalk, useLantern, useWarp, say, SCREEN_PLAY } from './world.js';
import { findPath, distancesFrom, cellIndex, isDeadEnd } from './maze.js';

const STEP = 1 / 30;

function drive(state, target, maxSeconds, stopWhen = () => false) {
  walkTo(state, target);
  const toTarget = distancesFrom(state.maze, target);
  let elapsed = 0;
  while (elapsed < maxSeconds && state.screen === SCREEN_PLAY && !stopWhen(state)) {
    // Play like a person who can see the warning: when a hunter closes to
    // three corridor cells, break off and run for the safest nearby turning
    // (far from every wisp through the maze, not a dead end, still roughly
    // toward the goal), then resume the route once it falls behind.
    const inDanger = state.nearestWispCells <= 3
      && state.time > state.player.invulnerableUntil
      && state.wisps.some((w) => w.hunting);
    if (inDanger) {
      const fromPlayer = distancesFrom(state.maze,
        { x: state.player.cellX, y: state.player.cellY });
      const fromWisps = state.wisps.map((w) =>
        distancesFrom(state.maze, { x: w.cellX, y: w.cellY }));
      let best = null;
      let bestScore = -Infinity;
      for (const cell of state.maze.cells) {
        const idx = cellIndex(state.maze, cell.x, cell.y);
        const away = fromPlayer[idx];
        if (away < 1 || away > 7) continue;
        const wispDist = Math.min(...fromWisps.map((d) => d[idx]));
        const score = wispDist * 2 - away - toTarget[idx] * 0.35
          - (isDeadEnd(state.maze, cell.x, cell.y) ? 4 : 0);
        if (score > bestScore) { bestScore = score; best = cell; }
      }
      if (best) walkTo(state, best);
    } else if (state.walkPath.length === 0) {
      if (state.player.cellX === target.x && state.player.cellY === target.y) break;
      walkTo(state, target); // a wisp may have knocked the cartographer back
      if (state.walkPath.length === 0) break;
    }
    update(state, { dx: 0, dy: 0, sprint: true }, STEP);
    elapsed += STEP;
  }
}

function nearestEmber(state) {
  const from = { x: state.player.cellX, y: state.player.cellY };
  let best = null;
  let bestLength = Infinity;
  for (const ember of state.maze.embers) {
    if (ember.taken) continue;
    const length = findPath(state.maze, from, ember).length;
    if (length < bestLength) {
      bestLength = length;
      best = ember;
    }
  }
  return best;
}

function gatherEmbers(state, count, maxSeconds = 240) {
  let guard = 0;
  while (state.embersTaken < count && state.screen === SCREEN_PLAY && guard < 12) {
    const ember = nearestEmber(state);
    if (!ember) break;
    drive(state, ember, maxSeconds);
    guard += 1;
  }
}

function nearestShard(state) {
  const from = { x: state.player.cellX, y: state.player.cellY };
  let best = null;
  let bestLength = Infinity;
  for (const shard of state.maze.shards) {
    if (shard.taken) continue;
    const length = findPath(state.maze, from, shard).length;
    if (length < bestLength) {
      bestLength = length;
      best = shard;
    }
  }
  return best;
}

function collectShards(state, count) {
  let guard = 0;
  while (state.shardsTaken < count && state.screen === SCREEN_PLAY && guard < 8) {
    const shard = nearestShard(state);
    if (!shard) break;
    drive(state, shard, 120);
    guard += 1;
  }
}

/** Stand still and let the hunter come: idle until the nearest Cinder Wisp
 * is within `cells` corridor cells (or `gap` cells away in a straight line),
 * stopping before it can land a touch. The chase in the frame is the real
 * BFS hunt, caught at the moment the warning fires. */
function waitForWisp(state, cells, gap, maxSeconds = 60) {
  let elapsed = 0;
  while (elapsed < maxSeconds && state.screen === SCREEN_PLAY) {
    const nearestGap = Math.min(
      ...state.wisps.map((w) => Math.hypot(w.x - state.player.x, w.y - state.player.y)),
    );
    if (state.nearestWispCells <= cells && nearestGap <= gap) break;
    if (nearestGap < 1.1) break; // close enough — never take the hit for a photo
    update(state, { dx: 0, dy: 0, sprint: false }, STEP);
    elapsed += STEP;
  }
}

function settle(state, seconds) {
  for (let t = 0; t < seconds; t += STEP) update(state, { dx: 0, dy: 0, sprint: false }, STEP);
}

/** Build the named scene into the state, ready to render one frame. */
export function buildShot(state, name) {
  if (name === 'play') {
    startLevel(state, 0);
    gatherEmbers(state, 1);
    // Chalk two tried turnings on the way, then pulse the lantern.
    const marks = [state.trail[3], state.trail[9]].filter((idx) => idx !== undefined);
    for (const idx of marks) {
      toggleChalk(state, { x: idx % state.maze.cols, y: Math.floor(idx / state.maze.cols) });
    }
    const next = nearestEmber(state);
    if (next) {
      drive(state, next, 8, (s) => s.steps > 25);
      state.hoverCell = { x: next.x, y: next.y };
      state.previewPath = findPath(
        state.maze, { x: state.player.cellX, y: state.player.cellY }, next,
      );
    }
    useLantern(state);
    settle(state, 0.4);
    waitForWisp(state, 5, 4.5); // depth one's hunter, closing through the maze
  } else if (name === 'gate') {
    startLevel(state, 4);
    collectShards(state, 2);
    gatherEmbers(state, state.level.embers);
    drive(state, state.maze.gate, 120, (s) =>
      findPath(s.maze, { x: s.player.cellX, y: s.player.cellY }, s.maze.gate).length <= 7);
    state.previewPath = findPath(
      state.maze, { x: state.player.cellX, y: state.player.cellY }, state.maze.gate,
    );
    useLantern(state);
    settle(state, 0.4);
  } else if (name === 'win') {
    startLevel(state, 1);
    collectShards(state, 3);
    gatherEmbers(state, state.level.embers);
    drive(state, state.maze.gate, 180);
    settle(state, 0.6);
  } else {
    // cover: mid-chart in the Verdigris Deep — embers and shards gathered,
    // the far warp brazier used for real, route preview and lantern lit,
    // and a Cinder Wisp caught in the act of hunting the cartographer.
    startLevel(state, 2);
    gatherEmbers(state, 3);
    collectShards(state, 2);
    const farBrazier = state.maze.portals[1];
    if (farBrazier) {
      drive(state, farBrazier, 160);
      useWarp(state);
      settle(state, 1.8); // warp flash and prompt floaters fade; stamina refills
    }
    const marks = [state.trail[5], state.trail[14]].filter((idx) => idx !== undefined);
    for (const idx of marks) {
      toggleChalk(state, { x: idx % state.maze.cols, y: Math.floor(idx / state.maze.cols) });
    }
    const next = nearestEmber(state);
    if (next) {
      drive(state, next, 14, (s) => s.steps > 128);
      state.hoverCell = { x: next.x, y: next.y };
      state.previewPath = findPath(
        state.maze, { x: state.player.cellX, y: state.player.cellY }, next,
      );
    }
    useLantern(state);
    // The cover is the chase itself: stand, let the nearest hunter run the
    // corridors to you, and catch it mid-hunt — red route telegraphed,
    // warning lit, hearts on show.
    waitForWisp(state, 4, 3.6);
    say(state, state.hearts === 1
      ? 'The Cinder Wisp hunts you — one heart left!'
      : 'The Cinder Wisp hunts you — guard your hearts!', 6);
  }
  state.events.length = 0;
  return state;
}
