// Screenshot scenes behind ?shot=cover|play|gate|win. Each one plays the real
// rules forward with an autopilot (shortest routes to the embers, then the
// gate) at a fixed step, so the frame is what a real run looks like and the
// same seed always gives the same frame. Nothing is staged or composited.

import { startLevel, update, walkTo, toggleChalk, useLantern, SCREEN_PLAY } from './world.js';
import { findPath } from './maze.js';

const STEP = 1 / 30;

function drive(state, target, maxSeconds, stopWhen = () => false) {
  walkTo(state, target);
  let elapsed = 0;
  while (elapsed < maxSeconds && state.screen === SCREEN_PLAY && !stopWhen(state)) {
    if (state.walkPath.length === 0) {
      if (state.player.cellX === target.x && state.player.cellY === target.y) break;
      walkTo(state, target); // a wisp may have scattered the cartographer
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
    if (next) drive(state, next, 8, (s) => s.steps > 34);
    useLantern(state);
    settle(state, 0.4);
  } else if (name === 'gate') {
    startLevel(state, 4);
    gatherEmbers(state, state.level.embers);
    drive(state, state.maze.gate, 120, (s) =>
      findPath(s.maze, { x: s.player.cellX, y: s.player.cellY }, s.maze.gate).length <= 7);
    useLantern(state);
    settle(state, 0.4);
  } else if (name === 'win') {
    startLevel(state, 1);
    gatherEmbers(state, state.level.embers);
    drive(state, state.maze.gate, 180);
    settle(state, 0.6);
  } else {
    // cover: mid-chart in the Verdigris Deep, three embers in, hint lit.
    startLevel(state, 2);
    gatherEmbers(state, 3);
    const next = nearestEmber(state);
    if (next) drive(state, next, 10, (s) => s.embersTaken >= 3 && s.steps > 95);
    useLantern(state);
    settle(state, 0.4);
  }
  state.events.length = 0;
  return state;
}
