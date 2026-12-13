// Scoring a chart: embers and shards pay flat, ink pays by the share of the
// atlas filled, speed pays against par, and an untouched run keeps a bonus.
// The grade and medals are read off the same numbers, so the live sidebar
// score and the victory panel can never disagree.

import { SCORE } from './config.js';

/** The objective the compass and lantern point at: nearest ember left, or
 * the Dawn Gate once it stands open. Distance is walking cells when a
 * distance map is supplied, straight-line cells otherwise. */
export function currentObjective(state, distances = null, indexOf = null) {
  if (state.gateOpen) {
    return { kind: 'gate', x: state.maze.gate.x, y: state.maze.gate.y, label: 'DAWN GATE' };
  }
  let best = null;
  let bestDistance = Infinity;
  for (const ember of state.maze.embers) {
    if (ember.taken) continue;
    const d = distances && indexOf
      ? distances[indexOf(state.maze, ember.x, ember.y)]
      : Math.hypot(ember.x - state.player.cellX, ember.y - state.player.cellY);
    if (d >= 0 && d < bestDistance) {
      bestDistance = d;
      best = ember;
    }
  }
  if (!best) return { kind: 'gate', x: state.maze.gate.x, y: state.maze.gate.y, label: 'DAWN GATE' };
  return { kind: 'ember', x: best.x, y: best.y, label: 'NEAREST EMBER', cells: bestDistance };
}

/** Full score breakdown for the run as it stands right now. */
export function scoreBreakdown(state, chartedShareValue) {
  // Pickups are priced when taken, streak multiplier and relics included;
  // the flat rate is only a fallback for a state that never priced them.
  const embers = state.emberScore ?? state.embersTaken * SCORE.ember;
  const shards = state.shardScore ?? state.shardsTaken * SCORE.shard;
  const ink = Math.round(chartedShareValue * SCORE.chartedPoint);
  const speed = state.screen === 'win' || state.screen === 'campaign'
    ? Math.max(0, Math.round((state.level.par - state.seconds) * SCORE.parSecondBonus))
    : 0;
  const finished = state.screen === 'win' || state.screen === 'campaign';
  const untouched = finished && state.wispHits === 0 ? SCORE.untouchedBonus : 0;
  return {
    embers,
    shards,
    ink,
    speed,
    untouched,
    streakBest: state.streak ? state.streak.best : 0,
    total: embers + shards + ink + speed + untouched,
  };
}

/** Letter grade for a finished chart, from time against par and ink. */
export function gradeFor(state, chartedShareValue) {
  const timeRatio = state.seconds / state.level.par;
  if (timeRatio <= 0.85 && chartedShareValue >= 0.45) return 'S';
  if (timeRatio <= 1.0) return 'A';
  if (timeRatio <= 1.6) return 'B';
  return 'C';
}

/** Medals earned this run, in display order. */
export function medalsFor(state, chartedShareValue) {
  const medals = [];
  if (state.wispHits === 0 && state.level.wisps > 0) medals.push('Untouched by cinder');
  if (chartedShareValue >= 0.7) medals.push('Master cartographer');
  if (state.shardsTaken >= state.level.shards) medals.push('Every shard found');
  if (state.seconds <= state.level.par) medals.push('Under par');
  if (state.lanternUses === 0) medals.push('No lantern needed');
  if (state.streak && state.streak.best >= 3) medals.push('Ember streak x3');
  if ((state.relics || []).length >= 3) medals.push('Relic bearer');
  return medals;
}

/** Total stars across every depth's best chart, for the title screen. */
export function totalStars(state) {
  return Object.values(state.best).reduce((sum, entry) => sum + (entry.stars || 0), 0);
}
